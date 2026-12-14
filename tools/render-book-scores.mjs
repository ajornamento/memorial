// 정본 『위령 기도』 스캔본의 악보를 앱용 흑백 PNG로 만들고,
// "짧은 위령기도"에서 쓰는 후렴 없는 시편 악보를 기존 악보에서 잘라 만든다.
// 실행: node render-book-scores.mjs   (tools 폴더에서)
import * as mupdf from 'mupdf';
import { readFileSync, writeFileSync } from 'node:fs';

const SCAN = new URL('../document/위령기도_전체 스캔본/', import.meta.url);
const OUT = new URL('../img/score/', import.meta.url);
const WIDTH = 1200;            // 스캔 쪽을 이 너비로 줄인다
const BLACK = 60, WHITE = 195; // 이보다 어두우면 검정, 밝으면 흰색 (종이 그림자를 없앤다)
const INK = 160;
const EDGE = 0.04;             // 좌우 가장자리의 책 그림자는 버린다
const PAD = 12;

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// [쪽, 위에서 자를 비율, 아래에서 자를 비율]. 머리글(쪽번호)과 HTML 글자로 보이는 안내문을 뺀다
const pages = [
  [80, 0.63, 0.94], ...range(81, 87).map((p) => [p, 0.095, 0.97]), [88, 0.095, 0.72],
  [89, 0.24, 0.97], [90, 0.095, 0.42],
  // 성가: 50번과 상장예식에 없는 곡. 가사가 같은 곡은 상장예식의 악보(p84~p94)를 쓴다
  ...[93, 94, 97, 98, ...range(101, 110)].map((p) => [p, 0.095, 0.975]),
];
// [원래 악보, 위 y, 아래 y] (px). 첫 줄이나 끝 줄의 ◎ 후렴을 뺀다
const crops = [['p10b', 290], ['p13', 0, 680], ['p14', 232], ['p21', 0, 1135]];

const sizes = {};

// gray: { w, h, at(x, y) } 에서 [x0, x1) × [y0, y1) 를 잘라 PNG로 쓴다
function write(name, gray, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0;
  const cut = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, [0, 0, w, h], false);
  cut.clear(255);
  const dst = cut.getPixels();
  const stride = cut.getStride();
  for (let y = 0; y < h; y++) {
    // 16단계 회색으로 줄여 파일 크기를 낮춘다
    for (let x = 0; x < w; x++) dst[y * stride + x] = Math.round(gray.at(x0 + x, y0 + y) / 17) * 17;
  }
  writeFileSync(new URL(name + '.png', OUT), cut.asPNG());
  sizes[name] = [w, h];
}

function toGray(pixmap) {
  const w = pixmap.getWidth(), h = pixmap.getHeight(), stride = pixmap.getStride();
  const n = pixmap.getNumberOfComponents();
  const px = pixmap.getPixels().slice();
  return { w, h, at: (x, y) => px[y * stride + x * n] };
}

for (const [page, top, bottom] of pages) {
  const file = `위령기도 ${String(page).padStart(3, '0')}.jpg`;
  const doc = mupdf.Document.openDocument(readFileSync(new URL(encodeURIComponent(file), SCAN)), 'image/jpeg');
  const sheet = doc.loadPage(0);
  const [bx0, , bx1] = sheet.getBounds();
  const scale = WIDTH / (bx1 - bx0);
  const src = toGray(sheet.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceGray, false));
  const gray = {
    w: src.w, h: src.h,
    at: (x, y) => Math.max(0, Math.min(255, Math.round(((src.at(x, y) - BLACK) * 255) / (WHITE - BLACK)))),
  };

  let x0 = gray.w, y0 = gray.h, x1 = 0, y1 = 0;
  for (let y = Math.round(gray.h * top); y < Math.round(gray.h * bottom); y++) {
    for (let x = Math.round(gray.w * EDGE); x < Math.round(gray.w * (1 - EDGE)); x++) {
      if (gray.at(x, y) < INK) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  write('b' + page, gray,
    Math.max(0, x0 - PAD), Math.max(0, y0 - PAD), Math.min(gray.w, x1 + PAD), Math.min(gray.h, y1 + PAD));
}

for (const [from, y0, y1] of crops) {
  const image = new mupdf.Image(readFileSync(new URL(from + '.png', OUT)));
  const gray = toGray(image.toPixmap());
  write(from + 'n', gray, 0, y0, gray.w, y1 ?? gray.h);
}

writeFileSync(new URL('../js/content/score-sizes-book.js', import.meta.url),
  '// tools/render-book-scores.mjs 가 만든 파일\nObject.assign(self.SCORE_SIZES, ' + JSON.stringify(sizes) + ');\n');
console.log(Object.keys(sizes).length, 'images');
