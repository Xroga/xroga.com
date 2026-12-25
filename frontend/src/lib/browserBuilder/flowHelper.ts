/**
 * xroga-flow, written into a build that imports it: work in steps that survives a restart. What it keeps to comes from
 * comparing how Temporal, Windmill, Activepieces, n8n, Flowise, FLUJO, Prefect, Dagster and Airflow behave when things
 * go wrong; the code is Xroga's and small enough to read. It runs inside the app that was built, never inside Xroga.
 */
export const FLOW = String.raw`
/**
 * const flows = createFlows({ store: sqlFlowStore(db), flows: { order: { steps: {
 *   price: { run: async ({ input }) => input.items.length * 5 },
 *   mails: { after: ['price'], each: ({ input }) => input.people, limit: 5, run: async ({ item, key }) => send(item, key) },
 *   agree: { after: ['price'], wait: ({ out }) => ({ question: 'Pay ' + out.price + '?' }) },
 *   pay:   { after: ['agree'], when: ({ out }) => out.agree.yes, once: true, run: async ({ out, key, signal }) => charge(out.price, key) } } } } });
 * await flows.start('order', input, { id: 'order-17' });  the same id is the same run, however often it is asked
 * await flows.answer('order-17', 'agree', { yes: true }, token);  the token is in run.steps.agree, good for one answer
 * await flows.retry('order-17');  runs only what failed, for only the items that failed
 * await flows.resume();  call it when the app starts: carries on what a restart cut off
 * A step starts as soon as the steps it is after are done. key is the same on every try: give it to the service as its
 * idempotency key. once: true is for a payment or a message: cut off half way it is not repeated but marked "unknown",
 * unless check({ key }) says what happened: its result, or false for no.
 * More a step can have. expect: ({ result }) => true or what is wrong with it: nothing after it starts on a bad result.
 * until: ({ result, round }) => true when it is finished: run goes round again with last, at most rounds (10) times, everyMs
 * apart, and stops when a round changes nothing. undo: ({ result, key }) takes a finished step back: flows.undo(id), or
 * undoOnFail: true on the flow, does it from the last to the first; make it safe to repeat. pool: 'gpu' with createFlows({ pools: { gpu: 1 } })
 * shares a limit between all runs of this server, and the higher first goes first. flow: 'other', with: ({ out }) => input runs another
 * flow as a step. by: (item) => item.id names each item's work after the item and not after its place in the list.
 * flows.add(name, flow) adds one later. Runs keep to the flow of their name, so a changed flow gets a new name: 'mails@2'.
 * Trying a flow out: start(name, input, { stopBefore: ['pay'] }) or ['*'] holds a run before those steps (step status "held"); flows.go(id)
 * lets it go on, flows.go(id, 'pay') only that one. { given: { price: 5 } } uses a sample result in place of running a step.
 * flows.tryStep(name, step, { input, out, item }) runs one step alone and saves nothing: { result, ms } or { problem }. It really runs, so a
 * step that pays or sends does so. compareFlowRuns(before, after) says at which step two runs part and what changed there.
 * An error with status 4xx or retry: false is a clear refusal; any other error of such a step leaves it unknown too. Never put a password or a key in an input or a result: both are stored.
 */
function flowText(value) {
  var sorted = function (v) {
    return Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce(function (o, k) { o[k] = sorted(v[k]); return o; }, {}) : v;
  };
  return JSON.stringify(sorted(value === undefined ? null : value));
}

function memoryFlowStore() {
  var held = {};
  return {
    load: async function (id) { return held[id] ? JSON.parse(held[id]) : null; },
    save: async function (run, version) { var now = held[run.id] ? JSON.parse(held[run.id]).version : 0; if (now !== version) return false; held[run.id] = JSON.stringify(run); return true; },
    list: async function () { return Object.keys(held).map(function (id) { return JSON.parse(held[id]); }); }
  };
}

/** Kept in this browser. Two tabs never run the same work: the one that saved last holds it. */
function browserFlowStore(name) {
  var key = 'flows:' + (name || 'app') + ':';
  var read = function (id) { return JSON.parse(localStorage.getItem(key + id) || 'null'); };
  return {
    load: async function (id) { return read(id); },
    save: async function (run, version) { var now = read(run.id); if ((now ? now.version : 0) !== version) return false; localStorage.setItem(key + run.id, JSON.stringify(run)); return true; },
    list: async function () { return Object.keys(localStorage).filter(function (k) { return k.indexOf(key) === 0; }).map(function (k) { return JSON.parse(localStorage.getItem(k)); }); }
  };
}

/** Kept in the app's own database, better-sqlite3 or a pg pool, so another server can carry a run on. */
function sqlFlowStore(db) {
  var pg = typeof db.prepare !== 'function';
  var ask = async function (sql, values) {
    var n = 0;
    if (pg) { var done = await db.query(sql.replace(/\?/g, function () { return '$' + ++n; }), values || []); return { rows: done.rows, changed: done.rowCount }; }
    var s = db.prepare(sql);
    if (/^select/.test(sql)) return { rows: s.all.apply(s, values || []) };
    return { rows: [], changed: s.run.apply(s, values || []).changes };
  };
  var made;
  var ready = function () { made = made || ask('create table if not exists app_flows (id text primary key, version integer not null, finished integer not null, body text not null)').catch(function (e) { made = null; throw e; }); return made; };
  return {
    load: async function (id) { await ready(); var row = (await ask('select body from app_flows where id = ?', [id])).rows[0]; return row ? JSON.parse(row.body) : null; },
    save: async function (run, version) {
      await ready();
      var body = JSON.stringify(run), over = run.status === 'done' || run.status === 'cancelled' || run.status === 'undone' ? 1 : 0;
      if (version) return (await ask('update app_flows set version = ?, finished = ?, body = ? where id = ? and version = ?', [run.version, over, body, run.id, version])).changed === 1;
      return (await ask('insert into app_flows (id, version, finished, body) values (?, ?, ?, ?) on conflict (id) do nothing', [run.id, run.version, over, body])).changed === 1;
    },
    list: async function () { await ready(); return (await ask('select body from app_flows where finished = 0')).rows.map(function (row) { return JSON.parse(row.body); }); }
  };
}

/** Whether trying again can help, and how long to leave it: a busy or unreachable service yes, a refused request no. */
function flowFailure(error, now) {
  var e = error || {}, status = Number(e.status || e.statusCode || (e.response && e.response.status)) || 0;
  var headers = e.headers || (e.response && e.response.headers), named = e.retryAfter;
  if (named === undefined && headers) named = typeof headers.get === 'function' ? headers.get('retry-after') : headers['retry-after'];
  var wait = named === undefined || named === null || named === '' ? NaN : isNaN(Number(named)) ? Date.parse(named) - now : Number(named) * 1000;
  var passing = e.retry !== undefined ? !!e.retry : status ? status === 408 || status === 425 || status === 429 || status >= 500 : !(e instanceof TypeError && !/fetch|network|load failed/i.test(e.message)) && !(e instanceof ReferenceError) && !(e instanceof SyntaxError);
  return { again: passing, status: status, wait: wait > 0 ? wait : 0, message: String(e.message || error).slice(0, 500) };
}

/** Two runs of one flow, step by step: { same, first, input, steps: [{ step, was, now, changes: [{ at, was, now }] }] } with only what differs. */
function compareFlowRuns(before, after) {
  var differ = function (was, now) {
    var found = [], look = function (a, b, at) {
      if (found.length >= 50 || flowText(a) === flowText(b)) return;
      var both = a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b);
      if (!both) { found.push({ at: at || 'all', was: a, now: b }); return; }
      Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).forEach(function (key) { look(a[key], b[key], at ? at + '.' + key : key); });
    };
    look(was, now, '');
    return found;
  };
  var place = function (name) { return Math.min((before.steps[name] || {}).order || Infinity, (after.steps[name] || {}).order || Infinity); };
  var names = Array.from(new Set(Object.keys(before.steps).concat(Object.keys(after.steps))));
  var at = names.reduce(function (all, name, index) { all[name] = index; return all; }, {});
  names.sort(function (a, b) { var x = place(a), y = place(b); return x === y ? at[a] - at[b] : x - y; });
  var steps = names.map(function (name) {
    var a = before.steps[name] || {}, b = after.steps[name] || {};
    return { step: name, was: a.status || 'not there', now: b.status || 'not there', error: b.error, changes: differ(a.out, b.out) };
  }).filter(function (one) { return one.was !== one.now || one.changes.length; });
  var input = differ(before.input, after.input);
  return { same: !steps.length && !input.length && before.status === after.status, first: steps.length ? steps[0].step : null, input: input, steps: steps };
}

function createFlows(options) {
  var store = options.store || memoryFlowStore(), flows = {}, pools = {}, now = options.now || Date.now;
  var LEASE = options.leaseMs || 30000, FIRST = options.firstWaitMs === undefined ? 1000 : options.firstWaitMs;
  var me = Math.random().toString(36).slice(2) + now().toString(36);
  var live = {}, watchers = [];
  var OVER = { done: 1, skipped: 1, failed: 1, blocked: 1, unknown: 1, cancelled: 1, undone: 1 };

  Object.keys(options.pools || {}).forEach(function (name) { pools[name] = { free: options.pools[name], line: [] }; });
  /** A place in a shared limit. Who waits for one place does not hold up work that needs another, and each place is given back once. */
  var place = function (step, signal) {
    var pool = pools[step.pool];
    if (!pool) return Promise.resolve(function () { /* nothing was taken */ });
    return new Promise(function (done) {
      var free = function () { var given = false; return function () { if (given) return; given = true; pool.free++; next(); }; };
      var next = function () { while (pool.free > 0 && pool.line.length) { pool.free--; pool.line.shift().go(); } };
      var one = { first: step.first || 0, go: function () { signal.removeEventListener('abort', leave); done(free()); } };
      var leave = function () { var at = pool.line.indexOf(one); if (at >= 0) pool.line.splice(at, 1); done(function () { /* it never had one */ }); };
      signal.addEventListener('abort', leave, { once: true });
      var at = pool.line.length;
      while (at > 0 && pool.line[at - 1].first < one.first) at--;
      pool.line.splice(at, 0, one);
      next();
    });
  };

  var add = function (flow, made) {
    var steps = made.steps, state = {};
    var visit = function (name, path) {
      if (state[name] === 2) return;
      if (state[name] === 1) throw new Error('The flow "' + flow + '" goes round in a circle: ' + path.slice(path.indexOf(name)).concat(name).join(' > '));
      state[name] = 1;
      (steps[name].after || []).forEach(function (before) {
        if (!steps[before]) throw new Error('In the flow "' + flow + '", "' + name + '" is after "' + before + '", which is not a step');
        visit(before, path.concat(name));
      });
      state[name] = 2;
    };
    Object.keys(steps).forEach(function (name) {
      var step = steps[name], where = 'In the flow "' + flow + '", "' + name + '" ';
      if (!step.run && !step.wait && !step.flow) throw new Error(where + 'has nothing to do: give it run, wait or flow');
      if (step.once && (step.expect || step.until)) throw new Error(where + 'happens once, so its result cannot be asked for again: put expect or until on a step of its own');
      if (step.pool && !pools[step.pool]) throw new Error(where + 'uses the pool "' + step.pool + '", which createFlows was not given');
      visit(name, []);
    });
    flows[flow] = made;
  };
  Object.keys(options.flows || {}).forEach(function (flow) { add(flow, options.flows[flow]); });

  var tell = function (run) { var copy = JSON.parse(JSON.stringify(run)); watchers.forEach(function (watch) { try { watch(copy); } catch (e) { /* a watcher that fails does not stop the work */ } }); };
  var defined = function (run) { if (!flows[run.flow]) throw new Error('There is no flow called "' + run.flow + '"'); return flows[run.flow].steps; };

  /** Every save names the version it follows. When another worker saved meanwhile, this one has lost the run and stops. */
  var write = function (work) {
    work.queue = work.queue.catch(function () { /* one save that failed does not hold up the next */ }).then(async function () {
      if (work.lost) return;
      var run = work.run, version = run.version;
      run.version = version + 1; run.owner = me; run.until = now() + LEASE;
      var ok;
      try { ok = await store.save(run, version); } catch (e) { run.version = version; throw e; }
      if (!ok) { work.lost = true; work.stop.abort(); if (live[run.id] === work) delete live[run.id]; return; }
      tell(run);
    });
    return work.queue;
  };

  var results = function (run) {
    return Object.keys(run.steps).reduce(function (out, name) { if (run.steps[name].status === 'done') out[name] = run.steps[name].out; return out; }, {});
  };
  var keyOf = function (work, name, at, item) { return work.run.id + ':' + name + (item === undefined ? '' : ':' + item) + (at.redo ? ':again' + at.redo : ''); };
  var finished = function (work, at) { at.status = 'done'; delete at.error; at.order = work.run.count = (work.run.count || 0) + 1; };
  var context = function (work, name, more) {
    return Object.assign({ input: work.run.input, out: results(work.run), key: work.run.id + ':' + name, signal: work.stop.signal, run: work.run.id }, more);
  };

  /** One piece of work with its tries. The wait before the next try is saved, so a restart does not shorten it. */
  var attempt = async function (work, step, at, given) {
    if (at.status === 'running' && step.once) {
      // It was cut off before its result was kept. Doing it again could charge or send twice.
      var known = step.check ? await step.check(given) : undefined;
      if (known === undefined) { at.status = 'unknown'; at.error = 'It was cut off, and it is not known whether it happened. Look before running it again.'; return; }
      if (known !== false) { at.out = known; finished(work, at); return; }
    } else if (at.status === 'running') {
      // Work that takes the app down with it is not started again on every start, for ever.
      at.cuts = (at.cuts || 0) + 1;
      if (at.cuts >= 5) { at.status = 'failed'; at.error = 'It was cut off ' + at.cuts + ' times, each time before it finished. It may be what stops the app.'; return; }
    }
    for (;;) {
      if (at.next && at.next > now()) await new Promise(function (done) { var t = setTimeout(done, at.next - now()); work.stop.signal.addEventListener('abort', function () { clearTimeout(t); done(); }, { once: true }); });
      if (work.lost || work.stop.signal.aborted) return;
      var release = await place(step, work.stop.signal);
      try {
        if (work.lost || work.stop.signal.aborted) return;
        at.status = 'running'; at.tries = (at.tries || 0) + 1; delete at.next;
        await write(work);
        if (work.lost || work.stop.signal.aborted) return;
        var limit = step.timeoutMs, own = new AbortController(), timer, stop = function () { own.abort(); };
        work.stop.signal.addEventListener('abort', stop, { once: true });
        try {
          var doing = Promise.resolve(step.run(Object.assign({}, given, { signal: own.signal, tries: at.tries })));
          var got = await (limit ? Promise.race([doing, new Promise(function (_, fail) { timer = setTimeout(function () { stop(); fail(Object.assign(new Error('It took longer than ' + limit + ' ms'), { unclear: true })); }, limit); })]) : doing);
        } finally { clearTimeout(timer); work.stop.signal.removeEventListener('abort', stop); }
        if (work.lost || work.stop.signal.aborted) return;
        got = got === undefined ? null : got;
        if (step.expect) {
          var fine = await step.expect(Object.assign({}, given, { result: got }));
          if (fine !== true) throw Object.assign(new Error(typeof fine === 'string' && fine ? fine : 'The result did not pass its check'), { retry: true });
          if (work.lost || work.stop.signal.aborted) return;
        }
        at.out = got; at.cuts = 0;
        if (step.until) { at.status = 'round'; delete at.error; } else finished(work, at);
        return;
      } catch (error) {
        // The place is free while it waits for its next try.
        release();
        if (work.lost || work.stop.signal.aborted) return;
        var why = flowFailure(error, now());
        at.error = why.message;
        // No clear refusal: the service may have done it. Only its own answer, or a person, can say so.
        if (step.once && error && error.retry === undefined && (error.unclear || !why.status || why.status === 408 || why.status >= 500)) {
          var happened = step.check ? await Promise.resolve(step.check(given)).catch(function () { return undefined; }) : undefined;
          if (happened === undefined) { at.status = 'unknown'; return; }
          if (happened !== false) { at.out = happened; finished(work, at); return; }
        }
        if (!why.again || at.tries >= (step.tries || 3)) { at.status = 'failed'; return; }
        at.status = 'pending';
        at.next = now() + Math.max(why.wait, FIRST * Math.pow(2, at.tries - 1) * (0.75 + Math.random() * 0.5));
        await write(work);
      } finally { release(); }
    }
  };

  /** Goes round until it is finished. A round that changes nothing would only be repeated, so it ends there and says so. */
  var rounds = async function (work, step, at, given) {
    if (!step.until) return attempt(work, step, at, given);
    at.round = at.round || 1;
    for (;;) {
      var more = { round: at.round, key: given.key + ':r' + at.round };
      if (at.status !== 'round') {
        at.last = at.out;
        await attempt(work, step, at, Object.assign({}, given, more, { last: at.last }));
        if (work.lost || work.stop.signal.aborted || at.status !== 'round') return;
      }
      if (await step.until(Object.assign({}, given, more, { result: at.out }))) { delete at.last; finished(work, at); return; }
      if (work.lost || work.stop.signal.aborted) return;
      var same = at.last !== undefined && at.out !== null && !step.everyMs && flowText(at.last) === flowText(at.out), spent = at.round - (at.from || 0) >= (step.rounds || 10);
      at.round++; at.tries = 0; at.status = 'pending';
      if (same || spent) { at.from = at.round - 1; at.status = 'failed'; at.error = same ? 'It stopped getting anywhere: round ' + at.from + ' gave the same as the one before' : 'It was not finished after ' + (step.rounds || 10) + ' rounds'; return; }
      if (step.everyMs) at.next = now() + step.everyMs;
      await write(work);
    }
  };

  /** What became of the flow a step stands for. */
  var fromChild = function (work, at, child) {
    if (child.status === 'done') { at.out = child.result; finished(work, at); }
    else if (child.status === 'waiting' || child.status === 'running' || child.status === 'undoing') at.status = 'waiting';
    else { at.status = child.status === 'unknown' ? 'unknown' : 'failed'; at.error = 'The flow "' + child.flow + '" (' + child.id + ') is ' + child.status; }
  };
  var childOver = async function (child) {
    for (var tries = 0; tries < 5; tries++) {
      var work = live[child.parent.id], run = work ? work.run : await store.load(child.parent.id), at = run && run.steps[child.parent.step];
      if (!at || at.status !== 'waiting' || at.child !== child.id) return;
      if (work) { fromChild(work, at, child); move(work); return; }
      if (await claim(run, function (target) { fromChild({ run: target }, target.steps[child.parent.step], child); target.status = 'running'; })) return;
    }
  };

  /** Takes back what was done, from the last to the first. Each one is saved, so a restart goes on where it was. */
  var unwind = async function (work) {
    var run = work.run, steps = defined(run), wrong = false;
    run.status = 'undoing';
    await write(work);
    var names = Object.keys(steps).filter(function (name) { var at = run.steps[name]; return at && !at.given && (steps[name].undo || at.child) && (at.status === 'done' || at.items); });
    names.sort(function (a, b) { return (run.steps[b].order || run.count || 0) - (run.steps[a].order || run.count || 0); });
    for (var i = 0; i < names.length; i++) {
      var name = names[i], at = run.steps[name], parts = at.items ? at.items.slice().reverse() : [at];
      for (var j = 0; j < parts.length; j++) {
        var part = parts[j];
        if (part.status !== 'done') continue;
        for (var tries = 1; ; tries++) {
          if (work.lost || work.stop.signal.aborted) return;
          try {
            if (steps[name].undo) await steps[name].undo(context(work, name, { result: part.out, item: part.item, key: keyOf(work, name, part, part.id) + ':undo' })); else { var back = await api.undo(at.child); if (!back || back.status !== 'undone') throw Object.assign(new Error('The flow ' + at.child + ' could not be taken back'), { retry: false }); }
            part.status = 'undone'; delete part.undoError; break;
          } catch (error) {
            var why = flowFailure(error, now());
            part.undoError = why.message;
            if (!why.again || tries >= 3) { wrong = true; break; }
            await new Promise(function (done) { setTimeout(done, Math.max(why.wait, FIRST * tries)); });
          }
        }
        await write(work);
      }
      if (at.items && !at.items.some(function (one) { return one.status === 'done' || one.status === 'unknown'; })) at.status = 'undone';
    }
    if (work.lost || work.stop.signal.aborted) return;
    run.status = wrong || Object.keys(run.steps).some(function (name) { return run.steps[name].status === 'unknown'; }) ? 'unknown' : 'undone';
    await write(work);
    work.settle();
    if (run.parent) childOver(run).catch(function () { /* resume looks at it again */ });
  };

  var perform = async function (work, name) {
    var step = defined(work.run)[name], at = work.run.steps[name];
    try {
      if (step.wait) {
        var asked = await step.wait(context(work, name));
        at.status = 'waiting'; at.asks = asked === undefined ? null : asked;
        at.token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        if (step.timeoutMs) at.expires = now() + step.timeoutMs;
      } else if (step.flow) {
        if (work.run.id.split('/').length > 20) throw new Error('Flows inside flows go more than 20 deep');
        var child = work.run.id + '/' + name + (at.redo ? '~' + at.redo : '');
        if (at.with === undefined) { at.with = step.with ? await step.with(context(work, name)) : work.run.input; if (at.with === undefined) at.with = null; }
        at.status = 'running'; at.child = child;
        await write(work);
        if (work.lost || work.stop.signal.aborted) return;
        var there = await store.load(child);
        there = there && (there.status === 'failed' || there.status === 'unknown' || there.status === 'cancelled' || there.status === 'undone') && at.again ? await api.retry(child, { unknown: at.again === 'unknown' }) : await api.start(step.flow, at.with, { id: child, parent: { id: work.run.id, step: name } });
        delete at.again;
        if (work.lost || work.stop.signal.aborted) return;
        fromChild(work, at, there);
        // It may have ended between being read and being waited for.
        if (at.status === 'waiting') { there = await store.load(child); if (at.status === 'waiting') fromChild(work, at, there); }
      } else if (step.each) {
        // The items are kept with the run: a later retry works on the same ones, in the same order.
        if (!at.items) {
          var names = {};
          at.items = (await step.each(context(work, name))).map(function (item, index) {
            var id = step.by ? String(step.by(item)) : String(index);
            if (names['#' + id]) throw Object.assign(new Error('Two items are both called "' + id + '"'), { retry: false });
            names['#' + id] = 1;
            return { id: id, item: item, status: 'pending' };
          });
        }
        at.status = 'running';
        var next = 0, one = async function () {
          while (next < at.items.length && !work.lost && !work.stop.signal.aborted) {
            var index = next++, part = at.items[index];
            if (part.status === 'done' || part.status === 'unknown') continue;
            if (part.id === undefined) part.id = String(index);
            await rounds(work, step, part, context(work, name, { item: part.item, index: index, key: keyOf(work, name, part, part.id) }));
          }
        };
        await Promise.all(Array.from({ length: Math.min(step.limit || 5, at.items.length) }, one));
        if (work.lost || work.stop.signal.aborted) return;
        var bad = at.items.filter(function (part) { return part.status !== 'done'; });
        at.status = bad.some(function (part) { return part.status === 'unknown'; }) ? 'unknown' : bad.length ? 'failed' : 'done';
        if (bad.length) at.error = bad.length + ' of ' + at.items.length + ' failed: ' + bad[0].error; else { at.out = at.items.map(function (part) { return part.out; }); finished(work, at); }
      } else await rounds(work, step, at, context(work, name, { key: keyOf(work, name, at) }));
    } catch (error) { at.status = 'failed'; at.error = flowFailure(error, now()).message; }
  };

  /** Starts everything that can start, and settles the run when nothing more can. */
  var move = function (work) {
    if (work.lost || work.stop.signal.aborted) return;
    if (work.run.status === 'undoing') { unwind(work).catch(function (error) { work.fail(error); }); return; }
    var run = work.run, steps = defined(run), changed = true;
    while (changed) {
      changed = false;
      Object.keys(steps).forEach(function (name) {
        var at = run.steps[name] = run.steps[name] || { status: 'pending' }, step = steps[name];
        if (work.busy[name] || OVER[at.status] || at.status === 'waiting' || at.status === 'held') return;
        var before = (step.after || []).map(function (other) { return { name: other, status: (run.steps[other] || {}).status, optional: steps[other].optional }; });
        var bad = before.filter(function (b) { return (b.status === 'failed' && !b.optional) || b.status === 'blocked' || b.status === 'unknown' || b.status === 'cancelled'; })[0];
        if (bad) { at.status = 'blocked'; at.error = 'It is after "' + bad.name + '", which ' + (bad.status === 'failed' ? 'failed' : 'did not finish'); changed = true; return; }
        if (before.some(function (b) { return !OVER[b.status]; })) return;
        var skipped = before.filter(function (b) { return b.status === 'skipped'; });
        // join: 'any' goes on after either side of a choice; otherwise a step whose reason was skipped is skipped too.
        if (skipped.length && (step.join !== 'any' || skipped.length === before.length)) { at.status = 'skipped'; changed = true; return; }
        if (step.when && at.status === 'pending' && !at.tries) {
          var go; try { go = step.when(context(work, name)); } catch (error) { at.status = 'failed'; at.error = flowFailure(error, now()).message; changed = true; return; }
          if (!go) { at.status = 'skipped'; changed = true; return; }
        }
        if (run.stops && !at.let && (run.stops.indexOf('*') >= 0 || run.stops.indexOf(name) >= 0)) { at.status = 'held'; changed = true; return; }
        work.busy[name] = true;
        perform(work, name).then(function () { delete work.busy[name]; if (work.lost || work.stop.signal.aborted) return; move(work); }).catch(function (error) { work.fail(error); });
      });
    }
    var states = Object.keys(steps).map(function (name) { return run.steps[name].status; });
    var is = function (state) { return states.indexOf(state) >= 0; };
    var idle = !Object.keys(work.busy).length;
    run.status = !idle ? 'running' : is('waiting') || is('held') ? 'waiting' : is('unknown') ? 'unknown' : Object.keys(steps).some(function (name) { var s = run.steps[name].status; return s === 'blocked' || (s === 'failed' && !steps[name].optional); }) ? 'failed' : 'done';
    if (idle) run.result = results(run);
    if (idle && run.status === 'failed' && flows[run.flow].undoOnFail) { unwind(work).catch(function (error) { work.fail(error); }); return; }
    write(work).then(function () {
      if (!idle || Object.keys(work.busy).length || work.lost) return;
      work.settle();
      if (run.parent && run.status !== 'waiting') childOver(run).catch(function () { /* resume looks at it again */ });
    }).catch(function (error) { work.fail(error); });
  };

  var take = function (run) {
    var work = { run: run, stop: new AbortController(), queue: Promise.resolve(), busy: {}, lost: false };
    work.over = new Promise(function (settle, fail) {
      var end = function (then) { return function (value) { clearInterval(work.beat); if (live[run.id] === work) delete live[run.id]; then(value); }; };
      work.settle = end(settle); work.fail = function (error) { work.stop.abort(); end(fail)(error); };
    });
    work.over.catch(function () { /* whoever waits on it hears it */ });
    work.stop.signal.addEventListener('abort', function () { work.settle(); });
    // Said again while a long step runs, so no other worker takes the run for abandoned.
    work.beat = setInterval(function () { write(work).catch(function () { /* the next one says it again */ }); }, LEASE / 3);
    if (work.beat.unref) work.beat.unref();
    live[run.id] = work;
    return work;
  };
  var finish = async function (work) { await work.over; await work.queue.catch(function () { /* the save before it stands */ }); return api.get(work.run.id); };
  /** Takes over a saved run nobody is working on; false when another worker has it. */
  var claim = async function (run, change) {
    if (live[run.id]) return live[run.id];
    var version = run.version;
    if (change) change(run);
    run.version = version + 1; run.owner = me; run.until = now() + LEASE;
    if (!(await store.save(run, version))) return null;
    if (live[run.id]) return live[run.id];
    var work = take(run);
    move(work);
    return work;
  };

  var api = {
    get: function (id) { return store.load(id); },
    list: async function () { return (await store.list()).filter(function (run) { return run.flow; }); },
    /** The run once it is over or waits for someone, for one that was started with wait: false. */
    join: function (id) { return live[id] ? finish(live[id]) : api.get(id); },
    /** Adds a flow while the app runs, such as one a user has drawn. */
    add: add,
    watch: function (fn) { watchers.push(fn); return function () { watchers = watchers.filter(function (one) { return one !== fn; }); }; },
    /** Starts a run and gives it back when it is over or waits for someone. The same id and input join the run there is. */
    start: async function (flow, input, more) {
      if (!flows[flow]) throw new Error('There is no flow called "' + flow + '"');
      var id = (more && more.id) || flow + '-' + Math.random().toString(36).slice(2) + now().toString(36), asked = flowText(input);
      var run = { id: id, flow: flow, input: JSON.parse(asked), asked: asked, status: 'running', steps: {}, version: 0, started: now() };
      if (more && more.parent) run.parent = more.parent;
      var known = function (name) { if (!flows[flow].steps[name]) throw new Error('The flow "' + flow + '" has no step "' + name + '"'); };
      if (more && more.stopBefore) { more.stopBefore.forEach(function (name) { if (name !== '*') known(name); }); run.stops = more.stopBefore; }
      Object.keys((more && more.given) || {}).forEach(function (name) { known(name); run.count = (run.count || 0) + 1; run.steps[name] = { status: 'done', given: true, order: run.count, out: JSON.parse(flowText(more.given[name])) }; });
      var work = await claim(run);
      if (!work || work.run !== run) {
        var there = work ? work.run : await store.load(id);
        if (there.flow !== flow || there.asked !== asked) throw Object.assign(new Error('The run "' + id + '" was already started with other input'), { code: 'FLOW_ID_TAKEN' });
        return live[id] && !(more && more.wait === false) ? finish(live[id]) : there;
      }
      return more && more.wait === false ? api.get(id) : finish(work);
    },
    /** Lets a run that was held before a step go on, up to the next step it is held before. false when nothing is held. */
    go: async function (id, name) {
      var loose = function (run) { var any = false; Object.keys(run.steps).forEach(function (one) { var at = run.steps[one]; if (at.status === 'held' && (!name || one === name)) { at.status = 'pending'; at.let = true; any = true; } }); return any; };
      var work = live[id];
      if (work) { if (!loose(work.run)) return false; move(work); return finish(work); }
      var run = await store.load(id);
      if (!run || !loose(run)) return false;
      work = await claim(run, function (target) { target.status = 'running'; });
      return work ? finish(work) : false;
    },
    /** One step alone, with sample data, to see what it does. Nothing is saved. */
    tryStep: async function (flow, name, more) {
      var step = flows[flow] && flows[flow].steps[name];
      if (!step) throw new Error('The flow "' + flow + '" has no step "' + name + '"');
      var stop = new AbortController(), given = Object.assign({ input: null, out: {}, key: 'try:' + Math.random().toString(36).slice(2), signal: stop.signal, run: 'try', index: 0, round: 1, tries: 1 }, more), from = now(), timer;
      try {
        if (step.wait) return { asks: await step.wait(given), ms: now() - from };
        if (step.flow) return { flow: step.flow, input: step.with ? await step.with(given) : given.input, ms: now() - from };
        if (step.each && given.item === undefined) return { items: await step.each(given), ms: now() - from };
        var got = await Promise.race([Promise.resolve(step.run(given)), new Promise(function (_, fail) { if (step.timeoutMs) timer = setTimeout(function () { stop.abort(); fail(new Error('It took longer than ' + step.timeoutMs + ' ms')); }, step.timeoutMs); })]);
        var fine = step.expect ? await step.expect(Object.assign({}, given, { result: got })) : true, seen = { result: got === undefined ? null : got, ms: now() - from };
        if (fine !== true) seen.problem = typeof fine === 'string' && fine ? fine : 'The result did not pass its check';
        return seen;
      } catch (error) { return { problem: flowFailure(error, now()).message, ms: now() - from }; } finally { clearTimeout(timer); }
    },
    /** Answers a step that waits. Each token is good once, for the question as it was asked. */
    answer: async function (id, name, value, token) {
      var run = await store.load(id), at = run && run.steps[name];
      if (!at || at.status !== 'waiting' || !token || at.token !== token) return false;
      var late = at.expires && at.expires <= now();
      var put = function (target) { var step = target.steps[name]; delete step.token; step.answered = now(); if (late) { step.status = 'failed'; step.error = 'No answer came in time'; } else { step.status = 'done'; step.out = value === undefined ? null : value; } };
      var work = live[id];
      if (work) { if (work.run.steps[name].token !== token) return false; put(work.run); move(work); return !late; }
      work = await claim(run, function (target) { put(target); target.status = 'running'; });
      if (!work) return api.answer(id, name, value, token);
      return !late;
    },
    /** Runs again only what failed and what waited on it. Finished steps and items keep their results. */
    retry: async function (id, more) {
      var run = await store.load(id);
      if (!run || live[id] || run.status === 'done' || run.status === 'waiting') return run;
      if (run.owner !== me && run.status === 'running' && run.until > now()) return run;
      var unknown = more && more.unknown;
      var work = await claim(run, function (target) {
        Object.keys(target.steps).forEach(function (name) {
          var at = target.steps[name], again = function (one) {
            // What was taken back is done anew, under a new key: the old one would only be told what it did before.
            if (one.status === 'undone') { one.redo = (one.redo || 0) + 1; delete one.out; delete one.with; }
            one.status = 'pending'; one.tries = one.cuts = 0; delete one.error; delete one.next;
          };
          if (defined(target)[name] && defined(target)[name].flow) at.again = unknown ? 'unknown' : 'failed';
          (at.items || []).forEach(function (part) { if (part.status === 'failed' || part.status === 'undone' || part.status === 'pending' || part.status === 'cancelled' || (part.status === 'unknown' && unknown)) again(part); });
          if (at.status === 'failed' || at.status === 'undone' || at.status === 'blocked' || at.status === 'cancelled' || (at.status === 'unknown' && (unknown || at.items))) again(at);
        });
        target.status = 'running';
      });
      return work ? finish(work) : store.load(id);
    },
    /** Stops a run. What is under way is told to stop, and a result that still arrives is not taken. */
    cancel: async function (id) {
      var work = live[id];
      var end = function (run) { run.status = 'cancelled'; Object.keys(run.steps).forEach(function (name) { if (!OVER[run.steps[name].status]) { run.steps[name].status = run.steps[name].status === 'running' && defined(run)[name].once ? 'unknown' : 'cancelled'; delete run.steps[name].token; } }); };
      var inside = async function (run) { var children = Object.keys(run.steps).map(function (name) { return run.steps[name].child; }).filter(Boolean); for (var i = 0; i < children.length; i++) await api.cancel(children[i]); return true; };
      if (work) { end(work.run); work.stop.abort(); await write(work); if (!work.lost) return inside(work.run); }
      for (;;) {
        var run = await store.load(id);
        if (!run || run.status === 'done' || run.status === 'cancelled' || run.status === 'undone') return false;
        var version = run.version; end(run); run.version = version + 1;
        if (await store.save(run, version)) { tell(run); return inside(run); }
      }
    },
    /** Takes back every finished step that says how, the last one first. false when the run is still at work or there is none. */
    undo: async function (id) {
      var run = await store.load(id);
      if (!run || live[id] || run.status === 'undone' || run.status === 'waiting' || ((run.status === 'running' || run.status === 'undoing') && run.until > now())) return false;
      var work = await claim(run, function (target) { target.status = 'undoing'; });
      return work ? finish(work) : false;
    },
    /** Carries on runs a restart cut off, and closes questions whose time has passed. Runs others are working on are left. */
    resume: async function () {
      var taken = [];
      var runs = await store.list();
      for (var i = 0; i < runs.length; i++) {
        var over = {}, inner = runs[i].status === 'waiting' ? Object.keys(runs[i].steps).filter(function (name) { return runs[i].steps[name].status === 'waiting' && runs[i].steps[name].child; }) : [];
        for (var j = 0; j < inner.length; j++) { var child = await store.load(runs[i].steps[inner[j]].child); if (!child || (child.status !== 'waiting' && child.status !== 'running' && child.status !== 'undoing')) over[inner[j]] = child || { status: 'gone', flow: '', id: runs[i].steps[inner[j]].child }; }
        var run = runs[i], late = Object.keys(run.steps).filter(function (name) { var at = run.steps[name]; return at.status === 'waiting' && at.expires && at.expires <= now(); });
        if (live[run.id] || !flows[run.flow] || !(run.status === 'running' || run.status === 'undoing' ? run.owner === me || run.until <= now() : late.length || Object.keys(over).length)) continue;
        var work = await claim(run, function (target) { Object.keys(over).forEach(function (name) { fromChild({ run: target }, target.steps[name], over[name]); }); late.forEach(function (name) { target.steps[name].status = 'failed'; target.steps[name].error = 'No answer came in time'; delete target.steps[name].token; }); });
        if (work) taken.push(finish(work));
      }
      return Promise.all(taken);
    }
  };
  return api;
}
`;
export const FLOW_NAMES = ['createFlows', 'compareFlowRuns', 'memoryFlowStore', 'browserFlowStore', 'sqlFlowStore'] as const;
