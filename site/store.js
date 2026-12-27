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

let held = null; // used when the browser blocks storage
const positive = n => typeof n === 'number' && n > 0;
const text = s => typeof s === 'string' && s.length > 0;
export const isHolding = h => h && text(h.ticker) && positive(h.buy) && positive(h.shares) && (h.price === null || positive(h.price))
  && (h.kind !== 'crypto' || text(h.id)) && (h.kind !== 'own' || text(h.country));

export function getHoldings() {
  if (held) return held.map(h => ({...h}));
  try {
    const v = JSON.parse(localStorage.getItem('yx.holdings'));
    return Array.isArray(v) ? v.filter(isHolding) : [];
  } catch { return []; }
}

export function saveHoldings(list) {
  try { localStorage.setItem('yx.holdings', JSON.stringify(list)); held = null; }
  catch { held = list; }
}


export function saveFollows(list) {
  try { localStorage.setItem('yx.follows', JSON.stringify(list)); memory = null; }
  catch { memory = list; }
}
