async function getKnownTickers(client, rows) {
  const tickers = [...new Set((rows ?? []).map((row) => row.ticker).filter(Boolean))];
  if (tickers.length === 0) {
    return new Set();
  }

  const result = await client.query(
    `
      select ticker
      from stock_master
      where ticker = any($1::varchar[])
    `,
    [tickers],
  );

  return new Set(result.rows.map((row) => row.ticker));
}

export async function upsertStockKiwoomBasicFinancialRows(client, rows) {
  if (!rows?.length) return;
  await client.query(`
    create table if not exists stock_kiwoom_basic_financial_daily (
      trade_date date not null,
      ticker varchar(20) not null,
      stock_name varchar(100), settlement_month numeric(6, 0), capital_hundred_mil numeric(24, 4),
      market_cap_hundred_mil numeric(24, 4), foreign_limit_exhaustion_rate numeric(12, 6), credit_ratio numeric(12, 6),
      per numeric(18, 6), eps numeric(24, 4), roe numeric(12, 6), pbr numeric(18, 6), enterprise_value numeric(24, 4), bps numeric(24, 4),
      revenue_hundred_mil numeric(24, 4), operating_income_hundred_mil numeric(24, 4), net_income_hundred_mil numeric(24, 4),
      collected_at timestamp not null default current_timestamp,
      primary key (trade_date, ticker)
    );
    create index if not exists idx_stock_kiwoom_basic_financial_ticker_date
      on stock_kiwoom_basic_financial_daily (ticker, trade_date desc);
  `);
  const knownTickers = await getKnownTickers(client, rows);
  for (const row of rows) {
    if (!row.trade_date || !row.ticker || !knownTickers.has(row.ticker)) continue;
    await client.query(`
      insert into stock_kiwoom_basic_financial_daily (
        trade_date, ticker, stock_name, settlement_month, capital_hundred_mil, market_cap_hundred_mil,
        foreign_limit_exhaustion_rate, credit_ratio, per, eps, roe, pbr, enterprise_value, bps,
        revenue_hundred_mil, operating_income_hundred_mil, net_income_hundred_mil
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      on conflict (trade_date, ticker) do update set
        stock_name=excluded.stock_name, settlement_month=excluded.settlement_month, capital_hundred_mil=excluded.capital_hundred_mil,
        market_cap_hundred_mil=excluded.market_cap_hundred_mil, foreign_limit_exhaustion_rate=excluded.foreign_limit_exhaustion_rate,
        credit_ratio=excluded.credit_ratio, per=excluded.per, eps=excluded.eps, roe=excluded.roe, pbr=excluded.pbr,
        enterprise_value=excluded.enterprise_value, bps=excluded.bps, revenue_hundred_mil=excluded.revenue_hundred_mil,
        operating_income_hundred_mil=excluded.operating_income_hundred_mil, net_income_hundred_mil=excluded.net_income_hundred_mil,
        collected_at=current_timestamp
    `, [row.trade_date,row.ticker,row.stock_name,row.settlement_month,row.capital_hundred_mil,row.market_cap_hundred_mil,row.foreign_limit_exhaustion_rate,row.credit_ratio,row.per,row.eps,row.roe,row.pbr,row.enterprise_value,row.bps,row.revenue_hundred_mil,row.operating_income_hundred_mil,row.net_income_hundred_mil]);
  }
}

export async function upsertStockForeignOwnershipRows(client, rows) {
  const knownTickers = await getKnownTickers(client, rows);

  for (const row of rows) {
    if (!row.trade_date || !row.ticker || !knownTickers.has(row.ticker)) {
      continue;
    }

    await client.query(
      `
        insert into stock_foreign_ownership_daily (
          trade_date,
          ticker,
          close_price,
          price_change,
          volume,
          foreign_holding_change_shares,
          foreign_holding_shares,
          foreign_ownership_rate,
          foreign_available_shares,
          foreign_limit_shares,
          foreign_limit_change_shares,
          foreign_limit_exhaustion_rate,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, current_timestamp
        )
        on conflict (trade_date, ticker) do update
        set close_price = excluded.close_price,
            price_change = excluded.price_change,
            volume = excluded.volume,
            foreign_holding_change_shares = excluded.foreign_holding_change_shares,
            foreign_holding_shares = excluded.foreign_holding_shares,
            foreign_ownership_rate = excluded.foreign_ownership_rate,
            foreign_available_shares = excluded.foreign_available_shares,
            foreign_limit_shares = excluded.foreign_limit_shares,
            foreign_limit_change_shares = excluded.foreign_limit_change_shares,
            foreign_limit_exhaustion_rate = excluded.foreign_limit_exhaustion_rate,
            collected_at = current_timestamp
      `,
      [
        row.trade_date,
        row.ticker,
        row.close_price,
        row.price_change,
        row.volume,
        row.foreign_holding_change_shares,
        row.foreign_holding_shares,
        row.foreign_ownership_rate,
        row.foreign_available_shares,
        row.foreign_limit_shares,
        row.foreign_limit_change_shares,
        row.foreign_limit_exhaustion_rate,
      ],
    );
  }
}

export async function upsertStockInvestorFlowRankRows(client, rows) {
  const knownTickers = await getKnownTickers(client, rows);

  for (const row of rows) {
    if (!row.query_date || !row.market || !row.period_days || !row.amount_or_quantity_type || !row.exchange_type || !row.ticker || !knownTickers.has(row.ticker)) {
      continue;
    }

    await client.query(
      `
        insert into stock_investor_flow_rank_snapshot (
          query_date,
          market,
          period_days,
          amount_or_quantity_type,
          exchange_type,
          ticker,
          stock_name,
          rank,
          period_price_change_rate,
          inst_net_buy_amt_mil,
          inst_net_buy_qty,
          inst_cont_buy_days,
          inst_cont_buy_qty,
          inst_cont_buy_amt_mil,
          foreign_net_buy_qty,
          foreign_net_buy_amt_mil,
          foreign_cont_buy_days,
          foreign_cont_buy_qty,
          foreign_cont_buy_amt_mil,
          total_net_buy_qty,
          total_net_buy_amt_mil,
          total_cont_buy_days,
          total_cont_net_buy_qty,
          total_cont_buy_amt_mil,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13, $14, $15, $16,
          $17, $18, $19, $20, $21, $22, $23, $24, current_timestamp
        )
        on conflict (query_date, market, period_days, amount_or_quantity_type, exchange_type, ticker) do update
        set stock_name = excluded.stock_name,
            rank = excluded.rank,
            period_price_change_rate = excluded.period_price_change_rate,
            inst_net_buy_amt_mil = excluded.inst_net_buy_amt_mil,
            inst_net_buy_qty = excluded.inst_net_buy_qty,
            inst_cont_buy_days = excluded.inst_cont_buy_days,
            inst_cont_buy_qty = excluded.inst_cont_buy_qty,
            inst_cont_buy_amt_mil = excluded.inst_cont_buy_amt_mil,
            foreign_net_buy_qty = excluded.foreign_net_buy_qty,
            foreign_net_buy_amt_mil = excluded.foreign_net_buy_amt_mil,
            foreign_cont_buy_days = excluded.foreign_cont_buy_days,
            foreign_cont_buy_qty = excluded.foreign_cont_buy_qty,
            foreign_cont_buy_amt_mil = excluded.foreign_cont_buy_amt_mil,
            total_net_buy_qty = excluded.total_net_buy_qty,
            total_net_buy_amt_mil = excluded.total_net_buy_amt_mil,
            total_cont_buy_days = excluded.total_cont_buy_days,
            total_cont_net_buy_qty = excluded.total_cont_net_buy_qty,
            total_cont_buy_amt_mil = excluded.total_cont_buy_amt_mil,
            collected_at = current_timestamp
      `,
      [
        row.query_date,
        row.market,
        row.period_days,
        row.amount_or_quantity_type,
        row.exchange_type,
        row.ticker,
        row.stock_name,
        row.rank,
        row.period_price_change_rate,
        row.inst_net_buy_amt_mil,
        row.inst_net_buy_qty,
        row.inst_cont_buy_days,
        row.inst_cont_buy_qty,
        row.inst_cont_buy_amt_mil,
        row.foreign_net_buy_qty,
        row.foreign_net_buy_amt_mil,
        row.foreign_cont_buy_days,
        row.foreign_cont_buy_qty,
        row.foreign_cont_buy_amt_mil,
        row.total_net_buy_qty,
        row.total_net_buy_amt_mil,
        row.total_cont_buy_days,
        row.total_cont_net_buy_qty,
        row.total_cont_buy_amt_mil,
      ],
    );
  }
}

export async function upsertStockShortSaleRows(client, rows) {
  const knownTickers = await getKnownTickers(client, rows);

  for (const row of rows) {
    if (!row.trade_date || !row.ticker || !knownTickers.has(row.ticker)) {
      continue;
    }

    await client.query(
      `
        insert into stock_short_sale_daily (
          trade_date,
          ticker,
          close_price,
          price_change,
          price_change_sign,
          price_change_rate,
          volume,
          short_sale_qty,
          cumulative_short_sale_qty,
          short_sale_trade_weight,
          short_sale_trade_value_thousand,
          short_sale_avg_price,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, current_timestamp
        )
        on conflict (trade_date, ticker) do update
        set close_price = excluded.close_price,
            price_change = excluded.price_change,
            price_change_sign = excluded.price_change_sign,
            price_change_rate = excluded.price_change_rate,
            volume = excluded.volume,
            short_sale_qty = excluded.short_sale_qty,
            cumulative_short_sale_qty = excluded.cumulative_short_sale_qty,
            short_sale_trade_weight = excluded.short_sale_trade_weight,
            short_sale_trade_value_thousand = excluded.short_sale_trade_value_thousand,
            short_sale_avg_price = excluded.short_sale_avg_price,
            collected_at = current_timestamp
      `,
      [
        row.trade_date,
        row.ticker,
        row.close_price,
        row.price_change,
        row.price_change_sign,
        row.price_change_rate,
        row.volume,
        row.short_sale_qty,
        row.cumulative_short_sale_qty,
        row.short_sale_trade_weight,
        row.short_sale_trade_value_thousand,
        row.short_sale_avg_price,
      ],
    );
  }
}

export async function upsertThemeGroupRows(client, rows) {
  for (const row of rows) {
    if (!row.query_date || !row.days_back || !row.rise_or_profit_type || !row.exchange_type || !row.theme_group_code) {
      continue;
    }

    await client.query(
      `
        insert into theme_group_snapshot (
          query_date,
          days_back,
          rise_or_profit_type,
          exchange_type,
          theme_group_code,
          theme_name,
          stock_count,
          price_change_sign,
          price_change_rate,
          rising_stock_count,
          falling_stock_count,
          period_profit_rate,
          main_stock_name,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13, current_timestamp
        )
        on conflict (query_date, days_back, rise_or_profit_type, exchange_type, theme_group_code) do update
        set theme_name = excluded.theme_name,
            stock_count = excluded.stock_count,
            price_change_sign = excluded.price_change_sign,
            price_change_rate = excluded.price_change_rate,
            rising_stock_count = excluded.rising_stock_count,
            falling_stock_count = excluded.falling_stock_count,
            period_profit_rate = excluded.period_profit_rate,
            main_stock_name = excluded.main_stock_name,
            collected_at = current_timestamp
      `,
      [
        row.query_date,
        row.days_back,
        row.rise_or_profit_type,
        row.exchange_type,
        row.theme_group_code,
        row.theme_name,
        row.stock_count,
        row.price_change_sign,
        row.price_change_rate,
        row.rising_stock_count,
        row.falling_stock_count,
        row.period_profit_rate,
        row.main_stock_name,
      ],
    );
  }
}

export async function upsertThemeComponentRows(client, rows) {
  const knownTickers = await getKnownTickers(client, rows);

  for (const row of rows) {
    if (!row.query_date || !row.days_back || !row.exchange_type || !row.theme_group_code || !row.ticker || !knownTickers.has(row.ticker)) {
      continue;
    }

    await client.query(
      `
        insert into theme_component_snapshot (
          query_date,
          days_back,
          exchange_type,
          theme_group_code,
          ticker,
          stock_name,
          current_price,
          price_change_sign,
          price_change,
          price_change_rate,
          accumulated_volume,
          sell_offer_price,
          sell_offer_size,
          buy_bid_price,
          buy_bid_size,
          period_profit_rate,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13, $14, $15, $16, current_timestamp
        )
        on conflict (query_date, days_back, exchange_type, theme_group_code, ticker) do update
        set stock_name = excluded.stock_name,
            current_price = excluded.current_price,
            price_change_sign = excluded.price_change_sign,
            price_change = excluded.price_change,
            price_change_rate = excluded.price_change_rate,
            accumulated_volume = excluded.accumulated_volume,
            sell_offer_price = excluded.sell_offer_price,
            sell_offer_size = excluded.sell_offer_size,
            buy_bid_price = excluded.buy_bid_price,
            buy_bid_size = excluded.buy_bid_size,
            period_profit_rate = excluded.period_profit_rate,
            collected_at = current_timestamp
      `,
      [
        row.query_date,
        row.days_back,
        row.exchange_type,
        row.theme_group_code,
        row.ticker,
        row.stock_name,
        row.current_price,
        row.price_change_sign,
        row.price_change,
        row.price_change_rate,
        row.accumulated_volume,
        row.sell_offer_price,
        row.sell_offer_size,
        row.buy_bid_price,
        row.buy_bid_size,
        row.period_profit_rate,
      ],
    );
  }
}

export async function upsertStockProgramTradingRows(client, rows) {
  const knownTickers = await getKnownTickers(client, rows);

  for (const row of rows) {
    if (!row.trade_date || !row.market || !row.exchange_type || !row.ticker || !knownTickers.has(row.ticker)) {
      continue;
    }

    await client.query(
      `
        insert into stock_program_trading_daily (
          trade_date,
          market,
          exchange_type,
          ticker,
          stock_name,
          current_price,
          price_change_sign,
          price_change,
          buy_execution_qty_thousand,
          buy_execution_amt_mil,
          sell_execution_qty_thousand,
          sell_execution_amt_mil,
          net_buy_amt_mil,
          all_trade_ratio,
          total_buy_execution_qty_thousand,
          total_buy_execution_amt_mil,
          total_sell_execution_qty_thousand,
          total_sell_execution_amt_mil,
          total_net_buy_amt_mil,
          collected_at
        )
        values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16, $17, $18, $19, current_timestamp
        )
        on conflict (trade_date, market, exchange_type, ticker) do update
        set stock_name = excluded.stock_name,
            current_price = excluded.current_price,
            price_change_sign = excluded.price_change_sign,
            price_change = excluded.price_change,
            buy_execution_qty_thousand = excluded.buy_execution_qty_thousand,
            buy_execution_amt_mil = excluded.buy_execution_amt_mil,
            sell_execution_qty_thousand = excluded.sell_execution_qty_thousand,
            sell_execution_amt_mil = excluded.sell_execution_amt_mil,
            net_buy_amt_mil = excluded.net_buy_amt_mil,
            all_trade_ratio = excluded.all_trade_ratio,
            total_buy_execution_qty_thousand = excluded.total_buy_execution_qty_thousand,
            total_buy_execution_amt_mil = excluded.total_buy_execution_amt_mil,
            total_sell_execution_qty_thousand = excluded.total_sell_execution_qty_thousand,
            total_sell_execution_amt_mil = excluded.total_sell_execution_amt_mil,
            total_net_buy_amt_mil = excluded.total_net_buy_amt_mil,
            collected_at = current_timestamp
      `,
      [
        row.trade_date,
        row.market,
        row.exchange_type,
        row.ticker,
        row.stock_name,
        row.current_price,
        row.price_change_sign,
        row.price_change,
        row.buy_execution_qty_thousand,
        row.buy_execution_amt_mil,
        row.sell_execution_qty_thousand,
        row.sell_execution_amt_mil,
        row.net_buy_amt_mil,
        row.all_trade_ratio,
        row.total_buy_execution_qty_thousand,
        row.total_buy_execution_amt_mil,
        row.total_sell_execution_qty_thousand,
        row.total_sell_execution_amt_mil,
        row.total_net_buy_amt_mil,
      ],
    );
  }
}
