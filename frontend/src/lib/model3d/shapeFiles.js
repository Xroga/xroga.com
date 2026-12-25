/**
 * What buildShape made, as files other programs open: GLB and USDZ (with materials and movement), STL, OBJ and 3MF. Part of the
 * same engine as shape.js and, like it, written into apps that use it.
 */
import { placeAtTime } from './shape.js';

/** One place for all movements of a part at a time. */
function placeOf(model, id, time) {
  let m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  for (const move of model.moves) if (move.parts.includes(id)) { const a = placeAtTime(move, time), b = m; m = new Array(12); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; m[9 + i] = a[i * 3] * b[9] + a[i * 3 + 1] * b[10] + a[i * 3 + 2] * b[11] + a[9 + i]; } }
  return m;
}
/** How long the movements take together, in seconds. */
const lengthOf = (model) => model.moves.reduce((most, move) => Math.max(most, move.start + move.seconds * (move.back ? 2 : 1)), 0);

const joinedBytes = (list) => { const out = new Uint8Array(list.reduce((sum, b) => sum + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
const bytesOf = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** GLB counts in metres and has y up. */
function toGlbFile(model) {
  const blocks = [], views = [], accessors = [], materials = [], meshes = [], nodes = [], looks = new Map(); let at = 0;
  const put = (data, type, count, more, target) => { const b = bytesOf(data), size = data instanceof Float32Array ? 5126 : data instanceof Uint32Array ? 5125 : data instanceof Uint16Array ? 5123 : 5121; views.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}) }); blocks.push(b); at += b.length; const rest = (4 - at % 4) % 4; if (rest) { blocks.push(new Uint8Array(rest)); at += rest; } return accessors.push({ bufferView: views.length - 1, componentType: size, count, type, ...more }) - 1; };
  const light = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(5); });
  const up = (list, scale) => { const out = new Float32Array(list.length); for (let i = 0; i < list.length; i += 3) { out[i] = list[i] * scale; out[i + 1] = list[i + 2] * scale; out[i + 2] = -list[i + 1] * scale; } return out; };
  for (const part of model.parts) {
    const p = up(part.positions, 0.001), count = p.length / 3, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { min[i % 3] = Math.min(min[i % 3], p[i]); max[i % 3] = Math.max(max[i % 3], p[i]); }
    const key = `${part.material}|${part.color}|${part.colors ? 1 : 0}`;
    if (!looks.has(key)) { const base = part.colors ? [1, 1, 1] : light(part.color); looks.set(key, materials.push({ name: `${part.material} ${part.color}`, pbrMetallicRoughness: { baseColorFactor: [...base, part.cover], metallicFactor: part.metal, roughnessFactor: part.rough }, ...(part.cover < 1 ? { alphaMode: 'BLEND' } : {}), ...(part.glow ? { emissiveFactor: base } : {}) }) - 1); }
    const attributes = { POSITION: put(p, 'VEC3', count, { min, max }, 34962), NORMAL: put(up(part.normals, 1), 'VEC3', count, {}, 34962) }; if (part.colors) attributes.COLOR_0 = put(part.colors, 'VEC4', count, { normalized: true }, 34962);
    const index = count < 65535 ? Uint16Array.from(part.index) : part.index;
    meshes.push({ name: part.id, primitives: [{ attributes, indices: put(index, 'SCALAR', index.length, {}, 34963), material: looks.get(key) }] }); nodes.push({ name: part.id, mesh: meshes.length - 1 });
  }
  const long = lengthOf(model), animations = [];
  if (long) {
    const steps = Math.min(600, Math.max(2, Math.ceil(long * 24) + 1)), times = Float32Array.from({ length: steps }, (_, i) => long * i / (steps - 1)), input = put(times, 'SCALAR', steps, { min: [0], max: [long] }), channels = [], samplers = [];
    model.parts.forEach((part, node) => {
      if (!model.moves.some((move) => move.parts.includes(part.id))) return;
      const turns = new Float32Array(steps * 4), places = new Float32Array(steps * 3); let last = [0, 0, 0, 1];
      times.forEach((time, i) => {
        // The very end of a loop is its start again, so it is read just before.
        const m = placeOf(model, part.id, i === steps - 1 ? time - 1e-6 : time), [a, b, c, d, e, f, g, h, k] = m, sum = a + e + k; let q;
        if (sum > 0) { const s = Math.sqrt(sum + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; } else if (a > e && a > k) { const s = Math.sqrt(1 + a - e - k) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; } else if (e > k) { const s = Math.sqrt(1 + e - a - k) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; } else { const s = Math.sqrt(1 + k - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
        q = [q[0], q[2], -q[1], q[3]]; if (q[0] * last[0] + q[1] * last[1] + q[2] * last[2] + q[3] * last[3] < 0) q = q.map((v) => -v); last = q; turns.set(q, i * 4); places.set([m[9] / 1000, m[11] / 1000, -m[10] / 1000], i * 3);
      });
      for (const [path, data, type] of [['rotation', turns, 'VEC4'], ['translation', places, 'VEC3']]) { samplers.push({ input, output: put(data, type, steps, {}), interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); }
    });
    animations.push({ name: 'Movement', channels, samplers });
  }
  const json = { asset: { version: '2.0', generator: 'Xroga' }, scene: 0, scenes: [{ name: model.name, nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: at }], ...(animations.length ? { animations } : {}) };
  let text = new TextEncoder().encode(JSON.stringify(json)); if (text.length % 4) text = joinedBytes([text, new Uint8Array(4 - text.length % 4).fill(32)]);
  return joinedBytes([bytesOf(Uint32Array.of(0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a)), text, bytesOf(Uint32Array.of(at, 0x004e4942)), ...blocks]);
}

/** STL for 3D printing: millimetres, z up, no colours. */
function toStlFile(model) {
  const count = model.parts.reduce((sum, part) => sum + part.index.length / 3, 0), out = new DataView(new ArrayBuffer(84 + count * 50)); let at = 84; out.setUint32(80, count, true);
  for (const { positions: p, index } of model.parts) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) { out.setFloat32(at + k * 4, n[k] / l, true); out.setFloat32(at + 12 + k * 4, p[a + k], true); out.setFloat32(at + 24 + k * 4, p[b + k], true); out.setFloat32(at + 36 + k * 4, p[c + k], true); } at += 50;
  }
  return new Uint8Array(out.buffer);
}

/** OBJ with each part by name. */
function toObjFile(model) {
  const lines = ['# Made with Xroga. Millimetres, z up.']; let from = 1; const n = (v) => +v.toFixed(4);
  for (const { id, positions: p, normals, index } of model.parts) {
    lines.push(`o ${id.replace(/\s+/g, '_')}`); for (let i = 0; i < p.length; i += 3) lines.push(`v ${n(p[i])} ${n(p[i + 1])} ${n(p[i + 2])}`); for (let i = 0; i < p.length; i += 3) lines.push(`vn ${n(normals[i])} ${n(normals[i + 1])} ${n(normals[i + 2])}`);
    for (let t = 0; t < index.length; t += 3) lines.push('f ' + [0, 1, 2].map((k) => `${index[t + k] + from}//${index[t + k] + from}`).join(' ')); from += p.length / 3;
  }
  return new TextEncoder().encode(lines.join('\n') + '\n');
}

/** Files in one ZIP, not squeezed. Some programs read them in place and want each to start at a round number of bytes. */
function zipped(files, round = 1) {
  const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), out = [], list = []; let at = 0;
  for (const [name, data] of files) {
    let crc = 0xffffffff; for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8); crc = (crc ^ 0xffffffff) >>> 0;
    const title = new TextEncoder().encode(name), short = (round - (at + 30 + title.length) % round) % round, gap = new Uint8Array(short && short < 4 ? short + round : short); if (gap.length) { gap[0] = 0x86; gap[1] = 0x19; gap[2] = (gap.length - 4) & 255; gap[3] = (gap.length - 4) >> 8; }
    const head = (sign, more) => { const v = new DataView(new ArrayBuffer(sign === 0x04034b50 ? 30 : 46)); let o = 0; const w = (n, x) => { if (n === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); o += n; }; w(4, sign); if (more !== undefined) w(2, 20); w(2, 20); w(2, 0x800); w(2, 0); w(2, 0); w(2, 0x21); w(4, crc); w(4, data.length); w(4, data.length); w(2, title.length); w(2, more === undefined ? gap.length : 0); if (more !== undefined) { w(2, 0); w(2, 0); w(2, 0); w(4, 0); w(4, more); } return new Uint8Array(v.buffer); };
    out.push(head(0x04034b50), title, gap, data); list.push(head(0x02014b50, at), title); at += 30 + title.length + gap.length + data.length;
  }
  const size = list.reduce((sum, b) => sum + b.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return joinedBytes([...out, ...list, new Uint8Array(end.buffer)]);
}
/** 3MF for 3D printing: each part its own body with its colour. */
function to3mfFile(model) {
  const safe = (v) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), n = (v) => +v.toFixed(4), colors = [...new Set(model.parts.map((p) => p.color))];
  const objects = model.parts.map((part, i) => {
    // Corners that are only apart for the light are one corner to a printer.
    const known = new Map(), same = [], p = part.positions, points = []; for (let k = 0; k < p.length; k += 3) { const key = `${n(p[k])}" y="${n(p[k + 1])}" z="${n(p[k + 2])}`; if (!known.has(key)) known.set(key, points.push(`<vertex x="${key}"/>`) - 1); same.push(known.get(key)); }
    const faces = []; for (let t = 0; t < part.index.length; t += 3) { const [a, b, c] = [same[part.index[t]], same[part.index[t + 1]], same[part.index[t + 2]]]; if (a !== b && b !== c && a !== c) faces.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`); }
    return `<object id="${i + 2}" type="model" name="${safe(part.id)}" pid="1" pindex="${colors.indexOf(part.color)}"><mesh><vertices>${points.join('')}</vertices><triangles>${faces.join('')}</triangles></mesh></object>`;
  });
  const whole = model.parts.length + 2, xml = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${safe(model.name)}</metadata><metadata name="Application">Xroga</metadata><resources><basematerials id="1">${colors.map((c) => `<base name="${c}" displaycolor="${c.toUpperCase()}"/>`).join('')}</basematerials>${objects.join('')}<object id="${whole}" type="model" name="${safe(model.name)}"><components>${model.parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object></resources><build><item objectid="${whole}"/></build></model>`, text = (v) => new TextEncoder().encode(v);
  return zipped([['[Content_Types].xml', text('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')], ['_rels/.rels', text('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')], ['3D/3dmodel.model', text(xml)]]);
}

/** USDZ for iPhone, iPad and Apple's programs: metres, y up, with materials and movement. */
function toUsdzFile(model) {
  const n = (v) => +v.toFixed(5), light = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return n(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); });
  const up = (list, scale) => { const out = []; for (let i = 0; i < list.length; i += 3) out.push(`(${n(list[i] * scale)}, ${n(list[i + 2] * scale)}, ${n(-list[i + 1] * scale)})`); return out.join(', '); };
  const text = (v) => '"' + v.replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ') + '"', long = lengthOf(model), frames = long ? Math.min(600, Math.max(2, Math.ceil(long * 24) + 1)) : 0, out = [], looks = new Map(), looked = [];
  out.push(`#usda 1.0\n(\n    customLayerData = {\n        string creator = "Xroga"\n    }\n    defaultPrim = "Root"\n    metersPerUnit = 1\n    upAxis = "Y"\n${frames ? `    startTimeCode = 0\n    endTimeCode = ${frames - 1}\n    timeCodesPerSecond = ${n((frames - 1) / long)}\n    framesPerSecond = ${n((frames - 1) / long)}\n` : ''})\n\ndef Xform "Root" (\n    assetInfo = {\n        string name = ${text(model.name)}\n    }\n    kind = "component"\n)\n{\n`);
  model.parts.forEach((part, i) => {
    const key = `${part.material}|${part.color}|${part.colors ? 1 : 0}`; if (!looks.has(key)) { looks.set(key, looks.size); looked.push(part); }
    // Written the way this format counts: each row says where one direction goes, and the last one the place.
    const place = (time) => { const [a, b, c, d, e, f, g, h, k, x, y, z] = placeOf(model, part.id, time), row = (...v) => `(${v.map(n).join(', ')})`; return `(${row(a, g, -d, 0)}, ${row(c, k, -f, 0)}, ${row(-b, -h, e, 0)}, ${row(x / 1000, z / 1000, -y / 1000, 1)})`; };
    const moves = frames && model.moves.some((move) => move.parts.includes(part.id)), count = part.index.length / 3;
    out.push(`    def Xform "Part_${i + 1}" (\n        displayName = ${text(part.id)}\n    )\n    {\n`);
    if (moves) out.push(`        matrix4d xformOp:transform.timeSamples = {\n${Array.from({ length: frames }, (_, f) => `            ${f}: ${place(f === frames - 1 ? long - 1e-6 : long * f / (frames - 1))},\n`).join('')}        }\n        uniform token[] xformOpOrder = ["xformOp:transform"]\n`);
    out.push(`        def Mesh "Surface" (\n            prepend apiSchemas = ["MaterialBindingAPI"]\n        )\n        {\n            uniform bool doubleSided = 1\n            int[] faceVertexCounts = [`, new Array(count).fill(3).join(', '), ']\n            int[] faceVertexIndices = [', Array.from(part.index).join(', '), ']\n            point3f[] points = [', up(part.positions, 0.001), ']\n            normal3f[] normals = [', up(part.normals, 1), '] (\n                interpolation = "vertex"\n            )\n');
    if (part.colors) { const own = []; for (let c = 0; c < part.colors.length; c += 4) own.push(`(${n(part.colors[c] / 255)}, ${n(part.colors[c + 1] / 255)}, ${n(part.colors[c + 2] / 255)})`); out.push('            color3f[] primvars:displayColor = [', own.join(', '), '] (\n                interpolation = "vertex"\n            )\n'); }
    out.push(`            uniform token subdivisionScheme = "none"\n            rel material:binding = </Root/Looks/Look_${looks.get(key) + 1}>\n        }\n    }\n`);
  });
  out.push('    def Scope "Looks"\n    {\n');
  looked.forEach((part, i) => {
    const color = `(${light(part.color).join(', ')})`, at = `/Root/Looks/Look_${i + 1}`;
    out.push(`        def Material "Look_${i + 1}"\n        {\n            token outputs:surface.connect = <${at}/Surface.outputs:surface>\n            def Shader "Surface"\n            {\n                uniform token info:id = "UsdPreviewSurface"\n                color3f inputs:diffuseColor${part.colors ? `.connect = <${at}/Colors.outputs:result>` : ` = ${color}`}\n${part.glow ? `                color3f inputs:emissiveColor = ${color}\n` : ''}                float inputs:metallic = ${n(part.metal)}\n                float inputs:roughness = ${n(part.rough)}\n                float inputs:opacity = ${n(part.cover)}\n                token outputs:surface\n            }\n${part.colors ? `            def Shader "Colors"\n            {\n                uniform token info:id = "UsdPrimvarReader_float3"\n                string inputs:varname = "displayColor"\n                float3 inputs:fallback = ${color}\n                float3 outputs:result\n            }\n` : ''}        }\n`);
  });
  out.push('    }\n}\n');
  const code = new TextEncoder();
  return zipped([['model.usda', joinedBytes(out.map((one) => code.encode(one)))]], 64);
}

export { placeOf, lengthOf, toGlbFile, toStlFile, toObjFile, to3mfFile, toUsdzFile };
