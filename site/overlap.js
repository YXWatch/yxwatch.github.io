// How much two funds hold in common: for every shared security, the smaller of its two weights.
export function overlap(a, b, limit = 10) {
  const inB = new Map(b.all.map(([id, weight]) => [id, weight]));
  const shared = a.all.filter(([id]) => inB.has(id)).map(([id, weight, name]) => ({name, a:weight, b:inB.get(id)}));
  const percent = Math.round(shared.reduce((s, x) => s + Math.max(0, Math.min(x.a, x.b)), 0) * 10) / 10;
  shared.sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b));
  return {percent, count:shared.length, shared:shared.slice(0, limit)};
}
