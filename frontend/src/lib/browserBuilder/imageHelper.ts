/**
 * xroga-image, written into a build that imports it: work on the pixels of a picture. From what ComfyUI and Diffusers do
 * to pictures around their models (masks, edges, colour matching, compositing, large pictures). The code is Xroga's.
 * A picture is { width, height, data } with four numbers a pixel, which is what a canvas gives and takes.
 */
export const IMAGE = String.raw`
/**
 * const pic = await readPicture(file); const out = adjust(pic, { brightness: 0.1, contrast: 0.2, saturation: -0.3 });
 * const blob = await savePicture(out, 'image/png');
 * Every function returns a new picture and leaves the one given unchanged. A mask is a picture whose red channel says how
 * much (0 to 255); paste(under, over, { mask, x, y, mode, opacity }) uses it.
 */
function blankPicture(width, height, rgba) {
  var data = new Uint8ClampedArray(width * height * 4), c = rgba || [0, 0, 0, 0];
  for (var i = 0; i < data.length; i += 4) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = c.length > 3 ? c[3] : 255; }
  return { width: width, height: height, data: data };
}
function picCopy(p) { return { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data) }; }
async function readPicture(source, longest) {
  var bitmap = await createImageBitmap(source), k = longest ? Math.min(1, longest / Math.max(bitmap.width, bitmap.height)) : 1;
  var canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  var ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
function savePicture(p, type, quality) {
  var canvas = new OffscreenCanvas(p.width, p.height);
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return canvas.convertToBlob({ type: type || 'image/png', quality: quality });
}
/** Bicubic-smooth when growing, averaged over the area when shrinking, so small copies do not sparkle. */
function resizePicture(p, width, height) {
  width = Math.max(1, Math.round(width)); height = Math.max(1, Math.round(height || p.height * width / p.width));
  var taps = function (from, to) {
    var scale = from / to, out = [];
    for (var i = 0; i < to; i++) {
      var list = [], total = 0, centre = (i + 0.5) * scale - 0.5, reach = 2 * Math.max(1, scale);
      for (var j = Math.ceil(centre - reach); j <= Math.floor(centre + reach); j++) {
        var x = Math.abs(j - centre) / Math.max(1, scale);
        var w = x < 1 ? 1.5 * x * x * x - 2.5 * x * x + 1 : x < 2 ? -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2 : 0;
        if (w) { list.push([Math.min(from - 1, Math.max(0, j)), w]); total += w; }
      }
      out.push(list.map(function (t) { return [t[0], t[1] / total]; }));
    }
    return out;
  };
  var across = taps(p.width, width), down = taps(p.height, height), mid = new Float32Array(width * p.height * 4);
  for (var y = 0; y < p.height; y++) for (var x = 0; x < width; x++) {
    var r = 0, g = 0, b = 0, a = 0, list = across[x];
    for (var t = 0; t < list.length; t++) {
      var at = (y * p.width + list[t][0]) * 4, w = list[t][1], alpha = p.data[at + 3] * w;
      r += p.data[at] * alpha; g += p.data[at + 1] * alpha; b += p.data[at + 2] * alpha; a += alpha;
    }
    mid.set([r, g, b, a], (y * width + x) * 4);
  }
  var out = blankPicture(width, height);
  for (var yy = 0; yy < height; yy++) for (var xx = 0; xx < width; xx++) {
    var R = 0, G = 0, B = 0, A = 0, col = down[yy];
    for (var s = 0; s < col.length; s++) { var i = (col[s][0] * width + xx) * 4, k = col[s][1]; R += mid[i] * k; G += mid[i + 1] * k; B += mid[i + 2] * k; A += mid[i + 3] * k; }
    var o = (yy * width + xx) * 4;
    if (A > 0) { out.data[o] = R / A; out.data[o + 1] = G / A; out.data[o + 2] = B / A; }
    out.data[o + 3] = A;
  }
  return out;
}
/** Cuts to a box. A box reaching outside the picture is filled there, so this also pads and extends a canvas. */
function cropPicture(p, box, fill) {
  var out = blankPicture(box.width, box.height, fill);
  for (var y = 0; y < box.height; y++) for (var x = 0; x < box.width; x++) {
    var sx = x + box.x, sy = y + box.y;
    if (sx >= 0 && sy >= 0 && sx < p.width && sy < p.height) out.data.set(p.data.subarray((sy * p.width + sx) * 4, (sy * p.width + sx) * 4 + 4), (y * box.width + x) * 4);
  }
  return out;
}
function turnPicture(p, quarterTurns, mirror) {
  var q = ((quarterTurns % 4) + 4) % 4, w = q % 2 ? p.height : p.width, h = q % 2 ? p.width : p.height, out = blankPicture(w, h);
  for (var y = 0; y < p.height; y++) for (var x = 0; x < p.width; x++) {
    var mx = mirror ? p.width - 1 - x : x;
    var nx = q === 0 ? mx : q === 1 ? p.height - 1 - y : q === 2 ? p.width - 1 - mx : y;
    var ny = q === 0 ? y : q === 1 ? mx : q === 2 ? p.height - 1 - y : p.width - 1 - mx;
    out.data.set(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4), (ny * w + nx) * 4);
  }
  return out;
}
/** brightness, contrast, saturation -1..1; gamma above 1 lightens the middle; warmth -1..1; curve: [[in, out], ...] 0..255. */
function adjust(p, o) {
  o = o || {};
  var table = new Float32Array(256), pts = o.curve ? o.curve.slice().sort(function (a, b) { return a[0] - b[0]; }) : null;
  for (var v = 0; v < 256; v++) {
    var n = v;
    if (pts) {
      var i = 0; while (i < pts.length && pts[i][0] < v) i++;
      var lo = pts[i - 1] || [0, pts[0][0] === 0 ? pts[0][1] : 0], hi = pts[i] || [255, 255];
      n = hi[0] === lo[0] ? hi[1] : lo[1] + (hi[1] - lo[1]) * (v - lo[0]) / (hi[0] - lo[0]);
    }
    n = 255 * Math.pow(Math.max(0, Math.min(1, n / 255)), 1 / (o.gamma || 1));
    table[v] = (n - 127.5) * (1 + (o.contrast || 0)) + 127.5 + 255 * (o.brightness || 0);
  }
  var out = picCopy(p), d = out.data, sat = 1 + (o.saturation || 0), warm = (o.warmth || 0) * 40;
  for (var k = 0; k < d.length; k += 4) {
    var r = table[d[k]], g = table[d[k + 1]], b = table[d[k + 2]], grey = 0.299 * r + 0.587 * g + 0.114 * b;
    d[k] = grey + (r - grey) * sat + warm; d[k + 1] = grey + (g - grey) * sat; d[k + 2] = grey + (b - grey) * sat - warm;
  }
  return out;
}
/** Gives p the colour mood of another picture: the same average and spread in each channel. amount 0..1. */
function matchColours(p, like, amount) {
  var stats = function (q) {
    var sum = [0, 0, 0], sq = [0, 0, 0], n = 0;
    for (var i = 0; i < q.data.length; i += 4) { if (!q.data[i + 3]) continue; n++; for (var c = 0; c < 3; c++) { sum[c] += q.data[i + c]; sq[c] += q.data[i + c] * q.data[i + c]; } }
    return [0, 1, 2].map(function (c) { var mean = sum[c] / (n || 1); return [mean, Math.sqrt(Math.max(0, sq[c] / (n || 1) - mean * mean))]; });
  };
  var a = stats(p), b = stats(like), out = picCopy(p), k = amount === undefined ? 1 : amount;
  for (var i = 0; i < out.data.length; i += 4) for (var c = 0; c < 3; c++) {
    var v = p.data[i + c], to = (v - a[c][0]) * (a[c][1] ? b[c][1] / a[c][1] : 1) + b[c][0];
    out.data[i + c] = v + (to - v) * k;
  }
  return out;
}
/** A soft blur of the given radius in pixels, as fast for a large radius as for a small one. */
function blurPicture(p, radius) {
  var r = Math.max(0, Math.round(radius)), out = picCopy(p);
  if (!r) return out;
  var w = p.width, h = p.height;
  var pass = function (src, dst, len, lines, step, line) {
    for (var l = 0; l < lines; l++) for (var c = 0; c < 4; c++) {
      var at = function (i) { return src[l * line + Math.min(len - 1, Math.max(0, i)) * step + c]; }, sum = 0;
      for (var i = -r; i <= r; i++) sum += at(i);
      for (var j = 0; j < len; j++) { dst[l * line + j * step + c] = sum / (2 * r + 1); sum += at(j + r + 1) - at(j - r); }
    }
  };
  var a = new Float32Array(p.data), b = new Float32Array(a.length);
  for (var i = 0; i < a.length; i += 4) for (var c = 0; c < 3; c++) a[i + c] *= a[i + 3] / 255;
  for (var n = 0; n < 3; n++) { pass(a, b, w, h, 4, w * 4); pass(b, a, h, w, w * 4, 4); }
  for (var k = 0; k < a.length; k += 4) { for (var q = 0; q < 3; q++) out.data[k + q] = a[k + 3] > 0 ? a[k + q] * 255 / a[k + 3] : 0; out.data[k + 3] = a[k + 3]; }
  return out;
}
function sharpenPicture(p, amount, radius) {
  var soft = blurPicture(p, radius || 1), out = picCopy(p), k = amount === undefined ? 0.6 : amount;
  for (var i = 0; i < out.data.length; i += 4) for (var c = 0; c < 3; c++) out.data[i + c] = p.data[i + c] + (p.data[i + c] - soft.data[i + c]) * k;
  return out;
}
/** Canny edges as a mask: thin white lines on black. low and high are gradient strengths. */
function findEdges(p, low, high) {
  var w = p.width, h = p.height, soft = blurPicture(p, 1), grey = new Float32Array(w * h), mag = new Float32Array(w * h), dir = new Uint8Array(w * h);
  low = low === undefined ? 40 : low; high = high === undefined ? 90 : high;
  for (var i = 0; i < w * h; i++) grey[i] = 0.299 * soft.data[i * 4] + 0.587 * soft.data[i * 4 + 1] + 0.114 * soft.data[i * 4 + 2];
  var g = function (x, y) { return grey[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]; };
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var gx = g(x + 1, y - 1) + 2 * g(x + 1, y) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x - 1, y) - g(x - 1, y + 1);
    var gy = g(x - 1, y + 1) + 2 * g(x, y + 1) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x, y - 1) - g(x + 1, y - 1);
    mag[y * w + x] = Math.hypot(gx, gy);
    dir[y * w + x] = (Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) + 4) % 4;
  }
  var thin = new Uint8Array(w * h), stack = [], steps = [[1, 0], [1, 1], [0, 1], [-1, 1]];
  var m = function (x, y) { return x < 0 || y < 0 || x >= w || y >= h ? 0 : mag[y * w + x]; };
  for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
    var at = yy * w + xx, d = steps[dir[at]], v = mag[at];
    if (v >= low && v >= m(xx + d[0], yy + d[1]) && v > m(xx - d[0], yy - d[1])) { thin[at] = v >= high ? 2 : 1; if (thin[at] === 2) stack.push(at); }
  }
  var out = blankPicture(w, h, [0, 0, 0, 255]);
  while (stack.length) {
    var s = stack.pop(), sx = s % w, sy = (s - sx) / w;
    if (out.data[s * 4]) continue;
    out.data[s * 4] = out.data[s * 4 + 1] = out.data[s * 4 + 2] = 255;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var nx = sx + dx, ny = sy + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && thin[ny * w + nx]) stack.push(ny * w + nx); }
  }
  return out;
}
/** A mask of everything near one colour, with a soft edge. Use it to key out a green screen or a plain background. */
function colourMask(p, rgb, tolerance, softness) {
  var out = blankPicture(p.width, p.height, [0, 0, 0, 255]), tol = tolerance === undefined ? 60 : tolerance, soft = Math.max(1, softness === undefined ? 30 : softness);
  for (var i = 0; i < p.data.length; i += 4) {
    var far = Math.hypot(p.data[i] - rgb[0], p.data[i + 1] - rgb[1], p.data[i + 2] - rgb[2]);
    out.data[i] = out.data[i + 1] = out.data[i + 2] = 255 * Math.max(0, Math.min(1, (tol + soft - far) / soft));
  }
  return out;
}
/** Makes the masked part see-through. */
function cutOut(p, mask) {
  var out = picCopy(p);
  for (var i = 0; i < out.data.length; i += 4) out.data[i + 3] = p.data[i + 3] * (255 - mask.data[i]) / 255;
  return out;
}
function invertMask(mask) { var out = picCopy(mask); for (var i = 0; i < out.data.length; i += 4) for (var c = 0; c < 3; c++) out.data[i + c] = 255 - mask.data[i + c]; return out; }
/** Grows a mask by so many pixels, or shrinks it with a negative number. */
function growMask(mask, pixels) {
  var r = Math.abs(Math.round(pixels)), w = mask.width, h = mask.height, pick = pixels < 0 ? Math.min : Math.max, cur = mask;
  for (var n = 0; n < r; n++) {
    var next = picCopy(cur);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var v = cur.data[(y * w + x) * 4];
      if (x > 0) v = pick(v, cur.data[(y * w + x - 1) * 4]);
      if (x < w - 1) v = pick(v, cur.data[(y * w + x + 1) * 4]);
      if (y > 0) v = pick(v, cur.data[((y - 1) * w + x) * 4]);
      if (y < h - 1) v = pick(v, cur.data[((y + 1) * w + x) * 4]);
      var at = (y * w + x) * 4; next.data[at] = next.data[at + 1] = next.data[at + 2] = v;
    }
    cur = next;
  }
  return r ? cur : picCopy(mask);
}
/** Lays one picture over another. mode: normal, multiply, screen, overlay, add, darken, lighten, difference. */
function paste(under, over, o) {
  o = o || {};
  var out = picCopy(under), x0 = Math.round(o.x || 0), y0 = Math.round(o.y || 0), opacity = o.opacity === undefined ? 1 : o.opacity;
  var mix = { normal: function (a, b) { return b; }, multiply: function (a, b) { return a * b / 255; }, screen: function (a, b) { return 255 - (255 - a) * (255 - b) / 255; },
    overlay: function (a, b) { return a < 128 ? 2 * a * b / 255 : 255 - 2 * (255 - a) * (255 - b) / 255; }, add: function (a, b) { return Math.min(255, a + b); },
    darken: Math.min, lighten: Math.max, difference: function (a, b) { return Math.abs(a - b); } }[o.mode || 'normal'];
  if (!mix) throw new Error('Unknown blend mode ' + o.mode);
  for (var y = Math.max(0, -y0); y < over.height && y + y0 < under.height; y++) for (var x = Math.max(0, -x0); x < over.width && x + x0 < under.width; x++) {
    var i = (y * over.width + x) * 4, j = ((y + y0) * under.width + x + x0) * 4;
    var sa = over.data[i + 3] / 255 * opacity * (o.mask ? o.mask.data[i] / 255 : 1), da = under.data[j + 3] / 255, a = sa + da * (1 - sa);
    for (var c = 0; c < 3; c++) {
      var mixed = over.data[i + c] * (1 - da) + mix(under.data[j + c], over.data[i + c]) * da;
      if (a) out.data[j + c] = (mixed * sa + under.data[j + c] * da * (1 - sa)) / a;
    }
    out.data[j + 3] = a * 255;
  }
  return out;
}
/** The main colours of a picture, the most used first, as [r, g, b]. */
function paletteOf(p, many) {
  var seen = new Map();
  for (var i = 0; i < p.data.length; i += 4) {
    if (p.data[i + 3] < 128) continue;
    var key = (p.data[i] >> 4) << 8 | (p.data[i + 1] >> 4) << 4 | (p.data[i + 2] >> 4), one = seen.get(key) || [0, 0, 0, 0];
    one[0] += p.data[i]; one[1] += p.data[i + 1]; one[2] += p.data[i + 2]; one[3]++; seen.set(key, one);
  }
  var out = [];
  Array.from(seen.values()).sort(function (a, b) { return b[3] - a[3]; }).forEach(function (c) {
    var rgb = [Math.round(c[0] / c[3]), Math.round(c[1] / c[3]), Math.round(c[2] / c[3])];
    if (out.length < (many || 5) && !out.some(function (o) { return Math.hypot(o[0] - rgb[0], o[1] - rgb[1], o[2] - rgb[2]) < 40; })) out.push(rgb);
  });
  return out;
}
/**
 * The frame between two, at t (0 to 1), following what moved: each block is matched in the other frame, so a moving thing
 * is moved and not shown twice. Use it for smooth slow motion and higher frame rates.
 */
function inbetween(a, b, t, reach) {
  var w = a.width, h = a.height, size = 8, far = reach === undefined ? 12 : reach, out = blankPicture(w, h);
  if (b.width !== w || b.height !== h) throw new Error('Both frames must be the same size.');
  var at = function (p, x, y) { return (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4; };
  var cost = function (bx, by, dx, dy) {
    var sum = 0;
    for (var y = -2; y < size + 2; y += 2) for (var x = -2; x < size + 2; x += 2) {
      var i = at(a, bx + x - Math.round(dx * t), by + y - Math.round(dy * t)), j = at(b, bx + x + Math.round(dx * (1 - t)), by + y + Math.round(dy * (1 - t)));
      sum += Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]);
    }
    return sum;
  };
  for (var by = 0; by < h; by += size) for (var bx = 0; bx < w; bx += size) {
    var best = [0, 0], score = cost(bx, by, 0, 0);
    for (var step = Math.max(1, far >> 1); step >= 1; step >>= 1) {
      var from = best;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var v = [from[0] + dx * step, from[1] + dy * step];
        if (Math.abs(v[0]) > far || Math.abs(v[1]) > far) continue;
        var c = cost(bx, by, v[0], v[1]) + (Math.abs(v[0]) + Math.abs(v[1])) * 4;
        if (c < score) { score = c; best = v; }
      }
    }
    for (var y = by; y < Math.min(h, by + size); y++) for (var x = bx; x < Math.min(w, bx + size); x++) {
      var i = at(a, x - Math.round(best[0] * t), y - Math.round(best[1] * t)), j = at(b, x + Math.round(best[0] * (1 - t)), y + Math.round(best[1] * (1 - t))), o = (y * w + x) * 4;
      for (var k = 0; k < 4; k++) out.data[o + k] = a.data[i + k] * (1 - t) + b.data[j + k] * t;
    }
  }
  return out;
}
/** Evens out brightness that jumps from frame to frame. */
function deflicker(frames, around) {
  var mean = frames.map(function (f) { var s = 0; for (var i = 0; i < f.data.length; i += 4) s += 0.299 * f.data[i] + 0.587 * f.data[i + 1] + 0.114 * f.data[i + 2]; return s / (f.data.length / 4); });
  var r = around || 4;
  return frames.map(function (f, n) {
    var list = mean.slice(Math.max(0, n - r), n + r + 1), want = list.reduce(function (s, v) { return s + v; }, 0) / list.length, k = mean[n] ? want / mean[n] : 1, out = picCopy(f);
    for (var i = 0; i < out.data.length; i += 4) for (var c = 0; c < 3; c++) out.data[i + c] = f.data[i + c] * k;
    return out;
  });
}
`;
export const IMAGE_NAMES = ['blankPicture', 'readPicture', 'savePicture', 'resizePicture', 'cropPicture', 'turnPicture', 'adjust', 'matchColours', 'blurPicture', 'sharpenPicture', 'findEdges', 'colourMask', 'cutOut', 'invertMask', 'growMask', 'paste', 'paletteOf', 'inbetween', 'deflicker'] as const;
