// COCOMI3D設計ノート - ぐるぐる回せる3Dビューアー（v0.7.0）。ES モジュール。3Dの欄を開いたときだけ import() で読み込む。
// three.js は vendor/three/ に同梱（外の CDN には行かない）。WebGL の画面（renderer）は1つだけ作って使い回し、切りかえるときは前の形を dispose する。
import * as T from '../vendor/three/three-viewer.min.js';

const BG = 0xeef4f6;
const S = { r: null, scene: null, cam: null, ctl: null, root: null, grid: null, host: null, ro: null, pending: false, frame: null, wire: false, gridOn: true, view: 'iso', size: null, format: '', lost: false, env: null, tris: 0 };

export function supported() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}
function err(msg, code) { const e = new Error(msg); e.code = code; return e; }

function ensure(host) {
  if (!S.r) {
    if (!supported()) throw err('この端末・ブラウザでは3D表示（WebGL）が使えません。Chrome を新しくするか、別の端末で見てね', 'nowebgl');
    let r;
    try { r = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' }); } catch (e) { throw err('3D表示（WebGL）を始められませんでした。ほかのアプリを閉じてから、もう一度開いてね', 'nowebgl'); }
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.setClearColor(BG, 1);
    r.domElement.className = 'm3d-canvas';
    r.domElement.setAttribute('aria-label', '3Dモデル。指1本で回す・2本指で拡大縮小と移動');
    r.domElement.setAttribute('role', 'img');
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S.lost = true; if (S.onLost) S.onLost(); });
    r.domElement.addEventListener('webglcontextrestored', () => { S.lost = false; request(); });
    S.r = r;
    const scene = new T.Scene();
    scene.background = new T.Color(BG);
    const pm = new T.PMREMGenerator(r);
    S.env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    pm.dispose();
    scene.environment = S.env;
    scene.environmentIntensity = 0.55;
    scene.add(new T.AmbientLight(0xffffff, 0.35));
    scene.add(new T.HemisphereLight(0xffffff, 0x8a9aa8, 0.65));
    const key = new T.DirectionalLight(0xffffff, 1.7); key.position.set(1.2, 2.2, 1.6); scene.add(key);
    const fill = new T.DirectionalLight(0xdfe9ff, 0.6); fill.position.set(-1.6, 0.9, -1.2); scene.add(fill);
    S.scene = scene;
    S.cam = new T.PerspectiveCamera(40, 1, 0.01, 1000);
    const ctl = new T.OrbitControls(S.cam, r.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.12;
    ctl.screenSpacePanning = true;
    ctl.touches = { ONE: T.TouchRotate !== undefined ? T.TouchRotate : 0, TWO: 2 };   // 1本: 回す / 2本: 拡大縮小＋移動（DOLLY_PAN）
    ctl.addEventListener('change', request);
    S.ctl = ctl;
  }
  if (host && S.host !== host) {
    host.appendChild(S.r.domElement);
    S.host = host;
    if (S.ro) S.ro.disconnect();
    if (window.ResizeObserver) { S.ro = new ResizeObserver(resize); S.ro.observe(host); }
  }
  resize();
}
function resize() {
  if (!S.r || !S.host) return;
  const w = Math.max(1, S.host.clientWidth), h = Math.max(1, S.host.clientHeight);
  S.r.setSize(w, h, true);
  S.cam.aspect = w / h; S.cam.updateProjectionMatrix();
  request();
}
function request() {
  if (S.pending || !S.r) return;
  S.pending = true;
  S.frame = requestAnimationFrame(renderNow);
}
function renderNow() {
  S.pending = false;
  if (!S.r || S.lost) return;
  S.ctl.update();
  S.r.render(S.scene, S.cam);
}

function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    mats.forEach((m) => {
      Object.keys(m).forEach((k) => { const v = m[k]; if (v && v.isTexture) v.dispose(); });
      m.dispose();
    });
  });
}
export function clear() {
  if (S.root && S.scene) { S.scene.remove(S.root); disposeObject(S.root); }
  if (S.grid && S.scene) { S.scene.remove(S.grid); S.grid.geometry.dispose(); S.grid.material.dispose(); }
  S.root = null; S.grid = null; S.size = null; S.tris = 0;
  if (S.r) { S.r.renderLists.dispose(); request(); }
}

function parseGlb(buf) {
  return new Promise((resolve, reject) => {
    const loader = new T.GLTFLoader();
    loader.parse(buf, '', (g) => resolve(g.scene || (g.scenes && g.scenes[0])), (e) => {
      const m = String(e && e.message || e);
      if (/draco/i.test(m)) reject(err('Draco圧縮のGLBは表示できません。Blenderで書き出すとき「圧縮（Compression）」を外してね', 'draco'));
      else if (/meshopt/i.test(m)) reject(err('meshopt圧縮のGLBは表示できません。圧縮なしで書き出してね', 'meshopt'));
      else reject(err('GLBを読めませんでした（' + m.slice(0, 120) + '）', 'parse'));
    });
  });
}
function parseStl(buf) {
  const geo = new T.STLLoader().parse(buf);
  if (!geo || !geo.attributes || !geo.attributes.position || !geo.attributes.position.count) throw err('STLの中に面がありません', 'parse');
  geo.rotateX(-Math.PI / 2);   // STL（3Dプリンター）は Z が上。画面（three.js）は Y が上なので起こす
  geo.computeVertexNormals();   // ファイルの法線は 0 や向きちがいのことがある（真っ黒になる）ので、いつも形から計算し直す
  const mat = new T.MeshStandardMaterial({ color: geo.hasColors ? 0xffffff : 0xa9b6c6, roughness: 0.72, metalness: 0.0, vertexColors: !!geo.hasColors, side: T.DoubleSide });
  const g = new T.Group(); g.add(new T.Mesh(geo, mat));
  return g;
}
function countTris(obj) {
  let n = 0;
  obj.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; n += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0); } });
  return Math.round(n);
}

// 形を出す。bytes: ArrayBuffer か Uint8Array / format: 'glb' | 'stl'。返り値 { size: {x,y,z}（表示の向き: x 幅・y 高さ・z 奥行）, triangles }
export async function show(host, bytes, format) {
  ensure(host);
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const obj = format === 'stl' ? parseStl(buf) : await parseGlb(buf);
  if (!obj) throw err('3Dの中身がありませんでした', 'parse');
  clear();
  const root = new T.Group(); root.add(obj);
  // 自動センタリング: 横は真ん中、底は床（y=0）に置く
  const box = new T.Box3().setFromObject(root);
  if (box.isEmpty()) { disposeObject(root); throw err('3Dの中に見える形がありませんでした', 'empty'); }
  const c = box.getCenter(new T.Vector3());
  obj.position.sub(new T.Vector3(c.x, box.min.y, c.z));
  const size = box.getSize(new T.Vector3());
  S.root = root; S.scene.add(root);
  S.size = { x: size.x, y: size.y, z: size.z }; S.format = format;
  S.tris = countTris(root);
  // うっすら床の目盛り（10 の区切りのきりのよい大きさ）
  const mx = Math.max(size.x, size.z, size.y) || 1;
  const step = Math.pow(10, Math.floor(Math.log10(mx)));
  const gsize = Math.ceil(mx * 1.6 / step) * step;
  S.grid = new T.GridHelper(gsize, Math.round(gsize / step) * 2, 0x9fb3bd, 0xd2dde2);
  S.grid.material.transparent = true; S.grid.material.opacity = 0.55; S.grid.material.depthWrite = false;
  S.grid.visible = S.gridOn;
  S.scene.add(S.grid);
  setWireframe(S.wire);
  setView('iso', true);
  renderNow();
  return { size: S.size, triangles: S.tris };
}

// 視点: front（正面）/ top（上から）/ iso（ななめ）/ reset（はじめの見え方）
export function setView(name, fresh) {
  if (!S.root || !S.size) return;
  const sz = S.size, rad = Math.max(0.5 * Math.hypot(sz.x, sz.y, sz.z), 1e-6);
  const fov = S.cam.fov * Math.PI / 180;
  const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * S.cam.aspect));
  const dist = rad / Math.sin(fit / 2) * 1.12;
  S.ctl.enableDamping = false; S.ctl.update(); S.ctl.enableDamping = true;   // 指をはなした後の「惰性の回転」を止めてから向きを変える
  const tgt = new T.Vector3(0, sz.y / 2, 0);
  const dir = name === 'front' ? new T.Vector3(0, 0, 1) : name === 'top' ? new T.Vector3(0, 1, 0.0001) : new T.Vector3(1, 0.75, 1.15);
  dir.normalize();
  S.cam.near = dist / 100; S.cam.far = dist * 100; S.cam.updateProjectionMatrix();
  S.cam.position.copy(tgt.clone().add(dir.multiplyScalar(dist)));
  S.ctl.target.copy(tgt);
  S.ctl.minDistance = dist * 0.08; S.ctl.maxDistance = dist * 8;
  S.ctl.update();
  if (fresh || name === 'reset') S.ctl.saveState();
  S.view = name === 'reset' ? 'iso' : name;
  request();
}
export function setWireframe(on) {
  S.wire = !!on;
  if (S.root) S.root.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.wireframe = S.wire; m.needsUpdate = true; }); });
  request();
  return S.wire;
}
export function setGrid(on) { S.gridOn = !!on; if (S.grid) S.grid.visible = S.gridOn; request(); return S.gridOn; }
export function onContextLost(fn) { S.onLost = fn; }
// 画面を離れるとき: 形は捨てて、WebGL の画面は次のために残す（作り直さない）
export function park() {
  clear();
  if (S.ro) { S.ro.disconnect(); S.ro = null; }
  if (S.r && S.r.domElement.parentNode) S.r.domElement.parentNode.removeChild(S.r.domElement);
  S.host = null;
  if (S.frame) cancelAnimationFrame(S.frame); S.pending = false;
}
// テストと確かめ用: いまの状態と、背景以外の画素の数（いま描いた画面を読む）
export function info() {
  let painted = -1, w = 0, h = 0;
  if (S.r && S.root && !S.lost) {
    renderNow();
    const gl = S.r.getContext(); w = gl.drawingBufferWidth; h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    painted = 0;
    for (let i = 0; i < px.length; i += 16) if (Math.abs(px[i] - 0xee) + Math.abs(px[i + 1] - 0xf4) + Math.abs(px[i + 2] - 0xf6) > 40) painted++;
  }
  return { ready: !!S.r, hasModel: !!S.root, size: S.size, format: S.format, triangles: S.tris, wireframe: S.wire, grid: S.gridOn, view: S.view,
    camera: S.cam ? S.cam.position.toArray().map((v) => Math.round(v * 1000) / 1000) : null, painted, w, h, revision: T.REVISION, inDom: !!(S.r && S.r.domElement.isConnected) };
}
