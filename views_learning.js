/* Assessment, Freshness, Retention, Dependency map */
let A = null; // active assessment: {session, question, answered, pending}
const statusCls = (s) => ({ 'Fresh': 'ok', 'Strong': 'ok', 'Completed': 'ok', 'Weak': 'warn', 'Needs work': 'warn', 'Needs reassessment': 'warn', 'Due for revision': 'warn' }[s] || 'info');

async function beginTest(skill_id, mode) {
  try { const s = await API.post('/api/assessments/start', { skill_id, mode }); A = { session: s.session_id, skill: s.skill, mode, question: s.question, answered: null, pending: null, path: [] }; renderQuestion(); }
  catch (e) { toast(e.message, true); A = null; }
}

function renderQuestion() {
  const q = A.question, done = A.answered;
  view.innerHTML = `${head(esc(A.skill) + (A.mode === 'revision' ? ' revision quiz' : ' adaptive assessment'), 'Questions get harder after a correct answer and easier after a wrong one.', '<button class="btn ghost sm" id="quit">Leave test</button>')}
  <div class="card" style="max-width:760px"><div style="display:flex;justify-content:space-between" class="small muted"><span>Question ${q.number} of ${q.total}</span><span class="badge info">${esc(q.difficulty)}</span></div>
  <div class="bar" style="margin:.6rem 0 1.2rem"><i style="width:${(q.number - 1) / q.total * 100}%"></i></div><h2 style="font-size:1.1rem">${esc(q.prompt)}</h2>
  ${q.type === 'mcq' ? q.options.map((o, i) => `<button class="opt" data-i="${i}" ${done ? 'disabled' : ''}>${esc(o)}</button>`).join('') : `<input id="txt" placeholder="Type your answer" ${done ? 'disabled' : ''} autocomplete="off">`}
  <div id="fb"></div><div class="err" id="aerr" role="alert"></div><button class="btn" id="go">${done ? (A.pending.result ? 'See results' : 'Next question') : 'Submit answer'}</button></div>`;
  $('quit').onclick = () => { A = null; VIEWS.assessment(); };
  let sel = null;
  view.querySelectorAll('.opt').forEach((b) => b.onclick = () => { if (A.answered) return; sel = +b.dataset.i; view.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b)); });
  if (done) {
    const f = done.feedback;
    $('fb').innerHTML = `<div class="fb ${f.correct ? 'ok' : 'no'}"><b>${f.correct ? 'Correct.' : 'Not quite.'}</b> ${f.correct ? '' : 'Answer: ' + esc(f.correct_answer) + '. '}${esc(f.explanation)}</div>`;
  }
  $('go').onclick = async () => {
    if (A.answered) { if (A.pending.result) { renderResult(A.pending.result); A = null; await refresh(); return; } A.question = A.pending.question; A.answered = null; A.pending = null; renderQuestion(); return; }
    const ans = A.question.type === 'mcq' ? sel : $('txt').value.trim();
    if (ans === null || ans === '') { $('aerr').textContent = 'Choose or type an answer first.'; return; }
    $('go').disabled = true;
    try {
      const r = await API.post('/api/assessments/answer', { session_id: A.session, answer: ans });
      A.answered = r; A.pending = r;
      if (A.question.type === 'mcq') view.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (+b.dataset.i === ans) b.classList.add(r.feedback.correct ? 'right' : 'wrong'); });
      renderQuestion();
    } catch (e) { $('aerr').textContent = e.message; $('go').disabled = false; }
  };
}

function renderResult(r) {
  const t = r.twin_skill;
  view.innerHTML = `${head('Results: ' + esc(r.skill), 'Saved to your digital twin as assessment evidence.')}
  <div class="grid g-main"><div class="card"><div style="display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap">${ring(Math.round(r.score))}
    <div><h2>Score ${r.score}/100 · ${esc(r.level)}</h2><p class="muted">Harder questions count for more, so this reflects how far up the difficulty ladder you got.</p>
    <p>Your twin now shows <b>${esc(t.demonstrated)}</b> ${esc(r.skill)} with <b>${t.confidence}%</b> confidence (${esc(t.status)}).${t.message ? ' ' + esc(t.message) : ''}</p></div></div>
    <div style="margin-top:1rem;display:flex;gap:.6rem;flex-wrap:wrap"><a class="btn" href="#proof">See Proof Engine</a><a class="btn ghost" href="#gap">Re-check skill gaps</a><a class="btn ghost" href="#roadmap">Open roadmap</a><button class="btn ghost" id="again">Back to assessments</button></div></div>
  <div class="card"><h2>By topic</h2>${r.topics.map((x) => barRow(x.topic, x.score, `${x.correct}/${x.total}`)).join('')}</div></div>
  <div class="card" style="margin-top:1rem"><h2>Question review</h2>${r.review.map((q, i) => `<details style="margin:.5rem 0"><summary>${q.correct ? '✔' : '✘'} ${i + 1}. ${esc(q.prompt)} <span class="badge info">${esc(q.difficulty)}</span></summary>
    <p class="small">Your answer: ${esc(q.your_answer)}${q.correct ? '' : ` · Correct: <b>${esc(q.correct_answer)}</b>`}<br><span class="muted">${esc(q.explanation)}</span></p></details>`).join('')}</div>`;
  $('again').onclick = () => VIEWS.assessment();
}

VIEWS.assessment = async () => {
  if (state.autoStart) { const a = state.autoStart; state.autoStart = null; return beginTest(a.skill_id, a.mode); }
  if (A && A.question) return renderQuestion();
  const [{ items }, ret] = await Promise.all([API.get('/api/assessments'), API.get('/api/retention')]);
  const sk = Object.fromEntries(state.dash.twin.skills.map((s) => [s.name, s]));
  view.innerHTML = `${head('Skill Assessment', 'Six adaptive questions per test. Results become evidence in your twin and feed knowledge retention.')}
  <div class="grid g3">${items.map((a) => { const s = sk[a.skill]; const rev = ret.revise.includes(a.skill_id);
    return `<div class="card"><h3>${esc(a.skill)}</h3><p class="small muted">${esc(a.title)} · ${a.questions} questions in the bank</p>
    <p class="small">${s && s.evidence.length ? `Demonstrated: <b>${esc(s.demonstrated)}</b> (${s.score}/100)` : 'No evidence yet'}</p>
    <button class="btn sm" data-start="${a.skill_id}">Start adaptive test</button> ${rev ? `<button class="btn ghost sm" data-rev="${a.skill_id}">Revision quiz</button>` : ''}</div>`; }).join('')}</div>
  <p class="small muted" style="margin-top:1rem">Multiple-choice and short-answer questions are auto-graded. Code is not executed on the server, so coding questions ask for outputs and concepts.</p>`;
  view.querySelectorAll('[data-start]').forEach((b) => b.onclick = () => beginTest(+b.dataset.start, 'adaptive'));
  view.querySelectorAll('[data-rev]').forEach((b) => b.onclick = () => beginTest(+b.dataset.rev, 'revision'));
};

VIEWS.freshness = async () => {
  const { items } = await API.get('/api/freshness');
  const opts = items.map((i) => `<option value="${i.skill_id}">${esc(i.skill)}</option>`).join('');
  view.innerHTML = `${head('Skill Freshness Monitor', 'Freshness shows how recently a skill was practised or assessed. It is an indicator that a skill may need reassessment, not a verdict.')}
  <form class="card" id="pf" style="margin-bottom:1rem"><h2>Log practice</h2><div class="grid g3" style="gap:0 1rem"><div class="field"><label for="ps">Skill</label><select id="ps">${opts}</select></div>
  <div class="field"><label for="pm">Minutes</label><input id="pm" type="number" min="5" max="600" value="30"></div><div class="field"><label for="pn">Note</label><input id="pn" placeholder="What did you practise?"></div></div>
  <div class="err" id="perr" role="alert"></div><button class="btn sm">Save practice</button></form>
  ${items.length ? `<div class="grid g2">${items.map((i) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(i.skill)}</h3><span class="badge ${statusCls(i.freshness)}">${esc(i.freshness)}</span></div>
    <div class="small muted">Last practice: ${i.last_practice_days === null ? 'none logged' : i.last_practice_days + ' days ago'} · Last assessment: ${i.last_assessment_days === null ? 'never' : i.last_assessment_days + ' days ago'}</div>
    ${i.performance ? `<div class="small">Recent performance: <b>${i.performance.latest}/100</b>${i.performance.previous !== null ? ` (previous ${i.performance.previous})` : ''}</div>` : ''}
    <div class="small" style="color:var(--warn)">${esc(i.action)}</div>${i.can_assess && i.freshness !== 'Fresh' ? `<div><button class="btn ghost sm" data-rev="${i.skill_id}">Take a revision test</button></div>` : ''}</div>`).join('')}</div>` : empty('No skills tracked yet.')}`;
  $('pf').onsubmit = async (e) => { e.preventDefault(); $('perr').textContent = '';
    try { await API.post('/api/practice', { skill_id: +$('ps').value, minutes: $('pm').value, note: $('pn').value }); toast('Practice logged. Freshness updated.'); await refresh(); VIEWS.freshness(); } catch (x) { $('perr').textContent = x.message; } };
  view.querySelectorAll('[data-rev]').forEach((b) => b.onclick = () => { state.autoStart = { skill_id: +b.dataset.rev, mode: 'adaptive' }; go('assessment'); });
};

VIEWS.retention = async () => {
  const r = await API.get('/api/retention');
  if (!r.topics.length) { view.innerHTML = head('Knowledge Retention', 'Topic-level recall from your quizzes.') + `<div class="card">${empty('No quiz history yet. Take an assessment to start tracking retention.', '<p><a class="btn" href="#assessment">Take an assessment</a></p>')}</div>`; return; }
  const weak = r.topics.filter((t) => t.status !== 'Strong');
  view.innerHTML = `${head('Knowledge Retention', 'Revision timing follows a simple rule: 80+ → review in 14 days, 60-79 → 7 days, below 60 → 3 days.')}
  <div class="grid g2"><div class="card"><h2>Retention trend</h2><canvas id="rt" height="200" aria-label="Average quiz score over time"></canvas></div>
  <div class="card"><h2>Needs revision</h2>${weak.length ? `<div class="list">${weak.map((t) => `<div class="it"><b>${esc(t.skill)}: ${esc(t.topic)}</b> <span class="badge ${statusCls(t.status)}">${esc(t.status)}</span> <span class="small muted">${t.latest}/100${t.delta !== null ? ` (${t.delta >= 0 ? '+' : ''}${t.delta})` : ''}</span></div>`).join('')}</div>
  <p style="margin-top:.8rem">${r.revise.map((id) => `<button class="btn sm" data-rev="${id}">Revise ${esc(r.topics.find((t) => t.skill_id === id).skill)}</button>`).join(' ')}</p>` : empty('All topics are in good shape.')}</div></div>
  <div class="card scroll-x" style="margin-top:1rem"><h2>Topic performance</h2><table class="tbl"><tr><th>Skill</th><th>Topic</th><th>Latest</th><th>Previous</th><th>Status</th><th>Next review</th></tr>
  ${r.topics.map((t) => `<tr><td>${esc(t.skill)}</td><td>${esc(t.topic)}</td><td><b>${t.latest}</b></td><td>${t.previous ?? '-'}</td><td><span class="badge ${statusCls(t.status)}">${esc(t.status)}</span></td><td>${esc(t.next_due || '-')}</td></tr>`).join('')}</table></div>`;
  chart('rt', { type: 'line', data: { labels: r.trend.map((x) => x.date), datasets: [{ label: 'Average score', data: r.trend.map((x) => x.avg), borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,.2)', fill: true, tension: .3 }] }, options: { scales: { y: { min: 0, max: 100 } } } });
  view.querySelectorAll('[data-rev]').forEach((b) => b.onclick = () => { state.autoStart = { skill_id: +b.dataset.rev, mode: 'revision' }; go('assessment'); });
};

let depChain = 'Java path';
VIEWS.deps = async () => {
  const g = await API.get('/api/deps?chain=' + encodeURIComponent(depChain));
  const W = 190, H = 84, cols = Math.max(...g.nodes.map((n) => n.depth)) + 1, rows = {}, pos = {};
  g.nodes.forEach((n) => { rows[n.depth] = (rows[n.depth] || 0) + 1; pos[n.name] = { x: 20 + n.depth * W, y: 24 + (rows[n.depth] - 1) * H }; });
  const maxRows = Math.max(...Object.values(rows)), col = { Completed: '#22C55E', 'In progress': '#F59E0B', 'Needs work': '#F87171', 'Not assessed': '#64748B' };
  const edges = g.nodes.flatMap((n) => n.prereqs.filter((p) => pos[p]).map((p) => { const a = pos[p], b = pos[n.name]; return `<path d="M${a.x + 150},${a.y + 23} C${a.x + 175},${a.y + 23} ${b.x - 25},${b.y + 23} ${b.x},${b.y + 23}" fill="none" stroke="rgba(167,139,250,.5)" stroke-width="2"/>`; }));
  const nodes = g.nodes.map((n) => `<g data-n="${esc(n.name)}" style="cursor:pointer" tabindex="0" role="button" aria-label="${esc(n.name)}: ${esc(n.status)}"><rect x="${pos[n.name].x}" y="${pos[n.name].y}" width="150" height="46" rx="12" fill="#1A2440" stroke="${n.next ? '#7C5CFC' : col[n.status]}" stroke-width="${n.next ? 3 : 2}"/>
    <text x="${pos[n.name].x + 12}" y="${pos[n.name].y + 20}" font-size="13" font-weight="700">${esc(n.name)}</text><text x="${pos[n.name].x + 12}" y="${pos[n.name].y + 36}" font-size="11" style="fill:${col[n.status]}">${esc(n.status)}${n.score !== null ? ' · ' + n.score : ''}</text></g>`);
  view.innerHTML = `${head('Skill Dependency Map', 'Each node links to its prerequisites. Status comes from your quiz topic scores and skill evidence.')}
  <div class="tabs">${g.chains.map((c) => `<button class="tab ${c === g.chain ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  <div class="grid g-main"><div class="card scroll-x"><svg width="${cols * W + 20}" height="${maxRows * H + 20}" role="img" aria-label="Skill dependency graph">${edges.join('')}${nodes.join('')}</svg>
  <p class="small muted">Green: completed (65+). Amber: in progress. Red: needs work. Grey: not assessed. Purple outline: next recommended.</p></div>
  <div class="card" id="dn"><h2>${g.completed} of ${g.total} stages completed</h2><p>${g.next ? `Next recommended: <b>${esc(g.next)}</b>.` : 'Every stage is complete.'}</p><p class="small muted">Select a node to see its prerequisites.</p></div></div>`;
  view.querySelectorAll('.tab').forEach((b) => b.onclick = () => { depChain = b.dataset.c; VIEWS.deps(); });
  const show = (name) => { const n = g.nodes.find((x) => x.name === name); $('dn').innerHTML = `<h2>${esc(n.name)}</h2><p><span class="badge ${statusCls(n.status)}">${esc(n.status)}</span> ${n.score !== null ? n.score + '/100' : ''}</p>
    <p class="small">Prerequisites: ${n.prereqs.length ? esc(n.prereqs.join(', ')) : 'none (starting point)'}</p>${n.missing_prereqs.length ? `<p class="small" style="color:var(--warn)">Complete first: ${esc(n.missing_prereqs.join(', '))}</p>` : ''}
    ${n.next ? '<p><b>This is your next recommended stage.</b></p>' : ''}<a class="btn sm" href="#assessment">Go to assessments</a>`; };
  view.querySelectorAll('g[data-n]').forEach((el) => { el.onclick = () => show(el.dataset.n); el.onkeydown = (e) => { if (e.key === 'Enter') show(el.dataset.n); }; });
};
