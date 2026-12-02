import { calendar } from '../data/kalender.js';
import { toDate, mondayOf } from './dates.js';
import { state } from './state.js';

const weekdayHolidaysByWeek = new Map();
for (const holiday of calendar.holidays) {
  const weekday = toDate(holiday.date).getUTCDay();
  if (weekday === 0 || weekday === 6) continue;
  const week = mondayOf(holiday.date);
  weekdayHolidaysByWeek.set(week, [...(weekdayHolidaysByWeek.get(week) ?? []), holiday.name]);
}

export const topicOf = (entry) => (entry.type === 'hinweis' ? entry.topic : entry.type);

export function isRelevant(entry) {
  if (entry.type === 'rest') return entry.district === state.rest;
  if (entry.type === 'papier') return entry.districts.includes(state.papier);
  return true;
}

export function detailOf(entry) {
  switch (entry.type) {
    case 'papier':
      return state.papier === calendar.blueBin ? 'Blaue Tonne' : `Papiersammlung Bezirk ${state.papier}`;
    case 'gruengut':
      return 'nur nach Anmeldung';
    case 'sondermuell':
      return entry.mobile
        ? 'Schadstoffmobil, Haltestellen unter „Gut zu wissen“'
        : `${calendar.hazardousWaste.stationary.shortPlace}, ${calendar.hazardousWaste.stationary.time}`;
    default:
      return '';
  }
}

export function shiftNote(entry) {
  if (!entry.shifted) return '';
  const holidays = weekdayHolidaysByWeek.get(mondayOf(entry.date));
  return holidays ? `verschoben wegen ${holidays.join(' und ')}` : 'verschoben';
}
