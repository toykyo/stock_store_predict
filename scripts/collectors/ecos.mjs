import { getEnv } from "../lib/env.mjs";
import { asDecimalPercent, computeReturn, fetchJson, minusDays, toCompactDate } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !value.startsWith("your-");
}

function minusMonths(dateText, months) {
  const date = new Date(`${dateText}T00:00:00+09:00`);
  date.setMonth(date.getMonth() - months);
  return date.toISOString().slice(0, 10);
}

function toCompactMonth(dateText) {
  return dateText.replaceAll("-", "").slice(0, 6);
}

function shiftYearMonth(yearMonth, deltaYears) {
  const year = Number(yearMonth.slice(0, 4));
  const month = yearMonth.slice(4, 6);
  return `${String(year + deltaYears).padStart(4, "0")}${month}`;
}

function buildEcosUrl({
  statCode,
  cycle = "D",
  itemCode1 = "?",
  itemCode2 = "?",
  itemCode3 = "?",
  tradeDate,
  apiKey,
  lookbackPeriods = null,
}) {
  const baseUrl = getEnv("ECOS_BASE_URL", "https://ecos.bok.or.kr/api");
  const normalizedCycle = String(cycle || "D").toUpperCase();
  const start =
    normalizedCycle === "M"
      ? toCompactMonth(minusMonths(tradeDate, Number.isFinite(lookbackPeriods) ? lookbackPeriods : 18))
      : toCompactDate(minusDays(tradeDate, Number.isFinite(lookbackPeriods) ? lookbackPeriods : 10));
  const end = normalizedCycle === "M" ? toCompactMonth(tradeDate) : toCompactDate(tradeDate);
  return `${baseUrl}/StatisticSearch/${apiKey}/json/kr/1/200/${statCode}/${normalizedCycle}/${start}/${end}/${itemCode1}/${itemCode2}/${itemCode3}`;
}

async function fetchEcosSeries(config, tradeDate, apiKey) {
  if (!config.statCode || !config.itemCode1) {
    return null;
  }

  const url = buildEcosUrl({ ...config, tradeDate, apiKey });
  const payload = await fetchJson(url);
  const rows = payload?.StatisticSearch?.row ?? [];
  const normalized = rows
    .map((row) => ({
      time: String(row.TIME ?? ""),
      value: Number(row.DATA_VALUE),
      unit: row.UNIT_NAME ?? null,
    }))
    .filter((row) => row.time && Number.isFinite(row.value))
    .sort((left, right) => left.time.localeCompare(right.time));

  const currentRow = normalized.at(-1);
  const previousRow = normalized.length > 1 ? normalized.at(-2) : null;

  if (!currentRow || !Number.isFinite(currentRow.value)) {
    return null;
  }

  let previousYear = null;
  if (String(config.cycle || "D").toUpperCase() === "M" && currentRow.time.length >= 6) {
    const targetTime = shiftYearMonth(currentRow.time.slice(0, 6), -1);
    previousYear = normalized.find((row) => row.time.slice(0, 6) === targetTime) ?? null;
  }

  return {
    current: currentRow.value,
    previous: previousRow?.value ?? null,
    previousYear: previousYear?.value ?? null,
    observedTime: currentRow.time,
    unit: currentRow.unit,
  };
}

function getEcosSeriesConfig(prefix, defaults = {}) {
  return {
    statCode: getEnv(`${prefix}_STAT_CODE`, defaults.statCode ?? ""),
    cycle: getEnv(`${prefix}_CYCLE`, defaults.cycle ?? "D"),
    itemCode1: getEnv(`${prefix}_ITEM_CODE1`, defaults.itemCode1 ?? ""),
    itemCode2: getEnv(`${prefix}_ITEM_CODE2`, defaults.itemCode2 ?? "?"),
    itemCode3: getEnv(`${prefix}_ITEM_CODE3`, defaults.itemCode3 ?? "?"),
    lookbackPeriods: Number(getEnv(`${prefix}_LOOKBACK_PERIODS`, String(defaults.lookbackPeriods ?? ""))) || defaults.lookbackPeriods,
  };
}

export async function collectEcosFactors(tradeDate) {
  const apiKey = getEnv("ECOS_API_KEY");
  if (!isConfigured(apiKey)) {
    return {
      collector: "collectEcosFactors",
      status: "blocked",
      detail: "ECOS_API_KEY is missing.",
      source: getEnv("ECOS_BASE_URL", "https://ecos.bok.or.kr/api"),
      row: null,
    };
  }

  const usdkrw = await fetchEcosSeries(getEcosSeriesConfig("ECOS_USDKRW"), tradeDate, apiKey);
  const kr10y = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR10Y"), tradeDate, apiKey);
  const kr3y = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR3Y"), tradeDate, apiKey);
  const krCorporateAa = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR_CORPORATE_AA_3Y", { statCode: "817Y002", itemCode1: "010300000" }), tradeDate, apiKey);
  const krTreasury3y = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR_TREASURY_3Y", { statCode: "817Y002", itemCode1: "010200000" }), tradeDate, apiKey);
  const krCp91d = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR_CP_91D", { statCode: "817Y002", itemCode1: "010503000" }), tradeDate, apiKey);
  const krBaseRate = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_BASE_RATE", { statCode: "722Y001", itemCode1: "0101000" }),
    tradeDate,
    apiKey,
  );
  const krCpi = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_CPI", { statCode: "901Y009", cycle: "M", itemCode1: "0", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );
  const krM2 = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_M2", { statCode: "161Y005", cycle: "M", itemCode1: "BBHS00", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );
  const krExport = await fetchEcosSeries(getEcosSeriesConfig("ECOS_KR_EXPORT", { cycle: "M", lookbackPeriods: 18 }), tradeDate, apiKey);
  const krConsumerSentiment = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_CONSUMER_SENTIMENT", { cycle: "M", itemCode2: "99988", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );
  const krLeadingIndex = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_LEADING_INDEX", { cycle: "M", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );
  const krUnemployment = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_UNEMPLOYMENT", { cycle: "M", itemCode2: "I28B", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );
  const krManufacturingBsi = await fetchEcosSeries(
    getEcosSeriesConfig("ECOS_KR_MANUFACTURING_BSI", { cycle: "M", itemCode2: "C0000", lookbackPeriods: 18 }),
    tradeDate,
    apiKey,
  );

  return {
    collector: "collectEcosFactors",
    status:
      usdkrw ||
      kr10y ||
      kr3y ||
      krCorporateAa || krTreasury3y || krCp91d ||
      krBaseRate ||
      krCpi ||
      krM2 ||
      krExport ||
      krConsumerSentiment ||
      krLeadingIndex ||
      krUnemployment ||
      krManufacturingBsi
        ? "completed"
        : "empty",
    detail: "ECOS factors collected.",
    source: getEnv("ECOS_BASE_URL", "https://ecos.bok.or.kr/api"),
    row: {
      trade_date: tradeDate,
      usdkrw_close: usdkrw?.current,
      usdkrw_return_1d: usdkrw ? computeReturn(usdkrw.current, usdkrw.previous) : undefined,
      kr_10y_yield: kr10y ? asDecimalPercent(kr10y.current) : undefined,
      kr_3y_yield: kr3y ? asDecimalPercent(kr3y.current) : undefined,
      kr_credit_spread_aa_minus_3y: krCorporateAa && krTreasury3y ? asDecimalPercent(krCorporateAa.current - krTreasury3y.current) : undefined,
      kr_cp_91d_rate: krCp91d ? asDecimalPercent(krCp91d.current) : undefined,
      kr_base_rate: krBaseRate ? asDecimalPercent(krBaseRate.current) : undefined,
      kr_cpi_yoy: krCpi ? computeReturn(krCpi.current, krCpi.previousYear) : undefined,
      kr_m2_yoy: krM2 ? computeReturn(krM2.current, krM2.previousYear) : undefined,
      kr_term_spread_10y_3y: kr10y && kr3y ? asDecimalPercent(kr10y.current - kr3y.current) : undefined,
      kr_export_yoy: krExport ? computeReturn(krExport.current, krExport.previousYear) : undefined,
      kr_consumer_sentiment: krConsumerSentiment?.current,
      kr_leading_index_cycle: krLeadingIndex?.current,
      kr_unemployment_rate: krUnemployment ? asDecimalPercent(krUnemployment.current) : undefined,
      kr_manufacturing_bsi: krManufacturingBsi?.current,
      collected_at: new Date().toISOString(),
    },
  };
}
