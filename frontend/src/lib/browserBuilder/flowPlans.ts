/**
 * The other half of xroga-flow: starting flows by the clock, and running a flow a user drew. Schedules follow what
 * Temporal, n8n and Airflow settle on (a start is named after its planned time, a missed one is not lost, two never
 * overlap unless asked, a clock change neither skips nor doubles). Drawings follow Flowise, Activepieces, n8n, Windmill
 * and FLUJO (a drawing is checked whole before it runs, and a value keeps its type). The code is Xroga's.
 */
export const FLOW_PLANS = String.raw`
/**
 * const plans = createSchedules(flows, store, { digest: { flow: 'mails', cron: '30 7 * * mon-fri', zone: 'Asia/Karachi',
 *   input: ({ at }) => ({ day: at }), overlap: 'skip', missed: 'last', pauseAfter: 5 }, watch: { flow: 'check', every: 60000 } });
 * plans.run() on a server that stays up, or await (await plans.tick()).over from a cron call of the host. Any number of
 * servers may do it: a start is named after its planned time, so each happens once. overlap: 'skip' leaves out a start
 * while the last run is still going, 'queue' starts one when it ends, 'all' starts every one. missed: what to do about
 * times that passed while nothing ran: 'last' of them, 'all', or 'none'. pauseAfter failed runs in a row it waits for plans.go(name).
 * Something new elsewhere, where no webhook tells it: { orders: { flow: 'order', every: 60000, look: async ({ since, signal }) =>
 *   ({ items: [{ id: 'A7', total: 5 }], since: 'what to ask from next time' }) } } starts one run per item, with the item as its input.
 * An item is known by its id, so it is never done twice; for changes too, make the id of both: row.id + ':' + row.changed. What is there at
 * the first look is only noted (first: 'all' takes it too). After a failed look nothing is lost: the next one asks from the same place.
 * within: 3600000, late: 'warn' starts the flow warn once, with { name, run, due }, when a run is not over in that time, or when a look
 * has found nothing new for that long.
 * plans.times(name, from, to) lists the planned times of a past period, and plans.past(name, from, to, { together: 3, failed: true }) runs those
 * that have no run yet, the oldest first, and with failed: true what failed as well. Asked again after a restart it goes on.
 */
var CRON_NAMES = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' };
function readCron(text) {
  var parts = (CRON_NAMES[String(text).trim()] || String(text)).trim().toLowerCase().split(/\s+/);
  if (parts.length !== 5) throw new Error('"' + text + '" is not a time plan: it needs five parts, minute hour day month weekday');
  var months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), days = 'sun mon tue wed thu fri sat'.split(' ');
  var one = function (part, low, high, names, base) {
    var set = {};
    part.split(',').forEach(function (piece) {
      var m = /^(\*|[a-z]{3}|\d+)(?:-([a-z]{3}|\d+))?(?:\/(\d+))?$/.exec(piece);
      var number = function (word) { var at = names ? names.indexOf(word) : -1; return at >= 0 ? at + base : /^\d+$/.test(word) ? Number(word) : NaN; };
      var from = m ? (m[1] === '*' ? low : number(m[1])) : NaN, to = m ? (m[1] === '*' ? high : m[2] !== undefined ? number(m[2]) : m[3] ? high : from) : NaN, step = m && m[3] ? Number(m[3]) : 1;
      if (!(from >= low && to <= high && from <= to && step > 0) || (m[1] === '*' && m[2])) throw new Error('"' + piece + '" in the time plan "' + text + '" is not possible');
      for (var i = from; i <= to; i += step) set[i] = 1;
    });
    return set;
  };
  var week = one(parts[4], 0, 7, days, 0);
  if (week[7]) week[0] = 1;
  return { minute: one(parts[0], 0, 59), hour: one(parts[1], 0, 23), day: one(parts[2], 1, 31), month: one(parts[3], 1, 12, months, 1), week: week, anyDay: parts[2][0] === '*', anyWeek: parts[4][0] === '*', everyHour: parts[1][0] === '*' };
}

/** The first time after a moment (in ms) that a time plan names, on the clock of a place. null when there is none. */
function nextTime(cron, after, zone) {
  var plan = typeof cron === 'string' ? readCron(cron) : cron, MIN = 60000, HOUR = 3600000;
  var clock = new Intl.DateTimeFormat('en-US', { timeZone: zone || 'UTC', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  // What the clock on the wall shows, as if it were UTC.
  var wall = function (t) { var p = {}; clock.formatToParts(t).forEach(function (one) { p[one.type] = Number(one.value); }); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); };
  var dayFits = function (w) {
    var d = new Date(w), day = !!plan.day[d.getUTCDate()], week = !!plan.week[d.getUTCDay()];
    return !!plan.month[d.getUTCMonth() + 1] && (plan.anyDay || plan.anyWeek ? (plan.anyDay || day) && (plan.anyWeek || week) : day || week);
  };
  var fits = function (w) { var d = new Date(w); return !!plan.minute[d.getUTCMinutes()] && !!plan.hour[d.getUTCHours()] && dayFits(w); };
  var t = Math.floor(after / MIN) * MIN + MIN, last = wall(t - MIN) - (t - MIN), end = after + 9 * 366 * 24 * HOUR;
  while (t < end) {
    var w = wall(t), ahead = w - t, d = new Date(w);
    if (ahead > last && !plan.everyHour) {
      // The clock jumped forward. A time it jumped over is kept at the first moment after it.
      for (var gone = w - (ahead - last); gone < w; gone += MIN) if (fits(gone)) return t;
    }
    last = ahead;
    if (fits(w)) {
      // The clock went back, and this hour is here a second time: a fixed time has had its turn.
      var before = wall(t - 3 * HOUR) - (t - 3 * HOUR), again = before > ahead && wall(t - (before - ahead)) === w;
      if (plan.everyHour || !again) return t;
    }
    var h = d.getUTCHours(), m = d.getUTCMinutes();
    if (!dayFits(w) && h < 21) t += (21 - h) * HOUR - m * MIN;
    else if (!plan.hour[h] || !dayFits(w)) t += HOUR - m * MIN;
    else t += MIN;
  }
  return null;
}

function createSchedules(flows, store, plans, options) {
  var now = (options && options.now) || Date.now, names = Object.keys(plans), reads = {}, LATE = 300000;
  names.forEach(function (name) {
    var plan = plans[name];
    if (plan.cron) { reads[name] = readCron(plan.cron); if (nextTime(reads[name], now(), plan.zone) === null) throw new Error('The time plan "' + plan.cron + '" never comes'); }
    else if (!(plan.every >= 1000)) throw new Error('The schedule "' + name + '" needs cron, or every in ms');
    if (!!plan.within !== !!plan.late) throw new Error('The schedule "' + name + '" needs both within, in ms, and late, the flow that warns');
  });
  var after = function (name, t) { var plan = plans[name]; return plan.cron ? nextTime(reads[name], t, plan.zone) : (Math.floor(t / plan.every) + 1) * plan.every; };
  var going = function (run) { return !!run && (run.status === 'running' || run.status === 'waiting' || run.status === 'undoing'); };
  var load = async function (name) { return (await store.load('schedule:' + name)) || { id: 'schedule:' + name, status: 'schedule', steps: {}, version: 0, last: now(), skipped: 0, bad: 0 }; };
  var save = function (at) { var version = at.version; at.version = version + 1; return store.save(at, version); };
  /** A warning is a run named after what is late, so however many servers see it, it is given once. */
  var warn = async function (name, run, due, waits) { waits.push(await begin(name + '!' + run, { flow: plans[name].late, input: { name: name, run: run, due: new Date(due).toISOString() } }, due)); };
  /** Looks for new items. The place to ask from next moves on only when a run was started for every one of them. */
  var watch = async function (name, started, waits) {
    var plan = plans[name], at = await load(name);
    if (at.paused || (at.version && at.last + (at.bad ? Math.min(3600000, plan.every * Math.pow(2, Math.min(at.bad, 10))) : plan.every) > now())) return;
    var stop = new AbortController(), timer;
    try {
      var found = await Promise.race([Promise.resolve(plan.look({ since: at.since, signal: stop.signal })), new Promise(function (_, fail) { timer = setTimeout(function () { fail(new Error('It gave no answer in time')); stop.abort(); }, plan.patience || 30000); })]);
      var items = Array.isArray(found) ? found : found && found.items;
      if (!Array.isArray(items) || items.some(function (item) { return !item || item.id === undefined || item.id === null || item.id === ''; })) throw new Error('look must give items that each have an id');
      var seen = at.seen || [], known = {}, first = !at.seen, fresh = [];
      seen.forEach(function (id) { known[id] = 1; });
      items.forEach(function (item) { var id = String(item.id); if (known[id]) return; known[id] = 1; fresh.push(item); });
      if (!first || plan.first === 'all') for (var i = 0; i < fresh.length; i++) {
        var id = name + '@' + fresh[i].id;
        waits.push(await begin(id, { flow: plan.flow, input: plan.input ? function () { return plan.input({ item: fresh[i], at: new Date(now()).toISOString() }); } : fresh[i] }, now()));
        started.push(id);
      }
      // What this look showed is always remembered, and of what is no longer shown the latest 5000: a feed may show it again.
      var shown = {}, ids = items.map(function (item) { return String(item.id); }).filter(function (one) { if (shown[one]) return false; shown[one] = 1; return true; });
      at.seen = seen.filter(function (one) { return !shown[one]; }).slice(-5000).concat(ids);
      if (!Array.isArray(found) && found.since !== undefined) at.since = found.since;
      if (first || fresh.length) at.heard = now();
      at.bad = 0; delete at.error;
    } catch (error) { at.bad++; at.error = String((error && error.message) || error); if (plan.pauseAfter && at.bad >= plan.pauseAfter) at.paused = at.bad + ' looks in a row failed: ' + at.error; }
    finally { clearTimeout(timer); }
    at.last = now();
    if (plan.within && at.heard && now() - at.heard > plan.within) await warn(name, 'nothing since ' + new Date(at.heard).toISOString(), at.heard + plan.within, waits);
    await save(at);
  };
  var tick = async function () {
    var started = [], waits = [];
    // Looks go on side by side with the clock: a slow service must not hold up a planned start.
    var looks = Promise.all(names.filter(function (name) { return plans[name].look; }).map(function (name) { return watch(name, started, waits); }));
    looks.catch(function () { /* heard below */ });
    for (var i = 0; i < names.length; i++) {
      if (plans[names[i]].look) continue;
      var name = names[i], plan = plans[name], at = await load(name), before = JSON.stringify(at);
      if (plan.within && at.open) for (var k = at.open.slice(), n = 0; n < k.length; n++) {
        var still = going(await store.load(k[n].run));
        if (still && k[n].due > now()) continue;
        if (still) await warn(name, k[n].run, k[n].due, waits);
        at.open.splice(at.open.indexOf(k[n]), 1);
      }
      var past = at.run ? await store.load(at.run) : null;
      if (past && !going(past) && at.counted !== at.run) { at.counted = at.run; at.bad = past.status === 'done' ? 0 : at.bad + 1; if (plan.pauseAfter && at.bad >= plan.pauseAfter) at.paused = at.bad + ' runs in a row did not finish'; }
      if (!at.paused) {
        var due = [], t = after(name, at.last), missed = plan.missed || 'last';
        while (t !== null && t <= now()) { due.push(t); if (missed !== 'all' && due.length > 1) due.shift(); if (due.length >= 500) break; t = after(name, t); }
        if (due.length) at.last = due[due.length - 1];
        if (missed === 'none') due = due.filter(function (one) { return now() - one <= LATE; });
        if (at.queued) { due.unshift(at.queued); delete at.queued; }
        for (var j = 0; j < due.length; j++) {
          if ((plan.overlap || (missed === 'all' ? 'all' : 'skip')) !== 'all' && going(at.run ? await store.load(at.run) : null)) { if (plan.overlap === 'queue') at.queued = due[due.length - 1]; else at.skipped += due.length - j; break; }
          var id = name + '@' + new Date(due[j]).toISOString();
          // Started first and noted after: the name makes a second start of the same time join the first.
          waits.push(await begin(id, plan, due[j]));
          at.run = id; started.push(id);
          if (plan.within) (at.open = at.open || []).push({ run: id, due: due[j] + plan.within });
        }
      }
      if (!at.version || JSON.stringify(at) !== before) await save(at);
    }
    await looks;
    return { started: started, over: Promise.all(waits.map(function (one) { return one.over; })) };
  };
  var begin = async function (id, plan, at) {
    // A run that is there already keeps the input it was started with.
    var there = await store.load(id);
    if (!there) { var input = typeof plan.input === 'function' ? await plan.input({ at: new Date(at).toISOString() }) : plan.input; await flows.start(plan.flow, input, { id: id, wait: false }).catch(function (error) { if (error.code !== 'FLOW_ID_TAKEN') throw error; }); }
    return { over: flows.join(id) };
  };
  var times = function (name, from, to) {
    var plan = plans[name], start = new Date(from).getTime(), end = Math.min(new Date(to).getTime(), now()), found = [];
    if (!plan || plan.look) throw new Error('"' + name + '" is not a schedule with planned times');
    if (!(start <= new Date(to).getTime())) throw new Error('The period must have a start and a later end');
    for (var t = after(name, start - 1); t !== null && t <= end; t = after(name, t)) { found.push(new Date(t).toISOString()); if (found.length > 10000) throw new Error('That period has more than 10000 planned times: take a shorter one'); }
    return found;
  };
  return {
    tick: tick,
    times: times,
    past: async function (name, from, to, more) {
      var all = times(name, from, to), next = 0, m = more || {}, plan = plans[name], out = [];
      var one = async function () {
        while (next < all.length && !(m.signal && m.signal.aborted)) {
          var i = next++, id = name + '@' + all[i], there = await store.load(id), run;
          if (!there) run = await (await begin(id, plan, Date.parse(all[i]))).over;
          else if (m.failed && there.status === 'failed') run = await flows.retry(id);
          else run = await flows.join(id);
          out[i] = { at: all[i], id: id, status: run ? run.status : 'gone', ran: !there || (!!m.failed && there.status === 'failed') };
        }
      };
      await Promise.all(Array.from({ length: Math.min(m.together || 3, all.length) }, one));
      return out.filter(Boolean);
    },
    /** Looks at the clock again and again. Gives back what stops it. */
    run: function (everyMs) {
      var busy = false, look = function () { if (busy) return; busy = true; tick().catch(function (error) { console.error('A schedule could not be started: ' + error.message); }).finally(function () { busy = false; }); };
      look();
      var beat = setInterval(look, everyMs || 15000);
      return function () { clearInterval(beat); };
    },
    list: async function () { var all = []; for (var i = 0; i < names.length; i++) { var at = await load(names[i]); all.push({ name: names[i], next: at.paused ? null : after(names[i], now()), run: at.run, skipped: at.skipped, paused: at.paused || false, error: at.error }); } return all; },
    /** Starts a paused one again, from now on. */
    go: async function (name) { for (;;) { var at = await load(name); delete at.paused; at.bad = 0; at.last = now(); at.counted = at.run; if (await save(at)) return; } },
    pause: async function (name, why) { for (;;) { var at = await load(name); at.paused = why || 'paused'; if (await save(at)) return; } }
  };
}

/** Puts results into a text or a whole object. A value that is only {{price.total}} keeps its type; what is not there is an error, never an empty text. */
function fillIn(value, scope) {
  if (Array.isArray(value)) return value.map(function (one) { return fillIn(one, scope); });
  if (value && typeof value === 'object') return Object.keys(value).reduce(function (out, key) { out[key] = fillIn(value[key], scope); return out; }, {});
  if (typeof value !== 'string') return value;
  var read = function (path) {
    return flowPath(path).reduce(function (held, key) {
      if (held === null || held === undefined || !Object.prototype.hasOwnProperty.call(Object(held), key)) throw Object.assign(new Error('{{' + path + '}} is not there: nothing is called "' + key + '"'), { retry: false });
      return held[key];
    }, scope);
  };
  var whole = /^\s*\{\{([^{}]+)\}\}\s*$/.exec(value);
  if (whole) return read(whole[1].trim());
  return value.replace(/\{\{([^{}]+)\}\}/g, function (all, path) { var got = read(path.trim()); return got !== null && typeof got === 'object' ? JSON.stringify(got) : String(got); });
}
function flowPath(path) { return (path.match(/[^.[\]]+/g) || []).map(function (part) { return part.trim().replace(/^(['"])(.*)\1$/, '$2'); }); }
function flowNames(value) { var found = []; JSON.stringify(value === undefined ? null : value, function (key, one) { if (typeof one === 'string') one.replace(/\{\{([^{}]+)\}\}/g, function (all, path) { found.push(flowPath(path)[0]); return all; }); return one; }); return found; }

/**
 * A flow drawn on a canvas, as React Flow keeps it: { nodes: [{ id, type, data: { with, each } }], edges: [{ source, target, sourceHandle }] }.
 * kinds says what each type does: { mail: { needs: ['to'], once: true, run: async ({ with: w, key }) => send(w.to, w.text, key) },
 *   choose: { choice: true, run: async ({ with: w }) => w.total > 100 ? 'big' : 'small' }, ask: { wait: ({ with: w }) => ({ question: w.text }) } }.
 * Fields hold {{input.name}}, {{nodeId.field}} and, with data.each, {{item.field}}. A choice gives the sourceHandle to follow.
 * const wrong = checkDrawing(drawing, kinds) gives [{ node, message }] to show on the canvas; [] means it can run:
 * flows.add('welcome@4', flowFromDrawing(drawing, kinds)). Nothing in a drawing is ever run as code.
 */
function checkDrawing(drawing, kinds) {
  var wrong = [], nodes = {}, before = {}, own = Object.prototype.hasOwnProperty;
  var say = function (node, message) { wrong.push({ node: node, message: message }); };
  if (!drawing.nodes.length) say(null, 'The drawing is empty');
  drawing.nodes.forEach(function (node) {
    if (!/^[\w-]+$/.test(node.id) || node.id in {} || node.id === 'input' || node.id === 'item') say(node.id, 'This step needs another id: letters, digits, _ and - only');
    if (own.call(nodes, node.id)) say(node.id, 'Two steps have the id "' + node.id + '"');
    nodes[node.id] = node; before[node.id] = [];
    var kind = own.call(kinds, node.type) ? kinds[node.type] : null, data = node.data || {};
    if (!kind) { say(node.id, 'There is no step of the type "' + node.type + '"'); return; }
    (kind.needs || []).forEach(function (field) { var held = data.with && data.with[field]; if (held === undefined || held === null || held === '') say(node.id, '"' + field + '" is empty'); });
  });
  (drawing.edges || []).forEach(function (edge) {
    if (!own.call(nodes, edge.source) || !own.call(nodes, edge.target)) { say(own.call(nodes, edge.source) ? edge.source : own.call(nodes, edge.target) ? edge.target : null, 'A line goes to a step that is not there'); return; }
    if (before[edge.target].indexOf(edge.source) < 0) before[edge.target].push(edge.source);
    if (own.call(kinds, nodes[edge.source].type) && kinds[nodes[edge.source].type].choice && !edge.sourceHandle) say(edge.source, 'A line from a choice does not say which answer it is for');
  });
  // A step left lying beside the drawing would run too, and really send or pay.
  if ((drawing.edges || []).length) Object.keys(nodes).forEach(function (id) {
    if (!drawing.edges.some(function (edge) { return edge.source === id || edge.target === id; })) say(id, 'No line leads to or from this step');
  });
  var above = {}, visit = function (id, path) {
    if (path.indexOf(id) >= 0) { say(id, 'The lines go round in a circle: ' + path.slice(path.indexOf(id)).concat(id).join(' > ')); return {}; }
    if (above[id]) return above[id];
    var all = {};
    before[id].forEach(function (one) { all[one] = 1; Object.assign(all, visit(one, path.concat(id))); });
    return above[id] = all;
  };
  Object.keys(nodes).forEach(function (id) {
    var all = visit(id, []), data = nodes[id].data || {};
    flowNames([data.with, data.each]).forEach(function (name) {
      if (name === 'input' || (name === 'item' && data.each !== undefined) || all[name]) return;
      say(id, name === 'item' ? '{{item}} is used, but this step does not go over a list' : own.call(nodes, name) ? '"' + name + '" is used here, but no line leads from it to this step' : 'Nothing is called "' + name + '"');
    });
  });
  return wrong.filter(function (one, at) { return wrong.findIndex(function (other) { return other.node === one.node && other.message === one.message; }) === at; });
}

function flowFromDrawing(drawing, kinds) {
  var wrong = checkDrawing(drawing, kinds), steps = {}, plan = JSON.parse(JSON.stringify(drawing));
  if (wrong.length) throw Object.assign(new Error('This flow cannot run yet: ' + wrong.map(function (one) { return (one.node ? one.node + ': ' : '') + one.message; }).join('; ')), { problems: wrong });
  plan.nodes.forEach(function (node) {
    var kind = kinds[node.type], data = node.data || {}, edges = (plan.edges || []).filter(function (edge) { return edge.target === node.id; });
    var filled = function (context) { return Object.assign({}, context, { with: fillIn(data.with === undefined ? {} : data.with, Object.assign({}, context.out, { input: context.input, item: context.item })) }); };
    var step = steps[node.id] = { after: edges.map(function (edge) { return edge.source; }).filter(function (id, at, all) { return all.indexOf(id) === at; }), join: 'any' };
    ['once', 'tries', 'timeoutMs', 'limit', 'optional', 'pool', 'first', 'rounds', 'everyMs', 'by', 'flow'].forEach(function (name) { if (kind[name] !== undefined) step[name] = kind[name]; });
    // It runs when at least one line that leads to it was really taken.
    if (edges.length) step.when = function (context) { return edges.some(function (edge) { var from = plan.nodes.filter(function (one) { return one.id === edge.source; })[0]; return Object.prototype.hasOwnProperty.call(context.out, edge.source) && (!kinds[from.type].choice || String(context.out[edge.source]) === edge.sourceHandle); }); };
    ['run', 'wait', 'check', 'expect', 'until', 'undo'].forEach(function (name) { if (kind[name]) step[name] = function (context) { return kind[name](filled(context)); }; });
    if (kind.flow) step.with = function (context) { return filled(context).with; };
    if (data.each !== undefined) step.each = function (context) {
      var list = fillIn(data.each, Object.assign({}, context.out, { input: context.input }));
      if (!Array.isArray(list)) throw Object.assign(new Error('What it goes over is not a list'), { retry: false });
      return list;
    };
  });
  return { steps: steps };
}
`;
export const FLOW_PLAN_NAMES = ['createSchedules', 'nextTime', 'checkDrawing', 'flowFromDrawing', 'fillIn'] as const;
