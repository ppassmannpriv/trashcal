import { calendar } from '../data/kalender.js';
import { TYPES } from './waste-types.js';

const STORAGE_KEY = 'abfuhrkalender-blankenheim';

export let storageAvailable = true;
export const state = loadState();

function loadState() {
  const defaults = { village: '', rest: null, papier: null, types: [...TYPES], showPast: false };
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch (error) {
    if (error instanceof DOMException) storageAvailable = false;
    else if (!(error instanceof SyntaxError)) throw error;
  }
  const loaded = { ...defaults, ...stored, showPast: false };
  if (!calendar.villages.some((village) => village.name === loaded.village)) loaded.village = '';
  if (![1, 2].includes(loaded.rest)) loaded.rest = null;
  if (!calendar.villages.some((village) => village.papier === loaded.papier)) loaded.papier = null;
  loaded.types = Array.isArray(loaded.types) ? TYPES.filter((type) => loaded.types.includes(type)) : [...TYPES];
  return loaded;
}

export function saveState() {
  const { village, rest, papier, types } = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ village, rest, papier, types }));
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    storageAvailable = false;
  }
}

export const hasPlace = () => state.village !== '' || state.rest !== null || state.papier !== null;
