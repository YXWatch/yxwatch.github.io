// The notifications card: turns Web Push on and off for this device.
import {t, lang} from './i18n.js';

const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const post = (path, body) => fetch(path, {method:'POST', body:JSON.stringify(body)}).then(r => r.ok ? r.json() : Promise.reject(r.status));
const saved = () => { try { return JSON.parse(localStorage.getItem('yx.push')) ?? {}; } catch { return {}; } };

// Keeps the server's list of followed stocks up to date.
export async function syncPush(tickers) {
  const s = saved();
  if (!s.on) return;
  const sub = await (await navigator.serviceWorker?.ready)?.pushManager.getSubscription();
  if (sub) await post('/push/on', {endpoint:sub.endpoint, lang, tickers, words:s.words, briefing:s.briefing}).catch(() => {});
}

export function notifyCard({el, mine, render}) {
  const s = saved();
  const said = el('p', {className:'help', role:'status'});
  if (!('PushManager' in window) || !('Notification' in window))
    return el('div', {className:'card'}, el('p', {className:'help', textContent:t('To get notifications on iPhone: open this site in Safari, tap Share, then Add to Home Screen, and open it from there.')}));
  const words = el('input', {value:(s.words ?? []).join(', '), autocomplete:'off', placeholder:t('Words to watch in headlines, e.g. layoffs, recall'), ariaLabel:t('Words to watch in headlines, e.g. layoffs, recall')});
  const briefing = el('input', {type:'checkbox', checked:s.briefing !== false});
  const on = el('button', {type:'button', textContent:s.on ? t('Save') : t('Turn on notifications')});
  on.onclick = async () => {
    try {
      // Asked first, while the tap still counts for Safari.
      if (await Notification.requestPermission() !== 'granted') return said.textContent = t('Notifications are blocked. Allow them in your phone’s settings.');
      const reg = await navigator.serviceWorker.ready;
      const {key} = await fetch('/push/key').then(r => r.ok ? r.json() : Promise.reject(r.status));
      const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:bytes(key)});
      const next = {on:true, briefing:briefing.checked, words:words.value.split(',').map(w => w.trim()).filter(Boolean)};
      await post('/push/on', {endpoint:sub.endpoint, lang, tickers:mine, words:next.words, briefing:next.briefing});
      localStorage.setItem('yx.push', JSON.stringify(next));
      render();
    } catch { said.textContent = t('Notifications could not be turned on. Try again later.'); }
  };
  const off = !s.on ? null : el('button', {type:'button', textContent:t('Turn off')});
  if (off) off.onclick = async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await post('/push/off', {endpoint:sub.endpoint}).catch(() => {}); await sub.unsubscribe(); }
    localStorage.removeItem('yx.push');
    render();
  };
  return el('div', {className:'card add'}, el('p', {className:'help', textContent:s.on ? t('Notifications are on for this device.') : t('Get told about new filings, expected reports and a morning briefing. Your followed tickers are then stored on the server so it knows what to send.')}),
    el('label', {className:'check'}, briefing, ` ${t('Morning briefing and Sunday recap')}`), words, el('div', {className:'chips'}, on, off), said);
}
