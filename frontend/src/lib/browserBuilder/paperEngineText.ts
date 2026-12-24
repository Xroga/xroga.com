/** Written by scripts/xroga/write-paper-helper.mjs from papers/engine.js. Do not edit it here. */
export const PAPER_ENGINE =
  "/*\n" +
  " * Work on real PDF files: join, pick, turn, number, stamp, sign, fill, hide, shrink, split, and read their tables.\n" +
  " * This file is the only source. Chat imports it; paperHelper.ts carries the same text into the apps people build.\n" +
  " * It imports nothing: pdf-lib and pdf.js are handed in, so one text runs in a page, a worker, an app and a test.\n" +
  " * Places are measured as a person sees the page: from its top left, as shares of its width and height.\n" +
  " */\n" +
  "const PAPER = { a3: [841.89, 1190.55], a4: [595.28, 841.89], a5: [419.53, 595.28], letter: [612, 792], legal: [612, 1008] };\n" +
  "const plain = (text) => String(text).normalize('NFKC').toLowerCase().replace(/\\s+/g, ' ').trim();\n" +
  "const stop = (message) => { throw new Error(message); };\n" +
  "/** Read from the file's own first bytes: a wrong type or name on a file is common. */\n" +
  "const isPdf = (bytes) => { const head = String.fromCharCode(...bytes.subarray(0, 1024)); return head.includes('%PDF-'); };\n" +
  "\n" +
  "/** \"1-3, 5, 8-, last, odd, 6-4\" as page numbers, in that order. */\n" +
  "function pageList(spec, total) {\n" +
  "  if (spec === undefined || spec === null || spec === '' || spec === 'all') return Array.from({ length: total }, (_, i) => i + 1);\n" +
  "  const out = [], number = (text) => (text === 'last' ? total : Number(text));\n" +
  "  for (const part of (Array.isArray(spec) ? spec.join(',') : String(spec)).toLowerCase().replace(/\\bto\\b/g, '-').replace(/[–—]/g, '-').split(/[,;]+/).map((one) => one.replace(/\\s+/g, '')).filter(Boolean)) {\n" +
  "    if (part === 'odd' || part === 'even') { for (let page = part === 'odd' ? 1 : 2; page <= total; page += 2) out.push(page); continue; }\n" +
  "    const range = /^(\\d+|last)?(-)?(\\d+|last)?$/.exec(part);\n" +
  "    if (!range || (!range[1] && !range[3])) stop('\"' + part + '\" is not a page or a range of pages');\n" +
  "    const from = range[1] ? number(range[1]) : 1, to = range[2] ? (range[3] ? number(range[3]) : total) : from;\n" +
  "    for (const page of [from, to]) if (page < 1 || page > total) stop('there is no page ' + page + ': the file has ' + total + (total === 1 ? ' page' : ' pages'));\n" +
  "    for (let page = from; from <= to ? page <= to : page >= to; page += from <= to ? 1 : -1) out.push(page);\n" +
  "  }\n" +
  "  if (out.length > 20_000) stop('that is more than 20,000 pages');\n" +
  "  return out.length ? out : stop('no page was named');\n" +
  "}\n" +
  "\n" +
  "async function openPdf(PDFLib, bytes, name) {\n" +
  "  // The library opens some broken files without a word, so the pages are counted before it is trusted.\n" +
  "  try { const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); if (!doc.getPageCount()) stop('empty'); return doc; } catch (error) {\n" +
  "    if (/encrypt/i.test(String(error && error.message))) stop(name + ' is locked with a password or against changes. Save an unlocked copy first');\n" +
  "    return stop(name + ' could not be opened: it is damaged or not a PDF');\n" +
  "  }\n" +
  "}\n" +
  "\n" +
  "/** Written out and opened again. pdf-lib loses what is drawn after a save, and copies pages without pictures it has not written yet. */\n" +
  "const settled = async (PDFLib, doc) => PDFLib.PDFDocument.load(await doc.save({ useObjectStreams: false }), { updateMetadata: false });\n" +
  "\n" +
  "/** A page as it is seen: its size, its turn, and where a point of it lies in the file's own measure. */\n" +
  "function seen(page) {\n" +
  "  const box = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360, flat = turn % 180 === 0;\n" +
  "  return {\n" +
  "    turn, width: flat ? box.width : box.height, height: flat ? box.height : box.width,\n" +
  "    at(x, y) {\n" +
  "      const [u, v] = turn === 90 ? [y, x] : turn === 180 ? [box.width - x, y] : turn === 270 ? [box.width - y, box.height - x] : [x, box.height - y];\n" +
  "      return { x: box.x + u, y: box.y + v };\n" +
  "    },\n" +
  "  };\n" +
  "}\n" +
  "\n" +
  "/** The words of each page with their places. A page without any is a scan or a drawing. */\n" +
  "async function wordsOf(pdfjs, bytes, wanted) {\n" +
  "  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }), pdf = await task.promise, pages = [];\n" +
  "  try {\n" +
  "    for (const number of wanted ? [...new Set(wanted)] : pageList('', pdf.numPages)) {\n" +
  "      const page = await pdf.getPage(number), view = page.getViewport({ scale: 1 }), [a, b, c, d, e, f] = view.transform, words = [];\n" +
  "      const point = (x, y) => [a * x + c * y + e, b * x + d * y + f];\n" +
  "      const box = (corners) => { const xs = corners.map((one) => one[0]), ys = corners.map((one) => one[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };\n" +
  "      for (const item of (await page.getTextContent()).items) {\n" +
  "        if (!item.str || !item.str.trim()) continue;\n" +
  "        const [ta, tb, tc, td, tx, ty] = item.transform, along = Math.hypot(ta, tb) || 1, up = Math.hypot(tc, td) || 1, size = up, ux = ta / along, uy = tb / along, vx = tc / up, vy = td / up;\n" +
  "        const corner = (l, h) => point(tx + ux * l + vx * h, ty + uy * l + vy * h);\n" +
  "        words.push({ text: item.str, size, ...box([corner(0, -0.22 * size), corner(item.width, -0.22 * size), corner(0, 0.85 * size), corner(item.width, 0.85 * size)]) });\n" +
  "      }\n" +
  "      // What is typed into a form field or written in a note is not part of the page's own text.\n" +
  "      for (const note of await page.getAnnotations()) {\n" +
  "        const text = [note.fieldValue, note.contentsObj && note.contentsObj.str].filter((one) => typeof one === 'string' && one.trim()).join(' ');\n" +
  "        if (text && note.rect) words.push({ text, size: 10, note: true, ...box([point(note.rect[0], note.rect[1]), point(note.rect[2], note.rect[3])]) });\n" +
  "      }\n" +
  "      pages.push({ number, width: view.width, height: view.height, words });\n" +
  "      page.cleanup();\n" +
  "    }\n" +
  "    return pages;\n" +
  "  } finally { await task.destroy(); }\n" +
  "}\n" +
  "\n" +
  "/** The words of a page in lines, from the top. */\n" +
  "function rowsOf(page) {\n" +
  "  const rows = [];\n" +
  "  for (const word of page.words.filter((one) => !one.note).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {\n" +
  "    const middle = word.y + word.h / 2, row = rows.at(-1);\n" +
  "    if (row && Math.abs(middle - row.middle) < Math.min(row.h, word.h) * 0.45) { row.words.push(word); row.h = Math.max(row.h, word.h); } else rows.push({ middle, h: word.h, words: [word] });\n" +
  "  }\n" +
  "  rows.forEach((row) => row.words.sort((a, b) => a.x - b.x));\n" +
  "  return rows;\n" +
  "}\n" +
  "\n" +
  "/** Where a piece of text stands on a page, also when the file holds it in several pieces. With over, also where it runs on into the next line: a box for each line. */\n" +
  "function findText(page, text, over) {\n" +
  "  const want = plain(text).replace(/ /g, ''), found = [];\n" +
  "  if (!want) return found;\n" +
  "  const search = (words, next) => {\n" +
  "    let line = '';\n" +
  "    const marks = [];\n" +
  "    for (const word of words) { const letters = [...word.text]; letters.forEach((letter, i) => { for (const one of plain(letter)) { line += one; marks.push([word, i / letters.length, (i + 1) / letters.length]); } }); }\n" +
  "    for (let at = line.indexOf(want); at >= 0; at = line.indexOf(want, at + want.length)) {\n" +
  "      const boxes = new Map(), hit = marks.slice(at, at + want.length);\n" +
  "      if (next && (next.has(hit[0][0]) || !next.has(hit.at(-1)[0]))) continue;\n" +
  "      for (const [word, from, to] of hit) { const held = boxes.get(word); boxes.set(word, held ? [Math.min(held[0], from), Math.max(held[1], to)] : [from, to]); }\n" +
  "      // Letters are not equally wide, so the place of a part of a word is taken a little wider. Words written upwards are taken whole.\n" +
  "      const parts = [...boxes].map(([word, [from, to]]) => { const upright = word.w >= word.h || word.text.length < 3, slack = from > 0 || to < 1 ? word.size * 0.6 : 0; return upright && !word.note ? { word, x: Math.max(word.x, word.x + word.w * from - slack), y: word.y, right: Math.min(word.x + word.w, word.x + word.w * to + slack), bottom: word.y + word.h } : { word, x: word.x, y: word.y, right: word.x + word.w, bottom: word.y + word.h }; });\n" +
  "      for (const line of next ? [parts.filter((one) => !next.has(one.word)), parts.filter((one) => next.has(one.word))] : [parts]) {\n" +
  "        const x = Math.min(...line.map((one) => one.x)), y = Math.min(...line.map((one) => one.y));\n" +
  "        found.push({ x, y, w: Math.max(...line.map((one) => one.right)) - x, h: Math.max(...line.map((one) => one.bottom)) - y });\n" +
  "      }\n" +
  "    }\n" +
  "  };\n" +
  "  const rows = rowsOf(page);\n" +
  "  rows.forEach((row, i) => { search(row.words); if (over && rows[i + 1]) search([...row.words, ...rows[i + 1].words], new Set(rows[i + 1].words)); });\n" +
  "  page.words.filter((one) => one.note).forEach((one) => search([one]));\n" +
  "  return found;\n" +
  "}\n" +
  "\n" +
  "/** The tables of the pages as rows of cells. An empty cell stays empty, and a table that goes on over a page is one table. */\n" +
  "function tablesOf(pages) {\n" +
  "  const tables = [];\n" +
  "  for (const page of pages) {\n" +
  "    const rows = rowsOf(page).map((row) => {\n" +
  "      const cells = [];\n" +
  "      for (const word of row.words) { const last = cells.at(-1), gap = last ? word.x - last.right : 0; if (last && gap < Math.max(word.size, 6) * 1.1) { last.right = Math.max(last.right, word.x + word.w); last.words.push(word); } else cells.push({ x: word.x, right: word.x + word.w, words: [word] }); }\n" +
  "      return { ...row, cells };\n" +
  "    });\n" +
  "    const write = (words) => { let text = '', end; for (const word of words) { text += (end !== undefined && word.x - end > word.size * 0.15 && !/\\s$/.test(text) && !/^\\s/.test(word.text) ? ' ' : '') + word.text; end = word.x + word.w; } return text.replace(/\\s+/g, ' ').trim(); };\n" +
  "    const finish = (run, first) => {\n" +
  "      while (run.length && run.at(-1).cells.length < 2) run.pop();\n" +
  "      const most = Math.max(0, ...run.map((row) => row.cells.length)), full = run.filter((row) => row.cells.length === most);\n" +
  "      if (most < 2 || run.length < (most === 2 ? 3 : 2)) return;\n" +
  "      const columns = Array.from({ length: most }, (_, i) => ({ x: Math.min(...full.map((row) => row.cells[i].x)), right: Math.max(...full.map((row) => row.cells[i].right)) }));\n" +
  "      const near = (word) => { let best = 0, least = Infinity; columns.forEach((column, i) => { const away = Math.max(column.x - (word.x + word.w), word.x - column.right, 0), middle = Math.abs((column.x + column.right) / 2 - (word.x + word.w / 2)); if (away * 1000 + middle < least) { least = away * 1000 + middle; best = i; } }); return best; };\n" +
  "      const out = [];\n" +
  "      for (const row of run) {\n" +
  "        const parts = columns.map(() => []);\n" +
  "        // A row with every cell keeps its own cells; in another one each word goes to the column it stands in.\n" +
  "        if (row.cells.length === most) row.cells.forEach((cell, i) => { parts[i] = cell.words; }); else row.cells.forEach((cell) => cell.words.forEach((word) => parts[near(word)].push(word)));\n" +
  "        const cells = parts.map(write), filled = cells.filter(Boolean).length, only = cells.findIndex(Boolean), before = out.at(-1);\n" +
  "        // One cell alone in a later column, close below: the words of the cell above went on.\n" +
  "        if (filled === 1 && only > 0 && before && row.middle - before.middle < row.h * 1.6) { before.cells[only] = (before.cells[only] + ' ' + cells[only]).trim(); before.middle = row.middle; continue; }\n" +
  "        out.push({ cells, middle: row.middle });\n" +
  "      }\n" +
  "      const body = out.map((row) => row.cells), long = body.flat().filter((cell) => cell.length > 45).length;\n" +
  "      // Two columns of running text side by side are not a table.\n" +
  "      if (body.length < 2 || (most === 2 && long > body.length * 0.7)) return;\n" +
  "      const last = tables.at(-1), start = columns.map((column) => column.x);\n" +
  "      if (first && last && last.pages.at(-1) === page.number - 1 && last.open && last.rows[0].length === most && last.start.every((x, i) => Math.abs(x - start[i]) < 25)) {\n" +
  "        const again = body[0].join('\\u0000') === last.rows[0].join('\\u0000');\n" +
  "        last.rows.push(...(again ? body.slice(1) : body)); last.pages.push(page.number); last.open = run.at(-1) === rows.filter((row) => row.cells.length > 1).at(-1);\n" +
  "      } else tables.push({ rows: body, pages: [page.number], start, open: run.at(-1) === rows.filter((row) => row.cells.length > 1).at(-1) });\n" +
  "    };\n" +
  "    let run = [], first = true;\n" +
  "    const end = () => { const had = run.some((row) => row.cells.length > 1); finish(run, first); if (had) first = false; run = []; };\n" +
  "    rows.forEach((row, i) => {\n" +
  "      const before = rows[i - 1], near = before && row.middle - before.middle < Math.max(row.h, before.h) * 3.2, next = rows[i + 1];\n" +
  "      if (run.length && !near) end();\n" +
  "      if (row.cells.length > 1 || (run.length && next && next.cells.length > 1 && row.cells[0].right - row.cells[0].x < page.width * 0.5) || (run.length && row.cells[0].x > run[0].cells[0].right)) run.push(row); else end();\n" +
  "    });\n" +
  "    end();\n" +
  "  }\n" +
  "  return tables.map(({ rows, pages: on }) => ({ rows, pages: on }));\n" +
  "}\n" +
  "\n" +
  "const canvasOf = (width, height) => {\n" +
  "  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));\n" +
  "  if (typeof document === 'undefined') return stop('this needs a browser that can draw');\n" +
  "  return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });\n" +
  "};\n" +
  "const bytesOf = async (canvas, type, quality) => {\n" +
  "  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type, quality }) : await new Promise((done) => { canvas.toBlob(done, type, quality); });\n" +
  "  return blob ? new Uint8Array(await blob.arrayBuffer()) : stop('the picture could not be written');\n" +
  "};\n" +
  "\n" +
  "/** A page drawn as a picture, with black over the given places. */\n" +
  "async function paintPage(pdfjs, bytes, number, options) {\n" +
  "  const { dpi = 200, cover = [], type = 'image/jpeg', quality = 0.88 } = options || {}, task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }), pdf = await task.promise;\n" +
  "  try {\n" +
  "    const page = await pdf.getPage(number), base = page.getViewport({ scale: 1 }), scale = Math.min(dpi / 72, Math.sqrt(20e6 / (base.width * base.height))), view = page.getViewport({ scale });\n" +
  "    const canvas = canvasOf(view.width, view.height), pen = canvas.getContext('2d');\n" +
  "    pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);\n" +
  "    await page.render({ canvasContext: pen, viewport: view }).promise;\n" +
  "    pen.setTransform(1, 0, 0, 1, 0, 0); pen.fillStyle = '#000';\n" +
  "    for (const box of cover) pen.fillRect(Math.floor(box.x * scale), Math.floor(box.y * scale), Math.ceil(box.w * scale), Math.ceil(box.h * scale));\n" +
  "    return { bytes: await bytesOf(canvas, type, quality), width: base.width, height: base.height, pixels: [canvas.width, canvas.height] };\n" +
  "  } finally { await task.destroy(); }\n" +
  "}\n" +
  "\n" +
  "/** How a photo says it was held, 1 when it is upright. A PDF does not turn it, so it has to be turned before. */\n" +
  "function heldOf(bytes) {\n" +
  "  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;\n" +
  "  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);\n" +
  "  for (let at = 2; at + 4 < bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda; at += 2 + view.getUint16(at + 2)) {\n" +
  "    if (bytes[at + 1] !== 0xe1 || at + 18 > bytes.length || view.getUint32(at + 4) !== 0x45786966) continue;\n" +
  "    const start = at + 10, small = view.getUint16(start) === 0x4949, first = start + view.getUint32(start + 4, small);\n" +
  "    if (first + 2 > bytes.length) return 1;\n" +
  "    for (let i = 0, count = view.getUint16(first, small); i < count && first + 14 + i * 12 <= bytes.length; i++) if (view.getUint16(first + 2 + i * 12, small) === 0x0112) return view.getUint16(first + 10 + i * 12, small);\n" +
  "  }\n" +
  "  return 1;\n" +
  "}\n" +
  "async function pictureIn(doc, bytes) {\n" +
  "  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8, png = bytes[0] === 0x89 && bytes[1] === 0x50;\n" +
  "  if (jpg && heldOf(bytes) === 1) return doc.embedJpg(bytes);\n" +
  "  if (png) return doc.embedPng(bytes);\n" +
  "  if (typeof createImageBitmap === 'undefined') stop('this kind of picture needs a browser to be read');\n" +
  "  const bitmap = await createImageBitmap(new Blob([bytes])).catch(() => stop('one of the pictures could not be read')), canvas = canvasOf(bitmap.width, bitmap.height);\n" +
  "  canvas.getContext('2d').drawImage(bitmap, 0, 0);\n" +
  "  return jpg ? doc.embedJpg(await bytesOf(canvas, 'image/jpeg', 0.92)) : doc.embedPng(await bytesOf(canvas, 'image/png'));\n" +
  "}\n" +
  "\n" +
  "const colorOf = (PDFLib, text, other) => { const hex = /^#?([\\da-f]{6})$/i.exec(text || other); return hex ? PDFLib.rgb(...[0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16) / 255)) : stop('\"' + text + '\" is not a colour such as #1a2b3c'); };\n" +
  "/** Words as a picture, for scripts the fonts of a PDF do not hold. The device's own fonts join and order the letters. */\n" +
  "async function wordsAsPicture(doc, text, size, color) {\n" +
  "  const pen = canvasOf(8, 8).getContext('2d'), font = size * 4 + 'px \"Noto Sans\", \"Nirmala UI\", \"Segoe UI\", \"Noto Nastaliq Urdu\", sans-serif', lines = text.split('\\n');\n" +
  "  pen.font = font;\n" +
  "  const width = Math.max(...lines.map((line) => pen.measureText(line).width)) + size, high = size * 6.4, canvas = canvasOf(width, high * lines.length), ink = canvas.getContext('2d');\n" +
  "  ink.font = font; ink.fillStyle = /^#/.test(color) ? color : '#' + color; ink.textBaseline = 'middle';\n" +
  "  const back = /^[^\\p{L}]*[\\p{Script=Arabic}\\p{Script=Hebrew}]/u.test(text); ink.direction = back ? 'rtl' : 'ltr'; ink.textAlign = back ? 'right' : 'left';\n" +
  "  lines.forEach((line, i) => ink.fillText(line, back ? width - size / 2 : size / 2, high * (i + 0.5)));\n" +
  "  return { image: await doc.embedPng(await bytesOf(canvas, 'image/png')), width: width / 4, height: (high * lines.length) / 4 };\n" +
  "}\n" +
  "\n" +
  "/** Puts words or a picture on a page, upright as the page is seen. */\n" +
  "async function putOn(PDFLib, doc, page, stamp, tools) {\n" +
  "  const view = seen(page), { width: W, height: H } = view, size = stamp.size || (stamp.watermark ? 60 : 11), angle = stamp.angle ?? (stamp.watermark ? 45 : 0), color = stamp.color || (stamp.watermark ? '#999999' : '#111111'), opacity = stamp.opacity ?? (stamp.watermark ? 0.3 : 1);\n" +
  "  let w, h, draw;\n" +
  "  const [fx, fy, fw, fh] = stamp.at || [], anchor = tools.anchor;\n" +
  "  if (stamp.picture) {\n" +
  "    const image = await tools.picture(stamp.picture), room = [(fw || stamp.width || 0.25) * W, fh ? fh * H : Infinity], scale = Math.min(room[0] / image.width, room[1] / image.height);\n" +
  "    w = image.width * scale; h = image.height * scale;\n" +
  "    draw = (place) => page.drawImage(image, { ...place, width: w, height: h, opacity });\n" +
  "  } else {\n" +
  "    const font = await tools.font(stamp.bold || stamp.watermark), clean = String(stamp.text).replace(/\\t/g, ' ').replace(/\\r/g, '');\n" +
  "    let fits = true;\n" +
  "    try { clean.split('\\n').forEach((line) => font.encodeText(line)); } catch { fits = false; }\n" +
  "    if (fits) {\n" +
  "      let at = size;\n" +
  "      const lines = [], wide = (text) => font.widthOfTextAtSize(text, at), most = fw ? fw * W : W * (stamp.watermark ? 1.1 : 0.94);\n" +
  "      if (stamp.watermark) at = Math.min(size, (size * most) / Math.max(1, ...clean.split('\\n').map(wide)));\n" +
  "      for (const line of clean.split('\\n')) { let held = ''; for (const word of line.split(' ')) { const next = held ? held + ' ' + word : word; if (held && wide(next) > most) { lines.push(held); held = word; } else held = next; } lines.push(held); }\n" +
  "      w = Math.max(...lines.map(wide)); h = at * (0.95 + 1.25 * (lines.length - 1)) + at * 0.25;\n" +
  "      const turn = PDFLib.degrees(view.turn + angle), ink = colorOf(PDFLib, color);\n" +
  "      draw = (place, move) => lines.forEach((line, i) => page.drawText(line, { ...move(0, h - at * 0.95 - i * at * 1.25), size: at, font, color: ink, opacity, rotate: turn }));\n" +
  "    } else {\n" +
  "      const made = await wordsAsPicture(doc, clean, size, color), scale = Math.min(1, (fw ? fw * W : W * 0.94) / made.width);\n" +
  "      w = made.width * scale; h = made.height * scale;\n" +
  "      draw = (place) => page.drawImage(made.image, { ...place, width: w, height: h, opacity });\n" +
  "    }\n" +
  "  }\n" +
  "  const gap = Math.min(W, H) * 0.045, where = stamp.watermark ? 'center' : stamp.place || 'bottom-right';\n" +
  "  let left, top;\n" +
  "  if (anchor) { left = stamp.above ? anchor.x : anchor.x + anchor.w + size * 0.5; top = stamp.above ? anchor.y - h - 1 : anchor.y + anchor.h / 2 - h / 2; }\n" +
  "  else if (stamp.at) { left = fx * W; top = fy * H; }\n" +
  "  else { left = /left/.test(where) ? gap : /right/.test(where) ? W - gap - w : (W - w) / 2; top = /top/.test(where) ? gap : /bottom/.test(where) ? H - gap - h : (H - h) / 2; }\n" +
  "  left = Math.max(0, Math.min(left, W - (angle ? 0 : w))); top = Math.max(0, Math.min(top, H - (angle ? 0 : h)));\n" +
  "  // Turned about its own middle, so a slanted mark stays where it was put.\n" +
  "  const rad = (angle * Math.PI) / 180, cx = left + w / 2, cy = top + h / 2, move = (x, y) => { const dx = x - w / 2, dy = y - h / 2; return view.at(cx + dx * Math.cos(rad) - dy * Math.sin(rad), cy - (dx * Math.sin(rad) + dy * Math.cos(rad))); };\n" +
  "  draw({ ...move(0, 0), rotate: PDFLib.degrees(view.turn + angle) }, move);\n" +
  "}\n" +
  "\n" +
  "/** The fields of a form as a person would name them. */\n" +
  "function fieldsOf(PDFLib, doc) {\n" +
  "  const kinds = [['PDFTextField', 'text'], ['PDFCheckBox', 'tick'], ['PDFRadioGroup', 'one of'], ['PDFDropdown', 'one of'], ['PDFOptionList', 'one of'], ['PDFSignature', 'signature']];\n" +
  "  let fields = [];\n" +
  "  try { fields = doc.getForm().getFields(); } catch { /* a broken form is no form */ }\n" +
  "  return fields.map((field) => {\n" +
  "    const kind = (kinds.find(([name]) => field instanceof PDFLib[name]) || [0, 'button'])[1];\n" +
  "    let value;\n" +
  "    try { value = kind === 'text' ? field.getText() : kind === 'tick' ? field.isChecked() : kind === 'one of' ? [field.getSelected()].flat().filter(Boolean).join(', ') : undefined; } catch { /* unreadable */ }\n" +
  "    return { name: field.getName(), kind, ...(kind === 'one of' ? { options: field.getOptions() } : {}), ...(value ? { value } : {}), field };\n" +
  "  });\n" +
  "}\n" +
  "async function fillIn(PDFLib, doc, values, notes) {\n" +
  "  const form = doc.getForm(), fields = fieldsOf(PDFLib, doc), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);\n" +
  "  if (form.hasXFA && form.hasXFA()) form.deleteXFA();\n" +
  "  for (const [name, value] of Object.entries(values)) {\n" +
  "    const one = fields.find((field) => field.name === name) || fields.find((field) => plain(field.name) === plain(name));\n" +
  "    if (!one) stop(fields.length ? 'the form has no field \"' + name + '\". Its fields: ' + fields.slice(0, 40).map((field) => field.name).join(', ') : 'this PDF has no fields to fill. Put the words on the page with stamp, after the label they belong to');\n" +
  "    const { field, kind } = one;\n" +
  "    if (kind === 'signature' || kind === 'button') stop('\"' + name + '\" is a ' + kind + ' field and cannot be typed into');\n" +
  "    if (kind === 'tick') { if (value === true || /^(?:true|yes|x|on|1|checked|ja|oui|s[ií]|हाँ|ہاں)$/i.test(String(value))) field.check(); else field.uncheck(); continue; }\n" +
  "    if (kind === 'one of') {\n" +
  "      const option = one.options.find((text) => plain(text) === plain(value));\n" +
  "      if (!option) stop('\"' + value + '\" is not a choice of \"' + name + '\": ' + one.options.join(', '));\n" +
  "      field.select(option); continue;\n" +
  "    }\n" +
  "    const text = String(value), most = field.getMaxLength();\n" +
  "    if (most !== undefined && text.length > most) stop('\"' + name + '\" has room for ' + most + ' characters only');\n" +
  "    let fits = true;\n" +
  "    try { font.encodeText(text.replace(/[\\r\\n]/g, ' ')); } catch { fits = false; }\n" +
  "    if (fits) { field.setText(text); field.updateAppearances(font); continue; }\n" +
  "    // Hindi, Urdu, Chinese and others: drawn with the device's fonts where the field stands.\n" +
  "    const places = field.acroField.getWidgets().map((widget) => ({ box: widget.getRectangle(), page: doc.getPages().find((page) => { const list = page.node.Annots(); return list && Array.from({ length: list.size() }, (_, i) => list.lookup(i)).includes(widget.dict); }) }));\n" +
  "    // The field lies over the page: with its background it would cover what is drawn there.\n" +
  "    for (const widget of field.acroField.getWidgets()) { const look = widget.getAppearanceCharacteristics(); if (look) look.dict.delete(PDFLib.PDFName.of('BG')); }\n" +
  "    field.setText('');\n" +
  "    field.updateAppearances(font);\n" +
  "    for (const { box, page } of places) if (page) { const made = await wordsAsPicture(doc, text, 11, '#111111'), scale = Math.min(box.width / made.width, box.height / made.height, 1.6); page.drawImage(made.image, { x: box.x + 1, y: box.y + (box.height - made.height * scale) / 2, width: made.width * scale, height: made.height * scale }); }\n" +
  "    field.enableReadOnly();\n" +
  "    notes.push('\"' + name + '\" was written on the page itself, because the form\\'s font has no such letters.');\n" +
  "  }\n" +
  "}\n" +
  "\n" +
  "/** Photos in a PDF made smaller. Words and drawings stay as they are, sharp and searchable. */\n" +
  "async function lighter(PDFLib, doc, side, quality) {\n" +
  "  const { PDFName, PDFRawStream, PDFArray, PDFNumber } = PDFLib;\n" +
  "  let saved = 0;\n" +
  "  for (const [ref, item] of doc.context.enumerateIndirectObjects()) {\n" +
  "    if (!(item instanceof PDFRawStream) || item.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;\n" +
  "    let filter = item.dict.lookup(PDFName.of('Filter')), space = item.dict.lookup(PDFName.of('ColorSpace'));\n" +
  "    if (filter instanceof PDFArray) filter = filter.size() === 1 ? filter.lookup(0) : undefined;\n" +
  "    if (filter !== PDFName.of('DCTDecode') || item.dict.has(PDFName.of('Decode')) || item.contents.length < 40_000) continue;\n" +
  "    if (space instanceof PDFArray) { const profile = space.lookup(1); space = space.lookup(0) === PDFName.of('ICCBased') && profile && profile.dict && [1, 3].includes(profile.dict.lookup(PDFName.of('N')).asNumber()) ? PDFName.of('DeviceRGB') : undefined; }\n" +
  "    if (space !== PDFName.of('DeviceRGB') && space !== PDFName.of('DeviceGray')) continue;\n" +
  "    const bitmap = await createImageBitmap(new Blob([item.contents], { type: 'image/jpeg' }), { imageOrientation: 'none' }).catch(() => undefined);\n" +
  "    if (!bitmap) continue;\n" +
  "    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height)), canvas = canvasOf(bitmap.width * scale, bitmap.height * scale);\n" +
  "    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);\n" +
  "    const bytes = await bytesOf(canvas, 'image/jpeg', quality);\n" +
  "    if (bytes.length > item.contents.length * 0.9) continue;\n" +
  "    const dict = item.dict.clone(doc.context);\n" +
  "    dict.set(PDFName.of('Width'), PDFNumber.of(canvas.width)); dict.set(PDFName.of('Height'), PDFNumber.of(canvas.height));\n" +
  "    dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB')); dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8)); dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode')); dict.delete(PDFName.of('DecodeParms'));\n" +
  "    doc.context.assign(ref, PDFRawStream.of(dict, bytes));\n" +
  "    saved += item.contents.length - bytes.length;\n" +
  "  }\n" +
  "  return saved;\n" +
  "}\n" +
  "\n" +
  "/** Pages laid on sheets of a chosen size, one or several on each. */\n" +
  "async function sheetsOf(PDFLib, doc, paper, many) {\n" +
  "  const out = await PDFLib.PDFDocument.create(), pages = doc.getPages(), cols = many === 2 ? 1 : Math.ceil(Math.sqrt(many)), down = Math.ceil(many / cols);\n" +
  "  const embedded = await out.embedPages(pages, pages.map((page) => { const box = page.getCropBox(); return { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height }; }));\n" +
  "  for (let from = 0; from < pages.length; from += many) {\n" +
  "    const first = seen(pages[from]), size = PAPER[paper || 'a4'], wide = first.width > first.height, sheet = out.addPage(many === 1 && wide ? [size[1], size[0]] : many === 2 ? (wide ? size : [size[1], size[0]]) : wide ? [size[1], size[0]] : size), across = many === 2 && !wide ? 2 : cols, rows = many === 2 && !wide ? 1 : down;\n" +
  "    const gap = many === 1 ? 0 : 12, w = (sheet.getWidth() - gap * (across + 1)) / across, h = (sheet.getHeight() - gap * (rows + 1)) / rows;\n" +
  "    for (let i = 0; i < many && from + i < pages.length; i++) {\n" +
  "      const view = seen(pages[from + i]), scale = Math.min(w / view.width, h / view.height), sw = view.width * scale, sh = view.height * scale;\n" +
  "      const x = gap + (i % across) * (w + gap) + (w - sw) / 2, y = sheet.getHeight() - gap - Math.floor(i / across) * (h + gap) - (h + sh) / 2, [ox, oy] = view.turn === 90 ? [0, sh] : view.turn === 180 ? [sw, sh] : view.turn === 270 ? [sw, 0] : [0, 0];\n" +
  "      sheet.drawPage(embedded[from + i], { x: x + ox, y: y + oy, xScale: scale, yScale: scale, rotate: PDFLib.degrees(-view.turn) });\n" +
  "    }\n" +
  "  }\n" +
  "  return out;\n" +
  "}\n" +
  "\n" +
  "/**\n" +
  " * Makes one PDF, or several when it is split. job: { parts: [{ file, pages }], fill, flat, turn: [{ pages, by }], crop, hide: [{ words }|{ pages, at }],\n" +
  " * stamp: [{ text|picture, pages, place|at|after|above, … }], numbers, paper, perSheet, smaller, each, title }.\n" +
  " * files: name → bytes. The result says what was done, and is opened again before it is given.\n" +
  " */\n" +
  "async function makePdf(job, { files, PDFLib, pdfjs }) {\n" +
  "  const { PDFDocument, StandardFonts, degrees } = PDFLib, notes = [], bytesFor = (id) => files[id] || stop('there is no file ' + id), needsWords = () => pdfjs || stop('finding words needs pdf.js');\n" +
  "  const parts = job.parts && job.parts.length ? job.parts : Object.keys(files).slice(0, 1).map((file) => ({ file })), only = parts.length === 1 && isPdf(bytesFor(parts[0].file)) && parts[0].pages === undefined && !job.hide;\n" +
  "  const opened = new Map(), origins = [];\n" +
  "  const open = async (id) => {\n" +
  "    if (opened.has(id)) return opened.get(id);\n" +
  "    let doc = await openPdf(PDFLib, bytesFor(id), id);\n" +
  "    const fields = fieldsOf(PDFLib, doc);\n" +
  "    if (fields.some((one) => one.kind === 'signature' && one.field.acroField.dict.has(PDFLib.PDFName.of('V')))) notes.push(id + ' was signed digitally. A changed copy no longer carries a valid signature.');\n" +
  "    if (job.fill && (!job.fillFile || job.fillFile === id) && fields.length) await fillIn(PDFLib, doc, job.fill, notes);\n" +
  "    if (fields.length && (job.flat || !only)) { doc.getForm().flatten(); if (!job.flat) notes.push('The form fields of ' + id + ' became fixed text.'); }\n" +
  "    if (fields.length && !only) doc = await settled(PDFLib, doc);\n" +
  "    opened.set(id, doc);\n" +
  "    return doc;\n" +
  "  };\n" +
  "  if (job.fill && !parts.some((part) => isPdf(bytesFor(part.file)))) stop('there is no form to fill');\n" +
  "  let doc;\n" +
  "  if (only) { doc = await open(parts[0].file); if (job.fill && !fieldsOf(PDFLib, doc).length && !job.flat) stop('this PDF has no fields to fill. Put the words on the page with stamp, after the label they belong to'); }\n" +
  "  else {\n" +
  "    doc = await PDFDocument.create();\n" +
  "    for (const part of parts) {\n" +
  "      const bytes = bytesFor(part.file);\n" +
  "      if (!isPdf(bytes)) {\n" +
  "        const image = await pictureIn(doc, bytes), scale = Math.min(1, 842 / Math.max(image.width, image.height));\n" +
  "        doc.addPage([image.width * scale, image.height * scale]).drawImage(image, { x: 0, y: 0, width: image.width * scale, height: image.height * scale });\n" +
  "        origins.push({ file: part.file, page: 1 });\n" +
  "        continue;\n" +
  "      }\n" +
  "      const source = await open(part.file), wanted = pageList(part.pages, source.getPageCount());\n" +
  "      // A page asked for twice needs a copy of its own.\n" +
  "      for (const copied of [await doc.copyPages(source, wanted.map((page) => page - 1))].flat()) doc.addPage(copied);\n" +
  "      wanted.forEach((page) => origins.push({ file: part.file, page }));\n" +
  "      if (source.catalog.has(PDFLib.PDFName.of('Outlines')) && !notes.some((note) => /bookmarks/.test(note))) notes.push('The bookmarks of the original are not in the new file.');\n" +
  "    }\n" +
  "  }\n" +
  "  const total = () => doc.getPageCount(), pagesFor = (spec) => pageList(spec, total());\n" +
  "  for (const { pages, by } of job.turn || []) { if (by % 90) stop('pages turn by 90, 180 or 270'); for (const number of pagesFor(pages)) { const page = doc.getPage(number - 1); page.setRotation(degrees((((page.getRotation().angle + by) % 360) + 360) % 360)); } }\n" +
  "\n" +
  "  if (job.hide) {\n" +
  "    doc = await settled(PDFLib, doc);\n" +
  "    const now = await doc.save({ useObjectStreams: false }), pages = await wordsOf(needsWords(), now), cover = new Map(), add = (number, boxes) => cover.set(number, [...(cover.get(number) || []), ...boxes]);\n" +
  "    for (const one of job.hide) {\n" +
  "      const on = pagesFor(one.pages);\n" +
  "      if (one.at) { for (const number of on) { const page = pages[number - 1]; add(number, [{ x: one.at[0] * page.width, y: one.at[1] * page.height, w: one.at[2] * page.width, h: one.at[3] * page.height }]); } continue; }\n" +
  "      let count = 0;\n" +
  "      for (const number of on) { const boxes = findText(pages[number - 1], one.words, true); count += boxes.length; if (boxes.length) add(number, boxes.map((box) => ({ x: box.x - 1.5, y: box.y - 1.5, w: box.w + 3, h: box.h + 3 }))); }\n" +
  "      const blind = on.filter((number) => !pages[number - 1].words.length);\n" +
  "      if (!count) stop('\"' + one.words + '\" was not found' + (blind.length ? '. Pages ' + blind.join(', ') + ' hold no readable words; cover a place on them with at instead' : ''));\n" +
  "      notes.push('\"' + one.words + '\" was covered in ' + count + (count === 1 ? ' place.' : ' places.') + (blind.length ? ' Pages ' + blind.join(', ') + ' hold no readable words, so look at them yourself.' : ''));\n" +
  "    }\n" +
  "    const out = await PDFDocument.create();\n" +
  "    for (let number = 1; number <= total(); number++) {\n" +
  "      if (!cover.has(number)) { out.addPage((await out.copyPages(doc, [number - 1]))[0]); continue; }\n" +
  "      const drawn = await paintPage(pdfjs, now, number, { cover: cover.get(number) });\n" +
  "      out.addPage([drawn.width, drawn.height]).drawImage(await out.embedJpg(drawn.bytes), { x: 0, y: 0, width: drawn.width, height: drawn.height });\n" +
  "    }\n" +
  "    notes.push('Page' + (cover.size > 1 ? 's ' : ' ') + [...cover.keys()].sort((a, b) => a - b).join(', ') + ' became a picture, so nothing is left under the black. Words on ' + (cover.size > 1 ? 'them' : 'it') + ' can no longer be selected.');\n" +
  "    const clean = await out.save({ useObjectStreams: false }), left = await wordsOf(pdfjs, clean);\n" +
  "    doc = await PDFDocument.load(clean, { updateMetadata: false });\n" +
  "    for (const one of job.hide) if (one.words && pagesFor(one.pages).some((number) => findText(left[number - 1], one.words, true).length)) stop('\"' + one.words + '\" could still be read afterwards, so the file is not given');\n" +
  "  }\n" +
  "  if (job.crop) { const [x, y, w, h] = job.crop.at || job.crop; for (const number of pagesFor(job.crop.pages)) { const page = doc.getPage(number - 1), view = seen(page), a = view.at(x * view.width, y * view.height), b = view.at((x + w) * view.width, (y + h) * view.height); page.setCropBox(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)); } notes.push('The edges are out of sight, not removed: some programs can bring them back.'); }\n" +
  "  if (job.paper || job.perSheet > 1) { if (job.paper && !PAPER[plain(job.paper)]) stop('\"' + job.paper + '\" is not a known paper size: ' + Object.keys(PAPER).join(', ')); doc = await sheetsOf(PDFLib, await settled(PDFLib, doc), job.paper && plain(job.paper), job.perSheet || 1); }\n" +
  "\n" +
  "  const stamps = [...(job.stamp || [])];\n" +
  "  if (stamps.length || job.numbers) {\n" +
  "    const marks = stamps.some((one) => one.after || one.above) ? await doc.save({ useObjectStreams: false }) : undefined;\n" +
  "    if (marks) doc = await PDFDocument.load(marks, { updateMetadata: false });\n" +
  "    const fonts = {}, pictures = new Map(), tools = {\n" +
  "      font: async (bold) => (fonts[!!bold] = fonts[!!bold] || (await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica))),\n" +
  "      picture: async (id) => { if (!pictures.has(id)) { const bytes = bytesFor(id); if (isPdf(bytes)) stop(id + ' is not a picture'); pictures.set(id, await pictureIn(doc, bytes)); } return pictures.get(id); },\n" +
  "    };\n" +
  "    const words = marks ? await wordsOf(needsWords(), marks) : [];\n" +
  "    for (const stamp of stamps) {\n" +
  "      if (!stamp.text && !stamp.picture) stop('a stamp needs text or a picture');\n" +
  "      const label = stamp.after || stamp.above;\n" +
  "      if (!label) { for (const number of pagesFor(stamp.pages)) await putOn(PDFLib, doc, doc.getPage(number - 1), stamp, tools); continue; }\n" +
  "      const places = pagesFor(stamp.pages).flatMap((number) => findText(words[number - 1], label).map((anchor) => ({ number, anchor })));\n" +
  "      if (!places.length) stop('\"' + label + '\" is not written on ' + (stamp.pages === undefined ? 'any page' : 'page ' + stamp.pages) + ' as text. Give the place with at instead');\n" +
  "      const which = stamp.each ? places : [places[(stamp.nth || 1) - 1] || stop('\"' + label + '\" stands there only ' + places.length + ' times')];\n" +
  "      if (!stamp.each && !stamp.nth && places.length > 1) notes.push('\"' + label + '\" stands in ' + places.length + ' places; the first, on page ' + places[0].number + ', was used.');\n" +
  "      for (const { number, anchor } of which) await putOn(PDFLib, doc, doc.getPage(number - 1), stamp, { ...tools, anchor });\n" +
  "    }\n" +
  "    if (job.numbers) { const { from = 1, text = '{n}', pages, place = 'bottom', size = 10, color } = job.numbers === true ? {} : job.numbers, on = pagesFor(pages), last = from + on.length - 1; for (const [i, number] of on.entries()) await putOn(PDFLib, doc, doc.getPage(number - 1), { text: text.replace(/\\{n\\}/g, from + i).replace(/\\{total\\}/g, last), place, size, color }, tools); }\n" +
  "  }\n" +
  "  if (job.title) doc.setTitle(job.title);\n" +
  "  if (job.smaller) { doc = await settled(PDFLib, doc); const saved = await lighter(PDFLib, doc, job.smaller === 'most' ? 1100 : 1700, job.smaller === 'most' ? 0.55 : 0.72); if (!saved) notes.push('It holds no photos that could be made smaller.'); }\n" +
  "\n" +
  "  const out = [];\n" +
  "  if (job.each) {\n" +
  "    const count = total(), groups = [];\n" +
  "    if (job.each === 'file') origins.forEach((one, i) => { const group = groups.at(-1); if (group && group.file === one.file) group.pages.push(i); else groups.push({ file: one.file, pages: [i] }); });\n" +
  "    else { const step = job.each === 'page' ? 1 : Number(job.each); if (!Number.isInteger(step) || step < 1) stop('each is \"page\", \"file\" or a number of pages'); for (let at = 0; at < count; at += step) groups.push({ pages: Array.from({ length: Math.min(step, count - at) }, (_, i) => at + i) }); }\n" +
  "    if (fieldsOf(PDFLib, doc).length) doc.getForm().flatten();\n" +
  "    doc = await settled(PDFLib, doc);\n" +
  "    for (const { pages } of groups) { const one = await PDFDocument.create(); for (const page of await one.copyPages(doc, pages)) one.addPage(page); out.push({ bytes: await one.save(), pages: pages.length, label: pages.length === 1 ? 'page ' + (pages[0] + 1) : 'pages ' + (pages[0] + 1) + '-' + (pages.at(-1) + 1) }); }\n" +
  "  } else out.push({ bytes: await doc.save(), pages: total() });\n" +
  "  // Opened again as any reader would: a file that does not open is never given.\n" +
  "  for (const one of out) { const again = await openPdf(PDFLib, one.bytes, 'the new file'); if (again.getPageCount() !== one.pages) stop('the new file did not come out whole'); }\n" +
  "  return { files: out, notes };\n" +
  "}\n" +
  "\n";
