import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const APP_READY = `new Promise((resolve, reject) => {
  const ready = () => document.querySelectorAll('#village option').length > 1;
  if (ready()) return resolve(true);
  const observer = new MutationObserver(() => {
    if (ready()) {
      observer.disconnect();
      resolve(true);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => {
    observer.disconnect();
    reject(new Error('App hat das Ortsfeld nicht gefüllt'));
  }, 5000);
})`;

let server;
let view;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname);
      const file = Bun.file(ROOT + (path.endsWith('/') ? `${path}index.html` : path));
      if (!(await file.exists())) return new Response('not found', { status: 404 });
      return new Response(file, { headers: { 'cache-control': 'no-store' } });
    },
  });
  view = new Bun.WebView({ width: 390, height: 844 });
});

afterAll(async () => {
  await view.close();
  server.stop(true);
});

const appUrl = (datum) => `http://127.0.0.1:${server.port}/?datum=${datum}`;
const read = (expression) => view.evaluate(`(() => ${expression})()`);

async function openFresh(datum) {
  await view.navigate(appUrl(datum));
  await view.evaluate(APP_READY);
  await read('(localStorage.clear(), true)');
  await view.navigate(appUrl(datum));
  await view.evaluate(APP_READY);
}

const chooseVillage = (name) =>
  read(`(() => {
    const select = document.querySelector('#village');
    select.value = ${JSON.stringify(name)};
    select.dispatchEvent(new Event('change'));
    return true;
  })()`);

const agendaTypes = () => read(`[...document.querySelectorAll('#agenda-list .day-items > li')].map((li) => li.dataset.type)`);

describe('Abfuhrkalender app', () => {
  test('shows the shifted Restmüll pickup as next for Blankenheim the day before', async () => {
    await openFresh('2027-02-09');

    await chooseVillage('Blankenheim');

    const next = await read(`({
      rel: document.querySelector('.next-rel').textContent,
      date: document.querySelector('.next-date').textContent,
      types: [...document.querySelectorAll('.next-items > li')].map((li) => li.dataset.type),
      meta: document.querySelector('.next-items .item-meta').textContent,
    })`);
    expect(next.rel).toBe('Morgen');
    expect(next.date).toContain('10. Februar 2027');
    expect(next.types).toEqual(['rest']);
    expect(next.meta).toContain('Rosenmontag');
  });

  test('lists every Blankenheim entry of the year from New Year on', async () => {
    await openFresh('2027-01-01');

    await chooseVillage('Blankenheim');

    const counts = Object.groupBy(await agendaTypes(), (type) => type);
    expect(Object.fromEntries(Object.entries(counts).map(([type, list]) => [type, list.length]))).toEqual({
      bio: 28,
      gelb: 26,
      papier: 13,
      rest: 26,
      sondermuell: 4,
      gruengut: 4,
    });
  });

  test('drops a waste type from the list when its filter is switched off', async () => {
    await openFresh('2027-01-01');
    await chooseVillage('Blankenheim');

    await read(`(document.querySelector('.chip[data-type="gelb"]').click(), true)`);

    const types = await agendaTypes();
    expect(types).not.toContain('gelb');
    expect(types).toHaveLength(75);
  });

  test('marks the paper collection of the blue-bin district as Blaue Tonne', async () => {
    await openFresh('2027-02-09');

    await chooseVillage('Freilingen');

    expect(await read(`document.querySelector('.type-row[data-type="papier"] .type-sub').textContent`)).toBe('Blaue Tonne');
  });

  test('asks for the Restmüll district when the calendar names none for the village', async () => {
    await openFresh('2027-02-09');

    await chooseVillage('Ahrmühle');

    const state = await read(`({
      open: document.querySelector('#districts').open,
      noteShown: !document.querySelector('#district-note').hidden,
      restItems: document.querySelectorAll('#agenda-list .day-items > li[data-type="rest"]').length,
    })`);
    expect(state).toEqual({ open: true, noteShown: true, restItems: 0 });
  });

  test('keeps the chosen village after a reload', async () => {
    await openFresh('2027-02-09');
    await chooseVillage('Lommersdorf');

    await view.navigate(appUrl('2027-02-09'));
    await view.evaluate(APP_READY);

    expect(await read(`document.querySelector('#village').value`)).toBe('Lommersdorf');
  });

  test('verfällt bei beschädigtem localStorage auf Standardeinstellungen', async () => {
    await openFresh('2027-02-09');
    await chooseVillage('Lommersdorf');

    await read(`(localStorage.setItem('abfuhrkalender-blankenheim', 'kaputt-als-json'), true)`);
    await view.navigate(appUrl('2027-02-09'));
    await view.evaluate(APP_READY);

    expect(await read(`document.querySelector('#storage-note').hidden`)).toBe(true);
  });

  test('exports one all-day iCalendar event per pickup day for Rohr', async () => {
    await openFresh('2027-01-01');
    await chooseVillage('Rohr');

    const ics = await view.evaluate(`new Promise((resolve) => {
      const create = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        blob.text().then(resolve);
        return create.call(URL, blob);
      };
      HTMLAnchorElement.prototype.click = () => {};
      document.querySelector('#ics').click();
    })`);

    const lines = ics.split('\r\n');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(87);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(lines.filter((line) => new TextEncoder().encode(line).length > 75)).toEqual([]);
    expect(lines.find((line) => line.startsWith('DTSTART'))).toBe('DTSTART;VALUE=DATE:20270105');
  });
});
