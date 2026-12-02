// src/state/store.js — fonte única do estado reativo do app.
// Em produção usa reactive() do Vue; createState cria referências novas a cada chamada.
import { reactive } from 'vue';

function defaults(){
  return {
    mode:'idle', running:false, autoVoice:true, tts:true, rate:1, vib:true, son:true, sens:1, acc:false, hc:false, big:false, torchAuto:true, groundAuto:true, lowLight:false, walkMode:'walk',
    cloudOn:false, cloudKey:'',
    knnOn:true, knnReady:false, knnCount:{}, telemetry:[], alert:{title:'Detecção pausada',sub:'SEM ANÁLISE',tag:'PARADO',icon:'ok',aria:'Detecção pausada. Sem análise.',outline:'',dim:true},
    chip:{status:'PRONTO',fps:'-- FPS',offline:false}, main:{pressed:false,label:'INICIAR',stop:false},
    stats:{det:0,voice:0,vib:0,time:'00:00'}, prefs:{}, liveAlert:'', liveStatus:'', idleVisible:true, introVisible:true,
    sheet:null, toast:{text:'',show:false}, runningClass:false, dangerPulse:false, lastDets:[], lastRaw:{n:0,top:'nada'},
    personalHit:null, ttsErr:null, ttsNoVoiceLogged:false, inferErr:null, inferErrLogged:false, simItems:[], lastSpoke:0, lastVib:0, lastKey:'', stableKey:'', stableCount:0, lastPan:0, closeness:0, risk:0, noFrameSince:0, noFrameWarned:false, lastFree:true, lastFrameTs:0, lastVideoTime:0, lastVideoTimeAt:Date.now(), readyAnnounced:false, pendingCmd:null, pendingAt:0, sessionT:0, timer:null, wake:null, inferBusy:false, modelReady:false, modelBase:null, stream:null, track:null, torchOn:false, listening:false, recog:null, small:null, sctx:null, sw:0, sh:0, actx:null, voiceCount:0, vibCount:0, detCount:0, frames:0, roadOff:0, simLast:0, vibrate:(p)=>{}, toastFn:(m)=>{}, speakStart:0, micPaused:false, ttsBusy:false, ttsQueue:null, speakSeq:0, micStop:null, voice:null, voiceName:null, knnNames:{}, freeSpeech:'Nenhum obstáculo reconhecido agora. Isso não garante caminho livre; siga com cautela.', lastDetTs:Date.now(), lastTopBbox:null, lastTopCls:null, lastTopDist:null, lastTopTs:0, rateVal:'1.0×', sensVal:'NORMAL', rgRate:null, rgSens:null, prefMode:'live', startedOnce:false, resumeOnVisible:false, resumeMode:'live', sosFired:false, lastTap:0, lastPulse:0, riskColor:'#00FF41',
    myObstacles:[], myObstName:'', trainStatus:'PRONTO PARA CADASTRAR', training:false,
  };
}

export function createState(initial){
  return reactive(Object.assign(defaults(), initial || {}));
}

export function createStore(initial){
  return { state: createState(initial) };
}
