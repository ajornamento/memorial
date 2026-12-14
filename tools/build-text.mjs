// 상장예식 PDF의 글자 층을 앱 본문(js/content/book.js)으로 바꾼다.
// 글자는 FIXES의 교정 말고는 원문 그대로 두고 줄 구조만 정리한다. 실행: node build-text.mjs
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

// 책자와 다르게 싣는 교정 [부분, 책자 표현, 현행 표현]
const FIXES = [
  // 정본 『위령 기도』에 맞춘다
  ['start', '그리고 나서', '그러고 나서'],
  ['start', '절을하며', '절을 하며'],
  ['prayerChild', '이제 주님께 돌아가신', '이제 주님께 돌아가는'],
  ['prayerFriend', '찬미하나이다.', '찬미하였나이다.'],
  // 2017년 『로마 미사 경본』의 신자 응답
  ['mass', '또한 사제와 함께.', '또한 사제의 영과 함께.'],
  ['burial', '또한 사제와 함께.', '또한 사제의 영과 함께.'],
  // 새 『성경』 표기
  ['vigilKo', '고린토', '코린토'],
  ['mass', '고린토', '코린토'],
  ['burial', '고린토', '코린토'],
  // 성경의 소제목이 독서 본문에 섞인 것
  ['reading', '살아 계신 구원자 그러나', '그러나'],
  ['mass', '살아 계신 구원자 그러나', '그러나'],
  // 욥기 독서의 소제목: 본문(욥 19,25)의 표현에 맞춘다
  ['reading', '나는 믿나이다. 나의 변호인이 살아 있음을!', '나는 알고 있다네, 나의 구원자께서 살아 계심을!'],
  ['mass', '나는 믿나이다. 나의 변호인이 살아 있음을!', '나는 알고 있다네, 나의 구원자께서 살아 계심을!'],
  // 책자에 없는 세 번째 독서(요한 복음). 첫 단락은 소제목
  ['reading', '<성서를 봉독한 다음 잠시 묵상한다.>', `<또는>

내 말을 듣고 믿는 사람은 죽음의 세계에서 벗어나 생명의 세계로 들어섰다.

형제 여러분, 요한이 전한 거룩한 복음 말씀을 들으십시오.

<사제나 부제가 봉독할 때에는 ‘요한이 전한 거룩한 복음입니다.’라고 한다.>

@ref 5,24-29

~ 그때에 예수님께서 유다인들에게 말씀하셨다. “내가 진실로 진실로 너희에게 말한다. 내 말을 듣고 나를 보내신 분을 믿는 이는 영생을 얻고 심판을 받지 않는다. 그는 이미 죽음에서 생명으로 건너갔다. 내가 진실로 진실로 너희에게 말한다. 죽은 이들이 하느님 아들의 목소리를 듣고 또 그렇게 들은 이들이 살아날 때가 온다. 지금이 바로 그때다. 아버지께서 당신 안에 생명을 가지고 계신 것처럼, 아들도 그 안에 생명을 가지게 해 주셨기 때문이다. 아버지께서는 또 그가 사람의 아들이므로 심판을 하는 권한도 주셨다. 이 말에 놀라지 마라. 무덤 속에 있는 모든 사람이 그의 목소리를 듣는 때가 온다. 그들이 무덤에서 나와, 선을 행한 이들은 부활하여 생명을 얻고 악을 저지른 자들은 부활하여 심판을 받을 것이다.”

주님의 말씀입니다.

◎ 그리스도님 찬미합니다.

<성서를 봉독한 다음 잠시 묵상한다.>`],
  ['reading', '<성서를 봉독한', '<성경을 봉독한'],
  // 현행 표현 (주교회의 짧은 연도)
  ...['closing', 'vigilKo', 'mass', 'burial'].map((key) => [key, '하느님의 자비하심으로', '하느님의 자비로']),
  // 마침 기도 끝의 지시문 보강
  ['closing', '모든 예식을 마치면 신자들은 성수를 뿌리고, 성수를 뿌리는 동안',
    '모든 예식을 마치면 신자들은 시신을 향하여 성수를 뿌리고, 가족들에게 위로의 말이나 적절한 예를 표하고 빈소를 물러 나온다. 성수를 뿌리는 동안'],
];
for (const [key, from, to] of FIXES) {
  if (!sections[key].includes(from)) throw new Error(`교정 대상 없음: ${key} ${from}`);
  sections[key] = sections[key].replaceAll(from, to);
}

let js = '// tools/build-text.mjs 가 상장예식 PDF에서 만든 파일\nwindow.BOOK = {\n';
for (const [key, body] of Object.entries(sections)) {
  if (!body || body.includes('`') || body.includes('${')) throw new Error('변환 실패: ' + key);
  js += key + ': `\n' + body + '\n`,\n';
}
writeFileSync(new URL('../js/content/book.js', import.meta.url), js + '};\n');
console.log('book.js', js.length, 'chars');
