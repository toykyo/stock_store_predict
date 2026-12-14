import { closePool, withClient } from "./lib/db.mjs";

// Directions describe the expected movement of the named market factor. Convert
// them to a conservative broad-market bias only for factors with a clear sign.
const RISK_FACTOR_KEYS = new Set([
  "vix_close", "usdkrw_close", "dxy_close", "wti_close", "brent_close",
  "kr_3y_yield", "kr_10y_yield", "kr_credit_spread_aa_minus_3y",
  "kr_cp_91d_rate", "us_2y_yield", "us_10y_yield", "us_high_yield_spread",
]);
const RISK_ON_FACTOR_KEYS = new Set([
  "sox_return_1d", "china_proxy_close", "scfi_close", "copper_close",
]);

async function refreshNewsFeatures(client) {
  await client.query("truncate table stock_news_signal_daily, news_market_signal_daily");

  await client.query(`
    with active_impacts as (
      select
        d.trade_date,
        t.topic_id,
        t.market_bias,
        i.factor_key,
        i.direction,
        least(1::numeric, greatest(0::numeric,
          coalesce(t.importance, least(0.9::numeric, 0.25::numeric + t.source_count * 0.08::numeric))
          * coalesce(t.confidence, 0.42::numeric)
          * coalesce(i.confidence, 0.5::numeric)
          * case t.event_stage
              when 'implemented' then 1::numeric
              when 'developing' then 0.85::numeric
              when 'announced' then 0.7::numeric
              when 'resolved' then 0.3::numeric
              else 0.6::numeric
            end
        )) as intensity,
        case i.direction when 'up' then 1::numeric when 'down' then -1::numeric else 0::numeric end as direction_sign
      from economic_news_topic t
      join economic_news_factor_impact i on i.topic_id = t.topic_id
      cross join lateral generate_series(
        t.topic_date + i.expected_start_days,
        least(
          current_date,
          t.topic_date + i.expected_start_days + least(coalesce(i.expected_duration_days, 14), 90)
        ),
        interval '1 day'
      ) d(trade_date)
      where t.topic_date <= current_date
    ), scored as (
      select *,
        case
          when factor_key = any($1::text[]) then -direction_sign
          when factor_key = any($2::text[]) then direction_sign
          when market_bias = 'risk_on' then 1::numeric
          when market_bias = 'risk_off' then -1::numeric
          else 0::numeric
        end as market_sign
      from active_impacts
    )
    insert into news_market_signal_daily (
      trade_date, topic_count, news_intensity, market_bias_score,
      semiconductor_signal, china_signal, oil_signal, fx_signal, rate_signal, created_at
    )
    select
      trade_date::date,
      count(distinct topic_id)::integer,
      -- Average rather than sum: ten related headlines must not produce a tenfold model adjustment.
      least(1::numeric, avg(intensity)),
      greatest(-1::numeric, least(1::numeric, avg(intensity * market_sign))),
      greatest(-1::numeric, least(1::numeric, avg(case when factor_key = 'sox_return_1d' then intensity * direction_sign else 0 end))),
      greatest(-1::numeric, least(1::numeric, avg(case when factor_key = 'china_proxy_close' then intensity * direction_sign else 0 end))),
      greatest(-1::numeric, least(1::numeric, avg(case when factor_key in ('wti_close', 'brent_close') then intensity * direction_sign else 0 end))),
      greatest(-1::numeric, least(1::numeric, avg(case when factor_key in ('usdkrw_close', 'dxy_close') then intensity * direction_sign else 0 end))),
      greatest(-1::numeric, least(1::numeric, avg(case when factor_key in ('kr_3y_yield', 'kr_10y_yield', 'us_2y_yield', 'us_10y_yield', 'kr_credit_spread_aa_minus_3y', 'kr_cp_91d_rate', 'us_high_yield_spread') then intensity * direction_sign else 0 end))),
      current_timestamp
    from scored
    group by trade_date
  `, [[...RISK_FACTOR_KEYS], [...RISK_ON_FACTOR_KEYS]]);

  await client.query(`
    insert into stock_news_signal_daily (
      trade_date, ticker, news_attention_score, news_signal_score, topic_count, created_at
    )
    select
      p.trade_date,
      p.ticker,
      least(1::numeric, coalesce(m.news_intensity, 0) * (0.25::numeric + 0.75::numeric * p.trait_relevance)),
      greatest(-1::numeric, least(1::numeric,
        coalesce(m.market_bias_score, 0)
        * (case when p.is_defensive = 1 then -0.65::numeric else 1::numeric end)
        * (0.25::numeric + 0.75::numeric * p.trait_relevance)
      )),
      coalesce(m.topic_count, 0),
      current_timestamp
    from (
      select
        trade_date,
        ticker,
        greatest(
          coalesce((trait_flags_json ->> 'semiconductor')::numeric, 0),
          coalesce((trait_flags_json ->> 'chemical_material')::numeric, 0),
          coalesce((trait_flags_json ->> 'financial')::numeric, 0),
          coalesce((trait_flags_json ->> 'biotech')::numeric, 0),
          coalesce((trait_flags_json ->> 'construction_real_estate')::numeric, 0),
          coalesce((trait_flags_json ->> 'industrial')::numeric, 0),
          coalesce((trait_flags_json ->> 'china_sensitive')::numeric, 0),
          coalesce((trait_flags_json ->> 'theme_ai')::numeric, 0),
          coalesce((trait_flags_json ->> 'theme_defense')::numeric, 0)
        ) as trait_relevance,
        coalesce((trait_flags_json ->> 'defensive')::integer, 0) as is_defensive
      from stock_trait_profile_daily
    ) p
    join news_market_signal_daily m on m.trade_date = p.trade_date
  `);

  const { rows } = await client.query(`
    select
      (select count(*)::integer from news_market_signal_daily) as market_rows,
      (select count(*)::integer from stock_news_signal_daily) as stock_rows,
      (select max(trade_date)::text from news_market_signal_daily) as latest_signal_date
  `);
  return rows[0];
}

async function main() {
  const result = await withClient(refreshNewsFeatures);
  console.log(JSON.stringify({ status: "ok", ...result }, null, 2));
}

main()
  .catch((error) => {
    console.error("[news-features] refresh failed");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closePool);
