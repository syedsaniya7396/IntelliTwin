const MODULES = [  // [name, route, group]
  ['Dashboard', 'dashboard', 'main'], ['My Digital Twin', 'twin', 'main'], ['Practice Lab', 'practice', 'main'], ['Assessment Center', 'center', 'main'],
  ['My Skills', 'skills', 'main'], ['Evidence', 'evidence', 'main'], ['Learning Roadmap', 'roadmap', 'main'], ['Progress Reports', 'reports', 'main'], ['Settings', 'settings', 'main'],
  ['Adaptive Quick Test', 'assessment', 'more'], ['Skill Proof Engine', 'proof', 'more'], ['Project Intelligence', 'projects', 'more'], ['Skill Gap Analyzer', 'gap', 'more'],
  ['Skill Freshness Monitor', 'freshness', 'more'], ['Knowledge Retention', 'retention', 'more'], ['Skill Dependency Map', 'deps', 'more'], ['Multi-Career Twin', 'careers', 'more'],
  ['Career Impact Analyzer', 'impact', 'more'], ['AI Career Mentor', 'mentor', 'more'], ['Career Analytics', 'analytics', 'more'], ['Digital Skill Passport', 'passport', 'more'],
];
const state = { dash: null, filter: '', catalog: null, charts: [], autoStart: null };
const $ = (id) => document.getElementById(id);
const view = $('view');
const first = (n) => (n || '').replace(/\(Demo\)/, '').trim().split(' ')[0];
const cls = (st) => st === 'Evidence-supported' ? 'ok' : st === 'Self-reported' ? 'warn' : 'info';

function buildNav() {
  const link = ([n, id]) => `<a href="#${id}" data-id="${id}">${n}</a>`;
  $('nav').innerHTML = MODULES.filter((m) => m[2] === 'main').map(link).join('')
    + `<details id="more"><summary>More tools</summary>${MODULES.filter((m) => m[2] === 'more').map(link).join('')}</details><a href="#" id="logout">Log out</a>`;
  $('logout').onclick = logout;
}
async function logout(e) { e && e.preventDefault(); try { await API.post('/api/auth/logout'); } catch (_) {} location.href = '/login.html'; }
function killCharts() { state.charts.forEach((c) => c.destroy()); state.charts = []; }
const loading = () => { view.innerHTML = '<div class="grid g2"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>'; };
const empty = (t, a) => `<div class="empty"><p style="margin:0 auto">${t}</p>${a || ''}</div>`;

async function load() { state.dash = await API.get('/api/dashboard'); }

function ring(pct) {
  const r = 62, c = 2 * Math.PI * r;
  return `<div class="ring" role="img" aria-label="Career readiness ${pct} percent"><svg width="150" height="150" viewBox="0 0 150 150">
  <circle cx="75" cy="75" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="12"/>
  <circle cx="75" cy="75" r="${r}" fill="none" stroke="url(#g)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/>
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7C5CFC"/><stop offset="1" stop-color="#38BDF8"/></linearGradient></defs></svg>
  <div class="num"><div>${pct}%<small>ready</small></div></div></div>`;
}
const barRow = (label, pct, extra) => `<div style="margin:.55rem 0"><div style="display:flex;justify-content:space-between" class="small"><span>${esc(label)}</span><span class="muted">${extra ?? pct + '%'}</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;

function statsHtml(st) {
  const lvl = (x) => `<div class="it"><b>${esc(x.name)}</b> <span class="badge info">${esc(x.level)}</span> <span class="small muted">${x.score}/100</span></div>`;
  return `<div class="grid g4">${tile(st.claimed, 'skills claimed')}${tile(st.with_evidence, 'skills with evidence')}${tile(st.assessments, 'assessments completed')}
  ${tile(st.avg_assessment === null ? 'None yet' : st.avg_assessment + '%', 'average assessment score')}${tile(st.avg_confidence + '%', 'average confidence')}
  ${tile(st.readiness + '%', 'career readiness' + (st.career ? ' · ' + esc(st.career) : ''))}${tile(st.learning_progress + '%', `learning progress (${st.exercises_solved}/${st.exercises_total} exercises)`)}
  ${tile(st.exercises_solved, 'exercises solved')}</div>
  <div class="grid g3" style="margin-top:1rem"><div class="card"><h2>Strongest skills</h2>${st.strongest.length ? `<div class="list">${st.strongest.map(lvl).join('')}</div>` : '<p class="muted small">Complete an assessment to see your strongest skills.</p>'}</div>
  <div class="card"><h2>Skills needing improvement</h2>${st.improve.length ? `<div class="list">${st.improve.map(lvl).join('')}</div>` : '<p class="muted small">Nothing below Advanced-ready level yet, or no evidence recorded.</p>'}</div>
  <div class="card"><h2>Recent assessment results</h2>${st.recent_assessments.length ? `<div class="list">${st.recent_assessments.map((r) => `<div class="it"><b>${esc(r.skill)}</b> <span class="badge info">${esc(r.difficulty)}</span> ${r.pct}% <span class="small muted">· ${esc(r.date)}${r.demo ? ' · demo data' : ''}</span></div>`).join('')}</div>` : '<p class="muted small">No assessments yet. <a href="#center">Take one</a>.</p>'}</div></div>`;
}
function renderDashboard() {
  const d = state.dash, t = d.twin, p = d.primary;
  killCharts();
  const demo = d.user.is_demo ? `<div class="demo-bar"><span class="badge demo">Demo data</span> This is a sample student with fictional results. Add evidence to watch the twin update.</div>` : '';
  if (!t.skills.length) { view.innerHTML = demo + `<h1>Welcome, ${esc(first(d.user.name))}</h1>` + empty('Your twin has no skills yet.', '<p><a class="btn" href="#twin">Add skills and evidence</a></p>'); return; }
  view.innerHTML = `${demo}<div class="head"><div><h1>Welcome back, ${esc(first(d.user.name))}</h1>
    <p class="muted" style="margin:0">${esc(d.profile.education || 'Student')} · ${d.profile.hours_per_week} learning hours per week</p></div>
    <div style="display:flex;gap:.6rem;flex-wrap:wrap"><a class="btn" href="#practice">Practice Lab</a><a class="btn ghost" href="#center">Take an assessment</a><a class="btn ghost" href="#evidence">Add evidence</a></div></div>
  ${statsHtml(d.stats)}
  <div class="grid g-main" style="margin-top:1rem">
   <div class="card"><h2>Career readiness${p ? `: ${esc(p.career)}` : ''}</h2>
    <div style="display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap">${ring(p ? p.readiness : 0)}
    <div class="stat"><div><b>${t.totals.demonstrated}</b><span class="muted small">skills with evidence</span></div><div><b>${t.totals.claimed}</b><span class="muted small">skills claimed</span></div>
    <div><b>${t.totals.evidence_items}</b><span class="muted small">evidence items</span></div>
    <div><b>${t.totals.avg_confidence}%</b><span class="muted small">average confidence</span></div></div></div>
    <p class="small muted" style="margin-top:1rem">Readiness is a weighted comparison of your demonstrated scores with this career's expected scores. It is an indicator, not a prediction of hiring outcomes.</p></div>
   <div class="card"><h2>Claimed vs demonstrated</h2><canvas id="radar" height="230" aria-label="Radar chart of claimed and demonstrated skill levels"></canvas></div></div>
  <div class="grid g2" style="margin-top:1rem">
   <div class="card"><h2>Skills needing attention</h2>${d.attention.length ? `<div class="list">${d.attention.map((s) => `<div class="it"><b>${esc(s.name)}</b> <span class="badge ${s.freshness === 'Fresh' ? 'ok' : 'warn'}">${esc(s.freshness)}</span><div class="small muted">${esc(s.message || 'Last activity ' + s.last_activity_days + ' days ago. Consider a short revision test.')}</div></div>`).join('')}</div>` : empty('Nothing needs attention right now.')}</div>
   <div class="card"><h2>Recommended next actions</h2>${d.actions.length ? `<div class="list">${d.actions.map((a) => `<div class="it"><b>${esc(a.title)}</b><div class="small muted">${esc(a.detail)}</div></div>`).join('')}</div>` : empty('No actions yet. Add evidence to get suggestions.')}</div></div>
  <div class="grid g2" style="margin-top:1rem">
   <div class="card"><h2>Learning progress</h2>${d.timeline.length ? '<canvas id="line" height="200" aria-label="Evidence scores over time"></canvas>' : empty('Scores appear here after your first assessment or project.')}</div>
   <div class="card"><h2>Career recommendations</h2>${d.careers.map((c) => barRow(c.career, c.readiness)).join('')}
    <p class="small muted">Based only on the skills currently in your twin. Careers you chose appear first.</p></div></div>
  <div class="card" style="margin-top:1rem"><h2>Recent activity</h2>${d.recent.length ? `<div class="list">${d.recent.map((r) => `<div class="it small"><span class="badge info">${esc(r.type)}</span> <b>${esc(r.skill)}</b> · ${esc(r.text)} <span class="muted">· ${esc(r.date)}</span></div>`).join('')}</div>` : empty('No activity yet.')}</div>`;
  const val = { Beginner: 30, Intermediate: 60, Advanced: 85 };
  const sk = t.skills.slice(0, 8);
  if (!window.Chart) { document.querySelectorAll('canvas').forEach((c) => c.replaceWith(Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Charts could not load. Refresh the page to try again.' }))); return; }
  Chart.defaults.color = '#94A3B8';
  state.charts.push(new Chart($('radar'), { type: 'radar', data: { labels: sk.map((s) => s.name), datasets: [
    { label: 'Claimed', data: sk.map((s) => val[s.claimed] || 0), borderColor: '#A78BFA', backgroundColor: 'rgba(167,139,250,.15)' },
    { label: 'Demonstrated', data: sk.map((s) => s.score), borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,.25)' }] },
    options: { scales: { r: { min: 0, max: 100, ticks: { display: false }, grid: { color: 'rgba(255,255,255,.08)' }, angleLines: { color: 'rgba(255,255,255,.08)' } } } } }));
  if ($('line')) state.charts.push(new Chart($('line'), { type: 'line', data: { labels: d.timeline.map((x) => x.date), datasets: [{ label: 'Evidence score', data: d.timeline.map((x) => x.score), borderColor: '#7C5CFC', backgroundColor: 'rgba(124,92,252,.2)', fill: true, tension: .35 }] },
    options: { scales: { y: { min: 0, max: 100, grid: { color: 'rgba(255,255,255,.06)' } }, x: { grid: { display: false } } }, plugins: { tooltip: { callbacks: { afterLabel: (c) => d.timeline[c.dataIndex].skill } } } } }));
}

async function renderTwin() {
  killCharts();
  if (!state.catalog) state.catalog = await API.get('/api/catalog');
  const cat = state.catalog, f = state.filter.toLowerCase();
  const list = state.dash.twin.skills.filter((s) => !f || s.name.toLowerCase().includes(f));
  const opts = cat.skills.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  view.innerHTML = `<div class="head"><div><h1>My Digital Twin</h1><p class="muted" style="margin:0">Each skill shows what you claim, what your evidence supports, and how confident the twin is.</p></div></div>
  <div class="grid g2"><form class="card" id="evForm"><h2>Add evidence</h2>
   <div class="field"><label for="evSkill">Skill</label><select id="evSkill">${opts}</select></div>
   <div class="grid g2" style="gap:0 1rem"><div class="field"><label for="evType">Evidence type</label><select id="evType">${cat.sources.map((x) => `<option>${x}</option>`).join('')}</select></div>
   <div class="field"><label for="evLevel">Level of the work</label><select id="evLevel">${cat.levels.map((l) => `<option>${l}</option>`).join('')}</select></div></div>
   <div class="field"><label for="evDesc">What did you do? (at least 10 characters)</label><input id="evDesc" placeholder="e.g. Built a REST API with Flask and SQLite"></div>
   <p class="small muted">This is self-reported and capped at a solid Intermediate score. Assessment evidence is recorded automatically when you complete an assessment in the Assessment Center, and solved Practice Lab exercises are recorded too.</p>
   <div class="err" id="evErr" role="alert"></div><button class="btn" type="submit">Save evidence</button></form>
  <form class="card" id="clForm"><h2>Claim a skill</h2><div class="field"><label for="clSkill">Skill</label><select id="clSkill">${opts}</select></div>
   <div class="field"><label for="clLevel">Level you would claim</label><select id="clLevel">${cat.levels.map((l) => `<option>${l}</option>`).join('')}</select></div>
   <p class="small muted">Claims are self-reported until evidence supports them.</p><div class="err" id="clErr" role="alert"></div><button class="btn ghost" type="submit">Save claim</button></form></div>
  <h2 style="margin-top:1.4rem">Skills${f ? ` matching “${esc(state.filter)}”` : ''} ${f ? '<a class="small" href="#twin" id="clr">Clear</a>' : ''}</h2>
  ${list.length ? `<div class="grid g2">${list.map((s) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(s.name)}</h3><span class="badge ${cls(s.status)}">${esc(s.status)}</span></div>
    <div class="small muted">Claimed: ${esc(s.claimed || 'not claimed')} · Demonstrated: <b style="color:var(--text)">${esc(s.demonstrated)}</b> · ${esc(s.freshness)}</div>
    ${barRow('Demonstrated score', s.score, s.score + '/100')}${barRow('Confidence', s.confidence)}
    ${s.message ? `<div class="small" style="color:var(--warn)">${esc(s.message)}</div>` : ''}
    ${s.evidence.slice(0, 3).map((e) => `<div class="ev">${esc(e.type)} · ${e.score}/100 · ${esc(e.description || '')} · ${esc(e.date)}${e.type === 'certificate' ? ' · unverified' : ''}</div>`).join('')}</div>`).join('')}</div>`
    : empty('No skills match. Claim a skill or add evidence above.')}`;
  if ($('clr')) $('clr').onclick = (e) => { e.preventDefault(); state.filter = ''; route(); };
  $('evForm').onsubmit = async (e) => {
    e.preventDefault(); $('evErr').textContent = ''; const b = e.target.querySelector('button'); b.disabled = true;
    try {
      const r = await API.post('/api/evidence/manual', { skill_id: +$('evSkill').value, type: $('evType').value, level: $('evLevel').value, description: $('evDesc').value });
      toast(`${r.skill.name} is now ${r.skill.demonstrated} (confidence ${r.skill.confidence}%).`);
      await refresh(); route();
    } catch (x) { $('evErr').textContent = x.message; b.disabled = false; }
  };
  $('clForm').onsubmit = async (e) => {
    e.preventDefault(); $('clErr').textContent = '';
    try { await API.post('/api/twin/skills', { skill_id: +$('clSkill').value, level: $('clLevel').value }); toast('Claim saved as self-reported.'); await refresh(); route(); }
    catch (x) { $('clErr').textContent = x.message; }
  };
}

const go = (id) => { location.hash = '#' + id; };
const head = (t, sub, right) => `<div class="head"><div><h1>${t}</h1>${sub ? `<p class="muted" style="margin:0">${sub}</p>` : ''}</div>${right || ''}</div>`;
const tile = (v, l) => `<div class="card tile"><b>${v}</b><div class="muted small">${l}</div></div>`;
function chart(id, cfg) { if (window.Chart && $(id)) state.charts.push(new Chart($(id), cfg)); }
const radarOpts = { scales: { r: { min: 0, max: 100, ticks: { display: false }, grid: { color: 'rgba(255,255,255,.08)' }, angleLines: { color: 'rgba(255,255,255,.08)' } } } };
async function refresh() { await load(); await notes(); }
async function route() {
  clearInterval(state.timer);
  const parts = (location.hash || '#dashboard').slice(1).split('/'), id = parts[0];
  document.querySelectorAll('#nav a[data-id]').forEach((a) => a.classList.toggle('active', a.dataset.id === id));
  const act = document.querySelector('#nav details a.active'); if (act) $('more').open = true;
  $('side').classList.remove('open');
  try {
    if (!state.dash) { loading(); await load(); }
    if (id === 'twin') await renderTwin();
    else if (window.VIEWS[id]) { killCharts(); await window.VIEWS[id](...parts.slice(1)); }
    else renderDashboard();
  } catch (e) { view.innerHTML = `<div class="card">${empty('Could not load your data. ' + esc(e.message), '<p><button class="btn" onclick="location.reload()">Try again</button></p>')}</div>`; }
  view.focus({ preventScroll: true });
}

async function notes() {
  const n = await API.get('/api/notifications');
  $('dot').hidden = !n.unread; $('dot').textContent = n.unread;
  $('notes').innerHTML = n.items.length ? n.items.map((i) => `<div class="item"${i.read ? '' : ' style="background:rgba(124,92,252,.12)"'}>${esc(i.message)}<div class="small muted">${esc(i.date)}</div></div>`).join('') : '<div class="item muted">No notifications.</div>';
}

function wireShell() {
  $('menuBtn').onclick = () => $('side').classList.toggle('open');
  $('bell').onclick = async () => { $('notes').classList.toggle('open'); $('prof').classList.remove('open');
    if ($('notes').classList.contains('open') && !$('dot').hidden) { await API.post('/api/notifications/read'); $('dot').hidden = true; } };
  $('profBtn').onclick = () => { $('prof').classList.toggle('open'); $('notes').classList.remove('open'); };
  $('logout2').onclick = logout;
  const q = $('q'), res = $('results');
  q.oninput = () => {
    const v = q.value.trim().toLowerCase(); if (!v) { res.classList.remove('open'); return; }
    const mods = MODULES.filter((m) => m[0].toLowerCase().includes(v)).map((m) => `<a data-go="${m[1]}">${m[0]} <span class="muted small">module</span></a>`);
    const sk = (state.dash ? state.dash.twin.skills : []).filter((s) => s.name.toLowerCase().includes(v)).map((s) => `<a data-skill="${esc(s.name)}">${esc(s.name)} <span class="muted small">skill</span></a>`);
    res.innerHTML = [...mods, ...sk].slice(0, 8).join('') || '<a class="muted">No matches</a>'; res.classList.add('open');
  };
  res.onclick = (e) => { const a = e.target.closest('a'); if (!a) return;
    if (a.dataset.skill) { state.filter = a.dataset.skill; location.hash = '#twin'; route(); } else if (a.dataset.go) location.hash = '#' + a.dataset.go;
    res.classList.remove('open'); q.value = ''; };
  document.addEventListener('click', (e) => { if (!e.target.closest('.rel')) { $('notes').classList.remove('open'); $('prof').classList.remove('open'); } });
}

(async function init() {
  buildNav(); wireShell();
  try { const me = await API.get('/api/auth/me'); if (!me.user.onboarded) { location.href = '/onboarding.html'; return; }
    $('uname').textContent = first(me.user.name); $('uemail').textContent = me.user.email; } catch (_) { return; }
  window.addEventListener('hashchange', () => { state.filter = state.filter && location.hash === '#twin' ? state.filter : ''; route(); });
  await route(); notes();
})();
