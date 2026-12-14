/* Practice Lab: categories, exercise lists, code workspace (CodeMirror), quizzes. Also shared helpers used by the Assessment Center. */
const fmt = (t) => esc(t).replace(/`([^`]+)`/g, '<code class="inl">$1</code>');
const LABEL = { accepted: 'Accepted', wrong_answer: 'Wrong answer', compile_error: 'Compilation error', runtime_error: 'Runtime error', time_limit: 'Time limit exceeded',
  sql_error: 'SQL error', error: 'Could not run', killed: 'Stopped (memory limit)', output_limit: 'Too much output', ok: 'Ran successfully', samples: 'Sample tests' };
const tableHtml = (cols, rows) => `<div class="scroll-x"><table class="tbl"><tr>${(cols || []).map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${(rows || []).map((r) => `<tr>${r.map((c) => `<td>${esc(c === null ? 'NULL' : c)}</td>`).join('')}</tr>`).join('')}</table></div>`;

function makeEditor(el, mode, value, onChange) {
  el.innerHTML = '';
  const cm = CodeMirror(el, { value, mode, lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false, matchBrackets: true, autoCloseBrackets: true,
    extraKeys: { Tab: (c) => (c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('    ', 'end')), 'Shift-Tab': (c) => c.indentSelection('subtract'), Esc: (c) => c.getInputField().blur() } });
  if (onChange) cm.on('change', onChange);
  return cm;
}

function judgeHtml(res) {
  const cls = res.status === 'accepted' ? 'ok' : ['wrong_answer', 'error'].includes(res.status) ? 'no' : 'warn';
  let h = `<div class="verdict ${cls}">${esc(LABEL[res.status] || res.status)}${res.total ? ` · ${res.passed}/${res.total} tests passed` : ''}</div>`;
  if (res.message) h += `<pre class="out">${esc(res.message)}</pre>`;
  (res.cases || []).forEach((c) => {
    h += `<div class="case"><span class="state ${c.passed ? 'solved' : ''}">${c.passed ? '✓' : '✗'}</span><b>${c.sample ? 'Sample' : 'Hidden'} test ${c.index}</b><span class="muted">${esc(LABEL[c.status] || c.status)}${c.time_ms !== undefined ? ' · ' + c.time_ms + ' ms' : ''}</span></div>`;
    if (c.sample && !c.passed) {
      if (Array.isArray(c.actual)) h += `<div class="small muted">Your result</div>${tableHtml(c.columns, c.actual)}<div class="small muted">Expected</div>${tableHtml(c.columns, c.expected)}`;
      else if (c.expected !== undefined) h += `<div class="small muted">Input</div><pre class="out">${esc(c.input)}</pre><div class="small muted">Expected</div><pre class="out">${esc(c.expected)}</pre><div class="small muted">Your output</div><pre class="out">${esc(c.actual)}</pre>`;
    }
    if (c.error && !c.passed) h += `<pre class="out">${esc(c.error)}</pre>`;
  });
  return h;
}

function runHtml(r) {
  if (r.columns) return `<div class="verdict ok">Query ran · ${r.rows.length} row(s)</div>${tableHtml(r.columns, r.rows)}`;
  const cls = r.status === 'ok' ? 'ok' : r.status === 'error' ? 'no' : 'warn';
  return `<div class="verdict ${cls}">${esc(LABEL[r.status] || r.status)}${r.time_ms !== undefined ? ' · ' + r.time_ms + ' ms' : ''}</div>${r.stdout ? `<div class="small muted">Output</div><pre class="out">${esc(r.stdout)}</pre>` : ''}${r.stderr ? `<div class="small muted">${r.status === 'compile_error' ? 'Compiler messages' : 'Errors'}</div><pre class="out">${esc(r.stderr)}</pre>` : ''}`;
}

const diffBadge = (d) => `<span class="badge ${d === 'Beginner' ? 'ok' : d === 'Intermediate' ? 'info' : 'warn'}">${esc(d)}</span>`;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

VIEWS.practice = async (slug, kind, id) => {
  if (!slug) return practiceHome();
  if (!kind) return practiceCategory(slug);
  return kind === 'challenge' ? practiceChallenge(slug, +id) : practiceQuiz(slug, +id);
};

async function practiceHome() {
  const [st, cats] = await Promise.all([API.get('/api/practice/status'), API.get('/api/practice/categories')]);
  view.innerHTML = `${head('Practice Lab', 'Solve real exercises, run your code, and every solved exercise becomes evidence in your twin.')}
  ${st.available ? '' : `<div class="banner"><b>Code execution is not set up on this machine.</b> ${esc(st.message)}<br><span class="small muted">SQL exercises and quizzes work without Docker. Python, Java, C and C++ need Docker Desktop (see the README, "Code execution").</span></div>`}
  <div class="grid g3">${cats.items.map((c) => `<a class="card" href="#practice/${c.slug}" style="text-decoration:none;color:inherit"><h3>${esc(c.name)}</h3>
    <div class="small muted">${c.coding ? c.coding + ' coding · ' : ''}${c.quiz} quiz exercises · skill: ${esc(c.skill)}</div>
    <div class="bar" style="margin:.7rem 0"><i style="width:${c.total ? Math.round(100 * c.solved / c.total) : 0}%"></i></div>
    <div class="small">${c.solved}/${c.total} solved ${c.can_run_code ? '<span class="tag">code editor</span>' : '<span class="tag">quizzes</span>'}</div></a>`).join('')}</div>`;
}

async function practiceCategory(slug, diff = 'All') {
  const r = await API.get(`/api/practice/categories/${slug}`);
  const items = r.items.filter((i) => diff === 'All' || i.difficulty === diff), cat = r.category;
  view.innerHTML = `${head(esc(cat.name), `Skill: ${esc(cat.skill)}. Beginner first, then move up as you solve exercises.`, '<a class="btn ghost sm" href="#practice">All categories</a>')}
  <div class="tabs">${['All', 'Beginner', 'Intermediate', 'Advanced'].map((d) => `<button class="tab ${d === diff ? 'on' : ''}" data-d="${d}">${d}</button>`).join('')}</div>
  ${items.length ? items.map((i) => `<a class="row-link" href="#practice/${slug}/${i.type}/${i.id}"><span style="display:flex;gap:.7rem;align-items:center;min-width:0"><span class="state ${i.status}">${i.status === 'solved' ? '✓' : ''}</span><span style="min-width:0"><b>${fmt(i.title)}</b><br><span class="small muted">${esc(i.topic)}</span></span></span>
    <span style="display:flex;gap:.4rem;align-items:center;flex-wrap:wrap;justify-content:flex-end"><span class="tag">${esc(i.kind)}</span>${diffBadge(i.difficulty)}</span></a>`).join('') : empty('No exercises at this level.')}`;
  view.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => practiceCategory(slug, b.dataset.d));
}

async function practiceChallenge(slug, id) {
  const d = await API.get(`/api/practice/challenges/${id}?category=${slug}`), isSql = d.kind === 'sql';
  const langs = d.languages, last = d.last_submission;
  let cur = isSql ? 'sql' : (last && langs.find((l) => l.key === last.language) ? last.language : (langs[0] || {}).key);
  const info = () => langs.find((l) => l.key === cur) || {};
  const draftKey = (l) => `it-draft-${id}-${l}`;
  const initial = (l) => lsGet(draftKey(l)) || (last && last.language === l ? last.code : (isSql ? d.starter : (langs.find((x) => x.key === l) || {}).starter)) || '';
  view.innerHTML = `${head(esc(d.title), `${diffBadge(d.difficulty)} ${d.progress.solved ? '<span class="badge ok">Solved</span>' : d.progress.attempts ? '<span class="badge warn">Attempted</span>' : ''}`, `<a class="btn ghost sm" href="#practice/${slug}">Back to list</a>`)}
  <div class="lab"><div class="card"><div class="stmt">${fmt(d.statement)}</div>
   ${isSql ? d.tables.map((t) => `<h3 style="margin-top:1rem">${esc(t.name)}</h3>${tableHtml(t.columns, t.rows)}`).join('') + `<p class="small muted">Your query is also checked on ${d.hidden_count} hidden data set(s).</p>`
     : `${d.samples.map((s, i) => `<h3 style="margin-top:1rem">Sample ${i + 1}</h3><div class="small muted">Input</div><pre class="out">${esc(s.input)}</pre><div class="small muted">Output</div><pre class="out">${esc(s.expected)}</pre>`).join('')}<p class="small muted">${d.hidden_count} more hidden test(s) run when you submit.</p>`}
   <h3 style="margin-top:1rem">Your submissions</h3><div id="subs" class="small muted">Loading...</div></div>
  <div><div class="card"><div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin-bottom:.6rem">${isSql ? '<span class="tag">SQLite</span>' : langs.length > 1 ? `<label for="lang" class="small" style="margin:0">Language</label><select id="lang" style="width:auto">${langs.map((l) => `<option value="${l.key}" ${l.key === cur ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select>` : `<span class="tag">${esc(info().label || '')}</span>`}
    <button class="btn ghost sm" id="reset" style="margin-left:auto">Reset to starter</button></div>
   <div id="ed"></div>${isSql ? '' : `<div class="field" style="margin-top:.8rem"><label for="stdin">Custom input (stdin) for Run</label><textarea id="stdin" rows="2" placeholder="Type test input here"></textarea></div>`}
   <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.8rem"><button class="btn ghost" id="run">${isSql ? 'Run query' : 'Run'}</button>${isSql ? '' : '<button class="btn ghost" id="samples">Run samples</button>'}<button class="btn" id="submit">Submit</button></div>
   <div class="small muted" style="margin-top:.4rem">Run tests your own input. Submit judges every test, including hidden ones. Press Esc, then Tab, to leave the editor with the keyboard.</div></div>
   <div class="card" style="margin-top:1rem" id="res"><span class="muted small">Output and test results appear here.</span></div></div></div>`;
  const mode = () => (isSql ? 'text/x-sql' : info().mode);
  let timer; const ed = makeEditor($('ed'), mode(), initial(cur), () => { clearTimeout(timer); timer = setTimeout(() => lsSet(draftKey(cur), ed.getValue()), 600); });
  const loadSubs = async () => { const s = await API.get(`/api/practice/challenges/${id}/submissions`);
    $('subs').innerHTML = s.items.length ? s.items.map((x) => `<div class="small">${esc(x.date)} · ${esc(x.language)} · <b>${esc(LABEL[x.status] || x.status)}</b> · ${x.passed}/${x.total}</div>`).join('') : 'None yet.'; };
  loadSubs();
  if ($('lang')) $('lang').onchange = (e) => { lsSet(draftKey(cur), ed.getValue()); cur = e.target.value; ed.setOption('mode', mode()); ed.setValue(initial(cur)); };
  $('reset').onclick = () => { const s = isSql ? d.starter : info().starter; ed.setValue(s); lsSet(draftKey(cur), s); };
  const act = async (btn, label, fn) => { const old = btn.textContent; document.querySelectorAll('#run,#samples,#submit').forEach((b) => (b.disabled = true)); btn.textContent = label; $('res').innerHTML = '<div class="skel"></div>';
    try { await fn(); } catch (e) { $('res').innerHTML = `<div class="verdict no">${esc(e.message)}</div>`; } finally { btn.textContent = old; document.querySelectorAll('#run,#samples,#submit').forEach((b) => (b.disabled = false)); } };
  const body = (extra) => ({ language: cur, code: ed.getValue(), ...extra });
  $('run').onclick = () => act($('run'), 'Running...', async () => { $('res').innerHTML = runHtml(await API.post(`/api/practice/challenges/${id}/run`, body({ stdin: $('stdin') ? $('stdin').value : '' }))); });
  if ($('samples')) $('samples').onclick = () => act($('samples'), 'Testing...', async () => { $('res').innerHTML = judgeHtml(await API.post(`/api/practice/challenges/${id}/samples`, body())); });
  $('submit').onclick = () => act($('submit'), 'Judging...', async () => {
    const r = await API.post(`/api/practice/challenges/${id}/submit`, body());
    let h = judgeHtml(r);
    if (r.evidence) h += `<div class="verdict ok">${r.evidence.added ? 'Evidence recorded' : 'Already counted as evidence'}: ${esc(r.evidence.skill)} is now <b>${esc(r.evidence.demonstrated)}</b> (confidence ${r.evidence.confidence}%).</div>`;
    $('res').innerHTML = h; loadSubs(); await refresh();
  });
}

async function practiceQuiz(slug, id) {
  const q = await API.get(`/api/practice/questions/${id}`);
  view.innerHTML = `${head('Practice question', `${diffBadge(q.difficulty)} <span class="tag">${esc(q.kind)}</span> <span class="tag">${esc(q.topic)}</span>`, `<a class="btn ghost sm" href="#practice/${slug}">Back to list</a>`)}
  <div class="card" style="max-width:760px"><h2 class="stmt" style="font-size:1.1rem">${fmt(q.prompt)}</h2>
  ${q.qtype === 'mcq' ? q.options.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('') : '<input id="txt" placeholder="Type your answer" autocomplete="off">'}
  <div id="fb"></div><button class="btn" id="chk">Check answer</button></div>`;
  let sel = null, done = false;
  view.querySelectorAll('.opt').forEach((b) => b.onclick = () => { if (done) return; sel = +b.dataset.i; view.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b)); });
  $('chk').onclick = async () => {
    if (done) { go('practice/' + slug); return; }
    const ans = q.qtype === 'mcq' ? sel : $('txt').value.trim();
    if (ans === null || ans === '') { $('fb').innerHTML = '<div class="fb no">Choose or type an answer first.</div>'; return; }
    try {
      const r = await API.post(`/api/practice/questions/${id}/check`, { answer: ans }); done = true;
      if (q.qtype === 'mcq') view.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (+b.dataset.i === ans) b.classList.add(r.correct ? 'right' : 'wrong'); });
      $('fb').innerHTML = `<div class="fb ${r.correct ? 'ok' : 'no'}"><b>${r.correct ? 'Correct.' : 'Not quite.'}</b> ${r.correct ? '' : 'Answer: ' + esc(r.correct_answer) + '. '}${esc(r.explanation || '')}</div>`;
      $('chk').textContent = 'Back to list'; await refresh();
    } catch (e) { $('fb').innerHTML = `<div class="fb no">${esc(e.message)}</div>`; }
  };
}
