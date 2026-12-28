// The industry a company reports to the SEC (a SIC code), grouped into a few plain names. First match wins.
const GROUPS = [
  ['Health', [[2830,2836],[3840,3851],[8000,8099],[8731,8731]]],
  ['Technology', [[3570,3579],[3660,3699],[3820,3829],[7370,7379]]],
  ['Communication and media', [[2700,2799],[4800,4899],[7310,7319],[7800,7999]]],
  ['Real estate', [[6500,6599],[6798,6798]]],
  ['Finance', [[6000,6499],[6700,6799]]],
  ['Energy', [[1200,1399],[2900,2999]]],
  ['Utilities', [[4900,4999]]],
  ['Consumer', [[100,999],[2000,2399],[2500,2599],[2840,2844],[3100,3199],[3630,3659],[3710,3716],[3900,3999],[5000,5999],[7000,7099],[7200,7299],[7500,7599],[8200,8299]]],
  ['Materials', [[1000,1199],[1400,1499],[2400,2499],[2600,2699],[2800,2899],[3000,3399]]],
  ['Industry and transport', [[1500,1799],[3400,3799],[4000,4799],[7300,7399],[8700,8799]]]
];

export function sector(sic) {
  const n = Number(sic);
  return n ? GROUPS.find(([, ranges]) => ranges.some(([from, to]) => n >= from && n <= to))?.[0] ?? 'Other' : null;
}
