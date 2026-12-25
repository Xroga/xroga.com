/** The work engines as tools the model can ask for in a chat. Each line tells it what to send; the engine does the counting. */
import * as booking from './booking.js';
import * as books from './books.js';
import * as checks from './checks.js';
import * as crm from './crm.js';
import * as dates from './dates.js';
import * as learn from './learn.js';
import * as orders from './orders.js';
import * as plan from './plan.js';
import { auditPage, type SiteInput } from './siteAudit.js';
import * as stock from './stock.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- the model writes the arguments; each engine checks its own */
type Args = Record<string, any>;
export interface WorkTool { takes: string; run(args: Args): unknown }
const list = (value: unknown, name: string): any[] => { if (!Array.isArray(value)) throw new Error(`“${name}” must be a list.`); return value; };

export const WORK_TOOLS: Readonly<Record<string, WorkTool>> = {
  invoice: { takes: 'lines:[{name,quantity,price,discountPercent?,taxes?}], taxes?:[{name,rate,kind?:added|included|fixed|compound|withheld}], discount?|discountPercent?, currency?, rounding?:line|total, paid?', run: (a) => { list(a.lines, 'lines'); return books.invoiceTotals(a as any); } },
  payment_plan: { takes: 'total, date, terms:[{percent?|amount?,days?,after?:month-end|next-month-end}], early?:{percent,days}, currency?', run: (a) => books.paymentPlan(a.total, a.date, a.terms, a.currency, a.early) },
  repeat_dates: { takes: 'start, every:day|week|month|year, step?, on?:[mon..], count?|until?', run: (a) => dates.repeatDays(a as any, a.from ?? a.start, a.to) },
  books: { takes: 'accounts:[{code,name,kind:asset|liability|equity|income|expense,cash?}], entries:[{id,date,note?,lines:[{account,debit?|credit?}]}], from?, to?, currency? (gives trial balance, profit and loss, balance sheet, cash flow)', run: (a) => { const open = books.createBooks({ accounts: list(a.accounts, 'accounts'), entries: list(a.entries, 'entries'), currency: a.currency }); return { trialBalance: open.trialBalance(undefined, a.to), profitAndLoss: open.profitAndLoss(a.from, a.to), balanceSheet: open.balanceSheet(a.to), cashFlow: open.cashFlow(a.from, a.to) }; } },
  aged_debts: { takes: 'items:[{id,party,date,due?,amount,paid?}], at, steps?:[30,60,90]', run: (a) => books.agedDebts(list(a.items, 'items'), a.at, a.steps, a.currency) },
  match_bank: { takes: 'lines:[{id,date,amount,text}], items:[{id,party,date,amount,ref?}], days?', run: (a) => books.matchBank(list(a.lines, 'lines'), list(a.items, 'items'), a) },
  depreciation: { takes: 'cost, years, start, left?, method?:straight|declining|years-digits, yearEnds?:month', run: (a) => books.depreciation(a as any) },
  loan: { takes: 'amount, yearlyRate, months, start, extra?', run: (a) => books.loanPlan(a as any) },
  stock: { takes: 'method:fifo|lifo|average, moves:[{id,kind:in|out|transfer|count,item,quantity,day,cost?,place?,to?,batch?,expires?}], day (gives units, value, cost of what left, ages, batches)', run: (a) => { const open = stock.createStock({ method: a.method }), problems: string[] = [], out: unknown[] = []; for (const move of list(a.moves, 'moves')) try { const done = open.move(move); if (move.kind === 'out') out.push({ id: done.id, item: done.item, quantity: done.quantity, cost: done.cost }); } catch (error) { problems.push(`${move?.id}: ${(error as Error).message}`); } const items = [...new Set(a.moves.map((move: any) => String(move?.item)))] as string[], day = a.day ?? a.moves.at(-1)?.day; return { items: items.map((item) => ({ item, units: open.onHand(item), value: open.value(item) })), value: open.value(), left: out, ages: open.ages(day), batches: open.batches(day), ...(problems.length ? { refused: problems } : {}) }; } },
  reorder: { takes: 'items:[{item,used,days,lead,safety?,onHand,promised?,coming?,cover?,pack?}]', run: (a) => stock.reorder(list(a.items, 'items')) },
  abc: { takes: 'items:[{item,value}]', run: (a) => stock.abcClasses(list(a.items, 'items')) },
  landed_cost: { takes: 'lines:[{item,quantity,cost,weight?}], charges, by?:value|quantity|weight', run: (a) => stock.landedCost(list(a.lines, 'lines'), a.charges, a.by, a.currency) },
  parts_needed: { takes: 'recipes:{item:{parts:[{item,quantity,scrap?}],makes?,days?,cost?}}, item, quantity, costs?:{item:price}', run: (a) => stock.explodeParts(a.recipes, a.item, a.quantity, a.costs) },
  production_plan: { takes: 'recipes, orders:[{item,quantity,by}], stock?:{item:units}, lead?:{item:days}, coming?:[{item,quantity,on}], today', run: (a) => stock.planParts(a as any) },
  free_times: { takes: 'people:[{id,zone,hours:{mon:[["09:00","17:00"]]},busy:[{start,end}]}], from, to, minutes, every?, before?, after?, now?, notice?, showIn?:zone, need?:all|one, most?', run: (a) => booking.freeTimes(list(a.people, 'people'), { most: 60, ...a } as any, a.need) },
  repeat_times: { takes: 'start, every, time, zone, minutes, on?, count?|until?', run: (a) => booking.repeatTimes(a as any) },
  calendar_file: { takes: 'events:[{id,title,start,end,note?,place?}], name?', run: (a) => booking.calendarFile(list(a.events, 'events'), a.name) },
  schedule: { takes: 'start, tasks:[{id,name,days,after?:[id|{id,kind:FS|SS|FF|SF,lag}],parent?,person?,notBefore?,due?}], workdays?, holidays?, oneAtATime?, due?', run: (a) => plan.schedule(list(a.tasks, 'tasks'), a as any) },
  burndown: { takes: 'items:[{points,doneOn?,addedOn?}], from, to, today', run: (a) => plan.burndown(list(a.items, 'items'), a.from, a.to, a.today) },
  finish_forecast: { takes: 'left, past:[points per round], from, daysInRound?', run: (a) => plan.forecastFinish(a.left, list(a.past, 'past'), a.from, a.daysInRound) },
  work_days: { takes: 'from, to?|add?:days, workdays?, holidays?', run: (a) => { const week = dates.workCalendar(a); return a.add !== undefined ? { day: week.add(a.from, a.add) } : { workDays: week.count(a.from, a.to), days: dates.daysBetween(a.from, a.to) }; } },
  duplicates: { takes: 'records, fields:{email?,phone?,name?,company?,website?:column names,callingCode?}', run: (a) => { const groups = crm.findDuplicates(list(a.records, 'records'), a.fields ?? {}); return { groups: groups.length, extra: groups.reduce((sum, group) => sum + group.rows.length - 1, 0), found: groups.map((group) => ({ ...group, rows: group.rows.map((row) => row + 1), records: group.rows.slice(0, 5).map((row) => a.records[row]) })) }; } },
  pipeline: { takes: 'deals:[{id,amount,currency?,stage,closes?,closed?,created?,moved?}], stages:[{id,chance,kind?:open|won|lost,days?}], today', run: (a) => crm.forecast(list(a.deals, 'deals'), list(a.stages, 'stages'), a.today) },
  answer_times: { takes: 'messages:[{at,by:customer|agent|bot|note}], promise:{first,next?,solve?:minutes}, open:{hours:{mon:["09:00","17:00"]},zone,holidays?}, now', run: (a) => crm.answerTimes(list(a.messages, 'messages'), a.promise, a.open, a.now, a.solvedAt) },
  cart: { takes: 'lines:[{id,product,price,quantity,tags?}], offers:[{id,kind:percent|amount|buy-get|free-delivery,value?,code?,products?,tags?,buy?,get?,least?,alone?}], codes?, delivery?', run: (a) => orders.priceCart(list(a.lines, 'lines'), a) },
  send_from: { takes: 'lines:[{product,quantity}], places:[{id,stock:{product:units}}]', run: (a) => orders.sendFrom(list(a.lines, 'lines'), list(a.places, 'places')) },
  mark_quiz: { takes: 'questions:[{id,kind:one|many|number|text|order|open,right,points?,topic?,within?}], answers:{id:answer}, pass?', run: (a) => learn.markQuiz(list(a.questions, 'questions'), a.answers ?? {}, a.pass) },
  check_table: { takes: 'rows, checks:[{is:filled|unique|type|between|one of|matches|length|growing|falling|equal|above|sum|together unique|in table|no outliers|mean|total|distinct|rows|columns,column?,columns?,type?,least?,most?,list?,pattern?,other?,share?}] (leave checks out to get suggestions), tables?', run: (a) => { const rows = list(a.rows, 'rows'), made = a.checks?.length ? a.checks : checks.suggestChecks(rows); return { ...(a.checks?.length ? {} : { suggested: 'These checks were guessed from the table itself.' }), rows: rows.length, ...checks.checkTable(rows, made, { tables: a.tables }) }; } },
  audit_page: { takes: 'url (a page the person named; reads its source for search, reading aloud, speed, sharing and AI agents)', run: (a) => auditPage(a.page as SiteInput) },
};

export const WORK_RULE = `
Exact work. When an answer needs one of the jobs below, do not work it out yourself: have it calculated. Reply with nothing except one or more blocks like this, outside any other answer format, and the results come back to you:
\`\`\`work
{"tool":"loan","title":"Loan payments","amount":20000,"yearlyRate":7.5,"months":36,"start":"2027-01-01"}
\`\`\`
title is short, in the reader's language. Days are 2027-03-28, moments 2027-03-28T09:30 with a zone or offset, days of the week mon to sun, amounts plain numbers. "?" marks what may be left out. Use only facts the reader gave; ask for a missing one that changes the result, or say what you assumed. The jobs:
${Object.entries(WORK_TOOLS).map(([name, tool]) => `- ${name}: ${tool.takes}`).join('\n')}
For anything else, and for a sum you are sure of, just answer. Afterwards give the reader the result in their own words and language, name what was refused, unsure or not checked, and never mention blocks, tools or JSON. If the reader wants an app that does this, that is a build and not a calculation.`;
/** Added when the reader's own tables are loaded beside the work tools. */
export const WORK_DATA_RULE = '\nIn a work block any list may come from the loaded tables: write {"sql":"SELECT …"} in its place, with columns named as the job wants them. Row numbers in the results count from 1 in that query, so give it an ORDER BY.';

const LIMIT = 24_000;
/** The result as text the model can read: a long list is shortened, and says so. */
export function resultText(value: unknown): string {
  for (const most of [200, 80, 40, 15, 5]) {
    const text = JSON.stringify(value, (_, one: unknown) => (Array.isArray(one) && one.length > most ? [...one.slice(0, most), `… ${one.length - most} more, not shown here`] : one));
    if (text === undefined) return 'null';
    if (text.length <= LIMIT || most === 5) return text.length > LIMIT ? `${text.slice(0, LIMIT)} [cut here: ask for less at once]` : text;
  }
  return '';
}
export function runWorkTool(name: string, args: Args): string {
  const tool = Object.hasOwn(WORK_TOOLS, name) ? WORK_TOOLS[name] : undefined;
  if (!tool) throw new Error(`There is no job “${name}”. There are: ${Object.keys(WORK_TOOLS).join(', ')}.`);
  try { return resultText(tool.run(args)); }
  // A wrong shape shows as a TypeError deep inside; the model is told what to send instead.
  catch (error) { throw new Error(`${error instanceof TypeError ? 'Something is missing or has the wrong form.' : (error as Error).message} It takes ${tool.takes}`); }
}
