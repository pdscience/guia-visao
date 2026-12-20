const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

async function setupEnv(opts = {}) {
  globalThis.window = globalThis;
  globalThis.console = globalThis.console || { log(){}, warn(){}, error(){}, info(){}, debug(){} };

  const elements = new Map();
  const docListeners = {};
  const tracks = [];
  let gumCalls = 0;
  let now = 100000;
  const rafQueue = [];
  function makeEl(id){ if(!elements.has(id)) elements.set(id, {id, textContent:'', classList:{add(){},remove(){},toggle(){},contains(){return false;}}, style:{setProperty(){},removeProperty(){}}, setAttribute(){}, getAttribute(){return null;}, removeAttribute(){}, addEventListener(){}, dispatch(){}, click(){}, focus(){}, blur(){}, getContext(){return {clearRect(){},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},arc(){},arcTo(){},closePath(){},measureText(){return {width:10};},fillText(){},fillRect(){},save(){},restore(){},translate(){},setTransform(){},createLinearGradient(){return {addColorStop(){}};},createRadialGradient(){return {addColorStop(){}};}};}, play:async()=>{}, pause(){}, readyState:2, videoWidth:640, videoHeight:480, currentTime:1, clientWidth:400, clientHeight:800, width:0, height:0, value:'', checked:false, disabled:false, children:[] }); return elements.get(id); }
  globalThis.document = {
    body: makeEl('body'), activeElement: null, visibilityState: 'visible',
    addEventListener(type, fn){ (docListeners[type] = docListeners[type] || []).push(fn); },
    dispatch(type){ (docListeners[type] || []).forEach(fn => fn()); },
    querySelector(sel){ if(sel.startsWith('#')) return makeEl(sel.slice(1)); return null; },
    querySelectorAll(){ return []; },
    getElementById(id){ return makeEl(id); },
    createElement(){ return makeEl(null); },
  };

  Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {
    mediaDevices: { getUserMedia: async () => {
      gumCalls++;
      if(opts.gumError) throw opts.gumError;
      const handlers = {};
      const track = {
        kind:'video', readyState:'live', muted:false,
        stop(){ track.readyState = 'ended'; },
        addEventListener(type, fn){ (handlers[type] = handlers[type] || []).push(fn); },
        dispatch(type){ (handlers[type] || []).forEach(fn => fn()); },
        getCapabilities(){ return {}; },
        getSettings(){ return { facingMode:'environment' }; },
        applyConstraints: async () => {},
      };
      tracks.push(track);
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    } },
    wakeLock: { request: async () => ({ release(){} }) },
    vibrate: () => true,
    onLine: opts.onLine === undefined ? true : opts.onLine,
  } });

  const m = new Map();
  globalThis.localStorage = { getItem(k){return m.has(k)?m.get(k):null;}, setItem(k,v){m.set(k,String(v));}, removeItem(k){m.delete(k);} };
  globalThis.localStorage.setItem('guia-visao-prefs', JSON.stringify({ autoVoice: false, ...(opts.prefs||{}) }));

  globalThis.speechSynthesis = { speaking: false, getVoices(){ return [{name:'Voz PT',lang:'pt-BR'}]; }, addEventListener(){}, cancel(){}, speak(u){ if(u&&u.onend) u.onend(); } };
  globalThis.SpeechSynthesisUtterance = class { constructor(t){ this.text=t; this.volume=1; } };
  globalThis.AudioContext = class { constructor(){this.state='running';this.currentTime=0;this.destination={};} resume(){this.state='running';return Promise.resolve();} createOscillator(){return {type:'sine',frequency:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(n){return n;},start(){},stop(){},onended:null};} createGain(){return {gain:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(n){return n;}};} };
  globalThis.webkitAudioContext = globalThis.AudioContext;
  globalThis.ResizeObserver = class { observe(){} disconnect(){} };
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
  globalThis.cancelAnimationFrame = () => {};
  const advance = (ms) => { now += ms; };
  const flushRaf = () => { const q = rafQueue.splice(0); for(const cb of q) cb(now); return q.length; };
  const flushMicro = async () => {
    for(let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise(r => setTimeout(r, 0));
    for(let i = 0; i < 20; i++) await Promise.resolve();
  };
  const setVisibility = (v) => {
    globalThis.document.visibilityState = v;
    const hs = docListeners['visibilitychange'] || [];
    return Promise.all(hs.map(fn => fn()));
  };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.lucide = { createIcons(){} };
  globalThis.devicePixelRatio = 1;
  globalThis.tf = opts.tf || {};
  globalThis.cocoSsd = opts.cocoSsd || { load: async () => ({ detect: async () => [] }) };

  const { Safety } = await import('../src/engine/safety.js');
  const { Vigia } = await import('../src/engine/vigia.js');
  const { LABELS } = await import('../src/engine/labels.js');
  const { createSpeech } = await import('../src/core/speech.js');
  const { createVision } = await import('../src/core/vision.js');
  const { createController } = await import('../src/core/controller.js');
  globalThis.Safety = Safety; globalThis.Vigia = Vigia; globalThis.LABELS = LABELS;
  Vigia.init(LABELS);
  return {
    Safety, Vigia, LABELS, createSpeech, createVision, createController,
    tracks, advance, flushRaf, flushMicro, setVisibility,
    get gumCalls(){ return gumCalls; },
  };
}

async function makeState(overrides = {}){
  const { createState } = await import('../src/state/store.js');
  return createState(Object.assign({ autoVoice: false }, overrides));
}

function makeRefs(){
  return { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
}

const pause = (ms = 220) => new Promise(r => setTimeout(r, ms));

async function setupController(stateOverrides = {}, envOpts = {}){
  const env = await setupEnv(envOpts);
  const state = await makeState(stateOverrides);
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const ctrl = env.createController({ state, refs: makeRefs() });
  state.toastFn = () => {};
  return { env, state, ctrl, speeches };
}

test('controller: câmera negada fala o erro', async () => {
  const env = await setupEnv();
  const state = await makeState();
  globalThis.navigator = globalThis.navigator || {};
  globalThis.navigator.mediaDevices = globalThis.navigator.mediaDevices || {};
  globalThis.navigator.mediaDevices.getUserMedia = async () => { const e=new Error('denied'); e.name='NotAllowedError'; throw e; };
  const speeches=[];
  globalThis.speechSynthesis.speak = (u) => { if(u&&u.text&&u.text.trim()) speeches.push(u.text); if(u&&u.onend) u.onend(); };
  const cam = globalThis.document.querySelector('#cam') || globalThis.document.body;
  cam.readyState=2; cam.videoWidth=640; cam.videoHeight=480; cam.currentTime=1;
  const refs = { root: globalThis.document.body, video: cam, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = (m) => {};
  await ctrl.start('live');
  for(let i=0;i<5;i++){ await new Promise(r=>setTimeout(r,50)); }
  assert.ok(speeches.some(s=>/Permissão de câmera negada/i.test(s)), speeches.join(' | '));
  assert.strictEqual(state.running, false);
});

test('vigiar cachorro funciona depois do boot', async () => {
  const env = await setupEnv();
  env.Vigia.init({}); // linha de base: catálogo vazio, como no boot real
  const state = await makeState();
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  assert.strictEqual(env.Vigia.findByName('cachorro'), 'dog', 'controller deve inicializar o catálogo de vigia');
  ctrl.handleCommand('vigiar cachorro');
  await new Promise(r => setTimeout(r, 50));
  assert.ok(speeches.some(s => /entrou na lista de vigilância/i.test(s)), speeches.join(' | '));
  assert.strictEqual(env.Vigia.has('dog'), true);
});

test('track encerrado reseta stream, timer, botão e idle', async () => {
  const env = await setupEnv();
  const state = await makeState();
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  await ctrl.start('live');
  await env.flushMicro();
  const track = env.tracks[env.tracks.length - 1];
  assert.ok(track, 'track criado');
  track.dispatch('ended');
  await new Promise(r => setTimeout(r, 220));
  assert.strictEqual(state.running, false);
  assert.strictEqual(state.main.stop, false);
  assert.strictEqual(state.main.label, 'INICIAR');
  assert.strictEqual(state.idleVisible, true);
  assert.strictEqual(state.stream, null);
  assert.strictEqual(state.track, null);
  assert.strictEqual(state.timer, null);
  assert.ok(speeches.some(s => /câmera foi interrompida/i.test(s)), speeches.join(' | '));
});

test('permissão negada reseta app e mantém a UI em idle', async () => {
  const env = await setupEnv();
  const state = await makeState();
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const denied = new Error('denied'); denied.name = 'NotAllowedError';
  globalThis.navigator.mediaDevices.getUserMedia = async () => { throw denied; };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  await ctrl.start('live');
  await new Promise(r => setTimeout(r, 220));
  assert.strictEqual(state.running, false);
  assert.strictEqual(state.main.stop, false);
  assert.strictEqual(state.main.label, 'INICIAR');
  assert.strictEqual(state.idleVisible, true);
  assert.strictEqual(state.timer, null);
  assert.ok(speeches.some(s => /Permissão de câmera negada/i.test(s)), speeches.join(' | '));
  assert.ok(speeches.some(s => /não iniciou/i.test(s)), speeches.join(' | '));
  assert.ok(!speeches.some(s => /Boa caminhada/i.test(s)), 'não pode prometer caminhada: ' + speeches.join(' | '));
  assert.strictEqual(state.alert.title, 'Câmera indisponível');
  assert.strictEqual(state.alert.sub, 'DETECÇÃO NÃO INICIADA');
  assert.strictEqual(state.alert.icon, 'danger');
  assert.ok(!(state.telemetry || []).some(e => e.kind === 'STOP'), 'falha não deve logar STOP');
});

test('falha ao carregar modelo reseta app e mantém idle', async () => {
  const env = await setupEnv();
  const state = await makeState();
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  globalThis.cocoSsd = { load: async () => { throw new Error('model'); } };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = () => {};
  await ctrl.start('live');
  await new Promise(r => setTimeout(r, 220));
  assert.strictEqual(state.running, false);
  assert.strictEqual(state.main.stop, false);
  assert.strictEqual(state.main.label, 'INICIAR');
  assert.strictEqual(state.idleVisible, true);
  assert.strictEqual(state.timer, null);
  assert.ok(speeches.some(s => /Não foi possível carregar o modelo/i.test(s)), speeches.join(' | '));
  assert.strictEqual(state.alert.title, 'Modelo indisponível');
  assert.strictEqual(state.alert.sub, 'SEM MODELO');
  assert.ok(!(state.telemetry || []).some(e => e.kind === 'STOP'), 'falha não deve logar STOP');
});

test('estado pausado não mostra caminho livre', async () => {
  const { ctrl, state } = await setupController();
  ctrl.stopAll();
  assert.match(state.alert.title, /pausada/i);
  assert.strictEqual(state.alert.sub, 'SEM ANÁLISE');
  assert.ok(!/caminho livre/i.test(state.alert.title + ' ' + state.alert.sub));
});

test('describe parado não afirma caminho livre', async () => {
  const { ctrl, speeches } = await setupController();
  await ctrl.describe();
  await pause();
  assert.ok(speeches.some(s => /Detecção pausada/i.test(s)), speeches.join(' | '));
  assert.ok(!speeches.some(s => /Caminho livre/i.test(s)), speeches.join(' | '));
});

test('describe com frame fresco não promete caminho livre sem detecções', async () => {
  const { ctrl, state, speeches } = await setupController();
  state.running = true; state.mode = 'live'; state.modelReady = true;
  state.lastFrameTs = performance.now();
  await ctrl.describe();
  await pause();
  assert.ok(speeches.some(s => /não garante caminho livre/i.test(s)), speeches.join(' | '));
});

test('comando parar sem ativação pede confirmação e não para', async () => {
  const { ctrl, state, speeches } = await setupController();
  state.running = true; state.mode = 'live';
  ctrl.handleCommand('parar');
  await pause();
  assert.ok(speeches.some(s => /confirmar/i.test(s)), speeches.join(' | '));
  assert.strictEqual(state.running, true);
});

test('confirmar executa a parada', async () => {
  const { ctrl, state, speeches } = await setupController();
  state.running = true; state.mode = 'live';
  ctrl.handleCommand('parar');
  await pause(50);
  ctrl.handleCommand('confirmar parar');
  await pause();
  assert.strictEqual(state.running, false);
  assert.ok(speeches.some(s => /Detecção pausada/i.test(s)), speeches.join(' | '));
});

test('ativação por voz executa comando crítico sem confirmação', async () => {
  const { ctrl, state, speeches } = await setupController();
  state.running = true; state.mode = 'live';
  ctrl.handleCommand('guia visão parar');
  await pause();
  assert.strictEqual(state.running, false);
  assert.ok(!speeches.some(s => /confirmar/i.test(s)), speeches.join(' | '));
});

test('socorro sem ativação não aciona alarme antes da confirmação', async () => {
  const env = await setupEnv();
  const state = await makeState();
  const vibrations = [];
  globalThis.navigator.vibrate = (p) => { vibrations.push(p); return true; };
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const ctrl = env.createController({ state, refs: makeRefs() });
  state.toastFn = () => {};
  ctrl.handleCommand('socorro');
  await pause();
  assert.ok(speeches.some(s => /confirmar/i.test(s)), speeches.join(' | '));
  assert.strictEqual(vibrations.length, 0);
});

test('SOS aciona alarme local e informa que não faz chamadas', async () => {
  const env = await setupEnv();
  const state = await makeState();
  const vibrations = [];
  globalThis.navigator.vibrate = (p) => { vibrations.push(p); return true; };
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u && u.text && u.text.trim()) speeches.push(u.text); if(u && u.onend) u.onend(); };
  const ctrl = env.createController({ state, refs: makeRefs() });
  state.toastFn = () => {};
  ctrl.triggerSOS();
  await pause();
  assert.ok(speeches.some(s => /Nenhuma chamada foi feita/i.test(s)), speeches.join(' | '));
  assert.ok(vibrations.length > 0);
});

test('só anuncia detecção ativa depois do primeiro frame', async () => {
  const { env, ctrl, state, speeches } = await setupController();
  await ctrl.start('live');
  await env.flushMicro();
  assert.ok(!speeches.some(s => /Boa caminhada|Detecção ativa/i.test(s)), 'anunciou antes do frame: ' + speeches.join(' | '));
  assert.ok(!/caminho livre/i.test(state.alert.title));
  await env.flushRaf();
  await env.flushMicro();
  await pause();
  assert.ok(speeches.some(s => /Detecção ativa/i.test(s)), speeches.join(' | '));
  assert.match(state.alert.title, /Detecção ativa/i);
  assert.strictEqual(state.running, true);
});

test('câmera sem frames para a detecção em vez de continuar', async () => {
  const { env, ctrl, state, speeches } = await setupController();
  await ctrl.start('live');
  await env.flushMicro();
  await env.flushRaf();
  await env.flushMicro();
  assert.strictEqual(state.running, true);
  globalThis.document.body.readyState = 0;
  env.advance(3100);
  await env.flushRaf();
  env.advance(3100);
  await env.flushRaf();
  await pause();
  assert.strictEqual(state.running, false);
  assert.ok(speeches.some(s => /câmera foi interrompida/i.test(s)), speeches.join(' | '));
});

test('ocultar o app pausa e voltar retoma a detecção', async () => {
  const { env, ctrl, state } = await setupController();
  await ctrl.start('live');
  await env.flushMicro();
  await env.flushRaf();
  await env.flushMicro();
  assert.strictEqual(state.running, true);
  await env.setVisibility('hidden');
  await pause(20);
  assert.strictEqual(state.running, false);
  const before = env.gumCalls;
  await env.setVisibility('visible');
  await pause(50);
  assert.ok(env.gumCalls > before, 'deve readquirir a câmera ao voltar');
  assert.strictEqual(state.running, true);
});

test('controller smoke: handleCommand confirm-required', async () => {
  const env = await setupEnv();
  const state = await makeState({
    mode:'live', running:true,
    main:{pressed:true,label:'PARAR',stop:true},
    alert:{title:'x',sub:'y',tag:'z',icon:'ok',aria:'a',outline:'',dim:false},
    liveAlert:'hi', idleVisible:false, introVisible:false,
    freeSpeech:'Nenhum obstáculo reconhecido agora.',
  });
  const speeches=[];
  globalThis.speechSynthesis.speak = (u) => { if(u&&u.text&&u.text.trim()) speeches.push(u.text); if(u&&u.onend) u.onend(); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = (m) => {};
  ctrl.handleCommand('parar');
  for(let i=0;i<3;i++){ await new Promise(r=>setTimeout(r,50)); }
  assert.ok(speeches.some(s=>/confirmar/i.test(s)), speeches.join(' | '));
  assert.strictEqual(state.running, true);
});

test('controller: comando em maiúsculas/sem acento é reconhecido', async () => {
  const env = await setupEnv();
  const state = { mode:'live', running:true, pendingCmd:null, pendingAt:0, tts:true, rate:1, telemetry:[], alert:{title:'x',sub:'y',tag:'z',icon:'ok',aria:'a',outline:'',dim:false}, chip:{status:'PRONTO',fps:'-- FPS',offline:false}, main:{pressed:true,label:'PARAR',stop:true}, stats:{det:0,voice:0,vib:0,time:'00:00'}, liveAlert:'hi', vib:true, son:true, sens:1, knnOn:true, knnReady:false, knnCount:{}, lastDets:[], lastRaw:{n:0,top:'nada'}, personalHit:null, ttsErr:null, ttsNoVoiceLogged:false, inferErr:null, inferErrLogged:false, simItems:[], lastSpoke:0, lastVib:0, lastKey:'', stableKey:'', stableCount:0, lastPan:0, closeness:0, risk:0, noFrameSince:0, noFrameWarned:false, lastFree:true, lastFrameTs:0, lastVideoTime:0, lastVideoTimeAt:Date.now(), readyAnnounced:false, sessionT:0, timer:null, wake:null, inferBusy:false, modelReady:false, modelBase:null, stream:null, track:null, torchOn:false, listening:false, recog:null, small:null, sctx:null, sw:0, sh:0, actx:null, voiceCount:0, vibCount:0, detCount:0, frames:0, roadOff:0, simLast:0, vibrate:(p)=>{}, toastFn:(m)=>{}, speakStart:0, micPaused:false, ttsBusy:false, ttsQueue:null, speakSeq:0, micStop:null, voice:null, autoVoice:false, knnNames:{}, freeSpeech:'Nenhum obstáculo reconhecido agora.', prefs:{}, idleVisible:false, introVisible:false, sheet:null, toast:{text:'',show:false} };
  const speeches=[];
  globalThis.speechSynthesis.speak = (u) => { if(u&&u.text&&u.text.trim()) speeches.push(u.text); if(u&&u.onend) u.onend(); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  state.toastFn = (m) => {};
  ctrl.handleCommand('LISTA DE VIGILANCIA');
  for(let i=0;i<5;i++){ await new Promise(r=>setTimeout(r,100)); }
  assert.ok(speeches.some(s=>/lista de vigilância|vazia/i.test(s)), speeches.join(' | '));
});

test('vision delega perda de câmera ao controller', async () => {
  const env = await setupEnv();
  const state = { mode:'live', running:true, tts:false, rate:1, telemetry:[], vibrate:()=>{}, sens:1, freeSpeech:'x' };
  let called = null;
  state.onCameraLost = (r) => { called = r; };
  const speech = env.createSpeech(state);
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const vision = env.createVision(state, refs, speech);
  vision.onCameraLost('teste');
  assert.strictEqual(called, 'teste');
});


async function flushTicks(n = 8){ for(let i=0;i<n;i++) await new Promise(r=>setTimeout(r,0)); }

function liveTestState(extra = {}){
  return { mode:'idle', running:false, autoVoice:false, tts:true, rate:1, vib:true, son:true, sens:1, torchAuto:false, groundAuto:false,
    knnOn:true, knnReady:false, knnCount:{}, telemetry:[], alert:{title:'Detecção pausada',sub:'SEM ANÁLISE',tag:'PARADO',icon:'ok',aria:'Detecção pausada.',outline:'',dim:true},
    chip:{status:'PRONTO',fps:'-- FPS',offline:false}, main:{pressed:false,label:'INICIAR',stop:false}, stats:{det:0,voice:0,vib:0,time:'00:00'},
    prefs:{}, liveAlert:'', idleVisible:true, introVisible:true, sheet:null, toast:{text:'',show:false}, lastDets:[], lastRaw:{n:0,top:'nada'},
    personalHit:null, ttsErr:null, ttsNoVoiceLogged:false, inferErr:null, inferErrLogged:false, simItems:[], lastSpoke:0, lastVib:0, lastKey:'', stableKey:'', stableCount:0,
    lastPan:0, closeness:0, risk:0, noFrameSince:0, noFrameWarned:false, lastFree:true, lastFrameTs:0, lastVideoTime:0, lastVideoTimeAt:0,
    readyAnnounced:false, pendingCmd:null, pendingAt:0, sessionT:0, timer:null, wake:null, inferBusy:false, modelReady:true, modelBase:'lite_mobilenet_v2',
    stream:null, track:null, torchOn:false, listening:false, recog:null, small:null, sctx:null, sw:0, sh:0, actx:null, voiceCount:0, vibCount:0, detCount:0,
    frames:0, roadOff:0, simLast:0, toastFn:()=>{}, speakStart:0, micPaused:false, ttsBusy:false, ttsQueue:null, speakSeq:0, micStop:null, voice:null, voiceName:null,
    knnNames:{}, freeSpeech:'Nenhum obstáculo reconhecido agora. Isso não garante caminho livre; siga com cautela.', lastDetTs:Date.now(),
    lastTopBbox:null, lastTopCls:null, lastTopDist:null, lastTopTs:0, rateVal:'1.0×', sensVal:'NORMAL', prefMode:'live', startedOnce:false,
    resumeOnVisible:false, resumeMode:'live', sosFired:false, lastTap:0, lastPulse:0, riskColor:'#00FF41', myObstacles:[], myObstName:'', trainStatus:'PRONTO', training:false, ...extra };
}

async function startLiveHarness(env, state){
  // Node >=21: global navigator é getter-only — defineProperty instala o fake
  const fakeTrack = { kind:'video', readyState:'live', muted:false, stop(){ this.readyState='ended'; }, addEventListener(){}, getCapabilities(){ return {}; }, getSettings(){ return { facingMode:'environment' }; }, applyConstraints: async () => {} };
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] }) }, wakeLock: { request: async () => ({ release(){} }) }, vibrate: () => true, onLine: true }, configurable: true, writable: true });
  const speeches = [];
  globalThis.speechSynthesis.speak = (u) => { if(u&&u.text&&u.text.trim()) speeches.push(u.text); if(u&&u.onend) u.onend(); };
  const cam = globalThis.document.querySelector('#cam');
  cam.readyState = 2; cam.videoWidth = 640; cam.videoHeight = 480; cam.currentTime = 1;
  const rafQueue = [];
  globalThis.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
  // canvas falso do setupEnv não tem drawImage/getImageData: completa o fake
  const origCreate = globalThis.document.createElement.bind(globalThis.document);
  globalThis.document.createElement = (tag) => { const el = origCreate(tag); const origCtx = el.getContext.bind(el); el.getContext = (...a) => { const ctx = origCtx(...a); ctx.drawImage = () => {}; ctx.getImageData = () => ({ data: new Uint8ClampedArray(16) }); return ctx; }; return el; };
  const refs = { root: globalThis.document.body, video: cam, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  await ctrl.start('live');
  await flushTicks(12);
  async function stepRaf(){
    const cb = rafQueue.shift();
    assert.ok(cb, 'loopLive deve agendar o próximo frame via rAF');
    await cb();
    await flushTicks(4);
    await new Promise(r=>setTimeout(r,200)); // fala interrupt sai ~120ms depois
  }
  return { ctrl, speeches, cam, stepRaf };
}

test('watchdog: frame congelado anuncia perda de câmera e para a detecção', async () => {
  const env = await setupEnv();
  let fakeNow = 100000;
  globalThis.performance.now = () => fakeNow;
  const state = liveTestState({ model: { detect: async () => [] } });
  const h = await startLiveHarness(env, state);
  await h.stepRaf();
  assert.strictEqual(state.running, true);
  fakeNow += 3001; // currentTime continua 1: imagem congelada
  await h.stepRaf();
  assert.ok(h.speeches.some(s => /câmera foi interrompida/i.test(s)), h.speeches.join(' | '));
  assert.strictEqual(state.running, false);
});

test('watchdog: inferência falhando repetidamente anuncia erro e para (nunca fica DETECTANDO mudo)', async () => {
  const env = await setupEnv();
  let fakeNow = 200000;
  globalThis.performance.now = () => fakeNow;
  const state = liveTestState({ model: { detect: async () => { throw new Error('tf boom'); } } });
  const h = await startLiveHarness(env, state);
  for(let i=0;i<4;i++){ fakeNow += 250; await h.stepRaf(); if(!state.running) break; }
  assert.ok(h.speeches.some(s => /detecção falhou/i.test(s)), h.speeches.join(' | '));
  assert.strictEqual(state.running, false);
  assert.match(state.chip.status, /ERRO/i);
});

test('watchdog: detect travado (nunca resolve) anuncia erro em vez de congelar mudo', async () => {
  const env = await setupEnv();
  let fakeNow = 300000;
  globalThis.performance.now = () => fakeNow;
  const state = liveTestState({ model: { detect: () => new Promise(()=>{}) } });
  const h = await startLiveHarness(env, state);
  fakeNow += 250;
  await Promise.race([h.stepRaf(), new Promise(r=>setTimeout(r,4000))]); // deve destravar pelo timeout interno, não pendurar
  assert.ok(h.speeches.some(s => /detecção falhou/i.test(s)), h.speeches.join(' | '));
  assert.strictEqual(state.running, false);
});

test('TTS com erro final usa fallback vibratório em vez de calar', async () => {
  const env = await setupEnv();
  const vibrations = [];
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: globalThis.navigator.mediaDevices, wakeLock: { request: async () => ({ release(){} }) }, vibrate: (p) => { vibrations.push(p); return true; }, onLine: true }, configurable: true, writable: true });
  const state = liveTestState({ modelReady:false });
  globalThis.speechSynthesis.speak = (u) => { if(u && u.onerror) u.onerror({ error: 'audio-busy' }); };
  const refs = { root: globalThis.document.body, video: globalThis.document.body, overlay: globalThis.document.body, scene: globalThis.document.body };
  const ctrl = env.createController({ state, refs });
  ctrl.speak('Pessoa à frente', true);
  await flushTicks(10);
  await new Promise(r=>setTimeout(r,350)); // fala interrupt + retry interno levam ~120ms+
  assert.ok(vibrations.some(p => Array.isArray(p) && p.includes(300)), JSON.stringify(vibrations));
});

test('sugestão de desvio mudou: fala na hora, sem esperar o repeat', async () => {
  const env = await setupEnv();
  let fakeNow = 400000;
  globalThis.performance.now = () => fakeNow;
  let current = [{ class: 'car', score: 0.9, bbox: [250, 80, 150, 320] }];
  const state = liveTestState({ model: { detect: async () => current } });
  const h = await startLiveHarness(env, state);
  await h.stepRaf();
  assert.ok(h.speeches.some(s => /Desvie para a esquerda/i.test(s)), h.speeches.join(' | '));
  const speechesBefore = h.speeches.length;
  // caminhão passa a bloquear a esquerda: desvio correto vira direita
  current = [
    { class: 'car', score: 0.9, bbox: [250, 80, 150, 320] },
    { class: 'truck', score: 0.9, bbox: [20, 150, 150, 150] },
  ];
  fakeNow += 900; // >800ms (guarda anti-spam) mas < repeat de 5s do risco 2
  await h.stepRaf();
  assert.ok(h.speeches.slice(speechesBefore).some(s => /Desvie para a direita/i.test(s)), h.speeches.join(' | '));
});

test('leitura só do caminho: objeto lateral não é falado; objeto à frente é', async () => {
  const env = await setupEnv();
  let fakeNow = 500000;
  globalThis.performance.now = () => fakeNow;
  let current = [{ class: 'car', score: 0.9, bbox: [10, 80, 150, 320] }]; // só esquerda, risco alto
  const state = liveTestState({ model: { detect: async () => current } });
  const h = await startLiveHarness(env, state);
  await h.stepRaf();
  fakeNow += 300;
  await h.stepRaf();
  assert.ok(!h.speeches.some(s => /Carro/i.test(s)), 'lateral não deveria ser falado: ' + h.speeches.join(' | '));
  assert.strictEqual(state.running, true);
  // objeto entra no centro/caminho: agora sim, fala com atenção e desvio
  current = [{ class: 'car', score: 0.9, bbox: [250, 80, 150, 320] }];
  fakeNow += 300;
  await h.stepRaf();
  assert.ok(h.speeches.some(s => /Atenção\. Carro à frente/i.test(s)), h.speeches.join(' | '));
});
