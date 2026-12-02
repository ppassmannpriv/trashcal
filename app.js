import { calendar } from './data/kalender.js';
import { TYPES } from './js/waste-types.js';
import { $ } from './js/dom.js';
import { state, saveState } from './js/state.js';
import { renderSelectOptions } from './js/render-place.js';
import { renderFilters, render } from './js/render-schedule.js';
import { renderInfo } from './js/render-info.js';
import { downloadIcs } from './js/ics.js';

function update() {
  saveState();
  render();
}

$('#village').addEventListener('change', (event) => {
  const village = calendar.villages.find((candidate) => candidate.name === event.target.value);
  state.village = village?.name ?? '';
  state.rest = village?.rest ?? null;
  state.papier = village?.papier ?? null;
  $('#districts').open = Boolean(village && (village.rest === null || village.papier === null));
  update();
});

$('#rest-district').addEventListener('change', (event) => {
  state.rest = event.target.value ? Number(event.target.value) : null;
  update();
});

$('#papier-district').addEventListener('change', (event) => {
  state.papier = event.target.value || null;
  update();
});

$('#filters').addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (!chip) return;
  const { type } = chip.dataset;
  state.types = state.types.includes(type)
    ? state.types.filter((candidate) => candidate !== type)
    : TYPES.filter((candidate) => candidate === type || state.types.includes(candidate));
  update();
});

$('#toggle-past').addEventListener('click', () => {
  state.showPast = !state.showPast;
  render();
});

$('#ics').addEventListener('click', downloadIcs);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') render();
});

document.title = `Abfuhrkalender ${calendar.year} – Gemeinde Blankenheim`;
$('#year').textContent = calendar.year;
renderSelectOptions();
renderFilters();
renderInfo();
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('Offline-Modus nicht verfügbar:', error);
  });
}
