import { fetchText } from "./lib/http.mjs";

const url = process.argv[2] || "https://www.stats.gov.cn/english/PressRelease/index_1.html";

const html = await fetchText(url);

const regexes = [
  {
    name: "title_only",
    regex: /Purchasing Managers[^<]{0,80}Index for [A-Za-z]+ \d{4}/gi,
  },
  {
    name: "anchor_and_span",
    regex: /<a[^>]+href="([^"]+)"[^>]*>\s*(?:\d+\.)?\s*([^<]*Purchasing Managers[^<]*Index for ([A-Za-z]+) (\d{4}))\s*<\/a>\s*<span>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/gi,
  },
];

for (const item of regexes) {
  const matches = [...html.matchAll(item.regex)];
  console.log(`=== ${item.name} ===`);
  console.log(`count=${matches.length}`);
  console.log(
    JSON.stringify(
      matches.slice(0, 5).map((match) => match.slice(0, 6)),
      null,
      2,
    ),
  );
}
