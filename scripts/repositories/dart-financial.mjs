import { mapFinancialAccountAlias } from "../collectors/dart-financial.mjs";

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeDivide(numerator, denominator) {
  if (numerator === null || numerator === undefined || denominator === null || denominator === undefined) {
    return null;
  }

  const parsedNumerator = Number(numerator);
  const parsedDenominator = Number(denominator);

  if (!Number.isFinite(parsedNumerator) || !Number.isFinite(parsedDenominator)) {
    return null;
  }

  if (parsedDenominator === 0) {
    return null;
  }

  const divided = parsedNumerator / parsedDenominator;
  return Number.isFinite(divided) ? divided : null;
}

function clamp01(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return null;
  }

  return Math.max(0, Math.min(1, Number(value)));
}

function averageDefined(values) {
  const filtered = values.filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value)));
  if (filtered.length === 0) {
    return null;
  }

  return filtered.reduce((sum, value) => sum + Number(value), 0) / filtered.length;
}

function normalizeText(value) {
  return String(value ?? "")
    .replace(/\s+/g, "")
    .replace(/[()]/g, "")
    .trim();
}

function compactFlagText(flags, fallback = null) {
  const text = flags.filter(Boolean).join(";");
  if (!text) {
    return fallback;
  }

  return text.length > 40 ? text.slice(0, 40) : text;
}

const FINANCIAL_REASON_LABELS = {
  capital_retention_deep_negative: "누적 이익여력 취약",
  capital_retention_negative: "이익잉여금 부족",
  current_ratio_critical: "유동비율 매우 낮음",
  current_ratio_thin: "유동비율 약함",
  quick_ratio_critical: "당좌비율 매우 낮음",
  quick_ratio_thin: "당좌비율 약함",
  debt_ratio_extreme: "부채비율 과도",
  debt_ratio_high: "부채비율 높음",
  interest_coverage_fail: "이자보상배율 부족",
  interest_coverage_weak: "이자보상 약함",
  deep_loss_profile: "영업·순이익 동반 부진",
  operating_margin_weak: "영업이익률 약함",
  net_margin_weak: "순이익률 약함",
  roe_deep_negative: "ROE 큰 폭 음수",
  roe_weak: "ROE 약함",
  operating_cycle_severe: "영업주기 과도",
  operating_cycle_long: "영업주기 장기",
  expensive_weak_quality: "밸류 대비 수익성 약함",
  capital_retention_strong: "누적 이익여력 양호",
  current_ratio_healthy: "유동성 양호",
  quick_ratio_healthy: "현금성 지급능력 양호",
  debt_ratio_stable: "부채구조 안정",
  interest_coverage_strong: "이자상환여력 양호",
  operating_margin_strong: "영업수익성 양호",
  net_margin_strong: "순이익률 양호",
  roe_strong: "ROE 양호",
  asset_turnover_good: "자산회전 효율 양호",
  valuation_supportive: "밸류 부담 낮음",
};

function summarizeFinancialReasons(status, decision) {
  const priorityCodes = status === "reject"
    ? [...decision.hardRejectReasons, ...decision.warningReasons]
    : status === "review"
      ? [...decision.warningReasons, ...decision.hardRejectReasons]
      : decision.positiveSignals;

  const labels = [...new Set(
    priorityCodes
      .map((code) => FINANCIAL_REASON_LABELS[code] ?? null)
      .filter(Boolean),
  )];

  if (labels.length === 0) {
    return status === "pass" ? "주요 재무 경고 없음" : null;
  }

  const summary = labels.slice(0, 3).join(", ");
  return summary.length > 120 ? `${summary.slice(0, 117)}...` : summary;
}

function getAliasKey(row) {
  const byName = mapFinancialAccountAlias(row.account_name);
  if (byName) {
    return byName;
  }

  const accountId = String(row.account_id ?? "").trim();
  const normalizedId = accountId.toLowerCase();
  const normalizedName = normalizeText(row.account_name);

  if (normalizedId === "ifrs-full_assets" || normalizedName === "자산총계") {
    return "assets_total";
  }
  if (normalizedId === "ifrs-full_liabilities" || normalizedName === "부채총계") {
    return "liabilities_total";
  }
  if (
    normalizedId === "ifrs-full_equity" ||
    normalizedId === "ifrs-full_equityattributabletoownersofparent" ||
    normalizedName === "자본총계"
  ) {
    return "equity_total";
  }
  if (normalizedId === "ifrs-full_issuedcapital") {
    return "capital_stock";
  }
  if (normalizedId === "ifrs-full_sharepremium") {
    return "capital_surplus";
  }
  if (normalizedId === "ifrs-full_retainedearnings") {
    return "retained_earnings";
  }
  if (normalizedId === "ifrs-full_othercomponentsofequity") {
    return "accumulated_oci";
  }
  if (normalizedId === "ifrs-full_currentassets") {
    return "current_assets";
  }
  if (normalizedId === "ifrs-full_currentliabilities") {
    return "current_liabilities";
  }
  if (normalizedId === "ifrs-full_cashandcashequivalents") {
    return "cash_and_equivalents";
  }
  if (normalizedId === "ifrs-full_tradeandothercurrentreceivables") {
    return "accounts_receivable";
  }
  if (normalizedId === "ifrs-full_inventories") {
    return "inventory";
  }
  if (normalizedId === "ifrs-full_tradeandothercurrentpayables") {
    return "accounts_payable";
  }
  if (normalizedId === "ifrs-full_revenue") {
    return "revenue";
  }
  if (normalizedId === "ifrs-full_costofsales") {
    return "cogs";
  }
  if (normalizedId === "ifrs-full_grossprofit") {
    return "gross_profit";
  }
  if (normalizedId === "dart_operatingincome_loss") {
    return "operating_income";
  }
  if (normalizedId === "ifrs-full_profitlossbeforetax") {
    return "pre_tax_income";
  }
  if (normalizedId === "ifrs-full_profitloss") {
    return "net_income";
  }

  return null;
}

function buildSnapshotRow(groupRows) {
  const first = groupRows[0];
  const values = {};
  const flags = [];

  for (const row of groupRows) {
    const aliasKey = getAliasKey(row);
    if (!aliasKey || row.amount_current === null || row.amount_current === undefined) {
      continue;
    }

    const amount = Number(row.amount_current);
    if (!Number.isFinite(amount)) {
      continue;
    }

    if (values[aliasKey] === undefined || values[aliasKey] === null) {
      values[aliasKey] = amount;
      continue;
    }

    if (aliasKey === "accounts_receivable" || aliasKey === "accounts_payable" || aliasKey === "borrowings_total") {
      values[aliasKey] += amount;
    }
  }

  if ((values.quick_assets === undefined || values.quick_assets === null) && values.current_assets !== undefined) {
    values.quick_assets = Number(values.current_assets) - Number(values.inventory ?? 0);
    flags.push("quick_assets_fallback");
  }

  if ((values.gross_profit === undefined || values.gross_profit === null) && values.revenue !== undefined && values.cogs !== undefined) {
    values.gross_profit = Number(values.revenue) - Number(values.cogs);
    flags.push("gross_profit_fallback");
  }

  if ((values.borrowings_total === undefined || values.borrowings_total === null)) {
    const fallbackBorrowings = [values.short_term_borrowings, values.long_term_borrowings]
      .filter((value) => value !== null && value !== undefined)
      .reduce((sum, value) => sum + Number(value), 0);

    if (fallbackBorrowings > 0) {
      values.borrowings_total = fallbackBorrowings;
      flags.push("borrowings_total_fallback");
    }
  }

  if ((values.ebitda === undefined || values.ebitda === null) && values.operating_income !== undefined) {
    values.ebitda = Number(values.operating_income) + Number(values.depreciation_amortization ?? 0);
    flags.push("ebitda_fallback");
  }

  const requiredKeys = [
    "assets_total",
    "liabilities_total",
    "equity_total",
    "current_assets",
    "current_liabilities",
    "revenue",
    "operating_income",
    "net_income",
  ];
  const missingRequired = requiredKeys.filter((key) => values[key] === undefined || values[key] === null);
  if (missingRequired.length > 0) {
    flags.push(`missing:${missingRequired.join(",")}`);
  }

  return {
    ticker: first.ticker,
    statement_type: first.statement_type,
    fiscal_year: first.fiscal_year,
    fiscal_quarter: first.fiscal_quarter,
    report_date: first.report_date,
    disclosed_at: first.disclosed_at,
    assets_total: values.assets_total ?? null,
    liabilities_total: values.liabilities_total ?? null,
    equity_total: values.equity_total ?? null,
    capital_stock: values.capital_stock ?? null,
    capital_surplus: values.capital_surplus ?? null,
    retained_earnings: values.retained_earnings ?? null,
    accumulated_oci: values.accumulated_oci ?? null,
    current_assets: values.current_assets ?? null,
    current_liabilities: values.current_liabilities ?? null,
    quick_assets: values.quick_assets ?? null,
    cash_and_equivalents: values.cash_and_equivalents ?? null,
    accounts_receivable: values.accounts_receivable ?? null,
    inventory: values.inventory ?? null,
    accounts_payable: values.accounts_payable ?? null,
    borrowings_total: values.borrowings_total ?? null,
    short_term_borrowings: values.short_term_borrowings ?? null,
    long_term_borrowings: values.long_term_borrowings ?? null,
    revenue: values.revenue ?? null,
    cogs: values.cogs ?? null,
    gross_profit: values.gross_profit ?? null,
    operating_income: values.operating_income ?? null,
    pre_tax_income: values.pre_tax_income ?? null,
    net_income: values.net_income ?? null,
    interest_expense: values.interest_expense ?? null,
    depreciation_amortization: values.depreciation_amortization ?? null,
    operating_cash_flow: values.operating_cash_flow ?? null,
    capex: values.capex ?? null,
    ebitda: values.ebitda ?? null,
    data_quality_flag: compactFlagText(flags),
  };
}

function buildRatioRow(snapshot) {
  const capitalBase = Number(snapshot.capital_stock ?? 0) + Number(snapshot.capital_surplus ?? 0);
  const capitalRetentionRatio = capitalBase === 0
    ? null
    : safeDivide(Number(snapshot.retained_earnings ?? 0) + Number(snapshot.accumulated_oci ?? 0), capitalBase);
  const currentRatio = safeDivide(snapshot.current_assets, snapshot.current_liabilities);
  const quickRatio = safeDivide(snapshot.quick_assets, snapshot.current_liabilities);
  const debtToEquityRatio = safeDivide(snapshot.liabilities_total, snapshot.equity_total);
  const effectiveInterestRate = safeDivide(snapshot.interest_expense, snapshot.borrowings_total);
  const interestCoverageRatio = safeDivide(snapshot.operating_income, snapshot.interest_expense);
  const payablesTurnover = safeDivide(snapshot.cogs, snapshot.accounts_payable);
  const receivablesTurnover = safeDivide(snapshot.revenue, snapshot.accounts_receivable);
  const inventoryTurnover = safeDivide(snapshot.cogs, snapshot.inventory);
  const receivablesDays = receivablesTurnover ? 365 / receivablesTurnover : null;
  const inventoryDays = inventoryTurnover ? 365 / inventoryTurnover : null;
  const grossMargin = safeDivide(snapshot.gross_profit, snapshot.revenue);
  const operatingMargin = safeDivide(snapshot.operating_income, snapshot.revenue);
  const netMargin = safeDivide(snapshot.net_income, snapshot.revenue);
  const roe = safeDivide(snapshot.net_income, snapshot.equity_total);
  const dataQuality = [];

  if (snapshot.interest_expense === null || snapshot.interest_expense === 0) {
    dataQuality.push("interest_ratio_limited");
  }
  if (snapshot.accounts_payable === null || snapshot.accounts_receivable === null || snapshot.inventory === null) {
    dataQuality.push("turnover_partial");
  }

  return {
    ticker: snapshot.ticker,
    statement_type: snapshot.statement_type,
    fiscal_year: snapshot.fiscal_year,
    fiscal_quarter: snapshot.fiscal_quarter,
    report_date: snapshot.report_date,
    disclosed_at: snapshot.disclosed_at,
    capital_retention_ratio: capitalRetentionRatio,
    capital_surplus_to_borrowings_ratio: safeDivide(snapshot.capital_surplus, snapshot.borrowings_total),
    debt_to_equity_ratio: debtToEquityRatio,
    effective_interest_rate: effectiveInterestRate,
    current_ratio: currentRatio,
    quick_ratio: quickRatio,
    interest_coverage_ratio: interestCoverageRatio,
    payables_turnover: payablesTurnover,
    receivables_turnover: receivablesTurnover,
    inventory_turnover: inventoryTurnover,
    receivables_days: receivablesDays,
    inventory_days: inventoryDays,
    operating_cycle_days: averageDefined([receivablesDays !== null ? receivablesDays : null, inventoryDays !== null ? inventoryDays : null]) === null
      ? (receivablesDays === null && inventoryDays === null ? null : Number(receivablesDays ?? 0) + Number(inventoryDays ?? 0))
      : Number(receivablesDays ?? 0) + Number(inventoryDays ?? 0),
    asset_turnover: safeDivide(snapshot.revenue, snapshot.assets_total),
    gross_margin: grossMargin,
    operating_margin: operatingMargin,
    net_margin: netMargin,
    roe,
    book_value: snapshot.equity_total ?? null,
    earnings_value: snapshot.net_income ?? null,
    enterprise_value: null,
    ebitda_value: snapshot.ebitda ?? null,
    data_quality_flag: compactFlagText([snapshot.data_quality_flag, ...dataQuality]),
  };
}

function buildScoreComponents(row) {
  const balanceSheetQualityScore = averageDefined([
    currentRatioToScore(row.current_ratio),
    quickRatioToScore(row.quick_ratio),
    debtRatioToScore(row.debt_to_equity_ratio),
    capitalRetentionToScore(row.capital_retention_ratio),
  ]);
  const operatingEfficiencyScore = averageDefined([
    turnoverToScore(row.asset_turnover, 1.2),
    operatingCycleToScore(row.operating_cycle_days),
  ]);
  const profitabilityQualityScore = averageDefined([
    marginToScore(row.gross_margin, 0.2),
    marginToScore(row.operating_margin, 0.08),
    marginToScore(row.net_margin, 0.05),
    marginToScore(row.roe, 0.12),
  ]);
  const valuationScore = averageDefined([
    positiveRatioToScore(row.book_to_market, 0.8),
    positiveRatioToScore(row.earnings_yield, 0.08),
    evToEbitdaToScore(row.ev_to_ebitda),
  ]);

  return {
    balanceSheetQualityScore: balanceSheetQualityScore === null ? null : balanceSheetQualityScore * 100,
    operatingEfficiencyScore: operatingEfficiencyScore === null ? null : operatingEfficiencyScore * 100,
    profitabilityQualityScore: profitabilityQualityScore === null ? null : profitabilityQualityScore * 100,
    valuationScore: valuationScore === null ? null : valuationScore * 100,
  };
}

function currentRatioToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(Number(value) / 2);
}

function quickRatioToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(Number(value) / 1.5);
}

function debtRatioToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(1 - (Number(value) / 3));
}

function capitalRetentionToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01((Number(value) + 0.5) / 2.5);
}

function turnoverToScore(value, target) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(Number(value) / target);
}

function operatingCycleToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(1 - (Number(value) / 365));
}

function marginToScore(value, target) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(Number(value) / target);
}

function positiveRatioToScore(value, target) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(Number(value) / target);
}

function evToEbitdaToScore(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return clamp01(1 - ((Number(value) - 4) / 12));
}

function isLessThan(value, threshold) {
  return value !== null && value !== undefined && Number(value) < threshold;
}

function isGreaterThan(value, threshold) {
  return value !== null && value !== undefined && Number(value) > threshold;
}

function buildFinancialDecisionContext(row) {
  const hardRejectReasons = [];
  const warningReasons = [];
  const positiveSignals = [];

  if (isLessThan(row.capital_retention_ratio, -0.35)) {
    hardRejectReasons.push("capital_retention_deep_negative");
  } else if (isLessThan(row.capital_retention_ratio, 0)) {
    warningReasons.push("capital_retention_negative");
  } else if (isGreaterThan(row.capital_retention_ratio, 0.5)) {
    positiveSignals.push("capital_retention_strong");
  }

  if (isLessThan(row.current_ratio, 0.6)) {
    hardRejectReasons.push("current_ratio_critical");
  } else if (isLessThan(row.current_ratio, 1.0)) {
    warningReasons.push("current_ratio_thin");
  } else if (isGreaterThan(row.current_ratio, 1.5)) {
    positiveSignals.push("current_ratio_healthy");
  }

  if (isLessThan(row.quick_ratio, 0.4)) {
    hardRejectReasons.push("quick_ratio_critical");
  } else if (isLessThan(row.quick_ratio, 1.0)) {
    warningReasons.push("quick_ratio_thin");
  } else if (isGreaterThan(row.quick_ratio, 1.0)) {
    positiveSignals.push("quick_ratio_healthy");
  }

  if (isGreaterThan(row.debt_to_equity_ratio, 3.5)) {
    hardRejectReasons.push("debt_ratio_extreme");
  } else if (isGreaterThan(row.debt_to_equity_ratio, 2.0)) {
    warningReasons.push("debt_ratio_high");
  } else if (row.debt_to_equity_ratio !== null && Number(row.debt_to_equity_ratio) <= 1.0) {
    positiveSignals.push("debt_ratio_stable");
  }

  if (isLessThan(row.interest_coverage_ratio, 0.8)) {
    hardRejectReasons.push("interest_coverage_fail");
  } else if (isLessThan(row.interest_coverage_ratio, 2.0)) {
    warningReasons.push("interest_coverage_weak");
  } else if (isGreaterThan(row.interest_coverage_ratio, 4.0)) {
    positiveSignals.push("interest_coverage_strong");
  }

  if (isLessThan(row.operating_margin, -0.12) && isLessThan(row.net_margin, -0.12)) {
    hardRejectReasons.push("deep_loss_profile");
  } else {
    if (isLessThan(row.operating_margin, 0.03)) {
      warningReasons.push("operating_margin_weak");
    } else if (isGreaterThan(row.operating_margin, 0.10)) {
      positiveSignals.push("operating_margin_strong");
    }

    if (isLessThan(row.net_margin, 0.02)) {
      warningReasons.push("net_margin_weak");
    } else if (isGreaterThan(row.net_margin, 0.08)) {
      positiveSignals.push("net_margin_strong");
    }
  }

  if (isLessThan(row.roe, -0.12)) {
    hardRejectReasons.push("roe_deep_negative");
  } else if (isLessThan(row.roe, 0.05)) {
    warningReasons.push("roe_weak");
  } else if (isGreaterThan(row.roe, 0.12)) {
    positiveSignals.push("roe_strong");
  }

  if (isGreaterThan(row.operating_cycle_days, 270)) {
    warningReasons.push("operating_cycle_severe");
  } else if (isGreaterThan(row.operating_cycle_days, 180)) {
    warningReasons.push("operating_cycle_long");
  }

  if (isGreaterThan(row.asset_turnover, 0.8)) {
    positiveSignals.push("asset_turnover_good");
  }

  if (
    row.earnings_yield !== null &&
    Number(row.earnings_yield) < 0.02 &&
    row.operating_margin !== null &&
    Number(row.operating_margin) < 0.05
  ) {
    warningReasons.push("expensive_weak_quality");
  }

  if (
    (row.book_to_market !== null && Number(row.book_to_market) >= 0.8) ||
    (row.earnings_yield !== null && Number(row.earnings_yield) >= 0.08) ||
    (row.ev_to_ebitda !== null && Number(row.ev_to_ebitda) > 0 && Number(row.ev_to_ebitda) <= 8)
  ) {
    positiveSignals.push("valuation_supportive");
  }

  return {
    hardRejectReasons,
    warningReasons,
    positiveSignals,
    warningCount: warningReasons.length,
    positiveCount: positiveSignals.length,
  };
}

export async function upsertStockFinancialStatementRawRows(client, rows) {
  for (const row of rows) {
    if (!row.ticker || !row.report_code || !row.statement_type || !row.raw_row_key || !row.account_id) {
      continue;
    }

    await client.query(
      `
        insert into stock_financial_statement_raw (
          ticker,
          corp_code,
          report_code,
          report_name,
          fiscal_year,
          fiscal_quarter,
          statement_type,
          fs_type,
          report_date,
          disclosed_at,
          currency,
          raw_row_key,
          account_id,
          account_name,
          account_name_en,
          account_detail,
          line_order,
          amount_current,
          amount_prior,
          amount_prior_year,
          source_payload_json,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
          $21::jsonb, current_timestamp
        )
        on conflict (ticker, report_code, statement_type, raw_row_key) do update
        set corp_code = excluded.corp_code,
            report_name = excluded.report_name,
            fiscal_year = excluded.fiscal_year,
            fiscal_quarter = excluded.fiscal_quarter,
            report_date = excluded.report_date,
            disclosed_at = excluded.disclosed_at,
            currency = excluded.currency,
            account_id = excluded.account_id,
            account_name = excluded.account_name,
            account_name_en = excluded.account_name_en,
            account_detail = excluded.account_detail,
            line_order = excluded.line_order,
            amount_current = excluded.amount_current,
            amount_prior = excluded.amount_prior,
            amount_prior_year = excluded.amount_prior_year,
            source_payload_json = excluded.source_payload_json,
            collected_at = current_timestamp
      `,
      [
        row.ticker,
        row.corp_code,
        row.report_code,
        row.report_name,
        row.fiscal_year,
        row.fiscal_quarter,
        row.statement_type,
        row.fs_type,
        row.report_date,
        row.disclosed_at,
        row.currency,
        row.raw_row_key,
        row.account_id,
        row.account_name,
        row.account_name_en,
        row.account_detail,
        row.line_order,
        row.amount_current,
        row.amount_prior,
        row.amount_prior_year,
        JSON.stringify(row.source_payload_json ?? {}),
      ],
    );
  }
}

export async function hasStockFinancialStatementRaw(client, {
  ticker,
  reportCode,
  statementType,
  disclosedAt,
}) {
  const { rows } = await client.query(
    `
      select exists (
        select 1
        from stock_financial_statement_raw
        where ticker = $1
          and report_code = $2
          and statement_type = $3
          and disclosed_at = $4
      ) as exists_flag
    `,
    [ticker, reportCode, statementType, disclosedAt],
  );

  return rows[0]?.exists_flag === true;
}

export async function rebuildStockFinancialSnapshots(client) {
  await client.query("truncate table stock_financial_snapshot");

  const { rows: keys } = await client.query(`
    with latest_report as (
      select
        ticker,
        statement_type,
        fiscal_year,
        fiscal_quarter,
        report_code,
        max(disclosed_at) as disclosed_at
      from stock_financial_statement_raw
      group by ticker, statement_type, fiscal_year, fiscal_quarter, report_code
    ),
    ranked_report as (
      select
        ticker,
        statement_type,
        fiscal_year,
        fiscal_quarter,
        report_code,
        disclosed_at,
        row_number() over (
          partition by ticker, statement_type, fiscal_year, fiscal_quarter
          order by disclosed_at desc, report_code desc
        ) as rn
      from latest_report
    )
    select r.*
    from ranked_report r
    where r.rn = 1
    order by r.ticker, r.statement_type, r.fiscal_year, r.fiscal_quarter
  `);

  let processedCount = 0;

  for (const key of keys) {
    const { rows: groupRows } = await client.query(
      `
        select *
        from stock_financial_statement_raw
        where ticker = $1
          and statement_type = $2
          and fiscal_year = $3
          and fiscal_quarter = $4
          and report_code = $5
          and disclosed_at = $6
        order by fs_type, line_order nulls last, account_name
      `,
      [
        key.ticker,
        key.statement_type,
        key.fiscal_year,
        key.fiscal_quarter,
        key.report_code,
        key.disclosed_at,
      ],
    );

    if (groupRows.length === 0) {
      continue;
    }

    const snapshot = buildSnapshotRow(groupRows);
    await client.query(
      `
        insert into stock_financial_snapshot (
          ticker,
          statement_type,
          fiscal_year,
          fiscal_quarter,
          report_date,
          disclosed_at,
          assets_total,
          liabilities_total,
          equity_total,
          capital_stock,
          capital_surplus,
          retained_earnings,
          accumulated_oci,
          current_assets,
          current_liabilities,
          quick_assets,
          cash_and_equivalents,
          accounts_receivable,
          inventory,
          accounts_payable,
          borrowings_total,
          short_term_borrowings,
          long_term_borrowings,
          revenue,
          cogs,
          gross_profit,
          operating_income,
          pre_tax_income,
          net_income,
          interest_expense,
          depreciation_amortization,
          operating_cash_flow,
          capex,
          ebitda,
          data_quality_flag,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
          $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
          $31, $32, $33, $34, $35, current_timestamp
        )
        on conflict (ticker, statement_type, fiscal_year, fiscal_quarter) do update
        set report_date = excluded.report_date,
            disclosed_at = excluded.disclosed_at,
            assets_total = excluded.assets_total,
            liabilities_total = excluded.liabilities_total,
            equity_total = excluded.equity_total,
            capital_stock = excluded.capital_stock,
            capital_surplus = excluded.capital_surplus,
            retained_earnings = excluded.retained_earnings,
            accumulated_oci = excluded.accumulated_oci,
            current_assets = excluded.current_assets,
            current_liabilities = excluded.current_liabilities,
            quick_assets = excluded.quick_assets,
            cash_and_equivalents = excluded.cash_and_equivalents,
            accounts_receivable = excluded.accounts_receivable,
            inventory = excluded.inventory,
            accounts_payable = excluded.accounts_payable,
            borrowings_total = excluded.borrowings_total,
            short_term_borrowings = excluded.short_term_borrowings,
            long_term_borrowings = excluded.long_term_borrowings,
            revenue = excluded.revenue,
            cogs = excluded.cogs,
            gross_profit = excluded.gross_profit,
            operating_income = excluded.operating_income,
            pre_tax_income = excluded.pre_tax_income,
            net_income = excluded.net_income,
            interest_expense = excluded.interest_expense,
            depreciation_amortization = excluded.depreciation_amortization,
            operating_cash_flow = excluded.operating_cash_flow,
            capex = excluded.capex,
            ebitda = excluded.ebitda,
            data_quality_flag = excluded.data_quality_flag,
            collected_at = current_timestamp
      `,
      [
        snapshot.ticker,
        snapshot.statement_type,
        snapshot.fiscal_year,
        snapshot.fiscal_quarter,
        snapshot.report_date,
        snapshot.disclosed_at,
        snapshot.assets_total,
        snapshot.liabilities_total,
        snapshot.equity_total,
        snapshot.capital_stock,
        snapshot.capital_surplus,
        snapshot.retained_earnings,
        snapshot.accumulated_oci,
        snapshot.current_assets,
        snapshot.current_liabilities,
        snapshot.quick_assets,
        snapshot.cash_and_equivalents,
        snapshot.accounts_receivable,
        snapshot.inventory,
        snapshot.accounts_payable,
        snapshot.borrowings_total,
        snapshot.short_term_borrowings,
        snapshot.long_term_borrowings,
        snapshot.revenue,
        snapshot.cogs,
        snapshot.gross_profit,
        snapshot.operating_income,
        snapshot.pre_tax_income,
        snapshot.net_income,
        snapshot.interest_expense,
        snapshot.depreciation_amortization,
        snapshot.operating_cash_flow,
        snapshot.capex,
        snapshot.ebitda,
        snapshot.data_quality_flag,
      ],
    );

    processedCount += 1;
  }

  return processedCount;
}

export async function rebuildStockFinancialRatioSnapshots(client) {
  await client.query("truncate table stock_financial_ratio_snapshot");

  const { rows } = await client.query(`
    select *
    from stock_financial_snapshot
    order by ticker, statement_type, fiscal_year, fiscal_quarter
  `);

  for (const row of rows) {
    const ratio = buildRatioRow(row);
    try {
      await client.query(
        `
        insert into stock_financial_ratio_snapshot (
          ticker,
          statement_type,
          fiscal_year,
          fiscal_quarter,
          report_date,
          disclosed_at,
          capital_retention_ratio,
          capital_surplus_to_borrowings_ratio,
          debt_to_equity_ratio,
          effective_interest_rate,
          current_ratio,
          quick_ratio,
          interest_coverage_ratio,
          payables_turnover,
          receivables_turnover,
          inventory_turnover,
          receivables_days,
          inventory_days,
          operating_cycle_days,
          asset_turnover,
          gross_margin,
          operating_margin,
          net_margin,
          roe,
          book_value,
          earnings_value,
          enterprise_value,
          ebitda_value,
          data_quality_flag,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
          $21, $22, $23, $24, $25, $26, $27, $28, $29, current_timestamp
        )
        on conflict (ticker, statement_type, fiscal_year, fiscal_quarter) do update
        set report_date = excluded.report_date,
            disclosed_at = excluded.disclosed_at,
            capital_retention_ratio = excluded.capital_retention_ratio,
            capital_surplus_to_borrowings_ratio = excluded.capital_surplus_to_borrowings_ratio,
            debt_to_equity_ratio = excluded.debt_to_equity_ratio,
            effective_interest_rate = excluded.effective_interest_rate,
            current_ratio = excluded.current_ratio,
            quick_ratio = excluded.quick_ratio,
            interest_coverage_ratio = excluded.interest_coverage_ratio,
            payables_turnover = excluded.payables_turnover,
            receivables_turnover = excluded.receivables_turnover,
            inventory_turnover = excluded.inventory_turnover,
            receivables_days = excluded.receivables_days,
            inventory_days = excluded.inventory_days,
            operating_cycle_days = excluded.operating_cycle_days,
            asset_turnover = excluded.asset_turnover,
            gross_margin = excluded.gross_margin,
            operating_margin = excluded.operating_margin,
            net_margin = excluded.net_margin,
            roe = excluded.roe,
            book_value = excluded.book_value,
            earnings_value = excluded.earnings_value,
            enterprise_value = excluded.enterprise_value,
            ebitda_value = excluded.ebitda_value,
            data_quality_flag = excluded.data_quality_flag,
            collected_at = current_timestamp
      `,
      [
        ratio.ticker,
        ratio.statement_type,
        ratio.fiscal_year,
        ratio.fiscal_quarter,
        ratio.report_date,
        ratio.disclosed_at,
        ratio.capital_retention_ratio,
        ratio.capital_surplus_to_borrowings_ratio,
        ratio.debt_to_equity_ratio,
        ratio.effective_interest_rate,
        ratio.current_ratio,
        ratio.quick_ratio,
        ratio.interest_coverage_ratio,
        ratio.payables_turnover,
        ratio.receivables_turnover,
        ratio.inventory_turnover,
        ratio.receivables_days,
        ratio.inventory_days,
        ratio.operating_cycle_days,
        ratio.asset_turnover,
        ratio.gross_margin,
        ratio.operating_margin,
        ratio.net_margin,
        ratio.roe,
        ratio.book_value,
        ratio.earnings_value,
        ratio.enterprise_value,
        ratio.ebitda_value,
        ratio.data_quality_flag,
        ],
      );
    } catch (error) {
      throw new Error(
        [
          "stock_financial_ratio_snapshot insert failed",
          `ticker=${ratio.ticker}`,
          `statementType=${ratio.statement_type}`,
          `fiscalYear=${ratio.fiscal_year}`,
          `fiscalQuarter=${ratio.fiscal_quarter}`,
          `capitalRetentionRatio=${ratio.capital_retention_ratio}`,
          `capitalSurplusToBorrowingsRatio=${ratio.capital_surplus_to_borrowings_ratio}`,
          `debtToEquityRatio=${ratio.debt_to_equity_ratio}`,
          `effectiveInterestRate=${ratio.effective_interest_rate}`,
          `currentRatio=${ratio.current_ratio}`,
          `quickRatio=${ratio.quick_ratio}`,
          `interestCoverageRatio=${ratio.interest_coverage_ratio}`,
          `payablesTurnover=${ratio.payables_turnover}`,
          `receivablesTurnover=${ratio.receivables_turnover}`,
          `inventoryTurnover=${ratio.inventory_turnover}`,
          `receivablesDays=${ratio.receivables_days}`,
          `inventoryDays=${ratio.inventory_days}`,
          `operatingCycleDays=${ratio.operating_cycle_days}`,
          `assetTurnover=${ratio.asset_turnover}`,
          `grossMargin=${ratio.gross_margin}`,
          `operatingMargin=${ratio.operating_margin}`,
          `netMargin=${ratio.net_margin}`,
          `roe=${ratio.roe}`,
          `bookValue=${ratio.book_value}`,
          `earningsValue=${ratio.earnings_value}`,
          `ebitdaValue=${ratio.ebitda_value}`,
          `cause=${error.message}`,
        ].join(" | "),
      );
    }
  }

  return rows.length;
}

export async function rebuildStockFinancialAsofDaily(client) {
  await client.query("truncate table stock_financial_asof_daily");

  const { rows: tradeDates } = await client.query(`
    select distinct trade_date
    from stock_daily_snapshot
    order by trade_date
  `);

  let insertedCount = 0;

  for (const tradeDateRow of tradeDates) {
    const { rows } = await client.query(
      `
        with latest_financial as (
          select
            s.trade_date,
            s.ticker,
            s.market_cap,
            r.statement_type,
            r.fiscal_year,
            r.fiscal_quarter,
            r.report_date,
            r.disclosed_at,
            r.capital_retention_ratio,
            r.debt_to_equity_ratio,
            r.effective_interest_rate,
            r.current_ratio,
            r.quick_ratio,
            r.interest_coverage_ratio,
            r.receivables_turnover,
            r.inventory_turnover,
            r.operating_cycle_days,
            r.asset_turnover,
            r.gross_margin,
            r.operating_margin,
            r.net_margin,
            r.roe,
            r.book_value,
            r.earnings_value,
            r.ebitda_value,
            f.borrowings_total,
            f.cash_and_equivalents,
            row_number() over (
              partition by s.trade_date, s.ticker
              order by
                case when r.statement_type = 'consolidated' then 0 else 1 end,
                r.disclosed_at desc,
                r.fiscal_year desc,
                r.fiscal_quarter desc
            ) as rn
          from stock_daily_snapshot s
          join stock_financial_ratio_snapshot r
            on r.ticker = s.ticker
           and r.disclosed_at <= s.trade_date
          join stock_financial_snapshot f
            on f.ticker = r.ticker
           and f.statement_type = r.statement_type
           and f.fiscal_year = r.fiscal_year
           and f.fiscal_quarter = r.fiscal_quarter
          where s.trade_date = $1
        )
        select *
        from latest_financial
        where rn = 1
        order by ticker
      `,
      [tradeDateRow.trade_date],
    );

    for (const row of rows) {
      const marketCap = toNumber(row.market_cap);
      const borrowingsTotal = toNumber(row.borrowings_total);
      const cashAndEquivalents = toNumber(row.cash_and_equivalents);
      const ebitdaValue = toNumber(row.ebitda_value);
      const bookToMarket = marketCap && marketCap > 0 ? safeDivide(row.book_value, marketCap) : null;
      const earningsYield = marketCap && marketCap > 0 ? safeDivide(row.earnings_value, marketCap) : null;
      const evToEbitda = (marketCap && marketCap > 0 && ebitdaValue && ebitdaValue !== 0)
        ? safeDivide(marketCap + Number(borrowingsTotal ?? 0) - Number(cashAndEquivalents ?? 0), ebitdaValue)
        : null;

      const lowCurrentRatioFlag = isLessThan(row.current_ratio, 1.0) ? 1 : 0;
      const lowQuickRatioFlag = isLessThan(row.quick_ratio, 1.0) ? 1 : 0;
      const highDebtRatioFlag = isGreaterThan(row.debt_to_equity_ratio, 2.0) ? 1 : 0;
      const lowInterestCoverageFlag = isLessThan(row.interest_coverage_ratio, 1.0) ? 1 : 0;
      const weakRetainedEarningsFlag = isLessThan(row.capital_retention_ratio, 0) ? 1 : 0;
      const longOperatingCycleFlag = isGreaterThan(row.operating_cycle_days, 180) ? 1 : 0;

      const scores = buildScoreComponents({
        current_ratio: row.current_ratio,
        quick_ratio: row.quick_ratio,
        debt_to_equity_ratio: row.debt_to_equity_ratio,
        capital_retention_ratio: row.capital_retention_ratio,
        asset_turnover: row.asset_turnover,
        operating_cycle_days: row.operating_cycle_days,
        gross_margin: row.gross_margin,
        operating_margin: row.operating_margin,
        net_margin: row.net_margin,
        roe: row.roe,
        book_to_market: bookToMarket,
        earnings_yield: earningsYield,
        ev_to_ebitda: evToEbitda,
      });
      const decision = buildFinancialDecisionContext({
        capital_retention_ratio: row.capital_retention_ratio,
        current_ratio: row.current_ratio,
        quick_ratio: row.quick_ratio,
        debt_to_equity_ratio: row.debt_to_equity_ratio,
        interest_coverage_ratio: row.interest_coverage_ratio,
        operating_margin: row.operating_margin,
        net_margin: row.net_margin,
        roe: row.roe,
        operating_cycle_days: row.operating_cycle_days,
        asset_turnover: row.asset_turnover,
        book_to_market: bookToMarket,
        earnings_yield: earningsYield,
        ev_to_ebitda: evToEbitda,
      });

      const financialRiskScore = Math.min(
        100,
        Math.max(
          0,
          100
            - (decision.hardRejectReasons.length * 22)
            - (decision.warningCount * 8)
            + (decision.positiveCount * 2),
        ),
      );

      const preFilterStatus = decision.hardRejectReasons.length > 0
        ? "reject"
        : decision.warningCount >= 3
          ? "review"
          : "pass";

      const balanceScore = Number(scores.balanceSheetQualityScore ?? 0);
      const profitabilityScore = Number(scores.profitabilityQualityScore ?? 0);

      const financialJudgement = decision.hardRejectReasons.length > 0
        ? "reject"
        : (
            financialRiskScore >= 68 &&
            balanceScore >= 45 &&
            profitabilityScore >= 45 &&
            decision.warningCount <= 2 &&
            decision.positiveCount >= 1
          )
          ? "pass"
          : (
              financialRiskScore < 38 ||
              (balanceScore < 30 && profitabilityScore < 30) ||
              decision.warningCount >= 6
            )
            ? "reject"
            : "review";
      const financialReasonSummary = summarizeFinancialReasons(financialJudgement, decision);

      await client.query(
        `
          insert into stock_financial_asof_daily (
            trade_date,
            ticker,
            source_statement_type,
            source_fiscal_year,
            source_fiscal_quarter,
            source_report_date,
            source_disclosed_at,
            capital_retention_ratio,
            debt_to_equity_ratio,
            effective_interest_rate,
            current_ratio,
            quick_ratio,
            interest_coverage_ratio,
            receivables_turnover,
            inventory_turnover,
            operating_cycle_days,
            asset_turnover,
            gross_margin,
            operating_margin,
            net_margin,
            roe,
            book_to_market,
            earnings_yield,
            ev_to_ebitda,
            low_current_ratio_flag,
            low_quick_ratio_flag,
            high_debt_ratio_flag,
            low_interest_coverage_flag,
            weak_retained_earnings_flag,
            long_operating_cycle_flag,
            balance_sheet_quality_score,
            operating_efficiency_score,
            profitability_quality_score,
            valuation_score,
            financial_risk_score,
            pre_filter_status,
            financial_judgement,
            financial_reason_summary,
            collected_at
          )
          values (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
            $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
            $31, $32, $33, $34, $35, $36, $37, $38, current_timestamp
          )
          on conflict (trade_date, ticker) do update
          set source_statement_type = excluded.source_statement_type,
              source_fiscal_year = excluded.source_fiscal_year,
              source_fiscal_quarter = excluded.source_fiscal_quarter,
              source_report_date = excluded.source_report_date,
              source_disclosed_at = excluded.source_disclosed_at,
              capital_retention_ratio = excluded.capital_retention_ratio,
              debt_to_equity_ratio = excluded.debt_to_equity_ratio,
              effective_interest_rate = excluded.effective_interest_rate,
              current_ratio = excluded.current_ratio,
              quick_ratio = excluded.quick_ratio,
              interest_coverage_ratio = excluded.interest_coverage_ratio,
              receivables_turnover = excluded.receivables_turnover,
              inventory_turnover = excluded.inventory_turnover,
              operating_cycle_days = excluded.operating_cycle_days,
              asset_turnover = excluded.asset_turnover,
              gross_margin = excluded.gross_margin,
              operating_margin = excluded.operating_margin,
              net_margin = excluded.net_margin,
              roe = excluded.roe,
              book_to_market = excluded.book_to_market,
              earnings_yield = excluded.earnings_yield,
              ev_to_ebitda = excluded.ev_to_ebitda,
              low_current_ratio_flag = excluded.low_current_ratio_flag,
              low_quick_ratio_flag = excluded.low_quick_ratio_flag,
              high_debt_ratio_flag = excluded.high_debt_ratio_flag,
              low_interest_coverage_flag = excluded.low_interest_coverage_flag,
              weak_retained_earnings_flag = excluded.weak_retained_earnings_flag,
              long_operating_cycle_flag = excluded.long_operating_cycle_flag,
              balance_sheet_quality_score = excluded.balance_sheet_quality_score,
              operating_efficiency_score = excluded.operating_efficiency_score,
              profitability_quality_score = excluded.profitability_quality_score,
              valuation_score = excluded.valuation_score,
              financial_risk_score = excluded.financial_risk_score,
              pre_filter_status = excluded.pre_filter_status,
              financial_judgement = excluded.financial_judgement,
              financial_reason_summary = excluded.financial_reason_summary,
              collected_at = current_timestamp
        `,
        [
          row.trade_date,
          row.ticker,
          row.statement_type,
          row.fiscal_year,
          row.fiscal_quarter,
          row.report_date,
          row.disclosed_at,
          row.capital_retention_ratio,
          row.debt_to_equity_ratio,
          row.effective_interest_rate,
          row.current_ratio,
          row.quick_ratio,
          row.interest_coverage_ratio,
          row.receivables_turnover,
          row.inventory_turnover,
          row.operating_cycle_days,
          row.asset_turnover,
          row.gross_margin,
          row.operating_margin,
          row.net_margin,
          row.roe,
          bookToMarket,
          earningsYield,
          evToEbitda,
          lowCurrentRatioFlag,
          lowQuickRatioFlag,
          highDebtRatioFlag,
          lowInterestCoverageFlag,
          weakRetainedEarningsFlag,
          longOperatingCycleFlag,
          scores.balanceSheetQualityScore,
          scores.operatingEfficiencyScore,
          scores.profitabilityQualityScore,
          scores.valuationScore,
          financialRiskScore,
          preFilterStatus,
          financialJudgement,
          financialReasonSummary,
        ],
      );

      insertedCount += 1;
    }
  }

  return insertedCount;
}

export async function getStockFinancialRefreshCounts(client) {
  const { rows } = await client.query(`
    select
      (select count(*) from stock_financial_statement_raw) as raw_count,
      (select count(*) from stock_financial_snapshot) as snapshot_count,
      (select count(*) from stock_financial_ratio_snapshot) as ratio_count,
      (select count(*) from stock_financial_asof_daily) as asof_count
  `);

  return rows[0] ?? {
    raw_count: 0,
    snapshot_count: 0,
    ratio_count: 0,
    asof_count: 0,
  };
}
