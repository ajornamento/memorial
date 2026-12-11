// 상장예식 PDF의 악보 쪽을 여백·쪽번호를 잘라낸 흑백 PNG로 만든다.
// 실행: node render-scores.mjs   (tools 폴더에서)
import * as mupdf from 'mupdf';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const SRC = new URL('../document/상장예식(연도)-1.pdf', import.meta.url);
const OUT = new URL('../img/score/', import.meta.url);
const SCALE = 2;            // 612pt -> 1224px
const PAGE_NUMBER_Y = 735;  // 이 아래(pt)는 쪽번호
const INK = 200;            // 이보다 어두우면 글자/음표
const PAD = 12;

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const jobs = [...range(6, 37), ...range(40, 50), ...range(84, 94)].map((p) => ({ name: 'p' + p, page: p }));

// 위쪽 제목·안내문은 HTML 글자로 보여주므로 잘라낸다 (pt)
const top = { p6: 360, p14: 120, p22: 340, p40: 175, p49: 180 };
for (const j of jobs) j.y0 = top[j.name] ?? 0;
// 10쪽은 시편 62의 끝과 시편 129의 시작이 함께 있어 둘로 나눈다
jobs.splice(jobs.findIndex((j) => j.name === 'p10'), 1,
  { name: 'p10a', page: 10, y0: 0, y1: 260 },
  { name: 'p10b', page: 10, y0: 360 });

mkdirSync(OUT, { recursive: true });
const doc = mupdf.Document.openDocument(readFileSync(SRC), 'application/pdf');
const sizes = {};
let total = 0;

for (const job of jobs) {
  const full = doc.loadPage(job.page - 1)
    .toPixmap(mupdf.Matrix.scale(SCALE, SCALE), mupdf.ColorSpace.DeviceGray, false);
  const W = full.getWidth();
  const stride = full.getStride();
  const px = full.getPixels().slice();
  const yFrom = job.y0 * SCALE;
  const yTo = (job.y1 ?? PAGE_NUMBER_Y) * SCALE;

  let x0 = W, y0 = yTo, x1 = 0, y1 = yFrom;
  for (let y = yFrom; y < yTo; y++) {
    for (let x = 0; x < W; x++) {
      if (px[y * stride + x] < INK) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  x0 = Math.max(0, x0 - PAD); x1 = Math.min(W, x1 + PAD);
  y0 = Math.max(yFrom, y0 - PAD); y1 = Math.min(yTo, y1 + PAD);

  const w = x1 - x0, h = y1 - y0;
  const cut = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, [0, 0, w, h], false);
  cut.clear(255);
  const dst = cut.getPixels();
  const dstStride = cut.getStride();
  for (let y = 0; y < h; y++) {
    const from = (y0 + y) * stride + x0;
    // 16단계 회색으로 줄여 파일 크기를 낮춘다
    for (let x = 0; x < w; x++) dst[y * dstStride + x] = Math.round(px[from + x] / 17) * 17;
  }
  const png = cut.asPNG();
  writeFileSync(new URL(job.name + '.png', OUT), png);
  sizes[job.name] = [w, h];
  total += png.length;
}

// 화면이 밀리지 않도록 이미지 크기를 함께 기록한다
writeFileSync(new URL('../js/content/score-sizes.js', import.meta.url),
  '// tools/render-scores.mjs 가 만든 파일\nself.SCORE_SIZES = ' + JSON.stringify(sizes) + ';\n');

// 앱 아이콘: 짙은 바탕에 십자가
const fill = (pm, [r, g, b], x0, y0, x1, y1) => {
  const p = pm.getPixels(), s = pm.getStride();
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.set([r, g, b], y * s + x * 3);
};
for (const size of [180, 192, 512]) {
  const k = (v) => Math.round((v * size) / 512);
  const pm = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, size, size], false);
  fill(pm, [47, 42, 69], 0, 0, size, size);
  fill(pm, [243, 233, 207], k(232), k(104), k(280), k(408));
  fill(pm, [243, 233, 207], k(152), k(180), k(360), k(228));
  writeFileSync(new URL('../img/icon-' + size + '.png', import.meta.url), pm.asPNG());
}

console.log(jobs.length, 'images,', (total / 1024 / 1024).toFixed(2), 'MB');
