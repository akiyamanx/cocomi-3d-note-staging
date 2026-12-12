// テスト用の小さな3Dファイルを作る: tests/fixtures/test-cube.glb（色＋埋め込みテクスチャつき・1=1m で 30×20×10mm）と test-part.stl（binary・40×30×12mm の箱）
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const OUT = path.join(__dirname, '../tests/fixtures');
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
function png4() {   // 4x4 の市松（オレンジと白）
  const raw = []; for (let y = 0; y < 4; y++) { raw.push(0); for (let x = 0; x < 4; x++) { const o = (x + y) % 2 === 0; raw.push(o ? 255 : 255, o ? 140 : 255, o ? 0 : 255); } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(4, 0); ih.writeUInt32BE(4, 4); ih[8] = 8; ih[9] = 2; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))]);
}
function boxTris(sx, sy, sz) {   // 中心原点の箱（12 三角形）
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  const f = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]];
  return { v, f };
}
// GLB: 面ごとに頂点を分けて UV をつける
function makeGlb() {
  const { v, f } = boxTris(0.03, 0.01, 0.02);   // three の向き: x 幅 30mm・y 高さ 10mm・z 奥行 20mm
  const pos = [], uv = [], idx = [];
  f.forEach((q) => { const b = pos.length / 3; q.forEach((i) => pos.push(...v[i])); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  const P = Buffer.from(new Float32Array(pos).buffer), U = Buffer.from(new Float32Array(uv).buffer), I = Buffer.from(new Uint16Array(idx).buffer), IMG = png4();
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
  const parts = [P, U, pad(I), pad(IMG)]; let off = 0; const views = parts.map((p, i) => { const o = { buffer: 0, byteOffset: off, byteLength: [P, U, I, IMG][i].length }; off += p.length; return o; });
  const bin = Buffer.concat(parts);
  const json = { asset: { version: '2.0', generator: 'COCOMI3D test' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'TestCube' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'Orange', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.6 } }],
    textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9728, minFilter: 9728 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [-0.015, -0.005, -0.01], max: [0.015, 0.005, 0.01] },
      { bufferView: 1, componentType: 5126, count: uv.length / 2, type: 'VEC2' }, { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' }],
    bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let J = Buffer.from(JSON.stringify(json)); J = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 0x20)]);
  const total = 12 + 8 + J.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(J.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, jh, J, bh, bin]);
}
// STL（Z が上）: 40×30×12mm、底が z=0
function makeStl() {
  const { v, f } = boxTris(40, 30, 12);
  const tris = []; f.forEach((q) => { tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); });
  const b = Buffer.alloc(84 + tris.length * 50); b.write('COCOMI3D test part 40x30x12mm', 0); b.writeUInt32LE(tris.length, 80);
  let o = 84; tris.forEach((t) => { o += 12; t.forEach((i) => { b.writeFloatLE(v[i][0], o); b.writeFloatLE(v[i][1], o + 4); b.writeFloatLE(v[i][2] + 6, o + 8); o += 12; }); o += 2; });
  return b;
}
fs.writeFileSync(path.join(OUT, 'test-cube.glb'), makeGlb());
fs.writeFileSync(path.join(OUT, 'test-part.stl'), makeStl());
console.log('ok', fs.statSync(path.join(OUT, 'test-cube.glb')).size, fs.statSync(path.join(OUT, 'test-part.stl')).size);
