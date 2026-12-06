// The legacy build avoids very new JS features, so it also runs on older phone browsers and in Node tests.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

/** One positioned text run from a PDF page. y grows upwards (PDF user space). */
export interface TextItem {
  page: number
  x: number
  y: number
  str: string
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Extract every non-blank text run with its page position. Runs fully on device. */
export async function extractTextItems(data: Uint8Array): Promise<TextItem[]> {
  const task = getDocument({ data })
  const doc = await task.promise
  const items: TextItem[] = []
  try {
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue
        items.push({ page, x: round1(it.transform[4]), y: round1(it.transform[5]), str: it.str })
      }
    }
  } finally {
    await task.destroy()
  }
  return items
}
