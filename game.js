// The Buoy Tender's Channel v1.0.0 — 3D dawn-estuary channel-marking
// puzzle. Sail the tender one cell; sailing into a buoy pushes it.
// Moor every buoy on its colour-matched ring inside the move budget.
// Three.js 0.160.0 via unpkg import map; sim in physics.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  VERSION, CHANNELS, DIRS, createState, applyMove, legalMoves,
  mooredFlags, BUOY_KINDS, TIDE_EVERY, ANCHORS_PER_FLIGHT,
} from './physics.js?v=1.0.0';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const UNLOCK_ALL = params.get('unlock') === '1';

// All twelve channels open. Depth systems unsealed at M4: ebb
// tide VII, anchor VIII, winch IX, combined X-XII (per-channel
// flags in physics.js). Q anchors, E winches (A/W are WASD).
const SEALED = [];
const COLOR_HEX = { crimson: 0xb23a3a, emerald: 0x2e7d5b, amber: 0xd99a2b };

// ---------- settings + progress ----------
const settings = Object.assign(
  { shake: 60, flash: false, volume: 70, muted: false },
  JSON.parse(localStorage.getItem('buoy-tenders-channel-settings') || '{}'));
const progress = Object.assign({ best: {}, last: 1 },
  JSON.parse(localStorage.getItem('buoy-tenders-channel-progress') || '{}'));
function saveSettings() {
  localStorage.setItem('buoy-tenders-channel-settings', JSON.stringify(settings));
}
function saveProgress() {
  localStorage.setItem('buoy-tenders-channel-progress', JSON.stringify(progress));
}

// ---------- audio: synthesized harbour sounds ----------
let audio = null;
function ensureAudio() {
  if (audio) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = settings.muted ? 0 : settings.volume / 100 * 0.9;
  master.connect(ctx.destination);
  audio = { ctx, master };
}
function tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseBurst(dur, freq, gain = 0.15, delay = 0) {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master); src.start(t);
}
const sfx = {
  sail() { noiseBurst(0.35, 520, 0.10); tone(96, 0.22, 'triangle', 0.10, 74); tone(96, 0.18, 'triangle', 0.07, 70, 0.16); },
  push() { noiseBurst(0.4, 380, 0.16); tone(140, 0.3, 'sine', 0.16, 88); this.bell(0.05); },
  bell(gain = 0.12) { tone(1318, 0.7, 'sine', gain); tone(1975, 0.45, 'sine', gain * 0.5); },
  moored() { this.bell(0.2); tone(784, 0.5, 'sine', 0.12, null, 0.08); noiseBurst(0.25, 900, 0.08, 0.02); },
  unmoored() { tone(523, 0.35, 'sine', 0.1, 392); },
  denial() { tone(110, 0.18, 'square', 0.05, 82); noiseBurst(0.12, 240, 0.08); },
  hold() { noiseBurst(0.3, 640, 0.06); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.7, 'sine', 0.14, null, i * 0.13)); this.bell(0.16); },
  spent() { tone(330, 0.6, 'sine', 0.12, 220); tone(220, 0.8, 'sine', 0.1, 165, 0.2); },
  tick() { tone(880, 0.06, 'sine', 0.035); },
  gull() { tone(1560, 0.28, 'sine', 0.028, 1180); tone(1420, 0.22, 'sine', 0.02, 1090, 0.3); },
};

// ---------- renderer / scene ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9bd9e, 46, 165);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const hemi = new THREE.HemisphereLight(0xf8dfba, 0x2c4a4e, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd09a, 2.7);
sun.position.set(14, 9, -7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x9fc4cc, 0.55);
fill.position.set(-9, 7, 10);
scene.add(fill);
// Low warm rim from the east so hulls and topmarks edge-light at dawn.
const rim = new THREE.DirectionalLight(0xffb877, 0.9);
rim.position.set(18, 3.5, -6);
scene.add(rim);

// Sky dome: dawn gradient, slate-violet zenith to apricot horizon.
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(110, 24, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 zen = vec3(0.30,0.38,0.54);
        vec3 mid = vec3(0.80,0.66,0.56);
        vec3 hor = vec3(0.95,0.73,0.52);
        vec3 c = h > 0.18 ? mix(mid, zen, smoothstep(0.18,0.75,h))
                          : mix(hor, mid, smoothstep(-0.06,0.18,h));
        gl_FragColor = vec4(c,1.0);
      }`,
  }));
scene.add(sky);

// Low sun disc + glow, east-north-east.
function glowSprite(color, scale, opacity) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(255,190,120,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, opacity,
    depthWrite: false, fog: false,
  }));
  sp.scale.set(scale, scale, 1);
  return sp;
}
const sunDisc = glowSprite('rgba(255,226,170,1)', 7, 0.8);
sunDisc.position.set(15, 2.3, -42);
scene.add(sunDisc);
const sunCore = glowSprite('rgba(255,244,214,1)', 3.2, 1);
sunCore.position.copy(sunDisc.position);
scene.add(sunCore);

// ---------- procedural textures ----------
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const waterTex = canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#2e5a63'; g.fillRect(0, 0, w, h);
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // Large soft depth patches so the repeat never reads as a grid.
  for (let i = 0; i < 46; i++) {
    const x = rnd() * w, y = rnd() * h, r = 60 + rnd() * 150;
    const grad = g.createRadialGradient(x, y, 4, x, y, r);
    const deep = rnd() > 0.5;
    grad.addColorStop(0, deep ? 'rgba(24,58,68,0.20)' : 'rgba(96,150,148,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill();
    }
  }
  // Long low wavelets, drawn wrapped so tiles are seamless.
  const wavelet = (x, y, len, style, lw) => {
    g.strokeStyle = style; g.lineWidth = lw;
    for (const ox of [-w, 0]) {
      g.beginPath(); g.moveTo(x + ox, y);
      g.quadraticCurveTo(x + ox + len / 2, y - 2.5, x + ox + len, y);
      g.stroke();
    }
  };
  for (let i = 0; i < 420; i++) {
    wavelet(rnd() * w, rnd() * h, 22 + rnd() * 64,
      'rgba(196,226,218,0.10)', 1 + rnd() * 1.3);
  }
  for (let i = 0; i < 90; i++) { // dawn sparkle
    wavelet(rnd() * w, rnd() * h, 10 + rnd() * 26,
      'rgba(250,212,152,0.20)', 1.2);
  }
});
waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
waterTex.repeat.set(15, 15);
const sandTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#c9ab7c'; g.fillRect(0, 0, w, h);
  let seed = 31;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(140,108,66,0.35)' : 'rgba(238,220,178,0.4)';
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
});
const stripeTex = (hex) => canvasTexture(128, 128, (g, w, h) => {
  g.fillStyle = '#f3ead2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#' + hex.toString(16).padStart(6, '0');
  g.fillRect(0, 0, w, h * 0.34); g.fillRect(0, h * 0.62, w, h * 0.38);
  g.fillStyle = 'rgba(40,50,60,0.18)';
  for (let i = 0; i < 26; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 7);
});

const deckTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#8a6b48'; g.fillRect(0, 0, w, h);
  let seed = 53;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let p = 0; p < 6; p++) {
    g.fillStyle = p % 2 ? 'rgba(255,230,190,0.07)' : 'rgba(60,40,20,0.08)';
    g.fillRect(0, p * h / 6, w, h / 6);
    g.fillStyle = 'rgba(46,32,18,0.55)';
    g.fillRect(0, p * h / 6, w, 2);
  }
  for (let i = 0; i < 240; i++) {
    g.strokeStyle = 'rgba(70,48,26,0.16)';
    const y = rnd() * h;
    g.beginPath(); g.moveTo(rnd() * w, y); g.lineTo(rnd() * w, y + rnd() * 2 - 1); g.stroke();
  }
});
deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;

// ---------- materials ----------
const MAT = {
  water: new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.32, metalness: 0.05 }),
  tar: new THREE.MeshStandardMaterial({ color: 0x40382f, roughness: 0.78 }),
  hullRed: new THREE.MeshStandardMaterial({ color: 0x7e3436, roughness: 0.62 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xf0e4c8, roughness: 0.7 }),
  deck: new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.35, metalness: 0.75 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x3c4248, roughness: 0.55, metalness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x24383e, roughness: 0.15, metalness: 0.3, emissive: 0xffb45e, emissiveIntensity: 0.65 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x6d655c, roughness: 0.95, flatShading: true }),
  rockDark: new THREE.MeshStandardMaterial({ color: 0x554e47, roughness: 0.95, flatShading: true }),
  sand: new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }),
  reed: new THREE.MeshStandardMaterial({ color: 0x5c7247, roughness: 0.9 }),
  foam: new THREE.MeshBasicMaterial({ color: 0xf6efdc, transparent: true, opacity: 0.34, depthWrite: false }),
  post: new THREE.MeshStandardMaterial({ color: 0x4c3d2c, roughness: 0.9 }),
  headland: new THREE.MeshStandardMaterial({ color: 0x35505c, roughness: 1, flatShading: true }),
  headlandFar: new THREE.MeshStandardMaterial({ color: 0x6d8299, roughness: 1, flatShading: true }),
  gull: new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.8, side: THREE.DoubleSide }),
};

// Open estuary water beyond the channel.
const sea = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), MAT.water);
sea.rotation.x = -Math.PI / 2;
sea.position.y = -0.06;
sea.receiveShadow = true;
scene.add(sea);

// ---------- background: headland, lighthouse, mist, gulls ----------
function ridge(width, height, seedStart) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  let seed = seedStart;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    const x = -width / 2 + (width * i) / steps;
    const y = height * (0.3 + 0.7 * Math.sin((i / steps) * Math.PI)) * (0.55 + rnd() * 0.75);
    shape.lineTo(x, y);
  }
  shape.lineTo(width / 2, 0); shape.closePath();
  return new THREE.ShapeGeometry(shape);
}
const farRidge = new THREE.Mesh(ridge(180, 2.9, 101), MAT.headlandFar);
farRidge.position.set(-10, 0, -40);
scene.add(farRidge);
const nearRidge = new THREE.Mesh(ridge(140, 2.35, 207), MAT.headland);
nearRidge.position.set(16, 0, -27);
scene.add(nearRidge);
const westRidge = new THREE.Mesh(ridge(100, 1.9, 313), MAT.headland);
westRidge.position.set(-34, 0, -21);
westRidge.rotation.y = 0.7;
scene.add(westRidge);
// Tree-dark crest line on the near headland.
{
  let seed = 991;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pineMats = [0x2e4638, 0x3a5a44, 0x27402f].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
  let pineX = -34;
  for (let i = 0; i < 46; i++) {
    pineX += 0.7 + rnd() * 2.1;
    const x = pineX;
    const y = 2.35 * (0.35 + 0.65 * Math.sin(((x - 16 + 70) / 140) * Math.PI)) * 0.8;
    const pine = new THREE.Mesh(new THREE.ConeGeometry(0.24 + rnd() * 0.26, 0.7 + rnd() * 0.8, 6), pineMats[i % 3]);
    pine.position.set(x, Math.max(0.55, y), -26.3);
    scene.add(pine);
  }
}

// Lighthouse silhouette on the near headland (background only).
const lighthouse = new THREE.Group();
{
  const towerTex = canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9c3a3a'; g.fillRect(0, h * 0.22, w, h * 0.2); g.fillRect(0, h * 0.62, w, h * 0.2);
  });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.25, 6.4, 14),
    new THREE.MeshStandardMaterial({ map: towerTex, roughness: 0.8 }));
  tower.position.y = 3.2;
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 10), MAT.iron);
  lampRoom.position.y = 6.85;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.8, 10), MAT.tar);
  cap.position.y = 7.7;
  const lamp = glowSprite('rgba(255,214,140,0.95)', 4.2, 0.85);
  lamp.position.y = 6.85;
  const cottage = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 1.7), MAT.cream);
  cottage.position.set(2.1, 0.65, 0.4);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.0, 0.9, 4), MAT.hullRed);
  roof.position.set(2.1, 1.75, 0.4); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.62;
  lighthouse.add(tower, lampRoom, cap, lamp, cottage, roof);
  lighthouse.scale.setScalar(0.34);
  lighthouse.position.set(11.5, 0.35, -25);
  scene.add(lighthouse);
}

// Harbour quay silhouette, north-west: warehouses, crane, lit windows.
{
  const quay = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.95 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x33302e, roughness: 0.95 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xffa63e, emissiveIntensity: 1.1 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(17, 0.7, 2.6), wallMat);
  base.position.y = 0.2; quay.add(base);
  let seed = 733;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 5; i++) {
    const wdt = 2.2 + rnd() * 1.4, hgt = 1.7 + rnd() * 1.5;
    const x = -6.8 + i * 3.3;
    const shed = new THREE.Mesh(new THREE.BoxGeometry(wdt, hgt, 2), wallMat);
    shed.position.set(x, 0.55 + hgt / 2, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(wdt * 0.72, 0.85, 4), roofMat);
    roof.position.set(x, 0.55 + hgt + 0.4, 0);
    roof.rotation.y = Math.PI / 4; roof.scale.z = 0.72;
    quay.add(shed, roof);
    for (let k = 0; k < 4; k++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.04), winMat);
      win.position.set(x - wdt / 2 + 0.45 + k * (wdt - 0.8) / 3, 1 + rnd() * (hgt - 0.7), 1.02);
      quay.add(win);
    }
  }
  // Crane: mast, jib and hanging hook over the water.
  const craneMat = MAT.iron;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8), craneMat);
  mast.position.set(5.6, 3.1, 0.4);
  const jib = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5.4, 6), craneMat);
  jib.position.set(3.9, 5.6, 0.4); jib.rotation.z = 1.12;
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.6, 4), craneMat);
  cable.position.set(1.9, 4.2, 0.4);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.5), MAT.deck);
  hook.position.set(1.9, 2.75, 0.4);
  quay.add(mast, jib, cable, hook);
  quay.scale.setScalar(0.6);
  quay.position.set(-15, 0, -21);
  quay.rotation.y = 0.22;
  scene.add(quay);
}

// Drifting mist banks.
const mists = [];
for (let i = 0; i < 7; i++) {
  const mist = glowSprite('rgba(244,232,214,0.5)', 12 + i * 2, 0.09);
  mist.position.set(-26 + i * 8.5, 2.5 + (i % 3) * 0.4, -27 - (i % 3) * 4);
  mist.scale.y = mist.scale.x * 0.22;
  scene.add(mist); mists.push(mist);
}

// Gulls circling the estuary.
const gulls = [];
for (let i = 0; i < 6; i++) {
  const gull = new THREE.Group();
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, 0.14, 0.85, 0.1, -0.05, 0, 0, -0.2,
  ]), 3));
  wingGeo.computeVertexNormals();
  const wl = new THREE.Mesh(wingGeo, MAT.gull);
  const wr = new THREE.Mesh(wingGeo, MAT.gull);
  wr.scale.x = -1;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 3, 6), MAT.gull);
  body.rotation.x = Math.PI / 2;
  gull.add(wl, wr, body);
  gull.scale.setScalar(0.62);
  gull.userData = { wl, wr, r: 13 + i * 2.4, h: 7 + (i % 3) * 1.3, sp: 0.10 + i * 0.013, ph: i * 1.7 };
  scene.add(gull); gulls.push(gull);
}

// ---------- authored models ----------
function buildTender(signKind = null) {
  const boat = new THREE.Group();
  // Hull: plan-view outline extruded, tarred timber with red boot-top.
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 0.52);
  hullShape.quadraticCurveTo(0.30, 0.30, 0.32, -0.05);
  hullShape.lineTo(0.28, -0.42);
  hullShape.quadraticCurveTo(0.14, -0.5, 0, -0.5);
  hullShape.quadraticCurveTo(-0.14, -0.5, -0.28, -0.42);
  hullShape.lineTo(-0.32, -0.05);
  hullShape.quadraticCurveTo(-0.30, 0.30, 0, 0.52);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape,
    { depth: 0.3, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 2 });
  const hull = new THREE.Mesh(hullGeo, MAT.tar);
  hull.rotation.x = Math.PI / 2;
  hull.position.y = 0.34;
  const boot = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape,
    { depth: 0.1, bevelEnabled: false }), MAT.hullRed);
  boot.rotation.x = Math.PI / 2;
  boot.position.y = 0.16;
  boot.scale.set(1.04, 1, 1.02);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.86), MAT.deck);
  deck.position.set(0, 0.36, -0.02);
  // Cream sheer stripe along the gunwale so she reads from above.
  const sheer = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape,
    { depth: 0.055, bevelEnabled: false }), MAT.cream);
  sheer.rotation.x = Math.PI / 2;
  sheer.position.y = 0.375;
  sheer.scale.set(1.05, 1, 1.03);
  boat.add(sheer);
  // Brass stern rail on stanchions.
  const railMat = MAT.brass;
  [[-0.26, -0.44], [0.26, -0.44], [-0.3, -0.2], [0.3, -0.2]].forEach(([x, z]) => {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), railMat);
    st.position.set(x, 0.48, z); boat.add(st);
  });
  const railBack = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.54, 6), railMat);
  railBack.rotation.z = Math.PI / 2; railBack.position.set(0, 0.59, -0.44); boat.add(railBack);
  [-0.29, 0.29].forEach((x) => {
    const railSide = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), railMat);
    railSide.rotation.x = Math.PI / 2; railSide.position.set(x, 0.59, -0.32); boat.add(railSide);
  });
  // Cream wheelhouse with lit windows and a dark roof.
  const cabin = new THREE.Group();
  const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.4), MAT.cream);
  cabinBody.position.y = 0.17;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.48), MAT.hullRed);
  roof.position.y = 0.37;
  const winF = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 0.02), MAT.glass);
  winF.position.set(0, 0.22, 0.21);
  const winL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.26), MAT.glass);
  winL.position.set(-0.23, 0.22, 0);
  const winR = winL.clone(); winR.position.x = 0.23;
  // Window mullions + a life ring on the cabin side.
  [-0.09, 0.09].forEach((x) => {
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.025), MAT.tar);
    mull.position.set(x, 0.22, 0.21); cabin.add(mull);
  });
  const lifeRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 18), MAT.cream);
  lifeRing.position.set(0.24, 0.16, -0.08); lifeRing.rotation.y = Math.PI / 2;
  cabin.add(lifeRing);
  [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.075, 0.075), MAT.hullRed);
    seg.position.set(0.24, 0.16 + Math.sin(a) * 0.1, -0.08 + Math.cos(a) * 0.1);
    cabin.add(seg);
  });
  cabin.add(cabinBody, roof, winF, winL, winR);
  cabin.position.set(0, 0.38, 0.08);
  // Funnel with red band, mast with lantern and pennant.
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.34, 12), MAT.tar);
  funnel.position.set(0, 0.62, -0.22);
  const funnelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.09, 12), MAT.hullRed);
  funnelBand.position.set(0, 0.72, -0.22);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.95, 8), MAT.post);
  mast.position.set(0, 0.85, 0.3);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xffa63e, emissiveIntensity: 1.6 }));
  lantern.position.set(0, 1.3, 0.3);
  const pennantGeo = new THREE.BufferGeometry();
  pennantGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, 0, 0.34, -0.045, 0, 0, -0.09, 0,
  ]), 3));
  pennantGeo.computeVertexNormals();
  const pennant = new THREE.Mesh(pennantGeo,
    new THREE.MeshStandardMaterial({ color: 0xb23a3a, side: THREE.DoubleSide, roughness: 0.8 }));
  pennant.position.set(0, 1.34, 0.3);
  // Sealed-system signs: anchor at the bow, winch drum aft (inert
  // until M4). On its sign channel each stands large and labelled
  // by the chart chip: the anchor with its chain on V, the winch
  // drum with crank and rope coil on VI.
  const anchor = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), MAT.iron);
  const arms = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 12, Math.PI), MAT.iron);
  arms.position.y = -0.13; arms.rotation.z = Math.PI;
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 6), MAT.deck);
  stock.rotation.z = Math.PI / 2; stock.position.y = 0.11;
  anchor.add(shank, arms, stock);
  if (signKind === 'anchor') {
    anchor.scale.setScalar(1.65);
    anchor.position.set(0, 0.5, 0.44);
    anchor.rotation.x = 0.35;
    // Chain links running from the anchor up over the bow.
    for (let i = 0; i < 5; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 10), MAT.iron);
      link.position.set(0, 0.62 - i * 0.045, 0.34 - i * 0.07);
      link.rotation.y = (i % 2) * Math.PI / 2;
      boat.add(link);
    }
  } else {
    anchor.position.set(0.2, 0.42, 0.38);
    anchor.rotation.x = 0.5;
  }
  const winch = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12), MAT.iron);
  drum.rotation.z = Math.PI / 2;
  const drumSideL = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 12), MAT.brass);
  drumSideL.rotation.z = Math.PI / 2; drumSideL.position.x = -0.11;
  const drumSideR = drumSideL.clone(); drumSideR.position.x = 0.11;
  winch.add(drum, drumSideL, drumSideR);
  if (signKind === 'winch') {
    winch.scale.setScalar(1.5);
    winch.position.set(0, 0.55, -0.34);
    // Rope wound on the drum, a crank handle, and a spare coil.
    for (let i = 0; i < 3; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 6, 16), MAT.deck);
      wrap.rotation.y = Math.PI / 2;
      wrap.position.x = -0.05 + i * 0.05;
      winch.add(wrap);
    }
    const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 6), MAT.brass);
    crank.position.set(0.2, 0.08, 0);
    crank.rotation.z = 0.7;
    winch.add(crank);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 8, 18), MAT.deck);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0.18, 0.42, -0.3);
    boat.add(coil);
  } else {
    winch.position.set(0, 0.47, -0.36);
  }
  // Tire fenders and crates.
  const fenderGeo = new THREE.TorusGeometry(0.09, 0.035, 8, 14);
  [-0.34, 0.34].forEach((x) => {
    [-0.18, 0.16].forEach((z) => {
      const f = new THREE.Mesh(fenderGeo, MAT.tar);
      f.position.set(x, 0.24, z); f.rotation.y = Math.PI / 2;
      boat.add(f);
    });
  });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.2), MAT.deck);
  crate.position.set(-0.13, 0.46, -0.34); crate.rotation.y = 0.4;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.2, 12), MAT.deck);
  barrel.position.set(0.16, 0.48, 0.34);
  const barrelBand = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.012, 6, 16), MAT.iron);
  barrelBand.rotation.x = Math.PI / 2; barrelBand.position.copy(barrel.position);
  boat.add(barrel, barrelBand);
  const lanternGlow = glowSprite('rgba(255,196,107,0.9)', 0.85, 0.55);
  lanternGlow.position.set(0, 1.3, 0.3);
  boat.add(lanternGlow);
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.52, 28), MAT.foam);
  foamRing.rotation.x = -Math.PI / 2; foamRing.position.y = 0.02;
  boat.add(hull, boot, deck, cabin, funnel, funnelBand, mast, lantern,
    pennant, anchor, winch, crate, foamRing);
  boat.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  foamRing.castShadow = false;
  boat.userData = { pennant, lantern, funnelPos: new THREE.Vector3(0, 0.85, -0.22) };
  return boat;
}

function buildBuoy(color) {
  const group = new THREE.Group();
  const hex = COLOR_HEX[color];
  const paint = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55 });
  const striped = new THREE.MeshStandardMaterial({ map: stripeTex(hex), roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.36, 0.34, 16), striped);
  base.position.y = 0.14;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 20), MAT.iron);
  collar.rotation.x = Math.PI / 2; collar.position.y = 0.3;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.42, 8), MAT.iron);
  mast.position.y = 0.5;
  let topmark;
  const shape = BUOY_KINDS[color].shape;
  if (shape === 'cone') topmark = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.38, 14), paint);
  else if (shape === 'can') topmark = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 14), paint);
  else topmark = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 12), paint);
  topmark.position.y = 0.86;
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.17, 10), MAT.brass);
  bell.position.set(0.17, 0.43, 0);
  // Reflective cream band + mooring chain running into the water.
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.028, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xfdf3d8, roughness: 0.35,
      emissive: 0xffe9b8, emissiveIntensity: 0.22 }));
  band.rotation.x = Math.PI / 2; band.position.y = 0.2;
  group.add(band);
  for (let i = 0; i < 4; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.013, 6, 10), MAT.iron);
    link.position.set(0.3 + i * 0.055, 0.16 - i * 0.045, 0.18 + i * 0.04);
    link.rotation.y = (i % 2) * Math.PI / 2;
    group.add(link);
  }
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.56, 26), MAT.foam);
  foamRing.rotation.x = -Math.PI / 2; foamRing.position.y = 0.02;
  group.add(base, collar, mast, topmark, bell, foamRing);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  foamRing.castShadow = false;
  group.userData = { topmark };
  return group;
}

function buildMooring(color) {
  const group = new THREE.Group();
  const hex = COLOR_HEX[color];
  const ringMat = new THREE.MeshStandardMaterial({
    color: hex, roughness: 0.4, emissive: hex, emissiveIntensity: 0.25,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.045, 10, 36), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32),
    new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.13, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.03;
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xfdf3d8, transparent: true, opacity: 0.55, depthWrite: false }));
  inner.rotation.x = Math.PI / 2; inner.position.y = 0.045;
  group.add(inner);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), MAT.brass);
    stud.position.set(Math.cos(a) * 0.4, 0.07, Math.sin(a) * 0.4);
    group.add(stud);
  }
  // Ghost of the topmark that belongs here, hovering over the ring.
  const shape = BUOY_KINDS[color].shape;
  const ghostMat = new THREE.MeshStandardMaterial({
    color: hex, roughness: 0.4, transparent: true, opacity: 0.5,
    emissive: hex, emissiveIntensity: 0.85, depthWrite: false,
  });
  let ghost;
  if (shape === 'cone') ghost = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 12), ghostMat);
  else if (shape === 'can') ghost = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.2, 12), ghostMat);
  else ghost = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10), ghostMat);
  ghost.position.y = 0.62;
  // Tether from ghost to ring centre: the ghost is owned by this ring.
  const tether = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.52, 5),
    new THREE.MeshBasicMaterial({ color: 0xfdf3d8, transparent: true, opacity: 0.5, depthWrite: false }));
  tether.position.y = 0.32;
  const centre = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), MAT.brass);
  centre.position.y = 0.06;
  group.add(tether, centre);
  group.userData.tether = tether;
  group.add(ring, disc, ghost);
  group.userData = { ring, ringMat, ghost, tether: group.userData.tether };
  return group;
}

function buildRock(seedStart) {
  const group = new THREE.Group();
  let seed = seedStart;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 4; i++) {
    const r = 0.22 + rnd() * 0.2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0),
      i % 2 ? MAT.rockDark : MAT.rock);
    rock.position.set((rnd() - 0.5) * 0.45, r * 0.55, (rnd() - 0.5) * 0.45);
    rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    rock.scale.y = 0.75;
    rock.castShadow = true; rock.receiveShadow = true;
    group.add(rock);
  }
  const wet = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.14, 14), MAT.rockDark);
  wet.position.y = 0.02; group.add(wet);
  const weedMat = new THREE.MeshStandardMaterial({ color: 0x44603c, roughness: 1, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const weed = new THREE.Mesh(new THREE.SphereGeometry(0.09 + rnd() * 0.07, 7, 5), weedMat);
    const a = rnd() * Math.PI * 2;
    weed.position.set(Math.cos(a) * 0.34, 0.1 + rnd() * 0.14, Math.sin(a) * 0.34);
    weed.scale.y = 0.45;
    group.add(weed);
  }
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 24), MAT.foam);
  foamRing.rotation.x = -Math.PI / 2; foamRing.position.y = 0.02;
  group.add(foamRing);
  return group;
}

function buildShoal(seedStart) {
  const group = new THREE.Group();
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 12), MAT.sand);
  mound.scale.y = 0.24; mound.position.y = -0.03;
  mound.receiveShadow = true; mound.castShadow = true;
  group.add(mound);
  const wetRim = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.56, 26),
    new THREE.MeshStandardMaterial({ color: 0x9a7c52, roughness: 1, transparent: true, opacity: 0.75 }));
  wetRim.rotation.x = -Math.PI / 2; wetRim.position.y = 0.035;
  group.add(wetRim);
  let seed = seedStart;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const cattailMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.95 });
  for (let i = 0; i < 13; i++) {
    const hgt = 0.3 + rnd() * 0.22;
    const reed = new THREE.Mesh(new THREE.ConeGeometry(0.032, hgt, 5), MAT.reed);
    const a = rnd() * Math.PI * 2, rr = 0.1 + rnd() * 0.3;
    reed.position.set(Math.cos(a) * rr, 0.08 + hgt / 2, Math.sin(a) * rr);
    reed.rotation.set((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3);
    group.add(reed);
    if (i % 3 === 0) {
      const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.09, 3, 6), cattailMat);
      tip.position.set(reed.position.x, 0.12 + hgt, reed.position.z);
      group.add(tip);
    }
  }
  for (let i = 0; i < 6; i++) {
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.065 + rnd() * 0.045, 7, 5), MAT.reed);
    const a = rnd() * Math.PI * 2, rr = 0.15 + rnd() * 0.28;
    tuft.position.set(Math.cos(a) * rr, 0.09, Math.sin(a) * rr);
    tuft.scale.y = 0.5;
    group.add(tuft);
  }
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 26), MAT.foam);
  foamRing.rotation.x = -Math.PI / 2; foamRing.position.y = 0.015;
  group.add(foamRing);
  return group;
}


// Midground estuary dressing inside the camera frame: distant
// moored boats, a far channel-marker row, reed islets.
{
  const boatAt = (x, z, rot, hullMat, scale = 1) => {
    const boat = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.5);
    shape.quadraticCurveTo(0.48, 0.8, 0.5, -0.4);
    shape.lineTo(0.42, -1.25);
    shape.quadraticCurveTo(0, -1.45, -0.42, -1.25);
    shape.lineTo(-0.5, -0.4);
    shape.quadraticCurveTo(-0.48, 0.8, 0, 1.5);
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape,
      { depth: 0.5, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.07, bevelSegments: 1 }), hullMat);
    hull.rotation.x = Math.PI / 2; hull.position.y = 0.52;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52, 0.85), MAT.cream);
    cabin.position.set(0, 0.78, -0.45);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.98), MAT.hullRed);
    cabinRoof.position.set(0, 1.08, -0.45);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.6, 6), MAT.post);
    mast.position.set(0, 1.7, 0.55);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 6), MAT.post);
    boom.rotation.x = Math.PI / 2 - 0.18; boom.position.set(0, 1.05, -0.15);
    const sail = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 1.4, 3, 7), MAT.cream);
    sail.rotation.x = Math.PI / 2 - 0.18; sail.position.set(0, 0.95, -0.15);
    const lamp = glowSprite('rgba(255,205,130,0.9)', 0.9, 0.6);
    lamp.position.set(0, 2.95, 0.55);
    const foam = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.05, 24), MAT.foam);
    foam.rotation.x = -Math.PI / 2; foam.position.y = 0.03; foam.scale.z = 1.9;
    boat.add(hull, cabin, cabinRoof, mast, boom, sail, lamp, foam);
    boat.position.set(x, 0, z); boat.rotation.y = rot;
    boat.scale.setScalar(scale);
    scene.add(boat);
    return boat;
  };
  window.__distantBoats = [
    boatAt(-11, -12.5, 0.7, MAT.headland, 1.05),
    boatAt(13.5, -15, -0.55, MAT.hullRed, 0.95),
    boatAt(-16.5, -8, 1.25, MAT.tar, 0.9),
    boatAt(16.5, -9, -1.15, MAT.headland, 0.95),
  ];
  // Far channel markers: posts carrying red cone / green can topmarks.
  const farPostGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.15, 7);
  for (let i = 0, x = -16; x <= 16; x += 4, i++) {
    const post = new THREE.Mesh(farPostGeo, MAT.post);
    post.position.set(x, 0.42, -11);
    scene.add(post);
    const mark = i % 2 === 0
      ? new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 10),
          new THREE.MeshStandardMaterial({ color: 0xb23a3a, roughness: 0.6 }))
      : new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.36, 10),
          new THREE.MeshStandardMaterial({ color: 0x2e7d5b, roughness: 0.6 }));
    mark.position.set(x, 1.25, -11);
    scene.add(mark);
    const foam = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.34, 16), MAT.foam);
    foam.rotation.x = -Math.PI / 2; foam.position.set(x, 0.03, -11);
    scene.add(foam);
  }
  [[-9.5, -9], [9.5, -8], [-14.5, -15.5], [15, -16.5]].forEach(([x, z], i) => {
    const islet = buildShoal(1400 + i * 71);
    islet.scale.set(2.7, 1.5, 2.7);
    islet.position.set(x, 0, z);
    scene.add(islet);
  });
}

// ---------- board ----------
let level = CHANNELS[0];
let levelIndex = 0;
let state = createState(level);
let boardGroup = null;
let tenderMesh = null;
let buoyMeshes = [];
let buoyCellMarkers = [];
let tenderCellMarker = null;
let anchorMarkers = [];
let mooringMeshes = [];

let legalMarkers = [];
let ebbChevrons = [];
let hoverMarker = null;
const cellToWorld = (x, y) => new THREE.Vector3(x - (level.w - 1) / 2, 0, y - (level.h - 1) / 2);

function buildBoard() {
  if (boardGroup) {
    scene.remove(boardGroup);
    boardGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  boardGroup = new THREE.Group();
  // Channel water slab with a charted grid.
  const gridTex = canvasTexture(1024, Math.round(1024 * level.h / level.w), (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#3a6d72'); grad.addColorStop(0.55, '#2f5f68'); grad.addColorStop(1, '#274f5c');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const sunGrad = g.createRadialGradient(w * 0.92, h * 0.06, 10, w * 0.92, h * 0.06, w * 0.75);
    sunGrad.addColorStop(0, 'rgba(250,205,145,0.34)');
    sunGrad.addColorStop(1, 'rgba(250,205,145,0)');
    g.fillStyle = sunGrad; g.fillRect(0, 0, w, h);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const cw = w / level.w, ch = h / level.h;
    let seed = 99;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) {
      if ((x + y) % 2 === 0) { g.fillStyle = 'rgba(255,240,205,0.045)'; g.fillRect(x * cw, y * ch, cw, ch); }
    }
    for (let i = 0; i < 500; i++) {
      const x = rnd() * w, y = rnd() * h, len = 10 + rnd() * 34;
      g.strokeStyle = rnd() > 0.85 ? 'rgba(246,205,150,0.22)' : 'rgba(195,224,216,0.14)';
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y - 3, x + len, y); g.stroke();
    }
    g.strokeStyle = 'rgba(240,228,196,0.22)';
    g.lineWidth = 2;
    for (let x = 0; x <= level.w; x++) { g.beginPath(); g.moveTo(x * cw, 0); g.lineTo(x * cw, h); g.stroke(); }
    for (let y = 0; y <= level.h; y++) { g.beginPath(); g.moveTo(0, y * ch); g.lineTo(w, y * ch); g.stroke(); }
  });
  const slabSide = new THREE.MeshStandardMaterial({ color: 0x1e4149, roughness: 0.7 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(level.w + 0.24, 0.12, level.h + 0.24), [
    slabSide, slabSide,
    new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.28, metalness: 0.05 }),
    slabSide, slabSide, slabSide,
  ]);
  slab.position.y = -0.06;
  slab.receiveShadow = true;
  boardGroup.add(slab);
  // Timber fender frame around the charted reach, brass corner caps.
  const frameMat = MAT.post;
  const fw = level.w + 0.42, fh = level.h + 0.42;
  [[0, -fh / 2, fw, 0.16], [0, fh / 2, fw, 0.16]].forEach(([x, z, len]) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.16), frameMat);
    beam.position.set(x, 0.02, z); beam.castShadow = true; boardGroup.add(beam);
  });
  [[-fw / 2, 0], [fw / 2, 0]].forEach(([x, z]) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, fh), frameMat);
    beam.position.set(x, 0.02, z); beam.castShadow = true; boardGroup.add(beam);
  });
  [[-fw / 2, -fh / 2], [fw / 2, -fh / 2], [-fw / 2, fh / 2], [fw / 2, fh / 2]].forEach(([x, z]) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), MAT.brass);
    cap.position.set(x, 0.1, z); boardGroup.add(cap);
  });
  // Channel posts around the edge, brass-capped.
  const postGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.62, 8);
  const capGeo = new THREE.SphereGeometry(0.075, 10, 8);
  const addPost = (x, y) => {
    const p = cellToWorld(x, y);
    const post = new THREE.Mesh(postGeo, MAT.post);
    post.position.set(p.x, 0.24, p.z); post.castShadow = true;
    const cap = new THREE.Mesh(capGeo, MAT.brass);
    cap.position.set(p.x, 0.58, p.z);
    boardGroup.add(post, cap);
  };
  const postTops = { north: [], south: [], west: [], east: [] };
  for (let x = 0; x < level.w; x++) {
    addPost(x, -0.78); addPost(x, level.h - 0.22);
    postTops.north.push(cellToWorld(x, -0.78));
    postTops.south.push(cellToWorld(x, level.h - 0.22));
  }
  for (let y = 0; y < level.h; y++) {
    addPost(-0.78, y); addPost(level.w - 0.22, y);
    postTops.west.push(cellToWorld(-0.78, y));
    postTops.east.push(cellToWorld(level.w - 0.22, y));
  }
  // Sagging rope between neighbouring posts.
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x2e2620, transparent: true, opacity: 0.75 });
  Object.values(postTops).forEach((row) => {
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i], b = row[i + 1], pts = [];
      for (let k = 0; k <= 8; k++) {
        const f = k / 8;
        pts.push(new THREE.Vector3(
          a.x + (b.x - a.x) * f, 0.56 - Math.sin(f * Math.PI) * 0.13, a.z + (b.z - a.z) * f));
      }
      boardGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat));
    }
  });
  // Inert depth sign (IV): ebb-stream ribbons — pale chevrons
  // drifting east on the water where the tide will run in VII.
  ebbChevrons = [];
  const ebbDir = level.systems && level.systems.tide ? level.tideDir
    : (level.sign && level.sign.kind === 'ebb' ? 'E' : null);
  if (ebbDir) {
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xf2e3ba, transparent: true, opacity: 0.34, depthWrite: false,
    });
    const armGeo = new THREE.BoxGeometry(0.34, 0.012, 0.07);
    const ebbAngle = Math.atan2(DIRS[ebbDir].dx, DIRS[ebbDir].dy);
    for (const rowY of [1, 3]) {
      for (let i = 0; i < level.w; i++) {
        const chev = new THREE.Group();
        const a1 = new THREE.Mesh(armGeo, chevMat);
        a1.rotation.y = -0.65; a1.position.z = -0.1;
        const a2 = new THREE.Mesh(armGeo, chevMat);
        a2.rotation.y = 0.65; a2.position.z = 0.1;
        chev.add(a1, a2);
        const p = cellToWorld(i, rowY);
        chev.position.set(p.x, 0.028, p.z);
        chev.rotation.y = ebbAngle - Math.PI / 2;
        chev.userData = { baseX: p.x, baseZ: p.z, row: rowY,
          dx: DIRS[ebbDir].dx, dz: DIRS[ebbDir].dy };
        boardGroup.add(chev);
        ebbChevrons.push(chev);
      }
    }
  }
  // Walls, moorings, buoys, tender.
  level.walls.forEach((wall, i) => {
    const mesh = wall.kind === 'rock' ? buildRock(500 + i * 37) : buildShoal(900 + i * 53);
    const p = cellToWorld(wall.x, wall.y);
    mesh.position.copy(p);
    boardGroup.add(mesh);
  });
  mooringMeshes = level.moorings.map((m) => {
    const mesh = buildMooring(m.color);
    mesh.position.copy(cellToWorld(m.x, m.y));
    boardGroup.add(mesh);
    return mesh;
  });
  buoyMeshes = level.buoys.map((b) => {
    const mesh = buildBuoy(b.color);
    mesh.position.copy(cellToWorld(b.x, b.y));
    boardGroup.add(mesh);
    return mesh;
  });
  // Cell outlines under tender and buoys: exact grid adjacency
  // must be judgeable in the angled view (M5 playtest caveat).
  const cellOutline = (color, opacity) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI / 4;
    m.position.y = 0.032;
    boardGroup.add(m);
    return m;
  };
  tenderCellMarker = cellOutline(0xfdf3d8, 0.55);
  buoyCellMarkers = level.buoys.map((b) => cellOutline(COLOR_HEX[b.color], 0.4));
  // Anchor markers: a brass anchor glyph riding beside its buoy,
  // shown only while that buoy is anchored (ownership by proximity
  // + the readout names the buoy).
  anchorMarkers = level.buoys.map(() => {
    const g = new THREE.Group();
    const glyph = new THREE.Group();
    const backing = new THREE.Mesh(new THREE.CircleGeometry(0.24, 20),
      new THREE.MeshBasicMaterial({ color: 0x17383f, transparent: true, opacity: 0.55, depthWrite: false }));
    backing.position.z = -0.03;
    glyph.add(backing);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.036, 8, 16), MAT.brass);
    ring.position.y = 0.42;
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.44, 8), MAT.brass);
    shank.position.y = 0.15;
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), MAT.brass);
    cross.rotation.z = Math.PI / 2; cross.position.y = 0.3;
    const arms = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 16, Math.PI), MAT.brass);
    arms.rotation.z = Math.PI; arms.position.y = 0.02;
    glyph.add(ring, shank, cross, arms);
    glyph.position.y = 0.12;
    g.add(glyph);
    // Brass ring around the buoy herself: ownership at a glance.
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.035, 8, 32), MAT.brass);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(-0.46, 0.05, -0.46);
    g.add(baseRing);
    g.userData = { glyph };
    g.visible = false;
    boardGroup.add(g);
    return g;
  });
  tenderMesh = buildTender(level.sign ? level.sign.kind : null);
  tenderMesh.position.copy(cellToWorld(level.tender.x, level.tender.y));
  tenderMesh.rotation.y = Math.PI; // bow north at rest
  boardGroup.add(tenderMesh);
  // Legal-sail markers (where she CAN sail, never where she should).
  legalMarkers = [];
  for (let i = 0; i < 4; i++) {
    const marker = new THREE.Group();
    const diamond = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 4),
      new THREE.MeshBasicMaterial({ color: 0xf6d98a, transparent: true, opacity: 0.95, depthWrite: false }));
    diamond.rotation.x = -Math.PI / 2; diamond.rotation.z = Math.PI / 4;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16),
      new THREE.MeshBasicMaterial({ color: 0xfdf3d8, transparent: true, opacity: 0.9, depthWrite: false }));
    dot.rotation.x = -Math.PI / 2; dot.position.y = 0.004;
    const wash = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24),
      new THREE.MeshBasicMaterial({ color: 0xf6d98a, transparent: true, opacity: 0.14, depthWrite: false }));
    wash.rotation.x = -Math.PI / 2; wash.position.y = -0.004;
    marker.add(diamond, dot, wash);
    marker.position.y = 0.04;
    boardGroup.add(marker); legalMarkers.push(marker);
  }
  hoverMarker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 4),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false }));
  hoverMarker.rotation.x = -Math.PI / 2; hoverMarker.rotation.z = Math.PI / 4;
  hoverMarker.position.y = 0.04;
  boardGroup.add(hoverMarker);
  scene.add(boardGroup);
  frameCamera();
  syncMeshes(true);
  updateLegalMarkers();
}

let camBase = new THREE.Vector3(0, 9, 9);
let camTarget = new THREE.Vector3(0, 0, 0);
function frameCamera() {
  const aspect = innerWidth / innerHeight;
  const span = Math.max(level.w, level.h * 1.35);
  const dist = aspect < 1 ? span * (2.1 / Math.max(0.42, aspect)) : span * 1.34;
  camBase.set(0, dist * 0.5, dist * 1.0);
  camTarget.set(0, 0, aspect < 1 ? 0.9 : -1.25);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}

// ---------- animation state ----------
let anim = null; // {t, dur, tenderFrom, tenderTo, buoyFrom[], buoyTo[], heading}
let heading = Math.PI;
let targetHeading = Math.PI;
let shakeTrauma = 0;
const particles = [];
const particleGeo = new THREE.SphereGeometry(0.045, 6, 5);
function splash(pos, count, color = 0xf6efdc, spread = 0.5, up = 1.4) {
  if (settings.flash && count > 6) count = 6;
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(particleGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    m.position.copy(pos);
    m.userData = {
      vx: (Math.random() - 0.5) * spread, vy: Math.random() * up + 0.5,
      vz: (Math.random() - 0.5) * spread, life: 0,
    };
    scene.add(m); particles.push(m);
  }
}
const splashRings = [];
function splashRing(pos, color = 0xf6efdc, maxR = 0.85) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, 0.045, pos.z);
  ring.userData = { life: 0, maxR };
  scene.add(ring); splashRings.push(ring);
}
const smokePuffs = [];
let smokeTimer = 0;
function floater(text, worldPos, color = '#fdf6df') {
  const v = worldPos.clone().project(camera);
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  el.style.left = ((v.x * 0.5 + 0.5) * 100) + '%';
  el.style.top = ((-v.y * 0.5 + 0.5) * 100) + '%';
  el.style.color = color;
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 1550);
}

function syncMeshes(instant = false) {
  if (!tenderMesh) return;
  const tp = cellToWorld(state.tender.x, state.tender.y);
  if (instant) {
    tenderMesh.position.set(tp.x, 0, tp.z);
    buoyMeshes.forEach((m, i) => {
      const p = cellToWorld(state.buoys[i].x, state.buoys[i].y);
      m.position.set(p.x, 0, p.z);
    });
  }
}
function updateLegalMarkers() {
  const legal = screen === 'play' && state.status === 'sailing' && !anim
    ? legalMoves(level, state).filter((m) => DIRS[m]) : [];
  legalMarkers.forEach((marker, i) => {
    if (i < legal.length) {
      const d = DIRS[legal[i]];
      const p = cellToWorld(state.tender.x + d.dx, state.tender.y + d.dy);
      marker.position.set(p.x, 0.04, p.z);
      marker.visible = true;
    } else marker.visible = false;
  });
}

// ---------- game flow ----------
let screen = 'menu'; // menu | play | pause | end
let restartArmed = false;
let endTimer = null;

function readout(text, denial = false) {
  const el = $('readout');
  el.textContent = text;
  el.classList.toggle('denial', denial);
}
function banner(text) {
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => el.classList.add('hidden'), 2600);
}
function updateHud() {
  const flags = mooredFlags(level, state);
  const left = level.budget - state.moves;
  $('channel-name').textContent = level.name;
  $('channel-sub').textContent = level.sub + ' · Channel ' + level.roman;
  $('move-count').textContent = left;
  $('move-count').classList.toggle('low', left <= 3 && state.status === 'sailing');
  $('move-sub').textContent = 'moves left · par ' + level.par;
  $('move-fill').style.width = Math.max(0, (left / level.budget) * 100) + '%';
  $('moor-pips').innerHTML = level.buoys.map((b, i) =>
    `<span class="pip ${b.color}${flags[i] ? ' on' : ''}"></span>`).join('');
  $('moor-note').textContent = 'moored ' + flags.filter(Boolean).length + ' / ' + flags.length;
  $('sailed-note').textContent = 'sailed ' + state.moves;
  $('hint').textContent = level.hint;
  const sys = level.systems || {};
  const nextEbb = TIDE_EVERY - (state.moves % TIDE_EVERY);
  const anchorsDown = (state.anchored || []).filter(Boolean).length;
  $('rule-chips').innerHTML =
    (level.sign ? `<span class="rule-chip sign">sign: ${level.sign.label}</span>` : '') +
    (sys.tide
      ? `<span class="rule-chip live${nextEbb === 1 ? ' urgent' : ''}">ebb runs ${DIRS[level.tideDir].name} · next ebb in ${nextEbb}</span>`
      : '<span class="rule-chip">? ebb tide · sealed</span>') +
    (sys.anchor
      ? `<span class="rule-chip live">anchors down ${anchorsDown}/${ANCHORS_PER_FLIGHT} · Q beside a buoy</span>`
      : '<span class="rule-chip">? the anchor · sealed</span>') +
    (sys.winch
      ? `<span class="rule-chip live">hauls left ${state.haulsLeft} · E beside a buoy</span>`
      : '<span class="rule-chip">? the winch · sealed</span>');
  $('anchor-btn').classList.toggle('sealed-btn', !sys.anchor);
  $('winch-btn').classList.toggle('sealed-btn', !sys.winch);
  $('anchor-label').textContent = sys.anchor ? 'Anchor' : 'Anchor · VIII';
  $('winch-label').textContent = sys.winch ? 'Winch' : 'Winch · IX';
  updateLegalMarkers();
}

function startChannel(index, announce = true) {
  levelIndex = index;
  level = CHANNELS[index];
  state = createState(level);
  anim = null;
  heading = targetHeading = Math.PI;
  restartArmed = false;
  clearTimeout(endTimer);
  buildBoard();
  screen = 'play';
  $('menu').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('pause-card').classList.add('hidden');
  $('hud').classList.remove('hidden');
  progress.last = index + 1;
  saveProgress();
  updateHud();
  if (announce) {
    readout('Channel ' + level.roman + ' — ' + level.name +
      '. Moor every buoy on its ring within ' + level.budget + ' moves.');
    banner('Channel ' + level.roman + ' · ' + level.name);
  }
}
function showMenu() {
  screen = 'menu';
  clearTimeout(endTimer);
  $('hud').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('pause-card').classList.add('hidden');
  $('menu').classList.remove('hidden');
  buildChannelList();
  updateLegalMarkers();
}
function buildChannelList() {
  const list = $('channel-list');
  list.innerHTML = '';
  CHANNELS.forEach((c, i) => {
    const btn = document.createElement('button');
    btn.className = 'channel-entry';
    const best = progress.best[i + 1];
    btn.innerHTML = `<span class="roman">Channel ${c.roman}</span>` +
      `<span class="cname">${c.name}</span>` +
      `<span class="cmeta">${c.buoys.length} buoys · par ${c.par} · ${c.budget} moves` +
      (c.sign ? ` · sign: ${c.sign.label}` : '') +
      (c.systems && c.systems.tide ? ` · ebb ${DIRS[c.tideDir].name}` : '') +
      (c.systems && c.systems.anchor ? ' · anchor' : '') +
      (c.systems && c.systems.winch ? ' · winch' : '') + '</span>' +
      (best ? `<span class="best-seal">${best}</span>` : '');
    btn.addEventListener('click', () => { ensureAudio(); sfx.tick(); startChannel(i); });
    list.appendChild(btn);
  });
  SEALED.forEach(([roman, name, meta]) => {
    const btn = document.createElement('button');
    btn.className = 'channel-entry sealed';
    btn.disabled = true;
    btn.innerHTML = `<span class="roman">Channel ${roman}</span>` +
      `<span class="cname">${name}</span><span class="cmeta">${meta}</span>`;
    list.appendChild(btn);
  });
  const last = Math.min(progress.last || 1, CHANNELS.length);
  $('play-label').textContent = 'Sail Channel ' + CHANNELS[last - 1].roman +
    ' · ' + CHANNELS[last - 1].name;
}

function describeEvents(events, move) {
  const parts = [];
  for (const e of events) {
    if (e.type === 'sail') parts.push('The tender sails ' + DIRS[e.dir].name + ', wake curling astern.');
    if (e.type === 'push') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`She shoulders the ${kind} ${DIRS[e.dir].name}; its bell clangs.`);
    }
    if (e.type === 'hold') parts.push('She holds station, engine ticking over.');
    if (e.type === 'moored') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The ${kind} settles on its ring — moored.`);
    }
    if (e.type === 'unmoored') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The ${kind} slips off its ring.`);
    }
    if (e.type === 'anchor-drop') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The anchor splashes down beside the ${kind} — she will not drift on the ebb.`);
    }
    if (e.type === 'anchor-up') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The anchor comes up off the ${kind}, chain rattling.`);
    }
    if (e.type === 'winch') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The winch hauls the ${kind} into the tender's water as she backwaters.`);
    }
    if (e.type === 'drift') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      parts.push(`The ebb takes the ${kind} ${DIRS[e.dir].name}.`);
    }
    if (e.type === 'drift-blocked') {
      const kind = BUOY_KINDS[level.buoys[e.buoy].color].label;
      const why = { edge: 'the channel posts', rock: 'bare rock', shoal: 'the shoal',
        buoy: 'another buoy', tender: 'the tender herself' }[e.blocker];
      parts.push(`The ebb tugs the ${kind} ${DIRS[e.dir].name}, but ${why} holds her.`);
    }
  }
  return parts.join(' ');
}

function doMove(move) {
  if (screen !== 'play' || anim) return false;
  ensureAudio();
  const before = state;
  const result = applyMove(level, state, move);
  if (!result.ok) {
    readout('No — ' + result.denial + '.', true);
    sfx.denial();
    shakeTrauma = Math.min(1, shakeTrauma + 0.18);
    return false;
  }
  state = result.state;
  restartArmed = false;
  if (DIRS[move]) {
    targetHeading = Math.atan2(DIRS[move].dx, DIRS[move].dy);
  }
  anim = {
    t: 0, dur: 0.3,
    tenderFrom: cellToWorld(before.tender.x, before.tender.y),
    tenderTo: cellToWorld(state.tender.x, state.tender.y),
    buoyFrom: before.buoys.map((b) => cellToWorld(b.x, b.y)),
    buoyTo: state.buoys.map((b) => cellToWorld(b.x, b.y)),
  };
  const pushed = result.events.some((e) => e.type === 'push');
  if (move === 'hold' || move === 'a') sfx.hold();
  else if (pushed || move === 'f') sfx.push();
  else sfx.sail();
  for (const e of result.events) {
    if (e.type === 'moored') {
      sfx.moored();
      const p = cellToWorld(state.buoys[e.buoy].x, state.buoys[e.buoy].y);
      splash(new THREE.Vector3(p.x, 0.25, p.z), 16, 0xf6d9a3);
      splashRing(p, 0xf6d9a3, 1.15);
      floater('moored', new THREE.Vector3(p.x, 1.3, p.z));
    }
    if (e.type === 'unmoored') sfx.unmoored();
    if (e.type === 'anchor-drop' || e.type === 'anchor-up') {
      const p = cellToWorld(state.buoys[e.buoy].x, state.buoys[e.buoy].y);
      splash(new THREE.Vector3(p.x + 0.42, 0.15, p.z + 0.42), 10);
      floater(e.type === 'anchor-drop' ? 'anchored' : 'anchor up',
        new THREE.Vector3(p.x, 1.15, p.z), '#e8c87a');
    }
    if (e.type === 'winch') {
      const p = cellToWorld(state.buoys[e.buoy].x, state.buoys[e.buoy].y);
      splash(new THREE.Vector3(p.x, 0.15, p.z), 12);
      floater('hauled', new THREE.Vector3(p.x, 1.15, p.z), '#e8c87a');
    }
    if (e.type === 'drift') {
      const p = cellToWorld(e.to.x, e.to.y);
      splash(new THREE.Vector3(p.x, 0.12, p.z), 7);
    }
    if (e.type === 'push') {
      const p = cellToWorld(e.to.x, e.to.y);
      splash(new THREE.Vector3(p.x, 0.15, p.z), 8);
      splashRing(p, 0xf6efdc, 0.8);
    }
    if (e.type === 'drift') {
      const p = cellToWorld(e.to.x, e.to.y);
      splashRing(p, 0xd9ecdf, 0.7);
    }
  }
  readout(describeEvents(result.events, move));
  updateHud();
  updateLegalMarkers();
  if (state.status === 'moored') {
    sfx.win();
    banner('Every mark on its ring');
    const prev = progress.best[levelIndex + 1];
    const order = { S: 3, A: 2, B: 1 };
    if (!prev || order[state.rank] > order[prev]) progress.best[levelIndex + 1] = state.rank;
    saveProgress();
    endTimer = setTimeout(showEnd, 1100);
  } else if (state.status === 'spent') {
    sfx.spent();
    banner('The moves are spent');
    endTimer = setTimeout(showEnd, 1100);
  }
  return true;
}
function showEnd() {
  screen = 'end';
  const won = state.status === 'moored';
  $('end-kicker').textContent = 'Channel ' + level.roman + ' · entered in the harbour log';
  $('end-title').textContent = won ? 'Every mark on its ring' : 'The channel keeps its buoys';
  $('rank-seal').style.display = won ? 'flex' : 'none';
  if (won) $('rank-letter').textContent = state.rank;
  const flags = mooredFlags(level, state);
  $('end-body').textContent = won
    ? `Moorings made in ${state.moves} moves against a par of ${level.par} — rank ${state.rank}. ` +
      (state.rank === 'S' ? 'The harbourmaster could not have charted it cleaner.'
        : state.rank === 'A' ? 'A tidy piece of seamanship.'
        : 'Inside the budget, with the dawn to spare.')
    : `The budget of ${level.budget} moves is spent with ${flags.filter(Boolean).length} of ` +
      `${flags.length} buoys moored. Sail her anew — mind which side you push from.`;
  $('end-next').style.display = won && levelIndex < CHANNELS.length - 1 ? '' : 'none';
  $('endcard').classList.remove('hidden');
  updateLegalMarkers();
}
function restart() {
  if (!restartArmed) {
    restartArmed = true;
    readout('Sail the channel anew? Press Shift+R again to confirm.');
    sfx.tick();
    return;
  }
  startChannel(levelIndex);
}
function togglePause(force) {
  if (screen === 'play' && force !== false) {
    screen = 'pause';
    $('pause-card').classList.remove('hidden');
  } else if (screen === 'pause' && force !== true) {
    screen = 'play';
    $('pause-card').classList.add('hidden');
  }
  updateLegalMarkers();
}
function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  if (audio) audio.master.gain.value = settings.muted ? 0 : settings.volume / 100 * 0.9;
  readout(settings.muted ? 'Sound off. The gulls keep their counsel.' : 'Sound on.');
}

// ---------- input ----------
const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N', ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S', ArrowLeft: 'W', KeyA: 'W',
};
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') { ensureAudio(); toggleMute(); return; }
  if (screen === 'menu') {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault(); ensureAudio();
      startChannel(Math.min(progress.last || 1, CHANNELS.length) - 1);
    }
    return;
  }
  if (e.code === 'Escape') {
    if (screen === 'pause') togglePause(false);
    else showMenu();
    return;
  }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (screen === 'end') {
    if (e.code === 'Enter' && state.status === 'moored' && levelIndex < CHANNELS.length - 1) {
      startChannel(levelIndex + 1);
    } else if (e.code === 'KeyR' && e.shiftKey) restart();
    return;
  }
  if (screen !== 'play') return;
  if (e.code === 'KeyR' && e.shiftKey) { restart(); return; }
  if (e.code === 'Space') { e.preventDefault(); doMove('hold'); return; }
  if (e.code === 'KeyQ') { doMove('a'); return; }
  if (e.code === 'KeyE') { doMove('f'); return; }
  const dir = KEY_DIRS[e.code];
  if (dir) { e.preventDefault(); doMove(dir); }
});

const raycaster = new THREE.Raycaster();
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pointerCell(e) {
  const ndc = new THREE.Vector2(
    (e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(boardPlane, hit)) return null;
  const x = Math.round(hit.x + (level.w - 1) / 2);
  const y = Math.round(hit.z + (level.h - 1) / 2);
  if (x < 0 || y < 0 || x >= level.w || y >= level.h) return null;
  return { x, y };
}
canvas.addEventListener('pointermove', (e) => {
  if (screen !== 'play') { hoverMarker.material.opacity = 0; return; }
  const cell = pointerCell(e);
  if (!cell) { hoverMarker.material.opacity = 0; return; }
  const p = cellToWorld(cell.x, cell.y);
  hoverMarker.position.set(p.x, 0.04, p.z);
  const adjacent = Math.abs(cell.x - state.tender.x) + Math.abs(cell.y - state.tender.y) <= 1;
  hoverMarker.material.opacity = adjacent ? 0.85 : 0.3;
});
canvas.addEventListener('pointerdown', (e) => {
  if (screen !== 'play') return;
  const cell = pointerCell(e);
  if (!cell) return;
  const dx = cell.x - state.tender.x, dy = cell.y - state.tender.y;
  if (dx === 0 && dy === 0) { doMove('hold'); return; }
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    readout('She sails one cell at a time — pick a neighbouring cell.', true);
    return;
  }
  doMove(dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N');
});

// Buttons + settings.
$('play-btn').addEventListener('click', () => {
  ensureAudio(); sfx.tick();
  startChannel(Math.min(progress.last || 1, CHANNELS.length) - 1);
});
$('hold-btn').addEventListener('click', () => doMove('hold'));
$('anchor-btn').addEventListener('click', () => doMove('a'));
$('winch-btn').addEventListener('click', () => doMove('f'));
$('restart-btn').addEventListener('click', () => { ensureAudio(); restart(); });
$('pause-btn').addEventListener('click', () => togglePause(true));
$('resume-btn').addEventListener('click', () => togglePause(false));
$('pause-menu-btn').addEventListener('click', showMenu);
$('menu-btn').addEventListener('click', showMenu);
$('mute-btn').addEventListener('click', () => { ensureAudio(); toggleMute(); });
$('end-next').addEventListener('click', () => startChannel(levelIndex + 1));
$('end-replay').addEventListener('click', () => startChannel(levelIndex));
$('end-menu').addEventListener('click', showMenu);
document.querySelectorAll('.chart-btn, .channel-entry').forEach((btn) => {
  btn.addEventListener('mouseenter', () => { if (audio) sfx.tick(); });
});
$('set-shake').value = settings.shake;
$('set-flash').checked = settings.flash;
$('set-volume').value = settings.volume;
$('set-shake').addEventListener('input', (e) => { settings.shake = +e.target.value; saveSettings(); });
$('set-flash').addEventListener('change', (e) => { settings.flash = e.target.checked; saveSettings(); });
$('set-volume').addEventListener('input', (e) => {
  settings.volume = +e.target.value; saveSettings();
  ensureAudio();
  if (audio && !settings.muted) audio.master.gain.value = settings.volume / 100 * 0.9;
});
addEventListener('resize', frameCamera);
document.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
document.addEventListener('webglcontextrestored', () => { buildBoard(); });

// ---------- main loop ----------
let lastT = performance.now();
let elapsed = 0;
let gullTimer = 6;
let menuShift = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  elapsed += dt;
  const t = elapsed;
  // Water shimmer + mist drift.
  waterTex.offset.set((t * 0.004) % 1, (t * 0.0025) % 1);
  mists.forEach((mist, i) => {
    mist.position.x += Math.sin(t * 0.05 + i) * dt * 0.35;
  });
  gulls.forEach((gull) => {
    const u = gull.userData;
    const a = t * u.sp + u.ph;
    gull.position.set(Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.ph) * 0.35,
      Math.sin(a) * u.r - 3);
    gull.rotation.y = -a;
    const flap = Math.sin(t * 6 + u.ph * 3) * 0.55;
    u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
  });
  if (window.__distantBoats) window.__distantBoats.forEach((b, i) => {
    b.position.y = Math.sin(t * 0.9 + i * 1.9) * 0.06;
    b.rotation.z = Math.sin(t * 0.7 + i) * 0.02;
  });
  gullTimer -= dt;
  if (gullTimer < 0) { gullTimer = 9 + Math.random() * 8; if (audio && !settings.muted) sfx.gull(); }
  // Move animation with ease-out and a gentle bow lift.
  if (anim) {
    anim.t += dt / anim.dur;
    const k = Math.min(1, anim.t);
    const ease = 1 - Math.pow(1 - k, 3);
    const tp = anim.tenderFrom.clone().lerp(anim.tenderTo, ease);
    tenderMesh.position.set(tp.x, Math.sin(k * Math.PI) * 0.05, tp.z);
    buoyMeshes.forEach((m, i) => {
      const p = anim.buoyFrom[i].clone().lerp(anim.buoyTo[i], ease);
      m.position.set(p.x, Math.sin(k * Math.PI) * 0.06, p.z);
    });
    if (k >= 1) { anim = null; syncMeshes(true); updateLegalMarkers(); }
  }
  // Bobbing at rest.
  if (tenderMesh && !anim) {
    tenderMesh.position.y = Math.sin(t * 1.4) * 0.025;
    tenderMesh.rotation.z = Math.sin(t * 1.1) * 0.02;
    tenderMesh.rotation.x = Math.sin(t * 0.9 + 1) * 0.015;
  }
  buoyMeshes.forEach((m, i) => {
    if (!anim) m.position.y = Math.sin(t * 1.6 + i * 2.1) * 0.035;
    m.rotation.z = Math.sin(t * 1.3 + i * 1.7) * 0.05;
    m.rotation.x = Math.cos(t * 1.1 + i) * 0.04;
  });
  // Heading turn (shortest arc).
  let dh = targetHeading - heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  heading += dh * Math.min(1, dt * 9);
  if (tenderMesh) tenderMesh.rotation.y = heading;
  if (tenderMesh) tenderMesh.userData.pennant.rotation.y = Math.sin(t * 3.2) * 0.35;
  // Mooring rings breathe; moored rings burn brighter.
  const flags = mooredFlags(level, state);
  mooringMeshes.forEach((m, i) => {
    const pulse = settings.flash ? 0.3 : 0.3 + Math.sin(t * 2.4 + i) * 0.14;
    m.userData.ringMat.emissiveIntensity = flags[i] ? 0.85 : pulse;
    m.userData.ghost.position.y = 0.62 + Math.sin(t * 1.8 + i * 2) * 0.05;
    m.userData.ghost.rotation.y = t * 0.7 + i;
    m.userData.ghost.visible = !flags[i];
    if (m.userData.tether) m.userData.tether.visible = !flags[i];
  });
  // Ebb ribbons stream down-tide — on IV a sign, on VII+ the rule.
  ebbChevrons.forEach((chev) => {
    const phase = settings.flash ? 0 : ((t * 0.3 + chev.userData.row * 0.35) % 1) - 0.5;
    chev.position.x = chev.userData.baseX + chev.userData.dx * phase;
    chev.position.z = chev.userData.baseZ + chev.userData.dz * phase;
  });
  // Cell outlines track their owners; a buoy alongside the
  // tender (Q/E range) burns brighter.
  if (tenderCellMarker && tenderMesh) {
    tenderCellMarker.position.set(tenderMesh.position.x, 0.032, tenderMesh.position.z);
  }
  buoyCellMarkers.forEach((marker, i) => {
    if (!buoyMeshes[i]) return;
    marker.position.set(buoyMeshes[i].position.x, 0.032, buoyMeshes[i].position.z);
    const adjacent = Math.abs(state.buoys[i].x - state.tender.x) +
      Math.abs(state.buoys[i].y - state.tender.y) === 1;
    marker.material.opacity = adjacent ? 0.95 : 0.4;
    const s = adjacent && !settings.flash ? 1 + Math.sin(t * 4) * 0.04 : 1;
    marker.scale.set(s, s, 1);
  });
  // Anchor markers ride beside their buoy while anchored.
  anchorMarkers.forEach((marker, i) => {
    const on = !!(state.anchored && state.anchored[i]);
    marker.visible = on;
    if (on && buoyMeshes[i]) {
      marker.position.set(buoyMeshes[i].position.x + 0.46,
        buoyMeshes[i].position.y + 0.05, buoyMeshes[i].position.z + 0.46);
      marker.userData.glyph.rotation.y = Math.sin(t * 1.4) * 0.35;
    }
  });
  legalMarkers.forEach((marker, i) => {
    if (marker.visible) {
      const s = settings.flash ? 1 : 1 + Math.sin(t * 3.4 + i) * 0.1;
      marker.scale.set(s, 1, s);
    }
  });
  // Expanding splash rings (anticipation -> impact -> aftermath).
  for (let i = splashRings.length - 1; i >= 0; i--) {
    const ring = splashRings[i];
    ring.userData.life += dt;
    const k = ring.userData.life / 0.85;
    if (k >= 1) { scene.remove(ring); ring.material.dispose(); ring.geometry.dispose(); splashRings.splice(i, 1); continue; }
    const s = 0.5 + k * ring.userData.maxR * 1.6;
    ring.scale.set(s, s, 1);
    ring.material.opacity = 0.75 * (1 - k);
  }
  // Funnel smoke drifting downwind.
  smokeTimer -= dt;
  if (smokeTimer < 0 && tenderMesh && !settings.flash) {
    smokeTimer = 0.42;
    const puff = glowSprite('rgba(226,228,226,0.7)', 0.26, 0.24);
    const fp = tenderMesh.userData.funnelPos.clone()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), heading)
      .add(tenderMesh.position);
    puff.position.copy(fp);
    puff.userData = { life: 0 };
    scene.add(puff); smokePuffs.push(puff);
  }
  for (let i = smokePuffs.length - 1; i >= 0; i--) {
    const puff = smokePuffs[i];
    puff.userData.life += dt;
    const k = puff.userData.life / 2.4;
    if (k >= 1) { scene.remove(puff); puff.material.map.dispose(); puff.material.dispose(); smokePuffs.splice(i, 1); continue; }
    puff.position.y += dt * 0.42;
    puff.position.x -= dt * 0.3;
    const s = 0.34 + k * 0.95;
    puff.scale.set(s, s * 0.8, 1);
    puff.material.opacity = 0.24 * (1 - k);
  }
  // Wake foam astern while she moves.
  if (anim && tenderMesh && Math.random() > 0.45) {
    const stern = new THREE.Vector3(0, 0.05, -0.55)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), heading)
      .add(tenderMesh.position);
    splash(stern, 1, 0xf6efdc, 0.22, 0.32);
  }
  // Particles.
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.userData.life += dt;
    p.userData.vy -= 3.4 * dt;
    p.position.x += p.userData.vx * dt;
    p.position.y += p.userData.vy * dt;
    p.position.z += p.userData.vz * dt;
    p.material.opacity = Math.max(0, 0.9 - p.userData.life * 1.1);
    if (p.userData.life > 0.85 || p.position.y < 0) {
      scene.remove(p); p.material.dispose(); particles.splice(i, 1);
    }
  }
  // Camera: gentle sway in menu, settled in play, trauma shake.
  shakeTrauma = Math.max(0, shakeTrauma - dt * 1.6);
  const sway = (settings.shake / 100) * (screen === 'menu' ? 1 : 0.25);
  const shakeAmp = shakeTrauma * shakeTrauma * 0.35 * (settings.shake / 100);
  camera.position.set(
    camBase.x + Math.sin(t * 0.16) * 0.85 * sway + (Math.random() - 0.5) * shakeAmp,
    camBase.y + Math.sin(t * 0.11 + 2) * 0.3 * sway + (Math.random() - 0.5) * shakeAmp,
    camBase.z + Math.cos(t * 0.13) * 0.5 * sway);
  const shiftTarget = innerWidth <= innerHeight ? 0
    : screen === 'menu' ? 1.9 : screen === 'end' ? -0.6 : -1.05;
  menuShift += (shiftTarget - menuShift) * Math.min(1, dt * 3);
  camera.lookAt(camTarget.x + menuShift, camTarget.y, camTarget.z);
  renderer.render(scene, camera);
}

// ---------- boot ----------
buildBoard();
buildChannelList();
const levelParam = parseInt(params.get('level') || '', 10);
if (levelParam >= 1 && levelParam <= CHANNELS.length) {
  startChannel(levelParam - 1, false);
  readout('Channel ' + level.roman + ' — ' + level.name + '.');
} else if (UNLOCK_ALL) {
  startChannel(0, false);
}
requestAnimationFrame(animate);

// Test hook (not in player-facing UI).
window.__tender = {
  version: VERSION,
  channels: CHANNELS.map((c) => ({ roman: c.roman, name: c.name, par: c.par, budget: c.budget, sign: c.sign ? c.sign.kind : null, systems: c.systems || {}, tideDir: c.tideDir || null })),
  state: () => ({
    screen, levelIndex, roman: level.roman,
    tender: { ...state.tender },
    buoys: state.buoys.map((b) => ({ ...b })),
    moored: mooredFlags(level, state),
    moves: state.moves, status: state.status, rank: state.rank,
    sign: level.sign ? level.sign.kind : null,
    anchored: (state.anchored || []).slice(),
    haulsLeft: state.haulsLeft,
    systems: level.systems || {},
    tideDir: level.tideDir || null,
    nextEbb: level.systems && level.systems.tide
      ? TIDE_EVERY - (state.moves % TIDE_EVERY) : null,
    animating: !!anim,
  }),
  start: (n) => startChannel(n - 1),
  move: (dir) => doMove(dir),
  menu: () => showMenu(),
};
