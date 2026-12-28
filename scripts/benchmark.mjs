// Monthly total returns of an S&P 500 fund (SPY) from its SEC fund reports, for "what if I had bought the index".
const CIK = '884394';

export function monthsEnding(date) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  return [2, 1, 0].map(back => new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7));
}

export async function updateBenchmark({get, getText, previous, wait}) {
  const old = await previous('benchmark.json');
  const months = {...old?.months};
  let asOf = old?.asOf ?? '';
  const recent = (await get(`https://data.sec.gov/submissions/CIK${CIK.padStart(10, '0')}.json`))?.filings?.recent;
  for (const [i, form] of (recent?.form ?? []).entries()) {
    if (form !== 'NPORT-P') continue;
    const date = recent.reportDate[i];
    // Original reports only; newest come first.
    if (monthsEnding(date).every(m => m in months)) continue;
    await wait(150);
    const xml = await getText(`https://www.sec.gov/Archives/edgar/data/${CIK}/${recent.accessionNumber[i].replaceAll('-', '')}/primary_doc.xml`);
    const row = xml?.match(/<monthlyTotReturn [^>]*>/)?.[0];
    const values = [1, 2, 3].map(n => Number(row?.match(new RegExp(`rtn${n}="([^"]+)"`))?.[1]));
    if (!values.every(Number.isFinite)) continue;
    monthsEnding(date).forEach((m, n) => { months[m] = values[n]; });
    if (date > asOf) asOf = date;
  }
  return asOf ? {asOf, months} : null;
}
