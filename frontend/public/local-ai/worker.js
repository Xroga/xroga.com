/**
 * Runs trained models on the person's own device. This file is served with its own policy: it may run WebAssembly and
 * read model files from their public source, and nothing else. It holds no sign-in, is never given one, and sends nothing
 * anywhere: every request it makes is a plain download. The Workspace page keeps its stricter policy.
 */
import { MODELS } from './models.js';
import { breaths, checksum, halfToNumber, loudnesses, noise, numberToHalf, people, planes, sized, sound, spectrum, tiles, turnsOf, WHO } from './maths.js';

const ENGINE = [
  ['ort', 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs', '329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379'],
  ['glue', 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.mjs', '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302'],
  ['wasm', 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm', 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec'],
  ['kit', 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.web.min.js', 'ecaf2c7dce4bcbe882d1ec6e67c2f537720e0e47169e5f7e60f2c019fba91682'],
];
const STORE = 'xroga-local-ai-1', PART = 32 * 1024 * 1024;
let tell = () => {};
const address = (model, path) => `https://huggingface.co/${model.repo}/resolve/${model.revision}/${path}`;
const sha = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

/** Files are kept in parts, so an interrupted download goes on where it stopped. */
const hasFile = async (store, url) => Boolean(await store.match(partOf(url, 'done')));
const partOf = (url, n) => `${url}?xroga=${n}`;
async function fetchFile(url, size, sum, onBytes) {
  const store = await caches.open(STORE);
  if (await hasFile(store, url)) return store;
  const count = Math.max(1, Math.ceil(size / PART));
  let next = 0;
  const work = async () => {
    for (let n = next++; n < count; n = next++) {
      const from = n * PART, to = Math.min(size, from + PART) - 1, key = partOf(url, n);
      if (await store.match(key)) { onBytes(to - from + 1); continue; }
      for (let attempt = 0; ; attempt += 1) {
        let got = 0;
        try {
          const response = await fetch(url, count > 1 ? { headers: { Range: `bytes=${from}-${to}` } } : {});
          if (!response.ok || !response.body || (count > 1 && response.status !== 206)) throw new Error(`The model source answered ${response.status}.`);
          const reader = response.body.getReader(), chunks = [];
          for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(value.length); }
          if (got !== to - from + 1) throw new Error('A part arrived incomplete.');
          await store.put(key, new Response(new Blob(chunks)));
          break;
        } catch (error) {
          onBytes(-got);
          if (error?.name === 'QuotaExceededError') throw new Error('This device has no room left for the model. Free some space and ask again.');
          if (attempt === 3) throw new Error(`The model could not be downloaded: ${error.message} What arrived is kept, so asking again goes on from there.`);
          await new Promise(resolve => { setTimeout(resolve, 600 * 2 ** attempt); });
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, count) }, work));
  if (sum) {
    const check = checksum();
    for (let n = 0; n < count; n += 1) check.add(new Uint8Array(await (await store.match(partOf(url, n))).arrayBuffer()));
    if (check.end() !== sum) { for (let n = 0; n < count; n += 1) await store.delete(partOf(url, n)); throw new Error('A downloaded model file did not match its checksum and was thrown away.'); }
  }
  await store.put(partOf(url, 'done'), new Response(String(size)));
  return store;
}
async function blobOf(url, size) {
  const store = await caches.open(STORE), parts = [];
  for (let n = 0; n < Math.max(1, Math.ceil(size / PART)); n += 1) { const part = await store.match(partOf(url, n)); if (!part) throw new Error('A model file is missing. Ask again to download it.'); parts.push(await part.blob()); }
  return new Blob(parts);
}

/** Which files of a model this device uses: the half-precision one with a graphics chip that can, else the small whole-number one. */
let device;
async function deviceOf() {
  if (device) return device;
  let adapter;
  try { adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); } catch { /* No graphics access here. */ }
  device = { gpu: Boolean(adapter), half: Boolean(adapter?.features.has('shader-f16')), buffer: adapter?.limits.maxBufferSize ?? 0, memory: navigator.deviceMemory ?? 4, cores: navigator.hardwareConcurrency ?? 4 };
  return device;
}
async function filesOf(id) {
  const { gpu, half } = await deviceOf(), files = MODELS[id].files, both = ['fp16', 'quantized'].every(kind => files.some(([path]) => path.includes(`_${kind}`)));
  return both ? files.filter(([path]) => !path.endsWith('.onnx') || path.includes(gpu && half ? '_fp16' : '_quantized')) : files;
}
const NEEDS = { tables: ['tablefind'], cells: ['tablecells'], layout: ['layout'], formula: ['formula'], picture: ['picture', 'words'], redraw: ['picture', 'words', 'redraw'], speak: ['speak'], hear: ['hear'], speakers: ['turns', 'voices'], stems: ['stems'], objects: ['objects'], pose: ['objects', 'pose'], matte: ['matte'], pick: ['pick'], fill: ['fill'], enlarge: ['enlarge'], depth: ['depth'], glance: ['glance'], phrase: ['phrase'], tone: ['tone'], likeVoice: ['tone'], codes: [], code: [] };
async function missing(tasks) {
  const store = await caches.open(STORE), ids = [...new Set(tasks.flatMap(task => NEEDS[task] ?? []))];
  let bytes = 0;
  for (const id of ids) for (const [path, size] of await filesOf(id)) if (!await hasFile(store, address(MODELS[id], path))) bytes += size;
  if (ids.length) for (const [, url] of ENGINE) if (!await hasFile(store, url)) bytes += url.endsWith('.wasm') ? 28_747_738 : 200_000;
  return bytes;
}
async function bring(ids) {
  const todo = [], store = await caches.open(STORE);
  for (const id of ids) for (const [path, size, sum] of await filesOf(id)) { const url = address(MODELS[id], path); if (!await hasFile(store, url)) todo.push([url, size, sum]); }
  const total = todo.reduce((sum, one) => sum + one[1], 0);
  let got = 0, said = 0;
  for (const [url, size, sum] of todo) await fetchFile(url, size, sum, bytes => { got += bytes; if (Date.now() - said > 400) { said = Date.now(); tell({ step: 'download', got, total }); } });
}

let ort, kit;
async function engine(withKit = false) {
  if (!ort) {
    const store = await caches.open(STORE), text = {};
    await Promise.all(ENGINE.map(async ([name, url, sum]) => {
      let kept = await store.match(partOf(url, 'done')), bytes = kept && await kept.arrayBuffer();
      if (!bytes) {
        const response = await fetch(url);
        if (!response.ok) throw new Error('The part that runs models could not be downloaded.');
        bytes = await response.arrayBuffer();
        if (await sha(bytes) !== sum) throw new Error('The part that runs models did not match its checksum and was not used.');
        await store.put(partOf(url, 'done'), new Response(bytes));
      }
      text[name] = bytes;
    }));
    const asModule = code => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const main = asModule(text.ort);
    ort = await import(main);
    ort.env.wasm.wasmBinary = text.wasm;
    ort.env.wasm.wasmPaths = { mjs: asModule(text.glue) };
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency ?? 4) : 1;
    ort.env.logLevel = 'error';
    engine.kit = () => import(asModule(new TextDecoder().decode(text.kit).replaceAll(/from ?"onnxruntime-(?:common|web\/webgpu)"/g, `from"${main}"`)));
  }
  if (withKit && !kit) {
    kit = await engine.kit();
    kit.env.allowLocalModels = false; kit.env.useBrowserCache = false; kit.env.useFSCache = false; kit.env.useCustomCache = true;
    // The kit reads only files from the register; anything else it looks for is said not to exist.
    kit.env.customCache = {
      async match(request) {
        const url = String(request.url ?? request);
        for (const model of Object.values(MODELS)) for (const [path, size] of model.files) if (url.startsWith(`https://huggingface.co/${model.repo}/resolve/`) && url.endsWith(`/${path}`) && url.split('/').length === 7 + path.split('/').length) { const own = address(model, path); return await hasFile(await caches.open(STORE), own) ? new Response(await blobOf(own, size), { headers: { 'content-length': String(size) } }) : undefined; }
      },
      async put() {},
    };
    if ('fetch' in kit.env) kit.env.fetch = async () => new Response(null, { status: 404 });
  }
  return ort;
}

/** A graphics chip that ran out of memory or was reset never answers again, so the page is told at once and starts afresh. */
let working;
function chipLost(why) { if (working !== undefined) self.postMessage({ id: working, lost: true, error: `The graphics chip of this device stopped during the work (${String(why || 'no reason given').slice(0, 160)}).` }); }
if (typeof GPUAdapter !== 'undefined') {
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...how) {
    const device = await request.apply(this, how);
    device.lost.then(info => { if (info.reason !== 'destroyed') chipLost(info.message); });
    device.addEventListener('uncapturederror', ({ error }) => { if (typeof GPUOutOfMemoryError !== 'undefined' && error instanceof GPUOutOfMemoryError) chipLost('out of memory'); });
    return device;
  };
}
/** Models stay ready between requests; the large picture model makes room for itself. */
const ready = new Map();
async function let_go(keep = []) { for (const [name, one] of ready) if (!keep.includes(name)) { ready.delete(name); try { await (await one).release?.(); await (await one).dispose?.(); } catch { /* Already gone. */ } } }
async function session(id, match, options = {}) {
  const name = `${id}/${match}`;
  if (!ready.has(name)) {
    const making = (async () => {
      await engine();
      const { gpu } = await deviceOf(), [path, size] = (await filesOf(id)).find(([file]) => file.includes(match)), bytes = await (await blobOf(address(MODELS[id], path), size)).arrayBuffer();
      tell({ step: 'open' });
      return ort.InferenceSession.create(bytes, { executionProviders: gpu && !options.plain ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all', enableMemPattern: false, ...options.session });
    })();
    ready.set(name, making);
    making.catch(() => ready.delete(name));
  }
  return ready.get(name);
}
/** Values in the number format the model wants. */
function tensor(one, name, data, dims) {
  const type = one.inputMetadata?.find(input => input.name === name)?.type ?? 'float32';
  if (type === 'float16') { const half = typeof Float16Array === 'undefined' ? Uint16Array.from(data, numberToHalf) : Float16Array.from(data); return new ort.Tensor('float16', half, dims); }
  if (type === 'int64') return new ort.Tensor('int64', BigInt64Array.from(data, value => BigInt(Math.round(value))), dims);
  return new ort.Tensor(type, type === 'float32' ? Float32Array.from(data) : data, dims);
}
async function numbers(result) { const data = await result.getData(); if (result.type !== 'float16') return data; return data instanceof Uint16Array ? Float32Array.from(data, halfToNumber) : Float32Array.from(data); }
const part = (at, of, text) => tell({ step: 'work', part: of ? at / of : 0, ...(text ? { text } : {}) });

// ————— pictures —————
const GUIDE = ["Given a user prompt, generate an 'Enhanced prompt' that provides detailed visual descriptions suitable for image generation. Evaluate the level of detail in the user prompt:", '- If the prompt is simple, focus on adding specifics about colors, shapes, sizes, textures, and spatial relationships to create vivid and concrete scenes.', '- If the prompt is already detailed, refine and enhance the existing details slightly without overcomplicating.', 'Here are examples of how to transform or refine prompts:', '- User Prompt: A cat sleeping -> Enhanced: A small, fluffy white cat curled up in a round shape, sleeping peacefully on a warm sunny windowsill, surrounded by pots of blooming red flowers.', '- User Prompt: A busy city street -> Enhanced: A bustling city street scene at dusk, featuring glowing street lamps, a diverse crowd of people in colorful clothing, and a double-decker bus passing by towering glass skyscrapers.', 'Please generate only the enhanced description for the prompt below and avoid including any additional commentary or evaluations:', 'User Prompt: '].join('\n');
const LONG = 300, WIDE = 2304;
let said, tokenizer;
async function meaning(prompt) {
  if (said?.prompt === prompt) return said;
  await engine(true);
  tokenizer ??= await kit.AutoTokenizer.from_pretrained(MODELS.words.repo, { revision: MODELS.words.revision, subfolder: 'tokenizer' }).catch(async () => {
    const read = async name => JSON.parse(await (await blobOf(address(MODELS.words, `tokenizer/${name}`), MODELS.words.files.find(([path]) => path.endsWith(`/${name}`))[1])).text());
    return new kit.PreTrainedTokenizer(await read('tokenizer.json'), await read('tokenizer_config.json'));
  });
  const before = tokenizer.encode(GUIDE).length, all = before + LONG - 2, ids = tokenizer.encode(GUIDE + prompt.trim()).slice(0, all), n = ids.length;
  // Only the rows of the word table that are used are read from disk.
  const file = path => { const [name, size] = MODELS.picture.files.find(([one]) => one.endsWith(path)); return blobOf(address(MODELS.picture, name), size); };
  const [table, scales] = await Promise.all([file('embed_tokens_q4.bin'), file('embed_tokens_q4_scales.bin')]), rows = new Float32Array(n * WIDE), known = new Map(), perRow = WIDE / 32;
  await Promise.all([...new Set(ids)].map(async id => {
    id = Number(id);
    const [packed, scale] = await Promise.all([table.slice(id * WIDE / 2, (id + 1) * WIDE / 2).arrayBuffer(), scales.slice(id * perRow * 2, (id + 1) * perRow * 2).arrayBuffer()]), bytes = new Uint8Array(packed), by = new Uint16Array(scale), row = new Float32Array(WIDE);
    for (let i = 0; i < WIDE; i += 1) row[i] = ((i % 2 ? bytes[i >> 1] >> 4 : bytes[i >> 1] & 15) - 8) * halfToNumber(by[i >> 5]);
    known.set(id, row);
  }));
  ids.forEach((id, i) => rows.set(known.get(Number(id)), i * WIDE));
  const model = await session('picture', 'text_encoder/model_q4'), feeds = {};
  for (const name of model.inputNames) feeds[name] = /mask/.test(name) ? tensor(model, name, new Array(n).fill(1), [1, n]) : /position/.test(name) ? tensor(model, name, ids.map((_, i) => i), [1, n]) : tensor(model, name, rows, [1, n, WIDE]);
  const out = Object.values(await model.run(feeds))[0], hidden = await numbers(out), states = new Float32Array(LONG * WIDE), mask = new Array(LONG).fill(0), from = all - LONG + 1;
  states.set(hidden.subarray(0, WIDE)); mask[0] = 1;
  for (let i = 1; i < LONG; i += 1) { const at = from + i - 1; if (at < n) { states.set(hidden.subarray(at * WIDE, (at + 1) * WIDE), i * WIDE); mask[i] = 1; } }
  out.dispose?.();
  // Over a gigabyte that is not needed again until another description is read.
  await let_go([...ready.keys()].filter(name => !name.includes('text_encoder')));
  said = { prompt, states, mask };
  return said;
}
const SCALE = 0.41407, SIGMA = 0.5;
async function picture({ prompt, width, height, seed = 1, steps = 2, image, strength = 0.6, drawn, light = false }) {
  const { gpu, half } = await deviceOf();
  if (!gpu || !half) throw new Error('Making a picture from a description needs a graphics chip this browser can use (WebGPU with 16-bit numbers). This device or browser does not offer it.');
  // Drawn before the chip stopped: only the last step is left.
  if (drawn) return finished(drawn, Math.round(width / 32), Math.round(height / 32), true);
  await let_go([...ready.keys()].filter(name => name.startsWith('picture/')));
  part(0, 1, 'Reading the description');
  const { states, mask } = await meaning(prompt), w = Math.round(width / 32), h = Math.round(height / 32), dims = [1, 32, h, w], random = noise(seed), size = 32 * w * h;
  let latent = Float32Array.from({ length: size }, () => random() * SIGMA), times = steps === 1 ? [1.5708, 0] : steps === 2 ? [1.5708, 1.3, 0] : Array.from({ length: steps + 1 }, (_, i) => 1.5708 * (1 - i / steps));
  if (image) {
    // Starts from the person's own picture, with as much of it hidden by noise as is allowed to change.
    const encoder = await session('redraw', 'vae_encoder'), name = encoder.inputNames[0], start = await numbers(Object.values(await encoder.run({ [name]: tensor(encoder, name, planes(sized(image, [0, 0, image.width, image.height], w * 32, h * 32), w * 32, h * 32, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), [1, 3, h * 32, w * 32]) }))[0]);
    const t = Math.max(0.2, Math.min(1.5, strength * 1.5708)); times = [t, ...(steps > 1 ? [t * 0.6] : []), 0];
    for (let i = 0; i < size; i += 1) latent[i] = Math.cos(t) * start[i] * SCALE * SIGMA + Math.sin(t) * latent[i];
    // Its share of the memory is needed by the next model.
    await let_go([...ready.keys()].filter(one => !one.startsWith('redraw/')));
  }
  const model = await session('picture', 'transformer/');
  // A model that cannot be told which rows are empty gets only the rows with words; empty ones would drown them.
  const words = model.inputNames.some(name => /mask/.test(name)) ? states : states.subarray(0, mask.filter(Boolean).length * WIDE);
  let clean = latent;
  for (let i = 0; i < times.length - 1; i += 1) {
    part(i + 1, times.length + 1, 'Drawing');
    const s = times[i], t = times[i + 1], scm = Math.sin(s) / (Math.cos(s) + Math.sin(s)), root = Math.sqrt(scm * scm + (1 - scm) ** 2), input = latent.map(value => value / SIGMA * root), feeds = {};
    for (const name of model.inputNames) feeds[name] = /mask/.test(name) ? tensor(model, name, mask, [1, LONG]) : /encoder|caption/.test(name) ? tensor(model, name, words, [1, words.length / WIDE, WIDE]) : /guidance/.test(name) ? tensor(model, name, [4.5 * 0.1], [1]) : /time/.test(name) ? tensor(model, name, [scm], [1]) : tensor(model, name, input, dims);
    const guess = await numbers(Object.values(await model.run(feeds))[0]);
    clean = new Float32Array(size);
    for (let k = 0; k < size; k += 1) clean[k] = Math.cos(s) * latent[k] - Math.sin(s) * (((1 - 2 * scm) * input[k] + (1 - 2 * scm + 2 * scm * scm) * guess[k]) / root * SIGMA);
    latent = t ? clean.map(value => Math.cos(t) * value + Math.sin(t) * random() * SIGMA) : clean;
  }
  // On most computers the graphics chip shares the ordinary memory, so each part goes before the next one comes.
  await let_go();
  part(times.length, times.length + 1, 'Finishing');
  tell({ step: 'keep', drawn: clean });
  return finished(clean, w, h, light);
}
/** From the drawn form to points. In pieces it needs a fraction of the memory; they overlap and are blended, so no edge shows. */
async function finished(clean, w, h, light) {
  const decoder = await session('picture', 'vae_decoder'), name = decoder.inputNames[0];
  const run = async (part, tw, th) => numbers(Object.values(await decoder.run({ [name]: tensor(decoder, name, part.map(value => value / SIGMA / SCALE), [1, 32, th, tw]) }))[0]);
  if (!light) return asImage(await run(clean, w, h), w * 32, h * 32, value => (value + 1) * 127.5);
  const size = 16, over = 6, W = w * 32, H = h * 32, sum = new Float32Array(W * H * 3), weight = new Float32Array(W * H), starts = all => all <= size ? [0] : Array.from({ length: Math.ceil((all - over) / (size - over)) }, (_, i) => Math.min(i * (size - over), all - size));
  const xs = starts(w), ys = starts(h), tw = Math.min(size, w), th = Math.min(size, h), edge = over * 32;
  const ramp = (at, length, first, last) => Math.min(first ? 1 : (at + 0.5) / edge, last ? 1 : (length - at - 0.5) / edge, 1);
  let count = 0;
  for (const y of ys) for (const x of xs) {
    part(count++, xs.length * ys.length, 'Finishing in pieces');
    const piece = new Float32Array(32 * tw * th);
    for (let c = 0; c < 32; c += 1) for (let row = 0; row < th; row += 1) for (let col = 0; col < tw; col += 1) piece[(c * th + row) * tw + col] = clean[(c * h + y + row) * w + x + col];
    const out = await run(piece, tw, th), pw = tw * 32, ph = th * 32;
    for (let row = 0; row < ph; row += 1) for (let col = 0; col < pw; col += 1) {
      const share = ramp(row, ph, y === 0, y + th === h) * ramp(col, pw, x === 0, x + tw === w), to = (y * 32 + row) * W + x * 32 + col, from = row * pw + col;
      weight[to] += share;
      for (let c = 0; c < 3; c += 1) sum[c * W * H + to] += out[c * pw * ph + from] * share;
    }
  }
  for (let i = 0; i < W * H; i += 1) for (let c = 0; c < 3; c += 1) sum[c * W * H + i] /= weight[i];
  return asImage(sum, W, H, value => (value + 1) * 127.5);
}
function asImage(out, width, height, value) { const n = width * height, data = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i += 1) { data[i * 4] = value(out[i]); data[i * 4 + 1] = value(out[n + i]); data[i * 4 + 2] = value(out[2 * n + i]); data[i * 4 + 3] = 255; } return { width, height, data }; }

/** Four times as many points in each direction, a square at a time so any size fits in memory. */
async function enlarge({ image }) {
  const model = await session('enlarge', '.onnx'), name = model.inputNames[0], T = 192, O = 12, X = 4, { width, height } = image, data = new Uint8ClampedArray(width * height * X * X * 4), xs = tiles(width, T, O), ys = tiles(height, T, O);
  let done = 0;
  for (const y of ys) for (const x of xs) {
    const w = Math.min(T, width), h = Math.min(T, height), input = planes(sized(image, [x, y, w, h], w, h), w, h), out = await numbers(Object.values(await model.run({ [name]: tensor(model, name, input, [1, 3, h, w]) }))[0]), W = w * X, H = h * X, n = W * H;
    const left = x ? O * X : 0, top = y ? O * X : 0;
    for (let v = top; v < H; v += 1) for (let u = left; u < W; u += 1) { const i = v * W + u, o = ((y * X + v) * width * X + x * X + u) * 4; data[o] = out[i] * 255; data[o + 1] = out[n + i] * 255; data[o + 2] = out[2 * n + i] * 255; data[o + 3] = 255; }
    part(++done, xs.length * ys.length);
  }
  const step = image.data.length / (width * height);
  if (step === 4) for (let y = 0; y < height * X; y += 1) for (let x = 0; x < width * X; x += 1) data[(y * width * X + x) * 4 + 3] = image.data[((y >> 2) * width + (x >> 2)) * 4 + 3];
  return { width: width * X, height: height * X, data };
}
/** Fills the marked points with what probably lay behind them. */
async function fill({ image, mask }) {
  const model = await session('fill', 'lama', { plain: true }), S = 512, { width, height } = image;
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return image;
  const side = Math.min(Math.max(width, height), Math.max(S, Math.max(x1 - x0, y1 - y0) * 2.2)), w = Math.min(width, side), h = Math.min(height, side), left = Math.max(0, Math.min(width - w, (x0 + x1 - w) / 2)), top = Math.max(0, Math.min(height - h, (y0 + y1 - h) / 2)), area = [left, top, w, h];
  const holes = sized({ width, height, data: Uint8Array.from(mask, value => value ? 255 : 0) }, area, S, S, 1), feeds = {};
  for (const name of model.inputNames) feeds[name] = /mask/.test(name) ? tensor(model, name, holes.map(value => value > 0 ? 1 : 0), [1, 1, S, S]) : tensor(model, name, planes(sized(image, area, S, S), S, S), [1, 3, S, S]);
  part(0, 1);
  const out = await numbers(Object.values(await model.run(feeds))[0]), n = S * S, peak = out.reduce((most, value) => Math.max(most, value), 0) > 2 ? 1 : 255, small = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) for (let c = 0; c < 3; c += 1) small[i * 3 + c] = out[c * n + i] * peak;
  const data = new Uint8ClampedArray(image.data), filled = { width: S, height: S, data: small };
  for (let y = Math.floor(top); y < Math.min(height, top + h); y += 1) {
    const from = Math.max(0, Math.floor(left)), row = sized(filled, [(from - left) / w * S, (y - top) / h * S, Math.min(w, width - from) / w * S, S / h], Math.floor(Math.min(w, width - from)), 1);
    for (let x = 0; x < row.length / 3; x += 1) if (mask[y * width + from + x]) for (let c = 0; c < 3; c += 1) data[(y * width + from + x) * 4 + c] = row[x * 3 + c];
  }
  return { width, height, data };
}
/** How much each point belongs to the main thing in the picture. */
async function matte({ image }) {
  const model = await session('matte', '.onnx'), S = 1024, name = model.inputNames[0];
  part(0, 1);
  const results = await model.run({ [name]: tensor(model, name, planes(sized(image, [0, 0, image.width, image.height], S, S), S, S, [0.5, 0.5, 0.5]), [1, 3, S, S]) }), out = await numbers(results[model.outputNames[0]]), low = out.reduce((a, b) => Math.min(a, b), 9), high = out.reduce((a, b) => Math.max(a, b), -9), sure = low >= 0 && high <= 1;
  const map = Float32Array.from(out.subarray(0, S * S), value => (sure ? value : 1 / (1 + Math.exp(-value))) * 255);
  if (image.width === S && image.height === S) return Uint8ClampedArray.from(map);
  return Uint8ClampedArray.from(sized({ width: S, height: S, data: map }, [0, 0, S, S], image.width, image.height, 1));
}
const raw = image => { const n = image.width * image.height, data = new Uint8ClampedArray(n * 3); for (let i = 0; i < n; i += 1) { data[i * 3] = image.data[i * 4]; data[i * 3 + 1] = image.data[i * 4 + 1]; data[i * 3 + 2] = image.data[i * 4 + 2]; } return new kit.RawImage(data, image.width, image.height, 3); };
async function kitModel(id, make) {
  const name = `kit/${id}`;
  if (!ready.has(name)) { await engine(true); const { gpu } = await deviceOf(), model = MODELS[id], fast = gpu && (await filesOf(id)).some(([path]) => path.includes('_fp16')), making = make(model.repo, { revision: model.revision, device: fast ? 'webgpu' : 'wasm', dtype: fast ? 'fp16' : 'q8' }, model); ready.set(name, making); making.catch(() => ready.delete(name)); }
  return ready.get(name);
}
let names;
async function objects({ image, sure = 0.45 }) {
  // On graphics chips this model gives a regular pattern instead of answers, so it runs on the processor.
  const model = await session('objects', '.onnx', { plain: true }), S = 384, name = model.inputNames[0];
  names ??= JSON.parse(await (await blobOf(address(MODELS.objects, 'config.json'), MODELS.objects.files.find(([path]) => path === 'config.json')[1])).text()).id2label;
  part(0, 1);
  const out = await model.run({ [name]: tensor(model, name, planes(sized(image, [0, 0, image.width, image.height], S, S), S, S), [1, 3, S, S]) }), logits = await numbers(out.logits), boxes = await numbers(out.pred_boxes), count = out.logits.dims[1], kinds = out.logits.dims[2], found = [];
  for (let i = 0; i < count; i += 1) {
    let best = 0;
    for (let k = 1; k < kinds; k += 1) if (logits[i * kinds + k] > logits[i * kinds + best]) best = k;
    const score = 1 / (1 + Math.exp(-logits[i * kinds + best])), [x, y, w, h] = boxes.subarray(i * 4, i * 4 + 4), left = Math.max(0, x - w / 2), top = Math.max(0, y - h / 2);
    if (score >= sure && names[best]) found.push({ name: names[best], sure: +score.toFixed(2), region: [left, top, Math.min(1 - left, w), Math.min(1 - top, h)].map(value => +value.toFixed(4)) });
  }
  return found.sort((one, other) => other.sure - one.sure);
}
const JOINTS = ['nose', 'left eye', 'right eye', 'left ear', 'right ear', 'left shoulder', 'right shoulder', 'left elbow', 'right elbow', 'left wrist', 'right wrist', 'left hip', 'right hip', 'left knee', 'right knee', 'left ankle', 'right ankle'];
async function pose({ image, boxes }) {
  const persons = (boxes ?? (await objects({ image, sure: 0.4 })).filter(one => one.name === 'person').map(one => one.region)).slice(0, 12);
  if (!persons.length) return [];
  const model = await session('pose', '.onnx', { plain: true }), name = model.inputNames[0], W = 192, H = 256, out = [];
  for (const [i, region] of persons.entries()) {
    part(i, persons.length);
    // The person with some room around, in the upright shape the model was taught with.
    const [x, y, w, h] = [region[0] * image.width, region[1] * image.height, region[2] * image.width, region[3] * image.height], tall = Math.max(h, w * H / W) * 1.25, wide = tall * W / H, left = x + w / 2 - wide / 2, top = y + h / 2 - tall / 2;
    const result = await model.run({ [name]: tensor(model, name, planes(sized(image, [left, top, wide, tall], W, H), W, H, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), [1, 3, H, W]) }), maps = result[model.outputNames[0]], heat = await numbers(maps), [, , mh, mw] = maps.dims;
    out.push({ region, joints: JOINTS.map((joint, k) => {
      const map = heat.subarray(k * mw * mh, (k + 1) * mw * mh);
      let best = 0;
      for (let n = 1; n < map.length; n += 1) if (map[n] > map[best]) best = n;
      const u = best % mw, v = (best / mw) | 0, lean = (one, other) => Math.max(-0.5, Math.min(0.5, (one - other) / Math.max(1e-6, map[best])));
      const du = u > 0 && u < mw - 1 ? lean(map[best + 1], map[best - 1]) : 0, dv = v > 0 && v < mh - 1 ? lean(map[best + mw], map[best - mw]) : 0;
      return { name: joint, x: +((left + (u + 0.5 + du) / mw * wide) / image.width).toFixed(4), y: +((top + (v + 0.5 + dv) / mh * tall) / image.height).toFixed(4), sure: +Math.max(0, Math.min(1, map[best])).toFixed(2) };
    }) });
  }
  return out;
}
/** The exact outline of the thing inside a box. */
async function pick({ image, box }) {
  const model = await kitModel('pick', async (repo, options) => { const [run, read] = await Promise.all([kit.SamModel.from_pretrained(repo, { ...options, dtype: 'fp32' }), kit.AutoProcessor.from_pretrained(repo, options)]); return { run, read, dispose: () => run.dispose() }; });
  const [x, y, w, h] = box, W = image.width, H = image.height, points = [[[(x + w / 2) * W, (y + h / 2) * H], [x * W, y * H], [(x + w) * W, (y + h) * H]]];
  part(0, 1);
  // The middle belongs to it; the corners say how far it reaches.
  const input = await model.read(raw(image), { input_points: points, input_labels: [[1, 2, 3]] }), out = await model.run(input), masks = await model.read.post_process_masks(out.pred_masks, input.original_sizes, input.reshaped_input_sizes), scores = out.iou_scores.data, best = scores.indexOf(scores.reduce((a, b) => Math.max(a, b))), n = W * H;
  return { mask: Uint8Array.from(masks[0].data.subarray(best * n, (best + 1) * n), value => value ? 1 : 0), sure: +Number(scores[best]).toFixed(2) };
}
async function depth({ image }) {
  const see = await kitModel('depth', (repo, options) => kit.pipeline('depth-estimation', repo, options));
  part(0, 1);
  const { depth: map } = await see(raw(image));
  return Uint8ClampedArray.from(sized({ width: map.width, height: map.height, data: map.data }, [0, 0, map.width, map.height], image.width, image.height, 1));
}

/** What a picture shows, as 512 numbers; pictures and words that mean the same lie close together. */
const oneLong = values => { const long = Math.hypot(...values) || 1; return Float32Array.from(values, value => value / long); };
async function glance({ image }) {
  const model = await session('glance', '.onnx', { plain: true }), S = 224, W = image.width, H = image.height, side = Math.min(W, H), out = [];
  // A wide or tall picture is looked at in two halves, so nothing at its ends is missed.
  const views = Math.max(W, H) > side * 1.2 ? [0, 1] : [0.5];
  for (const share of views) out.push(oneLong(await numbers((await model.run({ pixel_values: tensor(model, 'pixel_values', planes(sized(image, [(W - side) * share, (H - side) * share, side, side], S, S), S, S, [0.48145466, 0.4578275, 0.40821073], [0.26862954, 0.26130258, 0.27577711]), [1, 3, S, S]) })).image_embeds)));
  return out;
}
let spell;
async function phrase({ texts }) {
  await engine(true);
  const model = await session('phrase', '.onnx', { plain: true }), out = [];
  spell ??= await kit.AutoTokenizer.from_pretrained(MODELS.phrase.repo, { revision: MODELS.phrase.revision });
  for (const text of texts) {
    const { input_ids, attention_mask } = await spell(text, { truncation: true, max_length: 77 }), feeds = {};
    for (const name of model.inputNames) feeds[name] = new ort.Tensor('int64', (name === 'attention_mask' ? attention_mask : input_ids).data, input_ids.dims);
    out.push(oneLong(await numbers((await model.run(feeds)).text_embeds)));
  }
  return out;
}

// ————— speech and sound —————
/** The colour of a voice, without its words, as 256 numbers. Sound of 22,050 samples a second. */
async function tone({ samples }) {
  const model = await session('tone', 'extract', { plain: true }), { values, frames, bins } = loudnesses(samples);
  return Float32Array.from((await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', values, [1, frames, bins]) }))[model.outputNames[0]].data);
}
/** Speech said again in another voice; words and pace stay. */
async function likeVoice({ samples, like }) {
  const own = await tone({ samples: samples.subarray(0, 22050 * 40) }), model = await session('tone', 'clone', { plain: true }), PIECE = 22050 * 10, OVER = 256 * 24, out = new Float32Array(samples.length);
  for (let from = 0; from < samples.length; from += PIECE) {
    part(from, samples.length);
    const start = Math.max(0, from - OVER), piece = samples.subarray(start, Math.min(samples.length, from + PIECE + OVER));
    if (piece.length < 2048) break;
    const { values, frames, bins } = loudnesses(piece), turned = new Float32Array(values.length);
    for (let f = 0; f < frames; f += 1) for (let b = 0; b < bins; b += 1) turned[b * frames + f] = values[f * bins + b];
    const done = await model.run({ audio: new ort.Tensor('float32', turned, [1, bins, frames]), audio_length: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]), src_tone: new ort.Tensor('float32', own, [1, 256, 1]), dest_tone: new ort.Tensor('float32', like, [1, 256, 1]), tau: new ort.Tensor('float32', Float32Array.from([0.3]), [1]) }), wave = done[model.outputNames[0]].data;
    // Neighbouring pieces run into each other, so no join is heard.
    for (let i = 0; i < wave.length && start + i < out.length; i += 1) { const at = start + i, rise = start && i < OVER * 2 ? i / (OVER * 2) : 1, fall = from + PIECE + OVER < samples.length && at > from + PIECE - OVER ? Math.max(0, (from + PIECE + OVER - at) / (OVER * 2)) : 1; out[at] += wave[i] * rise * fall; }
  }
  return { samples: out, rate: 22050 };
}

const LANGUAGES = ['en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'];
let letters, voicesKept = {};
async function speak({ text, language = 'en', voice = 'F1', speed = 1, steps = 8 }) {
  if (!LANGUAGES.includes(language)) throw new Error(`Speech cannot be made in this language here. It can be made in: ${LANGUAGES.join(', ')}.`);
  const file = async path => JSON.parse(await (await blobOf(address(MODELS.speak, path), MODELS.speak.files.find(([one]) => one === path)[1])).text());
  letters ??= await file('onnx/unicode_indexer.json');
  voicesKept[voice] ??= await file(`voice_styles/${voice}.json`);
  const style = voicesKept[voice], RATE = 44100, CHUNK = 512 * 6, DEEP = 144, plain = { plain: true };
  const [length, reader, painter, singer] = await Promise.all([session('speak', 'duration_predictor', plain), session('speak', 'text_encoder', plain), session('speak', 'vector_estimator', plain), session('speak', 'vocoder', plain)]);
  const f32 = (data, dims) => new ort.Tensor('float32', data, dims), of = one => f32(Float32Array.from(one.data.flat(Infinity)), one.dims), styleTtl = of(style.style_ttl), styleDp = of(style.style_dp), random = noise(7);
  const pieces = breaths(text, language === 'ko' || language === 'ja' ? 110 : 260), out = [], lines = [];
  let at = 0;
  for (const [i, piece] of pieces.entries()) {
    part(i, pieces.length);
    let clean = piece.normalize('NFKD').replace(/\p{Extended_Pictographic}/gu, '').replace(/[–‑—]/g, '-').replace(/[“”«»]/g, '"').replace(/[‘’´`]/g, "'").replace(/[_[\]|/#→←*~^]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    if (!/[.!?;:,'")\]}…。」]$/.test(clean)) clean += '.';
    clean = `<${language}>${clean}</${language}>`;
    const ids = Array.from({ length: clean.length }, (_, k) => letters[clean.charCodeAt(k)] ?? -1), n = ids.length, words = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, n]), mask = f32(new Float32Array(n).fill(1), [1, 1, n]);
    const seconds = (await length.run({ text_ids: words, style_dp: styleDp, text_mask: mask })).duration.data[0] / speed, meaningOf = (await reader.run({ text_ids: words, style_ttl: styleTtl, text_mask: mask })).text_emb, frames = Math.ceil(seconds * RATE / CHUNK);
    let latent = f32(Float32Array.from({ length: DEEP * frames }, random), [1, DEEP, frames]);
    const held = f32(new Float32Array(frames).fill(1), [1, 1, frames]);
    for (let step = 0; step < steps; step += 1) latent = (await painter.run({ noisy_latent: latent, text_emb: meaningOf, style_ttl: styleTtl, latent_mask: held, text_mask: mask, current_step: f32(new Float32Array([step]), [1]), total_step: f32(new Float32Array([steps]), [1]) })).denoised_latent;
    const wave = (await singer.run({ latent })).wav_tts.data.slice(0, Math.floor(seconds * RATE));
    out.push(wave); lines.push({ start: at / RATE, end: (at + wave.length) / RATE, text: piece });
    at += wave.length;
    if (i < pieces.length - 1) { const pause = new Float32Array(Math.round(RATE * 0.25)); out.push(pause); at += pause.length; }
  }
  const samples = new Float32Array(at); let to = 0;
  for (const one of out) { samples.set(one, to); to += one.length; }
  return { samples, rate: RATE, lines };
}
/** The language spoken, so the words are written down in it and not turned into English. */
async function tongueOf(listen, piece) {
  const { input_features } = await listen.processor(piece), known = listen.model.generation_config.lang_to_id, { logits } = await listen.model({ input_features, decoder_input_ids: new kit.Tensor('int64', [BigInt(listen.model.generation_config.decoder_start_token_id)], [1, 1]) }), last = logits.data.subarray(logits.data.length - logits.dims.at(-1));
  return Object.entries(known).reduce((best, one) => last[one[1]] > last[best[1]] ? one : best)[0].replace(/\W/g, '');
}
async function hear({ samples, language }) {
  const listen = await kitModel('hear', (repo, options) => kit.pipeline('automatic-speech-recognition', repo, { revision: options.revision, device: 'wasm', dtype: 'q8' }));
  const RATE = 16000, step = 28 * RATE, lines = [];
  for (let from = 0; from < samples.length; from += step) {
    part(from, samples.length);
    const piece = samples.subarray(from, Math.min(samples.length, from + step + 2 * RATE));
    if (piece.length < RATE / 5 || piece.reduce((sum, value) => sum + value * value, 0) / piece.length < 1e-7) continue;
    language ??= await tongueOf(listen, piece);
    const { chunks = [] } = await listen(piece, { return_timestamps: 'word', task: 'transcribe', ...(language ? { language } : {}) });
    for (const { text, timestamp: [start, end] } of chunks) { const at = from / RATE + start; if (start * RATE < step && text.trim()) lines.push({ start: at, end: Math.max(at + 0.05, from / RATE + (end ?? start + 0.4)), text }); }
  }
  return lines;
}
/** Who speaks when. Voices are only told apart, never named. */
async function speakers({ samples, count }) {
  const model = await session('turns', '.onnx', { plain: true }), print = await kitModel('voices', async (repo, options) => { const [run, read] = await Promise.all([kit.AutoModel.from_pretrained(repo, { revision: options.revision, device: 'wasm', dtype: 'fp32' }), kit.AutoProcessor.from_pretrained(repo, options)]); return { run, read, dispose: () => run.dispose() }; });
  const RATE = 16000, SPAN = 10 * RATE, HOP = 5 * RATE, stretches = [], voices = [];
  for (let from = 0; from === 0 || from + HOP < samples.length; from += HOP) {
    part(from, samples.length);
    const window = new Float32Array(SPAN); window.set(samples.subarray(from, from + SPAN));
    const out = Object.values(await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', window, [1, 1, SPAN]) }))[0], frames = out.dims[1], on = [0, 1, 2].map(() => new Uint8Array(frames)), alone = [0, 1, 2].map(() => []);
    for (let f = 0; f < frames; f += 1) { let best = 0; for (let k = 1; k < 7; k += 1) if (out.data[f * 7 + k] > out.data[f * 7 + best]) best = k; for (const who of WHO[best]) on[who][f] = 1; if (WHO[best].length === 1) alone[WHO[best][0]].push(f); }
    const index = stretches.length, size = SPAN / frames;
    stretches.push({ from, frames, on, voice: [-1, -1, -1] });
    for (let who = 0; who < 3; who += 1) {
      if (alone[who].length * size < RATE * 0.6) continue;
      const take = new Float32Array(alone[who].length * Math.floor(size)); alone[who].forEach((f, i) => take.set(window.subarray(Math.floor(f * size), Math.floor(f * size) + Math.floor(size)), i * Math.floor(size)));
      const result = await print.run(await print.read(take));
      stretches[index].voice[who] = voices.length;
      voices.push({ stretch: index, seconds: take.length / RATE, print: Object.values(result)[0].data });
    }
  }
  const of = people(voices, 0.45, count), total = Math.max(0, ...of.map(value => value + 1)), STEP = 0.02, length = Math.ceil(samples.length / RATE / STEP), votes = Array.from({ length: total }, () => new Float32Array(length)), seen = new Float32Array(length);
  for (const one of stretches) for (let f = 0; f < one.frames; f += 1) { const at = Math.round((one.from + f * SPAN / one.frames) / RATE / STEP); if (at >= length) break; seen[at] += 1; one.voice.forEach((voice, who) => { if (voice >= 0 && one.on[who][f]) votes[of[voice]][at] += 1; }); }
  return turnsOf(votes.map(row => row.map((value, i) => seen[i] ? value / seen[i] : 0)), STEP);
}
/** Voice, drums, bass and the rest of a finished song. */
async function stems({ left, right }) {
  const model = await session('stems', '.onnx'), LONGEST = 343980, stride = Math.floor(LONGEST * 0.75), total = left.length, out = [0, 1, 2, 3].map(() => [new Float32Array(total), new Float32Array(total)]), weight = new Float32Array(total);
  let mean = 0, spread = 0;
  for (let i = 0; i < total; i += 1) mean += (left[i] + right[i]) / 2 / total;
  for (let i = 0; i < total; i += 1) spread += ((left[i] + right[i]) / 2 - mean) ** 2 / total;
  spread = Math.sqrt(spread) || 1;
  for (let from = 0; from < total; from += stride) {
    part(from, total);
    const long = Math.min(LONGEST, total - from), both = [left, right].map(side => { const piece = new Float32Array(LONGEST); for (let i = 0; i < long; i += 1) piece[i] = (side[from + i] - mean) / spread; return piece; }), spec = both.map(spectrum), { frames } = spec[0], n = 2048 * frames, wave = new Float32Array(LONGEST * 2), map = new Float32Array(n * 4);
    wave.set(both[0]); wave.set(both[1], LONGEST); spec.forEach((one, i) => { map.set(one.real, i * 2 * n); map.set(one.imag, (i * 2 + 1) * n); });
    const results = Object.values(await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', wave, [1, 2, LONGEST]), ...(model.inputNames[1] ? { [model.inputNames[1]]: new ort.Tensor('float32', map, [1, 4, 2048, frames]) } : {}) })), time = await numbers(results.find(one => one.dims.length === 4)), freq = results.find(one => one.dims.length === 5), bands = freq && await numbers(freq);
    const shape = Float32Array.from({ length: long }, (_, i) => Math.min(1, (from ? (i + 1) / (LONGEST * 0.25) : 1), from + long < total ? (long - i) / (LONGEST * 0.25) : 1));
    for (let t = 0; t < 4; t += 1) for (let c = 0; c < 2; c += 1) {
      const at = (t * 4 + c * 2) * n, wet = bands && sound(bands.subarray(at, at + n), bands.subarray(at + n, at + 2 * n), frames, LONGEST), dry = (t * 2 + c) * LONGEST;
      for (let i = 0; i < long; i += 1) out[t][c][from + i] += ((time[dry + i] + (wet ? wet[i] : 0)) * spread + mean / 4) * shape[i];
    }
    for (let i = 0; i < long; i += 1) weight[from + i] += shape[i];
    if (from + long >= total) break;
  }
  for (const pair of out) for (const side of pair) for (let i = 0; i < total; i += 1) side[i] /= weight[i] || 1;
  return { drums: out[0], bass: out[1], other: out[2], voice: out[3] };
}

// ————— QR codes and barcodes —————
let zxing;
async function reader() {
  zxing ??= (async () => {
    const [code, wasmBinary] = await Promise.all([fetch('./zxing.js').then(r => r.text()), fetch('./zxing.wasm').then(r => r.arrayBuffer())]), one = (await import(URL.createObjectURL(new Blob([code, '\nexport default ZXingWASM;'], { type: 'text/javascript' })))).default;
    await one.prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
    return one;
  })();
  return zxing;
}
async function codes({ image }) {
  const one = await reader(), found = await one.readBarcodes(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 60 });
  return found.filter(code => code.isValid).map(code => { const xs = [code.position.topLeft.x, code.position.topRight.x, code.position.bottomRight.x, code.position.bottomLeft.x], ys = [code.position.topLeft.y, code.position.topRight.y, code.position.bottomRight.y, code.position.bottomLeft.y], x = Math.min(...xs) / image.width, y = Math.min(...ys) / image.height; return { text: code.text, format: code.format, region: [x, y, Math.max(...xs) / image.width - x, Math.max(...ys) / image.height - y].map(value => +Math.max(0, value).toFixed(4)) }; });
}
async function code({ text, format = 'QRCode', strength }) {
  const one = await reader(), made = await one.writeBarcode(text, { format, scale: 1, addQuietZones: false, ...(strength && /QR/.test(format) ? { options: `ecLevel=${strength}` } : {}) });
  if (made.error || !made.symbol) throw new Error(`This cannot be written as ${format}: ${made.error || 'the text does not fit'}.`);
  return { width: made.symbol.width, height: made.symbol.height, dots: Uint8Array.from(made.symbol.data, value => value < 128 ? 1 : 0) };
}

/** One tab at a time: models of two tabs together can fill the memory of the graphics chip and stop it. */
async function alone(work) {
  const now = await navigator.locks.request('xroga-local-ai', { ifAvailable: true }, async lock => lock && [await work()]);
  if (now) return now[0];
  tell({ step: 'work', part: 0, text: 'Waiting for another Xroga tab to finish' });
  return navigator.locks.request('xroga-local-ai', work);
}
// ————— pages of documents —————
/** Where the tables of a page stand (Table Transformer), and the rows, columns and joined cells inside one. */
async function boxesBy(id, image, sure) {
  const find = await kitModel(id, (repo, options) => kit.pipeline('object-detection', repo, options));
  part(0, 1);
  const found = await find(raw(image), { threshold: sure, percentage: true });
  return found.map(one => ({ name: one.label, sure: +one.score.toFixed(3), region: [one.box.xmin, one.box.ymin, one.box.xmax - one.box.xmin, one.box.ymax - one.box.ymin].map(value => +Math.max(0, Math.min(1, value)).toFixed(5)) }));
}
const tables = ({ image, sure = 0.7 }) => boxesBy('tablefind', image, sure);
const cells = ({ image, sure = 0.5 }) => boxesBy('tablecells', image, sure);
const PARTS = ['caption', 'footnote', 'formula', 'list', 'page footer', 'page header', 'picture', 'section header', 'table', 'text', 'title', 'contents', 'code', 'checked box', 'empty box', 'form', 'key and value'];
/** The parts of a page: text, formulas, tables, pictures and the rest (Docling's layout model). */
async function layout({ image, sure = 0.4 }) {
  const model = await session('layout', 'model.onnx', { plain: true }), S = 640;
  // This export takes the picture as whole numbers and gives finished boxes: kinds, corners (as shares here) and scores.
  const data = Uint8Array.from(planes(sized(image, [0, 0, image.width, image.height], S, S), S, S, [0, 0, 0], [1 / 255, 1 / 255, 1 / 255]), Math.round);
  part(0, 1);
  const out = await model.run({ images: tensor(model, 'images', data, [1, 3, S, S]), orig_target_sizes: tensor(model, 'orig_target_sizes', [1, 1], [1, 2]) });
  const [kinds, boxes, scores] = await Promise.all(model.outputNames.map(name => out[name].getData())), found = [];
  for (let n = 0; n < scores.length; n += 1) {
    if (scores[n] < sure) continue;
    const [x, y, right, bottom] = boxes.subarray(n * 4, n * 4 + 4).map(value => Math.max(0, Math.min(1, value)));
    found.push({ name: PARTS[Number(kinds[n])], sure: +scores[n].toFixed(3), region: [x, y, right - x, bottom - y].map(value => +value.toFixed(5)) });
  }
  return found;
}
let symbols;
/** One formula, cut out of its page, written as LaTeX (pix2text's formula model). */
async function formula({ image, most = 320 }) {
  const encoder = await session('formula', 'encoder_model', { plain: true }), decoder = await session('formula', 'decoder_model', { plain: true });
  await engine(true);
  if (!symbols) {
    const read = async name => JSON.parse(await (await blobOf(address(MODELS.formula, name), MODELS.formula.files.find(([path]) => path === name)[1])).text());
    symbols = new kit.PreTrainedTokenizer(await read('tokenizer.json'), await read('tokenizer_config.json'));
  }
  const S = 384, data = planes(sized(image, [0, 0, image.width, image.height], S, S), S, S, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  const seen = await encoder.run({ [encoder.inputNames[0]]: tensor(encoder, encoder.inputNames[0], data, [1, 3, S, S]) }), states = seen[encoder.outputNames[0]];
  const ids = [2];
  let sure = 1;
  while (ids.length < most) {
    const out = await decoder.run({ input_ids: tensor(decoder, 'input_ids', ids, [1, ids.length]), encoder_hidden_states: states }), scores = await numbers(out.logits);
    const width = out.logits.dims[2], last = scores.subarray((ids.length - 1) * width, ids.length * width);
    let best = 0, sum = 0;
    for (let k = 1; k < width; k += 1) if (last[k] > last[best]) best = k;
    for (let k = 0; k < width; k += 1) sum += Math.exp(last[k] - last[best]);
    if (best === 2) break;
    sure = Math.min(sure, 1 / sum);
    ids.push(best);
    part(ids.length, most);
  }
  return { latex: symbols.decode(ids.slice(1), { skip_special_tokens: true }).trim(), sure: +sure.toFixed(3), whole: ids.length < most };
}

const TASKS = { tables, cells, layout, formula, picture, enlarge, fill, matte, objects, pose, pick, depth, glance, phrase, tone, likeVoice, speak, hear, speakers, stems, codes, code };
let line = Promise.resolve();
self.onmessage = ({ data: { id, task, input } }) => {
  // One at a time: two models at once would fight for the same memory.
  line = line.then(async () => {
    tell = progress => self.postMessage({ id, progress });
    try {
      let result;
      if (task === 'missing') result = { bytes: await missing(input.tasks), device: await deviceOf() };
      else if (task === 'forget') { await let_go(); result = await caches.delete(STORE); }
      else {
        const work = async () => {
          working = id;
          await bring((NEEDS[task === 'picture' && input.image ? 'redraw' : task] ?? []));
          try { return await TASKS[task](input); } finally { if (task === 'picture') await let_go([...ready.keys()].filter(name => !/^(?:picture|redraw)\//.test(name))); working = undefined; }
        };
        result = task === 'codes' || task === 'code' || !navigator.locks ? await work() : await alone(work);
      }
      self.postMessage({ id, result });
    } catch (error) { self.postMessage({ id, error: error instanceof Error ? error.message : String(error) }); }
  });
};
