/* Assessment Center: pick a skill and level, take a timed exam, read the report. */
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

VIEWS.center = async (mode, id) => {
  if (mode === 'exam') return examView(+id);
  if (mode === 'report') return reportView(+id);
  return centerHome();
};

async function centerHome() {
  const [ov, hist] = await Promise.all([API.get('/api/ac/overview'), API.get('/api/ac/attempts')]);
  view.innerHTML = `${head('Assessment Center', 'Timed assessments graded from your actual answers. A completed assessment becomes evidence in your twin automatically.')}
  ${ov.active ? `<div class="banner"><b>${esc(ov.active.skill)} (${esc(ov.active.difficulty)}) is in progress.</b> <a class="btn sm" href="#center/exam/${ov.active.id}">Resume</a></div>` : ''}
  ${ov.runner.available ? '' : `<div class="banner">${esc(ov.runner.message)} Assessments for programming skills will contain quiz questions only until code execution is set up. SQL assessments still include query questions.</div>`}
  <div class="card" style="margin-bottom:1rem"><h2>How it works</h2><p class="small muted" style="max-width:none;margin:0">Each assessment draws randomised questions at the level you choose: concept questions, output prediction and debugging, plus coding or SQL questions for programming skills.
  The timer runs on the server and answers are saved as you go. Score = points earned ÷ points available. A perfect Beginner exam shows solid Beginner skill; reaching Advanced needs Advanced work.</p></div>
  <div class="grid g3">${ov.skills.map((s) => `<div class="card"><h3>${esc(s.name)}</h3><div class="small muted">${s.quiz_counts.Beginner + s.quiz_counts.Intermediate + s.quiz_counts.Advanced} questions in the bank${s.coding ? ' · includes coding/SQL' : s.coding_planned ? ' · coding needs Docker' : ''}</div>
    <div class="lvl">${['Beginner', 'Intermediate', 'Advanced'].map((l) => `<button class="btn ghost sm" data-s="${s.skill_id}" data-l="${l}" ${ov.active ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>`).join('')}</div>
  <div class="card" style="margin-top:1rem"><h2>Your assessments</h2>${hist.items.length ? `<div class="scroll-x"><table class="tbl"><tr><th>Skill</th><th>Level</th><th>Score</th><th>Evidence score</th><th>Status</th><th>Date</th><th></th></tr>${hist.items.map((h) => `<tr><td>${esc(h.skill)}</td><td>${esc(h.difficulty)}</td><td>${h.pct === null ? '-' : h.pct + '%'}</td><td>${h.evidence_score === null ? '-' : h.evidence_score}</td><td>${esc(h.status)}</td><td>${esc(h.date)}</td>
    <td><a href="#center/${h.status === 'in_progress' ? 'exam' : 'report'}/${h.id}">${h.status === 'in_progress' ? 'Resume' : 'Report'}</a></td></tr>`).join('')}</table></div>` : empty('No assessments yet. Pick a skill and level above.')}</div>`;
  view.querySelectorAll('[data-s]').forEach((b) => b.onclick = async () => {
    if (!b.dataset.sure) { view.querySelectorAll('[data-sure]').forEach((x) => { delete x.dataset.sure; x.textContent = x.dataset.l; }); b.dataset.sure = 1; b.textContent = 'Click again to start'; return; }
    b.disabled = true; b.textContent = 'Preparing...';
    try { const a = await API.post('/api/ac/start', { skill_id: +b.dataset.s, difficulty: b.dataset.l }); go('center/exam/' + a.id); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = b.dataset.l; delete b.dataset.sure; }
  });
}

async function examView(id) {
  const att = await API.get(`/api/ac/attempts/${id}`);
  if (att.state === 'report') { go('center/report/' + id); return; }
  const answers = { ...att.answers }, items = att.items, timers = {};
  let cur = 0, remaining = att.remaining_s, ed = null, over = false, saveT;
  const answered = (i) => answers[i] !== undefined && answers[i] !== '' && !(answers[i].code !== undefined && !answers[i].code.trim());
  view.innerHTML = `<div class="exam-top"><div><b>${esc(att.skill)}</b> · ${esc(att.difficulty)} <span class="muted small" id="prog"></span></div><div class="timer" id="timer" role="timer" aria-live="off">${mmss(remaining)}</div><button class="btn" id="fin">Submit assessment</button></div>
  ${att.note ? `<div class="banner">${esc(att.note)}</div>` : ''}<div class="nav-q" id="nq"></div><div id="qa"></div>`;
  const save = async (i, a) => { answers[i] = a; paintNav(); try { await API.post(`/api/ac/attempts/${id}/save`, { index: i, answer: a }); } catch (e) { if (/Time is up/.test(e.message)) finish(true); else toast(e.message, true); } };
  const saveSoon = (i, getA, ms) => { clearTimeout(saveT); saveT = setTimeout(() => save(i, getA()), ms); };
  const flush = async () => { clearTimeout(saveT); if (ed && items[cur].type === 'code') await save(cur, { language: $('lang') ? $('lang').value : '', code: ed.getValue() }); };
  const paintNav = () => { $('nq').innerHTML = items.map((_, i) => `<button class="${answered(i) ? 'done' : ''} ${i === cur ? 'cur' : ''}" data-i="${i}" aria-label="Question ${i + 1}${answered(i) ? ' answered' : ''}">${i + 1}</button>`).join('');
    $('prog').textContent = `· ${items.filter((_, i) => answered(i)).length}/${items.length} answered`; $('nq').querySelectorAll('button').forEach((b) => b.onclick = async () => { await flush(); cur = +b.dataset.i; show(); }); };
  const show = () => {
    const it = items[cur]; paintNav(); ed = null;
    if (it.type === 'quiz') {
      $('qa').innerHTML = `<div class="card" style="max-width:820px"><div class="small muted">Question ${cur + 1} of ${items.length} · ${esc(it.difficulty)} · <span class="tag">${esc(it.kind)}</span></div><h2 class="stmt" style="font-size:1.1rem;margin-top:.6rem">${fmt(it.prompt)}</h2>
        ${it.qtype === 'mcq' ? it.options.map((o, i) => `<button class="opt ${answers[cur] === i ? 'sel' : ''}" data-i="${i}">${esc(o)}</button>`).join('') : `<input id="txt" placeholder="Type your answer" autocomplete="off" value="${esc(answers[cur] || '')}">`}</div>`;
      view.querySelectorAll('.opt').forEach((b) => b.onclick = () => { view.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b)); save(cur, +b.dataset.i); });
      if ($('txt')) { $('txt').oninput = () => saveSoon(cur, () => $('txt').value.trim(), 700); $('txt').onblur = () => save(cur, $('txt').value.trim()); }
    } else {
      const isSql = it.kind === 'sql', saved = answers[cur] || {}, langs = it.languages;
      let lang = saved.language && langs.find((l) => l.key === saved.language) ? saved.language : (langs[0] || {}).key;
      const info = () => langs.find((l) => l.key === lang) || {};
      $('qa').innerHTML = `<div class="lab"><div class="card"><div class="small muted">Question ${cur + 1} of ${items.length} · ${diffBadge(it.difficulty)} · <span class="tag">${isSql ? 'sql' : 'coding'}</span></div><h2 style="margin-top:.5rem">${esc(it.title)}</h2><div class="stmt">${fmt(it.statement)}</div>
        ${isSql ? it.tables.map((t) => `<h3 style="margin-top:1rem">${esc(t.name)}</h3>${tableHtml(t.columns, t.rows)}`).join('') : (it.samples || []).map((s, i) => `<h3 style="margin-top:1rem">Sample ${i + 1}</h3><pre class="out">${esc(s.input)}</pre><pre class="out">${esc(s.expected)}</pre>`).join('')}</div>
        <div><div class="card"><div style="display:flex;gap:.6rem;align-items:center;margin-bottom:.6rem">${isSql ? '<span class="tag">SQLite</span>' : langs.length > 1 ? `<select id="lang" style="width:auto" aria-label="Language">${langs.map((l) => `<option value="${l.key}" ${l.key === lang ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select>` : `<span class="tag">${esc(info().label)}</span><input type="hidden" id="lang" value="${lang}">`}</div>
        <div id="ed"></div><div style="margin-top:.8rem"><button class="btn ghost" id="try">${isSql ? 'Run query' : 'Run sample tests'}</button> <span class="small muted">Hidden tests run when you submit.</span></div></div><div class="card" style="margin-top:1rem" id="res"><span class="muted small">Results appear here.</span></div></div></div>`;
      const start = saved.code !== undefined ? saved.code : (isSql ? '-- Write one SELECT query\nSELECT \n' : info().starter);
      ed = makeEditor($('ed'), isSql ? 'text/x-sql' : info().mode, start, () => saveSoon(cur, () => ({ language: isSql ? 'sql' : $('lang').value, code: ed.getValue() }), 1200));
      if ($('lang') && $('lang').tagName === 'SELECT') $('lang').onchange = (e) => { lang = e.target.value; ed.setOption('mode', info().mode); if (!answered(cur)) ed.setValue(info().starter); save(cur, { language: lang, code: ed.getValue() }); };
      $('try').onclick = async () => { $('try').disabled = true; $('res').innerHTML = '<div class="skel"></div>';
        try { await flush(); const r = await API.post(`/api/ac/attempts/${id}/run`, { index: cur, language: isSql ? 'sql' : $('lang').value, code: ed.getValue() }); $('res').innerHTML = r.columns ? runHtml(r) : judgeHtml(r); }
        catch (e) { $('res').innerHTML = `<div class="verdict no">${esc(e.message)}</div>`; } $('try').disabled = false; };
    }
  };
  const finish = async (auto) => {
    if (over) return; over = true; clearInterval(state.timer);
    $('fin').disabled = true; $('fin').textContent = 'Grading...';
    try { await flush(); await API.post(`/api/ac/attempts/${id}/submit`); await refresh(); toast(auto ? 'Time is up. Your saved answers were graded.' : 'Assessment graded. Evidence recorded.'); go('center/report/' + id); }
    catch (e) { over = false; $('fin').disabled = false; $('fin').textContent = 'Submit assessment'; toast(e.message, true); }
  };
  $('fin').onclick = () => { const left = items.filter((_, i) => !answered(i)).length; if (!$('fin').dataset.sure) { $('fin').dataset.sure = 1; $('fin').textContent = left ? `Confirm submit (${left} unanswered)` : 'Confirm submit'; setTimeout(() => { if ($('fin')) { delete $('fin').dataset.sure; if (!over) $('fin').textContent = 'Submit assessment'; } }, 5000); return; } finish(false); };
  clearInterval(state.timer);
  state.timer = setInterval(() => { remaining -= 1; const t = $('timer'); if (!t) { clearInterval(state.timer); return; } t.textContent = mmss(Math.max(0, remaining)); t.className = 'timer' + (remaining < 60 ? ' crit' : remaining < 300 ? ' low' : ''); if (remaining <= 0) finish(true); }, 1000);
  show();
}

async function reportView(id) {
  const r = await API.get(`/api/ac/attempts/${id}`);
  if (r.state !== 'report') { go('center/exam/' + id); return; }
  const t = r.twin_skill, rd = r.readiness, s = r.summary;
  view.innerHTML = `${head(`Assessment report: ${esc(r.skill)}`, `${esc(r.difficulty)} level · ${mmss(r.duration_s)} taken`, '<a class="btn ghost sm" href="#center">Assessment Center</a>')}
  ${r.auto_submitted ? '<div class="banner">Time ran out, so your saved answers were graded automatically.</div>' : ''}
  <div class="grid g-main"><div class="card"><div style="display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap">${ring(Math.round(r.pct))}<div><h2 style="font-size:1.3rem">Score ${r.pct}% · ${esc(r.level)} level evidence</h2>
    <div class="stat"><div><b>${s.correct}</b><span class="muted small">correct</span></div><div><b>${s.partial}</b><span class="muted small">partial</span></div><div><b>${s.wrong}</b><span class="muted small">wrong</span></div><div><b>${s.unanswered}</b><span class="muted small">unanswered</span></div></div></div></div>
    <p class="small muted" style="margin-top:1rem">${esc(r.how_scored)}</p></div>
  <div class="card"><h2>Recorded in your twin</h2><p><b>${esc(r.skill)}</b> is now <b>${esc(t.demonstrated)}</b> (${Math.round(t.score)}/100) with <b>${t.confidence}%</b> confidence · ${esc(t.status)}.</p>
    ${t.message ? `<p class="small" style="color:var(--warn)">${esc(t.message)}</p>` : ''}${rd.career ? `<p>Career readiness for ${esc(rd.career)}: <b>${rd.before}% → ${rd.after}%</b></p>` : ''}
    <p class="small muted">Saved once as assessment evidence (${r.evidence_score}/100 for a ${esc(r.difficulty)} exam).</p>
    <div style="display:flex;gap:.6rem;flex-wrap:wrap"><a class="btn sm" href="#roadmap">Get recommendations</a><a class="btn ghost sm" href="#evidence">View evidence</a><a class="btn ghost sm" href="#center">Take another</a></div></div></div>
  ${r.topics.length ? `<div class="card" style="margin-top:1rem"><h2>By topic</h2>${r.topics.map((x) => barRow(x.topic, x.score, `${x.correct}/${x.total}`)).join('')}</div>` : ''}
  <div class="card" style="margin-top:1rem"><h2>Question review</h2>${r.items.map((q) => `<details style="margin:.5rem 0" ${q.correct ? '' : 'open'}><summary>${q.correct ? '✔' : q.points > 0 ? '◐' : '✘'} ${q.n}. ${fmt(q.type === 'code' ? q.prompt : (q.prompt.split('\n')[0]))} ${diffBadge(q.difficulty)} <span class="tag">${esc(q.kind)}</span> <span class="small muted">${q.points}/${q.max} pts</span></summary>
    ${q.type === 'quiz' ? `<div class="stmt small" style="margin:.4rem 0">${fmt(q.prompt)}</div><p class="small">Your answer: <b>${q.answered ? esc(q.your_answer) : 'not answered'}</b>${q.correct ? '' : ` · Correct answer: <b>${esc(q.correct_answer)}</b>`}<br><span class="muted">${esc(q.explanation || '')}</span></p>`
      : `<p class="small">Result: <b>${esc(LABEL[q.status] || q.status)}</b>${q.total ? ` · ${q.passed}/${q.total} tests passed` : ''}${q.status === 'unanswered' ? ' (no code submitted)' : ''}${q.status === 'not_graded' ? ' (could not be graded; excluded from your score)' : ''}</p>${q.message ? `<pre class="out">${esc(q.message)}</pre>` : ''}${q.your_code ? `<div class="small muted">Your ${esc(q.language)} solution</div><pre class="out">${esc(q.your_code)}</pre>` : ''}`}</details>`).join('')}</div>`;
}
