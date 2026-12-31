/* Zona Merah — mesin grafis.
   Alur satu frame: bayangan -> pantulan aspal -> adegan HDR (MSAA) -> SSAO -> bloom -> komposit (ACES + grading).
   Mode "rendah" (bawaan HP) melewati semua tahap itu dan menggambar langsung ke layar.
   Dipakai index.html lewat window.ZMGrafis(...). */
window.ZMGrafis = function(renderer, scene, camera, TOUCH){
'use strict';
const T = THREE, V3 = (x,y,z) => new T.Vector3(x,y,z);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v)), lerp = (a,b,t) => a+(b-a)*t, rand = (a,b) => a+Math.random()*(b-a);
const HDR = renderer.capabilities.isWebGL2 && (!!renderer.extensions.get('EXT_color_buffer_float') || !!renderer.extensions.get('EXT_color_buffer_half_float'));

/* ---------- tekstur ---------- */
function canvasTex(w, h, draw, opt){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = Math.min(TOUCH ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
  return Object.assign(t, opt||{});
}
// peta normal dari kanvas ketinggian (abu-abu); sambungannya mulus karena koordinat dibungkus
function normalFrom(src, k){
  const w = src.width, h = src.height, a = src.getContext('2d').getImageData(0,0,w,h).data;
  return canvasTex(w, h, g => {
    const im = g.createImageData(w,h), d = im.data, H = (x,y) => a[(((y+h)%h)*w + (x+w)%w)*4];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const dx = (H(x-1,y)-H(x+1,y))/255*k, dy = (H(x,y+1)-H(x,y-1))/255*k, l = 1/Math.hypot(dx,dy,1), i = (y*w+x)*4;
      d[i] = (dx*l*.5+.5)*255; d[i+1] = (dy*l*.5+.5)*255; d[i+2] = (l*.5+.5)*255; d[i+3] = 255;
    }
    g.putImageData(im,0,0);
  });
}
// derau nilai bertingkat yang bisa diulang tanpa sambungan
function noiseCanvas(N, oct, base){
  const f = new Float32Array(N*N); let amp = 1, sum = 0;
  for(let o=0;o<oct;o++){
    const n = base<<o, g = Float32Array.from({length:n*n}, Math.random);
    for(let y=0;y<N;y++) for(let x=0;x<N;x++){
      const u = x/N*n, v = y/N*n, i = u|0, j = v|0; let a = u-i, b = v-j; a = a*a*(3-2*a); b = b*b*(3-2*b);
      const i1 = (i+1)%n, j1 = (j+1)%n;
      f[y*N+x] += amp*lerp(lerp(g[j*n+i],g[j*n+i1],a), lerp(g[j1*n+i],g[j1*n+i1],a), b);
    }
    sum += amp; amp *= .5;
  }
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N,N);
  for(let i=0;i<N*N;i++){ const v = f[i]/sum*255; im.data[i*4] = im.data[i*4+1] = im.data[i*4+2] = v; im.data[i*4+3] = 255; }
  g.putImageData(im,0,0); return c;
}
const noiseC = noiseCanvas(256, 5, 4), noiseTex = canvasTex(256,256, g => g.drawImage(noiseC,0,0));
// butiran aspal: kerikil + retakan; r = kecerahan, dipakai juga untuk normal
const asphaltC = document.createElement('canvas'); asphaltC.width = asphaltC.height = 512;
{ const g = asphaltC.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0,0,512,512);
  g.globalAlpha = .35; g.drawImage(noiseC,0,0,512,512); g.globalAlpha = 1;
  for(let i=0;i<26000;i++){ const v = 70+Math.random()*130|0, s = 1+Math.random()*2.2; g.fillStyle = `rgba(${v},${v},${v},.55)`; g.fillRect(Math.random()*512, Math.random()*512, s, s); }
  g.strokeStyle = 'rgba(20,20,20,.75)'; g.lineWidth = 1.6;
  for(let k=0;k<5;k++){ let x = 60+Math.random()*390, y = 60+Math.random()*390, a = Math.random()*6; g.beginPath(); g.moveTo(x,y);
    for(let i=0;i<12;i++){ a += rand(-.7,.7); x += Math.cos(a)*12; y += Math.sin(a)*12; g.lineTo(x,y); } g.stroke(); } }
const detailTex = canvasTex(512,512, g => g.drawImage(asphaltC,0,0)), detailN = normalFrom(asphaltC, 1.6);

/* ---------- uniform bersama ---------- */
const NL = 8;
const U = {
  uT:{value:0}, uWet:{value:0}, uFlash:{value:0}, uCity:{value:0}, uNoise:{value:noiseTex}, uDet:{value:detailTex}, uDetN:{value:detailN},
  uRefl:{value:null}, uReflM:{value:new T.Matrix4()}, uReflOn:{value:0},
  uLP:{value:Array.from({length:NL}, () => new T.Vector4(0,-99,0,1))}, uLC:{value:Array.from({length:NL}, () => V3(0,0,0))},
  uTP:{value:V3(0,-99,0)}, uTD:{value:V3(0,0,-1)}, uCam:{value:V3()}, uRainA:{value:1}
};
const HASH = `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }`;

/* ---------- tambalan shader bawaan three ----------
   1) semua warna dianggap sRGB lalu diubah ke linear, 2) kabut dihitung sebelum tone mapping,
   3) permukaan menjadi basah sesuai uWet, 4) bahan ber-define WET_REFL memantulkan adegan. */
const FOG = `
#ifdef USE_FOG
  float fogF = 1.0 - exp(-fogDensity*fogDensity*fogDepth*fogDepth);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor*(1.0 + uFlash*5.0), fogF);
#endif
#include <tonemapping_fragment>`;
const fogFix = s => s.replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', FOG);
const share = (sh, keys) => { for(const k of keys) sh.uniforms[k] = U[k]; };
T.MeshBasicMaterial.prototype.onBeforeCompile = T.PointsMaterial.prototype.onBeforeCompile = T.LineBasicMaterial.prototype.onBeforeCompile = function(sh){
  share(sh, ['uFlash']);
  sh.fragmentShader = fogFix('uniform float uFlash;\n' + sh.fragmentShader)
    .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = pow(max(diffuseColor.rgb, 0.), vec3(2.2));');
};
T.MeshStandardMaterial.prototype.onBeforeCompile = function(sh){
  share(sh, ['uFlash','uT','uWet','uNoise','uDet','uDetN','uRefl','uReflM','uReflOn']);
  sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
    vec4 wpp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wpp = instanceMatrix*wpp;
    #endif
    vWP = (modelMatrix*wpp).xyz;`);
  sh.fragmentShader = fogFix(`varying vec3 vWP;
uniform float uFlash, uT, uWet, uReflOn; uniform sampler2D uNoise, uDet, uDetN, uRefl; uniform mat4 uReflM;` + HASH + `
vec2 ripples(vec2 p, float t){
  vec2 g = vec2(0.);
  for(int k=0;k<2;k++){
    vec2 q = p*(k == 0 ? 2.1 : 3.4) + float(k)*17.3, c = floor(q), f = fract(q) - .5;
    float h = h12(c), ph = fract(t*(.8+h*.6) + h*7.);
    vec2 d = f - (vec2(h12(c+3.1), h12(c+7.7)) - .5)*.45; float r = length(d), w = r - ph*.4;
    g += d/max(r,.001)*sin(w*60.)*exp(-w*w*420.)*(1.-ph)*smoothstep(.5,.4,r);
  }
  return g;
}
` + sh.fragmentShader)
  .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = pow(max(diffuseColor.rgb, 0.), vec3(2.2));')
  .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = pow(max(totalEmissiveRadiance, 0.), vec3(2.2));')
  .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    vec3 wN = inverseTransformDirection(normal, viewMatrix);
    float camD = length(vViewPosition);
    #ifdef WET_REFL
      vec3 dt = texture2D(uDet, vWP.xz*.42).rgb;
      #ifndef USE_NORMALMAP
        diffuseColor.rgb *= .35 + dt.r*dt.r*2.3;
        vec2 dn = texture2D(uDetN, vWP.xz*.42).xy*2. - 1.;
        wN = normalize(wN + vec3(dn.x,0.,-dn.y)*.55*smoothstep(28.,4.,camD));
      #endif
      float pn = texture2D(uNoise, vWP.xz*.031).r*.62 + texture2D(uNoise, vWP.xz*.117 + .37).r*.38;
      float pud = smoothstep(.50, .575, pn + (dt.r-.5)*.05)*uWet*step(.5, wN.y);
      vec2 rip = camD < 24. ? ripples(vWP.xz, uT)*smoothstep(24.,8.,camD)*.34*uWet : vec2(0.);
      wN = normalize(mix(wN, vec3(rip.x, 1., rip.y), max(pud, .0)));
      diffuseColor.rgb *= mix(1., .5, uWet)*mix(1., .45, pud);
      roughnessFactor = mix(mix(roughnessFactor, .40 + dt.r*.18, uWet), .05, pud);
      normal = normalize((viewMatrix*vec4(wN,0.)).xyz);
    #else
      float upF = smoothstep(.3, .9, wN.y);
      diffuseColor.rgb *= mix(1., .74, uWet)*mix(.62, 1., smoothstep(-.05, .9, vWP.y + upF));   // bayangan kontak di kaki dinding
      roughnessFactor = mix(roughnessFactor, max(.12, roughnessFactor*mix(.7,.42,upF)), uWet);
    #endif`)
  .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
    #ifdef WET_REFL
      vec3 wV = normalize(cameraPosition - vWP);
      float fr = pow(1. - clamp(dot(wV, vec3(0.,1.,0.)), 0., 1.), 4.);
      if(uReflOn > .5){
        vec4 rp = uReflM*vec4(vWP, 1.); vec2 ruv = rp.xy/rp.w;
        float jit = h12(gl_FragCoord.xy), st = mix(.062, .005, pud);
        vec3 rc = vec3(0.);
        for(int i=0;i<8;i++){ float k = (float(i) + jit)/8. - .5;
          rc += min(texture2D(uRefl, ruv + vec2(wN.x*.05 + k*st*.12*sin(jit*40.), wN.z*.05*mix(.2,1.,pud) + k*st)).rgb, vec3(7.)); }
        outgoingLight += rc/8.*uWet*mix(.10 + .42*fr, .16 + .84*fr, pud);
      }
    #endif
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
};
// bahan tanah yang memantulkan
function wetMat(opt){ const m = new T.MeshStandardMaterial(Object.assign({roughness:.92}, opt)); m.defines = Object.assign({}, m.defines, {WET_REFL:''}); m.envMapIntensity = .35; m.userData.wet = true; return m; }

/* ---------- langit ---------- */
const skyU = {uT:U.uT, uFlash:U.uFlash, uNoise:U.uNoise, uTop:{value:new T.Color()}, uHor:{value:new T.Color()}, uGlow:{value:new T.Color()}, uFD:{value:V3(.4,.5,-.7).normalize()}};
const sky = new T.Mesh(new T.SphereGeometry(190, 32, 18), new T.ShaderMaterial({side:T.BackSide, depthWrite:false, fog:false, uniforms:skyU,
  vertexShader:'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader:`varying vec3 vD; uniform float uT, uFlash; uniform sampler2D uNoise; uniform vec3 uTop, uHor, uGlow, uFD;
  void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.); vec2 p = d.xz/(y + .22);
    float n = texture2D(uNoise, p*.11 + uT*.0022).r*.6 + texture2D(uNoise, p*.31 - uT*.0035).r*.4;
    vec3 c = mix(uHor, uTop, smoothstep(0., .55, y));
    c += uGlow*exp(-y*5.5)*(.55 + n*.9); c *= .55 + n*.95;
    float L = pow(max(dot(d, uFD), 0.), 7.);
    c += vec3(.55,.66,1.)*uFlash*(.10 + L*2.2)*(n*n*2.);
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`}));
sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

/* ---------- kolam lampu ----------
   Jumlah PointLight selalu tetap supaya shader tidak dikompilasi ulang di tengah permainan.
   Sumber cahaya di dunia bisa puluhan; yang paling berpengaruh di dekat kamera mendapat lampu sungguhan. */
const sources = [], slots = [];
for(let i=0;i<NL;i++){ const l = new T.PointLight(0xffffff, 0, 10, 2); scene.add(l); slots.push({l, src:null, k:0}); }
const pulse = [0,1].map(() => { const l = new T.PointLight(0xffb35a, 0, 14, 2); scene.add(l); return {l, t:0, d:1, i:0}; });
let nSlots = 6;
const lin = c => new T.Color(c).convertSRGBToLinear();
function addLight(x, y, z, color, i, range, opt){ const s = Object.assign({p:V3(x,y,z), c:lin(color), i, r:range, on:1}, opt||{}); sources.push(s); return s; }
function removeLight(s){ const i = sources.indexOf(s); if(i >= 0) sources.splice(i,1); }
function flashLight(which, p, color, i, range, dur){ const q = pulse[which]; q.l.position.copy(p); q.l.color.copy(lin(color)); q.l.distance = range; q.i = i; q.t = q.d = dur; }
const camF = V3();
function updateLights(dt, focus){
  camera.getWorldDirection(camF);
  for(const s of sources){
    if(s.blink) s.on = s.blink(U.uT.value);
    const dx = s.p.x-focus.x, dz = s.p.z-focus.z, d = Math.hypot(dx,dz), front = (dx*camF.x + dz*camF.z)/(d||1);
    s.w = (s.peak||s.i)*s.r/(6 + Math.max(0, d - s.r*.4)*(front > 0 ? 1 : 1.9)) + (s.held ? .25 : 0);
  }
  const best = sources.slice().sort((a,b) => b.w-a.w).slice(0, nSlots);
  for(const s of sources) s.held = false;
  for(const q of slots){ if(q.src && best.includes(q.src)) q.src.held = true; }
  const want = best.filter(s => !s.held);
  slots.forEach((q, i) => {
    if(i >= nSlots){ q.src = null; q.l.intensity = 0; }
    else if(!q.src || !q.src.held){
      q.k -= dt*5; if(q.k <= 0){ q.k = 0; q.src = want.shift() || null; if(q.src) q.src.held = true; }
    } else q.k = Math.min(1, q.k + dt*4);
    if(q.src){ const s = q.src; q.l.position.copy(s.p); q.l.color.copy(s.c); q.l.distance = s.r; q.l.intensity = s.i*s.on*q.k; }
    else q.l.intensity = 0;
    const l = q.l; U.uLP.value[i].set(l.position.x, l.position.y, l.position.z, l.distance||1); U.uLC.value[i].set(l.color.r,l.color.g,l.color.b).multiplyScalar(l.intensity);
  });
  for(const q of pulse){ q.t = Math.max(0, q.t - dt); q.l.intensity = q.i*Math.pow(q.t/q.d, 1.4); }
}

/* ---------- hujan ---------- */
const LIT = `uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}]; uniform vec3 uTP, uTD;
vec3 lit(vec3 p){ vec3 c = vec3(0.); for(int i=0;i<${NL};i++){ float f = max(1. - distance(p, uLP[i].xyz)/uLP[i].w, 0.); c += uLC[i]*f*f; }
  vec3 d = p - uTP; float L = length(d); c += vec3(1.,.93,.82)*smoothstep(.9,.97,dot(d/L,uTD))*1.6*max(1.-L/24.,0.)*smoothstep(.6,2.5,L); return c; }`;
const cityY = `uniform float uCity; float gy(vec2 p){ vec2 a = abs(p); vec2 s = step(5., a)*step(a, vec2(23.)) + step(33., a); return s.x*s.y*uCity*.12; }`;
function instQuad(n, w4){
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3)); g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('a', new T.InstancedBufferAttribute(Float32Array.from({length:n*4}, Math.random),4)); g.instanceCount = n; return g;
}
const RMAX = 8000, SMAX = 900;
const rainU = {uT:U.uT, uLP:U.uLP, uLC:U.uLC, uTP:U.uTP, uTD:U.uTD, uCam:U.uCam, uFlash:U.uFlash, uCity:U.uCity, uA:U.uRainA};
const rain = new T.Mesh(instQuad(RMAX), new T.ShaderMaterial({uniforms:rainU, transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide, fog:false,
  vertexShader:`attribute vec4 a; uniform float uT, uFlash, uA; uniform vec3 uCam; varying vec3 vC; varying vec2 vU; ${LIT}
  void main(){ vec3 B = vec3(30.,16.,30.); float sp = 15. + a.w*6.; vec3 dir = vec3(.13,-1.,.07);
    vec3 p = a.xyz*B + dir*sp*uT; vec3 o = uCam + vec3(0.,3.,0.); p = mod(p - o + B*.5, B) - B*.5 + o;
    vec3 v = p - cameraPosition; float d = length(v); vec3 s = normalize(cross(dir, v))*(.0016 + d*.00042);
    vec3 w = p + s*position.x*2. - dir*position.y*(.42 + a.w*.35);
    vC = (vec3(.055,.07,.095)*(1. + uFlash*9.) + lit(p)*.5)*smoothstep(15.,9.,d)*smoothstep(1.,3.2,d)*step(0.,p.y)*uA; vU = position.xy;
    gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }`,
  fragmentShader:`varying vec3 vC; varying vec2 vU; void main(){ gl_FragColor = vec4(max(vC,0.)*max(1.-abs(vU.x)*2.,0.)*max(1.-abs(vU.y)*1.6,0.)*.8, 1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`}));
const splash = new T.Mesh(instQuad(SMAX), new T.ShaderMaterial({uniforms:rainU, transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide, fog:false,
  vertexShader:`attribute vec4 a; uniform float uT, uFlash, uA; uniform vec3 uCam; varying vec3 vC; varying vec2 vU; varying float vF; ${LIT} ${cityY} ${HASH}
  void main(){ float q = uT*3.2 + a.w*9., c = floor(q); vF = fract(q);
    vec2 r = vec2(h12(a.xy*91.7 + c*.317), h12(a.yz*57.3 + c*.713)); vec2 xz = uCam.xz + (r - .5)*24.;
    vec3 p = vec3(xz.x, gy(xz) + .01, xz.y); vec3 rt = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
    float sz = (.022 + .06*vF)*(.6 + a.w*.7); vec3 w = p + rt*position.x*sz*1.6 + vec3(0.,(position.y+.5)*sz*1.3,0.);
    vC = (vec3(.07,.09,.12)*(1.+uFlash*8.) + lit(p)*.6)*uA*(1.-vF); vU = position.xy*2.; gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }`,
  fragmentShader:`varying vec3 vC; varying vec2 vU; varying float vF; void main(){
    float y = (vU.y + 1.)*.5, arm = abs(abs(vU.x) - (.25 + .6*y)); float s = smoothstep(.22,.0,arm)*(1.-y) + smoothstep(.3,0.,length(vU - vec2(0.,-.7 + vF)))*.8;
    gl_FragColor = vec4(max(vC*s,0.), 1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`}));
for(const m of [rain, splash]){ m.frustumCulled = false; m.renderOrder = 6; scene.add(m); }

/* ---------- kerucut cahaya, halo, kabut rendah ---------- */
const coneMat = new T.ShaderMaterial({transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide, uniforms:{uT:U.uT, uNoise:U.uNoise},
  vertexShader:`attribute vec3 color; varying vec3 vN2, vV, vC, vW; varying float vY; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN2 = normalize(mat3(modelMatrix)*normal); vV = cameraPosition - w.xyz; vY = uv.y; vC = color; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader:`varying vec3 vN2, vV, vC, vW; varying float vY; uniform float uT; uniform sampler2D uNoise;
  void main(){ float d = length(vV), f = pow(abs(dot(normalize(vN2), vV/d)), 2.2); float n = texture2D(uNoise, vec2(vW.x+vW.z, vW.y*.6)*.07 + vec2(uT*.02, uT*.05)).r;
    float a = f*pow(max(vY,0.), 2.4)*smoothstep(1.,4.,d)*exp(-d*.022)*(.5+n);
    gl_FragColor = vec4(max(vC*a,0.), 1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`});
function cone(x, yTop, z, h, r, color, k, r0){
  const g = new T.CylinderGeometry(r0||.18, r, h, 20, 1, true); const c = lin(color).multiplyScalar(k), n = g.attributes.position.count;
  g.setAttribute('color', new T.BufferAttribute(Float32Array.from({length:n*3}, (_,i) => [c.r,c.g,c.b][i%3]),3));
  const m = new T.Mesh(g, coneMat); m.position.set(x, yTop-h/2, z); m.renderOrder = 4; m.userData.fx = true; return m;
}
const dotTex = canvasTex(128,128,(g,w) => { const r = g.createRadialGradient(64,64,0,64,64,64); r.addColorStop(0,'rgba(255,255,255,1)'); r.addColorStop(.12,'rgba(255,255,255,.55)'); r.addColorStop(.4,'rgba(255,255,255,.13)'); r.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0,0,w,w); });
function halo(x, y, z, color, size, k){
  const s = new T.Sprite(new T.SpriteMaterial({map:dotTex, color:lin(color).multiplyScalar(k||.6), transparent:true, blending:T.AdditiveBlending, depthWrite:false, fog:false}));
  s.position.set(x,y,z); s.scale.setScalar(size); s.renderOrder = 5; s.userData.fx = true; return s;
}

/* ---------- partikel ---------- */
const atlas = canvasTex(512,512, g => {
  const cell = (cx,cy,f) => { g.save(); g.translate(cx*256+128, cy*256+128); f(); g.restore(); };
  cell(0,0,() => { for(let i=0;i<46;i++){ const a = Math.random()*6.3, r = Math.random()*62, s = rand(26,56), q = g.createRadialGradient(Math.cos(a)*r,Math.sin(a)*r,0,Math.cos(a)*r,Math.sin(a)*r,s); q.addColorStop(0,'rgba(255,255,255,.16)'); q.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-126,-126,252,252); } });   // asap
  cell(1,0,() => { const q = g.createRadialGradient(0,0,0,0,0,120); q.addColorStop(0,'rgba(255,255,255,1)'); q.addColorStop(.3,'rgba(255,255,255,.7)'); q.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-126,-126,252,252); });   // titik
  cell(0,1,() => { g.fillStyle = '#fff'; for(let i=0;i<60;i++){ const a = Math.random()*6.3, r = Math.pow(Math.random(),1.6)*104, s = (1-r/130)*rand(6,30); g.beginPath(); g.ellipse(Math.cos(a)*r, Math.sin(a)*r, s, s*rand(.4,1), a, 0, 7); g.fill(); } });   // percik darah
  cell(1,1,() => { for(let i=0;i<30;i++){ const x = rand(-34,34), y = rand(-70,70), s = rand(18,44)*(1-Math.abs(y)/150), q = g.createRadialGradient(x,y,0,x,y,s); q.addColorStop(0,'rgba(255,255,255,.42)'); q.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-126,-126,252,252); } });   // lidah api
}, {wrapS:T.ClampToEdgeWrapping, wrapT:T.ClampToEdgeWrapping});
function System(N, additive){
  const g = instQuad(1), A = {}; g.deleteAttribute('a');
  for(const [n,s] of [['iP',3],['iV',4],['iC',4],['iD',3]]){ A[n] = new T.InstancedBufferAttribute(new Float32Array(N*s), s); A[n].setUsage(T.DynamicDrawUsage); g.setAttribute(n, A[n]); }
  g.instanceCount = 0;
  const m = new T.Mesh(g, new T.ShaderMaterial({transparent:true, depthWrite:false, blending:additive ? T.AdditiveBlending : T.NormalBlending, uniforms:{uA:{value:atlas}},
    vertexShader:`attribute vec3 iP, iD; attribute vec4 iV, iC; varying vec2 vU; varying vec4 vC; varying float vD;
    void main(){ vec4 mv = viewMatrix*vec4(iP,1.); vec2 c = position.xy;
      if(iV.w > 0.){ vec2 v = (viewMatrix*vec4(iV.xyz,0.)).xy; float L = length(v); vec2 d = L > .001 ? v/L : vec2(0.,1.); mv.xy += d*c.y*(iD.x + L*iV.w) + vec2(-d.y,d.x)*c.x*iD.x; }
      else { float s = sin(iD.y), k = cos(iD.y); mv.xy += mat2(k,s,-s,k)*c*iD.x; }
      vC = iC; vD = -mv.z; vU = (c + .5 + vec2(mod(iD.z,2.), 1. - floor(iD.z/2.)))*.5; gl_Position = projectionMatrix*mv; }`,
    fragmentShader:`uniform sampler2D uA; varying vec2 vU; varying vec4 vC; varying float vD; void main(){ float a = texture2D(uA, vU).a*vC.a*smoothstep(.25,1.2,vD); if(a < .004) discard;
      gl_FragColor = vec4(vC.rgb*exp(-vD*vD*.0006), a);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`}));
  m.frustumCulled = false; m.renderOrder = additive ? 8 : 7; scene.add(m);
  const L = [];
  return {m, L, add(o){ if(L.length >= N) L.shift(); o.t = 0; L.push(o); },
    update(dt){ let n = 0;
      for(let i=0;i<L.length;i++){ const o = L[i]; o.t += dt; if(o.t >= o.life) continue;
        const dr = Math.exp(-(o.drag||0)*dt); o.vx *= dr; o.vy = o.vy*dr - (o.g||0)*dt; o.vz *= dr; o.x += o.vx*dt; o.y += o.vy*dt; o.z += o.vz*dt; o.rot += (o.vr||0)*dt;
        if(o.g > 0 && o.y < (o.fl||.03)){ o.y = o.fl||.03; if(o.hit){ o.hit(o); o.hit = null; } if(o.bounce){ o.vy = Math.abs(o.vy)*o.bounce; o.vx *= .6; o.vz *= .6; } else { o.life = Math.min(o.life, o.t + .05); o.vx = o.vz = o.vy = 0; } }
        const k = o.t/o.life, s = lerp(o.s0, o.s1, Math.sqrt(k)), a = o.a*Math.min(1, k/(o.fin||.02))*(1-k*k);
        A.iP.array.set([o.x,o.y,o.z], n*3); A.iV.array.set([o.vx,o.vy,o.vz,o.st||0], n*4); A.iC.array.set([o.r,o.gr,o.b,a], n*4); A.iD.array.set([s,o.rot,o.f], n*3);
        L[n++] = o; }
      L.length = n; g.instanceCount = n; for(const k in A){ A[k].needsUpdate = true; A[k].updateRange.count = n*A[k].itemSize; } },
    clear(){ L.length = 0; g.instanceCount = 0; } };
}
const PB = System(TOUCH ? 160 : 420, false), PA = System(TOUCH ? 200 : 500, true);
const base = (p, o) => Object.assign({x:p.x, y:p.y, z:p.z, vx:0, vy:0, vz:0, rot:Math.random()*6.3, s0:.1, s1:.1, life:1, a:1, r:1, gr:1, b:1, f:0}, o);
const less = TOUCH ? .5 : 1, cnt = n => Math.max(1, Math.round(n*less));
const FX = {
  sparks(p, n, sp, nrm){ for(let i=0;i<cnt(n);i++){ const v = V3(rand(-1,1),rand(-.3,1.2),rand(-1,1)); if(nrm) v.addScaledVector(nrm, 1.1); v.multiplyScalar(sp*rand(.4,1.3));
    PA.add(base(p,{vx:v.x,vy:v.y,vz:v.z,g:11,drag:.8,bounce:.35,life:rand(.18,.6),s0:.022,s1:.008,st:.022,r:6,gr:2.7,b:.7,f:1})); } },
  dust(p, n, k){ for(let i=0;i<cnt(n);i++) PB.add(base(p,{vx:rand(-.7,.7),vy:rand(.1,.9),vz:rand(-.7,.7),drag:2.5,life:rand(.4,.9),s0:.08*k,s1:.6*k,vr:rand(-1,1),a:.28,r:.10,gr:.10,b:.11})); },
  water(p, n, k){ for(let i=0;i<cnt(n);i++) PA.add(base(p,{vx:rand(-1,1)*k,vy:rand(1,2.6)*k,vz:rand(-1,1)*k,g:9.8,life:rand(.25,.5),s0:.02,s1:.012,st:.02,a:.5,r:.35,gr:.42,b:.5,f:1})); },
  blood(p, n, dir, k, onLand){ for(let i=0;i<cnt(n);i++){ const v = V3(rand(-1,1),rand(-.2,1.3),rand(-1,1)).multiplyScalar(1.5*k); if(dir) v.addScaledVector(dir, rand(1,4.2)*k);
      PB.add(base(p,{vx:v.x,vy:v.y,vz:v.z,g:10,drag:.6,life:rand(.5,1),s0:rand(.03,.08),s1:.03,st:.03,a:.95,r:.16,gr:.004,b:.003,f:i%3?1:2,hit:i%4===0?onLand:null})); }
    for(let i=0;i<cnt(3);i++) PB.add(base(p,{vx:(dir?dir.x*1.2:0)+rand(-.5,.5),vy:rand(0,.6),vz:(dir?dir.z*1.2:0)+rand(-.5,.5),drag:3,life:rand(.25,.5),s0:.12*k,s1:.55*k,a:.55,r:.13,gr:.004,b:.004,f:2,vr:rand(-2,2)})); },
  muzzle(p, d, big){ PA.add(base(p,{vx:d.x*.01,vy:d.y*.01,vz:d.z*.01,life:.05,s0:big?.55:.34,s1:big?.8:.5,r:7,gr:3.6,b:1.3,f:1}));
    for(let i=0;i<(big?5:3);i++) PA.add(base(p,{vx:d.x*rand(3,9)+rand(-1,1),vy:d.y*6+rand(-1,1),vz:d.z*rand(3,9)+rand(-1,1),life:rand(.03,.07),s0:.12,s1:.2,st:.05,r:6,gr:2.8,b:.8,f:3}));
    PB.add(base(p,{vx:d.x*1.4,vy:.5,vz:d.z*1.4,drag:2.4,life:big?1:.55,s0:.08,s1:big?.9:.45,a:.16,r:.2,gr:.2,b:.22,vr:rand(-1,1)})); },
  smoke(p, k, dark){ PB.add(base(p,{vx:rand(-.2,.35),vy:rand(.9,1.5),vz:rand(-.2,.2),drag:.1,life:rand(2.2,3.6),fin:.25,s0:.5*k,s1:2.6*k,a:dark?.42:.13,r:dark?.018:.12,gr:dark?.017:.135,b:dark?.018:.16,vr:rand(-.4,.4)})); },
  fire(p, k){ PA.add(base(p,{x:p.x+rand(-.35,.35)*k,z:p.z+rand(-.35,.35)*k,vx:rand(-.15,.2),vy:rand(.9,1.9)*Math.sqrt(k),vz:rand(-.15,.15),rot:rand(-.3,.3),life:rand(.4,.8),fin:.15,s0:.75*k,s1:.2*k,a:.55,r:3.6,gr:1.05,b:.18,f:3}));
    if(Math.random() < .25) PA.add(base(p,{vx:rand(-.6,.9),vy:rand(1.4,3),vz:rand(-.6,.6),life:rand(.7,1.6),s0:.025,s1:.012,r:6,gr:2,b:.4,f:1})); },
  boom(p){
    for(let i=0;i<cnt(26);i++){ const a = Math.random()*6.3, u = rand(.1,1), s = rand(1,7); PA.add(base(p,{vx:Math.cos(a)*s*(1-u*.5),vy:u*s,vz:Math.sin(a)*s*(1-u*.5),drag:3.2,life:rand(.3,.75),s0:rand(.7,1.4),s1:rand(2,3.4),a:.6,r:5.5,gr:1.7,b:.3,f:i%2?0:3,vr:rand(-3,3)})); }
    for(let i=0;i<cnt(20);i++){ const a = Math.random()*6.3, s = rand(.5,3.5); PB.add(base(p,{vx:Math.cos(a)*s,vy:rand(1,4),vz:Math.sin(a)*s,drag:1.6,life:rand(1.6,3.6),fin:.1,s0:1,s1:rand(3,5.4),a:.6,r:.03,gr:.028,b:.028,vr:rand(-.8,.8)})); }
    FX.sparks(p, 46, 11); PA.add(base(p,{life:.14,s0:7,s1:10,r:7,gr:4.6,b:2.4,a:.9,f:1})); }
};

/* ---------- gabung geometri diam ----------
   Ratusan kotak kecil disatukan per bahan dan per seperempat area, supaya draw call turun drastis. */
function bake(group){
  group.updateMatrixWorld(true);
  const B = new Map(), rm = [], n3 = new T.Matrix3(), v = V3(), nn = V3(), col = new T.Color();
  group.traverse(o => {
    if(!o.isMesh || o.isInstancedMesh || o.userData.dyn || o.userData.fx) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    if(ms.some(m => m.transparent || m.isShaderMaterial)) return;
    rm.push(o);
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, K = g.attributes.color, I = g.index;
    n3.getNormalMatrix(o.matrixWorld); const flip = o.matrixWorld.determinant() < 0;
    const total = I ? I.count : P.count, groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{start:0, count:total, materialIndex:0}];
    v.setFromMatrixPosition(o.matrixWorld); const q = (v.x > 0 ? 1 : 0) + (v.z > 0 ? 2 : 0);
    for(const gr of groups){
      const m = ms[gr.materialIndex] || ms[0], plain = !m.map && !m.emissiveMap && !m.normalMap && !m.userData.wet && !m.userData.keep;
      const key = (plain ? (m.isMeshStandardMaterial ? 'S'+m.roughness.toFixed(1)+'|'+m.metalness.toFixed(1)+'|'+m.flatShading+m.side : 'B') : m.uuid) + (o.castShadow ? 'c' : '') + q;
      let b = B.get(key); if(!b){ B.set(key, b = {m, plain, cast:o.castShadow, wet:!!m.userData.wet, p:[], n:[], u:[], c:[]}); }
      col.copy(plain || m.vertexColors ? m.color : col.setRGB(1,1,1));
      const end = Math.min(gr.start+gr.count, total);
      for(let i=gr.start;i<end;i++){
        const j = flip ? gr.start + (((i-gr.start)/3|0)*3) + (2-(i-gr.start)%3) : i, k = I ? I.getX(j) : j;
        v.fromBufferAttribute(P,k).applyMatrix4(o.matrixWorld); nn.fromBufferAttribute(N,k).applyMatrix3(n3).normalize();
        b.p.push(v.x,v.y,v.z); b.n.push(nn.x,nn.y,nn.z); b.u.push(UV ? UV.getX(k) : 0, UV ? UV.getY(k) : 0);
        if(K) b.c.push(K.getX(k)*col.r, K.getY(k)*col.g, K.getZ(k)*col.b); else b.c.push(col.r,col.g,col.b);
      }
    }
  });
  for(const o of rm){ o.matrixAutoUpdate = false; }
  const mats = {}; const out = [];
  for(const [key,b] of B){
    const g = new T.BufferGeometry(); for(const [n,a,s] of [['position',b.p,3],['normal',b.n,3],['uv',b.u,2],['color',b.c,3]]) g.setAttribute(n, new T.Float32BufferAttribute(a,s));
    let m = b.m;
    if(b.plain){ const mk = key.slice(0,-1).replace(/c$/,''); m = mats[mk] || (mats[mk] = Object.assign(b.m.clone(), {vertexColors:true})); m.color.setRGB(1,1,1); }
    const mesh = new T.Mesh(g, m); mesh.castShadow = b.cast; mesh.receiveShadow = true; mesh.userData.wetSurf = b.wet; out.push(mesh);
  }
  for(const o of rm) if(o.parent) o.parent.remove(o);
  for(const m of out) group.add(m);
  return out;
}

/* ---------- peta lingkungan (cahaya sekitar) ---------- */
let envRT = null;
function captureEnv(hide){
  const pm = new T.PMREMGenerator(renderer), was = []; for(const s of slots){ s.src = null; s.k = 0; s.l.intensity = 0; }
  scene.traverse(o => { if(o.visible && o !== scene && ((o.material && o.material.transparent) || o.userData.fx || o.isSprite || o === rain || o === splash || o === PA.m || o === PB.m || (hide && hide.includes(o)))){ was.push(o); o.visible = false; } });
  scene.environment = null; scene.position.y = -4; const tm = renderer.toneMapping; renderer.toneMapping = T.NoToneMapping;
  const rt = pm.fromScene(scene, .02, .1, 200); renderer.toneMapping = tm; scene.position.y = 0; scene.updateMatrixWorld(true);
  for(const o of was) o.visible = true;
  if(envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture; pm.dispose();
}

/* ---------- pasca-proses ---------- */
const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3)); tri.setAttribute('uv', new T.Float32BufferAttribute([0,0,2,0,0,2],2));
const pScene = new T.Scene(), pCam = new T.OrthographicCamera(-1,1,1,-1,0,1), pMesh = new T.Mesh(tri); pMesh.frustumCulled = false; pScene.add(pMesh);
const PV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }';
const pass = (u, fs, o) => new T.ShaderMaterial(Object.assign({uniforms:u, vertexShader:PV, fragmentShader:'varying vec2 vUv;\n'+fs, depthTest:false, depthWrite:false, toneMapped:false}, o||{}));
const tx = () => ({value:null}), v2 = () => ({value:new T.Vector2()});
const M = {
  bright:pass({t:tx(), px:v2()}, `uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.); float w = 0.;
    for(int i=0;i<4;i++){ vec2 o = vec2(i<2?-1.:1., mod(float(i),2.)*2.-1.); vec3 s = min(texture2D(t, vUv+o*px).rgb, vec3(24.)); float k = 1./(1.+max(s.r,max(s.g,s.b))); c += s*k; w += k; }
    c /= w; float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c*smoothstep(.55,1.7,l), 1.); }`),
  down:pass({t:tx(), px:v2()}, `uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t,vUv).rgb*.25;
    for(int i=0;i<4;i++){ vec2 o = vec2(i<2?-1.:1., mod(float(i),2.)*2.-1.); c += texture2D(t, vUv+o*px*1.1).rgb*.1875; } gl_FragColor = vec4(c,1.); }`),
  up:pass({t:tx(), px:v2(), k:{value:1}}, `uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(t,vUv).rgb*4.;
    for(int i=0;i<4;i++){ vec2 o = vec2(i<2?-1.:1., mod(float(i),2.)*2.-1.); c += texture2D(t,vUv+o*px).rgb; c += texture2D(t, vUv+(i<2 ? vec2(o.y,0.) : vec2(0.,o.y))*px).rgb*2.; } gl_FragColor = vec4(c/16.*k,1.); }`, {blending:T.AdditiveBlending, transparent:true}),
  ao:pass({d:tx(), px:v2(), P:{value:new T.Vector4()}, nf:v2()}, `uniform sampler2D d; uniform vec2 px, nf; uniform vec4 P; ${HASH}
    float Z(vec2 u){ float z = texture2D(d,u).r; return nf.x*nf.y/(nf.y - z*(nf.y-nf.x)); }
    vec3 pos(vec2 u){ float z = Z(u); return vec3((u*2.-1.)*P.xy*z, -z); }
    void main(){ vec3 p = pos(vUv); if(-p.z > 60.){ gl_FragColor = vec4(1.); return; }
      vec3 a = pos(vUv+vec2(px.x,0.))-p, a2 = p-pos(vUv-vec2(px.x,0.)), b = pos(vUv+vec2(0.,px.y))-p, b2 = p-pos(vUv-vec2(0.,px.y));
      vec3 n = normalize(cross(abs(a.z)<abs(a2.z)?a:a2, abs(b.z)<abs(b2.z)?b:b2));
      float r = .55, R = r/(-p.z)/P.y*.5, th = h12(gl_FragCoord.xy)*6.283, o = 0.;
      for(int i=0;i<10;i++){ float k = (float(i)+.5)/10.; th += 2.4; vec2 s = vec2(cos(th)*P.y/P.x, sin(th))*R*sqrt(k); vec3 v = pos(vUv+s)-p; float l = length(v);
        o += max(dot(v/l, n) - .12, 0.)*smoothstep(r*2.2, r*.4, l); }
      gl_FragColor = vec4(vec3(clamp(1. - o/10.*2.1, 0., 1.)), 1.); }`),
  aoBlur:pass({t:tx(), px:v2()}, `uniform sampler2D t; uniform vec2 px; void main(){ float s = 0.; for(int x=-2;x<2;x++) for(int y=-2;y<2;y++) s += texture2D(t, vUv+(vec2(x,y)+.5)*px).r; gl_FragColor = vec4(vec3(s/16.),1.); }`),
  comp:pass({t:tx(), b:tx(), ao:tx(), uAO:{value:0}, uE:{value:1}, uB:{value:.09}, uT:U.uT, uHurt:{value:0}, uLow:{value:0}, uTint:{value:V3(1,1,1)}, uAsp:{value:1}, uRain:{value:0}}, `
    uniform sampler2D t,b,ao; uniform float uAO,uE,uB,uT,uHurt,uLow,uAsp,uRain; uniform vec3 uTint; ${HASH}
    vec3 aces(vec3 c){ mat3 I = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), O = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      c = I*c; c = (c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(O*c,0.,1.); }
    void main(){ vec2 d = vUv-.5; float r2 = dot(d,d); vec2 uv = vUv;
      // butir air di tepi lensa
      vec2 g = vUv*vec2(uAsp,1.)*9.; vec2 id = floor(g); float h = h12(id), life = fract(uT*.11 + h*9.); vec2 q = fract(g) - .5 - (vec2(h12(id+4.),h12(id+9.))-.5)*.5; q.y += (life-.5)*.25;
      float dr = smoothstep(.16*h,.0,length(q*vec2(1.,.8)))*step(.62,h)*smoothstep(.13,.3,r2)*(1.-life)*uRain; uv -= q*dr*.35;
      float ca = r2*(.0035 + uHurt*.02); vec3 c = vec3(texture2D(t,uv+d*ca).r, texture2D(t,uv).g, texture2D(t,uv-d*ca).b);
      if(uAO > .5){ float a = texture2D(ao,uv).r; c *= mix(a, 1., smoothstep(.5,2.5,dot(c,vec3(.33)))); }
      c += texture2D(b,uv).rgb*uB; c *= uE/.6; c = aces(c);
      float l = dot(c,vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, 1.12 - uLow*.75);
      c *= mix(uTint, vec3(1.04,1.0,.95), smoothstep(.05,.6,l));
      c *= 1. - r2*(.85 + uLow*.7); c = pow(max(c,0.), vec3(1./2.2));
      c += (h12(gl_FragCoord.xy + fract(uT)*311.) - .5)*.026; gl_FragColor = vec4(c,1.); }`)
};
const size = new T.Vector2(); let RT = null;
function draw(mat, target, clear){ pMesh.material = mat; renderer.setRenderTarget(target); if(clear !== false) renderer.clear(); renderer.render(pScene, pCam); }
function freeRT(){ if(!RT) return; for(const k of ['main','ao','aoB','refl']) if(RT[k]){ if(RT[k].depthTexture) RT[k].depthTexture.dispose(); RT[k].dispose(); } RT.b.forEach(x => x.dispose()); RT.u.forEach(x => x.dispose()); RT = null; }
function makeRT(){
  freeRT(); renderer.getDrawingBufferSize(size); const w = size.x, h = size.y;
  const hf = {type:T.HalfFloatType, format:T.RGBAFormat, minFilter:T.LinearFilter, magFilter:T.LinearFilter, generateMipmaps:false}, nd = Object.assign({depthBuffer:false}, hf);
  const main = q.msaa ? new T.WebGLMultisampleRenderTarget(w,h,hf) : new T.WebGLRenderTarget(w,h,hf); if(q.msaa) main.samples = q.msaa;
  if(q.ao){ main.depthTexture = new T.DepthTexture(w,h,T.UnsignedIntType); main.depthTexture.minFilter = main.depthTexture.magFilter = T.NearestFilter; }
  RT = {main, b:[], u:[]}; let x = w>>1, y = h>>1;
  for(let i=0;i<6 && y>6;i++){ RT.b.push(new T.WebGLRenderTarget(x,y,nd)); x >>= 1; y >>= 1; }
  if(q.ao){ RT.ao = new T.WebGLRenderTarget(w>>1,h>>1,{depthBuffer:false}); RT.aoB = new T.WebGLRenderTarget(w>>1,h>>1,{depthBuffer:false}); }
  if(q.refl) RT.refl = new T.WebGLRenderTarget(Math.max(2,w*q.refl|0), Math.max(2,h*q.refl|0), hf);
}
const mCam = new T.PerspectiveCamera(), wetMeshes = [], tq = V3(), eul = V3();
function renderRefl(){
  mCam.position.copy(camera.position); mCam.position.y *= -1;
  camera.getWorldDirection(tq); tq.y *= -1; mCam.up.set(0,1,0).applyQuaternion(camera.quaternion); mCam.up.y *= -1; mCam.up.negate();
  // pantulan terhadap bidang y=0: arah pandang dicerminkan, sumbu atas dicerminkan lalu dibalik agar tetap basis tangan kanan
  eul.copy(mCam.position).add(tq); mCam.lookAt(eul); mCam.updateMatrixWorld(true); mCam.matrixWorldInverse.copy(mCam.matrixWorld).invert();
  mCam.projectionMatrix.copy(camera.projectionMatrix); mCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  U.uReflM.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1).multiply(mCam.projectionMatrix).multiply(mCam.matrixWorldInverse);
  const vis = [rain, splash].map(m => m.visible); rain.visible = splash.visible = false; for(const m of wetMeshes) m.visible = false;
  U.uReflOn.value = 0; U.uRefl.value = null; renderer.setRenderTarget(RT.refl); renderer.clear(); renderer.render(scene, mCam);
  rain.visible = vis[0]; splash.visible = vis[1]; for(const m of wetMeshes) m.visible = true;
  U.uRefl.value = RT.refl.texture; U.uReflOn.value = 1;
}
let exposure = 1;
function render(){
  U.uCam.value.copy(camera.position); sky.position.copy(camera.position); sky.position.y = 0;
  if(!q.post){ U.uReflOn.value = 0; renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true; renderer.render(scene, camera); return; }
  camera.updateMatrixWorld(); renderer.shadowMap.autoUpdate = true;
  if(q.refl && U.uWet.value > .05){ renderRefl(); renderer.shadowMap.autoUpdate = false; } else U.uReflOn.value = 0;
  renderer.setRenderTarget(RT.main); renderer.clear(); renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true;
  const w = RT.main.width, h = RT.main.height;
  if(q.ao){ const f = Math.tan(camera.fov*Math.PI/360), a = M.ao.uniforms; a.d.value = RT.main.depthTexture; a.px.value.set(2/w,2/h); a.P.value.set(f*camera.aspect, f, 0, 0); a.nf.value.set(camera.near, camera.far);
    draw(M.ao, RT.ao); M.aoBlur.uniforms.t.value = RT.ao.texture; M.aoBlur.uniforms.px.value.set(2/w,2/h); draw(M.aoBlur, RT.aoB); }
  M.bright.uniforms.t.value = RT.main.texture; M.bright.uniforms.px.value.set(1/w,1/h); draw(M.bright, RT.b[0]);
  for(let i=1;i<RT.b.length;i++){ M.down.uniforms.t.value = RT.b[i-1].texture; M.down.uniforms.px.value.set(1/RT.b[i-1].width, 1/RT.b[i-1].height); draw(M.down, RT.b[i]); }
  const ac = renderer.autoClear; renderer.autoClear = false;
  for(let i=RT.b.length-1;i>0;i--){ M.up.uniforms.t.value = RT.b[i].texture; M.up.uniforms.px.value.set(1/RT.b[i].width, 1/RT.b[i].height); M.up.uniforms.k.value = .95; draw(M.up, RT.b[i-1], false); }
  renderer.autoClear = ac;
  const c = M.comp.uniforms; c.t.value = RT.main.texture; c.b.value = RT.b[0].texture; c.ao.value = q.ao ? RT.aoB.texture : null; c.uAO.value = q.ao ? 1 : 0; c.uE.value = exposure; c.uAsp.value = w/h; c.uRain.value = rain.visible ? 1 : 0;
  draw(M.comp, null);
}

/* ---------- kualitas ----------
   "Otomatis" mulai dari anak tangga atas dan turun satu-satu kalau frame terasa berat. */
const LADDER = [
  {n:'Tinggi', post:1, pr:1.5, msaa:4, ao:1, refl:.5,  torch:1, moon:2048, lights:7, rain:7500, sp:800},
  {n:'Tinggi', post:1, pr:1,   msaa:4, ao:1, refl:.5,  torch:1, moon:2048, lights:6, rain:6000, sp:600},
  {n:'Sedang', post:1, pr:1,   msaa:2, ao:0, refl:.35, torch:1, moon:1024, lights:5, rain:4000, sp:400},
  {n:'Sedang', post:1, pr:.8,  msaa:0, ao:0, refl:.25, torch:0, moon:1024, lights:4, rain:2600, sp:250},
  {n:'Rendah', post:0, pr:1.2, msaa:0, ao:0, refl:0,   torch:0, moon:1024, lights:3, rain:1600, sp:180},
  {n:'Rendah', post:0, pr:.85, msaa:0, ao:0, refl:0,   torch:0, moon:512,  lights:2, rain:900,  sp:90}
];
let mode = 'auto', rung = 0, q = LADDER[0], onQ = null;
function apply(){
  q = Object.assign({}, LADDER[rung]); if(!HDR) q.post = 0; if(!q.post){ q.msaa = q.ao = q.refl = 0; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr)); renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = q.post ? T.NoToneMapping : T.ACESFilmicToneMapping; renderer.outputEncoding = q.post ? T.LinearEncoding : T.sRGBEncoding; renderer.toneMappingExposure = exposure;
  nSlots = q.lights; slots.forEach((s,i) => { s.l.visible = i < nSlots; });
  rain.geometry.instanceCount = q.rain; splash.geometry.instanceCount = q.sp;
  if(q.post) makeRT(); else freeRT();
  scene.traverse(o => { for(const m of (Array.isArray(o.material) ? o.material : [o.material])) if(m) m.needsUpdate = true; });
  if(onQ) onQ(q);
}
let ema = 16, slow = 0, settle = 3;
function watch(ms){   // dipanggil tiap frame saat bermain
  if(mode !== 'auto' || ms > 400) return;
  if(settle > 0){ settle -= ms/1000; ema = 16; return; }
  ema = lerp(ema, ms, .05); slow = ema > 23.5 ? slow + ms/1000 : Math.max(0, slow - ms/500);
  if(slow > 1.6 && rung < LADDER.length-1){ rung++; slow = 0; settle = 2.5; apply(); }
}
function setMode(m){ mode = m; rung = {auto:TOUCH ? 4 : 0, tinggi:0, sedang:2, rendah:4}[m] ?? 0; settle = 3; slow = 0; apply(); }
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); if(q.post) makeRT(); };

return {U, FX, PA, PB, sky, skyU, rain, splash, sources, addLight, removeLight, flashLight, updateLights, cone, halo, bake, captureEnv, canvasTex, normalFrom, noiseC, asphaltC, wetMat, lin, wetMeshes, render, resize, setMode, watch, comp:M.comp.uniforms,
  dotTex, get q(){ return q; }, get mode(){ return mode; }, set onQuality(f){ onQ = f; }, setExposure(e){ exposure = e; renderer.toneMappingExposure = e; },
  updateFX(dt){ U.uT.value += dt; PB.update(dt); PA.update(dt); }};
};
