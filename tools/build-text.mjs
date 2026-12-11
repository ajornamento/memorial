// 상장예식 PDF의 글자 층을 앱 본문(js/content/book.js)으로 바꾼다.
// 글자는 원문 그대로 두고 줄 구조만 정리한다. 실행: node build-text.mjs
//
// 본문 표기법 (js/app.js 가 해석):
//   ## 제목 | 부제 | 자세      <지시문>        + ○ ● ◎ 화자
//   ~ 이어 붙인 긴 문단        @ref 성경 장절   빈 줄 = 문단 나눔
import * as mupdf from 'mupdf';
import { readFileSync, writeFileSync } from 'node:fs';

const doc = mupdf.Document.openDocument(
  readFileSync(new URL('../document/상장예식(연도)-1.pdf', import.meta.url)), 'application/pdf');

function pageLines(p) {
  const lines = doc.loadPage(p - 1).toStructuredText('preserve-whitespace').asText()
    .split('\n')
    .map((l) => l.replace(/\(\s{2,}\)/g, '( )').replace(/\(\s*�\s*\)/g, '(✠)').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines[0] === String(p)) lines.shift();
  return lines.map((text) => ({ text, page: p }));
}

const END = /(주님의 말씀입니다|The Word of the Lord|The Gospel of the Lord)/;
const INTRO = /(말씀입니다\.|복음입니다\.|^† ?A reading|^A reading)/;
const REF = /^\d+ ?[,:] ?\d[\d ,.:\-ㄴ]*$/;
const POSTURE = /<(선다|앉는다|STAND|SIT)>/;
const SPEAKER = /^([†+＋○●◎]) ?(.*)$/;

function convert(pages) {
  const out = [];       // { type, text }
  let cur = null;       // 이어 붙일 수 있는 블록
  let prose = false;    // 독서·복음 본문 안인지
  let intro = false;    // 독서 소개 직후인지
  const push = (type, text) => { cur = { type, text }; out.push(cur); return cur; };

  const lines = pages.flatMap(pageLines);
  for (let i = 0; i < lines.length; i++) {
    let { text, page } = lines[i];
    if (/^(IIa\.|IIb\.|III\.|IV\.)/.test(text) || /^(I\. )?(위령기도\(연도\)|하관예식)$/.test(text)) continue;

    // <...> 지시문이 여러 줄이면 하나로 모은다
    if (text.startsWith('<')) while (!text.includes('>') && i + 1 < lines.length) text += ' ' + lines[++i].text;

    const posture = text.match(POSTURE);
    if (posture) {
      text = text.replace(POSTURE, '').trim();
      if (!text) {
        const h = [...out].reverse().find((b) => b.type === 'h');
        if (h) h.posture = posture[1];
        continue;
      }
    }

    const petition = page === 71 || page === 72;
    if (text.startsWith('▶') || (!petition && /^\d{1,2}\. ?\S/.test(text))) {
      const m = text.replace(/^▶ ?/, '').match(/^(.*?)(?:\s*<(.*)>)?$/);
      push('h', m[1]);
      cur.sub = m[2];
      cur.posture = posture?.[1];
      cur = null; prose = intro = false;
      continue;
    }
    if (text.startsWith('<')) { push('r', text.replace(/^<\s*|\s*>$/g, '')); cur = null; prose = intro = false; continue; }
    if (text.startsWith('- ')) { push('r', text.slice(2)); continue; }

    if (END.test(text)) {
      prose = intro = false;
    } else if (INTRO.test(text)) {
      const m = text.match(/^(.*?)(?:\s+(\d+, ?\d[\d\-]*))?$/);
      push('t', m[1].replace(/^†/, '+'));
      if (m[2]) push('ref', m[2]);
      cur = null; intro = true; prose = false;
      continue;
    }
    if (REF.test(text)) { push('ref', text); cur = null; continue; }
    // 영어 복음 소개 등 장절이 다음 줄에 오는 경우를 지나서 본문 시작
    const sp = text.match(SPEAKER);
    if (intro && !sp) { intro = false; prose = true; push('p', text); continue; }
    if (prose && !sp && cur) { cur.text += ' ' + text; continue; }

    if (sp) {
      const mark = '†＋'.includes(sp[1]) ? '+' : sp[1];
      push('t', mark + ' ' + sp[2]);
      intro = false; prose = false;
      continue;
    }
    if (/^\d\) /.test(text) || (petition && /^\d\. /.test(text)) || /^(주님의 말씀|The Word)/.test(text)) {
      push('t', text);
      continue;
    }
    if (cur && cur.type === 'r') { cur.text += ' ' + text; continue; }
    if (cur) cur.text += '\n' + text;
    else push('t', text);
  }

  return out.map((b) => {
    if (b.type === 'h') return '## ' + [b.text, b.sub ?? '', b.posture ?? ''].join(' | ');
    if (b.type === 'r') return '<' + b.text + '>';
    if (b.type === 'p') return '~ ' + b.text;
    if (b.type === 'ref') return '@ref ' + b.text;
    return b.text;
  }).join('\n\n');
}

const sections = {
  start: convert([4]),
  reading: convert([5]),
  prayerGeneral: convert([38]).split(/\n\n(?=## 자녀의 기도)/)[0],
  prayerChild: convert([38]).split(/\n\n(?=## 자녀의 기도)/)[1],
  prayerFriend: convert([39]),
  closing: convert([51]),
  vigilKo: convert([53, 55, 57, 59, 61, 63]),
  vigilEn: convert([52, 54, 56, 58, 60, 62]),
  mass: convert([64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76]),
  burial: convert([77, 78, 79, 80, 81, 82, 83]),
};

let js = '// tools/build-text.mjs 가 상장예식 PDF에서 만든 파일\nwindow.BOOK = {\n';
for (const [key, body] of Object.entries(sections)) {
  if (!body || body.includes('`') || body.includes('${')) throw new Error('변환 실패: ' + key);
  js += key + ': `\n' + body + '\n`,\n';
}
writeFileSync(new URL('../js/content/book.js', import.meta.url), js + '};\n');
console.log('book.js', js.length, 'chars');
