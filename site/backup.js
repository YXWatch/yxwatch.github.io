// The portfolio as a file, so it can be moved to another phone, browser or address.
import {isHolding} from './store.js';

export const makeBackup = (holdings, follows) => JSON.stringify({app:'yxwatch', version:1, holdings, follows}, null, 1);

export function readBackup(text) {
  try {
    const v = JSON.parse(text);
    if (v?.app !== 'yxwatch' || !Array.isArray(v.holdings)) return null;
    return {holdings:v.holdings.filter(isHolding), follows:(Array.isArray(v.follows) ? v.follows : []).filter(x => typeof x === 'string')};
  } catch { return null; }
}
