import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ============================================================
   Postmaster phone app in real 3D glass. Look only, no real audio yet.
   Copies the 5199 reference: clear thick glass with fat round
   bevels, pieces sitting inside it, soft painted shadows,
   lens flares, and the gentle tilt that makes glass read as glass.
   Sound = soft light pouring in from the two speakers.
   ============================================================ */
const PW = 390, PH = 844;
const FONT = '-apple-system, "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
const px = v => v / 100;                 // phone px -> world units
const wx = x => (x - PW / 2) / 100, wy = y => (PH / 2 - y) / 100;

// 3x screens are sharp without antialiasing, and it costs a lot on a phone
const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2.5, powerPreference: 'high-performance' });
renderer.transmissionResolutionScale = 0.5; // what the glass sees through it is blurred anyway: half size is 4x less work
renderer.setPixelRatio(Math.min(devicePixelRatio, 3)); // iPhone 15 Pro screens are 3x: capping at 2 made it fuzzy
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfd3db);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 1.15;

const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.1, 100);
const BACK_Z = -1.2;
let backdrop;
let CW = PW, CH = PH; // backdrop size in layout px
let viewH = PH, onLayout = null; // visible height in layout px; screens spread out to fill it
const MIN_H = 730;                 // the tallest screen's content, squeezed
function fitCamera() {
  camera.aspect = innerWidth / innerHeight;
  // fill the phone's width; only if the screen is short (Safari bars) fit the height instead
  const needW = 3.96, needH = MIN_H / 100, v = THREE.MathUtils.degToRad(camera.fov);
  const d = Math.max((needH / 2) / Math.tan(v / 2), (needW / 2) / (Math.tan(v / 2) * camera.aspect));
  camera.position.set(0, 0, d); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  if (!backdrop) return;
  // the backdrop fills the WHOLE screen, whatever its shape (no phone-in-a-phone)
  const k = (d - BACK_Z) / d;                       // it sits further back: grow it so its px match the layout's
  const visH = 2 * d * Math.tan(v / 2), visW = visH * camera.aspect; // visible size at the layout plane
  CW = Math.ceil(visW * 100) + 4; CH = Math.ceil(visH * 100) + 4;
  viewH = visH * 100; if (onLayout) onLayout(viewH);
  backdrop.geometry.dispose(); backdrop.geometry = new THREE.PlaneGeometry(px(CW), px(CH));
  backdrop.scale.setScalar(k);
  bgMat.uniforms.uSize.value.set(CW, CH);
}
// wait a frame: Safari reports the new size slightly after the resize event
function onResize() { requestAnimationFrame(() => { renderer.setSize(innerWidth, innerHeight); fitCamera(); }); }
addEventListener('resize', onResize);
if (window.visualViewport) visualViewport.addEventListener('resize', onResize);

/* ---------- materials (same as the reference) ---------- */
const glass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, transmission: 1, thickness: 0.6, ior: 1.5, roughness: 0.04, metalness: 0,
  dispersion: 7, iridescence: 0.3, // a hint of pink sheen, not much iridescenceIOR: 1.25, iridescenceThicknessRange: [120, 420],
  clearcoat: 0.3, clearcoatRoughness: 0.03,
  attenuationColor: new THREE.Color(0xeef4f8), attenuationDistance: 3.5, specularIntensity: 1, envMapIntensity: 1.0,
});
// transparent:true keeps black pieces out of the glass's refraction pass:
// no brown/orange fringe around them (Joseph's note), they keep their own shine
// softer mirror: at the top of the screen a full mirror caught the room's ceiling light and went white
const blackGloss = new THREE.MeshPhysicalMaterial({ transparent: true, color: 0x050507, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.75 });
// glass doesn't hide what sits inside it (else the black pieces, drawn last, vanish)
glass.depthWrite = false;
// transparent:true keeps pearl buttons out of the glass's see-through picture: no ghost copies of them inside the glass
const pearl = new THREE.MeshPhysicalMaterial({ transparent: true, color: 0xe9ebf1, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) });

/* ---------- helpers ---------- */
function pillShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
function slabGeo(w, h, r, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(pillShape(w - 2 * bevel, h - 2 * bevel, Math.max(r - bevel, 0.001)),
    { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 20 }); // per corner: still round, ~10x fewer points for the phone to draw
  g.center(); g.computeVertexNormals();
  return g;
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// flat drawing in phone px
function decal(wpx, hpx, draw, S = 4) { // S = sharpness; lower for drawings that redraw while you drag
  const c = document.createElement('canvas');
  c.width = wpx * S; c.height = hpx * S;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(px(wpx), px(hpx)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
  m.userData.redraw = fn => { const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, 0, 0); x.clearRect(0, 0, wpx, hpx); fn(x, wpx, hpx); tex.needsUpdate = true; };
  m.userData.redraw(draw);
  return m;
}
function text(ctx, s, x, y, size, weight, color, align = 'center') {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}

/* ============================================================
   The backdrop. Painted ONCE; everything that moves (speaker light,
   thumb blooms) is a separate soft-light layer the graphics chip
   just scales and fades. No redrawing per frame = smooth.
   ============================================================ */
const BG = document.createElement('canvas'); BG.width = 256; BG.height = 512;
{
  const c = BG.getContext('2d'), W = 256, H = 512;
  const g = c.createRadialGradient(W * .5, H * .42, 10, W * .5, H * .45, H * .7);
  g.addColorStop(0, '#f3f5f7'); g.addColorStop(.55, '#e0e4e9'); g.addColorStop(1, '#c9ced6');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (const [col, x, y] of [['rgba(120,170,220,.26)', .3, .42], ['rgba(110,200,215,.22)', .72, .6], ['rgba(225,165,195,.17)', .5, .28]]) {
    const r = c.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * .5);
    r.addColorStop(0, col); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, W, H);
  }
}
const bgTex = new THREE.CanvasTexture(BG); bgTex.colorSpace = THREE.SRGBColorSpace;
// the light is worked out by the graphics chip on the background itself, so the glass
// still bends it (a separate light layer would be invisible through the glass)
const NT = 6;
const bgMat = new THREE.ShaderMaterial({
  toneMapped: false,
  uniforms: { uMap: { value: bgTex }, uSize: { value: new THREE.Vector2(PW, PH) }, uReach: { value: new THREE.Vector2(400, 400) },
    uL: { value: 1 }, uTaps: { value: Array.from({ length: NT }, () => new THREE.Vector4(0, 0, 1, 0)) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D uMap; uniform vec2 uSize; uniform vec2 uReach; uniform float uL; uniform vec4 uTaps[${NT}];
    varying vec2 vUv;
    vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
    vec4 over(vec4 dst, vec3 c, float a){ return vec4(mix(dst.rgb, lin(c), clamp(a, 0.0, 1.0)), 1.0); }
    // speaker light: white at the source, a little rainbow as it spreads
    vec4 speaker(vec4 col, vec2 p, vec2 src, float R, vec3 c1, vec3 c2){
      float d = length(p - src) / R; if (d >= 1.0) return col;
      vec3 c; float a;
      if (d < .28) { c = vec3(1.0); a = mix(1.0, .85, d / .28); }
      else if (d < .48) { float k = (d - .28) / .2; c = mix(vec3(1.0), c1, k); a = mix(.85, .7, k); }
      else if (d < .72) { float k = (d - .48) / .24; c = mix(c1, c2, k); a = mix(.7, .38, k); }
      else { float k = (d - .72) / .28; c = mix(c2, vec3(1.0), k); a = mix(.38, 0.0, k); }
      return over(col, c, a * uL);
    }
    vec4 bloom(vec4 col, vec2 p, vec4 t){
      float d = length(p - t.xy) / t.z; if (d >= 1.0 || t.w <= 0.0) return col;
      vec3 c; float a;
      if (d < .35) { float k = d / .35; c = mix(vec3(1.0), vec3(.80, .90, 1.0), k); a = mix(.95, .55, k); }
      else if (d < .65) { float k = (d - .35) / .3; c = mix(vec3(.80, .90, 1.0), vec3(.62, .86, .92), k); a = mix(.55, .3, k); }
      else { float k = (d - .65) / .35; c = vec3(.62, .86, .92); a = mix(.3, 0.0, k); }
      return over(col, c, a * t.w);
    }
    void main(){
      vec2 p = vec2((vUv.x - .5) * uSize.x, (.5 - vUv.y) * uSize.y); // layout px from the centre, y down
      vec4 col = texture2D(uMap, vUv);
      col = speaker(col, p, vec2(0.0, -uSize.y * .5 - 30.0), uReach.x, vec3(.78, .87, 1.0), vec3(.93, .80, .88));
      col = speaker(col, p, vec2(0.0,  uSize.y * .5 + 30.0), uReach.y, vec3(.70, .80, .94), vec3(.80, .85, .90));
      for (int i = 0; i < ${NT}; i++) col = bloom(col, p, uTaps[i]);
      gl_FragColor = col;
      #include <colorspace_fragment>
    }`,
});
backdrop = new THREE.Mesh(new THREE.PlaneGeometry(px(PW), px(PH)), bgMat);
backdrop.position.z = BACK_Z; scene.add(backdrop);
fitCamera();

const state = { play: true, level: 1, sel: 'orig', src: 'mine', match: true };
// a smooth, breathing pulse (no hard steps): a few slow waves added together
const beat = t => 0.5 + 0.3 * Math.sin(t * 2.1) + 0.2 * Math.sin(t * 3.3 + 1.3);
const taps = []; // light from the thumb
function tapAt(lx, ly, t) { taps.push({ x: lx * 100, y: -ly * 100, t0: t }); if (taps.length > NT) taps.shift(); }
function animateBackdrop(t) {
  const u = bgMat.uniforms;
  u.uL.value = state.level;
  u.uReach.value.set(300 + 150 * beat(t), 300 + 150 * beat(t + 0.7));
  for (let i = taps.length - 1; i >= 0; i--) if (t - taps[i].t0 >= 1.2) taps.splice(i, 1);
  u.uTaps.value.forEach((v, i) => {
    const tp = taps[i]; if (!tp) { v.w = 0; return; }
    const q = (t - tp.t0) / 1.2; v.set(tp.x, tp.y, 40 + 200 * (1 - Math.pow(1 - q, 3)), 1 - q);
  });
}
/* ============================================================
   Screens. Each screen is its own group; one shows at a time
   and they slide sideways when you move between them.
   ============================================================ */
const root = new THREE.Group(); scene.add(root);   // tilts as one piece
const screens = {};
let building = null;                                // screen being built
let current = 'start';
const FLOW = ['listen', 'reference', 'meters', 'eq', 'limiter', 'changes']; // Listen, Reference, Meters (tap the LUFS), EQ (tap the EQ)
const history = [];
const STEP_OF = { listen: 0, reference: 0, loud: 1, limiter: 1, meters: 1, eq: 2, send: 3 };
const STEP_HOME = ['listen', 'loud', 'eq', 'send'];
const SUB = { reference: '1b · Reference', limiter: '2b · Full limiter', meters: '2c · All meters' };

function makeScreen(name, build) {
  const grp = new THREE.Group(); grp.visible = name === current; root.add(grp);
  const scr = { name, group: grp, clickable: [], shadows: [], refresh: () => {}, tick: () => {}, x: 0, rows: [] };
  screens[name] = scr; building = scr;
  build(scr);
  scr.refresh();
  building = null;
  scr.refreshNow = scr.refresh;
  scr.refresh = () => { scr.dirty = true; }; // redrawn once, on the next frame

}
// a soft shadow under the bottom edge of a glass piece, drawn once
function addShadow(cx, cy, w, h, r, parent) {
  if (parent !== building.group) return;
  const sh = Math.min(h * .45, 70), pad = 40, S = 0.5;
  const cv = document.createElement('canvas'); cv.width = Math.ceil((w + pad * 2) * S); cv.height = Math.ceil((sh + pad * 2) * S);
  const c = cv.getContext('2d'); c.scale(S, S);
  c.shadowColor = 'rgba(45,55,95,.30)'; c.shadowBlur = 30 * S; c.shadowOffsetY = 2000 * S;
  c.fillStyle = '#000'; rr(c, pad + 14, pad - 2000, w - 28, sh, Math.min(r, sh / 2)); c.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(px(w + pad * 2), px(sh + pad * 2)), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.position.set(wx(cx), wy(cy + h / 2 - sh / 2 + 16), -0.45); building.group.add(m);
}
// a row of the layout: everything built inside fn moves together when the screen re-spaces itself
function row(top, h, fn, gapBefore) {
  const g = building.group, n0 = g.children.length; const out = fn();
  const objs = g.children.slice(n0);
  building.rows.push({ top, h, objs, base: objs.map(o => o.position.y), baseZ: objs.map(o => o.position.z), gapBefore });
  return out;
}
// spread the rows over the visible height: even gaps, a little breathing room top and bottom
function layoutScreen(scr, H) {
  const rows = scr.rows, n = rows.length; if (!n) return;
  const padT = 16, padB = 26, content = rows.reduce((a, r) => a + r.h, 0);
  const fixed = rows.slice(1).filter(r => r.gapBefore != null), flex = n - 1 - fixed.length;
  const fixedSum = fixed.reduce((a, r) => a + r.gapBefore, 0);
  const gap = flex ? Math.min(60, Math.max(6, (H - padT - padB - content - fixedSum) / flex)) : 0;
  const spare = Math.max(0, H - padT - padB - content - fixedSum - gap * flex);
  let y = PH / 2 - H / 2 + padT + spare * 0.4;
  rows.forEach((r, i) => {
    if (i) y += r.gapBefore ?? gap;
    const dy = y - r.top;
    r.objs.forEach((o, j) => { o.position.y = r.base[j] - px(dy); });
    y += r.h;
  });
}
function allShadows() {
  const out = [];
  for (const s of Object.values(screens)) if (s.group.visible) {
    const dx = s.group.position.x * 100;
    for (const [cx, cy, w, h, r] of s.shadows) out.push([cx + dx, cy, w, h, r]);
  }
  return out;
}
const SLIDE = 4.4;
function go(name, back = false) {
  if (!screens[name] || name === current) return;
  if (!back) history.push(current);
  const dir = back ? -1 : 1;
  const prev = screens[current], next = screens[name];
  next.group.position.x = dir * SLIDE; next.group.visible = true; next.x = 0;
  prev.x = -dir * SLIDE;
  current = name;
  next.refresh();
}
const goNext = () => go(FLOW[Math.min(FLOW.indexOf(current) + 1, FLOW.length - 1)]);
const goBack = () => { if (history.length) go(history.pop(), true); };

/* ---------- springs: everything that moves glides there and settles with a tiny bounce ---------- */
const springs = [];
function spring(x, apply, stiff = 210, damp = 20) { const sp = { x, v: 0, target: x, apply, stiff, damp }; springs.push(sp); apply(x); return sp; }
function stepSprings(dt) {
  const n = Math.ceil(dt / (1 / 120));
  for (const sp of springs) {
    if (Math.abs(sp.target - sp.x) < 1e-4 && Math.abs(sp.v) < 1e-4) continue;
    for (let i = 0; i < n; i++) { const h = dt / n; sp.v += (sp.stiff * (sp.target - sp.x) - sp.damp * sp.v) * h; sp.x += sp.v * h; }
    sp.apply(sp.x);
  }
}

/* ---------- building blocks ---------- */
function glassPiece(cx, cy, w, h, r, depth = 0.14, bevel = 0.16, parent = building.group) {
  const grp = new THREE.Group(); grp.position.set(wx(cx), wy(cy), 0); parent.add(grp);
  grp.add(new THREE.Mesh(slabGeo(px(w), px(h), px(r), depth, bevel), glass));
  grp.userData.front = depth / 2 + bevel;
  return grp;
}
// a drawing at (x, y) px from the parent's centre; on a glass piece it floats just in front of the glass
function flat(parent, x, y, w, h, draw, z, S) {
  const d = decal(w, h, draw || (() => {}), S);
  d.position.set(px(x), -px(y), z ?? ((parent.userData.front ?? 0.01) + 0.04));
  parent.add(d); return d;
}
// screen-level text at absolute phone px (x, y = centre)
function label(x, y, w, h, draw) { return flat(building.group, x - PW / 2, y - PH / 2, w, h, draw, 0.05); }
function clickableOf(obj, onClick) { obj.userData.onClick = onClick; building.clickable.push(obj); return obj; }
// an invisible hit area (for rows, links, numbers)
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
function hitArea(parent, x, y, w, h, onClick, z = 0.2) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(px(w), px(h)), hitMat);
  m.position.set(px(x), -px(y), z); parent.add(m); m.userData.noPress = true;
  return clickableOf(m, onClick);
}
// a pearl pill sitting in a glass piece; glossy black when on
function pill(parent, x, y, w, h, onClick) {
  const p = new THREE.Group(); p.position.set(px(x), -px(y), 0.1); parent.add(p);
  const depth = h < 45 ? 0.06 : 0.08;
  p.userData.body = new THREE.Mesh(slabGeo(px(w), px(h), px(h / 2), depth, depth), pearl); p.add(p.userData.body);
  p.userData.face = decal(w, h, () => {}); p.userData.face.position.z = 0.17; p.add(p.userData.face);
  return clickableOf(p, onClick);
}
function setPill(p, str, on, { dim = false, size = 15, weight = 500, body = true, onMat = blackGloss } = {}) {
  p.userData.body.material = on && body ? onMat : pearl;
  p.userData.face.userData.redraw((ctx, w, h) => { if (str) text(ctx, str, w / 2, h / 2 + 1, size, weight, on ? '#fff' : dim ? '#b6bac4' : '#262a33'); });
}
// a full-width glass dock holding one or more pills
function segDock(cy, labels, onPick, { h = 60, pillH = 44 } = {}) {
  const dock = glassPiece(195, cy, 350, h, h / 2);
  const n = labels.length, gap = 8, w = (350 - 16 - gap * (n - 1)) / n;
  const pills = labels.map((l, i) => pill(dock, -175 + 8 + w / 2 + i * (w + gap), 0, w, pillH, () => onPick(i)));
  return pills;
}
// clear glass circle with a black symbol (arrow, back, play, pause)
const iconBlack = new THREE.MeshBasicMaterial({ transparent: true, color: 0x0a0b0e, toneMapped: false });
function capsule(len, th) { return slabGeo(th, len, th / 2, th * 0.15, th * 0.45); }
function glassButton(cx, cy, d, onClick) {
  const bev = Math.min(0.17, px(d) * 0.18);
  const g = glassPiece(cx, cy, d, d, d / 2, 0.1, bev);
  g.userData.icon = new THREE.Group(); g.userData.icon.position.z = 0.05 + bev + 0.03; g.add(g.userData.icon);
  g.userData.size = px(d) * 0.5;
  return clickableOf(g, onClick);
}
function setIcon(btn, kind) {
  const grp = btn.userData.icon, s = btn.userData.size, th = s * 0.2;
  grp.children.slice().forEach(m => { m.geometry.dispose(); grp.remove(m); });
  const add = (geo, x, y, rot = 0) => { const m = new THREE.Mesh(geo, iconBlack); m.position.set(x, y, 0); m.rotation.z = rot; grp.add(m); };
  if (kind === 'next' || kind === 'back') {
    const T = th * 1.5, L = s * 0.72, o = L * 0.5 * Math.SQRT1_2 - T * 0.2, f = kind === 'next' ? 1 : -1;
    add(capsule(L, T), -f * s * 0.06, o, f * Math.PI / 4); add(capsule(L, T), -f * s * 0.06, -o, -f * Math.PI / 4);
  } else if (kind === 'pause') {
    add(capsule(s * 0.8, th * 1.15), -s * 0.19, 0); add(capsule(s * 0.8, th * 1.15), s * 0.19, 0);
  } else {
    const t = new THREE.Shape(), r = s * 0.42;
    t.moveTo(-r * 0.55, r * 0.8); t.lineTo(r * 0.85, 0); t.lineTo(-r * 0.55, -r * 0.8); t.closePath();
    const geo = new THREE.ExtrudeGeometry(t, { depth: th * 0.35, bevelEnabled: true, bevelThickness: th * 0.22, bevelSize: th * 0.3, bevelSegments: 8 });
    geo.center(); add(geo, s * 0.04, 0);
  }
}
// the top of every screen: back · steps · next
function header(name) {
  // step bar and next arrow removed for now (Joseph, 16 Dec); only a back arrow off the first screen
  if (name !== 'start') setIcon(glassButton(38, 64, 44, goBack), 'back');
}
const GREY = '#5d6272', INK = '#23272f';
function titleBlock(title, sub) {
  label(195, 128, 350, 50, (ctx, w) => { text(ctx, title, 4, 16, 22, 700, INK, 'left'); if (sub) text(ctx, sub, 4, 40, 13, 500, GREY, 'left'); });
}
function bigNum(ctx, str, x, y, size, align = 'center') {
  ctx.save(); ctx.letterSpacing = `-${Math.round(size / 28)}px`;
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2); g.addColorStop(0, '#1f232b'); g.addColorStop(1, '#4a4f5c');
  ctx.font = `600 ${size}px ${FONT}`; ctx.fillStyle = g; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
  ctx.restore();
}
// small glass tile with a caption and a value
function statTile(cx, cy, w, h, cap, getVal, color) {
  const g = glassPiece(cx, cy, w, h, 22, 0.12, 0.12);
  const f = flat(g, 0, 0, w - 16, h - 12);
  return () => f.userData.redraw((ctx, W, H) => { text(ctx, cap, 6, 16, 11, 500, GREY, 'left'); text(ctx, getVal(), 6, H - 18, 18, 700, color ? color() : INK, 'left'); });
}

const PLAT = [['orig', 'Original', 'Original', -8.2], ['ig', 'Instagram', 'On Instagram', -14.0], ['tt', 'TikTok', 'On TikTok', -9.6],
  ['am', 'Apple Music', 'On Apple Music', -16.0], ['sp', 'Spotify', 'On Spotify', -14.0], ['yt', 'YouTube', 'On YouTube', -14.0]];
// pretend loudness, but consistent: pushing the limiter really moves every number
// real numbers, measured from what you're hearing (engine.js); null until there's sound
const ok = v => v != null && isFinite(v);
function mixLufs() { const m = PM.mode ? PM.mixLufs() : null; return ok(m) ? m : null; }
function lufsOn(id) {
  const m = mixLufs(); if (m == null) return null;
  if (id === 'tt') return PM.sel === 'tt' && ok(PM.out.S) ? PM.out.S : m - 2.5; // TikTok: measured after its squash
  return m + PM.platformDb(id);
}
const truePeak = () => ok(PM.mix.tp) && PM.mode ? PM.mix.tp : null;
const gainRed = () => state.limOn && PM.mode ? PM.gr : 0;
const selNow = () => state.src === 'ref' ? 'ig' : state.sel;
const applySound = () => PM.apply(state, eq, selNow());
function sourceLine() {
  if (PM.mode === 'live') return 'Live from your computer' + (PM.mix.playing ? '' : '  ·  waiting for sound');
  if (PM.mode === 'file') return PM.fileName;
  return 'Not connected';
}
Object.assign(state, { release: 200, link: 100 });
Object.assign(state, { gain: 0.0, fine: false, anchor: 4.0, ceil: -1.0, limOn: true, maxim: false, mode: 2, look: 1, auto: true,
  pasted: false, recent: 0, band: 6, eqOn: true, norm: true, mono: false, lost: false, done: { 0: true, 1: true } });

/* ================= 1 · Listen ================= */
let selX, selY, selTo, knobX, shownLufs = null;
const fmt1 = (v, unit = '') => v == null || !isFinite(v) ? '–' : v.toFixed(1) + unit;
const fadeK = dt => 1 - Math.exp(-dt * 7); // how fast things fade (same at any frame rate)
function fadeStep(m, target, dt) { m.material.opacity += (target - m.material.opacity) * fadeK(dt); m.visible = m.material.opacity > 0.01; }
// slider knob: a clean slate blue, glossy (Joseph: not white, not black)
const knobMat = new THREE.MeshPhysicalMaterial({ color: 0x3f5670, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 });
// for buttons near the top of the screen: a satin finish, since a mirror there reflects the room's ceiling light and goes white
const topOnMat = new THREE.MeshPhysicalMaterial({ color: 0x3f5670, roughness: 0.6, clearcoat: 0, envMapIntensity: 0.35 });
const trackMat = new THREE.MeshPhysicalMaterial({ color: 0xd5d9e1, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 });
/* ================= Start: scan the QR code, or upload a file ================= */
const FROM_PC = location.protocol === 'http:' && location.port === '5300';
makeScreen('start', scr => {
  row(90, 74, () => label(195, 127, 350, 74, (ctx, w) => {
    ctx.letterSpacing = '5px'; text(ctx, 'POSTMASTER', w / 2 + 2, 24, 19, 700, INK); ctx.letterSpacing = '0px';
    text(ctx, 'Hear your mix the way each app plays it', w / 2, 56, 13, 500, GREY);
  }));
  row(212, 270, () => {
    const g = glassPiece(195, 347, 350, 270, 44);
    // opened from the PC itself (http://<PC>:5300): one tap and you hear it, nothing to scan
    if (FROM_PC) setPill(gesturePill(pill(g, 0, -50, 310, 96, () => {}), listenHere), 'Start listening', true, { size: 21, weight: 600, onMat: knobMat });
    else {
      setPill(gesturePill(pill(g, 0, -80, 310, 70, () => {}), startScan), 'Scan QR code', true, { size: 19, weight: 600, onMat: knobMat });
      setPill(gesturePill(pill(g, 0, -10, 310, 54, () => {}), enterCode), 'Enter code', false, { size: 16, weight: 600 });
    }
    flat(g, 0, 78, 320, 90, (ctx, w) => {
      text(ctx, 'Your phone and computer have to be on the', w / 2, 14, 13.5, 600, INK);
      text(ctx, "same Wi-Fi, or this won't work.", w / 2, 34, 13.5, 600, INK);
      text(ctx, FROM_PC ? 'Make sure your computer is playing sound, not muted.' : 'Open Postmaster on your computer to see the code.', w / 2, 66, 12, 500, GREY);
    });
  });
  row(510, 168, () => {
    const g = glassPiece(195, 594, 350, 168, 44);
    setPill(gesturePill(pill(g, 0, -26, 310, 66, () => {}), pickFile), 'Open a song', false, { size: 17, weight: 600 });
    flat(g, 0, 48, 320, 30, (ctx, w, h) => text(ctx, 'Plays right on your phone. No computer needed.', w / 2, h / 2, 12, 500, GREY));
  });
});

makeScreen('listen', scr => {
  header('listen');
  const playBtn = row(106, 56, () => {
    label(150, 134, 160, 26, (ctx, w, h) => { ctx.letterSpacing = '3px'; text(ctx, 'POSTMASTER', 0, h / 2, 13, 700, INK, 'left'); });
    return glassButton(340, 134, 56, () => { if (!PM.mode) return go('start'); state.play = !state.play; PM.setPlaying(state.play); scr.refresh(); });
  });
  const drawFace = () => face.userData.redraw((ctx, w) => {
    bigNum(ctx, shownLufs == null ? '– –' : shownLufs.toFixed(1), w / 2, 86, 86);
    text(ctx, 'LUFS  ·  tap for meters & EQ', w / 2, 140, 13, 500, GREY);
    text(ctx, sourceLine(), w / 2, 166, 11.5, 500, '#8a8f9c');
  });
  scr.tick = dt => {
    const isRef = state.src === 'ref';
    fadeStep(note, isRef ? 1 : 0, dt); fadeStep(addRef, isRef ? 1 : 0, dt);
    // platform text: white where the black piece is, softly greyed when not available
    const sx = selX.x, sy = selY.x;
    tiles.forEach(p => {
      const d = Math.hypot(p.position.x - sx, p.position.y - sy), w = Math.max(0, Math.min(1, 1 - d / px(70)));
      p.userData.dim = (p.userData.dim ?? 1) + (p.userData.dimT - (p.userData.dim ?? 1)) * fadeK(dt);
      p.userData.face.material.opacity = (1 - w) * p.userData.dim; p.userData.white.material.opacity = w;
    });
    // slider text: white on the knob, grey off it
    const k = (knobX.x / px(84) + 1) / 2; // 0 = Your mix, 1 = Reference
    mine.userData.white.material.opacity = 1 - k; mine.material.opacity = k;
    ref.userData.white.material.opacity = k; ref.material.opacity = 1 - k;
    if (scr.lufsTarget == null || shownLufs == null) { if (scr.lufsTarget !== shownLufs) { shownLufs = scr.lufsTarget; drawFace(); } return; }
    if (Math.abs(scr.lufsTarget - shownLufs) < 0.001) return;
    const next = shownLufs + (scr.lufsTarget - shownLufs) * (1 - Math.exp(-dt * 9));
    const was = shownLufs.toFixed(1); shownLufs = Math.abs(scr.lufsTarget - next) < 0.02 ? scr.lufsTarget : next;
    if (shownLufs.toFixed(1) !== was) drawFace();
  };
  const face = row(174, 196, () => {
    const pnl = glassPiece(195, 272, 350, 196, 58, 0.16, 0.22);
    hitArea(pnl, 0, 0, 350, 196, () => go('meters'), 0.5); // tap the number: all the meters
    return flat(pnl, 0, 0, 330, 190);
  });
  const tiles = row(398, 192, () => {
    const dock = glassPiece(195, 494, 350, 192, 50);
    const sel = new THREE.Mesh(slabGeo(px(104), px(72), px(36), 0.08, 0.09), blackGloss); dock.add(sel);
    const tx = i => px(((i % 3) - 1) * 108), ty = i => -px(i < 3 ? -40 : 40);
    selX = spring(tx(1), v => sel.position.set(v, sel.position.y, 0.115));
    selY = spring(ty(1), v => sel.position.set(sel.position.x, v, 0.115));
    selTo = i => { selX.target = tx(i); selY.target = ty(i); };
    return PLAT.map(([id], i) => {
      const p = pill(dock, ((i % 3) - 1) * 108, i < 3 ? -40 : 40, 100, 68, () => {
        if (state.src === 'ref' && id !== 'ig') return; state.sel = id; scr.refresh();
      });
      // white text that fades in as the black piece arrives under it
      p.userData.white = decal(100, 68, (ctx, w, h) => text(ctx, PLAT[i][1], w / 2, h / 2 + 1, 14, 500, '#fff'));
      p.userData.white.position.z = 0.175; p.add(p.userData.white);
      p.userData.dimT = 1;
      return p;
    });
  });
  // Volume match hidden for now (Joseph, 16 Dec); it stays on behind the scenes
  // bottom group: note, Your mix / Reference, and the reference link (only shows while Reference is picked)
  const [note, mine, ref, addRef] = row(650, 149, () => {
    const nt = label(195, 660, 350, 20);
    // no glass here (Joseph): a solid, soft track with the knob gliding along it
    const sd = new THREE.Group(); sd.position.set(wx(195), wy(720), 0); scr.group.add(sd);
    sd.add(new THREE.Mesh(slabGeo(px(350), px(80), px(40), 0.04, 0.05), trackMat));
    const knob = new THREE.Mesh(slabGeo(px(170), px(66), px(33), 0.08, 0.09), knobMat); sd.add(knob);
    const K = px(84);
    knobX = spring(-K, v => knob.position.set(v, 0, 0.08), 190, 17);
    const lab = (s, c, wgt) => (ctx, w, h) => text(ctx, s, w / 2, h / 2, 16, wgt, c);
    const m = flat(sd, -84, 0, 160, 40, lab('Your mix', 'rgba(35,39,47,.45)', 500), 0.3), r = flat(sd, 84, 0, 160, 40, lab('Reference', 'rgba(35,39,47,.45)', 500), 0.3);
    m.userData.white = flat(sd, -84, 0, 160, 40, lab('Your mix', '#fff', 600), 0.305);
    r.userData.white = flat(sd, 84, 0, 160, 40, lab('Reference', '#fff', 600), 0.305);
    const trk = hitArea(sd, 0, 0, 350, 92, null, 0.4);
    trk.userData.track = trk;
    trk.userData.onDrag = lx => { knobX.target = Math.max(-K, Math.min(K, lx)); };
    trk.userData.onRelease = () => { state.src = knobX.target > 0 ? 'ref' : 'mine'; scr.refresh(); };
    hitArea(scr.group, 0, 788 - PH / 2, 260, 34, () => { if (state.src === 'ref') go('reference'); }, 0.06);
    nt.userData.redraw((ctx, w, h) => text(ctx, 'Reel from Instagram, so only Instagram compares', w / 2, h / 2, 12, 500, GREY));
    nt.material.opacity = 0; nt.visible = false;
    return [nt, m, r, label(195, 788, 260, 22, (ctx, w, h) => text(ctx, 'Add or change reference  ›', w / 2, h / 2, 13, 500, '#4b5060'))];
  });
  addRef.material.opacity = 0; addRef.visible = false;
  scr.refresh = () => {
    const isRef = state.src === 'ref', sel = isRef ? 'ig' : state.sel, cur = PLAT.find(p => p[0] === sel);
    scr.lufsTarget = lufsOn(sel);
    drawFace();
    tiles.forEach((p, i) => { if (!p.userData.drawn) { setPill(p, PLAT[i][1], false, { size: 14, body: false }); p.userData.drawn = true; }
      p.userData.dimT = isRef && PLAT[i][0] !== 'ig' ? 0.32 : 1; });
    knobX.target = isRef ? px(84) : -px(84);
    selTo(PLAT.findIndex(p => p[0] === sel));
    setIcon(playBtn, state.play ? 'pause' : 'play');
  };
});

/* ================= shared controls ================= */
// a glass card with a caption, a value, a slider and − / + for fine steps
function sliderCard(cy, h, title, { min, max, step, fmt, get, set, center = false, action }) {
  const g = glassPiece(195, cy, 350, h, 32);
  const cap = flat(g, 0, -h / 2 + 24, 300, 26);
  const SW = 196, y = h / 2 - 30;
  const norm = v => (v - min) / (max - min);
  const s = slider(g, y, SW, t => { set(Math.round((min + t * (max - min)) / step) * step); });
  const nudge = d => set(Math.round(Math.max(min, Math.min(max, get() + d)) / step) * step);
  setPill(pill(g, -132, y, 36, 36, () => nudge(-step)), '−', false, { size: 20 });
  setPill(pill(g, 132, y, 36, 36, () => nudge(step)), '+', false, { size: 20 });
  // optional button top-right (e.g. "Advanced ›"); then the value sits next to the title instead
  const act = action ? pill(g, 98, -h / 2 + 24, 110, 30, action.onClick) : null;
  return () => {
    cap.userData.redraw((ctx, w, hh) => {
      text(ctx, title(), 4, hh / 2, 13, 600, GREY, 'left');
      if (act) { ctx.font = `600 13px ${FONT}`; text(ctx, fmt(get()), 12 + ctx.measureText(title()).width, hh / 2, 17, 700, INK, 'left'); }
      else text(ctx, fmt(get()), w - 4, hh / 2, 17, 700, INK, 'right');
    });
    if (act) { const a = action.state ? action.state() : false; setPill(act, action.label(), a, { size: 13, onMat: knobMat }); }
    s(norm(get()), center);
  };
}
// choices on a solid track (no glass behind = no doubling); a knob glides to the pick, text fades white
function segmented(cy, labels, get, pick, { w = 350, h = 48 } = {}) {
  const t = new THREE.Group(); t.position.set(wx(195), wy(cy), 0); building.group.add(t);
  t.add(new THREE.Mesh(slabGeo(px(w), px(h), px(h / 2), 0.04, 0.05), trackMat));
  const n = labels.length, cw = (w - 8) / n, cx = i => -w / 2 + 4 + cw / 2 + i * cw;
  const k = new THREE.Mesh(slabGeo(px(cw - 4), px(h - 8), px((h - 8) / 2), 0.07, 0.08), knobMat); t.add(k);
  const sp = spring(px(cx(get())), v => k.position.set(v, 0, 0.08), 210, 19);
  const labs = labels.map((l, i) => {
    hitArea(t, cx(i), 0, cw, h, () => pick(i), 0.4);
    const d = flat(t, cx(i), 0, cw, h - 8, (ctx, W, H) => text(ctx, l, W / 2, H / 2 + 1, 14, 500, INK), 0.3);
    const wh = flat(t, cx(i), 0, cw, h - 8, (ctx, W, H) => text(ctx, l, W / 2, H / 2 + 1, 14, 600, '#fff'), 0.305);
    return { d, wh };
  });
  return {
    refresh: () => { sp.target = px(cx(get())); },
    tick: () => { const f = (sp.x / px(1) + w / 2 - 4 - cw / 2) / cw; labs.forEach((l, i) => { const a = Math.max(0, 1 - Math.abs(f - i)); l.wh.material.opacity = a; l.d.material.opacity = 1 - a; }); },
  };
}

/* ================= EQ model (real filter math, so the curve is true) ================= */
const EQ_TYPES = ['Bell', 'Low cut', 'High cut']; // only these three (Joseph); Bell is the default
const eq = {
  on: true, sel: 2,
  bands: [
    { type: 'Low cut', f: 30, g: 0, q: 0.71, on: false }, { type: 'Bell', f: 120, g: 0, q: 0.71, on: true },
    { type: 'Bell', f: 250, g: 0, q: 0.71, on: true }, { type: 'Bell', f: 800, g: 0, q: 0.71, on: true },
    { type: 'Bell', f: 2500, g: 0, q: 0.71, on: true }, { type: 'Bell', f: 4000, g: 0, q: 0.71, on: true },
    { type: 'Bell', f: 10000, g: 0, q: 0.71, on: true }, { type: 'High cut', f: 18000, g: 0, q: 0.71, on: false }],
}; // starts flat (Joseph)
const EQ_START = JSON.stringify(eq.bands);
let eqVersion = 0;

/* ---------- the changes you'd copy into Ableton ---------- */
const LIM_START = { gain: 0, ceil: -1, maxim: false, mode: 2, look: 1, auto: true, release: 200 };
const done = {}; // ticked-off items on the to-do list
function listChanges() {
  const out = [], start = JSON.parse(EQ_START);
  const bandLines = eq.on ? eq.bands.map((b, i) => {
    const a = start[i];
    if (JSON.stringify(b) === JSON.stringify(a)) return null;
    if (!b.on && !a.on) return null;
    if (!b.on) return 'Band ' + (i + 1) + ' · turn it off';
    if (!isCut(b) && Math.abs(b.g) < 0.05 && a.on && b.type === a.type) return null; // a bell at 0 dB does nothing
    return 'Band ' + (i + 1) + ' · ' + b.type + ' · ' + fmtF(b.f) + (isCut(b) ? '' : ' · ' + fmtG(b.g)) + ' · Q ' + b.q.toFixed(2);
  }).filter(Boolean) : [];
  if (bandLines.length) { out.push({ head: true, t: 'Add EQ Eight to your master track' }); bandLines.forEach(t => out.push({ t })); }
  const L = state, changed = Object.keys(LIM_START).some(k => L[k] !== LIM_START[k]);
  if (L.limOn && changed) {
    out.push({ head: true, t: 'Add Limiter' + (bandLines.length ? ' after EQ Eight' : ' to your master track') });
    out.push({ t: (L.maxim ? 'Threshold ' : 'Gain ') + fmtG(L.gain) });
    out.push({ t: (L.maxim ? 'Output ' : 'Ceiling ') + fmtG(L.ceil) + (L.maxim ? ' · Maximize on' : '') });
    out.push({ t: 'Ceiling mode ' + ['Standard', 'Soft Clip', 'True Peak'][L.mode] + ' · Lookahead ' + ['1.5', '3', '6'][L.look] + ' ms' });
    out.push({ t: 'Release ' + (L.auto ? 'Auto' : Math.round(L.release) + ' ms') });
  }
  return out;
}
// a slate bar that fades in once you've changed anything: opens the to-do list
const barMat = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0, color: 0x3f5670, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.6 });
function changesBar(cy) {
  const g = new THREE.Group(); g.position.set(wx(195), wy(cy), 0); building.group.add(g);
  const mat = barMat.clone(); const base = new THREE.Mesh(slabGeo(px(350), px(54), px(27), 0.06, 0.07), mat); g.add(base);
  const t = flat(g, 0, 0, 330, 54, null, 0.16);
  hitArea(g, 0, 0, 350, 54, () => { if (listChanges().length) go('changes'); }, 0.3);
  let n = 0;
  return {
    refresh: () => {
      n = listChanges().filter(c => !c.head).length;
      if (n) t.userData.redraw((ctx, w, h) => { text(ctx, 'Your changes (' + n + ')', 18, h / 2, 15, 700, '#fff', 'left'); text(ctx, 'Copy into your DAW  ›', w - 18, h / 2, 13, 500, 'rgba(255,255,255,.8)', 'right'); });
    },
    tick: dt => { const a = n ? 1 : 0; mat.opacity += (a - mat.opacity) * fadeK(dt); t.material.opacity = mat.opacity; g.visible = mat.opacity > 0.01; },
  };
}
const isCut = b => b.type === 'Low cut' || b.type === 'High cut';
function bandDb(b, f) { // RBJ cookbook biquad at 48 kHz, magnitude in dB
  const fs = 48000, w0 = 2 * Math.PI * Math.min(b.f, 20000) / fs, cw = Math.cos(w0), sw = Math.sin(w0);
  const A = Math.pow(10, b.g / 40), al = sw / (2 * b.q);
  let b0, b1, b2, a0, a1, a2;
  if (b.type === 'Bell') { b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; }
  else if (b.type === 'Low cut') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
  else if (b.type === 'High cut') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
  else {
    const s = 2 * Math.sqrt(A) * al, lo = b.type === 'Low shelf' ? 1 : -1;
    b0 = A * ((A + 1) - lo * (A - 1) * cw + s); b1 = lo * 2 * A * ((A - 1) - lo * (A + 1) * cw); b2 = A * ((A + 1) - lo * (A - 1) * cw - s);
    a0 = (A + 1) + lo * (A - 1) * cw + s; a1 = -lo * 2 * ((A - 1) + lo * (A + 1) * cw); a2 = (A + 1) + lo * (A - 1) * cw - s;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  const w = 2 * Math.PI * f / fs, c1 = Math.cos(w), c2 = Math.cos(2 * w);
  const num = b0 * b0 + b1 * b1 + b2 * b2 + 2 * (b0 * b1 + b1 * b2) * c1 + 2 * b0 * b2 * c2;
  const den = 1 + a1 * a1 + a2 * a2 + 2 * (a1 + a1 * a2) * c1 + 2 * a2 * c2;
  return 10 * Math.log10(Math.max(num / den, 1e-12));
}
const eqDb = f => eq.on ? eq.bands.reduce((a, b) => a + (b.on ? bandDb(b, f) : 0), 0) : 0;
const fmtF = f => f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2) + ' kHz' : Math.round(f) + ' Hz';
const fmtG = g => (g > 0 ? '+' : '') + g.toFixed(1) + ' dB';
// draws the EQ graph into a canvas area W x H; returns where each band's dot sits
function drawEQ(ctx, W, H, { big = false } = {}) {
  const RANGE = 15, padY = big ? 18 : 10;
  const fx = f => Math.log(f / 20) / Math.log(1000) * W, gy = g => H / 2 - g / RANGE * (H / 2 - padY);
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(35,39,47,.10)';
  [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach(f => { ctx.beginPath(); ctx.moveTo(fx(f), 0); ctx.lineTo(fx(f), H); ctx.stroke(); });
  [-12, -6, 6, 12].forEach(g => { ctx.beginPath(); ctx.moveTo(0, gy(g)); ctx.lineTo(W, gy(g)); ctx.stroke(); });
  ctx.strokeStyle = 'rgba(35,39,47,.25)'; ctx.beginPath(); ctx.moveTo(0, gy(0)); ctx.lineTo(W, gy(0)); ctx.stroke();
  if (big) {
    [[100, '100'], [1000, '1k'], [10000, '10k']].forEach(([f, s]) => text(ctx, s, fx(f) + 3, H - 9, 10, 500, '#8a8f9c', 'left'));
    [[12, '+12'], [-12, '-12']].forEach(([g, s]) => text(ctx, s, 4, gy(g) - 8, 10, 500, '#8a8f9c', 'left'));
  }
  const path = new Path2D();
  for (let i = 0; i <= 180; i++) { const f = 20 * Math.pow(1000, i / 180), y = Math.max(-4, Math.min(H + 4, gy(eqDb(f)))); i ? path.lineTo(fx(f), y) : path.moveTo(fx(f), y); }
  const fill = new Path2D(path); fill.lineTo(W, gy(0)); fill.lineTo(0, gy(0)); fill.closePath();
  const gr = ctx.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(63,86,112,.18)'); gr.addColorStop(1, 'rgba(98,170,190,.18)');
  ctx.fillStyle = gr; ctx.fill(fill);
  ctx.strokeStyle = eq.on ? '#2c3a4c' : '#a8adb8'; ctx.lineWidth = big ? 2.5 : 2; ctx.stroke(path);
  return eq.bands.map((b, i) => {
    const x = fx(b.f), y = isCut(b) ? gy(0) : gy(b.g);
    if (big || b.on) {
      const on = i === eq.sel && big, r = big ? 12 : 4.5;
      ctx.globalAlpha = b.on ? 1 : 0.35;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = on ? '#3f5670' : big ? '#f4f5f8' : '#2c3a4c'; ctx.fill();
      if (big) { ctx.lineWidth = 1.5; ctx.strokeStyle = on ? '#3f5670' : '#2c3a4c'; ctx.stroke(); text(ctx, String(i + 1), x, y + 1, 11, 700, on ? '#fff' : INK); }
      ctx.globalAlpha = 1;
    }
    return { x, y };
  });
}

/* ================= Meters (tap the LUFS number) ================= */
const TARGET = { orig: null, ig: -14, tt: null, am: -16, sp: -14, yt: -14 };
makeScreen('meters', scr => {
  row(42, 44, () => {
    header('meters');
    label(214, 64, 300, 30, (ctx, w, h) => { text(ctx, 'Meters', 2, h / 2, 22, 700, INK, 'left'); });
  });
  // the number, with the readings that matter crammed in
  const top = row(110, 168, () => flat(glassPiece(195, 194, 350, 168, 40), 0, 0, 320, 152, null, undefined, 3));
  // limiter push: quick control here, the full Ableton-style limiter one tap away
  const push = row(296, 132, () => sliderCard(362, 132, () => 'Limiter push', { min: 0, max: 12, step: 0.1, fmt: v => '+' + v.toFixed(1) + ' dB',
    get: () => state.gain, set: v => { state.gain = v; scr.refresh(); },
    action: { label: () => 'Advanced  ›', onClick: () => go('limiter') } }));
  const mini = row(440, 200, () => {
    const g = glassPiece(195, 540, 350, 200, 40);
    hitArea(g, 0, 0, 350, 200, () => go('eq'), 0.5); // tap: the EQ opens big
    flat(g, 0, -74, 320, 40, (ctx, w, h) => {
      text(ctx, 'EQ', 2, 12, 17, 700, INK, 'left'); text(ctx, 'Tap to edit  ›', w - 2, 12, 12, 500, GREY, 'right');
      text(ctx, 'Goes in before TikTok / Instagram processing', 2, 32, 11, 500, GREY, 'left');
    });
    return flat(g, 0, 22, 320, 140, null, undefined);
  });
  const bar = row(650, 54, () => changesBar(677));
  scr.drawTop = () => {
    const sel = selNow(), cur = PLAT.find(p => p[0] === sel), tg = TARGET[sel];
    const val = lufsOn(sel), tp = truePeak(), mix = mixLufs();
    top.userData.redraw((ctx, w) => {
      text(ctx, 'Whole song · since you hit play', 4, 14, 12, 500, GREY, 'left'); bigNum(ctx, fmt1(val), 0, 54, 56, 'left'); text(ctx, 'LUFS on ' + cur[1], 4, 90, 12, 500, GREY, 'left');
      text(ctx, cur[1] + ' target', w - 4, 20, 12, 500, GREY, 'right');
      text(ctx, tg === null ? 'none' : String(tg), w - 4, 48, 22, 700, INK, 'right');
      const off = tg === null || mix == null ? null : mix - tg;
      text(ctx, tg === null ? 'No turn-down' : off === null ? 'Play something' : Math.abs(off) < 0.6 ? 'On target' : off > 0 ? 'Turned down ' + off.toFixed(1) + ' dB' : 'Below target', w - 4, 76, 12, 700, off !== null && Math.abs(off) < 0.6 ? '#2a7a3a' : '#4b5060', 'right');
      ctx.fillStyle = 'rgba(35,39,47,.10)'; ctx.fillRect(4, 106, w - 8, 1);
      const stat = (x, cap, v, col) => { text(ctx, cap, x, 122, 10.5, 500, GREY, 'left'); text(ctx, v, x, 140, 14, 700, col || INK, 'left'); };
      stat(4, 'True peak', tp == null ? '–' : (tp > 0 ? '+' : '') + tp.toFixed(1) + ' dB', tp != null && tp > -1 ? '#b42318' : INK);
      stat(112, 'Loudest moment', fmt1(PM.mode ? PM.mix.maxS : null, ' LUFS'));
      stat(232, 'Squeezed by', gainRed() < 0.05 ? 'nothing' : '-' + gainRed().toFixed(1) + ' dB');
    });
  };
  scr.refresh = () => {
    scr.drawTop();
    push();
    if (mini.userData.v !== eqVersion) { mini.userData.v = eqVersion; mini.userData.redraw((ctx, w, h) => drawEQ(ctx, w, h)); }
    bar.refresh();
  };
  scr.tick = dt => bar.tick(dt);
});

/* ================= Limiter, like Ableton's ================= */
makeScreen('limiter', scr => {
  const pow = row(42, 44, () => {
    header('limiter');
    label(214, 64, 300, 30, (ctx, w, h) => text(ctx, 'Limiter', 2, h / 2, 22, 700, INK, 'left'));
    // solid, not glass: glass this close to the top light washed the button out
    const d = new THREE.Group(); d.position.set(wx(318), wy(64), 0); building.group.add(d);
    d.add(new THREE.Mesh(slabGeo(px(112), px(44), px(22), 0.04, 0.05), trackMat));
    return pill(d, 0, 0, 98, 32, () => { state.limOn = !state.limOn; scr.refresh(); });
  });
  const rf = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
  const gain = row(104, 104, () => sliderCard(156, 104, () => state.maxim ? 'Threshold' : 'Gain', { min: 0, max: 12, step: 0.1, fmt: rf, get: () => state.gain, set: v => { state.gain = v; scr.refresh(); } }));
  const ceil = row(222, 104, () => sliderCard(274, 104, () => state.maxim ? 'Output' : 'Ceiling', { min: -12, max: 0, step: 0.1, fmt: rf, get: () => state.ceil, set: v => { state.ceil = v; scr.refresh(); } }));
  const maxi = row(340, 74, () => {
    label(195, 350, 350, 20, (ctx, w, h) => text(ctx, 'Maximize', 4, h / 2, 12, 600, GREY, 'left'));
    return segmented(390, ['Off', 'On'], () => state.maxim ? 1 : 0, i => { state.maxim = i === 1; scr.refresh(); }, { h: 44 });
  });
  const mode = row(424, 74, () => {
    label(195, 434, 350, 20, (ctx, w, h) => text(ctx, 'Ceiling mode', 4, h / 2, 12, 600, GREY, 'left'));
    return segmented(474, ['Standard', 'Soft Clip', 'True Peak'], () => state.mode, i => { state.mode = i; scr.refresh(); }, { h: 44 });
  });
  const look = row(508, 74, () => {
    label(195, 518, 350, 20, (ctx, w, h) => text(ctx, 'Lookahead', 4, h / 2, 12, 600, GREY, 'left'));
    return segmented(558, ['1.5 ms', '3 ms', '6 ms'], () => state.look, i => { state.look = i; scr.refresh(); }, { h: 44 });
  });
  const rel = row(592, 104, () => sliderCard(644, 104, () => 'Release', { min: 1, max: 1000, step: 1, fmt: v => state.auto ? 'Auto' : Math.round(v) + ' ms',
    get: () => state.release, set: v => { state.release = v; state.auto = false; scr.refresh(); },
    action: { label: () => 'Auto', state: () => state.auto, onClick: () => { state.auto = !state.auto; scr.refresh(); } } }));
  const bar = row(706, 54, () => changesBar(733));
  scr.tick = dt => { bar.tick(dt); [maxi, mode, look].forEach(c => c.tick()); };
  scr.refresh = () => {
    bar.refresh();
    setPill(pow, state.limOn ? 'On' : 'Bypassed', state.limOn, { size: 13, onMat: topOnMat });
    gain(); ceil(); rel();
    [maxi, mode, look].forEach(c => c.refresh());
  };
});

/* ================= EQ, big and editable ================= */
// a clean slider: groove, slate-blue fill, pearl knob. Drag anywhere on it; returns a redraw(t) function
function slider(parent, y, W, onT) {
  const groove = flat(parent, 0, y, W + 20, 20);
  const knob = new THREE.Mesh(slabGeo(px(40), px(28), px(14), 0.06, 0.06), pearl); parent.add(knob);
  const hit = hitArea(parent, 0, y, W + 40, 50, null, 0.5); hit.userData.track = hit;
  hit.userData.onDrag = lx => onT(Math.max(0, Math.min(1, (lx * 100 + W / 2) / W)));
  return (t, center = false) => {
    groove.userData.redraw((ctx, w, h) => {
      ctx.fillStyle = 'rgba(70,80,110,.16)'; rr(ctx, 10, 5, w - 20, 10, 5); ctx.fill();
      ctx.fillStyle = '#3f5670';
      if (center) { const a = 10 + (w - 20) / 2, b = 10 + (w - 20) * t; rr(ctx, Math.min(a, b), 5, Math.max(4, Math.abs(b - a)), 10, 4); ctx.fill(); ctx.fillStyle = 'rgba(35,39,47,.35)'; ctx.fillRect(a - .75, 2, 1.5, 16); }
      else { rr(ctx, 10, 5, Math.max(10, (w - 20) * t), 10, 5); ctx.fill(); }
    });
    knob.position.set(px(-W / 2 + t * W), -px(y), 0.1);
  };
}
makeScreen('eq', scr => {
  const onPill = row(42, 44, () => {
    header('eq');
    label(214, 64, 300, 30, (ctx, w, h) => text(ctx, 'EQ', 2, h / 2, 22, 700, INK, 'left'));
    // solid, not glass: glass this close to the top light washed the button out
    const d = new THREE.Group(); d.position.set(wx(318), wy(64), 0); building.group.add(d);
    d.add(new THREE.Mesh(slabGeo(px(112), px(44), px(22), 0.04, 0.05), trackMat));
    return pill(d, 0, 0, 98, 32, () => { eq.on = !eq.on; scr.refresh(); });
  });
  // the graph: drag any dot (or anywhere: the nearest dot comes to your finger)
  const GW = 330, GH = 240;
  let dots = [];
  const graph = row(106, 260, () => {
    const g = glassPiece(195, 236, 350, 260, 40);
    const f = flat(g, 0, 0, GW, GH, null, undefined, 2.5);
    const hit = hitArea(g, 0, 0, 350, 260, null, 0.5);
    hit.userData.track = hit;
    hit.userData.onDrag = (lx, ly) => {
      const x = lx * 100 + GW / 2, y = GH / 2 - ly * 100;
      if (hit.userData.starting) {
        let best = eq.sel, bd = 1e9;
        dots.forEach((d, i) => { const dd = Math.hypot(d.x - x, d.y - y); if (dd < bd) { bd = dd; best = i; } });
        eq.sel = best; eq.bands[best].on = true;
      }
      const b = eq.bands[eq.sel];
      b.f = Math.round(20 * Math.pow(1000, Math.max(0, Math.min(1, x / GW))));
      if (!isCut(b)) b.g = Math.round(Math.max(-15, Math.min(15, (GH / 2 - y) / (GH / 2 - 18) * 15)) * 10) / 10;
      scr.refresh();
    };
    return f;
  });
  // band picker: a solid track (no glass, so nothing bends or doubles behind the numbers)
  let bandX;
  const bandLabels = row(380, 50, () => {
    const t = new THREE.Group(); t.position.set(wx(195), wy(405), 0); scr.group.add(t);
    t.add(new THREE.Mesh(slabGeo(px(350), px(50), px(25), 0.04, 0.05), trackMat));
    const k = new THREE.Mesh(slabGeo(px(40), px(40), px(20), 0.07, 0.08), knobMat); t.add(k);
    const bx = i => px(-153 + i * 43.7);
    bandX = spring(bx(eq.sel), v => k.position.set(v, 0, 0.08), 210, 19);
    scr.bandTo = i => { bandX.target = bx(i); };
    return eq.bands.map((b, i) => {
      hitArea(t, -153 + i * 43.7, 0, 43, 50, () => { eq.sel = i; scr.refresh(); }, 0.4);
      const dark = flat(t, -153 + i * 43.7, 0, 40, 40, null, 0.3), white = flat(t, -153 + i * 43.7, 0, 40, 40, null, 0.305);
      return { dark, white };
    });
  });
  // the main controls: gain (with fine steps) and Q, plus the band's type and on/off
  const ctl = row(444, 250, () => {
    const g = glassPiece(195, 569, 350, 250, 40);
    const info = flat(g, -70, -94, 180, 40);
    const typeP = pill(g, 98, -102, 100, 30, () => { const b = eq.bands[eq.sel]; b.type = EQ_TYPES[(EQ_TYPES.indexOf(b.type) + 1) % EQ_TYPES.length]; b.on = true; scr.refresh(); });
    const bandOn = pill(g, 98, -66, 100, 30, () => { const b = eq.bands[eq.sel]; b.on = !b.on; scr.refresh(); });
    // gain: drag for big moves, − / + for 0.1 dB steps
    const gCap = flat(g, 0, -28, 300, 22);
    const SW = 196;
    const gain = slider(g, 8, SW, t => { const b = eq.bands[eq.sel]; if (isCut(b)) return; b.g = Math.round((t * 30 - 15) * 10) / 10; scr.refresh(); });
    const step = d => { const b = eq.bands[eq.sel]; if (isCut(b)) return; b.g = Math.round(Math.max(-15, Math.min(15, b.g + d)) * 10) / 10; scr.refresh(); };
    setPill(pill(g, -132, 8, 36, 36, () => step(-0.1)), '−', false, { size: 20 });
    setPill(pill(g, 132, 8, 36, 36, () => step(0.1)), '+', false, { size: 20 });
    // Q
    const qCap = flat(g, 0, 50, 300, 22);
    const q = slider(g, 84, 270, t => { eq.bands[eq.sel].q = Math.round(0.3 * Math.pow(10 / 0.3, t) * 100) / 100; scr.refresh(); });
    flat(g, 0, 108, 290, 14, (ctx, w, h) => { text(ctx, 'Wide', 10, h / 2, 10, 500, GREY, 'left'); text(ctx, 'Narrow', w - 10, h / 2, 10, 500, GREY, 'right'); });
    return { info, typeP, bandOn, gCap, gain, qCap, q };
  });
  scr.tick = dt => {
    bar.tick(dt);
    const k = bandX.x / px(43.7) + 153 / 43.7; // which band the knob is over
    bandLabels.forEach((l, i) => { const w = Math.max(0, 1 - Math.abs(k - i)); l.white.material.opacity = w; l.dark.material.opacity = (1 - w) * (eq.bands[i].on ? 1 : 0.4); });
  };
  const bar = row(710, 54, () => changesBar(737));
  scr.refresh = () => {
    eqVersion++; bar.refresh();
    const b = eq.bands[eq.sel], cut = isCut(b);
    graph.userData.redraw((ctx, w, h) => { dots = drawEQ(ctx, w, h, { big: true }); });
    setPill(onPill, eq.on ? 'EQ on' : 'Bypassed', eq.on, { size: 13, onMat: topOnMat });
    scr.bandTo(eq.sel);
    bandLabels.forEach((l, i) => {
      if (l.drawn) return; l.drawn = true;
      l.dark.userData.redraw((ctx, w, h) => text(ctx, String(i + 1), w / 2, h / 2 + 1, 15, 600, INK));
      l.white.userData.redraw((ctx, w, h) => text(ctx, String(i + 1), w / 2, h / 2 + 1, 15, 700, '#fff'));
    });
    ctl.info.userData.redraw((ctx, w, h) => { text(ctx, 'Band ' + (eq.sel + 1), 4, 10, 11, 600, GREY, 'left'); text(ctx, fmtF(b.f), 4, 30, 19, 700, INK, 'left'); });
    setPill(ctl.typeP, b.type + '  ›', false, { size: 13 });
    setPill(ctl.bandOn, b.on ? 'Band on' : 'Band off', b.on, { size: 13 });
    ctl.gCap.userData.redraw((ctx, w, h) => { text(ctx, 'Gain', 4, h / 2, 12, 600, GREY, 'left'); text(ctx, cut ? 'not used on a cut' : fmtG(b.g), w - 4, h / 2, cut ? 12 : 16, 700, cut ? '#9a9fab' : INK, 'right'); });
    ctl.gain((b.g + 15) / 30, true);
    ctl.qCap.userData.redraw((ctx, w, h) => { text(ctx, 'Q (width)', 4, h / 2, 12, 600, GREY, 'left'); text(ctx, b.q.toFixed(2), w - 4, h / 2, 16, 700, INK, 'right'); });
    ctl.q(Math.log(b.q / 0.3) / Math.log(10 / 0.3));
  };
});

/* ================= Your changes: a to-do list to screenshot ================= */
makeScreen('changes', scr => {
  row(42, 44, () => { header('changes'); label(214, 64, 300, 30, (ctx, w, h) => text(ctx, 'Your changes', 2, h / 2, 22, 700, INK, 'left')); });
  row(100, 44, () => label(195, 122, 350, 44, (ctx, w) => {
    text(ctx, 'Screenshot this, then make these changes in your', 4, 12, 13, 500, GREY, 'left');
    text(ctx, 'DAW to get the same result you hear now.', 4, 31, 13, 500, GREY, 'left');
  }));
  const RH = 34, MAX = 15, LH = MAX * RH + 24;
  let items = [];
  const list = row(156, LH, () => {
    const g = glassPiece(195, 156 + LH / 2, 350, LH, 36);
    for (let i = 0; i < MAX; i++) hitArea(g, 0, -LH / 2 + 12 + RH / 2 + i * RH, 340, RH, () => { const it = items[i]; if (it && !it.head) { done[it.t] = !done[it.t]; scr.refresh(); } }, 0.4);
    return flat(g, 0, 0, 330, LH - 8, null, undefined, 3);
  });
  scr.refresh = () => {
    items = listChanges().slice(0, MAX);
    list.userData.redraw((ctx, w) => {
      items.forEach((it, i) => {
        const y = 8 + RH / 2 + i * RH;
        if (it.head) { text(ctx, it.t, 8, y + 2, 14, 700, INK, 'left'); return; }
        const d = !!done[it.t];
        ctx.beginPath(); ctx.arc(26, y, 9, 0, Math.PI * 2);
        if (d) { ctx.fillStyle = '#3f5670'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(21.5, y); ctx.lineTo(25, y + 3.5); ctx.lineTo(31, y - 3.5); ctx.stroke(); }
        else { ctx.strokeStyle = 'rgba(35,39,47,.35)'; ctx.lineWidth = 1.5; ctx.stroke(); }
        text(ctx, it.t, 44, y + 1, 13, 500, d ? '#9a9fab' : INK, 'left');
        if (d) { ctx.font = `500 13px ${FONT}`; ctx.fillStyle = '#9a9fab'; ctx.fillRect(44, y + 1, ctx.measureText(it.t).width, 1.2); }
      });
      if (!items.length) text(ctx, 'No changes yet', w / 2, 40, 14, 500, GREY);
    });
  };
});

/* ================= 1b · Reference ================= */
makeScreen('reference', scr => {
  row(42, 44, () => header('reference'));
  row(103, 50, () => titleBlock('Add a reference', 'A track to compare your mix against'));
  const [fieldText, paste] = row(177, 170, () => {
    const p = glassPiece(195, 262, 350, 170, 40);
    const ft = flat(p, 0, -14, 310, 40);
    flat(p, 0, -58, 310, 22, (ctx, w, h) => text(ctx, 'Paste a link', 4, h / 2, 14, 600, INK, 'left'));
    const field = new THREE.Mesh(slabGeo(px(310), px(40), px(12), 0.02, 0.02), pearl); field.position.set(0, px(14), 0.12); p.add(field);
    ft.position.z = 0.16;
    return [ft, pill(p, 0, 46, 310, 46, () => { state.pasted = true; scr.refresh(); })];
  });
  row(356, 20, () => label(195, 366, 300, 20, (ctx, w, h) => text(ctx, 'Instagram reel, TikTok, Spotify, Apple Music or YouTube', w / 2, h / 2, 11, 500, GREY)));
  row(380, 64, () => { const up = glassPiece(195, 412, 350, 64, 32); setPill(pill(up, 0, 0, 330, 46, () => {}), 'Upload a file from your phone', false, { size: 15 }); });
  row(451, 22, () => label(195, 462, 350, 22, (ctx, w, h) => text(ctx, 'Recent', 4, h / 2, 14, 600, INK, 'left')));
  const RECENT = [['Based reel · 12 Dec', 'Instagram reel · compares on Instagram only'], ['Hook test #4', 'TikTok · compares on TikTok only'], ['Reference master.wav', 'File · compares on every platform']];
  const dots = row(472, 196, () => {
    const list = glassPiece(195, 570, 350, 196, 36);
    return RECENT.map((r, i) => {
      const y = -62 + i * 62;
      flat(list, 26, y, 270, 44, (ctx, w, h) => { text(ctx, r[0], 0, 14, 15, 600, INK, 'left'); text(ctx, r[1], 0, 33, 11, 500, GREY, 'left'); });
      hitArea(list, 0, y, 340, 58, () => { state.recent = i; scr.refresh(); }, 0.25);
      return pill(list, -136, y, 26, 26, () => { state.recent = i; scr.refresh(); });
    });
  });
  row(686, 76, () => { const use = glassPiece(195, 724, 350, 76, 38); setPill(pill(use, 0, 0, 330, 54, () => go('listen')), 'Use this reference', true, { size: 16, weight: 600 }); });
  scr.refresh = () => {
    fieldText.userData.redraw((ctx, w, h) => text(ctx, state.pasted ? 'instagram.com/reel/C9x…' : 'No link yet', 14, h / 2, 14, 500, state.pasted ? INK : '#9a9fab', 'left'));
    setPill(paste, 'Paste from clipboard', true, { size: 15, weight: 600 });
    dots.forEach((d, i) => setPill(d, '', i === state.recent));
  };
});

onLayout = H => Object.values(screens).forEach(sc => layoutScreen(sc, H));
onLayout(viewH);

/* ---- lens-flare sparkles on a few corners ---- */
const fc = document.createElement('canvas'); fc.width = fc.height = 128;
{ const x = fc.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.08, 'rgba(255,255,255,.95)'); g.addColorStop(.22, 'rgba(190,215,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(0, 63.3, 128, 1.4); x.fillRect(63.3, 19, 1.4, 90); }
const flareTex = new THREE.CanvasTexture(fc);
const flares = [[364, 250], [26, 470]].map(([x, y], i) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, transparent: true, depthWrite: false, toneMapped: false }));
  s.position.set(wx(x), wy(y), 0.4); s.userData.phase = i * 1.7; root.add(s); return s;
});

/* ============================================================
   Interaction: tilt, press, click, drag, and light from the thumb
   ============================================================ */
const pointer = new THREE.Vector2(), ndc = new THREE.Vector2(-9, -9), ray = new THREE.Raycaster();
let hovered = null, pressed = null, dragging = null;
const clock = new THREE.Clock();
let mouse = false;
function track(e) { mouse = e.pointerType === 'mouse'; pointer.set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5); ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); }
function pick() {
  ray.setFromCamera(ndc, camera);
  const list = screens[current].clickable;
  const hit = ray.intersectObjects(list, true)[0]; if (!hit) return null;
  let o = hit.object; while (o && !list.includes(o)) o = o.parent; return o;
}
function dragTo(obj) {
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(obj.userData.track, false)[0];
  if (hit) { const l = obj.userData.track.parent.worldToLocal(hit.point.clone()); obj.userData.onDrag(l.x, l.y); }
}
addEventListener('pointermove', e => { track(e); if (dragging) dragTo(dragging); });
addEventListener('pointerdown', e => {
  track(e); pressed = pick();
  if (pressed && pressed.userData.onDrag) { dragging = pressed; dragging.userData.starting = true; dragTo(dragging); dragging.userData.starting = false; }
  ray.setFromCamera(ndc, camera);
  const b = ray.intersectObject(backdrop)[0];
  if (b) { const l = backdrop.worldToLocal(b.point.clone()); tapAt(l.x, l.y, clock.getElapsedTime()); }
});
addEventListener('pointerup', e => {
  track(e);
  if (dragging) { if (dragging.userData.onRelease) dragging.userData.onRelease(); dragging = null; pressed = null; return; }
  const p = pick(); if (p && p === pressed && p.userData.onClick) p.userData.onClick(); pressed = null;
});
addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'Escape') goBack(); });

let lastPlay = state.play;
let lastT = 0;
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime(), dt = Math.min(0.1, t - lastT); lastT = t;
  const ease = 1 - Math.exp(-dt * 11); // same speed at any frame rate
  if (window.PM_PAUSE) return; // the camera / a message is up: give the phone a rest
  const lv = PM.mode && state.play && ok(PM.mix.M) ? Math.max(0, Math.min(1, (PM.mix.M + 42) / 34)) : 0;
  state.level += (lv - state.level) * 0.08;
  animateBackdrop(t);
  const tx = pointer.y * 0.12 + Math.sin(t * .5) * .025, ty = pointer.x * 0.2 + Math.cos(t * .4) * .035;
  root.rotation.x += (tx - root.rotation.x) * .06; root.rotation.y += (ty - root.rotation.y) * .06;
  // slide screens
  for (const s of Object.values(screens)) {
    if (!s.group.visible) continue;
    const target = s.name === current ? 0 : s.x;
    s.group.position.x += (target - s.group.position.x) * ease;
    if (s.name !== current && Math.abs(s.group.position.x - target) < 0.05) { s.group.visible = false; s.group.position.x = 0; }
  }
  stepSprings(dt);
  for (const s of Object.values(screens)) if (s.group.visible) {
    if (s.dirty) { s.dirty = false; s.refreshNow(); applySound(); }
    s.tick(dt);
    // everything floats very gently, each row a little out of step
    s.rows.forEach((r, i) => { const z = 0.03 * Math.sin(t * 0.9 + i * 0.9); r.objs.forEach((o, j) => { o.position.z = r.baseZ[j] + z; }); });
  }
  hovered = dragging || (mouse ? pick() : null);
  if (mouse) document.body.style.cursor = hovered ? 'pointer' : 'default';
  for (const b of screens[current].clickable) {
    if (b.userData.noPress) continue;
    const target = b === pressed ? .94 : b === hovered ? 1.03 : 1;
    const u = b.userData, n = Math.ceil(dt * 120); let x = b.scale.x; u.sv = u.sv || 0;
    for (let i = 0; i < n; i++) { const h = dt / n; u.sv += (260 * (target - x) - 16 * u.sv) * h; x += u.sv * h; }
    b.scale.setScalar(x); // springy press, bounces back
  }
  flares.forEach(f => { const k = .75 + .25 * Math.sin(t * 1.8 + f.userData.phase); f.material.opacity = k; f.scale.setScalar(.3 + .1 * k); });
  renderer.render(scene, camera);
});

/* ============================================================
   Connecting: QR scanner, file upload, and the little messages
   ============================================================ */
// iPhones only open the camera, the file picker and sound from the very end of a real tap (touchend / click),
// so these buttons are checked right there, not on pointerup like the rest of the glass
function gesturePill(p, fn) { p.userData.gesture = fn; return p; }
let lastGesture = 0;
function onTapEnd(e) {
  if (PM.ctx) PM.ctx.resume();
  const t = e.changedTouches ? e.changedTouches[0] : e;
  if (!t || window.PM_PAUSE) return;
  track({ clientX: t.clientX, clientY: t.clientY, pointerType: e.changedTouches ? 'touch' : 'mouse' });
  const hit = pick();
  if (hit && hit.userData.gesture && performance.now() - lastGesture > 700) { lastGesture = performance.now(); hit.userData.gesture(); }
}
addEventListener('touchend', onTapEnd);
addEventListener('click', onTapEnd);

const APP_V = 5; // shown on screen, so we can tell which version the phone is running
const $ = id => document.getElementById(id);
function sheet(title, lines = [], buttons = []) { // a calm message card over the glass
  $('sheetTitle').textContent = title;
  $('sheetBody').innerHTML = lines.map(l => '<p>' + l + '</p>').join('');
  $('sheetBtns').innerHTML = '';
  buttons.forEach(([label, fn, main]) => {
    const b = document.createElement('button'); b.textContent = label; if (main) b.className = 'main';
    b.onclick = fn; $('sheetBtns').appendChild(b);
  });
  $('sheet').hidden = false; window.PM_PAUSE = true;
}
function closeSheet() { $('sheet').hidden = true; window.PM_PAUSE = false; }

/* ---- Scan QR code ---- */
let camStream = null, scanning = false;
// the camera and the sound are kept apart: the iPhone can crash when sound starts while the camera is still winding down
function startScan() {
  const pc = new URLSearchParams(location.hash.slice(1)).get('pc'); // opened straight from the iPhone Camera app
  if (pc) { window.history.replaceState(null, '', location.pathname); return found(pc); }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return sheet("Can't open the camera", [location.protocol === 'https:' ? 'Open the iPhone Camera app and point it at the QR code instead.' : 'This is the old test copy of the app. Open <b>josephstingley.github.io/postmaster</b> in Safari and add that one to your Home Screen.'], [['OK', closeSheet, true]]);
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(s => {
    camStream = s; const v = $('cam'); v.srcObject = s; v.play();
    $('scan').hidden = false; window.PM_PAUSE = true; showGlass(false); scanning = true; requestAnimationFrame(scanFrame);
  }).catch(err => sheet("Can't open the camera", ['Allow camera access: Settings → Safari → Camera → Allow. Or point the iPhone Camera app at the QR code instead.', '<small>(' + (err && err.name || 'error') + ')</small>'], [['OK', closeSheet, true]]));
}
function showGlass(on) { renderer.domElement.style.visibility = on ? 'visible' : 'hidden'; } // hide the 3D while the camera runs: saves memory
function stopScan() {
  scanning = false; $('scan').hidden = true; window.PM_PAUSE = false; showGlass(true);
  const v = $('cam'); v.pause(); v.srcObject = null;
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
}
const scanCv = document.createElement('canvas'), scanCtx = scanCv.getContext('2d', { willReadFrequently: true });
let scanN = 0;
function scanFrame() {
  if (!scanning) return;
  const v = $('cam');
  if (v.readyState >= 2 && v.videoWidth) {
    const vw = v.videoWidth, vh = v.videoHeight, k = scanN++;
    // take turns: a sharp close-up of the middle (where the frame is), then the whole picture
    let sx, sy, sw, sh;
    if (k % 2 === 0) { const s = Math.min(vw, vh) * 0.7; sx = (vw - s) / 2; sy = (vh - s) / 2; sw = sh = s; }
    else { sx = 0; sy = 0; sw = vw; sh = vh; }
    const sc = Math.min(1, 800 / Math.max(sw, sh)), w = Math.round(sw * sc), h = Math.round(sh * sc);
    scanCv.width = w; scanCv.height = h;
    scanCtx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
    const code = jsQR(scanCtx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: k % 4 === 3 ? 'attemptBoth' : 'dontInvert' });
    const m = code && code.data.match(/pc=([\d.]+:\d+)/);
    if (m) { stopScan(); return found(m[1]); }
    if (code) $('scanText').firstChild.textContent = "That's not the Postmaster code. ";
    if (k % 15 === 0) $('scanInfo').textContent = 'v' + APP_V + ' · camera ' + vw + '×' + vh + ' · looking… (' + k + ')';
  } else if (scanN === 0) $('scanInfo').textContent = 'v' + APP_V + ' · waiting for the camera picture…';
  requestAnimationFrame(scanFrame);
}
// opened from the PC: connect straight to it
function listenHere() { PM.unlock(); tryConnect(location.hostname + ':5310'); }
// no camera needed: type the code the computer shows (1092 = 192.168.1.92)
function enterCode() {
  const a = prompt('Type the code shown on your computer:', localStorage.pmCode || '');
  if (!a) return;
  const t = a.trim();
  let ip = null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) ip = t;
  else if (/^\d{4,6}$/.test(t)) { const last = +t.slice(-3), third = +t.slice(0, -3); if (last < 256 && third < 256) ip = '192.168.' + third + '.' + last; }
  if (!ip) return sheet("That code doesn't look right", ['It\'s the big number on the Postmaster window on your computer, like 1092.'], [['OK', closeSheet, true]]);
  localStorage.pmCode = t;
  found(ip + ':5310');
}
// backup: type the address shown on the computer
function typeAddress() {
  stopScan();
  const a = prompt('Type the address shown under the QR code on your computer (like 192.168.1.92):', localStorage.pmLast || '');
  if (!a) return;
  const ip = a.trim().replace(/:\d+$/, '');
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return sheet('That address looks off', ['It should look like 192.168.1.92.'], [['OK', closeSheet, true]]);
  found(ip + ':5310');
}
// step 1 after the scan: check the computer answers (no sound yet)
function found(host) {
  sheet('Connecting to your computer…', ['One second.']);
  setTimeout(() => PM.probe(host).then(() => { localStorage.pmLast = host.split(':')[0]; sheet('Found your computer ✓', ['Tap to start listening.'],
    [['Start listening', () => { PM.unlock(); tryConnect(host); }, true]]); }).catch(e => cantReach(host, e)), 600);
}
function cantReach(host, e) {
  const ip = host.split(':')[0];
  sheet("Can't reach your computer yet", [
    '<b>First time on this iPhone?</b> One more step: tap <b>One-time setup</b> below and follow it. Then come back and try again.',
    '(If that button does nothing: open Safari and go to <b>' + ip + ':5311</b>.)',
    'Already did it? Check both are on the <b>same Wi-Fi</b> and Postmaster is <b>open on your computer</b>.',
    '<small style="color:#9a9fab">v' + APP_V + ' · ' + ip + ' · ' + (e && e.message || 'no answer') + '</small>'],
    [['One-time setup', () => { window.open('http://' + ip + ':5311/', '_blank'); }, true],
     ['Try again', () => found(host)], ['Close', closeSheet]]);
}
// step 2, from a tap on Start listening: sound on
function tryConnect(host) {
  sheet('Connecting to your computer…', ['One second.']);
  PM.connect(host).then(() => {
    closeSheet(); state.play = true; screens.listen.refresh(); if (current !== 'listen') go('listen');
  }).catch(e => cantReach(host, e));
}
PM.onDrop = () => {
  state.play = false; screens.listen.refresh();
  sheet('Lost your computer', ['Check that your phone is still on the same Wi-Fi and Postmaster is still open on your computer.'],
    [['Scan again', () => { closeSheet(); go('start'); }, true], ['Close', closeSheet]]);
};

/* ---- Upload a file: decoded and played on the phone, no computer needed ---- */
function pickFile() { PM.unlock(); $('file').value = ''; $('file').click(); }
$('file').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  sheet('Loading ' + f.name + '…', ['One second.']);
  PM.loadFile(f).then(() => { closeSheet(); state.play = true; screens.listen.refresh(); if (current !== 'listen') go('listen'); })
    .catch(() => sheet("Can't play that file", ['Try a WAV, MP3, M4A or AIFF.'], [['OK', closeSheet, true]]));
});
PM.onEnded = () => { state.play = false; screens.listen.refresh(); };

/* ---- live numbers: about 4 redraws a second, so the glass stays smooth ---- */
let lastDraw = 0;
PM.onStats = () => {
  screens.listen.lufsTarget = lufsOn(selNow());
  const now = performance.now();
  if (now - lastDraw > 250) {
    lastDraw = now;
    if (current === 'meters') screens.meters.drawTop();
    if (current === 'listen' && screens.listen.lastLine !== sourceLine()) { screens.listen.lastLine = sourceLine(); screens.listen.refresh(); }
  }
};
$('scanCancel').onclick = stopScan;
$('scanType').onclick = typeAddress;
