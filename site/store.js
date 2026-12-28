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
// Practice mode keeps a second, pretend portfolio next to the real one.
export const practising = () => { try { return localStorage.getItem('yx.mode') === 'practice'; } catch { return false; } };
export const setPractice = on => { try { localStorage.setItem('yx.mode', on ? 'practice' : ''); held = null; } catch {} };
const slot = real => !real && practising() ? 'yx.practice' : 'yx.holdings';
const soldSlot = real => !real && practising() ? 'yx.practice.sold' : 'yx.sold';
export function getSold(real = false) {
  try { const v = JSON.parse(localStorage.getItem(soldSlot(real))); return Array.isArray(v) ? v.filter(x => text(x.ticker) && positive(x.shares) && positive(x.buy) && positive(x.sell)) : []; }
  catch { return []; }
}
export function saveSold(list, real = false) { try { localStorage.setItem(soldSlot(real), JSON.stringify(list)); } catch {} }
const positive = n => typeof n === 'number' && n > 0;
const text = s => typeof s === 'string' && s.length > 0;
export const isHolding = h => h && text(h.ticker) && positive(h.buy) && positive(h.shares) && (h.price === null || positive(h.price))
  && (h.kind !== 'crypto' || text(h.id)) && (h.kind !== 'own' || text(h.country));

export function getHoldings(real = false) {
  if (held) return held.map(h => ({...h}));
  try {
    const v = JSON.parse(localStorage.getItem(slot(real)));
    return Array.isArray(v) ? v.filter(isHolding) : [];
  } catch { return []; }
}

export function saveHoldings(list, real = false) {
  try { localStorage.setItem(slot(real), JSON.stringify(list)); held = null; }
  catch { held = list; }
}


export function saveFollows(list) {
  try { localStorage.setItem('yx.follows', JSON.stringify(list)); memory = null; }
  catch { memory = list; }
}
