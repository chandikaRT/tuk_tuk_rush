// Shared by the exporters: packs a model's paint into a texture atlas and writes it as one mesh in a GLB file.
export default function packer(THREE) {
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const png = c => new Promise(r => c.toBlob(r, 'image/png'));

// ----- Atlas: a set of painted cells packed into one square texture -----
class Atlas {
  constructor(name, size, maxCell = 512) { Object.assign(this, { name, size, maxCell, cells: new Map(), ids: new WeakMap(), n: 0 }); }
  imageId(img) { if (!this.ids.has(img)) this.ids.set(img, ++this.n); return this.ids.get(img); }
  // A cell showing `crop` (in texture repeats, top-left origin) of a material's image, tinted by its colour
  cell(m, crop) {
    const col = '#' + m.color.getHexString(), img = m.map && m.map.image;
    const key = img ? `${this.imageId(img)}|${col}|${crop.map(v => v.toFixed(3))}` : col;
    if (this.cells.has(key)) return this.cells.get(key);
    let c;
    if (!img) { c = canvas(8, 8); const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 8, 8); }
    else {
      const [u0, v0, u1, v1] = crop, fw = Math.max(1, (u1 - u0) * img.width), fh = Math.max(1, (v1 - v0) * img.height);
      const k = Math.min(1, this.maxCell / Math.max(fw, fh));
      c = canvas(Math.max(4, Math.round(fw * k)), Math.max(4, Math.round(fh * k)));
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      const sx = c.width / (u1 - u0), sy = c.height / (v1 - v0);
      for (let a = Math.floor(u0); a < u1; a++) for (let b = Math.floor(v0); b < v1; b++) g.drawImage(img, (a - u0) * sx, (b - v0) * sy, sx, sy);
      if (col !== '#ffffff') { g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(img, 0, 0, c.width, c.height); }
    }
    const cell = { c }; this.cells.set(key, cell); return cell;
  }
  // Shelf packing with an extruded border, so mip-maps don't bleed between cells
  pack() {
    const P = 4;
    for (let k = 1; k > 0.2; k *= 0.93) {
      const list = [...this.cells.values()].map(cell => Object.assign(cell, { w: cell.c.width <= 8 ? 8 : Math.max(4, Math.round(cell.c.width * k)), h: cell.c.height <= 8 ? 8 : Math.max(4, Math.round(cell.c.height * k)) }));
      list.sort((a, b) => b.h - a.h);
      let x = 0, y = 0, row = 0, ok = true;
      for (const e of list) {
        if (x + e.w + 2 * P > this.size) { x = 0; y += row; row = 0; }
        if (y + e.h + 2 * P > this.size) { ok = false; break; }
        e.x = x + P; e.y = y + P; x += e.w + 2 * P; row = Math.max(row, e.h + 2 * P);
      }
      if (!ok) continue;
      const out = canvas(this.size, this.size), g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
      for (const e of list) {
        g.drawImage(e.c, 0, 0, e.c.width, 1, e.x - P, e.y - P, e.w + 2 * P, P); g.drawImage(e.c, 0, e.c.height - 1, e.c.width, 1, e.x - P, e.y + e.h, e.w + 2 * P, P);
        g.drawImage(e.c, 0, 0, 1, e.c.height, e.x - P, e.y, P, e.h); g.drawImage(e.c, e.c.width - 1, 0, 1, e.c.height, e.x + e.w, e.y, P, e.h);
        g.clearRect(e.x, e.y, e.w, e.h); g.drawImage(e.c, e.x, e.y, e.w, e.h);
      }
      this.scale = k; return out;
    }
    throw new Error('atlas full: ' + this.name);
  }
}

// ----- One object → one mesh. `shift` moves the model's origin; returns corners that wait for the atlas -----
function collect(obj, atlas, shift = [0, 0, 0], whole = false) {
  obj.updateMatrixWorld(true);
  const corners = [], nm = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3(), uv = new THREE.Vector2();
  let cutout = false;
  obj.traverseVisible(o => {
    if (!o.isMesh) return;
    const g = o.geometry, idx = g.index, pos = g.attributes.position, nor = g.attributes.normal, tex = g.attributes.uv;
    const total = idx ? idx.count : pos.count, mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    nm.getNormalMatrix(o.matrixWorld);
    const flip = o.matrixWorld.determinant() < 0;
    for (const gr of groups) {
      const m = mats[gr.materialIndex]; if (!m) continue;
      if (m.alphaTest > 0 || (m.transparent && m.map)) cutout = true;
      const tri = [];
      for (let i = gr.start; i < Math.min(total, gr.start + gr.count); i++) {
        const v = idx ? idx.getX(i) : i;
        p.fromBufferAttribute(pos, v).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(nor, v).applyMatrix3(nm).normalize();
        let u = 0, w = 0;
        if (m.map && tex) { uv.fromBufferAttribute(tex, v); u = uv.x * m.map.repeat.x + m.map.offset.x; w = uv.y * m.map.repeat.y + m.map.offset.y; if (m.map.flipY) w = 1 - w; }
        tri.push({ p: p.toArray().map((a, k) => a + shift[k]), n: n.toArray(), u, v: w });
      }
      if (!tri.length) continue;
      if (m.flatShading) for (let i = 0; i + 2 < tri.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3(...tri[i + k].p)), f = b.sub(a).cross(c.sub(a)).normalize().multiplyScalar(flip ? -1 : 1).toArray();
        for (let k = 0; k < 3; k++) tri[i + k].n = f;
      }
      if (flip) for (let i = 0; i + 2 < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
      let crop = [0, 0, 1, 1];
      if (m.map && !whole) {
        const us = tri.map(t => t.u), vs = tri.map(t => t.v), e = 1e-4;
        crop = [Math.min(...us), Math.min(...vs), Math.max(...us) + e, Math.max(...vs) + e];
      }
      const cell = atlas.cell(m, crop);
      for (const t of tri) { t.cell = cell; t.cu = m.map ? (t.u - crop[0]) / (crop[2] - crop[0]) : 0.5; t.cv = m.map ? (t.v - crop[1]) / (crop[3] - crop[1]) : 0.5; corners.push(t); }
      if (m.side === THREE.DoubleSide) for (let i = 0; i + 2 < tri.length; i += 3) for (const k of [0, 2, 1]) corners.push({ ...tri[i + k], n: tri[i + k].n.map(a => -a) });
    }
  });
  return { corners, cutout };
}

function glb(corners, atlas) {
  const verts = new Map(), P = [], N = [], T = [], I = [];
  for (const c of corners) {
    const u = (c.cell.x + 0.5 + c.cu * (c.cell.w - 1)) / atlas.size, v = (c.cell.y + 0.5 + c.cv * (c.cell.h - 1)) / atlas.size;
    const key = [...c.p.map(a => a.toFixed(3)), ...c.n.map(a => a.toFixed(2)), u.toFixed(5), v.toFixed(5)].join();
    if (!verts.has(key)) { verts.set(key, P.length / 3); P.push(...c.p); N.push(...c.n); T.push(u, v); }
    I.push(verts.get(key));
  }
  const nv = P.length / 3, big = nv > 65535;
  const parts = [new Float32Array(P), new Float32Array(N), new Float32Array(T), big ? new Uint32Array(I) : new Uint16Array(I)];
  let off = 0; const views = parts.map((a, i) => { const v = { buffer: 0, byteOffset: off, byteLength: a.byteLength, target: i < 3 ? 34962 : 34963 }; off += Math.ceil(a.byteLength / 4) * 4; return v; });
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; P.forEach((v, i) => { v = Math.fround(v); lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const json = { asset: { version: '2.0', generator: 'tuk exporter' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'model' }],
    meshes: [{ name: 'model', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }], materials: [{ name: 'paint' }],
    buffers: [{ byteLength: off }], bufferViews: views,
    accessors: [{ bufferView: 0, componentType: 5126, count: nv, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5126, count: nv, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: nv, type: 'VEC2' }, { bufferView: 3, componentType: big ? 5125 : 5123, count: I.length, type: 'SCALAR' }] };
  let js = JSON.stringify(json); while (new TextEncoder().encode(js).length % 4) js += ' ';
  const jb = new TextEncoder().encode(js), out = new Uint8Array(28 + jb.length + off), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jb.length, true); dv.setUint32(16, 0x4E4F534A, true); out.set(jb, 20);
  const b0 = 20 + jb.length; dv.setUint32(b0, off, true); dv.setUint32(b0 + 4, 0x004E4942, true);
  parts.forEach((a, i) => out.set(new Uint8Array(a.buffer), b0 + 8 + views[i].byteOffset));
  return { bytes: out, tris: I.length / 3, verts: nv, lo, hi };
}
return { canvas, png, Atlas, collect, glb };
}
