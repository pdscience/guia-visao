export function registerSW(){
  if(!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(r => {
      r.onupdatefound = () => {
        const n = r.installing;
        n.onstatechange = () => {
          if(n.state === 'installed' && navigator.serviceWorker.controller){
            window.__SW_UPDATE__ = true;
            window.dispatchEvent(new CustomEvent('guia:sw-update'));
          }
        };
      };
    }).catch(() => {});
  });
}

export function setOfflineUI(state, off){
  if(state && state.chip) state.chip.offline = !!off;
  if(state) state.offline = !!off;
}

/* ---------- instalação como PWA (convite só na primeira abertura) ---------- */
export const INSTALL_SEEN_KEY = 'guia-visao-install-seen';
let deferredInstallPrompt = null;

function defaultNav(){ try{ return typeof navigator !== 'undefined' ? navigator : undefined; }catch(e){ return undefined; } }
function defaultWin(){ try{ return typeof window !== 'undefined' ? window : undefined; }catch(e){ return undefined; } }
function defaultStorage(){ try{ return typeof localStorage !== 'undefined' ? localStorage : undefined; }catch(e){ return undefined; } }

export function isStandalone(nav, win){
  const n = nav === undefined ? defaultNav() : nav;
  const w = win === undefined ? defaultWin() : win;
  try{
    if(w && typeof w.matchMedia === 'function' && w.matchMedia('(display-mode: standalone)').matches) return true;
    if(n && n.standalone === true) return true;
  }catch(e){}
  return false;
}

export function isiOS(nav){
  const n = nav === undefined ? defaultNav() : nav;
  try{
    if(!n) return false;
    if(/iphone|ipad|ipod/i.test(n.userAgent || '')) return true;
    return n.platform === 'MacIntel' && (n.maxTouchPoints || 0) > 1;
  }catch(e){ return false; }
}

export function installSeen(storage){
  const s = storage === undefined ? defaultStorage() : storage;
  try{ return !!(s && s.getItem(INSTALL_SEEN_KEY)); }catch(e){ return false; }
}

export function markInstallSeen(storage){
  const s = storage === undefined ? defaultStorage() : storage;
  try{ if(s) s.setItem(INSTALL_SEEN_KEY, '1'); }catch(e){}
}

export function captureInstallPrompt(e){
  try{ if(e && typeof e.preventDefault === 'function') e.preventDefault(); }catch(err){}
  deferredInstallPrompt = e || null;
  return deferredInstallPrompt;
}

export async function promptInstall(){
  const d = deferredInstallPrompt;
  deferredInstallPrompt = null;
  if(!d || typeof d.prompt !== 'function') return { outcome: 'unavailable' };
  try{
    await d.prompt();
    const choice = await d.userChoice;
    return { outcome: (choice && choice.outcome) || 'dismissed' };
  }catch(e){ return { outcome: 'error' }; }
}

// 'prompt' (Chrome/Android/desktop com o evento capturado), 'ios' (instrução
// manual no Safari) ou null (já instalado, já visto, ou sem como instalar).
export function installHintKind(opts = {}){
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const nav = opts.nav === undefined ? defaultNav() : opts.nav;
  const win = opts.win === undefined ? defaultWin() : opts.win;
  if(isStandalone(nav, win)) return null;
  if(installSeen(storage)) return null;
  const hasPrompt = opts.hasPrompt === undefined ? !!deferredInstallPrompt : !!opts.hasPrompt;
  if(hasPrompt) return 'prompt';
  if(isiOS(nav)) return 'ios';
  return null;
}

export function hasDeferredInstallPrompt(){
  return !!deferredInstallPrompt;
}

// Caminho manual (botão permanente na Ajuda): ignora o "já visto" do convite
// de primeira abertura. 'installed' | 'prompt' | 'ios' | 'manual'
export function installOptionKind(opts = {}){
  const nav = opts.nav === undefined ? defaultNav() : opts.nav;
  const win = opts.win === undefined ? defaultWin() : opts.win;
  if(isStandalone(nav, win)) return 'installed';
  const hasPrompt = opts.hasPrompt === undefined ? !!deferredInstallPrompt : !!opts.hasPrompt;
  if(hasPrompt) return 'prompt';
  if(isiOS(nav)) return 'ios';
  return 'manual';
}

export function initInstallPrompt(onChange){
  const notify = (kind) => { try{ if(onChange) onChange(kind); }catch(e){} };
  try{
    window.addEventListener('beforeinstallprompt', (e) => {
      captureInstallPrompt(e);
      notify(installHintKind());
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      markInstallSeen();
      notify(null);
    });
  }catch(e){}
  return installHintKind();
}
