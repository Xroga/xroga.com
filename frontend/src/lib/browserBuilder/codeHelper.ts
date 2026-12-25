/**
 * xroga-code, written into a build that imports it: QR codes drawn by the app itself, for tickets, menus, payments and
 * sharing, and reading them where the browser can. Written for Xroga from the published standard; nothing is downloaded
 * and no address is sent to a picture service.
 */
export const CODE = `
var QR_EXTRA = [0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28];
var QR_BLOCKS = [0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49];
/** All dots of a code that carry data, by its version. */
function qrRoom(v) { var n = (16 * v + 128) * v + 64; if (v > 1) { var a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v > 6) n -= 36; } return n; }
function qrTimes(a, b) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((b >>> i) & 1) * a; } return z; }
function qrRest(data, count) {
  var way = [], root = 1, i, j; for (i = 0; i < count; i++) way.push(i === count - 1 ? 1 : 0);
  for (i = 0; i < count; i++) { for (j = 0; j < count; j++) { way[j] = qrTimes(way[j], root); if (j + 1 < count) way[j] ^= way[j + 1]; } root = qrTimes(root, 2); }
  var rest = way.map(function () { return 0; });
  data.forEach(function (one) { var f = one ^ rest.shift(); rest.push(0); for (var k = 0; k < count; k++) rest[k] ^= qrTimes(way[k], f); });
  return rest;
}
/** The dots of a QR code: { size, dark(x, y) }. Text can be an address, a Wi-Fi or contact line, or anything up to 2,300 bytes. */
function makeQr(text) {
  var bytes = Array.from(new TextEncoder().encode(String(text))), v = 1, room = 0, i, j;
  for (; v <= 40; v++) { room = Math.floor(qrRoom(v) / 8) - QR_EXTRA[v] * QR_BLOCKS[v]; if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= room * 8) break; }
  if (v > 40) throw new Error('This text is too long for one QR code.');
  var bits = [], put = function (value, count) { for (var b = count - 1; b >= 0; b--) bits.push((value >>> b) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (one) { put(one, 8); }); put(0, Math.min(4, room * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  var data = []; for (i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
  var blocks = QR_BLOCKS[v], extra = QR_EXTRA[v], all = Math.floor(qrRoom(v) / 8), short = blocks - all % blocks, long = Math.floor(all / blocks), parts = [], at = 0;
  for (i = 0; i < blocks; i++) { var part = data.slice(at, at += long - extra + (i < short ? 0 : 1)), rest = qrRest(part, extra); if (i < short) part.push(-1); parts.push(part.concat(rest)); }
  var stream = []; for (j = 0; j < parts[0].length; j++) parts.forEach(function (one) { if (one[j] >= 0) stream.push(one[j]); });
  var size = v * 4 + 17, dots = [], fixed = []; for (i = 0; i < size; i++) { dots.push(new Uint8Array(size)); fixed.push(new Uint8Array(size)); }
  var set = function (x, y, on) { if (x >= 0 && y >= 0 && x < size && y < size) { dots[y][x] = on ? 1 : 0; fixed[y][x] = 1; } };
  for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) { for (var y = -4; y < 5; y++) for (var x = -4; x < 5; x++) { var d = Math.max(Math.abs(x), Math.abs(y)); set(c[0] + x, c[1] + y, d !== 2 && d !== 4); } });
  if (v > 1) { var many = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (many * 2 - 2)) * 2, marks = [6]; for (i = many - 2; i >= 0; i--) marks.push(size - 7 - i * step);
    marks.forEach(function (x, a) { marks.forEach(function (y, b) { if ((!a && !b) || (!a && b === many - 1) || (a === many - 1 && !b)) return; for (var p = -2; p < 3; p++) for (var q = -2; q < 3; q++) set(x + q, y + p, Math.max(Math.abs(p), Math.abs(q)) !== 1); }); }); }
  var about = function (mask) {
    var r = mask, k; for (k = 0; k < 10; k++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    var f = ((mask << 10) | r) ^ 0x5412, bit = function (n) { return (f >>> n) & 1; };
    for (k = 0; k < 6; k++) set(8, k, bit(k)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (k = 9; k < 15; k++) set(14 - k, 8, bit(k));
    for (k = 0; k < 8; k++) set(size - 1 - k, 8, bit(k)); for (k = 8; k < 15; k++) set(8, size - 15 + k, bit(k)); set(8, size - 8, 1);
  };
  about(0);
  if (v > 6) { var r = v; for (i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); var name = (v << 12) | r; for (i = 0; i < 18; i++) { var on = (name >>> i) & 1, far = size - 11 + i % 3, near = Math.floor(i / 3); set(far, near, on); set(near, far, on); } }
  var n = 0; for (var right = size - 1; right > 0; right -= 2) { if (right === 6) right = 5; for (var up = 0; up < size; up++) for (j = 0; j < 2; j++) { var x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - up : up; if (!fixed[y][x] && n < stream.length * 8) { dots[y][x] = (stream[n >>> 3] >>> (7 - (n & 7))) & 1; n++; } } }
  var masks = [function (x, y) { return (x + y) % 2; }, function (x, y) { return y % 2; }, function (x) { return x % 3; }, function (x, y) { return (x + y) % 3; }, function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2; }, function (x, y) { return x * y % 2 + x * y % 3; }, function (x, y) { return (x * y % 2 + x * y % 3) % 2; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2; }];
  var turn = function (m) { for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (!fixed[y][x] && masks[m](x, y) === 0) dots[y][x] ^= 1; };
  // The pattern that a camera finds easiest: few long runs, few full squares, as many dark dots as light ones.
  var hard = function () { var sum = 0, dark = 0, y, x; for (y = 0; y < size; y++) { var across = 1, down = 1; for (x = 0; x < size; x++) { dark += dots[y][x]; if (x) { across = dots[y][x] === dots[y][x - 1] ? across + 1 : 1; down = dots[x][y] === dots[x - 1][y] ? down + 1 : 1; sum += (across === 5 ? 3 : across > 5 ? 1 : 0) + (down === 5 ? 3 : down > 5 ? 1 : 0); if (y && dots[y][x] === dots[y][x - 1] && dots[y][x] === dots[y - 1][x] && dots[y][x] === dots[y - 1][x - 1]) sum += 3; } } } return sum + Math.floor(Math.abs(dark * 20 / size / size - 10)) * 10; };
  var best = 0, least = Infinity; for (i = 0; i < 8; i++) { turn(i); about(i); var h = hard(); if (h < least) { least = h; best = i; } turn(i); }
  turn(best); about(best);
  return { size: size, dark: function (x, y) { return Boolean(dots[y] && dots[y][x]); } };
}
/** The code as SVG text, sharp at any size. Keep dark on light, and do not cut the light rim off. */
function qrSvg(text, ask) {
  var o = ask || {}, code = makeQr(text), wide = code.size + 8, path = '', safe = function (value) { return String(value).replace(/[^#\\w(),.% ]/g, ''); };
  for (var y = 0; y < code.size; y++) for (var x = 0; x < code.size; x++) if (code.dark(x, y)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + wide + ' ' + wide + '" role="img" aria-label="QR code" shape-rendering="crispEdges"><path fill="' + safe(o.back || '#fff') + '" d="M0 0h' + wide + 'v' + wide + 'H0z"/><path fill="' + safe(o.color || '#000') + '" d="' + path + '"/></svg>';
}
/** Reads codes in an image, canvas or playing video. Resolves with their texts, or null where this browser has no reader. */
async function readCodes(source) {
  if (typeof BarcodeDetector === 'undefined') return null;
  return (await new BarcodeDetector().detect(source)).map(function (one) { return one.rawValue; });
}
`;
export const CODE_NAMES = ['makeQr', 'qrSvg', 'readCodes'] as const;
