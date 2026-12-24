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
      var body = JSON.stringify(run), over = run.status === 'done' || run.status === 'cancelled' ? 1 : 0;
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

function createFlows(options) {
  var store = options.store || memoryFlowStore(), flows = options.flows, now = options.now || Date.now;
  var LEASE = options.leaseMs || 30000, FIRST = options.firstWaitMs === undefined ? 1000 : options.firstWaitMs;
  var me = Math.random().toString(36).slice(2) + now().toString(36);
  var live = {}, watchers = [];
  var OVER = { done: 1, skipped: 1, failed: 1, blocked: 1, unknown: 1, cancelled: 1 };

  Object.keys(flows).forEach(function (flow) {
    var steps = flows[flow].steps, state = {};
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
      if (!steps[name].run && !steps[name].wait) throw new Error('In the flow "' + flow + '", "' + name + '" has nothing to do: give it run or wait');
      visit(name, []);
    });
  });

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
  var context = function (work, name, more) {
    return Object.assign({ input: work.run.input, out: results(work.run), key: work.run.id + ':' + name, signal: work.stop.signal, run: work.run.id }, more);
  };

  /** One piece of work with its tries. The wait before the next try is saved, so a restart does not shorten it. */
  var attempt = async function (work, step, at, given) {
    if (at.status === 'running' && step.once) {
      // It was cut off before its result was kept. Doing it again could charge or send twice.
      var known = step.check ? await step.check(given) : undefined;
      if (known === undefined) { at.status = 'unknown'; at.error = 'It was cut off, and it is not known whether it happened. Look before running it again.'; return; }
      if (known !== false) { at.status = 'done'; at.out = known; return; }
    }
    for (;;) {
      if (at.next && at.next > now()) await new Promise(function (done) { var t = setTimeout(done, at.next - now()); work.stop.signal.addEventListener('abort', function () { clearTimeout(t); done(); }, { once: true }); });
      if (work.lost || work.stop.signal.aborted) return;
      at.status = 'running'; at.tries = (at.tries || 0) + 1; delete at.next;
      await write(work);
      if (work.lost || work.stop.signal.aborted) return;
      try {
        var limit = step.timeoutMs, own = new AbortController(), timer, stop = function () { own.abort(); };
        work.stop.signal.addEventListener('abort', stop, { once: true });
        try {
          var doing = Promise.resolve(step.run(Object.assign({}, given, { signal: own.signal, tries: at.tries })));
          var got = await (limit ? Promise.race([doing, new Promise(function (_, fail) { timer = setTimeout(function () { stop(); fail(Object.assign(new Error('It took longer than ' + limit + ' ms'), { unclear: true })); }, limit); })]) : doing);
        } finally { clearTimeout(timer); work.stop.signal.removeEventListener('abort', stop); }
        if (work.lost || work.stop.signal.aborted) return;
        at.out = got === undefined ? null : got;
        at.status = 'done'; delete at.error;
        return;
      } catch (error) {
        if (work.lost || work.stop.signal.aborted) return;
        var why = flowFailure(error, now());
        at.error = why.message;
        // No clear refusal: the service may have done it. Only its own answer, or a person, can say so.
        if (step.once && error && error.retry === undefined && (error.unclear || !why.status || why.status === 408 || why.status >= 500)) {
          var happened = step.check ? await Promise.resolve(step.check(given)).catch(function () { return undefined; }) : undefined;
          if (happened === undefined) { at.status = 'unknown'; return; }
          if (happened !== false) { at.status = 'done'; at.out = happened; delete at.error; return; }
        }
        if (!why.again || at.tries >= (step.tries || 3)) { at.status = 'failed'; return; }
        at.status = 'pending';
        at.next = now() + Math.max(why.wait, FIRST * Math.pow(2, at.tries - 1) * (0.75 + Math.random() * 0.5));
        await write(work);
      }
    }
  };

  var perform = async function (work, name) {
    var step = defined(work.run)[name], at = work.run.steps[name];
    try {
      if (step.wait) {
        var asked = await step.wait(context(work, name));
        at.status = 'waiting'; at.asks = asked === undefined ? null : asked;
        at.token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        if (step.timeoutMs) at.expires = now() + step.timeoutMs;
      } else if (step.each) {
        // The items are kept with the run: a later retry works on the same ones, in the same order.
        if (!at.items) { at.items = (await step.each(context(work, name))).map(function (item) { return { item: item, status: 'pending' }; }); }
        at.status = 'running';
        var next = 0, one = async function () {
          while (next < at.items.length && !work.lost && !work.stop.signal.aborted) {
            var index = next++, part = at.items[index];
            if (part.status === 'done' || part.status === 'unknown') continue;
            await attempt(work, step, part, context(work, name, { item: part.item, index: index, key: work.run.id + ':' + name + ':' + index }));
          }
        };
        await Promise.all(Array.from({ length: Math.min(step.limit || 5, at.items.length) }, one));
        if (work.lost || work.stop.signal.aborted) return;
        var bad = at.items.filter(function (part) { return part.status !== 'done'; });
        at.status = bad.some(function (part) { return part.status === 'unknown'; }) ? 'unknown' : bad.length ? 'failed' : 'done';
        if (bad.length) at.error = bad.length + ' of ' + at.items.length + ' failed: ' + bad[0].error; else { delete at.error; at.out = at.items.map(function (part) { return part.out; }); }
      } else await attempt(work, step, at, context(work, name));
    } catch (error) { at.status = 'failed'; at.error = flowFailure(error, now()).message; }
  };

  /** Starts everything that can start, and settles the run when nothing more can. */
  var move = function (work) {
    if (work.lost || work.stop.signal.aborted) return;
    var run = work.run, steps = defined(run), changed = true;
    while (changed) {
      changed = false;
      Object.keys(steps).forEach(function (name) {
        var at = run.steps[name] = run.steps[name] || { status: 'pending' }, step = steps[name];
        if (work.busy[name] || OVER[at.status] || at.status === 'waiting') return;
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
        work.busy[name] = true;
        perform(work, name).then(function () { delete work.busy[name]; if (work.lost || work.stop.signal.aborted) return; move(work); }).catch(function (error) { work.fail(error); });
      });
    }
    var states = Object.keys(steps).map(function (name) { return run.steps[name].status; });
    var is = function (state) { return states.indexOf(state) >= 0; };
    var idle = !Object.keys(work.busy).length;
    run.status = !idle ? 'running' : is('waiting') ? 'waiting' : is('unknown') ? 'unknown' : Object.keys(steps).some(function (name) { var s = run.steps[name].status; return s === 'blocked' || (s === 'failed' && !steps[name].optional); }) ? 'failed' : 'done';
    if (idle) run.result = results(run);
    write(work).then(function () { if (idle && !Object.keys(work.busy).length) work.settle(); }).catch(function (error) { work.fail(error); });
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
    list: function () { return store.list(); },
    watch: function (fn) { watchers.push(fn); return function () { watchers = watchers.filter(function (one) { return one !== fn; }); }; },
    /** Starts a run and gives it back when it is over or waits for someone. The same id and input join the run there is. */
    start: async function (flow, input, more) {
      if (!flows[flow]) throw new Error('There is no flow called "' + flow + '"');
      var id = (more && more.id) || flow + '-' + Math.random().toString(36).slice(2) + now().toString(36), asked = flowText(input);
      var run = { id: id, flow: flow, input: JSON.parse(asked), asked: asked, status: 'running', steps: {}, version: 0, started: now() };
      var work = await claim(run);
      if (!work || work.run !== run) {
        var there = work ? work.run : await store.load(id);
        if (there.flow !== flow || there.asked !== asked) throw Object.assign(new Error('The run "' + id + '" was already started with other input'), { code: 'FLOW_ID_TAKEN' });
        return live[id] ? finish(live[id]) : there;
      }
      return finish(work);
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
          var at = target.steps[name], again = function (one) { one.status = 'pending'; one.tries = 0; delete one.error; delete one.next; };
          (at.items || []).forEach(function (part) { if (part.status === 'failed' || part.status === 'pending' || part.status === 'cancelled' || (part.status === 'unknown' && unknown)) again(part); });
          if (at.status === 'failed' || at.status === 'blocked' || at.status === 'cancelled' || (at.status === 'unknown' && (unknown || at.items))) again(at);
        });
        target.status = 'running';
      });
      return work ? finish(work) : store.load(id);
    },
    /** Stops a run. What is under way is told to stop, and a result that still arrives is not taken. */
    cancel: async function (id) {
      var work = live[id];
      var end = function (run) { run.status = 'cancelled'; Object.keys(run.steps).forEach(function (name) { if (!OVER[run.steps[name].status]) { run.steps[name].status = run.steps[name].status === 'running' && defined(run)[name].once ? 'unknown' : 'cancelled'; delete run.steps[name].token; } }); };
      if (work) { end(work.run); work.stop.abort(); await write(work); if (!work.lost) return true; }
      for (;;) {
        var run = await store.load(id);
        if (!run || run.status === 'done' || run.status === 'cancelled') return false;
        var version = run.version; end(run); run.version = version + 1;
        if (await store.save(run, version)) { tell(run); return true; }
      }
    },
    /** Carries on runs a restart cut off, and closes questions whose time has passed. Runs others are working on are left. */
    resume: async function () {
      var taken = [];
      var runs = await store.list();
      for (var i = 0; i < runs.length; i++) {
        var run = runs[i], late = Object.keys(run.steps).filter(function (name) { var at = run.steps[name]; return at.status === 'waiting' && at.expires && at.expires <= now(); });
        if (live[run.id] || !flows[run.flow] || !(run.status === 'running' ? run.owner === me || run.until <= now() : late.length)) continue;
        var work = await claim(run, function (target) { late.forEach(function (name) { target.steps[name].status = 'failed'; target.steps[name].error = 'No answer came in time'; delete target.steps[name].token; }); });
        if (work) taken.push(finish(work));
      }
      return Promise.all(taken);
    }
  };
  return api;
}
`;
export const FLOW_NAMES = ['createFlows', 'memoryFlowStore', 'browserFlowStore', 'sqlFlowStore'] as const;
