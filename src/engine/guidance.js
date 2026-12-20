/* src/engine/guidance.js — corredor livre e orientação de desvio (puro). */
import { phrase } from './risk.js';

function overlapsThird(box, x0, x1){
  const left = box[0], right = box[0] + box[2];
  return right > x0 && left < x1;
}

// Está no caminho? O objeto cruza o terço central da imagem (por onde a
// pessoa anda). Objeto só lateral não é lido em voz — não vai ser esbarrado
// seguindo em frente, e falar tudo só confunde.
export function inPath(d, sw){
  const w = Number(sw) || 0;
  if(!w || !d || !Array.isArray(d.bbox) || d.bbox.length < 3) return false;
  const left = d.bbox[0], right = d.bbox[0] + d.bbox[2];
  return right > w / 3 && left < (2 * w) / 3;
}

export function pathObjects(dets, sw){
  return (dets || []).filter(d => inPath(d, sw));
}

// Considera só obstáculos com risco >= 1. Divide a imagem em três faixas e
// informa se a frente (centro) está livre e para que lado desviar.
export function corridor(dets, sw){
  const w = Number(sw) || 0;
  const third = w / 3;
  let leftBlocked = false, centerBlocked = false, rightBlocked = false;
  for(const d of (dets || [])){
    if(!d || (d.risk || 0) < 1) continue;
    const b = d.bbox;
    if(!Array.isArray(b) || b.length < 3) continue;
    if(overlapsThird(b, 0, third)) leftBlocked = true;
    if(overlapsThird(b, third, 2 * third)) centerBlocked = true;
    if(overlapsThird(b, 2 * third, w)) rightBlocked = true;
  }
  const front = !centerBlocked, left = !leftBlocked, right = !rightBlocked;
  const suggestion = front ? 'front' : left ? 'left' : right ? 'right' : 'stop';
  return { front, left, right, suggestion };
}

export function guidanceSpeech(dets, sw){
  const risky = (dets || []).some(d => d && (d.risk || 0) >= 1);
  if(!risky) return '';
  const c = corridor(dets, sw);
  if(c.suggestion === 'left') return 'Desvie para a esquerda.';
  if(c.suggestion === 'right') return 'Desvie para a direita.';
  if(c.suggestion === 'stop') return 'Pare. Sem passagem à frente.';
  return '';
}

// Fala completa de um alerta: atenção (risco >= 1) + frase do objeto +
// urgência (TTC) + ação conforme o corredor livre. Risco 0 fica só informativo,
// sem ordem de desvio; sem passagem vira "Pare", nunca um desvio chutado.
export function alertSpeech(d, dets, sw, opts = {}){
  if(!d) return '';
  const urgent = !!(opts && opts.urgent);
  const risk = Number.isFinite(opts && opts.risk) ? opts.risk : (urgent ? 2 : (d.risk || 0));
  const eff = { ...d, risk };
  const list = (dets && dets.length) ? dets.map(x => (x === d ? eff : x)) : [eff];
  let msg = (risk >= 1 ? 'Atenção. ' : '') + phrase(eff);
  if(urgent) msg += ' Aproximando rápido.';
  const guide = guidanceSpeech(list, sw);
  if(guide) msg += ' ' + guide;
  return msg;
}

// Até `max` obstáculos de risco, sem repetir classe+direção.
export function alertsFor(dets, max = 2){
  const seen = new Set();
  const out = [];
  const sorted = (dets || [])
    .filter(d => d && (d.risk || 0) >= 1)
    .slice()
    .sort((a, b) => (b.risk - a.risk) || ((b.score || 0) - (a.score || 0)));
  for(const d of sorted){
    const key = d.cls + '|' + d.dir;
    if(seen.has(key)) continue;
    seen.add(key);
    out.push(d);
    if(out.length >= max) break;
  }
  return out;
}
