import Link from "next/link";

import { getMacroTrendDetail } from "../../monitoring/data";
import { formatDate, formatPercent } from "../../monitoring/shared";
import { MacroMarketChart } from "./macro-market-chart";
import { MacroMarketRelativeChart } from "./macro-market-relative-chart";

function formatLevel(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export default async function MacroOilFxPage() {
  const detail = await getMacroTrendDetail();

  return (
    <main className="monitor-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Macro detail</p>
          <h1>유가 / 환율 추이</h1>
          <p className="hero-copy">
            USD/KRW 환율과 원유 가격의 절대값 추이를 확인하는 페이지입니다. 절대값 차트와 함께 KOSPI, KOSDAQ을
            100 기준으로 정규화한 비교 차트를 추가해, 유가와 달러가 국내 지수와 어떤 상대 움직임을 보였는지 같이 볼 수 있게 했습니다.
          </p>
        </div>
        <div className="hero-meta">
          <span>Latest macro date</span>
          <strong>{formatDate(detail.latestTradeDate)}</strong>
          <small>Data source: macro_feature_daily + market_daily_factors</small>
        </div>
      </section>

      <section className="page-actions">
        <Link className="detail-link" href="/">
          Back to monitoring
        </Link>
      </section>

      <section className="detail-grid">
        <div className="detail-metrics">
          <div className="metric-card">
            <span>KOSPI close</span>
            <strong>{formatLevel(detail.latestKospiClose, 2)}</strong>
          </div>
          <div className="metric-card">
            <span>KOSDAQ close</span>
            <strong>{formatLevel(detail.latestKosdaqClose, 2)}</strong>
          </div>
          <div className="metric-card">
            <span>USD/KRW close</span>
            <strong>{formatLevel(detail.latestUsdkrwClose, 2)}</strong>
          </div>
          <div className="metric-card">
            <span>USD/KRW 1D</span>
            <strong className={(detail.latestUsdkrwReturn1d ?? 0) <= 0 ? "up" : "down"}>
              {formatPercent(detail.latestUsdkrwReturn1d)}
            </strong>
          </div>
          <div className="metric-card">
            <span>USD/KRW 5D</span>
            <strong className={(detail.latestUsdkrwReturn5d ?? 0) <= 0 ? "up" : "down"}>
              {formatPercent(detail.latestUsdkrwReturn5d)}
            </strong>
          </div>
          <div className="metric-card">
            <span>WTI close</span>
            <strong>{formatLevel(detail.latestWtiClose, 2)}</strong>
          </div>
          <div className="metric-card">
            <span>WTI 5D</span>
            <strong className={(detail.latestWtiReturn5d ?? 0) >= 0 ? "up" : "down"}>
              {formatPercent(detail.latestWtiReturn5d)}
            </strong>
          </div>
          <div className="metric-card">
            <span>Brent close</span>
            <strong>{formatLevel(detail.latestBrentClose, 2)}</strong>
          </div>
          <div className="metric-card">
            <span>Brent 5D</span>
            <strong className={(detail.latestBrentReturn5d ?? 0) >= 0 ? "up" : "down"}>
              {formatPercent(detail.latestBrentReturn5d)}
            </strong>
          </div>
          <div className="metric-card">
            <span>WTI-Brent spread</span>
            <strong>
              {detail.latestWtiClose !== null && detail.latestBrentClose !== null
                ? formatLevel(detail.latestBrentClose - detail.latestWtiClose, 2)
                : "-"}
            </strong>
          </div>
        </div>

        <MacroMarketChart
          history={detail.history}
          eyebrow="FX"
          title="USD/KRW 환율 추이"
          seriesKeys={["usdkrwClose"]}
          caption="절대 환율 수준을 일, 주, 월 단위로 확인합니다. 최근 약 260개 구간만 표시합니다."
        />

        <MacroMarketRelativeChart
          history={detail.history}
          eyebrow="FX relation"
          title="USD/KRW vs KOSPI / KOSDAQ"
          seriesKeys={["usdkrwClose", "kospiClose", "kosdaqClose"]}
          caption="첫 표시 구간을 100으로 맞춘 정규화 비교 차트입니다. 달러 환율과 KOSPI, KOSDAQ이 같은 기간에 상대적으로 어떻게 움직였는지 봅니다."
        />

        <MacroMarketChart
          history={detail.history}
          eyebrow="Oil"
          title="WTI / Brent 유가 추이"
          seriesKeys={["wtiClose", "brentClose"]}
          caption="WTI와 Brent의 절대 가격 흐름을 같은 축에서 비교합니다. 최근 약 260개 구간만 표시합니다."
        />

        <MacroMarketRelativeChart
          history={detail.history}
          eyebrow="Oil relation"
          title="WTI / Brent vs KOSPI / KOSDAQ"
          seriesKeys={["wtiClose", "brentClose", "kospiClose", "kosdaqClose"]}
          caption="첫 표시 구간을 100으로 맞춘 정규화 비교 차트입니다. 유가와 KOSPI, KOSDAQ의 동행 또는 역행 흐름을 상대 비교로 확인합니다."
        />
      </section>
    </main>
  );
}
