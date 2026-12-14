// 4부 성가 악보(document/위령기도 성가/번호_순서.webp)를 img/satb 로 옮기고 크기 목록을 만든다.
// 실행: node copy-satb.mjs   (tools 폴더에서)
import { readFileSync, readdirSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

const FROM = new URL('../document/위령기도 성가/', import.meta.url);
const OUT = new URL('../img/satb/', import.meta.url);

function webpSize(b) {
  const type = b.toString('ascii', 12, 16);
  if (type === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (type === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (type === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
  }
  throw new Error('webp 형식을 알 수 없음: ' + type);
}

// 번호 대신 제목으로 받은 파일
const BY_TITLE = {
  '생명의양식.webp': '166_1.webp',
  '주여당신종이1.webp': '218_1.webp',
  '주여당신종이2.webp': '218_2.webp',
  '하느님자비하시니.webp': '226_1.webp',
  '이세상지나가고.webp': '462_1.webp',
};

mkdirSync(OUT, { recursive: true });
const sizes = {};
for (const file of readdirSync(FROM).sort()) {
  const match = (BY_TITLE[file.normalize('NFC')] ?? file).match(/^(\d+)_(\d+)\.webp$/);
  if (!match) continue;
  const n = Number(match[1]), page = Number(match[2]);
  const url = new URL(encodeURIComponent(file), FROM);
  (sizes[n] ??= [])[page - 1] = webpSize(readFileSync(url));
  copyFileSync(url, new URL(`${n}-${page}.webp`, OUT));
}
writeFileSync(new URL('../js/content/satb-sizes.js', import.meta.url),
  '// tools/copy-satb.mjs 가 만든 파일. 성가 번호: 4부 악보 쪽마다의 [너비, 높이]\nself.SATB = ' + JSON.stringify(sizes) + ';\n');
console.log(Object.keys(sizes).length, 'hymns', sizes);
