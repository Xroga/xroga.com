/**
 * xroga-media, written into a build that imports it: making pictures, sound and video in steps without paying or waiting
 * twice. From ComfyUI: a step is known by what goes into it, so only what depends on a change is made again. From Cog: a
 * job has one ending, and what arrives after it does not count. From Diffusers: work is cut to the memory there is. The
 * code is Xroga's; none of those run here, and no model comes with it.
 */
export const MEDIA = String.raw`
/**
 * const { out, made } = await makeAll({
 *   words: { with: { text } , make: ({ with: w }) => writeScript(w.text) },
 *   voice: { from: ['words'], with: { speaker: 'Ada' }, make: ({ from }) => speak(from.words) },
 *   film:  { from: ['words', 'voice'], make: ({ from, signal }) => render(from) },
 *   mp4:   { from: ['film'], make: ({ from }) => toMp4(from.film) } }, { cache: browserCache('studio') });
 * Changing only the speaker makes voice, film and mp4 again, and keeps words. Steps that need nothing from each other run
 * at the same time. A file missing from the cache is made again from what is still there. version: 2 on a step whose code
 * changed makes it again; fresh: true makes it every time. from can be ({ with: w }) => w.fast ? ['draft'] : ['full'], and
 * the other one is never made. uses: 'gpu' with { room: { gpu: 1 } } lets only that many such steps work at the same time.
 */
async function mediaDigest(value) {
  var parts = [], blobs = [];
  var walk = function (v) {
    if (v === undefined) { parts.push('u'); return; }
    if (v && typeof v === 'object' && typeof v.arrayBuffer === 'function') { parts.push('b' + (v.type || '') + '#' + blobs.length); blobs.push(v.arrayBuffer()); return; }
    if (v instanceof ArrayBuffer) { parts.push('a#' + blobs.length); blobs.push(Promise.resolve(v)); return; }
    if (ArrayBuffer.isView(v)) { parts.push('a#' + blobs.length); blobs.push(Promise.resolve(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))); return; }
    if (v instanceof Date) { parts.push('d' + v.getTime()); return; }
    if (Array.isArray(v)) { parts.push('['); v.forEach(function (one) { walk(one); parts.push(','); }); parts.push(']'); return; }
    if (v && typeof v === 'object') { parts.push('{'); Object.keys(v).sort().forEach(function (k) { parts.push(JSON.stringify(k) + ':'); walk(v[k]); parts.push(','); }); parts.push('}'); return; }
    parts.push(typeof v + JSON.stringify(v));
  };
  walk(value);
  var hash = async function (bytes) {
    // A page opened over plain http has no crypto.subtle; four mixed lanes tell parts apart well enough there.
    if (!crypto.subtle) return [1, 2, 3, 4].map(function (lane) { var b = new Uint8Array(bytes), h = 2166136261 ^ Math.imul(lane, 2654435761); for (var i = 0; i < b.length; i++) { h = Math.imul(h ^ b[i], 16777619 + lane * 2); h ^= h >>> 13; } return ((h ^ b.length) >>> 0).toString(16).padStart(8, '0'); }).join('');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  };
  var inside = [];
  for (var i = 0; i < blobs.length; i++) inside.push(await hash(await blobs[i]));
  return hash(new TextEncoder().encode(parts.join('') + inside.join('')));
}

function memoryCache(limitBytes) {
  var held = new Map(), limit = limitBytes || 200e6, size = 0;
  var weigh = function (v) { return v && v.size !== undefined && typeof v.size === 'number' ? v.size : v && v.byteLength !== undefined ? v.byteLength : 1000; };
  return {
    get: async function (key) { if (!held.has(key)) return undefined; var one = held.get(key); held.delete(key); held.set(key, one); return one; },
    set: async function (key, value) {
      if (held.has(key)) size -= weigh(held.get(key).value);
      held.delete(key); held.set(key, { value: value }); size += weigh(value);
      // What was not used for longest goes first.
      while (size > limit && held.size > 1) { var first = held.keys().next().value; size -= weigh(held.get(first).value); held.delete(first); }
    }
  };
}

/** Kept in this browser (IndexedDB), so finished parts are still there after a reload. */
function browserCache(name, limitBytes) {
  var limit = limitBytes || 500e6, opened;
  var open = function () {
    opened = opened || new Promise(function (done, fail) {
      var asked = indexedDB.open('media-' + (name || 'app'), 1);
      asked.onupgradeneeded = function () { asked.result.createObjectStore('parts'); asked.result.createObjectStore('uses'); };
      asked.onsuccess = function () { done(asked.result); }; asked.onerror = function () { opened = null; fail(asked.error); };
    });
    return opened;
  };
  var result = function (request) { return new Promise(function (done, fail) { request.onsuccess = function () { done(request.result); }; request.onerror = function () { fail(request.error); }; }); };
  var weigh = function (v) { return v && typeof v.size === 'number' ? v.size : v && v.byteLength !== undefined ? v.byteLength : 1000; };
  return {
    get: async function (key) {
      var t = (await open()).transaction(['parts', 'uses'], 'readwrite'), one = await result(t.objectStore('parts').get(key));
      if (one) t.objectStore('uses').put({ at: Date.now(), size: weigh(one.value) }, key);
      return one;
    },
    set: async function (key, value) {
      var db = await open(), t = db.transaction(['parts', 'uses'], 'readwrite'), uses = t.objectStore('uses'), parts = t.objectStore('parts');
      parts.put({ value: value }, key); uses.put({ at: Date.now(), size: weigh(value) }, key);
      var keys = await result(uses.getAllKeys()), all = await result(uses.getAll()), total = all.reduce(function (sum, one) { return sum + one.size; }, 0);
      keys.map(function (k, i) { return { key: k, at: all[i].at, size: all[i].size }; }).filter(function (one) { return one.key !== key; }).sort(function (a, b) { return a.at - b.at; })
        .forEach(function (one) { if (total > limit) { parts.delete(one.key); uses.delete(one.key); total -= one.size; } });
      return new Promise(function (done, fail) { t.oncomplete = function () { done(); }; t.onerror = t.onabort = function () { fail(t.error); }; });
    }
  };
}

async function makeAll(steps, options) {
  var o = options || {}, cache = o.cache || memoryCache(), signal = o.signal, out = {}, made = [], kept = [], doing = {}, names = Object.keys(steps), chosen = {}, room = {}, line = {};
  var fromOf = function (name) { return chosen[name] = chosen[name] || (typeof steps[name].from === 'function' ? steps[name].from({ with: steps[name].with }) : steps[name].from) || []; };
  Object.keys(o.room || {}).forEach(function (kind) { room[kind] = o.room[kind]; line[kind] = []; });
  /** Waits for its turn; whoever leaves lets exactly one in. */
  var turn = async function (kind) {
    if (room[kind] === undefined) return function () { /* there is no limit */ };
    if (room[kind] > 0) room[kind]--; else await new Promise(function (go) { line[kind].push(go); });
    return function () { var next = line[kind].shift(); if (next) next(); else room[kind]++; };
  };
  var visit = function (name, path) {
    if (!steps[name]) throw new Error('"' + path[path.length - 1] + '" is made from "' + name + '", which is not a step');
    if (path.indexOf(name) >= 0) throw new Error('These steps go round in a circle: ' + path.slice(path.indexOf(name)).concat(name).join(' > '));
    fromOf(name).forEach(function (one) { visit(one, path.concat(name)); });
  };
  names.forEach(function (name) { visit(name, []); });
  // A step's mark is what goes into it: its own settings, and the marks of what it is made from.
  var marks = {}, mark = function (name) {
    return marks[name] = marks[name] || Promise.all(fromOf(name).map(mark)).then(function (from) {
      return mediaDigest([name, steps[name].version || 1, steps[name].with, from, steps[name].fresh ? Math.random() : 0]);
    });
  };
  var get = function (name) {
    return doing[name] = doing[name] || (async function () {
      var step = steps[name], key = await mark(name);
      // A cache that cannot be read or is full costs time, never the result.
      var held = step.fresh ? undefined : await Promise.resolve(cache.get(key)).catch(function () { return undefined; });
      if (held) { kept.push(name); return out[name] = held.value; }
      // One that failed does not leave the others running unseen: all are waited for, then the first fault is raised.
      var settled = await Promise.allSettled(fromOf(name).map(get)), bad = settled.filter(function (one) { return one.status === 'rejected'; })[0];
      if (bad) throw bad.reason;
      if (signal && signal.aborted) throw signal.reason || new Error('Stopped');
      var from = {}; fromOf(name).forEach(function (one, i) { from[one] = settled[i].value; });
      var leave = await turn(step.uses), value;
      try {
        if (signal && signal.aborted) throw signal.reason || new Error('Stopped');
        if (o.onStep) o.onStep(name, 'started');
        value = await step.make({ from: from, with: step.with, signal: signal, key: key });
      } finally { leave(); }
      if (signal && signal.aborted) throw signal.reason || new Error('Stopped');
      if (value === undefined) throw new Error('"' + name + '" gave nothing back');
      made.push(name); out[name] = value;
      await Promise.resolve(cache.set(key, value)).catch(function (error) { if (o.onStep) o.onStep(name, 'not kept: ' + error.message); });
      if (o.onStep) o.onStep(name, 'done');
      return value;
    })();
  };
  // Only what is wanted is made; without a list, everything that nothing else is made from.
  var wanted = o.want || names.filter(function (name) { return !names.some(function (other) { return fromOf(other).indexOf(name) >= 0; }); });
  var all = await Promise.allSettled(wanted.map(get)), fault = all.filter(function (one) { return one.status === 'rejected'; })[0];
  if (fault) throw Object.assign(fault.reason instanceof Error ? fault.reason : new Error(String(fault.reason)), { made: made, kept: kept });
  return { out: out, made: made, kept: kept };
}

/**
 * Work a paid service does while you wait. const jobs = createJobs({ start: ({ input, key }) => post(input, key), // gives the service's own id
 *   look: ({ job }) => ({ status: 'working', progress: 0.4 }) | { status: 'done', output } | { status: 'failed', error }, stop: ({ job }) => ... });
 * await jobs.run('film-3', input) asks once. After a reload the same call looks at the job there is and does not order it
 * again. An order whose answer was lost is "unknown", never ordered twice on its own: jobs.forget(id) allows a new one.
 */
function createJobs(service, options) {
  var o = options || {}, prefix = 'job:' + (o.name || 'media') + ':', kept = o.storage || (typeof localStorage === 'undefined' ? null : localStorage), memory = {}, going = {}, halted = {};
  var read = function (id) { var text = kept ? kept.getItem(prefix + id) : memory[id]; return text ? JSON.parse(text) : null; };
  var write = function (job) { var text = JSON.stringify(job); if (kept) kept.setItem(prefix + job.id, text); else memory[job.id] = text; if (o.onChange) o.onChange(JSON.parse(text)); return job; };
  var OVER = { done: 1, failed: 1, stopped: 1 };
  // Services say the same thing in many words; a finished job must not be followed for ever because it said "succeeded".
  var WORDS = { done: 'done success succeed succeeded successful complete completed finished ready', failed: 'failed fail failure error errored rejected expired timeout timed_out moderated', stopped: 'stopped stop cancelled canceled aborted' };
  var said = function (seen) { var word = String((seen && seen.status) || '').trim().toLowerCase().replace(/[\s-]+/g, '_'); return Object.keys(WORDS).filter(function (name) { return WORDS[name].split(' ').indexOf(word) >= 0; })[0] || word; };
  /** The first ending stands. Whatever is heard later is not taken. */
  var end = function (id, status, more) { var job = read(id); if (!job || OVER[job.status]) return job; return write(Object.assign(job, { status: status, ended: Date.now() }, more)); };
  var pause = function (ms) { return new Promise(function (done) { setTimeout(done, ms); }); };
  var follow = async function (id) {
    var every = o.everyMs || 2000, misses = 0;
    for (;;) {
      var job = read(id);
      if (!job || OVER[job.status]) return job;
      var seen;
      try { seen = await service.look({ job: job.job, id: id }); misses = 0; }
      catch (error) {
        // Not reaching the service says nothing about the job, so it is not called failed.
        if (error && (error.status === 404 || error.status === 410)) return end(id, 'failed', { error: 'The service no longer knows this job' });
        misses++;
        if (misses >= (o.misses || 20)) throw Object.assign(new Error('The service cannot be reached. The job may still be running; call run again to go on.'), { job: read(id) });
        await pause(Math.min(every * Math.pow(1.5, misses), 30000)); continue;
      }
      var word = said(seen);
      if (word === 'done') return end(id, 'done', { output: seen.output, progress: 1 });
      if (word === 'failed' || word === 'stopped') return end(id, word, { error: seen.error || '' });
      job = read(id);
      if (job && !OVER[job.status] && seen.progress !== undefined && !(seen.progress < job.progress)) write(Object.assign(job, { progress: seen.progress }));
      await pause(every);
    }
  };
  return {
    get: read,
    run: function (id, input) {
      return going[id] = going[id] || (async function () {
        var asked = await mediaDigest(input), job = read(id);
        if (job && job.asked !== asked) throw new Error('The job "' + id + '" was already ordered with other input. Use another name for a new one.');
        if (job && job.status === 'ordering') job = write(Object.assign(job, { status: 'unknown', error: 'The order was sent and its answer was lost. Look at the service before ordering again.' }));
        if (job && job.status !== 'working') return job;
        if (!job) {
          // Stopped before the order went out: nothing is ordered, so nothing is paid.
          if (halted[id]) return write({ id: id, asked: asked, status: 'stopped', progress: 0, started: Date.now(), ended: Date.now() });
          write({ id: id, asked: asked, status: 'ordering', progress: 0, started: Date.now() });
          var given;
          try { given = await service.start({ input: input, key: id + '-' + asked.slice(0, 16) }); }
          catch (error) {
            // A clear refusal is an ending; a lost answer is not.
            var status = Number(error && error.status) || 0;
            return status >= 400 && status < 500 && status !== 408 ? end(id, 'failed', { error: String(error.message || error) }) : write(Object.assign(read(id), { status: 'unknown', error: 'The order was sent and its answer was lost: ' + String((error && error.message) || error) }));
          }
          job = read(id);
          if (OVER[job.status]) { if (service.stop) await Promise.resolve(service.stop({ job: given, id: id })).catch(function () { /* told, not waited on */ }); return job; }
          write(Object.assign(job, { status: 'working', job: given }));
        }
        return follow(id);
      })().finally(function () { delete going[id]; delete halted[id]; });
    },
    /** What the service says on its own, by a webhook or a stream, in the form look gives. The first ending stands, and progress never goes back. */
    heard: function (id, seen) {
      var job = read(id);
      if (!job || OVER[job.status]) return false;
      var word = said(seen);
      if (word === 'done') end(id, 'done', { output: seen.output, progress: 1 });
      else if (word === 'failed' || word === 'stopped') end(id, word, { error: seen.error || '' });
      else if (seen.progress > job.progress) write(Object.assign(job, { progress: seen.progress }));
      return true;
    },
    stop: async function (id) { var job = read(id); if (!job && going[id]) { halted[id] = true; return true; } if (!job || OVER[job.status]) return false; end(id, 'stopped'); if (job.job !== undefined && service.stop) await service.stop({ job: job.job, id: id }); return true; },
    forget: function (id) { if (kept) kept.removeItem(prefix + id); else delete memory[id]; }
  };
}

/** What this device can do, measured and not guessed. gpu is false when there is none that can be used. */
async function deviceRoom() {
  var gpu = false, side = 4096;
  try { var adapter = navigator.gpu && await navigator.gpu.requestAdapter(); if (adapter) { side = adapter.limits.maxTextureDimension2D; gpu = { side: side, buffer: adapter.limits.maxBufferSize, half: adapter.features.has('shader-f16') }; } } catch (e) { /* no gpu to use */ }
  var memory = navigator.deviceMemory || 0;
  // A tile that is small enough for the device: more memory, larger tiles, fewer seams to work across.
  return { gpu: gpu, memoryGb: memory, cores: navigator.hardwareConcurrency || 1, tile: Math.min(side, gpu ? (memory >= 8 ? 1024 : 768) : memory >= 8 ? 512 : 256) };
}

/**
 * A large picture worked on in pieces, so it does not have to be made smaller to fit. work gets a canvas and gives back one
 * of the same shape (or larger by the same factor everywhere, as an upscaler does). Pieces overlap and only their middles are kept, which
 * hides the seams. When the device runs out of memory the pieces get smaller and it goes on; the size of the result never does.
 */
async function eachTile(source, work, options) {
  var o = options || {}, width = source.width, height = source.height, tile = o.tile || (await deviceRoom()).tile, smallest = o.smallest || 64, retries = 0;
  var canvas = function (w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; if (!c.getContext('2d')) throw new Error('This browser cannot hold a picture of ' + w + ' by ' + h); return c; };
  var full = function (error) { return error instanceof RangeError || /out of memory|memory|allocation|device.*lost|OOM/i.test(String((error && error.message) || error)); };
  for (;;) {
    var overlap = Math.min(o.overlap === undefined ? 32 : o.overlap, Math.floor(tile / 4)), step = tile - overlap * 2, result = null, factor = 1, done = 0, count = Math.ceil(width / step) * Math.ceil(height / step);
    try {
      for (var y = 0; y < height; y += step) for (var x = 0; x < width; x += step) {
        if (o.signal && o.signal.aborted) throw o.signal.reason || new Error('Stopped');
        var left = Math.max(0, x - overlap), top = Math.max(0, y - overlap), right = Math.min(width, x + step + overlap), bottom = Math.min(height, y + step + overlap);
        var piece = canvas(right - left, bottom - top);
        piece.getContext('2d').drawImage(source, left, top, piece.width, piece.height, 0, 0, piece.width, piece.height);
        var back = await work(piece, { x: left, y: top, index: done, count: count });
        if (!result) { factor = back.width / piece.width; result = canvas(Math.round(width * factor), Math.round(height * factor)); }
        if (Math.abs(back.width - piece.width * factor) > 1 || Math.abs(back.height - piece.height * factor) > 1) throw new Error('Every piece must come back at the same scale');
        var w = Math.min(step, width - x), h = Math.min(step, height - y);
        result.getContext('2d').drawImage(back, (x - left) * factor, (y - top) * factor, w * factor, h * factor, x * factor, y * factor, w * factor, h * factor);
        done++;
        if (o.onProgress) o.onProgress(done / count);
      }
      return { canvas: result, tile: tile, retries: retries };
    } catch (error) {
      if (!full(error) || tile / 2 < smallest) throw full(error) ? Object.assign(new Error('This device does not have the memory for it, even in pieces of ' + tile + '. Nothing was made smaller.'), { cause: error }) : error;
      tile = Math.floor(tile / 2); retries++;
      if (o.onSmaller) o.onSmaller(tile);
    }
  }
}

/**
 * Changes only the marked part of a picture. marks is a canvas of the same size, painted where the change belongs. work gets
 * { picture, mask }: the marked part with some room around it, cut out at full detail, and white on black where to change; it gives
 * back a picture of the same shape. Outside the marks not one pixel changes, which a service that redraws the whole picture cannot promise.
 * const made = await editPart(photo, marks, ({ picture, mask }) => service(picture, mask, 'a red door'), { sizes: [[1024, 1024], [1536, 1024]] });
 * sizes are those the service takes; soft (8) is how many pixels inside the marks the new part blends over.
 */
async function editPart(source, marks, work, options) {
  var o = options || {}, width = source.width, height = source.height;
  if (marks.width !== width || marks.height !== height) throw new Error('The marks must be as large as the picture');
  var canvas = function (w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; if (!c.getContext('2d')) throw new Error('This browser cannot hold a picture of ' + w + ' by ' + h); return c; };
  var pixels = function (picture, x, y, w, h) { var c = canvas(w, h); c.getContext('2d').drawImage(picture, x, y, w, h, 0, 0, w, h); return c.getContext('2d').getImageData(0, 0, w, h); };
  var strength = function (data, at) { return Math.max(data[at], data[at + 1], data[at + 2]) * data[at + 3] / 65025; };
  var drawn = pixels(marks, 0, 0, width, height).data, left = width, top = height, right = 0, bottom = 0;
  for (var y = 0; y < height; y++) for (var x = 0; x < width; x++) if (strength(drawn, (y * width + x) * 4) > 0.02) { if (x < left) left = x; if (x >= right) right = x + 1; if (y < top) top = y; if (y >= bottom) bottom = y + 1; }
  if (right <= left) throw new Error('Nothing is marked in the picture');
  var room = o.room === undefined ? Math.max(32, Math.round(Math.max(right - left, bottom - top) / 4)) : o.room;
  var w = Math.min(width, right - left + room * 2), h = Math.min(height, bottom - top + room * 2), size = null;
  (o.sizes || []).forEach(function (one) { var off = function (s) { return Math.abs(Math.log(s[0] / s[1] / (w / h))); }; if (!size || off(one) < off(size)) size = one; });
  // Made wider or higher until it has the shape the service takes, as far as the picture goes.
  if (size) { var shape = size[0] / size[1]; if (w / h > shape) h = Math.min(height, Math.round(w / shape)); else w = Math.min(width, Math.round(h * shape)); }
  var px = Math.max(0, Math.min(width - w, Math.round((left + right - w) / 2))), py = Math.max(0, Math.min(height - h, Math.round((top + bottom - h) / 2)));
  var cut = pixels(marks, px, py, w, h), far = new Float32Array(w * h), deepest = 0, i;
  var plain = canvas(w, h), white = plain.getContext('2d').createImageData(w, h);
  for (i = 0; i < w * h; i++) { var on = strength(cut.data, i * 4), v = Math.round(on * 255); far[i] = on > 0.02 ? 1e6 : 0; white.data[i * 4] = white.data[i * 4 + 1] = white.data[i * 4 + 2] = v; white.data[i * 4 + 3] = 255; }
  plain.getContext('2d').putImageData(white, 0, 0);
  var picture = canvas(size ? size[0] : w, size ? size[1] : h), mask = canvas(picture.width, picture.height);
  picture.getContext('2d').drawImage(source, px, py, w, h, 0, 0, picture.width, picture.height);
  mask.getContext('2d').drawImage(plain, 0, 0, w, h, 0, 0, mask.width, mask.height);
  var back = await work({ picture: picture, mask: mask, x: px, y: py, width: w, height: h });
  if (!back || !back.width || Math.abs(Math.log(back.width / back.height / (picture.width / picture.height))) > 0.03) throw new Error('The changed part must come back in the shape it was sent: ' + picture.width + ' by ' + picture.height);
  // How deep each marked pixel lies, so that the new part fades in inside the marks and never beyond them.
  for (i = 0; i < w * h; i++) if (far[i]) { if (i % w) far[i] = Math.min(far[i], far[i - 1] + 1); if (i >= w) far[i] = Math.min(far[i], far[i - w] + 1); }
  for (i = w * h - 1; i >= 0; i--) if (far[i]) { if ((i + 1) % w) far[i] = Math.min(far[i], far[i + 1] + 1); if (i < w * (h - 1)) far[i] = Math.min(far[i], far[i + w] + 1); if (far[i] > deepest) deepest = far[i]; }
  var soft = Math.max(1, Math.min(o.soft === undefined ? 8 : o.soft, deepest)), fitted = canvas(w, h);
  fitted.getContext('2d').drawImage(back, 0, 0, back.width, back.height, 0, 0, w, h);
  var made = fitted.getContext('2d').getImageData(0, 0, w, h).data, result = canvas(width, height), draw = result.getContext('2d');
  draw.drawImage(source, 0, 0, width, height, 0, 0, width, height);
  var part = draw.getImageData(px, py, w, h);
  for (i = 0; i < w * h; i++) if (far[i]) { var share = Math.min(1, far[i] / soft) * Math.min(1, strength(cut.data, i * 4)); for (var c = i * 4; c < i * 4 + 4; c++) part.data[c] = Math.round(part.data[c] * (1 - share) + made[c] * share); }
  draw.putImageData(part, px, py);
  return result;
}

/**
 * A PNG that carries how it was made, as ComfyUI's do: save withRecipe(png, { prompt, seed, size }), and when that picture is
 * dropped on the page again, await readRecipe(file) gives the settings back, so it can be made again or varied. Of a
 * picture from another tool it gives the texts it holds ({ prompt, workflow, parameters }), and null when there are none.
 * Whoever gets the picture can read the recipe: never put a key or a person's details in it.
 */
var PNG_START = [137, 80, 78, 71, 13, 10, 26, 10], RECIPE = 'recipe';
function pngParts(bytes) {
  if (!PNG_START.every(function (one, i) { return bytes[i] === one; })) return null;
  var parts = [], view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (var at = 8; at + 12 <= bytes.length;) {
    var size = view.getUint32(at), end = at + 12 + size;
    if (end > bytes.length) return null;
    parts.push({ at: at, end: end, type: String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]), body: bytes.subarray(at + 8, at + 8 + size) });
    at = end;
  }
  return parts;
}
async function pngText(part) {
  var body = part.body, stop = body.indexOf(0), name = new TextDecoder('latin1').decode(body.subarray(0, stop));
  if (part.type === 'tEXt') return [name, new TextDecoder('latin1').decode(body.subarray(stop + 1))];
  var packed = part.type === 'zTXt' || body[stop + 1] === 1, from = stop + 2;
  if (part.type === 'iTXt') from = body.indexOf(0, body.indexOf(0, stop + 3) + 1) + 1;
  var text = body.subarray(from);
  if (packed) {
    // A small file can unpack into a huge one, so reading stops at 20 MB.
    var reader = new Blob([text]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), got = [], size = 0;
    for (var one = await reader.read(); !one.done; one = await reader.read()) { size += one.value.length; if (size > 20e6) { await reader.cancel(); return [name, '']; } got.push(one.value); }
    text = new Uint8Array(await new Blob(got).arrayBuffer());
  }
  return [name, new TextDecoder(part.type === 'iTXt' ? 'utf-8' : 'latin1').decode(text)];
}
async function withRecipe(png, recipe) {
  var bytes = new Uint8Array(await png.arrayBuffer()), parts = pngParts(bytes);
  if (!parts) throw new Error('Only a PNG can carry its recipe');
  var body = new TextEncoder().encode('iTXt' + RECIPE + '\0\0\0\0\0' + JSON.stringify(recipe)), chunk = new Uint8Array(body.length + 8), view = new DataView(chunk.buffer), crc = -1;
  for (var i = 0; i < body.length; i++) { crc ^= body[i]; for (var bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  view.setUint32(0, body.length - 4); chunk.set(body, 4); view.setUint32(body.length + 4, (crc ^ -1) >>> 0);
  var out = [bytes.subarray(0, 8)];
  for (var p = 0; p < parts.length; p++) {
    if (parts[p].type === 'IEND') out.push(chunk);
    // One made from another picture has its own recipe, not both.
    if (parts[p].type !== 'iTXt' || (await pngText(parts[p]))[0] !== RECIPE) out.push(bytes.subarray(parts[p].at, parts[p].end));
  }
  return new Blob(out, { type: 'image/png' });
}
async function readRecipe(file) {
  var parts = pngParts(new Uint8Array(await file.arrayBuffer())), texts = {};
  if (!parts) return null;
  for (var i = 0; i < parts.length; i++) if (/^(tEXt|iTXt|zTXt)$/.test(parts[i].type)) { var one = await pngText(parts[i]).catch(function () { return null; }); if (one) Object.defineProperty(texts, one[0], { value: one[1], enumerable: true, configurable: true }); }
  var read = function (text) { try { return JSON.parse(text); } catch (error) { return text; } };
  if (Object.prototype.hasOwnProperty.call(texts, RECIPE)) return read(texts[RECIPE]);
  var found = {}; ['prompt', 'workflow', 'parameters'].forEach(function (name) { if (Object.prototype.hasOwnProperty.call(texts, name)) found[name] = read(texts[name]); });
  return Object.keys(found).length ? found : null;
}
/**
 * Where a picture of a document shows what points at a person. words are what a text reader gave, each with its place: [{ text, bbox: { x0, y0, x1, y1 } }] as tesseract.js returns in data.words.
 * Gives boxes { x, y, width, height, what }. Mail addresses, phone, card, bank and US social security numbers, and the names you pass; a reader that misses a word leaves it in the picture, so show the result before it is shared.
 */
function privateBoxes(words, options) {
  const o = options || {}, list = words.filter((w) => w.bbox && String(w.text).trim()).slice().sort((a, b) => a.bbox.y0 - b.bbox.y0), lines = [];
  list.forEach((w) => { const mid = (w.bbox.y0 + w.bbox.y1) / 2, line = lines.find((l) => mid >= l.top && mid <= l.bottom); if (line) line.words.push(w); else lines.push({ top: w.bbox.y0, bottom: w.bbox.y1, words: [w] }); });
  const luhn = (v) => v.split('').reverse().reduce((n, d, i) => n + (i % 2 ? (d > 4 ? d * 2 - 9 : d * 2) : Number(d)), 0) % 10 === 0;
  const finds = [[/[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}.-]{1,190}\.\p{L}{2,24}/gu, 'mail address'], [/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, 'account number'], [/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g, 'card number', (hit) => luhn(hit.replace(/\D/g, ''))], [/\b\d{3}-\d{2}-\d{4}\b/g, 'identity number'], [/(?<![\w.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,5}(?:[ .-]\d{2,5}){1,4}(?![\w.])|(?<![\w.])\+\d{8,15}(?!\w)/g, 'phone number', (hit) => { const n = hit.replace(/\D/g, '').length; return n >= 8 && n <= 15 && !/^\d{4}-\d{2}-\d{2}/.test(hit) && !/^\d{1,2}[.-]\d{1,2}[.-]\d{4}$/.test(hit); }]];
  (o.names || []).filter((n) => String(n).trim().length > 1).forEach((name) => finds.push([new RegExp('(?<![\\p{L}\\p{N}])' + String(name).replace(/[.*+?^$()|[\]{}\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'giu'), 'name']));
  const boxes = [];
  lines.forEach((line) => {
    line.words.sort((a, b) => a.bbox.x0 - b.bbox.x0); let text = ''; const at = line.words.map((w) => { const from = text.length + (text ? 1 : 0); text += (text ? ' ' : '') + w.text; return [from, text.length]; });
    finds.forEach(([pattern, what, keep]) => { for (const hit of text.matchAll(pattern)) { if (keep && !keep(hit[0])) continue; const parts = line.words.filter((w, i) => at[i][0] < hit.index + hit[0].length && at[i][1] > hit.index).map((w) => w.bbox); const x = Math.min(...parts.map((b) => b.x0)), y = Math.min(...parts.map((b) => b.y0)), pad = o.pad === undefined ? 2 : o.pad; boxes.push({ x: x - pad, y: y - pad, width: Math.max(...parts.map((b) => b.x1)) - x + 2 * pad, height: Math.max(...parts.map((b) => b.y1)) - y + 2 * pad, what }); } });
  });
  return boxes;
}

/** A copy of a picture with the boxes painted over for good (blur and pixels can be undone). Saving it anew also drops the camera's notes, such as the place. source: File, Blob or anything a canvas can draw. */
async function blackOut(source, boxes, options) {
  const o = options || {}, made = source instanceof Blob, picture = made ? await createImageBitmap(source) : source, width = picture.width, height = picture.height;
  const canvas = new OffscreenCanvas(width, height), pen = canvas.getContext('2d');
  pen.drawImage(picture, 0, 0); pen.fillStyle = o.color || '#000';
  (boxes || []).forEach((b) => pen.fillRect(Math.floor(b.x), Math.floor(b.y), Math.ceil(b.width) + 1, Math.ceil(b.height) + 1));
  if (made) picture.close();
  return canvas.convertToBlob({ type: o.type || 'image/png', quality: o.quality || 0.92 });
}
`;

export const MEDIA_NAMES = ['privateBoxes', 'blackOut', 'makeAll', 'memoryCache', 'browserCache', 'createJobs', 'deviceRoom', 'eachTile', 'editPart', 'withRecipe', 'readRecipe'] as const;
