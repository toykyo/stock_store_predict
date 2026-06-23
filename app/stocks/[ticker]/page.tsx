import Link from "next/link";
import { notFound } from "next/navigation";

import { getStockDetail } from "../../monitoring/data";
import {
  formatDate,
  formatFinancialReasonSummary,
  formatFinancialRiskScore,
  formatPercent,
  formatRatio,
  getFinancialJudgementLabel,
  getFinancialJudgementTone,
} from "../../monitoring/shared";
import { StockChart } from "./stock-chart";

const METRIC_LABELS: Record<string, string> = {
  stock_return_1d: "1일 수익률",
  stock_return_5d: "5일 수익률",
  stock_return_20d: "20일 수익률",
  stock_volatility_20d: "20일 변동성",
  trading_value_ratio_5d: "5일 평균 대비 거래대금 비율",
  market_cap_log: "시가총액 로그값",
  stock_turnover_ratio: "회전율",
  relative_volume_5d: "5일 상대 거래량",
  relative_volume_20d: "20일 상대 거래량",
  price_vs_ma20: "20일 이동평균 대비 괴리율",
  price_vs_ma60: "60일 이동평균 대비 괴리율",
  price_distance_from_20d_high: "20일 고점 대비 거리",
  price_distance_from_60d_high: "60일 고점 대비 거리",
  relative_strength_vs_sector_20d: "섹터 대비 20일 상대강도",
  stock_rank_in_sector_by_return_5d: "섹터 내 5일 수익률 순위",
  investor_net_buy_foreign_ratio_1d: "외국인 1일 순매수 비율",
  investor_net_buy_foreign_ratio_5d: "외국인 5일 순매수 비율",
  investor_net_buy_foreign_ratio_20d: "외국인 20일 순매수 비율",
  investor_net_buy_inst_ratio_1d: "기관 1일 순매수 비율",
  investor_net_buy_inst_ratio_5d: "기관 5일 순매수 비율",
  investor_net_buy_inst_ratio_20d: "기관 20일 순매수 비율",
  investor_net_buy_retail_ratio_1d: "개인 1일 순매수 비율",
  investor_net_buy_retail_ratio_5d: "개인 5일 순매수 비율",
  investor_net_buy_retail_ratio_20d: "개인 20일 순매수 비율",
  foreign_ownership_rate: "외국인 보유 비율",
  foreign_ownership_rate_change_1d: "외국인 보유 비율 1일 변화",
  foreign_ownership_rate_change_5d: "외국인 보유 비율 5일 변화",
  short_sale_trade_weight_1d: "공매도 거래 비중",
  short_sale_trade_weight_change_5d: "공매도 거래 비중 5일 변화",
  program_net_buy_ratio_1d: "프로그램 순매수 비율",
  program_trade_ratio_1d: "프로그램 거래 비율",
  theme_count_10d: "10일 내 연결 테마 수",
  top_theme_profit_rate_10d: "대표 테마 10일 수익률",
  total_disclosure_count_1d: "1일 전체 공시 수",
  periodic_disclosure_count_1d: "1일 정기 공시 수",
  major_issue_disclosure_count_1d: "1일 주요사항 공시 수",
  issuance_disclosure_count_1d: "1일 발행 공시 수",
  equity_disclosure_count_1d: "1일 지분 공시 수",
  other_disclosure_count_1d: "1일 기타 공시 수",
  is_earnings_disclosure_day: "실적 공시일 여부",
  is_capital_raise_disclosure_day: "자금조달 공시일 여부",
  is_order_contract_disclosure_day: "수주 공시일 여부",
  is_major_corporate_action_day: "주요 기업행위 공시일 여부",
  sector_return_1d: "섹터 1일 수익률",
  sector_return_5d: "섹터 5일 수익률",
  sector_breadth_ratio: "섹터 상승 종목 비율",
  excess_vs_sector_1d: "섹터 대비 1일 초과수익",
  excess_vs_sector_5d: "섹터 대비 5일 초과수익",
  kospi_return_1d: "코스피 1일 수익률",
  kosdaq_return_1d: "코스닥 1일 수익률",
  kosdaq_excess_return_vs_kospi: "코스닥-코스피 초과수익",
  usdkrw_return_1d: "원달러 환율 1일 변화율",
  dxy_close: "달러인덱스 종가",
  kr_10y_yield: "국고채 10년 금리",
  kr_3y_yield: "국고채 3년 금리",
  us_10y_yield: "미국채 10년 금리",
  us_2y_yield: "미국채 2년 금리",
  wti_return_5d: "WTI 5일 수익률",
  brent_return_5d: "브렌트유 5일 수익률",
  nasdaq_return_1d: "나스닥 1일 수익률",
  sox_return_1d: "필라델피아 반도체지수 1일 수익률",
  sp500_return_1d: "S&P500 1일 수익률",
  vix_close: "VIX 종가",
  vix_return_1d: "VIX 1일 변화율",
  is_month_end: "월말 여부",
  is_quarter_end: "분기말 여부",
  capital_retention_ratio: "사내 유보 비율",
  debt_to_equity_ratio: "부채비율",
  effective_interest_rate: "유효 이자율",
  current_ratio: "유동비율",
  quick_ratio: "당좌비율",
  interest_coverage_ratio: "이자보상배율",
  receivables_turnover: "매출채권 회전율",
  inventory_turnover: "재고자산 회전율",
  operating_cycle_days: "영업주기 일수",
  asset_turnover: "자산회전율",
  gross_margin: "매출총이익률",
  operating_margin: "영업이익률",
  net_margin: "순이익률",
  roe: "자기자본이익률",
  book_to_market: "장부가치 대비 시가 비율",
  earnings_yield: "이익수익률",
  ev_to_ebitda: "EV/EBITDA",
  low_current_ratio_flag: "유동비율 경고 여부",
  low_quick_ratio_flag: "당좌비율 경고 여부",
  high_debt_ratio_flag: "부채비율 경고 여부",
  low_interest_coverage_flag: "이자보상배율 경고 여부",
  weak_retained_earnings_flag: "이익잉여금 취약 여부",
  long_operating_cycle_flag: "영업주기 장기화 여부",
};

function formatNumber(value: unknown, digits = 3) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "-";
  }

  return parsed.toFixed(digits);
}

function formatMoney(value: unknown) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "-";
  }

  return parsed.toLocaleString("ko-KR");
}

function formatFlag(value: unknown) {
  return Number(value) === 1 ? "Yes" : "No";
}

function formatStrategy(value: unknown, rank?: unknown) {
  const raw = String(value ?? "").trim();
  const label = raw === "trend" ? "Trend" : raw === "rebound" ? "Rebound" : raw ? "Neutral" : "-";
  const parsedRank = Number(rank);
  return Number.isFinite(parsedRank) ? `${label} #${parsedRank}` : label;
}

function formatMetricLabel(label: string) {
  const description = METRIC_LABELS[label];
  return description ? `${label} (${description})` : label;
}

function DetailGroup({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; value: string | number }>;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Stock detail</p>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="detail-kv-grid">
        {items.map((item) => (
          <div className="detail-kv-card" key={`${title}-${item.label}`}>
            <span>{formatMetricLabel(item.label)}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function StockDetailPage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const detail = await getStockDetail(ticker);

  if (!detail) {
    notFound();
  }

  const row = detail.featureRow as Record<string, unknown>;

  const latestSummary = [
    { label: "Prediction date", value: formatDate(detail.predictionDate) },
    { label: "Model rank", value: String(detail.rank) },
    { label: "Strategy", value: formatStrategy(detail.strategyType, detail.strategyRank) },
    { label: "Probability", value: formatRatio(detail.probability) },
    { label: "Final score", value: formatNumber(detail.score, 6) },
    { label: "Close", value: formatMoney(row.close_price) },
    { label: "Trading value", value: formatMoney(row.trading_value) },
    { label: "Market cap", value: formatMoney(row.market_cap) },
    { label: "Volume", value: formatMoney(row.volume) },
  ];

  const financeSummary = [
    { label: "Finance judgement", value: getFinancialJudgementLabel(detail.financialJudgement) },
    { label: "Strategy reason", value: detail.strategyReason ?? "-" },
    { label: "Pre-filter", value: detail.preFilterStatus ?? "-" },
    { label: "Risk score", value: formatFinancialRiskScore(detail.financialRiskScore) ?? "-" },
    { label: "Reason", value: formatFinancialReasonSummary(detail.financialReasonSummary) ?? "-" },
    { label: "Statement type", value: row.source_statement_type ? String(row.source_statement_type) : "-" },
    { label: "Fiscal year", value: row.source_fiscal_year ? String(row.source_fiscal_year) : "-" },
    { label: "Fiscal quarter", value: row.source_fiscal_quarter ? String(row.source_fiscal_quarter) : "-" },
    { label: "Disclosed at", value: formatDate(row.source_disclosed_at ? String(row.source_disclosed_at) : null) },
    { label: "Balance score", value: formatNumber(row.balance_sheet_quality_score, 1) },
    { label: "Efficiency score", value: formatNumber(row.operating_efficiency_score, 1) },
    { label: "Profitability score", value: formatNumber(row.profitability_quality_score, 1) },
    { label: "Valuation score", value: formatNumber(row.valuation_score, 1) },
  ];

  const priceTrendFeatures = [
    { label: "stock_return_1d", value: formatPercent(row.stock_return_1d as number | null) },
    { label: "stock_return_5d", value: formatPercent(row.stock_return_5d as number | null) },
    { label: "stock_return_20d", value: formatPercent(row.stock_return_20d as number | null) },
    { label: "stock_volatility_20d", value: formatPercent(row.stock_volatility_20d as number | null) },
    { label: "trading_value_ratio_5d", value: formatNumber(row.trading_value_ratio_5d) },
    { label: "market_cap_log", value: formatNumber(row.market_cap_log) },
    { label: "stock_turnover_ratio", value: formatPercent(row.stock_turnover_ratio as number | null) },
    { label: "relative_volume_5d", value: formatNumber(row.relative_volume_5d) },
    { label: "relative_volume_20d", value: formatNumber(row.relative_volume_20d) },
    { label: "price_vs_ma20", value: formatPercent(row.price_vs_ma20 as number | null) },
    { label: "price_vs_ma60", value: formatPercent(row.price_vs_ma60 as number | null) },
    { label: "price_distance_from_20d_high", value: formatPercent(row.price_distance_from_20d_high as number | null) },
    { label: "price_distance_from_60d_high", value: formatPercent(row.price_distance_from_60d_high as number | null) },
    { label: "relative_strength_vs_sector_20d", value: formatPercent(row.relative_strength_vs_sector_20d as number | null) },
    { label: "stock_rank_in_sector_by_return_5d", value: formatNumber(row.stock_rank_in_sector_by_return_5d) },
  ];

  const kiwoomFeatures = [
    { label: "investor_net_buy_foreign_ratio_1d", value: formatPercent(row.investor_net_buy_foreign_ratio_1d as number | null) },
    { label: "investor_net_buy_foreign_ratio_5d", value: formatPercent(row.investor_net_buy_foreign_ratio_5d as number | null) },
    { label: "investor_net_buy_foreign_ratio_20d", value: formatPercent(row.investor_net_buy_foreign_ratio_20d as number | null) },
    { label: "investor_net_buy_inst_ratio_1d", value: formatPercent(row.investor_net_buy_inst_ratio_1d as number | null) },
    { label: "investor_net_buy_inst_ratio_5d", value: formatPercent(row.investor_net_buy_inst_ratio_5d as number | null) },
    { label: "investor_net_buy_inst_ratio_20d", value: formatPercent(row.investor_net_buy_inst_ratio_20d as number | null) },
    { label: "investor_net_buy_retail_ratio_1d", value: formatPercent(row.investor_net_buy_retail_ratio_1d as number | null) },
    { label: "investor_net_buy_retail_ratio_5d", value: formatPercent(row.investor_net_buy_retail_ratio_5d as number | null) },
    { label: "investor_net_buy_retail_ratio_20d", value: formatPercent(row.investor_net_buy_retail_ratio_20d as number | null) },
    { label: "foreign_ownership_rate", value: formatPercent(row.foreign_ownership_rate as number | null) },
    { label: "foreign_ownership_rate_change_1d", value: formatPercent(row.foreign_ownership_rate_change_1d as number | null) },
    { label: "foreign_ownership_rate_change_5d", value: formatPercent(row.foreign_ownership_rate_change_5d as number | null) },
    { label: "short_sale_trade_weight_1d", value: formatPercent(row.short_sale_trade_weight_1d as number | null) },
    { label: "short_sale_trade_weight_change_5d", value: formatPercent(row.short_sale_trade_weight_change_5d as number | null) },
    { label: "program_net_buy_ratio_1d", value: formatPercent(row.program_net_buy_ratio_1d as number | null) },
    { label: "program_trade_ratio_1d", value: formatPercent(row.program_trade_ratio_1d as number | null) },
    { label: "theme_count_10d", value: formatNumber(row.theme_count_10d, 0) },
    { label: "top_theme_profit_rate_10d", value: formatPercent(row.top_theme_profit_rate_10d as number | null) },
  ];

  const disclosureMacroFeatures = [
    { label: "total_disclosure_count_1d", value: formatNumber(row.total_disclosure_count_1d, 0) },
    { label: "periodic_disclosure_count_1d", value: formatNumber(row.periodic_disclosure_count_1d, 0) },
    { label: "major_issue_disclosure_count_1d", value: formatNumber(row.major_issue_disclosure_count_1d, 0) },
    { label: "issuance_disclosure_count_1d", value: formatNumber(row.issuance_disclosure_count_1d, 0) },
    { label: "equity_disclosure_count_1d", value: formatNumber(row.equity_disclosure_count_1d, 0) },
    { label: "other_disclosure_count_1d", value: formatNumber(row.other_disclosure_count_1d, 0) },
    { label: "is_earnings_disclosure_day", value: formatFlag(row.is_earnings_disclosure_day) },
    { label: "is_capital_raise_disclosure_day", value: formatFlag(row.is_capital_raise_disclosure_day) },
    { label: "is_order_contract_disclosure_day", value: formatFlag(row.is_order_contract_disclosure_day) },
    { label: "is_major_corporate_action_day", value: formatFlag(row.is_major_corporate_action_day) },
    { label: "sector_return_1d", value: formatPercent(row.sector_return_1d as number | null) },
    { label: "sector_return_5d", value: formatPercent(row.sector_return_5d as number | null) },
    { label: "sector_breadth_ratio", value: formatRatio(row.sector_breadth_ratio as number | null) },
    { label: "excess_vs_sector_1d", value: formatPercent(row.excess_vs_sector_1d as number | null) },
    { label: "excess_vs_sector_5d", value: formatPercent(row.excess_vs_sector_5d as number | null) },
    { label: "kospi_return_1d", value: formatPercent(row.kospi_return_1d as number | null) },
    { label: "kosdaq_return_1d", value: formatPercent(row.kosdaq_return_1d as number | null) },
    { label: "kosdaq_excess_return_vs_kospi", value: formatPercent(row.kosdaq_excess_return_vs_kospi as number | null) },
    { label: "usdkrw_return_1d", value: formatPercent(row.usdkrw_return_1d as number | null) },
    { label: "dxy_close", value: formatNumber(row.dxy_close) },
    { label: "kr_10y_yield", value: formatNumber(row.kr_10y_yield) },
    { label: "kr_3y_yield", value: formatNumber(row.kr_3y_yield) },
    { label: "us_10y_yield", value: formatNumber(row.us_10y_yield) },
    { label: "us_2y_yield", value: formatNumber(row.us_2y_yield) },
    { label: "wti_return_5d", value: formatPercent(row.wti_return_5d as number | null) },
    { label: "brent_return_5d", value: formatPercent(row.brent_return_5d as number | null) },
    { label: "nasdaq_return_1d", value: formatPercent(row.nasdaq_return_1d as number | null) },
    { label: "sox_return_1d", value: formatPercent(row.sox_return_1d as number | null) },
    { label: "sp500_return_1d", value: formatPercent(row.sp500_return_1d as number | null) },
    { label: "vix_close", value: formatNumber(row.vix_close) },
    { label: "vix_return_1d", value: formatPercent(row.vix_return_1d as number | null) },
    { label: "is_month_end", value: formatFlag(row.is_month_end) },
    { label: "is_quarter_end", value: formatFlag(row.is_quarter_end) },
  ];

  const financeRatios = [
    { label: "capital_retention_ratio", value: formatNumber(row.capital_retention_ratio) },
    { label: "debt_to_equity_ratio", value: formatNumber(row.debt_to_equity_ratio) },
    { label: "effective_interest_rate", value: formatPercent(row.effective_interest_rate as number | null) },
    { label: "current_ratio", value: formatNumber(row.current_ratio) },
    { label: "quick_ratio", value: formatNumber(row.quick_ratio) },
    { label: "interest_coverage_ratio", value: formatNumber(row.interest_coverage_ratio) },
    { label: "receivables_turnover", value: formatNumber(row.receivables_turnover) },
    { label: "inventory_turnover", value: formatNumber(row.inventory_turnover) },
    { label: "operating_cycle_days", value: formatNumber(row.operating_cycle_days) },
    { label: "asset_turnover", value: formatNumber(row.asset_turnover) },
    { label: "gross_margin", value: formatPercent(row.gross_margin as number | null) },
    { label: "operating_margin", value: formatPercent(row.operating_margin as number | null) },
    { label: "net_margin", value: formatPercent(row.net_margin as number | null) },
    { label: "roe", value: formatPercent(row.roe as number | null) },
    { label: "book_to_market", value: formatNumber(row.book_to_market) },
    { label: "earnings_yield", value: formatPercent(row.earnings_yield as number | null) },
    { label: "ev_to_ebitda", value: formatNumber(row.ev_to_ebitda) },
    { label: "low_current_ratio_flag", value: formatFlag(row.low_current_ratio_flag) },
    { label: "low_quick_ratio_flag", value: formatFlag(row.low_quick_ratio_flag) },
    { label: "high_debt_ratio_flag", value: formatFlag(row.high_debt_ratio_flag) },
    { label: "low_interest_coverage_flag", value: formatFlag(row.low_interest_coverage_flag) },
    { label: "weak_retained_earnings_flag", value: formatFlag(row.weak_retained_earnings_flag) },
    { label: "long_operating_cycle_flag", value: formatFlag(row.long_operating_cycle_flag) },
  ];

  return (
    <main className="monitor-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Stock detail</p>
          <h1>
            {detail.name} <small className="detail-inline-code">{detail.ticker}</small>
          </h1>
          <p className="hero-copy">
            {detail.market ?? "-"} / {detail.sectorName ?? "-"} / {detail.marketSegmentName ?? "-"}
          </p>
        </div>
        <div className="hero-meta">
          <span>Finance</span>
          <strong className={`judgement-badge ${getFinancialJudgementTone(detail.financialJudgement)}`}>
            {getFinancialJudgementLabel(detail.financialJudgement)}
          </strong>
          <small>{formatFinancialReasonSummary(detail.financialReasonSummary) ?? "주요 재무 경고 없음"}</small>
        </div>
      </section>

      <div className="detail-actions">
        <Link className="detail-link" href="/">
          Back to monitoring
        </Link>
      </div>

      <StockChart history={detail.chartHistory ?? []} />

      <DetailGroup title="Latest prediction and market snapshot" items={latestSummary} />
      <DetailGroup title="Financial judgement and report source" items={financeSummary} />

      <section className="detail-grid">
        <DetailGroup title="Price / trend features" items={priceTrendFeatures} />
        <DetailGroup title="Kiwoom / theme features" items={kiwoomFeatures} />
      </section>

      <section className="detail-grid">
        <DetailGroup title="Disclosure / macro features" items={disclosureMacroFeatures} />
        <DetailGroup title="Financial ratio set" items={financeRatios} />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">History</p>
            <h2>Recent stock predictions</h2>
          </div>
        </div>
        <div className="table-block">
          <div className="table-row header stock-history-row">
            <span>Date</span>
            <span>Rank</span>
            <span>Prob.</span>
            <span>Score</span>
            <span>Finance</span>
            <span>5D Ret.</span>
            <span>5D Excess</span>
          </div>
          {detail.recentPredictions.map((item: Record<string, unknown>) => (
            <div className="table-row stock-history-row" key={`${item.predictionDate}-${item.rank}`}>
              <span>{formatDate(item.predictionDate ? String(item.predictionDate) : null)}</span>
              <span>{String(item.rank ?? "-")}</span>
              <span>{formatRatio(item.probability as number | null)}</span>
              <span>{formatNumber(item.score, 6)}</span>
              <span>
                <strong className={`judgement-badge ${getFinancialJudgementTone(item.financialJudgement ? String(item.financialJudgement) : null)}`}>
                  {getFinancialJudgementLabel(item.financialJudgement ? String(item.financialJudgement) : null)}
                </strong>
                {item.financialReasonSummary ? (
                  <small>{formatFinancialReasonSummary(String(item.financialReasonSummary))}</small>
                ) : null}
              </span>
              <span>{formatPercent(item.actualReturn5d as number | null)}</span>
              <span>{formatPercent(item.actualExcessReturn5d as number | null)}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
