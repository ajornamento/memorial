// 4부 성가 악보(document/위령기도 성가/번호제목.webp, 두 쪽이면 번호제목_순서.webp)를 img/satb 로 옮기고 크기 목록을 만든다.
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

// 아래 여백이 커서 다음 쪽이 화면 밖으로 밀리는 쪽: 화면에 보일 높이(px)
const SHOWN_HEIGHT = { '231_1': 520 };

mkdirSync(OUT, { recursive: true });
const sizes = {};
for (const file of readdirSync(FROM).sort()) {
  const match = file.match(/^(\d+)\D*?(?:_(\d+))?\.webp$/);
  if (!match) continue;
  const n = Number(match[1]), page = Number(match[2] ?? 1);
  const url = new URL(encodeURIComponent(file), FROM);
  const [w, h] = webpSize(readFileSync(url));
  (sizes[n] ??= [])[page - 1] = [w, SHOWN_HEIGHT[`${n}_${page}`] ?? h];
  copyFileSync(url, new URL(`${n}-${page}.webp`, OUT));
}
writeFileSync(new URL('../js/content/satb-sizes.js', import.meta.url),
  '// tools/copy-satb.mjs 가 만든 파일. 성가 번호: 4부 악보 쪽마다의 [너비, 높이]\nself.SATB = ' + JSON.stringify(sizes) + ';\n');
console.log(Object.keys(sizes).length, 'hymns', sizes);
