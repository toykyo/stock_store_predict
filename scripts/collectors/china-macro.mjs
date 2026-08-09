import { getEnv } from "../lib/env.mjs";
import { asDecimalPercent, fetchJson, fetchText, minusDays } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isChinaMacroEnabled() {
  return String(getEnv("CHINA_MACRO_ENABLED", "false")).toLowerCase() === "true";
}

function normalizeWhitespace(value) {
  return String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;| /g, " ")
    .replace(/&rsquo;|&#8217;|’/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function toAbsoluteUrl(url, baseUrl = "https://www.stats.gov.cn/english/PressRelease/index_1.html") {
  if (!url) {
    return null;
  }

  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  return new URL(url, baseUrl).toString();
}

function parseIsoDate(value) {
  const matched = String(value ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : null;
}

function getNbsPressReleaseIndexUrls() {
  const pageCount = Math.max(1, Number(getEnv("CHINA_MACRO_NBS_MAX_PAGES", "24")) || 24);
  const baseUrl = getEnv(
    "CHINA_MACRO_NBS_PRESS_RELEASE_BASE_URL",
    "https://www.stats.gov.cn/english/PressRelease",
  ).replace(/\/$/, "");

  return Array.from({ length: pageCount }, (_, index) => `${baseUrl}/index_${index + 1}.html`);
}

function extractPmiEntriesFromIndexHtml(html, indexUrl) {
  const matches = [
    ...html.matchAll(
      /<a[^>]+href="([^"]+)"[^>]*>\s*(?:\d+\.)?\s*([^<]*Purchasing Managers[^<]*Index for ([A-Za-z]+) (\d{4}))\s*<\/a>\s*<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/gi,
    ),
  ];

  return matches.map((match) => ({
    url: toAbsoluteUrl(match[1], indexUrl),
    titleText: match[2],
    titleMonth: match[3],
    titleYear: match[4],
    releaseDate: match[5],
  }));
}

function extractSingleReleaseEntriesFromIndexHtml(html, indexUrl, titlePattern) {
  const itemBlocks = [...html.matchAll(/<li>\s*<a[\s\S]*?<\/li>/gsi)].map((match) => match[0]);

  return itemBlocks
    .map((block) => {
      const hrefMatch = block.match(/href="([^"]+)"/i);
      const titleMatch = block.match(/title="([^"]+)"/i);
      const dateMatch = block.match(/<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/i);

      return {
        url: toAbsoluteUrl(hrefMatch?.[1] ?? null, indexUrl),
        titleText: titleMatch?.[1] ?? null,
        releaseDate: dateMatch?.[1] ?? null,
      };
    })
    .filter((entry) => entry.titleText && titlePattern.test(entry.titleText));
}

async function findLatestPmiRelease(tradeDate) {
  const indexUrls = getNbsPressReleaseIndexUrls();

  for (const indexUrl of indexUrls) {
    const html = await fetchText(indexUrl);
    const entries = extractPmiEntriesFromIndexHtml(html, indexUrl)
      .filter((entry) => entry.releaseDate && entry.releaseDate <= tradeDate)
      .sort((left, right) => right.releaseDate.localeCompare(left.releaseDate));

    if (entries.length > 0) {
      return {
        ...entries[0],
        indexUrl,
      };
    }
  }

  return null;
}

async function findLatestNbsRelease(tradeDate, titlePattern) {
  const indexUrl = `${getEnv(
    "CHINA_MACRO_NBS_PRESS_RELEASE_BASE_URL",
    "https://www.stats.gov.cn/english/PressRelease",
  ).replace(/\/$/, "")}/index.html`;
  const html = await fetchText(indexUrl);
  const entries = extractSingleReleaseEntriesFromIndexHtml(html, indexUrl, titlePattern)
    .filter((entry) => entry.releaseDate && entry.releaseDate <= tradeDate)
    .sort((left, right) => right.releaseDate.localeCompare(left.releaseDate));

  return entries[0] ?? null;
}

function extractManufacturingPmi(text) {
  const matched = text.match(
    /manufacturing industry was\s+(-?\d+(?:\.\d+)?)%/i,
  );
  return matched ? toNumber(matched[1]) : null;
}

function extractNonManufacturingPmi(text) {
  const matched = text.match(
    /non-manufacturing business activity index was\s+(-?\d+(?:\.\d+)?)%/i,
  );
  return matched ? toNumber(matched[1]) : null;
}

async function collectNbsPmi(tradeDate) {
  const release = await findLatestPmiRelease(tradeDate);
  if (!release?.url) {
    return {
      row: {},
      detail: "NBS PMI release not found or index page is protected.",
      releaseDate: null,
      releaseUrl: null,
    };
  }

  const releaseHtml = await fetchText(release.url);
  if (/Please enable JavaScript and refresh the page\./i.test(releaseHtml)) {
    return {
      row: {},
      detail: `NBS PMI release page returned JavaScript challenge. release_date=${release.releaseDate} url=${release.url}`,
      releaseDate: release.releaseDate,
      releaseUrl: release.url,
    };
  }
  const releaseText = normalizeWhitespace(releaseHtml);
  const manufacturingPmi = extractManufacturingPmi(releaseText);
  const nonManufacturingPmi = extractNonManufacturingPmi(releaseText);

  return {
    row: {
      china_pmi_manufacturing: manufacturingPmi ?? undefined,
      china_pmi_non_manufacturing: nonManufacturingPmi ?? undefined,
    },
    detail: `NBS PMI release parsed. release_date=${release.releaseDate} url=${release.url}`,
    releaseDate: release.releaseDate,
    releaseUrl: release.url,
  };
}

function extractChinaCpiYoy(text) {
  const matched = text.match(/Consumer Price Index \(CPI\) increased by\s+(-?\d+(?:\.\d+)?)% year on year/i);
  return matched ? toNumber(matched[1]) : null;
}

function extractChinaPpiYoy(text) {
  const matched = text.match(/producer price index for industrial products \(PPI\) increased by\s+(-?\d+(?:\.\d+)?)% year on year/i);
  return matched ? toNumber(matched[1]) : null;
}

function extractChinaIndustrialProductionYoy(text) {
  const matched = text.match(
    /value added of industrial enterprises above the designated size increased by\s+(-?\d+(?:\.\d+)?)%\s+year on year/i,
  );
  return matched ? toNumber(matched[1]) : null;
}

function extractChinaRetailSalesYoy(text) {
  const matched = text.match(
    /total retail sales of consumer goods (?:was|were)[^.]*?up by\s+(-?\d+(?:\.\d+)?)%\s+year on year/i,
  );
  return matched ? toNumber(matched[1]) : null;
}

async function collectNbsCpiPpi(tradeDate) {
  const [cpiRelease, ppiRelease] = await Promise.all([
    findLatestNbsRelease(tradeDate, /Consumer Price Index/i),
    findLatestNbsRelease(tradeDate, /Industrial Producer Price Indexes/i),
  ]);

  const row = {};
  const detailParts = [];

  if (cpiRelease?.url) {
    const cpiHtml = await fetchText(cpiRelease.url);
    const cpiText = normalizeWhitespace(cpiHtml);
    const cpiYoy = extractChinaCpiYoy(cpiText);
    if (cpiYoy !== null) {
      row.china_cpi_yoy = asDecimalPercent(cpiYoy);
    }
    detailParts.push(`cpi_release=${cpiRelease.releaseDate} url=${cpiRelease.url}`);
  } else {
    detailParts.push("cpi_release=not_found");
  }

  if (ppiRelease?.url) {
    const ppiHtml = await fetchText(ppiRelease.url);
    const ppiText = normalizeWhitespace(ppiHtml);
    const ppiYoy = extractChinaPpiYoy(ppiText);
    if (ppiYoy !== null) {
      row.china_ppi_yoy = asDecimalPercent(ppiYoy);
    }
    detailParts.push(`ppi_release=${ppiRelease.releaseDate} url=${ppiRelease.url}`);
  } else {
    detailParts.push("ppi_release=not_found");
  }

  return {
    row,
    detail: `NBS CPI/PPI parsed. ${detailParts.join(" | ")}`,
  };
}

async function collectNbsIndustrialRetail(tradeDate) {
  const release = await findLatestNbsRelease(
    tradeDate,
    /Industrial Production Performance|Total Retail Sales of Consumer Goods/i,
  );

  if (!release?.url) {
    return {
      row: {},
      detail: "NBS industrial production / retail sales release not found.",
    };
  }

  const html = await fetchText(release.url);
  const text = normalizeWhitespace(html);
  const industrialProductionYoy = extractChinaIndustrialProductionYoy(text);
  const retailSalesYoy = extractChinaRetailSalesYoy(text);

  const row = {};
  if (industrialProductionYoy !== null) {
    row.china_industrial_production_yoy = asDecimalPercent(industrialProductionYoy);
  }
  if (retailSalesYoy !== null) {
    row.china_retail_sales_yoy = asDecimalPercent(retailSalesYoy);
  }

  return {
    row,
    detail: `NBS industrial/retail parsed. release_date=${release.releaseDate} url=${release.url}`,
  };
}

async function fetchFredObservation(seriesId, tradeDate) {
  const apiKey = getEnv("FRED_API_KEY");
  const baseUrl = getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred");
  if (!isConfigured(apiKey) || !seriesId) {
    return null;
  }

  const observationStart = minusDays(tradeDate, 90);
  const url = new URL(`${baseUrl}/series/observations`);
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", observationStart);
  url.searchParams.set("observation_end", tradeDate);
  url.searchParams.set("sort_order", "desc");

  const payload = await fetchJson(url.toString());
  const observation = (payload.observations ?? []).find((item) => item.value !== ".");
  if (!observation) {
    return null;
  }

  const value = toNumber(observation.value);
  if (value === null) {
    return null;
  }

  return {
    value,
    observationDate: observation.date,
  };
}

async function fetchFredObservationSafe(label, seriesId, tradeDate, failures) {
  if (!seriesId) {
    return null;
  }

  try {
    return await fetchFredObservation(seriesId, tradeDate);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${label}=${message}`);
    return null;
  }
}

function readManualValue(name) {
  const value = getEnv(name, "");
  return value === "" || value === null ? null : toNumber(value);
}

function buildManualRow(tradeDate) {
  return {
    trade_date: tradeDate,
    china_pmi_manufacturing: readManualValue("CHINA_MACRO_MANUAL_PMI_MANUFACTURING") ?? undefined,
    china_pmi_non_manufacturing: readManualValue("CHINA_MACRO_MANUAL_PMI_NON_MANUFACTURING") ?? undefined,
    china_cpi_yoy: readManualValue("CHINA_MACRO_MANUAL_CPI_YOY") ?? undefined,
    china_ppi_yoy: readManualValue("CHINA_MACRO_MANUAL_PPI_YOY") ?? undefined,
    china_usdcny_close: readManualValue("CHINA_MACRO_MANUAL_USDCNY_CLOSE") ?? undefined,
    china_industrial_production_yoy: readManualValue("CHINA_MACRO_MANUAL_INDUSTRIAL_PRODUCTION_YOY") ?? undefined,
    china_retail_sales_yoy: readManualValue("CHINA_MACRO_MANUAL_RETAIL_SALES_YOY") ?? undefined,
    collected_at: new Date().toISOString(),
  };
}

function hasAnyRowValue(row) {
  return [
    row.china_pmi_manufacturing,
    row.china_pmi_non_manufacturing,
    row.china_cpi_yoy,
    row.china_ppi_yoy,
    row.china_usdcny_close,
    row.china_industrial_production_yoy,
    row.china_retail_sales_yoy,
  ].some((value) => value !== undefined && value !== null);
}

export async function collectChinaMacroFactors(tradeDate) {
  if (!isChinaMacroEnabled()) {
    return {
      collector: "collectChinaMacroFactors",
      status: "planned",
      detail: "CHINA_MACRO_ENABLED is false.",
      source: "disabled",
      row: null,
    };
  }

  const sourceMode = String(getEnv("CHINA_MACRO_SOURCE_MODE", "manual_env")).toLowerCase();

  if (sourceMode === "manual_env") {
    if (String(getEnv("CHINA_MACRO_MANUAL_INPUT_ENABLED", "false")).toLowerCase() !== "true") {
      return {
        collector: "collectChinaMacroFactors",
        status: "planned",
        detail: "Manual China macro input is disabled. Configure an automated source instead.",
        source: "manual_env_disabled",
        row: null,
      };
    }

    const row = buildManualRow(tradeDate);
    return {
      collector: "collectChinaMacroFactors",
      status: hasAnyRowValue(row) ? "completed" : "empty",
      detail: hasAnyRowValue(row)
        ? "China macro manual values collected from environment."
        : "China macro manual values are empty.",
      source: "manual_env",
      row: hasAnyRowValue(row) ? row : null,
    };
  }

  if (!["fred", "nbs_fred_hybrid"].includes(sourceMode)) {
    return {
      collector: "collectChinaMacroFactors",
      status: "blocked",
      detail: `Unsupported CHINA_MACRO_SOURCE_MODE: ${sourceMode}`,
      source: sourceMode,
      row: null,
    };
  }

  const apiKey = getEnv("FRED_API_KEY");
  if (!isConfigured(apiKey)) {
    return {
      collector: "collectChinaMacroFactors",
      status: "blocked",
      detail: "FRED_API_KEY is missing for china macro collection.",
      source: getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred"),
      row: null,
    };
  }

  const failures = [];
  let pmiRow = {};
  let pmiDetail = null;
  let pmiBlocked = false;
  let cpiPpiRow = {};
  let cpiPpiDetail = null;
  let cpiPpiBlocked = false;
  let industrialRetailRow = {};
  let industrialRetailDetail = null;
  let industrialRetailBlocked = false;

  if (sourceMode === "nbs_fred_hybrid") {
    try {
      const pmiResult = await collectNbsPmi(tradeDate);
      pmiRow = pmiResult.row ?? {};
      pmiDetail = pmiResult.detail;
      pmiBlocked = !pmiRow.china_pmi_manufacturing || !pmiRow.china_pmi_non_manufacturing;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`china_pmi=${message}`);
      pmiBlocked = true;
    }

    try {
      const cpiPpiResult = await collectNbsCpiPpi(tradeDate);
      cpiPpiRow = cpiPpiResult.row ?? {};
      cpiPpiDetail = cpiPpiResult.detail;
      cpiPpiBlocked = !cpiPpiRow.china_cpi_yoy || !cpiPpiRow.china_ppi_yoy;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`china_cpi_ppi=${message}`);
      cpiPpiBlocked = true;
    }

    try {
      const industrialRetailResult = await collectNbsIndustrialRetail(tradeDate);
      industrialRetailRow = industrialRetailResult.row ?? {};
      industrialRetailDetail = industrialRetailResult.detail;
      industrialRetailBlocked =
        !industrialRetailRow.china_industrial_production_yoy || !industrialRetailRow.china_retail_sales_yoy;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`china_industrial_retail=${message}`);
      industrialRetailBlocked = true;
    }
  }

  const manufacturingPmi = await fetchFredObservationSafe(
    "china_pmi_manufacturing",
    getEnv("CHINA_MACRO_PMI_MANUFACTURING_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const nonManufacturingPmi = await fetchFredObservationSafe(
    "china_pmi_non_manufacturing",
    getEnv("CHINA_MACRO_PMI_NON_MANUFACTURING_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const cpiYoy = await fetchFredObservationSafe(
    "china_cpi_yoy",
    getEnv("CHINA_MACRO_CPI_YOY_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const ppiYoy = await fetchFredObservationSafe(
    "china_ppi_yoy",
    getEnv("CHINA_MACRO_PPI_YOY_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const usdCny = await fetchFredObservationSafe(
    "china_usdcny_close",
    getEnv("CHINA_MACRO_USDCNY_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const industrialProductionYoy = await fetchFredObservationSafe(
    "china_industrial_production_yoy",
    getEnv("CHINA_MACRO_INDUSTRIAL_PRODUCTION_YOY_SERIES_ID", ""),
    tradeDate,
    failures,
  );
  const retailSalesYoy = await fetchFredObservationSafe(
    "china_retail_sales_yoy",
    getEnv("CHINA_MACRO_RETAIL_SALES_YOY_SERIES_ID", ""),
    tradeDate,
    failures,
  );

  const row = {
    trade_date: tradeDate,
    china_pmi_manufacturing: pmiRow.china_pmi_manufacturing ?? manufacturingPmi?.value,
    china_pmi_non_manufacturing: pmiRow.china_pmi_non_manufacturing ?? nonManufacturingPmi?.value,
    china_cpi_yoy: cpiPpiRow.china_cpi_yoy ?? (cpiYoy ? asDecimalPercent(cpiYoy.value) : undefined),
    china_ppi_yoy: cpiPpiRow.china_ppi_yoy ?? (ppiYoy ? asDecimalPercent(ppiYoy.value) : undefined),
    china_usdcny_close: usdCny?.value,
    china_industrial_production_yoy:
      industrialRetailRow.china_industrial_production_yoy ?? (industrialProductionYoy ? asDecimalPercent(industrialProductionYoy.value) : undefined),
    china_retail_sales_yoy:
      industrialRetailRow.china_retail_sales_yoy ?? (retailSalesYoy ? asDecimalPercent(retailSalesYoy.value) : undefined),
    collected_at: new Date().toISOString(),
  };

  const detailParts = [];
  if (manufacturingPmi) {
    detailParts.push(`mfg_pmi_fred=${manufacturingPmi.observationDate}`);
  }
  if (nonManufacturingPmi) {
    detailParts.push(`non_mfg_pmi_fred=${nonManufacturingPmi.observationDate}`);
  }
  if (pmiDetail) {
    detailParts.push(pmiDetail);
  }
  if (cpiPpiDetail) {
    detailParts.push(cpiPpiDetail);
  }
  if (industrialRetailDetail) {
    detailParts.push(industrialRetailDetail);
  }
  if (cpiYoy) {
    detailParts.push(`cpi_fred=${cpiYoy.observationDate}`);
  }
  if (ppiYoy) {
    detailParts.push(`ppi_fred=${ppiYoy.observationDate}`);
  }
  if (usdCny) {
    detailParts.push(`usdcny_fred=${usdCny.observationDate}`);
  }
  if (industrialProductionYoy) {
    detailParts.push(`industrial_prod_fred=${industrialProductionYoy.observationDate}`);
  }
  if (retailSalesYoy) {
    detailParts.push(`retail_sales_fred=${retailSalesYoy.observationDate}`);
  }
  if (failures.length > 0) {
    detailParts.push(`failures=${failures.join(" | ")}`);
  }

  return {
    collector: "collectChinaMacroFactors",
    status: hasAnyRowValue(row)
      ? pmiBlocked || cpiPpiBlocked || industrialRetailBlocked || failures.length > 0
        ? "warning"
        : "completed"
      : failures.length > 0 || pmiBlocked || cpiPpiBlocked || industrialRetailBlocked
        ? "warning"
        : "empty",
    detail: detailParts.length > 0
      ? `China macro factors collected. source_mode=${sourceMode} ${detailParts.join(" | ")}`
      : `China macro factors returned no usable rows. source_mode=${sourceMode}`,
    source: getEnv("FRED_BASE_URL", "https://api.stlouisfed.org/fred"),
    row: hasAnyRowValue(row) ? row : null,
  };
}
