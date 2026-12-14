import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { closePool, withClient } from "./lib/db.mjs";
import { getEnv } from "./lib/env.mjs";
import { fetchText } from "./lib/http.mjs";

const ALLOWED_FACTORS = new Set([
  "usdkrw_close", "dxy_close", "kr_3y_yield", "kr_10y_yield", "kr_credit_spread_aa_minus_3y", "kr_cp_91d_rate",
  "us_2y_yield", "us_10y_yield", "us_high_yield_spread", "wti_close", "brent_close", "gold_close", "copper_close",
  "china_proxy_close", "scfi_close", "sox_return_1d", "vix_close", "us_cpi_yoy",
]);
const ALLOWED_INDUSTRIES = new Set(JSON.parse(await readFile(
  new URL('../../forex-factory-collector/config/industry-factor-sequence.json', import.meta.url), 'utf8'))
  .industries.map(entry => entry.sector));

const TAG_RULES = {
  domestic: ["한국", "국내", "한은", "금융위", "정부", "코스피", "코스닥", "won", "korea"],
  us: ["미국", "fed", "fomc", "federal reserve", "bls", "cpi", "sec", "united states", "u.s."],
  china: ["중국", "china", "위안", "중화", "인민은행"],
  fx: ["환율", "달러", "원화", "외환", "usd/krw", "dollar", "yuan", "위안"],
  rates: ["금리", "채권", "yield", "fomc", "fed", "cpi", "물가", "고용", "inflation", "rate"],
  semiconductor: ["반도체", "semiconductor", "chip", "hbm", "tsmc", "nvidia", "메모리", "memory", "파운드리"],
};

const FACTOR_TRAITS = {
  sox_return_1d: ["semiconductor", "theme_ai"],
  china_proxy_close: ["china_sensitive", "industrial", "chemical_material", "auto_transport"],
  scfi_close: ["industrial", "chemical_material", "auto_transport", "china_sensitive"],
  copper_close: ["industrial", "chemical_material", "auto_transport", "theme_secondary_battery"],
  wti_close: ["chemical_material", "industrial", "theme_secondary_battery"],
  brent_close: ["chemical_material", "industrial", "theme_secondary_battery"],
  usdkrw_close: ["semiconductor", "industrial", "auto_transport", "china_sensitive"],
  dxy_close: ["semiconductor", "industrial", "auto_transport", "china_sensitive"],
  kr_3y_yield: ["financial", "construction_real_estate", "biotech"],
  kr_10y_yield: ["financial", "construction_real_estate"],
  kr_credit_spread_aa_minus_3y: ["financial", "construction_real_estate"],
  kr_cp_91d_rate: ["financial", "construction_real_estate"],
  us_2y_yield: ["biotech", "theme_ai", "content_platform"],
  us_10y_yield: ["financial", "biotech", "theme_ai", "content_platform"],
  us_high_yield_spread: ["financial", "biotech", "content_platform"],
  gold_close: ["defensive", "theme_defense"],
  vix_close: ["defensive", "theme_defense"],
};

function isEnabled() {
  return !["0", "false", "no", "off"].includes(String(getEnv("NEWS_INTELLIGENCE_ENABLED", "false")).trim().toLowerCase());
}

function seoulDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function seoulDateFor(value) {
  if (!value) return seoulDate();
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(value));
}

function cleanText(value) {
  return String(value ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function xmlValue(block, names) {
  for (const name of names) {
    const matched = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
    if (matched) return cleanText(matched[1]);
  }
  return "";
}

function atomLink(block) {
  const matched = block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
  return matched ? cleanText(matched[1]) : "";
}

function parseDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? null : parsed.toISOString();
}

function parseFeed(xml, feedUrl) {
  const sourceName = new URL(feedUrl).hostname.replace(/^www\./, "");
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((match) => match[2]);
  return blocks.map((block) => {
    const title = xmlValue(block, ["title"]);
    const sourceUrl = xmlValue(block, ["link"]) || atomLink(block);
    return {
      sourceName,
      sourceUrl,
      title,
      publishedAt: parseDate(xmlValue(block, ["pubDate", "published", "updated", "dc:date"])),
      excerpt: xmlValue(block, ["description", "summary", "content", "content:encoded"]).slice(0, 2000),
    };
  }).filter((article) => article.title && article.sourceUrl && /^https?:\/\//i.test(article.sourceUrl));
}

function fingerprint(article) {
  const normalized = `${article.title} ${article.excerpt.slice(0, 180)}`
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(normalized).digest("hex");
}

function tagsFor(article) {
  const text = `${article.sourceName} ${article.title} ${article.excerpt}`.toLowerCase();
  const tags = Object.entries(TAG_RULES)
    .filter(([, keywords]) => keywords.some((keyword) => text.includes(keyword)))
    .map(([tag]) => tag);
  if (article.sourceName.includes("federalreserve") || article.sourceName.includes("bls.gov") || article.sourceName.includes("sec.gov")) tags.push("us");
  if (article.sourceName.includes("fsc.go.kr") || article.sourceName.includes("hankyung") || article.sourceName.includes("mk.co.kr")) tags.push("domestic");
  if (isDirectSemiconductorTopic({ articles: [article] })) tags.push("semiconductor");
  return [...new Set(tags)].sort();
}

function isMarketRelevant(article, tags) {
  if (/(\uc6b4\uc138|\ubcc4\uc790\ub9ac|horoscope|fortune|zodiac)/i.test(`${article.title} ${article.excerpt}`)) return false;
  if (tags.some((tag) => ["us", "china", "fx", "rates", "semiconductor"].includes(tag))) return true;
  if (/(economy|economic|finance|financial|market|stock|etf|bank|interest|inflation|cpi|payroll|employment|yield|currency|exchange|oil|energy|chip|semiconductor|trade|export|\uacbd제|\uae08융|\uc99d권|\uc8fc식|\ucf54스피|\ud658율|\uae08리|\ubb3c가|\uace0용|\uc720가|\ubc18도체|\ubb34역|\uc218출)/i.test(`${article.title} ${article.excerpt}`)) return true;
  return ["federalreserve.gov", "bls.gov", "sec.gov", "fsc.go.kr"].some((source) => article.sourceName.includes(source));
}

function topicKey(article, tags) {
  const tokens = cleanText(article.title).toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(" ")
    .filter((token) => token.length >= 2)
    .slice(0, 4)
    .join("_");
  return `${tags.join("-") || "general"}:${tokens || fingerprint(article).slice(0, 16)}`.slice(0, 120);
}

function fallbackImpact(tags, article) {
  const title = `${article.title} ${article.excerpt}`.toLowerCase();
  const impacts = [];
  const add = (factorKey, direction, start, peak, duration, rationale) => {
    if (ALLOWED_FACTORS.has(factorKey)) impacts.push({ factorKey, direction, expectedStartDays: start, expectedPeakDays: peak, expectedDurationDays: duration, triggerCondition: null, rationale, confidence: 0.42 });
  };
  if (tags.includes("semiconductor")) add("sox_return_1d", "watch", 0, 2, 10, "반도체 공급망·실적·AI 수요 관련 후속 확인이 필요합니다.");
  if (tags.includes("china")) add("china_proxy_close", "watch", 1, 10, 30, "중국 경기·정책 변화가 한국의 중국 민감 업종에 전이될 수 있습니다.");
  if (tags.includes("fx")) add("usdkrw_close", "watch", 0, 3, 14, "환율 변화가 수출주와 원자재 비용에 영향을 줄 수 있습니다.");
  if (tags.includes("rates")) {
    add("kr_3y_yield", "watch", 0, 5, 30, "금리 기대 변화가 금융·성장주·부동산 민감 업종에 영향을 줄 수 있습니다.");
    add("us_10y_yield", "watch", 0, 5, 30, "미국 장기금리 변화의 글로벌 위험선호 전이를 확인해야 합니다.");
  }
  if (/유가|oil|원유|iran|이란|전쟁|war|중동/.test(title)) {
    add("wti_close", "watch", 0, 7, 30, "공급 차질이 실제화되는 시점과 재고·수송 경로를 함께 확인해야 합니다.");
    add("vix_close", "watch", 0, 3, 14, "지정학적 불확실성이 위험회피 심리를 높일 수 있습니다.");
  }
  if (impacts.length === 0) add("vix_close", "watch", 1, 5, 10, "시장 영향 경로가 불명확하므로 후속 보도와 가격 반응을 관찰합니다.");
  return impacts;
}

function fallbackAnalysis(candidate) {
  const importance = Math.min(0.82, 0.32 + candidate.articles.length * 0.08 + candidate.tags.length * 0.05);
  return {
    title: candidate.articles[0].title,
    titleKo: candidate.articles[0].title,
    summary: candidate.articles[0].excerpt || "기사 원문 요약을 준비 중입니다.",
    summaryKo: candidate.articles[0].excerpt || "",
    importance,
    marketBias: fallbackMarketBias(candidate.tags),
    eventStage: "developing",
    confidence: 0.42,
    impacts: fallbackImpact(candidate.tags, candidate.articles[0]),
    industryImpacts: [],
    model: null,
  };
}

function fallbackMarketBias(tags) {
  if (tags.includes("rates") || tags.includes("fx")) return "risk_off";
  if (tags.includes("semiconductor") || tags.includes("china")) return "risk_on";
  return "neutral";
}

function normalizeImpact(raw) {
  if (!raw || !ALLOWED_FACTORS.has(raw.factorKey)) return null;
  const direction = ["up", "down", "mixed", "watch"].includes(raw.direction) ? raw.direction : "watch";
  const numberOrNull = (value, fallback = null) => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : fallback;
  return {
    factorKey: raw.factorKey,
    direction,
    expectedStartDays: numberOrNull(raw.expectedStartDays, 0),
    expectedPeakDays: numberOrNull(raw.expectedPeakDays),
    expectedDurationDays: numberOrNull(raw.expectedDurationDays),
    triggerCondition: raw.triggerCondition ? String(raw.triggerCondition).slice(0, 1000) : null,
    rationale: String(raw.rationale ?? "LLM impact rationale unavailable.").slice(0, 2000),
    confidence: Math.min(1, Math.max(0, Number(raw.confidence) || 0.5)),
  };
}

function normalizeIndustryImpact(raw) {
  if (!raw || !ALLOWED_INDUSTRIES.has(raw.sector)) return null;
  if (!['positive', 'negative', 'neutral'].includes(raw.direction)) return null;
  return {sector: raw.sector, direction: raw.direction,
    relevance: Math.min(1, Math.max(0, Number(raw.relevance) || 0)),
    confidence: Math.min(1, Math.max(0, Number(raw.confidence) || 0)),
    rationale: String(raw.rationale ?? '').slice(0, 1000)};
}

function parseJsonResponse(content) {
  const text = String(content ?? "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return JSON.parse(fenced ? fenced[1].trim() : text);
}

async function analyzeWithLlm(candidate, fallback) {
  const baseUrl = getEnv("LLM_BASE_URL");
  const apiKey = getEnv("LLM_API_KEY");
  const model = getEnv("LLM_MODEL");
  if (!baseUrl || !apiKey || !model) return fallback;

  const prompt = {
    task: "Summarize one economic news topic. Map market factors and only directly supported Naver industries. A sector may be positive while the broad market is negative. If no sector is clearly affected, return an empty industryImpacts array. Return JSON only.",
    article: { title: candidate.articles[0].title, excerpt: candidate.articles[0].excerpt, tags: candidate.tags, sourceCount: candidate.articles.length },
    allowedFactorKeys: [...ALLOWED_FACTORS],
    allowedIndustryNames: [...ALLOWED_INDUSTRIES],
    schema: {
      title: "string original title", summary: "string original-language summary", titleKo: "Korean translation of title", summaryKo: "Korean translation of summary", importance: "number 0..1", eventStage: "announced|developing|implemented|resolved",
      marketBias: "risk_on|risk_off|neutral", confidence: "number 0..1", impacts: [{ factorKey: "allowed key", direction: "up|down|mixed|watch", expectedStartDays: "integer", expectedPeakDays: "integer|null", expectedDurationDays: "integer|null", triggerCondition: "string|null", rationale: "string", confidence: "number 0..1" }],
      industryImpacts: [{sector: 'exact allowed industry name', direction: 'positive|negative|neutral', relevance: 'number 0..1', confidence: 'number 0..1', rationale: 'brief source-grounded reason'}],
    },
  };
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(Number(getEnv("LLM_REQUEST_TIMEOUT_MS", "30000"))),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "system", content: "You are a cautious macro market analyst. Do not make investment recommendations. Return JSON only." }, { role: "user", content: JSON.stringify(prompt) }] }),
    });
    if (!response.ok) {
      const detail = (await response.text()).replace(/\s+/g, " ").slice(0, 300);
      throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
    }
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = parseJsonResponse(content);
    const impacts = Array.isArray(parsed.impacts) ? parsed.impacts.map(normalizeImpact).filter(Boolean) : [];
    const industryImpacts = Array.isArray(parsed.industryImpacts) ? parsed.industryImpacts
      .map(normalizeIndustryImpact).filter(Boolean).slice(0, 8) : [];
    return {
      title: String(parsed.title ?? fallback.title).slice(0, 1000), summary: String(parsed.summary ?? fallback.summary).slice(0, 4000),
      titleKo: parsed.titleKo ? String(parsed.titleKo).slice(0, 1000) : fallback.titleKo, summaryKo: parsed.summaryKo ? String(parsed.summaryKo).slice(0, 4000) : fallback.summaryKo,
      importance: Math.min(1, Math.max(0, Number(parsed.importance) || fallback.importance)),
      marketBias: ["risk_on", "risk_off", "neutral"].includes(parsed.marketBias) ? parsed.marketBias : fallback.marketBias,
      eventStage: ["announced", "developing", "implemented", "resolved"].includes(parsed.eventStage) ? parsed.eventStage : fallback.eventStage,
      confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || fallback.confidence)), impacts: impacts.length ? impacts : fallback.impacts,
      industryImpacts, model,
    };
  } catch (error) {
    console.warn(`[news] LLM analysis failed for ${candidate.key}: ${error instanceof Error ? error.message : String(error)}`);
    return fallback;
  }
}

async function upsertArticle(client, article) {
  const existing = await client.query(
    `select article_id from economic_news_article where source_url = $1 or title_fingerprint = $2 limit 1`,
    [article.sourceUrl, article.fingerprint],
  );
  if (existing.rowCount) {
    const articleId = existing.rows[0].article_id;
    await client.query(`update economic_news_article set collected_at = current_timestamp, published_at = coalesce($2::timestamp, published_at), content_excerpt = coalesce(nullif($3, ''), content_excerpt) where article_id = $1`, [articleId, article.publishedAt, article.excerpt]);
    return Number(articleId);
  }
  const result = await client.query(
    `insert into economic_news_article (source_name, source_url, title, published_at, content_excerpt, language_code, title_fingerprint)
     values ($1, $2, $3, $4::timestamp, $5, $6, $7) returning article_id`,
    [article.sourceName, article.sourceUrl, article.title, article.publishedAt, article.excerpt, /[가-힣]/.test(article.title) ? "ko" : "en", article.fingerprint],
  );
  return Number(result.rows[0].article_id);
}

function traitKeysForImpacts(impacts) {
  return [...new Set(impacts
    .filter((impact) => ["up", "down"].includes(impact.direction) && Number(impact.confidence) >= 0.4)
    .flatMap((impact) => FACTOR_TRAITS[impact.factorKey] ?? []))];
}

function isDirectSemiconductorTopic(candidate) {
  const text = candidate.articles.map((article) => `${article.title} ${article.excerpt}`).join(" ").toLowerCase();
  return /(\ubc18\ub3c4\uccb4|\uba54\ubaa8\ub9ac|\ud558\uc774\ub2c9\uc2a4|\uc0bc\uc131\uc804\uc790|semiconductor|memory|hbm|dram|nand|tsmc|foundry|chip)/i.test(text);
}

function attentionDirection(analysis) {
  if (analysis.marketBias === "risk_on") return "positive";
  if (analysis.marketBias === "risk_off") return "negative";

  // A neutral aggregate regime can still contain a directional factor shock.
  const defensiveFactors = new Set(["vix_close", "usdkrw_close", "dxy_close", "wti_close", "us10y_yield", "kr_credit_spread_aa_minus_3y", "kr_cp_91d_rate"]);
  let score = 0;
  for (const impact of analysis.impacts) {
    const move = impact.direction === "up" ? 1 : impact.direction === "down" ? -1 : 0;
    score += defensiveFactors.has(impact.factorKey) ? -move : move;
  }
  return score > 0 ? "positive" : score < 0 ? "negative" : "neutral";
}

async function saveStockAttention(client, topicId, candidate, impacts, analysis) {
  const traitKeys = traitKeysForImpacts(impacts);
  if (!traitKeys.length) return 0;
  const directSemiconductorTopic = isDirectSemiconductorTopic(candidate);
  const result = await client.query(
    `with latest_traits as (select max(trade_date) as trade_date from stock_trait_profile_daily),
       latest_prediction as (
         select model_version, max(prediction_date) as prediction_date
         from stock_prediction_daily
         where model_version = (select model_version from model_registry where model_type = 'stock' and status = 'active' order by created_at desc limit 1)
         group by model_version
       ), candidates as (
         select tp.ticker, m.name_kr, p.rank, p.probability, tp.trait_flags_json,
                cardinality(array(select key from unnest($1::text[]) key where coalesce((tp.trait_flags_json ->> key)::integer, 0) = 1)) as trait_matches
         from stock_trait_profile_daily tp
         join latest_traits lt on lt.trade_date = tp.trade_date
         join stock_master m on m.ticker = tp.ticker
         left join latest_prediction lp on true
         left join stock_prediction_daily p on p.model_version = lp.model_version and p.prediction_date = lp.prediction_date and p.ticker = tp.ticker
         where exists (select 1 from unnest($1::text[]) key where coalesce((tp.trait_flags_json ->> key)::integer, 0) = 1)
       )
       select ticker, name_kr, rank, probability, trait_flags_json, trait_matches from candidates
       order by case when rank between 1 and 20 then 0 else 1 end, trait_matches desc, probability desc nulls last, rank asc nulls last
       limit 40`,
    [traitKeys],
  );
  const selectedRows = [
    ...result.rows.filter((row) => Number(row.rank) >= 1 && Number(row.rank) <= 20).slice(0, 8),
    ...result.rows.filter((row) => row.rank === null || Number(row.rank) > 20).slice(0, 8),
  ];
  let inserted = 0;
  for (const row of selectedRows) {
    const traitFlags = typeof row.trait_flags_json === "string"
      ? JSON.parse(row.trait_flags_json)
      : (row.trait_flags_json ?? {});
    if (Number(traitFlags.semiconductor ?? 0) === 1 && !directSemiconductorTopic) continue;
    const rank = row.rank === null ? null : Number(row.rank);
    const attentionType = rank !== null && rank <= 20 ? "prediction_support" : "watchlist";
    const matchedTraitKeys = traitKeys.filter((key) => Number(traitFlags[key] ?? 0) === 1);
    if (matchedTraitKeys.length === 0) continue;
    const relevanceScore = Math.min(0.95, 0.38 + matchedTraitKeys.length * 0.17 + (attentionType === "prediction_support" ? 0.18 : 0));
    await client.query(
      `insert into economic_news_stock_attention (topic_id, ticker, attention_type, relevance_score, impact_direction, impact_strength, rationale)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [topicId, row.ticker, attentionType, relevanceScore, attentionDirection(analysis), Math.min(0.95, relevanceScore * Number(analysis.importance ?? 0.4) * Number(analysis.confidence ?? 0.42)), `Matched stock traits: ${matchedTraitKeys.join(", ")}. ${directSemiconductorTopic && Number(traitFlags.semiconductor ?? 0) === 1 ? "Direct semiconductor topic." : ""}`.trim()],
    );
    inserted += 1;
  }
  return inserted;
}

async function persistTopic(client, candidate, analysis, topicDate) {
  const topic = await client.query(
    `insert into economic_news_topic (topic_date, topic_key, title, summary, title_ko, summary_ko, event_stage, source_count, llm_model, confidence, importance, market_bias)
     values ($1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     on conflict (topic_date, topic_key) do update set title = excluded.title, summary = excluded.summary, title_ko = excluded.title_ko, summary_ko = excluded.summary_ko, event_stage = excluded.event_stage, source_count = excluded.source_count, llm_model = excluded.llm_model, confidence = excluded.confidence, importance = excluded.importance, market_bias = excluded.market_bias
     returning topic_id`,
    [topicDate, candidate.key, analysis.title, analysis.summary, analysis.titleKo ?? analysis.title, analysis.summaryKo ?? analysis.summary, analysis.eventStage, candidate.articles.length, analysis.model, analysis.confidence, analysis.importance, analysis.marketBias],
  );
  const topicId = Number(topic.rows[0].topic_id);
  await client.query(`delete from economic_news_topic_article where topic_id = $1`, [topicId]);
  await client.query(`delete from economic_news_factor_impact where topic_id = $1`, [topicId]);
  await client.query(`delete from economic_news_stock_attention where topic_id = $1`, [topicId]);
  if (analysis.model) {
    for (const item of analysis.industryImpacts ?? [])
      await client.query(`insert into economic_news_industry_impact
        (topic_id,naver_sector,direction,relevance,confidence,rationale)
        values($1,$2,$3,$4,$5,$6) on conflict (topic_id,naver_sector) do nothing`,
        [topicId,item.sector,item.direction,item.relevance,item.confidence,item.rationale]);
  }
  for (const article of candidate.articles) {
    const articleId = await upsertArticle(client, article);
    await client.query(`insert into economic_news_topic_article (topic_id, article_id) values ($1, $2) on conflict do nothing`, [topicId, articleId]);
  }
  for (const impact of analysis.impacts) {
    await client.query(
      `insert into economic_news_factor_impact (topic_id, factor_key, direction, expected_start_days, expected_peak_days, expected_duration_days, trigger_condition, rationale, confidence)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [topicId, impact.factorKey, impact.direction, impact.expectedStartDays, impact.expectedPeakDays, impact.expectedDurationDays, impact.triggerCondition, impact.rationale, impact.confidence],
    );
  }
  const stockAttentionCount = await saveStockAttention(client, topicId, candidate, analysis.impacts, analysis);
  return { topicId, stockAttentionCount };
}

async function pruneExpiredNews(client) {
  // Topic-related rows cascade from the daily topic record; unreferenced raw articles need a separate cleanup.
  const expiredTopics = await client.query(
    `delete from economic_news_topic where topic_date < current_date - interval '3 years'`,
  );
  const excludedTopics = await client.query(
    `delete from economic_news_topic
     where position(chr(50868) || chr(49464) in title) > 0
        or position(chr(48324) || chr(51088) in title) > 0
        or lower(title) like '%horoscope%'
        or lower(title) like '%fortune%'
        or lower(title) like '%zodiac%'`,
  );
  const expiredArticles = await client.query(
    `delete from economic_news_article a
     where a.collected_at < current_timestamp - interval '3 years'
       and not exists (select 1 from economic_news_topic_article ta where ta.article_id = a.article_id)`,
  );
  return {
    expiredTopicCount: expiredTopics.rowCount ?? 0,
    excludedTopicCount: excludedTopics.rowCount ?? 0,
    expiredArticleCount: expiredArticles.rowCount ?? 0,
  };
}

async function main() {
  if (!isEnabled()) {
    console.log(JSON.stringify({ status: "disabled", message: "Set NEWS_INTELLIGENCE_ENABLED=true to collect RSS feeds." }));
    return;
  }
  const urls = String(getEnv("NEWS_RSS_URLS", "")).split(",").map((url) => url.trim()).filter(Boolean);
  if (!urls.length) throw new Error("NEWS_RSS_URLS must include at least one RSS URL.");
  const maxItems = Math.max(1, Number(getEnv("NEWS_RSS_MAX_ITEMS_PER_FEED", "30")) || 30);
  const topicLimit = Math.max(1, Number(getEnv("NEWS_TOPIC_LIMIT", "10")) || 10);
  const freshnessHours = Math.max(1, Number(getEnv("NEWS_FRESHNESS_HOURS", "36")) || 36);
  const cutoff = Date.now() - freshnessHours * 60 * 60 * 1000;
  const results = await Promise.allSettled(urls.map(async (url) => parseFeed(await fetchText(url, { headers: { "User-Agent": "stock_anal/1.0 RSS collector" } }), url).slice(0, maxItems)));
  const failures = results.filter((result) => result.status === "rejected").map((result) => String(result.reason));
  if (failures.length === urls.length)
    throw new Error(`All ${urls.length} RSS feeds failed; preserving existing news signals. ${failures[0] ?? ''}`);
  const fetched = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  const unique = new Map();
  for (const article of fetched) {
    article.fingerprint = fingerprint(article);
    if (!unique.has(article.fingerprint)) unique.set(article.fingerprint, article);
  }
  const eligibleArticles = [...unique.values()].filter((article) => {
    const tags = tagsFor(article);
    const publishedAt = article.publishedAt ? Date.parse(article.publishedAt) : NaN;
    return Number.isFinite(publishedAt) && publishedAt >= cutoff && isMarketRelevant(article, tags);
  });
  const groups = new Map();
  for (const article of eligibleArticles) {
    const tags = tagsFor(article);
    const key = topicKey(article, tags);
    const candidate = groups.get(key) ?? { key, tags, articles: [] };
    candidate.articles.push(article);
    groups.set(key, candidate);
  }
  const candidates = [...groups.values()]
    .sort((left, right) => Number(right.tags.includes("semiconductor")) - Number(left.tags.includes("semiconductor")) || String(right.articles[0].publishedAt ?? "").localeCompare(String(left.articles[0].publishedAt ?? "")) || right.articles.length - left.articles.length)
    .slice(0, topicLimit);
  const summary = await withClient(async (client) => {
    await client.query(`create table if not exists economic_news_industry_impact (
      topic_id bigint not null references economic_news_topic(topic_id) on delete cascade,
      naver_sector text not null, direction text not null,
      relevance numeric not null, confidence numeric not null, rationale text,
      first_seen_at timestamptz not null default now(),
      primary key(topic_id,naver_sector))`);
    await client.query(`alter table economic_news_industry_impact
      add column if not exists first_seen_at timestamptz not null default now()`);
    // A new daily briefing supersedes old topic-to-stock links for that publication date.
    await client.query(
      `delete from economic_news_stock_attention a
       using economic_news_topic t
       where t.topic_id = a.topic_id
         and t.topic_date = $1::date`,
      [seoulDate()],
    );
    let stockAttentionCount = 0;
    for (const candidate of candidates) {
      const fallback = fallbackAnalysis(candidate);
      const analysis = await analyzeWithLlm(candidate, fallback);
      // Preserve the publication date so a later nightly job cannot leak a news item into an earlier feature date.
      const latestPublishedAt = candidate.articles
        .map((article) => article.publishedAt)
        .filter(Boolean)
        .sort()
        .at(-1);
      const topicDate = seoulDateFor(latestPublishedAt);
      const persisted = await persistTopic(client, candidate, analysis, topicDate);
      stockAttentionCount += persisted.stockAttentionCount;
    }
    return { stockAttentionCount, ...(await pruneExpiredNews(client)) };
  });
  console.log(JSON.stringify({ status: "ok", feedCount: urls.length, fetchedArticles: fetched.length, deduplicatedArticles: unique.size, eligibleArticles: eligibleArticles.length, freshnessHours, topicCount: candidates.length, stockAttentionCount: summary.stockAttentionCount, expiredTopicCount: summary.expiredTopicCount, excludedTopicCount: summary.excludedTopicCount, expiredArticleCount: summary.expiredArticleCount, failedFeeds: failures.length, failures }, null, 2));
}

main().catch((error) => {
  console.error("[news] refresh failed");
  console.error(error);
  process.exitCode = 1;
}).finally(closePool);
