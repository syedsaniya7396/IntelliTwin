/* Gap analyzer, Multi-career twin, Impact analyzer, Roadmap */
const lst = (arr, none) => arr && arr.length ? `<ul style="margin:.3rem 0;padding-left:1.1rem">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="muted small">${none || 'None.'}</p>`;
let gapCareer = null;

VIEWS.gap = async () => {
  const d = await API.get('/api/gap' + (gapCareer ? '?career_id=' + gapCareer : ''));
  gapCareer = d.career_id;
  view.innerHTML = `${head('Skill Gap Analyzer', 'Required skill levels for a career compared with what your evidence demonstrates.',
    `<select id="gc" aria-label="Target career" style="width:auto">${d.careers.map((c) => `<option value="${c.id}" ${c.id === d.career_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`)}
  <div class="grid g-main"><div class="card"><h2>Required vs current</h2><canvas id="gr" height="260" aria-label="Radar chart of required and current skill scores"></canvas></div>
  <div class="card"><div style="display:flex;gap:1.2rem;align-items:center;flex-wrap:wrap">${ring(d.readiness)}<div><b>${d.hours} study hours</b><div class="small muted">estimated to close all gaps (about ${d.weeks} weeks at your weekly hours)</div></div></div>
  <h2 style="margin-top:1rem">Recommendations</h2>${lst(d.recommendations, 'You meet every expected level. Add stronger evidence to raise confidence.')}
  <button class="btn" id="mk">Generate roadmap for ${esc(d.career)}</button></div></div>
  <div class="grid g2" style="margin-top:1rem">${d.skills.map((s) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(s.skill)}</h3><span class="badge ${s.gap === 0 ? 'ok' : s.has_evidence ? 'warn' : 'info'}">${s.gap === 0 ? 'Meets requirement' : s.has_evidence ? 'Needs improvement' : 'Missing evidence'}</span></div>
    ${barRow('Current vs required', Math.min(100, Math.round(s.current / s.required * 100)), `${s.current}/${s.required}`)}<div class="small muted">Gap ${s.gap} points · confidence ${s.confidence}% · ${esc(s.freshness)}</div></div>`).join('')}</div>`;
  chart('gr', { type: 'radar', data: { labels: d.skills.map((s) => s.skill), datasets: [{ label: 'Required', data: d.skills.map((s) => s.required), borderColor: '#F59E0B', backgroundColor: 'rgba(245,158,11,.1)' }, { label: 'Demonstrated', data: d.skills.map((s) => s.current), borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,.25)' }] }, options: radarOpts });
  $('gc').onchange = (e) => { gapCareer = +e.target.value; VIEWS.gap(); };
  $('mk').onclick = async () => { try { await API.post('/api/roadmap/generate', { career_id: d.career_id, hours_per_week: state.dash.profile.hours_per_week }); toast('Roadmap created.'); await refresh(); go('roadmap'); } catch (e) { toast(e.message, true); } };
};

let cmpIds = null;
VIEWS.careers = async () => {
  const all = (await API.get('/api/careers')).items;
  if (!cmpIds) { cmpIds = all.filter((c) => c.goal).map((c) => c.id); if (cmpIds.length < 3) cmpIds = all.slice(0, 3).map((c) => c.id); }
  view.innerHTML = `${head('Multi-Career Twin', 'Your current twin, simulated against each career. Pick two to five careers to compare side by side.')}
  <div class="card"><div class="chips" id="cp">${all.map((c) => `<label class="chip"><input type="checkbox" value="${c.id}" ${cmpIds.includes(c.id) ? 'checked' : ''} style="width:auto"> ${esc(c.name)}</label>`).join('')}</div>
  <div class="err" id="cerr" role="alert"></div><button class="btn" id="cb">Compare careers</button></div><div id="co" style="margin-top:1rem"></div>`;
  const run = async () => {
    cmpIds = [...view.querySelectorAll('#cp input:checked')].map((i) => +i.value); $('cerr').textContent = '';
    if (cmpIds.length < 2) { $('cerr').textContent = 'Select at least two careers.'; return; }
    $('co').innerHTML = '<div class="skel"></div>';
    try {
      const r = await API.get('/api/careers/compare?ids=' + cmpIds.join(','));
      $('co').innerHTML = `<div class="grid ${r.careers.length === 2 ? 'g2' : 'g3'}">${r.careers.map((c) => `<div class="card skill"><div class="top2"><h2 style="margin:0">${esc(c.career)}</h2><span class="badge info">${c.readiness}% ready</span></div>
        <div class="bar"><i style="width:${c.readiness}%"></i></div><div class="small muted">${esc(c.description)}</div>
        <div><b>Effort:</b> about ${c.hours} h (${c.weeks} weeks)</div><div><b>Already strong:</b> ${esc(c.met.map((s) => s.skill).join(', ') || 'none yet')}</div>
        <div><b>To improve:</b> ${esc(c.improve.map((s) => s.skill).join(', ') || 'none')}</div><div><b>Missing evidence:</b> ${esc(c.missing.map((s) => s.skill).join(', ') || 'none')}</div>
        <details><summary>Project ideas</summary>${lst(c.projects)}</details><details><summary>Risks and challenges</summary>${lst(c.risks)}</details></div>`).join('')}</div>
      <div class="card" style="margin-top:1rem"><h2>Readiness comparison</h2><canvas id="cc" height="110" aria-label="Bar chart of career readiness"></canvas><p class="small muted">${esc(r.assumptions)}</p></div>
      <div class="card" style="margin-top:1rem"><h2>Alternative careers that use your skills</h2>${r.alternatives.length ? `<div class="list">${r.alternatives.map((a) => `<div class="it"><b>${esc(a.career)}</b> · ${a.readiness}% ready<div class="small muted">Reuses: ${esc(a.shared.join(', '))}</div></div>`).join('')}</div>` : '<p class="muted">No other careers share your current strengths yet.</p>'}</div>`;
      chart('cc', { type: 'bar', data: { labels: r.careers.map((c) => c.career), datasets: [{ label: 'Readiness %', data: r.careers.map((c) => c.readiness), backgroundColor: ['#7C5CFC', '#38BDF8', '#A78BFA', '#22C55E', '#F59E0B'] }] }, options: { scales: { y: { min: 0, max: 100 } }, plugins: { legend: { display: false } } } });
    } catch (e) { $('co').innerHTML = ''; $('cerr').textContent = e.message; }
  };
  $('cb').onclick = run; run();
};

VIEWS.impact = async () => {
  const all = (await API.get('/api/careers')).items, goals = all.filter((c) => c.goal);
  const from = (goals[0] || all[0]), to = goals.find((c) => c.id !== from.id) || all.find((c) => c.id !== from.id);
  const sel = (id, v) => `<select id="${id}">${all.map((c) => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
  view.innerHTML = `${head('Career Decision Impact Analyzer', 'What changes if you choose one career instead of another?')}
  <div class="card"><div class="grid g2" style="gap:0 1rem"><div class="field"><label for="fa">If I was heading for</label>${sel('fa', from.id)}</div><div class="field"><label for="fb">What happens if I choose</label>${sel('fb', to.id)}</div></div>
  <div class="err" id="ierr" role="alert"></div><button class="btn" id="ib">Analyze decision</button></div><div id="io" style="margin-top:1rem"></div>`;
  $('ib').onclick = async () => {
    $('ierr').textContent = '';
    try {
      const r = await API.post('/api/careers/impact', { from_id: +$('fa').value, to_id: +$('fb').value });
      $('io').innerHTML = `<div class="card"><h2>In plain language</h2><p>${esc(r.explanation)}</p></div>
      <div class="grid g2" style="margin-top:1rem"><div class="card"><h2>Advantages</h2>${lst(r.advantages)}<h2>Challenges</h2>${lst(r.challenges)}</div>
      <div class="card"><h2>Skills you already have for ${esc(r.to.career)}</h2>${lst(r.have, 'None at the expected level yet.')}<h2>Additional skills required</h2>${lst(r.extra)}<h2>Transferable skills</h2>${lst(r.transferable)}</div>
      <div class="card"><h2>Roadmap changes</h2><p>Study effort changes by <b>${r.hours_delta >= 0 ? '+' : ''}${r.hours_delta} hours</b>.</p>${r.dropped.length ? `<p class="small">Lower priority: ${esc(r.dropped.join(', '))}</p>` : ''}</div>
      <div class="card"><h2>Project recommendations</h2>${lst(r.projects)}</div></div><p class="small muted">${esc(r.assumptions)}</p>`;
    } catch (e) { $('ierr').textContent = e.message; }
  };
  $('ib').click();
};

VIEWS.roadmap = async () => {
  const [{ roadmap: rm }, careers] = await Promise.all([API.get('/api/roadmap'), API.get('/api/careers')]);
  const hrs = rm ? rm.hours_per_week : state.dash.profile.hours_per_week, cur = rm ? rm.career_id : (careers.items.find((c) => c.goal) || careers.items[0]).id;
  const recs = await recommendationsHtml();
  view.innerHTML = `${head('Learning Roadmap', 'Recommendations from your real results, plus a four-week plan from your skill gaps. Finishing tasks logs practice time; assessments, practice and projects are what add evidence.')}${recs}
  <form class="card" id="rf"><div class="grid g3" style="gap:0 1rem"><div class="field"><label for="rc">Career</label><select id="rc">${careers.items.map((c) => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
  <div class="field"><label for="rh">Hours per week</label><input id="rh" type="number" min="1" max="80" value="${hrs}"></div><div class="field" style="align-self:end"><button class="btn">${rm ? 'Regenerate roadmap' : 'Generate roadmap'}</button></div></div>
  ${rm ? '<p class="small muted">Regenerating replaces your current roadmap.</p>' : ''}<div class="err" id="rerr" role="alert"></div></form>
  ${rm ? `<div class="card" style="margin-top:1rem"><h2>${esc(rm.title)}: ${rm.progress}% complete (${rm.completed}/${rm.total})</h2><div class="bar"><i style="width:${rm.progress}%"></i></div></div>
  ${rm.weeks.map((w) => `<div class="card" style="margin-top:1rem"><h2>Week ${w.week} <span class="muted small">${esc(w.goal)} · ${w.done}/${w.tasks.length} done</span></h2>${w.tasks.map((t) => `<label class="task ${t.completed ? 'done' : ''}"><input type="checkbox" data-t="${t.id}" ${t.completed ? 'checked disabled' : ''}>
    <span class="tt"><b>${esc(t.title)}</b><br><span class="small muted">${esc(t.type)} · ${t.minutes} min${t.due ? ' · due ' + esc(t.due) : ''}</span></span>${t.type === 'assess' && !t.completed ? `<button type="button" class="btn ghost sm" data-a="${t.skill_id}" style="margin-left:auto">Take test</button>` : ''}</label>`).join('')}</div>`).join('')}` : `<div class="card" style="margin-top:1rem">${empty('No roadmap yet. Choose a career and generate one.')}</div>`}`;
  $('rf').onsubmit = async (e) => { e.preventDefault(); $('rerr').textContent = '';
    try { await API.post('/api/roadmap/generate', { career_id: +$('rc').value, hours_per_week: $('rh').value }); toast('Roadmap created.'); await refresh(); VIEWS.roadmap(); } catch (x) { $('rerr').textContent = x.message; } };
  view.querySelectorAll('[data-t]').forEach((c) => c.onchange = async () => { try { await API.post(`/api/roadmap/tasks/${c.dataset.t}/complete`); toast('Task completed. Practice time logged.'); await refresh(); VIEWS.roadmap(); } catch (x) { toast(x.message, true); c.checked = false; } });
  view.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { state.autoStart = { skill_id: +b.dataset.a, mode: 'adaptive' }; go('assessment'); });
};
