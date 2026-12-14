import { getMarketFactorExplorer } from "../monitoring/data";
import { formatDate } from "../monitoring/shared";
import { MarketFactorChart } from "./market-factor-chart";

export default async function MarketFactorsPage() {
  const data = await getMarketFactorExplorer();

  return (
    <main className="monitor-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Market factor explorer</p>
          <h1>시장 변수와 주가의 관계</h1>
          <p className="hero-copy">
            실제 적재된 공통 변수를 KOSPI와 KOSDAQ의 흐름에 겹쳐 봅니다. 변수와 기간을 바꿔
            시장 국면을 직접 확인하고, 이후 종목 및 세부군 민감도 화면으로 확장합니다.
          </p>
        </div>
        <div className="hero-meta">
          <span>Latest stored date</span>
          <strong>{formatDate(data.latestTradeDate)}</strong>
          <small>{data.history.length.toLocaleString("en-US")} market dates loaded</small>
        </div>
      </section>

      <MarketFactorChart history={data.history} />
    </main>
  );
}
