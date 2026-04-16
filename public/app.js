const state = { config: null };

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

async function loadConfig() {
  state.config = await api('/config');
  render();
}

async function saveConfig() {
  await api('/config', { method: 'POST', headers: { 'content-type': 'application/json' },
                         body: JSON.stringify(state.config) });
  flash('Saved');
}

function flash(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;right:20px;bottom:20px;background:#111;color:#fff;padding:10px 16px;border-radius:6px;z-index:99';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}

function render() {
  renderMode();
  renderFolders();
  renderClusters();
  renderAlwaysBlocked();
  renderNetwork();
}

function renderMode() {
  document.getElementById('mode-autonomous').classList.toggle('on', state.config.mode === 'autonomous');
  document.getElementById('mode-interactive').classList.toggle('on', state.config.mode === 'interactive');
}

function renderFolders() {
  const root = document.getElementById('folders');
  root.innerHTML = '';
  state.config.folders.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'folder';
    row.innerHTML = `
      <code>${f.path}</code>
      <select data-idx="${i}" class="folder-mode">
        <option value="ro" ${f.write ? '' : 'selected'}>read only</option>
        <option value="rw" ${f.write ? 'selected' : ''}>read + write</option>
      </select>
      <button data-idx="${i}" class="danger folder-del">remove</button>
    `;
    root.appendChild(row);
  });
  root.querySelectorAll('.folder-mode').forEach(sel => {
    sel.onchange = () => { state.config.folders[+sel.dataset.idx].write = sel.value === 'rw'; };
  });
  root.querySelectorAll('.folder-del').forEach(btn => {
    btn.onclick = () => { state.config.folders.splice(+btn.dataset.idx, 1); render(); };
  });
}

function renderClusters() {
  const root = document.getElementById('clusters');
  root.innerHTML = '';
  const note = document.createElement('div');
  note.textContent = 'Clusters UI populated in next task.';
  root.appendChild(note);
}

function renderAlwaysBlocked() {
  const root = document.getElementById('always-blocked');
  root.innerHTML = '';
  state.config.alwaysBlockCommands.forEach((cmd, i) => {
    const row = document.createElement('div');
    row.innerHTML = `<code>${cmd}</code> <button data-idx="${i}" class="danger block-del">x</button>`;
    root.appendChild(row);
  });
  root.querySelectorAll('.block-del').forEach(btn => {
    btn.onclick = () => { state.config.alwaysBlockCommands.splice(+btn.dataset.idx, 1); render(); };
  });
}

function renderNetwork() {
  const root = document.getElementById('network');
  root.innerHTML = '';
  const n = state.config.network;
  const policy = document.createElement('div');
  policy.innerHTML = ['none','allowlist','any'].map(p =>
    `<label style="margin-right:12px"><input type="radio" name="netp" value="${p}" ${n.policy===p?'checked':''}> ${p}</label>`
  ).join('');
  policy.querySelectorAll('input').forEach(el => {
    el.onchange = () => { n.policy = el.value; };
  });
  root.appendChild(policy);
  const al = document.createElement('div');
  al.innerHTML = `<div style="margin-top:8px">Allowed: ${n.allowedDomains.map(d=>`<code>${d}</code>`).join(' ')}</div>`;
  root.appendChild(al);
}

async function refreshSessions() {
  try {
    const { sessions } = await api('/sessions');
    document.getElementById('session-count').textContent = `● ${sessions.length} session${sessions.length===1?'':'s'} connected`;
  } catch { document.getElementById('session-count').textContent = '● server unreachable'; }
}

async function refreshAudit() {
  const root = document.getElementById('audit');
  try {
    const { entries } = await api('/audit?n=50');
    root.innerHTML = entries.slice().reverse().map(e =>
      `<div class="${e.decision}">[${new Date(e.ts).toLocaleTimeString()}] ${e.sessionId} · ${e.tool} · ${e.decision} · ${e.reason}</div>`
    ).join('');
  } catch { root.textContent = 'unreachable'; }
}

document.getElementById('save').onclick = saveConfig;
document.getElementById('mode-autonomous').onclick = () => { state.config.mode = 'autonomous'; render(); };
document.getElementById('mode-interactive').onclick = () => { state.config.mode = 'interactive'; render(); };
document.getElementById('add-folder').onclick = () => {
  const p = document.getElementById('new-folder-path').value.trim();
  if (p) { state.config.folders.push({ path: p, write: false }); document.getElementById('new-folder-path').value=''; render(); }
};
document.getElementById('add-block').onclick = () => {
  const p = document.getElementById('new-block').value.trim();
  if (p) { state.config.alwaysBlockCommands.push(p); document.getElementById('new-block').value=''; render(); }
};

loadConfig().then(() => { refreshSessions(); refreshAudit(); setInterval(refreshSessions, 2000); setInterval(refreshAudit, 3000); });
