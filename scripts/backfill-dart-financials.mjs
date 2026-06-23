import { closePool, withClient } from "./lib/db.mjs";
import { writeArtifact } from "./lib/files.mjs";
import {
  collectDartFinancialStatementRaw,
  inferFinancialReportRequest,
} from "./collectors/dart-financial.mjs";
import { getFinancialDisclosureCandidatesInRange } from "./repositories/dart-disclosure.mjs";
import {
  getStockFinancialRefreshCounts,
  hasStockFinancialStatementRaw,
  rebuildStockFinancialAsofDaily,
  rebuildStockFinancialRatioSnapshots,
  rebuildStockFinancialSnapshots,
  upsertStockFinancialStatementRawRows,
} from "./repositories/dart-financial.mjs";

function parseArgs(argv) {
  const args = {
    from: "2024-01-01",
    to: new Date().toISOString().slice(0, 10),
    limit: null,
    noRefresh: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) {
      continue;
    }

    const key = raw.slice(2);
    if (key === "no-refresh") {
      args.noRefresh = true;
      continue;
    }

    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      continue;
    }

    if (key === "from") {
      args.from = next;
      index += 1;
    } else if (key === "to") {
      args.to = next;
      index += 1;
    } else if (key === "limit") {
      const parsed = Number(next);
      args.limit = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      index += 1;
    }
  }

  return args;
}

function fsDivToStatementType(fsDiv) {
  return fsDiv === "CFS" ? "consolidated" : "separate";
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const runId = `dart-financial-backfill-${Date.now()}`;
  const startedAt = new Date().toISOString();

  const summary = await withClient(async (client) => {
    const candidates = await getFinancialDisclosureCandidatesInRange(client, args.from, args.to);
    const targetCandidates = args.limit ? candidates.slice(0, args.limit) : candidates;

    let insertedRows = 0;
    let insertedCandidates = 0;
    let skippedCandidates = 0;
    const details = [];

    for (const candidate of targetCandidates) {
      const inferred = inferFinancialReportRequest(candidate.report_name, candidate.filed_date);
      if (!inferred) {
        skippedCandidates += 1;
        details.push({
          ticker: candidate.ticker,
          filedDate: candidate.filed_date,
          reportName: candidate.report_name,
          status: "skipped",
          reason: "report_inference_failed",
        });
        continue;
      }

      const collectedRows = [];
      let hadInsertion = false;

      for (const fsDiv of ["CFS", "OFS"]) {
        const statementType = fsDivToStatementType(fsDiv);
        const exists = await hasStockFinancialStatementRaw(client, {
          ticker: candidate.ticker,
          reportCode: inferred.reportCode,
          statementType,
          disclosedAt: candidate.filed_date,
        });

        if (exists) {
          continue;
        }

        const result = await collectDartFinancialStatementRaw({
          ticker: candidate.ticker,
          corpCode: candidate.corp_code,
          businessYear: inferred.businessYear,
          reportCode: inferred.reportCode,
          fsDiv,
          disclosedAt: candidate.filed_date,
        });

        if ((result.rows ?? []).length > 0) {
          await upsertStockFinancialStatementRawRows(client, result.rows);
          insertedRows += result.rows.length;
          hadInsertion = true;
          collectedRows.push({
            fsDiv,
            rowCount: result.rows.length,
          });
        }
      }

      if (hadInsertion) {
        insertedCandidates += 1;
      } else {
        skippedCandidates += 1;
      }

      details.push({
        ticker: candidate.ticker,
        filedDate: candidate.filed_date,
        reportName: candidate.report_name,
        businessYear: inferred.businessYear,
        reportCode: inferred.reportCode,
        status: hadInsertion ? "inserted" : "skipped",
        collectedRows,
      });
    }

    let refreshSummary = null;
    if (!args.noRefresh) {
      const snapshotCount = await rebuildStockFinancialSnapshots(client);
      const ratioCount = await rebuildStockFinancialRatioSnapshots(client);
      const asofCount = await rebuildStockFinancialAsofDaily(client);
      const totals = await getStockFinancialRefreshCounts(client);
      refreshSummary = {
        snapshotCount,
        ratioCount,
        asofCount,
        totals,
      };
    }

    return {
      runId,
      from: args.from,
      to: args.to,
      candidateCount: candidates.length,
      processedCandidateCount: targetCandidates.length,
      insertedCandidates,
      skippedCandidates,
      insertedRows,
      refreshSummary,
      details: details.slice(0, 200),
    };
  });

  const payload = {
    run_id: summary.runId,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    ...summary,
  };

  const artifactPath = await writeArtifact(`${runId}.json`, payload);
  console.log(JSON.stringify({ ...payload, artifactPath }, null, 2));
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
