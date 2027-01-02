/**
 * Libraries Xroga writes into a build itself, when the build imports them: the model writes no line of them, so they are
 * quick, the same every time and tested here. They ship with the app, which runs without Xroga.
 *
 *  xroga-data  reads paged APIs and CSV, checks rows and merges updates (the ideas of Airbyte's loaders and dbt's tests)
 *  xroga-sql   analytical SQL over files and rows in the browser (DuckDB, MIT)
 *  xroga-rest  a ready API over named database tables (the idea of Hasura's instant APIs)
 *  xroga-flow  work in steps that survives a restart, asks a person and never pays twice (flowHelper.ts)
 *  xroga-media pictures, sound and video made in steps, again only where something changed (mediaHelper.ts)
 *  xroga-documents  joins, changes, fills, signs, blacks out and reads PDFs (paperHelper.ts, from papers/engine.js)
 *  xroga-code  QR codes drawn by the app itself, and reading them (codeHelper.ts)
 *  xroga-shape solid 3D objects from measures, with cuts, joints, words and movement, saved as GLB, STL, OBJ or 3MF
 *  xroga-game  bodies that fall and collide, controls, sound, saving, levels, characters and playing together (lib/game)
 *  xroga-engines  the same level as a Godot or Unity project (lib/game/engines.js)
 *  xroga-site  moving backgrounds and the other effects of an expensive website (lib/site)
 *  xroga-scenes  cloth reveal, giant word, rising headlines, a scroll timeline and a studio-lit 3D car (lib/site)
 *  xroga-plants  190 species of flowers, shrubs, ferns, crops, climbers, hedges, water plants and corals for games
 *  xroga-parts  working tabs, liquid shapes, lit cards and a scroll that tells a story (lib/site)
 *  xroga-3d    a stage for three.js that draws only when needed, and a check that a model's parts are joined
 *  xroga-film  original 2D and 3D animated films from a description, and one object to turn around (lib/film)
 *  xroga-charts  animated charts and counting figures for ordinary pages (lib/film)
 *  xroga-motion  timelines that can be scrubbed, tied to scrolling or saved frame by frame
 *  xroga-product  fair experiments, switches, error groups and survey scores
 *  xroga-widget  the app's assistant on any listed website, by one script tag (widgetHelper.ts)
 *  xroga-books, -stock, -booking, -plan, -crm, -team, -formula, -orders, -learn, -checks, -offline, -design  the work engines, packed by
 *              scripts/xroga/pack-libraries.mjs from backend/src/ai/work and ./engines, so chat and built apps count alike
 *  xroga-ai    tests, attacks, spending limits, caching and fallback for AI features
 */
import { SEARCH, SEARCH_NAMES } from './searchHelper';
import { WIDGET, WIDGET_NAMES } from './widgetHelper';
import { CODE, CODE_NAMES } from './codeHelper';
import { XROGA_CHARTS, XROGA_CLOTHING, XROGA_FILM } from './helpersFilm';
import { FLOW, FLOW_NAMES } from './flowHelper';
import { FLOW_PLANS, FLOW_PLAN_NAMES } from './flowPlans';
import type { BuildFiles } from './loop';
import { MEDIA, MEDIA_NAMES } from './mediaHelper';
import { PAPERS, PAPER_NAMES, PAPER_NEEDS } from './paperHelper';
import { SHOP_DESK, SHOP_DESK_NAMES } from './shopDesk';
import { SHOP, SHOP3D, SHOP3D_NAMES, SHOP_NAMES } from './shopHelper';
import { XROGA_3D, XROGA_MOTION } from './helpers3d';
import { XROGA_WORLD } from './helpersWorld';
import { XROGA_SOUND } from './helpersSound';
import { XROGA_ASSETS } from './helpersAssets';
import { XROGA_AI } from './helpersAi';
import { APP, APP_NAMES } from './appHelper';
import { SPLAT, SPLAT_NAMES } from './splatHelper';
import { VIDEO, VIDEO_NAMES } from './videoHelper';
import { EFFECTS, EFFECT_NAMES } from './effectsHelper';
import { GRAPH, GRAPH_NAMES } from './graphHelper';
import { MESH, MESH_NAMES } from './meshHelper';
import { IMAGE, IMAGE_NAMES } from './imageHelper';
import { SOUND, SOUND_NAMES } from './soundHelper';
import { TOOLS, TOOLS_NAMES } from './toolsHelper';
import { XROGA_PRODUCT } from './helpersProduct';
import { XROGA_SHAPE } from './helpersShape';
import { XROGA_GAME } from './helpersGame';
import { withImportMap } from './libraries';
import { XROGA_ENGINES } from './helpersEngines';
import { XROGA_SITE } from './helpersSite';
import { XROGA_PARTS } from './helpersParts';
import { XROGA_PLANTS } from './helpersPlants';
import { XROGA_ANIMALS } from './helpersAnimals';
import { XROGA_WILDLIFE } from './helpersWildlife';
import { XROGA_WEATHER } from './helpersWeather';
import { XROGA_GEOLOGY } from './helpersGeology';
import { XROGA_MAGIC } from './helpersMagic';
import { XROGA_SCENES } from './helpersScenes';
import { XROGA_AUDIT } from './helpersAudit';
import { WORK_LIBRARIES } from './workLibraries';

const DATA = `
async function fetchAll(url, options) {
  var o = options || {}, out = [], seen = {}, next = url, pages = 0;
  while (next && pages < (o.maxPages || 50) && !seen[next]) {
    seen[next] = 1;
    var response = await fetch(next, { headers: o.headers });
    if (response.status === 429 || response.status === 503) {
      var wait = Number(response.headers.get('retry-after')) || 2;
      await new Promise(function (done) { setTimeout(done, Math.min(wait, 30) * 1000); });
      response = await fetch(next, { headers: o.headers });
    }
    if (!response.ok) throw new Error('Reading ' + next + ' failed: ' + response.status);
    var body = await response.json();
    var items = o.items ? o.items.split('.').reduce(function (at, key) { return at && at[key]; }, body)
      : Array.isArray(body) ? body : Object.values(body).filter(Array.isArray).sort(function (a, b) { return b.length - a.length; })[0];
    if (!items || !items.length) break;
    out = out.concat(items);
    pages++;
    var link = /<([^>]+)>;\\s*rel="next"/.exec(response.headers.get('link') || '');
    var named = o.next ? o.next.split('.').reduce(function (at, key) { return at && at[key]; }, body)
      : body.next || body.next_url || body.next_page_url || (body.links && body.links.next) || (body.paging && body.paging.next);
    var found = (link && link[1]) || named;
    next = typeof found === 'string' && found ? new URL(found, next).href : null;
  }
  return out;
}

function parseCsv(text) {
  var rows = [], row = [], cell = '', quoted = false, source = String(text).replace(/^\\uFEFF/, '');
  var first = source.split(/\\r?\\n/)[0] || '';
  var mark = [',', ';', '\\t'].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
  for (var i = 0; i < source.length; i++) {
    var c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === mark) { row.push(cell); cell = ''; }
    else if (c === '\\n' || c === '\\r') {
      if (c === '\\r' && source[i + 1] === '\\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  var names = rows.shift() || [];
  return rows.filter(function (r) { return r.some(function (v) { return v !== ''; }); }).map(function (r) {
    return Object.fromEntries(names.map(function (name, i) { return [name.trim(), r[i] === undefined ? '' : r[i]]; }));
  });
}

/** Rules: { required: [], unique: [], accepted: { column: [] }, refs: { column: [] }, types: { column: 'number'|'date'|'email' } } */
function checkRows(rows, rules) {
  var r = rules || {}, seen = {}, good = [], bad = [];
  var shapes = { number: function (v) { return v !== '' && isFinite(Number(v)); }, date: function (v) { return !isNaN(Date.parse(v)); }, email: function (v) { return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v); } };
  rows.forEach(function (row, index) {
    var problems = [], text = function (column) { return row[column] === undefined || row[column] === null ? '' : String(row[column]).trim(); };
    (r.required || []).forEach(function (c) { if (!text(c)) problems.push(c + ' is missing'); });
    (r.unique || []).forEach(function (c) {
      var key = c + '\\u0001' + text(c).toLowerCase();
      if (text(c) && seen[key]) problems.push(c + ' repeats row ' + seen[key]); else seen[key] = index + 1;
    });
    Object.keys(r.accepted || {}).forEach(function (c) { if (text(c) && r.accepted[c].map(String).indexOf(text(c)) < 0) problems.push(c + ' is not one of ' + r.accepted[c].join(', ')); });
    Object.keys(r.refs || {}).forEach(function (c) { if (text(c) && r.refs[c].map(String).indexOf(text(c)) < 0) problems.push(c + ' points to nothing'); });
    Object.keys(r.types || {}).forEach(function (c) { if (text(c) && !shapes[r.types[c]](text(c))) problems.push(c + ' is not a ' + r.types[c]); });
    if (problems.length) bad.push({ row: index + 1, data: row, problems: problems }); else good.push(row);
  });
  return { good: good, bad: bad };
}

/**
 * Loads only what is new since last time and keeps it merged by id (incremental loading with a saved cursor).
 * options: { key: 'id', cursor: 'updated_at', param: 'since', mode: 'merge'|'append'|'replace', load, save } plus fetchAll's;
 * load and save keep { rows, cursor }. newColumns lists fields the source did not send before.
 */
async function syncRows(url, options) {
  var o = options || {}, state = (o.load && (await o.load())) || { rows: [], cursor: null };
  var from = url;
  if (o.cursor && state.cursor !== null) from += (url.indexOf('?') < 0 ? '?' : '&') + encodeURIComponent(o.param || 'since') + '=' + encodeURIComponent(state.cursor);
  var fresh = await fetchAll(from, o);
  var rows = o.mode === 'replace' ? fresh : o.mode === 'append' ? state.rows.concat(fresh) : mergeByKey(state.rows, fresh, o.key || 'id', o.cursor);
  var known = {};
  state.rows.forEach(function (row) { Object.keys(row).forEach(function (c) { known[c] = 1; }); });
  var newColumns = [];
  if (state.rows.length) fresh.forEach(function (row) { Object.keys(row).forEach(function (c) { if (!known[c] && newColumns.indexOf(c) < 0) newColumns.push(c); }); });
  var cursor = state.cursor;
  if (o.cursor) fresh.forEach(function (row) { if (row[o.cursor] !== undefined && (cursor === null || String(row[o.cursor]) > String(cursor))) cursor = row[o.cursor]; });
  if (o.save) await o.save({ rows: rows, cursor: cursor });
  return { rows: rows, added: fresh.length, cursor: cursor, newColumns: newColumns };
}

/** Updates a kept list with newer records by their id, so loading the same data again never duplicates it. */
function mergeByKey(kept, incoming, key, newest) {
  var by = new Map(kept.map(function (row) { return [String(row[key]), row]; }));
  incoming.forEach(function (row) {
    var old = by.get(String(row[key]));
    if (!old || !newest || String(row[newest]) >= String(old[newest])) by.set(String(row[key]), Object.assign({}, old, row));
  });
  return Array.from(by.values());
}

function parseJsonl(text) {
  return String(text).split(String.fromCharCode(10)).map(function (line) { return line.trim(); }).filter(Boolean).map(function (line) { return JSON.parse(line); });
}

/** Records from an address whatever it sends: JSON, JSON Lines, CSV or XML (options.tag names the record element), gzipped or not. */
async function readRecords(url, options) {
  var o = options || {}, response = await fetch(url, { headers: o.headers });
  if (!response.ok) throw new Error('Reading ' + url + ' failed: ' + response.status);
  var bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 31 && bytes[1] === 139) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  var text = new TextDecoder().decode(bytes).trim(), first = text.charAt(0);
  if (first === '<') {
    var tag = o.tag || 'item', found = [], block = new RegExp('<' + tag + '(?: [^>]*)?>([^]*?)</' + tag + '>', 'g'), match;
    var plain = function (v) { return v.replace('<![CDATA[', '').replace(']]>', '').split('&lt;').join('<').split('&gt;').join('>').split('&quot;').join('"').split('&apos;').join("'").split('&amp;').join('&').trim(); };
    while ((match = block.exec(text))) {
      var row = {}, field = /<([A-Za-z_][A-Za-z0-9_.:-]*)(?: [^>]*)?>([^]*?)<[/]\\1>/g, part;
      while ((part = field.exec(match[1]))) row[part[1]] = plain(part[2]);
      found.push(row);
    }
    return found;
  }
  if (first === '[') return JSON.parse(text);
  if (first === '{') { try { var body = JSON.parse(text); return Object.values(body).filter(Array.isArray)[0] || [body]; } catch (e) { return parseJsonl(text); } }
  return parseCsv(text);
}

/** Parent-child reading: for each parent, the pages of urlFor(parent), each child marked with its parent's id. */
async function fetchChildren(parents, urlFor, options) {
  var o = options || {}, out = [];
  for (var i = 0; i < parents.length; i += 4) {
    var batch = await Promise.all(parents.slice(i, i + 4).map(async function (parent) {
      return (await fetchAll(urlFor(parent), o)).map(function (child) { return Object.assign({ parent_id: parent[o.key || 'id'] }, child); });
    }));
    out = out.concat.apply(out, batch);
  }
  return out;
}

/** How many users reach each step in order. events: rows of { user, event, time }. */
function funnel(events, steps, keys) {
  var k = keys || {}, who = k.user || 'user', what = k.event || 'event', when = k.time || 'time', at = {};
  events.slice().sort(function (a, b) { return new Date(a[when]) - new Date(b[when]); }).forEach(function (e) {
    var id = e[who], done = at[id] || 0;
    if (e[what] === steps[done]) at[id] = done + 1;
  });
  return steps.map(function (step, i) {
    var count = Object.keys(at).filter(function (id) { return at[id] > i; }).length;
    return { step: step, users: count };
  }).map(function (row, i, all) { row.share = all[0].users ? row.users / all[0].users : 0; return row; });
}

/** Weekly (or period-day) cohorts by first visit, and how many came back in each later period. */
function retention(events, keys) {
  var k = keys || {}, who = k.user || 'user', when = k.time || 'time', size = (k.days || 7) * 86400000, first = {}, seen = {};
  events.forEach(function (e) { var p = Math.floor(new Date(e[when]).getTime() / size); if (first[e[who]] === undefined || p < first[e[who]]) first[e[who]] = p; });
  events.forEach(function (e) {
    var p = Math.floor(new Date(e[when]).getTime() / size), start = first[e[who]];
    var row = seen[start] || (seen[start] = []);
    (row[p - start] || (row[p - start] = {}))[e[who]] = 1;
  });
  return Object.keys(seen).sort(function (a, b) { return a - b; }).map(function (start) {
    var cells = Array.from(seen[start], function (cell) { return cell ? Object.keys(cell).length : 0; });
    return { cohort: new Date(start * size).toISOString().slice(0, 10), size: cells[0], returned: cells };
  });
}

/** Pearson correlation of two numeric columns, from -1 to 1; rows without both are left out. */
function correlation(rows, a, b) {
  var pairs = rows.filter(function (r) { return r[a] !== '' && r[b] !== '' && isFinite(Number(r[a])) && isFinite(Number(r[b])); }).map(function (r) { return [Number(r[a]), Number(r[b])]; });
  if (pairs.length < 2) return null;
  var mean = function (i) { return pairs.reduce(function (s, p) { return s + p[i]; }, 0) / pairs.length; }, mx = mean(0), my = mean(1), top = 0, xx = 0, yy = 0;
  pairs.forEach(function (p) { top += (p[0] - mx) * (p[1] - my); xx += (p[0] - mx) * (p[0] - mx); yy += (p[1] - my) * (p[1] - my); });
  return xx && yy ? top / Math.sqrt(xx * yy) : null;
}

function quantiles(values, points) {
  var sorted = values.map(Number).filter(isFinite).sort(function (a, b) { return a - b; });
  return (points || [0.5, 0.9, 0.99]).map(function (q) {
    var at = q * (sorted.length - 1), low = Math.floor(at);
    return sorted.length ? sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low) : null;
  });
}

/** Fewer points for a chart that keep its peaks and dips (largest triangle, three buckets). */
function sampleSeries(rows, x, y, limit) {
  if (rows.length <= limit || limit < 3) return rows;
  var out = [rows[0]], step = (rows.length - 2) / (limit - 2), last = 0;
  var num = function (i) { var v = rows[i][x], n = Number(v); return isFinite(n) ? n : Date.parse(v); };
  for (var b = 0; b < limit - 2; b++) {
    var from = Math.floor(b * step) + 1, to = Math.floor((b + 1) * step) + 1, end = Math.min(Math.floor((b + 2) * step) + 1, rows.length);
    var ax = 0, ay = 0;
    for (var j = to; j < end; j++) { ax += num(j); ay += Number(rows[j][y]); }
    ax /= (end - to) || 1; ay /= (end - to) || 1;
    var best = from, area = -1;
    for (var i = from; i < to; i++) {
      var size = Math.abs((num(last) - ax) * (Number(rows[i][y]) - Number(rows[last][y])) - (num(last) - num(i)) * (ay - Number(rows[last][y])));
      if (size > area) { area = size; best = i; }
    }
    out.push(rows[best]); last = best;
  }
  out.push(rows[rows.length - 1]);
  return out;
}

/** Is the data recent enough (dbt's source freshness)? */
function freshness(rows, column, maxHours) {
  var newest = rows.reduce(function (most, r) { var t = Date.parse(r[column]); return isFinite(t) && t > most ? t : most; }, 0);
  var hours = newest ? (Date.now() - newest) / 3600000 : null;
  return { newest: newest ? new Date(newest).toISOString() : null, hoursOld: hours, fresh: hours !== null && hours <= maxHours };
}
`;

const DUCK = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.29.0/+esm';
const SQL = `
var opened;
/** const db = await openSql(); await db.loadCsv('sales', csvText); const rows = await db.query('select city, sum(total) from sales group by city'); */
function openSql() {
  return opened || (opened = (async function () {
    // Loaded this way so no bundler or compiler rewrites it.
    var duckdb = await new Function('address', 'return import(address)')('${DUCK}');
    var bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
    var url = URL.createObjectURL(new Blob(['importScripts("' + bundle.mainWorker + '");'], { type: 'text/javascript' }));
    var db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(url));
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    URL.revokeObjectURL(url);
    var link = await db.connect(), files = 0;
    var plain = function (value) { return typeof value === 'bigint' ? Number(value) : value; };
    var query = async function (text, values) {
      var table;
      if (values && values.length) { var statement = await link.prepare(text); table = await statement.query.apply(statement, values); await statement.close(); }
      else table = await link.query(text);
      var found = table.toArray().map(function (row) { return Object.fromEntries(Object.entries(row.toJSON()).map(function (e) { return [e[0], plain(e[1])]; })); });
      // The answer is the list of rows. It also answers to .rows and .columns, which pages written for other database tools often read.
      Object.defineProperty(found, 'rows', { value: found });
      Object.defineProperty(found, 'columns', { value: table.schema.fields.map(function (field) { return field.name; }) });
      return found;
    };
    var load = async function (name, text, kind) {
      if (!/^\\w+$/.test(name)) throw new Error('A table name is letters, digits and underscores');
      var file = name + '_' + (++files) + '.' + kind;
      if (kind === 'json') {
        // One record per entry; DuckDB's own JSON reader is a separate download, this loader is built in.
        text = String(text).trim();
        if (text[0] !== '[') text = '[' + text.split(/\\r?\\n/).filter(Boolean).join(',') + ']';
      }
      await db.registerFileText(file, text);
      await link.query('drop table if exists "' + name + '"');
      if (kind === 'csv') await link.query('create table "' + name + '" as select * from read_csv_auto(\\'' + file + '\\')');
      else await link.insertJSONFromPath(file, { schema: 'main', name: name });
    };
    var loadBytes = async function (name, bytes, kind) {
      if (!/^\\w+$/.test(name)) throw new Error('A table name is letters, digits and underscores');
      if (kind !== 'parquet') return load(name, new TextDecoder().decode(bytes), kind);
      var file = name + '_' + (++files) + '.parquet';
      await db.registerFileBuffer(file, new Uint8Array(bytes.slice(0)));
      try { await link.query('create or replace table "' + name + '" as select * from read_parquet(\\'' + file + '\\')'); }
      catch (error) {
        // Where DuckDB's Parquet add-on cannot be downloaded (a sealed preview), a small reader does the same job.
        var get = new Function('address', 'return import(address)');
        var reader = await get('https://cdn.jsdelivr.net/npm/hyparquet@1.17.1/+esm'), codecs = await get('https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.1/+esm');
        var rows = await reader.parquetReadObjects({ file: bytes.slice(0), compressors: codecs.compressors });
        await load(name, JSON.stringify(rows, function (_, v) { return typeof v === 'bigint' ? Number(v) : v; }), 'json');
      }
    };
    var kindOf = function (path) { return /\\.parquet$/i.test(path) ? 'parquet' : /\\.(json|ndjson)$/i.test(path) ? 'json' : 'csv'; };
    return { query: query, toCsv: async function (text) { var rows = await query(text); if (!rows.length) return ''; var names = Object.keys(rows[0]); var cell = function (v) { var t = v === null || v === undefined ? '' : String(v); return /[",\\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }; return [names.join(',')].concat(rows.map(function (r) { return names.map(function (n) { return cell(r[n]); }).join(','); })).join('\\n'); }, loadFile: async function (name, file) { return loadBytes(name, await file.arrayBuffer(), kindOf(file.name)); },
      loadUrl: async function (name, address) { var got = await fetch(address); if (!got.ok) throw new Error('Reading ' + address + ' failed: ' + got.status); return loadBytes(name, await got.arrayBuffer(), kindOf(address.split('?')[0])); }, loadCsv: function (name, text) { return load(name, text, 'csv'); }, loadRows: function (name, rows) { return load(name, JSON.stringify(rows), 'json'); } };
  })());
}
`;

const CORE = `
/** One way to run a statement with ? marks on a better-sqlite3 database or a pg pool. */
function sqlRunner(db) {
  var pg = typeof db.prepare !== 'function';
  return async function (sql, values) {
    var n = 0, text = pg ? sql.replace(/\\?/g, function () { return '$' + ++n; }) : sql;
    if (pg) return (await db.query(text, values || [])).rows;
    var s = db.prepare(text);
    if (/^select|returning \\*$/.test(text)) return s.all.apply(s, values || []);
    s.run.apply(s, values || []); return [];
  };
}
`;

const REST = `
/**
 * app.use('/api', restApi(express, db, { items: ['name', 'price', 'user_id'] }, { scope: req => ({ user_id: req.session.userId }) }))
 *   GET /items?price_gt=5&name_like=tea&sort=-price&limit=20&offset=0 (x-total-count header), GET|PATCH|DELETE /items/:id, POST /items
 * db is a better-sqlite3 database or a pg pool; each table needs an id column. Only the named tables and columns are
 * reachable, and every value is passed beside the statement. scope is the row permission: it returns the columns a
 * signed-in person's rows must have (every read and change is held to them), or nothing to refuse the request.
 * actions: { checkout: async (input, { own }) => result } become POST /actions/checkout, behind the same scope.
 */
function restApi(express, db, tables, options) {
  var api = express.Router(); api.use(express.json());
  var scope = options && options.scope, all = sqlRunner(db);
  var TESTS = { gt: '>', gte: '>=', lt: '<', lte: '<=', ne: '<>', like: 'like' };
  Object.keys((options && options.actions) || {}).forEach(function (name) {
    api.post('/actions/' + name, function (req, res) {
      Promise.resolve().then(function () { return scope ? scope(req) : {}; }).then(function (own) {
        if (!own || Object.values(own).some(function (v) { return v === undefined || v === null; })) return res.status(401).json({ error: 'Sign in first' });
        return Promise.resolve(options.actions[name](req.body || {}, { own: own, req: req })).then(function (out) { res.json(out === undefined ? { ok: true } : out); });
      }).catch(function (e) { res.status(400).json({ error: String((e && e.message) || e) }); });
    });
  });
  Object.keys(tables).forEach(function (table) {
    var columns = tables[table], known = ['id'].concat(columns);
    [table].concat(columns).forEach(function (name) { if (!/^\\w+$/.test(name)) throw new Error('Not a table or column name: ' + name); });
    var answer = function (work) { return function (req, res) {
      Promise.resolve().then(function () { return scope ? scope(req) : {}; }).then(function (own) {
        if (!own || Object.values(own).some(function (v) { return v === undefined || v === null; })) return res.status(401).json({ error: 'Sign in first' });
        var held = Object.keys(own);
        held.forEach(function (c) { if (!/^\\w+$/.test(c)) throw new Error('Not a column name: ' + c); });
        var and = held.map(function (c) { return ' and ' + c + ' = ?'; }).join(''), mine = held.map(function (c) { return own[c]; });
        var one = async function (id) { return (await all('select * from ' + table + ' where id = ?' + and, [id].concat(mine)))[0]; };
        return work(req, res, { own: own, and: and, mine: mine, one: one });
      }).catch(function (e) { res.status(400).json({ error: String((e && e.message) || e) }); });
    }; };
    var given = function (body, own) { return columns.filter(function (c) { return !(c in own) && body && body[c] !== undefined; }); };
    var changed = async function (kind, row) { if (options && options.onChange) await options.onChange(table, kind, row); };
    api.get('/' + table, answer(async function (req, res, at) {
      var values = [], where = [];
      Object.keys(req.query).forEach(function (key) {
        var found = /^(\\w+)_(gt|gte|lt|lte|ne|like)$/.exec(key), column = known.indexOf(key) >= 0 ? key : found && known.indexOf(found[1]) >= 0 ? found[1] : null;
        if (!column) return;
        var test = column === key ? '=' : TESTS[found[2]];
        where.push(test === 'like' ? 'lower(' + column + ') like lower(?)' : column + ' ' + test + ' ?');
        values.push(test === 'like' ? '%' + req.query[key] + '%' : req.query[key]);
      });
      var filter = ' where 1 = 1' + where.map(function (w) { return ' and ' + w; }).join('') + at.and;
      values = values.concat(at.mine);
      var sort = String(req.query.sort || ''), by = sort.replace(/^-/, '');
      var order = known.indexOf(by) >= 0 ? by + (sort[0] === '-' ? ' desc' : '') : 'id';
      var limit = Math.floor(Math.min(Math.max(Number(req.query.limit) || 100, 1), 500)), offset = Math.floor(Math.max(Number(req.query.offset) || 0, 0));
      res.set('x-total-count', String((await all('select count(*) as n from ' + table + filter, values))[0].n));
      res.json(await all('select * from ' + table + filter + ' order by ' + order + ' limit ' + limit + ' offset ' + offset, values));
    }));
    api.get('/' + table + '/:id', answer(async function (req, res, at) { var row = await at.one(req.params.id); if (row) res.json(row); else res.status(404).json({ error: 'Not found' }); }));
    api.post('/' + table, answer(async function (req, res, at) {
      var names = given(req.body, at.own);
      if (!names.length) return res.status(400).json({ error: 'Send at least one of: ' + columns.join(', ') });
      var set = names.concat(Object.keys(at.own));
      var rows = await all('insert into ' + table + ' (' + set.join(', ') + ') values (' + set.map(function () { return '?'; }).join(', ') + ') returning *', names.map(function (c) { return req.body[c]; }).concat(at.mine));
      await changed('insert', rows[0]);
      res.status(201).json(rows[0]);
    }));
    api.patch('/' + table + '/:id', answer(async function (req, res, at) {
      var names = given(req.body, at.own);
      if (!(await at.one(req.params.id))) return res.status(404).json({ error: 'Not found' });
      if (names.length) await all('update ' + table + ' set ' + names.map(function (c) { return c + ' = ?'; }).join(', ') + ' where id = ?' + at.and, names.map(function (c) { return req.body[c]; }).concat([req.params.id], at.mine));
      var after = await at.one(req.params.id);
      if (names.length) await changed('update', after);
      res.json(after);
    }));
    api.delete('/' + table + '/:id', answer(async function (req, res, at) {
      var gone = await at.one(req.params.id);
      if (!gone) return res.status(404).json({ error: 'Not found' });
      await all('delete from ' + table + ' where id = ?' + at.and, [req.params.id].concat(at.mine));
      await changed('delete', gone);
      res.sendStatus(204);
    }));
  });
  return api;
}
`;

const GRAPHQL = `
/**
 * app.use('/graphql', graphqlApi(express, db, { items: ['name', 'price', 'user_id'] }, { scope: req => ({ user_id: req.session.userId }) }))
 *   query { items(where: {price_gt: 5, name_like: "tea"}, order_by: "-price", limit: 20) { id name price }  items_by_pk(id: 1) { name } }
 *   mutation { insert_items(object: {name: "tea"}) { id }  update_items(id: 1, set: {price: 3}) { id }  delete_items(id: 1) { id } }
 *   items_aggregate(where, column: "price") gives { count sum avg min max }
 * options.links = { orders: { customer: { table: 'customers', from: 'customer_id' } }, customers: { orders: { table: 'orders', to: 'customer_id' } } }
 * options.onChange(table, 'insert'|'update'|'delete', row) runs after each change.
 * Only the named tables and columns exist, values are passed beside each statement, and scope holds every row to its owner.
 */
function graphqlApi(express, db, tables, options) {
  var all = sqlRunner(db), scope = options && options.scope;
  var TESTS = { gt: '>', gte: '>=', lt: '<', lte: '<=', ne: '<>', like: 'like' };
  var types = [], queries = [], changes = [], root = {};
  Object.keys(tables).forEach(function (table) {
    var columns = tables[table], known = ['id'].concat(columns);
    [table].concat(columns).forEach(function (name) { if (!/^\\w+$/.test(name)) throw new Error('Not a table or column name: ' + name); });
    var links = (options && options.links && options.links[table]) || {};
    types.push('type ' + table + ' { ' + known.map(function (c) { return c + ': Value'; }).concat(Object.keys(links).map(function (name) { return name + ': ' + (links[name].to ? '[' + links[name].table + '!]!' : links[name].table); })).join(' ') + ' }');
    queries.push(table + '_aggregate(where: Value, column: String): Value');
    var joined = function (row, req) {
      if (row) Object.keys(links).forEach(function (name) {
        var link = links[name];
        row[name] = async function () {
          if (link.to) { var where = {}; where[link.to] = row.id; return root[link.table]({ where: where }, req); }
          return root[link.table + '_by_pk']({ id: row[link.from] }, req);
        };
      });
      return row;
    };
    var changed = async function (kind, row) { if (row && options && options.onChange) await options.onChange(table, kind, row); };
    queries.push(table + '(where: Value, order_by: String, limit: Int, offset: Int): [' + table + '!]!', table + '_by_pk(id: Value!): ' + table);
    changes.push('insert_' + table + '(object: Value!): ' + table, 'update_' + table + '(id: Value!, set: Value!): ' + table, 'delete_' + table + '(id: Value!): ' + table);
    var held = async function (req) {
      var own = scope ? await scope(req) : {};
      if (!own || Object.values(own).some(function (v) { return v === undefined || v === null; })) throw new Error('Sign in first');
      var names = Object.keys(own);
      names.forEach(function (c) { if (!/^\\w+$/.test(c)) throw new Error('Not a column name: ' + c); });
      return { own: own, and: names.map(function (c) { return ' and ' + c + ' = ?'; }).join(''), mine: names.map(function (c) { return own[c]; }) };
    };
    var one = async function (id, at) { return (await all('select * from ' + table + ' where id = ?' + at.and, [id].concat(at.mine)))[0] || null; };
    var given = function (body, own) { return columns.filter(function (c) { return !(c in own) && body && body[c] !== undefined; }); };
    var filtered = async function (args, req) {
      var at = await held(req), values = [], where = '';
      Object.keys(args.where || {}).forEach(function (key) {
        var found = /^(\\w+)_(gt|gte|lt|lte|ne|like)$/.exec(key), column = known.indexOf(key) >= 0 ? key : found && known.indexOf(found[1]) >= 0 ? found[1] : null;
        if (!column) throw new Error('No such column: ' + key);
        var test = column === key ? '=' : TESTS[found[2]];
        where += test === 'like' ? ' and lower(' + column + ') like lower(?)' : ' and ' + column + ' ' + test + ' ?';
        values.push(test === 'like' ? '%' + args.where[key] + '%' : args.where[key]);
      });
      return { sql: ' from ' + table + ' where 1 = 1' + where + at.and, values: values.concat(at.mine) };
    };
    root[table + '_aggregate'] = async function (args, req) {
      var f = await filtered(args, req), c = args.column;
      if (c && known.indexOf(c) < 0) throw new Error('No such column: ' + c);
      var parts = 'count(*) as count' + (c ? ', sum(' + c + ') as sum, avg(' + c + ') as avg, min(' + c + ') as min, max(' + c + ') as max' : '');
      return (await all('select ' + parts + f.sql, f.values))[0];
    };
    root[table] = async function (args, req) {
      var f = await filtered(args, req);
      var sort = String(args.order_by || ''), by = sort.replace(/^-/, '');
      var order = known.indexOf(by) >= 0 ? by + (sort[0] === '-' ? ' desc' : '') : 'id';
      var limit = Math.floor(Math.min(Math.max(Number(args.limit) || 100, 1), 500)), offset = Math.floor(Math.max(Number(args.offset) || 0, 0));
      return (await all('select *' + f.sql + ' order by ' + order + ' limit ' + limit + ' offset ' + offset, f.values)).map(function (row) { return joined(row, req); });
    };
    root[table + '_by_pk'] = async function (args, req) { return joined(await one(args.id, await held(req)), req); };
    root['insert_' + table] = async function (args, req) {
      var at = await held(req), names = given(args.object, at.own);
      if (!names.length) throw new Error('Send at least one of: ' + columns.join(', '));
      var set = names.concat(Object.keys(at.own));
      var row = (await all('insert into ' + table + ' (' + set.join(', ') + ') values (' + set.map(function () { return '?'; }).join(', ') + ') returning *', names.map(function (c) { return args.object[c]; }).concat(at.mine)))[0];
      await changed('insert', row);
      return joined(row, req);
    };
    root['update_' + table] = async function (args, req) {
      var at = await held(req), names = given(args.set, at.own);
      if (!(await one(args.id, at))) return null;
      if (names.length) await all('update ' + table + ' set ' + names.map(function (c) { return c + ' = ?'; }).join(', ') + ' where id = ?' + at.and, names.map(function (c) { return args.set[c]; }).concat([args.id], at.mine));
      var after = await one(args.id, at);
      if (names.length) await changed('update', after);
      return joined(after, req);
    };
    root['delete_' + table] = async function (args, req) {
      var at = await held(req), row = await one(args.id, at);
      if (row) await all('delete from ' + table + ' where id = ?' + at.and, [args.id].concat(at.mine));
      await changed('delete', row);
      return row;
    };
  });
  // Fields served by another GraphQL service (a remote schema): remote: { forecast: { url: 'https://...', args: { city: 'String!' }, fields: 'temp humidity', headers: { authorization: 'Bearer ...' } } }
  Object.keys((options && options.remote) || {}).forEach(function (name) {
    var spec = options.remote[name], args = spec.args || {}, field = spec.field || name, names = Object.keys(args);
    if (!/^\\w+$/.test(name) || !/^\\w+$/.test(field)) throw new Error('Not a field name: ' + name);
    if (!/^https:\\/\\//.test(String(spec.url))) throw new Error('A remote schema address starts with https://');
    if (!/^[\\w\\s,{}]*$/.test(spec.fields || '')) throw new Error('The fields to read from ' + name + ' are names, spaces and braces only');
    names.forEach(function (a) { if (!/^\\w+$/.test(a) || !/^\\w+!?$/.test(args[a])) throw new Error('Not a name or type: ' + a); });
    queries.push(name + (names.length ? '(' + names.map(function (a) { return a + ': ' + args[a]; }).join(', ') + ')' : '') + ': Value');
    root[name] = async function (given, req) {
      if (scope) { var own = await scope(req); if (!own || Object.values(own).some(function (v) { return v === undefined || v === null; })) throw new Error('Sign in first'); }
      var headers = Object.assign({ 'content-type': 'application/json' }, typeof spec.headers === 'function' ? await spec.headers(req) : (spec.headers || {}));
      var text = 'query' + (names.length ? '(' + names.map(function (a) { return '$' + a + ': ' + args[a]; }).join(', ') + ')' : '') + ' { ' + field + (names.length ? '(' + names.map(function (a) { return a + ': $' + a; }).join(', ') + ')' : '') + (spec.fields ? ' { ' + spec.fields + ' }' : '') + ' }';
      var variables = {}; names.forEach(function (a) { variables[a] = given[a]; });
      var got = await fetch(spec.url, { method: 'POST', headers: headers, body: JSON.stringify({ query: text, variables: variables }) });
      if (!got.ok) throw new Error('The remote schema answered ' + got.status);
      var out = await got.json();
      if (out.errors && out.errors.length) throw new Error(String(out.errors[0].message));
      return out.data ? out.data[field] : null;
    };
  });
  var schema = buildSchema(['scalar Value'].concat(types, ['type Query { ' + queries.join(' ') + ' }', 'type Mutation { ' + changes.join(' ') + ' }']).join(' '));
  var api = express.Router(); api.use(express.json());
  api.post('/', function (req, res) {
    var body = req.body || {};
    graphql({ schema: schema, source: String(body.query || ''), rootValue: root, contextValue: req, variableValues: body.variables, operationName: body.operationName })
      .then(function (out) { res.json(out); }, function (e) { res.status(400).json({ errors: [{ message: String((e && e.message) || e) }] }); });
  });
  return api;
}
`;

const KEYS = `
/**
 * Lets the app use a service that needs a secret key without the key ever reaching the browser.
 *   Node:   app.use('/api/keys', keyProxy(express, { weather: { base: 'https://api.example.com/v1', env: 'WEATHER_KEY' } }))
 *   Worker: return proxyRequest(request, env, services, '/api/keys/')
 * Each service: base, env (the setting holding the key), header (default Authorization), prefix (default 'Bearer '),
 * param (send the key as this query parameter instead), methods (default GET), allow(request) to say who may use it.
 */
async function callService(service, method, rest, query, body, type, settings) {
  // Several keys, separated by commas, rotate: a refused or rate-limited key hands over to the next one.
  var keys = String(settings[service.env] || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean), key = keys[0];
  if (!key) return { status: 503, type: 'application/json', body: JSON.stringify({ error: 'Set ' + service.env + ' in the app settings (.env) to use this.' }) };
  var base = service.base.replace(/\\/+$/, ''), target = new URL(base + '/' + rest.replace(/^\\/+/, ''));
  if (target.href.split('?')[0] !== base && target.href.indexOf(base + '/') !== 0) return { status: 400, type: 'application/json', body: '{"error":"Not an address of this service"}' };
  new URLSearchParams(query).forEach(function (value, name) { target.searchParams.append(name, value); });
  var headers = { accept: 'application/json' };
  if (type) headers['content-type'] = type;
  var got;
  for (var i = 0; i < keys.length; i++) {
    if (service.param) target.searchParams.set(service.param, keys[i]); else headers[service.header || 'Authorization'] = (service.prefix === undefined ? 'Bearer ' : service.prefix) + keys[i];
    got = await fetch(target.href, { method: method, headers: headers, body: body, redirect: 'manual' });
    if (got.status !== 401 && got.status !== 429) break;
  }
  return { status: got.status || 502, type: got.headers.get('content-type') || 'application/json', body: await got.text() };
}
var allowed = function (service, method) { return (service.methods || ['GET']).indexOf(method) >= 0; };
function keyProxy(express, services) {
  var api = express.Router(); api.use(express.json());
  api.all('/*', function (req, res) {
    var parts = req.path.replace(/^\\/+/, '').split('/'), service = Object.prototype.hasOwnProperty.call(services, parts[0]) && services[parts[0]];
    if (!service) return res.status(404).json({ error: 'No such service' });
    if (!allowed(service, req.method)) return res.status(405).json({ error: 'Method not allowed' });
    var bare = req.method === 'GET' || req.method === 'HEAD';
    Promise.resolve(service.allow ? service.allow(req) : true).then(function (yes) {
      if (!yes) return res.status(401).json({ error: 'Sign in first' });
      return callService(service, req.method, parts.slice(1).join('/'), req.originalUrl.split('?')[1] || '', bare ? undefined : JSON.stringify(req.body), bare ? '' : 'application/json', process.env)
        .then(function (out) { res.status(out.status).set('content-type', out.type).send(out.body); });
    }).catch(function () { res.status(502).json({ error: 'The service could not be reached' }); });
  });
  return api;
}
async function proxyRequest(request, env, services, mount) {
  var at = new URL(request.url), parts = at.pathname.slice((mount || '/').length).replace(/^\\/+/, '').split('/');
  var service = Object.prototype.hasOwnProperty.call(services, parts[0]) && services[parts[0]];
  var say = function (status, body, type) { return new Response(body, { status: status, headers: { 'content-type': type || 'application/json' } }); };
  if (!service) return say(404, '{"error":"No such service"}');
  if (!allowed(service, request.method)) return say(405, '{"error":"Method not allowed"}');
  if (service.allow && !(await service.allow(request))) return say(401, '{"error":"Sign in first"}');
  var bare = request.method === 'GET' || request.method === 'HEAD';
  var out = await callService(service, request.method, parts.slice(1).join('/'), at.search, bare ? undefined : await request.text(), bare ? '' : request.headers.get('content-type') || '', env);
  return say(out.status, out.body, out.type);
}
`;

const MODELS = `
/**
 * Data models as dbt writes them. seeds/name.csv becomes a table; each models/name.sql is one select:
 *   {{ ref('other') }} names another model, {{ config(materialized='view'|'table'|'incremental'|'snapshot', unique_key='id') }}
 *   chooses how it is kept; {% if is_incremental() %} where updated_at > (select max(updated_at) from {{ this }}) {% endif %}
 *   runs only on later runs. A snapshot keeps history with xroga_from and xroga_to columns.
 * await runModels(db, require('fs'))  on better-sqlite3 or pg; call it again to refresh.
 */
async function runModels(db, fs, folder) {
  var dir = folder || 'models', sql = {}, done = {}, order = [], pg = typeof db.prepare !== 'function', all = sqlRunner(db);
  var run = async function (text) { if (pg) await db.query(text); else db.exec(text); };
  var exists = async function (name) { return (await all(pg ? 'select 1 from information_schema.tables where table_name = ?' : 'select 1 from sqlite_master where name = ?', [name])).length > 0; };
  var read = function (path) { return String(fs.readFileSync(path, 'utf8')); };
  var list = function (path, kind) { try { return fs.readdirSync(path).filter(function (f) { return kind.test(f); }); } catch (e) { return []; } };
  var safe = function (name) { if (!/^\\w+$/.test(name)) throw new Error('Not a model or column name: ' + name); return name; };
  var seeds = list('seeds', /\\.csv$/);
  for (var s = 0; s < seeds.length; s++) {
    var name = safe(seeds[s].slice(0, -4)), rows = read('seeds/' + seeds[s]).trim().split(/\\r?\\n/).map(function (line) { return line.split(',').map(function (v) { return v.trim(); }); });
    var head = rows.shift().map(safe);
    await run('drop table if exists ' + name + (pg ? ' cascade' : ''));
    var numeric = head.map(function (_, i) { return rows.every(function (r) { return r[i] !== '' && isFinite(Number(r[i])); }); });
    await run('create table ' + name + ' (' + head.map(function (c, i) { return c + (numeric[i] ? ' numeric' : ' text'); }).join(', ') + ')');
    for (var r = 0; r < rows.length; r++) await all('insert into ' + name + ' values (' + head.map(function () { return '?'; }).join(', ') + ')', head.map(function (_, i) { return numeric[i] ? Number(rows[r][i]) : rows[r][i]; }));
  }
  list(dir, /\\.sql$/).forEach(function (f) { sql[f.slice(0, -4)] = read(dir + '/' + f); });
  var REF = /\\{\\{\\s*ref\\(\\s*['"](\\w+)['"]\\s*\\)\\s*\\}\\}/g;
  var visit = function (name, path) {
    if (done[name] || seeds.indexOf(name + '.csv') >= 0) return;
    if (!sql[name]) throw new Error('No model ' + name + ', used by ' + path[path.length - 1]);
    if (path.indexOf(name) >= 0) throw new Error('Models use each other in a circle: ' + path.concat(name).join(' -> '));
    safe(name);
    sql[name].replace(REF, function (_, used) { visit(used, path.concat(name)); return ''; });
    done[name] = true; order.push(name);
  };
  Object.keys(sql).sort().forEach(function (name) { visit(name, []); });
  for (var j = 0; j < order.length; j++) {
    var model = order[j], text = sql[model];
    var kind = (/materialized\\s*=\\s*['"](\\w+)['"]/.exec(text) || [])[1] || 'view', key = (/unique_key\\s*=\\s*['"](\\w+)['"]/.exec(text) || [])[1];
    var had = (kind === 'incremental' || kind === 'snapshot') && await exists(model);
    var body = text.replace(/\\{\\{\\s*config\\([\\s\\S]*?\\)\\s*\\}\\}/g, '')
      .replace(/\\{%-?\\s*if\\s+is_incremental\\(\\)\\s*-?%\\}([\\s\\S]*?)\\{%-?\\s*endif\\s*-?%\\}/g, function (_, part) { return had && kind === 'incremental' ? part : ''; })
      .replace(/\\{\\{\\s*this\\s*\\}\\}/g, model).replace(REF, '$1').replace(/\\{\\{\\s*source\\(\\s*['"]\\w+['"]\\s*,\\s*['"](\\w+)['"]\\s*\\)\\s*\\}\\}/g, '$1').trim().replace(/;$/, '');
    var cascade = pg ? ' cascade' : '';
    if (kind === 'view') { await run('drop view if exists ' + model + cascade); await run('create view ' + model + ' as ' + body); }
    else if (kind === 'table') { await run('drop table if exists ' + model + cascade); await run('create table ' + model + ' as ' + body); }
    else if (kind === 'incremental') {
      if (!had) { await run('create table ' + model + ' as ' + body); continue; }
      await run('drop table if exists xroga_new'); await run('create temporary table xroga_new as ' + body);
      if (key) await run('delete from ' + model + ' where ' + safe(key) + ' in (select ' + key + ' from xroga_new)');
      await run('insert into ' + model + ' select * from xroga_new'); await run('drop table xroga_new');
    } else if (kind === 'snapshot') {
      if (!key) throw new Error('The snapshot ' + model + ' needs a unique_key');
      var stamp = new Date().toISOString();
      if (!had) { await run('create table ' + model + ' as select q.*, cast(\\'' + stamp + '\\' as text) as xroga_from, cast(null as text) as xroga_to from (' + body + ') q'); continue; }
      var now = await all('select * from (' + body + ') q'), open = await all('select * from ' + model + ' where xroga_to is null'), current = {};
      open.forEach(function (row) { current[row[safe(key)]] = row; });
      for (var n = 0; n < now.length; n++) {
        var row = now[n], cols = Object.keys(row).map(safe), old = current[row[key]];
        delete current[row[key]];
        if (old && cols.every(function (c) { return String(old[c]) === String(row[c]); })) continue;
        if (old) await all('update ' + model + ' set xroga_to = ? where ' + key + ' = ? and xroga_to is null', [stamp, row[key]]);
        await all('insert into ' + model + ' (' + cols.join(', ') + ', xroga_from) values (' + cols.map(function () { return '?'; }).join(', ') + ', ?)', cols.map(function (c) { return row[c]; }).concat([stamp]));
      }
      var gone = Object.keys(current);
      for (var g = 0; g < gone.length; g++) await all('update ' + model + ' set xroga_to = ? where ' + key + ' = ? and xroga_to is null', [stamp, current[gone[g]][key]]);
    } else throw new Error('Unknown materialized kind ' + kind + ' in ' + model);
  }
  return order;
}

/** Which models and seeds each model reads (dbt's lineage). */
function lineage(fs, folder) {
  var dir = folder || 'models', out = {};
  fs.readdirSync(dir).filter(function (f) { return /\\.sql$/.test(f); }).sort().forEach(function (f) {
    out[f.slice(0, -4)] = (String(fs.readFileSync(dir + '/' + f, 'utf8')).match(/ref\\(\\s*['"]\\w+['"]\\s*\\)/g) || []).map(function (r) { return /['"](\\w+)['"]/.exec(r)[1]; });
  });
  return out;
}

/** A metric defined once in metrics.json: [{ "name": "revenue", "model": "orders", "agg": "sum", "column": "total" }]; by groups it. */
async function readMetric(db, fs, name, by) {
  var one = JSON.parse(String(fs.readFileSync('metrics.json', 'utf8'))).filter(function (m) { return m.name === name; })[0];
  if (!one) throw new Error('No metric ' + name + ' in metrics.json');
  var safe = function (v) { if (!/^\\w+$/.test(v)) throw new Error('Not a model or column name: ' + v); return v; };
  var how = { sum: 'sum', count: 'count', average: 'avg', avg: 'avg', min: 'min', max: 'max', count_distinct: 'count' }[one.agg];
  if (!how) throw new Error('Unknown aggregation ' + one.agg);
  var value = how + '(' + (one.agg === 'count_distinct' ? 'distinct ' : '') + (one.column ? safe(one.column) : '*') + ')';
  var group = by ? safe(by) : '';
  return sqlRunner(db)('select ' + (group ? group + ', ' : '') + value + ' as ' + safe(name) + ' from ' + safe(one.model) + (group ? ' group by ' + group + ' order by ' + group : ''), []);
}
`;

const STORE = `
/**
 * A live dependency store for data screens. Every input (a filter, the selected row, the page, the signed-in person) is
 * a named value; every query names the values it reads. Setting a value reruns, in dependency order, only the queries
 * that read it and the ones that read their results; a slower older reply never overwrites a newer one.
 *   const s = createStore({ page: 1 });
 *   s.query('rows', ['filter', 'page'], (filter, page) => fetch('/api/items?q=' + filter + '&page=' + page).then(r => r.json()));
 *   s.query('total', ['rows'], rows => rows.reduce((t, r) => t + r.price, 0));
 *   s.watch('rows', (rows, state) => render(rows, state.loading, state.error));
 *   s.set('filter', 'tea');
 * A query waits until every value it reads exists. On failure the last good value stays and state.error says why.
 * graph() lists which query reads which value. A query that would read itself, directly or through others, is refused.
 */
function createStore(initial) {
  var values = Object.assign({}, initial || {}), readers = {}, runs = {}, watchers = {}, status = {};
  function tell(name) { (watchers[name] || []).slice().forEach(function (fn) { fn(values[name], status[name] || {}); }); }
  function set(name, value) {
    if (Object.is(values[name], value)) return;
    values[name] = value;
    tell(name);
    (readers[name] || []).forEach(function (reader) { refresh(reader); });
  }
  function readsItself(name, reads) {
    var seen = {}, stack = reads.slice();
    while (stack.length) {
      var next = stack.pop();
      if (next === name) return true;
      if (seen[next]) continue;
      seen[next] = true;
      if (runs[next]) stack.push.apply(stack, runs[next].reads);
    }
    return false;
  }
  async function refresh(name) {
    var q = runs[name];
    if (!q) return;
    if (q.reads.some(function (r) { return values[r] === undefined; })) return;
    var n = ++q.n;
    status[name] = { loading: true, error: (status[name] || {}).error };
    tell(name);
    try {
      var result = await q.run.apply(null, q.reads.map(function (r) { return values[r]; }));
      if (n !== q.n) return;
      status[name] = { loading: false };
      if (Object.is(values[name], result)) tell(name); else set(name, result);
    } catch (error) {
      if (n !== q.n) return;
      status[name] = { loading: false, error: error };
      tell(name);
    }
  }
  function query(name, reads, run) {
    if (readsItself(name, reads)) throw new Error('The query ' + name + ' would read its own result');
    reads.forEach(function (r) { (readers[r] = readers[r] || []).push(name); });
    runs[name] = { reads: reads.slice(), run: run, n: 0 };
    return refresh(name);
  }
  function watch(name, fn) {
    (watchers[name] = watchers[name] || []).push(fn);
    if (values[name] !== undefined || status[name]) fn(values[name], status[name] || {});
    return function () { watchers[name] = (watchers[name] || []).filter(function (f) { return f !== fn; }); };
  }
  function get(name) { return values[name]; }
  function stateOf(name) { return status[name] || {}; }
  function graph() { var out = {}; Object.keys(runs).forEach(function (k) { out[k] = runs[k].reads.slice(); }); return out; }
  return { set: set, get: get, state: stateOf, query: query, watch: watch, refresh: refresh, graph: graph };
}
`;

const APPROVALS = `
/**
 * Sign-off for a record (a leave request, an order, an expense). State lives on the request, never on the record it is about.
 *   draft -submit-> running; running -approve-> approved, -reject-> rejected, -return-> returned, -withdraw-> withdrawn;
 *   returned -resubmit-> running, -cancel-> withdrawn; running or returned -terminate-> terminated.
 *   approved, rejected, withdrawn and terminated are final.
 * await approvalMove(request, 'approve', { by: userId, note, allowed }) returns { request, entry } or throws with a reason.
 * allowed(move, request, by) is required and is your own permission check (it may be async and must return true) (only the approver approves, only the sender withdraws);
 * run this on the server, never trust the page for it. Store entry as one history row: who, when, from, to, note.
 */
var APPROVAL_MOVES = {
  submit: [['draft'], 'running'], withdraw: [['running'], 'withdrawn'], cancel: [['returned'], 'withdrawn'],
  resubmit: [['returned'], 'running'], approve: [['running'], 'approved'], reject: [['running'], 'rejected'],
  return: [['running'], 'returned'], terminate: [['running', 'returned'], 'terminated'],
};
var APPROVAL_FINAL = ['approved', 'rejected', 'withdrawn', 'terminated'];
async function approvalMove(request, move, opts) {
  opts = opts || {};
  var rule = APPROVAL_MOVES[move];
  if (!rule) throw new Error('Unknown move ' + move);
  var from = request.status || 'draft';
  if (APPROVAL_FINAL.indexOf(from) >= 0) throw new Error('This request is already ' + from);
  if (rule[0].indexOf(from) < 0) throw new Error('A request that is ' + from + ' cannot be moved by ' + move);
  if (typeof opts.allowed !== 'function') throw new Error('approvalMove needs an allowed(move, request, by) check');
  if ((await opts.allowed(move, request, opts.by)) !== true) throw new Error('Not allowed to ' + move + ' this request');
  var at = new Date().toISOString();
  var entry = { requestId: request.id, move: move, from: from, to: rule[1], by: opts.by == null ? null : opts.by, note: opts.note || '', at: at };
  return { request: Object.assign({}, request, { status: rule[1], statusChangedAt: at }), entry: entry };
}
function approvalMovesFrom(status) {
  return Object.keys(APPROVAL_MOVES).filter(function (m) { return APPROVAL_MOVES[m][0].indexOf(status || 'draft') >= 0; });
}

/**
 * A step that waits for a person. decide(data) shows the data and resolves { approved: true|false, data?: changed };
 * the work continues down the approved or rejected path with the data the reviewer left.
 *   const { path, data } = await reviewStep(order, showReviewDialog); if (path === 'approved') ship(data); else notify(data);
 */
async function reviewStep(data, decide) {
  var answer = (await decide(data)) || {};
  return { path: answer.approved ? 'approved' : 'rejected', data: answer.data === undefined ? data : answer.data };
}

/**
 * Before a scheduled job runs, check what it needs. needs maps a name to a check that returns true when it is usable
 * (a key exists and works, an input is set). told is what the owner was already told (keep it saved between runs).
 *   const verdict = await beforeScheduledRun({ apiKey: () => !!process.env.SHOP_KEY, sheet: () => sheetExists(id) }, told);
 *   if (!verdict.run) { log(verdict.problem); if (verdict.tellOwner) { email(owner, verdict.problem); told.push(verdict.fingerprint); } return; }
 * The owner hears once for each different problem; a different problem is a different set of failing names.
 */
async function beforeScheduledRun(needs, told) {
  var failing = [];
  for (var name of Object.keys(needs).sort()) {
    var ok = false;
    try { ok = !!(await needs[name]()); } catch (e) { ok = false; }
    if (!ok) failing.push(name);
  }
  if (!failing.length) return { run: true };
  var fingerprint = 'skip:' + failing.join(',');
  var already = Array.isArray(told) ? told.indexOf(fingerprint) >= 0 : !!(told && told[fingerprint]);
  return { run: false, failing: failing, fingerprint: fingerprint, tellOwner: !already,
    problem: 'Skipped: ' + failing.join(', ') + (failing.length > 1 ? ' are' : ' is') + ' missing or not working' };
}

/** matches(field, 'greater', 5): equal, not_equal, less, greater, contains, empty, not_empty; numbers and dates compare as such. */
function matches(field, condition, value) {
  var a = field, b = value;
  var num = function (v) { return typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))); };
  if (num(a) && num(b)) { a = Number(a); b = Number(b); }
  else if (typeof a === 'string' && typeof b === 'string' && !isNaN(Date.parse(a)) && !isNaN(Date.parse(b)) && /\\d{4}-\\d{2}/.test(a + b)) { a = Date.parse(a); b = Date.parse(b); }
  switch (condition) {
    case 'equal': return a === b;
    case 'not_equal': return a !== b;
    case 'less': return a < b;
    case 'greater': return a > b;
    case 'contains': return Array.isArray(field) ? field.indexOf(value) >= 0 : String(field == null ? '' : field).toLowerCase().indexOf(String(value).toLowerCase()) >= 0;
    case 'empty': return field == null || field === '' || (Array.isArray(field) && !field.length);
    case 'not_empty': return !(field == null || field === '' || (Array.isArray(field) && !field.length));
    default: throw new Error('Unknown condition ' + condition);
  }
}
`;

const SAFE = `
/**
 * Server calls to an address a person typed or saved. safeFetch resolves the name, refuses private, loopback,
 * link-local and other internal addresses, and then connects to exactly the address it checked (the name is not looked
 * up a second time, so it cannot be switched to an internal one in between). Every redirect is checked the same way,
 * the call has a time limit and the reply a size limit. Certificates are still checked against the name.
 *   const reply = await safeFetch(userUrl, { headers: { authorization: 'Bearer ' + key } }, { timeoutMs: 15000 });
 *   reply.status, reply.headers, reply.text, reply.json(); if (needsReconnect(reply)) ask the person to connect again.
 */
function privateAddress(ip) {
  var v = String(ip).toLowerCase().replace(/^\\[|\\]$/g, '').split('%')[0];
  var mapped = /^::ffff:(\\d+\\.\\d+\\.\\d+\\.\\d+)$/.exec(v);
  if (mapped) v = mapped[1];
  var hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v);
  if (hex) { var h = parseInt(hex[1], 16), l = parseInt(hex[2], 16); v = [h >> 8, h & 255, l >> 8, l & 255].join('.'); }
  var four = /^(\\d+)\\.(\\d+)\\.(\\d+)\\.(\\d+)$/.exec(v);
  if (four) {
    var a = +four[1], b = +four[2];
    if ([a, b, +four[3], +four[4]].some(function (n) { return n > 255; })) return true;
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && +four[3] === 0) ||
      (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  // IPv6: only global unicast (2000::/3) is public; 6to4, Teredo and documentation ranges embed or stand for other addresses.
  if (v.indexOf(':') < 0 || v.indexOf('::') === 0) return true;
  var groups = v.split(':'), first = parseInt(groups[0], 16), second = parseInt(groups[1] || '0', 16);
  if (!(first >= 0x2000 && first <= 0x3fff)) return true;
  return first === 0x2002 || (first === 0x2001 && (second === 0 || second === 0xdb8));
}
async function checkAddress(address) {
  return (await publicTarget(address)).url;
}
async function publicTarget(address) {
  var url = new URL(address);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web addresses are allowed: ' + url.protocol);
  if (url.username || url.password) throw new Error('Addresses with a user part are refused');
  var dns = await import('node:dns');
  var host = url.hostname.replace(/^\\[|\\]$/g, '');
  var found = await dns.promises.lookup(host, { all: true });
  if (!found.length || found.some(function (f) { return privateAddress(f.address); })) throw new Error('Refused: ' + host + ' is not a public address');
  return { url: url, address: found[0].address, family: found[0].family };
}
async function pinnedRequest(target, init, timeoutMs, limit) {
  var http = await import(target.url.protocol === 'https:' ? 'node:https' : 'node:http');
  var headers = {};
  new Headers(init.headers || {}).forEach(function (value, key) { headers[key] = value; });
  return new Promise(function (resolve, reject) {
    var request = http.request(target.url, {
      method: init.method || 'GET', headers: headers,
      // The connection goes to the address that was checked, never to a fresh answer for the name.
      lookup: function (_host, options, done) {
        if (options && options.all) done(null, [{ address: target.address, family: target.family }]);
        else done(null, target.address, target.family);
      },
    }, function (response) {
      var chunks = [], size = 0;
      var declared = Number(response.headers['content-length']);
      if (declared > limit) { request.destroy(new Error('The reply is larger than ' + limit + ' bytes')); return; }
      response.on('data', function (chunk) {
        size += chunk.length;
        if (size > limit) { request.destroy(new Error('The reply is larger than ' + limit + ' bytes')); return; }
        chunks.push(chunk);
      });
      response.on('end', function () { clearTimeout(timer); resolve({ status: response.statusCode, headers: response.headers, bytes: concatBytes(chunks, size) }); });
      response.on('error', function (error) { clearTimeout(timer); reject(error); });
    });
    var timer = setTimeout(function () { request.destroy(new Error('The call took longer than ' + timeoutMs + ' ms')); }, timeoutMs);
    request.on('error', function (error) { clearTimeout(timer); reject(error); });
    if (init.body != null) request.write(typeof init.body === 'string' || init.body instanceof Uint8Array ? init.body : JSON.stringify(init.body));
    request.end();
  });
}
async function safeFetch(address, init, opts) {
  init = Object.assign({}, init || {});
  opts = opts || {};
  var limit = opts.maxBytes || 5 * 1024 * 1024, hops = opts.maxRedirects == null ? 5 : opts.maxRedirects;
  var current = String(address);
  for (var hop = 0; ; hop++) {
    var target = await publicTarget(current);
    var res = await pinnedRequest(target, init, opts.timeoutMs || 15000, limit);
    var to = res.headers.location;
    if (res.status >= 300 && res.status < 400 && to) {
      if (hop >= hops) throw new Error('Too many redirects');
      var next = new URL(to, current);
      if (next.origin !== new URL(current).origin) {
        // Sign-in values are never carried to another site, and neither is a body.
        var kept = new Headers(init.headers);
        Array.from(kept.keys()).forEach(function (k) { if (SECRET_NAME.test(k)) kept.delete(k); });
        init.headers = kept;
        if (res.status === 307 || res.status === 308) delete init.body;
      }
      current = next.toString();
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && init.method && init.method !== 'GET')) { init.method = 'GET'; delete init.body; }
      continue;
    }
    var text = new TextDecoder().decode(res.bytes);
    return { status: res.status, ok: res.status >= 200 && res.status < 300, url: current, headers: redact(res.headers), text: text, json: function () { return JSON.parse(text); } };
  }
}
function concatBytes(chunks, size) { var out = new Uint8Array(size), at = 0; chunks.forEach(function (c) { out.set(c, at); at += c.length; }); return out; }
var SECRET_NAME = /authorization|cookie|token|secret|password|passwd|api[-_]?key|oauth|session|signature|private[-_]?key/i;
/** A copy of headers with sign-in values hidden, for logs and for showing a request or reply to a person. */
function redact(headers) {
  var out = {};
  Object.keys(headers || {}).forEach(function (k) { out[k] = SECRET_NAME.test(k) ? '[hidden]' : headers[k]; });
  return out;
}
/** A deep copy with every value under a secret-looking name hidden, for test results and logs shown to people. */
function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    var out = {};
    Object.keys(value).forEach(function (k) { out[k] = SECRET_NAME.test(k) ? '[hidden]' : stripSecrets(value[k]); });
    return out;
  }
  return value;
}
/** True when a connected account answered that its sign-in is no longer valid: ask the person to connect it again. */
function needsReconnect(reply) {
  if (!reply) return false;
  if (reply.status === 401) return true;
  return reply.status === 400 && /invalid_grant|token (has )?expired|expired token/i.test(reply.text || '');
}
`;

const FILES = `
/**
 * A shared list kept as files that several people change at once: each item in its own file (dir/<id>.json) and the
 * order in dir/order.json, so two people adding items at the same time never write the same file and merge cleanly.
 *   const list = sharedList(fs, 'notes'); list.add({ text: 'Call Sam' }); list.move([idB, idA]); list.update(id, { done: true }); list.all();
 * fs is require('fs') or anything with readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync and unlinkSync.
 */
function sharedList(fs, dir) {
  var orderFile = dir + '/order.json';
  function ensure() { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); }
  function read(path) { return JSON.parse(String(fs.readFileSync(path, 'utf8'))); }
  function order() { return fs.existsSync(orderFile) ? read(orderFile) : []; }
  function fileOf(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id) || id === 'order') throw new Error('Not a valid item id: ' + id);
    return dir + '/' + id + '.json';
  }
  function newId() { return (globalThis.crypto && globalThis.crypto.randomUUID) ? globalThis.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function add(item) {
    ensure();
    var id = item.id || newId();
    var path = fileOf(id);
    if (fs.existsSync(path)) throw new Error('An item with id ' + id + ' already exists');
    var stored = Object.assign({}, item, { id: id, createdAt: item.createdAt || new Date().toISOString() });
    fs.writeFileSync(path, JSON.stringify(stored, null, 2) + '\\n');
    return stored;
  }
  function update(id, changes) {
    var path = fileOf(id);
    var next = Object.assign(read(path), changes, { id: id });
    fs.writeFileSync(path, JSON.stringify(next, null, 2) + '\\n');
    return next;
  }
  function remove(id) { var path = fileOf(id); if (fs.existsSync(path)) fs.unlinkSync(path); }
  function move(ids) { ids.forEach(fileOf); ensure(); fs.writeFileSync(orderFile, JSON.stringify(ids, null, 2) + '\\n'); }
  function all() {
    if (!fs.existsSync(dir)) return [];
    var items = fs.readdirSync(dir).filter(function (f) { return /\\.json$/.test(f) && f !== 'order.json'; }).map(function (f) { return read(dir + '/' + f); });
    var rank = {};
    order().forEach(function (id, i) { rank[id] = i; });
    return items.sort(function (a, b) {
      var ra = rank[a.id] === undefined ? Infinity : rank[a.id], rb = rank[b.id] === undefined ? Infinity : rank[b.id];
      return ra !== rb ? ra - rb : String(a.createdAt).localeCompare(String(b.createdAt));
    });
  }
  return { add: add, update: update, remove: remove, move: move, all: all };
}

/**
 * The manifest of an app other people install. checkManifest(m) returns { ok, problems, manifest } with the version
 * made x.y.z, folders read only unless writing is asked for, and each setting default kept as text, used only when saved.
 *   { id, name, version, port, description?, dependencies?: [appId], permissions?: [name],
 *     folders?: [{ path, readOnly? }], settings?: [{ name, default?, secret? }] }
 */
function checkManifest(m) {
  var problems = [], out = Object.assign({}, m || {});
  if (!out.id || !/^[a-z0-9][a-z0-9-]*$/.test(out.id)) problems.push('id must be lower-case letters, digits and dashes');
  if (!out.name) problems.push('name is missing');
  var parts = String(out.version == null ? '' : out.version).match(/\\d+/g);
  if (!parts) problems.push('version is missing'); else out.version = [parts[0], parts[1] || '0', parts[2] || '0'].join('.');
  if (!Number.isInteger(Number(out.port)) || Number(out.port) < 1 || Number(out.port) > 65535) problems.push('port must be a whole number from 1 to 65535'); else out.port = Number(out.port);
  ['dependencies', 'permissions'].forEach(function (k) { if (out[k] != null && !Array.isArray(out[k])) problems.push(k + ' must be a list'); out[k] = out[k] || []; });
  out.folders = (out.folders || []).map(function (f) {
    // Only relative paths made of plain parts; the installer must still resolve the real path and confirm it is inside the app.
    var p = f && f.path;
    if (typeof p !== 'string' || !p || /^[\\\\/]/.test(p) || /^[A-Za-z]:/.test(p) || p.indexOf('\\0') >= 0 || p.split(/[\\\\/]/).some(function (part) { return part === '..'; })) problems.push('each folder needs a relative path inside the app, without ..');
    return { path: f && f.path, readOnly: !(f && f.readOnly === false) };
  });
  out.settings = (out.settings || []).map(function (s) {
    if (!s || !s.name) problems.push('each setting needs a name');
    return { name: s && s.name, default: s && s.default != null ? String(s.default) : undefined, secret: !!(s && s.secret) };
  });
  return { ok: !problems.length, problems: problems, manifest: out };
}
`;

export const HELPERS: Readonly<Record<string, { body: string; names: readonly string[]; global: string; needs?: Record<string, readonly [string, string]> }>> = {
  'xroga-data': { body: DATA, names: ['fetchAll', 'parseCsv', 'checkRows', 'mergeByKey', 'syncRows', 'parseJsonl', 'readRecords', 'fetchChildren', 'funnel', 'retention', 'correlation', 'quantiles', 'sampleSeries', 'freshness'], global: 'xrogaData' },
  'xroga-sql': { body: SQL, names: ['openSql'], global: 'xrogaSql' },
  'xroga-rest': { body: CORE + REST, names: ['restApi'], global: 'xrogaRest' },
  'xroga-graphql': { body: CORE + GRAPHQL, names: ['graphqlApi'], global: 'xrogaGraphql', needs: { graphql: ['{ buildSchema, graphql }', '^16'] } },
  'xroga-keys': { body: KEYS, names: ['keyProxy', 'proxyRequest'], global: 'xrogaKeys' },
  'xroga-3d': XROGA_3D,
  'xroga-motion': XROGA_MOTION,
  'xroga-world': { ...XROGA_WORLD, global: 'xrogaWorld' },
  'xroga-sound': { ...XROGA_SOUND, global: 'xrogaSound' },
  'xroga-assets': { ...XROGA_ASSETS, global: 'xrogaAssets' },
  'xroga-product': XROGA_PRODUCT,
  'xroga-ai': XROGA_AI,
  'xroga-shape': XROGA_SHAPE,
  'xroga-game': XROGA_GAME,
  'xroga-film': XROGA_FILM,
  'xroga-engines': XROGA_ENGINES,
  'xroga-site': XROGA_SITE,
  'xroga-charts': XROGA_CHARTS,
  'xroga-clothing': XROGA_CLOTHING,
  'xroga-parts': XROGA_PARTS,
  'xroga-plants': XROGA_PLANTS,
  'xroga-animals': XROGA_ANIMALS,
  'xroga-wildlife': XROGA_WILDLIFE,
  'xroga-weather': XROGA_WEATHER,
  'xroga-geology': XROGA_GEOLOGY,
  'xroga-magic': XROGA_MAGIC,
  'xroga-scenes': XROGA_SCENES,
  'xroga-audit': XROGA_AUDIT,
  'xroga-models': { body: CORE + MODELS, names: ['runModels', 'lineage', 'readMetric'], global: 'xrogaModels' },
  'xroga-store': { body: STORE, names: ['createStore'], global: 'xrogaStore' },
  'xroga-safe': { body: SAFE, names: ['safeFetch', 'checkAddress', 'privateAddress', 'redact', 'stripSecrets', 'needsReconnect'], global: 'xrogaSafe' },
  'xroga-files': { body: FILES, names: ['sharedList', 'checkManifest'], global: 'xrogaFiles' },
  'xroga-flow': { body: APPROVALS + FLOW + FLOW_PLANS, names: ['approvalMove', 'approvalMovesFrom', 'reviewStep', 'beforeScheduledRun', 'matches', ...FLOW_NAMES, ...FLOW_PLAN_NAMES], global: 'xrogaFlow' },
  'xroga-documents': { body: PAPERS, names: PAPER_NAMES, global: 'xrogaDocuments', needs: PAPER_NEEDS },
  'xroga-shop': { body: SHOP, names: SHOP_NAMES, global: 'xrogaShop' },
  'xroga-shop3d': { body: SHOP3D, names: SHOP3D_NAMES, global: 'xrogaShop3d' },
  'xroga-widget': { body: WIDGET, names: WIDGET_NAMES, global: 'xrogaWidget' },
  'xroga-search': { body: SEARCH, names: SEARCH_NAMES, global: 'xrogaSearch' },
  'xroga-shopdesk': { body: SHOP_DESK, names: SHOP_DESK_NAMES, global: 'xrogaShopDesk' },
  'xroga-code': { body: CODE, names: CODE_NAMES, global: 'xrogaCode' },
  'xroga-media': { body: MEDIA, names: MEDIA_NAMES, global: 'xrogaMedia' },
  ...WORK_LIBRARIES,
  'xroga-splat': { body: SPLAT, names: SPLAT_NAMES, global: 'xrogaSplat' },
  'xroga-app': { body: APP, names: APP_NAMES, global: 'xrogaApp' },
  'xroga-video': { body: VIDEO, names: VIDEO_NAMES, global: 'xrogaVideo' },
  'xroga-effects': { body: EFFECTS, names: EFFECT_NAMES, global: 'xrogaEffects' },
  'xroga-graph': { body: GRAPH, names: GRAPH_NAMES, global: 'xrogaGraph' },
  'xroga-mesh': { body: MESH, names: MESH_NAMES, global: 'xrogaMesh' },
  'xroga-image': { body: IMAGE, names: IMAGE_NAMES, global: 'xrogaImage' },
  'xroga-soundlab': { body: SOUND, names: SOUND_NAMES, global: 'xrogaSoundLab' },
  'xroga-tools': { body: TOOLS, names: TOOLS_NAMES, global: 'xrogaTools' },
};

/** Every library by name, longest first, so a new one is found without being listed a second time. */
const NAMED = Object.keys(HELPERS).sort((a, b) => b.length - a.length).join('|');
const LOADED = new RegExp(`<script\\b[^>]*\\ssrc\\s*=\\s*["']([^"']*?(${NAMED})\\.js)["']`, 'gi');
const IMPORTED = new RegExp(`(?:\\bfrom\\s+|\\bimport\\s*\\(\\s*|\\brequire\\(\\s*)["']((?:\\.{1,2}/|@/)[^"']*?(${NAMED}))(?:\\.js)?["']`, 'g');

/** The manifest with what a helper imports, so the downloaded app installs it. */
/** The libraries also served to the Computer Agent, from xroga.com/connect (scripts/xroga/write-connect-helpers.mts). */
export const COMPUTER_LIBRARIES = ['image', 'soundlab', 'video', 'effects', 'graph', 'mesh', 'tools', 'splat', 'app',
  'world', 'game', 'film', '3d', 'shape', 'motion', 'sound', 'assets', 'clothing', 'charts', 'engines', 'site', 'parts', 'magic'] as const;

/** The copy of one of them for the computer: in a scope of its own, so that several can be loaded in one page. */
export const computerCopy = (name: (typeof COMPUTER_LIBRARIES)[number]): string => {
  const file = `xroga-${name}.js`, made = withHelpers({ 'index.html': `<script src="${file}"></script>` })[file]!;
  return `(() => {\n${made}})();\n`;
};

function withDependencies(text: string, needs: Record<string, readonly [string, string]>): string {
  try {
    const manifest = JSON.parse(text);
    for (const [name, [, version]] of Object.entries(needs)) manifest.dependencies = { ...manifest.dependencies, [name]: manifest.dependencies?.[name] ?? version };
    return JSON.stringify(manifest, null, 2) + '\n';
  } catch { return text; }
}

const HEADER = '// Written by Xroga. It is part of this app and needs nothing from Xroga to run.\n';

/* The animals' coats are shaders that only compile on three.js from 0.182 on, whatever version the build chose. */
const OLD_THREE = /\bthree@0\.(?:\d\d?|1[0-7]\d|18[01])(?:\.\d+)?(?![\d.])/g;
const newEnoughForAnimals = (files: BuildFiles): BuildFiles => Object.fromEntries(Object.entries(files)
  .map(([path, text]) => [path, /\.(?:html?|[cm]?[jt]sx?|json)$/i.test(path) && !text.startsWith(HEADER) ? text.replace(OLD_THREE, 'three@0.182.0') : text]));

/** The build with each helper it asks for and does not have, in the module style of the file that asks. */
const NAMED_IMPORT = /\bimport\s*\{([^}]*)\}\s*from\s*["']((?:\.{1,2}\/|@\/)[^"']*?(xroga-[a-z0-9]+))(?:\.js)?["']/g;

/**
 * Writers mix up which library a name is in (riseWords asked of xroga-site, thirty broken imports in one site, seen live
 * 2027-01-02). The library that was asked passes the name on from the one that has it, so nothing needs repairing.
 */
function passedOn(files: BuildFiles, out: BuildFiles): BuildFiles {
  const wanted = new Map<string, Map<string, string>>();
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?)$/i.test(from) || body.startsWith(HEADER)) continue;
    for (const match of body.matchAll(NAMED_IMPORT)) {
      const asked = HELPERS[match[3]!];
      if (!asked) continue;
      const parts = match[2]!.startsWith('@/') ? ['src'] : from.split('/').slice(0, -1);
      for (const step of match[2]!.replace(/^@\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = parts.join('/').replace(/\.js$/, '') + '.js';
      for (const item of match[1]!.split(',')) {
        const name = item.trim().split(/\s+as\s+/)[0]!;
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || asked.names.includes(name)) continue;
        const holder = Object.entries(HELPERS).find(([, other]) => !other.needs && other.names.includes(name))?.[0];
        if (holder) wanted.set(path, (wanted.get(path) ?? new Map()).set(name, holder));
      }
    }
  }
  for (const [path, names] of wanted) {
    const kit = out[path];
    if (!kit?.startsWith(HEADER) || !/\nexport \{[^}]*\};\n$/.test(kit)) continue;
    const folder = path.slice(0, path.lastIndexOf('/') + 1);
    let lines = '';
    for (const [name, holder] of names) {
      const beside = `${folder}${holder}.js`, helper = HELPERS[holder]!;
      if (out[beside] === undefined) out = { ...out, [beside]: `${HEADER}${helper.body}export { ${helper.names.join(', ')} };\n` };
      if (out[beside]!.startsWith(HEADER)) lines += `export { ${name} } from './${holder}.js';\n`;
    }
    out = { ...out, [path]: kit + lines };
  }
  return out;
}

export function withHelpers(files: BuildFiles): BuildFiles {
  let out = files;
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?)$/i.test(from)) continue;
    const html = /\.html?$/i.test(from);
    // A page can load a library with src, or import it in a module script written into the page.
    const asked = [...(html ? body.matchAll(LOADED) : []), ...body.matchAll(IMPORTED)];
    for (const match of asked) {
      const page = html && match[0].startsWith('<');
      const spec = match[1]!, helper = HELPERS[match[2]!.toLowerCase()]!;
      const parts = spec.startsWith('@/') ? ['src'] : spec.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const step of spec.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = parts.join('/').replace(/\.js$/, '') + '.js';
      // A kit Xroga wrote into the build earlier takes the fixes made since; a file of the builder's own stays.
      if (out[path] !== undefined && !out[path]!.startsWith(HEADER)) continue;
      if (html && helper.needs) continue;
      const names = helper.names.join(', ');
      const commonJs = !html && /\brequire\(\s*["']/.test(body) && !/^\s*import\s/m.test(body);
      const tail = page ? `window.${helper.global} = { ${names} };\n` : commonJs ? `module.exports = { ${names} };\n` : `export { ${names} };\n`;
      const uses = Object.entries(helper.needs ?? {}).map(([name, [wanted]]) => (commonJs ? `const ${wanted.replace('* as ', '')} = require('${name}');\n` : `import ${wanted} from '${name}';\n`)).join('');
      out = { ...out, [path]: HEADER + uses + helper.body + tail };
      if (helper.needs && out['package.json'] !== undefined) out = { ...out, 'package.json': withDependencies(out['package.json'], helper.needs) };
    }
  }
  out = passedOn(files, out);
  if (Object.entries(out).some(([path, text]) => /xroga-animals\.js$/.test(path) && text.startsWith(HEADER))) out = newEnoughForAnimals(out);
  return withImportMap(out);
}

