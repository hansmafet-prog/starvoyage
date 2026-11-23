import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseScheduleText } from './docx-parser.js';

const require = createRequire(import.meta.url);
const { getDocument, GlobalWorkerOptions } = require('../../vendor/pdfjs/pdf.min.cjs');
GlobalWorkerOptions.workerSrc = require.resolve('../../vendor/pdfjs/pdf.worker.min.cjs');
const vendorDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../vendor/pdfjs');

export async function extractPdfText(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('文件不是有效的 PDF');
  const loadingTask = getDocument({ data: new Uint8Array(buffer), disableWorker: true, isEvalSupported: false, useSystemFonts: true, cMapUrl: `${vendorDir}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${vendorDir}/standard_fonts/` });
  const document = await loadingTask.promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => `${item.str}${item.hasEOL ? '\n' : ' '}`).join('').trim());
    }
    return { text: pages.join('\n\n').trim(), pageCount: document.numPages };
  } finally {
    await document.destroy();
  }
}

export async function parsePdfSchedule(buffer) {
  const { text, pageCount } = await extractPdfText(buffer);
  if (text.replace(/\s/g, '').length < 10) throw new Error('PDF 没有可提取文字，可能是扫描件，请导出文字版 PDF 或改用 DOCX');
  return { ...parseScheduleText(text), pageCount };
}