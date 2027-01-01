/**
 * A stand-in for the model so the preview runs without a key. It knows a few English phrasings and nothing else; the real
 * product reads any wording in any language with the model. Everything it writes says it is simulated.
 */
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

interface Listed { id: string; name: string; text: string }

function clockIn(text: string): string | null {
  const found = /\b(?:at|to)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text) ?? /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
  if (!found) return null;
  let hour = Number(found[1]);
  if (/pm/i.test(found[3] ?? '') && hour < 12) hour += 12;
  if (/am/i.test(found[3] ?? '') && hour === 12) hour = 0;
  return hour < 24 ? `${String(hour).padStart(2, '0')}:${found[2] ?? '00'}` : null;
}

function repeatIn(text: string, now: Date): Record<string, unknown> | null {
  const every = /every\s+(\d+)\s*(minute|hour|day)s?/i.exec(text);
  if (every) return { kind: 'every', minutes: Number(every[1]) * ({ minute: 1, hour: 60, day: 1440 } as const)[every[2]!.toLowerCase() as 'minute'] };
  if (/every hour|hourly/i.test(text)) return { kind: 'every', minutes: 60 };
  const days = DAYS.flatMap((day, index) => new RegExp(`\\b${day}`, 'i').test(text) ? [index] : []);
  if (/every\s+weekday|weekdays/i.test(text)) return { kind: 'daily', time: clockIn(text) ?? '09:00', days: [1, 2, 3, 4, 5] };
  if (/every|daily|weekly/i.test(text)) return { kind: 'daily', time: clockIn(text) ?? '09:00', ...(days.length ? { days } : {}) };
  if (/tomorrow|today|tonight|\bon\b|\bin \d+/i.test(text)) {
    const soon = /\bin (\d+)\s*(minute|hour)/i.exec(text);
    const at = new Date(now);
    if (soon) at.setUTCMinutes(at.getUTCMinutes() + Number(soon[1]) * (soon[2]!.startsWith('h') ? 60 : 1));
    else {
      const [hour, minute] = (clockIn(text) ?? '09:00').split(':').map(Number);
      at.setUTCHours(hour!, minute!, 0, 0);
      if (/tomorrow/i.test(text)) at.setUTCDate(at.getUTCDate() + 1);
      else if (days.length) at.setUTCDate(at.getUTCDate() + ((days[0]! - at.getUTCDay() + 7) % 7 || 7));
    }
    return { kind: 'once', local: at.toISOString().slice(0, 16) };
  }
  return null;
}

const WORDS = (text: string) => text.toLowerCase().match(/[a-z]{3,}/g)?.filter((word) => !['the', 'my', 'and', 'pause', 'resume', 'run', 'now', 'stop', 'delete', 'remove', 'move', 'change', 'every', 'task', 'schedule', 'please'].includes(word)) ?? [];
/** The listed task that shares the most words with the message; the only one when there is just one. */
function pick(message: string, listed: Listed[]): string[] {
  if (listed.length === 1) return [listed[0]!.id];
  const scored = listed.map((task) => ({ task, score: WORDS(message).filter((word) => task.text.toLowerCase().includes(word)).length })).sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score > (scored[1]?.score ?? 0) ? [scored[0].task.id] : [];
}

export function simulatedModel(system: string, user: string): string {
  if (!system.startsWith('You manage')) {
    const task = /^Task: (.*)$/m.exec(user)?.[1] ?? 'your task';
    const page = /Live page ([^\n]{0,300})/.exec(user)?.[1];
    const searched = user.includes('Web search results:');
    const text = searched
      ? `## Report (simulated)\n\n**Asked for:** ${task}\n\n- The real product searches the web at this moment.\n- It then writes the findings here, with their sources.\n- This preview has no search or model, so these lines are placeholders.`
      : `Simulated result for: ${task}${page ? `\nReally checked: ${page}` : ''}`;
    return system.includes('This is an alert') ? JSON.stringify({ known: true, holds: true, news: true, message: text }) : text;
  }
  const message = user.split('Latest message:\n')[1] ?? '';
  const listed: Listed[] = [...user.matchAll(/^([0-9a-f-]{36}): ([^|]+)\|(.*)$/gm)].map(([, id, name, rest]) => ({ id: id!, name: name!.trim(), text: `${name} ${rest}` }));
  const all = /\b(all|everything)\b/i.test(message);
  const act = (action: string) => JSON.stringify({ action, ids: all ? listed.map((task) => task.id) : pick(message, listed), all });
  if (/what('s| is)? (scheduled|on my schedule)|list/i.test(message)) return JSON.stringify({ action: 'list' });
  if (/^\s*(please )?pause\b/i.test(message)) return act('pause');
  if (/^\s*(please )?resume\b/i.test(message)) return act('resume');
  if (/^\s*(please )?run\b.*\bnow\b/i.test(message)) return act('run');
  if (/^\s*(please )?(delete|remove|cancel|stop)\b/i.test(message)) return act('remove');
  const zone = /\(([A-Za-z_]+\/[A-Za-z_\/]+|UTC)\)/.exec(user)?.[1] ?? 'UTC';
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: zone }) + ' UTC');
  if (/^\s*(please )?(move|change)\b/i.test(message)) {
    const ids = pick(message, listed);
    const line = user.split('\n').find((one) => ids[0] && one.startsWith(ids[0]));
    if (!line) return JSON.stringify({ action: 'none', reply: 'Which one should I change? (simulated understanding)' });
    const [, name, when, task] = line.split(/: |\s\|\s/);
    const to = message.split(/\bto\b/i).slice(1).join('to');
    const days = DAYS.flatMap((day, index) => new RegExp(day, 'i').test(to) ? [index] : []);
    const oldDays = DAYS.flatMap((day, index) => new RegExp(day, 'i').test(when!) ? [index] : []);
    const time = clockIn(`at ${to.trim()}`) ?? /\d\d:\d\d/.exec(when!)?.[0] ?? '09:00';
    return JSON.stringify({ action: 'change', ids, name, task, repeat: { kind: 'daily', time, days: days.length ? days : oldDays }, sources: JSON.parse(/sources: (\[.*?\])/.exec(line)?.[1] ?? '[]'), reply: 'Changed.' });
  }
  const repeat = repeatIn(message, now);
  if (!repeat) return JSON.stringify({ action: 'none', reply: 'When should that happen? (This preview only understands simple English such as “every Monday at 9” or “remind me tomorrow at 5 pm”.)' });
  const remind = /remind me\b(?:.*?\bto\b)?\s*(.*)/i.exec(message);
  const address = /\b((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)/i.exec(message)?.[1];
  const task = message.trim().replace(/^every[^,]*,\s*/i, '').replace(/^./, (first) => first.toUpperCase());
  return JSON.stringify({ action: 'create', task, name: (remind?.[1] || task.replace(/\s+(?:and\s+)?(?:give|send|tell)\s+me\b.*$/i, '').replace(/\s+on\s+(?:sun|mon|tues|wednes|thurs|fri|satur)day\b.*$/i, '')).slice(0, 60), repeat,
    sources: remind ? [{ kind: 'remind', value: `Reminder: ${remind[1]}` }] : address ? [{ kind: 'page', value: address }] : /research|search|find|news|briefing|report/i.test(message) ? [{ kind: 'search', value: task }] : [], reply: 'Done, it is scheduled. (Understood by the simulated preview.)' });
}
