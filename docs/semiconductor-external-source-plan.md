# Semiconductor External Source Plan

## Purpose

This document lists the semiconductor-specific variables that are still outside the current automatic pipeline.
It separates:

- can be automated once a source is chosen
- needs manual tagging or uploaded files
- required environment keys

## Summary

| Priority | Variable | Meaning | Recommended source type | Auto collection | Frequency | Env / key needed |
|---|---|---|---|---|---|---|
| 1 | `dram_price_spot` | DRAM spot level | external market data vendor or public memory price source | Yes | daily/weekly | source-specific API key |
| 1 | `dram_price_return_5d` | DRAM short-term cycle change | derived from DRAM spot series | Yes | daily/weekly | same as above |
| 1 | `nand_price_spot` | NAND spot level | external market data vendor or public memory price source | Yes | daily/weekly | source-specific API key |
| 1 | `nand_price_return_5d` | NAND short-term cycle change | derived from NAND spot series | Yes | daily/weekly | same as above |
| 1 | `hbm_supply_signal` | HBM shortage/tightness regime | industry dataset or manual regime table | Partial | weekly/monthly | optional API key or manual file |
| 1 | `ai_capex_signal` | AI/server investment expansion | hyperscaler capex dataset, earnings-derived table, or external API | Partial | monthly/quarterly | source-specific API key |
| 1 | `foundry_utilization_signal` | fab/foundry utilization regime | industry dataset or manual uploaded table | Partial | monthly | optional API key or manual file |
| 2 | `smartphone_shipment_yoy` | smartphone demand cycle | external industry shipment source | Yes | monthly | source-specific API key |
| 2 | `pc_shipment_yoy` | PC demand cycle | external industry shipment source | Yes | monthly/quarterly | source-specific API key |
| 2 | `server_shipment_signal` | server demand proxy | external industry source or manual uploaded table | Partial | monthly/quarterly | optional API key |
| 2 | `advanced_packaging_demand_signal` | backend/HBM packaging demand | industry dataset or manual table | Partial | monthly | optional API key |
| 2 | `wafer_price_signal` | material/input cost regime | industry dataset | Yes | monthly | source-specific API key |
| 2 | `specialty_gas_price_signal` | semiconductor gas/material cost regime | industry dataset | Yes | monthly | source-specific API key |
| 2 | `quartz_price_signal` | quartz/material cost regime | industry dataset | Yes | monthly | source-specific API key |
| 3 | `ai_launch_event_flag` | CPU/GPU/AI server launch calendar | manual event table | No | event-driven | none |
| 3 | `export_restriction_flag` | export control / policy shock | manual event table | No | event-driven | none |
| 3 | `memory_cycle_regime` | memory upcycle/downcycle label | manual regime table or derived hybrid logic | Partial | monthly | none or optional key |

## Recommended implementation order

1. DRAM / NAND price series
2. HBM supply signal
3. AI capex signal
4. smartphone / PC shipment
5. foundry utilization
6. material price proxies
7. manual event tables

## Variable detail

### 1. Memory price block

| Variable | Applies to | Why it matters | Current status | Notes |
|---|---|---|---|---|
| `dram_price_spot` | memory | strongest direct cycle driver for Samsung / SK hynix | Missing | highest priority |
| `dram_price_return_5d` | memory | captures direction, not just level | Missing | can be derived once level exists |
| `nand_price_spot` | memory | secondary memory cycle driver | Missing | pair with DRAM |
| `nand_price_return_5d` | memory | short-term NAND change | Missing | derived variable |
| `memory_cycle_regime` | memory, materials, equipment | regime label improves interpretation | Missing | can start manual, later automate |

### 2. HBM / packaging block

| Variable | Applies to | Why it matters | Current status | Notes |
|---|---|---|---|---|
| `hbm_supply_signal` | memory, backend equipment, packaging | captures shortage/tightness | Missing | manual or external dataset first |
| `advanced_packaging_demand_signal` | backend equipment, OSAT | captures packaging cycle | Missing | useful for Hanmi, EO, Hana Micron |
| `hbm_capacity_signal` | backend equipment | packaging capacity expansion | Missing | likely manual at first |

### 3. Demand block

| Variable | Applies to | Why it matters | Current status | Notes |
|---|---|---|---|---|
| `smartphone_shipment_yoy` | foundry, fabless, OSAT | mobile demand proxy | Missing | monthly |
| `pc_shipment_yoy` | foundry, memory, test | PC cycle proxy | Missing | monthly/quarterly |
| `server_shipment_signal` | memory, test, backend equipment | server/AI demand | Missing | can be coarse at first |
| `ai_capex_signal` | memory, foundry, equipment | AI infra spending | Missing | high value, but source-dependent |

### 4. Supply / utilization block

| Variable | Applies to | Why it matters | Current status | Notes |
|---|---|---|---|---|
| `foundry_utilization_signal` | foundry, fabless | direct foundry cycle read | Missing | monthly |
| `memory_utilization_signal` | memory, materials | direct inventory/cycle proxy | Missing | monthly |
| `fab_capex_signal` | equipment, materials | order cycle proxy | Missing | monthly/quarterly |

### 5. Material cost block

| Variable | Applies to | Why it matters | Current status | Notes |
|---|---|---|---|---|
| `wafer_price_signal` | materials, foundry | input cost / demand proxy | Missing | monthly |
| `specialty_gas_price_signal` | materials | margin and demand proxy | Missing | monthly |
| `quartz_price_signal` | materials | process material proxy | Missing | monthly |

## Automation classification

### A. Can be automated after source confirmation

- `dram_price_spot`
- `dram_price_return_5d`
- `nand_price_spot`
- `nand_price_return_5d`
- `smartphone_shipment_yoy`
- `pc_shipment_yoy`
- `server_shipment_signal`
- `ai_capex_signal`
- `foundry_utilization_signal`
- `memory_utilization_signal`
- `fab_capex_signal`
- `wafer_price_signal`
- `specialty_gas_price_signal`
- `quartz_price_signal`

### B. Best started as manual or uploaded table

- `hbm_supply_signal`
- `advanced_packaging_demand_signal`
- `hbm_capacity_signal`
- `ai_launch_event_flag`
- `export_restriction_flag`
- `memory_cycle_regime`

## Proposed env key naming

These should only be added after source confirmation.

```env
SEMICONDUCTOR_DATA_BASE_URL=
SEMICONDUCTOR_DATA_API_KEY=
SEMICONDUCTOR_DRAM_SERIES_ID=
SEMICONDUCTOR_NAND_SERIES_ID=
SEMICONDUCTOR_HBM_SERIES_ID=
SEMICONDUCTOR_SMARTPHONE_SHIPMENT_SERIES_ID=
SEMICONDUCTOR_PC_SHIPMENT_SERIES_ID=
SEMICONDUCTOR_SERVER_SHIPMENT_SERIES_ID=
SEMICONDUCTOR_AI_CAPEX_SERIES_ID=
SEMICONDUCTOR_FOUNDRY_UTILIZATION_SERIES_ID=
SEMICONDUCTOR_MEMORY_UTILIZATION_SERIES_ID=
SEMICONDUCTOR_FAB_CAPEX_SERIES_ID=
SEMICONDUCTOR_WAFER_PRICE_SERIES_ID=
SEMICONDUCTOR_SPECIALTY_GAS_SERIES_ID=
SEMICONDUCTOR_QUARTZ_PRICE_SERIES_ID=
```

## Suggested database landing shape

Recommended first landing table:

- `semiconductor_external_factor_daily`

Suggested columns:

- `trade_date`
- `factor_key`
- `factor_value`
- `factor_unit`
- `source_name`
- `source_series_id`
- `collected_at`

For manual regimes/events:

- `semiconductor_manual_signal_daily`

Suggested columns:

- `trade_date`
- `signal_key`
- `signal_value`
- `note`
- `updated_by`
- `updated_at`

## Practical next step

The first implementation pass should be:

1. confirm one DRAM source
2. confirm one NAND source
3. choose whether HBM starts as manual regime tagging
4. decide whether shipment data comes from API or uploaded monthly CSV

Once those four are fixed, the collector and env wiring can be added without ambiguity.

## Source shortlist and recommendation

### 1. DRAM / NAND

| Rank | Source candidate | Recommendation | Automation | Cost / difficulty | Notes |
|---|---|---|---|---|---|
| 1 | TrendForce / DRAMeXchange | Best | Yes | High / medium | Best direct market series for DRAM and NAND cycle monitoring. |
| 2 | Manual monthly CSV from purchased market reports | Good fallback | Partial | Medium / low | Practical if API access is not available. |
| 3 | News-derived parsing | Not recommended | Partial | Low / high noise | Too unstable for production factor history. |

Recommendation:

- Start with `TrendForce / DRAMeXchange` if paid access is acceptable.
- If not, use a manually maintained monthly CSV until a vendor is chosen.

### 2. HBM

| Rank | Source candidate | Recommendation | Automation | Cost / difficulty | Notes |
|---|---|---|---|---|---|
| 1 | Manual regime table based on industry reports | Best first step | No | Low / low | Fastest way to operationalize HBM tightness. |
| 2 | TrendForce / semiconductor industry dataset | Better long-term | Partial | High / medium | Good if a formal HBM supply series exists in subscription data. |
| 3 | Company guidance parsing from SK hynix / Samsung / Micron / NVIDIA | Supplemental | Partial | Medium / medium | Useful as event overlay, not enough alone. |

Recommendation:

- Start with manual `HBM regime` tagging.
- Upgrade later if a subscription source gives a stable HBM capacity/tightness series.

### 3. Smartphone / PC shipment

| Rank | Source candidate | Recommendation | Automation | Cost / difficulty | Notes |
|---|---|---|---|---|---|
| 1 | IDC tracker products | Strong | Yes | High / medium | Widely used industry shipment benchmark. |
| 2 | Canalys tracker products | Strong | Yes | High / medium | Good market coverage, practical alternative to IDC. |
| 3 | Counterpoint tracker products | Strong | Yes | High / medium | Often timely, especially for smartphone cycle. |
| 4 | Manual CSV from published quarterly reports | Best low-friction fallback | Partial | Low / low | Good enough for monthly/quarterly factor updates. |

Recommendation:

- If budget allows, choose one of `IDC`, `Canalys`, or `Counterpoint`.
- If not, begin with uploaded quarterly CSV and automate later.

### 4. AI CAPEX

| Rank | Source candidate | Recommendation | Automation | Cost / difficulty | Notes |
|---|---|---|---|---|---|
| 1 | Official SEC filings / IR releases from Alphabet, Microsoft, Amazon, Meta | Best | Yes | Low / medium | No paid API required if using SEC/IR parsing. |
| 2 | Financial market dataset vendor | Optional | Yes | Medium / low | Cleaner normalization if already licensed. |

Recommendation:

- This is the best next fully automatable external block because it can start from official filings without buying another API.
- Build a quarterly `big-tech-ai-capex` factor from official company filings and earnings materials.

### 5. Foundry utilization

| Rank | Source candidate | Recommendation | Automation | Cost / difficulty | Notes |
|---|---|---|---|---|---|
| 1 | TSMC official monthly revenue / quarterly IR materials | Best proxy-first approach | Yes | Low / medium | Not direct utilization, but strong practical proxy. |
| 2 | Paid industry utilization dataset | Best direct measure | Yes | High / medium | Better if available, but higher cost. |
| 3 | Manual foundry regime table | Fallback | No | Low / low | Acceptable before a vendor is selected. |

Recommendation:

- Start with `TSMC monthly revenue` as proxy.
- Upgrade to direct utilization data only if later needed.

## Best next implementation set

If the goal is maximum progress with minimum new vendor risk, do this next:

1. `AI CAPEX` from official SEC / IR filings
2. `TSMC monthly revenue proxy` for foundry cycle
3. `HBM regime` as manual signal table
4. `DRAM / NAND` source decision
5. `smartphone / PC shipment` source decision

## Env key decision by source

### No new paid key needed first

These can start without a new vendor key:

- `AI CAPEX` via SEC / official IR parsing
- `TSMC monthly revenue proxy` if fetched from official IR pages
- `HBM regime` manual table
- `shipment` manual CSV upload

### New paid key likely needed

- `DRAM / NAND` direct market series
- direct `foundry utilization`
- direct `smartphone / PC shipment API`
- direct `material price` semiconductor specialty datasets

## Implemented scaffold in code

This repository now includes first-pass collector scaffolds for:

- `AI CAPEX`
- `TSMC / foundry proxy`

Current code path:

- [scripts/collectors/semiconductor-external.mjs](/d:/Project/stock_anal/scripts/collectors/semiconductor-external.mjs)
- [scripts/run-krx-batch.mjs](/d:/Project/stock_anal/scripts/run-krx-batch.mjs)

Current supported input modes:

- `csv`
- `json_api`
- `company_csv_rollup`
- `sec_companyfacts_rollup`

Input files or APIs now feed the raw source table first:

- `semiconductor_external_factor_daily`

Then the latest applicable values are reflected into:

- `market_daily_factors`
- `macro_feature_daily`

Current `.env.example` keys:

```env
SEC_BASE_URL=https://data.sec.gov
SEC_USER_AGENT=
SEMICONDUCTOR_DATA_BASE_URL=
SEMICONDUCTOR_AI_CAPEX_SOURCE_MODE=sec_companyfacts_rollup
SEMICONDUCTOR_AI_CAPEX_URL=
SEMICONDUCTOR_AI_CAPEX_ENDPOINT=
SEMICONDUCTOR_AI_CAPEX_COMPANIES=GOOGL,MSFT,AMZN,META
SEMICONDUCTOR_AI_CAPEX_SEC_COMPANIES=GOOGL:1652044,MSFT:789019,AMZN:1018724,META:1326801
SEMICONDUCTOR_AI_CAPEX_SEC_CONCEPTS=PaymentsToAcquirePropertyPlantAndEquipment,PropertyPlantAndEquipmentAdditions,CapitalExpendituresIncurredButNotYetPaid
SEMICONDUCTOR_FOUNDRY_PROXY_SOURCE_MODE=official_ir_csv_url
SEMICONDUCTOR_FOUNDRY_PROXY_URL=
SEMICONDUCTOR_FOUNDRY_PROXY_ENDPOINT=
SEMICONDUCTOR_FOUNDRY_PROXY_COMPANY=TSM
```

CSV examples:

- [docs/templates/semiconductor-ai-capex.example.csv](/d:/Project/stock_anal/docs/templates/semiconductor-ai-capex.example.csv)
- [docs/templates/semiconductor-ai-capex-company-rollup.example.csv](/d:/Project/stock_anal/docs/templates/semiconductor-ai-capex-company-rollup.example.csv)
- [docs/templates/semiconductor-foundry-proxy.example.csv](/d:/Project/stock_anal/docs/templates/semiconductor-foundry-proxy.example.csv)

Expected CSV / JSON field aliases:

- AI CAPEX:
  - `trade_date` or `date`
  - `ai_capex_value`
  - `ai_capex_yoy`
  - `ai_capex_qoq`
  - `ai_capex_regime_score`
- AI CAPEX `company_csv_rollup`:
  - `trade_date`
  - `company`
  - `capex_value`
  - optional `note`
  - collector aggregates company rows into total `ai_capex_value`, derives `ai_capex_qoq`, `ai_capex_yoy`, and computes `ai_capex_regime_score`
- AI CAPEX `sec_companyfacts_rollup`:
  - uses SEC `companyfacts` JSON
  - fetches configured companies from `SEMICONDUCTOR_AI_CAPEX_SEC_COMPANIES`
  - tries concepts in `SEMICONDUCTOR_AI_CAPEX_SEC_CONCEPTS`
  - normalizes quarterly CAPEX and derives Q4 from annual totals when direct Q4 is not reported
- foundry proxy:
  - `trade_date` or `date`
  - `tsmc_revenue_value`
  - `tsmc_revenue_mom`
  - `tsmc_revenue_yoy`
  - `foundry_cycle_score`

Current direct-to-DB source modes:

- `official_ir_csv_url`
- `official_ir_json`
- `official_ir_xlsx_url`
- `official_ir_html`
- `http_csv`
- `http_json`

Recommended first production path:

1. set `SEMICONDUCTOR_FOUNDRY_PROXY_SOURCE_MODE=official_ir_xlsx_url`
2. point `SEMICONDUCTOR_FOUNDRY_PROXY_URL` to the official monthly revenue downloadable xlsx source
3. run `npm run semiconductor:refresh`
4. verify `semiconductor_external_factor_daily`, `market_daily_factors`, `macro_feature_daily`

## Current implementation note

- `AI CAPEX` is now being normalized first from SEC `companyfacts` using the required-company gate for `GOOGL`, `MSFT`, and `META`.
- `TSMC` remains high priority, but direct official fetch is still blocked by runtime `HTTP 403` in the current environment.
- Until a browser-session collection path or another stable official ingestion method is added, `TSMC` continues to use the embedded fallback based on the official monthly revenue page.
