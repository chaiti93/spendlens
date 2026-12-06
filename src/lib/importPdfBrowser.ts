// Browser entry for PDF import, loaded on demand so pdfjs is not part of the first page load.
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

// pdfjs parses in a web worker bundled with the app; nothing is fetched from elsewhere.
GlobalWorkerOptions.workerSrc = workerUrl

export { importPdf } from './importer'
