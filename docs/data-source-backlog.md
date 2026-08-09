# Data Source Backlog

These variables are intentionally excluded from nightly collection and model features until a stable automated source is configured.

| Variable group | Current state | Requirement to enable |
| --- | --- | --- |
| BDI | Disabled. No verified public CSV endpoint is configured. | A stable public URL with date and value columns, followed by collector validation. |
| China manual macro values | Disabled. Manual environment values are not accepted in the automated pipeline. | An NBS, FRED, or other documented automated source. |
| China industrial production and retail sales | No populated observations yet. | Verify NBS parser output over multiple publication cycles, then backfill. |
| TSMC monthly revenue fallback | Disabled. Embedded bootstrap values are retained only as raw reference data. | A stable official TSMC URL discovery and parser that obtains each newly published monthly file. |
| Semiconductor memory pricing and HBM supply | Disabled. No public automated source is configured. | A licensed or stable public API with reproducible historical coverage. |
