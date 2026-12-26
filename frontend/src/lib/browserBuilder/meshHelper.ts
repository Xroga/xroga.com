/**
 * xroga-mesh, written into a build that imports it: checking, mending and lightening 3D shapes, from the mesh steps of
 * ComfyUI. The code is Xroga's. A mesh is { positions: [x,y,z, ...], indices: [a,b,c, ...] }.
 */
export const MESH = String.raw`
/**
 * const mesh = weldMesh(readStl(bytes));  meshReport(mesh);  // { triangles, watertight, holes, volume, area, size }
 * const small = simplifyMesh(fillHoles(mesh), 0.3);  const blob = new Blob([writeStl(small)]);
 * terrainMesh(heights, columns, rows, width, depth, high) makes ground from numbers, meshNormals(mesh) lights it.
 */
function meshFrom(positions, indices) { return { positions: Array.from(positions), indices: indices ? Array.from(indices) : Array.from({ length: positions.length / 3 }, function (_, i) { return i; }) }; }
/** Makes corners that are in the same place one corner, and drops triangles that have collapsed. */
function weldMesh(mesh, tolerance) {
  var t = tolerance || 1e-5, seen = new Map(), to = [], positions = [], indices = [], p = mesh.positions;
  for (var i = 0; i < p.length / 3; i++) {
    var key = Math.round(p[i * 3] / t) + ',' + Math.round(p[i * 3 + 1] / t) + ',' + Math.round(p[i * 3 + 2] / t);
    if (!seen.has(key)) { seen.set(key, positions.length / 3); positions.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); }
    to.push(seen.get(key));
  }
  for (var k = 0; k < mesh.indices.length; k += 3) {
    var a = to[mesh.indices[k]], b = to[mesh.indices[k + 1]], c = to[mesh.indices[k + 2]];
    if (a !== b && b !== c && a !== c) indices.push(a, b, c);
  }
  return { positions: positions, indices: indices };
}
/** The rings of edges that have a triangle on one side only. */
function meshHoles(mesh) {
  var edges = new Set(), ix = mesh.indices, next = new Map(), rings = [];
  for (var i = 0; i < ix.length; i += 3) for (var e = 0; e < 3; e++) edges.add(ix[i + e] + ' ' + ix[i + (e + 1) % 3]);
  edges.forEach(function (key) {
    var parts = key.split(' ').map(Number);
    if (!edges.has(parts[1] + ' ' + parts[0])) { if (!next.has(parts[0])) next.set(parts[0], []); next.get(parts[0]).push(parts[1]); }
  });
  next.forEach(function (list, start) {
    while (list.length) {
      var ring = [start], at = list.pop();
      while (at !== start && next.has(at) && next.get(at).length) { ring.push(at); at = next.get(at).pop(); }
      if (at === start && ring.length > 2) rings.push(ring);
    }
  });
  return rings;
}
function fillHoles(mesh) {
  var positions = mesh.positions.slice(), indices = mesh.indices.slice();
  meshHoles(mesh).forEach(function (ring) {
    var middle = [0, 1, 2].map(function (c) { return ring.reduce(function (s, v) { return s + mesh.positions[v * 3 + c]; }, 0) / ring.length; }), at = positions.length / 3;
    positions.push(middle[0], middle[1], middle[2]);
    for (var i = 0; i < ring.length; i++) indices.push(ring[(i + 1) % ring.length], ring[i], at);
  });
  return { positions: positions, indices: indices };
}
function meshFace(p, a, b, c) {
  var ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
function meshReport(mesh) {
  var p = mesh.positions, ix = mesh.indices, area = 0, volume = 0, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (var i = 0; i < p.length; i++) { low[i % 3] = Math.min(low[i % 3], p[i]); high[i % 3] = Math.max(high[i % 3], p[i]); }
  for (var k = 0; k < ix.length; k += 3) {
    var n = meshFace(p, ix[k], ix[k + 1], ix[k + 2]), a = ix[k] * 3;
    area += Math.hypot(n[0], n[1], n[2]) / 2;
    volume += (p[a] * n[0] + p[a + 1] * n[1] + p[a + 2] * n[2]) / 6;
  }
  var holes = meshHoles(mesh).length;
  return { triangles: ix.length / 3, corners: p.length / 3, holes: holes, watertight: !holes && ix.length > 0, area: area, volume: volume, size: p.length ? [0, 1, 2].map(function (c) { return high[c] - low[c]; }) : [0, 0, 0] };
}
function meshNormals(mesh) {
  var p = mesh.positions, ix = mesh.indices, out = new Float32Array(p.length);
  for (var k = 0; k < ix.length; k += 3) {
    var n = meshFace(p, ix[k], ix[k + 1], ix[k + 2]);
    for (var e = 0; e < 3; e++) for (var c = 0; c < 3; c++) out[ix[k + e] * 3 + c] += n[c];
  }
  for (var i = 0; i < out.length; i += 3) { var l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; }
  return out;
}
/** Fewer triangles: corners close together become one, with the cell size searched for the share asked for (0..1). */
function simplifyMesh(mesh, share) {
  var want = Math.max(4, Math.round(mesh.indices.length / 3 * share)), size = meshReport(mesh).size, span = Math.max(size[0], size[1], size[2]) || 1;
  if (share >= 1) return { positions: mesh.positions.slice(), indices: mesh.indices.slice() };
  var cluster = function (cell) {
    var cells = new Map(), to = [], p = mesh.positions, sums = [];
    for (var i = 0; i < p.length / 3; i++) {
      var key = Math.floor(p[i * 3] / cell) + ',' + Math.floor(p[i * 3 + 1] / cell) + ',' + Math.floor(p[i * 3 + 2] / cell);
      if (!cells.has(key)) { cells.set(key, sums.length); sums.push([0, 0, 0, 0]); }
      var s = sums[cells.get(key)]; s[0] += p[i * 3]; s[1] += p[i * 3 + 1]; s[2] += p[i * 3 + 2]; s[3]++; to.push(cells.get(key));
    }
    var indices = [], seen = new Set();
    for (var k = 0; k < mesh.indices.length; k += 3) {
      var a = to[mesh.indices[k]], b = to[mesh.indices[k + 1]], c = to[mesh.indices[k + 2]];
      if (a === b || b === c || a === c) continue;
      var id = [a, b, c].sort().join(' ') ;
      if (!seen.has(id)) { seen.add(id); indices.push(a, b, c); }
    }
    return { positions: sums.reduce(function (out, s) { out.push(s[0] / s[3], s[1] / s[3], s[2] / s[3]); return out; }, []), indices: indices };
  };
  var low = span / 2000, high = span, best = null;
  for (var n = 0; n < 24; n++) {
    var mid = Math.sqrt(low * high), made = cluster(mid);
    if (made.indices.length / 3 > want) low = mid; else { high = mid; if (made.indices.length) best = made; }
  }
  return best || cluster(low);
}
/** Binary or text STL. */
function readStl(source) {
  var bytes = source instanceof ArrayBuffer ? new Uint8Array(source) : source, view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), positions = [];
  if (bytes.length >= 84 && 84 + view.getUint32(80, true) * 50 === bytes.length) {
    for (var t = 0; t < view.getUint32(80, true); t++) for (var v = 0; v < 9; v++) positions.push(view.getFloat32(84 + t * 50 + 12 + v * 4, true));
  } else {
    new TextDecoder().decode(bytes).replace(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, function (_, x, y, z) { positions.push(Number(x), Number(y), Number(z)); return ''; });
    if (!positions.length || positions.length % 9 || positions.some(function (n) { return !isFinite(n); })) throw new Error('This is not an STL file.');
  }
  return meshFrom(positions);
}
function writeStl(mesh) {
  var ix = mesh.indices, p = mesh.positions, view = new DataView(new ArrayBuffer(84 + ix.length / 3 * 50));
  view.setUint32(80, ix.length / 3, true);
  for (var t = 0; t < ix.length / 3; t++) {
    var n = meshFace(p, ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]), l = Math.hypot(n[0], n[1], n[2]) || 1, at = 84 + t * 50;
    for (var c = 0; c < 3; c++) view.setFloat32(at + c * 4, n[c] / l, true);
    for (var e = 0; e < 3; e++) for (var k = 0; k < 3; k++) view.setFloat32(at + 12 + e * 12 + k * 4, p[ix[t * 3 + e] * 3 + k], true);
  }
  return new Uint8Array(view.buffer);
}
/** Ground from heights (0..1), row after row, centred, y up. */
function terrainMesh(heights, columns, rows, width, depth, high) {
  if (heights.length < columns * rows || columns < 2 || rows < 2) throw new Error('terrainMesh needs columns x rows heights.');
  var positions = [], indices = [];
  for (var z = 0; z < rows; z++) for (var x = 0; x < columns; x++) positions.push((x / (columns - 1) - 0.5) * width, heights[z * columns + x] * (high || 1), (z / (rows - 1) - 0.5) * depth);
  for (var r = 0; r < rows - 1; r++) for (var c = 0; c < columns - 1; c++) { var a = r * columns + c; indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1); }
  return { positions: positions, indices: indices };
}
`;
export const MESH_NAMES = ['meshFrom', 'weldMesh', 'meshHoles', 'fillHoles', 'meshReport', 'meshNormals', 'simplifyMesh', 'readStl', 'writeStl', 'terrainMesh'] as const;
