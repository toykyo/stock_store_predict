# Announcement-time stock weight experiment

## Implemented

- Trusted UTC Forex Factory CSV: 13,469 raw rows; 33 US/CN indicator mappings.
- 1,052 timed mapped rows; 1,049 with both Actual and Forecast, 3 missing pairs excluded.
- Indicators include inflation, employment, Fed decisions, PMI, retail, production, sentiment, GDP and China M2. Exact names are in `scripts/lib/macro-release-signals.mjs`.
- `macro_release_observation` preserves values, timestamps and source raw-row IDs. Original historical values use the user's trusted-CSV assumption. This does not prove that historical values are unrevised vintages.
- New nightly observations/revisions become available at receipt time, never retroactively at the release time. Only explicit `--backfill` can bootstrap the first historical observation at release time.
- `macro_release_signal_daily`: 641 price-session dates, 2024-01-02 through 2026-09-03. Release timestamps after the 15:30 KST cutoff first enter a later observed trading session. Weekend/holiday gaps use actual price-session dates, not calendar-day arithmetic.
- This cutoff is a conservative end-of-day convention, not an actual nightly prediction timestamp. Special-session closing times are not yet modeled.
- Store release age in hours and trading sessions; retain latest release per indicator for at most 20 sessions. Different indicators can coexist.
- Experimental input: event-present and signed Actual-minus-Forecast for each indicator (66 columns). A zero surprise with an event is different from no event.
- Scale only on training data; features constant in training stay disabled even if they change later.
- `macro_release_weight_experiment` records configuration/results; `stock_macro_release_weight` stores per-stock fitted coefficients. Only completed experiments should be read. All weights have `enabled=false`.

## Experiment

Chronological 60/20/20 split. Labels crossing train/validation/test boundaries are purged. Full forward 1D/5D price windows are required. Validation selects a configuration before the later segment is scored.

Five elapsed-session profiles, each with ridge penalties 0.1 and 1:

| Profile | Event age used |
| --- | --- |
| immediate | 0 |
| short | 0 to 2 |
| delayed | 3 to 5 |
| persistent | 0 to 20 |
| decay5 | 0 to 20, half-life 5 sessions |

This initial grid shares a time profile across indicators for each horizon, while estimating separate coefficients for every stock and indicator. It is not yet an exhaustive per-indicator profile search.

Baseline is each stock's training-period average return, NOT the existing production logistic model. Direction accuracy means positive versus non-positive return across eligible stock-date rows, not top-20 recommendation accuracy.

## Results

Initial unfiltered run: `release-weights-1789009329259`.

Diagnostic corrected run: `release-weights-1789009518544`.

| Horizon | Stocks | Selected profile | Baseline direction accuracy | Event direction accuracy | Baseline RMSE | Event RMSE |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 1D | 2,651 | delayed, penalty 1 | 51.11% | 51.10% | 4.86% | 4.94% |
| 5D | 2,644 | immediate, penalty 1 | 51.24% | 52.04% | 11.05% | 11.24% |

Later segment starts 2026-02-09. Validation starts 2025-07-31. Neither horizon improved validation RMSE. Later-segment daily MSE improved on only 27/128 dates (1D) and 44/124 dates (5D).

The corrected run reuses an already examined later segment, so these are exploratory results, not a fresh untouched final test. No production promotion.

## Data-quality findings

Raw closes contain large adjacent-session discontinuities. Example: ticker 052670, 2026-02-06 close 2,080 to 2026-02-09 close 625,000 (+29,948.08%). Other examples include exact 50x and 40x changes. Corporate actions or source errors need verification; these are not established as economic-event reactions.

For the diagnostic run only, target windows containing an absolute adjacent-close change above 31% were excluded: 839 1D windows and 3,627 5D windows across the scanned universe. Original DB prices were not edited. This filter can also exclude legitimate exceptional moves and is not a substitute for adjusted prices.

Rare announcement categories remain underpowered: Fed decisions have 20 in-line, 1 below, 0 above outcomes; quarterly GDP has only 10-11 releases per series. Thousands of stocks do not create thousands of independent macro announcements. Overlapping forward windows also are not independent observations.

Other limitations: no corporate-action-adjustment guarantee, no costs/liquidity/financial filters, no market-factor controls, no causal identification, and eligibility requires later-period stock data. Therefore do not interpret these results as evidence that events do or do not improve the production model.

## Operations

```powershell
npm run macro:release-signals
npm run macro:release-weights:evaluate
node --env-file=.env scripts/check-macro-release-weights.mjs
npm run test:release-signals
```

Nightly now refreshes release signals after calendar import when `ECONOMIC_CALENDAR_ENABLED` and `MACRO_RELEASE_SIGNALS_ENABLED` permit it. Signal refresh was executed successfully and repeat insertion count was zero. Failure is logged and does not activate stale experimental weights.

The external collector remains disabled (`FOREX_FACTORY_PIPELINE_ENABLED=false`). This change refreshes DB-derived signals; it does not independently fetch a new CSV. Configure and enable the existing separate collector pipeline before claiming daily source acquisition is automated.

Full nightly was not rerun, to avoid retraining/activating unrelated production models. No active production model or recommendation was replaced.

Next: resolve adjusted-price quality, compare incremental event features against the actual baseline with walk-forward folds, then accumulate a fresh forward period before activation.

## User-approved outlier exclusion

The user identified 052670 as delisted and requested that nonsensical price discontinuities be discarded. The experiment now uses `scripts/lib/price-quality.mjs` for exclusion, with a 31% absolute adjacent-session change threshold (a conservative raw-data quality rule, not a universal legal price limit).

The full target window is excluded if any intermediate pair crosses the threshold, even if the start/end return looks normal. No zero replacement or clipping. Missing, nonpositive, nonfinite prices and incomplete windows also do not form labels. A legitimate multi-day return above 31% is retained when every daily step passes the rule.

Run `release-weights-1789014260344` records the excluded-window details in DB `macro_release_weight_experiment.report.excludedWindows` and the corresponding artifact JSON. This makes exclusion inspectable rather than silently hiding data. Normal historical rows are not removed simply because a company later delisted.

Scope remains the economic-release weight experiment, not the existing production baseline training/feature/target pipeline. Production models were not retrained or activated by this change.
