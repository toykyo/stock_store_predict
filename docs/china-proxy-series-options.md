# China Proxy Series Options

## Purpose

China proxy is intentionally not fixed to a single FRED series by default.
Unlike gold or copper, there is no single obvious default that cleanly represents
"China sensitivity" for Korea stocks across all regimes.

This note fixes the selection rule so the setting is not chosen ad hoc later.

## What the proxy should represent

For this project, the China proxy is not meant to forecast China itself.
It is meant to represent one of the following transmission channels into Korea:

1. China growth / demand cycle
2. China equity risk appetite
3. China industrial / export activity

## Recommended selection order

### Option 1: China equity broad market

Use this when the goal is to capture risk-on / risk-off transmission into Korea cyclicals.

Good fit:
- semiconductors
- chemicals
- machinery
- shipping
- materials

Preferred if available:
- broad China or Hong Kong China equity index series

## Option 2: China industrial / commodity demand proxy

Use this when the goal is to capture real-economy demand rather than equity sentiment.

Good fit:
- steel
- chemicals
- industrials
- shipping
- heavy equipment

Examples:
- industrial metals-heavy proxy
- China-linked commodity basket

## Option 3: China macro release proxy

Use this only if a stable daily price-like proxy is unavailable.
This is weaker for the current architecture because the pipeline is daily-series oriented.

Examples:
- PMI surprise flag
- credit impulse proxy
- property activity event flag

## Current rule for this repo

Pick one series only for phase 1.
Do not mix multiple China interpretations into one field.

Selection rule:

1. If the priority is cross-market sentiment, use a broad China equity proxy.
2. If the priority is export/manufacturing transmission, use an industrial-demand proxy.
3. If neither is stable enough, leave China proxy symbols unset and keep the field optional.

## Practical guidance

For the current Korea stock model, the better default is usually:

1. broad China equity proxy first
2. industrial-demand proxy second

Reason:
- Korea stock selection is already price-driven.
- A daily tradable China market proxy fits the existing feature pipeline better than sparse macro releases.
- It can later be complemented with event flags without changing the base architecture.

## Operational rule

When `ALPHAVANTAGE_CHINA_PROXY_SYMBOLS` is empty:

- collector should not fail
- `china_proxy_close` remains null
- derived fields remain null
- model pipeline continues normally

This is the intended behavior, not an error state.

## Current collection direction

China proxy candidate collection is moving to Alpha Vantage rather than FRED.

Recommended environment variables:

- `ALPHAVANTAGE_API_KEY`
- `ALPHAVANTAGE_BASE_URL`
- `ALPHAVANTAGE_CHINA_PROXY_SYMBOLS`

Recommended phase-1 candidates:

- `MCHI`
- `FXI`
- `KWEB`
