import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ExtractionError } from './extraction-error.mjs';

export async function loadPdf(input) {
  if (/^https?:\/\//.test(input)) {
    const response = await fetch(input);
    if (!response.ok) throw new ExtractionError(`Download fehlgeschlagen: HTTP ${response.status} für ${input}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new Uint8Array(await readFile(input));
}

function toItems(textContent) {
  return textContent.items
    .filter((item) => item.str.trim())
    .map((item) => {
      const [a, b, , , e, f] = item.transform;
      const size = Math.hypot(a, b);
      const dx = a / size;
      const dy = b / size;
      return {
        text: item.str.trim(),
        x: e * dx + f * dy,
        y: f * dx - e * dy,
        width: item.width,
        size,
        orientation: `${Math.round(dx)},${Math.round(dy)}`,
      };
    });
}

export async function readPages(data) {
  const doc = await getDocument({ data, verbosity: 0, isEvalSupported: false }).promise;
  const pages = [];
  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number);
    const items = toItems(await page.getTextContent());
    pages.push({ number, items, text: items.map((item) => item.text).join(' ') });
  }
  return { pages, pageCount: doc.numPages };
}

export function lineText(items) {
  const lines = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((candidate) => Math.abs(candidate.y - item.y) < 1.5);
    if (line) line.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((line) => line.items.sort((a, b) => a.x - b.x).map((item) => item.text).join(' ')).join('\n');
}
