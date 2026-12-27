let memory = null; // used when the browser blocks storage

export function getFollows() {
  if (memory) return [...memory];
  try {
    const v = JSON.parse(localStorage.getItem('yx.follows'));
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}

export function toggleFollow(ticker) {
  const list = getFollows();
  const next = list.includes(ticker) ? list.filter(t => t !== ticker) : [...list, ticker];
  try { localStorage.setItem('yx.follows', JSON.stringify(next)); memory = null; }
  catch { memory = next; }
  return next;
}
