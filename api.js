const API = {
  async req(method, url, body) {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await r.json(); } catch (_) {}
    if (r.status === 401 && !window.PUBLIC_PAGE) { location.href = '/login.html'; }
    if (!r.ok) throw new Error(data.error || 'Request failed. Try again.');
    return data;
  },
  get: (u) => API.req('GET', u),
  post: (u, b) => API.req('POST', u, b || {}),
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 4500);
}
window.VIEWS = {};
