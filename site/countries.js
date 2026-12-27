// Turns the SEC's address wording into the country names the map uses.
const US = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const ALIASES = {'Korea, Republic of':'South Korea', 'Russian Federation':'Russia', 'Czech Republic':'Czechia', 'Taiwan, Province of China':'Taiwan'};

export function countryFromSec(address) {
  const code = address?.stateOrCountry, text = address?.stateOrCountryDescription || address?.country;
  if (US.has(code)) return 'United States';
  if (!text) return null;
  return ALIASES[text] ?? text.split(',').pop().trim();
}
