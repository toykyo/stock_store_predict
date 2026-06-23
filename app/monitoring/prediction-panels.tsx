"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type {
  CurrentSectorStatusRow,
  CurrentSectorStockRow,
} from "./shared";
import {
  formatDate,
  formatPercent,
} from "./shared";

type Props = {
  currentSectors: CurrentSectorStatusRow[];
  latestCurrentSectorTradeDate: string | null;
};

type DialogState = { sectorCode: string; sectorName: string } | null;

type DialogDataState =
  | { status: "idle"; rows: []; error: null }
  | { status: "loading"; rows: []; error: null }
  | { status: "loaded"; rows: CurrentSectorStockRow[]; error: null }
  | { status: "error"; rows: []; error: string };

function formatMoney(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  if (value >= 1_0000_0000) {
    return `${(value / 1_0000_0000).toFixed(1)}B`;
  }

  if (value >= 1_0000) {
    return `${(value / 1_0000).toFixed(0)}M`;
  }

  return value.toLocaleString("en-US");
}

function StockDialog({
  dialog,
  dataState,
  onClose,
}: {
  dialog: DialogState;
  dataState: DialogDataState;
  onClose: () => void;
}) {
  if (!dialog) {
    return null;
  }

  return (
    <div className="dialog-backdrop" onClick={onClose} role="presentation">
      <div className="dialog-panel" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <div className="dialog-header">
          <div>
            <p className="eyebrow">Latest stored trade date constituent stocks</p>
            <h3>Current sector constituents</h3>
            <small>{dialog.sectorName}</small>
          </div>
          <button className="dialog-close" type="button" onClick={onClose}>
            Close
          </button>
        </div>

        {dataState.status === "loading" ? <div className="table-empty">Loading...</div> : null}
        {dataState.status === "error" ? <div className="table-empty">{dataState.error}</div> : null}
        {dataState.status === "loaded" && dataState.rows.length === 0 ? (
          <div className="table-empty">No rows available for this sector.</div>
        ) : null}

        {dataState.status === "loaded" && dataState.rows.length > 0 ? (
          <div className="table-block dialog-table">
            <div className="table-row header dialog-stock-row">
              <span>Ticker</span>
              <span>Stock</span>
              <span>Mkt</span>
              <span>Close</span>
              <span>1D Ret.</span>
              <span>T.Value</span>
              <span>M.Cap</span>
            </div>
            {dataState.rows.map((row) => (
              <div className="table-row dialog-stock-row" key={row.ticker}>
                <span>{row.ticker}</span>
                <span>
                  <Link className="stock-name-link" href={`/stocks/${row.ticker}`}>
                    <strong>{row.name}</strong>
                  </Link>
                  <small>{formatDate(row.tradeDate)}</small>
                </span>
                <span>{row.market ?? "-"}</span>
                <span>{formatMoney(row.closePrice)}</span>
                <span>{formatPercent(row.changeRate)}</span>
                <span>{formatMoney(row.tradingValue)}</span>
                <span>{formatMoney(row.marketCap)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PredictionPanels({
  currentSectors,
  latestCurrentSectorTradeDate,
}: Props) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const [currentSearch, setCurrentSearch] = useState("");
  const [dataState, setDataState] = useState<DialogDataState>({
    status: "idle",
    rows: [],
    error: null,
  });

  const normalizedCurrentSearch = currentSearch.trim().toLowerCase();
  const filteredCurrentSectors = normalizedCurrentSearch
    ? currentSectors.filter((row) => row.searchKeywords.toLowerCase().includes(normalizedCurrentSearch))
    : currentSectors;
  const visibleCurrentSectors = normalizedCurrentSearch ? filteredCurrentSectors : filteredCurrentSectors.slice(0, 18);

  useEffect(() => {
    if (!dialog) {
      setDataState({ status: "idle", rows: [], error: null });
      return;
    }

    const controller = new AbortController();
    const endpoint = `/api/monitoring/current-sector-stocks?sector=${encodeURIComponent(dialog.sectorCode)}`;

    setDataState({ status: "loading", rows: [], error: null });

    fetch(endpoint, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Request failed: ${response.status}`);
        }

        return response.json();
      })
      .then((rows) => {
        setDataState({
          status: "loaded",
          rows: Array.isArray(rows) ? rows : [],
          error: null,
        });
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === "AbortError") {
          return;
        }

        setDataState({
          status: "error",
          rows: [],
          error: "Unable to load rows for this sector.",
        });
      });

    return () => controller.abort();
  }, [dialog]);

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Kiwoom ka10100 upName board</p>
            <h2>Current sector status</h2>
            <small>Latest stored trade date {formatDate(latestCurrentSectorTradeDate)} actual sector rank grouped by Kiwoom upName.</small>
          </div>
        </div>
        <div className="panel-search">
          <input
            className="panel-search-input"
            type="text"
            value={currentSearch}
            onChange={(event) => setCurrentSearch(event.target.value)}
            placeholder="Search sector or stock"
          />
        </div>
        <div className="table-block">
          <div className="table-row header current-sector-row">
            <span>C.Rank</span>
            <span>Sector</span>
            <span>Mkt</span>
            <span>1D Ret.</span>
          </div>
          {visibleCurrentSectors.map((row) => (
            <button
              className="table-row table-row-button current-sector-row"
              key={`current-${row.sectorCode}`}
              type="button"
              onClick={() => setDialog({ sectorCode: row.sectorCode, sectorName: row.sectorName })}
            >
              <span>{row.currentRank}</span>
              <span>
                <strong>{row.sectorName}</strong>
                <small>{row.sectorCode}</small>
                <small>{row.currentStockCount} stocks in this upName group</small>
              </span>
              <span>{row.market ?? "-"}</span>
              <span>{formatPercent(row.sectorReturn1d)}</span>
            </button>
          ))}
          {visibleCurrentSectors.length === 0 ? <div className="table-empty">No sectors match this search.</div> : null}
        </div>
      </section>

      <StockDialog dialog={dialog} dataState={dataState} onClose={() => setDialog(null)} />
    </>
  );
}
