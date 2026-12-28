// Plain words for the numbered items in a company's 8-K report. Listed by importance.
export const ITEMS = {
  '1.03':'Bankruptcy or receivership', '4.02':'Earlier accounts can no longer be relied on', '3.01':'Notice about staying listed on the exchange',
  '2.01':'Bought or sold a business', '5.01':'Change in who controls the company', '5.02':'Leadership or board change', '4.01':'New auditor',
  '1.01':'Signed a major agreement', '1.02':'Ended a major agreement', '2.02':'Results announced', '2.05':'Restructuring or job cuts costs',
  '2.06':'Wrote down the value of assets', '1.05':'Cyber security incident', '2.03':'Took on new debt', '3.02':'Sold new shares privately',
  '5.03':'Changed its rules', '5.07':'Shareholder vote results', '7.01':'Information for investors', '8.01':'Other news'
};
export const eventLabels = items => {
  const codes = String(items ?? '').split(',');
  return Object.keys(ITEMS).filter(c => codes.includes(c)).slice(0, 2).map(c => ITEMS[c]);
};
export const WARNINGS = {late:'Said a report will be filed late', '1.03':ITEMS['1.03'], '3.01':ITEMS['3.01'], '4.01':ITEMS['4.01'], '4.02':ITEMS['4.02']};
