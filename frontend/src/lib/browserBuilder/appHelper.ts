/**
 * xroga-app, written into a build that imports it: a screen for a function, made from what the function takes, with its
 * result shown. From Windmill, where a script becomes an app. The code is Xroga's.
 */
export const APP = String.raw`
/**
 * appFor(element, { title: 'Loan', fields: { amount: { type: 'number', min: 1 }, months: 12, paid: false,
 *   kind: ['fixed', 'variable'], note: { type: 'long', optional: true }, file: { type: 'file' } },
 *   run: async (values, { signal }) => [{ month: 1, pay: 10 }] });
 * A field is a default value (text, number, true/false, a list of choices) or { type, label, value, min, max, optional }.
 * A list of rows becomes a table with CSV download, a Blob a download, anything else text.
 */
function appField(name, spec) {
  if (Array.isArray(spec)) return { name: name, type: 'choice', choices: spec, value: spec[0] };
  if (spec === null || typeof spec !== 'object') return { name: name, type: typeof spec === 'number' ? 'number' : typeof spec === 'boolean' ? 'yes' : 'text', value: spec };
  return Object.assign({ name: name, type: spec.choices ? 'choice' : 'text' }, spec);
}
/** The typed values, or the sentence that says what is wrong. */
function appValues(fields, raw) {
  var values = {};
  for (var f of fields) {
    var v = raw[f.name], label = f.label || f.name;
    if (f.type === 'yes') { values[f.name] = !!v; continue; }
    if (v === undefined || v === null || v === '') { if (!f.optional) return { problem: label + ' is needed.' }; values[f.name] = null; continue; }
    if (f.type === 'number') {
      v = Number(v);
      if (!isFinite(v)) return { problem: label + ' must be a number.' };
      if (f.min !== undefined && v < f.min) return { problem: label + ' must be at least ' + f.min + '.' };
      if (f.max !== undefined && v > f.max) return { problem: label + ' must be at most ' + f.max + '.' };
    }
    values[f.name] = v;
  }
  return { values: values };
}
function appCsv(rows) {
  var names = Array.from(rows.reduce(function (set, r) { Object.keys(r).forEach(function (k) { set.add(k); }); return set; }, new Set()));
  var cell = function (v) { var s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [names.map(cell).join(',')].concat(rows.map(function (r) { return names.map(function (n) { return cell(r[n]); }).join(','); })).join('\r\n');
}
function appFor(element, o) {
  var make = function (tag, parent, text) { var e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  var fields = Object.keys(o.fields || {}).map(function (name) { return appField(name, o.fields[name]); }), inputs = {};
  var form = make('form', element); form.style.cssText = 'display:grid;gap:12px;max-width:640px;font:15px system-ui,sans-serif';
  if (o.title) make('h2', form, o.title);
  fields.forEach(function (f) {
    var label = make('label', form); label.style.cssText = 'display:grid;gap:4px';
    make('span', label, f.label || f.name);
    var input = make(f.type === 'choice' ? 'select' : f.type === 'long' ? 'textarea' : 'input', label);
    input.name = f.name; input.style.cssText = 'font:inherit;padding:8px';
    if (f.type === 'choice') (f.choices || []).forEach(function (c) { make('option', input, c).value = c; });
    else if (f.type !== 'long') input.type = { number: 'number', yes: 'checkbox', file: 'file', date: 'date', password: 'password' }[f.type] || 'text';
    if (f.type === 'number') input.step = 'any';
    if (f.type === 'yes') { input.checked = !!f.value; input.style.justifySelf = 'start'; } else if (f.type !== 'file' && f.value !== undefined) input.value = f.value;
    inputs[f.name] = input;
  });
  var go = make('button', form, o.action || 'Run'); go.type = 'submit'; go.style.cssText = 'font:inherit;padding:10px;cursor:pointer';
  var stop = make('button', form, 'Stop'); stop.type = 'button'; stop.hidden = true; stop.style.cssText = go.style.cssText;
  var said = make('p', form); said.setAttribute('role', 'status');
  var out = make('div', form), running = null;
  var download = function (blob, name) { var a = make('a', out, 'Download ' + name); a.href = URL.createObjectURL(blob); a.download = name; };
  var show = function (result) {
    out.textContent = '';
    if (result instanceof Blob) return download(result, o.fileName || 'result');
    if (Array.isArray(result) && result.length && result.every(function (r) { return r && typeof r === 'object' && !Array.isArray(r); })) {
      var box = make('div', out); box.style.overflowX = 'auto';
      var table = make('table', box), names = Object.keys(result[0]), head = make('tr', table);
      table.style.borderCollapse = 'collapse';
      names.forEach(function (n) { make('th', head, n).style.cssText = 'text-align:left;padding:4px 10px'; });
      result.slice(0, 500).forEach(function (r) { var tr = make('tr', table); names.forEach(function (n) { make('td', tr, typeof r[n] === 'object' ? JSON.stringify(r[n]) : String(r[n])).style.cssText = 'padding:4px 10px;border-top:1px solid #8884'; }); });
      if (result.length > 500) make('p', out, 'The first 500 of ' + result.length + ' rows are shown. The download has all of them.');
      return download(new Blob([appCsv(result)], { type: 'text/csv' }), 'result.csv');
    }
    make('pre', out, typeof result === 'string' ? result : JSON.stringify(result, null, 2)).style.whiteSpace = 'pre-wrap';
  };
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (running) return;
    var raw = {};
    fields.forEach(function (f) { var i = inputs[f.name]; raw[f.name] = f.type === 'yes' ? i.checked : f.type === 'file' ? i.files[0] : i.value; });
    var checked = appValues(fields, raw);
    if (checked.problem) { said.textContent = checked.problem; return; }
    running = new AbortController(); go.disabled = true; stop.hidden = false; said.textContent = 'Working…'; out.textContent = '';
    try { var result = await o.run(checked.values, { signal: running.signal }); if (!running.signal.aborted) { said.textContent = ''; show(result); } }
    catch (error) { said.textContent = running.signal.aborted ? 'Stopped.' : String((error && error.message) || error); }
    if (running.signal.aborted) said.textContent = 'Stopped.';
    running = null; go.disabled = false; stop.hidden = true;
  });
  stop.addEventListener('click', function () { if (running) running.abort(); });
  return { form: form, show: show };
}
`;
export const APP_NAMES = ['appFor', 'appValues', 'appCsv', 'appField'] as const;
