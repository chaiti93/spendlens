// Dev helper: print the text lines pdfjs extracts from a statement PDF.
// Usage: node scripts/dump-pdf.mjs <file.pdf>
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const data = new Uint8Array(await readFile(process.argv[2]));
const doc = await getDocument({ data }).promise;
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const { items } = await page.getTextContent();
  console.log(`=== page ${p} (${items.length} items)`);
  for (const it of items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [, , , , x, y] = it.transform;
    console.log(`${y.toFixed(1)}\t${x.toFixed(1)}\t${it.str}`);
  }
}
