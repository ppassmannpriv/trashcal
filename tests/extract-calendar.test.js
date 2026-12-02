import { afterEach, describe, expect, test } from 'bun:test';
import { cp, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const FIXTURE = join(ROOT, 'tests/fixtures/meine-gemeinde-2026-12-seiten-15-16.pdf');
const SOURCE_URL = 'https://example.invalid/meine-gemeinde-2026-12.pdf';
const sandboxes = [];

async function makeSandbox() {
  const dir = await mkdtemp(join(tmpdir(), 'abfuhr-extract-'));
  sandboxes.push(dir);
  for (const entry of ['tools', 'data', 'sw.js', 'package.json']) {
    await cp(join(ROOT, entry), join(dir, entry), { recursive: true });
  }
  await symlink(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}

async function runExtract(dir, args) {
  const proc = Bun.spawn(['node', 'tools/extract-calendar.mjs', ...args], {
    cwd: dir,
    env: process.env,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { stdout, stderr, exitCode };
}

const withoutSource = ({ source, ...rest }) => rest;
const cacheVersion = (sw) => sw.match(/const CACHE = '([^']*)';/)?.[1];

afterEach(async () => {
  await Promise.all(sandboxes.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('extract-calendar CLI', () => {
  test('writes the 2027 calendar equal to the reviewed app data', async () => {
    const dir = await makeSandbox();

    const result = await runExtract(dir, [FIXTURE, '--source-url', SOURCE_URL]);

    expect(result.exitCode).toBe(0);
    const { calendar: reviewed } = await import(join(ROOT, 'data/kalender.js'));
    const { calendar: extracted } = await import(join(dir, 'data/kalender.js'));
    expect(withoutSource(extracted)).toEqual(withoutSource(reviewed));
    expect(extracted.source.url).toBe(SOURCE_URL);
  });

  test('sets a new service-worker cache version derived from the written data', async () => {
    const dir = await makeSandbox();
    const before = cacheVersion(await readFile(join(dir, 'sw.js'), 'utf8'));

    await runExtract(dir, [FIXTURE, '--source-url', SOURCE_URL]);

    const after = cacheVersion(await readFile(join(dir, 'sw.js'), 'utf8'));
    expect(after).toMatch(/^abfuhrkalender-2027-[0-9a-f]{10}$/);
    expect(after).not.toBe(before);
  });

  test('changes no file on --dry-run', async () => {
    const dir = await makeSandbox();
    const data = await readFile(join(dir, 'data/kalender.js'), 'utf8');
    const sw = await readFile(join(dir, 'sw.js'), 'utf8');

    const result = await runExtract(dir, [FIXTURE, '--dry-run']);

    expect(result.exitCode).toBe(0);
    expect(await readFile(join(dir, 'data/kalender.js'), 'utf8')).toBe(data);
    expect(await readFile(join(dir, 'sw.js'), 'utf8')).toBe(sw);
  });

  test('exits with usage code 2 when no PDF is given', async () => {
    const dir = await makeSandbox();

    const result = await runExtract(dir, []);

    expect(result.exitCode).toBe(2);
  });

  test('exits with code 1 and writes nothing when the PDF has no calendar page', async () => {
    const dir = await makeSandbox();
    const data = await readFile(join(dir, 'data/kalender.js'), 'utf8');
    const notACalendar = join(dir, 'leer.pdf');
    await Bun.write(notACalendar, await createSingleTextPdf('Kein Kalender'));

    const result = await runExtract(dir, [notACalendar, '--source-url', SOURCE_URL]);

    expect(result.exitCode).toBe(1);
    expect(await readFile(join(dir, 'data/kalender.js'), 'utf8')).toBe(data);
  });
});

function createSingleTextPdf(text) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
  objects[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}
