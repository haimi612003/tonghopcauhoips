(() => {
  'use strict';

  // ---------- Các bộ câu hỏi ----------
  // Mỗi bộ có dữ liệu, tiến độ và đáp án đã sửa riêng.
  const BANKS = {
    sang: {
      label: 'A',
      hash: 'a',
      dir: 'data/sang',
      prefix: 'tqps.',
      sets: [['S1', 'Bộ S1'], ['S2', 'Bộ S2']],
    },
    xuan: {
      label: 'B',
      hash: 'b',
      dir: 'data/xuan',
      prefix: 'tqps.xuan.',
      sets: [['keep', 'Giữ nguyên'], ['edited', 'Đã chỉnh sửa']],
    },
  };
  const BANK_KEYS = Object.keys(BANKS);
  const TOKEN_KEY = 'tqps.ghtoken.v1';
  const LAST_BANK_KEY = 'tqps.bank';
  // Repo chứa các file fixes.json dùng chung cho mọi thiết bị.
  const GH = { repo: 'haimi612003/tonghopcauhoips', branch: 'main' };
  let bank = 'sang';
  let LS = {};
  const lsKeys = (b) => {
    const pre = BANKS[b].prefix;
    return { progress: pre + 'progress.v1', session: pre + 'session.v1', settings: pre + 'settings.v1', fixes: pre + 'fixes.v1', token: TOKEN_KEY };
  };
  const bankCache = {};
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bộ nhớ đầy hoặc bị chặn */ } };

  const DEFAULT_SETTINGS = { mode: 'practice', pool: 'all', set: 'all', from: '', to: '', count: '', minutes: 60, shuffleQ: true, shuffleO: false };

  let Q = [];
  const byId = new Map();
  let progress = { stats: {}, marks: [] };
  let marks = new Set();
  let settings = { ...DEFAULT_SETTINGS };
  let session = null;
  let view = 'home';
  let reviewFilter = 'all';
  let browseState = { q: '', set: 'all', filter: 'all', limit: 30 };
  let gridOpen = false;
  let timerId = null;
  // Đáp án đã sửa, dạng { [id]: { ans: số thứ tự 1-5, note } }.
  // repoFixes: đã lưu trong data/fixes.json của repo; localFixes: sửa trên trình duyệt này.
  let repoFixes = {};
  let localFixes = {};

  const app = document.getElementById('app');
  const LETTERS = 'ABCDE';

  const saveProgress = () => { progress.marks = [...marks]; save(LS.progress, progress); };
  const saveSession = () => save(LS.session, session);
  const saveSettings = () => save(LS.settings, settings);

  // ---------- Tiện ích ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmtTime = (ms) => {
    const t = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };
  // Phương án kiểu "Tất cả các ý trên" luôn được giữ ở cuối khi xáo trộn.
  const PINNED = /^(tất cả|cả (hai|ba|2|3)\b)|\btrên\.?$|đều (đúng|sai)\.?$/i;

  function optionOrder(q, doShuffle) {
    const idx = q.opts.map((_, i) => i);
    if (!doShuffle) return idx;
    const pinned = idx.filter((i) => PINNED.test(q.opts[i].trim()));
    const free = idx.filter((i) => !pinned.includes(i));
    return shuffle(free).concat(pinned);
  }

  const stat = (id) => progress.stats[id];
  const refChip = (q) => (q.ref ? `<span class="chip">${esc(q.ref)}</span>` : '');
  const linkify = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

  // Phần giải thích (kết luận rà soát, nguồn tra cứu) nếu bộ câu hỏi có.
  function explainHtml(q) {
    const rows = [];
    if (q.change) rows.push(['Chỉnh sửa', esc(q.change)]);
    if (q.review) rows.push(['Rà soát', esc(q.review)]);
    if (q.source) rows.push(['Nguồn', linkify(q.source)]);
    if (q.topic || q.group) rows.push(['Bài', esc([q.topic, q.group].filter(Boolean).join(' · '))]);
    if (!rows.length) return '';
    return `<div class="explain">${rows.map(([k, v]) => `<div><b>${k}:</b> <span>${v}</span></div>`).join('')}</div>`;
  }

  function record(id, chosen) {
    const correct = chosen === byId.get(id).ans;
    const s = progress.stats[id] || { c: 0, w: 0 };
    correct ? s.c++ : s.w++;
    s.last = correct;
    s.a = chosen;
    s.t = Date.now();
    progress.stats[id] = s;
  }

  // ---------- Sửa đáp án ----------
  const fixOf = (id) => localFixes[id] || repoFixes[id] || null;
  const isFixed = (q) => q.ans !== q.orig;

  function applyFixes() {
    Q.forEach((q) => {
      const f = fixOf(q.id);
      const a = f ? Number(f.ans) - 1 : q.orig;
      q.ans = Number.isInteger(a) && a >= 0 && a < q.opts.length ? a : q.orig;
      q.note = f && f.note ? f.note : '';
    });
  }

  // Khi đáp án đổi, chấm lại lần trả lời gần nhất của câu đó.
  function regrade(id) {
    const s = progress.stats[id];
    const q = byId.get(id);
    if (!s || s.a === undefined || s.a === null) return;
    const now = s.a === q.ans;
    if (now === s.last) return;
    if (now) { s.c++; s.w = Math.max(0, s.w - 1); } else { s.w++; s.c = Math.max(0, s.c - 1); }
    s.last = now;
  }

  function setFix(id, ansIdx, note) {
    const q = byId.get(id);
    const repo = repoFixes[id];
    const repoAns = repo ? Number(repo.ans) - 1 : q.orig;
    const repoNote = repo && repo.note ? repo.note : '';
    if (ansIdx === repoAns && note === repoNote) delete localFixes[id];
    else localFixes[id] = { ans: ansIdx + 1, note, t: Date.now() };
    save(LS.fixes, localFixes);
    applyFixes();
    regrade(id);
    saveProgress();
  }

  // Các câu sửa trên máy này nhưng chưa lưu lên repo.
  function unsyncedIds() {
    return Object.keys(localFixes).filter((id) => {
      const q = byId.get(Number(id));
      if (!q) return false;
      const l = localFixes[id], r = repoFixes[id];
      const rAns = r ? Number(r.ans) : q.orig + 1;
      return Number(l.ans) !== rAns || (l.note || '') !== ((r && r.note) || '');
    }).map(Number);
  }

  function toggleMark(id) {
    marks.has(id) ? marks.delete(id) : marks.add(id);
    saveProgress();
  }

  // ---------- Tạo bài ----------
  function buildPool(s) {
    let list = Q;
    if (s.set !== 'all') list = list.filter((q) => q.src === s.set);
    const from = parseInt(s.from, 10), to = parseInt(s.to, 10);
    if (from) list = list.filter((q) => q.id >= from);
    if (to) list = list.filter((q) => q.id <= to);
    if (s.pool === 'new') list = list.filter((q) => !stat(q.id));
    if (s.pool === 'wrong') list = list.filter((q) => stat(q.id) && stat(q.id).last === false);
    if (s.pool === 'marked') list = list.filter((q) => marks.has(q.id));
    return list;
  }

  function sessionSize(s) {
    const pool = buildPool(s).length;
    const n = parseInt(s.count, 10);
    return n > 0 ? Math.min(n, pool) : pool;
  }

  function startSession(ids, mode, opts = {}) {
    const shuffleO = opts.shuffleO ?? settings.shuffleO;
    const minutes = opts.minutes ?? settings.minutes;
    session = {
      mode,
      ids,
      orders: ids.map((id) => optionOrder(byId.get(id), shuffleO)),
      answers: ids.map(() => null),
      idx: 0,
      started: Date.now(),
      duration: mode === 'exam' ? Math.max(1, Number(minutes) || 60) * 60000 : 0,
      submitted: false,
      ended: null,
    };
    saveSession();
    gridOpen = false;
    go('quiz');
  }

  function startFromSettings() {
    let pool = buildPool(settings);
    if (!pool.length) return;
    if (settings.shuffleQ) pool = shuffle(pool);
    const n = sessionSize(settings);
    startSession(pool.slice(0, n).map((q) => q.id), settings.mode);
  }

  function finishSession() {
    if (!session || session.submitted) return;
    if (session.mode === 'exam') {
      session.ids.forEach((id, i) => {
        const a = session.answers[i];
        if (a !== null) record(id, a);
      });
      saveProgress();
    }
    session.submitted = true;
    session.ended = Date.now();
    saveSession();
    reviewFilter = 'all';
    go('result');
  }

  function sessionScore(s) {
    let correct = 0, wrong = 0, blank = 0;
    s.ids.forEach((id, i) => {
      const a = s.answers[i];
      if (a === null) blank++;
      else if (a === byId.get(id).ans) correct++;
      else wrong++;
    });
    return { correct, wrong, blank, total: s.ids.length };
  }

  // ---------- Điều hướng ----------
  function go(v) {
    view = v;
    clearInterval(timerId);
    timerId = null;
    render();
    window.scrollTo({ top: 0 });
  }

  function updateNav() {
    document.querySelectorAll('.banktabs a').forEach((a) => a.classList.toggle('active', a.dataset.bank === bank));
    const navKey = view === 'browse' || view === 'fixes' ? view : 'home';
    document.querySelectorAll('.topnav a').forEach((a) => a.classList.toggle('active', a.dataset.act === navKey));
  }

  function render() {
    updateNav();
    if (!Q.length) { app.innerHTML = '<p class="loading">Đang tải câu hỏi…</p>'; return; }
    if (view === 'quiz' && session && !session.submitted) return renderQuiz();
    if (view === 'result' && session && session.submitted) return renderResult();
    if (view === 'review' && session && session.submitted) return renderReview();
    if (view === 'browse') return renderBrowse();
    if (view === 'fixes') return renderFixes();
    view = 'home';
    renderHome();
  }

  // ---------- Trang chủ ----------
  function seg(key, options, current) {
    return `<div class="seg" role="group">${options.map(([val, label, sub]) =>
      `<button type="button" class="${String(current) === String(val) ? 'on' : ''}" data-set="${key}" data-val="${val}">
        <span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
  }

  function renderHome() {
    const total = Q.length;
    const done = Q.filter((q) => stat(q.id)).length;
    const right = Q.filter((q) => stat(q.id) && stat(q.id).last).length;
    const wrong = done - right;
    const pct = done ? Math.round((right / done) * 100) : 0;
    const resumable = session && !session.submitted;
    const s = settings;
    const B = BANKS[bank];
    const setCount = (v) => Q.filter((q) => q.src === v).length;
    const unseen = total - done;

    app.innerHTML = `
      <section class="hero">
        <div class="eyebrow">Bộ câu hỏi ${esc(B.label)}</div>
        <h1>Ôn tập trắc nghiệm Sản phụ khoa</h1>
        <p>${total} câu hỏi. Tiến độ được lưu tự động trên trình duyệt này.</p>
      </section>

      <section class="stats">
        <div class="stat">
          <div class="stat-label">Đã làm</div>
          <div class="stat-value">${done}<span>/${total}</span></div>
          <div class="bar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
        </div>
        <div class="stat">
          <div class="stat-label">Đúng ở lần gần nhất</div>
          <div class="stat-value">${pct}<span>%</span></div>
          <div class="stat-sub">${right} đúng · ${wrong} sai</div>
        </div>
        <button class="stat stat-btn ${wrong ? '' : 'is-empty'}" data-act="quick" data-pool="wrong" ${wrong ? '' : 'disabled'}>
          <div class="stat-label">Câu sai cần ôn</div>
          <div class="stat-value tone-bad">${wrong}</div>
          <div class="stat-sub">${wrong ? 'Bấm để ôn ngay →' : 'Chưa có câu sai'}</div>
        </button>
        <button class="stat stat-btn ${marks.size ? '' : 'is-empty'}" data-act="quick" data-pool="marked" ${marks.size ? '' : 'disabled'}>
          <div class="stat-label">Đã đánh dấu</div>
          <div class="stat-value tone-mark">${marks.size}</div>
          <div class="stat-sub">${marks.size ? 'Bấm để ôn ngay →' : 'Bấm ☆ trong câu hỏi để đánh dấu'}</div>
        </button>
      </section>

      ${resumable ? (() => {
        const answered = session.answers.filter((a) => a !== null).length;
        return `<section class="resume">
          <div>
            <strong>Bạn đang làm dở một bài ${session.mode === 'exam' ? 'thi thử' : 'luyện tập'}</strong>
            <span>Đã trả lời ${answered}/${session.ids.length} câu</span>
          </div>
          <div class="resume-actions">
            <button class="btn ghost" data-act="discard">Bỏ bài này</button>
            <button class="btn primary" data-act="resume">Làm tiếp</button>
          </div>
        </section>`;
      })() : ''}

      <section class="panel">
        <h2>Tạo bài mới</h2>
        <div class="field">
          <label>Chế độ</label>
          ${seg('mode', [['practice', 'Luyện tập', 'Biết đáp án ngay sau mỗi câu'], ['exam', 'Thi thử', 'Có giờ, chấm điểm khi nộp bài']], s.mode)}
        </div>
        <div class="field">
          <label>Lấy câu hỏi từ</label>
          ${seg('pool', [['all', 'Tất cả'], ['new', `Chưa làm (${unseen})`], ['wrong', `Câu sai (${wrong})`], ['marked', `Đánh dấu (${marks.size})`]], s.pool)}
        </div>
        <div class="field">
          <label>Nhóm câu</label>
          ${seg('set', [['all', `Tất cả (${total})`], ...B.sets.map(([v, l]) => [v, `${l} (${setCount(v)})`])], s.set)}
        </div>
        <div class="row">
          <div class="field">
            <label for="f-from">Từ câu số</label>
            <input id="f-from" type="number" inputmode="numeric" min="1" max="${total}" placeholder="1" value="${esc(s.from)}" data-input="from">
          </div>
          <div class="field">
            <label for="f-to">Đến câu số</label>
            <input id="f-to" type="number" inputmode="numeric" min="1" max="${total}" placeholder="${total}" value="${esc(s.to)}" data-input="to">
          </div>
          <div class="field">
            <label for="f-count">Số câu trong bài</label>
            <input id="f-count" type="number" inputmode="numeric" min="1" placeholder="Tất cả" value="${esc(s.count)}" data-input="count">
          </div>
          ${s.mode === 'exam' ? `<div class="field">
            <label for="f-min">Thời gian (phút)</label>
            <input id="f-min" type="number" inputmode="numeric" min="1" value="${esc(s.minutes)}" data-input="minutes">
          </div>` : ''}
        </div>
        <div class="checks">
          <label class="check"><input type="checkbox" data-check="shuffleQ" ${s.shuffleQ ? 'checked' : ''}><span>Xáo trộn thứ tự câu hỏi</span></label>
          <label class="check"><input type="checkbox" data-check="shuffleO" ${s.shuffleO ? 'checked' : ''}><span>Xáo trộn thứ tự phương án</span></label>
        </div>
        <div class="panel-foot">
          <span id="size-note" class="muted"></span>
          <button class="btn primary lg" id="start-btn" data-act="start">Bắt đầu</button>
        </div>
      </section>

      <section class="foot-links">
        <span class="foot-left">
          <a href="#" data-act="browse">Tra cứu toàn bộ câu hỏi và đáp án</a>
          <a href="#" data-act="fixes">Đáp án đã sửa (${Q.filter(isFixed).length})</a>
        </span>
        <button class="linkish danger" data-act="reset">Xoá toàn bộ tiến độ</button>
      </section>`;
    updateSizeNote();
  }

  function updateSizeNote() {
    const note = document.getElementById('size-note');
    const btn = document.getElementById('start-btn');
    if (!note) return;
    const n = sessionSize(settings);
    note.textContent = n ? `Bài gồm ${n} câu` : 'Không có câu nào phù hợp với lựa chọn này';
    btn.disabled = !n;
  }

  // ---------- Làm bài ----------
  function renderQuiz() {
    const s = session;
    const i = s.idx;
    const id = s.ids[i];
    const q = byId.get(id);
    const order = s.orders[i];
    const chosen = s.answers[i];
    const isPractice = s.mode === 'practice';
    const revealed = isPractice && chosen !== null;
    const sc = sessionScore(s);
    const answered = sc.total - sc.blank;
    const last = i === s.ids.length - 1;

    const optsHtml = order.map((oi, k) => {
      let cls = 'opt';
      if (revealed) {
        if (oi === q.ans) cls += ' correct';
        else if (oi === chosen) cls += ' wrong';
        else cls += ' dim';
      } else if (oi === chosen) cls += ' sel';
      return `<button class="${cls}" data-opt="${oi}" ${revealed ? 'disabled' : ''}>
        <span class="key">${LETTERS[k]}</span><span class="opt-text">${esc(q.opts[oi])}</span></button>`;
    }).join('');

    let feedback = '';
    if (revealed) {
      const ok = chosen === q.ans;
      const letter = LETTERS[order.indexOf(q.ans)];
      const fixedNote = isFixed(q)
        ? `<div class="fixnote">Đáp án đã được sửa (đề gốc ghi <b>${LETTERS[order.indexOf(q.orig)]}</b>)${q.note ? `: ${esc(q.note)}` : ''}</div>`
        : '';
      feedback = `<div class="feedback ${ok ? 'ok' : 'bad'}" role="status">
        <div>${ok ? '<strong>Chính xác!</strong>' : `<strong>Chưa đúng.</strong> Đáp án đúng là <b>${letter}</b>.`}</div>
        <button class="editlink" data-act="edit" data-id="${id}" data-order="${order.join(',')}">✎ Sửa đáp án</button>
      </div>${fixedNote}${explainHtml(q)}`;
    }

    const grid = s.ids.map((qid, k) => {
      const a = s.answers[k];
      let st = '';
      if (a !== null) st = isPractice ? (a === byId.get(qid).ans ? 'g-ok' : 'g-bad') : 'g-done';
      return `<button class="g ${st} ${k === i ? 'g-cur' : ''} ${marks.has(qid) ? 'g-mark' : ''}" data-goto="${k}">${k + 1}</button>`;
    }).join('');

    app.innerHTML = `
      <div class="quiz">
        <div class="qbar">
          <button class="btn ghost sm" data-act="exit" aria-label="Thoát">←<span class="lbl">&nbsp;Thoát</span></button>
          <div class="qprog">
            <div class="qprog-top"><span>Câu <b>${i + 1}</b>/${s.ids.length}</span>
              ${isPractice ? `<span class="score"><span class="tone-ok">✓ ${sc.correct}</span> <span class="tone-bad">✗ ${sc.wrong}</span></span>` : `<span class="muted">Đã làm ${answered}/${s.ids.length}</span>`}
            </div>
            <div class="bar"><i style="width:${(answered / s.ids.length) * 100}%"></i></div>
          </div>
          ${s.mode === 'exam' ? `<div class="timer" id="timer">--:--</div>` : ''}
          <button class="btn ghost sm grid-toggle" data-act="grid" aria-label="Danh sách câu">☰<span class="lbl">&nbsp;Danh sách</span></button>
        </div>

        <div class="quiz-body">
          <article class="qcard">
            <div class="qmeta">
              <span class="chip">Câu số ${q.id}</span>
              ${refChip(q)}
              ${q.level ? `<span class="chip">${esc(q.level)}</span>` : ''}
              ${isFixed(q) ? '<span class="chip chip-fix">Đã sửa đáp án</span>' : ''}
              <button class="mark ${marks.has(id) ? 'on' : ''}" data-act="mark" data-id="${id}">${marks.has(id) ? '★ Đã đánh dấu' : '☆ Đánh dấu'}</button>
            </div>
            <h2 class="qtext">${esc(q.q)}</h2>
            <div class="opts">${optsHtml}</div>
            ${feedback}
            <div class="qnav">
              <button class="btn" data-act="prev" ${i === 0 ? 'disabled' : ''}>← Câu trước</button>
              ${last
                ? `<button class="btn primary" data-act="finish">${isPractice ? 'Xem kết quả' : 'Nộp bài'}</button>`
                : `<button class="btn ${revealed || (!isPractice && chosen !== null) ? 'primary' : ''}" data-act="next">Câu tiếp →</button>`}
            </div>
            <p class="hint">Phím tắt: A–E hoặc 1–5 để chọn · ← → để chuyển câu</p>
          </article>

          <aside class="gridpanel ${gridOpen ? 'open' : ''}">
            <div class="gridpanel-head">
              <strong>Danh sách câu</strong>
              <button class="btn ghost sm only-mobile" data-act="grid">Đóng</button>
            </div>
            <div class="grid">${grid}</div>
            <div class="legend">
              ${isPractice
                ? '<span><i class="g-ok"></i>Đúng</span><span><i class="g-bad"></i>Sai</span>'
                : '<span><i class="g-done"></i>Đã trả lời</span>'}
              <span><i class="g-markdot"></i>Đánh dấu</span>
            </div>
            <button class="btn ${isPractice ? '' : 'primary'} block" data-act="finish">${isPractice ? 'Kết thúc và xem kết quả' : 'Nộp bài'}</button>
          </aside>
        </div>
      </div>`;

    if (s.mode === 'exam') startTimer();
  }

  function startTimer() {
    const el = () => document.getElementById('timer');
    const tick = () => {
      if (!session || session.submitted) return clearInterval(timerId);
      const left = session.started + session.duration - Date.now();
      const t = el();
      if (t) { t.textContent = fmtTime(left); t.classList.toggle('low', left < 5 * 60000); }
      if (left <= 0) {
        clearInterval(timerId);
        alert('Hết giờ! Bài thi đã được nộp tự động.');
        finishSession();
      }
    };
    clearInterval(timerId);
    tick();
    timerId = setInterval(tick, 1000);
  }

  function choose(oi) {
    const s = session;
    const i = s.idx;
    if (s.mode === 'practice') {
      if (s.answers[i] !== null) return;
      s.answers[i] = oi;
      record(s.ids[i], oi);
      saveProgress();
    } else {
      s.answers[i] = s.answers[i] === oi ? null : oi;
    }
    saveSession();
    renderQuiz();
  }

  function move(delta) {
    const n = session.idx + delta;
    if (n < 0 || n >= session.ids.length) return;
    session.idx = n;
    saveSession();
    renderQuiz();
    window.scrollTo({ top: 0 });
  }

  function confirmFinish() {
    const sc = sessionScore(session);
    if (session.mode === 'exam') {
      const msg = sc.blank ? `Bạn còn ${sc.blank} câu chưa trả lời. Vẫn nộp bài?` : 'Nộp bài và xem kết quả?';
      if (!confirm(msg)) return;
    } else if (sc.blank && !confirm(`Còn ${sc.blank} câu chưa làm. Kết thúc và xem kết quả?`)) {
      return;
    }
    finishSession();
  }

  // ---------- Kết quả ----------
  function renderResult() {
    const s = session;
    const sc = sessionScore(s);
    const pct = sc.total ? Math.round((sc.correct / sc.total) * 100) : 0;
    const score10 = sc.total ? ((sc.correct / sc.total) * 10).toFixed(1).replace('.', ',') : '0';
    const used = (s.ended || Date.now()) - s.started;
    const tone = pct >= 80 ? 'ok' : pct >= 50 ? 'mid' : 'bad';
    const retry = sc.wrong + sc.blank;
    app.innerHTML = `
      <section class="result">
        <div class="result-ring tone-${tone}" style="--p:${pct}">
          <div><b>${pct}%</b><span>${score10} điểm</span></div>
        </div>
        <h1>${pct >= 80 ? 'Rất tốt!' : pct >= 50 ? 'Khá ổn, cố thêm chút nữa!' : 'Cần ôn thêm'}</h1>
        <p class="muted">${s.mode === 'exam' ? 'Thi thử' : 'Luyện tập'} · ${sc.total} câu · thời gian ${fmtTime(used)}</p>
        <div class="result-stats">
          <div><b class="tone-ok">${sc.correct}</b><span>Đúng</span></div>
          <div><b class="tone-bad">${sc.wrong}</b><span>Sai</span></div>
          <div><b>${sc.blank}</b><span>Bỏ trống</span></div>
        </div>
        <div class="result-actions">
          <button class="btn" data-act="review">Xem lại bài làm</button>
          ${retry ? `<button class="btn" data-act="retry">Làm lại ${retry} câu sai/bỏ trống</button>` : ''}
          <button class="btn primary" data-act="home">Về trang chủ</button>
        </div>
      </section>`;
  }

  function reviewItem(q, chosen, order, opts = {}) {
    const ord = order || q.opts.map((_, i) => i);
    const status = chosen === undefined ? '' : chosen === null ? 'blank' : chosen === q.ans ? 'ok' : 'bad';
    const tag = { ok: '<span class="tag ok">Đúng</span>', bad: '<span class="tag bad">Sai</span>', blank: '<span class="tag">Bỏ trống</span>' }[status] || '';
    const st = stat(q.id);
    const hist = opts.history && st ? `<span class="tag ${st.last ? 'ok' : 'bad'}">Lần gần nhất: ${st.last ? 'đúng' : 'sai'} · ${st.c}✓ ${st.w}✗</span>` : '';
    return `<article class="ritem ${status}">
      <div class="qmeta">
        ${opts.num ? `<span class="chip">${opts.num}</span>` : ''}
        <span class="chip">Câu số ${q.id}</span>
        ${refChip(q)}
        ${tag}${hist}
        ${isFixed(q) ? '<span class="chip chip-fix">Đã sửa đáp án</span>' : ''}
        ${opts.unsynced ? '<span class="tag warn">Chưa lưu lên GitHub</span>' : ''}
        <button class="editbtn" data-act="edit" data-id="${q.id}" data-order="${ord.join(',')}">✎ Sửa đáp án</button>
        <button class="mark ${marks.has(q.id) ? 'on' : ''}" data-act="mark" data-id="${q.id}">${marks.has(q.id) ? '★' : '☆'}</button>
      </div>
      <h3 class="qtext">${esc(q.q)}</h3>
      ${isFixed(q) ? `<p class="fixnote">Đề gốc ghi đáp án <b>${LETTERS[ord.indexOf(q.orig)]}</b>${q.note ? ` · ${esc(q.note)}` : ''}</p>` : ''}
      <ul class="ropts">${ord.map((oi, k) => {
        const cls = oi === q.ans ? 'correct' : oi === chosen ? 'wrong' : '';
        return `<li class="${cls}"><span class="key">${LETTERS[k]}</span><span>${esc(q.opts[oi])}</span>${oi === chosen ? '<em>Bạn chọn</em>' : ''}</li>`;
      }).join('')}</ul>
      ${explainHtml(q)}
    </article>`;
  }

  function renderReview() {
    const s = session;
    const sc = sessionScore(s);
    const items = s.ids.map((id, i) => ({ q: byId.get(id), a: s.answers[i], o: s.orders[i], n: i + 1 }))
      .filter(({ q, a }) => reviewFilter === 'all'
        || (reviewFilter === 'bad' && a !== null && a !== q.ans)
        || (reviewFilter === 'blank' && a === null)
        || (reviewFilter === 'ok' && a === q.ans));
    app.innerHTML = `
      <div class="pagehead">
        <button class="btn ghost sm" data-act="result">← Kết quả</button>
        <h1>Xem lại bài làm</h1>
      </div>
      <div class="seg compact">
        ${[['all', `Tất cả (${sc.total})`], ['bad', `Sai (${sc.wrong})`], ['blank', `Bỏ trống (${sc.blank})`], ['ok', `Đúng (${sc.correct})`]]
          .map(([v, l]) => `<button class="${reviewFilter === v ? 'on' : ''}" data-rfilter="${v}">${l}</button>`).join('')}
      </div>
      <div class="rlist">${items.length ? items.map((x) => reviewItem(x.q, x.a, x.o, { num: `#${x.n}` })).join('') : '<p class="empty">Không có câu nào.</p>'}</div>`;
  }

  // ---------- Tra cứu ----------
  function renderBrowse() {
    const b = browseState;
    app.innerHTML = `
      <div class="pagehead"><h1>Tra cứu câu hỏi</h1></div>
      <div class="panel browse-tools">
        <input type="search" id="b-q" placeholder="Tìm theo nội dung câu hỏi, phương án hoặc số câu…" value="${esc(b.q)}" autocomplete="off">
        <div class="browse-filters">
          ${seg('b-set', [['all', 'Tất cả'], ...BANKS[bank].sets], b.set)}
          ${seg('b-filter', [['all', 'Tất cả'], ['new', 'Chưa làm'], ['wrong', 'Câu sai'], ['marked', 'Đánh dấu']], b.filter)}
        </div>
      </div>
      <div id="b-results"></div>`;
    renderBrowseResults();
  }

  function renderBrowseResults() {
    const b = browseState;
    const box = document.getElementById('b-results');
    if (!box) return;
    const terms = fold(b.q.trim()).split(/\s+/).filter(Boolean);
    let list = Q;
    if (b.set !== 'all') list = list.filter((q) => q.src === b.set);
    if (b.filter === 'new') list = list.filter((q) => !stat(q.id));
    if (b.filter === 'wrong') list = list.filter((q) => stat(q.id) && stat(q.id).last === false);
    if (b.filter === 'marked') list = list.filter((q) => marks.has(q.id));
    if (terms.length) {
      list = list.filter((q) => {
        if (terms.length === 1 && /^\d+$/.test(terms[0]) && String(q.id) === terms[0]) return true;
        q._f = q._f || fold([q.q, ...q.opts, q.ref, q.topic, q.group, q.review, q.source].filter(Boolean).join(' '));
        return terms.every((t) => q._f.includes(t));
      });
    }
    const shown = list.slice(0, b.limit);
    box.innerHTML = `
      <p class="muted count">${list.length} câu</p>
      <div class="rlist">${shown.map((q) => reviewItem(q, undefined, null, { history: true })).join('') || '<p class="empty">Không tìm thấy câu nào.</p>'}</div>
      ${list.length > b.limit ? `<div class="more"><button class="btn" data-act="more">Xem thêm (${list.length - b.limit} câu)</button></div>` : ''}`;
  }

  // ---------- Hộp thoại sửa đáp án ----------
  function openEditor(id, order) {
    const q = byId.get(id);
    if (!q) return;
    const ord = order && order.length === q.opts.length ? order : q.opts.map((_, i) => i);
    document.getElementById('editor')?.remove();
    const dlg = document.createElement('dialog');
    dlg.id = 'editor';
    dlg.className = 'editor';
    dlg.innerHTML = `
      <form method="dialog">
        <div class="editor-head">
          <h2>Sửa đáp án đúng</h2>
          <span class="muted">Bộ ${esc(BANKS[bank].label)} · Câu số ${q.id}${q.ref ? ` · ${esc(q.ref)}` : ''}</span>
        </div>
        <p class="editor-q">${esc(q.q)}</p>
        <div class="eopts">${ord.map((oi, k) => `
          <label class="eopt">
            <input type="radio" name="ans" value="${oi}" ${oi === q.ans ? 'checked' : ''}>
            <span class="key">${LETTERS[k]}</span>
            <span class="eopt-text">${esc(q.opts[oi])}</span>
            ${oi === q.orig ? '<em>đề gốc</em>' : ''}
          </label>`).join('')}
        </div>
        <label class="field">
          <span class="flabel">Ghi chú (không bắt buộc)</span>
          <textarea name="note" rows="2" maxlength="500" placeholder="Ví dụ: theo Hướng dẫn quốc gia 2016, trang 45">${esc(q.note)}</textarea>
        </label>
        <p class="muted small">Thay đổi được lưu ngay trên trình duyệt này. Muốn mọi thiết bị đều thấy, vào mục <b>Đã sửa</b> và bấm lưu lên GitHub.</p>
        <div class="editor-actions">
          ${isFixed(q) ? '<button type="button" class="btn ghost" data-ed="restore">Khôi phục đáp án gốc</button>' : '<span></span>'}
          <div>
            <button type="button" class="btn" data-ed="cancel">Huỷ</button>
            <button type="submit" class="btn primary" data-ed="save">Lưu</button>
          </div>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    const done = () => { close(); refreshAfterFix(); };
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ed]');
      if (e.target === dlg) return close();
      if (!b || b.dataset.ed === 'save') return;
      e.preventDefault();
      if (b.dataset.ed === 'cancel') return close();
      if (b.dataset.ed === 'restore') { setFix(id, q.orig, ''); return done(); }
    });
    dlg.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const picked = dlg.querySelector('input[name=ans]:checked');
      if (!picked) return;
      setFix(id, Number(picked.value), dlg.querySelector('textarea').value.trim());
      done();
    });
    dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove(), 0));
    dlg.showModal();
  }

  function refreshAfterFix() {
    if (view === 'quiz') return renderQuiz();
    if (view === 'review') return renderReview();
    if (view === 'browse') return renderBrowseResults();
    if (view === 'fixes') return renderFixes();
    render();
  }

  // ---------- Trang "Đã sửa" ----------
  function renderFixes(msg = '', msgTone = '') {
    const pending = unsyncedIds();
    const list = Q.filter((q) => isFixed(q) || pending.includes(q.id));
    const token = localStorage.getItem(LS.token);
    app.innerHTML = `
      <div class="pagehead"><h1>Đáp án đã sửa</h1></div>
      <section class="panel sync">
        <h2>Lưu lên GitHub · bộ ${esc(BANKS[bank].label)}</h2>
        <p>${pending.length
          ? `Có <b>${pending.length}</b> câu bạn đã sửa trên trình duyệt này nhưng <b>chưa lưu lên GitHub</b>. Khi lưu, mọi thiết bị mở website đều thấy đáp án mới (sau khoảng 1–10 phút).`
          : 'Mọi đáp án đã sửa đều đã được lưu lên GitHub.'}</p>
        ${token ? `
          <div class="sync-row">
            <button class="btn primary" data-act="sync" ${pending.length ? '' : 'disabled'}>Lưu ${pending.length || ''} thay đổi lên GitHub</button>
            <button class="btn ghost sm" data-act="clear-token">Xoá token</button>
          </div>` : `
          <details class="token-help" open>
            <summary>Cần nhập token GitHub một lần trên mỗi thiết bị</summary>
            <ol>
              <li>Mở <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">trang tạo token của GitHub</a>.</li>
              <li><b>Repository access</b>: chọn <i>Only select repositories</i> → <code>${GH.repo.split('/')[1]}</code>.</li>
              <li><b>Permissions</b> → <b>Contents</b>: <i>Read and write</i>. Bấm <i>Generate token</i> rồi dán vào ô dưới.</li>
            </ol>
            <p class="muted small">Token chỉ lưu trên trình duyệt này và chỉ được gửi tới api.github.com.</p>
          </details>
          <div class="sync-row">
            <input type="password" id="gh-token" placeholder="github_pat_…" autocomplete="off">
            <button class="btn primary" data-act="save-token">Lưu token</button>
          </div>`}
        <p id="sync-msg" class="sync-msg ${msgTone}">${msg}</p>
        <button class="linkish" data-act="download-fixes">Tải file fixes.json về máy</button>
      </section>
      <p class="muted count">${list.length} câu đã sửa đáp án. Bấm “Sửa đáp án” trong lúc luyện tập, xem lại bài hoặc tra cứu để thêm.</p>
      <div class="rlist">${list.map((q) => reviewItem(q, undefined, null, { unsynced: pending.includes(q.id) })).join('') || '<p class="empty">Chưa sửa câu nào.</p>'}</div>`;
  }

  function mergedFixes(base) {
    const out = { ...base };
    unsyncedIds().forEach((id) => {
      const l = localFixes[id];
      const q = byId.get(id);
      if (Number(l.ans) === q.orig + 1 && !l.note) delete out[id];
      else out[id] = { ans: Number(l.ans), orig: q.orig + 1, ...(l.note ? { note: l.note } : {}) };
    });
    const sorted = {};
    Object.keys(out).sort((a, b) => a - b).forEach((k) => { sorted[k] = out[k]; });
    return sorted;
  }

  const b64encode = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const b64decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  async function syncToGitHub(btn) {
    const token = localStorage.getItem(LS.token);
    const ids = unsyncedIds();
    if (!token || !ids.length) return;
    btn.disabled = true;
    btn.textContent = 'Đang lưu…';
    const api = `https://api.github.com/repos/${GH.repo}/contents/${BANKS[bank].dir}/fixes.json`;
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    try {
      let sha, remote = {};
      const r = await fetch(`${api}?ref=${GH.branch}`, { headers, cache: 'no-store' });
      if (r.ok) { const j = await r.json(); sha = j.sha; remote = JSON.parse(b64decode(j.content) || '{}'); }
      else if (r.status !== 404) throw r;
      const merged = mergedFixes(remote);
      const body = {
        message: `[Bộ ${BANKS[bank].label}] Sửa đáp án câu ${ids.sort((a, b) => a - b).join(', ')}`,
        content: b64encode(JSON.stringify(merged, null, 2) + '\n'),
        branch: GH.branch,
        ...(sha ? { sha } : {}),
      };
      const w = await fetch(api, { method: 'PUT', headers, body: JSON.stringify(body) });
      if (!w.ok) throw w;
      repoFixes = merged;
      applyFixes();
      renderFixes(`Đã lưu ${ids.length} thay đổi lên GitHub. Các thiết bị khác sẽ thấy sau khoảng 1–10 phút.`, 'ok');
    } catch (err) {
      const st = err && err.status;
      const why = st === 401 ? 'Token không hợp lệ hoặc đã hết hạn.'
        : st === 403 || st === 404 ? 'Token không có quyền ghi vào repo (cần quyền Contents: Read and write cho đúng repo).'
        : st === 409 || st === 422 ? 'File trên GitHub vừa thay đổi. Hãy bấm lưu lại lần nữa.'
        : 'Không kết nối được tới GitHub. Kiểm tra mạng rồi thử lại.';
      renderFixes(`Chưa lưu được: ${why}`, 'bad');
    }
  }

  function downloadFixes() {
    const blob = new Blob([JSON.stringify(mergedFixes(repoFixes), null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fixes.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- Sự kiện ----------
  app.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;

    if (t.dataset.set) {
      const key = t.dataset.set, val = t.dataset.val;
      if (key === 'b-set' || key === 'b-filter') {
        browseState[key === 'b-set' ? 'set' : 'filter'] = val;
        browseState.limit = 30;
        t.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === t));
        return renderBrowseResults();
      }
      settings[key] = val;
      if (key === 'mode' && val === 'exam' && !settings.count) settings.count = '50';
      saveSettings();
      return renderHome();
    }
    if (t.dataset.opt !== undefined) return choose(Number(t.dataset.opt));
    if (t.dataset.goto !== undefined) {
      session.idx = Number(t.dataset.goto);
      gridOpen = false;
      saveSession();
      renderQuiz();
      return window.scrollTo({ top: 0 });
    }
    if (t.dataset.rfilter) { reviewFilter = t.dataset.rfilter; return renderReview(); }

    const act = t.dataset.act;
    if (!act) return;
    e.preventDefault();
    handleAct(act, t);
  });

  document.querySelector('.topbar').addEventListener('click', (e) => {
    const bt = e.target.closest('[data-bank]');
    if (bt) {
      e.preventDefault();
      if (bt.dataset.bank !== bank) location.hash = BANKS[bt.dataset.bank].hash;
      else go('home');
      return;
    }
    const t = e.target.closest('[data-act]');
    if (!t) return;
    e.preventDefault();
    handleAct(t.dataset.act, t);
  });

  function handleAct(act, t) {
    switch (act) {
      case 'home': return go('home');
      case 'browse': return go('browse');
      case 'start': return startFromSettings();
      case 'quick': {
        const pool = buildPool({ ...DEFAULT_SETTINGS, pool: t.dataset.pool });
        if (pool.length) startSession(shuffle(pool).map((q) => q.id), 'practice', { shuffleO: false });
        return;
      }
      case 'resume': return go('quiz');
      case 'discard':
        if (confirm('Bỏ bài đang làm dở? Kết quả các câu đã luyện vẫn được giữ lại.')) { session = null; saveSession(); renderHome(); }
        return;
      case 'reset':
        if (confirm('Xoá toàn bộ tiến độ (câu đã làm, câu sai, đánh dấu)? Không thể hoàn tác.')) {
          progress = { stats: {}, marks: [] };
          marks = new Set();
          session = null;
          saveProgress();
          saveSession();
          renderHome();
        }
        return;
      case 'exit': return go('home');
      case 'prev': return move(-1);
      case 'next': return move(1);
      case 'finish': return confirmFinish();
      case 'grid': gridOpen = !gridOpen; return renderQuiz();
      case 'mark': {
        toggleMark(Number(t.dataset.id));
        if (view === 'quiz') return renderQuiz();
        const on = marks.has(Number(t.dataset.id));
        t.classList.toggle('on', on);
        t.textContent = on ? '★' : '☆';
        return;
      }
      case 'result': return go('result');
      case 'review': return go('review');
      case 'retry': {
        const ids = session.ids.filter((id, i) => session.answers[i] !== byId.get(id).ans);
        return startSession(ids, 'practice', { shuffleO: settings.shuffleO });
      }
      case 'more': browseState.limit += 30; return renderBrowseResults();
      case 'fixes': return go('fixes');
      case 'edit': return openEditor(Number(t.dataset.id), t.dataset.order ? t.dataset.order.split(',').map(Number) : null);
      case 'save-token': {
        const v = document.getElementById('gh-token').value.trim();
        if (!v) return;
        localStorage.setItem(LS.token, v);
        return renderFixes();
      }
      case 'clear-token':
        if (confirm('Xoá token GitHub khỏi trình duyệt này?')) { localStorage.removeItem(LS.token); renderFixes(); }
        return;
      case 'sync': return syncToGitHub(t);
      case 'download-fixes': return downloadFixes();
    }
  }

  app.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.input) {
      settings[t.dataset.input] = t.value;
      saveSettings();
      return updateSizeNote();
    }
    if (t.dataset.check) {
      settings[t.dataset.check] = t.checked;
      return saveSettings();
    }
    if (t.id === 'b-q') {
      browseState.q = t.value;
      browseState.limit = 30;
      renderBrowseResults();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (view !== 'quiz' || !session || session.submitted || document.querySelector('dialog[open]')) return;
    if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toUpperCase();
    const order = session.orders[session.idx];
    let pos = LETTERS.indexOf(k);
    if (pos < 0 && /^[1-5]$/.test(k)) pos = Number(k) - 1;
    if (pos >= 0 && pos < order.length && k.length === 1) { e.preventDefault(); return choose(order[pos]); }
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); return move(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); return move(-1); }
  });

  // ---------- Khởi động & chuyển bộ câu hỏi ----------
  function fetchBank(b) {
    if (bankCache[b]) return Promise.resolve(bankCache[b]);
    const dir = BANKS[b].dir;
    return Promise.all([
      fetch(`${dir}/questions.json`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(`${dir}/fixes.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    ]).then(([data, fixes]) => {
      data.forEach((q) => { q.orig = q.ans; });
      bankCache[b] = { Q: data, repoFixes: fixes && typeof fixes === 'object' ? fixes : {} };
      return bankCache[b];
    });
  }

  function activateBank(b) {
    clearInterval(timerId);
    timerId = null;
    if (bankCache[bank]) bankCache[bank].repoFixes = repoFixes;
    bank = b;
    try { localStorage.setItem(LAST_BANK_KEY, b); } catch { /* bỏ qua */ }
    LS = lsKeys(b);
    progress = load(LS.progress, { stats: {}, marks: [] });
    marks = new Set(progress.marks || []);
    settings = Object.assign({}, DEFAULT_SETTINGS, load(LS.settings, {}));
    if (settings.set !== 'all' && !BANKS[b].sets.some(([v]) => v === settings.set)) settings.set = 'all';
    session = load(LS.session, null);
    localFixes = load(LS.fixes, {});
    reviewFilter = 'all';
    browseState = { q: '', set: 'all', filter: 'all', limit: 30 };
    gridOpen = false;
    view = 'home';
    document.title = `Ôn tập Sản phụ khoa · Bộ ${BANKS[b].label}`;
    Q = [];
    byId.clear();
    render();
    return fetchBank(b)
      .then((data) => {
        if (bank !== b) return;
        Q = data.Q;
        repoFixes = data.repoFixes;
        byId.clear();
        Q.forEach((q) => byId.set(q.id, q));
        applyFixes();
        // Bỏ phiên làm bài nếu dữ liệu câu hỏi đã thay đổi
        if (session && !session.ids.every((id, i) => byId.has(id) && session.orders[i].length === byId.get(id).opts.length)) {
          session = null;
          saveSession();
        }
        if (session && !session.submitted && session.mode === 'exam' && Date.now() > session.started + session.duration) {
          finishSession();
          return;
        }
        render();
        window.scrollTo({ top: 0 });
      })
      .catch(() => {
        if (bank === b) app.innerHTML = '<p class="empty">Không tải được dữ liệu câu hỏi. Hãy tải lại trang.</p>';
      });
  }

  const bankFromHash = () => {
    const h = location.hash.replace('#', '').toLowerCase();
    // Nhận cả link cũ (#sang, #xuan).
    return BANK_KEYS.find((k) => BANKS[k].hash === h || k === h) || null;
  };
  window.addEventListener('hashchange', () => {
    const b = bankFromHash();
    if (b && location.hash !== `#${BANKS[b].hash}`) history.replaceState(null, '', `#${BANKS[b].hash}`);
    if (b && b !== bank) activateBank(b);
  });

  // Chiều cao thanh trên cùng, để thanh làm bài dính ngay bên dưới.
  const topbar = document.querySelector('.topbar');
  const setTopbarH = () => document.documentElement.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
  new ResizeObserver(setTopbarH).observe(topbar);
  setTopbarH();

  let first = bankFromHash() || localStorage.getItem(LAST_BANK_KEY);
  if (!BANK_KEYS.includes(first)) first = 'sang';
  if (location.hash.replace('#', '') !== BANKS[first].hash) history.replaceState(null, '', `#${BANKS[first].hash}`);
  activateBank(first);
})();
