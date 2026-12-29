/** The work engines as tools the model can ask for in a chat. Each line tells it what to send; the engine does the counting. */
import * as booking from './booking.js';
import * as books from './books.js';
import * as budget from './budget.js';
import * as buying from './buying.js';
import * as capacity from './capacity.js';
import * as checks from './checks.js';
import * as crm from './crm.js';
import * as dates from './dates.js';
import * as events from './events.js';
import * as figures from './figures.js';
import * as formula from './formula.js';
import { formState, type Form } from './forms.js';
import * as insight from './insight.js';
import { checkKind, whatIs } from './kinds.js';
import * as learn from './learn.js';
import { eInvoice, readStatement } from './moneyFiles.js';
import * as orders from './orders.js';
import * as plan from './plan.js';
import { goalState, rewards } from './rewards.js';
import { auditPage, type SiteInput } from './siteAudit.js';
import * as stock from './stock.js';
import * as team from './team.js';
import * as till from './till.js';
import * as upkeep from './upkeep.js';
import * as warehouse from './warehouse.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- the model writes the arguments; each engine checks its own */
type Args = Record<string, any>;
export interface WorkTool { /** For a job asked for less often: what it is for. The rule then names only this, and `how` says what it takes. */ about?: string; takes: string; run(args: Args): unknown }
const list = (value: unknown, name: string): any[] => { if (!Array.isArray(value)) throw new Error(`“${name}” must be a list.`); return value; };

export const WORK_TOOLS: Readonly<Record<string, WorkTool>> = {
  invoice: { takes: 'lines:[{name,quantity,price,discountPercent?,taxes?}], taxes?:[{name,rate,kind?:added|included|fixed|compound|withheld}], discount?|discountPercent?, currency?, rounding?:line|total, paid?', run: (a) => { list(a.lines, 'lines'); return books.invoiceTotals(a as any); } },
  payment_plan: { takes: 'total, date, terms:[{percent?|amount?,days?,after?:month-end|next-month-end}], early?:{percent,days}, currency?', run: (a) => books.paymentPlan(a.total, a.date, a.terms, a.currency, a.early) },
  repeat_dates: { takes: 'start, every:day|week|month|year, step?, on?:[mon..], count?|until?', run: (a) => dates.repeatDays(a as any, a.from ?? a.start, a.to) },
  books: { takes: 'accounts:[{code,name,kind:asset|liability|equity|income|expense,cash?}], entries:[{id,date,note?,lines:[{account,debit?|credit?,mark?,foreign?:{currency,amount,rate}}]}], from?, to?, currency? (gives all statements)', run: (a) => { const open = books.createBooks({ accounts: list(a.accounts, 'accounts'), entries: list(a.entries, 'entries'), currency: a.currency }); return { trialBalance: open.trialBalance(undefined, a.to), profitAndLoss: open.profitAndLoss(a.from, a.to), balanceSheet: open.balanceSheet(a.to), cashFlow: open.cashFlow(a.from, a.to), byMark: open.results(a.from, a.to), foreignOpen: open.foreignOpen(a.to) }; } },
  aged_debts: { takes: 'items:[{id,party,date,due?,amount,paid?}], at, steps?:[30,60,90]', run: (a) => books.agedDebts(list(a.items, 'items'), a.at, a.steps, a.currency) },
  match_bank: { takes: 'lines:[{id,date,amount,text}], items:[{id,party,date,amount,ref?}], days?', run: (a) => books.matchBank(list(a.lines, 'lines'), list(a.items, 'items'), a) },
  depreciation: { takes: 'cost, years, start, left?, method?:straight|declining|years-digits, yearEnds?:month', run: (a) => books.depreciation(a as any) },
  loan: { takes: 'amount, yearlyRate, months, start, extra?', run: (a) => books.loanPlan(a as any) },
  stock: { takes: 'method:fifo|lifo|average, moves:[{id,kind:in|out|transfer|count,item,quantity,day,cost?,place?,to?,batch?,expires?}], day', run: (a) => { const open = stock.createStock({ method: a.method }), problems: string[] = [], out: unknown[] = []; for (const move of list(a.moves, 'moves')) try { const done = open.move(move); if (move.kind === 'out') out.push({ id: done.id, item: done.item, quantity: done.quantity, cost: done.cost }); } catch (error) { problems.push(`${move?.id}: ${(error as Error).message}`); } const items = [...new Set(a.moves.map((move: any) => String(move?.item)))] as string[], day = a.day ?? a.moves.at(-1)?.day; return { items: items.map((item) => ({ item, units: open.onHand(item), value: open.value(item) })), value: open.value(), left: out, ages: open.ages(day), batches: open.batches(day), ...(problems.length ? { refused: problems } : {}) }; } },
  reorder: { takes: 'items:[{item,used,days,lead,safety?,onHand,promised?,coming?,cover?,pack?}]', run: (a) => stock.reorder(list(a.items, 'items')) },
  abc: { takes: 'items:[{item,value}]', run: (a) => stock.abcClasses(list(a.items, 'items')) },
  landed_cost: { about: 'freight and duty per item', takes: 'lines:[{item,quantity,cost,weight?}], charges, by?:value|quantity|weight', run: (a) => stock.landedCost(list(a.lines, 'lines'), a.charges, a.by, a.currency) },
  parts_needed: { takes: 'recipes:{item:{parts:[{item,quantity,scrap?}],makes?,days?,cost?}}, item, quantity, costs?:{item:price}', run: (a) => stock.explodeParts(a.recipes, a.item, a.quantity, a.costs) },
  production_plan: { about: 'what to make and buy when', takes: 'recipes, orders:[{item,quantity,by}], stock?:{item:units}, lead?:{item:days}, coming?:[{item,quantity,on}], today', run: (a) => stock.planParts(a as any) },
  free_times: { takes: 'people:[{id,zone,hours:{mon:[["09:00","17:00"]]},busy:[{start,end}]}], from, to, minutes, every?, before?, after?, now?, notice?, showIn?:zone, need?:all|one, most?', run: (a) => booking.freeTimes(list(a.people, 'people'), { most: 60, ...a } as any, a.need) },
  repeat_times: { takes: 'start, every, time, zone, minutes, on?, count?|until?', run: (a) => booking.repeatTimes(a as any) },
  calendar_file: { takes: 'events:[{id,title,start,end,note?,place?}], name?', run: (a) => booking.calendarFile(list(a.events, 'events'), a.name) },
  schedule: { takes: 'start, tasks:[{id,name,days,after?:[id|{id,kind:FS|SS|FF|SF,lag}],parent?,person?,notBefore?,due?}], workdays?, holidays?, oneAtATime?, due?', run: (a) => plan.schedule(list(a.tasks, 'tasks'), a as any) },
  burndown: { about: 'sprint progress', takes: 'items:[{points,doneOn?,addedOn?}], from, to, today', run: (a) => plan.burndown(list(a.items, 'items'), a.from, a.to, a.today) },
  finish_forecast: { about: 'when a backlog is done', takes: 'left, past:[points per round], from, daysInRound?', run: (a) => plan.forecastFinish(a.left, list(a.past, 'past'), a.from, a.daysInRound) },
  work_days: { takes: 'from, to?|add?:days, workdays?, holidays?', run: (a) => { const week = dates.workCalendar(a); return a.add !== undefined ? { day: week.add(a.from, a.add) } : { workDays: week.count(a.from, a.to), days: dates.daysBetween(a.from, a.to) }; } },
  duplicates: { takes: 'records, fields:{email?,phone?,name?,company?,website?:column names,callingCode?}', run: (a) => { const groups = crm.findDuplicates(list(a.records, 'records'), a.fields ?? {}); return { groups: groups.length, extra: groups.reduce((sum, group) => sum + group.rows.length - 1, 0), found: groups.map((group) => ({ ...group, rows: group.rows.map((row) => row + 1), records: group.rows.slice(0, 5).map((row) => a.records[row]) })) }; } },
  pipeline: { takes: 'deals:[{id,amount,currency?,stage,closes?,closed?,created?,moved?}], stages:[{id,chance,kind?:open|won|lost,days?}], today', run: (a) => crm.forecast(list(a.deals, 'deals'), list(a.stages, 'stages'), a.today) },
  answer_times: { takes: 'messages:[{at,by:customer|agent|bot|note}], promise:{first,next?,solve?:minutes}, open:{hours:{mon:["09:00","17:00"]},zone,holidays?}, now', run: (a) => crm.answerTimes(list(a.messages, 'messages'), a.promise, a.open, a.now, a.solvedAt) },
  cart: { takes: 'lines:[{id,product,price,quantity,tags?}], offers:[{id,kind:percent|amount|buy-get|free-delivery,value?,code?,products?,tags?,buy?,get?,least?,alone?}], codes?, delivery?', run: (a) => orders.priceCart(list(a.lines, 'lines'), a) },
  send_from: { about: 'which store sends an order', takes: 'lines:[{product,quantity}], places:[{id,stock:{product:units}}]', run: (a) => orders.sendFrom(list(a.lines, 'lines'), list(a.places, 'places')) },
  mark_quiz: { takes: 'questions:[{id,kind:one|many|number|text|order|pairs|open,right,points?,topic?,within?}], answers:{id:answer}, pass?', run: (a) => learn.markQuiz(list(a.questions, 'questions'), a.answers ?? {}, a.pass) },
  check_table: { takes: 'rows, checks:[{is:schema|date format|filled|unique|type|between|one of|matches|length|growing|falling|equal|above|sum|together unique|in table|no outliers|mean|total|distinct|rows|columns,column(s)?,type?,least?,most?,list?,pattern?,other?,share?}] (none: guessed), tables?', run: (a) => { const rows = list(a.rows, 'rows'), made = a.checks?.length ? a.checks : checks.suggestChecks(rows); return { ...(a.checks?.length ? {} : { suggested: 'These checks were guessed from the table itself.' }), rows: rows.length, ...checks.checkTable(rows, made, { tables: a.tables }) }; } },
  budget: { takes: 'from, months?, lines:[{account,amount,project?}], spent:[{account,date,amount,project?,promised?}], today', run: (a) => budget.budgetReport(a as any, list(a.spent, 'spent'), a.today) },
  reminders: { takes: 'items:[{id,party,due,left,sent?,lastSent?,hold?}], levels:[{after,fee?,yearlyInterest?,name?}], today (nothing is sent)', run: (a) => budget.reminders(list(a.items, 'items'), list(a.levels, 'levels'), a.today, a) },
  revalue: { about: 'open foreign amounts at new rates', takes: 'items:[{account,currency,amount,bookedAt}], rates:{EUR:1.08}, own:USD', run: (a) => budget.revalue(list(a.items, 'items'), a.rates ?? {}, a.own) },
  change_subscription: { about: 'changing a plan mid-month', takes: 'old:{price,quantity?}, new:{price,quantity?}, from, to (next period), on', run: (a) => budget.changeSubscription(a.old, a.new, a as any, a.on, a.currency) },
  recurring_income: { about: 'subscription income', takes: 'before:[{id,monthly}], after:[{id,monthly}]', run: (a) => budget.recurringIncome(list(a.before, 'before'), list(a.after, 'after'), a.currency) },
  results_by: { about: 'profit by branch or project', takes: 'lines:[{account,kind:income|expense,amount,mark?}], shared?:{mark:weight}', run: (a) => budget.byMark(list(a.lines, 'lines'), a.shared, a.currency) },
  spread_over: { takes: 'amount, from, to (by month)', run: (a) => budget.spreadOver(a.amount, a.from, a.to, a.currency) },
  read_statement: { takes: 'file (name of an attached CAMT.053, MT940, OFX or QIF file; {"file":"name"} as lines of match_bank also works), dayFirst?', run: (a) => readStatement(String(a.file ?? ''), a) },
  e_invoice: { takes: 'number, date, due, currency, seller:{name,taxId,street,city,postcode,country,address?:"0088:…"}, buyer, buyerRef?, iban?, lines:[{name,quantity,price,taxPercent,category?}] (Peppol UBL)', run: (a) => eInvoice(a as any) },
  price: { about: 'price lists for groups and amounts', takes: 'product, category?, price, cost?, quantity, group?, country?, currency?, today, rules:[{id,product?,category?,groups?,countries?,least?,from?,until?,price?|percentOff?|percentOnCost?}]', run: (a) => till.priceFor(a as any, list(a.rules, 'rules'), a.lists) },
  close_till: { about: 'cash drawer', takes: 'opened, by, events:[{id,kind:sale|refund|put in|take out,way?,amount,why?}], counted:{cash:…,card:…}', run: (a) => till.createTill(a as any).close(a.counted ?? {}) },
  change: { takes: 'total, given, pieces?:[100,50,…], have?:{piece:count}, currency?', run: (a) => till.giveChange(a.total, a.given, a.pieces, a.currency, a.have) },
  leave: { takes: 'plan:{perYear,every?:month|year|day,when?:end|start,most?,yearStarts?:"04-01",carry?,carryMonths?,later?:[{afterYears,perYear}]}, person:{from,until?,share?}, taken:[{day,days}], today', run: (a) => team.leaveBalance(a.plan ?? {}, a.person ?? {}, a.taken ?? [], a.today) },
  worked_hours: { takes: 'times:[{person,in,out,breakMinutes?}], zone, day?, week?, autoBreak?:[{after,minutes}], night?:["22:00","06:00"]', run: (a) => team.workedHours(list(a.times, 'times'), a) },
  bill_time: { takes: 'entries:[{person,project?,day,hours,billable?}], rates:[{person?,project?,from?,perHour}], roundUpTo?:minutes', run: (a) => team.billTime(list(a.entries, 'entries'), list(a.rates, 'rates'), a) },
  payslip: { takes: 'base, extras?:[{name,amount,taxFree?}], periods?, rules:[{name,percent?|amount?|steps?:[{from,percent}],of?:gross|taxable,beforeTax?,free?,most?,employer?,yearly?}] (rules from the reader only)', run: (a) => team.payslip(a as any, list(a.rules, 'rules')) },
  rota: { about: 'fair shifts', takes: 'shifts:[{id,day,start,end,needs?,skill?}], people:[{id,skills?,away?:[{from,to}],mostHours?,not?:[sun..]}], rest?:hours, mostInRow?', run: (a) => team.rota(list(a.shifts, 'shifts'), list(a.people, 'people'), a) },
  machine_plan: { about: 'jobs on machines', takes: 'from, jobs:[{id,by?,urgent?,quantity?,steps:[{on,minutes?,perPiece?,setUp?}]}], machines:[{id,kind?,count?,hours?,perHour?,off?}], workdays?, holidays?', run: (a) => capacity.planMachines(list(a.jobs, 'jobs'), list(a.machines, 'machines'), a as any) },
  workload: { takes: 'tasks:[{id,person,from,to,hours}], people:[{id,hoursPerDay?,away?}], from, to', run: (a) => capacity.workload(list(a.tasks, 'tasks'), list(a.people, 'people'), a as any) },
  earned_value: { about: 'project cost against plan', takes: 'tasks:[{id,from,to,budget,done?:percent,spent?}], today', run: (a) => capacity.earnedValue(list(a.tasks, 'tasks'), a.today, a) },
  units: { takes: 'amount, from, to, units:{box:[12,"piece"]}, whole?:up|down', run: (a) => ({ amount: warehouse.convertUnits(a.amount, a.from, a.to, a.units ?? {}, a.whole), unit: a.to }) },
  barcode: { takes: 'scan (EAN, UPC, GTIN or GS1 label)', run: (a) => warehouse.readBarcode(String(a.scan ?? '')) },
  pick_list: { about: 'warehouse picking', takes: 'orders:[{id,lines:[{item,quantity}]}], stock:[{item,place,quantity,expires?,walk?}], today?', run: (a) => warehouse.pickList(list(a.orders, 'orders'), list(a.stock, 'stock'), a.today) },
  parcels: { about: 'packing into boxes', takes: 'goods:[{id,quantity,weight,size?:[l,w,h]}], boxes:[{id,size?,weight:limit,own?,price?}]', run: (a) => warehouse.packParcels(list(a.goods, 'goods'), list(a.boxes, 'boxes')) },
  inspect: { about: 'quality readings', takes: 'readings:[{name,values:[…],least?,most?}], sample?:{size,faults,allowed}', run: (a) => warehouse.inspect(list(a.readings, 'readings'), a.sample) },
  control_chart: { about: 'process drift', takes: 'values', run: (a) => warehouse.controlChart(list(a.values, 'values')) },
  formula: { takes: 'records, formulas:{name:"IF({a} > 9, ROUND({a} * 2, 1), 0)"}, today?', run: (a) => formula.calculateFields(list(a.records, 'records'), a.formulas ?? {}, a.today) },
  win_chances: { about: 'chance of leads from past ones', takes: 'finished:[{won,facts:{…}}], open:[{id,facts}]', run: (a) => insight.learnChances(list(a.finished, 'finished'), list(a.open, 'open')) },
  survey: { takes: 'answers:[{score,group?}], kind:csat|nps|ces, asked?', run: (a) => insight.surveyResult(list(a.answers, 'answers'), a.kind, a.asked) },
  cohorts: { takes: 'events:[{id,day}]', run: (a) => insight.cohorts(list(a.events, 'events'), a.most) },
  buyer_groups: { takes: 'orders:[{buyer,day,amount}], today', run: (a) => insight.buyerGroups(list(a.orders, 'orders'), a.today) },
  class_report: { about: 'who needs help in a class', takes: 'marks:[{learner,lesson,topic?,question?,right?,score?:0..1,done?,at?}], learners:[…], today?', run: (a) => learn.classReport(list(a.marks, 'marks'), list(a.learners, 'learners'), a) },
  attendance: { takes: 'records:[{person,day,is:here|late|away|excused}]', run: (a) => learn.attendance(list(a.records, 'records'), a.warnBelow, a.inRow) },
  compare_tables: { takes: 'before:[…], after:[…], columns?', run: (a) => checks.compareTables(list(a.before, 'before'), list(a.after, 'after'), a.columns) },
  audit_page: { takes: 'url (a page the person named; its source is judged)', run: (a) => auditPage(a.page as SiteInput) },
  ratios: { about: 'liquidity, margins, returns, break-even', takes: 'any of cash,receivables,stock,currentAssets,assets,payables,currentLiabilities,liabilities,equity,sales,cost,expenses,interest,tax,profit,purchases,fixedCosts,days?:365, before?:{receivables,stock,payables,assets,equity} (balances at the start)', run: (a) => figures.ratios(a) },
  group_accounts: { about: 'several companies as one', takes: 'companies:[{name,rate?,averageRate?,equityRate?,owned?:0..1,accounts:[{code,name?,kind:asset|liability|equity|income|expense,amount}]}], between?:[{one:{company,account},other:{company,account},amount?}] (what they owe or sell each other), currency?', run: (a) => figures.consolidate(list(a.companies, 'companies'), a.between, a.currency) },
  tax_return: { about: 'VAT or GST by rate', takes: 'papers:[{id,date,kind:sale|purchase,net,rate (percent),tax?,credit?,reverse?,blocked?}], from, to, currency?', run: (a) => figures.taxSummary(list(a.papers, 'papers'), a.from, a.to, a.currency) },
  account_statement: { about: 'one customer’s balance and what is late', takes: 'moves:[{date,kind:invoice|payment|credit,ref,amount,due?}], from, to, currency?', run: (a) => figures.accountStatement(list(a.moves, 'moves'), a.from, a.to, a.currency) },
  commission: { about: 'sales pay by steps', takes: 'sales:[{person,amount,profit?,paid?}], plan:{by?:amount|profit,steps:[{from,percent}],whole?:true (one rate on everything),onlyPaid?,most?}, currency?', run: (a) => figures.commission(list(a.sales, 'sales'), a.plan, a.currency) },
  amount_words: { about: 'an amount in English words', takes: 'amount, currency?, style?:western|indian', run: (a) => figures.amountInWords(a.amount, a.currency, a.style) },
  payment_code: { about: 'text of a bank payment QR', takes: 'kind:sepa (iban,bic?,ref?) | upi (id) | pix (key,city,ref?) | promptpay (id) | paynow (id), name (who is paid), amount?, text?. It pays nothing; the payer confirms in their bank app', run: (a) => figures.paymentCode(a as unknown as figures.PayTo) },
  compare_offers: { about: 'suppliers’ quotes, best mix', takes: 'need:[{item,quantity}], offers:[{supplier,item,price,rate?,steps?:[{from,price}],least?,pack?,days?}], terms?:{supplier:{delivery?,freeFrom?,leastOrder?,days?}}, today?, needBy?, currency?', run: (a) => buying.compareOffers(list(a.need, 'need'), list(a.offers, 'offers'), a.terms, a) },
  supplier_scores: { about: 'how suppliers did', takes: 'deliveries:[{supplier,due?,came?,ordered?,received?,faulty?,agreed? and charged? (prices)}], today, weights?:{onTime,complete,quality,price} (100 in all)', run: (a) => buying.supplierScores(list(a.deliveries, 'deliveries'), a.today, a.weights) },
  predict: { about: 'next values of sales, visits or demand', takes: 'values:[at least 6, oldest first, one per day, week or month], ahead?:3, season?:7|12 (steps until it repeats), whole?', run: (a) => buying.predictNext(list(a.values, 'values').map((one) => (one && typeof one === 'object' ? Number(Object.values(one as object).at(-1)) : one) as number), a.ahead, a) },
  upkeep_due: { about: 'service of vehicles and machines', takes: 'assets:[{id,name?,since?,readings?:[{day,use}],jobs?:[{id,everyDays?|everyMonths?|everyUse?,last?:{day,use?}}],until?:{warranty:day}}], today, soon?:14', run: (a) => upkeep.upkeepDue(list(a.assets, 'assets'), a.today, a.soon) },
  reliability: { about: 'breakdowns, time between and to mend', takes: 'failures:[{from,to?,why?}] (moments), from, to, hoursPerDay?:24', run: (a) => upkeep.reliability(list(a.failures, 'failures'), a.from, a.to, a.hoursPerDay) },
  machine_use: { about: 'OEE', takes: 'plannedMinutes, stops?:[{why,minutes}], secondsPerPiece, made, good', run: (a) => upkeep.machineUse(a as any) },
  agenda: { about: 'talks into rooms and times', takes: 'talks:[{id,title?,minutes,speakers?,guests?,needs?,topic?,after?:[id],at?:{day,start,room},days?}], rooms:[{id,seats?,has?}], days:[{day,start,end,breaks?:[[from,to]]}], pause?:10, away?:{speaker:[{day,from?,to?}]}', run: (a) => events.makeAgenda(list(a.talks, 'talks'), list(a.rooms, 'rooms'), list(a.days, 'days'), a) },
  seat_guests: { about: 'waiting parties at tables', takes: 'parties:[{id,size,waited? (minutes),needs?}], tables:[{id,seats,freeIn? (minutes),has?}], stay?:75', run: (a) => events.seatGuests(list(a.parties, 'parties'), list(a.tables, 'tables'), a.stay) },
  split_bill: { about: 'who owes whom for a meal, trip or flat', takes: 'items:[{what,amount,by?:[names] (all when left out)|shares?:{name:weight}}], people:[names], tipPercent?|tip?, taxPercent?, discount?, paid?:{name:amount}, currency?', run: (a) => events.splitBill(list(a.items, 'items'), list(a.people, 'people'), a) },
  goal: { about: 'on pace or behind', takes: 'target, now, start?, from, to, today, lower?:true (stay below)', run: (a) => goalState(a as any, a.today) },
  rewards: { about: 'points, levels, badges, streaks, ranking', takes: 'deeds:[{id,person,at,kind,points?}], today, levels?:[{name,from}], badges?:[{id,kind?,times?,points?,days?,within?}], from?, to?, zone?, freeDays?', run: (a) => rewards(list(a.deeds, 'deeds'), a as any) },
  form_check: { about: 'answers against a form with rules', takes: 'form:{fields:[{id,kind?,required?,show?,options?,least?,most?}],pages?,results?,routes?}, answers:{}, today?', run: (a) => formState(a.form as Form, a.answers ?? {}, a) },
  check_value: { about: 'is an IBAN, card, ISBN, barcode, VAT, GSTIN, CPF, IP … right', takes: 'values:[…], kind? (left out: it says what each may be)', run: (a) => list(a.values, 'values').slice(0, 5_000).map((value) => ({ value, ...(a.kind ? checkKind(value, a.kind) : { mayBe: whatIs(value) }) })) },
  baskets: { about: 'join, recheck or split a shop order by seller', takes: 'do:join (saved,guest:[{product,quantity,choice?}], how?:newest|sum|larger) | check (lines:[{product,quantity,price}], now:{product:{price,left?,gone?}}) | split (order:{lines:[{id,seller,total}],discount?,discountBy?:sellers|market,delivery?:{seller:amount},currency?}, fees:{percent,fixed?,onDelivery?,sellers?})', run: (a) => (a.do === 'join' ? orders.joinBaskets(list(a.saved, 'saved'), list(a.guest, 'guest'), a.how) : a.do === 'check' ? orders.checkBasket(list(a.lines, 'lines'), a.now) : a.do === 'split' ? orders.splitBySeller(a.order, a.fees) : (() => { throw new Error('do must be join, check or split.'); })()) },
  read_quiz: { about: 'questions in a GIFT, Aiken or QTI file', takes: 'file (the name of an attached file, or its text)', run: (a) => learn.readQuiz(a.file) },
  who_covers: { about: 'who stands in for someone away', takes: 'people:[{id,away:[{from,to,standIn?}]}], person, day', run: (a) => booking.awayOn(list(a.people, 'people'), a.person, a.day) },
  how: { takes: 'jobs:[names]', run: (a) => Object.fromEntries(list(a.jobs, 'jobs').map((name) => [name, Object.hasOwn(WORK_TOOLS, name) ? WORK_TOOLS[name]!.takes : 'there is no such job'])) },
};

export const WORK_RULE = `
Exact work. When an answer needs one of the jobs below, do not work it out yourself: have it calculated. Reply with nothing except one or more blocks like this, outside any other answer format, and the results come back to you:
\`\`\`work
{"tool":"loan","title":"Loan payments","amount":20000,"yearlyRate":7.5,"months":36,"start":"2027-01-01"}
\`\`\`
title is short, in the reader's language. Days are 2027-03-28, moments 2027-03-28T09:30 with a zone or offset, days of the week mon to sun, amounts plain numbers. "?" marks what may be left out; currency (such as EUR) may be given wherever there is money. Use only facts the reader gave; ask for a missing one that changes the result, or say what you assumed. The jobs:
${Object.entries(WORK_TOOLS).filter(([name, tool]) => !tool.about && name !== 'how').map(([name, tool]) => `- ${name}: ${tool.takes.replace(/, (?![^"]*"\})/g, ',').replace(/,currency\?/g, '')}`).join('\n')}
Further jobs; first send {"tool":"how","jobs":["goal"]} to see what they take: ${Object.entries(WORK_TOOLS).filter(([, tool]) => tool.about).map(([name, tool]) => `${name} (${tool.about})`).join(', ')}.
- sql: sql (one SQLite SELECT; no table is needed)
sql settles whatever can be counted, listed or tried out exactly: how many ways, which orders or combinations fit, puzzles, probabilities, sequences, best choices, simulations. Never guess or work these out in words: build the cases with WITH RECURSIVE, drop rule-breakers early (text like ',1,4,' with instr() tracks what is used), and select the figures and an example.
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
