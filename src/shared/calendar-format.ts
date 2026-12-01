// Cache formatter configuration only, not dates or household data. Bound the map
// because timezone strings can come from an incoming budget document.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timezone: string) {
  let value = formatters.get(timezone);
  if (!value) {
    value = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    if (formatters.size >= 32) formatters.delete(formatters.keys().next().value!);
    formatters.set(timezone, value);
  }
  return value;
}
export function validTimezone(timezone: string) {
  try { formatter(timezone); return true; } catch { return false; }
}
export function calendarParts(timezone: string, date: Date) {
  return formatter(timezone).formatToParts(date);
}
