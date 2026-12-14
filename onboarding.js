(async () => {
  let cat;
  try { cat = await API.get('/api/catalog'); } catch (_) { return; }
  const $ = (id) => document.getElementById(id);
  $('skills').innerHTML = cat.skills.map((s) => `<label class="chk"><input type="checkbox" data-id="${s.id}">${esc(s.name)}
    <select aria-label="Level for ${esc(s.name)}">${cat.levels.map((l) => `<option>${l}</option>`).join('')}</select></label>`).join('');
  $('careers').innerHTML = cat.careers.map((c) => `<label class="chk"><input type="checkbox" value="${esc(c.name)}">${esc(c.name)}</label>`).join('');
  $('loading').hidden = true; $('body').hidden = false;
  $('ob').addEventListener('submit', async (e) => {
    e.preventDefault(); $('err').textContent = '';
    const skills = [...document.querySelectorAll('#skills .chk')].filter((l) => l.querySelector('input').checked)
      .map((l) => ({ skill_id: +l.querySelector('input').dataset.id, level: l.querySelector('select').value }));
    const career_goals = [...document.querySelectorAll('#careers input:checked')].map((i) => i.value);
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Creating...';
    try {
      await API.post('/api/profile/onboarding', { education: $('education').value, institution: $('institution').value,
        hours_per_week: $('hours').value, interests: $('interests').value, skills, career_goals });
      location.href = '/dashboard.html';
    } catch (x) { $('err').textContent = x.message; btn.disabled = false; btn.textContent = 'Create my twin'; }
  });
})();
