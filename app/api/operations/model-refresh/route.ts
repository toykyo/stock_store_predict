import { randomUUID } from "crypto";
import { spawn } from "child_process";
import path from "path";

import { NextResponse } from "next/server";
import { Pool, type PoolClient } from "pg";

export const runtime = "nodejs";

function getPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
}

async function updateRun(client: PoolClient, runId: string, status: string, notes: string | null, finished = false) {
  await client.query(
    `update batch_run_log set status = $2, notes = $3, finished_at = case when $4 then current_timestamp else finished_at end where run_id = $1`,
    [runId, status, notes, finished],
  );
}

async function runStep(client: PoolClient, runId: string, stepName: string, stepOrder: number, scriptName: string) {
  await client.query(
    `insert into batch_step_log (run_id, step_name, step_order, status, started_at)
     values ($1, $2, $3, 'running', current_timestamp)`,
    [runId, stepName, stepOrder],
  );

  const output = await new Promise<{ code: number; text: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", scriptName)], {
      cwd: process.cwd(),
      env: process.env,
      windowsHide: true,
    });
    let text = "";
    child.stdout.on("data", (chunk) => { text += String(chunk); });
    child.stderr.on("data", (chunk) => { text += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, text: text.slice(-4000) }));
  });

  await client.query(
    `update batch_step_log set status = $3, finished_at = current_timestamp, notes = $4 where run_id = $1 and step_name = $2`,
    [runId, stepName, output.code === 0 ? "completed" : "failed", output.text || null],
  );
  if (output.code !== 0) {
    throw new Error(`${stepName} failed: ${output.text || `exit code ${output.code}`}`);
  }
}

async function runModelRefresh(runId: string) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await runStep(client, runId, "train_models", 1, "train-baseline-models.mjs");
    await runStep(client, runId, "generate_predictions", 2, "run-predictions.mjs");
    await updateRun(client, runId, "completed", "Model training and latest prediction generation completed.", true);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateRun(client, runId, "failed", message.slice(-4000), true);
  } finally {
    client.release();
    await pool.end();
  }
}

export async function POST() {
  if (process.env.MODEL_OPERATION_EXECUTION_ENABLED !== "true") {
    return NextResponse.json({ error: "MODEL_OPERATION_EXECUTION_ENABLED must be true." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "DATABASE_URL is missing." }, { status: 500 });
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    const running = await client.query(
      `select run_id from batch_run_log where mode = 'ui_model_refresh' and status = 'running' limit 1`,
    );
    if ((running.rowCount ?? 0) > 0) {
      return NextResponse.json({ error: "A model refresh is already running.", runId: running.rows[0].run_id }, { status: 409 });
    }

    const runId = `ui-model-${randomUUID().slice(0, 12)}`;
    await client.query(
      `insert into batch_run_log (run_id, mode, started_at, status, step_count, notes)
       values ($1, 'ui_model_refresh', current_timestamp, 'running', 2, 'Started from the model operations page.')`,
      [runId],
    );
    void runModelRefresh(runId);
    return NextResponse.json({ runId, status: "running" }, { status: 202 });
  } finally {
    client.release();
    await pool.end();
  }
}
