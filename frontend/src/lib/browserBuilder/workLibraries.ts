/** Written by scripts/xroga/pack-libraries.mjs from the engines. Do not edit it here. */
export const WORK_LIBRARIES: Readonly<Record<string, { body: string; names: readonly string[]; global: string }>> = {
  'xroga-books': { global: 'xrogaBooks', names: ["agedDebts","billingDates","createBooks","currencyDigits","depreciation","fromMinor","invoiceTotals","loanPlan","matchBank","nextNumber","paymentPlan","rateDifference","roundWhole","shareOut","spreadPayment","toMinor"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7, monthEnd = (day) => {\n" +
    "  let [year, month] = dayText(dayNumber(day)).split(\"-\").map(Number);\n" +
    "  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);\n" +
    "};\n" +
    "function addMonths(day, months, keep = Number(day.slice(8, 10))) {\n" +
    "  let [year, month] = dayText(dayNumber(day)).split(\"-\").map(Number), first = new Date(Date.UTC(year, month - 1 + months, 1)), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();\n" +
    "  return `${String(first.getUTCFullYear()).padStart(4, \"0\")}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;\n" +
    "}\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "function repeatDays(rule, from = rule.start, to, most = 500) {\n" +
    "  let every = rule.every ?? \"month\", step = Math.max(1, Math.trunc(rule.step ?? 1)), out = [], skip = new Set(rule.skip ?? []), last = [rule.until, to].filter((day) => !!day).map(dayNumber).sort((a, b) => a - b)[0] ?? 1 / 0, first = dayNumber(rule.start), begin = dayNumber(from), keep = Number(rule.start.slice(8, 10));\n" +
    "  last === 1 / 0 && !rule.count && (most = Math.min(most, 24));\n" +
    "  let on = every === \"week\" ? [...new Set((rule.on?.length ? rule.on : [weekday(rule.start)]).map(weekdayNumber))].map((day) => (day + 6) % 7).sort((a, b) => a - b) : [0], monday = first - (weekday(rule.start) + 6) % 7, made = 0;\n" +
    "  for (let round = 0; round < 4e4 && out.length < most; round += 1) for (let offset of on) {\n" +
    "    let at = every === \"day\" ? first + round * step : every === \"week\" ? monday + round * step * 7 + offset : dayNumber(addMonths(rule.start, round * step * (every === \"year\" ? 12 : 1), keep));\n" +
    "    if (!(at < first)) {\n" +
    "      if (made += 1, at > last || rule.count && made > rule.count) return out;\n" +
    "      at >= begin && !skip.has(dayText(at)) && out.length < most && out.push(dayText(at));\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" +
    "\n" +
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`“${currency}” is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
    "    }\n" +
    "    digits.set(code, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "var roundWhole = (value) => {\n" +
    "  let near = Number(Math.abs(value).toPrecision(15));\n" +
    "  return Math.round(near) * (value < 0 ? -1 : 1) || 0;\n" +
    "};\n" +
    "function toMinor(amount, currency) {\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`“${amount}” is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "function shareOut(total, weights) {\n" +
    "  if (!weights.length) return [];\n" +
    "  if (weights.some((weight) => !(weight >= 0))) throw new Error(\"A share cannot be negative.\");\n" +
    "  let sum = weights.reduce((a, b) => a + b, 0), sign = total < 0 ? -1 : 1, whole = Math.abs(total), exact = weights.map((weight) => sum ? whole * (weight / sum) : whole / weights.length), parts = exact.map((part) => Math.floor(Number(part.toPrecision(15)))), left = whole - parts.reduce((a, b) => a + b, 0), order = exact.map((part, index) => [part - parts[index], index]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);\n" +
    "  for (let at = 0; left > 0; at = (at + 1) % order.length, left -= 1) parts[order[at][1]] += 1;\n" +
    "  return parts.map((part) => part * sign || 0);\n" +
    "}\n" +
    "\n" +
    "function invoiceTotals(invoice) {\n" +
    "  let currency = (invoice.currency ?? \"USD\").toUpperCase(), scale = 10 ** currencyDigits(currency), money = (minor) => fromMinor(minor, currency);\n" +
    "  if (!invoice.lines?.length) throw new Error(\"An invoice needs at least one line.\");\n" +
    "  let percent = (value, what) => {\n" +
    "    let found = value ?? 0;\n" +
    "    if (!(found >= 0 && found <= 100)) throw new Error(`${what} must be from 0 to 100 percent.`);\n" +
    "    return found;\n" +
    "  }, start = invoice.lines.map((line) => {\n" +
    "    let quantity = line.quantity ?? 1, price = Number(line.price);\n" +
    "    if (!Number.isFinite(quantity) || !Number.isFinite(price)) throw new Error(`“${line.name}” needs a quantity and a price that are numbers.`);\n" +
    "    let full = roundWhole(quantity * price * scale), off = roundWhole(full * percent(line.discountPercent, \"A discount\") / 100) + (line.discount ? toMinor(line.discount, currency) : 0);\n" +
    "    if (Math.abs(off) > Math.abs(full)) throw new Error(`The discount on “${line.name}” is more than its price.`);\n" +
    "    return { line, quantity, price, off, left: full - off };\n" +
    "  }), base = start.map((one) => one.line.noDiscount || one.left < 0 ? 0 : one.left), whole = base.reduce((a, b) => a + b, 0), extra = roundWhole(whole * percent(invoice.discountPercent, \"A discount\") / 100) + (invoice.discount ? toMinor(invoice.discount, currency) : 0);\n" +
    "  if (extra > whole) throw new Error(\"The discount is more than the invoice.\");\n" +
    "  let shares = whole ? shareOut(extra, base) : base.map(() => 0), byTax = /* @__PURE__ */ new Map(), lines = start.map((one, index) => {\n" +
    "    let amount = one.left - shares[index], taxes2 = one.line.taxes ?? invoice.taxes ?? [];\n" +
    "    for (let tax2 of taxes2) if (!tax2?.name || !Number.isFinite(tax2.rate)) throw new Error(\"A tax needs a name and a rate.\");\n" +
    "    let of = (...kinds) => taxes2.filter((tax2) => kinds.includes(tax2.kind ?? \"added\")), inside = of(\"included\").reduce((sum, tax2) => sum + tax2.rate, 0), exactNet = amount / (1 + inside / 100), found = of(\"included\").map((tax2) => [tax2, exactNet * tax2.rate / 100]), net2 = inside ? amount - found.reduce((sum, [, value]) => sum + roundWhole(value), 0) : amount;\n" +
    "    for (let tax2 of of(\"fixed\")) found.push([tax2, tax2.rate * scale * one.quantity]);\n" +
    "    for (let tax2 of of(\"added\")) found.push([tax2, net2 * tax2.rate / 100]);\n" +
    "    let before = net2 + found.reduce((sum, [, value]) => sum + value, 0);\n" +
    "    for (let tax2 of of(\"compound\")) found.push([tax2, before * tax2.rate / 100]);\n" +
    "    for (let tax2 of of(\"withheld\")) found.push([tax2, -net2 * tax2.rate / 100]);\n" +
    "    for (let [tax2, exact] of found) {\n" +
    "      let key = `${tax2.kind ?? \"added\"}|${tax2.name}|${tax2.rate}`, held = byTax.get(key) ?? { tax: tax2, on: 0, exact: 0, rounded: 0, parts: [] };\n" +
    "      held.on += net2, held.exact += exact, held.rounded += roundWhole(exact), held.parts.push({ line: index, exact }), byTax.set(key, held);\n" +
    "    }\n" +
    "    return { name: one.line.name, quantity: one.quantity, price: one.price, discount: one.off + shares[index], net: net2, tax: 0 };\n" +
    "  }), withheld = 0, tax = 0, taxes = [...byTax.values()].map((held) => {\n" +
    "    let amount = invoice.rounding === \"total\" && held.tax.kind !== \"included\" ? roundWhole(held.exact) : held.rounded, parts = amount === held.rounded ? held.parts.map((part) => roundWhole(part.exact)) : shareOut(amount, held.parts.map((part) => Math.abs(part.exact)));\n" +
    "    return held.tax.kind === \"withheld\" ? withheld -= amount : (tax += amount, held.parts.forEach((part, index) => {\n" +
    "      lines[part.line].tax += parts[index];\n" +
    "    })), { name: held.tax.name, rate: held.tax.rate, on: money(held.on), amount: money(amount) };\n" +
    "  }), net = lines.reduce((sum, line) => sum + line.net, 0), total = net + tax;\n" +
    "  return {\n" +
    "    currency,\n" +
    "    taxes,\n" +
    "    net: money(net),\n" +
    "    discount: money(lines.reduce((sum, line) => sum + line.discount, 0)),\n" +
    "    tax: money(tax),\n" +
    "    withheld: money(withheld),\n" +
    "    total: money(total),\n" +
    "    due: money(total - withheld - (invoice.paid ? toMinor(invoice.paid, currency) : 0)),\n" +
    "    lines: lines.map((line) => ({ ...line, discount: money(line.discount), net: money(line.net), tax: money(line.tax), total: money(line.net + line.tax) }))\n" +
    "  };\n" +
    "}\n" +
    "function paymentPlan(total, date, terms = [{ days: 30 }], currency = \"USD\", early) {\n" +
    "  let whole = toMinor(total, currency), left = whole;\n" +
    "  return { parts: (terms.length ? terms : [{ days: 0 }]).map((term, index, all) => {\n" +
    "    let from = term.after === \"month-end\" ? monthEnd(date) : term.after === \"next-month-end\" ? monthEnd(addMonths(`${date.slice(0, 8)}01`, 1)) : date, due = addDays(from, term.days ?? 0);\n" +
    "    if (term.onDay) {\n" +
    "      let same = `${due.slice(0, 8)}01`, at = addMonths(same, 0, term.onDay);\n" +
    "      due = at >= due ? at : addMonths(same, 1, term.onDay);\n" +
    "    }\n" +
    "    let amount = index === all.length - 1 ? left : term.amount !== void 0 ? toMinor(term.amount, currency) : roundWhole(whole * (term.percent ?? 0) / 100);\n" +
    "    if (left -= amount, whole >= 0 && left < 0 || whole < 0 && left > 0) throw new Error(\"The parts come to more than the invoice.\");\n" +
    "    return { due, amount: fromMinor(amount, currency) };\n" +
    "  }), ...early ? { early: { until: addDays(date, early.days), pay: fromMinor(whole - roundWhole(whole * early.percent / 100), currency) } } : {} };\n" +
    "}\n" +
    "function nextNumber(pattern, date, used) {\n" +
    "  let dated = pattern.replace(\"{YYYY}\", date.slice(0, 4)).replace(\"{YY}\", date.slice(2, 4)).replace(\"{MM}\", date.slice(5, 7)), place = /\\{(0+)\\}/.exec(dated);\n" +
    "  if (!place) throw new Error(\"The pattern needs a counter such as {0000}.\");\n" +
    "  let head = dated.slice(0, place.index), tail = dated.slice(place.index + place[0].length), most = used.reduce((top, one) => {\n" +
    "    let body = one.startsWith(head) && one.endsWith(tail) ? one.slice(head.length, one.length - tail.length) : \"\";\n" +
    "    return /^\\d+$/.test(body) ? Math.max(top, Number(body)) : top;\n" +
    "  }, 0);\n" +
    "  return head + String(most + 1).padStart(place[1].length, \"0\") + tail;\n" +
    "}\n" +
    "var billingDates = repeatDays;\n" +
    "function createBooks(setup) {\n" +
    "  let currency = (setup.currency ?? \"USD\").toUpperCase(), money = (minor) => fromMinor(minor, currency), accounts = new Map(setup.accounts.map((account) => [account.code, account]));\n" +
    "  if (accounts.size !== setup.accounts.length) throw new Error(\"Two accounts have the same code.\");\n" +
    "  let kept = [], byId = /* @__PURE__ */ new Map(), closed = setup.closedUntil, same = (a, b) => a.date === b.date && JSON.stringify(a.lines) === JSON.stringify(b.lines), read = (entry) => {\n" +
    "    dayNumber(entry.date);\n" +
    "    let lines = entry.lines.map((line) => {\n" +
    "      if (!accounts.has(line.account)) throw new Error(`There is no account “${line.account}”.`);\n" +
    "      let debit = toMinor(line.debit ?? 0, currency), credit = toMinor(line.credit ?? 0, currency);\n" +
    "      if (debit < 0 || credit < 0 || debit && credit) throw new Error(\"A line has either a debit or a credit, and neither is below zero.\");\n" +
    "      return { account: line.account, amount: debit - credit, ...line.party ? { party: line.party } : {} };\n" +
    "    }).filter((line) => line.amount), off = lines.reduce((sum, line) => sum + line.amount, 0);\n" +
    "    if (lines.length < 2) throw new Error(`Entry ${entry.id} needs two lines or more with an amount.`);\n" +
    "    if (off) throw new Error(`Entry ${entry.id} does not balance: debits and credits differ by ${money(Math.abs(off))} ${currency}.`);\n" +
    "    return { id: entry.id, date: entry.date, note: entry.note ?? \"\", lines, ...entry.undoes ? { undoes: entry.undoes } : {} };\n" +
    "  }, add = (entry, opening = !1) => {\n" +
    "    if (!entry.id) throw new Error(\"An entry needs an id, so sending it twice counts it once.\");\n" +
    "    let one = read(entry), before = byId.get(entry.id);\n" +
    "    if (before) {\n" +
    "      if (same(before, one)) return before;\n" +
    "      throw new Error(`Entry ${entry.id} is already in the books with other figures. Take it back and post a new one.`);\n" +
    "    }\n" +
    "    if (!opening && closed && one.date <= closed) throw new Error(`The books are closed up to ${closed}.`);\n" +
    "    return kept.push(one), byId.set(one.id, one), one;\n" +
    "  };\n" +
    "  setup.entries?.forEach((entry) => add(entry, !0));\n" +
    "  let sums = (from, to) => {\n" +
    "    let out2 = /* @__PURE__ */ new Map();\n" +
    "    for (let entry of kept) if ((!from || entry.date >= from) && (!to || entry.date <= to)) for (let line of entry.lines) {\n" +
    "      let at = out2.get(line.account) ?? { debit: 0, credit: 0 };\n" +
    "      line.amount > 0 ? at.debit += line.amount : at.credit -= line.amount, out2.set(line.account, at);\n" +
    "    }\n" +
    "    return out2;\n" +
    "  }, side = (kind, from, to) => {\n" +
    "    let found = sums(from, to), sign = kind === \"asset\" || kind === \"expense\" ? 1 : -1, rows = setup.accounts.filter((account) => account.kind === kind && found.has(account.code)).map((account) => {\n" +
    "      let { debit, credit } = found.get(account.code);\n" +
    "      return { code: account.code, name: account.name, minor: sign * (debit - credit) };\n" +
    "    });\n" +
    "    return { rows: rows.filter((row) => row.minor).map(({ minor, ...row }) => ({ ...row, amount: money(minor) })), total: rows.reduce((sum, row) => sum + row.minor, 0) };\n" +
    "  }, out = (entry) => ({ id: entry.id, date: entry.date, note: entry.note, ...entry.undoes ? { undoes: entry.undoes } : {}, lines: entry.lines.map((line) => ({ account: line.account, ...line.amount > 0 ? { debit: money(line.amount) } : { credit: money(-line.amount) }, ...line.party ? { party: line.party } : {} })) });\n" +
    "  return {\n" +
    "    post: (entry) => out(add(entry)),\n" +
    "    /** Takes an entry back with one that is its opposite. The first stays readable. */\n" +
    "    undo(id, date, undoId = `${id}-undone`) {\n" +
    "      let one = byId.get(id);\n" +
    "      if (!one) throw new Error(`There is no entry ${id}.`);\n" +
    "      let earlier = kept.find((entry) => entry.undoes === id);\n" +
    "      if (earlier) return out(earlier);\n" +
    "      if (one.undoes) throw new Error(\"This entry already takes another one back.\");\n" +
    "      return out(add({ id: undoId, date, note: `Takes back ${id}`, undoes: id, lines: one.lines.map((line) => ({ account: line.account, ...line.amount > 0 ? { credit: money(line.amount) } : { debit: money(-line.amount) }, ...line.party ? { party: line.party } : {} })) }));\n" +
    "    },\n" +
    "    close(until) {\n" +
    "      if (dayNumber(until), closed && until < closed) throw new Error(`The books are already closed up to ${closed}.`);\n" +
    "      closed = until;\n" +
    "    },\n" +
    "    closedUntil: () => closed,\n" +
    "    entries: () => kept.map(out),\n" +
    "    account(code, from, to) {\n" +
    "      let balance = 0;\n" +
    "      return { rows: kept.filter((entry) => !to || entry.date <= to).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).flatMap((entry) => entry.lines.filter((line) => line.account === code).map((line) => (balance += line.amount, { date: entry.date, entry: entry.id, note: entry.note, amount: money(line.amount), balance: money(balance) }))).filter((row) => !from || row.date >= from), balance: money(balance) };\n" +
    "    },\n" +
    "    trialBalance(from, to) {\n" +
    "      let rows = [...sums(from, to)].map(([code, { debit: debit2, credit: credit2 }]) => ({ code, name: accounts.get(code).name, debit: money(Math.max(debit2 - credit2, 0)), credit: money(Math.max(credit2 - debit2, 0)), net: debit2 - credit2 })).sort((a, b) => a.code < b.code ? -1 : 1), debit = rows.reduce((sum, row) => sum + Math.max(row.net, 0), 0), credit = rows.reduce((sum, row) => sum + Math.max(-row.net, 0), 0);\n" +
    "      return { rows: rows.map(({ net, ...row }) => row), debit: money(debit), credit: money(credit), balanced: debit === credit };\n" +
    "    },\n" +
    "    profitAndLoss(from, to) {\n" +
    "      let income = side(\"income\", from, to), expense = side(\"expense\", from, to);\n" +
    "      return { income: income.rows, expense: expense.rows, totalIncome: money(income.total), totalExpense: money(expense.total), profit: money(income.total - expense.total) };\n" +
    "    },\n" +
    "    /** What is owned and owed on a day. The result so far stands in equity, so the two sides are always equal. */\n" +
    "    balanceSheet(at) {\n" +
    "      let assets = side(\"asset\", void 0, at), liabilities = side(\"liability\", void 0, at), equity = side(\"equity\", void 0, at), result = side(\"income\", void 0, at).total - side(\"expense\", void 0, at).total;\n" +
    "      return { assets: assets.rows, liabilities: liabilities.rows, equity: [...equity.rows, ...result ? [{ code: \"\", name: \"Result so far\", amount: money(result) }] : []], totalAssets: money(assets.total), totalOwedAndOwn: money(liabilities.total + equity.total + result), balanced: assets.total === liabilities.total + equity.total + result };\n" +
    "    },\n" +
    "    /** Where money came from and went, by the other account of each entry. Mark cash and bank accounts with cash: true. */\n" +
    "    cashFlow(from, to) {\n" +
    "      let isCash = (code) => accounts.get(code).cash === !0, by = /* @__PURE__ */ new Map(), opening = 0, change = 0;\n" +
    "      for (let entry of kept) for (let line of entry.lines)\n" +
    "        isCash(line.account) ? from && entry.date < from ? opening += line.amount : (!to || entry.date <= to) && (change += line.amount) : entry.lines.some((other) => isCash(other.account)) && (!from || entry.date >= from) && (!to || entry.date <= to) && by.set(line.account, (by.get(line.account) ?? 0) - line.amount);\n" +
    "      return { opening: money(opening), rows: [...by].filter(([, amount]) => amount).map(([code, amount]) => ({ code, name: accounts.get(code).name, amount: money(amount) })), change: money(change), closing: money(opening + change) };\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "function agedDebts(items, at, steps = [30, 60, 90], currency = \"USD\") {\n" +
    "  let labels = [\"Not due\", ...steps.map((step, index) => `${index ? steps[index - 1] + 1 : 1}-${step}`), `Over ${steps.at(-1)}`], rows = /* @__PURE__ */ new Map();\n" +
    "  for (let item of items) {\n" +
    "    let left = toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency);\n" +
    "    if (!left) continue;\n" +
    "    let late = daysBetween(item.due ?? item.date, at), column = late <= 0 ? 0 : 1 + (steps.findIndex((step) => late <= step) + 1 || steps.length + 1) - 1, row = rows.get(item.party) ?? labels.map(() => 0);\n" +
    "    row[column] += left, rows.set(item.party, row);\n" +
    "  }\n" +
    "  let all = [...rows].map(([party, row]) => ({ party, row, total: row.reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);\n" +
    "  return { columns: labels, rows: all.map(({ party, row, total }) => ({ party, amounts: row.map((value) => fromMinor(value, currency)), total: fromMinor(total, currency) })), totals: labels.map((_, index) => fromMinor(all.reduce((sum, one) => sum + one.row[index], 0), currency)), total: fromMinor(all.reduce((sum, one) => sum + one.total, 0), currency) };\n" +
    "}\n" +
    "function spreadPayment(amount, items, named = [], currency = \"USD\") {\n" +
    "  let left = toMinor(amount, currency), order = [...items].sort((a, b) => Number(named.includes(b.id)) - Number(named.includes(a.id)) || dayNumber(a.due ?? a.date) - dayNumber(b.due ?? b.date)), parts = [];\n" +
    "  for (let item of order) {\n" +
    "    let open = toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), put = Math.min(open, left);\n" +
    "    put > 0 && (left -= put, parts.push({ id: item.id, amount: fromMinor(put, currency), settled: put === open }));\n" +
    "  }\n" +
    "  return { parts, credit: fromMinor(left, currency) };\n" +
    "}\n" +
    "var plain = (text) => text.normalize(\"NFKD\").replace(/\\p{M}/gu, \"\").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, \" \").trim();\n" +
    "function matchBank(lines, items, options = {}) {\n" +
    "  let days = options.days ?? 45, currency = options.currency ?? \"USD\", open = items.map((item) => ({ item, left: toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), words: plain(item.party).split(\" \").filter((word) => word.length > 2), refs: [item.id, item.ref ?? \"\"].map(plain).filter((ref) => ref.length > 2) })), byAmount = /* @__PURE__ */ new Map();\n" +
    "  for (let one of open) byAmount.set(one.left, [...byAmount.get(one.left) ?? [], one]);\n" +
    "  let taken = /* @__PURE__ */ new Set(), matched = [], unsure = [], waiting = [], evidence = (line, one) => {\n" +
    "    let text = ` ${plain(line.text ?? \"\")} `, ref = one.refs.some((name) => text.includes(` ${name} `)), named = one.words.length > 0 && one.words.filter((word) => text.includes(` ${word} `)).length * 2 >= one.words.length;\n" +
    "    return { score: (ref ? 4 : 0) + (named ? 2 : 0), why: ref ? \"its number is in the text\" : named ? \"the name is in the text\" : \"the only one with this amount\" };\n" +
    "  }, take = (line, ones, why) => {\n" +
    "    ones.forEach((one) => taken.add(one.item.id)), matched.push({ line: line.id, items: ones.map((one) => one.item.id), why });\n" +
    "  }, near = (line) => (byAmount.get(toMinor(line.amount, currency)) ?? []).filter((one) => !taken.has(one.item.id) && Math.abs(daysBetween(one.item.date, line.date)) <= days);\n" +
    "  for (let line of lines) {\n" +
    "    let found = near(line).map((one) => ({ one, ...evidence(line, one) })).filter((one) => one.score).sort((a, b) => b.score - a.score);\n" +
    "    found.length && found[0].score > (found[1]?.score ?? 0) ? take(line, [found[0].one], found[0].why) : waiting.push(line);\n" +
    "  }\n" +
    "  let wanted = /* @__PURE__ */ new Map();\n" +
    "  for (let line of waiting) {\n" +
    "    let amount = toMinor(line.amount, currency);\n" +
    "    wanted.set(amount, (wanted.get(amount) ?? 0) + 1);\n" +
    "  }\n" +
    "  let unmatched = [];\n" +
    "  for (let line of waiting) {\n" +
    "    let amount = toMinor(line.amount, currency), found = near(line);\n" +
    "    if (found.length === 1 && wanted.get(amount) === 1) {\n" +
    "      take(line, found, \"the only one with this amount\");\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (found.length) {\n" +
    "      unsure.push({ line: line.id, could: found.map((one) => one.item.id), why: \"the same amount fits more than one\" });\n" +
    "      continue;\n" +
    "    }\n" +
    "    let text = ` ${plain(line.text ?? \"\")} `, parties = /* @__PURE__ */ new Map();\n" +
    "    for (let one of open) !taken.has(one.item.id) && Math.sign(one.left) === Math.sign(amount) && one.words.some((word) => text.includes(` ${word} `)) && parties.set(one.item.party, [...parties.get(one.item.party) ?? [], one]);\n" +
    "    let sets = [];\n" +
    "    for (let group of parties.values()) {\n" +
    "      let some = group.slice(0, 16), look = (at, left, chosen) => {\n" +
    "        if (!(sets.length > 1)) {\n" +
    "          if (!left && chosen.length > 1) {\n" +
    "            sets.push(chosen);\n" +
    "            return;\n" +
    "          }\n" +
    "          at >= some.length || chosen.length >= 6 || (Math.abs(some[at].left) <= Math.abs(left) && look(at + 1, left - some[at].left, [...chosen, some[at]]), look(at + 1, left, chosen));\n" +
    "        }\n" +
    "      };\n" +
    "      look(0, amount, []);\n" +
    "    }\n" +
    "    sets.length === 1 ? take(line, sets[0], \"together they come to this amount\") : sets.length ? unsure.push({ line: line.id, could: [...new Set(sets.flat().map((one) => one.item.id))], why: \"more than one set comes to this amount\" }) : unmatched.push(line.id);\n" +
    "  }\n" +
    "  return { matched, unsure, unmatched, open: open.filter((one) => !taken.has(one.item.id)).map((one) => one.item.id) };\n" +
    "}\n" +
    "function depreciation(asset) {\n" +
    "  let { years } = asset, currency = asset.currency ?? \"USD\", cost = toMinor(asset.cost, currency), floor = toMinor(asset.left ?? 0, currency), method = asset.method ?? \"straight\";\n" +
    "  if (!Number.isInteger(years) || years < 1 || years > 100) throw new Error(\"The life must be a whole number of years, from 1 to 100.\");\n" +
    "  if (floor > cost || floor < 0) throw new Error(\"What is left at the end must be between nothing and the cost.\");\n" +
    "  let ends = asset.yearEnds ?? 12, month = Number(asset.start.slice(5, 7)), first = (ends - month + 12) % 12 + 1, digitsSum = years * (years + 1) / 2, factor = (asset.rate ?? 200) / 100 / years, whole = [];\n" +
    "  for (let year = 0, value2 = cost; year < years; year += 1) {\n" +
    "    let straight = (value2 - floor) / (years - year), loss = method === \"straight\" ? (cost - floor) / years : method === \"years-digits\" ? (cost - floor) * (years - year) / digitsSum : year === years - 1 ? value2 - floor : Math.min(Math.max(value2 * factor, straight), value2 - floor);\n" +
    "    whole.push(loss), value2 -= loss;\n" +
    "  }\n" +
    "  let rows = [], value = cost, exact = 0, firstEnd = monthEnd(addMonths(`${asset.start.slice(0, 8)}01`, first - 1));\n" +
    "  for (let index = 0; index <= years && value > floor; index += 1) {\n" +
    "    exact += (index ? whole[index - 1] * (12 - first) / 12 : 0) + (index < years ? whole[index] * first / 12 : 0);\n" +
    "    let now = Math.max(index === years || first === 12 && index === years - 1 ? floor : cost - roundWhole(exact), floor);\n" +
    "    rows.push({ ends: monthEnd(addMonths(firstEnd, index * 12)), loss: fromMinor(value - now, currency), value: fromMinor(now, currency) }), value = now;\n" +
    "  }\n" +
    "  return rows;\n" +
    "}\n" +
    "function loanPlan(loan) {\n" +
    "  let currency = loan.currency ?? \"USD\", rate = loan.yearlyRate / 1200, amount = toMinor(loan.amount, currency);\n" +
    "  if (!(amount > 0) || !(loan.yearlyRate >= 0) || !Number.isInteger(loan.months) || loan.months < 1 || loan.months > 1200) throw new Error(\"A loan needs an amount above zero, a rate of zero or more, and 1 to 1200 months.\");\n" +
    "  let payment = roundWhole(rate ? amount * rate / (1 - (1 + rate) ** -loan.months) : amount / loan.months), extra = toMinor(loan.extra ?? 0, currency), rows = [], left = amount, interestSum = 0;\n" +
    "  for (let month = 1; left > 0 && month <= loan.months; month += 1) {\n" +
    "    let interest = roundWhole(left * rate), pay = month === loan.months ? left + interest : Math.min(payment + extra, left + interest);\n" +
    "    left -= pay - interest, interestSum += interest, rows.push({ date: addMonths(loan.start, month), payment: fromMinor(pay, currency), interest: fromMinor(interest, currency), principal: fromMinor(pay - interest, currency), left: fromMinor(left, currency) });\n" +
    "  }\n" +
    "  return { payment: fromMinor(payment, currency), interest: fromMinor(interestSum, currency), paid: fromMinor(amount + interestSum, currency), months: rows.length, rows };\n" +
    "}\n" +
    "var rateDifference = (amount, invoiceRate, paidRate, currency = \"USD\") => fromMinor(toMinor(amount * paidRate, currency) - toMinor(amount * invoiceRate, currency), currency);\n" },
  'xroga-stock': { global: 'xrogaStock', names: ["StockProblem","abcClasses","createStock","explodeParts","landedCost","planParts","reorder","useBy"], body:
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "function workCalendar(week = {}) {\n" +
    "  let open = new Set((week.workdays?.length ? week.workdays : [1, 2, 3, 4, 5]).map(weekdayNumber)), closed = new Set((week.holidays ?? []).map((day) => dayText(dayNumber(day)))), isWorkday = (day) => open.has(weekday(day)) && !closed.has(day), step = (day, by) => {\n" +
    "    let at = dayNumber(day);\n" +
    "    for (let tries = 0; tries < 4e3; tries += 1)\n" +
    "      if (at += by, isWorkday(dayText(at))) return dayText(at);\n" +
    "    throw new Error(\"There is no work day in the next ten years: check the work days and holidays.\");\n" +
    "  }, next = (day) => isWorkday(dayText(dayNumber(day))) ? dayText(dayNumber(day)) : step(day, 1);\n" +
    "  return {\n" +
    "    isWorkday,\n" +
    "    next,\n" +
    "    /** Work days on from a day. Zero gives the day itself, or the first work day after it. */\n" +
    "    add(day, days) {\n" +
    "      let at = days < 0 ? day : next(day);\n" +
    "      for (let left = Math.abs(Math.trunc(days)); left > 0; left -= 1) at = step(at, days < 0 ? -1 : 1);\n" +
    "      return at;\n" +
    "    },\n" +
    "    /** Work days from one day to another, both counted. */\n" +
    "    count(from, to) {\n" +
    "      let total = 0;\n" +
    "      for (let at = dayNumber(from); at <= dayNumber(to); at += 1) isWorkday(dayText(at)) && (total += 1);\n" +
    "      return total;\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "\n" +
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`“${currency}” is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
    "    }\n" +
    "    digits.set(code, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "var roundWhole = (value) => {\n" +
    "  let near2 = Number(Math.abs(value).toPrecision(15));\n" +
    "  return Math.round(near2) * (value < 0 ? -1 : 1) || 0;\n" +
    "};\n" +
    "function toMinor(amount, currency) {\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`“${amount}” is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "function shareOut(total, weights) {\n" +
    "  if (!weights.length) return [];\n" +
    "  if (weights.some((weight) => !(weight >= 0))) throw new Error(\"A share cannot be negative.\");\n" +
    "  let sum = weights.reduce((a, b) => a + b, 0), sign = total < 0 ? -1 : 1, whole = Math.abs(total), exact = weights.map((weight) => sum ? whole * (weight / sum) : whole / weights.length), parts = exact.map((part) => Math.floor(Number(part.toPrecision(15)))), left = whole - parts.reduce((a, b) => a + b, 0), order = exact.map((part, index) => [part - parts[index], index]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);\n" +
    "  for (let at = 0; left > 0; at = (at + 1) % order.length, left -= 1) parts[order[at][1]] += 1;\n" +
    "  return parts.map((part) => part * sign || 0);\n" +
    "}\n" +
    "\n" +
    "var near = (value) => Number(value.toFixed(6)) || 0, StockProblem = class extends Error {\n" +
    "  constructor(message, short = 0) {\n" +
    "    super(message);\n" +
    "    this.short = short;\n" +
    "    this.name = \"StockProblem\";\n" +
    "  }\n" +
    "  short;\n" +
    "};\n" +
    "function createStock(setup = {}) {\n" +
    "  let method = setup.method ?? \"fifo\", layers = /* @__PURE__ */ new Map(), done = /* @__PURE__ */ new Map(), moves = [], held = /* @__PURE__ */ new Map(), serials = /* @__PURE__ */ new Map(), key = (item, place = \"main\") => `${place}\u0001${item}`, at = (item, place) => layers.get(key(item, place)) ?? [], sum = (list) => near(list.reduce((total, layer) => total + layer.quantity, 0)), onHand = (item, place) => place !== void 0 ? sum(at(item, place)) : near([...layers].filter(([name]) => name.endsWith(`\u0001${item}`)).reduce((total, [, list]) => total + sum(list), 0)), promised = (item, place) => near([...held.values()].filter((one) => one.item === item && (place === void 0 || one.place === place)).reduce((total, one) => total + one.quantity, 0)), available = (item, place) => near(onHand(item, place) - promised(item, place)), need = (quantity) => {\n" +
    "    if (!(typeof quantity == \"number\" && Number.isFinite(quantity) && quantity > 0)) throw new StockProblem(\"A move needs a quantity above zero.\");\n" +
    "    return near(quantity);\n" +
    "  }, put = (item, place, added) => {\n" +
    "    let list = [...at(item, place), ...added];\n" +
    "    if (method === \"average\") {\n" +
    "      let units = sum(list), cost = units ? list.reduce((total, layer) => total + layer.quantity * layer.cost, 0) / units : 0;\n" +
    "      for (let layer of list) layer.cost = cost;\n" +
    "    }\n" +
    "    layers.set(key(item, place), list);\n" +
    "  }, take = (move, quantity) => {\n" +
    "    let list = at(move.item, move.place), usable = list.filter((layer) => (!move.batch || layer.batch === move.batch) && (!move.serials?.length || layer.serial !== void 0 && move.serials.includes(layer.serial)) && (move.allowExpired || !layer.expires || layer.expires >= move.day)), spoiled = sum(list) - sum(usable) > 0 && !move.batch && !move.serials?.length;\n" +
    "    if (move.serials?.length && sum(usable) !== quantity) throw new StockProblem(`Not all of these serial numbers are in ${move.place ?? \"main\"}.`);\n" +
    "    if (sum(usable) < quantity) throw new StockProblem(`There are ${sum(usable)} of ${move.item} in ${move.place ?? \"main\"}${spoiled ? \" that have not expired\" : \"\"}, and ${quantity} were asked for.`, near(quantity - sum(usable)));\n" +
    "    let turn = method === \"lifo\" ? -1 : 1, order = [...usable].sort((a, b) => (a.expires ?? \"9999\").localeCompare(b.expires ?? \"9999\") || turn * (a.day.localeCompare(b.day) || list.indexOf(a) - list.indexOf(b))), out = [], left = quantity;\n" +
    "    for (let layer of order) {\n" +
    "      if (left <= 0) break;\n" +
    "      let part = near(Math.min(left, layer.quantity));\n" +
    "      layer.quantity = near(layer.quantity - part), left = near(left - part), out.push({ ...layer, quantity: part });\n" +
    "    }\n" +
    "    return layers.set(key(move.item, move.place), list.filter((layer) => layer.quantity > 0)), out;\n" +
    "  }, apply = (move) => {\n" +
    "    if (!move.id || !move.item) throw new StockProblem(\"A move needs an id and an item.\");\n" +
    "    let text = JSON.stringify({ ...move, reservation: void 0 }), before = done.get(move.id);\n" +
    "    if (before) {\n" +
    "      if (before.move === text) return before.result;\n" +
    "      throw new StockProblem(`Move ${move.id} was already made with other figures.`);\n" +
    "    }\n" +
    "    let taken = [], quantity = 0;\n" +
    "    if (move.kind === \"in\") {\n" +
    "      if (quantity = need(move.quantity), !(typeof move.cost == \"number\" && move.cost >= 0)) throw new StockProblem(\"Goods that come in need their cost for one unit.\");\n" +
    "      if (move.serials?.length) {\n" +
    "        if (move.serials.length !== quantity || new Set(move.serials).size !== quantity) throw new StockProblem(\"Give one different serial number for each unit.\");\n" +
    "        for (let serial of move.serials) if (serials.has(`${move.item}\u0001${serial}`)) throw new StockProblem(`Serial number ${serial} is already in stock.`);\n" +
    "        for (let serial of move.serials) serials.set(`${move.item}\u0001${serial}`, move.id);\n" +
    "      }\n" +
    "      let one = { cost: move.cost, day: move.day, ...move.batch ? { batch: move.batch } : {}, ...move.expires ? { expires: move.expires } : {} };\n" +
    "      taken = move.serials?.length ? move.serials.map((serial) => ({ ...one, quantity: 1, serial })) : [{ ...one, quantity }], put(move.item, move.place, taken.map((layer) => ({ ...layer })));\n" +
    "    } else if (move.kind === \"out\" || move.kind === \"transfer\") {\n" +
    "      quantity = need(move.quantity ?? move.serials?.length);\n" +
    "      let own = move.reservation ? held.get(move.reservation) : void 0;\n" +
    "      if (move.reservation && (!own || own.item !== move.item || own.place !== (move.place ?? \"main\"))) throw new StockProblem(`There is no reservation ${move.reservation} for this.`);\n" +
    "      let free = near(available(move.item, move.place ?? \"main\") + Math.min(own?.quantity ?? 0, quantity));\n" +
    "      if (free < quantity && onHand(move.item, move.place ?? \"main\") >= quantity) throw new StockProblem(`Only ${Math.max(free, 0)} of ${move.item} are free; the rest is promised.`, near(quantity - free));\n" +
    "      if (move.kind === \"transfer\" && (!move.to || move.to === (move.place ?? \"main\"))) throw new StockProblem(\"A transfer needs another place to go to.\");\n" +
    "      if (taken = take(move, quantity), own && (own.quantity = near(own.quantity - quantity), own.quantity <= 0 && held.delete(own.id)), move.kind === \"transfer\") put(move.item, move.to, taken.map((layer) => ({ ...layer })));\n" +
    "      else for (let layer of taken) layer.serial && serials.delete(`${move.item}\u0001${layer.serial}`);\n" +
    "    } else {\n" +
    "      if (!(typeof move.quantity == \"number\" && move.quantity >= 0)) throw new StockProblem(\"A count needs the quantity that was found.\");\n" +
    "      let now = onHand(move.item, move.place ?? \"main\"), list = at(move.item, move.place);\n" +
    "      if (quantity = near(move.quantity - now), quantity < 0) {\n" +
    "        taken = take({ ...move, allowExpired: !0 }, -quantity);\n" +
    "        for (let layer of taken) layer.serial && serials.delete(`${move.item}\u0001${layer.serial}`);\n" +
    "      } else if (quantity > 0) {\n" +
    "        let cost = move.cost ?? (now ? list.reduce((total, layer) => total + layer.quantity * layer.cost, 0) / now : 0);\n" +
    "        taken = [{ quantity, cost, day: move.day }], put(move.item, move.place, taken.map((layer) => ({ ...layer })));\n" +
    "      }\n" +
    "    }\n" +
    "    let result = { id: move.id, item: move.item, quantity, cost: near(taken.reduce((total, layer) => total + layer.quantity * layer.cost, 0)), taken: taken.map(({ quantity: units, cost, batch, serial }) => ({ quantity: units, cost: near(cost), ...batch ? { batch } : {}, ...serial ? { serial } : {} })) };\n" +
    "    return done.set(move.id, { move: text, result }), moves.push(JSON.parse(text)), result;\n" +
    "  }, reserve = (id, item, quantity, place = \"main\") => {\n" +
    "    let before = held.get(id), wanted = need(quantity);\n" +
    "    if (before && (before.item !== item || before.place !== place)) throw new StockProblem(`Reservation ${id} is for something else.`);\n" +
    "    let free = near(available(item, place) + (before?.quantity ?? 0));\n" +
    "    if (free < wanted) throw new StockProblem(`Only ${Math.max(free, 0)} of ${item} are free in ${place}.`, near(wanted - free));\n" +
    "    held.set(id, { id, item, place, quantity: wanted });\n" +
    "  };\n" +
    "  return setup.moves?.forEach((move) => apply({ ...move, reservation: void 0 })), setup.reservations?.forEach((one) => reserve(one.id, one.item, one.quantity, one.place)), {\n" +
    "    move: apply,\n" +
    "    reserve,\n" +
    "    release: (id) => held.delete(id),\n" +
    "    onHand,\n" +
    "    promised,\n" +
    "    available,\n" +
    "    /** What the goods on hand cost, in all or for one item or place. */\n" +
    "    value: (item, place) => near([...layers].filter(([name]) => {\n" +
    "      let [where, what] = name.split(\"\u0001\");\n" +
    "      return (!item || what === item) && (!place || where === place);\n" +
    "    }).reduce((total, [, list]) => total + list.reduce((part, layer) => part + layer.quantity * layer.cost, 0), 0)),\n" +
    "    /** Batches and serial numbers on hand, with what is expired or soon will be. */\n" +
    "    batches: (day, within = 30) => [...layers].flatMap(([name, list]) => {\n" +
    "      let [place, item] = name.split(\"\u0001\");\n" +
    "      return list.filter((layer) => layer.batch || layer.serial || layer.expires).map((layer) => ({ item, place, quantity: layer.quantity, ...layer.batch ? { batch: layer.batch } : {}, ...layer.serial ? { serial: layer.serial } : {}, ...layer.expires ? { expires: layer.expires, state: layer.expires < day ? \"expired\" : daysBetween(day, layer.expires) <= within ? \"soon\" : \"good\" } : {} }));\n" +
    "    }),\n" +
    "    /** How long the goods on hand have been lying there. */\n" +
    "    ages: (day, steps = [30, 60, 90]) => [...layers].filter(([, list]) => list.length).map(([name, list]) => {\n" +
    "      let [place, item] = name.split(\"\u0001\"), amounts = [...steps.map(() => 0), 0];\n" +
    "      for (let layer of list) {\n" +
    "        let step = steps.findIndex((most) => daysBetween(layer.day, day) <= most);\n" +
    "        amounts[step < 0 ? steps.length : step] += layer.quantity;\n" +
    "      }\n" +
    "      return { item, place, amounts: amounts.map(near) };\n" +
    "    }),\n" +
    "    /** Every place a batch or a serial number has been. */\n" +
    "    trace: (mark) => moves.filter((move) => move.batch === mark || move.serials?.includes(mark) || done.get(move.id).result.taken.some((part) => part.batch === mark || part.serial === mark)),\n" +
    "    moves: () => moves.map((move) => ({ ...move })),\n" +
    "    reservations: () => [...held.values()].map((one) => ({ ...one }))\n" +
    "  };\n" +
    "}\n" +
    "function reorder(items) {\n" +
    "  return items.map((one) => {\n" +
    "    if (!(one.days > 0)) throw new Error(`“${one.item}” needs the number of days its use was counted over.`);\n" +
    "    let daily = one.used / one.days, level = near(daily * one.lead + (one.safety ?? 0)), expected = near(one.onHand + (one.coming ?? 0) - (one.promised ?? 0)), pack = one.pack && one.pack > 0 ? one.pack : 1, wanted = expected <= level ? Math.max(level + daily * (one.cover ?? 30) - expected, one.least ?? 0) : 0;\n" +
    "    return { item: one.item, daily: near(daily), level, expected, order: near(Math.ceil(near(wanted / pack)) * pack), daysLeft: daily > 0 ? Math.floor(near(Math.max(one.onHand - (one.promised ?? 0), 0) / daily)) : null, urgent: daily > 0 && expected < daily * one.lead };\n" +
    "  });\n" +
    "}\n" +
    "function abcClasses(items, a = 80, b = 95) {\n" +
    "  let all = items.reduce((total, one) => total + one.value, 0), before = 0;\n" +
    "  return [...items].sort((x, y) => y.value - x.value).map((one) => {\n" +
    "    let share = all ? before / all * 100 : 100;\n" +
    "    return before += one.value, { ...one, share: all ? Number((one.value / all * 100).toFixed(2)) : 0, class: share < a ? \"A\" : share < b ? \"B\" : \"C\" };\n" +
    "  });\n" +
    "}\n" +
    "function landedCost(lines, charges, by = \"value\", currency = \"USD\") {\n" +
    "  let parts = shareOut(toMinor(charges, currency), lines.map((line) => by === \"value\" ? line.quantity * line.cost : by === \"quantity\" ? line.quantity : line.quantity * (line.weight ?? 0)));\n" +
    "  return lines.map((line, index) => ({ item: line.item, charge: fromMinor(parts[index], currency), cost: near(line.cost + fromMinor(parts[index], currency) / line.quantity) }));\n" +
    "}\n" +
    "function buildOrder(recipes, wanted) {\n" +
    "  let out = [], state = /* @__PURE__ */ new Map(), visit = (item, path) => {\n" +
    "    if (state.get(item) !== 2) {\n" +
    "      if (state.get(item) === 1) throw new Error(`${[...path.slice(path.indexOf(item)), item].join(\" → \")}: a product cannot need itself.`);\n" +
    "      state.set(item, 1);\n" +
    "      for (let part of recipes[item]?.parts ?? []) {\n" +
    "        if (!(part.quantity > 0)) throw new Error(`“${part.item}” in “${item}” needs a quantity above zero.`);\n" +
    "        visit(part.item, [...path, item]);\n" +
    "      }\n" +
    "      state.set(item, 2), out.push(item);\n" +
    "    }\n" +
    "  };\n" +
    "  return wanted.forEach((item) => visit(item, [])), out;\n" +
    "}\n" +
    "function explodeParts(recipes, item, quantity = 1, costs = {}) {\n" +
    "  let order = buildOrder(recipes, [item]).reverse(), need = /* @__PURE__ */ new Map([[item, quantity]]), cost = /* @__PURE__ */ new Map(), missing = [];\n" +
    "  for (let one of order) {\n" +
    "    let recipe = recipes[one], units = need.get(one) ?? 0;\n" +
    "    if (recipe) for (let part of recipe.parts) need.set(part.item, near((need.get(part.item) ?? 0) + units / (recipe.makes ?? 1) * part.quantity / (1 - (part.scrap ?? 0))));\n" +
    "  }\n" +
    "  for (let one of [...order].reverse()) {\n" +
    "    let recipe = recipes[one];\n" +
    "    !recipe && costs[one] === void 0 && missing.push(one), cost.set(one, recipe ? ((recipe.cost ?? 0) + recipe.parts.reduce((total, part) => total + part.quantity / (1 - (part.scrap ?? 0)) * (cost.get(part.item) ?? 0), 0)) / (recipe.makes ?? 1) : costs[one] ?? 0);\n" +
    "  }\n" +
    "  return { buy: order.filter((one) => !recipes[one]).map((one) => ({ item: one, quantity: need.get(one) })), make: order.filter((one) => recipes[one]).map((one) => ({ item: one, quantity: need.get(one) })), unitCost: near(cost.get(item)), ...missing.length ? { noCostFor: missing } : {} };\n" +
    "}\n" +
    "function planParts(ask) {\n" +
    "  let calendar = workCalendar(ask), needs = /* @__PURE__ */ new Map(), stock = new Map(Object.entries(ask.stock ?? {})), coming = (ask.coming ?? []).map((one) => ({ ...one }));\n" +
    "  for (let order of ask.orders) {\n" +
    "    if (!(order.quantity > 0)) throw new Error(\"An order needs a quantity above zero.\");\n" +
    "    needs.set(order.item, [...needs.get(order.item) ?? [], { quantity: order.quantity, by: order.by, for: order.item }]);\n" +
    "  }\n" +
    "  let out = [];\n" +
    "  for (let item of buildOrder(ask.recipes, ask.orders.map((order) => order.item)).reverse()) {\n" +
    "    let recipe = ask.recipes[item], merged = /* @__PURE__ */ new Map();\n" +
    "    for (let need of needs.get(item) ?? []) merged.set(need.by, near((merged.get(need.by) ?? 0) + need.quantity));\n" +
    "    for (let [by, wanted] of [...merged].sort(([a], [b]) => a.localeCompare(b))) {\n" +
    "      let left = wanted, use = near(Math.min(stock.get(item) ?? 0, left));\n" +
    "      stock.set(item, near((stock.get(item) ?? 0) - use)), left = near(left - use);\n" +
    "      for (let one of coming) if (left > 0 && one.item === item && one.on <= by && one.quantity > 0) {\n" +
    "        let part = Math.min(one.quantity, left);\n" +
    "        one.quantity = near(one.quantity - part), left = near(left - part);\n" +
    "      }\n" +
    "      if (left <= 0) continue;\n" +
    "      let makes = recipe?.makes ?? 1, quantity = recipe ? near(Math.ceil(near(left / makes)) * makes) : left;\n" +
    "      quantity > left && stock.set(item, near((stock.get(item) ?? 0) + quantity - left));\n" +
    "      let start = calendar.add(by, -(recipe ? recipe.days ?? 0 : ask.lead?.[item] ?? 0));\n" +
    "      out.push({ item, do: recipe ? \"make\" : \"buy\", quantity, start, by, late: start < ask.today });\n" +
    "      for (let part of recipe?.parts ?? []) needs.set(part.item, [...needs.get(part.item) ?? [], { quantity: near(quantity / makes * part.quantity / (1 - (part.scrap ?? 0))), by: start, for: item }]);\n" +
    "    }\n" +
    "  }\n" +
    "  return out.sort((a, b) => a.start.localeCompare(b.start));\n" +
    "}\n" +
    "var useBy = (day, shelfDays) => addDays(day, shelfDays);\n" },
  'xroga-booking': { global: 'xrogaBooking', names: ["calendarFile","createBookings","freeTimes","pickPerson","readCalendar","repeatTimes"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "var weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "function addMonths(day, months, keep = Number(day.slice(8, 10))) {\n" +
    "  let [year, month] = dayText(dayNumber(day)).split(\"-\").map(Number), first = new Date(Date.UTC(year, month - 1 + months, 1)), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();\n" +
    "  return `${String(first.getUTCFullYear()).padStart(4, \"0\")}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;\n" +
    "}\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`“${zone}” is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
    "    }\n" +
    "    clocks.set(zone, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "function wall(at, zone) {\n" +
    "  let part = {};\n" +
    "  for (let { type, value } of clock(zone).formatToParts(at)) type !== \"literal\" && (part[type] = Number(value));\n" +
    "  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) + (at % 1e3 + 1e3) % 1e3;\n" +
    "}\n" +
    "function inZone(at, zone) {\n" +
    "  let text = new Date(wall(at, zone)).toISOString();\n" +
    "  return { day: text.slice(0, 10), time: text.slice(11, 16), minutes: Number(text.slice(11, 13)) * 60 + Number(text.slice(14, 16)) };\n" +
    "}\n" +
    "function zonedMoment(day, minutes, zone) {\n" +
    "  let wanted = dayNumber(day) * 864e5 + minutes * 6e4, before = wanted - (wall(wanted - 864e5, zone) - (wanted - 864e5)), after = wanted - (wall(wanted + 864e5, zone) - (wanted + 864e5)), right = [before, after].filter((at) => wall(at, zone) === wanted);\n" +
    "  return right.length ? Math.min(...right) : Math.max(before, after);\n" +
    "}\n" +
    "function clockMinutes(time) {\n" +
    "  let found = /^(\\d{1,2}):(\\d{2})$/.exec(String(time).trim()), minutes = found ? Number(found[1]) * 60 + Number(found[2]) : NaN;\n" +
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`“${time}” is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain) return zonedMoment(plain[1], plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`“${value}” is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
    "  return at;\n" +
    "}\n" +
    "function repeatDays(rule, from = rule.start, to, most = 500) {\n" +
    "  let every = rule.every ?? \"month\", step = Math.max(1, Math.trunc(rule.step ?? 1)), out = [], skip = new Set(rule.skip ?? []), last = [rule.until, to].filter((day) => !!day).map(dayNumber).sort((a, b) => a - b)[0] ?? 1 / 0, first = dayNumber(rule.start), begin = dayNumber(from), keep = Number(rule.start.slice(8, 10));\n" +
    "  last === 1 / 0 && !rule.count && (most = Math.min(most, 24));\n" +
    "  let on = every === \"week\" ? [...new Set((rule.on?.length ? rule.on : [weekday(rule.start)]).map(weekdayNumber))].map((day) => (day + 6) % 7).sort((a, b) => a - b) : [0], monday = first - (weekday(rule.start) + 6) % 7, made = 0;\n" +
    "  for (let round = 0; round < 4e4 && out.length < most; round += 1) for (let offset of on) {\n" +
    "    let at = every === \"day\" ? first + round * step : every === \"week\" ? monday + round * step * 7 + offset : dayNumber(addMonths(rule.start, round * step * (every === \"year\" ? 12 : 1), keep));\n" +
    "    if (!(at < first)) {\n" +
    "      if (made += 1, at > last || rule.count && made > rule.count) return out;\n" +
    "      at >= begin && !skip.has(dayText(at)) && out.length < most && out.push(dayText(at));\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" +
    "\n" +
    "var MINUTE = 6e4;\n" +
    "function openSpans(person, from, to) {\n" +
    "  let zone = person.zone ?? \"UTC\", week = new Map(Object.entries(person.hours ?? { mon: [[\"09:00\", \"17:00\"]], tue: [[\"09:00\", \"17:00\"]], wed: [[\"09:00\", \"17:00\"]], thu: [[\"09:00\", \"17:00\"]], fri: [[\"09:00\", \"17:00\"]] }).map(([day, hours]) => [weekdayNumber(day), hours])), out = [];\n" +
    "  for (let at = dayNumber(from) - 1; at <= dayNumber(to) + 1; at += 1) {\n" +
    "    let day = dayText(at);\n" +
    "    for (let [start, end] of person.dates?.[day] ?? week.get(weekday(day)) ?? []) {\n" +
    "      let a = clockMinutes(start), b = clockMinutes(end);\n" +
    "      out.push([zonedMoment(day, a, zone), b > a ? zonedMoment(day, b, zone) : zonedMoment(addDays(day, 1), b, zone)]);\n" +
    "    }\n" +
    "  }\n" +
    "  out.sort((a, b) => a[0] - b[0]);\n" +
    "  let joined = [];\n" +
    "  for (let span of out) {\n" +
    "    let last = joined.at(-1);\n" +
    "    last && span[0] <= last[1] ? last[1] = Math.max(last[1], span[1]) : joined.push([...span]);\n" +
    "  }\n" +
    "  return joined;\n" +
    "}\n" +
    "function startSpans(person, ask) {\n" +
    "  let zone = person.zone ?? \"UTC\", length = ask.minutes * MINUTE, before = Math.max(ask.before ?? 0, person.before ?? 0) * MINUTE, after = Math.max(ask.after ?? 0, person.after ?? 0) * MINUTE, spans = openSpans(person, ask.from, ask.to).map(([a, b]) => [a, b - length]).filter(([a, b]) => b >= a), counted = /* @__PURE__ */ new Map();\n" +
    "  for (let one of person.busy ?? []) {\n" +
    "    let start = moment(one.start, zone), end = moment(one.end, zone);\n" +
    "    if (!(end > start)) continue;\n" +
    "    counted.set(inZone(start, zone).day, (counted.get(inZone(start, zone).day) ?? 0) + 1);\n" +
    "    let no = [start - length - after, end + before];\n" +
    "    spans = spans.flatMap(([a, b]) => [...no[0] >= a ? [[a, Math.min(no[0], b)]] : [], ...no[1] <= b ? [[Math.max(no[1], a), b]] : []]);\n" +
    "  }\n" +
    "  if (person.mostPerDay !== void 0) {\n" +
    "    for (let [day, count] of counted) if (count >= person.mostPerDay) {\n" +
    "      let a0 = zonedMoment(day, 0, zone), b0 = zonedMoment(addDays(day, 1), 0, zone);\n" +
    "      spans = spans.flatMap(([a, b]) => b < a0 || a >= b0 ? [[a, b]] : [...a < a0 ? [[a, a0 - 1]] : [], ...b >= b0 ? [[b0, b]] : []]);\n" +
    "    }\n" +
    "  }\n" +
    "  return spans;\n" +
    "}\n" +
    "var both = (one, two2) => one.flatMap(([a, b]) => two2.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => y >= x));\n" +
    "function freeTimes(people, ask, need = \"all\") {\n" +
    "  let list = Array.isArray(people) ? people : [people];\n" +
    "  if (!list.length) return [];\n" +
    "  if (!(ask.minutes > 0)) throw new Error(\"A meeting needs a length above zero.\");\n" +
    "  if (dayNumber(ask.to) - dayNumber(ask.from) > 370 || ask.to < ask.from) throw new Error(\"Ask for at most one year at a time, from the earlier day to the later.\");\n" +
    "  let every = Math.max(1, Math.trunc(ask.every ?? ask.minutes)), grid = [60, 30, 20, 15, 10, 5].find((size) => every % size === 0) ?? 1, clock2 = list[0].zone ?? \"UTC\", show = ask.showIn ?? clock2, earliest = Math.max(ask.now === void 0 ? -1 / 0 : moment(ask.now, clock2) + (ask.notice ?? 0) * MINUTE, zonedMoment(ask.from, 0, show)), latest = zonedMoment(addDays(ask.to, 1), 0, show), spans = list.map((person) => startSpans(person, ask)), found = /* @__PURE__ */ new Map();\n" +
    "  return (need === \"all\" ? [spans.reduce(both)] : spans).forEach((group, index) => {\n" +
    "    for (let [a, b] of group) {\n" +
    "      let at = Math.ceil(Math.max(a, earliest) / MINUTE) * MINUTE, off = inZone(at, clock2).minutes % grid;\n" +
    "      for (off && (at += (grid - off) * MINUTE); at <= b && at < latest; at += every * MINUTE) {\n" +
    "        let free = found.get(at) ?? [];\n" +
    "        found.set(at, need === \"all\" ? list.map((person, place) => person.id ?? String(place + 1)) : [.../* @__PURE__ */ new Set([...free, list[index].id ?? String(index + 1)])]);\n" +
    "      }\n" +
    "    }\n" +
    "  }), [...found].sort((a, b) => a[0] - b[0]).slice(0, ask.most ?? 2e3).map(([at, who]) => {\n" +
    "    let shown = inZone(at, show);\n" +
    "    return { start: new Date(at).toISOString(), end: new Date(at + ask.minutes * MINUTE).toISOString(), day: shown.day, time: shown.time, ...list.length > 1 ? { people: who } : {} };\n" +
    "  });\n" +
    "}\n" +
    "function pickPerson(free, bookings, people = []) {\n" +
    "  return free.map((id, order) => {\n" +
    "    let own = bookings.filter((one) => one.person === id && one.state === \"booked\");\n" +
    "    return { id, order, load: own.length / Math.max(people.find((person) => person.id === id)?.weight ?? 1, 0.01), last: own.reduce((top, one) => one.start > top ? one.start : top, \"\") };\n" +
    "  }).sort((a, b) => a.load - b.load || a.last.localeCompare(b.last) || a.order - b.order)[0]?.id;\n" +
    "}\n" +
    "function createBookings(setup) {\n" +
    "  let all = (setup.bookings ?? []).map((one) => ({ ...one })), seats = setup.seats ?? 1, busyFor = (person, without, joining) => ({ ...person, busy: [...person.busy ?? [], ...all.filter((one) => one.state === \"booked\" && one.person === person.id && one.id !== without && !(joining !== void 0 && Date.parse(one.start) === joining && all.filter((other) => other.state === \"booked\" && other.person === person.id && other.start === one.start && other.id !== without).length < seats))] }), freeAt = (start, now, person, without) => setup.people.filter((one) => person === void 0 || one.id === person).filter((one) => {\n" +
    "    let day = inZone(start, one.zone ?? \"UTC\").day;\n" +
    "    return startSpans(busyFor(one, without, start), { ...setup, from: day, to: day }).some(([a, b]) => start >= a && start <= b);\n" +
    "  }).filter(() => now === void 0 || start >= moment(now) + (setup.notice ?? 0) * MINUTE).map((one) => one.id);\n" +
    "  return {\n" +
    "    times: (ask, need = \"one\", without) => freeTimes(setup.people.map((one) => busyFor(one, without)), { every: setup.every, before: setup.before, after: setup.after, notice: setup.notice, ...ask, minutes: setup.minutes }, need),\n" +
    "    book(wish) {\n" +
    "      let before = all.find((one) => one.key === wish.key);\n" +
    "      if (before) return { booking: { ...before } };\n" +
    "      let start = moment(wish.start), free = freeAt(start, wish.now, wish.person);\n" +
    "      if (!free.length) return { problem: setup.people.some((one) => (wish.person === void 0 || one.id === wish.person) && startSpans(one, { ...setup, from: inZone(start, one.zone ?? \"UTC\").day, to: inZone(start, one.zone ?? \"UTC\").day }).some(([a, b]) => start >= a && start <= b)) && !(wish.now !== void 0 && start < moment(wish.now) + (setup.notice ?? 0) * MINUTE) ? \"taken\" : \"closed\" };\n" +
    "      let booking = { id: `b${all.length + 1}-${start.toString(36)}`, key: wish.key, start: new Date(start).toISOString(), end: new Date(start + setup.minutes * MINUTE).toISOString(), person: wish.person ?? pickPerson(free, all, setup.people), ...wish.guest ? { guest: wish.guest } : {}, state: \"booked\", version: 0 };\n" +
    "      return all.push(booking), { booking: { ...booking } };\n" +
    "    },\n" +
    "    /** Moves a booking and keeps where it was. The old time is free again at once. */\n" +
    "    move(id, to, now) {\n" +
    "      let one = all.find((booking) => booking.id === id);\n" +
    "      if (!one || one.state === \"cancelled\") return { problem: \"cancelled\" };\n" +
    "      let start = moment(to);\n" +
    "      if (start === Date.parse(one.start)) return { booking: { ...one } };\n" +
    "      let free = freeAt(start, now, void 0, id);\n" +
    "      return free.length ? (Object.assign(one, { movedFrom: [...one.movedFrom ?? [], one.start], start: new Date(start).toISOString(), end: new Date(start + setup.minutes * MINUTE).toISOString(), person: free.includes(one.person) ? one.person : pickPerson(free, all, setup.people), version: one.version + 1 }), { booking: { ...one } }) : { problem: \"taken\" };\n" +
    "    },\n" +
    "    cancel(id) {\n" +
    "      let one = all.find((booking) => booking.id === id);\n" +
    "      return one && one.state !== \"cancelled\" && (one.state = \"cancelled\", one.version += 1), one && { ...one };\n" +
    "    },\n" +
    "    all: () => all.map((one) => ({ ...one }))\n" +
    "  };\n" +
    "}\n" +
    "var repeatTimes = (rule, from, to) => repeatDays(rule, from, to).map((day) => {\n" +
    "  let start = zonedMoment(day, clockMinutes(rule.time), rule.zone);\n" +
    "  return { start: new Date(start).toISOString(), end: new Date(start + rule.minutes * MINUTE).toISOString(), day };\n" +
    "}), stamp = (at) => new Date(moment(at)).toISOString().replace(/[-:]|\\.\\d{3}/g, \"\"), escaped = (text) => text.replace(/\\\\/g, \"\\\\\\\\\").replace(/\\r?\\n/g, \"\\\\n\").replace(/([,;])/g, \"\\\\$1\");\n" +
    "function folded(line) {\n" +
    "  let out = [], part = \"\", size = 0;\n" +
    "  for (let letter of line) {\n" +
    "    let code = letter.codePointAt(0), bytes = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;\n" +
    "    size + bytes > 74 && (out.push(part), part = \" \", size = 1), part += letter, size += bytes;\n" +
    "  }\n" +
    "  return [...out, part].join(`\\r\n" +
    "`);\n" +
    "}\n" +
    "function calendarFile(events, name = \"Bookings\", now = events[0]?.start ?? 0) {\n" +
    "  return [\"BEGIN:VCALENDAR\", \"VERSION:2.0\", \"PRODID:-//Bookings//EN\", `METHOD:${events.length > 0 && events.every((event) => event.cancelled) ? \"CANCEL\" : \"PUBLISH\"}`, `X-WR-CALNAME:${escaped(name)}`, ...events.flatMap((event) => [\n" +
    "    \"BEGIN:VEVENT\",\n" +
    "    `UID:${escaped(event.id)}`,\n" +
    "    `DTSTAMP:${stamp(now)}`,\n" +
    "    `DTSTART:${stamp(event.start)}`,\n" +
    "    `DTEND:${stamp(event.end)}`,\n" +
    "    `SEQUENCE:${event.version ?? 0}`,\n" +
    "    `SUMMARY:${escaped(event.title)}`,\n" +
    "    ...event.note ? [`DESCRIPTION:${escaped(event.note)}`] : [],\n" +
    "    ...event.place ? [`LOCATION:${escaped(event.place)}`] : [],\n" +
    "    ...event.link && /^https?:\\/\\/\\S+$/.test(event.link) ? [`URL:${event.link}`] : [],\n" +
    "    ...event.organizer && /^[^\\s@,;:]+@[^\\s@,;:]+$/.test(event.organizer) ? [`ORGANIZER:mailto:${event.organizer}`] : [],\n" +
    "    `STATUS:${event.cancelled ? \"CANCELLED\" : \"CONFIRMED\"}`,\n" +
    "    \"END:VEVENT\"\n" +
    "  ]), \"END:VCALENDAR\"].map(folded).join(`\\r\n" +
    "`) + `\\r\n" +
    "`;\n" +
    "}\n" +
    "function readCalendar(text, from, to, zone = \"UTC\") {\n" +
    "  let events = [], unread = [], begin = zonedMoment(from, 0, zone), finish = zonedMoment(addDays(to, 1), 0, zone), bodies = text.replace(/\\r?\\n[ \\t]/g, \"\").split(/^BEGIN:VEVENT\\s*$/m).slice(1).map((body) => body.split(/^END:VEVENT\\s*$/m)[0]), changed = /* @__PURE__ */ new Set(), read = bodies.map((body) => {\n" +
    "    let lines = body.replace(/^BEGIN:VALARM\\s*$[\\s\\S]*?^END:VALARM\\s*$/gm, \"\").split(/\\r?\\n/), get = (name) => {\n" +
    "      let line = lines.find((one) => new RegExp(`^${name}[;:]`, \"i\").test(one));\n" +
    "      if (!line) return;\n" +
    "      let cut = line.search(/:(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/);\n" +
    "      return { value: line.slice(cut + 1).trim(), inside: line.slice(0, cut) };\n" +
    "    };\n" +
    "    return { get, when: (found) => {\n" +
    "      let part = /^(\\d{4})(\\d{2})(\\d{2})(?:T(\\d{2})(\\d{2})(\\d{2})(Z?))?$/.exec(found.value.split(\",\")[0]);\n" +
    "      if (!part) throw new Error(\"unread date\");\n" +
    "      let day = `${part[1]}-${part[2]}-${part[3]}`, minutes = Number(part[4] ?? 0) * 60 + Number(part[5] ?? 0), own = part[7] ? \"UTC\" : /TZID=\"?([^\";:]+)/i.exec(found.inside)?.[1] ?? zone;\n" +
    "      try {\n" +
    "        inZone(0, own);\n" +
    "      } catch {\n" +
    "        own = zone;\n" +
    "      }\n" +
    "      return { day, minutes, zone: own, whole: !part[4], at: zonedMoment(day, minutes, own) };\n" +
    "    }, lines, id: get(\"UID\")?.value ?? \"\", title: (get(\"SUMMARY\")?.value ?? \"\").replace(/\\\\n/gi, \" \").replace(/\\\\(.)/g, \"$1\") };\n" +
    "  });\n" +
    "  for (let one of read) {\n" +
    "    let day = one.get(\"RECURRENCE-ID\");\n" +
    "    if (day) try {\n" +
    "      changed.add(`${one.id}|${one.when(day).at}`);\n" +
    "    } catch {\n" +
    "    }\n" +
    "  }\n" +
    "  for (let one of read) try {\n" +
    "    if (/^CANCELLED$/i.test(one.get(\"STATUS\")?.value ?? \"\") || /^TRANSPARENT$/i.test(one.get(\"TRANSP\")?.value ?? \"\")) continue;\n" +
    "    let start = one.when(one.get(\"DTSTART\")), ending = one.get(\"DTEND\"), lasts = /^P(?:(\\d+)W)?(?:(\\d+)D)?(?:T(?:(\\d+)H)?(?:(\\d+)M)?)?/.exec(one.get(\"DURATION\")?.value ?? \"\"), length = ending ? one.when(ending).at - start.at : lasts ? ((Number(lasts[1] ?? 0) * 7 + Number(lasts[2] ?? 0)) * 1440 + Number(lasts[3] ?? 0) * 60 + Number(lasts[4] ?? 0)) * MINUTE : start.whole ? 1440 * MINUTE : 0, rule = one.get(\"RRULE\")?.value, put = (at) => {\n" +
    "      at + length > begin && at < finish && events.push({ id: one.id, title: one.title, start: new Date(at).toISOString(), end: new Date(at + length).toISOString() });\n" +
    "    };\n" +
    "    if (!rule) {\n" +
    "      put(start.at);\n" +
    "      continue;\n" +
    "    }\n" +
    "    let part = Object.fromEntries(rule.split(\";\").map((piece) => piece.split(\"=\"))), every = { DAILY: \"day\", WEEKLY: \"week\", MONTHLY: \"month\", YEARLY: \"year\" }[part.FREQ ?? \"\"], days = part.BYDAY?.split(\",\");\n" +
    "    if (!every || Object.keys(part).some((name) => ![\"FREQ\", \"INTERVAL\", \"COUNT\", \"UNTIL\", \"BYDAY\", \"WKST\", \"BYMONTHDAY\", \"BYMONTH\"].includes(name)) || days && (every !== \"week\" || days.some((day) => day.length !== 2)) || part.BYMONTHDAY && Number(part.BYMONTHDAY) !== Number(start.day.slice(8)) || part.BYMONTH && every !== \"year\") {\n" +
    "      unread.push(`${one.title || one.id}: ${rule}`);\n" +
    "      continue;\n" +
    "    }\n" +
    "    let names = { SU: \"sun\", MO: \"mon\", TU: \"tue\", WE: \"wed\", TH: \"thu\", FR: \"fri\", SA: \"sat\" }, until = part.UNTIL ? `${part.UNTIL.slice(0, 4)}-${part.UNTIL.slice(4, 6)}-${part.UNTIL.slice(6, 8)}` : void 0, skip = one.lines.filter((line) => /^EXDATE/i.test(line)).flatMap((line) => line.slice(line.indexOf(\":\") + 1).split(\",\").map((value) => one.when({ value, inside: line }).at));\n" +
    "    for (let day of repeatDays({ start: start.day, every, step: Number(part.INTERVAL ?? 1), ...days ? { on: days.map((name) => names[name]) } : {}, ...part.COUNT ? { count: Number(part.COUNT) } : {}, ...until ? { until } : {} }, addDays(from, -Math.ceil(length / 864e5) - 1) < start.day ? start.day : addDays(from, -Math.ceil(length / 864e5) - 1), addDays(to, 1), 2e3)) {\n" +
    "      let at = zonedMoment(day, start.minutes, start.zone);\n" +
    "      !skip.includes(at) && !changed.has(`${one.id}|${at}`) && put(at);\n" +
    "    }\n" +
    "  } catch {\n" +
    "    unread.push(one.title || one.id || \"an event\");\n" +
    "  }\n" +
    "  return { events: events.sort((a, b) => a.start.localeCompare(b.start)), unread };\n" +
    "}\n" },
  'xroga-plan': { global: 'xrogaPlan', names: ["burndown","forecastFinish","mayMove","rankBetween","ranks","schedule","timelineSvg"], body:
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "function workCalendar(week = {}) {\n" +
    "  let open = new Set((week.workdays?.length ? week.workdays : [1, 2, 3, 4, 5]).map(weekdayNumber)), closed = new Set((week.holidays ?? []).map((day) => dayText(dayNumber(day)))), isWorkday = (day) => open.has(weekday(day)) && !closed.has(day), step = (day, by) => {\n" +
    "    let at = dayNumber(day);\n" +
    "    for (let tries = 0; tries < 4e3; tries += 1)\n" +
    "      if (at += by, isWorkday(dayText(at))) return dayText(at);\n" +
    "    throw new Error(\"There is no work day in the next ten years: check the work days and holidays.\");\n" +
    "  }, next = (day) => isWorkday(dayText(dayNumber(day))) ? dayText(dayNumber(day)) : step(day, 1);\n" +
    "  return {\n" +
    "    isWorkday,\n" +
    "    next,\n" +
    "    /** Work days on from a day. Zero gives the day itself, or the first work day after it. */\n" +
    "    add(day, days) {\n" +
    "      let at = days < 0 ? day : next(day);\n" +
    "      for (let left = Math.abs(Math.trunc(days)); left > 0; left -= 1) at = step(at, days < 0 ? -1 : 1);\n" +
    "      return at;\n" +
    "    },\n" +
    "    /** Work days from one day to another, both counted. */\n" +
    "    count(from, to) {\n" +
    "      let total = 0;\n" +
    "      for (let at = dayNumber(from); at <= dayNumber(to); at += 1) isWorkday(dayText(at)) && (total += 1);\n" +
    "      return total;\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "\n" +
    "function schedule(tasks, options) {\n" +
    "  let byId = new Map(tasks.map((task) => [task.id, task])), problems = [], calendar = workCalendar(options);\n" +
    "  if (byId.size !== tasks.length) throw new Error(\"Two tasks have the same id.\");\n" +
    "  if (!tasks.length) throw new Error(\"There is no task to plan.\");\n" +
    "  if (tasks.length > 5e3) throw new Error(\"At most 5,000 tasks can be planned at once.\");\n" +
    "  let children = /* @__PURE__ */ new Map();\n" +
    "  for (let task of tasks) if (task.parent !== void 0) {\n" +
    "    if (!byId.has(task.parent)) throw new Error(`“${task.id}” is part of “${task.parent}”, which is not in the plan.`);\n" +
    "    children.set(task.parent, [...children.get(task.parent) ?? [], task.id]);\n" +
    "  }\n" +
    "  for (let task of tasks) {\n" +
    "    let seen = /* @__PURE__ */ new Set();\n" +
    "    for (let at = task.id; at !== void 0; at = byId.get(at).parent) {\n" +
    "      if (seen.has(at)) throw new Error(`“${at}” is part of itself.`);\n" +
    "      seen.add(at);\n" +
    "    }\n" +
    "  }\n" +
    "  let leaves = (id) => children.has(id) ? children.get(id).flatMap(leaves) : [id], line = [calendar.next(options.start)], dayAt = (place) => {\n" +
    "    for (; line.length <= place; ) line.push(calendar.add(line.at(-1), 1));\n" +
    "    return line[place];\n" +
    "  }, placeOf = (day) => day <= line[0] ? 0 : calendar.count(line[0], day) - (calendar.isWorkday(day) ? 1 : 0), links = /* @__PURE__ */ new Map(), next = /* @__PURE__ */ new Map(), work = tasks.filter((task) => !children.has(task.id)).map((task) => task.id), length = /* @__PURE__ */ new Map();\n" +
    "  for (let id of work) {\n" +
    "    let days = byId.get(id).days ?? 1;\n" +
    "    if (!(days >= 0) || days > 5e3) throw new Error(`“${id}” needs a number of days from 0 to 5,000.`);\n" +
    "    length.set(id, Math.ceil(days));\n" +
    "  }\n" +
    "  for (let task of tasks) for (let one of task.after ?? []) {\n" +
    "    let link = typeof one == \"string\" ? { id: one } : one, kind = link.kind ?? \"FS\", lag = Math.trunc(link.lag ?? 0);\n" +
    "    if (!byId.has(link.id)) throw new Error(`“${task.id}” waits for “${link.id}”, which is not in the plan.`);\n" +
    "    for (let to of leaves(task.id)) for (let from of leaves(link.id)) {\n" +
    "      if (from === to) throw new Error(`“${task.id}” waits for itself.`);\n" +
    "      links.set(to, [...links.get(to) ?? [], { from, kind, lag }]), next.set(from, [...next.get(from) ?? [], to]);\n" +
    "    }\n" +
    "  }\n" +
    "  let waits = new Map(work.map((id) => [id, (links.get(id) ?? []).length])), order = [], ready = work.filter((id) => !waits.get(id));\n" +
    "  for (; ready.length; ) {\n" +
    "    let id = ready.shift();\n" +
    "    order.push(id);\n" +
    "    for (let to of next.get(id) ?? [])\n" +
    "      waits.set(to, waits.get(to) - 1), waits.get(to) || ready.push(to);\n" +
    "  }\n" +
    "  if (order.length < work.length) {\n" +
    "    let left = new Set(work.filter((id) => !order.includes(id))), path = [];\n" +
    "    for (let at = [...left][0]; !path.includes(at); at = links.get(at).find((link) => left.has(link.from)).from) path.push(at);\n" +
    "    let back = links.get(path.at(-1)).find((link) => left.has(link.from)).from;\n" +
    "    throw new Error(`These tasks wait for each other, so none can begin: ${[...path.slice(path.indexOf(back)), back].reverse().join(\" → \")}.`);\n" +
    "  }\n" +
    "  let start = /* @__PURE__ */ new Map(), end = (id) => start.get(id) + length.get(id), earliest = (id) => (links.get(id) ?? []).reduce((most, { from, kind, lag }) => Math.max(most, kind === \"FS\" ? end(from) + lag : kind === \"SS\" ? start.get(from) + lag : kind === \"FF\" ? end(from) + lag - length.get(id) : start.get(from) + lag - length.get(id)), 0), taken = /* @__PURE__ */ new Map(), put = (id) => {\n" +
    "    let task = byId.get(id), days = length.get(id), soonest = earliest(id), at = Math.max(soonest, task.notBefore ? placeOf(task.notBefore) : 0);\n" +
    "    if (task.startsOn)\n" +
    "      at = placeOf(task.startsOn), at < soonest && problems.push(`“${task.name ?? id}” is fixed on ${task.startsOn}, but what it waits for is ready only on ${dayAt(soonest)}.`);\n" +
    "    else if (options.oneAtATime && task.person && days) {\n" +
    "      let busy = (taken.get(task.person) ?? []).sort((a, b) => a[0] - b[0]);\n" +
    "      for (let [from, to] of busy) at + days > from && at < to && (at = to);\n" +
    "    }\n" +
    "    task.person && days && taken.set(task.person, [...taken.get(task.person) ?? [], [at, at + days]]), start.set(id, at);\n" +
    "  };\n" +
    "  if (!options.oneAtATime) order.forEach(put);\n" +
    "  else {\n" +
    "    let road = /* @__PURE__ */ new Map();\n" +
    "    for (let id of [...order].reverse()) road.set(id, length.get(id) + Math.max(0, ...(next.get(id) ?? []).map((to) => road.get(to))));\n" +
    "    for (let id of order) if (byId.get(id).startsOn && byId.get(id).person) {\n" +
    "      let at = placeOf(byId.get(id).startsOn);\n" +
    "      taken.set(byId.get(id).person, [...taken.get(byId.get(id).person) ?? [], [at, at + length.get(id)]]);\n" +
    "    }\n" +
    "    let open = new Set(order);\n" +
    "    for (; open.size; ) {\n" +
    "      let id = [...open].filter((id2) => (links.get(id2) ?? []).every((link) => !open.has(link.from))).sort((a, b) => earliest(a) - earliest(b) || road.get(b) - road.get(a))[0];\n" +
    "      put(id), open.delete(id);\n" +
    "    }\n" +
    "  }\n" +
    "  let finish = Math.max(...work.map(end)), latest = /* @__PURE__ */ new Map();\n" +
    "  for (let id of [...order].reverse()) {\n" +
    "    let most = finish - length.get(id);\n" +
    "    for (let to of next.get(id) ?? []) for (let { from, kind, lag } of links.get(to)) from === id && (most = Math.min(most, kind === \"FS\" ? latest.get(to) - lag - length.get(id) : kind === \"SS\" ? latest.get(to) - lag : kind === \"FF\" ? latest.get(to) + length.get(to) - lag - length.get(id) : latest.get(to) + length.get(to) - lag));\n" +
    "    if (options.oneAtATime && byId.get(id).person) for (let other of work) other !== id && byId.get(other).person === byId.get(id).person && start.get(other) >= end(id) && latest.has(other) && (most = Math.min(most, latest.get(other) - length.get(id)));\n" +
    "    latest.set(id, Math.max(most, start.get(id)));\n" +
    "  }\n" +
    "  let shown = (from, to, days) => {\n" +
    "    let last2 = days ? to - 1 : Math.max(from - 1, 0);\n" +
    "    return { start: dayAt(days ? from : last2), end: dayAt(last2) };\n" +
    "  }, planned = tasks.map((task) => {\n" +
    "    let own = leaves(task.id), from = Math.min(...own.map((id) => start.get(id))), to = Math.max(...own.map(end)), group = children.has(task.id), slack = Math.min(...own.map((id) => latest.get(id) - start.get(id))), dates = shown(from, to, to - from), all = own.reduce((sum, id) => sum + (length.get(id) || 0), 0);\n" +
    "    return {\n" +
    "      id: task.id,\n" +
    "      name: task.name ?? task.id,\n" +
    "      ...task.parent ? { parent: task.parent } : {},\n" +
    "      ...task.person ? { person: task.person } : {},\n" +
    "      ...dates,\n" +
    "      days: to - from,\n" +
    "      slack,\n" +
    "      critical: slack === 0,\n" +
    "      late: !!(task.due && dates.end > task.due),\n" +
    "      group,\n" +
    "      done: group ? Math.round(own.reduce((sum, id) => sum + (byId.get(id).done ?? 0) * length.get(id), 0) / (all || 1)) : Math.min(Math.max(task.done ?? 0, 0), 100)\n" +
    "    };\n" +
    "  }), doubled = [];\n" +
    "  for (let [person, spans] of taken) {\n" +
    "    if (options.oneAtATime && !tasks.some((task) => task.startsOn)) break;\n" +
    "    let ends = work.filter((id) => byId.get(id).person === person && length.get(id)).sort((a, b) => start.get(a) - start.get(b));\n" +
    "    spans.length < 2 || ends.forEach((id, index) => {\n" +
    "      for (let other of ends.slice(index + 1)) start.get(other) < end(id) && doubled.length < 50 && doubled.push({ person, from: dayAt(start.get(other)), to: dayAt(Math.min(end(id), end(other)) - 1), tasks: [id, other] });\n" +
    "    });\n" +
    "  }\n" +
    "  let last = dayAt(Math.max(finish - 1, 0));\n" +
    "  options.due && last > options.due && problems.push(`The plan ends on ${last}, ${calendar.count(addDays(options.due, 1), last)} work days after ${options.due}. Shorten or overlap tasks on the critical path.`);\n" +
    "  for (let task of planned) task.late && problems.push(`“${task.name}” ends on ${task.end}, after its due date ${byId.get(task.id).due}.`);\n" +
    "  return { start: dayAt(Math.min(...work.map((id) => start.get(id)))), finish: last, workdays: finish, tasks: planned, critical: planned.filter((task) => task.critical && !task.group).map((task) => task.id), problems, doubled };\n" +
    "}\n" +
    "var safe = (text) => text.replace(/[&<>\"']/g, (letter) => `&#${letter.charCodeAt(0)};`).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/g, \"\");\n" +
    "function timelineSvg(plan, options = {}) {\n" +
    "  let width = Math.max(options.width ?? 900, 240), row = options.row ?? 30, side = Math.min(220, width * 0.3), head = 34, days = Math.max(daysBetween(plan.start, plan.finish) + 1, 1), scale = (width - side - 8) / days, height = head + plan.tasks.length * row + 6, x = (day) => side + daysBetween(plan.start, day) * scale, step = [1, 2, 7, 14, 30, 60, 90, 180, 365].find((size) => size * scale >= 64) ?? 365, most = Math.max(4, Math.floor(side / 7.2)), marks = Array.from({ length: Math.floor((days - 1) / step) + 1 }, (_, index) => dayText(dayNumber(plan.start) + index * step));\n" +
    "  return [\n" +
    "    `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ${width} ${height}\" width=\"100%\" role=\"img\" aria-label=\"${safe(options.label ?? `Plan from ${plan.start} to ${plan.finish}`)}\" font-family=\"inherit\" font-size=\"12\">`,\n" +
    "    ...marks.map((day) => `<line x1=\"${x(day).toFixed(1)}\" y1=\"${head - 6}\" x2=\"${x(day).toFixed(1)}\" y2=\"${height}\" stroke=\"currentColor\" stroke-opacity=\".14\"/><text x=\"${(x(day) + 3).toFixed(1)}\" y=\"${head - 12}\" fill=\"currentColor\" fill-opacity=\".7\" font-size=\"11\">${day.slice(5)}</text>`),\n" +
    "    ...plan.tasks.flatMap((task, index) => {\n" +
    "      let y = head + index * row, left = x(task.start), wide = Math.max((daysBetween(task.start, task.end) + 1) * scale - 2, 3), name = [...task.name], shown = name.length > most ? `${name.slice(0, most - 1).join(\"\")}…` : task.name, fill = task.group ? \"var(--plan-group, #64748b)\" : task.critical ? \"var(--plan-critical, #dc2626)\" : \"var(--plan-bar, #2563eb)\", tip = `<title>${safe(`${task.name}: ${task.start} – ${task.end}${task.critical ? \", holds up the end\" : `, ${task.slack} days to spare`}`)}</title>`;\n" +
    "      return [\n" +
    "        `<text x=\"${task.parent ? 14 : 2}\" y=\"${y + row / 2 + 4}\" fill=\"currentColor\"${task.group ? ' font-weight=\"600\"' : \"\"}>${safe(shown)}</text>`,\n" +
    "        task.days ? `<g>${tip}<rect x=\"${left.toFixed(1)}\" y=\"${y + row / 2 - (task.group ? 3 : 8)}\" width=\"${wide.toFixed(1)}\" height=\"${task.group ? 6 : 16}\" rx=\"3\" fill=\"${fill}\" fill-opacity=\"${task.group ? 1 : 0.35}\"/>${task.group || !task.done ? \"\" : `<rect x=\"${left.toFixed(1)}\" y=\"${y + row / 2 - 8}\" width=\"${(wide * task.done / 100).toFixed(1)}\" height=\"16\" rx=\"3\" fill=\"${fill}\"/>`}</g>` : `<g>${tip}<path d=\"M${(left + scale).toFixed(1)} ${y + row / 2 - 7}l7 7-7 7-7-7z\" fill=\"${fill}\"/></g>`\n" +
    "      ];\n" +
    "    }),\n" +
    "    options.today && options.today >= plan.start && options.today <= plan.finish ? `<line x1=\"${x(options.today).toFixed(1)}\" y1=\"${head - 6}\" x2=\"${x(options.today).toFixed(1)}\" y2=\"${height}\" stroke=\"var(--plan-critical, #dc2626)\" stroke-dasharray=\"4 3\"/>` : \"\",\n" +
    "    \"</svg>\"\n" +
    "  ].join(\"\");\n" +
    "}\n" +
    "function burndown(items, from, to, today) {\n" +
    "  let days = daysBetween(from, to), at = (item) => item.points ?? 1;\n" +
    "  if (days < 0 || days > 1e3) throw new Error(\"The end must come after the start, by at most 1,000 days.\");\n" +
    "  let whole = items.filter((item) => !item.addedOn || item.addedOn <= from).reduce((sum, item) => sum + at(item), 0);\n" +
    "  return Array.from({ length: days + 1 }, (_, index) => {\n" +
    "    let day = addDays(from, index), scope = items.filter((item) => !item.addedOn || item.addedOn <= day).reduce((sum, item) => sum + at(item), 0);\n" +
    "    return { day, ideal: Number((whole * (1 - (days ? index / days : 1))).toFixed(2)), scope, left: day > today ? null : scope - items.filter((item) => item.doneOn && item.doneOn <= day).reduce((sum, item) => sum + at(item), 0) };\n" +
    "  });\n" +
    "}\n" +
    "function forecastFinish(left, past, from, daysInRound = 14) {\n" +
    "  let pace = [...past].filter((value) => value >= 0).sort((a, b) => a - b);\n" +
    "  if (!pace.length || !(pace.at(-1) > 0)) return { sure: !1, good: null, usual: null, slow: null };\n" +
    "  let at = (share) => {\n" +
    "    let place = (pace.length - 1) * share, low = Math.floor(place);\n" +
    "    return pace[low] + (pace[Math.ceil(place)] - pace[low]) * (place - low);\n" +
    "  }, day = (value) => value > 0 ? addDays(from, Math.ceil(left / value) * daysInRound) : null;\n" +
    "  return { sure: pace.length >= 3, good: day(at(0.8)), usual: day(at(0.5)), slow: day(at(0.2)) };\n" +
    "}\n" +
    "var LETTERS = \"0123456789abcdefghijklmnopqrstuvwxyz\";\n" +
    "function rankBetween(before = \"\", after = \"\") {\n" +
    "  if (after && before >= after) throw new Error(\"The first key must sort before the second.\");\n" +
    "  let out = \"\", open = !after;\n" +
    "  for (let place = 0; ; place += 1) {\n" +
    "    let low = place < before.length ? LETTERS.indexOf(before[place]) : 0, high = open || place >= after.length ? 36 : LETTERS.indexOf(after[place]);\n" +
    "    if (low < 0 || high < 0) throw new Error(\"A key is made of 0-9 and a-z.\");\n" +
    "    let middle = Math.floor((low + high) / 2);\n" +
    "    if (middle > low) return out + LETTERS[middle];\n" +
    "    out += LETTERS[low], low < high && (open = !0);\n" +
    "  }\n" +
    "}\n" +
    "function ranks(count) {\n" +
    "  let size = Math.max(2, Math.ceil(Math.log(count + 1) / Math.log(36)) + 1), all = 36 ** size;\n" +
    "  return Array.from({ length: count }, (_, index) => Math.floor(all / (count + 1) * (index + 1)).toString(36).padStart(size, \"0\").replace(/0+$/, \"\"));\n" +
    "}\n" +
    "function mayMove(flow, card, to, all = [], role) {\n" +
    "  let from = flow.steps.find((step) => step.id === card.step), goal = flow.steps.find((step) => step.id === to);\n" +
    "  if (!goal) return { ok: !1, why: `There is no step “${to}”.` };\n" +
    "  if (card.step === to) return { ok: !0 };\n" +
    "  if (from?.next && !from.next.includes(to)) return { ok: !1, why: `From “${card.step}” it can go to ${from.next.length ? from.next.map((id) => `“${id}”`).join(\" or \") : \"no other step\"}.` };\n" +
    "  if (goal.who && !goal.who.includes(role ?? \"\")) return { ok: !1, why: `Only ${goal.who.join(\" or \")} may move it to “${to}”.` };\n" +
    "  let empty = (goal.needs ?? []).filter((field) => card[field] === void 0 || card[field] === null || String(card[field]).trim() === \"\");\n" +
    "  return empty.length ? { ok: !1, why: `Fill in ${empty.join(\", \")} first.` } : goal.most !== void 0 && all.filter((one) => one.step === to).length >= goal.most ? { ok: !1, why: `“${to}” is full: at most ${goal.most} at a time.` } : { ok: !0 };\n" +
    "}\n" },
  'xroga-crm': { global: 'xrogaCrm', names: ["answerTimes","convertLead","createAccess","dueBy","findDuplicates","firedRules","forecast","matches","mergeRecords","openMinutes","sameEmail","samePhone","scoreLead","shareWork"], body:
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "var weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`“${zone}” is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
    "    }\n" +
    "    clocks.set(zone, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "function wall(at, zone) {\n" +
    "  let part = {};\n" +
    "  for (let { type, value } of clock(zone).formatToParts(at)) type !== \"literal\" && (part[type] = Number(value));\n" +
    "  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) + (at % 1e3 + 1e3) % 1e3;\n" +
    "}\n" +
    "function inZone(at, zone) {\n" +
    "  let text2 = new Date(wall(at, zone)).toISOString();\n" +
    "  return { day: text2.slice(0, 10), time: text2.slice(11, 16), minutes: Number(text2.slice(11, 13)) * 60 + Number(text2.slice(14, 16)) };\n" +
    "}\n" +
    "function zonedMoment(day, minutes, zone) {\n" +
    "  let wanted = dayNumber(day) * 864e5 + minutes * 6e4, before = wanted - (wall(wanted - 864e5, zone) - (wanted - 864e5)), after = wanted - (wall(wanted + 864e5, zone) - (wanted + 864e5)), right = [before, after].filter((at) => wall(at, zone) === wanted);\n" +
    "  return right.length ? Math.min(...right) : Math.max(before, after);\n" +
    "}\n" +
    "function clockMinutes(time) {\n" +
    "  let found = /^(\\d{1,2}):(\\d{2})$/.exec(String(time).trim()), minutes = found ? Number(found[1]) * 60 + Number(found[2]) : NaN;\n" +
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`“${time}” is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain) return zonedMoment(plain[1], plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`“${value}” is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
    "  return at;\n" +
    "}\n" +
    "\n" +
    "var text = (value) => value == null ? \"\" : String(value).trim(), folded = (value) => text(value).normalize(\"NFKD\").replace(/\\p{M}/gu, \"\").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, \" \").trim(), FREE_MAIL = /* @__PURE__ */ new Set([\"gmail.com\", \"googlemail.com\", \"yahoo.com\", \"hotmail.com\", \"outlook.com\", \"live.com\", \"icloud.com\", \"aol.com\", \"proton.me\", \"protonmail.com\", \"gmx.de\", \"web.de\", \"mail.ru\", \"yandex.ru\", \"qq.com\", \"163.com\"]);\n" +
    "function sameEmail(value) {\n" +
    "  let found = /^([^\\s@]+)@([^\\s@]+\\.[^\\s@]+)$/.exec(text(value).toLowerCase());\n" +
    "  if (!found) return \"\";\n" +
    "  let google = found[2] === \"gmail.com\" || found[2] === \"googlemail.com\", name = found[1].replace(/\\+.*$/, \"\");\n" +
    "  return google ? `${name.replace(/\\./g, \"\")}@gmail.com` : `${name}@${found[2]}`;\n" +
    "}\n" +
    "function samePhone(value, callingCode = \"\") {\n" +
    "  let digits = text(value).replace(/[٠-٩۰-۹०-९]/g, (digit) => String((digit.charCodeAt(0) - (digit < \"۰\" ? 1632 : digit < \"०\" ? 1776 : 2406)) % 10)).replace(/(?:ext|x)\\.?\\s*\\d+$/i, \"\").replace(/[^\\d+]/g, \"\");\n" +
    "  return digits.replace(/\\D/g, \"\").length < 7 ? \"\" : (digits.startsWith(\"+\") ? digits = digits.slice(1) : digits.startsWith(\"00\") ? digits = digits.slice(2) : callingCode && (digits = callingCode.replace(/\\D/g, \"\") + digits.replace(/^0/, \"\")), digits.replace(/\\D/g, \"\"));\n" +
    "}\n" +
    "var COMPANY = /\\b(?:inc|llc|ltd|limited|gmbh|ag|sa|sarl|srl|bv|co|corp|corporation|company|pvt|private|plc|oy|ab|as|kg)\\b/g, sameName = (value) => {\n" +
    "  let name = folded(value);\n" +
    "  return (name.replace(COMPANY, \" \").replace(/\\s+/g, \" \").trim() || name).split(\" \").sort().join(\" \");\n" +
    "}, sameSite = (value) => {\n" +
    "  let host = text(value).toLowerCase().replace(/^https?:\\/\\//, \"\").replace(/^www\\./, \"\").split(/[/?#:]/)[0];\n" +
    "  return /\\.[a-z\\p{L}]{2,}$/u.test(host) && !FREE_MAIL.has(host) ? host : \"\";\n" +
    "};\n" +
    "function alike(a, b) {\n" +
    "  if (a === b) return 1;\n" +
    "  if (Math.min(a.length, b.length) < Math.max(a.length, b.length) * 0.6 || a.replace(/\\D/g, \"\") !== b.replace(/\\D/g, \"\")) return 0;\n" +
    "  let pairs = (value) => {\n" +
    "    let letters = [...value.replace(/ /g, \"\")];\n" +
    "    return letters.slice(0, -1).map((letter, index) => letter + letters[index + 1]);\n" +
    "  }, one = pairs(a), two = pairs(b), left = /* @__PURE__ */ new Map();\n" +
    "  if (!one.length || !two.length) return 0;\n" +
    "  for (let pair of two) left.set(pair, (left.get(pair) ?? 0) + 1);\n" +
    "  return 2 * one.filter((pair) => {\n" +
    "    let count = left.get(pair) ?? 0;\n" +
    "    return count && left.set(pair, count - 1), count;\n" +
    "  }).length / (one.length + two.length);\n" +
    "}\n" +
    "function findDuplicates(records, fields) {\n" +
    "  if (records.length > 1e5) throw new Error(\"At most 100,000 records can be compared at once.\");\n" +
    "  let up = records.map((_, index) => index), top = (at) => {\n" +
    "    for (; up[at] !== at; )\n" +
    "      up[at] = up[up[at]], at = up[at];\n" +
    "    return at;\n" +
    "  }, reasons = /* @__PURE__ */ new Map(), sure = /* @__PURE__ */ new Set(), likely = [], join = (a, b, why) => {\n" +
    "    let one = top(a), two = top(b), head = Math.min(one, two), other = Math.max(one, two);\n" +
    "    reasons.set(head, /* @__PURE__ */ new Set([...reasons.get(head) ?? [], ...reasons.get(other) ?? [], why])), up[other] = head;\n" +
    "  }, facts = records.map((record) => ({ email: fields.email ? sameEmail(record[fields.email]) : \"\", phone: fields.phone ? samePhone(record[fields.phone], fields.callingCode) : \"\", name: fields.name ? sameName(record[fields.name]) : \"\", company: fields.company ? sameName(record[fields.company]) : \"\", site: fields.website ? sameSite(record[fields.website]) : \"\" })), first = /* @__PURE__ */ new Map();\n" +
    "  facts.forEach((fact, index) => {\n" +
    "    for (let [kind, value] of [[\"the same email\", fact.email], [\"the same phone number\", fact.phone]]) if (value) {\n" +
    "      let met = first.get(`${kind}${value}`);\n" +
    "      met === void 0 ? first.set(`${kind}${value}`, index) : (join(met, index, kind), sure.add(top(index)));\n" +
    "    }\n" +
    "  });\n" +
    "  let groups = /* @__PURE__ */ new Map();\n" +
    "  facts.forEach((fact, index) => {\n" +
    "    let mail = fact.email.split(\"@\")[1] ?? \"\", keys = [fact.company && `c${fact.company}`, fact.site && `s${fact.site}`, mail && !FREE_MAIL.has(mail) && `s${mail}`, !fields.company && fact.name && `n${fact.name}`];\n" +
    "    for (let key of new Set(keys)) if (key) {\n" +
    "      let met = groups.get(key);\n" +
    "      met ? met.push(index) : groups.set(key, [index]);\n" +
    "    }\n" +
    "  });\n" +
    "  for (let [key, list] of groups) {\n" +
    "    let large = list.length > 400, some = large ? [...list].sort((a, b) => facts[a].name < facts[b].name ? -1 : facts[a].name > facts[b].name ? 1 : a - b) : list;\n" +
    "    some.forEach((a, place) => {\n" +
    "      for (let b of some.slice(place + 1, large ? place + 31 : void 0)) if (facts[a].name && top(a) !== top(b)) {\n" +
    "        let clash = (facts[a].email && facts[b].email && facts[a].email !== facts[b].email ? 1 : 0) + (facts[a].phone && facts[b].phone && facts[a].phone !== facts[b].phone ? 1 : 0), same = alike(facts[a].name, facts[b].name);\n" +
    "        clash < 2 && same >= (key[0] === \"n\" ? 1 : 0.82) && !(key[0] === \"n\" && clash) && likely.push([Math.min(a, b), Math.max(a, b), key[0] === \"n\" ? \"the same name\" : `${same === 1 ? \"the same\" : \"a like\"} name at the same company`]);\n" +
    "      }\n" +
    "    });\n" +
    "  }\n" +
    "  let sureTops = new Set([...sure].map(top));\n" +
    "  for (let [a, b, why] of likely)\n" +
    "    sureTops.delete(top(a)), sureTops.delete(top(b)), join(a, b, why);\n" +
    "  let out = /* @__PURE__ */ new Map();\n" +
    "  return records.forEach((_, index) => {\n" +
    "    let head = top(index);\n" +
    "    if (reasons.has(head)) {\n" +
    "      let met = out.get(head);\n" +
    "      met ? met.push(index) : out.set(head, [index]);\n" +
    "    }\n" +
    "  }), [...out].filter(([, rows]) => rows.length > 1).map(([head, rows]) => ({ rows, sure: sureTops.has(head), why: [...reasons.get(head)] }));\n" +
    "}\n" +
    "function mergeRecords(records, options = {}) {\n" +
    "  let id = options.id ?? \"id\", order = options.newest ? [...records].sort((a, b) => text(b[options.newest]).localeCompare(text(a[options.newest]))) : [...records], record = {}, others = {};\n" +
    "  for (let one of order) for (let [field, value] of Object.entries(one))\n" +
    "    field === id || text(value) === \"\" || (record[field] === void 0 ? record[field] = value : folded(record[field]) !== folded(value) && !(others[field] ?? []).some((other) => folded(other) === folded(value)) && (others[field] ??= []).push(value));\n" +
    "  return records[0]?.[id] !== void 0 && (record[id] = records[0][id]), { record, others, mergedFrom: records.map((one) => one[id]).filter((one) => one !== void 0) };\n" +
    "}\n" +
    "function convertLead(lead, known, deal) {\n" +
    "  if (lead.converted) return { already: !0, ...lead.converted };\n" +
    "  let email = sameEmail(lead.email), phone = samePhone(lead.phone), site = sameSite(lead.website) || sameSite(email.split(\"@\")[1] ?? \"\"), name = sameName(lead.company), contact = known.contacts.find((one) => email && sameEmail(one.email) === email || phone && samePhone(one.phone) === phone), company = known.companies.find((one) => site && sameSite(one.website) === site || name && sameName(one.name) === name), companyId = company?.id ?? (text(lead.company) ? `company-${lead.id}` : void 0), contactId = contact?.id ?? `contact-${lead.id}`;\n" +
    "  return {\n" +
    "    already: !1,\n" +
    "    contactId,\n" +
    "    ...companyId ? { companyId } : {},\n" +
    "    ...deal ? { dealId: `deal-${lead.id}` } : {},\n" +
    "    add: [...!company && companyId ? [{ kind: \"company\", id: companyId, name: lead.company, ...site ? { website: site } : {} }] : [], ...contact ? [] : [{ kind: \"contact\", id: contactId, name: lead.name, email: lead.email, phone: lead.phone, companyId }], ...deal ? [{ kind: \"deal\", id: `deal-${lead.id}`, ...deal, contactId, companyId, source: lead.source }] : []]\n" +
    "  };\n" +
    "}\n" +
    "function scoreLead(lead, rules) {\n" +
    "  let reasons = rules.filter((rule) => matches(lead, rule.when)).map(({ points, why }) => ({ points, why }));\n" +
    "  return { score: reasons.reduce((sum, one) => sum + one.points, 0), reasons };\n" +
    "}\n" +
    "function forecast(deals, stages, today) {\n" +
    "  let stage = new Map(stages.map((one) => [one.id, one])), months = /* @__PURE__ */ new Map(), overdue = [], stuck = [], noDate = [], won = 0, lost = 0, wonAfter = [], byStage = new Map(stages.map((one) => [one.id, { stage: one.id, deals: 0, amounts: {} }])), span = (from, to) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 864e5);\n" +
    "  for (let deal of deals) {\n" +
    "    let at = stage.get(deal.stage);\n" +
    "    if (!at) throw new Error(`Deal ${deal.id} is in the stage “${deal.stage}”, which is not in the list.`);\n" +
    "    let currency = deal.currency ?? \"\", kind = at.kind ?? \"open\", row = byStage.get(at.id);\n" +
    "    if (row.deals += 1, row.amounts[currency] = (row.amounts[currency] ?? 0) + deal.amount, kind === \"won\" && (won += 1, deal.created && deal.closed && wonAfter.push(span(deal.created, deal.closed))), kind === \"lost\") {\n" +
    "      lost += 1;\n" +
    "      continue;\n" +
    "    }\n" +
    "    let date = kind === \"won\" ? deal.closed ?? deal.closes : deal.closes;\n" +
    "    if (kind === \"open\" && deal.moved && at.days !== void 0 && span(deal.moved, today) > at.days && stuck.push({ id: deal.id, days: span(deal.moved, today) }), !date) {\n" +
    "      noDate.push(deal.id);\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (kind === \"open\" && date < today) {\n" +
    "      overdue.push(deal.id);\n" +
    "      continue;\n" +
    "    }\n" +
    "    let month = date.slice(0, 7), key = `${month}|${currency}`, held = months.get(key) ?? { month, currency, open: 0, weighted: 0, won: 0, deals: 0 };\n" +
    "    held.deals += 1, kind === \"won\" ? held.won += deal.amount : (held.open += deal.amount, held.weighted += deal.amount * at.chance / 100), months.set(key, held);\n" +
    "  }\n" +
    "  let neat = (value) => Number(value.toFixed(2)), sorted = wonAfter.sort((a, b) => a - b);\n" +
    "  return { months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency)).map((one) => ({ ...one, open: neat(one.open), weighted: neat(one.weighted), won: neat(one.won) })), stages: [...byStage.values()], winRate: won + lost ? Number((won / (won + lost)).toFixed(4)) : null, daysToWin: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null, overdue, stuck, noDate };\n" +
    "}\n" +
    "function openSpan(day, open, hours) {\n" +
    "  let span = hours.get(weekday(day));\n" +
    "  return !span || open.holidays?.includes(day) ? void 0 : [zonedMoment(day, clockMinutes(span[0]), open.zone ?? \"UTC\"), zonedMoment(day, clockMinutes(span[1]), open.zone ?? \"UTC\")];\n" +
    "}\n" +
    "var hoursOf = (open) => new Map(Object.entries(open.hours).map(([day, span]) => [weekdayNumber(day), span]));\n" +
    "function dueBy(from, minutes, open) {\n" +
    "  let zone = open.zone ?? \"UTC\", hours = hoursOf(open), left = minutes * 6e4, at = moment(from, zone);\n" +
    "  for (let day = inZone(at, zone).day, tries = 0; tries < 1500; day = addDays(day, 1), tries += 1) {\n" +
    "    let span = openSpan(day, open, hours);\n" +
    "    if (!span || span[1] <= at) continue;\n" +
    "    let start = Math.max(at, span[0]);\n" +
    "    if (span[1] - start >= left) return new Date(start + left).toISOString();\n" +
    "    left -= span[1] - start, at = span[1];\n" +
    "  }\n" +
    "  throw new Error(\"The desk is never open long enough: check its hours.\");\n" +
    "}\n" +
    "function openMinutes(from, to, open) {\n" +
    "  let zone = open.zone ?? \"UTC\", hours = hoursOf(open), a = moment(from, zone), b = moment(to, zone), total = 0;\n" +
    "  if (b > a) for (let day = inZone(a, zone).day, last = inZone(b, zone).day; day <= last; day = addDays(day, 1)) {\n" +
    "    let span = openSpan(day, open, hours);\n" +
    "    span && (total += Math.max(0, Math.min(b, span[1]) - Math.max(a, span[0])));\n" +
    "  }\n" +
    "  return total / 6e4;\n" +
    "}\n" +
    "function answerTimes(messages, promise, open, now, solvedAt) {\n" +
    "  let list = [...messages].sort((a, b) => moment(a.at) - moment(b.at)), answers = [], waiting, ours = 0;\n" +
    "  for (let one of list)\n" +
    "    if (one.by === \"customer\") waiting ??= one.at;\n" +
    "    else if (one.by === \"agent\" && waiting) {\n" +
    "      let minutes = openMinutes(waiting, one.at, open), allowed = answers.length ? promise.next ?? promise.first : promise.first;\n" +
    "      answers.push({ asked: waiting, answered: one.at, minutes, due: dueBy(waiting, allowed, open), late: minutes > allowed }), ours += minutes, waiting = void 0;\n" +
    "    }\n" +
    "  if (waiting && !solvedAt) {\n" +
    "    let minutes = openMinutes(waiting, now, open), allowed = answers.length ? promise.next ?? promise.first : promise.first;\n" +
    "    answers.push({ asked: waiting, minutes, due: dueBy(waiting, allowed, open), late: minutes > allowed }), ours += minutes;\n" +
    "  }\n" +
    "  let last = answers.at(-1);\n" +
    "  return { answers, waiting: !!(last && !last.answered), due: last && !last.answered ? last.due : null, late: answers.some((one) => one.late), workedMinutes: ours, solveLate: promise.solve !== void 0 ? ours > promise.solve : null };\n" +
    "}\n" +
    "function shareWork(waiting, agents, open, lastTurn = {}) {\n" +
    "  let load = new Map(agents.map((agent) => [agent.id, open.filter((one) => one.agent === agent.id).length])), turn = new Map(agents.map((agent) => [agent.id, lastTurn[agent.id] ?? \"\"])), given = [], left = [];\n" +
    "  return [...waiting].filter((one) => !one.agent).sort((a, b) => (b.urgent ?? 0) - (a.urgent ?? 0) || a.since.localeCompare(b.since)).forEach((one, index) => {\n" +
    "    let free = agents.filter((agent) => agent.online !== !1 && load.get(agent.id) < (agent.most ?? 1 / 0) && (!one.team || agent.team === one.team) && (one.needs ?? []).every((need) => agent.skills?.includes(need))).sort((a, b) => load.get(a.id) - load.get(b.id) || turn.get(a.id).localeCompare(turn.get(b.id)))[0];\n" +
    "    if (!free) {\n" +
    "      left.push(one.id);\n" +
    "      return;\n" +
    "    }\n" +
    "    load.set(free.id, load.get(free.id) + 1), turn.set(free.id, `~${String(index).padStart(9, \"0\")}`), given.push({ id: one.id, agent: free.id });\n" +
    "  }), { given, left };\n" +
    "}\n" +
    "function matches(record, rule, before) {\n" +
    "  if (\"all\" in rule) return rule.all.every((one) => matches(record, one, before));\n" +
    "  if (\"any\" in rule) return rule.any.some((one) => matches(record, one, before));\n" +
    "  if (\"not\" in rule) return !matches(record, rule.not, before);\n" +
    "  let read = (from) => rule.field.split(\".\").reduce((at, name) => at && typeof at == \"object\" ? at[name] : void 0, from), value = read(record), list = Array.isArray(value) ? value.map(folded) : [folded(value)], wanted = folded(rule.value), compare = () => {\n" +
    "    let a = Number(value), b = Number(rule.value);\n" +
    "    return text(value) === \"\" ? NaN : !Number.isNaN(a) && !Number.isNaN(b) ? a - b : text(value).localeCompare(text(rule.value));\n" +
    "  };\n" +
    "  switch (rule.test) {\n" +
    "    case \"is\":\n" +
    "      return list.includes(wanted);\n" +
    "    case \"not\":\n" +
    "      return !list.includes(wanted);\n" +
    "    case \"has\":\n" +
    "      return Array.isArray(value) ? list.includes(wanted) : list[0].includes(wanted);\n" +
    "    case \"without\":\n" +
    "      return Array.isArray(value) ? !list.includes(wanted) : !list[0].includes(wanted);\n" +
    "    case \"begins\":\n" +
    "      return list[0].startsWith(wanted);\n" +
    "    case \"above\":\n" +
    "      return compare() > 0;\n" +
    "    case \"below\":\n" +
    "      return compare() < 0;\n" +
    "    case \"empty\":\n" +
    "      return list.every((one) => !one);\n" +
    "    case \"filled\":\n" +
    "      return list.some(Boolean);\n" +
    "    case \"one of\":\n" +
    "      return (Array.isArray(rule.value) ? rule.value : [rule.value]).map(folded).some((one) => list.includes(one));\n" +
    "    case \"changed to\":\n" +
    "      return before !== void 0 && folded(read(before)) !== list[0] && list[0] === wanted;\n" +
    "    default:\n" +
    "      throw new Error(`“${String(rule.test)}” is not a test.`);\n" +
    "  }\n" +
    "}\n" +
    "function firedRules(rules, record, before, change) {\n" +
    "  let out = [];\n" +
    "  if (change.byRule) return out;\n" +
    "  for (let rule of rules) if (rule.on === \"added\" == (before === void 0) && (!rule.when || matches(record, rule.when, before)) && (out.push({ rule: rule.id, key: `${rule.id}:${record.id}:${change.id}`, do: rule.do }), rule.stop))\n" +
    "    break;\n" +
    "  return out;\n" +
    "}\n" +
    "function createAccess(roles) {\n" +
    "  let order = [\"no\", \"own\", \"team\", \"all\"], rules = (user, kind) => user.roles.map((role) => roles[role]?.[kind]).filter((rule) => rule !== void 0), reach = (user, kind, action) => rules(user, kind).reduce((most, rule) => order.indexOf(rule[action] ?? \"no\") > order.indexOf(most) ? rule[action] : most, \"no\"), may = (user, action, kind, record = {}) => {\n" +
    "    if (action === \"add\") return rules(user, kind).some((rule) => rule.add === !0);\n" +
    "    let far = reach(user, kind, action), teams = [record.team, ...Array.isArray(record.teams) ? record.teams : []].map(text).filter(Boolean);\n" +
    "    return far === \"all\" || far !== \"no\" && text(record.owner) === user.id || far === \"team\" && teams.some((team) => user.teams?.includes(team));\n" +
    "  }, without = (user, kind, which) => {\n" +
    "    let lists = rules(user, kind).filter((rule) => (which === \"hide\" ? rule.read : rule.change) !== void 0 && (which === \"hide\" ? rule.read : rule.change) !== \"no\").map((rule) => rule[which] ?? []);\n" +
    "    return new Set(lists.length ? lists.reduce((a, b) => a.filter((field) => b.includes(field))) : []);\n" +
    "  };\n" +
    "  return {\n" +
    "    may,\n" +
    "    reach,\n" +
    "    /** The record as this person may see it, or undefined. */\n" +
    "    show(user, kind, record) {\n" +
    "      if (!may(user, \"read\", kind, record)) return;\n" +
    "      let hidden = without(user, kind, \"hide\");\n" +
    "      return Object.fromEntries(Object.entries(record).filter(([field]) => !hidden.has(field)));\n" +
    "    },\n" +
    "    /** What of a change may be saved, and what was refused. Handing a record to another owner needs the right to change all. */\n" +
    "    accept(user, kind, record, change) {\n" +
    "      if (!may(user, \"change\", kind, record)) return { ok: !1, change: {}, refused: Object.keys(change) };\n" +
    "      let no = /* @__PURE__ */ new Set([...without(user, kind, \"locked\"), ...without(user, kind, \"hide\"), \"id\", ...reach(user, kind, \"change\") === \"all\" ? [] : [\"owner\", \"team\", \"teams\"]]);\n" +
    "      return { ok: !0, refused: Object.keys(change).filter((field) => no.has(field)), change: Object.fromEntries(Object.entries(change).filter(([field]) => !no.has(field))) };\n" +
    "    }\n" +
    "  };\n" +
    "}\n" },
  'xroga-orders': { global: 'xrogaOrders', names: ["createOrder","deliveryWays","priceCart","sendFrom"], body:
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`“${currency}” is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
    "    }\n" +
    "    digits.set(code, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "var roundWhole = (value) => {\n" +
    "  let near = Number(Math.abs(value).toPrecision(15));\n" +
    "  return Math.round(near) * (value < 0 ? -1 : 1) || 0;\n" +
    "};\n" +
    "function toMinor(amount, currency) {\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`“${amount}” is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "function shareOut(total, weights) {\n" +
    "  if (!weights.length) return [];\n" +
    "  if (weights.some((weight) => !(weight >= 0))) throw new Error(\"A share cannot be negative.\");\n" +
    "  let sum = weights.reduce((a, b) => a + b, 0), sign = total < 0 ? -1 : 1, whole = Math.abs(total), exact = weights.map((weight) => sum ? whole * (weight / sum) : whole / weights.length), parts = exact.map((part) => Math.floor(Number(part.toPrecision(15)))), left = whole - parts.reduce((a, b) => a + b, 0), order = exact.map((part, index) => [part - parts[index], index]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);\n" +
    "  for (let at = 0; left > 0; at = (at + 1) % order.length, left -= 1) parts[order[at][1]] += 1;\n" +
    "  return parts.map((part) => part * sign || 0);\n" +
    "}\n" +
    "\n" +
    "function priceCart(lines, options = {}) {\n" +
    "  let currency = options.currency ?? \"USD\", money = (minor) => fromMinor(minor, currency), codes = (options.codes ?? []).map((code) => code.trim().toLowerCase()).filter(Boolean), now = options.now ?? \"\";\n" +
    "  for (let line of lines) if (!(line.quantity > 0) || !Number.isInteger(line.quantity) || !(line.price >= 0)) throw new Error(`“${line.id}” needs a whole quantity above zero and a price of zero or more.`);\n" +
    "  let full = lines.map((line) => toMinor(line.price, currency) * line.quantity), whole = full.reduce((a, b) => a + b, 0), pieces = lines.reduce((sum, line) => sum + line.quantity, 0), refused = [], fit = [];\n" +
    "  for (let offer of options.offers ?? []) {\n" +
    "    if (!(!offer.code || codes.includes(offer.code.toLowerCase()))) continue;\n" +
    "    let why = offer.from && now && now < offer.from ? `It starts on ${offer.from}.` : offer.until && now && now > offer.until ? `It ended on ${offer.until}.` : offer.uses !== void 0 && (offer.used ?? 0) >= offer.uses ? \"It has been used up.\" : offer.perCustomer !== void 0 && (offer.usedByCustomer ?? 0) >= offer.perCustomer ? \"This customer has already used it.\" : offer.budget !== void 0 && (offer.spent ?? 0) >= offer.budget ? \"It has been used up.\" : offer.least !== void 0 && whole < toMinor(offer.least, currency) ? `It needs an order of ${offer.least} ${currency} or more.` : offer.leastItems !== void 0 && pieces < offer.leastItems ? `It needs ${offer.leastItems} items or more.` : lines.some((line) => fits(offer, line)) ? \"\" : \"Nothing in the cart is part of it.\";\n" +
    "    why ? refused.push({ id: offer.id, why }) : fit.push(offer);\n" +
    "  }\n" +
    "  for (let code of codes) (options.offers ?? []).some((offer) => offer.code?.toLowerCase() === code) || refused.push({ id: code, why: \"This code does not exist.\" });\n" +
    "  let use = (offers) => {\n" +
    "    let left = [...full], by = lines.map(() => []), used = [], delivery = toMinor(options.delivery ?? 0, currency);\n" +
    "    for (let offer of [...offers].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {\n" +
    "      let value = offer.value ?? 0, off = lines.map(() => 0);\n" +
    "      if (offer.kind === \"free-delivery\") {\n" +
    "        delivery && used.push({ id: offer.id, amount: money(delivery) }), delivery = 0;\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (!(value >= 0) || offer.kind === \"percent\" && value > 100) throw new Error(`The value of offer “${offer.id}” is not right.`);\n" +
    "      let on = lines.map((line, index) => fits(offer, line) ? index : -1).filter((index) => index >= 0 && left[index] > 0);\n" +
    "      if (offer.kind === \"buy-get\") {\n" +
    "        let buy = Math.trunc(offer.buy ?? 1), get = Math.trunc(offer.get ?? 1);\n" +
    "        if (buy < 1 || get < 1) throw new Error(`Offer “${offer.id}” needs whole numbers to buy and to get.`);\n" +
    "        let units = on.reduce((sum2, index) => sum2 + lines[index].quantity, 0), free = Math.min(Math.floor(units / (buy + get)) * get, offer.mostPieces ?? 1 / 0);\n" +
    "        for (let index of [...on].sort((a, b) => left[a] / lines[a].quantity - left[b] / lines[b].quantity)) {\n" +
    "          let take = Math.min(free, lines[index].quantity);\n" +
    "          if (off[index] = roundWhole(left[index] / lines[index].quantity * take * (offer.getPercent ?? 100) / 100), free -= take, !free) break;\n" +
    "        }\n" +
    "      } else {\n" +
    "        let most = offer.mostPieces ?? 1 / 0, part = on.map((index) => {\n" +
    "          let take = Math.min(most, lines[index].quantity);\n" +
    "          return most -= take, { index, take, worth: left[index] / lines[index].quantity * take };\n" +
    "        });\n" +
    "        if (offer.kind === \"percent\") for (let one of part) off[one.index] = roundWhole(one.worth * value / 100);\n" +
    "        else if (offer.per === \"each\") for (let one of part) off[one.index] = Math.min(toMinor(value, currency) * one.take, roundWhole(one.worth));\n" +
    "        else {\n" +
    "          let all = part.reduce((sum2, one) => sum2 + roundWhole(one.worth), 0), shares = shareOut(Math.min(toMinor(value, currency), all), part.map((one) => one.worth));\n" +
    "          part.forEach((one, place) => {\n" +
    "            off[one.index] = shares[place];\n" +
    "          });\n" +
    "        }\n" +
    "      }\n" +
    "      let sum = off.reduce((a, b) => a + b, 0);\n" +
    "      if (offer.budget !== void 0) {\n" +
    "        let rest = Math.max(toMinor(offer.budget, currency) - toMinor(offer.spent ?? 0, currency), 0);\n" +
    "        sum > rest && (off = shareOut(rest, off), sum = rest);\n" +
    "      }\n" +
    "      off.forEach((value2, index) => {\n" +
    "        let take = Math.min(value2, left[index]);\n" +
    "        left[index] -= take, take && by[index].push(offer.id);\n" +
    "      }), sum && used.push({ id: offer.id, amount: money(sum) });\n" +
    "    }\n" +
    "    return { left, by, used, delivery, total: left.reduce((a, b) => a + b, 0) + delivery };\n" +
    "  }, together = fit.filter((offer) => !offer.alone), choices = [use(together), ...fit.filter((offer) => offer.alone).map((offer) => use([offer]))], best = choices.reduce((a, b) => b.total < a.total ? b : a);\n" +
    "  for (let offer of fit) !best.used.some((one) => one.id === offer.id) && choices.length > 1 && refused.push({ id: offer.id, why: \"Another offer is better for you and the two do not go together.\" });\n" +
    "  return { currency, lines: lines.map((line, index) => ({ id: line.id, price: line.price, quantity: line.quantity, full: money(full[index]), discount: money(full[index] - best.left[index]), total: money(best.left[index]), offers: best.by[index] })), subtotal: money(whole), discount: money(whole - best.left.reduce((a, b) => a + b, 0)), delivery: money(best.delivery), total: money(best.total), used: best.used, refused };\n" +
    "}\n" +
    "var fits = (offer, line) => !offer.products?.length && !offer.tags?.length || !!offer.products?.includes(line.product) || !!line.tags?.some((tag) => offer.tags?.includes(tag));\n" +
    "function createOrder(setup) {\n" +
    "  let currency = setup.currency ?? \"USD\", total = toMinor(setup.total, currency), events = [], ids = /* @__PURE__ */ new Map(), sum = (kind) => events.reduce((all, event) => all + (event.kind === kind && \"amount\" in event ? toMinor(event.amount, currency) : 0), 0), units = (kind, line) => events.reduce((all, event) => all + (event.kind === kind && \"lines\" in event ? event.lines[line] ?? 0 : 0), 0), cancelled = () => events.some((event) => event.kind === \"cancelled\"), state = () => {\n" +
    "    let authorised = sum(\"authorised\"), captured = sum(\"captured\"), refunded = sum(\"refunded\"), ordered = setup.lines.reduce((all, line) => all + line.quantity, 0), of = (kind) => setup.lines.reduce((all, line) => all + units(kind, line.id), 0), sent = of(\"sent\"), delivered = of(\"delivered\"), returned = of(\"returned\"), toSend = Object.fromEntries(setup.lines.map((line) => [line.id, cancelled() ? 0 : line.quantity - units(\"sent\", line.id)]).filter(([, left]) => left > 0)), payment = refunded > 0 ? refunded >= captured ? \"refunded\" : \"part refunded\" : captured >= total ? \"paid\" : captured > 0 ? \"part paid\" : authorised > 0 ? \"authorised\" : \"unpaid\", delivery = returned > 0 ? returned >= sent ? \"returned\" : \"part returned\" : delivered > 0 ? delivered >= ordered ? \"delivered\" : \"part delivered\" : sent > 0 ? sent >= ordered ? \"sent\" : \"part sent\" : \"waiting\", may = [...!cancelled() && captured < total ? [\"pay\"] : [], ...!cancelled() && Object.keys(toSend).length && (captured >= total || authorised >= total) ? [\"send\"] : [], ...captured > refunded ? [\"refund\"] : [], ...sent > returned ? [\"return\"] : [], ...!cancelled() && !sent ? [\"cancel\"] : []];\n" +
    "    return { payment, delivery, cancelled: cancelled(), authorised: fromMinor(authorised, currency), captured: fromMinor(captured, currency), refunded: fromMinor(refunded, currency), toPay: fromMinor(cancelled() ? 0 : Math.max(total - captured, 0), currency), mayRefund: fromMinor(captured - refunded, currency), toSend, may };\n" +
    "  }, add = (event) => {\n" +
    "    let text = JSON.stringify(event), before = ids.get(event.id);\n" +
    "    if (before !== void 0) {\n" +
    "      if (before === text) return state();\n" +
    "      throw new Error(`Event ${event.id} was already kept with other figures.`);\n" +
    "    }\n" +
    "    if (\"amount\" in event) {\n" +
    "      let amount = toMinor(event.amount, currency);\n" +
    "      if (!(amount > 0)) throw new Error(\"An amount must be above zero.\");\n" +
    "      if (event.kind === \"refunded\" && amount > sum(\"captured\") - sum(\"refunded\")) throw new Error(`At most ${fromMinor(sum(\"captured\") - sum(\"refunded\"), currency)} ${currency} can be given back.`);\n" +
    "      if (event.kind === \"captured\" && sum(\"captured\") + amount > total) throw new Error(\"That is more than the order comes to.\");\n" +
    "    }\n" +
    "    if (\"lines\" in event) for (let [line, count] of Object.entries(event.lines)) {\n" +
    "      let one = setup.lines.find((known) => known.id === line);\n" +
    "      if (!one) throw new Error(`“${line}” is not in this order.`);\n" +
    "      let most = event.kind === \"sent\" ? one.quantity - units(\"sent\", line) : event.kind === \"delivered\" ? units(\"sent\", line) - units(\"delivered\", line) : units(\"sent\", line) - units(\"returned\", line);\n" +
    "      if (!Number.isInteger(count) || count < 1 || count > most) throw new Error(`At most ${most} of “${line}” can be ${event.kind} now.`);\n" +
    "      if (event.kind === \"sent\" && cancelled()) throw new Error(\"This order was cancelled.\");\n" +
    "    }\n" +
    "    if (event.kind === \"cancelled\" && events.some((one) => one.kind === \"sent\")) throw new Error(\"Part of it has been sent, so it can only be returned.\");\n" +
    "    return events.push(JSON.parse(text)), ids.set(event.id, text), state();\n" +
    "  };\n" +
    "  return setup.events?.forEach(add), { add, state, events: () => events.map((event) => ({ ...event })) };\n" +
    "}\n" +
    "function sendFrom(lines, places) {\n" +
    "  let left = /* @__PURE__ */ new Map(), stock = places.map((place) => ({ id: place.id, stock: { ...place.stock } })), parcels = [];\n" +
    "  for (let line of lines) left.set(line.product, (left.get(line.product) ?? 0) + line.quantity);\n" +
    "  let has = (place, product) => Math.max(place.stock[product] ?? 0, 0);\n" +
    "  for (; [...left.values()].some((value) => value > 0); ) {\n" +
    "    let next = stock.map((place) => ({ place, covers: [...left].reduce((sum, [product, need]) => sum + Math.min(need, has(place, product)), 0) })).reduce((best, one) => one.covers > (best?.covers ?? 0) ? one : best, void 0);\n" +
    "    if (!next) break;\n" +
    "    let items = {};\n" +
    "    for (let [product, need] of left) {\n" +
    "      let take = Math.min(need, has(next.place, product));\n" +
    "      take > 0 && (items[product] = take, left.set(product, need - take), next.place.stock[product] = has(next.place, product) - take);\n" +
    "    }\n" +
    "    parcels.push({ place: next.place.id, items });\n" +
    "  }\n" +
    "  return { parcels, missing: Object.fromEntries([...left].filter(([, value]) => value > 0)) };\n" +
    "}\n" +
    "function deliveryWays(cart, rates, currency = \"USD\") {\n" +
    "  let weight = cart.weight ?? 0, country = cart.country.toUpperCase();\n" +
    "  return rates.filter((rate) => (!rate.countries || rate.countries.includes(country)) && !rate.not?.includes(country) && (rate.mostKg === void 0 || weight <= rate.mostKg)).map((rate) => ({ id: rate.id, name: rate.name ?? rate.id, price: rate.freeFrom !== void 0 && cart.total >= rate.freeFrom ? 0 : fromMinor(toMinor(rate.price + (rate.perKg ?? 0) * weight, currency), currency), ...rate.days ? { days: rate.days } : {} })).sort((a, b) => a.price - b.price);\n" +
    "}\n" },
  'xroga-learn': { global: 'xrogaLearn', names: ["courseProgress","markQuiz","mastery","readNumber","reviewNext","shuffleFor"], body:
    "function dayNumber(day) {\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "\n" +
    "function mastery(attempts, rule = { right: 4, of: 5 }) {\n" +
    "  if (!(rule.right > 0 && rule.right <= rule.of)) throw new Error(\"The rule needs a number of right answers that is not above the number asked.\");\n" +
    "  let first = [], before = \"\";\n" +
    "  for (let attempt of attempts)\n" +
    "    attempt.question !== before && first.push(attempt), before = attempt.question;\n" +
    "  let results = first.map((attempt) => attempt.right && !attempt.hint), mastered = results.some((_, end) => results.slice(Math.max(0, end + 1 - rule.of), end + 1).filter(Boolean).length >= rule.right), last = results.slice(-rule.of), needed = 0;\n" +
    "  if (!mastered) for (needed = 1; needed < rule.right && [...results, ...Array(needed).fill(!0)].slice(-rule.of).filter(Boolean).length < rule.right; needed += 1) ;\n" +
    "  return { mastered, score: Math.min(1, last.filter(Boolean).length / rule.right), needed, last };\n" +
    "}\n" +
    "function courseProgress(lessons, done) {\n" +
    "  let byId = new Map(lessons.map((lesson) => [lesson.id, lesson])), children = /* @__PURE__ */ new Map();\n" +
    "  for (let lesson of lessons) if (lesson.parent) {\n" +
    "    if (!byId.has(lesson.parent)) throw new Error(`“${lesson.id}” belongs to “${lesson.parent}”, which is not in the course.`);\n" +
    "    children.set(lesson.parent, [...children.get(lesson.parent) ?? [], lesson]);\n" +
    "  }\n" +
    "  let part = /* @__PURE__ */ new Map(), path = /* @__PURE__ */ new Set(), read = (lesson) => {\n" +
    "    let known = part.get(lesson.id);\n" +
    "    if (known) return known;\n" +
    "    if (path.has(lesson.id)) throw new Error(`“${lesson.id}” is part of itself.`);\n" +
    "    path.add(lesson.id);\n" +
    "    let inside = children.get(lesson.id)?.filter((child) => !child.optional).map(read), weight2 = inside ? inside.reduce((sum, one) => sum + one.weight, 0) : lesson.weight ?? 1, found = { weight: weight2, done: inside ? weight2 ? inside.reduce((sum, one) => sum + one.done * one.weight, 0) / weight2 : 1 : Math.min(Math.max(done[lesson.id] ?? 0, 0), 1) };\n" +
    "    return path.delete(lesson.id), part.set(lesson.id, found), found;\n" +
    "  }, all = lessons.map((lesson) => ({ lesson, ...read(lesson) })), finished = (id) => (part.get(id)?.done ?? 0) >= 1, rows = all.map(({ lesson, done: value }) => ({ id: lesson.id, title: lesson.title ?? lesson.id, done: Number(value.toFixed(4)), state: value >= 1 ? \"done\" : (lesson.needs ?? []).every(finished) && (!lesson.parent || (byId.get(lesson.parent).needs ?? []).every(finished)) ? value > 0 ? \"started\" : \"open\" : \"locked\", group: children.has(lesson.id) })), tops = all.filter(({ lesson }) => !lesson.parent && !lesson.optional), weight = tops.reduce((sum, one) => sum + one.weight, 0), single = rows.filter((row) => !row.group);\n" +
    "  return { lessons: rows, done: weight ? Number((tops.reduce((sum, one) => sum + one.done * one.weight, 0) / weight).toFixed(4)) : 0, next: (single.find((row) => row.state === \"started\") ?? single.find((row) => row.state === \"open\" && !byId.get(row.id).optional))?.id ?? null };\n" +
    "}\n" +
    "var plain = (value) => String(value ?? \"\").normalize(\"NFKC\").toLowerCase().replace(/[.!?。؟،۔।,;:]+$/u, \"\").replace(/\\s+/g, \" \").trim();\n" +
    "function readNumber(value) {\n" +
    "  let text = String(value ?? \"\").trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776)).replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 2406)).replace(\"٫\", \".\").replace(/[−–]/g, \"-\").replace(/\\s/g, \"\"), part = /^(-?\\d+)\\/(\\d+)$/.exec(text);\n" +
    "  return part ? Number(part[2]) ? Number(part[1]) / Number(part[2]) : NaN : /^-?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?$/.test(text) ? Number(text.replace(/,/g, \"\")) : /^-?\\d*[.,]?\\d+$/.test(text) ? Number(text.replace(\",\", \".\")) : NaN;\n" +
    "}\n" +
    "function markQuiz(questions, answers, pass = 0.6) {\n" +
    "  let results = questions.map((question) => {\n" +
    "    let points = question.points ?? 1, answer = answers[question.id], empty = answer == null || answer === \"\" || Array.isArray(answer) && !answer.length, share2 = 0;\n" +
    "    if (question.kind === \"open\") share2 = empty ? 0 : null;\n" +
    "    else if (empty) share2 = 0;\n" +
    "    else if (question.kind === \"number\") share2 = Math.abs(readNumber(answer) - question.right) <= (question.within ?? 0) + 1e-9 ? 1 : 0;\n" +
    "    else if (question.kind === \"text\") share2 = question.right.some((right) => plain(right) === plain(answer)) ? 1 : 0;\n" +
    "    else if (question.kind === \"one\") share2 = question.right.includes(String(Array.isArray(answer) ? answer[0] : answer)) && !(Array.isArray(answer) && answer.length > 1) ? 1 : 0;\n" +
    "    else {\n" +
    "      let given = [...new Set((Array.isArray(answer) ? answer : [answer]).map(String))];\n" +
    "      share2 = question.kind === \"order\" ? given.length === question.right.length ? given.filter((one, index) => one === question.right[index]).length / question.right.length : 0 : Math.max(0, (given.filter((one) => question.right.includes(one)).length - given.filter((one) => !question.right.includes(one)).length) / question.right.length);\n" +
    "    }\n" +
    "    return { id: question.id, topic: question.topic, points, got: share2 === null ? null : Number((share2 * points).toFixed(4)) };\n" +
    "  }), most = results.reduce((sum, one) => sum + one.points, 0), got = results.reduce((sum, one) => sum + (one.got ?? 0), 0), open = results.filter((one) => one.got === null), topics = /* @__PURE__ */ new Map();\n" +
    "  for (let one of results) if (one.topic && one.got !== null) {\n" +
    "    let held = topics.get(one.topic) ?? { got: 0, of: 0 };\n" +
    "    held.got += one.got, held.of += one.points, topics.set(one.topic, held);\n" +
    "  }\n" +
    "  let share = most ? got / most : 0, waiting = open.reduce((sum, one) => sum + one.points, 0);\n" +
    "  return { got: Number(got.toFixed(4)), of: most, share: Number(share.toFixed(4)), toMark: open.map((one) => one.id), passed: share >= pass ? !0 : most && (got + waiting) / most >= pass ? null : !1, results, weakTopics: [...topics].filter(([, one]) => one.got / one.of < pass).sort((a, b) => a[1].got / a[1].of - b[1].got / b[1].of).map(([topic]) => topic) };\n" +
    "}\n" +
    "function reviewNext(card, grade, today) {\n" +
    "  let ease = Math.min(3, Math.max(1.3, (card?.ease ?? 2.5) + [-0.2, -0.15, 0, 0.15][grade])), before = card?.pause ?? 0, pause = grade === 0 ? 1 : before < 1 ? [1, 1, 2, 4][grade] : Math.min(365, Math.max(before + 1, Math.round(before * (grade === 1 ? 1.2 : grade === 3 ? ease * 1.3 : ease))));\n" +
    "  return { pause, ease: Number(ease.toFixed(2)), due: addDays(today, pause) };\n" +
    "}\n" +
    "function shuffleFor(items, seed) {\n" +
    "  let state = 2166136261;\n" +
    "  for (let letter of seed) state = Math.imul(state ^ letter.codePointAt(0), 16777619) >>> 0;\n" +
    "  let next = () => {\n" +
    "    state = state + 1831565813 >>> 0;\n" +
    "    let mixed = Math.imul(state ^ state >>> 15, state | 1);\n" +
    "    return mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61), ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;\n" +
    "  }, out = [...items];\n" +
    "  for (let at = out.length - 1; at > 0; at -= 1) {\n" +
    "    let other = Math.floor(next() * (at + 1));\n" +
    "    [out[at], out[other]] = [out[other], out[at]];\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" },
  'xroga-checks': { global: 'xrogaChecks', names: ["checkTable","quantile","suggestChecks"], body:
    "var isEmpty = (value) => value == null || typeof value == \"string\" && value.trim() === \"\", asNumber = (value) => typeof value == \"number\" ? value : typeof value == \"string\" && /^\\s*[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?\\s*$/i.test(value) ? Number(value) : NaN, DAY = /^\\d{4}-\\d{2}-\\d{2}(?:[T ]\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?:Z|[+-]\\d{2}:?\\d{2})?)?$/, isDay = (value) => typeof value == \"string\" && DAY.test(value) && !Number.isNaN(Date.parse(value.slice(0, 10))) && (/* @__PURE__ */ new Date(`${value.slice(0, 10)}T00:00:00Z`)).toISOString().startsWith(value.slice(0, 10)), TYPES = {\n" +
    "  number: (value) => Number.isFinite(asNumber(value)),\n" +
    "  whole: (value) => Number.isInteger(asNumber(value)),\n" +
    "  text: (value) => typeof value == \"string\",\n" +
    "  date: isDay,\n" +
    "  \"yes or no\": (value) => typeof value == \"boolean\" || /^(?:true|false|yes|no|0|1)$/i.test(String(value)),\n" +
    "  email: (value) => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(String(value)),\n" +
    "  web: (value) => {\n" +
    "    try {\n" +
    "      return /^https?:$/.test(new URL(String(value)).protocol);\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  },\n" +
    "  json: (value) => {\n" +
    "    if (typeof value != \"string\") return typeof value == \"object\";\n" +
    "    try {\n" +
    "      return JSON.parse(value), !0;\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  }\n" +
    "};\n" +
    "function compare(a, b) {\n" +
    "  let x = asNumber(a), y = asNumber(b);\n" +
    "  return !Number.isNaN(x) && !Number.isNaN(y) ? x - y : isDay(a) && isDay(b) ? Date.parse(String(a)) - Date.parse(String(b)) : Number.isNaN(x) && Number.isNaN(y) && typeof a == \"string\" && typeof b == \"string\" ? a < b ? -1 : a > b ? 1 : 0 : NaN;\n" +
    "}\n" +
    "var key = (value) => {\n" +
    "  let number = asNumber(value);\n" +
    "  return Number.isNaN(number) ? `t${typeof value == \"object\" ? JSON.stringify(value) : String(value)}` : `n${number}`;\n" +
    "};\n" +
    "function quantile(sorted, share) {\n" +
    "  let place = (sorted.length - 1) * share, low = Math.floor(place);\n" +
    "  return sorted.length ? sorted[low] + (sorted[Math.ceil(place)] - sorted[low]) * (place - low) : NaN;\n" +
    "}\n" +
    "function pattern(source) {\n" +
    "  if (source.length > 300 || /\\([^)]*[+*][^)]*\\)\\s*[+*{]/.test(source)) throw new Error(\"This pattern could take for ever. Write it without a repeat inside a repeat.\");\n" +
    "  return new RegExp(source, \"u\");\n" +
    "}\n" +
    "function checkTable(rows, checks, options = {}) {\n" +
    "  let names = new Set(rows.flatMap((row, index) => index < 1e3 ? Object.keys(row) : [])), most = options.examples ?? 5, results = checks.map((check) => {\n" +
    "    let label = check.note ?? [check.column ?? check.columns?.join(\" + \"), check.is, check.type ?? check.pattern ?? check.list?.slice(0, 6).join(\", \") ?? check.other ?? check.table, check.least !== void 0 || check.most !== void 0 ? `${check.least ?? \"…\"} to ${check.most ?? \"…\"}` : check.value].filter((part) => part !== void 0 && part !== \"\").join(\" \"), none = (why) => ({ check: label, ok: null, tested: 0, wrong: 0, examples: [], why }), missing = [check.column, check.other, check.where?.column, ...check.is === \"columns\" ? [] : check.columns ?? []].filter((name) => name !== void 0 && !names.has(name) && !(check.is === \"in table\" && name === check.other));\n" +
    "    if (check.is === \"columns\") {\n" +
    "      let wanted = check.columns ?? [], left = wanted.filter((name) => !names.has(name)), extra = check.strict ? [...names].filter((name) => !wanted.includes(name)) : [];\n" +
    "      return { check: label, ok: !left.length && !extra.length, tested: wanted.length, wrong: left.length + extra.length, examples: [], ...left.length || extra.length ? { why: [left.length && `missing: ${left.join(\", \")}`, extra.length && `not expected: ${extra.join(\", \")}`].filter(Boolean).join(\"; \") } : {} };\n" +
    "    }\n" +
    "    if (check.is === \"rows\") {\n" +
    "      let ok = (check.value === void 0 || rows.length === Number(check.value)) && (check.least === void 0 || rows.length >= Number(check.least)) && (check.most === void 0 || rows.length <= Number(check.most));\n" +
    "      return { check: label, ok, tested: rows.length, wrong: 0, found: rows.length, examples: [] };\n" +
    "    }\n" +
    "    if (missing.length) return none(`there is no column “${missing[0]}”`);\n" +
    "    if (!rows.length) return none(\"the table has no rows\");\n" +
    "    let inside = (value) => (check.least === void 0 || (check.strict ? compare(value, check.least) > 0 : compare(value, check.least) >= 0)) && (check.most === void 0 || (check.strict ? compare(value, check.most) < 0 : compare(value, check.most) <= 0)), picked = rows.map((row, index) => ({ row, index })).filter(({ row }) => !check.where || key(row[check.where.column]) === key(check.where.is)), column = check.column ?? check.columns?.[0];\n" +
    "    if (!column) return none(\"it names no column\");\n" +
    "    let each = (test, withEmpty = !1, show) => {\n" +
    "      let wrong = [], tested = 0, bad = 0;\n" +
    "      if (picked.forEach(({ row, index }, place) => {\n" +
    "        !withEmpty && (isEmpty(row[column]) || check.other !== void 0 && check.is !== \"in table\" && isEmpty(row[check.other])) || (tested += 1, test(row[column], row, place) || (bad += 1, wrong.length < most && wrong.push({ row: index + 1, value: show ? show(row) : row[column] ?? null })));\n" +
    "      }), !tested) return none(\"every value is empty\");\n" +
    "      let share = (tested - bad) / tested;\n" +
    "      return { check: label, ok: share >= (check.share ?? 1), tested, wrong: bad, share: Number(share.toFixed(4)), examples: wrong };\n" +
    "    }, figure = (work) => {\n" +
    "      let all = picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value)), values = all.map(asNumber).filter(Number.isFinite);\n" +
    "      if (!values.length) return none(\"no value is a number\");\n" +
    "      if (values.length < all.length) return { ...none(`${all.length - values.length} of ${all.length} values are not numbers`), ok: !1, tested: all.length, wrong: all.length - values.length };\n" +
    "      let found = Number(work(values).toPrecision(12)), aim = check.value === void 0 ? !0 : Math.abs(found - Number(check.value)) <= (check.within ?? 1e-9);\n" +
    "      return { check: label, ok: aim && inside(found), tested: values.length, wrong: 0, found, examples: [] };\n" +
    "    };\n" +
    "    try {\n" +
    "      switch (check.is) {\n" +
    "        case \"filled\":\n" +
    "          return each((value) => !isEmpty(value), !0);\n" +
    "        case \"unique\":\n" +
    "        case \"together unique\": {\n" +
    "          let fields = check.columns?.length ? check.columns : [column], sign = (row) => fields.map((name) => key(row[name])).join(\"\u0001\"), count2 = /* @__PURE__ */ new Map();\n" +
    "          for (let { row } of picked) fields.some((name) => isEmpty(row[name])) || count2.set(sign(row), (count2.get(sign(row)) ?? 0) + 1);\n" +
    "          return each((_, row) => (count2.get(sign(row)) ?? 1) === 1, !1, fields.length > 1 ? (row) => fields.map((name) => row[name]) : void 0);\n" +
    "        }\n" +
    "        case \"type\": {\n" +
    "          let test = TYPES[check.type ?? \"\"];\n" +
    "          return test ? each(test) : none(`“${check.type}” is not a type; use ${Object.keys(TYPES).join(\", \")}`);\n" +
    "        }\n" +
    "        case \"between\":\n" +
    "          return check.least === void 0 && check.most === void 0 ? none(\"it has no limit\") : each(inside);\n" +
    "        case \"one of\":\n" +
    "        case \"not one of\": {\n" +
    "          if (!check.list?.length) return none(\"it has no list\");\n" +
    "          let list = new Set(check.list.map(key));\n" +
    "          return each((value) => list.has(key(value)) === (check.is === \"one of\"));\n" +
    "        }\n" +
    "        case \"matches\":\n" +
    "        case \"not matches\": {\n" +
    "          let test = pattern(check.pattern ?? \"\");\n" +
    "          return each((value) => test.test(String(value).slice(0, 5e3)) === (check.is === \"matches\"));\n" +
    "        }\n" +
    "        case \"length\":\n" +
    "          return each((value) => {\n" +
    "            let size = [...String(value)].length;\n" +
    "            return size >= Number(check.least ?? 0) && size <= Number(check.most ?? 1 / 0);\n" +
    "          });\n" +
    "        case \"growing\":\n" +
    "        case \"falling\": {\n" +
    "          let before, turn = check.is === \"growing\" ? 1 : -1;\n" +
    "          return each((value) => {\n" +
    "            let ok = before === void 0 || (check.strict ? compare(value, before) * turn > 0 : compare(value, before) * turn >= 0);\n" +
    "            return before = value, ok;\n" +
    "          });\n" +
    "        }\n" +
    "        case \"equal\":\n" +
    "          return check.other === void 0 ? each((value) => key(value) === key(check.value)) : each((value, row) => key(value) === key(row[check.other]), !0, (row) => [row[column], row[check.other]]);\n" +
    "        case \"above\":\n" +
    "          return check.other === void 0 ? none(\"it needs another column to compare with\") : each((value, row) => check.strict === !1 ? compare(value, row[check.other]) >= 0 : compare(value, row[check.other]) > 0, !1, (row) => [row[column], row[check.other]]);\n" +
    "        case \"same\": {\n" +
    "          let first = picked.find(({ row }) => !isEmpty(row[column]))?.row[column];\n" +
    "          return each((value) => key(value) === key(first));\n" +
    "        }\n" +
    "        case \"sum\": {\n" +
    "          let parts = check.columns ?? [];\n" +
    "          return parts.length < 2 && check.other === void 0 ? none(\"it needs the columns to add\") : each((_, row) => Math.abs(parts.reduce((sum, name) => sum + (isEmpty(row[name]) ? 0 : asNumber(row[name])), 0) - (check.other !== void 0 ? asNumber(row[check.other]) : Number(check.value))) <= (check.within ?? 5e-3), !1, (row) => [...parts, ...check.other ? [check.other] : []].map((name) => row[name]));\n" +
    "        }\n" +
    "        case \"in table\": {\n" +
    "          let other = options.tables?.[check.table ?? \"\"];\n" +
    "          if (!other) return none(`there is no table “${check.table}”`);\n" +
    "          let field = check.other ?? column;\n" +
    "          if (!other.some((row) => field in row)) return none(`there is no column “${field}” in “${check.table}”`);\n" +
    "          let there = new Set(other.map((row) => key(row[field])));\n" +
    "          return each((value) => there.has(key(value)));\n" +
    "        }\n" +
    "        case \"no outliers\": {\n" +
    "          let values = picked.map(({ row }) => asNumber(row[column])).filter(Number.isFinite).sort((a, b) => a - b), low = quantile(values, 0.25), high = quantile(values, 0.75), room = (high - low) * Number(check.value ?? 3);\n" +
    "          return values.length < 8 ? none(\"there are too few numbers to tell\") : each((value) => {\n" +
    "            let number = asNumber(value);\n" +
    "            return !Number.isFinite(number) || number >= low - room && number <= high + room;\n" +
    "          });\n" +
    "        }\n" +
    "        case \"distinct\": {\n" +
    "          let found = new Set(picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value)).map(key)).size;\n" +
    "          return { check: label, ok: (check.value === void 0 || found === Number(check.value)) && inside(found), tested: picked.length, wrong: 0, found, examples: [] };\n" +
    "        }\n" +
    "        case \"mean\":\n" +
    "          return figure((values) => values.reduce((a, b) => a + b, 0) / values.length);\n" +
    "        case \"total\":\n" +
    "          return figure((values) => values.reduce((a, b) => a + b, 0));\n" +
    "        case \"median\":\n" +
    "          return figure((values) => quantile(values.sort((a, b) => a - b), 0.5));\n" +
    "        case \"middle\":\n" +
    "          return figure((values) => quantile(values.sort((a, b) => a - b), Number(check.share ?? 0.5)));\n" +
    "        case \"spread\":\n" +
    "          return figure((values) => {\n" +
    "            let mean = values.reduce((a, b) => a + b, 0) / values.length;\n" +
    "            return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(values.length - 1, 1));\n" +
    "          });\n" +
    "        default:\n" +
    "          return none(`“${check.is}” is not a check`);\n" +
    "      }\n" +
    "    } catch (error) {\n" +
    "      return none(error instanceof Error ? error.message : String(error));\n" +
    "    }\n" +
    "  }), count = (ok) => results.filter((result) => result.ok === ok).length;\n" +
    "  return { ok: results.length > 0 && results.every((result) => result.ok === !0), passed: count(!0), failed: count(!1), notDone: count(null), results };\n" +
    "}\n" +
    "function suggestChecks(rows) {\n" +
    "  if (rows.length < 5) return [];\n" +
    "  let out = [{ is: \"columns\", columns: [...new Set(rows.slice(0, 1e3).flatMap((row) => Object.keys(row)))] }];\n" +
    "  for (let column of out[0].columns) {\n" +
    "    let values = rows.map((row) => row[column]).filter((value) => !isEmpty(value)), full = values.length / rows.length;\n" +
    "    if (full >= 0.98 && out.push({ is: \"filled\", column, ...full < 1 ? { share: 0.98 } : {} }), values.length < 5) continue;\n" +
    "    let distinct = new Set(values.map(key)), type = [\"whole\", \"number\", \"date\", \"email\", \"web\"].find((name) => values.filter(TYPES[name]).length / values.length >= 0.97);\n" +
    "    if (type && out.push({ is: \"type\", column, type }), distinct.size / values.length >= 0.99 && (/(?:^|[_\\s])(?:id|no|number|code|email|sku|key)$/i.test(column) || /[a-z]Id$/.test(column) || type === \"email\") && out.push({ is: \"unique\", column }), type === \"whole\" || type === \"number\")\n" +
    "      values.map(asNumber).filter(Number.isFinite).reduce((least, value) => Math.min(least, value), 1 / 0) >= 0 && out.push({ is: \"between\", column, least: 0 }), distinct.size > 8 && out.push({ is: \"no outliers\", column });\n" +
    "    else if (!type && distinct.size <= 12 && values.length / distinct.size >= 4) {\n" +
    "      let count = /* @__PURE__ */ new Map();\n" +
    "      for (let value of values) {\n" +
    "        let held = count.get(key(value)) ?? { value, times: 0 };\n" +
    "        held.times += 1, count.set(key(value), held);\n" +
    "      }\n" +
    "      out.push({ is: \"one of\", column, list: [...count.values()].filter((one) => one.times > 1).map((one) => one.value) });\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" },
  'xroga-offline': { global: 'xrogaOffline', names: ["createOffline","describeFile","deviceStore","joinChanges","makeRoom","moveInPieces"], body:
    "var equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));\n" +
    "function sorted(value) {\n" +
    "  return Array.isArray(value) ? value.map(sorted) : value && typeof value == \"object\" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([name, inside]) => [name, sorted(inside)])) : value ?? null;\n" +
    "}\n" +
    "function joinChanges(base, mine, theirs) {\n" +
    "  let fields = {}, clashes = [];\n" +
    "  for (let field of /* @__PURE__ */ new Set([...Object.keys(theirs), ...Object.keys(mine), ...Object.keys(base ?? {})])) {\n" +
    "    let was = base?.[field], here = mine[field], there = theirs[field], changedHere = !equal(was, here), changedThere = !equal(was, there);\n" +
    "    changedHere && changedThere && !equal(here, there) && clashes.push({ field, mine: here, theirs: there });\n" +
    "    let value = changedHere ? here : there;\n" +
    "    value !== void 0 && (fields[field] = value);\n" +
    "  }\n" +
    "  return { fields, clashes };\n" +
    "}\n" +
    "function deviceStore(name) {\n" +
    "  let held, open = () => new Promise((done, fail) => {\n" +
    "    let ask = indexedDB.open(name, 1);\n" +
    "    ask.onupgradeneeded = () => {\n" +
    "      ask.result.createObjectStore(\"kept\");\n" +
    "    }, ask.onsuccess = () => done(ask.result), ask.onerror = () => fail(ask.error);\n" +
    "  }), run = async (mode, act) => {\n" +
    "    let db = await open();\n" +
    "    try {\n" +
    "      return await new Promise((done, fail) => {\n" +
    "        let work = db.transaction(\"kept\", mode), ask = act(work.objectStore(\"kept\"));\n" +
    "        work.oncomplete = () => done(ask.result), work.onerror = work.onabort = () => fail(work.error);\n" +
    "      });\n" +
    "    } finally {\n" +
    "      db.close();\n" +
    "    }\n" +
    "  };\n" +
    "  return {\n" +
    "    async read() {\n" +
    "      try {\n" +
    "        return await run(\"readonly\", (store) => store.get(\"all\"));\n" +
    "      } catch {\n" +
    "        return held;\n" +
    "      }\n" +
    "    },\n" +
    "    async write(value) {\n" +
    "      held = value;\n" +
    "      try {\n" +
    "        await run(\"readwrite\", (store) => store.put(value, \"all\"));\n" +
    "      } catch (error) {\n" +
    "        if (typeof indexedDB < \"u\" && error?.name === \"QuotaExceededError\") throw new Error(\"This device has no room left to keep more.\");\n" +
    "      }\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "async function createOffline(setup) {\n" +
    "  let now = setup.now ?? Date.now, newId = setup.newId ?? (() => globalThis.crypto?.randomUUID?.() ?? `${now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`), kept = await setup.store.read(), records = new Map(Object.entries(kept?.records ?? {})), queue = [...kept?.queue ?? []], clashes = [...kept?.clashes ?? []], refused = [...kept?.refused ?? []], cursor = kept?.cursor, running, sending, wait = 0, writing = Promise.resolve(), save = () => {\n" +
    "    let all = JSON.parse(JSON.stringify({ records: Object.fromEntries(records), queue, clashes, refused, cursor: cursor ?? null })), next = writing.catch(() => {\n" +
    "    }).then(() => setup.store.write(all));\n" +
    "    return writing = next, setup.onChange?.(), next;\n" +
    "  }, put = async (id, fields) => {\n" +
    "    let one = records.get(id), version = one?.version ?? 0, before = one && !one.gone ? one.fields : null, waiting = queue.findLast((change) => change.id === id && change.key !== sending);\n" +
    "    if (waiting) {\n" +
    "      if (waiting.fields = fields, !fields && waiting.version === 0 && !waiting.before && (queue.splice(queue.indexOf(waiting), 1), sending === void 0 || !queue.some((change) => change.id === id)))\n" +
    "        return records.delete(id), save();\n" +
    "    } else (fields || one) && queue.push({ key: newId(), id, fields, version, before });\n" +
    "    return records.set(id, { fields: fields ?? before ?? {}, base: one ? one.base : null, version, ...fields ? {} : { gone: !0 } }), save();\n" +
    "  }, receive = (id, theirs, version) => {\n" +
    "    let one = records.get(id), waiting = queue.findLast((change) => change.id === id);\n" +
    "    if (one && version <= one.version) return;\n" +
    "    if (!waiting) {\n" +
    "      theirs ? records.set(id, { fields: theirs, base: theirs, version }) : records.delete(id);\n" +
    "      return;\n" +
    "    }\n" +
    "    if (!theirs || !waiting.fields) {\n" +
    "      !theirs && waiting.fields ? (clashes.push({ id, field: \"\", mine: waiting.fields, theirs: null, at: now() }), records.set(id, { fields: waiting.fields, base: null, version })) : records.set(id, { fields: theirs ?? {}, base: theirs, version, gone: !0 }), waiting.version = version;\n" +
    "      return;\n" +
    "    }\n" +
    "    let joined = joinChanges(one?.base ?? null, waiting.fields, theirs);\n" +
    "    clashes.push(...joined.clashes.map((clash) => ({ id, ...clash, at: now() }))), waiting.fields = joined.fields, waiting.version = version, waiting.before = theirs, records.set(id, { fields: joined.fields, base: theirs, version });\n" +
    "  }, run = async () => {\n" +
    "    let sent = 0;\n" +
    "    try {\n" +
    "      if (setup.pull) {\n" +
    "        let got = await setup.pull(cursor);\n" +
    "        for (let row of got.rows) receive(row.id, row.fields, row.version);\n" +
    "        got.cursor !== void 0 && (cursor = got.cursor), await save();\n" +
    "      }\n" +
    "      for (; queue.length; ) {\n" +
    "        let change = queue[0];\n" +
    "        sending = change.key;\n" +
    "        let answer = await setup.send(JSON.parse(JSON.stringify(change)));\n" +
    "        if (answer.again) throw new Error(\"later\");\n" +
    "        queue.splice(queue.indexOf(change), 1), sending = void 0;\n" +
    "        let one = records.get(change.id), more = queue.some((other) => other.id === change.id);\n" +
    "        if (answer.error !== void 0 || answer.ok === !1)\n" +
    "          refused.push({ change, error: answer.error ?? \"refused\" }), !more && one && (one.base ? records.set(change.id, { fields: one.base, base: one.base, version: one.version }) : records.delete(change.id));\n" +
    "        else {\n" +
    "          sent += 1;\n" +
    "          let version = answer.version ?? change.version + 1, fields = answer.fields === void 0 ? change.fields : answer.fields;\n" +
    "          if (more) {\n" +
    "            one && (one.version = version, one.base = fields);\n" +
    "            for (let other of queue) other.id === change.id && (other.version = version, other.before = fields);\n" +
    "          } else fields ? records.set(change.id, { fields, base: fields, version }) : records.delete(change.id);\n" +
    "        }\n" +
    "        await save();\n" +
    "      }\n" +
    "      wait = 0;\n" +
    "    } catch {\n" +
    "      sending = void 0, wait = Math.min(wait ? wait * 2 : 2e3, 3e5);\n" +
    "    }\n" +
    "    return { sent, left: queue.length };\n" +
    "  }, sync = () => running ??= run().finally(() => {\n" +
    "    running = void 0;\n" +
    "  });\n" +
    "  return {\n" +
    "    get: (id) => {\n" +
    "      let one = records.get(id);\n" +
    "      return one && !one.gone ? { ...one.fields } : void 0;\n" +
    "    },\n" +
    "    all: () => [...records].filter(([, one]) => !one.gone).map(([id, one]) => ({ id, ...one.fields, waiting: queue.some((change) => change.id === id) })),\n" +
    "    async add(fields, id = newId()) {\n" +
    "      return await put(id, { ...fields }), id;\n" +
    "    },\n" +
    "    async change(id, fields) {\n" +
    "      let one = records.get(id);\n" +
    "      if (!one || one.gone) throw new Error(\"This record is not here any more.\");\n" +
    "      await put(id, { ...one.fields, ...fields });\n" +
    "    },\n" +
    "    remove: (id) => put(id, null),\n" +
    "    sync,\n" +
    "    waiting: () => queue.length,\n" +
    "    clashes: () => [...clashes],\n" +
    "    refused: () => refused.map((one) => ({ ...one })),\n" +
    "    /** Settles a clash after the person chose a value. */\n" +
    "    async settle(id, field, value) {\n" +
    "      clashes.splice(0, clashes.length, ...clashes.filter((clash) => clash.id !== id || clash.field !== field));\n" +
    "      let one = records.get(id);\n" +
    "      one && !one.gone && field && !equal(one.fields[field], value) ? await put(id, { ...one.fields, [field]: value }) : await save();\n" +
    "    },\n" +
    "    /** Syncs now, whenever the connection comes back, and again after a failure, with longer pauses. Gives a function that stops it. */\n" +
    "    start() {\n" +
    "      let stopped = !1, timer, go = async () => {\n" +
    "        stopped || (clearTimeout(timer), await sync(), !stopped && wait && (timer = setTimeout(() => {\n" +
    "          go();\n" +
    "        }, wait * (0.75 + Math.random() / 2))));\n" +
    "      }, back = () => {\n" +
    "        wait = 0, go();\n" +
    "      };\n" +
    "      return globalThis.addEventListener?.(\"online\", back), go(), () => {\n" +
    "        stopped = !0, clearTimeout(timer), globalThis.removeEventListener?.(\"online\", back);\n" +
    "      };\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "var hex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, \"0\")).join(\"\");\n" +
    "async function describeFile(file, piece = 512 * 1024) {\n" +
    "  let hashes = [];\n" +
    "  for (let at = 0; at < file.size; at += piece) hashes.push(hex(await crypto.subtle.digest(\"SHA-256\", await file.slice(at, at + piece).arrayBuffer())));\n" +
    "  return { size: file.size, piece, hashes };\n" +
    "}\n" +
    "async function moveInPieces(plan, way) {\n" +
    "  let there = new Set(await way.has()), left = plan.hashes.map((_, index) => index).filter((index) => !there.has(index)), all = plan.hashes.length, tries = way.tries ?? 5, pause = way.pause ?? ((ms) => new Promise((done2) => {\n" +
    "    setTimeout(done2, ms);\n" +
    "  })), done = all - left.length, failed;\n" +
    "  way.onProgress?.(done, all);\n" +
    "  let worker = async () => {\n" +
    "    for (let index = left.shift(); index !== void 0 && !failed; index = left.shift()) for (let round = 1; ; round += 1) {\n" +
    "      way.signal?.throwIfAborted();\n" +
    "      try {\n" +
    "        let bytes = await way.take(index, index * plan.piece, Math.min((index + 1) * plan.piece, plan.size));\n" +
    "        if (hex(await crypto.subtle.digest(\"SHA-256\", bytes)) !== plan.hashes[index]) throw new Error(`Piece ${index + 1} arrived damaged.`);\n" +
    "        await way.put(index, bytes, plan.hashes[index]), way.onProgress?.(done += 1, all);\n" +
    "        break;\n" +
    "      } catch (error) {\n" +
    "        if (round >= tries || way.signal?.aborted)\n" +
    "          throw failed ??= error, error;\n" +
    "        await pause(Math.min(500 * 2 ** (round - 1), 15e3));\n" +
    "      }\n" +
    "    }\n" +
    "  };\n" +
    "  await Promise.all(Array.from({ length: Math.min(way.atOnce ?? 3, Math.max(left.length, 1)) }, worker));\n" +
    "}\n" +
    "function makeRoom(files, need) {\n" +
    "  let drop = [], free = 0;\n" +
    "  for (let file of [...files].sort((a, b) => a.used - b.used)) {\n" +
    "    if (free >= need) break;\n" +
    "    !file.pinned && !file.busy && (drop.push(file.id), free += file.size);\n" +
    "  }\n" +
    "  return { drop: free >= need ? drop : [], enough: free >= need };\n" +
    "}\n" },
  'xroga-design': { global: 'xrogaDesign', names: ["alignLayers","arrange","bounds","createDesign","findLayer","resize","snap","toCss","toSvg","tokenValue","tokensCss","walk"], body:
    "var round = (value) => Number(value.toFixed(3)) || 0, copy = (value) => value === void 0 ? value : JSON.parse(JSON.stringify(value));\n" +
    "function walk(layers, see, parent, x = 0, y = 0) {\n" +
    "  for (let layer of layers)\n" +
    "    see(layer, parent, x + layer.x, y + layer.y), layer.children && walk(layer.children, see, layer, x + layer.x, y + layer.y);\n" +
    "}\n" +
    "function findLayer(layers, id) {\n" +
    "  let found;\n" +
    "  return walk(layers, (layer, parent, x, y) => {\n" +
    "    if (layer.id === id) {\n" +
    "      let list = parent ? parent.children : layers;\n" +
    "      found = { layer, ...parent ? { parent } : {}, list, at: list.indexOf(layer), x, y };\n" +
    "    }\n" +
    "  }), found;\n" +
    "}\n" +
    "function tokenValue(design, value, path = []) {\n" +
    "  if (typeof value != \"string\" || !value.includes(\"{\")) return value;\n" +
    "  let one = (name) => {\n" +
    "    if (path.includes(name)) throw new Error(`${[...path, name].join(\" → \")}: a name cannot stand for itself.`);\n" +
    "    let own = (design.theme ? design.themes?.[design.theme]?.[name] : void 0) ?? design.tokens[name];\n" +
    "    if (own === void 0) throw new Error(`There is no “${name}” among the shared values.`);\n" +
    "    return tokenValue(design, own, [...path, name]);\n" +
    "  }, whole = /^\\{([^{}]+)\\}$/.exec(value.trim());\n" +
    "  if (whole) return one(whole[1]);\n" +
    "  let filled = value.replace(/\\{([^{}]+)\\}/g, (_, name) => String(one(name))), sum = /^\\s*(-?[\\d.]+)\\s*([-+*/])\\s*(-?[\\d.]+)\\s*$/.exec(filled);\n" +
    "  if (!sum) return filled;\n" +
    "  let a = Number(sum[1]), b = Number(sum[3]);\n" +
    "  return round(sum[2] === \"+\" ? a + b : sum[2] === \"-\" ? a - b : sum[2] === \"*\" ? a * b : b ? a / b : 0);\n" +
    "}\n" +
    "function resize(layer, w, h) {\n" +
    "  let fit = (pin, at, size, was, now) => {\n" +
    "    switch (pin ?? (layer.kind === \"group\" ? \"scale\" : \"start\")) {\n" +
    "      case \"end\":\n" +
    "        return [at + now - was, size];\n" +
    "      case \"both\":\n" +
    "        return [at, Math.max(size + now - was, 1)];\n" +
    "      case \"center\":\n" +
    "        return [at + (now - was) / 2, size];\n" +
    "      case \"scale\":\n" +
    "        return was ? [at * now / was, Math.max(size * now / was, 1)] : [at, size];\n" +
    "      default:\n" +
    "        return [at, size];\n" +
    "    }\n" +
    "  }, next = { ...layer, w: round(Math.max(w, 1)), h: round(Math.max(h, 1)) };\n" +
    "  return layer.children && !layer.flow && (next.children = layer.children.map((child) => {\n" +
    "    let [x, cw] = fit(child.pinX, child.x, child.w, layer.w, next.w), [y, ch] = fit(child.pinY, child.y, child.h, layer.h, next.h);\n" +
    "    return { ...resize(child, cw, ch), x: round(x), y: round(y) };\n" +
    "  })), next;\n" +
    "}\n" +
    "var pads = (flow) => Array.isArray(flow.padding) ? flow.padding : Array(4).fill(flow.padding ?? 0);\n" +
    "function arrange(layer) {\n" +
    "  let next = { ...layer, ...layer.children ? { children: layer.children.map(arrange) } : {} }, flow = next.flow;\n" +
    "  if (!flow || !next.children) return next;\n" +
    "  let row = (flow.direction ?? \"row\") === \"row\", [top, right, bottom, left] = pads(flow), gap = flow.gap ?? 0, shown = next.children.filter((child) => !child.hidden), main = (child) => row ? child.w : child.h, cross = (child) => row ? child.h : child.w, grows = (child) => row ? child.growX : child.growY, hugMain = row ? next.hugX : next.hugY, hugCross = row ? next.hugY : next.hugX, before = row ? left + right : top + bottom, around = row ? top + bottom : left + right, room = (row ? next.w : next.h) - before;\n" +
    "  hugMain && (room = shown.reduce((sum, child) => sum + main(child), 0) + gap * Math.max(shown.length - 1, 0));\n" +
    "  let lines = [[]], used = 0;\n" +
    "  for (let child of shown) {\n" +
    "    let size = grows(child) ? 0 : main(child), line = lines.at(-1);\n" +
    "    flow.wrap && !hugMain && line.length && used + gap + size > room + 0.01 ? (lines.push([child]), used = size) : (used += (line.length ? gap : 0) + size, line.push(child));\n" +
    "  }\n" +
    "  let tall = lines.map((line) => line.reduce((most, child) => Math.max(most, cross(child)), 0)), allTall = tall.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);\n" +
    "  hugMain && (next = { ...next, [row ? \"w\" : \"h\"]: round(room + before) }), hugCross && (next = { ...next, [row ? \"h\" : \"w\"]: round(allTall + around) }), lines.length === 1 && !hugCross && (tall[0] = Math.max((row ? next.h : next.w) - around, 0));\n" +
    "  let placed = /* @__PURE__ */ new Map(), acrossAt = row ? top : left;\n" +
    "  return lines.forEach((line, index) => {\n" +
    "    let growing = line.filter(grows), fixed = line.filter((child) => !grows(child)).reduce((sum, child) => sum + main(child), 0) + gap * Math.max(line.length - 1, 0), each = growing.length ? Math.max((room - fixed) / growing.length, 1) : 0, spare = growing.length ? 0 : Math.max(room - fixed, 0), just = flow.justify ?? \"start\", at = (row ? left : top) + (just === \"center\" ? spare / 2 : just === \"end\" ? spare : just === \"around\" ? spare / line.length / 2 : 0), between = gap + (just === \"between\" && line.length > 1 ? spare / (line.length - 1) : just === \"around\" ? spare / line.length : 0);\n" +
    "    for (let child of line) {\n" +
    "      let long = grows(child) ? each : main(child), stretch = flow.align === \"stretch\" || (row ? child.growY : child.growX), wide = stretch ? tall[index] : cross(child), off = stretch || !flow.align || flow.align === \"start\" ? 0 : (tall[index] - wide) * (flow.align === \"center\" ? 0.5 : 1), w = row ? long : wide, h = row ? wide : long, sized = w !== child.w || h !== child.h ? arrange(resize(child, w, h)) : child;\n" +
    "      placed.set(child.id, { ...sized, x: round(row ? at : acrossAt + off), y: round(row ? acrossAt + off : at) }), at += long + between;\n" +
    "    }\n" +
    "    acrossAt += tall[index] + gap;\n" +
    "  }), { ...next, children: (next.children ?? []).map((child) => placed.get(child.id) ?? child) };\n" +
    "}\n" +
    "function alignLayers(layers, how, within) {\n" +
    "  if (!layers.length) return [];\n" +
    "  let box = within ?? bounds(layers);\n" +
    "  if (how === \"spread-x\" || how === \"spread-y\") {\n" +
    "    let at = how === \"spread-x\" ? \"x\" : \"y\", size = how === \"spread-x\" ? \"w\" : \"h\", order = [...layers].sort((a, b) => a[at] - b[at]), gap = (box[size] - layers.reduce((sum, layer) => sum + layer[size], 0)) / Math.max(layers.length - 1, 1), places = /* @__PURE__ */ new Map(), place = box[at];\n" +
    "    for (let layer of order)\n" +
    "      places.set(layer.id, round(place)), place += layer[size] + gap;\n" +
    "    return layers.map((layer) => ({ ...layer, [at]: places.get(layer.id) }));\n" +
    "  }\n" +
    "  return layers.map((layer) => how === \"left\" ? { ...layer, x: box.x } : how === \"right\" ? { ...layer, x: round(box.x + box.w - layer.w) } : how === \"center\" ? { ...layer, x: round(box.x + (box.w - layer.w) / 2) } : how === \"top\" ? { ...layer, y: box.y } : how === \"bottom\" ? { ...layer, y: round(box.y + box.h - layer.h) } : { ...layer, y: round(box.y + (box.h - layer.h) / 2) });\n" +
    "}\n" +
    "function bounds(layers) {\n" +
    "  let x = Math.min(...layers.map((layer) => layer.x)), y = Math.min(...layers.map((layer) => layer.y));\n" +
    "  return { x, y, w: round(Math.max(...layers.map((layer) => layer.x + layer.w)) - x), h: round(Math.max(...layers.map((layer) => layer.y + layer.h)) - y) };\n" +
    "}\n" +
    "function snap(moving, others, near = 6) {\n" +
    "  let lines = [], one = (axis, size) => {\n" +
    "    let best;\n" +
    "    for (let other of others) for (let to of [other[axis], other[axis] + other[size] / 2, other[axis] + other[size]]) for (let from of [moving[axis], moving[axis] + moving[size] / 2, moving[axis] + moving[size]]) Math.abs(to - from) <= near && Math.abs(to - from) < Math.abs(best?.off ?? 1 / 0) && (best = { off: to - from, at: to });\n" +
    "    return best && lines.push({ axis, at: best.at }), round(moving[axis] + (best?.off ?? 0));\n" +
    "  };\n" +
    "  return { x: one(\"x\", \"w\"), y: one(\"y\", \"h\"), lines };\n" +
    "}\n" +
    "var LOOK = [\"fill\", \"line\", \"lineWidth\", \"radius\", \"opacity\", \"text\", \"size\", \"weight\", \"font\", \"leading\", \"textAlign\", \"src\", \"hidden\", \"w\", \"h\", \"x\", \"y\"];\n" +
    "function createDesign(saved, options = {}) {\n" +
    "  let design = { layers: [], tokens: {}, components: {}, ...copy(saved ?? {}) }, count = 0, group, back = [], forward = [];\n" +
    "  walk(design.layers, () => {\n" +
    "    count += 1;\n" +
    "  });\n" +
    "  let newId = options.newId ?? (() => {\n" +
    "    let id;\n" +
    "    do\n" +
    "      count += 1, id = `l${count.toString(36)}`;\n" +
    "    while (findLayer(design.layers, id));\n" +
    "    return id;\n" +
    "  }), edit = (change, name) => {\n" +
    "    let before = JSON.stringify(design), draft = JSON.parse(before);\n" +
    "    return change(draft), draft.layers = draft.layers.map(arrange), JSON.stringify(draft) === before || ((!name || name !== group || !back.length) && (back.push(before), back.length > (options.most ?? 100) && back.shift()), group = name, forward.length = 0, design = draft, options.onChange?.(design)), design;\n" +
    "  }, go = (from, to) => {\n" +
    "    let state = from.pop();\n" +
    "    return state === void 0 ? !1 : (to.push(JSON.stringify(design)), design = JSON.parse(state), group = void 0, options.onChange?.(design), !0);\n" +
    "  }, need = (draft, id) => {\n" +
    "    let found = findLayer(draft.layers, id);\n" +
    "    if (!found) throw new Error(`There is no layer “${id}”.`);\n" +
    "    return found;\n" +
    "  }, fresh = (layer, component) => ({ ...layer, id: newId(), ...component ? { part: layer.part ?? layer.id } : {}, ...layer.children ? { children: layer.children.map((child) => fresh(child, component)) } : {} });\n" +
    "  return {\n" +
    "    get: () => design,\n" +
    "    edit,\n" +
    "    undo: () => go(back, forward),\n" +
    "    redo: () => go(forward, back),\n" +
    "    canUndo: () => back.length > 0,\n" +
    "    canRedo: () => forward.length > 0,\n" +
    "    /** Ends a gesture, so the next edit with the same name is a new step. */\n" +
    "    done: () => {\n" +
    "      group = void 0;\n" +
    "    },\n" +
    "    add(layer, into, at) {\n" +
    "      let id = layer.id ?? newId();\n" +
    "      if (findLayer(design.layers, id)) throw new Error(`There is already a layer “${id}”.`);\n" +
    "      return edit((draft) => {\n" +
    "        let list = into ? need(draft, into).layer.children ??= [] : draft.layers;\n" +
    "        list.splice(at ?? list.length, 0, { ...copy(layer), id });\n" +
    "      }), id;\n" +
    "    },\n" +
    "    change: (id, change, name) => edit((draft) => {\n" +
    "      let { list, at, layer } = need(draft, id), { w = layer.w, h = layer.h, ...rest } = change;\n" +
    "      list[at] = { ...resize(layer, w, h), ...copy(rest) };\n" +
    "    }, name),\n" +
    "    remove: (ids) => edit((draft) => {\n" +
    "      for (let id of ids) {\n" +
    "        let found = findLayer(draft.layers, id);\n" +
    "        found && !found.layer.locked && found.list.splice(found.at, 1);\n" +
    "      }\n" +
    "    }),\n" +
    "    /** Moves a layer into another, or to the canvas, without moving it on the screen. */\n" +
    "    moveInto: (id, into, at) => edit((draft) => {\n" +
    "      let found = need(draft, id), layer = found.layer;\n" +
    "      if (into && (into === id || findLayer(layer.children ?? [], into))) throw new Error(\"A layer cannot go inside itself.\");\n" +
    "      found.list.splice(found.at, 1);\n" +
    "      let goal = into ? need(draft, into) : void 0, list = goal ? goal.layer.children ??= [] : draft.layers;\n" +
    "      list.splice(at ?? list.length, 0, { ...layer, x: round(found.x - (goal?.x ?? 0)), y: round(found.y - (goal?.y ?? 0)) });\n" +
    "    }),\n" +
    "    group(ids) {\n" +
    "      let id = newId();\n" +
    "      return edit((draft) => {\n" +
    "        let first = need(draft, ids[0]), list = first.list, chosen = list.filter((layer) => ids.includes(layer.id));\n" +
    "        if (chosen.length !== ids.length) throw new Error(\"Only layers in the same place can be put in one group.\");\n" +
    "        let box = bounds(chosen), at = list.indexOf(chosen.at(-1)) - chosen.length + 1;\n" +
    "        for (let layer of chosen) list.splice(list.indexOf(layer), 1);\n" +
    "        list.splice(at, 0, { id, kind: \"group\", ...box, children: chosen.map((layer) => ({ ...layer, x: round(layer.x - box.x), y: round(layer.y - box.y) })) });\n" +
    "      }), id;\n" +
    "    },\n" +
    "    ungroup: (id) => edit((draft) => {\n" +
    "      let { layer, list, at } = need(draft, id);\n" +
    "      layer.kind === \"group\" && list.splice(at, 1, ...(layer.children ?? []).map((child) => ({ ...child, x: round(child.x + layer.x), y: round(child.y + layer.y) })));\n" +
    "    }),\n" +
    "    /** Makes a component of a layer; the layer becomes its first copy. */\n" +
    "    makeComponent: (id, name) => edit((draft) => {\n" +
    "      if (draft.components[name]) throw new Error(`There is already a component “${name}”.`);\n" +
    "      let { layer, list, at } = need(draft, id);\n" +
    "      draft.components[name] = copy(layer);\n" +
    "      let mark = (one) => ({ ...one, part: one.id, ...one.children ? { children: one.children.map(mark) } : {} });\n" +
    "      list[at] = { ...mark(layer), of: name };\n" +
    "    }),\n" +
    "    place(name, x, y, into) {\n" +
    "      let from = design.components[name];\n" +
    "      if (!from) throw new Error(`There is no component “${name}”.`);\n" +
    "      let layer = { ...fresh(copy(from), name), of: name, x, y };\n" +
    "      return edit((draft) => {\n" +
    "        (into ? need(draft, into).layer.children ??= [] : draft.layers).push(layer);\n" +
    "      }), layer.id;\n" +
    "    },\n" +
    "    /** Changes a component. Its copies follow, except where someone changed a copy by hand. */\n" +
    "    changeComponent: (name, change) => edit((draft) => {\n" +
    "      let before = draft.components[name];\n" +
    "      if (!before) throw new Error(`There is no component “${name}”.`);\n" +
    "      let after = copy(before);\n" +
    "      change(after), draft.components[name] = arrange(after);\n" +
    "      let old = /* @__PURE__ */ new Map();\n" +
    "      walk([before], (layer) => {\n" +
    "        old.set(layer.id, layer);\n" +
    "      });\n" +
    "      let follow = (master, one, root) => {\n" +
    "        let was = old.get(master.id);\n" +
    "        if (!one) return { ...fresh(copy(master), name) };\n" +
    "        let next = { ...one, kind: master.kind, ...master.flow || was?.flow ? { flow: JSON.stringify(one.flow) === JSON.stringify(was?.flow) ? copy(master.flow) : one.flow } : {} };\n" +
    "        for (let field of LOOK) !(root && (field === \"x\" || field === \"y\")) && was && JSON.stringify(one[field]) === JSON.stringify(was[field]) && Object.assign(next, { [field]: master[field] });\n" +
    "        return master.children && (next.children = [...master.children.map((child) => follow(child, one.children?.find((own) => own.part === child.id), !1)), ...(one.children ?? []).filter((own) => !own.part)]), next;\n" +
    "      }, visit = (list) => list.forEach((layer, index) => {\n" +
    "        layer.of === name ? list[index] = follow(draft.components[name], layer, !0) : layer.children && visit(layer.children);\n" +
    "      });\n" +
    "      visit(draft.layers);\n" +
    "    })\n" +
    "  };\n" +
    "}\n" +
    "var xml = (value) => String(value).replace(/[&<>\"']/g, (letter) => `&#${letter.charCodeAt(0)};`).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/g, \"\");\n" +
    "function toSvg(design, id) {\n" +
    "  let found = id ? findLayer(design.layers, id) : void 0, roots = found ? [{ ...found.layer, x: 0, y: 0 }] : design.layers, box = roots.length ? bounds(roots) : { x: 0, y: 0, w: 1, h: 1 }, value = (one) => tokenValue(design, one), clips = [], draw = (layer) => {\n" +
    "    if (layer.hidden) return \"\";\n" +
    "    let paint = `fill=\"${xml(value(layer.fill) ?? \"none\")}\"${layer.line ? ` stroke=\"${xml(value(layer.line))}\" stroke-width=\"${Number(value(layer.lineWidth) ?? 1)}\"` : \"\"}`, place = `translate(${layer.x} ${layer.y})${layer.turn ? ` rotate(${layer.turn} ${layer.w / 2} ${layer.h / 2})` : \"\"}`, radius = Number(value(layer.radius) ?? 0), size = `width=\"${layer.w}\" height=\"${layer.h}\"`, body2 = \"\";\n" +
    "    if (layer.kind === \"box\" || layer.kind === \"board\") body2 = `<rect ${size} rx=\"${radius}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"ellipse\") body2 = `<ellipse cx=\"${layer.w / 2}\" cy=\"${layer.h / 2}\" rx=\"${layer.w / 2}\" ry=\"${layer.h / 2}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"path\" && /^[MmLlHhVvCcSsQqTtAaZz\\d\\s.,+\\-eE]*$/.test(layer.d ?? \"\")) body2 = `<path d=\"${layer.d ?? \"\"}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"image\" && /^(?:data:image\\/(?:png|jpeg|webp|gif|avif);base64,|https:\\/\\/)/.test(layer.src ?? \"\")) body2 = `<image href=\"${xml(layer.src)}\" ${size} preserveAspectRatio=\"xMidYMid slice\"/>`;\n" +
    "    else if (layer.kind === \"text\") {\n" +
    "      let px = Number(value(layer.size) ?? 16), align = layer.textAlign ?? \"left\", at = align === \"left\" ? 0 : align === \"center\" ? layer.w / 2 : layer.w;\n" +
    "      body2 = `<text font-size=\"${px}\" font-weight=\"${layer.weight ?? 400}\" font-family=\"${xml(value(layer.font) ?? \"sans-serif\")}\" text-anchor=\"${align === \"left\" ? \"start\" : align === \"center\" ? \"middle\" : \"end\"}\" fill=\"${xml(value(layer.fill) ?? \"#000\")}\">${(layer.text ?? \"\").split(`\n" +
    "`).map((line, index) => `<tspan x=\"${at}\" y=\"${round(px * 0.9 + index * px * (layer.leading ?? 1.3))}\">${xml(line) || \" \"}</tspan>`).join(\"\")}</text>`;\n" +
    "    }\n" +
    "    let inside = (layer.children ?? []).map(draw).join(\"\");\n" +
    "    return inside && layer.kind === \"board\" && (clips.push(`<clipPath id=\"c${clips.length}\"><rect ${size} rx=\"${radius}\"/></clipPath>`), inside = `<g clip-path=\"url(#c${clips.length - 1})\">${inside}</g>`), `<g transform=\"${place}\"${layer.opacity !== void 0 && layer.opacity < 1 ? ` opacity=\"${layer.opacity}\"` : \"\"}>${body2}${inside}</g>`;\n" +
    "  }, body = roots.map(draw).join(\"\");\n" +
    "  return `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"${box.x} ${box.y} ${box.w} ${box.h}\" width=\"${box.w}\" height=\"${box.h}\">${clips.length ? `<defs>${clips.join(\"\")}</defs>` : \"\"}${body}</svg>`;\n" +
    "}\n" +
    "var cssName = (name) => name.replace(/[^a-z\\d]+/gi, \"-\").replace(/^-|-$/g, \"\").toLowerCase();\n" +
    "function toCss(design, id) {\n" +
    "  let found = findLayer(design.layers, id);\n" +
    "  if (!found) throw new Error(`There is no layer “${id}”.`);\n" +
    "  let { layer, parent } = found, rules = [], share = (value, unit = \"\") => {\n" +
    "    let name = typeof value == \"string\" ? /^\\{([^{}]+)\\}$/.exec(value)?.[1] : void 0;\n" +
    "    if (name) return `var(--${cssName(name)})`;\n" +
    "    let read = tokenValue(design, value);\n" +
    "    return typeof read == \"number\" ? `${read}${unit}` : String(read).replace(/[;{}]/g, \"\");\n" +
    "  }, flow = layer.flow, side = { start: \"flex-start\", center: \"center\", end: \"flex-end\", between: \"space-between\", around: \"space-around\", stretch: \"stretch\" };\n" +
    "  return parent && !parent.flow && rules.push(\"position: absolute\", `left: ${layer.x}px`, `top: ${layer.y}px`), parent?.flow && ((parent.flow.direction ?? \"row\") === \"row\" ? layer.growX : layer.growY) ? rules.push(\"flex: 1\") : layer.hugX || rules.push(`width: ${layer.w}px`), !layer.hugY && layer.kind !== \"text\" && rules.push(`height: ${layer.h}px`), flow ? rules.push(\"display: flex\", `flex-direction: ${flow.direction ?? \"row\"}`, `gap: ${flow.gap ?? 0}px`, `padding: ${pads(flow).map((pad) => `${pad}px`).join(\" \")}`, `justify-content: ${side[flow.justify ?? \"start\"]}`, `align-items: ${side[flow.align ?? \"start\"]}`, ...flow.wrap ? [\"flex-wrap: wrap\"] : []) : layer.children?.length && !parent && rules.push(\"position: relative\"), layer.fill && rules.push(`${layer.kind === \"text\" ? \"color\" : \"background\"}: ${share(layer.fill)}`), layer.line && rules.push(`border: ${share(layer.lineWidth ?? 1, \"px\")} solid ${share(layer.line)}`), layer.kind === \"ellipse\" ? rules.push(\"border-radius: 50%\") : layer.radius && rules.push(`border-radius: ${share(layer.radius, \"px\")}`), layer.kind === \"text\" && rules.push(`font-size: ${share(layer.size ?? 16, \"px\")}`, `font-weight: ${layer.weight ?? 400}`, `line-height: ${layer.leading ?? 1.3}`, ...layer.textAlign ? [`text-align: ${layer.textAlign}`] : []), layer.opacity !== void 0 && layer.opacity < 1 && rules.push(`opacity: ${layer.opacity}`), layer.turn && rules.push(`transform: rotate(${layer.turn}deg)`), `.${cssName(layer.name ?? layer.id) || \"layer\"} {\n" +
    "${rules.map((rule) => `  ${rule};`).join(`\n" +
    "`)}\n" +
    "}`;\n" +
    "}\n" +
    "function tokensCss(design) {\n" +
    "  let block = (at, values, theme) => `${at} {\n" +
    "${Object.keys(values).map((name) => `  --${cssName(name)}: ${String(tokenValue({ ...design, ...theme ? { theme } : {} }, `{${name}}`)).replace(/[;{}]/g, \"\")};`).join(`\n" +
    "`)}\n" +
    "}`;\n" +
    "  return [block(\":root\", design.tokens), ...Object.entries(design.themes ?? {}).map(([theme, values]) => block(`[data-theme=\"${cssName(theme)}\"]`, Object.fromEntries([.../* @__PURE__ */ new Set([...Object.keys(values), ...Object.keys(design.tokens).filter((name) => tokenValue({ ...design, theme }, `{${name}}`) !== tokenValue(design, `{${name}}`))])].map((name) => [name, \"\"])), theme))].join(`\n" +
    "`);\n" +
    "}\n" },
};
