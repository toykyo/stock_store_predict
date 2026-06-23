import { getEnv } from "../lib/env.mjs";
import { fetchJson } from "../lib/http.mjs";

function isConfigured(value) {
  return Boolean(value) && !String(value).startsWith("your-");
}

const REPORT_CODE_TO_QUARTER = {
  "11011": 4,
  "11012": 2,
  "11013": 1,
  "11014": 3,
};

const FS_DIV_TO_STATEMENT_TYPE = {
  CFS: "consolidated",
  OFS: "separate",
};

const REPORT_TYPE_PATTERNS = [
  { kind: "annual", regex: /사업보고서/i, reportCode: "11011" },
  { kind: "semiannual", regex: /반기보고서/i, reportCode: "11012" },
  { kind: "quarterly", regex: /분기보고서/i, reportCode: null },
];

export const FINANCIAL_ACCOUNT_ALIAS_GROUPS = {
  assets_total: ["자산총계", "총자산", "자산 합계"],
  liabilities_total: ["부채총계", "총부채", "부채 합계"],
  equity_total: ["자본총계", "자본총액", "총자본", "자본 합계", "지배기업 소유주지분"],
  capital_stock: ["자본금", "보통주자본금", "납입자본금"],
  capital_surplus: ["자본잉여금", "주식발행초과금", "주식발행초과금및기타자본잉여금", "기타자본잉여금"],
  retained_earnings: ["이익잉여금", "결손금", "이익잉여금(결손금)", "이익잉여금(누적결손금)"],
  accumulated_oci: ["기타포괄손익누계액", "기타포괄손익누계액(손실)", "기타자본구성요소"],
  current_assets: ["유동자산", "유동자산 합계"],
  current_liabilities: ["유동부채", "유동부채 합계"],
  quick_assets: ["당좌자산"],
  cash_and_equivalents: ["현금및현금성자산", "현금성자산", "현금 및 현금성자산"],
  accounts_receivable: ["매출채권", "매출채권및기타채권", "매출채권및기타유동채권", "외상매출금"],
  inventory: ["재고자산", "상품및제품", "재공품및원재료"],
  accounts_payable: ["매입채무", "매입채무및기타채무", "외상매입금"],
  borrowings_total: ["차입금", "단기차입금및장기차입금", "이자발생부채", "금융부채(차입성)", "사채및차입금"],
  short_term_borrowings: ["단기차입금", "유동성장기차입금", "유동성사채"],
  long_term_borrowings: ["장기차입금", "사채", "비유동차입금"],
  revenue: ["매출액", "영업수익", "수익(매출액)", "순매출액"],
  cogs: ["매출원가", "영업비용 중 매출원가", "제품매출원가"],
  gross_profit: ["매출총이익", "매출총손익"],
  operating_income: ["영업이익", "영업손익", "영업이익(손실)"],
  pre_tax_income: ["법인세비용차감전순이익", "법인세차감전순이익", "세전순이익"],
  net_income: ["당기순이익", "당기순이익(손실)", "분기순이익", "반기순이익", "지배기업소유주지분순이익"],
  interest_expense: ["이자비용", "금융비용 중 이자비용", "지급이자", "이자비용및기타금융비용"],
  depreciation_amortization: ["감가상각비", "무형자산상각비", "감가상각비및무형자산상각비", "감가상각비와상각비"],
  operating_cash_flow: ["영업활동으로인한현금흐름", "영업활동현금흐름", "영업활동순현금흐름"],
  capex: ["유형자산의취득", "무형자산의취득", "유무형자산취득"],
};

function normalizeAccountName(value) {
  return String(value ?? "")
    .replaceAll(/\s+/g, "")
    .replaceAll(/[()]/g, "")
    .trim();
}

function buildRawRowKey(item) {
  return [
    String(item.sj_div ?? "").trim().toLowerCase(),
    String(item.account_id ?? item.account_nm ?? "").trim(),
    normalizeAccountName(item.account_nm),
    normalizeAccountName(item.account_detail),
    String(item.ord ?? "").trim(),
  ].join("|");
}

export function mapFinancialAccountAlias(accountName) {
  const normalized = normalizeAccountName(accountName);
  for (const [key, aliases] of Object.entries(FINANCIAL_ACCOUNT_ALIAS_GROUPS)) {
    if (aliases.some((alias) => normalizeAccountName(alias) === normalized)) {
      return key;
    }
  }

  return null;
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(String(value).replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function getFinancialEndpoint() {
  return getEnv("DART_FINANCIAL_STATEMENT_ENDPOINT", "/fnlttSinglAcntAll.json");
}

function inferQuarter(reportCode) {
  return REPORT_CODE_TO_QUARTER[reportCode] ?? 0;
}

function inferStatementType(fsDiv) {
  return FS_DIV_TO_STATEMENT_TYPE[fsDiv] ?? (String(fsDiv ?? "").toLowerCase() || "unknown");
}

function parseReportPeriod(reportName) {
  const text = String(reportName ?? "");
  const matched = text.match(/(\d{4})\.(\d{2})/);
  if (!matched) {
    return { year: null, month: null };
  }

  return {
    year: Number(matched[1]),
    month: Number(matched[2]),
  };
}

export function inferFinancialReportRequest(reportName, filedDate = null) {
  const text = String(reportName ?? "").trim();
  if (!text) {
    return null;
  }

  const reportType = REPORT_TYPE_PATTERNS.find((pattern) => pattern.regex.test(text));
  if (!reportType) {
    return null;
  }

  const period = parseReportPeriod(text);
  const filed = filedDate ? new Date(`${String(filedDate).slice(0, 10)}T00:00:00+09:00`) : null;

  let businessYear = Number.isFinite(period.year) ? period.year : null;
  let reportCode = reportType.reportCode;

  if (reportType.kind === "quarterly") {
    if (period.month === 3) {
      reportCode = "11013";
    } else if (period.month === 9) {
      reportCode = "11014";
    } else if (filed) {
      const filedMonth = filed.getMonth() + 1;
      reportCode = filedMonth <= 6 ? "11013" : "11014";
    }
  }

  if (!businessYear && filed) {
    const filedYear = filed.getFullYear();
    if (reportType.kind === "annual") {
      businessYear = filedYear - 1;
    } else {
      businessYear = filedYear;
    }
  }

  if (!businessYear || !reportCode) {
    return null;
  }

  return {
    businessYear,
    reportCode,
    reportKind: reportType.kind,
  };
}

function inferReportDate(businessYear, quarter) {
  const year = Number(businessYear);
  if (!Number.isFinite(year) || year <= 0) {
    return null;
  }

  switch (quarter) {
    case 1:
      return `${year}-03-31`;
    case 2:
      return `${year}-06-30`;
    case 3:
      return `${year}-09-30`;
    case 4:
      return `${year}-12-31`;
    default:
      return `${year}-12-31`;
  }
}

async function fetchDartFinancialStatementPage({ apiKey, baseUrl, corpCode, businessYear, reportCode, fsDiv }) {
  const url = new URL(`${baseUrl}${getFinancialEndpoint()}`);
  url.searchParams.set("crtfc_key", apiKey);
  url.searchParams.set("corp_code", corpCode);
  url.searchParams.set("bsns_year", String(businessYear));
  url.searchParams.set("reprt_code", reportCode);
  url.searchParams.set("fs_div", fsDiv);

  return fetchJson(url.toString());
}

export async function collectDartFinancialStatementRaw({
  ticker,
  corpCode,
  businessYear,
  reportCode,
  fsDiv = "CFS",
  disclosedAt = null,
}) {
  const apiKey = getEnv("DART_API_KEY");
  const baseUrl = getEnv("DART_BASE_URL", "https://opendart.fss.or.kr/api");

  if (!isConfigured(apiKey)) {
    return {
      collector: "collectDartFinancialStatementRaw",
      status: "blocked",
      detail: "DART_API_KEY is missing.",
      source: baseUrl,
      rows: [],
    };
  }

  if (!ticker || !corpCode || !businessYear || !reportCode || !disclosedAt) {
    return {
      collector: "collectDartFinancialStatementRaw",
      status: "blocked",
      detail: "ticker, corpCode, businessYear, reportCode, and disclosedAt are required.",
      source: baseUrl,
      rows: [],
    };
  }

  const payload = await fetchDartFinancialStatementPage({
    apiKey,
    baseUrl,
    corpCode,
    businessYear,
    reportCode,
    fsDiv,
  });

  if (payload.status && payload.status !== "000" && payload.status !== "013") {
    throw new Error(`DART financial API returned ${payload.status}: ${payload.message ?? "unknown error"}`);
  }

  const list = payload.list ?? [];
  const fiscalQuarter = inferQuarter(reportCode);
  const fallbackReportDate = inferReportDate(businessYear, fiscalQuarter);
  const rows = list.map((item) => ({
    ticker,
    corp_code: corpCode,
    report_code: reportCode,
    report_name: item.reprt_nm ? String(item.reprt_nm).trim() : null,
    fiscal_year: Number(businessYear),
    fiscal_quarter: fiscalQuarter,
    statement_type: inferStatementType(fsDiv),
    fs_type: item.sj_div ? String(item.sj_div).trim().toLowerCase() : "unknown",
    report_date: fallbackReportDate,
    disclosed_at: disclosedAt,
    currency: item.currency ? String(item.currency).trim() : null,
    raw_row_key: buildRawRowKey(item),
    account_id: String(item.account_id ?? item.account_nm ?? "").trim(),
    account_name: String(item.account_nm ?? "").trim(),
    account_name_en: item.account_nm_en ? String(item.account_nm_en).trim() : null,
    account_detail: item.account_detail ? String(item.account_detail).trim() : null,
    line_order: toNumber(item.ord),
    amount_current: toNumber(item.thstrm_amount),
    amount_prior: toNumber(item.frmtrm_amount),
    amount_prior_year: toNumber(item.bfefrmtrm_amount),
    source_payload_json: item,
    mapped_alias_key: mapFinancialAccountAlias(item.account_nm),
  }));

  return {
    collector: "collectDartFinancialStatementRaw",
    status: rows.length > 0 ? "completed" : "empty",
    detail: `Collected ${rows.length} DART financial rows for ${ticker} ${businessYear}/${reportCode}/${fsDiv}.`,
    source: baseUrl,
    rows,
  };
}
