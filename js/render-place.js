import { calendar } from '../data/kalender.js';
import { $ } from './dom.js';
import { storageAvailable, state, hasPlace } from './state.js';

const villageNames = (key, value) =>
  calendar.villages.filter((village) => village[key] === value).map((village) => village.name).join(', ');

export function renderSelectOptions() {
  $('#village').insertAdjacentHTML(
    'beforeend',
    calendar.villages.map((village) => `<option value="${village.name}">${village.name}</option>`).join(''),
  );
  $('#rest-district').innerHTML =
    '<option value="">nicht gewählt</option>' +
    [1, 2].map((district) => `<option value="${district}">Bezirk ${district} – ${villageNames('rest', district)}</option>`).join('');
  const letters = [...new Set(calendar.villages.map((village) => village.papier))].sort();
  $('#papier-district').innerHTML =
    '<option value="">nicht gewählt</option>' +
    letters
      .map((letter) => `<option value="${letter}">Bezirk ${letter}${letter === calendar.blueBin ? ' (Blaue Tonne)' : ''} – ${villageNames('papier', letter)}</option>`)
      .join('');
}

export function renderPlace() {
  $('#village').value = state.village;
  $('#rest-district').value = state.rest ?? '';
  $('#papier-district').value = state.papier ?? '';

  const rest = state.rest ? `Restmüll Bezirk ${state.rest}` : 'Restmüll-Bezirk fehlt';
  const papier = state.papier ? `Altpapier Bezirk ${state.papier}` : 'Altpapier-Bezirk fehlt';
  $('#district-summary').textContent = `${rest} · ${papier}`;
  $('#district-summary').hidden = !hasPlace();
  $('#district-action').textContent = hasPlace() ? 'ändern' : 'Bezirke direkt wählen';

  const missing = [state.rest === null && 'Restmüll-Bezirk', state.papier === null && 'Altpapier-Bezirk'].filter(Boolean);
  const missingForVillage = state.village !== '' && missing.length > 0;
  $('#district-note').hidden = !missingForVillage;
  if (missingForVillage) {
    const hotline = calendar.contacts.find((contact) => contact.label.startsWith('Abfall-Telefon'))?.phone;
    $('#district-note').textContent =
      `Für ${state.village} nennt der Abfuhrkalender keinen ${missing.join(' und keinen ')}. ` +
      `Bitte wählen Sie ${missing.length > 1 ? 'sie' : 'ihn'} oben aus${hotline ? `; im Zweifel hilft das Abfall-Telefon (${hotline})` : ''}.`;
  }
  $('#storage-note').hidden = storageAvailable;
}
