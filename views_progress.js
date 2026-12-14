/* My Skills, Evidence, Progress Reports, and the recommendations block used by the Learning Roadmap. */
const TYPE_BADGE = { assessment: 'ok', practice: 'info', project: 'info', achievement: 'info', certificate: 'warn' };

VIEWS.skills = async () => {
  const [twin, cats, cat] = await Promise.all([API.get('/api/twin'), API.get('/api/practice/categories'), catalog()]);
  const slugBySkill = Object.fromEntries(cats.items.map((c) => [c.skill, c.slug]));
  const opts = cat.skills.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  view.innerHTML = `${head('My Skills', 'Every skill with what you claim, what the evidence shows, and the next step.')}
  <form class="card" id="cl" style="margin-bottom:1rem"><h2>Claim a skill</h2><div class="grid g3" style="gap:0 1rem"><div class="field"><label for="cs">Skill</label><select id="cs">${opts}</select></div>
  <div class="field"><label for="cv">Level you would claim</label><select id="cv">${cat.levels.map((l) => `<option>${l}</option>`).join('')}</select></div><div class="field" style="align-self:end"><button class="btn">Save claim</button></div></div>
  <p class="small muted" style="margin:0">Claims are self-reported until an assessment or practice supports them.</p><div class="err" id="cerr" role="alert"></div></form>
  ${twin.skills.length ? `<div class="grid g2">${twin.skills.map((s) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(s.name)}</h3><span class="badge ${s.status === 'Evidence-supported' ? 'ok' : s.status === 'Self-reported' ? 'warn' : 'info'}">${esc(s.status)}</span></div>
    <div class="small muted">Claimed: ${esc(s.claimed || 'not claimed')} · Demonstrated: <b style="color:var(--text)">${esc(s.demonstrated)}</b> · ${esc(s.freshness)}</div>
    ${barRow('Demonstrated score', s.score, s.score + '/100')}${barRow('Confidence', s.confidence)}${s.message ? `<div class="small" style="color:var(--warn)">${esc(s.message)}</div>` : ''}
    <div style="display:flex;gap:.5rem;flex-wrap:wrap">${slugBySkill[s.name] ? `<a class="btn sm" href="#practice/${slugBySkill[s.name]}">Practice</a><button class="btn ghost sm" data-a="${s.skill_id}">Assess</button>` : ''}<a class="btn ghost sm" href="#evidence" data-f="${s.skill_id}">Evidence (${s.evidence.length})</a></div></div>`).join('')}</div>` : `<div class="card">${empty('No skills yet. Claim one above, then practise it.')}</div>`}`;
  $('cl').onsubmit = async (e) => { e.preventDefault(); $('cerr').textContent = '';
    try { await API.post('/api/twin/skills', { skill_id: +$('cs').value, level: $('cv').value }); toast('Claim saved as self-reported.'); await refresh(); VIEWS.skills(); } catch (x) { $('cerr').textContent = x.message; } };
  view.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => go('center'));
  view.querySelectorAll('[data-f]').forEach((a) => a.onclick = () => { state.evFilter = +a.dataset.f; });
};

VIEWS.evidence = async () => {
  const f = state.evFilter || ''; state.evFilter = null;
  const cat = await catalog(), q = f ? `?skill_id=${f}` : '';
  const { items } = await API.get('/api/evidence' + q);
  view.innerHTML = `${head('Evidence', 'Everything your twin is built from. Assessments and solved exercises are recorded automatically; you can add the rest yourself.')}
  <div class="grid g-main"><div class="card"><div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:.8rem"><select id="fs" style="width:auto" aria-label="Filter by skill"><option value="">All skills</option>${cat.skills.map((s) => `<option value="${s.id}" ${+f === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
    <select id="ft" style="width:auto" aria-label="Filter by type"><option value="">All types</option>${['assessment', 'practice', 'project', 'achievement', 'certificate'].map((t) => `<option>${t}</option>`).join('')}</select></div>
  <div id="el">${items.length ? `<div class="list">${items.map((e) => `<div class="it" data-t="${e.type}"><div style="display:flex;justify-content:space-between;gap:.6rem;flex-wrap:wrap"><span><b>${esc(e.skill)}</b> <span class="badge ${TYPE_BADGE[e.type]}">${esc(e.type)}</span>${e.difficulty ? ` <span class="tag">${esc(e.difficulty)}</span>` : ''}${e.type === 'certificate' ? ' <span class="badge warn">unverified</span>' : ''}${e.demo ? ' <span class="badge demo">demo</span>' : ''}</span><span><b>${Math.round(e.score)}</b>/100${e.raw_percent !== null ? ` <span class="small muted">(${Math.round(e.raw_percent)}% achieved)</span>` : ''}</span></div>
      <div class="small">${esc(e.description || '')}</div><div class="small muted">${esc(e.date)} · ${esc(e.source)}${e.manual ? ` · <a href="#" data-del="${e.id}">Delete</a>` : ''}</div></div>`).join('')}</div>` : empty('No evidence yet. Take an assessment, solve a Practice Lab exercise, or add evidence.')}</div></div>
  <form class="card" id="mf"><h2>Add evidence</h2><p class="small muted">Self-reported evidence is capped at a solid Intermediate score and is clearly marked. Assessment evidence cannot be added by hand.</p>
   <div class="field"><label for="ms">Skill</label><select id="ms">${cat.skills.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
   <div class="grid g2" style="gap:0 1rem"><div class="field"><label for="mt">Type</label><select id="mt">${cat.sources.map((s) => `<option>${s}</option>`).join('')}</select></div><div class="field"><label for="ml">Level of the work</label><select id="ml">${cat.levels.map((l) => `<option>${l}</option>`).join('')}</select></div></div>
   <div class="field"><label for="md">What did you do?</label><textarea id="md" rows="3" placeholder="At least 10 characters"></textarea></div><div class="err" id="merr" role="alert"></div><button class="btn">Save evidence</button></form></div>`;
  $('fs').onchange = (e) => { state.evFilter = +e.target.value || null; VIEWS.evidence(); };
  $('ft').onchange = (e) => view.querySelectorAll('#el .it').forEach((x) => (x.hidden = !!e.target.value && x.dataset.t !== e.target.value));
  $('mf').onsubmit = async (e) => { e.preventDefault(); $('merr').textContent = '';
    try { const r = await API.post('/api/evidence/manual', { skill_id: +$('ms').value, type: $('mt').value, level: $('ml').value, description: $('md').value }); toast(`${r.skill.name} is now ${r.skill.demonstrated} (confidence ${r.skill.confidence}%).`); await refresh(); VIEWS.evidence(); }
    catch (x) { $('merr').textContent = x.message; } };
  view.querySelectorAll('[data-del]').forEach((a) => a.onclick = async (e) => { e.preventDefault(); if (!a.dataset.sure) { a.dataset.sure = 1; a.textContent = 'Click again to delete'; return; }
    try { await API.req('DELETE', '/api/evidence/' + a.dataset.del); toast('Evidence deleted.'); await refresh(); VIEWS.evidence(); } catch (x) { toast(x.message, true); } });
};

VIEWS.reports = async () => {
  const [r, d] = await Promise.all([API.get('/api/reports'), API.get('/api/dashboard')]);
  const st = d.stats, pr = r.practice, solved = pr.challenges_solved;
  view.innerHTML = `${head('Progress Reports', 'Assessment history, practice activity and readiness, from your stored results.', '<a class="btn ghost sm" href="#passport">Skill Passport</a>')}
  <div class="grid g4">${tile(st.assessments, 'assessments completed')}${tile(st.avg_assessment === null ? 'None yet' : st.avg_assessment + '%', 'average assessment score')}${tile(pr.accepted, 'accepted submissions')}${tile(pr.submissions ? Math.round(100 * pr.accepted / pr.submissions) + '%' : '-', 'submission success rate')}</div>
  <div class="grid g2" style="margin-top:1rem"><div class="card"><h2>Assessment scores over time</h2>${r.trend.length ? '<canvas id="t1" height="200"></canvas>' : empty('Complete an assessment to see your trend.')}</div>
  <div class="card"><h2>Skills: latest vs best</h2>${r.skills.length ? '<canvas id="t2" height="200"></canvas>' : empty('No assessed skills yet.')}</div>
  <div class="card"><h2>Exercises solved</h2>${(solved.Beginner || solved.Intermediate || solved.Advanced || pr.quiz_solved) ? '<canvas id="t3" height="200"></canvas>' : empty('Solve a Practice Lab exercise to start this chart.')}</div>
  <div class="card"><h2>Career readiness</h2><canvas id="t4" height="200"></canvas></div></div>
  <div class="card" style="margin-top:1rem"><h2>Assessment history</h2>${r.attempts.length ? `<div class="scroll-x"><table class="tbl"><tr><th>Date</th><th>Skill</th><th>Level</th><th>Score</th><th>Status</th><th></th></tr>${r.attempts.map((h) => `<tr><td>${esc(h.date)}</td><td>${esc(h.skill)}</td><td>${esc(h.difficulty)}</td><td>${h.pct === null ? '-' : h.pct + '%'}</td><td>${esc(h.status)}</td><td><a href="#center/${h.status === 'in_progress' ? 'exam' : 'report'}/${h.id}">${h.status === 'in_progress' ? 'Resume' : 'Full report'}</a></td></tr>`).join('')}</table></div>` : empty('No assessments yet.')}</div>`;
  chart('t1', { type: 'line', data: { labels: r.trend.map((x) => x.label.split(',')[0]), datasets: [{ label: 'Score %', data: r.trend.map((x) => x.pct), borderColor: '#7C5CFC', backgroundColor: 'rgba(124,92,252,.2)', fill: true, tension: .3 }] }, options: { scales: { y: { min: 0, max: 100 } }, plugins: { tooltip: { callbacks: { afterLabel: (c) => r.trend[c.dataIndex].skill } } } } });
  chart('t2', { type: 'bar', data: { labels: r.skills.map((x) => x.skill), datasets: [{ label: 'Latest', data: r.skills.map((x) => x.latest), backgroundColor: '#38BDF8' }, { label: 'Best', data: r.skills.map((x) => x.best), backgroundColor: '#7C5CFC' }] }, options: { scales: { y: { min: 0, max: 100 } } } });
  chart('t3', { type: 'doughnut', data: { labels: ['Beginner coding', 'Intermediate coding', 'Advanced coding', 'Quiz questions'], datasets: [{ data: [solved.Beginner || 0, solved.Intermediate || 0, solved.Advanced || 0, pr.quiz_solved], backgroundColor: ['#22C55E', '#38BDF8', '#F59E0B', '#A78BFA'] }] } });
  chart('t4', { type: 'bar', data: { labels: d.careers.map((c) => c.career), datasets: [{ data: d.careers.map((c) => c.readiness), backgroundColor: '#7C5CFC' }] }, options: { indexAxis: 'y', scales: { x: { min: 0, max: 100 } }, plugins: { legend: { display: false } } } });
};

async function recommendationsHtml() {
  const r = await API.get('/api/recommendations');
  return `<div class="card" style="margin-bottom:1rem"><h2>My Learning Roadmap: what to do next</h2>${r.notice ? `<div class="banner">${esc(r.notice)}</div>` : ''}
  <p class="small muted" style="max-width:none">Based on: ${esc(r.basis.join(' · '))}.</p>
  <div class="grid g2"><div><h3>Practise next: ${esc(r.next_skill.name)}</h3><p class="small">${esc(r.next_skill.reason)}</p>
    ${r.exercises.length ? `<div class="small muted">${esc(r.exercise_level)} exercises</div>${r.exercises.map((e) => `<a class="row-link" href="#practice/${e.category}/${e.type}/${e.id}"><span>${fmt(e.title)}</span><span class="tag">${esc(e.kind)}</span></a>`).join('')}` : '<p class="muted small">You have solved everything available at your level. Try an assessment.</p>'}</div>
  <div>${r.topics.length ? `<h3>Topics to improve</h3>${r.topics.map((t) => `<p class="small" style="margin:.2rem 0"><b>${esc(t.skill)}: ${esc(t.topic)}</b> <span class="muted">${t.score}% last quiz</span> <a href="#practice/${t.category}">Practise</a></p>`).join('')}` : '<h3>Topics to improve</h3><p class="muted small">No weak topics recorded yet.</p>'}
    <h3 style="margin-top:1rem">Suggested activities</h3>${r.activities.length ? `<ul style="margin:.3rem 0;padding-left:1.1rem">${r.activities.map((a) => `<li class="small">${esc(a)}</li>`).join('')}</ul>` : '<p class="muted small">None right now.</p>'}
    ${r.projects.length ? `<h3 style="margin-top:1rem">Project ideas${r.career ? ' for ' + esc(r.career) : ''}</h3><ul style="margin:.3rem 0;padding-left:1.1rem">${r.projects.map((a) => `<li class="small">${esc(a)}</li>`).join('')}</ul>` : ''}</div></div></div>`;
}
