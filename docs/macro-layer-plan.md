# Macro Layer Plan

## Objective

Build a macro and common-market indicator layer that affects the full Korea stock universe.
This work is a persistent base task and should continue to be treated as a core roadmap item
even when other UI, model, or batch tasks are handled in parallel.

## Operating Rule

1. Do not treat this as a one-off experiment.
2. Every related implementation should map back to this plan.
3. New indicators must be classified as `now`, `next`, or `later`.
4. Model integration happens only after storage, backfill, and nightly refresh are stable.

## Phase 1 Scope

The first wave is the smallest set that is broad, explainable, and likely to matter across
most Korean stocks.

| Priority | Group | Indicator | Why it matters | Collection |
|---|---|---|---|---|
| now | rates/liquidity | Korea 3Y yield | funding cost, bank spread, discount rate | auto |
| now | rates/liquidity | Korea 10Y yield | long-end macro regime | auto |
| now | rates/liquidity | US 2Y yield | Fed path proxy | auto |
| now | rates/liquidity | US 10Y yield | global discount-rate pressure | auto |
| now | rates/liquidity | KR term spread | financials and cycle regime | derived |
| now | rates/liquidity | US term spread | recession / easing expectation | derived |
| now | fx/dollar | USD/KRW | export/import sensitivity, foreign flow regime | auto |
| now | fx/dollar | DXY | global dollar strength | auto |
| now | risk | VIX level | global risk appetite | auto |
| now | risk | VIX change | shock / relief signal | derived |
| now | energy | WTI | inflation, chemical, transport sensitivity | auto |
| now | energy | Brent | same as above, second oil proxy | auto |
| now | US equity | S&P 500 return | global equity tone | auto |
| now | US equity | Nasdaq return | growth / tech tone | auto |
| now | semiconductor | SOX return | Korea semiconductor driver | auto |
| now | domestic breadth | KOSPI return | local broad market regime | already present |
| now | domestic breadth | KOSDAQ return | local small/mid growth regime | already present |
| now | domestic breadth | KOSDAQ minus KOSPI | risk-on / risk-off style rotation | already present |
| next | precious metal | Gold | fear / inflation hedge / dollar conflict | auto |
| next | China | China equity or PMI proxy | Korea export sensitivity | auto or deferred |
| next | shipping/trade | SCFI or BDI | logistics / export cycle | auto or manual |
| next | credit | Korea credit spread proxy | stress regime | deferred |
| next | commodities | copper | industrial cycle proxy | auto |
| next | agriculture/input | key food/feed input proxy | food/material cost pressure | deferred |
| later | policy/event | war / sanctions / tariff event flags | shock and sector rotation | manual/event |
| later | policy/event | Korea election / budget / regulation flags | domestic regime shift | manual/event |
| later | macro calendar | CPI, PPI, payroll, FOMC event windows | release shock timing | auto + event |
| later | sentiment | US consumer sentiment | cycle and discretionary demand proxy | auto |

## Recommended Additional Indicators

Beyond the items the user already named, the highest-value additions are:

1. `USD/KRW`
2. `Korea credit spread proxy`
3. `China demand proxy`
4. `Copper`
5. `Gold`
6. `SCFI or BDI`
7. `macro release calendar flags`
8. `policy/geopolitical event flags`

Reason:
- Korea stocks react strongly to exchange rate and export demand.
- A pure US-only macro view misses Korea-specific cycle transmission.
- Event timing matters because some macro data is not daily price data but release-shock data.

## Collection Classification

| Class | Meaning | Examples |
|---|---|---|
| auto | can be collected daily from stable API/source | yields, FX, oil, VIX, US index returns, SOX |
| derived | computed from collected raw data | term spread, VIX delta, market regime buckets |
| manual_event | event tagging needs curated input or rule-based calendar | war, sanctions, election, domestic regulation |
| deferred | useful but source/API is not fixed yet | credit spread proxy, SCFI, China PMI if source unresolved |

## Storage Design

### 1. `macro_indicator_daily`

Daily normalized storage for numeric indicators.

Suggested columns:

- `trade_date`
- `indicator_key`
- `indicator_name`
- `category`
- `value`
- `unit`
- `source`
- `collected_at`

Primary key:

- `(trade_date, indicator_key)`

### 2. `macro_event_calendar`

For dated event windows that are not simple numeric time series.

Suggested columns:

- `event_date`
- `event_key`
- `event_name`
- `event_group`
- `impact_scope`
- `severity`
- `note`
- `source`
- `collected_at`

### 3. `macro_feature_daily`

Derived features prepared for model join.

Suggested columns:

- `trade_date`
- `usdkrw_return_1d`
- `usdkrw_return_5d`
- `dxy_return_5d`
- `kr3y_change_5d`
- `us10y_change_5d`
- `kr_term_spread`
- `us_term_spread`
- `vix_level`
- `vix_change_5d`
- `oil_return_5d`
- `gold_return_5d`
- `sox_return_1d`
- `sox_return_5d`
- `spx_return_1d`
- `nasdaq_return_1d`
- `china_proxy_return_5d`
- `macro_risk_regime`
- `macro_liquidity_regime`

## Model Join Design

Macro data should not stay as a dashboard-only layer.
It should join into the stock feature pipeline as common daily context.

### Join points

1. `market_daily_factors`
   - keep current market factors
   - optionally extend with a subset of macro columns

2. `macro_feature_daily`
   - cleaner if macro expands materially
   - join by `trade_date` during stock feature refresh

3. stock-level interaction features
   - `sox_return_5d x semiconductor_exposure`
   - `wti_return_5d x chemical_exposure`
   - `kr_term_spread x financial_exposure`
   - `usdkrw_return_5d x exporter_tag`
   - `gold_return_5d x defensive_tag`

### Principle

Do not feed raw macro levels only.
Use both:

1. absolute regime features
2. short-horizon change features
3. stock/sector interaction features

## Implementation Order

### Step 1

Fix the first-wave indicator list and keys.

Deliverable:
- stable indicator dictionary

### Step 2

Create storage tables and repository layer.

Deliverable:
- `macro_indicator_daily`
- `macro_event_calendar`
- `macro_feature_daily`

### Step 3

Build collectors for `now` indicators and backfill them.

Deliverable:
- first raw history loaded
- missing dates report

### Step 4

Build derived feature refresh step.

Deliverable:
- daily macro feature rows aligned to market calendar

### Step 5

Join macro features into stock/sector prediction features.

Deliverable:
- model-ready integrated dataset

### Step 6

Run ablation and weight simulations.

Deliverable:
- evidence for keep / drop / interaction tuning

### Step 7

Expose macro status in monitoring.

Deliverable:
- current macro regime card
- last refresh status
- missing data alert

## Nightly / Backfill Rules

1. Nightly must refresh macro raw data before stock prediction rebuild.
2. Backfill must run from project start date where source allows.
3. Empty history from source is valid and should be logged, not treated as hard failure.
4. Missing macro rows for a date should block model refresh only if the indicator is marked `required_now`.
5. Event calendars may update on a separate schedule from price-like macro series.

## Immediate Backlog

### Must do next

1. finalize indicator keys for phase 1
2. add SQL schema for macro tables
3. create collector/repository skeleton
4. map existing market factors vs new macro layer to avoid duplication
5. define required interaction tags

### After that

1. backfill first-wave history
2. build derived feature refresh
3. run model ablation with and without macro block
4. add monitoring panel for macro regime

## Tracking Rule

Any future work on:
- global indicators
- Korea-common risk factors
- macro events
- sector driver proxies
- model interactions with market regime

should be added under this plan instead of handled ad hoc.
