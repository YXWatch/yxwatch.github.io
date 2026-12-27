// Brands people know better than the company name on the SEC list.
const BRANDS = {google:'GOOGL', youtube:'GOOGL', facebook:'META', instagram:'META', whatsapp:'META'};

// The SEC list is roughly ordered by company size, so ties keep big companies first.
export function searchCompanies(companies, text, limit = 8) {
  const s = text.trim().toLowerCase();
  if (!s) return [];
  const brand = s.length >= 4 ? Object.entries(BRANDS).find(([b]) => b.startsWith(s))?.[1] : null;
  const rank = c => {
    const t = c.ticker.toLowerCase(), n = c.name.toLowerCase();
    if (t === s) return 0;
    if (c.ticker === brand) return 1;
    if (n.startsWith(s)) return 2;
    if (t.startsWith(s)) return 3;
    return n.includes(s) ? 4 : null;
  };
  return companies.map(c => [rank(c), c]).filter(x => x[0] !== null).sort((a, b) => a[0] - b[0]).slice(0, limit).map(x => x[1]);
}

// One list for the portfolio: stocks, ETFs and coins, each labelled with its type.
export function searchAssets(companies, coins, text, limit = 8) {
  const s = text.trim().toLowerCase();
  if (!s) return [];
  const stocks = searchCompanies(companies, s, limit).map(c => ({...c, type:c.etf ? 'etf' : 'stock', rank:c.ticker.toLowerCase() === s ? 0 : 2}));
  const exact = c => c.ticker.toLowerCase() === s || c.name.toLowerCase() === s;
  // Tokens that imitate a share are left out: they are easily mistaken for the real stock.
  const crypto = coins.filter(c => !/xstock|tokeni[sz]ed/i.test(c.name)).filter(c => exact(c) || c.name.toLowerCase().startsWith(s)).map(c => ({...c, type:'crypto', rank:exact(c) ? 1 : 3}))
    .sort((a, b) => a.rank - b.rank).slice(0, 3);
  return [...stocks, ...crypto].sort((a, b) => a.rank - b.rank).slice(0, limit);
}
