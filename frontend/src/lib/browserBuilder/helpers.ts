/**
 * Libraries Xroga writes into a build itself, when the build imports them: the model writes no line of them, so they are
 * quick, the same every time and tested here. They ship with the app, which runs without Xroga.
 *
 *  xroga-data  reads paged APIs and CSV, checks rows and merges updates (the ideas of Airbyte's loaders and dbt's tests)
 *  xroga-sql   analytical SQL over files and rows in the browser (DuckDB, MIT)
 *  xroga-rest  a ready API over named database tables (the idea of Hasura's instant APIs)
 */
import type { BuildFiles } from './loop';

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

/** Updates a kept list with newer records by their id, so loading the same data again never duplicates it. */
function mergeByKey(kept, incoming, key, newest) {
  var by = new Map(kept.map(function (row) { return [String(row[key]), row]; }));
  incoming.forEach(function (row) {
    var old = by.get(String(row[key]));
    if (!old || !newest || String(row[newest]) >= String(old[newest])) by.set(String(row[key]), Object.assign({}, old, row));
  });
  return Array.from(by.values());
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
      return table.toArray().map(function (row) { return Object.fromEntries(Object.entries(row.toJSON()).map(function (e) { return [e[0], plain(e[1])]; })); });
    };
    var load = async function (name, text, kind) {
      if (!/^\\w+$/.test(name)) throw new Error('A table name is letters, digits and underscores');
      var file = name + '_' + (++files) + '.' + kind;
      await db.registerFileText(file, text);
      await link.query('create or replace table "' + name + '" as select * from read_' + (kind === 'csv' ? 'csv_auto' : 'json_auto') + "('" + file + "')");
    };
    return { query: query, loadCsv: function (name, text) { return load(name, text, 'csv'); }, loadRows: function (name, rows) { return load(name, JSON.stringify(rows), 'json'); } };
  })());
}
`;

const REST = `
/**
 * app.use('/api', restApi(express, db, { items: ['name', 'price', 'user_id'] }, { scope: req => ({ user_id: req.session.userId }) }))
 *   GET /items?price_gt=5&name_like=tea&sort=-price&limit=20&offset=0 (x-total-count header), GET|PATCH|DELETE /items/:id, POST /items
 * db is a better-sqlite3 database or a pg pool; each table needs an id column. Only the named tables and columns are
 * reachable, and every value is passed beside the statement. scope is the row permission: it returns the columns a
 * signed-in person's rows must have (every read and change is held to them), or nothing to refuse the request.
 */
function restApi(express, db, tables, options) {
  var api = express.Router(); api.use(express.json());
  var pg = typeof db.prepare !== 'function', scope = options && options.scope;
  var all = async function (sql, values) {
    var n = 0, text = pg ? sql.replace(/\\?/g, function () { return '$' + ++n; }) : sql;
    if (pg) return (await db.query(text, values)).rows;
    var s = db.prepare(text);
    if (/^select|returning \\*$/.test(text)) return s.all.apply(s, values);
    s.run.apply(s, values); return [];
  };
  var TESTS = { gt: '>', gte: '>=', lt: '<', lte: '<=', ne: '<>', like: 'like' };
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
      res.status(201).json(rows[0]);
    }));
    api.patch('/' + table + '/:id', answer(async function (req, res, at) {
      var names = given(req.body, at.own);
      if (!(await at.one(req.params.id))) return res.status(404).json({ error: 'Not found' });
      if (names.length) await all('update ' + table + ' set ' + names.map(function (c) { return c + ' = ?'; }).join(', ') + ' where id = ?' + at.and, names.map(function (c) { return req.body[c]; }).concat([req.params.id], at.mine));
      res.json(await at.one(req.params.id));
    }));
    api.delete('/' + table + '/:id', answer(async function (req, res, at) {
      if (!(await at.one(req.params.id))) return res.status(404).json({ error: 'Not found' });
      await all('delete from ' + table + ' where id = ?' + at.and, [req.params.id].concat(at.mine));
      res.sendStatus(204);
    }));
  });
  return api;
}
`;

export const HELPERS: Readonly<Record<string, { body: string; names: readonly string[]; global: string }>> = {
  'xroga-data': { body: DATA, names: ['fetchAll', 'parseCsv', 'checkRows', 'mergeByKey'], global: 'xrogaData' },
  'xroga-sql': { body: SQL, names: ['openSql'], global: 'xrogaSql' },
  'xroga-rest': { body: REST, names: ['restApi'], global: 'xrogaRest' },
};

const HEADER = '// Written by Xroga. It is part of this app and needs nothing from Xroga to run.\n';

/** The build with each helper it asks for and does not have, in the module style of the file that asks. */
export function withHelpers(files: BuildFiles): BuildFiles {
  let out = files;
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?)$/i.test(from)) continue;
    const page = /\.html?$/i.test(from);
    const asked = page ? body.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']([^"']*?(xroga-(?:data|sql|rest))\.js)["']/gi)
      : body.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\(\s*)["']((?:\.{1,2}\/|@\/)[^"']*?(xroga-(?:data|sql|rest)))(?:\.js)?["']/g);
    for (const match of asked) {
      const spec = match[1]!, helper = HELPERS[match[2]!.toLowerCase()]!;
      const parts = spec.startsWith('@/') ? ['src'] : spec.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const step of spec.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = parts.join('/').replace(/\.js$/, '') + '.js';
      if (out[path] !== undefined) continue;
      const names = helper.names.join(', ');
      const tail = page ? `window.${helper.global} = { ${names} };\n` : /\brequire\(\s*["']/.test(body) && !/^\s*import\s/m.test(body) ? `module.exports = { ${names} };\n` : `export { ${names} };\n`;
      out = { ...out, [path]: HEADER + helper.body + tail };
    }
  }
  return out;
}

