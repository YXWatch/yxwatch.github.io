// The portfolio as a file, so it can be moved to another phone, browser or address.
import {isHolding} from './store.js';

export const makeBackup = (holdings, follows, show, sold) => JSON.stringify({app:'yxwatch', version:1, holdings, follows, show, sold}, null, 1);

export function readBackup(text) {
  try {
    const v = JSON.parse(text);
    if (v?.app !== 'yxwatch' || !Array.isArray(v.holdings)) return null;
    return {show:typeof v.show === 'string' ? v.show : null, holdings:v.holdings.filter(isHolding), sold:Array.isArray(v.sold) ? v.sold : [], follows:(Array.isArray(v.follows) ? v.follows : []).filter(x => typeof x === 'string')};
  } catch { return null; }
}
