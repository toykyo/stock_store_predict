# Current Variable Inventory

Updated: 2026-08-09

`Model use` means the variable is available to the stock feature pipeline or financial recommendation filter. It does not mean that the currently trained model has a positive coefficient or that the variable has passed an ablation test.

| Group | Variables | Role | Collection | Model use | Current state |
| --- | --- | --- | --- | --- | --- |
| Price and trend | `stock_return_1d`, `stock_return_5d`, `stock_return_20d`, moving-average gaps, RSI | Short and medium-term price momentum or oversold state | Automatic, KRX daily | Yes | Active baseline |
| Liquidity | Trading value, volume ratio, turnover, market capitalization | Removes illiquid names and measures trading participation | Automatic, KRX daily | Yes | Active baseline |
| Market regime | KOSPI/KOSDAQ returns, KOSDAQ excess return, VKOSPI | Domestic risk-on/risk-off market state | Automatic, KRX daily | Yes | Active baseline |
| Company metadata | `upName`, market, listing status, warning, company size/class | Current industry display, universe maintenance, subgroup mapping | Automatic, Kiwoom `ka10100`, monthly | Display and subgroup mapping | Active; not a sector prediction input |
| Foreign net buying | `investor_net_buy_foreign_ratio_1d/5d/20d` | Foreign investor demand relative to market capitalization | Automatic, KRX daily data | Yes | Active baseline |
| Foreign ownership | `foreign_ownership_rate`, `foreign_ownership_rate_change_1d/5d` | Foreign ownership level and accumulation or distribution | Automatic, Kiwoom `ka10008`, core rotation | Yes | Coverage is limited by rotation |
| Institution/foreign rank | Rank, institution and foreign net-buy amount, quantity, consecutive buying days | High-ranking institutional/foreign flow signal | Automatic, Kiwoom `ka10131` | Yes | Rank signal; absent tickers are missing, not zero |
| Short selling | `short_sale_trade_weight_1d`, `short_sale_trade_weight_change_5d` | Short-sale pressure and its change | Automatic, Kiwoom `ka10014`, core rotation | Yes | Coverage is limited by rotation |
| Program trading | `program_net_buy_ratio_1d`, `program_trade_ratio_1d` | Program demand and trading intensity | Automatic, Kiwoom `ka90004` | Yes | Active; weight remains under periodic validation |
| Theme | `theme_count_10d`, `top_theme_profit_rate_10d`, theme flags | Theme participation and theme momentum | Automatic, Kiwoom `ka90001/ka90002` | Yes | Active |
| Financial quality | Retained earnings ratio, debt ratio, liquidity ratios, margins, ROE, valuation, interest coverage | Financial risk pre-filter and recommendation post-review | Automatic, DART financial statements | Filter and review | Active; not a direct stock-score feature |
| Kiwoom financial snapshot | `sale_amt`, `bus_pro`, `cup_nga`, PER/EPS/ROE/PBR/EV/BPS | Latest revenue, earnings, and valuation cross-check | Automatic, Kiwoom `ka10001`, 300-ticker daily rotation | Review only | Raw history accumulates from collection start; DART remains the historical source |
| Financial events | DART disclosure events | Corporate-event context | Automatic, DART disclosures | Available for pipeline | Event usefulness not separately validated |
| Korea macro | Export YoY, consumer sentiment, leading index, unemployment, manufacturing BSI | Korean demand and business-cycle state | Automatic, ECOS | Yes | Active; historical coverage available |
| Korea rates/FX | USD/KRW, Korean 3Y/10Y yields, term spread | Currency and domestic liquidity sensitivity | Automatic, ECOS | Yes, including financial interactions | Active; historical coverage available |
| Korea policy/liquidity | Base rate, CPI YoY, M2 YoY | Domestic policy, inflation and liquidity regime | Automatic, ECOS | Yes | Active; CPI/M2 use a one-month release lag |
| Korea credit conditions | AA- corporate-minus-3Y Treasury spread, CP 91-day rate | Corporate credit and short-term funding stress | Automatic, ECOS | Yes | Broad levels are excluded; financial, construction/real-estate, and high-debt interactions are active in stock models |
| US market | S&P 500, NASDAQ, SOX, VIX returns/level | Overnight global risk and semiconductor risk appetite | Automatic, FRED | Yes | Active; historical coverage available |
| US rates/liquidity | US 2Y/10Y, term spread, Fed funds, balance sheet | Dollar liquidity and discount-rate regime | Automatic, FRED | 2Y/10Y active; slow series pending | Fed funds and balance sheet require backfill before model use |
| US financial conditions | High-yield spread, 10Y breakeven inflation, 10Y real yield | Credit stress, expected inflation, valuation discount rate | Automatic, FRED | Yes | 2024-01-01 onward history validated; active in the model feature set |
| US real economy | CPI, core CPI, unemployment, consumer sentiment, industrial production, retail sales | US growth and inflation regime | Automatic, FRED | No, backfill pending | Recent rows only; excluded from production training until backfill passes |
| Energy and dollar | WTI, Brent, DXY and 5-day changes | Input-cost, inflation and USD regime | Automatic, FRED | Yes | Active; historical coverage available |
| Gold and copper | `gold_close/return_5d`, `copper_close/return_5d` | Defensive-demand and global industrial-demand proxy | Automatic, Yahoo Finance | No, backfill pending | Automated, but only recent history is populated |
| China market proxy | `china_proxy_close/return_1d/return_5d` from MCHI, FXI, KWEB | China equity and China-sensitive demand regime | Automatic, Alpha Vantage | No, backfill pending | Automated, but only recent history is populated |
| China macro | PMI, CPI, PPI, USD/CNY, industrial production, retail sales | China manufacturing, demand and currency regime | Automatic, NBS/FRED hybrid | USD/CNY active; other fields pending | PMI/CPI/PPI/industrial/retail need validation and backfill |
| Shipping | `scfi_close`, `scfi_return_5d`, observed date | Export freight-rate and trade-demand proxy | Automatic, NLIC HTML | Yes | Active; historical coverage available |
| Semiconductor peer prices | NVDA, TSM, ASML, MU returns; peer average/excess vs SOX | Global semiconductor demand and peer-price signal | Automatic, Yahoo Finance | Semiconductor subgroup only | Active; historical coverage available |
| Semiconductor AI CAPEX | Value, YoY, QoQ, regime score from GOOGL/MSFT/AMZN/META | AI infrastructure investment cycle | Automatic, SEC Company Facts | Semiconductor subgroup only | Active; history through latest reported quarter |
| Semiconductor foundry | TSMC revenue, MoM, YoY, foundry-cycle score | Foundry demand-cycle proxy | Official source path is configured, but stable monthly discovery is not complete | No | Embedded bootstrap and its derived values are excluded |
| Semiconductor memory | DRAM/NAND spot price, HBM supply signal, memory-cycle score | Memory pricing and HBM supply-demand cycle | Not automated | No | Backlog; stable public or licensed source required |
| Baltic Dry Index | `bdi_close`, `bdi_return_5d` | Bulk-shipping and commodity-trade proxy | Not automated | No | Backlog; verified public CSV/API URL required |
| Manual China inputs | `CHINA_MACRO_MANUAL_*` | Temporary manual override path | Disabled | No | Explicitly blocked by `CHINA_MACRO_MANUAL_INPUT_ENABLED=false` |

## Use Rules

- Missing data is kept as missing. It is not converted to a positive or negative signal.
- Automatically collected variables with insufficient history are in the `backfill_pending` group and are excluded while `MODEL_ENABLE_BACKFILLED_FEATURES=false`. After backfill and an ablation test, set it to `true` and retrain the models to promote the group.
- Backlog variables are neither collected into daily model features nor used in recommendation ranking or financial filtering.
- Sector is a current classification and display/grouping field. The system does not make a sector-return prediction.
