import { calendar } from '../data/kalender.js';
import { fmtLong, fmtLongNoYear, toDate } from './dates.js';
import { $ } from './dom.js';

export function renderInfo() {
  const { stationary, mobileStops } = calendar.hazardousWaste;
  const stationaryDates = calendar.pickups.filter((entry) => entry.type === 'sondermuell' && !entry.mobile);
  const mobileDates = calendar.pickups.filter((entry) => entry.type === 'sondermuell' && entry.mobile);
  const longDates = (entries) => entries.map((entry) => fmtLong.format(toDate(entry.date))).join(' und ');
  $('#info-sondermuell').innerHTML = [
    stationary && stationaryDates.length > 0
      ? `<p>Annahme auf dem ${stationary.place}, jeweils ${stationary.time}:</p>
    <ul class="plain">${stationaryDates.map((entry) => `<li>${fmtLong.format(toDate(entry.date))}</li>`).join('')}</ul>`
      : '',
    mobileDates.length > 0
      ? `<p>Schadstoffmobil am ${longDates(mobileDates)}:</p>
    <table class="stops">
      <thead><tr><th scope="col">Uhrzeit</th><th scope="col">Haltestelle</th></tr></thead>
      <tbody>${mobileStops.map((stop) => `<tr><td>${stop.time}</td><td>${stop.place}</td></tr>`).join('')}</tbody>
    </table>`
      : '',
  ].join('');

  const gruengut = calendar.pickups.filter((entry) => entry.type === 'gruengut');
  const station = calendar.pickups.filter((entry) => entry.type === 'hinweis' && entry.topic === 'gruengut');
  const times = ['', 'einmal', 'zweimal', 'dreimal', 'viermal'][gruengut.length] ?? `${gruengut.length}-mal`;
  $('#info-gruengut').innerHTML = `
    <p>Die mobile Grüngutabfuhr kommt ${times} im Jahr: ${gruengut.map((entry) => fmtLongNoYear.format(toDate(entry.date))).join(' und ')}.
      Abgeholt wird nur nach Anmeldung bei Schönmackers; die Anmeldung muss mindestens 5 Werktage vor dem Termin vorliegen.
      Anmelden können Sie sich online über den QR-Code von Schönmackers oder die BlankenheimAPP.</p>
    <p>Rasenschnitt getrennt vom Heckenschnitt bereitstellen. Ast- und Strauchwerk mit Kordel bündeln, Astdurchmesser höchstens 10 cm. Bitte keine Plastiksäcke.</p>
    <p>${station.map((entry) => `${entry.text}: ${fmtLongNoYear.format(toDate(entry.date))}`).join('<br>')}</p>`;

  const telHref = (phone) => `tel:+49${phone.replace(/\D/g, '').slice(1)}`;
  $('#info-kontakt').innerHTML = `<dl class="contacts">${calendar.contacts
    .map(
      (contact) =>
        `<div><dt>${contact.label}</dt><dd><a href="${telHref(contact.phone)}">${contact.phone}</a>${contact.note ? `<span class="contact-note">${contact.note}</span>` : ''}</dd></div>`,
    )
    .join('')}</dl>`;

  $('#footer').innerHTML = `<p>Quelle: <a href="${calendar.source.url}">${calendar.source.title} (PDF)</a>. Alle Angaben ohne Gewähr; maßgeblich ist der Abfuhrkalender der Gemeinde Blankenheim.</p>`;
}
