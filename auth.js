window.PUBLIC_PAGE = true;
const form = document.getElementById('authForm');
if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('err'), btn = form.querySelector('button[type=submit]');
    err.textContent = ''; err.classList.remove('okmsg');
    const body = Object.fromEntries(new FormData(form));
    if (body.confirm !== undefined && body.confirm !== body.password) { err.textContent = 'Passwords do not match.'; return; }
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Please wait...';
    try {
      const res = await API.post(form.dataset.action, body);
      if (form.dataset.action.endsWith('/forgot')) { err.classList.add('okmsg'); err.textContent = res.message; }
      else location.href = res.user.onboarded ? '/dashboard.html' : '/onboarding.html';
    } catch (x) { err.textContent = x.message; }
    btn.disabled = false; btn.textContent = label;
  });
}
const demo = document.getElementById('demoFill');
if (demo) demo.addEventListener('click', () => {
  form.email.value = 'alex@demo.intellitwin.app'; form.password.value = 'Demo@1234'; form.requestSubmit();
});
