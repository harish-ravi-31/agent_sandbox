const state = { config: null };
let clusterDefs = null;

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

async function loadConfig() {
  state.config = await api('/config');
  render();
}

async function loadClusters() {
  clusterDefs = await api('/clusters');
  renderClusters();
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
  api('/suggestions').then(({ suggestions }) => {
    const existing = new Set(state.config.folders.map(f => f.path));
    const root = document.getElementById('folders');
    suggestions.filter(s => !existing.has(s.path)).forEach(s => {
      const row = document.createElement('div');
      row.className = 'folder';
      row.style.opacity = 0.7;
      row.innerHTML = `<code>${s.path}</code> <em>${s.reason}</em>
        <button data-path="${s.path}" class="sug-add">+ add</button>`;
      root.appendChild(row);
    });
    root.querySelectorAll('.sug-add').forEach(b => {
      b.onclick = () => { state.config.folders.push({ path: b.dataset.path, write: false }); render(); };
    });
  }).catch(() => {});
}

function renderClusters() {
  const root = document.getElementById('clusters');
  if (!root || !clusterDefs || !state.config) return;
  root.innerHTML = '';
  for (const [key, def] of Object.entries(clusterDefs)) {
    const enabled = state.config.clusters[key]?.enabled;
    const box = document.createElement('div');
    box.className = `cluster ${key}`;
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px">
        <strong>${def.label}</strong>
        <label style="margin-left:auto"><input type="checkbox" data-key="${key}" class="cluster-toggle" ${enabled?'checked':''}> allow all</label>
      </div>
      <ul>${def.commands.map(c => `<li><code>${c.cmd}</code> — <em>${c.desc}</em></li>`).join('')}</ul>
    `;
    root.appendChild(box);
  }
  root.querySelectorAll('.cluster-toggle').forEach(el => {
    el.onchange = () => { state.config.clusters[el.dataset.key].enabled = el.checked; };
  });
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
    root.innerHTML = '';
    entries.slice().reverse().forEach(e => {
      const line = document.createElement('div');
      line.className = e.decision || '';
      const ts = new Date(e.ts || 0).toLocaleTimeString();
      line.textContent = `[${ts}] ${e.sessionId || '?'} · ${e.tool || '?'} · ${e.decision || '?'} · ${e.reason || ''}`;
      root.appendChild(line);
    });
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

let askOpen = null;
async function pollPending() {
  try {
    const { items } = await api('/pending');
    if (items.length && !askOpen) {
      askOpen = items[0];
      document.getElementById('ask-body').textContent =
        `${askOpen.sessionId} · ${askOpen.tool} · ${JSON.stringify(askOpen.input)}`;
      document.getElementById('ask-modal').style.display = 'flex';
    } else if (!items.length && askOpen) {
      askOpen = null;
      document.getElementById('ask-modal').style.display = 'none';
    }
  } catch {}
}
async function resolveAsk(decision) {
  if (!askOpen) return;
  await api('/resolve', { method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({ id: askOpen.id, decision }) });
  askOpen = null;
  document.getElementById('ask-modal').style.display = 'none';
}
document.getElementById('ask-allow').onclick = () => resolveAsk('allow');
document.getElementById('ask-deny').onclick  = () => resolveAsk('deny');
setInterval(pollPending, 1000);

loadConfig()
  .then(loadClusters)
  .then(() => { refreshSessions(); refreshAudit(); setInterval(refreshSessions, 2000); setInterval(refreshAudit, 3000); });
