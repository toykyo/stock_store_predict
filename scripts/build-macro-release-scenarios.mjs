import { closePool, withClient } from "./lib/db.mjs";

const LOOKAHEAD_DAYS = 7;

const RULES = {
  us_cpi_yoy: {
    above: {
      summary: "Inflation above expectations can lift yields and the dollar while reducing risk appetite.",
      factors: [["us_10y_yield", "up"], ["dxy_close", "up"], ["vix_close", "up"], ["sox_return_1d", "down"]],
      sectors: [["growth", "down"], ["semiconductor", "down"], ["financial", "mixed"]],
    },
    in_line: {
      summary: "An in-line inflation release usually preserves the prevailing rate and risk regime.",
      factors: [["us_10y_yield", "neutral"], ["dxy_close", "neutral"], ["vix_close", "down"]],
      sectors: [["growth", "neutral"], ["semiconductor", "neutral"]],
    },
    below: {
      summary: "Inflation below expectations can ease rate pressure and support duration-sensitive risk assets.",
      factors: [["us_10y_yield", "down"], ["dxy_close", "down"], ["vix_close", "down"], ["sox_return_1d", "up"]],
      sectors: [["growth", "up"], ["semiconductor", "up"], ["financial", "mixed"]],
    },
  },
  us_unemployment_rate: {
    above: {
      summary: "Higher unemployment signals weaker labor demand; rates may ease but cyclical earnings risk rises.",
      factors: [["us_10y_yield", "down"], ["vix_close", "up"], ["sox_return_1d", "down"]],
      sectors: [["industrial", "down"], ["consumer", "down"], ["defensive", "up"]],
    },
    in_line: {
      summary: "An in-line employment release keeps the current growth and policy path intact.",
      factors: [["us_10y_yield", "neutral"], ["vix_close", "neutral"]],
      sectors: [["cyclical", "neutral"], ["defensive", "neutral"]],
    },
    below: {
      summary: "Lower unemployment supports growth but can revive rate-hike concerns if labor conditions overheat.",
      factors: [["us_10y_yield", "up"], ["dxy_close", "up"], ["vix_close", "mixed"]],
      sectors: [["industrial", "up"], ["consumer", "up"], ["growth", "mixed"]],
    },
  },
  us_fed_funds_rate: {
    above: {
      summary: "A more restrictive policy outcome raises discount-rate pressure and favors defensive positioning.",
      factors: [["us_2y_yield", "up"], ["dxy_close", "up"], ["vix_close", "up"], ["sox_return_1d", "down"]],
      sectors: [["growth", "down"], ["semiconductor", "down"], ["financial", "mixed"]],
    },
    in_line: {
      summary: "An expected policy decision shifts attention to guidance rather than the rate level itself.",
      factors: [["us_2y_yield", "neutral"], ["vix_close", "neutral"]],
      sectors: [["market", "neutral"]],
    },
    below: {
      summary: "A more accommodative policy outcome supports duration-sensitive assets but may signal growth concern.",
      factors: [["us_2y_yield", "down"], ["dxy_close", "down"], ["vix_close", "down"], ["sox_return_1d", "up"]],
      sectors: [["growth", "up"], ["semiconductor", "up"], ["defensive", "mixed"]],
    },
  },
};

function asImpacts(entries) {
  return entries.map(([key, direction]) => ({ key, direction, expectedStartDays: 0, expectedDurationDays: 5 }));
}

function scenarioRows(event) {
  const rule = RULES[event.indicator_key];
  if (!rule) return [];

  return Object.entries(rule).map(([scenarioKey, scenario]) => ({
    releaseEventId: event.release_event_id,
    scenarioKey,
    macroSummary: scenario.summary,
    factorImpacts: asImpacts(scenario.factors),
    sectorImpacts: scenario.sectors.map(([sector, direction]) => ({ sector, direction })),
    stockDirection: scenarioKey === "above" ? "negative" : scenarioKey === "below" ? "positive" : "neutral",
  }));
}

async function run() {
  const result = await withClient(async (client) => {
    const { rows: events } = await client.query(
      `
        select release_event_id, indicator_key, event_name, scheduled_at
        from macro_release_event
        where release_status = 'scheduled'
          and scheduled_at >= current_timestamp - interval '1 day'
          and scheduled_at < current_timestamp + ($1::integer * interval '1 day')
          and indicator_key = any($2::varchar[])
        order by scheduled_at
      `,
      [LOOKAHEAD_DAYS, Object.keys(RULES)],
    );

    let scenarioCount = 0;
    for (const event of events) {
      const rows = scenarioRows(event);
      if (rows.length === 0) continue;
      await client.query("delete from macro_release_scenario where release_event_id = $1", [event.release_event_id]);
      for (const row of rows) {
        await client.query(
          `
            insert into macro_release_scenario (
              release_event_id, scenario_key, macro_summary, factor_impacts_json,
              sector_impacts_json, stock_direction, confidence, llm_model, created_at
            ) values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, current_timestamp)
          `,
          [
            row.releaseEventId,
            row.scenarioKey,
            row.macroSummary,
            JSON.stringify(row.factorImpacts),
            JSON.stringify(row.sectorImpacts),
            row.stockDirection,
            0.55,
            "rule_based_macro_release_v1",
          ],
        );
        scenarioCount += 1;
      }
    }

    return { eventCount: events.length, scenarioCount, lookaheadDays: LOOKAHEAD_DAYS };
  });

  console.log(JSON.stringify({ status: "ok", ...result }, null, 2));
}

run()
  .catch((error) => {
    console.error("[macro-release-scenarios] refresh failed");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closePool);
