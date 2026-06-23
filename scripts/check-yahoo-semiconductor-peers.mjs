import { collectYahooSemiconductorPeerFactors } from "./collectors/yahoo-finance.mjs";

const tradeDate = process.argv[2] ?? new Date().toISOString().slice(0, 10);

const result = await collectYahooSemiconductorPeerFactors(tradeDate);
console.log(JSON.stringify(result, null, 2));
