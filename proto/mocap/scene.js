// Sideline V2 art test: real motion capture (CMU Graphics Lab, basketball subjects 06, 102, 124) driving stylized 3D athletes.
// World units are feet: x across the floor, z out from the baseline, y up. The rim is at (0, 10, 5.25).
import * as THREE from './lib/three.module.min.js';
import { BVHLoader } from './lib/BVHLoader.js';

const Q = new URLSearchParams(location.search);
const W = innerWidth, H = innerHeight, SIDE = W > H;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(W, H);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070b18); scene.fog = new THREE.Fog(0x070b18, 70, 140);
const camera = new THREE.PerspectiveCamera(SIDE ? 34 : 46, W / H, 0.5, 400);
const RIM = new THREE.Vector3(0, 10, 5.25);

// ---------- light: a bright arena bowl over the floor, dark stands ----------
scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x3a2a1c, 0.55));
const key = new THREE.DirectionalLight(0xfff1dc, 2.1); key.position.set(-18, 60, 30); key.target.position.set(6, 0, 14);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 10, far: 140 }); key.shadow.bias = -0.0004; key.shadow.radius = 3;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x9fb6ff, 0.7); rim.position.set(30, 25, -30); scene.add(rim);
[[-20, 40, 10], [20, 40, 10], [-20, 40, 40], [20, 40, 40]].forEach(p => { const s = new THREE.PointLight(0xfff0d8, 120, 70, 1.6); s.position.set(...p); scene.add(s); });

// ---------- the floor: hardwood planks, painted key, lines, all on one canvas ----------
function courtTexture() {
  const PX = 40, cw = 60 * PX, ch = 56 * PX, c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d');
  const X = x => (x + 30) * PX, Z = z => (z + 6) * PX;
  g.fillStyle = '#0c1226'; g.fillRect(0, 0, cw, ch);
  // planks: 2.25 in wide boards running baseline to baseline, each with its own tone and grain
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = -25; x < 25; x += 0.1875) { let z = -0.5 - rnd() * 6; while (z < 50) { const L = 4 + rnd() * 8, t = 0.9 + rnd() * 0.16; g.fillStyle = `rgb(${Math.round(205 * t)},${Math.round(142 * t)},${Math.round(80 * t)})`; g.fillRect(X(x), Z(Math.max(0, z)), 0.1875 * PX - 1, (Math.min(50, z + L) - Math.max(0, z)) * PX); z += L; } }
  g.globalAlpha = 0.07; for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() < 0.5 ? '#000' : '#fff'; g.fillRect(X(-25 + rnd() * 50), Z(rnd() * 50), 1 + rnd() * 2, 6 + rnd() * 40); } g.globalAlpha = 1;
  // paint
  g.fillStyle = 'rgba(29,58,134,0.93)'; g.fillRect(X(-8), Z(0), 16 * PX, 19 * PX);
  g.fillStyle = 'rgba(29,58,134,0.85)'; g.beginPath(); g.arc(X(0), Z(47), 6 * PX, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fffdf8'; g.lineWidth = PX * 0.17; g.lineJoin = 'round';
  const a = Math.acos(22 / 23.75);
  g.strokeRect(X(-25), Z(0), 50 * PX, 47 * PX);
  g.beginPath(); g.moveTo(X(-22), Z(0)); g.lineTo(X(-22), Z(5.25 + 23.75 * Math.sin(a))); g.arc(X(0), Z(5.25), 23.75 * PX, Math.PI - a, a, true); g.lineTo(X(22), Z(0)); g.stroke();
  g.strokeRect(X(-8), Z(0), 16 * PX, 19 * PX); g.beginPath(); g.arc(X(0), Z(19), 6 * PX, 0, Math.PI); g.stroke();
  g.beginPath(); g.arc(X(0), Z(5.25), 4 * PX, 0, Math.PI); g.stroke(); g.beginPath(); g.arc(X(0), Z(47), 6 * PX, 0, Math.PI * 2); g.stroke();
  [7, 8, 11, 14].forEach(d => { g.beginPath(); g.moveTo(X(-8), Z(d)); g.lineTo(X(-8.9), Z(d)); g.moveTo(X(8), Z(d)); g.lineTo(X(8.9), Z(d)); g.stroke(); });
  g.font = `900 ${PX * 5}px Archivo, Arial`; g.textAlign = 'center'; g.fillStyle = 'rgba(29,58,134,0.55)'; g.save(); g.translate(X(0), Z(33)); g.fillText('SIDELINE', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 56), new THREE.MeshStandardMaterial({ map: courtTexture(), roughness: 0.42, metalness: 0.05 }));
floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 22); floor.receiveShadow = true; scene.add(floor);
const apron = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x0c1226, roughness: 0.9 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; scene.add(apron);

// ---------- the basket ----------
const metal = new THREE.MeshStandardMaterial({ color: 0x2a3047, roughness: 0.5, metalness: 0.6 });
const stan = new THREE.Mesh(new THREE.BoxGeometry(1.2, 11.5, 1.2), metal); stan.position.set(0, 5.75, -5); stan.castShadow = true; scene.add(stan);
const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 8.6), metal); arm.position.set(0, 11.2, -0.8); scene.add(arm);
const board = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 0.12), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, roughness: 0.05, transmission: 0.3 })); board.position.set(0, 10.75 + 0.9, 4); scene.add(board);
const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 3.5, 0.12)), new THREE.LineBasicMaterial({ color: 0xffffff })); edge.position.copy(board.position); scene.add(edge);
const sq = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(2, 1.5)), new THREE.LineBasicMaterial({ color: 0xffffff })); sq.position.set(0, 10.85, 4.07); scene.add(sq);
const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 10, 40), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4, metalness: 0.3 })); hoop.rotation.x = Math.PI / 2; hoop.position.copy(RIM); hoop.castShadow = true; scene.add(hoop);
// net: strings from the rim to a smaller ring, re-built every frame so it can snap when the ball goes through
const netMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), netGeo = new THREE.BufferGeometry(), NS = 16;
netGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 2 * 3 * 3), 3)); const net = new THREE.LineSegments(netGeo, netMat); scene.add(net);
function setNet(k) { // k: 0 at rest, up to 1 as the ball passes
  const p = netGeo.attributes.position.array; let o = 0; const top = 0.75, mid = 0.56 - 0.12 * k, bot = 0.42 - 0.1 * k, h1 = 0.7 + 0.25 * k, h2 = 1.45 + 0.35 * k;
  for (let i = 0; i < NS; i++) { const a = i / NS * Math.PI * 2, b = a + Math.PI / NS, c2 = a + 2 * Math.PI / NS;
    const P = (ang, r, dy) => [RIM.x + Math.cos(ang) * r, RIM.y - dy, RIM.z + Math.sin(ang) * r];
    [[P(a, top, 0), P(b, mid, h1)], [P(c2, top, 0), P(b, mid, h1)], [P(b, mid, h1), P(a + 0.1, bot, h2)]].forEach(([u, v]) => { p.set(u, o); p.set(v, o + 3); o += 6; }); }
  netGeo.attributes.position.needsUpdate = true;
}
setNet(0);

// ---------- the stands: tiers of fans under dimmer light ----------
(function crowd() {
  const head = new THREE.SphereGeometry(0.42, 10, 8), body = new THREE.CapsuleGeometry(0.55, 0.9, 4, 8), shirts = [0x2a2f45, 0x3a3f58, 0x1c2033, 0xff7a1a, 0xe8e2d6, 0x3e5bb5, 0x5a4a3c, 0x7b2d2d, 0xf2f0ea];
  const spots = []; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < 12; r++) for (let x = -36; x <= 36; x += 1.7) spots.push([x + (r % 2) * 0.8, 0.9 + r * 1.25, -9 - r * 2.1]);
  for (const s of [-1, 1]) for (let r = 0; r < 10; r++) for (let z = -6; z <= 52; z += 1.7) spots.push([s * (32 + r * 2.1), 0.9 + r * 1.25, z + (r % 2) * 0.8]);
  const hb = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0x4a3328, roughness: 0.8 }), spots.length), bb = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.85 }), spots.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  spots.forEach((p, i) => { m.makeTranslation(p[0], p[1] + 1.55, p[2]); hb.setMatrixAt(i, m); m.makeTranslation(p[0], p[1] + 0.45, p[2]); bb.setMatrixAt(i, m); bb.setColorAt(i, col.setHex(shirts[Math.floor(rnd() * shirts.length)])); });
  scene.add(hb, bb);
  const steps = new THREE.MeshStandardMaterial({ color: 0x0b1024, roughness: 0.95 });
  for (let r = 0; r < 12; r++) { const st = new THREE.Mesh(new THREE.BoxGeometry(80, 1.25, 2.1), steps); st.position.set(0, 0.3 + r * 1.25 - 0.6, -9 - r * 2.1); scene.add(st); }
  for (const s of [-1, 1]) for (let r = 0; r < 10; r++) { const st = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, 62), steps); st.position.set(s * (32 + r * 2.1), 0.3 + r * 1.25 - 0.6, 23); scene.add(st); }
  // an LED ribbon along the front row
  const led = new THREE.Mesh(new THREE.BoxGeometry(60, 1.1, 0.2), new THREE.MeshBasicMaterial({ color: 0xff7a1a })); led.position.set(0, 0.55, -7.6); scene.add(led);
})();

// ---------- athletes built on the captured skeletons ----------
const loader = new BVHLoader(); const load = n => new Promise((res, rej) => loader.load('bvh/' + n + '.bvh', res, undefined, rej));
const SKIN = 0x8d5f43, HAIR = 0x16100c;
function numTex(n, fg, bg, edge) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.font = '900 190px Archivo, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = edge; g.strokeText(n, 128, 140); g.fillStyle = fg; g.fillText(n, 128, 140); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function lathe(profile, seg = 18) { return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
function build(res, o) {
  const bones = {}; res.skeleton.bones.forEach(b => bones[b.name] = b);
  const root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); rig.add(res.skeleton.bones[0]); rig.updateMatrixWorld(true);
  // scale: the captured actor's standing height becomes the player's listed height
  const wp = n => bones[n].getWorldPosition(new THREE.Vector3());
  const tall = wp('Head').y - Math.min(wp('LeftFoot').y, wp('RightFoot').y) + 1.9; const s = o.ht / tall; rig.scale.setScalar(s); rig.updateMatrixWorld(true);
  const u = 1; // parts are built in world feet on the unscaled root, then attached to the bones
  const M = { skin: new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.55 }), jer: new THREE.MeshStandardMaterial({ color: o.jersey, roughness: 0.72 }), trim: new THREE.MeshStandardMaterial({ color: o.trim, roughness: 0.6 }), shoe: new THREE.MeshStandardMaterial({ color: o.shoe, roughness: 0.45 }), sole: new THREE.MeshStandardMaterial({ color: o.trim, roughness: 0.5 }), sock: new THREE.MeshStandardMaterial({ color: o.sock, roughness: 0.8 }), hair: new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.9 }) };
  const up = new THREE.Vector3(0, 1, 0);
  function along(a, b, geo, mat, from = 0) { // a mesh from bone a toward the joint b, attached to a
    const A = wp(a), B = wp(b), d = B.clone().sub(A), L = d.length(); const m = new THREE.Mesh(geo(L), mat); m.castShadow = true;
    const holder = new THREE.Group(); holder.position.copy(A); holder.quaternion.setFromUnitVectors(up, d.normalize()); holder.add(m); m.position.y = from * L; root.add(holder); bones[a].attach(holder); return m;
  }
  const bw = o.build;
  for (const S of ['Left', 'Right']) {
    along(S + 'UpLeg', S + 'Leg', L => lathe([[0.3 * u * bw, 0], [0.34 * u * bw, L * 0.25], [0.3 * u * bw, L * 0.7], [0.22 * u, L]]), M.skin);
    along(S + 'Leg', S + 'Foot', L => lathe([[0.21 * u, 0], [0.25 * u * bw, L * 0.28], [0.2 * u, L * 0.6], [0.13 * u, L]]), M.skin);
    along(S + 'Leg', S + 'Foot', L => lathe([[0.17 * u, L * 0.62], [0.165 * u, L * 0.82], [0.15 * u, L * 1.0]]), M.sock);
    // shorts legs: loose, past mid-thigh
    along(S + 'UpLeg', S + 'Leg', L => lathe([[0.4 * u * bw, -0.05 * L], [0.41 * u * bw, L * 0.4], [0.37 * u * bw, L * 0.72], [0.0, L * 0.72]], 16), M.jer);
    along(S + 'UpLeg', S + 'Leg', L => lathe([[0.415 * u * bw, L * 0.64], [0.38 * u * bw, L * 0.72]], 16), M.trim);
    // shoe: a rounded block from the ankle to past the toes
    const A = wp(S + 'Foot'), T = wp(S + 'ToeBase'); const fl = T.clone().sub(A); fl.y = 0; const flen = fl.length() + 0.55 * u;
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.19 * u, Math.max(0.1, flen - 0.38 * u), 4, 10), M.shoe); shoe.castShadow = true; shoe.scale.set(1.05, 1, 0.75);
    const sh = new THREE.Group(); sh.position.copy(A).add(new THREE.Vector3(0, -0.2 * u, 0)); sh.lookAt(sh.position.clone().add(fl)); shoe.rotation.x = Math.PI / 2; shoe.position.z = flen * 0.32; sh.add(shoe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.4 * u, 0.06 * u, flen), M.sole); sole.position.set(0, -0.12 * u, flen * 0.32); sh.add(sole); root.add(sh); bones[S + 'Foot'].attach(sh);
    // arms: deltoid, upper arm with a bicep, forearm, hand
    along(S + 'Arm', S + 'ForeArm', L => lathe([[0.25 * u * bw, 0], [0.24 * u * bw, L * 0.35], [0.2 * u * bw, L * 0.6], [0.16 * u, L]]), M.skin);
    along(S + 'ForeArm', S + 'Hand', L => lathe([[0.16 * u, 0], [0.18 * u * bw, L * 0.25], [0.13 * u, L * 0.85], [0.115 * u, L]]), M.skin);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17 * u, 12, 10), M.skin); hand.scale.set(1, 1.25, 0.65); hand.castShadow = true; const hp = new THREE.Group(); hp.position.copy(wp(S + 'Hand')); hp.add(hand); root.add(hp); bones[S + 'Hand'].attach(hp);
    const delt = new THREE.Mesh(new THREE.SphereGeometry(0.3 * u * bw, 14, 12), M.skin); delt.castShadow = true; const dp = new THREE.Group(); dp.position.copy(wp(S + 'Arm')); dp.add(delt); root.add(dp); bones[S + 'Arm'].attach(dp);
  }
  // trunk: jersey from the waist to the shoulders, wider than deep, with arm holes trimmed
  const hipP = wp('Hips'), neckP = wp('Neck'), trunk = neckP.clone().sub(hipP), TL = trunk.length(), shoulderW = wp('LeftArm').distanceTo(wp('RightArm'));
  const jersey = new THREE.Mesh(lathe([[0.5 * u * bw, -0.25 * TL], [0.52 * u * bw, 0.1 * TL], [0.48 * u * bw, 0.45 * TL], [shoulderW * 0.42, 0.78 * TL], [shoulderW * 0.36, 0.93 * TL], [0.2 * u, 1.0 * TL]], 24), M.jer);
  jersey.scale.set(1, 1, 0.62); jersey.castShadow = true;
  const jh = new THREE.Group(); jh.position.copy(hipP); jh.quaternion.setFromUnitVectors(up, trunk.clone().normalize()); jh.add(jersey); root.add(jh); bones['Spine'].attach(jh);
  const shorts = new THREE.Mesh(lathe([[0.55 * u * bw, -0.35 * TL], [0.56 * u * bw, -0.05 * TL], [0.5 * u * bw, 0.08 * TL]], 20), M.jer); shorts.scale.set(1, 1, 0.72); shorts.castShadow = true;
  const band = new THREE.Mesh(lathe([[0.535 * u * bw, 0.02 * TL], [0.52 * u * bw, 0.08 * TL]], 20), M.trim); band.scale.set(1, 1, 0.72);
  const sh2 = new THREE.Group(); sh2.position.copy(hipP); sh2.add(shorts, band); root.add(sh2); bones['Hips'].attach(sh2);
  // numbers: back and front
  const tex = numTex(o.num, o.numFg, o.numBg, o.numEdge);
  for (const side of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.72 * u, 0.72 * u), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7 })); const ph = new THREE.Group(); ph.position.copy(hipP).add(trunk.clone().multiplyScalar(side < 0 ? 0.6 : 0.62)).add(new THREE.Vector3(0, 0, side * 0.33 * u * bw)); if (side < 0) ph.rotation.y = Math.PI; if (side > 0) ph.scale.setScalar(0.62); ph.add(pl); root.add(ph); bones['Spine1'].attach(ph); }
  // neck, head, ears, hair
  along('Neck', 'Head', L => lathe([[0.2 * u, 0], [0.19 * u, L]]), M.skin);
  const headP = wp('Head'), hg = new THREE.Group(); hg.position.copy(headP); root.add(hg); bones['Head'].attach(hg);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.4 * u, 24, 18), M.skin); skull.scale.set(0.92, 1.12, 1.0); skull.position.y = 0.32 * u; skull.castShadow = true; hg.add(skull);
  for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09 * u, 8, 8), M.skin); ear.position.set(sx * 0.37 * u, 0.32 * u, -0.02 * u); ear.scale.set(0.6, 1, 0.8); hg.add(ear); }
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.42 * u, 24, 14, 0, Math.PI * 2, 0, Math.PI * (o.hair === 'high' ? 0.5 : 0.42)), M.hair); hair.scale.set(0.95, o.hair === 'high' ? 1.35 : 1.08, 1.04); hair.position.set(0, 0.36 * u, -0.05 * u); hair.rotation.x = -0.35; hg.add(hair);
  if (o.band) { const hb = new THREE.Mesh(new THREE.TorusGeometry(0.39 * u, 0.05 * u, 8, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })); hb.rotation.x = Math.PI / 2 - 0.2; hb.position.y = 0.48 * u; hb.scale.set(0.95, 1.05, 1); hg.add(hb); }
  // a soft contact shadow under the feet, on top of the real cast shadow
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; scene.add(blob);
  scene.add(root);
  const mixer = new THREE.AnimationMixer(res.skeleton.bones[0]); mixer.clipAction(res.clip).play();
  return { root, rig, bones, mixer, clip: res.clip, s, blob, o };
}

// world placement: at clip time cAnchor, put the hips over (x, z) and turn the body to face `face` (radians, 0 = +x, toward +z positive)
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
function place(a, cAnchor, x, z, face) {
  a.root.position.set(0, 0, 0); a.root.rotation.set(0, 0, 0); a.mixer.setTime(cAnchor); a.root.updateMatrixWorld(true);
  const L = a.bones.LeftUpLeg.getWorldPosition(v1).clone(), R = a.bones.RightUpLeg.getWorldPosition(v2).clone(), right = R.sub(L); right.y = 0; right.normalize();
  const fwd = new THREE.Vector3(-right.z, 0, right.x); // body forward from the hips
  const cur = Math.atan2(fwd.z, fwd.x), yaw = cur - face; a.root.rotation.y = yaw; a.root.updateMatrixWorld(true);
  const h = a.bones.Hips.getWorldPosition(new THREE.Vector3()); a.root.position.set(x - h.x, 0, z - h.z);
  // drop the feet to the floor: the lowest foot at the anchor frame touches y = 0
  a.root.updateMatrixWorld(true); const f = Math.min(a.bones.LeftToeBase.getWorldPosition(v1).y, a.bones.RightToeBase.getWorldPosition(v2).y, a.bones.LeftFoot.getWorldPosition(v1).y - 0.12, a.bones.RightFoot.getWorldPosition(v2).y - 0.12);
  a.root.position.y = -f + 0.05;
}
// rotate a bone so the direction to its child joint points along `dir` in the world, blended by w
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qP = new THREE.Quaternion();
function aim(bone, child, dir, w) {
  if (w <= 0) return; bone.updateMatrixWorld(true); const a = bone.getWorldPosition(new THREE.Vector3()), b = child.getWorldPosition(new THREE.Vector3()), cur = b.sub(a).normalize();
  qA.setFromUnitVectors(cur, dir.clone().normalize()); bone.getWorldQuaternion(qB); const target = qA.multiply(qB); bone.parent.getWorldQuaternion(qP); const local = qP.invert().multiply(target); bone.quaternion.slerp(local, w); bone.updateMatrixWorld(true);
}
function straighten(a, k) { // tilt the lower back toward vertical by k
  const lb = a.bones.LowerBack, top = a.bones.Neck; lb.updateMatrixWorld(true); const cur = top.getWorldPosition(new THREE.Vector3()).sub(lb.getWorldPosition(new THREE.Vector3())).normalize();
  aim(lb, top, cur.clone().lerp(new THREE.Vector3(0, 1, 0), k), 1);
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- the moment ----------
const TEAM_W = { jersey: 0xf3efe6, trim: 0xff7a1a, shoe: 0xf6f6f6, sock: 0xffffff, numFg: '#1c2758', numBg: '', numEdge: '#ff7a1a' };
const TEAM_N = { jersey: 0x1b2552, trim: 0x7f9cf0, shoe: 0x111318, sock: 0x111318, numFg: '#f3efe6', numBg: '', numEdge: '#7f9cf0' };
const CLIPS = await Promise.all(['124_05', '06_15', '102_23', '102_27', '102_28', '102_29', '06_03'].map(load)).catch(e => { document.title = 'error ' + e; throw e; });
const [cShot, cPass, cClose, cSlide, cSlide2, cPivot, cDrib] = CLIPS;
const shooter = build(cShot, { ...TEAM_W, ht: 6.7, build: 1.0, num: '3', hair: 'short' });
const passer = build(cPass, { ...TEAM_W, ht: 6.2, build: 0.95, num: '1', hair: 'high' });
const closer = build(cClose, { ...TEAM_N, ht: 6.55, build: 1.0, num: '2', hair: 'short', band: true });
const big = build(cSlide, { ...TEAM_N, ht: 6.95, build: 1.12, num: '5', hair: 'short' });
const pdef = build(cSlide2, { ...TEAM_N, ht: 6.3, build: 0.98, num: '1', hair: 'high' });
const wing = build(cPivot, { ...TEAM_W, ht: 6.6, build: 1.0, num: '2', hair: 'short', band: true });
const ACTORS = [shooter, passer, closer, big, pdef, wing];

// timeline (world seconds). Catch at TC; release follows the captured shot, played 1.25x so catch-to-release is about 0.65 s
const TP = 1.25, TC = TP + 0.5, SHOT_RATE = 1.25, SC0 = 2.62, SREL = 3.45, TR = TC + (SREL - SC0) / SHOT_RATE;
const SH_POS = [22.2, 6.8], faceRim = (x, z) => Math.atan2(RIM.z - z, RIM.x - x);
const map = (a, T) => Math.min(a.c1, Math.max(a.c0, a.cs + (T - a.ts) * a.rate));
shooter.c0 = 2.42; shooter.c1 = 4.05; shooter.cs = SC0; shooter.ts = TC; shooter.rate = SHOT_RATE; place(shooter, 3.0, SH_POS[0], SH_POS[1], faceRim(...SH_POS));
passer.c0 = 0.25; passer.c1 = 2.08; passer.cs = 1.98; passer.ts = TP; passer.rate = 1; place(passer, 1.98, 7.5, 12.5, Math.atan2(SH_POS[1] - 12.5, SH_POS[0] - 7.5) - 0.25);
// closeout: the captured run-and-stop, arriving one arm's length in front of the shooter as he rises
const toR = new THREE.Vector2(RIM.x - SH_POS[0], RIM.z - SH_POS[1]).normalize(), CL = [SH_POS[0] + toR.x * 3.4, SH_POS[1] + toR.y * 3.4];
closer.c0 = 0.35; closer.c1 = 2.95; closer.cs = 2.25; closer.ts = TR - 0.05; closer.rate = 1.3; place(closer, 2.25, CL[0], CL[1], Math.atan2(SH_POS[1] - CL[1], SH_POS[0] - CL[0]));
big.c0 = 0; big.c1 = 1.4; big.cs = 0.2; big.ts = 0; big.rate = 0.55; place(big, 0.6, 3.5, 9.5, Math.atan2(12.5 - 9.5, 7.5 - 3.5));
pdef.c0 = 0; pdef.c1 = 1.4; pdef.cs = 0.3; pdef.ts = 0; pdef.rate = 0.75; place(pdef, 0.7, 8.6, 15.5, Math.atan2(12.5 - 15.5, 7.5 - 8.6));
wing.c0 = 0.5; wing.c1 = 6.5; wing.cs = 0.5; wing.ts = 0; wing.rate = 0.7; place(wing, 2.0, -17, 19, Math.atan2(12 - 19, 7 - -17));

// ---------- the ball ----------
const ballTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#e8711f'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#2a1407'; g.lineWidth = 4; [64, 128, 192].forEach(x => { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }); g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.39, 28, 20), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.6 })); ball.castShadow = true; scene.add(ball);
const hand = (a, s) => a.bones[s + 'Hand'].getWorldPosition(new THREE.Vector3());
// dribble: the ball meets the hand at the top of each push and leaves it at the bottom
function dribbleTimes(a, c0, c1) { const ys = [], dt = 1 / 120; for (let c = c0; c <= c1; c += dt) { a.mixer.setTime(c); a.root.updateMatrixWorld(true); ys.push([c, hand(a, 'Right').y]); } const ev = []; for (let i = 2; i < ys.length - 2; i++) { const y = ys[i][1]; if (y > ys[i - 2][1] && y >= ys[i + 2][1]) ev.push(['top', ys[i][0]]); if (y < ys[i - 2][1] && y <= ys[i + 2][1]) ev.push(['bot', ys[i][0]]); } return ev.filter((e, i) => i === 0 || e[0] !== ev[i - 1][0]); }
const DRIB = dribbleTimes(passer, 0.25, 1.62);
function poseAt(a, c) { a.mixer.setTime(c); a.root.updateMatrixWorld(true); }
function ballAt(T) {
  // 1) passer dribbles, 2) gathers and passes at TP, 3) flight to the shooter's hands at TC, 4) held to TR, 5) the shot
  if (T < TP) {
    const c = map(passer, T); if (c > 1.62) { poseAt(passer, c); return hand(passer, 'Right').add(hand(passer, 'Left')).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.1, 0)); }
    let prev = null, next = null; for (const e of DRIB) { if (e[1] <= c) prev = e; else { next = e; break; } }
    if (!prev || !next) { poseAt(passer, c); return hand(passer, 'Right').add(new THREE.Vector3(0, -0.35, 0)); }
    poseAt(passer, c); const hc = hand(passer, 'Right').add(new THREE.Vector3(0, -0.38, 0));
    if (prev[0] === 'top') return hc; // in the hand, pushing down
    poseAt(passer, prev[1]); const hb = hand(passer, 'Right').add(new THREE.Vector3(0, -0.38, 0)); poseAt(passer, next[1]); const ht = hand(passer, 'Right').add(new THREE.Vector3(0, -0.38, 0)); poseAt(passer, c);
    const u = (c - prev[1]) / (next[1] - prev[1]), p = hb.clone().lerp(ht, u); p.y = u < 0.45 ? hb.y * (1 - Math.pow(u / 0.45, 1.7)) + 0.39 * Math.pow(u / 0.45, 1.7) : 0.39 + (ht.y - 0.39) * Math.pow((u - 0.45) / 0.55, 0.65); return p;
  }
  if (T < TC) { poseAt(passer, map(passer, TP)); const a = hand(passer, 'Right').add(hand(passer, 'Left')).multiplyScalar(0.5); poseAt(shooter, map(shooter, TC)); const b = hand(shooter, 'Right').add(hand(shooter, 'Left')).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.15, 0)); const u = (T - TP) / (TC - TP); const p = a.lerp(b, u); p.y += Math.sin(Math.PI * u) * 0.8; return p; }
  if (T < TR) { poseAt(shooter, map(shooter, T)); const r = hand(shooter, 'Right'), l = hand(shooter, 'Left'); return r.add(l).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.28, 0)); }
  poseAt(shooter, map(shooter, TR)); const rel = hand(shooter, 'Right').add(hand(shooter, 'Left')).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.35, 0));
  const d = Math.hypot(rel.x - RIM.x, rel.z - RIM.z), fly = 0.6 + d / 45, apex = 0.24 * d + 1.5, u = (T - TR) / fly;
  if (u <= 1) { const p = rel.clone().lerp(RIM.clone().add(new THREE.Vector3(0, 0.05, 0)), u); p.y = rel.y + (RIM.y + 0.05 - rel.y) * u + 4 * apex * u * (1 - u); return p; }
  const dt = T - TR - fly; let y = RIM.y - 2 * dt - 16 * dt * dt; if (y < 0.39) { const t2 = dt - 0.62; y = 0.39 + Math.abs(Math.sin(t2 * 6.5)) * 2.6 * Math.exp(-t2 * 2.6); } return new THREE.Vector3(RIM.x + dt * 0.8, y, RIM.z + 0.2 + dt * 1.5);
}
const FLY = (() => { poseAt(shooter, map(shooter, TR)); const r = hand(shooter, 'Right'); return 0.6 + Math.hypot(r.x - RIM.x, r.z - RIM.z) / 45; })();

// ---------- one frame of the world at time T ----------
function pose(T) {
  const b = ballAt(T); // the ball reads hand positions, so it runs first; then every body is posed for this instant
  for (const a of ACTORS) { a.mixer.setTime(map(a, T)); a.root.updateMatrixWorld(true); }
  // the captured shooter waits hunched over; stand his back up into a ready stance until the catch
  const LAND = TC + (4.05 - SC0) / SHOT_RATE, sk = Math.max(1 - smooth(TC - 0.05, TC + 0.3, T), 0.8 * smooth(LAND - 0.1, LAND + 0.45, T)); if (sk > 0) straighten(shooter, 0.55 * sk);
  // the contest: the closer's right arm goes straight up at the ball and he leaves the floor, layered over his captured stop
  const cw = smooth(TR - 0.42, TR - 0.12, T) * (1 - smooth(TR + 0.55, TR + 0.95, T)), hop = T > TR - 0.08 && T < TR + 0.5 ? Math.sin(Math.PI * (T - TR + 0.08) / 0.58) * 1.1 : 0;
  closer.root.position.y = closer.baseY + hop; closer.root.updateMatrixWorld(true);
  if (cw > 0) { const sp = shooter.bones.Head.getWorldPosition(new THREE.Vector3()), cp = closer.bones.RightArm.getWorldPosition(new THREE.Vector3()), dir = sp.sub(cp); dir.y = 0; dir.normalize().multiplyScalar(0.3); dir.y = 1; aim(closer.bones.RightArm, closer.bones.RightForeArm, dir, cw); aim(closer.bones.RightForeArm, closer.bones.RightHand, dir, cw); const d2 = dir.clone(); d2.y = 0.35; aim(closer.bones.LeftArm, closer.bones.LeftForeArm, new THREE.Vector3(-dir.z * 0.8 + dir.x * 0.2, -0.5, dir.x * 0.8 + dir.z * 0.2), cw * 0.6); }
  for (const a of ACTORS) { const h = a.bones.Hips.getWorldPosition(new THREE.Vector3()); a.blob.position.set(h.x, 0.02, h.z); a.blob.material.opacity = 0.3 - Math.min(0.2, (h.y - 3.2) * 0.08); }
  ball.position.copy(b); ball.rotation.x = -T * (T > TR ? 14 : 4);
  const through = T - TR - FLY; setNet(through > -0.02 && through < 0.6 ? Math.sin(Math.min(1, (through + 0.02) / 0.15) * Math.PI / 2) * Math.exp(-Math.max(0, through - 0.15) * 5) : 0);
  return b;
}
for (const a of ACTORS) a.baseY = a.root.position.y;

// ---------- cameras ----------
const camP = new THREE.Vector3(), camT = new THREE.Vector3(); let camInit = false;
function shotCam(T, b, which, dt) {
  const sh = new THREE.Vector3(SH_POS[0], 0, SH_POS[1]); let P, Tg, fov;
  if (which === 'live') { // the TV camera: high, behind the play, leaning into the shot
    const focus = new THREE.Vector3(b.x * 0.55 + 8 * 0.45, 3.5, b.z * 0.5 + 9 * 0.5); const shotK = smooth(TC - 0.3, TR, T);
    P = SIDE ? new THREE.Vector3(10 + 4 * shotK, 21, 40 - 3 * shotK) : new THREE.Vector3(43 - 5 * shotK, 23 - 3 * shotK, 13 - 1 * shotK);
    if (!SIDE) { Tg = new THREE.Vector3(14.5 + 1.5 * shotK + (b.x - 14) * 0.15, 3.5, 8.5 - 0.5 * shotK + (b.z - 9.5) * 0.1); fov = 44 - 4 * shotK; } if (SIDE) { Tg = focus.lerp(new THREE.Vector3((SH_POS[0] + RIM.x) / 2 + 2, 5, (SH_POS[1] + RIM.z) / 2 + 1), shotK * 0.8); fov = 30 - shotK * 3; }
  } else if (which === 'side') { // replay one: low, side-on to the shooter and the closeout
    const n = new THREE.Vector3(-toR.y, 0, toR.x); P = sh.clone().add(n.multiplyScalar(21)).add(new THREE.Vector3(toR.x * 4, 8, toR.y * 4)); Tg = sh.clone().add(new THREE.Vector3(toR.x * 1.8, 4.2, toR.y * 1.8)); fov = SIDE ? 26 : 40;
  } else { // replay two: over the shoulder, release to swish
    P = sh.clone().add(new THREE.Vector3(-toR.x * 11, 12, -toR.y * 11)).add(new THREE.Vector3(toR.y * 3, 0, -toR.x * 3)); Tg = sh.clone().lerp(new THREE.Vector3(RIM.x, 0, RIM.z), 0.42).add(new THREE.Vector3(0, 5, 0)).lerp(b, 0.25); fov = SIDE ? 38 : 50;
  }
  const k = !camInit || dt > 0.5 ? 1 : 1 - Math.pow(0.02, dt); camP.lerp(P, k); camT.lerp(Tg, k); if (!camInit || dt > 0.5) { camP.copy(P); camT.copy(Tg); camInit = true; }
  if (Q.get('cam')) { const c = Q.get('cam').split(',').map(Number); camP.set(c[0], c[1], c[2]); camT.set(c[3], c[4], c[5]); fov = c[6] || 30; }
  camera.position.copy(camP); camera.lookAt(camT); camera.fov = fov; camera.updateProjectionMatrix();
}

// the cut list: live at full speed, then two slow replays
const LIVE_END = TR + FLY + 1.2, CUTS = [{ cam: 'live', t0: 0.15, t1: LIVE_END, rate: 1 }, { cam: 'side', t0: TC - 0.45, t1: TR + 0.35, rate: 0.4 }, { cam: 'over', t0: TR - 0.2, t1: TR + FLY + 0.4, rate: 0.55 }];
const TOTAL = CUTS.reduce((s, c) => s + (c.t1 - c.t0) / c.rate, 0);
const tag = document.getElementById('tag');
let lastCut = -1;
function renderAt(clock, dt) {
  let acc = 0, ci = 0; for (; ci < CUTS.length; ci++) { const d = (CUTS[ci].t1 - CUTS[ci].t0) / CUTS[ci].rate; if (clock < acc + d || ci === CUTS.length - 1) break; acc += d; }
  const C = CUTS[ci], T = Math.min(C.t1, C.t0 + (clock - acc) * C.rate); if (ci !== lastCut) { dt = 1; lastCut = ci; }
  const b = pose(T); shotCam(T, b, C.cam, dt);
  tag.textContent = C.cam === 'live' ? '' : '◀◀ REPLAY  ' + C.rate + '×'; document.body.classList.toggle('rep', C.cam !== 'live');
  renderer.render(scene, camera);
}
window.SIDELINE = { renderAt, TOTAL, TC, TR };
if (Q.get('t') != null) { renderAt(+Q.get('t'), 1); document.title = 'ready'; }
else if (Q.get('step') != null) { document.title = 'ready'; }
else { let t0 = performance.now(), last = t0; (function loop(now) { const c = ((now - t0) / 1000) % (TOTAL + 0.6); renderAt(Math.min(c, TOTAL), (now - last) / 1000); last = now; requestAnimationFrame(loop); })(t0); document.title = 'ready'; }
