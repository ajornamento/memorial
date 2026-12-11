// 원본 PDF의 글자 층을 쪽별 텍스트로 뽑는다 (본문 대조용)
import * as mupdf from 'mupdf';
import { readFileSync, writeFileSync } from 'node:fs';

const [, , src, out] = process.argv;
const doc = mupdf.Document.openDocument(readFileSync(src), 'application/pdf');
let s = '';
for (let i = 0; i < doc.countPages(); i++) {
  s += '\n===== p' + (i + 1) + ' =====\n';
  s += doc.loadPage(i).toStructuredText('preserve-whitespace').asText();
}
writeFileSync(out, s);
console.log(doc.countPages(), 'pages', JSON.stringify(doc.loadPage(0).getBounds()));
