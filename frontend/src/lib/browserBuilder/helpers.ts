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

/**
 * Loads only what is new since last time and keeps it merged by id (incremental loading with a saved cursor).
 * options: { key: 'id', cursor: 'updated_at', param: 'since', load, save } plus fetchAll's; load and save keep { rows, cursor }.
 */
async function syncRows(url, options) {
  var o = options || {}, state = (o.load && (await o.load())) || { rows: [], cursor: null };
  var from = url;
  if (o.cursor && state.cursor !== null) from += (url.indexOf('?') < 0 ? '?' : '&') + encodeURIComponent(o.param || 'since') + '=' + encodeURIComponent(state.cursor);
  var fresh = await fetchAll(from, o);
  var rows = mergeByKey(state.rows, fresh, o.key || 'id', o.cursor);
  var cursor = state.cursor;
  if (o.cursor) fresh.forEach(function (row) { if (row[o.cursor] !== undefined && (cursor === null || String(row[o.cursor]) > String(cursor))) cursor = row[o.cursor]; });
  if (o.save) await o.save({ rows: rows, cursor: cursor });
  return { rows: rows, added: fresh.length, cursor: cursor };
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
      await db.registerFileBuffer(file, new Uint8Array(bytes));
      await link.query('create or replace table "' + name + '" as select * from read_parquet(\\'' + file + '\\')');
    };
    var kindOf = function (path) { return /\\.parquet$/i.test(path) ? 'parquet' : /\\.(json|ndjson)$/i.test(path) ? 'json' : 'csv'; };
    return { query: query, loadFile: async function (name, file) { return loadBytes(name, await file.arrayBuffer(), kindOf(file.name)); },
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
 */
function restApi(express, db, tables, options) {
  var api = express.Router(); api.use(express.json());
  var scope = options && options.scope, all = sqlRunner(db);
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

const GRAPHQL = `
/**
 * app.use('/graphql', graphqlApi(express, db, { items: ['name', 'price', 'user_id'] }, { scope: req => ({ user_id: req.session.userId }) }))
 *   query { items(where: {price_gt: 5, name_like: "tea"}, order_by: "-price", limit: 20) { id name price }  items_by_pk(id: 1) { name } }
 *   mutation { insert_items(object: {name: "tea"}) { id }  update_items(id: 1, set: {price: 3}) { id }  delete_items(id: 1) { id } }
 * Only the named tables and columns exist, values are passed beside each statement, and scope holds every row to its owner.
 */
function graphqlApi(express, db, tables, options) {
  var all = sqlRunner(db), scope = options && options.scope;
  var TESTS = { gt: '>', gte: '>=', lt: '<', lte: '<=', ne: '<>', like: 'like' };
  var types = [], queries = [], changes = [], root = {};
  Object.keys(tables).forEach(function (table) {
    var columns = tables[table], known = ['id'].concat(columns);
    [table].concat(columns).forEach(function (name) { if (!/^\\w+$/.test(name)) throw new Error('Not a table or column name: ' + name); });
    types.push('type ' + table + ' { ' + known.map(function (c) { return c + ': Value'; }).join(' ') + ' }');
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
    root[table] = async function (args, req) {
      var at = await held(req), values = [], where = '';
      Object.keys(args.where || {}).forEach(function (key) {
        var found = /^(\\w+)_(gt|gte|lt|lte|ne|like)$/.exec(key), column = known.indexOf(key) >= 0 ? key : found && known.indexOf(found[1]) >= 0 ? found[1] : null;
        if (!column) throw new Error('No such column: ' + key);
        var test = column === key ? '=' : TESTS[found[2]];
        where += test === 'like' ? ' and lower(' + column + ') like lower(?)' : ' and ' + column + ' ' + test + ' ?';
        values.push(test === 'like' ? '%' + args.where[key] + '%' : args.where[key]);
      });
      var sort = String(args.order_by || ''), by = sort.replace(/^-/, '');
      var order = known.indexOf(by) >= 0 ? by + (sort[0] === '-' ? ' desc' : '') : 'id';
      var limit = Math.floor(Math.min(Math.max(Number(args.limit) || 100, 1), 500)), offset = Math.floor(Math.max(Number(args.offset) || 0, 0));
      return all('select * from ' + table + ' where 1 = 1' + where + at.and + ' order by ' + order + ' limit ' + limit + ' offset ' + offset, values.concat(at.mine));
    };
    root[table + '_by_pk'] = async function (args, req) { return one(args.id, await held(req)); };
    root['insert_' + table] = async function (args, req) {
      var at = await held(req), names = given(args.object, at.own);
      if (!names.length) throw new Error('Send at least one of: ' + columns.join(', '));
      var set = names.concat(Object.keys(at.own));
      return (await all('insert into ' + table + ' (' + set.join(', ') + ') values (' + set.map(function () { return '?'; }).join(', ') + ') returning *', names.map(function (c) { return args.object[c]; }).concat(at.mine)))[0];
    };
    root['update_' + table] = async function (args, req) {
      var at = await held(req), names = given(args.set, at.own);
      if (!(await one(args.id, at))) return null;
      if (names.length) await all('update ' + table + ' set ' + names.map(function (c) { return c + ' = ?'; }).join(', ') + ' where id = ?' + at.and, names.map(function (c) { return args.set[c]; }).concat([args.id], at.mine));
      return one(args.id, at);
    };
    root['delete_' + table] = async function (args, req) {
      var at = await held(req), row = await one(args.id, at);
      if (row) await all('delete from ' + table + ' where id = ?' + at.and, [args.id].concat(at.mine));
      return row;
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
  var key = settings[service.env];
  if (!key) return { status: 503, type: 'application/json', body: JSON.stringify({ error: 'Set ' + service.env + ' in the app settings (.env) to use this.' }) };
  var base = service.base.replace(/\\/+$/, ''), target = new URL(base + '/' + rest.replace(/^\\/+/, ''));
  if (target.href.split('?')[0] !== base && target.href.indexOf(base + '/') !== 0) return { status: 400, type: 'application/json', body: '{"error":"Not an address of this service"}' };
  new URLSearchParams(query).forEach(function (value, name) { target.searchParams.append(name, value); });
  var headers = { accept: 'application/json' };
  if (type) headers['content-type'] = type;
  if (service.param) target.searchParams.set(service.param, key); else headers[service.header || 'Authorization'] = (service.prefix === undefined ? 'Bearer ' : service.prefix) + key;
  var got = await fetch(target.href, { method: method, headers: headers, body: body, redirect: 'manual' });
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
 * Data models as dbt writes them: each models/name.sql is one select, and {{ ref('other') }} names another model.
 * await runModels(db, require('fs'))  builds them as views, each after the ones it uses, on better-sqlite3 or pg.
 */
async function runModels(db, fs, folder) {
  var dir = folder || 'models', sql = {}, done = {}, order = [];
  fs.readdirSync(dir).filter(function (f) { return /\\.sql$/.test(f); }).forEach(function (f) { sql[f.slice(0, -4)] = String(fs.readFileSync(dir + '/' + f, 'utf8')); });
  var visit = function (name, path) {
    if (done[name]) return;
    if (!sql[name]) throw new Error('No model ' + name + ', used by ' + path[path.length - 1]);
    if (path.indexOf(name) >= 0) throw new Error('Models use each other in a circle: ' + path.concat(name).join(' -> '));
    if (!/^\\w+$/.test(name)) throw new Error('Not a model name: ' + name);
    sql[name].replace(/\\{\\{\\s*ref\\(\\s*['"](\\w+)['"]\\s*\\)\\s*\\}\\}/g, function (_, used) { visit(used, path.concat(name)); return ''; });
    done[name] = true; order.push(name);
  };
  Object.keys(sql).sort().forEach(function (name) { visit(name, []); });
  var run = async function (text) { if (typeof db.prepare === 'function') db.exec(text); else await db.query(text); };
  for (var i = order.length - 1; i >= 0; i--) await run('drop view if exists ' + order[i]);
  for (var j = 0; j < order.length; j++) {
    var body = sql[order[j]].replace(/\\{\\{\\s*ref\\(\\s*['"](\\w+)['"]\\s*\\)\\s*\\}\\}/g, '$1').replace(/\\{\\{\\s*source\\(\\s*['"]\\w+['"]\\s*,\\s*['"](\\w+)['"]\\s*\\)\\s*\\}\\}/g, '$1').trim().replace(/;$/, '');
    await run('create view ' + order[j] + ' as ' + body);
  }
  return order;
}
`;

export const HELPERS: Readonly<Record<string, { body: string; names: readonly string[]; global: string; needs?: Record<string, readonly [string, string]> }>> = {
  'xroga-data': { body: DATA, names: ['fetchAll', 'parseCsv', 'checkRows', 'mergeByKey', 'syncRows'], global: 'xrogaData' },
  'xroga-sql': { body: SQL, names: ['openSql'], global: 'xrogaSql' },
  'xroga-rest': { body: CORE + REST, names: ['restApi'], global: 'xrogaRest' },
  'xroga-graphql': { body: CORE + GRAPHQL, names: ['graphqlApi'], global: 'xrogaGraphql', needs: { graphql: ['{ buildSchema, graphql }', '^16'] } },
  'xroga-keys': { body: KEYS, names: ['keyProxy', 'proxyRequest'], global: 'xrogaKeys' },
  'xroga-models': { body: MODELS, names: ['runModels'], global: 'xrogaModels' },
};

/** The manifest with what a helper imports, so the downloaded app installs it. */
function withDependencies(text: string, needs: Record<string, readonly [string, string]>): string {
  try {
    const manifest = JSON.parse(text);
    for (const [name, [, version]] of Object.entries(needs)) manifest.dependencies = { ...manifest.dependencies, [name]: manifest.dependencies?.[name] ?? version };
    return JSON.stringify(manifest, null, 2) + '\n';
  } catch { return text; }
}

const HEADER = '// Written by Xroga. It is part of this app and needs nothing from Xroga to run.\n';

/** The build with each helper it asks for and does not have, in the module style of the file that asks. */
export function withHelpers(files: BuildFiles): BuildFiles {
  let out = files;
  for (const [from, body] of Object.entries(files)) {
    if (!/\.(?:[cm]?[jt]sx?|html?)$/i.test(from)) continue;
    const page = /\.html?$/i.test(from);
    const asked = page ? body.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']([^"']*?(xroga-(?:data|sql|rest|graphql|keys|models))\.js)["']/gi)
      : body.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\(\s*)["']((?:\.{1,2}\/|@\/)[^"']*?(xroga-(?:data|sql|rest|graphql|keys|models)))(?:\.js)?["']/g);
    for (const match of asked) {
      const spec = match[1]!, helper = HELPERS[match[2]!.toLowerCase()]!;
      const parts = spec.startsWith('@/') ? ['src'] : spec.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const step of spec.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
      const path = parts.join('/').replace(/\.js$/, '') + '.js';
      if (out[path] !== undefined) continue;
      if (page && helper.needs) continue;
      const names = helper.names.join(', ');
      const commonJs = !page && /\brequire\(\s*["']/.test(body) && !/^\s*import\s/m.test(body);
      const tail = page ? `window.${helper.global} = { ${names} };\n` : commonJs ? `module.exports = { ${names} };\n` : `export { ${names} };\n`;
      const uses = Object.entries(helper.needs ?? {}).map(([name, [wanted]]) => (commonJs ? `const ${wanted} = require('${name}');\n` : `import ${wanted} from '${name}';\n`)).join('');
      out = { ...out, [path]: HEADER + uses + helper.body + tail };
      if (helper.needs && out['package.json'] !== undefined) out = { ...out, 'package.json': withDependencies(out['package.json'], helper.needs) };
    }
  }
  return out;
}

