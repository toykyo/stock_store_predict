# CPI and unemployment CSV validation

Checked: 2026-09-10
Input: artifacts/imports/forex-factory-calendar-2026-09-08.csv

## Result

All 63 CSV Actual values match the headline figures in the BLS archive pages for their CSV release dates: CPI YoY 31/31; unemployment 32/32. These are archive-page comparisons, not proof that each page is an immutable original publication. BLS can reissue releases with corrections.

Forecast is present for all 63 rows but was not independently verified against pre-release snapshots. The CSV has no forecast captured_at or revision history. Do not mark forecast vintage as verified. Previous values were not verified in this audit. UTC conversion was checked in the preceding task; this report tests Actual values.

## Definition and implementation findings

- CSV CPI YoY is the headline CPI-U 12-month change before seasonal adjustment. The FRED collector defaults to CPIAUCSL, a seasonally adjusted index, and derives YoY. Do not require exact equality between these differently constructed series. Source: https://fred.stlouisfed.org/series/CPIAUCSL
- CSV unemployment corresponds to the headline unemployment rate of the release; later time-series revisions need not equal historical release figures.
- October 2025 household survey data were not collected during the shutdown; the November employment release explains the missing October observation. Source: https://www.bls.gov/news.release/archives/empsit_12162025.htm
- The November 2025 CPI release explains the missing October survey data. Source: https://www.bls.gov/news.release/archives/cpi_12182025.htm
- The importer currently uses tolerance=0.1 percentage point for CPI and unemployment. It is an implementation policy, not a verified market-consensus definition of in-line. It can classify a one-tenth-point surprise as in-line, and uses floating-point boundary comparisons. Preserve the numeric surprise and decide/validate classification thresholds before model evaluation.
- No DB import, model training, or production setting changes were performed by this audit.

## Per-release evidence

| Release date | Event | CSV Actual (%) | BLS archive (%) | CSV Forecast (%) (not independently verified) | Status | BLS source |
|---|---|---:|---:|---:|---|---|
| 2024-01-05 | Unemployment Rate | 3.7 | 3.7 | 3.8 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_01052024.htm) |
| 2024-01-11 | CPI y/y | 3.4 | 3.4 | 3.2 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_01112024.htm) |
| 2024-02-02 | Unemployment Rate | 3.7 | 3.7 | 3.8 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_02022024.htm) |
| 2024-02-13 | CPI y/y | 3.1 | 3.1 | 2.9 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_02132024.htm) |
| 2024-03-08 | Unemployment Rate | 3.9 | 3.9 | 3.7 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_03082024.htm) |
| 2024-03-12 | CPI y/y | 3.2 | 3.2 | 3.1 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_03122024.htm) |
| 2024-04-05 | Unemployment Rate | 3.8 | 3.8 | 3.9 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_04052024.htm) |
| 2024-04-10 | CPI y/y | 3.5 | 3.5 | 3.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_04102024.htm) |
| 2024-05-03 | Unemployment Rate | 3.9 | 3.9 | 3.8 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_05032024.htm) |
| 2024-05-15 | CPI y/y | 3.4 | 3.4 | 3.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_05152024.htm) |
| 2024-06-07 | Unemployment Rate | 4 | 4.0 | 3.9 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_06072024.htm) |
| 2024-06-12 | CPI y/y | 3.3 | 3.3 | 3.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_06122024.htm) |
| 2024-07-05 | Unemployment Rate | 4.1 | 4.1 | 4 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_07052024.htm) |
| 2024-07-11 | CPI y/y | 3 | 3.0 | 3.1 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_07112024.htm) |
| 2024-08-02 | Unemployment Rate | 4.3 | 4.3 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_08022024.htm) |
| 2024-08-14 | CPI y/y | 2.9 | 2.9 | 3 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_08142024.htm) |
| 2024-09-06 | Unemployment Rate | 4.2 | 4.2 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_09062024.htm) |
| 2024-09-11 | CPI y/y | 2.5 | 2.5 | 2.5 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_09112024.htm) |
| 2024-10-04 | Unemployment Rate | 4.1 | 4.1 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_10042024.htm) |
| 2024-10-10 | CPI y/y | 2.4 | 2.4 | 2.3 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_10102024.htm) |
| 2024-11-01 | Unemployment Rate | 4.1 | 4.1 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_11012024.htm) |
| 2024-11-13 | CPI y/y | 2.6 | 2.6 | 2.6 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_11132024.htm) |
| 2024-12-06 | Unemployment Rate | 4.2 | 4.2 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_12062024.htm) |
| 2024-12-11 | CPI y/y | 2.7 | 2.7 | 2.7 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_12112024.htm) |
| 2025-01-10 | Unemployment Rate | 4.1 | 4.1 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_01102025.htm) |
| 2025-01-15 | CPI y/y | 2.9 | 2.9 | 2.9 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_01152025.htm) |
| 2025-02-07 | Unemployment Rate | 4 | 4.0 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_02072025.htm) |
| 2025-02-12 | CPI y/y | 3 | 3.0 | 2.9 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_02122025.htm) |
| 2025-03-07 | Unemployment Rate | 4.1 | 4.1 | 4 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_03072025.htm) |
| 2025-03-12 | CPI y/y | 2.8 | 2.8 | 2.9 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_03122025.htm) |
| 2025-04-04 | Unemployment Rate | 4.2 | 4.2 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_04042025.htm) |
| 2025-04-10 | CPI y/y | 2.4 | 2.4 | 2.5 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_04102025.htm) |
| 2025-05-02 | Unemployment Rate | 4.2 | 4.2 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_05022025.htm) |
| 2025-05-13 | CPI y/y | 2.3 | 2.3 | 2.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_05132025.htm) |
| 2025-06-06 | Unemployment Rate | 4.2 | 4.2 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_06062025.htm) |
| 2025-06-11 | CPI y/y | 2.4 | 2.4 | 2.5 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_06112025.htm) |
| 2025-07-03 | Unemployment Rate | 4.1 | 4.1 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_07032025.htm) |
| 2025-07-15 | CPI y/y | 2.7 | 2.7 | 2.6 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_07152025.htm) |
| 2025-08-01 | Unemployment Rate | 4.2 | 4.2 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_08012025.htm) |
| 2025-08-12 | CPI y/y | 2.7 | 2.7 | 2.8 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_08122025.htm) |
| 2025-09-05 | Unemployment Rate | 4.3 | 4.3 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_09052025.htm) |
| 2025-09-11 | CPI y/y | 2.9 | 2.9 | 2.9 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_09112025.htm) |
| 2025-10-24 | CPI y/y | 3 | 3.0 | 3.1 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_10242025.htm) |
| 2025-11-20 | Unemployment Rate | 4.4 | 4.4 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_11202025.htm) |
| 2025-12-16 | Unemployment Rate | 4.6 | 4.6 | 4.5 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_12162025.htm) |
| 2025-12-18 | CPI y/y | 2.7 | 2.7 | 3.1 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_12182025.htm) |
| 2026-01-09 | Unemployment Rate | 4.4 | 4.4 | 4.5 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_01092026.htm) |
| 2026-01-13 | CPI y/y | 2.7 | 2.7 | 2.7 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_01132026.htm) |
| 2026-02-11 | Unemployment Rate | 4.3 | 4.3 | 4.4 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_02112026.htm) |
| 2026-02-13 | CPI y/y | 2.4 | 2.4 | 2.5 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_02132026.htm) |
| 2026-03-06 | Unemployment Rate | 4.4 | 4.4 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_03062026.htm) |
| 2026-03-11 | CPI y/y | 2.4 | 2.4 | 2.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_03112026.htm) |
| 2026-04-03 | Unemployment Rate | 4.3 | 4.3 | 4.4 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_04032026.htm) |
| 2026-04-10 | CPI y/y | 3.3 | 3.3 | 3.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_04102026.htm) |
| 2026-05-08 | Unemployment Rate | 4.3 | 4.3 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_05082026.htm) |
| 2026-05-12 | CPI y/y | 3.8 | 3.8 | 3.7 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_05122026.htm) |
| 2026-06-05 | Unemployment Rate | 4.3 | 4.3 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_06052026.htm) |
| 2026-06-10 | CPI y/y | 4.2 | 4.2 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_06102026.htm) |
| 2026-07-02 | Unemployment Rate | 4.2 | 4.2 | 4.3 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_07022026.htm) |
| 2026-07-14 | CPI y/y | 3.5 | 3.5 | 3.8 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_07142026.htm) |
| 2026-08-07 | Unemployment Rate | 4.1 | 4.1 | 4.2 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_08072026.htm) |
| 2026-08-12 | CPI y/y | 3.4 | 3.4 | 3.4 | match | [Archive](https://www.bls.gov/news.release/archives/cpi_08122026.htm) |
| 2026-09-04 | Unemployment Rate | 4.1 | 4.1 | 4.1 | match | [Archive](https://www.bls.gov/news.release/archives/empsit_09042026.htm) |

