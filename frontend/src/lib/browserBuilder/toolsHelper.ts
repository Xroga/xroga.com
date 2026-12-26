/**
 * xroga-tools, written into a build that imports it: the everyday jobs that Activepieces and Airflow give as ready steps
 * (ZIP, Word and Excel files, XML, signatures and tokens, grouping and totals). The code is Xroga's and runs in the page
 * or in a server function.
 */
export const TOOLS = String.raw`
/**
 * const bytes = await zipFiles({ 'a.txt': 'hello', 'img/x.png': uint8 });   const files = await unzipFiles(bytes);
 * makeXlsx({ Sales: [['Item', 'Total'], ['Tea', 12.5]] }) and makeDocx([{ heading: 'Report' }, 'A paragraph', { table: rows }])
 * give the bytes of real Excel and Word files. summarize(rows, { by: ['city'], total: { sales: ['sum', 'amount'] } }).
 */
var toolsText = new TextEncoder();
function toolsBytes(value) { return typeof value === 'string' ? toolsText.encode(value) : value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength); }
var toolsCrcTable = null;
function toolsCrc(bytes) {
  if (!toolsCrcTable) { toolsCrcTable = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; toolsCrcTable[n] = c >>> 0; } }
  var crc = 0xffffffff;
  for (var i = 0; i < bytes.length; i++) crc = toolsCrcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
async function toolsStream(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function zipFiles(files) {
  var entries = [], parts = [], offset = 0;
  for (var name of Object.keys(files)) {
    var raw = toolsBytes(files[name]), packed = raw.length > 64 ? await toolsStream(raw, new CompressionStream('deflate-raw')) : raw;
    var method = packed.length < raw.length ? 8 : 0, data = method ? packed : raw, label = toolsText.encode(name), head = new DataView(new ArrayBuffer(30));
    var crc = toolsCrc(raw);
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); head.setUint16(8, method, true); head.setUint32(10, 0x58210000, true);
    head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, raw.length, true); head.setUint16(26, label.length, true);
    entries.push({ label: label, method: method, crc: crc, size: data.length, full: raw.length, offset: offset });
    parts.push(new Uint8Array(head.buffer), label, data);
    offset += 30 + label.length + data.length;
  }
  var start = offset;
  entries.forEach(function (e) {
    var head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true); head.setUint16(4, 20, true); head.setUint16(6, 20, true); head.setUint16(8, 0x800, true); head.setUint16(10, e.method, true); head.setUint32(12, 0x58210000, true);
    head.setUint32(16, e.crc, true); head.setUint32(20, e.size, true); head.setUint32(24, e.full, true); head.setUint16(28, e.label.length, true); head.setUint32(42, e.offset, true);
    parts.push(new Uint8Array(head.buffer), e.label);
    offset += 46 + e.label.length;
  });
  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, offset - start, true); end.setUint32(16, start, true);
  parts.push(new Uint8Array(end.buffer));
  var out = new Uint8Array(offset + 22), at = 0;
  parts.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}
/** { name: bytes }. A name that would leave its folder is refused, and so is an archive larger than limit unpacked. */
async function unzipFiles(source, limit) {
  var bytes = source.arrayBuffer ? new Uint8Array(await source.arrayBuffer()) : toolsBytes(source), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  var end = bytes.length - 22, out = {}, room = limit || 200 * 1024 * 1024, used = 0;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a ZIP file.');
  var at = view.getUint32(end + 16, true), many = view.getUint16(end + 10, true);
  for (var i = 0; i < many; i++) {
    var method = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true), size = view.getUint32(at + 20, true), full = view.getUint32(at + 24, true);
    var nameLength = view.getUint16(at + 28, true), skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    var name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + skip;
    if (name.endsWith('/')) continue;
    if (name.startsWith('/') || name.indexOf('\\') >= 0 || name.split('/').indexOf('..') >= 0) throw new Error('The ZIP has an unsafe file name: ' + name);
    used += full;
    if (used > room) throw new Error('The ZIP unpacks to more than is allowed.');
    var data = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), packed = bytes.subarray(data, data + size);
    var raw = method === 0 ? packed.slice() : method === 8 ? await toolsInflate(packed, full) : null;
    if (!raw) throw new Error('The ZIP uses a packing method that cannot be read: ' + name);
    if (raw.length !== full || toolsCrc(raw) !== crc) throw new Error('The ZIP is damaged at ' + name);
    Object.defineProperty(out, name, { value: raw, enumerable: true, writable: true, configurable: true });
  }
  return out;
}
/** Unpacks no more than was promised, so a small file cannot fill the memory. */
async function toolsInflate(packed, full) {
  var reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [], total = 0;
  for (;;) {
    var step = await reader.read();
    if (step.done) break;
    total += step.value.length;
    if (total > full) { await reader.cancel(); throw new Error('The ZIP is damaged: a file is larger than it says.'); }
    parts.push(step.value);
  }
  var out = new Uint8Array(total), at = 0;
  parts.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}
function xmlText(value) { return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
/** A small XML reader: { name, attrs, children, text }. No document type or outside entity is ever read. */
function parseXml(source) {
  var decode = function (t) { return t.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (_, e) { return e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]; }); };
  var top = { name: '', attrs: {}, children: [], text: '' }, stack = [top];
  var token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>\[]*(\[[\s\S]*?\])?\s*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gi, m, end = 0;
  while ((m = token.exec(source))) {
    if (m.index !== end) throw new Error('This XML cannot be read near position ' + end);
    end = token.lastIndex;
    var here = stack[stack.length - 1];
    if (m[1] !== undefined) here.text += m[1];
    else if (m[3]) { if (stack.length < 2 || here.name !== m[3]) throw new Error('XML tags do not match: ' + m[3]); stack.pop(); }
    else if (m[4]) {
      var attrs = {};
      (m[5] || '').replace(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, function (_, k, a, b) { attrs[k] = decode(a !== undefined ? a : b); return ''; });
      var node = { name: m[4], attrs: attrs, children: [], text: '' };
      here.children.push(node);
      if (!m[6]) { stack.push(node); if (stack.length > 200) throw new Error('This XML is nested too deeply.'); }
    } else if (m[7] !== undefined && m[7].trim()) here.text += decode(m[7]);
  }
  if (end !== source.length || stack.length !== 1 || !top.children.length) throw new Error('This XML is not complete.');
  return top.children[0];
}
var toolsMain = 'application/vnd.openxmlformats-officedocument.';
function toolsOffice(main, type, more, parts) {
  var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var files = { '[Content_Types].xml': x + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/' + main + '" ContentType="' + toolsMain + type + '"/>' + more + '</Types>',
    '_rels/.rels': x + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="' + main + '"/></Relationships>' };
  Object.keys(parts).forEach(function (name) { files[name] = x + parts[name]; });
  return zipFiles(files);
}
/** A real .xlsx: one sheet per key. A number stays a number, a text that looks like a formula stays text. */
function makeXlsx(sheets) {
  var ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', names = Object.keys(sheets), parts = {};
  var column = function (i) { var out = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + (i - 1) % 26) + out; return out; };
  var used = {}, safe = names.map(function (n, i) { var clean = String(n).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Sheet' + (i + 1); while (used[clean.toLowerCase()]) clean = clean.slice(0, 28) + ' ' + (i + 1); used[clean.toLowerCase()] = 1; return clean; });
  names.forEach(function (name, i) {
    parts['xl/worksheets/sheet' + (i + 1) + '.xml'] = '<worksheet xmlns="' + ns + '"><sheetData>' + sheets[name].map(function (row, r) {
      return '<row r="' + (r + 1) + '">' + row.map(function (v, c) {
        var at = ' r="' + column(c) + (r + 1) + '"';
        if (v === null || v === undefined) return '';
        if (typeof v === 'number' && isFinite(v)) return '<c' + at + '><v>' + v + '</v></c>';
        if (typeof v === 'boolean') return '<c' + at + ' t="b"><v>' + (v ? 1 : 0) + '</v></c>';
        return '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + xmlText(v instanceof Date ? v.toISOString().slice(0, 10) : v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('') + '</sheetData></worksheet>';
  });
  parts['xl/workbook.xml'] = '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets>' + safe.map(function (n, i) { return '<sheet name="' + xmlText(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>';
  parts['xl/_rels/workbook.xml.rels'] = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '</Relationships>';
  return toolsOffice('xl/workbook.xml', 'spreadsheetml.sheet.main+xml', names.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + toolsMain + 'spreadsheetml.worksheet+xml"/>'; }).join(''), parts);
}
/** The rows of each sheet of an .xlsx: { name: rows }. Dates come as the numbers Excel stores. */
async function readXlsx(source) {
  var files = await unzipFiles(source), text = function (name) { return files[name] ? new TextDecoder().decode(files[name]) : ''; };
  var all = function (node, name, out) { out = out || []; node.children.forEach(function (c) { if (c.name.replace(/^.*:/, '') === name) out.push(c); else all(c, name, out); }); return out; };
  var words = function (node) { return all(node, 't').map(function (t) { return t.text; }).join(''); };
  var shared = text('xl/sharedStrings.xml') ? all(parseXml(text('xl/sharedStrings.xml')), 'si').map(words) : [];
  var targets = {}, out = {};
  all(parseXml(text('xl/_rels/workbook.xml.rels')), 'Relationship').forEach(function (r) { targets[r.attrs.Id] = r.attrs.Target.replace(/^\/?(xl\/)?/, 'xl/'); });
  all(parseXml(text('xl/workbook.xml')), 'sheet').forEach(function (sheet) {
    var rows = [];
    all(parseXml(text(targets[sheet.attrs['r:id']])), 'row').forEach(function (row, r) {
      var line = [];
      all(row, 'c').forEach(function (cell, c) {
        var ref = /^[A-Z]+/.exec(cell.attrs.r || ''), at = ref ? ref[0].split('').reduce(function (n, ch) { return n * 26 + ch.charCodeAt(0) - 64; }, 0) - 1 : c;
        var v = all(cell, 'v')[0], kind = cell.attrs.t;
        line[at] = kind === 'inlineStr' ? words(cell) : !v ? null : kind === 's' ? shared[Number(v.text)] : kind === 'b' ? v.text === '1' : kind === 'str' || kind === 'e' ? v.text : Number(v.text);
      });
      rows[(Number(row.attrs.r) || r + 1) - 1] = Array.from(line, function (v) { return v === undefined ? null : v; });
    });
    out[sheet.attrs.name] = Array.from(rows, function (r) { return r || []; });
  });
  return out;
}
/** A real .docx from blocks: a string, { heading, level }, { list: [...] } or { table: rows }, the first row bold. */
function makeDocx(blocks) {
  var para = function (value, o) {
    o = o || {};
    var run = '<w:rPr>' + (o.bold ? '<w:b/>' : '') + (o.size ? '<w:sz w:val="' + o.size + '"/>' : '') + '</w:rPr>';
    return '<w:p><w:pPr><w:spacing w:after="120"/>' + (o.indent ? '<w:ind w:left="720" w:hanging="360"/>' : '') + '</w:pPr>' + String(value).split('\n').map(function (line, i) { return '<w:r>' + run + (i ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + xmlText(line) + '</w:t></w:r>'; }).join('') + '</w:p>';
  };
  var body = blocks.map(function (b) {
    if (typeof b === 'string') return para(b);
    if (b.heading !== undefined) return para(b.heading, { bold: true, size: [36, 30, 26][Math.min(2, (b.level || 1) - 1)] });
    if (b.list) return b.list.map(function (item) { return para('• ' + item, { indent: true }); }).join('');
    if (b.table) return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (s) { return '<w:' + s + ' w:val="single" w:sz="4"/>'; }).join('') + '</w:tblBorders></w:tblPr>' + b.table.map(function (row, r) { return '<w:tr>' + row.map(function (v) { return '<w:tc>' + para(v === null || v === undefined ? '' : v, { bold: !r }) + '</w:tc>'; }).join('') + '</w:tr>'; }).join('') + '</w:tbl>' + para('');
    throw new Error('A block is a text, { heading }, { list } or { table }.');
  }).join('');
  return toolsOffice('word/document.xml', 'wordprocessingml.document.main+xml', '', { 'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr/></w:body></w:document>' });
}
function toBase64Url(value) { var bytes = toolsBytes(value), s = ''; for (var i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function fromBase64Url(text) { return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }
function toolsHex(buffer) { return Array.from(new Uint8Array(buffer), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
async function fingerprint(value) { return toolsHex(await crypto.subtle.digest('SHA-256', toolsBytes(value))); }
function toolsKey(secret) { return crypto.subtle.importKey('raw', toolsBytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
async function sign(secret, value) { return toolsHex(await crypto.subtle.sign('HMAC', await toolsKey(secret), toolsBytes(value))); }
/** Checks a webhook's signature in constant time. "sha256=..." is accepted as sent. */
async function signatureIsRight(secret, value, given) {
  var hex = String(given || '').replace(/^sha256=/, '');
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  return crypto.subtle.verify('HMAC', await toolsKey(secret), Uint8Array.from(hex.match(/../g), function (h) { return parseInt(h, 16); }), toolsBytes(value));
}
/** A signed sign-in token (JWT, HS256). Make and check it on a server: a secret in a page is not a secret. */
async function makeToken(claims, secret, seconds) {
  var now = Math.floor(Date.now() / 1000), body = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + toBase64Url(JSON.stringify(Object.assign({ iat: now, exp: now + (seconds || 3600) }, claims)));
  return body + '.' + toBase64Url(await crypto.subtle.sign('HMAC', await toolsKey(secret), toolsBytes(body)));
}
async function readToken(token, secret, now) {
  var parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('Not a token.');
  var head = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
  if (head.alg !== 'HS256') throw new Error('The token is signed another way.');
  if (!(await crypto.subtle.verify('HMAC', await toolsKey(secret), fromBase64Url(parts[2]), toolsBytes(parts[0] + '.' + parts[1])))) throw new Error('The token was not signed here.');
  var claims = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))), at = Math.floor((now === undefined ? Date.now() : now) / 1000);
  if (claims.exp !== undefined && at >= claims.exp) throw new Error('The token has run out.');
  if (claims.nbf !== undefined && at < claims.nbf) throw new Error('The token is not valid yet.');
  return claims;
}
/** Group and total rows. total: { name: [ 'sum' | 'count' | 'average' | 'min' | 'max' | 'distinct' | 'list', field ] }. */
function summarize(rows, o) {
  var by = [].concat(o.by || []), groups = new Map();
  rows.forEach(function (row) {
    var key = JSON.stringify(by.map(function (f) { return row[f]; }));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });
  return Array.from(groups.values()).map(function (list) {
    var out = {};
    by.forEach(function (f) { out[f] = list[0][f]; });
    Object.keys(o.total || {}).forEach(function (name) {
      var how = o.total[name][0], field = o.total[name][1];
      var values = list.map(function (r) { return field === undefined ? 1 : r[field]; }).filter(function (v) { return v !== undefined && v !== null && v !== ''; });
      var numbers = values.map(Number).filter(isFinite);
      var sum = numbers.reduce(function (a, b) { return a + b; }, 0);
      var result = { count: values.length, sum: sum, average: numbers.length ? sum / numbers.length : null, min: numbers.length ? numbers.reduce(function (a, b) { return Math.min(a, b); }) : null, max: numbers.length ? numbers.reduce(function (a, b) { return Math.max(a, b); }) : null, distinct: new Set(values).size, list: values }[how];
      if (result === undefined) throw new Error('Unknown total ' + how);
      out[name] = result;
    });
    return out;
  });
}
`;
export const TOOLS_NAMES = ['zipFiles', 'unzipFiles', 'xmlText', 'parseXml', 'makeXlsx', 'readXlsx', 'makeDocx', 'toBase64Url', 'fromBase64Url', 'fingerprint', 'sign', 'signatureIsRight', 'makeToken', 'readToken', 'summarize'] as const;
