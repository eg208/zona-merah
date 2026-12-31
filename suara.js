/* Zona Merah — suara. Semua disintesis di browser, tanpa berkas audio.
   Jalur: efek + suasana + musik -> master -> kompresor. Gema (konvolusi) dibagi bersama. */
window.ZMSuara = function(where){   // where(x,z) -> {pan:-1..1, d:jarak meter}
'use strict';
const R = Math.random, rr = (a,b) => a+R()*(b-a), cl = (v,a,b) => Math.max(a,Math.min(b,v));
let A = null, master, sfxB, ambB, musB, rev, white, brown, rainG, drone = null, vol = 1, muted = false, beatT = 0, step = 0, heartT = 0, tension = 0;
function setVolume(v, m){ vol = v; muted = m; if(A) master.gain.setTargetAtTime(m ? 0 : v*1.5, A.currentTime, .03); }
function init(){
  if(A){ if(A.state === 'suspended') A.resume(); return; }
  try{ A = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ return; }
  const sr = A.sampleRate, mk = (s,f) => { const b = A.createBuffer(1,sr*s,sr), d = b.getChannelData(0); f(d); return b; };
  white = mk(3, d => { for(let i=0;i<d.length;i++) d[i] = R()*2-1; });
  brown = mk(5, d => { let l = 0; for(let i=0;i<d.length;i++){ l = (l+.02*(R()*2-1))/1.02; d[i] = l*3.4; } });
  const comp = A.createDynamicsCompressor(); comp.threshold.value = -13; comp.knee.value = 8; comp.ratio.value = 7; comp.attack.value = .002; comp.release.value = .16;
  master = A.createGain(); master.gain.value = 0; master.connect(comp); comp.connect(A.destination);
  const bus = g => { const n = A.createGain(); n.gain.value = g; n.connect(master); return n; }; sfxB = bus(1); ambB = bus(1); musB = bus(.8);
  rev = A.createConvolver(); const ir = A.createBuffer(2,sr*2.4,sr); for(let c=0;c<2;c++){ const d = ir.getChannelData(c); let lp = 0; for(let i=0;i<d.length;i++){ const t = i/d.length, k = .55-.5*t; lp += ((R()*2-1)-lp)*k; d[i] = lp*Math.pow(1-t,3.2)*(i < sr*.018 ? .1 : 1); } for(const e of [.07,.13,.21]){ const j = sr*(e+c*.011)|0; for(let i=0;i<300;i++) d[j+i] += (R()*2-1)*.5*(1-i/300); } }
  rev.buffer = ir; const rg = A.createGain(); rg.gain.value = .55; rev.connect(rg); rg.connect(master);
  // hujan: desis jauh + rintik dekat + angin
  rainG = A.createGain(); rainG.gain.value = 0; rainG.connect(ambB);
  for(const [buf,type,f,g,rate] of [[white,'bandpass',1100,.05,1],[white,'highpass',4200,.022,.83],[brown,'lowpass',260,.22,1]]){ const s = A.createBufferSource(), q = A.createBiquadFilter(), v = A.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; q.type = type; q.frequency.value = f; q.Q.value = .4; v.gain.value = g; s.connect(q); q.connect(v); v.connect(rainG); s.start(0, R()*2); }
  // dengung musik
  const f = A.createBiquadFilter(), g = A.createGain(); f.type = 'lowpass'; f.frequency.value = 110; f.Q.value = 5; g.gain.value = 0; for(const [q,t,v] of [[41.2,'sawtooth',.16],[41.55,'sawtooth',.16],[61.7,'triangle',.12],[20.6,'sine',.3]]){ const o = A.createOscillator(), k = A.createGain(); o.type = t; o.frequency.value = q; k.gain.value = v; o.connect(k); k.connect(f); o.start(); } f.connect(g); g.connect(musB); drone = {f,g};
  setVolume(vol, muted);
}
function out(o){ const g = A.createGain(), d = o.d||0; let n = g; if(o.pan || d){ const p = A.createStereoPanner ? A.createStereoPanner() : A.createGain(); if(p.pan) p.pan.value = cl(o.pan||0,-1,1)*.85; g.connect(p); n = p; }
  if(d > 6){ const l = A.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = Math.max(500, 9000/(1+d*.12)); n.connect(l); n = l; }
  n.connect(o.bus||sfxB); if(o.send){ const s = A.createGain(); s.gain.value = o.send; n.connect(s); s.connect(rev); } return g; }
const env = (p,t,v,a,d) => { p.setValueAtTime(.0001,t); p.linearRampToValueAtTime(v,t+a); p.exponentialRampToValueAtTime(.0001,t+a+d); };
function nz(dur,type,f0,f1,v,o){ if(!A || muted) return; o = o||{}; const t = A.currentTime+(o.at||0), s = A.createBufferSource(), q = A.createBiquadFilter(), g = out(o), k = v/(1+(o.d||0)*.09); s.buffer = o.br ? brown : white; q.type = type; q.Q.value = o.q||.7; q.frequency.setValueAtTime(f0,t); q.frequency.exponentialRampToValueAtTime(Math.max(30,f1||f0),t+dur); env(g.gain,t,k,o.a||.001,dur); s.connect(q); q.connect(g); s.start(t,R()*2,dur+.1+(o.a||0)); }
function tn(f0,f1,dur,v,type,o){ if(!A || muted) return; o = o||{}; const t = A.currentTime+(o.at||0), s = A.createOscillator(), g = out(o); s.type = type||'sine'; s.frequency.setValueAtTime(f0,t); s.frequency.exponentialRampToValueAtTime(Math.max(18,f1||f0),t+dur); env(g.gain,t,v/(1+(o.d||0)*.09),o.a||.001,dur); s.connect(g); s.start(t); s.stop(t+dur+.05+(o.a||0)); }
function growl(x,z,big,hard){ if(!A || muted) return; const p = where(x,z), t = A.currentTime, dur = (hard ? .55 : rr(.8,1.5))*(big?1.3:1), b = (big ? rr(42,56) : rr(74,112))*(hard?1.35:1), s = A.createOscillator(), l = A.createOscillator(), lg = A.createGain(), g = out({pan:p.pan,d:p.d,send:.25}), n = A.createBufferSource(), ng = A.createGain();
  s.type = 'sawtooth'; s.frequency.setValueAtTime(b,t); s.frequency.linearRampToValueAtTime(b*(hard?1.6:1.2),t+dur*.35); s.frequency.linearRampToValueAtTime(b*.7,t+dur); l.frequency.value = rr(17,29); lg.gain.value = b*.24; l.connect(lg); lg.connect(s.frequency); n.buffer = white; ng.gain.value = .22; n.connect(ng);
  for(const [f,q,k] of [[big?330:rr(480,640),5,1],[big?820:rr(980,1300),7,.6],[2400,3,.16]]){ const bq = A.createBiquadFilter(), bg = A.createGain(); bq.type = 'bandpass'; bq.frequency.setValueAtTime(f,t); bq.frequency.linearRampToValueAtTime(f*(hard?1.4:.75),t+dur); bq.Q.value = q; bg.gain.value = k; s.connect(bq); ng.connect(bq); bq.connect(bg); bg.connect(g); }
  env(g.gain,t,(hard?.62:.36)/(1+p.d*.11),dur*.18,dur*.8); for(const q of [s,l]){ q.start(t); q.stop(t+dur+.1); } n.start(t,R(),dur+.1); }
const at = (x,z) => { const p = where(x,z); return {pan:p.pan,d:p.d}; };
const sfx = {
  shot(id){
    if(id === 'pistol'){ nz(.02,'highpass',3200,2600,.55); nz(.11,'bandpass',1700,520,.7,{send:.35}); tn(210,62,.1,.5); nz(.03,'highpass',5200,5200,.09,{at:.07}); }
    else if(id === 'shotgun'){ nz(.03,'highpass',2400,1800,.7); nz(.3,'lowpass',2600,240,1,{send:.7}); tn(125,30,.3,.95); nz(.5,'lowpass',420,90,.5,{br:1,send:.4}); nz(.05,'bandpass',1500,1300,.34,{at:.34,q:3}); tn(240,170,.03,.09,'square',{at:.35}); nz(.05,'bandpass',2200,2000,.34,{at:.5,q:3}); }
    else { nz(.018,'highpass',2800,2200,.55); nz(.13,'bandpass',1250,360,.85,{send:.42}); tn(165,44,.12,.7); nz(.16,'lowpass',700,140,.4,{br:1}); nz(.025,'highpass',4600,4600,.07,{at:.05}); }
  },
  casing(x,z){ const p = at(x,z); for(let i=0;i<2;i++) tn(rr(3400,5200),rr(3000,4200),.05,.035,'sine',Object.assign({at:i*.07},p)); },
  shell(){ nz(.05,'bandpass',1700,1200,.3,{q:3}); tn(420,260,.04,.08,'square'); }, swap(){ nz(.05,'bandpass',2600,1800,.22,{q:2}); nz(.05,'bandpass',1200,900,.2,{q:3,at:.12}); },
  hit(){ nz(.05,'lowpass',900,260,.38); tn(1250,820,.03,.05,'square'); }, head(){ nz(.07,'bandpass',900,240,.7,{q:1.4}); nz(.12,'lowpass',600,120,.4); tn(1900,1500,.07,.09,'triangle'); }, kill(){ nz(.16,'lowpass',700,110,.5); tn(620,310,.1,.08,'triangle'); },
  impact(x,z,metal){ const p = at(x,z); if(metal){ tn(rr(1700,3300),rr(900,1500),.12,.11,'triangle',Object.assign({send:.2},p)); } nz(.05,'highpass',2000,1200,.16,p); },
  empty(){ nz(.02,'highpass',3000,3000,.2); tn(900,700,.02,.07,'square'); }, reload(){ nz(.05,'bandpass',2100,1400,.32,{q:2.5}); nz(.06,'bandpass',1100,800,.36,{q:2.5,at:.95}); nz(.04,'bandpass',2700,2000,.34,{q:3,at:1.6}); nz(.05,'bandpass',1700,1500,.3,{q:3,at:1.72}); },
  hurt(){ nz(.16,'lowpass',900,160,.8); tn(130,48,.22,.5,'triangle'); }, jump(){ nz(.12,'bandpass',800,1400,.14); }, land(){ nz(.12,'lowpass',700,140,.5); nz(.16,'highpass',2600,1700,.12); tn(80,42,.1,.3); },
  step(run,wet){ nz(.07,'lowpass',rr(420,640),140,run?.26:.15); if(wet) nz(.11,'bandpass',rr(2300,3400),1500,run?.13:.07,{q:.9,a:.008}); },
  groan(x,z,big,hard){ if(x === undefined){ const w = where; tn(100,70,.5,.2,'sawtooth'); return; } growl(x,z,big,hard); },
  swing(x,z){ nz(.18,'bandpass',500,1300,.3,Object.assign({a:.05},at(x,z))); },
  boom(x,z){ const p = x === undefined ? {} : at(x,z); nz(.06,'highpass',1500,900,.9,p); nz(1.5,'lowpass',1500,55,1.7,Object.assign({send:.9},p)); tn(95,22,.9,1.4,'sine',p); nz(1.9,'lowpass',300,50,1.3,Object.assign({br:1,a:.02},p)); for(let i=0;i<7;i++) nz(.05,'highpass',rr(2000,4500),1800,.12,Object.assign({at:rr(.25,1.1)},p)); },
  fwBoom(){ nz(.7,'lowpass',900,90,.6,{send:.5}); tn(70,30,.4,.4); nz(.8,'highpass',5000,3500,.07,{at:.12}); }, launch(){ nz(.5,'bandpass',900,2400,.09); tn(300,900,.5,.03); },
  pickup(){ tn(660,660,.08,.16,'triangle'); tn(990,990,.14,.16,'triangle',{at:.07}); nz(.05,'bandpass',2400,1800,.16,{q:2}); },
  wave(){ for(const f of [55,58.3,82.4]) tn(f,f*.97,2.4,.34,'sawtooth',{a:.25,send:.5}); tn(38,24,1.6,1.1,'sine'); nz(1.6,'lowpass',500,70,.7,{br:1,send:.6}); },
  clear(){ for(const [f,t] of [[220,0],[277,.16],[330,.32]]) tn(f,f,1.3,.12,'triangle',{at:t,a:.05,send:.5}); },
  thunder(k){ const d = rr(.3,1.4); if(k > .7) nz(.35,'highpass',900,300,.4,{at:d,send:.8}); nz(4.4,'lowpass',240,48,1.7*k,{br:1,a:.12,at:d+.06,send:.7}); nz(3,'lowpass',160,42,1.2*k,{br:1,a:.5,at:d+1.1,send:.5}); },
  fanfare(){ for(const [f,t,d] of [[392,0,.18],[523,.18,.18],[659,.36,.18],[784,.54,.45],[659,.99,.16],[784,1.15,1.2]]){ tn(f,f,d+.15,.16,'square',{at:t,send:.4}); tn(f/2,f/2,d+.15,.16,'triangle',{at:t}); } for(const f of [523,659,784,1047]) tn(f,f,1.8,.08,'triangle',{at:1.15,send:.5}); }
};
/* dipanggil tiap frame. t = ketegangan 0..1, rain = 0..1, hp = 0..100, on = sedang bermain */
function update(dt, t, rain, hp, on){
  if(!A) return; tension += (t-tension)*Math.min(1,dt*.7); const n = A.currentTime; rainG.gain.setTargetAtTime(rain*(on ? 1 : .55), n, .4);
  drone.g.gain.setTargetAtTime(on ? .34+tension*.3 : .2, n, .5); drone.f.frequency.setTargetAtTime(95+tension*330, n, .5);
  if(!on) return;
  beatT -= dt; if(beatT <= 0){ const b = 60/(92+tension*34)/2; beatT = Math.max(.02, beatT+b); step = (step+1)%16;
    if(tension > .12){ const v = tension; if(step%8 === 0 || (v > .55 && step%8 === 3)) tn(74,30,.26,.75*v+.15,'sine',{bus:musB}); if(v > .35 && step%2) nz(.035,'highpass',6500,6000,.05*v,{bus:musB}); if(v > .5 && step%8 === 4) nz(.16,'bandpass',420,240,.35*v,{bus:musB,q:1.6,send:.25}); if(v > .3 && [0,6,10].includes(step)) tn(step === 10 ? 87.3 : 82.4, 80, .24, .1*v, 'sawtooth', {bus:musB}); } }
  if(hp < 32){ heartT -= dt; if(heartT <= 0){ heartT = .62+hp*.012; tn(58,36,.12,.85); tn(50,32,.14,.6,'sine',{at:.17}); } }
}
return {init, sfx, setVolume, update, get ready(){ return !!A; }};
};
