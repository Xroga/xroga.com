/**
 * xroga-product (experiments, switches, errors and surveys) for the apps built here. Xroga's own code; what it must be able to do was learned from PostHog,
 * whose code is not in it.
 */
const PRODUCT = String.raw`
/** A number from 0 to 1 that is always the same for the same text and evenly spread over different ones. */
function shareOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Which version a person sees, the same on every visit and device while id stays the same (an account id, or a random id kept in a
 * first-party cookie). test: { name, on: true, share: 1, versions: { control: 1, blue: 1 }, only: (person) => true, always: { id: 'blue' } }.
 * Gives { version, counted }: a person outside the test sees the first version and must not be counted. To grow a test change
 * share, never versions: another split would move people from one version to the other.
 */
function versionFor(test, id, person) {
  const names = Object.keys(test.versions), first = names[0], out = (why) => ({ version: first, counted: false, why });
  if (id === undefined || id === null || id === '') return out('no id');
  if (test.always && Object.prototype.hasOwnProperty.call(test.always, id)) return { version: test.always[id], counted: false, why: 'chosen by hand' };
  if (!test.on) return out('off');
  if (test.only && !test.only(person || {})) return out('not in the audience');
  // Two separate draws, so that growing the share keeps everyone who is in it on the version they have.
  if (shareOf(test.name + '|in|' + id) >= (test.share === undefined ? 1 : test.share)) return out('outside the share');
  const whole = names.reduce((sum, name) => sum + test.versions[name], 0);
  let at = shareOf(test.name + '|version|' + id) * whole;
  for (const name of names) { at -= test.versions[name]; if (at < 0) return { version: name, counted: true }; }
  return { version: names[names.length - 1], counted: true };
}
/** A plain switch for a feature: on for a share of people, always the same ones. */
function isOn(flag, id, person) { return versionFor(Object.assign({ versions: { off: 0, on: 1 } }, flag), id, person).counted || !!(flag.always && flag.always[id] === 'on'); }

/**
 * What a test's events say, counted fairly. events: { person, at, name, version, value }. An event named seen (or options.seen) with a version
 * shows that the person met the test. Only what a person did after that counts; someone who saw two versions is left out, and so is anyone in options.skip
 * (your own team). options: { goal, seen, within: milliseconds after the first sight, value: true to add up values, skip: [ids], versions }.
 */
function countTest(events, options) {
  const o = options, seen = new Map(), mixed = new Set(), skip = new Set(o.skip || []), time = (v) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v)), sorted = events.map((e) => Object.assign({}, e, { at: time(e.at) })).filter((e) => !skip.has(e.person) && !isNaN(e.at)).sort((a, b) => a.at - b.at);
  sorted.forEach((e) => { if (e.name !== (o.seen || 'seen') || e.version === undefined) return; const was = seen.get(e.person); if (!was) seen.set(e.person, { version: e.version, at: e.at, value: 0, hit: 0 }); else if (was.version !== e.version) mixed.add(e.person); });
  sorted.forEach((e) => { const p = seen.get(e.person); if (!p || e.name !== o.goal || e.at < p.at || (o.within && e.at > p.at + o.within)) return; p.hit = 1; p.value += o.value ? Number(e.value) || 0 : 1; });
  const rows = new Map((o.versions || []).map((name) => [name, { name, people: 0, hits: 0, sum: 0, squares: 0 }]));
  seen.forEach((p, person) => { if (mixed.has(person)) return; if (!rows.has(p.version)) rows.set(p.version, { name: p.version, people: 0, hits: 0, sum: 0, squares: 0 }); const row = rows.get(p.version); row.people++; row.hits += p.hit; row.sum += p.value; row.squares += p.value * p.value; });
  return { versions: Array.from(rows.values()), leftOut: { sawTwoVersions: mixed.size } };
}

/** The share of a bell curve below z. */
function below(z) { const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.5 * x), y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return z >= 0 ? 1 - y / 2 : y / 2; }
/** The chance of a difference this large or larger when nothing is wrong (chi-square, k free counts). */
function chanceOf(x, k) {
  const a = k / 2, half = x / 2;
  if (x <= 0) return 1;
  const g = (v) => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = v, s = 1.000000000190015; const t = v + 5.5 - (v + 0.5) * Math.log(v + 5.5); c.forEach((n) => { s += n / ++y; }); return -t + Math.log((2.5066282746310005 * s) / v); };
  if (half < a + 1) { let sum = 1 / a, part = sum; for (let n = 1; n < 500 && part > sum * 1e-12; n++) { part *= half / (a + n); sum += part; } return Math.max(0, 1 - sum * Math.exp(-half + a * Math.log(half) - g(a))); }
  let b = half + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b || 1e-300); c = b + an / c || 1e-300; const step = d * c; h *= step; if (Math.abs(step - 1) < 1e-12) break; }
  return h * Math.exp(-half + a * Math.log(half) - g(a));
}

/** Whether people were really split as planned. When not, something is broken (a redirect, a cache, a bot filter) and the test says nothing. */
function splitIsRight(versions, planned) {
  const all = versions.reduce((sum, v) => sum + v.people, 0), whole = versions.reduce((sum, v) => sum + (planned ? planned[v.name] : 1), 0);
  if (!all || versions.length < 2) return { right: true, chance: 1 };
  const x = versions.reduce((sum, v) => { const want = (all * (planned ? planned[v.name] : 1)) / whole; return sum + (want ? (v.people - want) ** 2 / want : 0); }, 0), chance = chanceOf(x, versions.length - 1);
  return { right: chance >= 0.001, chance };
}

/**
 * Compares every version with the first. versions: from countTest, or { name, people, hits } for a share, or { name, people, sum, squares } for an
 * amount per person. options: { kind: 'share' | 'amount', planned: { control: 1, blue: 1 }, least: people each version needs, sure: 0.95 }.
 * Gives for each: rate, change (0.12 is 12 % more), low and high (between which the true change lies with 95 % chance), better (the chance that it beats the
 * first) and a plain verdict. Nothing is called a winner before enough people were counted or when the split is wrong.
 * Without anytime the result may be read once, at the end that was planned. With anytime: true it may be looked at every day and stopped as soon as it is
 * clear: the range is wider, so that looking often makes no false winner. expect: how many people you think the whole test will have.
 */
function compareVersions(versions, options) {
  const o = options || {}, amount = o.kind === 'amount', least = o.least || 100, sure = o.sure || 0.95, split = splitIsRight(versions, o.planned), risk = 1 - sure;
  // A range that is right at every moment at once (a confidence sequence), narrowest near the size that was expected.
  const wide = (n) => { if (!o.anytime) return 1.96; const w = -2 * Math.log(risk), r = (w + Math.log(w + 1)) / Math.max(1, o.expect || least * 4), k = n * r + 1; return Math.sqrt(((2 * k) / (n * r)) * Math.log(Math.sqrt(k) / risk)); };
  const about = (v) => { const n = v.people || 0, mean = n ? (amount ? v.sum : v.hits) / n : 0, spread = n > 1 ? (amount ? Math.max(0, (v.squares - n * mean * mean) / (n - 1)) : mean * (1 - mean)) : 0; return { n, mean, error: n ? spread / n : 0 }; };
  const base = about(versions[0]), compared = versions.slice(1).map((v) => {
    const it = about(v), out = { name: v.name, people: it.n, rate: it.mean };
    const few = Math.min(it.n, base.n) < least || (!amount && Math.min(v.hits, versions[0].hits) < 5);
    if (!base.mean || !(it.error + base.error)) return Object.assign(out, { change: null, low: null, high: null, better: null, verdict: 'too early', why: base.mean ? 'Everyone did the same so far.' : 'Nobody in the first version reached the goal yet.' });
    // The change as a share of the first version, with the doubt of both numbers in it.
    const change = (it.mean - base.mean) / base.mean, error = Math.sqrt(it.error / base.mean ** 2 + (base.error * it.mean ** 2) / base.mean ** 4), better = below(change / error), reach = wide(it.n + base.n) * error, clear = o.anytime ? (change - reach > 0 ? 1 : change + reach < 0 ? -1 : 0) : better >= sure ? 1 : better <= risk ? -1 : 0;
    const verdict = !split.right ? 'split is wrong' : few ? 'too early' : clear > 0 ? 'better' : clear < 0 ? 'worse' : 'no clear difference';
    return Object.assign(out, { change, low: change - reach, high: change + reach, better, verdict });
  });
  return { first: { name: versions[0].name, people: base.n, rate: base.mean }, compared, split, ready: split.right && compared.every((v) => v.verdict !== 'too early') };
}

/** People each version needs to notice a change this small: peopleNeeded(0.04, 0.1) for a 4 % rate and a tenth more. Decide it before the start. */
function peopleNeeded(rate, change, versions) { const moved = rate * change; return Math.ceil(((16 * rate * (1 - rate)) / (moved * moved)) * Math.max(1, Math.sqrt((versions || 2) - 1))); }
/** Days until that many were counted, in whole weeks, because weekdays and weekends differ. */
function daysNeeded(people, perDay, versions) { return Math.max(7, Math.ceil((people * (versions || 2)) / Math.max(1, perDay) / 7) * 7); }

/** The number of the day, week (from Monday) or month in which something happened, in a time zone such as 'Asia/Karachi'. */
const zones = new Map();
function periodOf(at, by, zone) {
  let days;
  if (zone) { if (!zones.has(zone)) zones.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })); const [y, m, d] = zones.get(zone).format(at).split('-').map(Number); days = Date.UTC(y, m - 1, d) / 864e5; } else days = Math.floor(at / 864e5);
  if (by === 'month') { const d = new Date(days * 864e5); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  return by === 'day' ? days : Math.floor((days + 3) / 7);
}
const startOf = (n, by) => (by === 'month' ? new Date(Date.UTC(Math.floor(n / 12), n % 12, 1)) : new Date((by === 'day' ? n : n * 7 - 3) * 864e5)).toISOString().slice(0, 10);
const timeOf = (v) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v));
/**
 * Who is new, who stayed, who came back after a pause and who stopped, period by period. events: { person, at }. options: { by: 'day', 'week' or 'month', zone,
 * made: (person) => when the account began, now }. A person is new in the period the account began, or else the first one seen here, so give made when older events are missing.
 * Gives [{ start, new, stayed, back, active, stopped, open }]: stopped were active in the period before and not in this one; open marks the period that is not over yet.
 */
function comeAndGo(events, options) {
  const o = options || {}, by = o.by || 'week', people = new Map(), rows = new Map(), now = periodOf(timeOf(o.now === undefined ? Date.now() : o.now), by, o.zone);
  events.forEach((e) => { const at = timeOf(e.at); if (isNaN(at) || e.person === undefined || e.person === null) return; const n = periodOf(at, by, o.zone); if (n > now) return; if (!people.has(e.person)) people.set(e.person, new Set()); people.get(e.person).add(n); });
  const all = Array.from(people.values()).flatMap((set) => Array.from(set)), first = all.reduce((a, b) => Math.min(a, b), Infinity), last = all.length ? now : -Infinity;
  if (last - first > 5000) throw new Error('The dates lie too far apart for this step. Use a longer one.');
  for (let n = first; n <= last; n++) rows.set(n, { start: startOf(n, by), new: 0, stayed: 0, back: 0, active: 0, stopped: 0, open: n === now });
  people.forEach((set, person) => { const seen = Array.from(set).sort((a, b) => a - b), made = o.made ? timeOf(o.made(person)) : NaN, born = isNaN(made) ? seen[0] : periodOf(made, by, o.zone); seen.forEach((n) => { const row = rows.get(n); row.active++; if (n === born) row.new++; else if (set.has(n - 1)) row.stayed++; else row.back++; if (rows.has(n + 1) && !set.has(n + 1)) rows.get(n + 1).stopped++; }); });
  return Array.from(rows.values());
}
/**
 * The ways people take through a product. events: { person, at, name }. options: { from: the step to start at, to: the step to end at, steps: 6, pause: milliseconds without a step
 * after which a new visit begins (30 minutes), most: 20, same: (name) => a shorter name for pages that belong together }. The same step twice running counts once.
 * Gives { ways: [{ steps, people, times }], links: [{ step, from, to, times }] for a flow picture, visits, reached: visits that got to the end }.
 */
function waysThrough(events, options) {
  const o = options || {}, pause = o.pause || 18e5, most = o.steps || 6, people = new Map(), ways = new Map(), links = new Map();
  let visits = 0, reached = 0;
  events.forEach((e) => { const at = timeOf(e.at); if (isNaN(at) || e.person === undefined || e.person === null) return; if (!people.has(e.person)) people.set(e.person, []); people.get(e.person).push({ at, name: String(o.same ? o.same(e.name) : e.name) }); });
  const take = (person, names) => {
    const begin = o.from === undefined ? 0 : names.indexOf(o.from);
    if (begin < 0 || !names.length) return;
    visits++;
    let steps = names.slice(begin);
    const end = o.to === undefined ? -1 : steps.indexOf(o.to);
    if (o.to !== undefined) { if (end < 0) return; reached++; steps = steps.slice(0, end + 1); }
    // A long way keeps its end, which is what was asked for.
    if (steps.length > most) steps = o.to === undefined ? steps.slice(0, most) : steps.slice(0, most - 2).concat('\u2026', o.to);
    const key = JSON.stringify(steps);
    if (!ways.has(key)) ways.set(key, { steps, people: new Set(), times: 0 });
    ways.get(key).times++; ways.get(key).people.add(person);
    steps.slice(1).forEach((to, i) => { const link = JSON.stringify([i, steps[i], to]); links.set(link, (links.get(link) || 0) + 1); });
  };
  people.forEach((list, person) => { list.sort((a, b) => a.at - b.at); let visit = [], last = -Infinity; list.forEach((e) => { if (e.at - last > pause) { take(person, visit); visit = []; } last = e.at; if (visit[visit.length - 1] !== e.name) visit.push(e.name); }); take(person, visit); });
  return { ways: Array.from(ways.values(), (w) => ({ steps: w.steps, people: w.people.size, times: w.times })).sort((a, b) => b.people - a.people || b.times - a.times).slice(0, o.most || 20), links: Array.from(links, ([key, times]) => { const [step, from, to] = JSON.parse(key); return { step, from, to, times }; }).sort((a, b) => a.step - b.step || b.times - a.times), visits, reached: o.to === undefined ? null : reached };
}

/** What makes two errors the same: the kind, the text without its ids, numbers and addresses, and the first places in your own code. */
function errorKey(error) {
  const plain = (text) => String(text || '').replace(/https?:\/\/[^\s'")]+/g, '<address>').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '<id>').replace(/\b[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>').replace(/(["'\u201c])(?:(?!\1)[^\n]){1,200}?["'\u201d]/g, '<text>').replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi, '<id>').replace(/\d+(?:[.,:]\d+)*/g, '<n>').slice(0, 300);
  const own = String(error.stack || '').split('\n').filter((line) => /^\s*at |@/.test(line) && !/node_modules|node:|<anonymous>$/.test(line)).slice(0, 3).map((line) => { const who = /^\s*at (?:async )?([^\s(]+) \(/.exec(line) || /^\s*([^\s@]+)@/.exec(line), at = /([^\\/:()@\s]+?)(?:[-.][0-9a-f]{8,})?(\.[cm]?[jt]sx?)(?:\?[^:]*)?:\d+/.exec(line); return at ? (who ? who[1] : '') + '|' + at[1] + at[2] : ''; }).filter(Boolean);
  return [error.name || error.kind || 'Error', plain(error.message), ...own].join(' > ');
}
/** Many errors as few problems, the one that hits most people first. errors: { name, message, stack, at, person, release }. */
function groupErrors(errors) {
  const groups = new Map();
  errors.forEach((error) => {
    const key = errorKey(error), at = error.at instanceof Date ? error.at.getTime() : typeof error.at === 'number' ? error.at : Date.parse(error.at);
    if (!groups.has(key)) groups.set(key, { key, name: error.name || 'Error', message: error.message, times: 0, people: new Set(), first: Infinity, last: -Infinity, releases: new Set(), example: error });
    const g = groups.get(key);
    g.times++; if (error.person !== undefined) g.people.add(error.person); if (error.release) g.releases.add(error.release);
    if (at < g.first) g.first = at; if (at > g.last) { g.last = at; g.example = error; }
  });
  return Array.from(groups.values(), (g) => Object.assign(g, { people: g.people.size, releases: Array.from(g.releases) })).sort((a, b) => b.people - a.people || b.times - a.times);
}

/**
 * The result of a question answered with a number. kind: 'recommend' (0 to 10, gives -100 to 100), 'happy' (1 to 5, the share of 4 and 5) or
 * 'effort' (1 to 7, the average). margin says how far the true value may lie away; with few answers it is wide, so show it.
 */
function surveyScore(answers, kind, asked) {
  const range = kind === 'recommend' ? [0, 10] : kind === 'happy' ? [1, 5] : [1, 7], good = answers.map((v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v)).filter((v) => typeof v === 'number' && v >= range[0] && v <= range[1]), n = good.length;
  const each = good.map((v) => (kind === 'recommend' ? (v >= 9 ? 100 : v <= 6 ? -100 : 0) : kind === 'happy' ? (v >= 4 ? 100 : 0) : v)), score = n ? each.reduce((a, b) => a + b, 0) / n : null, spread = n > 1 ? each.reduce((sum, v) => sum + (v - score) ** 2, 0) / (n - 1) : 0;
  const counts = {}; for (let v = range[0]; v <= range[1]; v++) counts[v] = 0; good.forEach((v) => { if (counts[v] !== undefined) counts[v]++; });
  return { score, margin: n > 1 ? 1.96 * Math.sqrt(spread / n) : null, answers: n, unusable: answers.length - n, counts, answered: asked ? n / asked : null };
}
`;

export const XROGA_PRODUCT = { body: PRODUCT, names: ['shareOf', 'versionFor', 'isOn', 'countTest', 'splitIsRight', 'compareVersions', 'peopleNeeded', 'daysNeeded', 'comeAndGo', 'waysThrough', 'errorKey', 'groupErrors', 'surveyScore'], global: 'xrogaProduct' } as const;
