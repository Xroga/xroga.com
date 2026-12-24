// Prints one eval result file: per task turns, seconds, model/tool seconds, calls, whether it passed.
import { readFileSync } from 'node:fs';
const runs = JSON.parse(readFileSync(process.argv[2], 'utf8')).reports[0].result.runs;
let T = 0, S = 0, M = 0, TL = 0;
for (const r of runs) {
  const s = Math.round(r.ms / 1000), m = Math.round((r.timing?.model || 0) / 1000), t = Math.round((r.timing?.tools || 0) / 1000);
  T += r.turns; S += s; M += m; TL += t;
  console.log(String(r.task).padEnd(18), String(r.turns).padStart(3) + 't', String(s).padStart(4) + 's', 'model', String(m).padStart(4), 'tools', String(t).padStart(4), 'calls', String((r.calls || []).length).padStart(3), 'ok', r.success);
}
console.log('TOTAL', runs.length, 'tasks', T, 'turns', S, 's  model', M, 's tools', TL, 's');
