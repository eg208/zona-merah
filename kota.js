/* Zona Merah — Level 1: Persimpangan Kota (malam hujan), plus kendaraan, pohon, dan lampu yang dipakai semua area.
   Tata letak: jalan 3×3 (pusat -28, 0, 28; lebar 10 m), trotoar setinggi 0,12 m, blok berisi ruko, taman, parkiran, pos karantina.
   Semua benda diam digabung oleh G.bake() setelah level selesai dibangun. */
window.ZMKota = function(C){
'use strict';
const {G, add, blk, collider, solid, MS, MB, MAT, srand, srange, spick, TOUCH} = C, T = THREE;
const unit = new T.BoxGeometry(1,1,1), ROADS = [-28,0,28], RW = 5, SPANS = [[-46,-33],[-23,-5],[5,23],[33,46]], SW = .12;
const V = (x,y,z) => new T.Vector3(x,y,z), cv = (w,h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const NB = (hex, k) => { const m = MB(hex); m.color.multiplyScalar(k||1.7); return m; };          // bahan menyala (HDR)
const keep = m => { m.userData.keep = true; return m; };
const R = Math.random, rr = (a,b) => a+R()*(b-a);
const dyn = {fires:[], steam:[], blink:[], barrels:[]};
const M = {
  metal:MS(0x5d6369,{roughness:.45,metalness:.5}), dark:MS(0x17191c,{roughness:.6}), black:MS(0x0c0d0f,{roughness:.8}), rust:MS(0x5b3a28), conc:MS(0x76777a), concDk:MS(0x4d4f53),
  white:MS(0xc9ccd0,{roughness:.5}), red:MS(0xa3201c,{roughness:.45}), orange:MS(0xe06a1c,{roughness:.6}), yellow:MS(0xd9a51e,{roughness:.5}), tire:MS(0x101113,{roughness:.95}), rim:MS(0x8d9298,{roughness:.3,metalness:.7}),
  glass:MS(0x0a0e13,{roughness:.1,metalness:.6}), wood:MS(0x6b4a30), sand:MS(0x8a7a58,{roughness:1}), bag:MS(0x14161a,{roughness:.35}), tarp:MS(0x3f5a49,{roughness:.6}), tentW:MS(0xb4b9b6,{roughness:.7}), blue:MS(0x1f4f8f,{roughness:.5}),
  tank:MS(0xd9671e,{roughness:.5}), wire:MS(0x08090a,{roughness:.9}), pole:MS(0x6f706d), head:NB(0xfff2d8,1.9), headOff:MS(0xb9bdc2,{roughness:.2}), tail:NB(0xff2414,1.25), tailOff:MS(0x5a0f0d,{roughness:.3}),
  paper:MS(0xa9a595,{roughness:1}), lamp:NB(0xffc88a,2.1), led:NB(0xdfeaff,2.1)
};
const amber = keep(NB(0xffa21e,1.8)), strobeR = keep(NB(0xff1c14,2)), strobeB = keep(NB(0x2a5bff,2)), flick = keep(NB(0xffffff,1));

/* ---------- pembantu bentuk ---------- */
function mesh(geo, mat, x,y,z, o){ o = o||{}; const m = new T.Mesh(geo, mat); m.position.set(x,y,z); if(o.ry) m.rotation.y = o.ry; if(o.rx) m.rotation.x = o.rx; if(o.rz) m.rotation.z = o.rz;
  if(o.s) m.scale.set(...o.s); m.castShadow = o.shadow !== false; m.receiveShadow = true; (o.p || C.root()).add(m); if(o.solid) solid(m); return m; }
const box = (x,y0,z,w,h,d,mat,o) => mesh(unit, mat, x, y0+h/2, z, Object.assign({s:[w,h,d]}, o));
const cyl = (x,y0,z,r0,r1,h,mat,o) => mesh(new T.CylinderGeometry(r1,r0,h,(o&&o.n)||10), mat, x, y0+h/2, z, o);
function bar(a, b, th, mat, p){ const d = b.clone().sub(a), m = new T.Mesh(unit, mat); m.position.copy(a).addScaledVector(d,.5); m.scale.set(th, d.length(), th); m.quaternion.setFromUnitVectors(V(0,1,0), d.clone().normalize()); m.castShadow = true; (p||C.root()).add(m); return m; }
function wire(a, b, sag, r){ const n = 10, pts = []; for(let i=0;i<=n;i++){ const t = i/n, q = a.clone().lerp(b,t); q.y -= sag*4*t*(1-t); pts.push(q); }
  const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), n*2, r||.017, 3), M.wire); m.castShadow = false; C.root().add(m); }
function prism(x0,x1,hw, X0,X1,HW, y0,y1, mat, p){   // limas terpancung: alas (x0..x1, ±hw) ke atap (X0..X1, ±HW)
  const v = [[x0,y0,-hw],[x1,y0,-hw],[x1,y0,hw],[x0,y0,hw],[X0,y1,-HW],[X1,y1,-HW],[X1,y1,HW],[X0,y1,HW]], q = [[3,2,6,7],[1,0,4,5],[2,1,5,6],[0,3,7,4],[7,6,5,4],[0,1,2,3]], P = [];
  for(const [a,b,c,d] of q) P.push(...v[a],...v[b],...v[c],...v[a],...v[c],...v[d]);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P,3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length/3*2),2)); g.computeVertexNormals();
  const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; p.add(m); return {m, v:v.map(a => V(...a))};
}
/* permukaan bertekstur: tiap bidang memetakan satu sel atlas */
function Quads(){ const P = [], N = [], UV = [], K = []; return {
  q(o, r, u, w, h, n, uv, c){ const a = o, b = o.clone().addScaledVector(r,w), d = o.clone().addScaledVector(u,h), e = b.clone().addScaledVector(u,h); const [u0,v0,u1,v1] = uv;
    for(const [p,x,y] of [[a,u0,v0],[b,u1,v0],[e,u1,v1],[a,u0,v0],[e,u1,v1],[d,u0,v1]]){ P.push(p.x,p.y,p.z); N.push(n.x,n.y,n.z); UV.push(x,y); K.push(c.r,c.g,c.b); } },
  done(mat, shadow){ if(!P.length) return; const g = new T.BufferGeometry(); for(const [k,a,s] of [['position',P,3],['normal',N,3],['uv',UV,2],['color',K,3]]) g.setAttribute(k, new T.Float32BufferAttribute(a,s)); const m = new T.Mesh(g, mat); m.castShadow = !!shadow; m.receiveShadow = true; C.root().add(m); return m; } }; }
const UP = V(0,1,0), FACES = {n:V(0,0,-1), s:V(0,0,1), e:V(1,0,0), w:V(-1,0,0)};
const cellUV = (i, cols, rows, pad) => { const c = i%cols, r = Math.floor(i/cols), p = pad||.002; return [c/cols+p, 1-(r+1)/rows+p, (c+1)/cols-p, 1-r/rows-p]; };

/* ---------- atlas fasad: 16 petak jendela per gaya (3,2 × 3,3 m) ---------- */
const S = TOUCH ? 128 : 256;
function facadeStyle(kind){
  const N = S*4, cM = cv(N,N), cE = cv(N,N), cH = cv(N,N), cR = cv(N,N), m = cM.getContext('2d'), e = cE.getContext('2d'), h = cH.getContext('2d'), r = cR.getContext('2d'), k = S/256;
  for(const [g,f] of [[m,'#b9b4aa'],[e,'#000'],[h,'#909090'],[r,'#e6e6e6']]){ g.scale(k,k); g.fillStyle = f; g.fillRect(0,0,1024,1024); }
  if(kind === 1){ for(let y=0;y<1024;y+=16) for(let x=-32;x<1024;x+=40){ const o = (y/16)%2*20, v = rr(120,168)|0; m.fillStyle = `rgb(${v+16},${v-6},${v-22})`; m.fillRect(x+o+1,y+1,38,14); h.fillStyle = '#b4b4b4'; h.fillRect(x+o+1.5,y+1.5,37,13); } }
  if(kind === 2){ for(let y=0;y<1024;y+=32) for(let x=0;x<1024;x+=32){ const v = rr(172,204)|0; m.fillStyle = `rgb(${v},${v},${v-6})`; m.fillRect(x+1,y+1,30,30); h.fillStyle = '#aaa'; h.fillRect(x+1.5,y+1.5,29,29); } }
  m.globalAlpha = .4; m.globalCompositeOperation = 'multiply'; m.drawImage(G.noiseC,0,0,1024,1024); m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1;
  const all = (x,y,w,hh,cm,ch,cr) => { m.fillStyle = cm; m.fillRect(x,y,w,hh); h.fillStyle = ch; h.fillRect(x,y,w,hh); r.fillStyle = cr||'#aaa'; r.fillRect(x,y,w,hh); };
  for(let i=0;i<16;i++){
    const X = (i%4)*256, Y = (i>>2)*256, lit = i < 4 ? 1 : i === 5 ? .35 : 0, wide = kind === 2 || i%3 === 0, wx = wide ? 30 : 62, ww = wide ? 196 : 132, wy = 46, wh = kind === 2 ? 164 : 142;
    all(X, Y+240, 256, 16, '#8d897f', '#c8c8c8');                                // lis lantai
    all(X+wx-10, Y+wy-10, ww+20, wh+20, '#d3cec2', '#c4c4c4');                    // kusen
    all(X+wx, Y+wy, ww, wh, '#10151b', '#383838', '#1c1c1c');
    const g = m.createLinearGradient(X+wx,Y+wy,X+wx+ww,Y+wy+wh); g.addColorStop(0,'#1d2833'); g.addColorStop(.5,'#0d1116'); g.addColorStop(1,'#16202a'); m.fillStyle = g; m.fillRect(X+wx,Y+wy,ww,wh);
    if(lit){ const warm = ['#ffbe74','#ffd9a0','#bcd8ff','#ff9f58'][i%4], q = e.createLinearGradient(0,Y+wy,0,Y+wy+wh); q.addColorStop(0,warm); q.addColorStop(1,'#3a2413'); e.globalAlpha = lit; e.fillStyle = q; e.fillRect(X+wx,Y+wy,ww,wh);
      e.fillStyle = 'rgba(12,8,6,.72)'; if(i%2 === 0){ e.fillRect(X+wx,Y+wy,ww*.24,wh); e.fillRect(X+wx+ww*.8,Y+wy,ww*.2,wh); } else for(let b=0;b<9;b++) e.fillRect(X+wx,Y+wy+b*12,ww,4);
      if(i === 1){ e.fillStyle = '#080504'; e.beginPath(); e.arc(X+wx+ww*.55,Y+wy+66,15,0,7); e.fill(); e.fillRect(X+wx+ww*.55-24,Y+wy+80,48,wh-80); } e.globalAlpha = 1; }
    else if(i%4 === 2){ m.fillStyle = 'rgba(120,108,92,.5)'; m.fillRect(X+wx,Y+wy,ww*.34,wh); m.fillRect(X+wx+ww*.7,Y+wy,ww*.3,wh); }
    else if(i === 11 || i === 7){ for(let b=0;b<4;b++){ m.save(); m.translate(X+wx+ww/2, Y+wy+22+b*32); m.rotate(rr(-.12,.12)); m.fillStyle = '#6d5236'; m.fillRect(-ww/2-8,-9,ww+16,20); m.restore(); h.fillStyle = '#d0d0d0'; h.fillRect(X+wx-6,Y+wy+13+b*32,ww+12,20); r.fillStyle = '#ddd'; r.fillRect(X+wx-6,Y+wy+13+b*32,ww+12,20); } }
    for(const f of wide ? [.33,.66] : [.5]) all(X+wx+ww*f-4, Y+wy, 8, wh, '#bdb8ac', '#b4b4b4'); all(X+wx, Y+wy+wh*.34, ww, 6, '#bdb8ac', '#b4b4b4');
    e.fillStyle = '#000'; for(const f of wide ? [.33,.66] : [.5]) e.fillRect(X+wx+ww*f-4,Y+wy,8,wh); e.fillRect(X+wx,Y+wy+wh*.34,ww,6);
    all(X+wx-16, Y+wy+wh+10, ww+32, 9, '#d8d3c7', '#efefef');
    for(let s=0;s<7;s++){ const x = X+wx-14+R()*(ww+28), L = rr(14,60), q = m.createLinearGradient(0,Y+wy+wh+18,0,Y+wy+wh+18+L); q.addColorStop(0,'rgba(32,28,24,.5)'); q.addColorStop(1,'rgba(32,28,24,0)'); m.fillStyle = q; m.fillRect(x,Y+wy+wh+18,rr(2,7),L); }
  }
  const tx = c => G.canvasTex(N,N,g => g.drawImage(c,0,0));
  return keep(new T.MeshStandardMaterial({map:tx(cM), emissiveMap:tx(cE), emissive:0xffffff, emissiveIntensity:1.35, normalMap:G.normalFrom(cH, 2.2*k+.6), roughnessMap:tx(cR), roughness:1, metalness:.05, vertexColors:true}));
}
/* ---------- atlas etalase lantai dasar: 8 petak (4 × 3,7 m) ---------- */
function shopMat(){
  const c = cv(2048,1024), ce = cv(2048,1024), m = c.getContext('2d'), e = ce.getContext('2d'); m.fillStyle = '#8b877e'; m.fillRect(0,0,2048,1024); e.fillStyle = '#000'; e.fillRect(0,0,2048,1024);
  const at = (i,f) => { for(const g of [m,e]){ g.save(); g.translate((i%4)*512, (i>>2)*512); g.beginPath(); g.rect(0,0,512,512); g.clip(); } f(); m.restore(); e.restore(); };
  const shutter = (col, y1) => { for(let y=70;y<y1;y+=13){ const g = m.createLinearGradient(0,y,0,y+13); g.addColorStop(0,col[0]); g.addColorStop(.6,col[1]); g.addColorStop(1,'#15171a'); m.fillStyle = g; m.fillRect(28,y,456,13); } };
  const graf = (t,col,x,y,a) => { m.save(); m.translate(x,y); m.rotate(a); m.font = '900 92px Impact, "Arial Black", sans-serif'; m.lineJoin = 'round'; m.lineWidth = 16; m.strokeStyle = 'rgba(10,10,14,.9)'; m.strokeText(t,0,0); m.fillStyle = col; m.fillText(t,0,0); m.restore(); };
  const lit = (top, bot, y0) => { const g = e.createLinearGradient(0,y0,0,512); g.addColorStop(0,top); g.addColorStop(1,bot); e.fillStyle = g; e.fillRect(34,y0,444,470-y0); m.fillStyle = '#221c16'; m.fillRect(34,y0,444,470-y0); };
  const mull = () => { for(const x of [28,180,334,478]){ m.fillStyle = '#54575b'; m.fillRect(x-5,70,10,412); e.fillStyle = '#000'; e.fillRect(x-5,70,10,412); } };
  const shelf = cols => { for(let y=170;y<440;y+=62){ e.fillStyle = '#0a0705'; e.fillRect(34,y+44,444,7); for(let x=40;x<470;x+=rr(13,24)){ e.fillStyle = cols[R()*cols.length|0]; e.globalAlpha = rr(.35,.95); const hh = rr(18,42); e.fillRect(x,y+44-hh,rr(8,15),hh); } } e.globalAlpha = 1; };
  at(0,() => { shutter(['#7d8388','#5b6065'],480); graf('LARI!','#c8302a',84,330,-.1); });
  at(1,() => { lit('#e8f3ff','#5a7284',74); shelf(['#e2574c','#f2c14e','#4d9de0','#7bc47f','#f7f7f2']); mull(); });
  at(2,() => { shutter(['#38688a','#254a66'],480); graf('BEBAS','#e8e4da',90,300,.06); });
  at(3,() => { lit('#ffcf8a','#6a3512',110); e.fillStyle = '#1a0c05'; e.fillRect(60,330,390,140); e.fillStyle = '#ffe0ae'; for(let i=0;i<4;i++){ e.beginPath(); e.arc(100+i*105,150,16,0,7); e.fill(); } e.fillStyle = '#120804'; e.beginPath(); e.arc(150,290,24,0,7); e.fill(); mull(); });
  at(4,() => { m.fillStyle = '#121416'; m.fillRect(28,70,456,412); for(let i=0;i<8;i++){ m.save(); m.translate(256,100+i*50); m.rotate(rr(-.07,.07)); m.fillStyle = ['#7a5c3c','#684c31','#87694a'][i%3]; m.fillRect(-240,-19,480,40); m.restore(); } graf('X','#b3211c',200,350,0); });
  at(5,() => { const g = m.createLinearGradient(0,70,512,480); g.addColorStop(0,'#1b252e'); g.addColorStop(1,'#080a0d'); m.fillStyle = g; m.fillRect(28,70,456,412); m.strokeStyle = 'rgba(190,210,225,.4)'; m.lineWidth = 2; for(let i=0;i<15;i++){ const a = i/15*6.3; m.beginPath(); m.moveTo(300,250); m.lineTo(300+Math.cos(a)*rr(60,190),250+Math.sin(a)*rr(60,190)); m.stroke(); } mull(); });
  at(6,() => { lit('#d6ffe6','#2f6a4c',74); shelf(['#ffffff','#a8e6c1','#66c2a0','#e9f7ef']); mull(); });
  at(7,() => { m.fillStyle = '#2a2d31'; m.fillRect(150,90,212,392); m.fillStyle = '#3c4046'; m.fillRect(166,106,84,360); m.fillRect(262,106,84,360); m.fillStyle = '#c8302a'; m.font = '900 150px Impact, sans-serif'; m.fillText('X',214,350); });
  for(let i=0;i<8;i++) at(i,() => { m.fillStyle = '#5f5c56'; m.fillRect(0,482,512,30); m.fillRect(0,0,512,14); const g = m.createLinearGradient(0,512,0,350); g.addColorStop(0,'rgba(12,10,9,.75)'); g.addColorStop(1,'rgba(12,10,9,0)'); m.fillStyle = g; m.fillRect(0,350,512,162); });
  const W = TOUCH ? 1024 : 2048, tx = q => G.canvasTex(W,W/2,(g,w,h) => g.drawImage(q,0,0,w,h));
  return keep(new T.MeshStandardMaterial({map:tx(c), emissiveMap:tx(ce), emissive:0xffffff, emissiveIntensity:1.3, roughness:.5, metalness:.1, vertexColors:true}));
}
const SHOP_LIGHT = {1:0xcfe4ff, 3:0xffa552, 6:0x9affc4};
/* ---------- papan nama ---------- */
const SIGNS = [['APOTEK MEKAR','#3dff9a',6],['HOTEL MELATI','#ff3d7f',7],['BAKSO PAK DJO','#ffb030',3],['WARNET 24 JAM','#37c8ff',5],['TOKO EMAS','#ffd23a',0],['KLINIK SEHAT','#ff4438',6],['SALON AYU','#ff63c8',2],['KOPI MALAM','#ff8a3a',3],
  ['MINIMARKET','#4aa8ff',1],['SERVIS HP','#5dffcf',4],['KARAOKE','#c25bff',7],['PADANG RAYA','#ff5530',3],['LAUNDRY KILAT','#7fd8ff',1],['BENGKEL JAYA','#ffc23a',0],['OPTIK TERANG','#ffffff',5],['ROTI HANGAT','#ffa04a',3]];
const signMat = keep(new T.MeshBasicMaterial({vertexColors:true, map:G.canvasTex(1024,1024,g => { g.fillStyle = '#0a0a0d'; g.fillRect(0,0,1024,1024);
  SIGNS.forEach(([t,c],i) => { const x = (i%2)*512, y = (i>>1)*128; g.fillStyle = '#101117'; g.fillRect(x+4,y+4,504,120); g.save(); g.beginPath(); g.rect(x,y,512,128); g.clip(); g.textAlign = 'center'; g.textBaseline = 'middle';
    let f = 78; do { g.font = `900 ${f}px Impact, "Arial Black", sans-serif`; f -= 4; } while(g.measureText(t).width > 440); g.shadowColor = c; g.shadowBlur = 26; g.strokeStyle = c; g.lineWidth = 5; g.strokeRect(x+14,y+14,484,100); g.fillStyle = c; g.fillText(t,x+256,y+68); g.shadowBlur = 8; g.globalAlpha = .55; g.fillStyle = '#fff'; g.fillText(t,x+256,y+68); g.restore(); }); }), color:new T.Color(1.55,1.55,1.55)}));
const textMat = (w,h,draw,k) => { const m = keep(new T.MeshBasicMaterial({map:G.canvasTex(w,h,draw), vertexColors:true})); m.color.setScalar(k||1.4); return m; };
const billMat = textMat(1024,512,(g,w,h) => { g.fillStyle = '#1c0503'; g.fillRect(0,0,w,h); g.fillStyle = '#e02a1c'; g.fillRect(0,0,w,150); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '900 118px Impact, "Arial Black", sans-serif'; g.fillText('ZONA MERAH', w/2, 118);
  g.fillStyle = '#ffd84a'; g.font = '900 76px Impact, "Arial Black", sans-serif'; g.fillText('KARANTINA WILAYAH', w/2, 256); g.fillStyle = '#fff'; g.font = '700 48px Arial, sans-serif'; g.fillText('Tetap di dalam. Kunci pintu.', w/2, 340); g.fillText('Jangan dekati yang terinfeksi.', w/2, 404);
  for(let i=0;i<20;i++){ g.fillStyle = i%2 ? '#111' : '#ffc21e'; g.beginPath(); g.moveTo(i*56-20,h); g.lineTo(i*56+36,h); g.lineTo(i*56+66,h-46); g.lineTo(i*56+10,h-46); g.fill(); } g.fillStyle = 'rgba(0,0,0,.22)'; for(let y=0;y<h;y+=4) g.fillRect(0,y,w,1.4); }, 1.15);
const hotelMat = textMat(128,640,(g,w,h) => { g.fillStyle = '#0b0b10'; g.fillRect(0,0,w,h); g.strokeStyle = '#ff3d7f'; g.lineWidth = 7; g.shadowColor = '#ff3d7f'; g.shadowBlur = 20; g.strokeRect(12,12,w-24,h-24); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe3ee'; g.font = '900 92px Impact, "Arial Black", sans-serif'; [...'HOTEL'].forEach((c,i) => g.fillText(c, w/2, 84+i*118)); }, 1.6);
const plastic = textMat(512,128,(g,w,h) => { g.fillStyle = '#d8a21a'; g.fillRect(0,0,w,h); g.fillStyle = '#151515'; g.font = '900 54px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('GARIS KARANTINA', w/2, 84); for(const y of [0,h-18]) g.fillRect(0,y,w,18); }, .5);
const posterMat = keep(new T.MeshStandardMaterial({roughness:.9, vertexColors:true, map:G.canvasTex(512,256,g => { g.fillStyle = '#fff'; g.fillRect(0,0,512,256); [['HILANG','#d9d2bf','#222'],['EVAKUASI','#c8321f','#fff'],['CUCI TANGAN','#2f7fae','#fff'],['KONSER','#2b1a3a','#ff7ac8']].forEach(([t,b,c],i) => { g.fillStyle = b; g.fillRect(i*128+4,4,120,248); g.fillStyle = c; g.font = '900 25px Impact, sans-serif'; g.textAlign = 'center'; g.fillText(t,i*128+64,44); g.globalAlpha = .6; g.fillRect(i*128+30,64,68,78); for(let k=0;k<5;k++) g.fillRect(i*128+18,160+k*16,92*rr(.5,1),6); g.globalAlpha = 1; }); g.globalAlpha = .35; g.drawImage(G.noiseC,0,0,512,256); })}));
let styles = null, shopM = null;
const mats = () => { if(!styles){ styles = [0,1,2].map(facadeStyle); shopM = shopMat(); } };
const TINT = [0xc9b8a2,0x9fb0a8,0xb98f7a,0xa9b3bf,0xc7bd8f,0xb0a0a8,0xd2cbbd];

/* ---------- ruko ---------- */
function shophouse(x0,z0,x1,z1, floors, faces, opt){
  mats(); opt = opt||{};
  const w = x1-x0, d = z1-z0, cx = (x0+x1)/2, cz = (z0+z1)/2, gH = 3.75, fH = 3.3, H = gH + floors*fH, y0 = SW;
  const tint = new T.Color(spick(TINT)), st = styles[opt.style ?? Math.floor(srand()*3)], qf = Quads(), qs = Quads(), qg = Quads(), W1 = new T.Color(1,1,1);
  for(const f of faces){
    const n = FACES[f], r = UP.clone().cross(n), L = Math.abs(r.x) > .5 ? w : d, o = V(cx,y0,cz).addScaledVector(n, (Math.abs(n.x) > .5 ? w : d)/2).addScaledVector(r, -L/2);
    const nb = Math.max(1, Math.round(L/3.2)), bw = L/nb, ns = Math.max(1, Math.round(L/4.2)), sw = L/ns, street = opt.street === undefined || opt.street.includes(f);
    for(let fl=0;fl<floors;fl++) for(let b=0;b<nb;b++){ const k = srand() < .24 ? Math.floor(srand()*4) : 4+Math.floor(srand()*12);
      qf.q(o.clone().addScaledVector(r,b*bw).setY(y0+gH+fl*fH), r, UP, bw, fH, n, cellUV(k,4,4), tint);
      const c = o.clone().addScaledVector(r,(b+.5)*bw).addScaledVector(n,.2), yy = y0+gH+fl*fH, along = Math.abs(r.x) > .5;
      if(srand() < .2){ box(c.x+r.x*bw*.3, yy+.12, c.z+r.z*bw*.3, along?.8:.36, .55, along?.36:.8, M.white); box(c.x+r.x*bw*.3+n.x*.19, yy+.2, c.z+r.z*bw*.3+n.z*.19, along?.4:.02, .38, along?.02:.4, M.dark, {shadow:false}); }   // AC
      else if(street && srand() < .16 && floors > 1){ const e = c.clone().addScaledVector(n,.35); box(e.x, yy-.05, e.z, along?bw*.9:1.05, .12, along?1.05:bw*.9, M.conc); const q = e.clone().addScaledVector(n,.48);
        for(const yb of [.5,.95]) box(q.x, yy+yb, q.z, along?bw*.9:.04, .05, along?.04:bw*.9, M.dark); for(let i=0;i<=5;i++) box(q.x+r.x*bw*.9*(i/5-.5), yy, q.z+r.z*bw*.9*(i/5-.5), .035,.97,.035, M.dark);
        if(srand() < .6) for(let i=0;i<4;i++) box(q.x+r.x*(i-1.5)*.5, yy+.42, q.z+r.z*(i-1.5)*.5, along?.36:.02, .52, along?.02:.36, spick([M.red,M.white,M.blue,M.yellow])); }   // balkon + jemuran
    }
    for(let s=0;s<ns;s++){
      const sg = (signI += 5)%SIGNS.length, shop = street ? (srand() < .5 ? SIGNS[sg][2] : spick([0,2,4,5,7,0])) : spick([0,2,4,7]);
      qs.q(o.clone().addScaledVector(r,s*sw), r, UP, sw, gH, n, cellUV(shop,4,2), W1);
      const c = o.clone().addScaledVector(r,(s+.5)*sw), along = Math.abs(r.x) > .5;
      if(!street) continue;
      const bright = srand() < .72, sy = y0+gH-.62;
      if(srand() < .8){
        box(c.x+n.x*.12, sy, c.z+n.z*.12, along?sw*.88:.2, .95, along?.2:sw*.88, M.dark);
        qg.q(o.clone().addScaledVector(r,s*sw+sw*.08).addScaledVector(n,.235).setY(sy+.05), r, UP, sw*.84, .85, n, cellUV(sg,2,8), bright ? W1 : new T.Color(.13,.13,.13));
        if(bright) G.addLight(c.x+n.x*1.3, 3.4, c.z+n.z*1.3, SIGNS[sg][1], 1.15, 9);
      }
      if(srand() < .55){   // tenda kain miring
        const g = new T.BoxGeometry(sw*.92,.05,1.5), m = mesh(g, spick([M.red,M.tarp,M.blue,M.orange]), c.x+n.x*.78, y0+2.66, c.z+n.z*.78, {ry:Math.atan2(n.x,n.z)}); m.rotateX(.26);
        for(const e of [-1,1]) bar(V(c.x+r.x*e*sw*.44+n.x*1.48, y0+2.46, c.z+r.z*e*sw*.44+n.z*1.48), V(c.x+r.x*e*sw*.44, y0+2.3, c.z+r.z*e*sw*.44), .035, M.metal);
      }
      if(SHOP_LIGHT[shop]) G.addLight(c.x+n.x*1.1, 1.9, c.z+n.z*1.1, SHOP_LIGHT[shop], 1.35, 8);
      if(srand() < .5) for(let i=0;i<3;i++){ const u = rr(-.45,.45)*sw, p = o.clone().addScaledVector(r,(s+.5)*sw+u).addScaledVector(n,.02).setY(y0+rr(.9,1.5)); qp.q(p, r, UP, .5, .72, n, cellUV(R()*4|0,4,1), W1); }
    }
  }
  qf.done(st); qs.done(shopM); qg.done(signMat);
  const px = new T.Mesh(unit, M.conc); px.scale.set(w,H,d); px.position.set(cx,y0+H/2,cz); px.updateMatrixWorld(true); solid(px); px.castShadow = true; px.receiveShadow = false;   // proksi: peluru, kamera, bayangan
  const inn = box(cx, y0, cz, w-.06, H-.02, d-.06, M.concDk); inn.castShadow = true;
  for(const yy of [gH-.08, H]) box(cx, y0+yy-.12, cz, w+.22, yy === H ? .5 : .18, d+.22, M.conc);
  box(cx, y0+H+.02, cz, w-.4, .1, d-.4, M.black, {shadow:false});
  if(srand() < .75){ const tx = cx+srange(-w/4,w/4), tz = cz+srange(-d/4,d/4); for(const [a,b] of [[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]]) box(tx+a,y0+H,tz+b,.08,1.5,.08,M.dark); cyl(tx,y0+H+1.5,tz,.72,.72,1.35,M.tank,{n:14}); cyl(tx,y0+H+2.85,tz,.72,.2,.25,M.tank,{n:14}); }   // toren air
  if(srand() < .7){ const ax = cx+srange(-w/3,w/3), az = cz+srange(-d/3,d/3); box(ax,y0+H,az,.05,3.2,.05,M.metal); for(let i=0;i<4;i++) box(ax,y0+H+2+i*.3,az,1.2-i*.2,.03,.03,M.metal); }
  return {H:H+y0, cx, cz, w, d};
}
let qp = Quads(), signI = 0;
function ruko(x0,z0,x1,z1, street, min, max){
  const w = x1-x0, d = z1-z0, alongX = w >= d, L = alongX ? w : d, n = Math.max(1, Math.round(L/6.4)), out = [];
  for(let i=0;i<n;i++){ const a = i/n, b = (i+1)/n, fl = Math.floor(srange(min||1, (max||4)+.99)), last = n-1;
    const f = ['n','s','e','w'];
    out.push(alongX ? shophouse(x0+w*a,z0,x0+w*b,z1,fl,f,{street}) : shophouse(x0,z0+d*a,x1,z0+d*b,fl,f,{street})); }
  collider((x0+x1)/2,(z0+z1)/2,w,d,30); return out;
}

/* ---------- kendaraan ---------- */
const VT = {
  sedan:{L:4.4,W:1.78,wr:.33,ax:[1.38,-1.32],p:[[-2.2,.34],[-2.22,.78],[-2.08,.96],[-1.5,1.0],[.95,1.0],[1.95,.84],[2.2,.7],[2.2,.34]],c:[-1.62,.98,.78,-1.02,.22,.6,1.0,1.46],col:[[0,0,4.4,1.8,1],[-.35,0,2,1.7,1.5]]},
  jeep:{L:4.2,W:1.86,wr:.42,ax:[1.28,-1.28],p:[[-2.05,.46],[-2.08,1.02],[-1.98,1.14],[.7,1.14],[1.9,1.04],[2.1,.9],[2.1,.46]],c:[-1.98,.76,.86,-1.9,.34,.74,1.14,1.82],col:[[0,0,4.2,1.9,1.15],[-.6,0,2.6,1.8,1.86]]},
  pickup:{L:5.3,W:1.94,wr:.4,ax:[1.72,-1.62],p:[[-2.65,.46],[-2.65,.98],[-.2,1.04],[1.65,1.04],[2.45,.94],[2.65,.8],[2.65,.46]],c:[-.18,1.66,.88,-.02,1.08,.74,1.04,1.68],col:[[0,0,5.3,2,1.02],[.75,0,1.9,1.9,1.72]]},
  angkot:{L:4.1,W:1.7,wr:.31,ax:[1.3,-1.25],p:[[-2.03,.32],[-2.05,1.0],[-2.0,1.06],[1.55,1.06],[1.98,.92],[2.05,.72],[2.05,.32]],c:[-2.0,1.56,.82,-1.94,1.05,.72,1.06,1.86],col:[[0,0,4.1,1.75,1.9]]},
  ambulans:{L:5.2,W:1.98,wr:.37,ax:[1.75,-1.55],p:[[-2.58,.4],[-2.6,1.2],[-2.55,1.26],[1.7,1.26],[2.4,1.08],[2.6,.86],[2.6,.4]],c:[-2.55,1.72,.96,-2.5,1.12,.86,1.26,2.35],col:[[0,0,5.2,2.05,2.4]]}
};
VT.polisi = VT.sedan;
function wheel(p, x, z, r, flatT){ const o = z > 0 ? 1 : -1, y = flatT ? r*.8 : r;
  mesh(new T.CylinderGeometry(r,r,.24,16), M.tire, x,y,z, {rx:Math.PI/2, p}); mesh(new T.CylinderGeometry(r*.62,r*.62,.03,10), flatT ? M.rust : M.rim, x,y,z+o*.12, {rx:Math.PI/2, p, shadow:false}); mesh(new T.CylinderGeometry(r*.2,r*.2,.03,6), M.dark, x,y,z+o*.135, {rx:Math.PI/2, p, shadow:false}); }
function vehicle(type, x0, z0, axis, sg, color, o){
  o = o||{}; const g = new T.Group(); g.position.set(x0, o.y||0, z0); g.rotation.y = (axis === 'x' ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? -Math.PI/2 : Math.PI/2)) + (o.yaw||0); add(g);
  const wx = (lx,lz) => { lx *= sg; lz *= sg; return axis === 'x' ? [x0+lx, z0+lz] : [x0-lz, z0+lx]; };
  const col = (lx,lz,w,d,top) => { const [a,b] = wx(lx,lz); collider(a, b, axis === 'x' ? w : d, axis === 'x' ? d : w, top + (o.y||0)); };
  const burnt = o.burnt, body = burnt ? MS(0x1d1714,{roughness:1}) : MS(color,{roughness:.28,metalness:.35}), on = o.on, P = (x,y,z,w,h,d,mat,q) => box(x,y,z,w,h,d,mat,Object.assign({p:g},q)), S = [];
  const v = VT[type];
  if(v){
    const s = new T.Shape(), r = v.wr+.07, by = v.p[0][1], axs = [...v.ax].sort((a,b) => a-b); s.moveTo(...v.p[0]); for(const p of v.p.slice(1)) s.lineTo(...p);
    for(const a of axs.reverse()){ const h = Math.sqrt(Math.max(.01, r*r - (by-v.wr)*(by-v.wr))), t = Math.atan2(by-v.wr, h); s.lineTo(a+h,by); for(let k=0;k<=8;k++){ const q = t + (Math.PI-2*t)*k/8; s.lineTo(a+Math.cos(q)*r, v.wr+Math.sin(q)*r); } }
    const ge = new T.ExtrudeGeometry(s,{depth:v.W-.14,bevelEnabled:true,bevelThickness:.07,bevelSize:.05,bevelSegments:2}); ge.translate(0,0,-(v.W-.14)/2); S.push(mesh(ge, body, 0,0,0, {p:g}));
    P(0,by+.02,0, v.L-.9,.5,v.W-.5, M.black, {shadow:false});
    const [a,b,hw,A,B,HW,y0,y1] = v.c, cab = prism(a,b,hw,A,B,HW,y0,y1, burnt ? M.black : M.glass, g), c = cab.v; S.push(cab.m);
    for(const [i,j] of [[0,4],[1,5],[2,6],[3,7]]) bar(c[i],c[j],.085,body,g); for(const z of [0,1]){ const lo = c[z?3:0].clone().lerp(c[z?2:1], type === 'pickup' ? .12 : .5), hi = c[z?7:4].clone().lerp(c[z?6:5], type === 'pickup' ? .12 : .5); bar(lo,hi,.075,body,g); if(v.L > 4 && (type === 'angkot' || type === 'ambulans')){ bar(c[z?3:0].clone().lerp(c[z?2:1],.25), c[z?7:4].clone().lerp(c[z?6:5],.25), .075, body, g); } }
    prism(A-.04,B+.05,HW+.05, A+.05,B-.04,HW-.05, y1-.02,y1+.07, body, g);
    if(type === 'ambulans'){ P(-1.05,1.24,0, 2.9,1.02,1.97, body); P(-1.05,1.42,0, 2.92,.24,1.99, M.red); for(const z of [-1,1]){ P(-1.05,1.75,z*1.0,.5,.15,.012,M.red,{shadow:false}); P(-1.05,1.58,z*1.0,.16,.5,.012,M.red,{shadow:false}); } }
    if(type === 'polisi') P(-.35,.62,0, 1.9,.3,v.W+.03, M.white);
    if(type === 'pickup'){ P(-1.45,1.0,0, 2.3,.03,1.6, M.black); for(const z of [-1,1]) P(-1.42,1.0,z*.9, 2.4,.32,.09, body); P(-2.6,1.0,0,.09,.32,1.8,body); if(!burnt) for(let i=0;i<3;i++) P(-1.9+i*.55,1.03,srange(-.4,.4),.45,srange(.3,.5),.5,M.wood); }
    if(type === 'angkot' && !burnt){ P(0,.78,0, 3.7,.12,v.W+.02, M.yellow,{shadow:false}); P(.95,1.93,0,.5,.16,1.0,M.white); }
    const fx = v.L/2, ly = by+.36;
    for(const z of [-1,1]){ P(fx-.02,ly,z*(v.W/2-.28),.09,.15,.34, burnt ? M.black : on ? M.head : M.headOff,{shadow:false}); P(-fx+.0,ly+.1,z*(v.W/2-.2),.08,.17,.26, burnt ? M.black : on ? M.tail : M.tailOff,{shadow:false}); if(!burnt) P(b-.12,y0+.02,z*(hw+.14),.1,.13,.2,body); P(-.1,by+.3,z*(v.W/2+.005),.012,.42,.01,M.black,{shadow:false}); P(-.36,y0-.16,z*(v.W/2+.012),.16,.03,.02,M.metal,{shadow:false}); }
    P(fx-.01,by+.02,0,.16,.2,v.W-.1,M.dark); P(-fx+.01,by+.02,0,.16,.2,v.W-.1,M.dark); P(fx+.01,ly,0,.05,.13,v.W-1.0,M.black,{shadow:false}); if(!burnt) for(const e of [1,-1]) P(e*(fx+.085),by+.08,0,.01,.11,.42,M.paper,{shadow:false});
    for(const a of v.ax) for(const z of [-1,1]) wheel(g,a,z*(v.W/2-.1),v.wr,burnt);
    for(const q of v.col) col(...q);
    if(type === 'ambulans' || type === 'polisi'){ const y = y1+.06, bx = type === 'ambulans' ? .75 : -.4; P(bx,y,0,.26,.05,1.2,M.dark); P(bx,y+.05,-.32,.22,.13,.5,strobeR,{shadow:false}); P(bx,y+.05,.32,.22,.13,.5,strobeB,{shadow:false}); }
    if(on && !burnt){ const [hx,hz] = wx(fx+2.6,0); G.addLight(hx,.9,hz,0xffe6bd,1.5,9); for(const z of [-1,1]){ const [ax,az] = wx(fx+.12, z*(v.W/2-.28)); add(G.halo(ax,ly+.08,az,0xffe2b4,1.5,.55)); } }
  } else if(type === 'boxtruck'){
    P(0,.5,0, 8.6,.3,1.0, M.dark); const cb = prism(2.25,4.3,1.12, 2.25,3.85,1.05, .7,2.5, body, g); S.push(cb.m); const gl = prism(3.0,4.22,1.135, 3.0,3.93,1.075, 1.5,2.25, M.glass, g); gl.m.castShadow = false; P(4.12,1.5,0,.34,.66,1.9,M.glass,{rz:.23,shadow:false});
    S.push(P(-1.05,.85,0, 6.4,2.5,2.4, burnt ? body : MS(0x8f959b,{roughness:.55,metalness:.2}))); for(let i=0;i<11;i++) for(const z of [-1,1]) P(-4.1+i*.61,.9,z*1.205,.05,2.4,.03,M.concDk,{shadow:false}); for(const y of [.85,3.25]) P(-1.05,y,0,6.46,.12,2.46,M.concDk);
    P(4.3,.5,0,.16,.32,2.2,M.dark); for(const z of [-1,1]){ P(4.32,.95,z*.85,.05,.2,.34,on?M.head:M.headOff,{shadow:false}); P(-4.28,.6,z*.95,.05,.16,.3,M.tail,{shadow:false}); P(3.9,1.7,z*1.3,.06,.45,.18,M.dark); }
    for(const a of [3.1,-2.2,-3.3]) for(const z of [-1,1]) wheel(g,a,z*1.02,.5); col(3.2,0,2.1,2.3,2.55); col(-1.05,0,6.4,2.5,3.4);
  } else if(type === 'flatbed'){
    P(0,.55,0, 9,.35,.9, M.dark); S.push(P(0,.95,0, 10,.22,2.5, M.metal)); for(const s of [-1,1]) P(0,.95,s*1.27, 10,.22,.05, M.orange); for(const s of [-1,1]) P(3.2,0,s*.8,.15,.95,.15,M.dark);
    for(const a of [-3,-4.1]) for(const b of [-1.05,1.05]) wheel(g,a,b,.48); S.push(P(-2,1.17,0, 2,1.25,2, M.tarp)); S.push(P(1.6,1.17,.1, 1.4,.93,1.6, M.wood)); col(0,0,10,2.5,1.2); col(-2,0,2,2,2.42); col(1.6,.1,1.4,1.6,2.1);
  }
  g.updateMatrixWorld(true); S.forEach(solid); if(burnt && o.fire !== 0){ const [fx,fz] = wx(v ? v.L/2-.9 : 3, 0); fire(fx,(v ? 1 : 1.6),fz, o.fire||1); }
  return g;
}
function motor(x,z,ry,down,c){ const g = new T.Group(); g.position.set(x, SW + (down ? .24 : 0), z); g.rotation.set(down ? 1.25 : .12, ry, 0, 'YXZ'); add(g); const P = (a,b,c2,w,h,d,m,q) => box(a,b,c2,w,h,d,m,Object.assign({p:g},q)), bd = MS(c,{roughness:.3,metalness:.2});
  for(const a of [-.62,.62]){ mesh(new T.CylinderGeometry(.29,.29,.1,14), M.tire, a,.29,0,{rx:Math.PI/2,p:g}); mesh(new T.CylinderGeometry(.18,.18,.11,8), M.rim, a,.29,0,{rx:Math.PI/2,p:g}); }
  P(-.05,.3,0,.6,.24,.22,M.dark); P(-.38,.56,0,.75,.16,.24,bd); P(-.3,.72,0,.8,.09,.25,M.black); P(.42,.4,0,.12,.55,.3,bd,{rz:-.3}); P(.38,.98,0,.06,.05,.62,M.dark); P(.5,.86,0,.12,.14,.18,M.headOff); P(-.78,.6,0,.06,.08,.14,M.tailOff); collider(x,z,1.1,1.1,.8); }

/* ---------- perabot jalan ---------- */
function fire(x,y,z,k,noLight){ dyn.fires.push({p:V(x,y,z), k, t:0, l:noLight ? null : G.addLight(x,y+1.1,z,0xff7a28,2.1*k,13*Math.sqrt(k),{blink:t => .72+.28*Math.sin(t*11+x)*Math.sin(t*7.3+z)+.12*Math.sin(t*23)})}); }
const blobGeo = [0,1,2].map(() => { const g = new T.IcosahedronGeometry(1,1), p = g.attributes.position, m = new Map(); for(let i=0;i<p.count;i++){ const k = [p.getX(i),p.getY(i),p.getZ(i)].map(a => a.toFixed(2)).join(); if(!m.has(k)) m.set(k, rr(.72,1.16)); const s = m.get(k); p.setXYZ(i,p.getX(i)*s,p.getY(i)*s,p.getZ(i)*s); } g.computeVertexNormals(); return g; });
const leaf = [0x24361f,0x1d2f1e,0x2f4022,0x283a26].map(c => MS(c,{roughness:.7}));
function tree(x,z,s){ s = s||srange(.85,1.2); const y = C.groundY(x,z), top = V(x+srange(-.3,.3),y+2.5*s,z+srange(-.3,.3)); const t = cyl(x,y,z,.2*s,.12*s,2.6*s,MAT.trunk,{n:7}); t.updateMatrixWorld(true); solid(t);
  for(let i=0;i<3;i++){ const a = srand()*6.3; bar(top.clone().setY(y+2.1*s), V(x+Math.cos(a)*1.1*s,y+3.3*s,z+Math.sin(a)*1.1*s), .09*s, MAT.trunk); }
  for(let i=0;i<6;i++){ const a = i/6*6.3+srand(), r = i ? 1.05*s : 0, q = srange(.8,1.25)*s; mesh(spick(blobGeo), spick(leaf), x+Math.cos(a)*r, y+(i ? srange(3,3.8) : 4.3)*s, z+Math.sin(a)*r, {s:[q,q*.8,q], ry:srand()*6}); }
  collider(x,z,.5,.5,4); }
function streetLamp(x,z,tx,tz,o){ o = o||{}; const H = 6.6, ang = Math.atan2(tx-x,tz-z), L = 2.4, y = C.groundY(x,z), hx = x+Math.sin(ang)*L, hz = z+Math.cos(ang)*L, col = o.color||0xffb163, dead = o.dead;
  const p = cyl(x,y,z,.12,.075,H,M.metal,{n:8}); p.updateMatrixWorld(true); solid(p); box(x,y,z,.36,.5,.36,M.concDk); bar(V(x,y+H-.35,z), V(x+Math.sin(ang)*.7,y+H-.02,z+Math.cos(ang)*.7), .07, M.metal); bar(V(x+Math.sin(ang)*.68,y+H-.02,z+Math.cos(ang)*.68), V(hx,y+H,hz), .07, M.metal);
  box(hx,y+H-.1,hz,.34,.14,.85,M.dark,{ry:ang}); box(hx,y+H-.13,hz,.24,.04,.66, dead ? M.headOff : col === 0xffb163 ? M.lamp : M.led,{ry:ang,shadow:false});
  collider(x,z,.36,.36,H); if(dead) return;
  add(G.cone(hx,y+H-.12,hz,H-.1,2.9,col,.17)); add(G.halo(hx,y+H-.22,hz,col,2.6,.5));
  G.addLight(hx,y+H-.5,hz,col,2.5,17, o.flicker ? {blink:t => (Math.sin(t*31)+Math.sin(t*17.3)*.8 > -.5 && Math.sin(t*1.7) > -.6) ? 1 : .08} : {}); }
function signal(x,z,ax,az){ const y = C.groundY(x,z), H = 5.4, L = 4.2, p = cyl(x,y,z,.13,.09,H,M.dark,{n:8}); p.updateMatrixWorld(true); solid(p); bar(V(x,y+H-.2,z),V(x+ax*L,y+H-.05,z+az*L),.1,M.dark); collider(x,z,.36,.36,H);
  const u = (px,py,pz) => { box(px,py,pz,.36,1.05,.36,M.black); [0,1,2].forEach(i => { for(const s of [-1,1]){ const q = az ? [px+s*.19,pz] : [px,pz+s*.19]; mesh(new T.CylinderGeometry(.115,.115,.03,12), i === 1 ? amber : M.tailOff, q[0],py+.85-i*.32,q[1], {shadow:false, rx:az?0:Math.PI/2, rz:az?Math.PI/2:0}); const h = az ? [px+s*.25,pz] : [px,pz+s*.25]; box(h[0],py+.96-i*.32,h[1],az?.16:.26,.02,az?.26:.16,M.black,{shadow:false}); } }); };
  u(x+ax*(L-.3),y+H-1.15,z+az*(L-.3)); u(x+ax*.02,y+2.5,z+az*.02); const gx = x+ax*(L-.3), gz = z+az*(L-.3); dyn.blink.push(add(G.halo(gx,y+H-.62,gz,0xff9a20,1.9,.55))); G.addLight(gx,y+H-1,gz,0xff9a20,.9,9,{blink:amberOn}); }
const amberOn = t => (t*1.1)%1 < .5 ? 1 : .03;
const jerseyG = (() => { const s = new T.Shape(); [[-.3,0],[-.3,.12],[-.14,.36],[-.09,.95],[.09,.95],[.14,.36],[.3,.12],[.3,0]].forEach((p,i) => i ? s.lineTo(...p) : s.moveTo(...p)); const g = new T.ExtrudeGeometry(s,{depth:2.1,bevelEnabled:false}); g.translate(0,0,-1.05); return g; })();
function jersey(x,z,alongX,paint){ const y = C.groundY(x,z), m = mesh(jerseyG, paint||M.conc, x,y,z,{ry:alongX?Math.PI/2:0}); m.updateMatrixWorld(true); solid(m); collider(x,z,alongX?2.1:.5,alongX?.5:2.1,.95+y); }
const bagG = new T.IcosahedronGeometry(1,1);
function sandbags(x,z,alongX,n,h){ const y = C.groundY(x,z); for(let r=0;r<h;r++) for(let i=0;i<n-(r%2);i++){ const u = (i-(n-1)/2+(r%2)*.5)*.52; mesh(bagG, M.sand, x+(alongX?u:rr(-.04,.04)), y+.12+r*.2, z+(alongX?rr(-.04,.04):u), {s:alongX?[.31,.13,.2]:[.2,.13,.31], ry:rr(-.12,.12)}); }
  const px = new T.Mesh(unit,M.sand); px.scale.set(alongX?n*.52:.4,h*.2+.05,alongX?.4:n*.52); px.position.set(x,y+h*.1,z); px.updateMatrixWorld(true); solid(px); collider(x,z,px.scale.x,px.scale.z,y+h*.2+.03); }
const coneT = (x,z,fall) => { const y = C.groundY(x,z), g = new T.Group(); g.position.set(x,y+(fall?.16:0),z); g.rotation.set(fall?1.4:0,rr(0,6),0,'YXZ'); add(g); box(0,0,0,.36,.04,.36,M.orange,{p:g}); cyl(0,.04,0,.14,.03,.62,M.orange,{p:g,n:12}); cyl(0,.3,0,.095,.07,.14,M.white,{p:g,n:12}); };
function trash(x,z,n){ const y = C.groundY(x,z); for(let i=0;i<n;i++){ const s = rr(.22,.42); mesh(spick(blobGeo), i%4 ? M.bag : M.blue, x+rr(-.6,.6), y+s*.7+(i>3?.35:0), z+rr(-.5,.5), {s:[s,s*.85,s], ry:rr(0,6)}); } for(let i=0;i<3;i++) box(x+rr(-1,1),y,z+rr(-.8,.8),rr(.3,.5),rr(.2,.4),rr(.3,.5),M.wood,{ry:rr(0,3)}); collider(x,z,1.1,1,.5+y); }
function dumpster(x,z,alongX){ const y = C.groundY(x,z), m = box(x,y+.15,z,alongX?1.9:1.1,1.05,alongX?1.1:1.9,M.tarp); m.updateMatrixWorld(true); solid(m); box(x,y+1.2,z,alongX?1.98:1.18,.07,alongX?1.18:1.98,M.dark,{rz:alongX?0:.06,rx:alongX?.06:0}); for(const a of [-1,1]) for(const b of [-1,1]) cyl(x+a*(alongX?.75:.4),y,z+b*(alongX?.4:.75),.09,.09,.16,M.black); collider(x,z,alongX?1.9:1.1,alongX?1.1:1.9,1.25+y); }
function gerobak(x,z,ry,name,c){ const y = C.groundY(x,z), g = new T.Group(); g.position.set(x,y,z); g.rotation.y = ry; add(g); const P = (a,b,d,w,h,e,m,q) => box(a,b,d,w,h,e,m,Object.assign({p:g},q));
  P(0,.45,0,1.8,.65,.85,c); P(0,1.1,0,1.86,.06,.92,M.wood); for(const a of [-.86,.86]) for(const b of [-.38,.38]) P(a,1.1,b,.05,1.1,.05,M.wood); P(-.25,1.16,0,1.1,.5,.66,M.glass); P(0,2.2,.1,2.2,.06,1.5,M.red,{rx:.1}); P(0,.16,0,1.7,.3,.04,M.dark);
  for(const a of [-.5,.5]) for(const b of [-.46,.46]) mesh(new T.CylinderGeometry(.27,.27,.05,12),M.tire,a,.27,b,{rx:Math.PI/2,p:g}); mesh(new T.SphereGeometry(.07,8,6),M.lamp,.6,1.95,.2,{p:g,shadow:false}); collider(x,z,1.9,1.4,1.25+y);
  G.addLight(x,2.1+y,z,0xffb060,1.7,8); add(G.halo(x,1.95+y,z,0xffb060,1.6,.5)); for(let i=0;i<4;i++){ const a = rr(0,6.3), q = rr(1.4,2.1), f = R() < .4; cyl(x+Math.cos(a)*q,y,z+Math.sin(a)*q,.19,.14,.42,i%2?M.red:M.blue,{n:8,rz:f?1.5:0}); } }
function tent(x,z,alongX){ const w = 4.6, d = 3.6, y = C.groundY(x,z), g = new T.Group(); g.position.set(x,y,z); g.rotation.y = alongX ? 0 : Math.PI/2; add(g); const s = new T.Shape(); s.moveTo(-d/2,1.8); s.lineTo(-d/2-.1,1.74); s.lineTo(0,2.85); s.lineTo(d/2+.1,1.74); s.lineTo(d/2,1.8); s.lineTo(0,2.78); const e = new T.ExtrudeGeometry(s,{depth:w,bevelEnabled:false}); e.translate(0,0,-w/2); mesh(e,M.tentW,0,0,0,{p:g,ry:Math.PI/2});
  box(0,0,-d/2,w,1.8,.04,M.tentW,{p:g}); for(const a of [-1,1]){ box(a*w/2,0,-d/4,.04,1.8,d/2,M.tentW,{p:g}); for(const b of [-1,1]) box(a*w/2,0,b*d/2,.07,1.8,.07,M.metal,{p:g}); }
  box(0,.75,-d/2-.03,.9,.26,.01,M.red,{p:g,shadow:false}); box(0,.43,-d/2-.03,.26,.9,.01,M.red,{p:g,shadow:false}); for(const a of [-1.3,0,1.3]){ box(a,.42,-.6,.7,.08,1.9,M.white,{p:g}); for(const b of [-1.4,.2]) box(a,0,b,.6,.42,.05,M.metal,{p:g}); }
  collider(x,z-(alongX?d/2:0)+(0),alongX?w:.3,alongX?.3:w,2.2); if(!alongX) collider(x-d/2,z,.3,w,2.2); G.addLight(x,2.1+y,z,0xdfeaff,1.5,8); box(0,2.3,0,1.2,.05,.12,M.led,{p:g,shadow:false}); }
function flood(x,z,tx,tz){ const y = C.groundY(x,z), a = Math.atan2(tx-x,tz-z), H = 4.6; box(x,y,z,.9,.75,1.2,M.yellow,{ry:a}); cyl(x,y+.7,z,.05,.05,H-.7,M.metal,{n:6}); bar(V(x-Math.cos(a)*.8,y+H,z+Math.sin(a)*.8),V(x+Math.cos(a)*.8,y+H,z-Math.sin(a)*.8),.07,M.metal);
  for(const s of [-.55,.55]){ const px = x+Math.cos(a)*s, pz = z-Math.sin(a)*s; box(px,y+H-.05,pz,.5,.36,.14,M.dark,{ry:a}); box(px+Math.sin(a)*.08,y+H,pz+Math.cos(a)*.08,.42,.27,.03,M.led,{ry:a,shadow:false}); add(G.halo(px+Math.sin(a)*.14,y+H+.12,pz+Math.cos(a)*.14,0xdce8ff,2.4,.55)); }
  G.addLight(x+Math.sin(a)*3,y+3.4,z+Math.cos(a)*3,0xdce8ff,2.6,16); collider(x,z,1.1,1.1,1+y); }
function barrel(x,z){ const y = C.groundY(x,z), g = new T.Group(); g.position.set(x,y,z); g.userData.dyn = true; add(g); const S = []; const p = (a,b,c,h,m) => { const o = cyl(0,a,0,b,c,h,m,{p:g,n:16}); o.userData.dyn = true; return o; };
  S.push(p(0,.3,.3,.9,M.red)); for(const h of [0,.29,.58,.87]) p(h,.315,.315,.035,M.dark); p(.36,.303,.303,.16,M.yellow); g.updateMatrixWorld(true); const b = {g, x, z, y, hp:30, box:collider(x,z,.6,.6,.9+y), mesh:S[0]}; S[0].userData.barrel = b; solid(S[0]); dyn.barrels.push(b); return b; }
function halte(x,z,face){ const y = C.groundY(x,z), g = new T.Group(); g.position.set(x,y,z); g.rotation.y = face; add(g); const P = (a,b,d,w,h,e,m,q) => box(a,b,d,w,h,e,m,Object.assign({p:g},q)); P(0,2.4,.1,4.2,.1,1.7,M.blue); for(const a of [-1.9,1.9]) P(a,0,-.55,.09,2.4,.09,M.metal); P(0,.45,-.35,3,.07,.45,M.metal); P(0,.6,-.6,3.7,1.6,.03,M.glass); P(1.98,.4,.05,.12,1.8,1.05,M.dark); P(1.91,.5,.05,.02,1.6,.9,NB(0x9fd0ff,.9),{shadow:false}); P(0,2.28,.1,2.4,.05,.12,M.led,{shadow:false});
  const alongX = Math.abs(Math.sin(face)) < .5; collider(x,z,alongX?4:.9,alongX?.9:4,.6+y); G.addLight(x,2+y,z,0xcfe4ff,1.6,8); }
function papers(n){ for(let i=0;i<n;i++){ const x = rr(-44,44), z = rr(-44,44), m = mesh(unit, R() < .7 ? M.paper : M.wood, x, C.groundY(x,z)+.012, z, {s:[rr(.12,.34),.006,rr(.12,.3)], ry:rr(0,3), shadow:false}); m.rotation.x = rr(-.05,.05); } }

/* ---------- jalan & trotoar ---------- */
function roadCanvas(){
  const N = TOUCH ? 2048 : 4096, s = N/100, P = v => (v+50)*s, c = cv(N,N), g = c.getContext('2d'); g.fillStyle = '#4a4b4e'; g.fillRect(0,0,N,N);
  g.globalAlpha = .55; g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(G.noiseC,0,0,N,N); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  for(let i=0;i<34;i++){ const v = rr(40,66)|0; g.fillStyle = `rgba(${v},${v},${v+2},.8)`; const x = R()*N, y = R()*N, w = rr(1,5)*s, h = rr(1,4)*s; g.fillRect(x,y,w,h); g.strokeStyle = 'rgba(18,18,20,.8)'; g.lineWidth = s*.05; g.strokeRect(x,y,w,h); }
  for(let i=0;i<50;i++){ const x = R()*N, y = R()*N, q = rr(.3,1.6)*s, k = g.createRadialGradient(x,y,0,x,y,q); k.addColorStop(0,'rgba(12,12,14,.65)'); k.addColorStop(1,'rgba(12,12,14,0)'); g.fillStyle = k; g.fillRect(x-q,y-q,q*2,q*2); }
  const paint = 'rgba(222,220,208,.82)', far = v => !ROADS.some(q => Math.abs(v-q) < RW+4.2); g.fillStyle = paint;
  for(const r of ROADS) for(let t=-50;t<50;t+=6){ const m = t+1.25; if(!far(m)) continue; g.fillRect(P(t),P(r)-.075*s,2.5*s,.15*s); g.fillRect(P(r)-.075*s,P(t),.15*s,2.5*s); }
  g.fillStyle = 'rgba(226,170,44,.7)'; for(const r of ROADS) for(const e of [r-RW+.3,r+RW-.3]) for(const [a,b] of [[-50,-33],[-23,-5],[5,23],[33,50]]){ g.fillRect(P(a),P(e)-.05*s,(b-a)*s,.1*s); g.fillRect(P(e)-.05*s,P(a),.1*s,(b-a)*s); }
  g.fillStyle = paint; for(const cx of ROADS) for(const cz of ROADS) for(const k of [-1,1]){ const xa = cx+(k>0?RW+.8:-RW-3.4), za = cz+(k>0?RW+.8:-RW-3.4); for(let z=cz-RW+.6;z<cz+RW-.6;z+=1.05) g.fillRect(P(xa),P(z),2.6*s,.55*s); for(let x=cx-RW+.6;x<cx+RW-.6;x+=1.05) g.fillRect(P(x),P(za),.55*s,2.6*s); }
  g.save(); g.translate(P(2.5),P(-13.4)); g.font = `900 ${2.4*s}px Impact, sans-serif`; g.textAlign = 'center'; g.scale(.72,1.5); g.fillText('PELAN',0,0); g.restore();
  // cat aus, bekas rem, noda darah
  g.globalCompositeOperation = 'source-atop'; for(let i=0;i<9000;i++){ g.fillStyle = `rgba(${rr(50,74)|0},${rr(50,74)|0},${rr(52,76)|0},.5)`; g.fillRect(R()*N,R()*N,rr(.03,.22)*s,rr(.03,.16)*s); } g.globalCompositeOperation = 'source-over';
  const skid = (x,z,a,L) => { g.save(); g.translate(P(x),P(z)); g.rotate(a); for(const o of [-.75,.75]){ const k = g.createLinearGradient(0,0,L*s,0); k.addColorStop(0,'rgba(8,8,9,0)'); k.addColorStop(.6,'rgba(8,8,9,.8)'); k.addColorStop(1,'rgba(8,8,9,.75)'); g.fillStyle = k; g.fillRect(0,(o-.11)*s,L*s,.22*s); } g.restore(); };
  skid(-15,-2.2,.1,8); skid(2.4,13,-1.7,9); skid(20,3,3.2,8); skid(-26,-16,1.4,7);
  const blood = (x,z,r) => { for(let i=0;i<26;i++){ const a = R()*6.3, q = Math.pow(R(),1.7)*r; g.fillStyle = `rgba(${rr(48,74)|0},6,5,.6)`; g.beginPath(); g.ellipse(P(x+Math.cos(a)*q),P(z+Math.sin(a)*q),rr(.05,.4)*s*(1-q/r*.7),rr(.04,.3)*s*(1-q/r*.7),a,0,7); g.fill(); } };
  for(const [x,z,r] of [[-2.6,-6.5,1.6],[3.4,2,1.1],[7,-1.5,1.4],[-9,1.4,1.6],[1,9,1.3],[14,-2.4,1.2],[-2,-20,1.6],[27,-10,1.5],[-29,8,1.4]]) blood(x,z,r);
  for(const [x,z] of [[9,2],[-12,-2.5],[2.5,-17],[-30,12],[16,-27],[30,-9],[-2,33]]){ g.fillStyle = '#26282b'; g.beginPath(); g.arc(P(x),P(z),.45*s,0,7); g.fill(); g.strokeStyle = '#5d6165'; g.lineWidth = s*.05; for(const q of [.42,.28,.14]){ g.beginPath(); g.arc(P(x),P(z),q*s,0,7); g.stroke(); } }
  return c;
}
let road = null, pave = null;
function groundMats(){
  if(road) return;
  const rc = roadCanvas(); road = G.wetMat({map:G.canvasTex(rc.width, rc.height, g => g.drawImage(rc,0,0))}); road.userData.keep = true;
  const pc = cv(512,512), hc = cv(512,512), g = pc.getContext('2d'), h = hc.getContext('2d'); g.fillStyle = '#4b4c4e'; g.fillRect(0,0,512,512); h.fillStyle = '#404040'; h.fillRect(0,0,512,512);
  for(let y=0;y<4;y++) for(let x=0;x<4;x++){ const v = rr(104,134)|0, o = y%2*64; for(const w of [0,512]){ g.fillStyle = `rgb(${v},${v-2},${v-5})`; g.fillRect(x*128+o+3-w,y*128+3,122,122); h.fillStyle = `rgb(${v+50},${v+50},${v+50})`; h.fillRect(x*128+o+3-w,y*128+3,122,122); } } g.globalAlpha = .5; g.globalCompositeOperation = 'multiply'; g.drawImage(G.noiseC,0,0,512,512);
  pave = G.wetMat({map:G.canvasTex(512,512,q => q.drawImage(pc,0,0)), normalMap:G.normalFrom(hc,1.4)}); pave.userData.keep = true;
}
function slab(x0,z0,x1,z1,y,mat,k){ const g = new T.PlaneGeometry(x1-x0,z1-z0); g.rotateX(-Math.PI/2); const u = g.attributes.uv; for(let i=0;i<4;i++) u.setXY(i,u.getX(i)*(x1-x0)/k,u.getY(i)*(z1-z0)/k); return mesh(g,mat,(x0+x1)/2,y,(z0+z1)/2,{shadow:false}); }

const TYPE = [['ruko','ruko','parkir','ruko'],['ruko','ruko','taman','ruko'],['parkir','ruko','pos','ruko'],['ruko','taman','ruko','ruko']];
const grass = MS(0x33402a,{roughness:1}), soil = MS(0x3d3327,{roughness:1}), asph = MS(0x3a3b3e);
function build(){
  groundMats(); mats(); qp = Quads(); signI = 0; for(const k in dyn) dyn[k].length = 0;
  const gm = new T.Mesh(new T.PlaneGeometry(100,100), road); gm.rotation.x = -Math.PI/2; gm.receiveShadow = true; gm.userData.dyn = true; add(gm); C.setGround(gm);
  const og = new T.Mesh(new T.PlaneGeometry(400,400), MS(0x15161a)); og.rotation.x = -Math.PI/2; og.position.y = -.02; og.userData.dyn = true; add(og); G.wetMeshes.push(gm, og);
  let heroB = null;
  for(let i=0;i<4;i++) for(let j=0;j<4;j++){
    const [x0,x1] = SPANS[i], [z0,z1] = SPANS[j], a = x0 === -46 ? -50 : x0, b = x1 === 46 ? 50 : x1, c = z0 === -46 ? -50 : z0, d = z1 === 46 ? 50 : z1, t = TYPE[i][j];
    { const sb = box((a+b)/2,0,(c+d)/2,b-a,SW-.004,d-c,M.concDk,{shadow:false}); sb.userData.flat = true; sb.updateMatrixWorld(true); solid(sb); } slab(a+.18,c+.18,b-.18,d-.18,SW,pave,2.6); for(const [x,z,w,e] of [[(a+b)/2,c+.09,b-a,.18],[(a+b)/2,d-.09,b-a,.18],[a+.09,(c+d)/2,.18,d-c],[b-.09,(c+d)/2,.18,d-c]]) box(x,0,z,w,SW+.004,e,M.conc,{shadow:false});
    const l0 = x0+2.6, l1 = x1-2.6, m0 = z0+2.6, m1 = z1-2.6, inner = (i === 1 || i === 2) && (j === 1 || j === 2);
    if(t === 'ruko'){ const st = []; if(i > 0) st.push('w'); if(i < 3) st.push('e'); if(j > 0) st.push('n'); if(j < 3) st.push('s'); const u = ruko(l0,m0,l1,m1,st,inner?2:1,inner?4:3); if(i === 1 && j === 1) heroB = u[u.length-1]; if(i === 2 && j === 1) hotel(u[0], l0, m1); }
    else if(t === 'taman'){ slab(l0,m0,l1,m1,SW+.012,i === 1 ? grass : soil,2); C.fenceRect(l0+.2,m0+.2,l1-.2,m1-.2,{n:true,s:true,e:true,w:true}); const cx = (l0+l1)/2, cz = (m0+m1)/2; for(let k=0,s=[];k<16 && s.length<5;k++){ const x = srange(l0+1.8,l1-1.8), z = srange(m0+1.8,m1-1.8); if(Math.hypot(x-cx,z-cz) < 2.4 || s.some(p => Math.hypot(p[0]-x,p[1]-z) < 3)) continue; s.push([x,z]); tree(x,z); }
      C.bench(cx,m0+1.5,true); cyl(cx,SW,cz,1.15,1.05,.5,M.conc,{n:14}); cyl(cx,SW+.5,cz,.42,.3,1.5,M.conc,{n:10}); mesh(spick(blobGeo),M.concDk,cx,2.5,cz,{s:[.4,.55,.4]}); collider(cx,cz,2.2,2.2,.62); for(const [e,f] of [[l0+1,m1-1],[l1-1,m0+1]]) lampu(e,f); }
    else if(t === 'parkir'){ slab(l0,m0,l1,m1,SW+.01,asph,3); const pl = MS(0xb8b6aa); for(let x=l0+.4;x<=l1;x+=2.8){ box(x,SW,m0+2.4,.1,.015,4.2,pl,{shadow:false}); box(x,SW,m1-2.4,.1,.015,4.2,pl,{shadow:false}); }
      let n = 0; for(let x=l0+.4;x+2.8<=l1+.2;x+=2.8) for(const [z,s] of [[m0+2.5,-1],[m1-2.5,1]]) if(srand() < .5 && n < 5){ n++; vehicle(spick(['sedan','jeep','angkot','pickup']),x+1.4,z,'z',s,spick([0x9da3ab,0x2d4c86,0x3b3f47,0x8a221c,0xb9b3a4]),{y:SW}); } lampu(l0+.6,(m0+m1)/2); }
    else pos(l0,m0,l1,m1);
  }
  qp.done(posterMat);
  // papan darurat raksasa di atap, terlihat sejak detik pertama
  if(heroB){ const q = Quads(), W = new T.Color(1,1,1), bx = heroB.cx, bz = heroB.cz+heroB.d/2-.4, y = heroB.H+1.1; q.q(V(bx-3.6,y,bz+.13),V(1,0,0),UP,7.2,3.6,V(0,0,1),[0,0,1,1],W); q.done(billMat); box(bx,y-.12,bz,7.5,3.84,.2,M.dark); for(const e of [-2.8,0,2.8]) bar(V(bx+e,heroB.H-.1,bz-.1),V(bx+e,y+3.4,bz-.1),.12,M.metal); G.addLight(bx,y+1.4,bz+2.6,0xff4a30,2.2,15); }
  // lampu jalan & lampu lalu lintas
  let k = 0; for(const cx of ROADS) for(const cz of ROADS) [[1,1],[-1,-1],[1,-1],[-1,1]].forEach(([a,b],n) => { const x = cx+a*(RW+.9), z = cz+b*(RW+.9); if(Math.abs(x) > 46 || Math.abs(z) > 46) return; if(n < 2){ k++; streetLamp(x,z,cx+a*1.6,cz+b*1.6,{dead:k%7 === 5, flicker:k%7 === 3, color:k%3 ? 0xffb163 : 0xd5e4ff}); } else signal(x,z,n === 2 ? -a : 0,n === 2 ? 0 : -b); });
  cables(); traffic(); streetProps(); skyline(); papers(TOUCH ? 90 : 240);
}
function lampu(x,z){ const y = C.groundY(x,z); cyl(x,y,z,.07,.05,2.8,M.dark,{n:7}); mesh(new T.SphereGeometry(.17,10,8),M.lamp,x,y+2.9,z,{shadow:false}); collider(x,z,.3,.3,3); add(G.halo(x,y+2.9,z,0xffb060,2,.5)); G.addLight(x,y+2.7,z,0xffb060,1.7,10); }
function hotel(u, x, z){ const q = Quads(), W = new T.Color(1,1,1), y = 5.2; for(const s of [1,-1]) q.q(V(x-.1-(s>0?1.1:0),y,z-1.2+s*.09),V(s,0,0),UP,1.1,5.2,V(0,0,s),[0,0,1,1],W); q.done(hotelMat); box(x-.65,y-.06,z-1.2,1.18,5.32,.15,M.dark); G.addLight(x-1.1,y+2.2,z+.4,0xff3d7f,2.3,14); }
function cables(){
  const tops = {}; const pole = (x,z,ax) => { const y = SW, H = 8; const p = cyl(x,y,z,.17,.11,H,M.pole,{n:8}); p.updateMatrixWorld(true); solid(p); collider(x,z,.36,.36,H); for(const h of [7.5,6.8]) box(x,y+h,z,ax?.09:1.7,.1,ax?1.7:.09,M.wood); if(srand() < .5){ cyl(x+(ax?0:.38),y+5.6,z+(ax?.38:0),.24,.24,.75,M.concDk,{n:10}); } return V(x,y,z); };
  const run = (pts, ax) => { const P = pts.map(([x,z]) => pole(x,z,ax)); for(let i=0;i<P.length-1;i++) for(const [o,h] of [[-.75,7.62],[-.25,7.62],[.3,7.62],[.75,7.62],[-.5,6.92],[.45,6.92],[0,6.2],[.1,6.1]]){ const s = ax ? V(0,h,o) : V(o,h,0); wire(P[i].clone().add(s),P[i+1].clone().add(s),srange(.5,1.3),h < 6.5 ? .035 : .016); }
    for(const p of P){ const c = V(p.x+srange(-3,3),srange(5,7),p.z); if(ax) c.z = p.z > 0 ? p.z+3 : p.z-2.4; else c.x = p.x > 0 ? p.x+2.6 : p.x-2.6; wire(p.clone().setY(6.7),c,.35,.016); } };
  run([[-43,5.6],[-14.5,5.6],[14.5,5.6],[43,5.6]], true); run([[-5.6,-43],[-5.6,-15],[-5.6,15],[-5.6,43]], false);
}
function traffic(){
  [[14,3.4,'x',-1,'boxtruck',0xb7bcc4],[-14,-3.4,'x',1,'sedan',0xa8adb4],[-14,-24.4,'x',1,'flatbed',0],[-3.5,15,'z',-1,'jeep',0x8a1f18],[3.5,-14,'z',1,'angkot',0x1f64a8],[14,31.6,'x',-1,'sedan',0x25447c],[31.6,-14,'z',1,'boxtruck',0x9aa3a0],
   [-24.4,14,'z',-1,'angkot',0x2c7a4a],[40,-3.6,'x',1,'sedan',0x6a6f78],[3.6,-40,'z',1,'jeep',0x2f5a48],[-40,3.6,'x',-1,'pickup',0x6e3a2c]].forEach(([x,z,a,s,t,c],i) => vehicle(t,x,z,a,s,c,{on:i === 4 || i === 1}));
  vehicle('ambulans',7.6,-2.7,'x',-1,0xd4d7da,{on:true}); vehicle('polisi',-7.4,2.6,'x',1,0x16181d,{on:true});
  vehicle('sedan',2.8,-24.6,'z',1,0,{burnt:true,fire:1.25}); vehicle('jeep',-20,2.8,'x',1,0,{burnt:true,fire:1.1}); vehicle('angkot',25.6,18,'z',1,0,{burnt:true,fire:.9});
  G.addLight(7.4,2.9,-2.7,0xff2418,2.4,13,{blink:t => stro(t,0)}); G.addLight(7.4,2.9,-1.6,0x3a66ff,2.6,13,{blink:t => stro(t,.5)}); G.addLight(-7.8,2.1,2.6,0x3a66ff,2.4,12,{blink:t => stro(t,.25)});
}
const stro = (t,o) => { const q = (t*1.5+o)%1; return q < .1 || (q > .16 && q < .26) ? 1 : .02; };
function streetProps(){
  for(const r of ROADS) for(const s of [-1,1]) for(const o of [-3.4,-1.15,1.1,3.35]){ jersey(s*45.3,r+o,false,o === 1.1 ? M.red : null); jersey(r+o,s*45.3,true,o === 1.1 ? M.red : null); }
  for(const [x,z,a] of [[-5.9,-11.5,true],[17,6.4,true],[-22.4,-9,false],[22.4,-18,false],[34,-20,false],[-34,15,false]]) dumpster(x,z,a);
  for(const [x,z,n] of [[5.7,-9.4,6],[-5.8,-20.6,5],[-12,5.8,6],[22.3,-6,5],[-33.6,-7,6],[33.7,8,5],[12,-22.4,6],[-22.3,-21,5]]) trash(x,z,n);
  gerobak(6.5,-19.4,Math.PI/2,'',M.blue); gerobak(-6.6,-16.4,-Math.PI/2,'',M.yellow); gerobak(20,-5.9,0,'',M.tarp); gerobak(-34,-3.4,.2,'',M.red);
  halte(-6.1,10.6,Math.PI/2); halte(10.5,-6.1,0); for(const [x,z,r,d,c] of [[6.2,-11.8,.3,0,0x8a1a16],[6.3,-12.8,.25,0,0x1c3f78],[-9.4,-5.9,1.6,1,0x222428],[-6.3,-8.4,.1,0,0x2a6a48],[13.4,-5.9,1.7,0,0x9a9da2],[22.2,-13,.2,1,0x8a1a16],[-22.2,17,.2,0,0x1c3f78]]) motor(x,z,r,d,c);
  for(const [x,z,f] of [[4.6,-4.9,0],[3.2,-5.4,1],[5,1.6,0],[-4.4,4.6,0],[-3.1,5.3,1],[-4.9,-1,0],[1.4,6.4,0],[10.8,-.6,1],[-11,1,0]]) coneT(x,z,f);
  sandbags(-1.9,-9.2,true,7,4); sandbags(9.4,2.6,false,6,3); sandbags(-13,1,false,6,4); sandbags(0,22,true,8,4); jersey(-3.9,-9.2,true); jersey(4.3,-8.4,true); jersey(11.4,.4,false); jersey(-4,9.6,true);
  for(const [x,z] of [[4.3,-5.9],[12.6,-1.5],[-10.8,-1.3],[-3.4,-23],[3.9,18.4],[-18.8,-2.6],[27,-3],[-27.4,4],[21.7,24.6],[-24.6,-26],[25,-26.4],[-3.6,-34]]) barrel(x,z);
  for(const [x,z] of [[-2.2,3.2],[22,-1.2],[-25.5,-7]]){ cyl(x,0,z,.31,.31,.88,M.rust,{n:14}); collider(x,z,.6,.6,.9); fire(x,.85,z,.5); }   // drum api unggun
  for(const [x,z] of [[9,2],[2.5,-17],[-30,12],[30,-9]]) dyn.steam.push(V(x,.05,z));
  const q = Quads(), W = new T.Color(1,1,1); for(const [a,b] of [[V(-5.6,1.1,-6.2),V(-5.6,1.1,-15)],[V(5.9,1.1,-5.9),V(16,1.1,-5.6)]]){ const d = b.clone().sub(a), L = d.length(); d.normalize(); const n = UP.clone().cross(d); q.q(a.clone().setY(1),d,UP,L,.16,n,[0,0,L/1.6,1],W); q.q(b.clone().setY(1),d.clone().negate(),UP,L,.16,n.clone().negate(),[0,0,L/1.6,1],W); } q.done(plastic);
}
function pos(x0,z0,x1,z1){   // pos karantina
  slab(x0,z0,x1,z1,SW+.01,asph,3); const cx = (x0+x1)/2, cz = (z0+z1)/2; tent(cx-3.2,z1-2.3,true); tent(cx+3,z1-2.3,true); flood(x0+.4,z0+1.4,x0-5,z0-7); flood(x1-1,cz,cx,cz);
  sandbags(cx-3,z0+.4,true,8,4); sandbags(cx+4,z0+.4,true,6,4); sandbags(x0,cz+1.5,false,8,4); for(const [x,z] of [[cx-1.4,cz-2],[cx+2.6,cz-1.3],[cx+3.6,cz-1.6]]){ const m = box(x,SW,z,1,.75,.8,M.tarp); m.updateMatrixWorld(true); solid(m); collider(x,z,1,.8,.87); box(x,SW+.75,z,1.04,.06,.84,M.dark); }
  for(let i=0;i<5;i++) box(cx-4.6+i*.95,SW,cz-.6,.62,.2,1.75,M.bag); vehicle('jeep',x1-2,z0+3,'z',-1,0x3a4a34,{y:SW,on:false}); barrel(cx+.6,cz-2.4); barrel(cx+1.25,cz-2.1);
}
function skyline(){   // gedung latar di luar batas area
  const q = [0,1,2].map(() => Quads()), dim = new T.Color(.55,.56,.62);
  for(const s of [-1,1]) for(const X of [true,false]) for(const ring of [0,1]) for(let t=-78;t<78;){ const w = srange(8,14), mid = t+w/2; if(!ring && ROADS.some(r => Math.abs(mid-r) < RW+w/2+.6)){ t += 2; continue; }
    const fl = Math.floor(ring ? srange(6,14) : srange(3,7)), H = fl*3.3, off = ring ? 78 : 51, k = Math.floor(srand()*3), n = X ? V(0,0,-s) : V(-s,0,0), r = UP.clone().cross(n), nb = Math.round(w/3.2), bw = (w-.5)/nb, c = X ? V(mid,0,s*off) : V(s*off,0,mid);
    const o = c.clone().addScaledVector(r,-(w-.5)/2); for(let f=0;f<fl;f++) for(let b=0;b<nb;b++) q[k].q(o.clone().addScaledVector(r,b*bw).setY(f*3.3), r, UP, bw, 3.3, n, cellUV(srand() < .2 ? Math.floor(srand()*4) : 4+Math.floor(srand()*12),4,4), dim);
    box(c.x-n.x*5.1,0,c.z-n.z*5.1,X?w-.5:10,H,X?10:w-.5,M.black,{shadow:false}); if(ring && srand() < .3){ box(c.x-n.x*4,H,c.z-n.z*4,.2,5,.2,M.dark,{shadow:false}); add(G.halo(c.x-n.x*4,H+5,c.z-n.z*4,0xff2a1a,2.6,.7)); } t += w; }
  q.forEach((x,i) => x.done(styles[i]));
}
/* ---------- animasi benda kota tiap frame ---------- */
const base = {a:amber.color.clone(), r:strobeR.color.clone(), b:strobeB.color.clone()};
function update(t, dt, cam){
  const a = amberOn(t); amber.color.copy(base.a).multiplyScalar(.25+.75*a); for(const h of dyn.blink) h.material.opacity = a;
  strobeR.color.copy(base.r).multiplyScalar(.2+.8*stro(t,0)); strobeB.color.copy(base.b).multiplyScalar(.2+.8*stro(t,.5));
  const near = f => { const d = Math.hypot(f.x-cam.x,f.z-cam.z); return d < 46 ? (d < 24 ? 1 : .5) : 0; };
  for(const f of dyn.fires){ f.t -= dt; const n = near(f.p); if(f.t <= 0 && n){ f.t = (TOUCH ? .12 : .055)/n; G.FX.fire(f.p, f.k); if(R() < .22) G.FX.smoke(V(f.p.x,f.p.y+.9*f.k,f.p.z), f.k, true); } }
  for(const s of dyn.steam) if(near(s) && R() < dt*2.6) G.FX.smoke(s, .55, false);
}
return {build, vehicle, tree, streetLamp, update, dyn, barrel, fire, M, NB};
};
