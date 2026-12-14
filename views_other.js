/* Proof engine, Projects, Mentor, Analytics, Passport, Settings */
const VERDICT = { 'Aligned': 'ok', 'Over-claimed': 'warn', 'Unsupported claim': 'warn', 'Under-claimed': 'info', 'Not claimed': 'info', 'No data': 'info' };
const catalog = async () => state.catalog || (state.catalog = await API.get('/api/catalog'));
const skillOpts = (cat) => cat.skills.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

VIEWS.proof = async () => {
  const [p, assess, cat, certs] = await Promise.all([API.get('/api/proof'), API.get('/api/assessments'), catalog(), API.get('/api/certificates')]);
  const can = new Set(assess.items.map((a) => a.skill_id)), val = { Beginner: 30, Intermediate: 60, Advanced: 85 };
  view.innerHTML = `${head('Skill Proof Engine', 'What you claim, what the evidence supports, and how sure the twin is.')}
  <div class="card" style="margin-bottom:1rem"><p class="small muted" style="margin:0">${esc(p.note)}</p></div>
  <div class="grid g2">${p.skills.map((s) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(s.name)}</h3><span class="badge ${VERDICT[s.verdict]}">${esc(s.verdict)}</span></div>
    <div class="small muted">Claimed: ${esc(s.claimed || 'not claimed')} · Demonstrated: <b style="color:var(--text)">${esc(s.demonstrated)}</b> · Status: ${esc(s.status)}</div>
    <div class="bar" title="Demonstrated score with claimed level marker"><i style="width:${s.score}%"></i>${s.claimed ? `<b style="left:${val[s.claimed]}%"></b>` : ''}</div>
    <div class="small muted">Bar: demonstrated ${s.score}/100 · marker: claimed level · confidence ${s.confidence}%</div>
    ${s.message ? `<div class="small" style="color:var(--warn)">${esc(s.message)}</div>` : ''}
    <details><summary>Evidence (${s.evidence.length})</summary>${s.evidence.map((e) => `<div class="ev">${esc(e.type)} · ${e.score}/100 · ${esc(e.description || '')} · ${esc(e.date)}${e.type === 'certificate' ? ' · unverified' : ''}</div>`).join('') || '<p class="small muted">No evidence yet.</p>'}</details>
    <div>${can.has(s.skill_id) ? `<button class="btn sm" data-a="${s.skill_id}">Prove it with an assessment</button>` : '<a class="btn ghost sm" href="#projects">Add a project as evidence</a>'}</div></div>`).join('')}</div>
  <div class="grid g2" style="margin-top:1rem"><form class="card" id="cf"><h2>Add a certificate</h2><p class="small muted">Stored as self-reported and never marked verified.</p>
  <div class="field"><label for="ct">Title</label><input id="ct"></div><div class="grid g2" style="gap:0 1rem"><div class="field"><label for="cs">Skill</label><select id="cs">${skillOpts(cat)}</select></div><div class="field"><label for="ci">Issuer</label><input id="ci"></div></div>
  <div class="field"><label for="cu">Credential link (optional)</label><input id="cu" placeholder="https://"></div><div class="err" id="cerr" role="alert"></div><button class="btn sm">Add certificate</button></form>
  <div class="card"><h2>Your certificates</h2>${certs.items.map((c) => `<p class="small"><b>${esc(c.title)}</b> · ${esc(c.skill || '')} · ${esc(c.issuer || 'issuer not stated')}<br><span class="badge warn">${esc(c.status)}</span></p>`).join('') || '<p class="muted">None yet.</p>'}</div></div>`;
  view.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { state.autoStart = { skill_id: +b.dataset.a, mode: 'adaptive' }; go('assessment'); });
  $('cf').onsubmit = async (e) => { e.preventDefault(); $('cerr').textContent = '';
    try { await API.post('/api/certificates', { title: $('ct').value, skill_id: +$('cs').value, issuer: $('ci').value, credential_url: $('cu').value }); toast('Certificate added as unverified evidence.'); await refresh(); VIEWS.proof(); } catch (x) { $('cerr').textContent = x.message; } };
};

let projTab = 'mine', reviewing = null;
VIEWS.projects = async () => {
  const cat = await catalog();
  view.innerHTML = `${head('Project Intelligence', 'Add a project, review the skills we find, and confirm them to add evidence to your twin.')}
  <div class="tabs">${[['mine', 'My projects'], ['add', 'Add project'], ['est', 'Difficulty estimator'], ['team', 'Team matcher']].map(([k, l]) => `<button class="tab ${projTab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div><div id="pt"></div>`;
  view.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { projTab = b.dataset.tab; VIEWS.projects(); });
  const box = $('pt');
  if (projTab === 'add') {
    box.innerHTML = `<form class="card" id="pf" style="max-width:720px"><div class="field"><label for="pn">Project title</label><input id="pn"></div>
    <div class="field"><label for="pd">Description</label><textarea id="pd" rows="4" placeholder="What did you build, and how?"></textarea></div>
    <div class="grid g2" style="gap:0 1rem"><div class="field"><label for="pt2">Technologies used</label><input id="pt2" placeholder="Java, MySQL"></div><div class="field"><label for="pg">GitHub repository link</label><input id="pg" placeholder="https://github.com/owner/repo"></div></div>
    <div class="field"><label for="pdoc">Documentation (.txt or .md, optional)</label><input id="pdoc" type="file" accept=".txt,.md"></div><p class="small muted">Skills are found by keyword analysis of your text${'' } (and an AI model when an API key is set). Repository contents are not fetched.</p>
    <div class="err" id="perr" role="alert"></div><button class="btn">Analyze project</button></form>`;
    $('pf').onsubmit = async (e) => { e.preventDefault(); $('perr').textContent = ''; const fd = new FormData();
      fd.append('title', $('pn').value); fd.append('description', $('pd').value); fd.append('technologies', $('pt2').value); fd.append('github_url', $('pg').value); if ($('pdoc').files[0]) fd.append('doc', $('pdoc').files[0]);
      const b = e.target.querySelector('button'); b.disabled = true;
      try { const r = await fetch('/api/projects', { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not save the project.');
        reviewing = j.project.id; projTab = 'mine'; toast('Project analyzed. Review the skills below.'); VIEWS.projects(); } catch (x) { $('perr').textContent = x.message; b.disabled = false; } };
  } else if (projTab === 'est') {
    box.innerHTML = `<form class="card" id="ef" style="max-width:720px"><h2>Estimate a proposed project</h2><div class="field"><label for="ed">Describe the project</label><textarea id="ed" rows="3"></textarea></div>
    <div class="field"><label for="et">Technologies</label><input id="et"></div><div class="err" id="eerr" role="alert"></div><button class="btn">Estimate difficulty</button></form><div id="eo" style="margin-top:1rem"></div>`;
    $('ef').onsubmit = async (e) => { e.preventDefault(); $('eerr').textContent = '';
      try { const r = await API.post('/api/projects/estimate', { description: $('ed').value, technologies: $('et').value });
        $('eo').innerHTML = `<div class="card"><h2>${esc(r.size)} project · about ${r.hours} hours</h2><div class="list">${r.skills.map((s) => `<div class="it"><b>${esc(s.skill)}</b> <span class="badge ${s.prepared ? 'ok' : 'warn'}">${s.prepared ? 'Prepared' : 'Prerequisite gap'}</span> <span class="small muted">your score ${s.current}</span></div>`).join('') || '<p class="muted">No skills recognised. Add more detail.</p>'}</div>
        ${r.missing.length ? `<p>Learn first: <b>${esc(r.missing.join(', '))}</b></p>` : ''}<p class="small muted">${esc(r.assumptions)}</p></div>`; } catch (x) { $('eerr').textContent = x.message; } };
  } else if (projTab === 'team') {
    const t = await API.get('/api/teams');
    box.innerHTML = `<div class="card"><h2>Students with complementary skills</h2><p class="small muted">${esc(t.method)}${t.your_gaps.length ? ` Your target-career gaps: ${esc(t.your_gaps.join(', '))}.` : ''}</p>
    ${t.matches.length ? `<div class="grid g2">${t.matches.map((m) => `<div class="card skill"><div class="top2"><h3 style="margin:0">${esc(m.name)}</h3><span class="badge info">${m.match}% match</span></div><div class="small muted">${esc(m.education || '')}${m.demo ? ' · demo student' : ''}</div>
    <div class="small"><b>Brings:</b> ${esc(m.brings.join(', ') || 'none')}</div><div class="small"><b>Covers your gaps:</b> ${esc(m.covers_your_gaps.join(', ') || 'none')}</div><div class="small muted">Shared: ${esc(m.shared.join(', ') || 'none')}</div></div>`).join('')}</div>` : empty('No opted-in students yet. Enable discoverability in Settings to appear for others.')}</div>`;
  } else {
    const { items } = await API.get('/api/projects');
    box.innerHTML = items.length ? items.map((p) => `<div class="card" style="margin-bottom:1rem"><div class="top2" style="display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap"><div><h2 style="margin:0">${esc(p.title)}</h2><div class="small muted">${esc(p.technologies || '')} · ${esc(p.created)}${p.github_url ? ` · <a href="${esc(p.github_url)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ''}${p.doc_name ? ' · ' + esc(p.doc_name) : ''}</div></div>
      <button class="btn danger sm" data-del="${p.id}">Delete</button></div><p class="small">${esc(p.description)}</p>
      ${reviewing === p.id || p.skills.some((s) => !s.confirmed) ? `<form data-conf="${p.id}"><h3>Identified skills: confirm or correct</h3><div class="chips">${p.skills.map((s) => `<label class="chip"><input type="checkbox" value="${s.skill_id}" ${s.confirmed || reviewing === p.id ? 'checked' : ''} style="width:auto"> ${esc(s.name)} <span class="muted small">${Math.round(s.confidence * 100)}%</span></label>`).join('')}</div>
      <div class="field" style="margin-top:.8rem;max-width:300px"><label>Add a skill we missed</label><select data-extra><option value="">None</option>${cat.skills.filter((s) => !p.skills.some((x) => x.skill_id === s.id)).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <button class="btn sm">Confirm skills</button></form>` : `<div class="chips">${p.skills.filter((s) => s.confirmed).map((s) => `<span class="badge ok">${esc(s.name)}</span>`).join('') || '<span class="muted small">No confirmed skills.</span>'}</div><p><button class="btn ghost sm" data-re="${p.id}">Review skills</button></p>`}</div>`).join('') : `<div class="card">${empty('No projects yet. Add one to turn your work into evidence.', '<p><button class="btn" data-tab2>Add a project</button></p>')}</div>`;
    view.querySelectorAll('[data-tab2]').forEach((b) => b.onclick = () => { projTab = 'add'; VIEWS.projects(); });
    view.querySelectorAll('[data-re]').forEach((b) => b.onclick = () => { reviewing = +b.dataset.re; VIEWS.projects(); });
    view.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete'; return; } await API.req('DELETE', '/api/projects/' + b.dataset.del); toast('Project deleted.'); await refresh(); VIEWS.projects(); });
    view.querySelectorAll('[data-conf]').forEach((f) => f.onsubmit = async (e) => { e.preventDefault(); const ids = [...f.querySelectorAll('input:checked')].map((i) => +i.value); const ex = f.querySelector('[data-extra]').value; if (ex) ids.push(+ex);
      try { await API.post(`/api/projects/${f.dataset.conf}/skills`, { skill_ids: ids }); reviewing = null; toast('Skills confirmed. Your twin was updated.'); await refresh(); VIEWS.projects(); } catch (x) { toast(x.message, true); } });
  }
};

VIEWS.mentor = async () => {
  const h = await API.get('/api/mentor');
  view.innerHTML = `${head('AI Career Mentor', 'Answers are based on your digital twin.', `<span class="badge ${h.mode === 'live' ? 'ok' : 'warn'}">${h.mode === 'live' ? 'Live AI' : 'Demo mode: rule-based answers'}</span>`)}
  <div class="card" style="max-width:820px"><div class="chat" id="ch" aria-live="polite">${h.items.length ? h.items.map((m) => `<div class="msg ${m.role}">${esc(m.message)}</div>`).join('') : '<p class="muted">Ask a question below or tap a suggestion.</p>'}</div>
  <div class="chips" style="margin:.8rem 0">${h.suggestions.map((s) => `<button class="chip" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <form id="mf" style="display:flex;gap:.6rem"><input id="mi" placeholder="Ask your mentor" maxlength="800" aria-label="Message"><button class="btn">Send</button></form></div>`;
  const ch = $('ch'); ch.scrollTop = ch.scrollHeight;
  const send = async (text) => { if (!text.trim()) return; ch.insertAdjacentHTML('beforeend', `<div class="msg user">${esc(text)}</div><div class="msg assistant" id="typing">Thinking...</div>`); ch.scrollTop = ch.scrollHeight; $('mi').value = '';
    try { const r = await API.post('/api/mentor', { message: text }); $('typing').textContent = r.reply; } catch (x) { $('typing').textContent = x.message; } $('typing').removeAttribute('id'); ch.scrollTop = ch.scrollHeight; };
  $('mf').onsubmit = (e) => { e.preventDefault(); send($('mi').value); };
  view.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => send(b.dataset.q));
};

VIEWS.analytics = async () => {
  const [a, careers] = await Promise.all([API.get('/api/analytics'), API.get('/api/careers')]);
  const t = a.tiles;
  view.innerHTML = `${head('Career Analytics', 'Progress across assessments, projects, retention and readiness.')}
  <div class="grid g4">${tile(t.demonstrated_skills, 'skills demonstrated')}${tile(t.assessments, 'assessments completed')}${tile(t.projects, 'projects')}${tile(t.skills_improved, 'skills improved on retake')}
  ${tile(t.avg_confidence + '%', 'average confidence')}${tile(t.roadmap_progress === null ? 'None' : t.roadmap_progress + '%', 'roadmap completion')}${tile(a.weak_topics, 'weak topics')}${tile(a.readiness[0] ? a.readiness[0].readiness + '%' : '-', 'best career readiness')}</div>
  <div class="grid g2" style="margin-top:1rem"><div class="card"><h2>Career readiness</h2><canvas id="a1" height="200"></canvas></div><div class="card"><h2>Evidence by type</h2><canvas id="a2" height="200"></canvas></div>
  <div class="card"><h2>Weekly activity</h2><canvas id="a3" height="200"></canvas></div><div class="card"><h2>Knowledge retention trend</h2>${a.retention_trend.length ? '<canvas id="a4" height="200"></canvas>' : empty('Take a quiz to see retention trends.')}</div></div>
  <div class="card" style="margin-top:1rem"><h2>Learning outcome predictor</h2><p class="small muted">Compare weekly study schedules for a career. This is an estimate with stated assumptions, not a guarantee.</p>
  <select id="pc" style="max-width:280px" aria-label="Career">${careers.items.map((c) => `<option value="${c.id}" ${c.goal ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><div id="po" style="margin-top:1rem"></div></div>`;
  chart('a1', { type: 'bar', data: { labels: a.readiness.map((r) => r.career), datasets: [{ data: a.readiness.map((r) => r.readiness), backgroundColor: '#7C5CFC' }] }, options: { indexAxis: 'y', scales: { x: { min: 0, max: 100 } }, plugins: { legend: { display: false } } } });
  const ev = Object.entries(a.evidence_by_type); chart('a2', { type: 'doughnut', data: { labels: ev.map((e) => e[0]), datasets: [{ data: ev.map((e) => e[1]), backgroundColor: ['#7C5CFC', '#38BDF8', '#A78BFA', '#22C55E', '#F59E0B'] }] } });
  chart('a3', { type: 'bar', data: { labels: a.activity.map((w) => w.label), datasets: [{ data: a.activity.map((w) => w.count), backgroundColor: '#38BDF8' }] }, options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { precision: 0 } } } } });
  if (a.retention_trend.length) chart('a4', { type: 'line', data: { labels: a.retention_trend.map((x) => x.date), datasets: [{ data: a.retention_trend.map((x) => x.avg), borderColor: '#22C55E', tension: .3 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100 } } } });
  const pred = async () => { try { const p = await API.get('/api/analytics/predict?career_id=' + $('pc').value);
    $('po').innerHTML = `<p>${p.remaining_hours} study hours remain for <b>${esc(p.career)}</b>.</p><div class="scroll-x"><table class="tbl"><tr><th>Hours per week</th><th>Estimated weeks</th></tr>${p.schedules.map((s) => `<tr><td>${s.hours_per_week}</td><td><b>${s.weeks}</b></td></tr>`).join('')}</table></div>${lst(p.assumptions)}`; } catch (x) { $('po').textContent = x.message; } };
  $('pc').onchange = pred; pred();
};

VIEWS.passport = async () => {
  const r = await API.get('/api/passport');
  const link = r.token ? `${location.origin}/passport.html?t=${r.token}` : '';
  view.innerHTML = `${head('Digital Skill Passport', 'A shareable summary that separates assessment-supported skills from self-reported ones.',
    `<div style="display:flex;gap:.6rem;flex-wrap:wrap"><a class="btn" href="/api/passport/pdf" download>Download PDF</a><button class="btn ghost" id="sh">${r.shared ? 'Stop sharing link' : 'Create share link'}</button></div>`)}
  ${r.shared ? `<div class="card" style="margin-bottom:1rem"><label for="lk">Public link (anyone with it can view this passport)</label><div style="display:flex;gap:.6rem"><input id="lk" readonly value="${esc(link)}"><button class="btn ghost" id="cp">Copy</button></div></div>` : ''}${renderPassport(r.passport)}`;
  $('sh').onclick = async () => { try { await API.post('/api/passport/share', { enabled: !r.shared }); toast(r.shared ? 'Sharing stopped. The old link no longer works.' : 'Share link created.'); VIEWS.passport(); } catch (x) { toast(x.message, true); } };
  if ($('cp')) $('cp').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (_) { $('lk').select(); toast('Press Ctrl+C to copy.'); } };
};

VIEWS.settings = async () => {
  const s = await API.get('/api/settings');
  view.innerHTML = `${head('Settings', s.email)}<div class="grid g2"><form class="card" id="sf"><h2>Profile</h2>
  <div class="field"><label for="sn">Name</label><input id="sn" value="${esc(s.name)}"></div><div class="field"><label for="se">Education</label><input id="se" value="${esc(s.education || '')}"></div>
  <div class="field"><label for="si">Institution</label><input id="si" value="${esc(s.institution || '')}"></div><div class="field"><label for="sh2">Learning hours per week</label><input id="sh2" type="number" min="1" max="80" value="${s.hours_per_week}"></div>
  <div class="field"><label for="sin">Interests</label><input id="sin" value="${esc(s.interests || '')}"></div>
  <label>Career goals (first is your main goal)</label><div class="chips" id="sg">${s.careers.map((c) => `<label class="chip"><input type="checkbox" value="${esc(c)}" ${s.career_goals.includes(c) ? 'checked' : ''} style="width:auto"> ${esc(c)}</label>`).join('')}</div>
  <label class="chip" style="margin:1rem 0;display:flex"><input type="checkbox" id="sd" ${s.discoverable ? 'checked' : ''} style="width:auto"> Let other students find me in the Team Matcher (name, education and demonstrated skills only)</label>
  <div class="err" id="serr" role="alert"></div><button class="btn">Save settings</button></form>
  <div><form class="card" id="pw"><h2>Change password</h2><div class="field"><label for="pc1">Current password</label><input id="pc1" type="password" autocomplete="current-password"></div>
  <div class="field"><label for="pn1">New password</label><input id="pn1" type="password" autocomplete="new-password"></div><div class="err" id="perr" role="alert"></div><button class="btn ghost">Update password</button></form>
  <div class="card" style="margin-top:1rem"><h2>AI mode</h2><p><span class="badge ${s.ai_mode === 'live' ? 'ok' : 'warn'}">${s.ai_mode === 'live' ? 'Live' : 'Demo'}</span></p><p class="small muted">${s.ai_mode === 'live' ? 'The mentor and project analysis use your configured AI provider.' : 'No AI_API_KEY is set, so the mentor uses rule-based demo answers. Set a key in .env to enable live AI.'}</p></div></div></div>`;
  $('sf').onsubmit = async (e) => { e.preventDefault(); $('serr').textContent = '';
    const goals = [...view.querySelectorAll('#sg input:checked')].map((i) => i.value);
    try { await API.req('PUT', '/api/settings', { name: $('sn').value, education: $('se').value, institution: $('si').value, hours_per_week: $('sh2').value, interests: $('sin').value, career_goals: goals, discoverable: $('sd').checked });
      toast('Settings saved.'); state.dash = null; await refresh(); $('uname').textContent = first($('sn').value); } catch (x) { $('serr').textContent = x.message; } };
  $('pw').onsubmit = async (e) => { e.preventDefault(); $('perr').textContent = '';
    try { await API.post('/api/settings/password', { current: $('pc1').value, new: $('pn1').value }); toast('Password updated.'); $('pc1').value = $('pn1').value = ''; } catch (x) { $('perr').textContent = x.message; } };
};
