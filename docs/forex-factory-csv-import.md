# External Economic Calendar CSV Import

## Trusted source and import result (2026-09-10)

The user accepts CSV Actual and Forecast as trusted inputs. This is an operational
decision; it does not assert that pre-release Forecast snapshots were independently verified.
The import committed 13,469 raw rows and mapped 84 release events (16 inserted,
68 updated). UTC date range: 2024-01-01 through 2026-09-09.
Classification now compares Actual directly with Forecast; equality alone is in_line.
Numeric differences remain computable as actual_value - consensus_value in percentage points
for the three mapped rate indicators. No model weights were activated by this import.

| Indicator | Above | In line | Below |
|---|---:|---:|---:|
| CPI YoY | 8 | 10 | 13 |
| Unemployment | 11 | 9 | 12 |
| Fed decision | 0 | 20 | 1 |

The FRED release-outcome backfill skips events with consensus values to preserve
these trusted Actual/Forecast pairs and their outcome classification.

## UTC time contract (2026-09-10)

New collector CSV files must supply Date and Time in UTC (24-hour HH:mm).
An optional Timezone column explicitly identifies UTC; absent Timezone defaults to UTC.
The importer does not convert new CSV timestamps. Mapped event scheduled_at uses
the supplied UTC date and time, rather than midnight. The existing database column
is timestamp without time zone; this importer writes UTC wall-clock values.
Rows without a precise time, or explicitly marked with another timezone, are raw-only.

The historical forex-factory-calendar-2026-09-08.csv was converted once from
America/New_York, including DST and date rollovers. OriginalDate, OriginalTime,
and Timezone preserve provenance. Non-clock rows retain their New York date and
timezone because no exact UTC instant is known. The original file is preserved
with the .new-york.bak suffix. Do not run the conversion again on this UTC file.
Future collectors should include Timezone=UTC and may omit the Original columns.

This project does not run a Forex Factory crawler. A separately maintained collector can write a CSV using this schema, then this importer validates and stores it.

## Automated external collector pipeline

The external collector is started by this project, but remains in its own repository. Its default entry command is:

```text
python collector.py --from YYYY-MM-DD --end YYYY-MM-DD
```

The pipeline passes `FOREX_FACTORY_CSV_OUTPUT_PATH` as an environment variable. `collector.py` must write its UTF-8 CSV to that path. Configure the external project in `.env`. `FOREX_FACTORY_COLLECTOR_COMMAND` is the executable and `FOREX_FACTORY_COLLECTOR_ARGS_JSON` is its fixed argument array.

```dotenv
FOREX_FACTORY_PIPELINE_ENABLED=true
FOREX_FACTORY_COLLECTOR_COMMAND=python
FOREX_FACTORY_COLLECTOR_ARGS_JSON=["collector.py"]
FOREX_FACTORY_COLLECTOR_WORKDIR=D:/Project/forex-factory-collector
FOREX_FACTORY_CSV_OUTPUT_PATH=D:/Project/stock_anal/artifacts/imports/forex-factory-calendar.csv
FOREX_FACTORY_COLLECTOR_FROM_ARG=--from
FOREX_FACTORY_COLLECTOR_TO_ARG=--end
FOREX_FACTORY_COLLECTOR_OUTPUT_ARG=
```

Run collection and import as one operation:

```powershell
npm run macro:forex-factory:run -- 2024-01-01 2024-12-31
```

Use `--dry-run` to run the collector and validate the CSV without writing to the database. On Windows npm, run it directly because npm consumes `--` options:

```powershell
node --env-file=.env scripts/run-forex-factory-calendar-pipeline.mjs --from 2024-01-01 --to 2024-12-31 --dry-run
```

The pipeline rejects missing, empty, or unchanged output files.

When `FOREX_FACTORY_PIPELINE_ENABLED=true`, nightly invokes the same pipeline before macro release scenarios are built. It requests `today - FOREX_FACTORY_PIPELINE_LOOKBACK_DAYS` through `today + FOREX_FACTORY_PIPELINE_LOOKAHEAD_DAYS`; both default to 14. A collector failure is logged as a warning and does not block the remaining nightly model workflow.

Required headers are `Date` and `Currency`. The importer accepts `Event`, `Detail`, `Title`, or `Name` for the event title, and accepts `Forecast`, `Estimate`, or `Consensus` for the consensus column.

```csv
Date,Time,Currency,Impact,Event,Actual,Forecast,Previous
2024-06-12,08:30am,USD,High,CPI y/y,3.3%,3.4%,3.4%
2024-06-12,08:30am,USD,High,Core CPI y/y,3.4%,3.5%,3.6%
2024-06-07,08:30am,USD,High,Unemployment Rate,4.0%,3.9%,3.9%
```

`Date` must be ISO `YYYY-MM-DD`. Each value cell must contain one numeric value, optionally with `%`, `K`, `M`, `B`, or `T`. The importer stores every valid row in `macro_calendar_external_import_raw`; it writes selected USD rows to `macro_release_event` only for headline CPI YoY, headline PPI YoY, unemployment rate, and Fed rate decisions. Other rows remain outside the model path until an explicit mapping is added.

Run a preview first:

```powershell
node --env-file=.env scripts/import-forex-factory-calendar-csv.mjs --file D:\data\ff-calendar-2024.csv --from 2024-01-01 --to 2024-12-31 --dry-run
```

Then import:

```powershell
npm run macro:forex-factory:import -- D:\data\ff-calendar-2024.csv 2024-01-01 2024-12-31
```
