// 성인 설명 화면의 자료(js/content/saints.js)를 만든다.
// 원본: document/성인호칭기도_성인목록.md ('## 묶음' 아래의 표)
// 실행: node build-saints.mjs   (tools 폴더에서)
import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../document/' + encodeURIComponent('성인호칭기도_성인목록.md'), import.meta.url);
const [head, ...parts] = readFileSync(source, 'utf8').replace(/\r\n/g, '\n').split(/^## /m);

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);
const cells = (line) => line.slice(1, -1).split('|').map((cell) => cell.trim());

const saints = {
  intro: lines(head).filter((line) => !line.startsWith('#')).map((line) => line.replace(/^- /, '')),
  groups: parts.map((part) => {
    const [title, ...body] = lines(part);
    const [columns, , ...rows] = body.filter((line) => line.startsWith('|')).map(cells);
    return {
      title,
      note: body.filter((line) => !line.startsWith('|')),
      date: columns.length > 2 ? columns[1] : '', // '축일', '순교' 또는 없음
      rows: rows.map((row) => (row.length > 2 ? row : [row[0], '', row[1]])),
    };
  }),
};

writeFileSync(new URL('../js/content/saints.js', import.meta.url),
  '// tools/build-saints.mjs 가 만든 파일\nself.SAINTS = ' + JSON.stringify(saints, null, 1) + ';\n');
console.log(saints.groups.length, 'groups', saints.groups.reduce((n, g) => n + g.rows.length, 0), 'rows');
