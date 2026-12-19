(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // ---- 저장되는 설정 -------------------------------------------------------
  const store = {
    get(key, fallback) {
      try { return localStorage.getItem('yeondo.' + key) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('yeondo.' + key, value); } catch { /* 사생활 보호 모드 */ }
    },
  };
  const state = {
    name: store.get('name', ''),
    size: Number(store.get('size', '1')),
    mode: store.get('mode', 'score'),
    wake: store.get('wake', '1') === '1',
    pitch: Number(store.get('pitch', '0')), // 악보 높이에서 올리거나 내린 반음 수
    prayer: 'prayerGeneral',
    vigil: 'vigilKo',
    reading: '', // 펼친 독서. 비어 있으면 접힘
    leader: 'lay', // 시작 기도를 주례하는 사람
    occasion: 'funeral', // 짧은 위령기도에서 고른 기도문
    rite: 'anniversary', // 가정 제례 예식에서 고른 제례 종류
    bible: 'jn15', // 가정 제례 예식에서 고른 성경 본문
    lordsShow: 'lyrics', // 짧은 위령기도의 주님의 기도: 가사 또는 악보
    part: store.get('part', 'one'), // 위령 성가 악보: 단성(one) 또는 4부(four)
    voice: store.get('voice', 'all'), // 4부 음 듣기의 성부: all 또는 0(소프라노)~3(베이스)
    verses: 1, // 성가 전체 듣기에서 이어 부를 절 수
    intro: store.get('intro', '1') === '1', // 성가 전체 듣기 앞에 전주(후렴 또는 마지막 소절)를 들려준다
  };

  // ---- 이름과 조사 ---------------------------------------------------------
  const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // [받침 없을 때, 받침 있을 때]
  const PARTICLES = {
    '를(을)': ['를', '을'], '와(과)': ['와', '과'], '가(이)': ['가', '이'], '는(은)': ['는', '은'],
  };
  function particle(pair, name) {
    const code = name.charCodeAt(name.length - 1) - 0xac00;
    if (code < 0 || code > 11171) return pair; // 한글이 아니면 그대로
    return PARTICLES[pair][code % 28 ? 1 : 0];
  }

  function fill(text) {
    const name = state.name;
    return esc(text)
      .replace(/\( \)(를\(을\)|와\(과\)|가\(이\)|는\(은\))?/g, (all, pair) => {
        if (!name) return `<span class="blank">(&emsp;&emsp;)${pair ?? ''}</span>`;
        return `<b class="name">${esc(name)}</b>${pair ? particle(pair, name) : ''}`;
      })
      .replace(/\(NAME\)|NAME/g, (all) => (name ? `<b class="name">${esc(name)}</b>` : all));
  }

  // ---- 본문 표기법 → HTML ---------------------------------------------------
  const SPEAKERS = { '+': 'leader', '○': 'men', '●': 'women', '◎': 'all' };
  let sectionCount = 0;

  const heading = (title, sub = '', posture = '', toc = true) => `
    <h2 ${toc ? `id="s${++sectionCount}" data-toc="${esc(title)}"` : ''}>
      <span>${hymnLinks(title)}</span>${posture ? `<em>${esc(posture)}</em>` : ''}
    </h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}`;

  // "성가 227, 520" 의 번호를 악보로 연결
  function hymnLinks(title) {
    if (!/성가|Hymn/.test(title)) return esc(title);
    return esc(title).replace(/\d{3}/g, (n) => `<a href="#/hymns/${n}">${n}</a>`);
  }

  function render(body, { toc = true } = {}) {
    return body.trim().split(/\n\s*\n/).map((block) => {
      if (block.startsWith('## ')) {
        const [title, sub, posture] = block.slice(3).split('|').map((s) => s.trim());
        return heading(title, sub, posture, toc);
      }
      if (block.startsWith('<')) return `<p class="rubric">${esc(block.slice(1, -1))}</p>`;
      if (block.startsWith('@ref ')) return `<p class="ref">${esc(block.slice(5))}</p>`;
      if (block.startsWith('~ ')) return `<p class="prose">${fill(block.slice(2))}</p>`;
      if (block.startsWith('@litany ')) {
        const [first, ...items] = block.split('\n');
        const answer = fill(first.slice(8));
        return '<ul class="litany">' + items.map((item) =>
          `<li><span class="call">○ ${esc(item.slice(2))}</span><span class="answer">● ${answer}</span></li>`).join('') + '</ul>';
      }
      const mark = block[0];
      const lines = (s) => s.split('\n').map(fill).join('<br>');
      if (SPEAKERS[mark]) {
        return `<div class="say ${SPEAKERS[mark]}"><span class="mark">${mark}</span><p>${lines(block.slice(2))}</p></div>`;
      }
      return `<p>${lines(block)}</p>`;
    }).join('');
  }

  // ---- 음 잡기 ---------------------------------------------------------------
  // 악보마다 첫 소절(js/content/yeondo.js 의 TUNES)을 들려준다
  const BEAT = 0.8; // 한 박(초). 악보에 빠르기 표시가 있으면 TEMPO(js/content/yeondo.js)를 따른다
  const PITCH_LIMIT = 6;
  const STEPS = { C: [0, '도'], D: [2, '레'], E: [4, '미'], F: [5, '파'], G: [7, '솔'], A: [9, '라'], B: [11, '시'] };
  const ACCIDENTALS = { '#': [1, '♯'], b: [-1, '♭'], '': [0, ''] };

  // 'Bb4/.5' → { frequency, beats, label }. 쉼표는 frequency 0
  function parseNote(token) {
    const [pitch, beats = 1] = token.replace('~', '').split('/');
    if (pitch === 'R') return { frequency: 0, beats: Number(beats), label: '' };
    const [, step, accidental, octave] = pitch.match(/^([A-G])([#b]?)(\d)$/);
    const midi = 12 * (Number(octave) + 1) + STEPS[step][0] + ACCIDENTALS[accidental][0];
    return {
      frequency: 440 * 2 ** ((midi - 69) / 12),
      beats: Number(beats),
      label: STEPS[step][1] + ACCIDENTALS[accidental][1],
    };
  }

  function parseTune(tune) {
    const notes = [];
    let tied = false;
    tune.split(' ').filter((t) => t !== '|').forEach((token) => {
      const note = parseNote(token);
      if (tied) notes.at(-1).beats += note.beats; // 붙임줄은 한 음으로 길게
      else notes.push(note);
      tied = token.endsWith('~');
    });
    return notes;
  }

  // count 절을 이어 붙인다. 절 사이에는 한 박 쉰다. 처음 head 박(후렴)은 되풀이하지 않는다
  function repeatVerses(line, count, head = 0) {
    const tokens = line.split(' ').filter((t) => t !== '|');
    let start = 0;
    for (let beats = 0; beats < head - 0.01; start++) beats += parseNote(tokens[start]).beats;
    const verse = tokens.slice(start).join(' ');
    return [...tokens.slice(0, start), Array(count).fill(verse).join(' R ')].join(' ');
  }

  // 전주: line 에서 spec(js/content/yeondo.js 의 PRELUDE) 구간을 잘라 끝을 점점 느리게 한다
  const INTRO_REST = 3; // 전주 뒤에 쉬는 박
  function makeIntro(line, spec) {
    const split = (text) => text.split(' ').filter((t) => t && t !== '|');
    let tokens;
    if (spec.head) {
      let beats = 0;
      tokens = split(line).filter((t) => (beats += parseNote(t).beats) <= spec.head + 0.01);
    } else {
      const [bars, skip] = spec;
      tokens = split(line.split('|').slice(-bars).join(' '));
      for (let beats = 0; beats < skip - 0.01;) beats += parseNote(tokens.shift()).beats;
    }
    while (tokens.at(-1).startsWith('R')) tokens.pop();
    const total = tokens.reduce((sum, t) => sum + parseNote(t).beats, 0);
    // 끝에서 4박은 1.2배, 마지막 2박은 1.5배로 늘인다. 박 위치로 계산해 성부끼리 어긋나지 않는다
    const slow = (t) => t + 0.2 * Math.max(0, Math.min(t, total - 2) - (total - 4)) + 0.5 * Math.max(0, t - (total - 2));
    let at = 0;
    return tokens.map((token, i) => {
      const start = at;
      at += parseNote(token).beats;
      const tie = token.endsWith('~') && i < tokens.length - 1 ? '~' : '';
      return `${token.split('/')[0].replace('~', '')}/${slow(at) - slow(start)}${tie}`;
    }).join(' ');
  }

  // 성가(h번호)의 전체 듣기에만 절 수와 전주를 고르는 단추를 둔다. 절 수는 가사가 있는 데까지만
  const isHymn = (key) => /^h\d/.test(key);
  const verseCount = (key) => self.VERSES[key.match(/\d+/)[0]] ?? 1;
  const chosenVerses = (key) => Math.min(state.verses, verseCount(key));
  const verseBar = (key) => (!isHymn(key) || !self.SONGS[key] ? ''
    : `<div class="seg verses" role="group" aria-label="전체 듣기 절 수">${Array.from({ length: verseCount(key) }, (_, i) => i + 1).map((n) =>
      `<button type="button" data-verses="${n}" aria-pressed="${chosenVerses(key) === n}">${n}절</button>`).join('')}</div>
    <button type="button" class="intro" data-intro="1" aria-pressed="${state.intro}">${introLabel()}</button>`);
  const introLabel = () => (state.intro ? '전주 넣기 ✓' : '전주 없음');

  const pitchLabel = () => (state.pitch
    ? `악보보다 반음 ${Math.abs(state.pitch)}개 ${state.pitch < 0 ? '낮게' : '높게'}`
    : '악보대로');

  // 첫 소절을 옮겨 적지 않은 노래는 음 듣기를 보이지 않는다
  // parts 가 있으면 4부를 들려준다. 적힌 음은 고른 성부의 것(전체는 소프라노)
  const pitchBar = (key, parts) => !self.TUNES[key] ? '' : `<div class="pitch" data-tune="${key}"${parts ? ' data-four="1"' : ''}>
    <button type="button" class="play">♪ 음 듣기</button>
    ${self.SONGS[key] ? '<button type="button" class="play" data-full="1">▶ 전체 듣기</button>' : ''}
    <button type="button" class="stop">■ 정지</button>
    ${verseBar(key)}
    <p class="notes">${parseTune(parts ? parts.tune[Number(state.voice) || 0] : self.TUNES[key]).filter((n) => n.label)
    .map(({ label, beats }) => (beats < 1 ? `<small>${label}</small>` : `<span>${label}</span>`)).join(' ')}</p>
    <button type="button" data-pitch="-1">− 낮게</button>
    <button type="button" data-pitch="0">원래 음</button>
    <button type="button" data-pitch="1">높게 +</button>
    <p class="hint">기준 높이: <span class="level">${pitchLabel()}</span></p>
  </div>`;

  let audio = null;
  let playing = [];
  function stopTone() {
    playing.forEach((o) => o.stop()); // 아직 시작하지 않은 음도 취소된다
    playing = [];
  }

  function playTone(voices, beat = BEAT) {
    const Context = self.AudioContext || self.webkitAudioContext;
    if (!Context) return;
    audio ??= new Context();
    audio.resume();
    stopTone(); // 다시 누르면 처음부터
    const ratio = 2 ** (state.pitch / 12);
    const begin = audio.currentTime + 0.05;
    const volume = voices.length > 1 ? 0.22 : 0.5; // 여러 성부를 겹쳐도 소리가 깨지지 않게
    playing = voices.flatMap((voice) => {
      let next = begin;
      return parseTune(voice).flatMap(({ frequency, beats }) => {
        const start = next;
        next += beats * beat;
        if (!frequency) return []; // 쉼표는 시간만 보낸다
        const length = beats * beat - 0.05; // 같은 음이 이어져도 구분되게 잠깐 쉰다
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.value = frequency * ratio;
        // 시작과 끝을 부드럽게 해서 '딱' 소리를 없앤다
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(volume, start + 0.04);
        gain.gain.setValueAtTime(volume, start + length - 0.08);
        gain.gain.linearRampToValueAtTime(0, start + length);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + length);
        return oscillator;
      });
    });
  }

  function changePitch(step) { // 0이면 원래 음(악보대로)으로
    state.pitch = step ? Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, state.pitch + step)) : 0;
    store.set('pitch', state.pitch);
    $$('.pitch .level').forEach((el) => { el.textContent = pitchLabel(); });
  }

  // ---- 노래 (악보 / 가사) ----------------------------------------------------
  const image = (id, alt) => {
    const [w, h] = self.SCORE_SIZES[id];
    return `<img src="img/score/${id}.png" width="${w}" height="${h}" alt="${esc(alt)}" loading="lazy">`;
  };

  // lyricsFirst: 가사 단추를 앞에 두고 가사부터 보인다. 다른 노래의 악보/가사 선택은 따르지 않는다
  // toc: false 이면 위쪽 기도 목록에 넣지 않는다
  // brief: 짧은 위령기도의 후렴 없는 악보·가사. rubric: false 이면 지시문을 숨긴다
  function sung(key, { lyricsFirst = false, toc = true, brief = false, rubric = true } = {}) {
    const song = { ...self.YEONDO[key], ...(brief ? self.BRIEF.songs[key] : {}) };
    const tab = (mode, label) => (lyricsFirst
      ? `<button type="button" data-show="${mode}" aria-pressed="${state.lordsShow === mode}">${label}</button>`
      : `<button type="button" data-mode="${mode}">${label}</button>`);
    const tabsInOrder = [tab('score', '악보'), tab('lyrics', '가사')];
    return `<section class="sung"${lyricsFirst ? ` data-own="${state.lordsShow}"` : ''}>
      ${heading(song.title, '', '', toc)}
      ${rubric ? [song.rubric ?? []].flat().map((text) => `<p class="rubric">${esc(text)}</p>`).join('') : ''}
      ${song.lead ? render(song.lead) : ''}
      <div class="seg mode">${(lyricsFirst ? tabsInOrder.reverse() : tabsInOrder).join('')}</div>
      ${pitchBar(key)}
      <div class="score">${song.scores.map((id, i) => image(id, `${song.title} 악보 ${i + 1}`)).join('')}</div>
      <div class="lyrics">${render(song.lyrics)}</div>
    </section>`;
  }

  // ---- 화면 -----------------------------------------------------------------
  const tabs = (group, items) => `<div class="seg tabs">${items.map(([key, label]) =>
    `<button type="button" data-${group}="${key}" aria-pressed="${state[group] === key}">${label}</button>`).join('')}</div>`;

  const prayers = () => `<section id="prayers">
    ${heading('기도문')}
    <p class="rubric">이어서 다음 기도문 가운데 하나를 골라서 바칠 수 있다.</p>
    ${tabs('prayer', [['prayerGeneral', '일반 문상객'], ['prayerChild', '자녀'], ['prayerFriend', '친구']])}
    <div>${render(self.BOOK[state.prayer], { toc: false })}</div>
  </section>`;

  // 시작 기도: 성호경 자리를 주례자에 따라 골라 본다 (사제 주례는 책자에 없다)
  const SIGN = '+ 성부와 성자와 성령의 이름으로.\n\n◎ 아멘.';
  const LEADERS = [
    ['lay', '평신도 주례', `<평신도가 주례할 때에는 십자 성호를 긋고 다음과 같이 기도한다.>\n\n${SIGN}`],
    ['priest', '사제 주례', `<사제가 주례할 때에는 다음과 같이 시작한다.>\n\n${SIGN}\n\n+ 은총과 평화를 내리시는 하느님 아버지와 주 예수 그리스도께서 여러분과 함께.\n\n◎ 또한 사제의 영과 함께.`],
  ];

  function opening() {
    const [before, after] = self.BOOK.start.split(SIGN);
    return `${render(before)}
      <div class="leader">
        <div class="seg">${LEADERS.map(([key, label]) =>
    `<button type="button" data-leader="${key}" aria-pressed="${state.leader === key}">${label}</button>`).join('')}</div>
        ${LEADERS.map(([key, , body]) =>
    `<div data-who="${key}"${state.leader === key ? '' : ' hidden'}>${render(body)}</div>`).join('')}
      </div>
      ${render(`<누가 주례하든지 필요하면 다음의 인사말을 한다.>\n\n${after.trim()}`)}`;
  }

  function chooseLeader(key) {
    state.leader = key;
    $$('button[data-leader]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.leader === key));
    $$('[data-who]').forEach((el) => { el.hidden = el.dataset.who !== key; });
  }

  // 독서: 욥기, 로마서, 요한 복음 가운데 골라 본다 (본문은 "<또는>"을 사이에 두고 이어져 있다)
  function readings() {
    const [title, ...blocks] = self.BOOK.reading.trim().split(/\n\s*\n/);
    const closing = blocks.pop(); // 모든 독서에 공통인 안내
    const [job, romans, [johnSub, ...john]] = blocks.join('\n\n').split('\n\n<또는>\n\n')
      .map((part) => part.split('\n\n'));
    const sub = (text) => `<p class="sub">${esc(text)}</p>`;
    const choices = [
      ['job', '욥기', sub(title.split('|')[1].trim()), job],
      ['romans', '로마서', sub('우리가 그리스도와 함께 죽었으니 그분과 함께 살리라.'), romans],
      ['john', '요한 복음', sub(johnSub), john],
    ];
    return `<div class="reading">
      <p class="rubric">고인의 지나온 삶을 생각하여 다음의 독서 가운데 하나를 선택할 수 있다.</p>
      <div class="seg">${choices.map(([key, label]) =>
    `<button type="button" data-reading="${key}" aria-pressed="${state.reading === key}">${label}</button>`).join('')}</div>
      ${choices.map(([key, , head, body]) =>
    `<div data-text="${key}"${state.reading === key ? '' : ' hidden'}>${head}${render([...body, closing].join('\n\n'))}</div>`).join('')}
    </div>`;
  }

  // 같은 것을 다시 누르면 접는다
  function chooseReading(key) {
    state.reading = state.reading === key ? '' : key;
    $$('button[data-reading]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.reading === state.reading));
    $$('[data-text]').forEach((el) => { el.hidden = el.dataset.text !== state.reading; });
  }

  const legend = `<ul class="legend">
    <li><b>＋</b> 사제·주례</li><li><b>○</b> 선창</li><li><b>●</b> 후창</li><li><b>◎</b> 전체</li>
  </ul>`;

  const hymnFooter = '<p class="next"><a href="#/hymns">성수 뿌릴 때 부를 성가 →</a></p>';

  function yeondo(long) {
    return [
      legend,
      opening(),
      readings(),
      // 소제목은 위쪽 기도 목록에 넣지 않는다
      render('## 죄의 용서와 자비를 구함\n\n<이어서 다음의 시편과 찬가를 한다.>', { toc: false }),
      long ? sung('ps62') : '',
      sung('ps129'),
      sung('ps50'),
      long ? sung('litany') : '',
      prayers(),
      long ? sung('praise') : '',
      sung('lords'),
      render(self.BOOK.closing),
      hymnFooter,
    ].join('');
  }

  // 짧은 위령기도: 마지막 기도문은 때에 따라 하나를 골라 바친다
  function brief() {
    const text = self.BRIEF;
    // 시작과 마침의 지시문은 위령기도(책자)의 것을 함께 보인다
    const rubrics = (body) => body.trim().split(/\n\s*\n/).filter((block) => block.startsWith('<'));
    const visit = rubrics(self.BOOK.start.split(SIGN)[0]);
    const [before, after] = rubrics(self.BOOK.closing);
    return [
      legend,
      render(text.open),
      render([...visit, text.prayer.trim()].join('\n\n')),
      sung('ps129', { brief: true }),
      render(text.after129),
      sung('ps50', { brief: true }),
      render(text.after50),
      `<div class="occasion">
        <div class="seg">${text.prayers.map(([key, label]) =>
    `<button type="button" data-occasion="${key}" aria-pressed="${state.occasion === key}">${label}</button>`).join('')}</div>
        ${text.prayers.map(([key, , body]) =>
    `<div data-when="${key}"${state.occasion === key ? '' : ' hidden'}>${render(body)}</div>`).join('')}
      </div>`,
      render(text.beforeLords),
      sung('lords', { lyricsFirst: true, rubric: false }),
      render(text.hailMary),
      render(`${text.end.replace('## 마침 기도', `## 마침 기도\n\n${before}`).trim()}\n\n${after}`),
      hymnFooter,
    ].join('');
  }

  function chooseOccasion(key) {
    state.occasion = key;
    $$('button[data-occasion]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.occasion === key));
    $$('[data-when]').forEach((el) => { el.hidden = el.dataset.when !== key; });
  }

  // 천주교 가정 제례 예식: 기일 / 설·한가위에 따라 달라지는 부분은 고르는 대로 바꿔 보인다
  function jesa() {
    const text = self.JESA;
    const brief = self.BRIEF;
    const plain = { toc: false };
    const byRite = (blocks) => Object.entries(blocks).map(([key, body]) =>
      `<div data-rite="${key}"${state.rite === key ? '' : ' hidden'}>${render(body)}</div>`).join('');
    const appLinks = '<p class="links">이 앱에 있는 악보: <a href="#/hymns/50">성가 50</a> · <a href="#/hymns/54">성가 54</a> · <a href="#/hymns/227">성가 227</a> · <a href="#/hymns/436">성가 436</a> · <a href="#/hymns/462">성가 462</a></p>';

    return [
      legend.replace('사제·주례', '가장·주례'),
      '<button type="button" class="guide-button" data-guide="1" aria-expanded="false">지침 보기</button>',
      `<div id="guide" class="guide" hidden><h3>한국 천주교 가정 제례 지침</h3>${text.guide.map(([title, paragraphs]) =>
    `<h4>${esc(title)}</h4>${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('')}</div>`,
      ...text.prep.map(([title, paragraphs]) => `<details class="prep"><summary>${title}</summary>${
        paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</details>`),
      `<div class="rite">
        <p class="label">제례 종류</p>
        <div class="seg">${text.rites.map(([key, label]) =>
    `<button type="button" data-rite="${key}" aria-pressed="${state.rite === key}">${label}</button>`).join('')}</div>
      </div>`,
      render('## [시작 예식]', plain),
      render('<제례 준비가 끝나면 가장은 아래와 같이 제례의 시작을 알리며 예식을 진행한다.>'),
      byRite(text.announce),
      render('## 1. 성호경\n\n<참석한 모든 이가 십자 성호를 긋고 예식을 시작한다.>'),
      render(SIGN),
      render(text.startSong),
      appLinks,
      render('## 3. 시작 기도\n\n<가장은 오늘 거행하는 제례의 취지를 설명한 다음, 가족들의 마음을 모으는 기도를 바친다.>'),
      byRite(text.opening),
      render(text.prayer),
      render('## [말씀 예절]', plain),
      render(text.word),
      `<div class="pick">${self.BIBLE.map(({ key, label, subtitle }) =>
    `<button type="button" data-bible="${key}" aria-pressed="${state.bible === key}">${esc(label)} <small>${esc(subtitle)}</small></button>`).join('')}</div>`,
      ...self.BIBLE.map((reading) => `<div data-bible="${reading.key}"${state.bible === reading.key ? '' : ' hidden'}>${bibleReading(reading)}</div>`),
      render(text.speech),
      render('## [추모 예절]', plain),
      render(text.incense),
      render('## 7. 위령 기도'),
      render('<긴 위령 기도를 바치거나 노래로 부를 때에는 「상장 예식」(또는 「위령 기도」)을 참조한다.>'),
      '<p class="links"><a href="#/yeondo/long">위령기도(긴 것) 보기 →</a></p>',
      render(brief.prayer),
      render(text.psalms, plain),
      byRite(text.prayers),
      render(text.beforeLords),
      sung('lords', { lyricsFirst: true, toc: false, rubric: false }),
      render(brief.hailMary, plain),
      render(brief.end.replace('## 마침 기도', ''), plain),
      render('## [마침 예식]', plain),
      render(text.finish),
      appLinks,
      render(text.sign),
      render(SIGN),
      render(text.meal),
    ].join('');
  }

  // 복음은 가장이 읽는 말("+")과 응답("○ ◎")으로, 서간은 낭독자의 안내와 응답("◎")으로 보인다
  function bibleReading({ intro, label, subtitle, text, response }) {
    const gospel = intro.startsWith('형제');
    return render([
      gospel ? `+ ${intro}` : intro,
      `@ref ${label} (${subtitle})`,
      `~ ${text}`,
      gospel ? '○ 주님의 말씀입니다.' : '주님의 말씀입니다.',
      `◎ ${response}`,
    ].join('\n\n'));
  }

  function chooseBible(key) {
    state.bible = key;
    $$('button[data-bible]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.bible === key));
    $$('div[data-bible]').forEach((el) => { el.hidden = el.dataset.bible !== key; });
  }

  function chooseRite(key) {
    state.rite = key;
    $$('button[data-rite]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.rite === key));
    $$('div[data-rite]').forEach((el) => { el.hidden = el.dataset.rite !== key; });
  }

  // 염습과 입관
  const yeomseup = () => [
    legend,
    render(self.YEOMSEUP.open),
    sung('ps113'),
    sung('coffin'),
    render(self.YEOMSEUP.end),
  ].join('');

  // 연도에서는 기도마다 맨 위에 전체 목록을 두어 바로 옮겨 갈 수 있게 한다
  function addJumpLists(items) {
    items.forEach((current) => {
      current.insertAdjacentHTML('beforebegin', `<nav class="jump" aria-label="기도 목록">${items.map((h) =>
        `<button type="button" data-goto="${h.id}"${h === current ? ' aria-current="true"' : ''}>${esc(h.dataset.toc)}</button>`).join('')}</nav>`);
    });
  }

  // 목록이 있는 기도는 목록부터 보이게 옮긴다
  function jumpTo(id) {
    const title = document.getElementById(id);
    const list = title.previousElementSibling;
    (list?.matches('.jump') ? list : title).scrollIntoView();
  }

  // ---- 홈 화면에 추가 안내 ----------------------------------------------------
  let installPrompt = null; // 안드로이드 크롬 등에서 바로 설치할 수 있을 때

  const GUIDES = {
    samsung: ['갤럭시 (삼성 인터넷)', [
      '아래쪽 <b>≡</b> 메뉴를 누릅니다.',
      '<b>현재 페이지 추가</b>를 누릅니다.',
      '<b>홈 화면</b>을 고르고 <b>추가</b>를 누릅니다.',
    ]],
    android: ['안드로이드 (크롬)', [
      '오른쪽 위 <b>⋮</b> 메뉴를 누릅니다.',
      '<b>설치 및 바로가기 만들기</b>를 누릅니다. (휴대폰에 따라 <b>홈 화면에 추가</b> 또는 <b>앱 설치</b>)',
      '<b>설치</b> 또는 <b>바로가기 만들기</b>를 누릅니다.',
    ]],
    ios: ['아이폰 · 아이패드', [
      '<b>공유</b> 버튼(네모에서 화살표가 올라가는 모양)을 누릅니다.',
      '목록을 내려 <b>홈 화면에 추가</b>를 누릅니다.',
      '오른쪽 위 <b>추가</b>를 누릅니다.',
    ]],
  };

  function device() {
    const ua = navigator.userAgent;
    // 아이패드는 맥으로 표시되므로 터치 여부로 가린다
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/SamsungBrowser/.test(ua)) return 'samsung';
    if (/Android/.test(ua)) return 'android';
    return '';
  }

  // 카카오톡 안에서 연 경우 (홈 화면에 아이콘을 만들 수 없다)
  const inKakao = () => /KAKAOTALK/i.test(navigator.userAgent);

  function installGuide() {
    // 이미 홈 화면 아이콘으로 연 경우에는 보여 주지 않는다
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return '';

    const keys = device() ? [device()] : Object.keys(GUIDES);
    const steps = keys.map((key) => {
      const [label, list] = GUIDES[key];
      return `<h3>${label}</h3><ol>${list.map((s) => `<li>${s}</li>`).join('')}</ol>`;
    }).join('');

    return `<details class="install">
      <summary>홈 화면에 아이콘 만드는 방법</summary>
      ${inKakao() ? '<p><b>카카오톡 안에서는 만들 수 없습니다.</b> 먼저 위의 “다른 브라우저로 열기”를 눌러 주세요.</p>' : ''}
      ${installPrompt ? '<button type="button" id="installButton">바로 설치하기</button><p>버튼이 안 되면 아래 방법을 따라 하세요.</p>' : ''}
      ${steps}
      <p>만든 뒤 <b>통신이 될 때 아이콘으로 한 번 열어 두면</b>, 통신이 안 되는 곳에서도 볼 수 있습니다.</p>
    </details>`;
  }

  // ---- 카카오톡에서만: 다른 브라우저로 열기, 주소 복사 ------------------------
  // 다른 사람에게 알려 줄 첫 화면 주소 (보던 위치는 뺀다)
  const siteUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');

  const shareBox = () => !inKakao() ? '' : `<div class="share">
    <button type="button" id="openOutside">다른 브라우저로 열기</button>
    <button type="button" id="copyUrl">웹 주소 복사</button>
    <p class="hint">${esc(siteUrl())}</p>
  </div>`;

  async function copyUrl(button) {
    let copied = false;
    try {
      await navigator.clipboard.writeText(siteUrl());
      copied = true;
    } catch { // 일부 앱 안의 브라우저는 위 방법을 막는다
      const field = document.createElement('textarea');
      field.value = siteUrl();
      document.body.append(field);
      field.select();
      try { copied = document.execCommand('copy'); } catch { /* 아래 안내를 보여 준다 */ }
      field.remove();
    }
    button.textContent = copied ? '복사했습니다 ✓' : '아래 주소를 길게 눌러 복사하세요';
    setTimeout(() => { button.textContent = '웹 주소 복사'; }, 2500);
  }

  // ---- 첫 화면의 고인 이름 입력 ------------------------------------------------
  const nameField = () => `<div class="deceased">
    <label for="name">고인 이름 (세례명)</label>
    <div class="row">
      <input id="name" type="text" maxlength="20" autocomplete="off" enterkeyhint="done"
        placeholder="예: 요셉" value="${esc(state.name)}">
      <button type="button" id="clearName">지우기</button>
    </div>
    <p class="hint">기도문의 ( ) 자리에 넣습니다. 이 휴대폰에만 저장됩니다.</p>
  </div>`;

  const MENU = [
    ['yeondo/long', '위령기도', '시작 기도 · 독서 · 시편 3편(62·129·50) · 성인 호칭 기도 · 기도문(문상객·자녀·친구) · 찬미와 간구 · 주님의 기도 · 마침 기도'],
    ['yeondo/short', '위령기도(짧게)', '시작 기도 · 독서 · 시편 2편(129·50) · 기도문(문상객·자녀·친구) · 주님의 기도 · 마침 기도'],
    ['yeondo/brief', '짧은 위령기도', '시작 기도 · 시편 2편(129·50) · 때에 따른 기도문 · 주님의 기도 · 성모송 · 마침 기도'],
    ['coffin', '염습과 입관', '시작 기도 · 시편 113 · 마침 기도'],
    ['hymns', '위령 성가', `악보 ${self.HYMNS.length}곡 · 4부 ${Object.keys(self.SATB).length}곡`],
    ['jesa', '천주교 가정 제례 예식', '기일 · 설·한가위 / 시작 예식(성호경 · 시작 성가 · 시작 기도) · 말씀 예절(성경 봉독 · 가장의 말씀) · 추모 예절(분향과 절 · 위령 기도) · 마침 예식(마침 성가 · 성호경 · 음식 나눔)'],
    ['mass', '장례미사', ''],
    ['burial', '하관예식', ''],
    ['vigil', '밤샘예식', '말씀전례 · Vigil Service'],
    ['saints', '성인 설명', '성인 호칭 기도에 나오는 성인'],
  ];

  // 성인 호칭 기도에 나오는 성인 (js/content/saints.js)
  const saints = () => [
    ...self.SAINTS.intro.map((text) => `<p class="sub">${esc(text)}</p>`),
    ...self.SAINTS.groups.map(({ title, note, date, rows }) => `${heading(title)}
      <dl class="saints">${rows.map(([name, day, text]) =>
    `<dt>${esc(name)}${day ? `<small>${esc(date)} ${esc(day)}</small>` : ''}</dt><dd>${esc(text)}</dd>`).join('')}</dl>
      ${note.map((text) => `<p class="sub">${esc(text)}</p>`).join('')}`),
  ].join('');

  // 위령 성가 한 곡. 단성(id)과 4부 악보가 모두 있으면 골라 보고, 하나만 있으면 그것을 보인다
  function hymnPage([n, name, id]) {
    const satb = self.SATB[n];
    const four = satb && (!id || state.part === 'four');
    // 4부의 조가 단성과 다른 곡은 음 듣기도 4부의 높이(h번호s)를 쓴다
    const tune = four && self.TUNES[`h${n}s`] ? `h${n}s` : `h${n}`;
    const sheets = four
      ? satb.map(([w, h], i) => `<img src="img/satb/${n}-${i + 1}.webp" width="${w}" height="${h}" style="aspect-ratio:${w}/${h}" alt="${esc(`성가 ${n} ${name} 4부 악보 ${i + 1}`)}">`)
      : [id].flat().map((page) => image(page, `성가 ${n} ${name}`));
    const parts = four ? self.PARTS[tune] : null;
    const voices = parts ? tabs('voice', [['all', '전체'], ['0', '소프라노'], ['1', '알토'], ['2', '테너'], ['3', '베이스']]) : '';
    return `${satb && id ? tabs('part', [['one', '단성'], ['four', '4부']]) : ''}${voices}${pitchBar(tune, parts)}
      <div class="hymn">${sheets.join('')}</div><p class="next"><a href="#/hymns">← 성가 목록</a></p>`;
  }

  function route() {
    const [page = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
    switch (page) {
      case 'yeondo':
        if (arg === 'brief') return { title: '짧은 위령기도', jump: true, html: brief() };
        return arg === 'short'
          ? { title: '위령기도(짧게)', jump: true, html: yeondo(false) }
          : { title: '위령기도', jump: true, html: yeondo(true) };
      case 'coffin':
        return { title: '염습과 입관', jump: true, html: yeomseup() };
      case 'jesa':
        return { title: '천주교 가정 제례 예식', jump: true, html: jesa() };
      case 'vigil':
        return {
          title: '밤샘예식',
          html: tabs('vigil', [['vigilKo', '한글'], ['vigilEn', 'English']]) + render(self.BOOK[state.vigil]),
        };
      case 'mass':
        return { title: '장례미사', html: render(self.BOOK.mass) };
      case 'burial':
        return { title: '하관예식', html: legend + render(self.BOOK.burial) };
      case 'saints':
        return { title: '성인 설명', html: saints() };
      case 'hymns': {
        const hymn = self.HYMNS.find(([n]) => String(n) === arg);
        if (hymn) {
          return { title: `성가 ${hymn[0]}`, html: hymnPage(hymn) };
        }
        return {
          title: '위령 성가',
          html: '<ul class="menu">' + self.HYMNS.map(([n, name]) =>
            `<li><a href="#/hymns/${n}"><b>${n}</b> ${esc(name)}</a></li>`).join('') + '</ul>',
        };
      }
      default:
        return {
          title: '연도 · 위령기도',
          home: true,
          html: nameField() + '<ul class="menu">' + MENU.map(([path, label, note]) =>
            `<li><a href="#/${path}"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</a></li>`).join('') +
            '</ul>' + shareBox() +
            '<div class="share"><button type="button" id="qrButton">QR코드로 공유</button></div>' +
            installGuide() + '<footer>출처: 한국천주교주교회의 『위령 기도』 · 워싱톤 한인 천주교회 「상장 예식」<br>제작: 김 사무엘</footer>',
        };
    }
  }

  function show({ keepScroll = false } = {}) {
    const y = scrollY;
    stopTone(); // 다른 화면으로 가면 소리를 끊는다
    sectionCount = 0;
    const page = route();
    $('#view').innerHTML = page.html;
    $('#title').textContent = page.title;
    document.title = page.title;
    $('#home').style.visibility = page.home ? 'hidden' : 'visible';

    // 첫 화면에는 입력칸이 있으므로 상단에는 다른 화면에서만 이름을 보여 준다
    const who = $('#who');
    who.hidden = page.home || !state.name;
    who.textContent = state.name ? `고인: ${state.name}` : '';

    const items = $$('#view h2[data-toc]');
    $('#tocButton').hidden = items.length < 2;
    $('#tocList').innerHTML = items.map((h) =>
      `<li><button type="button" data-goto="${h.id}">${esc(h.dataset.toc)}</button></li>`).join('');
    if (page.jump) addJumpLists(items);

    applyMode();
    scrollTo(0, keepScroll ? y : 0);
  }

  // ---- 설정 반영 -------------------------------------------------------------
  function applyMode() {
    document.body.dataset.mode = state.mode;
    $$('button[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === state.mode));
  }

  function applySize() {
    document.documentElement.dataset.size = state.size;
    $$('#sizes button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.size) === state.size));
  }

  let lock = null;
  async function applyWake() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (state.wake && document.visibilityState === 'visible') {
        if (!lock || lock.released) lock = await navigator.wakeLock.request('screen');
      } else if (lock) {
        await lock.release();
        lock = null;
      }
    } catch { /* 절전 모드 등에서는 거부될 수 있다 */ }
  }

  // ---- 이벤트 ----------------------------------------------------------------
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    applyWake(); // 일부 브라우저는 누른 직후에만 허용한다
    if (!button) return;
    const { mode, goto: target, size, prayer, vigil, pitch, reading, leader, occasion, show: shown, rite, bible, guide, part, voice, verses, intro } = button.dataset;

    if (guide) {
      const panel = $('#guide');
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      button.textContent = panel.hidden ? '지침 보기' : '지침 닫기';
    } else if (part) {
      state.part = part;
      store.set('part', part);
      show({ keepScroll: true });
    } else if (voice) {
      state.voice = voice;
      store.set('voice', voice);
      show({ keepScroll: true });
    } else if (verses) { // 화면을 다시 그리지 않아 듣던 소리는 이어진다
      state.verses = Number(verses);
      $$('button[data-verses]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.verses === verses));
    } else if (intro) {
      state.intro = !state.intro;
      store.set('intro', state.intro ? '1' : '0');
      button.setAttribute('aria-pressed', state.intro);
      button.textContent = introLabel();
    } else if (bible) {
      chooseBible(bible);
    } else if (rite) {
      chooseRite(rite);
    } else if (shown) {
      state.lordsShow = shown;
      const section = button.closest('.sung');
      section.dataset.own = shown;
      section.querySelectorAll('button[data-show]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.show === shown));
    } else if (occasion) {
      chooseOccasion(occasion);
    } else if (leader) {
      chooseLeader(leader);
    } else if (reading) {
      chooseReading(reading);
    } else if (pitch) {
      changePitch(Number(pitch));
    } else if (button.classList.contains('play')) {
      const { tune: key, four } = button.closest('.pitch').dataset;
      const { full } = button.dataset;
      // type: 'tune'(첫 소절) 또는 'song'(전체)
      const pick = (type) => {
        if (!four) return [(type === 'song' ? self.SONGS : self.TUNES)[key]];
        const all = self.PARTS[key][type];
        return state.voice === 'all' ? all : [all[state.voice]];
      };
      let voices = pick(full ? 'song' : 'tune');
      if (full && isHymn(key)) {
        const spec = self.PRELUDE[key.match(/\d+/)[0]];
        voices = voices.map((v) => {
          const song = repeatVerses(v, chosenVerses(key), self.REFRAIN[key]);
          return state.intro ? `${makeIntro(v, spec)} R/${INTRO_REST} ${song}` : song;
        });
      }
      playTone(voices, self.TEMPO[key]);
    } else if (button.classList.contains('stop')) {
      stopTone();
    } else if (mode) {
      const section = button.closest('section');
      state.mode = mode;
      store.set('mode', mode);
      applyMode();
      section.scrollIntoView();
    } else if (target) {
      $('#toc').close();
      jumpTo(target);
    } else if (size !== undefined) {
      state.size = Number(size);
      store.set('size', size);
      applySize();
    } else if (prayer || vigil) {
      if (prayer) state.prayer = prayer;
      if (vigil) state.vigil = vigil;
      show({ keepScroll: true });
    } else if (button.id === 'tocButton') {
      $('#toc').showModal();
    } else if (button.id === 'settingsButton') {
      $('#settings').showModal();
    } else if (button.id === 'clearName') {
      $('#name').value = '';
      setName('');
      $('#name').focus();
    } else if (button.id === 'qrButton') {
      $('#qr').showModal();
    } else if (button.id === 'copyUrl') {
      copyUrl(button);
    } else if (button.id === 'installButton') {
      installPrompt?.prompt();
      installPrompt = null; // 한 번만 쓸 수 있다
    } else if (button.id === 'openOutside') {
      location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
    } else if (button.classList.contains('close')) {
      button.closest('dialog').close();
    }
  });

  // 입력 중에 화면을 다시 그리면 한글 조합이 끊기므로 저장만 한다.
  // 기도문은 해당 화면으로 이동할 때 새 이름으로 그려진다.
  function setName(value) {
    state.name = value.trim();
    store.set('name', state.name);
  }

  document.addEventListener('input', (e) => { if (e.target.id === 'name') setName(e.target.value); });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'name' && e.key === 'Enter') e.target.blur(); });

  // 상단의 "고인: …"을 누르면 첫 화면의 입력칸으로 간다
  $('#who').addEventListener('click', () => {
    addEventListener('hashchange', () => $('#name')?.focus(), { once: true });
  });

  $('#wakeRow').hidden = !('wakeLock' in navigator);
  $('#wake').checked = state.wake;
  $('#wake').addEventListener('change', (e) => {
    state.wake = e.target.checked;
    store.set('wake', state.wake ? '1' : '0');
    applyWake();
  });

  // 설치 가능 여부는 화면을 그린 뒤에 알려지므로 첫 화면을 다시 그린다
  const refreshHome = () => {
    if (!/^#?\/?$/.test(location.hash)) return;
    const open = $('.install')?.open;
    show({ keepScroll: true });
    if (open) $('.install')?.setAttribute('open', '');
  };
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    refreshHome();
  });
  addEventListener('appinstalled', () => {
    installPrompt = null;
    refreshHome();
  });

  document.addEventListener('visibilitychange', applyWake);
  addEventListener('hashchange', () => {
    $$('dialog[open]').forEach((d) => d.close());
    show();
  });

  applySize();
  show();
  applyWake();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
