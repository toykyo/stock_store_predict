# Semiconductor Subgroup Parameter Plan

## Purpose

This document narrows the next semiconductor work into subgroup-specific variables.
The goal is:

- keep common market features shared across all stocks
- apply semiconductor-only features only to semiconductor subgroup stocks
- split semiconductor names into more precise subgroups
- separate `can build now` from `needs external data`

## Current subgroup map

Current strict subgroup seeds in code:

- `semiconductor_memory`
- `semiconductor_foundry_logic`
- `semiconductor_equipment_frontend`
- `semiconductor_equipment_backend`
- `semiconductor_material`
- `semiconductor_osat_package`
- `semiconductor_test_component`

Current reference files:

- [scripts/config/stock-subgroup-seeds.mjs](/d:/Project/stock_anal/scripts/config/stock-subgroup-seeds.mjs)
- [scripts/lib/stock-trait-rules.mjs](/d:/Project/stock_anal/scripts/lib/stock-trait-rules.mjs)

## Already implemented in the stock model

These are already wired into `stock_feature_daily` and used by the stock model only for semiconductor subgroup rows:

- `subgroup_semiconductor_flag`
- `subgroup_semiconductor_memory_flag`
- `subgroup_semiconductor_equipment_flag`
- `subgroup_semiconductor_material_flag`
- `subgroup_semiconductor_osat_flag`
- `subgroup_semiconductor_test_flag`
- `sox_return_1d_x_subgroup_semiconductor`
- `nasdaq_return_1d_x_subgroup_semiconductor`
- `usdkrw_return_1d_x_subgroup_semiconductor`
- `foreign_ownership_rate_change_1d_x_subgroup_semiconductor`
- `program_net_buy_ratio_1d_x_subgroup_semiconductor`
- `semiconductor_peer_avg_return_1d_x_subgroup_semiconductor`
- `semiconductor_peer_avg_return_3d_x_subgroup_semiconductor`
- `semiconductor_peer_avg_return_5d_x_subgroup_semiconductor`
- `semiconductor_peer_excess_vs_sox_1d_x_subgroup_semiconductor`

Important:

- the subgroup-only direction is correct
- the latest 3d/5d/SOX peer expansion underperformed the prior `1d-only` subgroup model
- for now, the best validated semiconductor peer signal is still the simpler `1d` interaction

## Subgroup-specific candidate variables

### 1. Memory

Target names:

- Samsung Electronics
- SK hynix

High-priority variables:

- DRAM spot price level
- DRAM spot price 5d return
- NAND spot price level
- NAND spot price 5d return
- HBM supply tightness signal
- memory cycle regime
- AI server demand proxy

Can build now:

- `sox_return_* x subgroup`
- `nasdaq_return_* x subgroup`
- `usdkrw_return_* x subgroup`
- foreign/program flow relative strength inside semiconductor subgroup

Needs external data:

- DRAM/NAND price source
- HBM supply / shortage proxy
- memory utilization or inventory proxy

### 2. Foundry / Logic / Fabless

Target names:

- DB HiTek
- LX Semicon

High-priority variables:

- TSMC return 1d/5d
- smartphone demand proxy
- PC demand proxy
- fabless order cycle proxy
- foundry utilization signal

Can build now:

- TSMC peer return interaction for foundry subgroup
- SOX relative strength by subgroup

Needs external data:

- monthly smartphone shipment proxy
- foundry utilization / order-book proxy

### 3. Frontend Equipment

Target names:

- Jusung Engineering
- Eugene Technology
- TES
- PSK Holdings

High-priority variables:

- fab CAPEX signal
- foundry CAPEX signal
- memory CAPEX signal
- frontend equipment order signal
- utilization improvement signal

Can build now:

- subgroup-specific weighting on SOX / Nasdaq / program flow
- subgroup-relative ranking within semiconductor equipment

Needs external data:

- CAPEX guidance / fab order proxy
- semiconductor equipment order-cycle dataset

### 4. Backend Equipment

Target names:

- Hanmi Semiconductor
- EO Technics

High-priority variables:

- advanced packaging demand proxy
- HBM CAPEX signal
- AI server shipment proxy
- backend equipment order signal

Can build now:

- subgroup-specific weighting on SOX / Nasdaq / program flow
- Hanmi/EO style backend subgroup flag interactions

Needs external data:

- advanced packaging demand series
- HBM package capacity proxy

### 5. Material

Target names:

- Dongjin Semichem
- Wonik Materials
- Wonik QnC

High-priority variables:

- wafer input signal
- specialty gas signal
- process chemical spread
- memory/foundry utilization proxy
- fluorine / quartz / gas related cost proxy

Can build now:

- subgroup-specific weighting on FX and foreign flow
- material subgroup relative strength versus whole semiconductor group

Needs external data:

- specialty gas / quartz / wafer / material price proxies
- fab utilization proxy

### 6. OSAT / Packaging

Target names:

- Hana Micron
- SFA Semiconductor
- LB Semicon

High-priority variables:

- packaging volume proxy
- backend utilization proxy
- smartphone export proxy
- package substrate tightness proxy

Can build now:

- subgroup-specific weighting on SOX / Nasdaq / program flow
- subgroup-relative turnover / volume ranking

Needs external data:

- OSAT utilization proxy
- packaging shipment / smartphone export datasets

### 7. Test Component

Target names:

- Leeno Industrial

High-priority variables:

- test socket demand proxy
- server CPU/GPU launch event
- OSAT utilization proxy
- burn-in / test intensity proxy

Can build now:

- subgroup-specific weighting on SOX / foreign flow
- event-driven logic around AI server / CPU-GPU cycle

Needs external data:

- product launch event dataset
- test socket demand proxy

## Implementation classification

### Phase 1: can implement immediately with current data

These do not require a new external vendor yet:

- subgroup-specific interaction weights using existing macro/kiwoom features
- subgroup-relative ranking features inside semiconductor universe
- subgroup-relative foreign/program flow strength
- subgroup-relative trend / volume / turnover features
- rolling SOX/Nasdaq relative strength by subgroup

Recommended first candidates:

- `foreign_ownership_rate_change_5d_x_subgroup_semiconductor_memory`
- `program_net_buy_ratio_1d_x_subgroup_semiconductor_equipment`
- `relative_strength_vs_semiconductor_group_5d`
- `subgroup_rank_by_return_5d`
- `subgroup_rank_by_foreign_flow_5d`

Implemented now from existing data:

- `subgroup_rank_by_trading_value_ratio_5d`
- `subgroup_rank_by_foreign_ownership_change_5d`
- `relative_strength_vs_semiconductor_group_5d`

### Phase 2: needs external market data

- DRAM price
- NAND price
- TSMC-specific stronger history set
- advanced packaging / HBM demand proxy
- fab CAPEX proxy
- smartphone / PC shipment proxy
- specialty gas / wafer / material proxy

### Phase 3: manual or event-driven tagging

- AI server launch calendar
- HBM cycle regime tag
- memory down-cycle / up-cycle regime tag
- policy / export restriction tag

## Recommended next order

1. Keep the current subgroup framework and do not widen peer variables globally.
2. Roll back to the better validated stock model if production ranking quality is the priority.
3. Add Phase 1 features first because they are available now.
4. Add DRAM/NAND external data next because memory names are the largest and most cycle-sensitive.
5. After memory works, extend subgroup-specific externals to backend equipment and materials.

## Concrete next build items

### Next build A: subgroup-internal ranking features

Build from current data only:

- `subgroup_rank_by_return_5d`
- `subgroup_rank_by_trading_value_ratio_5d`
- `subgroup_rank_by_program_net_buy_ratio_1d`
- `subgroup_rank_by_foreign_ownership_change_1d`

### Next build B: subgroup-specific flow interactions

Build from current data only:

- memory x foreign ownership change
- equipment x program net buy
- material x FX
- osat/test x Nasdaq / SOX

### Next build C: memory external data

Needs source confirmation:

- DRAM spot or contract series
- NAND spot or contract series
- HBM shortage / capacity proxy

## Auto-collectable vs external-source list

### Auto-collectable now from current pipeline

These are already collected or derivable from current KRX, Kiwoom, Yahoo, ECOS, FRED, Alpha Vantage inputs:

- SOX / Nasdaq / USDKRW subgroup interactions
- subgroup relative return ranking
- subgroup relative trading value expansion ranking
- subgroup relative foreign ownership change ranking
- subgroup relative program flow ranking
- subgroup relative strength versus total semiconductor group
- peer-based subgroup signals from `NVDA`, `TSM`, `ASML`, `MU`

### Needs external API or manual source onboarding

These are still missing because the current pipeline has no source:

- DRAM spot price / DRAM contract price
- NAND spot price / NAND contract price
- HBM shortage, premium, or capacity proxy
- smartphone shipment series
- PC shipment series
- server / AI capex series
- foundry utilization series
- wafer / specialty gas / quartz / package substrate price proxies
- advanced packaging demand or HBM packaging capacity proxy
- launch calendar and event tags for AI server / CPU / GPU cycle

### Suggested source type by variable

- DRAM / NAND: dedicated memory-price vendor or public market series
- HBM proxy: manual regime tag or industry dataset
- smartphone / PC shipment: external industry API or uploaded monthly file
- AI capex / foundry utilization: external industry API or manual monthly table
- material price proxies: external commodity / specialty materials source
- launch calendar: manual event table

## Decision note

At this stage, semiconductor is not finished.
What is finished is only the first structural step:

- subgroup classification exists
- subgroup-only feature injection exists
- peer signal backfill exists

What remains is the actual economic driver layer by subgroup.
