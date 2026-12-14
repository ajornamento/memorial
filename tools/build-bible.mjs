// 가정 제례 예식의 성경 봉독 본문을 한국천주교주교회의 성경 사이트(bible.cbck.or.kr)에서 받아
// js/content/bible.js 로 만든다. 사용: node tools/build-bible.mjs
import { writeFileSync } from 'node:fs';

// [키, 사이트 책 이름, 장, 시작 절, 끝 절, 표기, 소제목, 앞 안내, 뒤 응답]
const GOSPEL = ['형제 여러분, {n} 전한 거룩한 복음 말씀을 들으십시오.', '그리스도님, 찬미합니다.'];
const EPISTLE = ['사도 바오로의 {n} 말씀입니다.', '하느님 감사합니다.'];
const READINGS = [
  ['jn15', 'Jn', 15, 1, 12, '요한 15,1-12', '나는 참포도나무다', ...GOSPEL, '요한이'],
  ['mt5', 'Mt', 5, 3, 12, '마태 5,3-12', '참행복', ...GOSPEL, '마태오가'],
  ['jn14', 'Jn', 14, 1, 14, '요한 14,1-14', '아버지께 가는 길', ...GOSPEL, '요한이'],
  ['rom12', 'Rom', 12, 1, 21, '로마 12,1-21', '그리스도인의 새로운 생활과 생활 규범', ...EPISTLE, '로마서'],
  ['1cor13', '1Cor', 13, 1, 13, '1코린 13,1-13', '사랑', ...EPISTLE, '코린토 1서'],
  ['eph5', 'Eph', 5, 6, 20, '에페 5,6-20', '빛의 자녀', ...EPISTLE, '에페소서'],
];

const decode = (s) => s
  .replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '')
  .replace(/<br\s*\/?>/g, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/\s+/g, ' ').trim();

const out = [];
for (const [key, book, chapter, from, to, label, subtitle, intro, response, name] of READINGS) {
  const res = await fetch(`https://bible.cbck.or.kr/Knb/${book}/${chapter}`, { headers: { 'user-agent': 'Mozilla/5.0' } });
  const html = await res.text();
  const verses = new Map();
  // 절 번호(highlight)와 본문(text-justify)이 쌍으로 나온다
  for (const m of html.matchAll(/<span class="highlight">\s*(\d+)\s*<\/span>[\s\S]*?<div class="text-justify">([\s\S]*?)<\/div>/g)) {
    verses.set(Number(m[1]), decode(m[2]));
  }
  const text = [];
  for (let v = from; v <= to; v++) {
    if (!verses.has(v)) throw new Error(`${label}: ${v}절 없음`);
    text.push(verses.get(v));
  }
  // 정본 『위령 기도』 128쪽의 표현
  const body = text.join(' ').replace('영광스럽게 되실', '영광스럽게 될');
  out.push({ key, label, subtitle, intro: intro.replace('{n}', name), response, text: body });
  console.log(label, text.length, '절', text.join(' ').length, '자');
}

writeFileSync(new URL('../js/content/bible.js', import.meta.url),
  '// tools/build-bible.mjs 가 주교회의 성경 사이트(bible.cbck.or.kr)에서 만든 파일\nself.BIBLE = ' + JSON.stringify(out, null, 2) + ';\n');
