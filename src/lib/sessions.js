export function createSessions() {
  const map = new Map();

  function register({ sessionId, cwd, pid, startedAt }) {
    if (!sessionId) throw new Error('sessionId required');
    map.set(sessionId, {
      sessionId, cwd, pid,
      startedAt: startedAt || Date.now(),
      lastSeen: Date.now()
    });
  }

  function deregister(sessionId) { map.delete(sessionId); }
  function get(sessionId) { return map.get(sessionId); }
  function list() { return Array.from(map.values()); }
  function touch(sessionId) {
    const s = map.get(sessionId);
    if (s) s.lastSeen = Date.now();
  }

  return { register, deregister, get, list, touch };
}
