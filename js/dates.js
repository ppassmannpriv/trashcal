const DAY_MS = 86_400_000;

const dateFormat = (options) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...options });
export const fmtLong = dateFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const fmtLongNoYear = dateFormat({ weekday: 'long', day: 'numeric', month: 'long' });
export const fmtShort = dateFormat({ weekday: 'short', day: 'numeric', month: 'short' });
export const fmtWeekday = dateFormat({ weekday: 'short' });
export const fmtMonth = dateFormat({ month: 'long', year: 'numeric' });

export const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
export const toIso = (date) => date.toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS);

export function mondayOf(iso) {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return toIso(date);
}

export function today() {
  const override = new URLSearchParams(location.search).get('datum');
  if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override;
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

export function relativeDay(days) {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === 2) return 'übermorgen';
  if (days === -1) return 'gestern';
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`;
}
