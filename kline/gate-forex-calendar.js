// Gate TradFi Forex calendar. Trading dates use the Gate market timezone (Europe/Athens),
// which observes the GMT+2/GMT+3 seasonal offset. Update this list from Gate's monthly
// CFD holiday schedule; the public API exposes current status, not a historical holiday calendar.
const FULL_FOREX_CLOSURES = new Set([
  "2026-12-25",
  "2027-01-01"
]);

export function gateForexMarketDate(unixSeconds) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Athens",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(Number(unixSeconds) * 1000));
  const value = Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  return value.year + "-" + value.month + "-" + value.day;
}

export function isGateForexClosedBar(unixSeconds) {
  const marketDate = gateForexMarketDate(unixSeconds);
  const [year, month, day] = marketDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6 || FULL_FOREX_CLOSURES.has(marketDate);
}

export function gateForexCalendarState() {
  return Object.freeze({
    timezone: "Europe/Athens",
    fullForexClosureDates: Object.freeze([...FULL_FOREX_CLOSURES].sort()),
    holidayCalendarSource: "Gate monthly CFD holiday schedule"
  });
}
