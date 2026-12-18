// The same twelve tasks sent straight to the model, so Xroga's own time can be told apart from the model's.
// Usage: ZURELAY_API_KEY=... node scripts/xroga/bench-direct.mjs [trials] > results.json
const key = process.env.ZURELAY_API_KEY, trials = Number(process.argv[2] ?? 5), model = 'deepseek-v4.1-flash-1214';
if (!key) throw new Error('ZURELAY_API_KEY is not set');
const app = "const items = [];\nfunction add(name) { items.push({ name, done: false }); }\nfunction list() { return items.map(i => i.name); }\n";
export const TASKS = {
  A_simple: 'What is the difference between a process and a thread?',
  B_reasoning: 'A train leaves at 09:40 and covers 210 km at 90 km/h with one 12 minute stop. When does it arrive? Explain.',
  C_long: 'Explain how HTTPS protects a web page, in about 600 words.',
  D_document: 'Write a one page remote-work policy for a ten person company.',
  E_data: 'Turn this into a JSON array with keys name, city, age: Ali, Lahore, 31; Sara, Dubai, 27; John, Leeds, 45.',
  F_coding: 'Write a JavaScript function that groups an array of objects by a key, with a short example.',
  G_modify: `Add a remove(name) and a toggle(name) function to this file and return the whole file.\n${app}`,
  H_multifile: 'Write a small to-do web app as three files: index.html, styles.css and script.js. Save to localStorage.',
  I_tool: 'Look up the current weather in Lahore using the tool.',
  J_independent: 'Get the weather for Lahore, Dubai and London using the tool, all at once.',
  K_dependent: 'Find which city Ali lives in with find_city, then get its weather.',
  L_recovery: 'Get the weather for Lahor using the tool. If it fails, fix the spelling and try again.',
};
const tool = (name, field) => ({ type: 'function', function: { name, description: name.replace('_', ' '), parameters: { type: 'object', properties: { [field]: { type: 'string' } }, required: [field] } } });
const TOOLS = [tool('get_weather', 'city'), tool('find_city', 'person')];
const answerTool = (call) => {
  let a = {}; try { a = JSON.parse(call.function.arguments || '{}'); } catch { return 'error: arguments were not JSON'; }
  if (call.function.name === 'find_city') return 'Lahore';
  return a.city === 'Lahor' ? 'error: unknown city "Lahor"' : `${a.city}: 24 C, clear`;
};
async function turn(messages, tools) {
  const started = performance.now();
  const res = await fetch('https://api.zurelay.com/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(240000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'x-zurelay-fallback': 'off' },
    body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: 16000, thinking: { type: 'disabled' }, ...(tools ? { tools: TOOLS } : {}) }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let buffer = '', text = '', first, finish, output = 0; const calls = [];
  for await (const bytes of res.body) {
    buffer += Buffer.from(bytes).toString();
    for (let at; (at = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      const chunk = JSON.parse(line.slice(5)); const choice = chunk.choices?.[0]; const delta = choice?.delta ?? {};
      if (delta.content || delta.tool_calls) first ??= performance.now() - started;
      text += delta.content ?? '';
      for (const part of delta.tool_calls ?? []) {
        const call = calls[part.index] ??= { id: '', type: 'function', function: { name: '', arguments: '' } };
        call.id ||= part.id ?? ''; call.function.name ||= part.function?.name ?? ''; call.function.arguments += part.function?.arguments ?? '';
      }
      finish = choice?.finish_reason ?? finish; output = chunk.usage?.completion_tokens ?? output;
    }
  }
  return { first, finish, output, text, calls: calls.filter(Boolean) };
}
async function run(id) {
  const messages = [{ role: 'user', content: TASKS[id] }], usesTools = 'IJKL'.includes(id[0]);
  const started = performance.now(); let first, turns = 0, calls = 0, output = 0, widest = 0, last;
  try {
    while (turns < 8) {
      last = await turn(messages, usesTools); turns++; first ??= last.first; output += last.output;
      calls += last.calls.length; widest = Math.max(widest, last.calls.length);
      if (!last.calls.length) break;
      messages.push({ role: 'assistant', content: last.text || null, tool_calls: last.calls });
      for (const call of last.calls) messages.push({ role: 'tool', tool_call_id: call.id, content: answerTool(call) });
    }
    return { id, ok: last.finish === 'stop' && last.text.length > 0, first: Math.round(first), total: Math.round(performance.now() - started), turns, calls, widest, output };
  } catch (error) { return { id, ok: false, error: String(error.message).slice(0, 80), total: Math.round(performance.now() - started) }; }
}
const rows = [];
for (let trial = 0; trial < trials; trial++) {
  const ids = Object.keys(TASKS);
  for (let i = 0; i < ids.length; i += 3) rows.push(...await Promise.all(ids.slice(i, i + 3).map(run)));
  process.stderr.write(`trial ${trial + 1} done\n`);
}
const pick = (list, p) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const summary = Object.keys(TASKS).map((id) => {
  const all = rows.filter((r) => r.id === id), good = all.filter((r) => r.ok);
  return { id, ok: `${good.length}/${all.length}`, firstP50: pick(good.map((r) => r.first), 0.5), totalP50: pick(good.map((r) => r.total), 0.5), totalMax: pick(good.map((r) => r.total), 0.95), turns: pick(good.map((r) => r.turns), 0.5), widest: Math.max(0, ...good.map((r) => r.widest)), output: pick(good.map((r) => r.output), 0.5), errors: all.filter((r) => r.error).map((r) => r.error) };
});
console.log(JSON.stringify({ model, trials, summary, rows }, null, 1));
