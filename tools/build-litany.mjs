// 성인 호칭 기도 악보에서 "(다음은 같은 후렴)"으로 생략된 응답 단을 호칭마다 채운다.
// 원본 img/score/p23~p35.png 는 두고 p23r~p35r.png 를 만든다. 실행: node build-litany.mjs   (tools 폴더에서)
import * as mupdf from 'mupdf';
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../img/score/', import.meta.url);
const INK = 160;

function load(page) {
  const pixmap = new mupdf.Image(readFileSync(new URL(`p${page}.png`, DIR))).toPixmap();
  const w = pixmap.getWidth(), h = pixmap.getHeight(), stride = pixmap.getStride(), n = pixmap.getNumberOfComponents();
  const source = pixmap.getPixels();
  const rows = Array.from({ length: h }, (_, y) => Uint8Array.from({ length: w }, (_, x) => source[y * stride + x * n]));
  return { w, h, rows };
}

// 지울 곳: "(다음은 같은 후렴)" 안내 [x0, y0, x1, y1] (원본 크기에 대한 비율)
const NOTES = {
  23: [0.76, 0.645, 1, 0.667],
  24: [0.74, 0.490, 1, 0.512],
  33: [0.76, 0.975, 1, 1],
};

// 쪽을 단(오선 + 가사)으로 나눈다. 오선을 찾고, 이웃한 오선 사이에서 가장 넓은 빈 줄에서 자른다
function systems(page) {
  const { w, h, rows } = load(page);
  if (NOTES[page]) {
    const [x0, y0, x1, y1] = NOTES[page];
    for (let y = Math.round(h * y0); y < Math.round(h * y1); y++) rows[y].fill(255, Math.round(w * x0), Math.round(w * x1));
  }
  const dark = rows.map((row) => row.reduce((n, v) => n + (v < INK), 0));
  // 스캔이 조금 기울어 있어 위아래 4줄 안에 먹이 있는 칸의 수로 오선을 찾는다
  const near = rows.map((_, y) => {
    let count = 0;
    for (let x = 0; x < w; x++) {
      for (let d = -4; d <= 4; d++) if (rows[y + d]?.[x] < INK) { count++; break; }
    }
    return count;
  });
  const staves = [];
  near.forEach((n, y) => {
    if (n < w * 0.7) return;
    if (staves.length && y - staves.at(-1)[1] < 30) staves.at(-1)[1] = y;
    else staves.push([y, y]);
  });
  staves.splice(0, staves.length, ...staves.filter(([top, bottom]) => bottom - top > 30)); // 괄호 표시의 가로줄은 버린다
  const cuts = [0];
  for (let i = 1; i < staves.length; i++) {
    let best = [0, 0], start = -1;
    for (let y = staves[i - 1][1]; y <= staves[i][0]; y++) {
      if (dark[y] <= 3) {
        if (start < 0) start = y;
        if (y - start >= best[1] - best[0]) best = [start, y];
      } else start = -1;
    }
    cuts.push(Math.round((best[0] + best[1]) / 2));
  }
  cuts.push(h);
  return staves.map((_, i) => rows.slice(cuts[i], cuts[i + 1]));
}

const pages = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [23 + i, systems(23 + i)]));
for (const [page, list] of Object.entries(pages)) {
  if (list.length !== 6) console.log(`p${page}: 단 ${list.length}개 (6개여야 함)`);
}

// 응답 단 (책자에 한 번만 실린 것). 번호는 0부터
const mercy = pages[23][3];  // 자비를 베푸소서
const pray = pages[24][2];   // 위하여 빌어 주소서
const save = pages[33][5];   // 구원하소서

// 쪽마다 { 단 번호: 그 뒤에 넣을 응답 }
const all = (answer) => Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [i, answer]));
const PLAN = {
  23: { 4: mercy, 5: mercy },
  24: { 0: mercy, 3: pray, 4: pray, 5: pray },
  25: all(pray), 26: all(pray), 27: all(pray), 28: all(pray), 29: all(pray), 30: all(pray), 31: all(pray), 32: all(pray),
  34: all(save),
  35: { 0: save, 1: save, 2: save, 3: save, 4: save },
};

const sizes = {};
for (const [page, list] of Object.entries(pages)) {
  const plan = PLAN[page] ?? {};
  const rows = list.flatMap((system, i) => (plan[i] ? [...system, ...plan[i]] : system));
  const width = Math.max(...rows.map((row) => row.length));
  const out = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, [0, 0, width, rows.length], false);
  out.clear(255);
  const pixels = out.getPixels(), stride = out.getStride();
  rows.forEach((row, y) => row.forEach((v, x) => { pixels[y * stride + x] = Math.round(v / 17) * 17; }));
  writeFileSync(new URL(`p${page}r.png`, DIR), out.asPNG());
  sizes[`p${page}r`] = [width, rows.length];
}

writeFileSync(new URL('../js/content/score-sizes-litany.js', import.meta.url),
  '// tools/build-litany.mjs 가 만든 파일\nObject.assign(self.SCORE_SIZES, ' + JSON.stringify(sizes) + ');\n');
console.log(Object.keys(sizes).length, 'images');
