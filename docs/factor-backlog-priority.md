# Factor Backlog Priority

## Purpose
- Build a practical backlog of factors before implementing stock-by-factor sensitivity logic.
- Separate `auto-collectable now` from `needs external source decision` and `manual / low-priority`.
- Keep the next implementation order explicit so nightly integration can proceed without ambiguity.

## Status Legend
- `LIVE`: already collected and connected into feature tables
- `READY`: source is clear and can be automated next
- `PENDING`: worth adding, but source/API choice still needs confirmation
- `MANUAL`: possible, but not suitable for stable nightly automation yet

## Priority Order
1. China macro expansion
2. Commodities / shipping / freight
3. Korea real-economy indicators
4. Sector-specific drivers after semiconductor
5. Stock event refinement

## 1. US Macro / Liquidity
These are common market drivers and are already suitable for later sensitivity weighting.

| Group | Factor | Status | Source | Affected names |
|---|---|---|---|---|
| US macro | us_fed_funds_rate | LIVE | FRED | all stocks, especially growth / biotech / financial |
| US macro | us_fed_balance_sheet | LIVE | FRED | all stocks, especially liquidity-sensitive small/mid caps |
| US macro | us_cpi_yoy | LIVE | FRED | all stocks, especially rate-sensitive growth |
| US macro | us_core_cpi_yoy | LIVE | FRED | all stocks, especially valuation-sensitive tech / biotech |
| US macro | us_unemployment_rate | LIVE | FRED | all stocks, especially cyclical / consumer |
| US macro | us_consumer_sentiment | LIVE | FRED | consumer, retail, travel, auto |
| US macro | us_industrial_production_yoy | LIVE | FRED | industrial, machinery, chemicals, exporters |
| US macro | us_retail_sales_yoy | LIVE | FRED | consumer, cosmetics, retail, travel |
| US macro | US high-yield spread | PENDING | FRED candidate | risk assets, leveraged names |
| US macro | ISM manufacturing | PENDING | FRED candidate | cyclicals, industrials, semis |
| US macro | ISM services | PENDING | FRED candidate | consumer / service platform |
| US macro | Core PCE YoY | PENDING | FRED candidate | growth / rates |
| US macro | NFP surprise | MANUAL | calendar / surprise source needed | broad risk sentiment |

## 2. China Macro Expansion
This is the next recommended implementation block.

| Group | Factor | Status | Source | Affected names |
|---|---|---|---|---|
| China macro | china_proxy_return_1d | LIVE | Alpha Vantage | China-sensitive exporters / internet / chemicals |
| China macro | china_proxy_return_5d | LIVE | Alpha Vantage | same as above |
| China macro | china_pmi_manufacturing | PARTIAL | hybrid scaffold exists | industrial / machinery / semis / steel |
| China macro | china_pmi_non_manufacturing | PARTIAL | hybrid scaffold exists | consumer / travel / internet |
| China macro | china_cpi_yoy | PARTIAL | hybrid scaffold exists | consumer-related names |
| China macro | china_ppi_yoy | PARTIAL | hybrid scaffold exists | chemicals / steel / industrials |
| China macro | china_usdcny_close | PARTIAL | hybrid scaffold exists | exporters / China-sensitive names |
| China macro | total social financing YoY | READY | ECOS or official CN source if confirmed | China cyclical / commodity-sensitive names |
| China macro | new yuan loans | READY | official CN source if confirmed | same as above |
| China macro | industrial production YoY | READY | official CN source if confirmed | industrial / materials / semis |
| China macro | retail sales YoY | READY | official CN source if confirmed | cosmetics / travel / discretionary |
| China macro | property investment YoY | PENDING | source choice needed | steel / cement / chemicals / machinery |
| China macro | new home price index | PENDING | source choice needed | construction materials / financial spillover |
| China proxy | FXI | READY | Alpha Vantage | China state-owned / financial / cyclicals proxy |
| China proxy | KWEB | READY | Alpha Vantage | internet / platform / content sentiment proxy |
| China proxy | CSI300 / Shanghai composite | PENDING | source choice needed | broad China beta |

## 3. Commodities / Shipping / Freight
This is the highest-value block after China because it enables sector differentiation.

| Group | Factor | Status | Source | Affected names |
|---|---|---|---|---|
| Energy | wti_return_5d | LIVE | FRED | chemicals, refiners, logistics |
| Energy | brent_return_5d | LIVE | FRED | chemicals, shipping, energy-sensitive names |
| Metals | gold_return_5d | LIVE | Yahoo | defensive, consumer staples, risk-off proxies |
| Metals | copper_return_5d | LIVE | FRED / Yahoo fallback | industrial, machinery, construction |
| Freight | Baltic Dry Index (BDI) | PARTIAL | CSV scaffold added, source URL still needed | shipping, bulk, steel, shipbuilding |
| Freight | SCFI | PARTIAL | CSV scaffold added, source URL still needed | shipping, exporters, logistics |
| Freight | container freight proxy | PENDING | source choice needed | exporters / logistics |
| Energy | LNG spot / JKM | PENDING | source choice needed | utilities / chemicals |
| Energy | TTF Europe gas | PENDING | source choice needed | chemicals / utilities |
| Metals | iron ore | READY | public commodity source needed | steel / machinery / construction |
| Metals | aluminum | READY | public commodity source needed | industrial / auto / packaging |
| Metals | nickel | READY | public commodity source needed | battery / stainless |
| Bulk input | coal | PENDING | source choice needed | utilities / steel / chemicals |
| Chemicals | naphtha | PENDING | source choice needed | petrochemical chain |
| Chemicals | ethylene / PX / benzene | PENDING | source choice needed | chemical subsectors |

## 4. Korea Real-Economy Indicators
These are useful common factors for the Korea market and likely easier to automate than many industry specials.

| Group | Factor | Status | Source | Affected names |
|---|---|---|---|---|
| Korea macro | USD/KRW close and returns | LIVE | ECOS | exporters / importers / broad Korea risk |
| Korea rates | KR 3Y / 10Y / term spread | LIVE | ECOS | financial, construction, growth valuation |
| Korea macro | export YoY | READY | ECOS candidate | exporters, industrials, semis |
| Korea macro | semiconductor export YoY | READY | ECOS candidate | semiconductors |
| Korea macro | consumer sentiment | READY | ECOS candidate | retail / travel / discretionary |
| Korea macro | manufacturing BSI | READY | ECOS candidate | industrial / semis / materials |
| Korea macro | non-manufacturing BSI | READY | ECOS candidate | services / consumer |
| Korea macro | corporate bond spread | PENDING | ECOS code confirmation needed | credit-sensitive names |
| Korea macro | household credit / lending | PENDING | ECOS code confirmation needed | financial / property-linked names |

## 5. Sector-Specific Drivers
These should be added only after source automation is clear. Semiconductor remains the reference model.

### 5.1 Semiconductor
| Factor | Status | Source | Affected names |
|---|---|---|---|
| semiconductor_ai_capex_value / yoy / qoq / regime | LIVE / PARTIAL | SEC rollup | semi equipment / AI supply chain |
| semiconductor_tsmc_revenue_value / mom / yoy | READY / PARTIAL | official IR XLSX | foundry / logic / equipment |
| semiconductor_foundry_cycle_score | READY / PARTIAL | derived from TSMC revenue | foundry / logic / equipment |
| DRAM spot price | PENDING | source choice needed | memory |
| NAND spot price | PENDING | source choice needed | memory |
| HBM supply / price proxy | PENDING | source choice needed | HBM / advanced packaging / test |

### 5.2 Secondary Battery
| Factor | Status | Source | Affected names |
|---|---|---|---|
| lithium price | READY | public commodity source needed | cathode / cell makers |
| nickel price | READY | public commodity source needed | battery materials |
| cobalt price | PENDING | source choice needed | materials |
| EV sales China / US / EU | PENDING | source choice needed | battery / auto |

### 5.3 Auto
| Factor | Status | Source | Affected names |
|---|---|---|---|
| US auto sales | PENDING | source choice needed | automakers / suppliers |
| China auto sales | PENDING | source choice needed | automakers / suppliers |
| used car index | PENDING | source choice needed | auto / finance |
| steel input cost | READY | public commodity source | auto / machinery |

### 5.4 Chemicals / Refining
| Factor | Status | Source | Affected names |
|---|---|---|---|
| naphtha | PENDING | source choice needed | petrochemical |
| ethylene spread | PENDING | source choice needed | petrochemical |
| PX spread | PENDING | source choice needed | aromatic chain |

### 5.5 Shipping / Shipbuilding
| Factor | Status | Source | Affected names |
|---|---|---|---|
| BDI | READY | public source needed | bulk shipping / shipbuilding |
| SCFI | READY | public source needed | container shipping |
| newbuilding price index | PENDING | source choice needed | shipbuilders |
| steel plate cost proxy | READY | commodity proxy | shipbuilders |

## 6. Stock-Level Event Refinement
These improve single-name explanation more than broad macro timing.

| Group | Factor | Status | Source | Affected names |
|---|---|---|---|---|
| Kiwoom | foreign ownership rate / change | LIVE / PARTIAL | Kiwoom | liquid large/mid caps |
| Kiwoom | short sale weight / change | LIVE / PARTIAL | Kiwoom | crowded shorts / weak momentum |
| Kiwoom | program net buy / trade ratio | LIVE / PARTIAL | Kiwoom | momentum / liquidity-sensitive names |
| Kiwoom | theme membership / top theme profit | LIVE / PARTIAL | Kiwoom | theme-driven names |
| DART | disclosure counts and event flags | LIVE | DART | event-driven names |
| Earnings | earnings surprise | PENDING | consensus / reported mapping needed | all earnings-sensitive names |
| Guidance | guidance up/down | PENDING | filing parse / external source | growth / cyclical |
| Corporate action | buyback / cancel / issuance detail | PENDING | deeper DART parse | valuation / event names |
| News | news count | PENDING | news source needed | all names |
| News | sentiment score | PENDING | news source + NLP | all names |

## Recommended Next Build Order
1. Finish China macro expansion using already existing scaffold
2. Add freight block: `BDI`, `SCFI`
3. Add Korea export / semiconductor export / consumer sentiment
4. Add second sector-special block after semiconductor: `secondary battery`
5. Only then move to stock-by-factor sensitivity weighting

## Notes for Future Sensitivity Logic
When factor collection is sufficient, build sensitivity in two layers:

1. `subgroup_factor_sensitivity_daily`
- `trade_date`
- `subgroup_key`
- `factor_group`
- `sensitivity_score`
- `confidence`

2. later `stock_factor_sensitivity_daily`
- `trade_date`
- `ticker`
- `factor_group`
- `sensitivity_score`
- `confidence`

Then create weighted features such as:
- `us_fed_funds_rate_x_sensitivity`
- `china_proxy_return_5d_x_sensitivity`
- `wti_return_5d_x_sensitivity`

This should come after factor collection, not before it.
