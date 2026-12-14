const CLOSED_DATES = new Set([
  // 2026 KRX market closure dates from the exchange holiday schedule.
  "2026-10-05", "2026-10-09", "2026-12-25", "2026-12-31",
  // New Year's Day. Add the exchange's published annual holidays here as they become available.
  "2027-01-01",
]);

function toIsoDate(value) {
  if (value instanceof Date) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(value);
    const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${fields.year}-${fields.month}-${fields.day}`;
  }
  return String(value).slice(0, 10);
}

export function getKrxTargetDate(predictionDate, horizonDays) {
  const date = new Date(`${toIsoDate(predictionDate)}T00:00:00.000Z`);
  let sessions = 0;
  while (sessions < Number(horizonDays)) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    const iso = date.toISOString().slice(0, 10);
    if (weekday !== 0 && weekday !== 6 && !CLOSED_DATES.has(iso)) sessions += 1;
  }
  return date.toISOString().slice(0, 10);
}
