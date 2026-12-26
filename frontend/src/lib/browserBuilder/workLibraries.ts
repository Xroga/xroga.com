/** Written by scripts/xroga/pack-libraries.mjs from the engines. Do not edit it here. */
export const WORK_LIBRARIES: Readonly<Record<string, { body: string; names: readonly string[]; global: string }>> = {
  'xroga-books': { global: 'xrogaBooks', names: ["accountStatement","agedDebts","amountInWords","billingDates","budgetReport","byMark","changeSubscription","commission","consolidate","createBooks","creditCheck","currencyDigits","depreciation","eInvoice","fromMinor","ibanIsRight","invoiceTotals","loanPlan","matchBank","nextNumber","paymentCode","paymentPlan","rateDifference","ratios","readStatement","recurringIncome","reminders","revalue","roundWhole","shareOut","spreadOver","spreadPayment","taxSummary","toMinor"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day2) {\n" +
    "  if (day2 == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day2)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day2)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day2, days) => dayText(dayNumber(day2) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day2) => ((dayNumber(day2) + 4) % 7 + 7) % 7, monthEnd = (day2) => {\n" +
    "  let [year, month] = dayText(dayNumber(day2)).split(\"-\").map(Number);\n" +
    "  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);\n" +
    "};\n" +
    "function addMonths(day2, months, keep = Number(day2.slice(8, 10))) {\n" +
    "  let [year, month] = dayText(dayNumber(day2)).split(\"-\").map(Number), first = new Date(Date.UTC(year, month - 1 + months, 1)), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();\n" +
    "  return `${String(first.getUTCFullYear()).padStart(4, \"0\")}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;\n" +
    "}\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "function repeatDays(rule, from = rule.start, to, most = 500) {\n" +
    "  let every = rule.every ?? \"month\", step = Math.max(1, Math.trunc(rule.step ?? 1)), out = [], skip = new Set(rule.skip ?? []), last = [rule.until, to].filter((day2) => !!day2).map(dayNumber).sort((a, b) => a - b)[0] ?? 1 / 0, first = dayNumber(rule.start), begin = dayNumber(from), keep = Number(rule.start.slice(8, 10));\n" +
    "  last === 1 / 0 && !rule.count && (most = Math.min(most, 24));\n" +
    "  let on = every === \"week\" ? [...new Set((rule.on?.length ? rule.on : [weekday(rule.start)]).map(weekdayNumber))].map((day2) => (day2 + 6) % 7).sort((a, b) => a - b) : [0], monday = first - (weekday(rule.start) + 6) % 7, made = 0;\n" +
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
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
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
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text2 = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text2);\n" +
    "  if (text2 === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "function shareOut(total, weights) {\n" +
    "  if (!weights.length) return [];\n" +
    "  if (weights.some((weight) => !(weight >= 0))) throw new Error(\"A share cannot be negative.\");\n" +
    "  let sum = weights.reduce((a, b) => a + b, 0), sign = total < 0 ? -1 : 1, whole = Math.abs(total), exact = weights.map((weight) => sum ? whole * (weight / sum) : whole / weights.length), parts2 = exact.map((part2) => Math.floor(Number(part2.toPrecision(15)))), left = whole - parts2.reduce((a, b) => a + b, 0), order = exact.map((part2, index) => [part2 - parts2[index], index]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);\n" +
    "  for (let at = 0; left > 0; at = (at + 1) % order.length, left -= 1) parts2[order[at][1]] += 1;\n" +
    "  return parts2.map((part2) => part2 * sign || 0);\n" +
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
    "    if (!Number.isFinite(quantity) || !Number.isFinite(price)) throw new Error(`\\u201c${line.name}\\u201d needs a quantity and a price that are numbers.`);\n" +
    "    let full = roundWhole(quantity * price * scale), off = roundWhole(full * percent(line.discountPercent, \"A discount\") / 100) + (line.discount ? toMinor(line.discount, currency) : 0);\n" +
    "    if (Math.abs(off) > Math.abs(full)) throw new Error(`The discount on \\u201c${line.name}\\u201d is more than its price.`);\n" +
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
    "    let amount = invoice.rounding === \"total\" && held.tax.kind !== \"included\" ? roundWhole(held.exact) : held.rounded, parts2 = amount === held.rounded ? held.parts.map((part2) => roundWhole(part2.exact)) : shareOut(amount, held.parts.map((part2) => Math.abs(part2.exact)));\n" +
    "    return held.tax.kind === \"withheld\" ? withheld -= amount : (tax += amount, held.parts.forEach((part2, index) => {\n" +
    "      lines[part2.line].tax += parts2[index];\n" +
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
    "  let kept = [], byId = /* @__PURE__ */ new Map(), closed = setup.closedUntil, same = (a, b) => a.date === b.date && JSON.stringify(a.lines) === JSON.stringify(b.lines), extra = (line) => ({ ...line.party ? { party: line.party } : {}, ...line.mark ? { mark: line.mark } : {}, ...line.foreign ? { foreign: { currency: line.foreign.currency.toUpperCase(), amount: line.foreign.amount, rate: line.foreign.rate } } : {} }), read = (entry) => {\n" +
    "    dayNumber(entry.date);\n" +
    "    let lines = entry.lines.map((line) => {\n" +
    "      if (!accounts.has(line.account)) throw new Error(`There is no account \\u201c${line.account}\\u201d.`);\n" +
    "      let other = line.foreign;\n" +
    "      if (other && !(other.rate > 0)) throw new Error(`The rate for ${other.currency} is missing.`);\n" +
    "      if (other && line.debit === void 0 && line.credit === void 0) {\n" +
    "        let own = toMinor(fromMinor(toMinor(other.amount, other.currency), other.currency) * other.rate, currency);\n" +
    "        return { account: line.account, amount: own, ...extra(line) };\n" +
    "      }\n" +
    "      let debit = toMinor(line.debit ?? 0, currency), credit = toMinor(line.credit ?? 0, currency);\n" +
    "      if (debit < 0 || credit < 0 || debit && credit) throw new Error(\"A line has either a debit or a credit, and neither is below zero.\");\n" +
    "      return { account: line.account, amount: debit - credit, ...extra(line) };\n" +
    "    }).filter((line) => line.amount), off = lines.reduce((sum, line) => sum + line.amount, 0), turned = lines.filter((line) => line.foreign).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));\n" +
    "    if (off && Math.abs(off) <= turned.length && (turned[0].amount -= off, off = 0), lines.length < 2) throw new Error(`Entry ${entry.id} needs two lines or more with an amount.`);\n" +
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
    "  }, out = (entry) => ({ id: entry.id, date: entry.date, note: entry.note, ...entry.undoes ? { undoes: entry.undoes } : {}, lines: entry.lines.map((line) => ({ account: line.account, ...line.amount > 0 ? { debit: money(line.amount) } : { credit: money(-line.amount) }, ...extra(line) })) });\n" +
    "  return {\n" +
    "    post: (entry) => out(add(entry)),\n" +
    "    /** Takes an entry back with one that is its opposite. The first stays readable. */\n" +
    "    undo(id, date, undoId = `${id}-undone`) {\n" +
    "      let one = byId.get(id);\n" +
    "      if (!one) throw new Error(`There is no entry ${id}.`);\n" +
    "      let earlier = kept.find((entry) => entry.undoes === id);\n" +
    "      if (earlier) return out(earlier);\n" +
    "      if (one.undoes) throw new Error(\"This entry already takes another one back.\");\n" +
    "      return out(add({ id: undoId, date, note: `Takes back ${id}`, undoes: id, lines: one.lines.map((line) => ({ account: line.account, ...line.amount > 0 ? { credit: money(line.amount) } : { debit: money(-line.amount) }, ...extra(line), ...line.foreign ? { foreign: { ...line.foreign, amount: -line.foreign.amount } } : {} })) }));\n" +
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
    "    /** Income, costs and result for each branch or project. What has no mark is shown as such. */\n" +
    "    results(from, to) {\n" +
    "      let found = /* @__PURE__ */ new Map();\n" +
    "      for (let entry of kept) if ((!from || entry.date >= from) && (!to || entry.date <= to)) for (let line of entry.lines) {\n" +
    "        let kind = accounts.get(line.account).kind;\n" +
    "        if (kind !== \"income\" && kind !== \"expense\") continue;\n" +
    "        let at = found.get(line.mark ?? \"(none)\") ?? { income: 0, expense: 0 };\n" +
    "        at[kind] += kind === \"income\" ? -line.amount : line.amount, found.set(line.mark ?? \"(none)\", at);\n" +
    "      }\n" +
    "      return [...found].map(([mark, at]) => ({ mark, income: money(at.income), expense: money(at.expense), result: money(at.income - at.expense) })).sort((a, b) => b.result - a.result);\n" +
    "    },\n" +
    "    /** What is held and owed in other currencies on a day, ready for `revalue`. */\n" +
    "    foreignOpen(at) {\n" +
    "      let found = /* @__PURE__ */ new Map();\n" +
    "      for (let entry of kept) if (!at || entry.date <= at) for (let line of entry.lines) {\n" +
    "        let kind = accounts.get(line.account).kind;\n" +
    "        if (!line.foreign || kind !== \"asset\" && kind !== \"liability\") continue;\n" +
    "        let key = `${line.account} ${line.foreign.currency}`, one = found.get(key) ?? { account: line.account, currency: line.foreign.currency, amount: 0, bookedAt: 0 };\n" +
    "        one.amount += toMinor(line.foreign.amount, line.foreign.currency), one.bookedAt += line.amount, found.set(key, one);\n" +
    "      }\n" +
    "      return [...found.values()].filter((one) => one.amount || one.bookedAt).map((one) => ({ ...one, amount: fromMinor(one.amount, one.currency), bookedAt: money(one.bookedAt) }));\n" +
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
    "function spreadPayment(amount, items, named2 = [], currency = \"USD\") {\n" +
    "  let left = toMinor(amount, currency), order = [...items].sort((a, b) => Number(named2.includes(b.id)) - Number(named2.includes(a.id)) || dayNumber(a.due ?? a.date) - dayNumber(b.due ?? b.date)), parts2 = [];\n" +
    "  for (let item of order) {\n" +
    "    let open = toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), put = Math.min(open, left);\n" +
    "    put > 0 && (left -= put, parts2.push({ id: item.id, amount: fromMinor(put, currency), settled: put === open }));\n" +
    "  }\n" +
    "  return { parts: parts2, credit: fromMinor(left, currency) };\n" +
    "}\n" +
    "var plain = (text2) => text2.normalize(\"NFKD\").replace(/\\p{M}/gu, \"\").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, \" \").trim();\n" +
    "function matchBank(lines, items, options = {}) {\n" +
    "  let days = options.days ?? 45, currency = options.currency ?? \"USD\", open = items.map((item) => ({ item, left: toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), words: plain(item.party).split(\" \").filter((word) => word.length > 2), refs: [item.id, item.ref ?? \"\"].map(plain).filter((ref) => ref.length > 2) })), byAmount = /* @__PURE__ */ new Map();\n" +
    "  for (let one of open) byAmount.set(one.left, [...byAmount.get(one.left) ?? [], one]);\n" +
    "  let taken = /* @__PURE__ */ new Set(), matched = [], unsure = [], waiting = [], evidence = (line, one) => {\n" +
    "    let text2 = ` ${plain(line.text ?? \"\")} `, ref = one.refs.some((name) => text2.includes(` ${name} `)), named2 = one.words.length > 0 && one.words.filter((word) => text2.includes(` ${word} `)).length * 2 >= one.words.length;\n" +
    "    return { score: (ref ? 4 : 0) + (named2 ? 2 : 0), why: ref ? \"its number is in the text\" : named2 ? \"the name is in the text\" : \"the only one with this amount\" };\n" +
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
    "    let text2 = ` ${plain(line.text ?? \"\")} `, parties = /* @__PURE__ */ new Map();\n" +
    "    for (let one of open) !taken.has(one.item.id) && Math.sign(one.left) === Math.sign(amount) && one.words.some((word) => text2.includes(` ${word} `)) && parties.set(one.item.party, [...parties.get(one.item.party) ?? [], one]);\n" +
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
    "var rateDifference = (amount, invoiceRate, paidRate, currency = \"USD\") => fromMinor(toMinor(amount * paidRate, currency) - toMinor(amount * invoiceRate, currency), currency);\n" +
    "\n" +
    "function budgetReport(budget, spent, today) {\n" +
    "  let count = budget.months ?? 12, currency = budget.currency, starts = Array.from({ length: count }, (_, index) => addMonths(budget.from, index)), end = addMonths(budget.from, count), warnAt = budget.warnAt ?? 90;\n" +
    "  if (dayNumber(end) <= dayNumber(budget.from)) throw new Error(\"A budget needs at least one month.\");\n" +
    "  let lines = budget.lines.map((line) => {\n" +
    "    if (line.months && line.months.length !== count) throw new Error(`${line.account}: ${line.months.length} parts are given for ${count} months.`);\n" +
    "    let parts2 = shareOut(toMinor(line.amount, currency), line.months ?? Array(count).fill(1)), mine = spent.filter((one) => one.account === line.account && (line.project === void 0 || one.project === line.project) && dayNumber(one.date) >= dayNumber(budget.from) && dayNumber(one.date) < dayNumber(end)), total = (list) => list.reduce((sum, one) => sum + toMinor(one.amount, currency), 0), used = total(mine.filter((one) => !one.promised && dayNumber(one.date) <= dayNumber(today))), promised = total(mine.filter((one) => one.promised)), passed = starts.filter((start) => dayNumber(start) <= dayNumber(today)).length, soFar = parts2.slice(0, passed).reduce((a, b) => a + b, 0), all = toMinor(line.amount, currency), share = all ? (used + promised) / all * 100 : used + promised ? 1 / 0 : 0, gone = Math.min(daysBetween(budget.from, today) + 1, daysBetween(budget.from, end)) / daysBetween(budget.from, end);\n" +
    "    return { account: line.account, ...line.project ? { project: line.project } : {}, budget: line.amount, spent: fromMinor(used, currency), promised: fromMinor(promised, currency), left: fromMinor(all - used - promised, currency), planned: fromMinor(soFar, currency), ahead: fromMinor(used - soFar, currency), usedPercent: Number.isFinite(share) ? Number(share.toFixed(1)) : null, state: used + promised > all ? \"over\" : share >= warnAt ? \"near\" : \"fine\", ...gone >= 0.1 && gone <= 1 ? { atThisPace: fromMinor(roundWhole(used / gone), currency) } : {} };\n" +
    "  }), without = spent.filter((one) => dayNumber(one.date) >= dayNumber(budget.from) && dayNumber(one.date) < dayNumber(end) && !budget.lines.some((line) => line.account === one.account && (line.project === void 0 || line.project === one.project)));\n" +
    "  return { lines, withoutBudget: [...new Set(without.map((one) => one.account))].map((account) => ({ account, amount: fromMinor(without.filter((one) => one.account === account).reduce((sum, one) => sum + toMinor(one.amount, currency), 0), currency) })) };\n" +
    "}\n" +
    "function reminders(items, levels, today, options = {}) {\n" +
    "  let steps = [...levels].sort((a, b) => a.after - b.after), currency = options.currency, pause = options.pause ?? 7;\n" +
    "  if (!steps.length) throw new Error(\"Give at least one level, such as { after: 7 }.\");\n" +
    "  let out = items.flatMap((item) => {\n" +
    "    let late = daysBetween(item.due, today), left = toMinor(item.left, currency), sent = item.sent ?? 0;\n" +
    "    if (late <= 0 || left <= 0 || item.hold) return [];\n" +
    "    let step = steps[Math.min(sent, steps.length - 1)];\n" +
    "    if (late < step.after || item.lastSent && daysBetween(item.lastSent, today) < pause) return [];\n" +
    "    let interest = roundWhole(left * (step.yearlyInterest ?? 0) / 100 * late / 365), fee = toMinor(step.fee ?? 0, currency);\n" +
    "    return [{ id: item.id, party: item.party, level: Math.min(sent + 1, steps.length), ...step.name ? { name: step.name } : {}, last: sent + 1 >= steps.length, daysLate: late, left: item.left, interest: fromMinor(interest, currency), fee: fromMinor(fee, currency), total: fromMinor(left + interest + fee, currency) }];\n" +
    "  }), parties = [...new Set(out.map((one) => one.party))].map((party) => {\n" +
    "    let mine = out.filter((one) => one.party === party);\n" +
    "    return { party, invoices: mine.map((one) => one.id), total: fromMinor(mine.reduce((sum, one) => sum + toMinor(one.total, currency), 0), currency) };\n" +
    "  });\n" +
    "  return { reminders: out, parties, onHold: items.filter((item) => item.hold && daysBetween(item.due, today) > 0).map((item) => item.id) };\n" +
    "}\n" +
    "function revalue(items, rates, own = \"USD\") {\n" +
    "  let lines = items.map((item) => {\n" +
    "    let code = item.currency.toUpperCase(), rate = code === own.toUpperCase() ? 1 : rates[code] ?? rates[item.currency];\n" +
    "    if (!(rate > 0)) throw new Error(`The rate for ${code} is missing.`);\n" +
    "    let now = toMinor(fromMinor(toMinor(item.amount, code), code) * rate, own), before = toMinor(item.bookedAt, own);\n" +
    "    return { account: item.account, currency: code, amount: item.amount, rate, before: item.bookedAt, now: fromMinor(now, own), change: fromMinor(now - before, own) };\n" +
    "  }), change = lines.reduce((sum, line) => sum + toMinor(line.change, own), 0);\n" +
    "  return { lines, change: fromMinor(change, own), entry: [...lines.filter((line) => line.change).map((line) => ({ account: line.account, ...line.change > 0 ? { debit: line.change } : { credit: -line.change } })), ...change ? [{ account: change > 0 ? \"exchange gain\" : \"exchange loss\", ...change > 0 ? { credit: fromMinor(change, own) } : { debit: fromMinor(-change, own) } }] : []] };\n" +
    "}\n" +
    "function changeSubscription(old, next, period, on, currency = \"USD\") {\n" +
    "  let days = daysBetween(period.from, period.to), left = daysBetween(on, period.to);\n" +
    "  if (days <= 0 || left < 0 || left > days) throw new Error(\"The day of the change must lie inside the period; \\u201cto\\u201d is the first day of the next one.\");\n" +
    "  let part2 = (plan) => roundWhole(toMinor(plan.price, currency) * (plan.quantity ?? 1) * left / days), credit = part2(old), charge = part2(next);\n" +
    "  return { daysLeft: left, days, credit: fromMinor(credit, currency), charge: fromMinor(charge, currency), payNow: fromMinor(Math.max(charge - credit, 0), currency), keepAsCredit: fromMinor(Math.max(credit - charge, 0), currency), nextFull: fromMinor(toMinor(next.price, currency) * (next.quantity ?? 1), currency) };\n" +
    "}\n" +
    "function recurringIncome(before, after, currency = \"USD\") {\n" +
    "  let map = (list) => {\n" +
    "    let out = /* @__PURE__ */ new Map();\n" +
    "    for (let one of list) out.set(one.id, (out.get(one.id) ?? 0) + toMinor(one.monthly, currency));\n" +
    "    return out;\n" +
    "  }, was = map(before), now = map(after), fresh = 0, more = 0, less = 0, lost = 0, gone = 0;\n" +
    "  for (let [id, amount] of now) {\n" +
    "    let old = was.get(id) ?? 0;\n" +
    "    old ? amount > old ? more += amount - old : less += old - amount : fresh += amount;\n" +
    "  }\n" +
    "  for (let [id, amount] of was) amount && !now.get(id) && (now.has(id) || (lost += amount), gone += 1);\n" +
    "  for (let [id, amount] of was) amount && now.get(id) === 0 && (less -= amount, lost += amount);\n" +
    "  let start = [...was.values()].reduce((a, b) => a + b, 0), end = [...now.values()].reduce((a, b) => a + b, 0), big = (amount) => fromMinor(amount, currency), paying = [...was.values()].filter(Boolean).length;\n" +
    "  return { start: big(start), new: big(fresh), more: big(more), less: big(less), lost: big(lost), end: big(end), yearly: big(end * 12), kept: start ? Number(((start - less - lost + more) / start * 100).toFixed(1)) : null, customersLost: paying ? Number((gone / paying * 100).toFixed(1)) : null };\n" +
    "}\n" +
    "function byMark(lines, shared, currency = \"USD\") {\n" +
    "  let out = /* @__PURE__ */ new Map(), at = (mark) => {\n" +
    "    let found = out.get(mark);\n" +
    "    return found || out.set(mark, found = { income: 0, cost: 0 }), found;\n" +
    "  };\n" +
    "  for (let line of lines) {\n" +
    "    let amount = toMinor(line.amount, currency), side = line.kind === \"income\" ? \"income\" : \"cost\";\n" +
    "    line.mark || !shared ? at(line.mark ?? \"(none)\")[side] += amount : shareOut(amount, Object.values(shared)).forEach((part2, index) => {\n" +
    "      at(Object.keys(shared)[index])[side] += part2;\n" +
    "    });\n" +
    "  }\n" +
    "  return [...out].map(([mark, { income, cost }]) => ({ mark, income: fromMinor(income, currency), cost: fromMinor(cost, currency), result: fromMinor(income - cost, currency), margin: income ? Number(((income - cost) / income * 100).toFixed(1)) : null })).sort((a, b) => b.result - a.result);\n" +
    "}\n" +
    "function creditCheck(buyer, order, today, currency = \"USD\") {\n" +
    "  let used = toMinor(buyer.owed, currency) + toMinor(buyer.ordered ?? 0, currency), after = used + toMinor(order, currency), limit = toMinor(buyer.limit, currency), late = buyer.oldestDue ? Math.max(daysBetween(buyer.oldestDue, today), 0) : 0, why = [...after > limit ? [`It goes ${fromMinor(after - limit, currency)} over the limit.`] : [], ...buyer.mostDaysLate !== void 0 && late > buyer.mostDaysLate ? [`An invoice is ${late} days late.`] : []];\n" +
    "  return { ok: !why.length, why, free: fromMinor(Math.max(limit - used, 0), currency) };\n" +
    "}\n" +
    "function spreadOver(amount, from, to, currency = \"USD\") {\n" +
    "  let days = [];\n" +
    "  if (daysBetween(from, to) < 0) throw new Error(\"It ends before it starts.\");\n" +
    "  for (let at = from; dayNumber(at) <= dayNumber(to); ) {\n" +
    "    let end = dayNumber(monthEnd(at)) < dayNumber(to) ? monthEnd(at) : to;\n" +
    "    days.push({ month: monthEnd(at), days: daysBetween(at, end) + 1 }), at = addMonths(`${at.slice(0, 7)}-01`, 1);\n" +
    "  }\n" +
    "  return shareOut(toMinor(amount, currency), days.map((one) => one.days)).map((part2, index) => ({ date: days[index].month, amount: fromMinor(part2, currency) }));\n" +
    "}\n" +
    "\n" +
    "var plain2 = (text2) => text2.replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, \"$1\").replace(/&#(\\d+);/g, (_, code) => String.fromCodePoint(Math.min(Number(code), 1114111))).replace(/&lt;/g, \"<\").replace(/&gt;/g, \">\").replace(/&quot;/g, '\"').replace(/&apos;/g, \"'\").replace(/&amp;/g, \"&\").replace(/\\s+/g, \" \").trim(), parts = (xml2, name) => {\n" +
    "  let out = [], open = new RegExp(`<(?:[\\\\w-]+:)?${name}(?:\\\\s[^>]*)?>`, \"g\");\n" +
    "  for (let hit = open.exec(xml2); hit; hit = open.exec(xml2)) {\n" +
    "    let end = new RegExp(`</(?:[\\\\w-]+:)?${name}\\\\s*>`, \"g\");\n" +
    "    end.lastIndex = open.lastIndex;\n" +
    "    let stop = end.exec(xml2);\n" +
    "    if (!stop) break;\n" +
    "    out.push(xml2.slice(open.lastIndex, stop.index)), open.lastIndex = end.lastIndex;\n" +
    "  }\n" +
    "  return out;\n" +
    "}, part = (xml2, ...path) => path.reduce((at, name) => at === void 0 ? void 0 : parts(at, name)[0], xml2), text = (xml2, ...path) => {\n" +
    "  let found = part(xml2, ...path);\n" +
    "  return found === void 0 ? void 0 : plain2(found.replace(/<[^>]+>/g, \" \")) || void 0;\n" +
    "}, day = (value) => {\n" +
    "  let made = /^\\d{8}/.test(value) ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : value.slice(0, 10);\n" +
    "  return dayNumber(made), made;\n" +
    "};\n" +
    "function readStatement(file, options = {}) {\n" +
    "  let source = file.replace(/^\\uFEFF/, \"\"), read = /<(?:\\w+:)?(?:BkToCstmrStmt|BkToCstmrAcctRpt)\\b/.test(source) ? camt(source) : /^\\s*(?:\\{1:|:20:)|\\n:60[FM]:/.test(source) ? mt940(source) : /<OFX>|OFXHEADER/i.test(source) ? ofx(source) : /^\\s*!Type:/im.test(source) ? qif(source, options.dayFirst ?? !1) : void 0;\n" +
    "  if (!read) throw new Error(\"This is not a CAMT.053, MT940, OFX or QIF statement. A CSV or Excel statement can be read as a table.\");\n" +
    "  let currency = read.currency ?? options.currency ?? \"USD\", used = /* @__PURE__ */ new Map();\n" +
    "  for (let line of read.lines) {\n" +
    "    let seen = used.get(line.id) ?? 0;\n" +
    "    used.set(line.id, seen + 1), seen && (line.id = `${line.id}#${seen + 1}`);\n" +
    "  }\n" +
    "  return read.opening !== void 0 && read.closing !== void 0 && (read.adds = toMinor(read.opening, currency) + read.lines.reduce((sum, line) => sum + toMinor(line.amount, currency), 0) === toMinor(read.closing, currency), read.adds || read.problems.push(\"The lines do not add up to the closing balance, so something is missing or could not be read.\")), read;\n" +
    "}\n" +
    "function camt(source) {\n" +
    "  let statements = [...parts(source, \"Stmt\"), ...parts(source, \"Rpt\")], out = { kind: \"camt\", lines: [], problems: [] };\n" +
    "  statements.length > 1 && out.problems.push(`The file holds ${statements.length} statements; the lines of all are here, without balances.`);\n" +
    "  for (let statement of statements) {\n" +
    "    if (out.account ??= text(statement, \"Acct\", \"Id\", \"IBAN\") ?? text(statement, \"Acct\", \"Id\", \"Othr\", \"Id\"), statements.length === 1) for (let balance of parts(statement, \"Bal\")) {\n" +
    "      let code = text(balance, \"Tp\", \"CdOrPrtry\", \"Cd\"), amount = Number(text(balance, \"Amt\")) * (text(balance, \"CdtDbtInd\") === \"DBIT\" ? -1 : 1);\n" +
    "      (code === \"OPBD\" || code === \"PRCD\") && out.opening === void 0 && (out.opening = amount), code === \"CLBD\" && (out.closing = amount);\n" +
    "    }\n" +
    "    for (let entry of parts(statement, \"Ntry\")) {\n" +
    "      let currency = /<(?:\\w+:)?Amt\\s[^>]*Ccy=\"([A-Z]{3})\"/.exec(entry)?.[1], sign = text(entry, \"CdtDbtInd\") === \"DBIT\" ? -1 : 1, status = text(entry, \"Sts\", \"Cd\") ?? text(entry, \"Sts\"), date = text(entry, \"BookgDt\") ?? text(entry, \"ValDt\");\n" +
    "      if (out.currency ??= currency, status === \"PDNG\" || status === \"INFO\") continue;\n" +
    "      let amount = Number(text(entry.replace(/<(?:\\w+:)?NtryDtls\\b[\\s\\S]*$/, \"\"), \"Amt\")), details = parts(entry, \"TxDtls\"), bank = text(entry, \"AcctSvcrRef\") ?? text(entry, \"NtryRef\");\n" +
    "      if (!date || !Number.isFinite(amount)) {\n" +
    "        out.problems.push(\"One line has no date or amount.\");\n" +
    "        continue;\n" +
    "      }\n" +
    "      let shares = details.map((one) => Number(text(one, \"Amt\") ?? text(one, \"AmtDtls\", \"TxAmt\", \"Amt\"))), split = details.length > 1 && shares.every(Number.isFinite) && shares.reduce((sum, one) => sum + toMinor(one, currency), 0) === toMinor(amount, currency);\n" +
    "      (split ? details : [details[0] ?? entry]).forEach((one, index) => {\n" +
    "        let who = sign > 0 ? part(one, \"RltdPties\", \"Dbtr\") : part(one, \"RltdPties\", \"Cdtr\"), party = text(who, \"Nm\"), account = text(sign > 0 ? part(one, \"RltdPties\", \"DbtrAcct\") : part(one, \"RltdPties\", \"CdtrAcct\"), \"Id\", \"IBAN\"), end = text(one, \"Refs\", \"EndToEndId\"), ref = text(one, \"RmtInf\", \"Strd\", \"CdtrRefInf\", \"Ref\") ?? (end === \"NOTPROVIDED\" ? void 0 : end);\n" +
    "        out.lines.push({ id: bank ?? `${date}-${out.lines.length + 1}`, date: day(date), amount: sign * (split ? shares[index] : amount), text: parts(one, \"Ustrd\").map(plain2).join(\" \") || text(entry, \"AddtlNtryInf\") || party || \"\", ...party ? { party } : {}, ...account ? { account } : {}, ...ref ? { ref } : {} });\n" +
    "      });\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" +
    "function mt940(source) {\n" +
    "  let out = { kind: \"mt940\", lines: [], problems: [] }, number = (value) => Number(value.replace(\",\", \".\")), short = (value) => {\n" +
    "    let year = Number(value.slice(0, 2));\n" +
    "    return day(`${year > 79 ? 19 : 20}${value.slice(0, 6)}`);\n" +
    "  }, fields = source.replace(/\\r\\n?/g, `\n" +
    "`).split(/\\n(?=:\\d{2}[A-Z]?:)|^(?=:\\d{2}[A-Z]?:)/m).map((one) => /^:(\\d{2}[A-Z]?):([\\s\\S]*)$/.exec(one.replace(/\\n-\\}?\\s*$/, \"\"))).filter((one) => !!one);\n" +
    "  for (let [, tag, value = \"\"] of fields) {\n" +
    "    tag === \"25\" && (out.account = value.trim());\n" +
    "    let balance = /^([CD])\\d{6}([A-Z]{3})([\\d,]+)/.exec(value);\n" +
    "    if (tag.startsWith(\"60\") && balance && out.opening === void 0 && (out.currency = balance[2], out.opening = number(balance[3]) * (balance[1] === \"D\" ? -1 : 1)), tag.startsWith(\"62\") && balance && (out.closing = number(balance[3]) * (balance[1] === \"D\" ? -1 : 1)), tag === \"61\") {\n" +
    "      let line = /^(\\d{6})(\\d{4})?(R?[CD])[A-Z]?(\\d[\\d,]*)([A-Z][A-Z\\d]{3})?([^\\n]*)/.exec(value);\n" +
    "      if (!line) {\n" +
    "        out.problems.push(`One line could not be read: ${value.slice(0, 40)}`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      let [own, bank] = (line[6] ?? \"\").split(\"//\"), date = short(line[1]);\n" +
    "      out.lines.push({ id: bank?.trim() || `${date}-${out.lines.length + 1}`, date, amount: number(line[4]) * (line[3] === \"C\" || line[3] === \"RD\" ? 1 : -1), text: \"\", ...own?.trim() && own.trim() !== \"NONREF\" ? { ref: own.trim() } : {} });\n" +
    "    }\n" +
    "    if (tag === \"86\" && out.lines.length) {\n" +
    "      let last = out.lines.at(-1), flat = value.replace(/\\n/g, \"\"), coded = [...flat.matchAll(/\\?(\\d{2})([^?]*)/g)].map((one) => [Number(one[1]), one[2].trim()]);\n" +
    "      if (!coded.length) {\n" +
    "        last.text ||= plain2(value);\n" +
    "        continue;\n" +
    "      }\n" +
    "      let party = coded.filter(([code]) => code === 32 || code === 33).map(([, one]) => one).join(\"\").trim(), account = coded.find(([code]) => code === 31)?.[1];\n" +
    "      last.text = coded.filter(([code]) => code >= 20 && code <= 29 || code >= 60 && code <= 63).map(([, one]) => one).join(\" \").trim(), party && (last.party = party), account && (last.account = account);\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" +
    "function ofx(source) {\n" +
    "  let value = (block, name) => {\n" +
    "    let found = new RegExp(`<${name}>([^<\\\\r\\\\n]*)`, \"i\").exec(block)?.[1];\n" +
    "    return found === void 0 ? void 0 : plain2(found) || void 0;\n" +
    "  }, out = { kind: \"ofx\", lines: [], problems: [], ...value(source, \"CURDEF\") ? { currency: value(source, \"CURDEF\") } : {}, ...value(source, \"ACCTID\") ? { account: value(source, \"ACCTID\") } : {} };\n" +
    "  for (let block of source.split(/<STMTTRN>/i).slice(1).map((one) => one.split(/<\\/STMTTRN>|<\\/BANKTRANLIST>/i)[0])) {\n" +
    "    let amount = Number((value(block, \"TRNAMT\") ?? \"\").replace(\",\", \".\")), date = value(block, \"DTPOSTED\"), party = value(block, \"NAME\"), note = value(block, \"MEMO\");\n" +
    "    if (!date || !Number.isFinite(amount)) {\n" +
    "      out.problems.push(\"One line has no date or amount.\");\n" +
    "      continue;\n" +
    "    }\n" +
    "    out.lines.push({ id: value(block, \"FITID\") ?? `${day(date)}-${out.lines.length + 1}`, date: day(date), amount, text: [party, note].filter(Boolean).join(\" \\u2014 \"), ...party ? { party } : {}, ...value(block, \"CHECKNUM\") ? { ref: value(block, \"CHECKNUM\") } : {} });\n" +
    "  }\n" +
    "  let closing = /<LEDGERBAL>[\\s\\S]*?<BALAMT>([^<\\r\\n]*)/i.exec(source)?.[1];\n" +
    "  return closing && (out.closing = Number(closing.trim().replace(\",\", \".\"))), out;\n" +
    "}\n" +
    "function qif(source, dayFirst) {\n" +
    "  let out = { kind: \"qif\", lines: [], problems: [] }, date = (value) => {\n" +
    "    let found = value.replace(/\\s/g, \"\").split(/[/.'-]/).map(Number);\n" +
    "    if (found.length !== 3 || found.some(Number.isNaN)) return;\n" +
    "    let [a, b, c] = found, [year, month, number] = a > 31 ? [a, b, c] : dayFirst || a > 12 ? [c, b, a] : [c, a, b];\n" +
    "    return `${year < 100 ? year + (year > 79 ? 1900 : 2e3) : year}-${String(month).padStart(2, \"0\")}-${String(number).padStart(2, \"0\")}`;\n" +
    "  };\n" +
    "  for (let block of source.replace(/\\r\\n?/g, `\n" +
    "`).split(/^\\^\\s*$/m)) {\n" +
    "    let field = (mark) => new RegExp(`^${mark}(.*)$`, \"m\").exec(block.replace(/^!.*$/gm, \"\"))?.[1]?.trim(), when = field(\"D\"), amount = Number((field(\"T\") ?? field(\"U\") ?? \"x\").replace(/,/g, \"\"));\n" +
    "    if (!when && Number.isNaN(amount)) continue;\n" +
    "    let made = when ? date(when) : void 0;\n" +
    "    try {\n" +
    "      if (!made || Number.isNaN(amount)) throw new Error();\n" +
    "      dayNumber(made);\n" +
    "    } catch {\n" +
    "      out.problems.push(`One line could not be read: ${plain2(block).slice(0, 40)}`);\n" +
    "      continue;\n" +
    "    }\n" +
    "    let party = field(\"P\"), number = field(\"N\");\n" +
    "    out.lines.push({ id: `${made}-${out.lines.length + 1}`, date: made, amount, text: [party, field(\"M\")].filter(Boolean).join(\" \\u2014 \"), ...party ? { party } : {}, ...number ? { ref: number } : {} });\n" +
    "  }\n" +
    "  return !dayFirst && out.lines.length && !/^D\\d{1,2}[/.-](?:1[3-9]|2\\d|3[01])[/.'-]/m.test(source) && out.problems.push(\"The dates were read with the month first. If your bank writes the day first, say so.\"), out;\n" +
    "}\n" +
    "var xml = (value) => String(value).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/g, \"\").replace(/&/g, \"&amp;\").replace(/</g, \"&lt;\").replace(/>/g, \"&gt;\").replace(/\"/g, \"&quot;\");\n" +
    "function eInvoice(invoice) {\n" +
    "  let code = invoice.currency.toUpperCase(), places = currencyDigits(code), money = (minor) => fromMinor(minor, code).toFixed(places), missing = [], kind = (line) => line.category ?? (line.taxPercent > 0 ? \"S\" : \"Z\");\n" +
    "  if (dayNumber(invoice.date), invoice.due && dayNumber(invoice.due), !invoice.lines.length) throw new Error(\"An invoice needs at least one line.\");\n" +
    "  for (let [who, side2] of [[\"seller\", invoice.seller], [\"buyer\", invoice.buyer]]) {\n" +
    "    if (!/^[A-Z]{2}$/.test(side2.country)) throw new Error(`The country of the ${who} must be two letters, such as DE.`);\n" +
    "    (!side2.address || !/^\\d{4}:.+/.test(side2.address)) && missing.push(`the Peppol address of the ${who}`), (!side2.street || !side2.city || !side2.postcode) && missing.push(`the full address of the ${who}`);\n" +
    "  }\n" +
    "  !invoice.seller.taxId && invoice.lines.some((line) => kind(line) !== \"O\") && missing.push(\"the tax number of the seller\"), !invoice.buyerRef && !invoice.order && missing.push(\"a buyer reference or an order number\"), !invoice.due && !invoice.credit && missing.push(\"the day it is due\"), invoice.credit && !invoice.of && missing.push(\"the number of the invoice this credits\"), invoice.lines.some((line) => [\"AE\", \"K\"].includes(kind(line))) && !invoice.buyer.taxId && missing.push(\"the tax number of the buyer\");\n" +
    "  let lines = invoice.lines.map((line) => {\n" +
    "    if ([\"Z\", \"E\", \"AE\", \"K\", \"G\", \"O\"].includes(kind(line)) && line.taxPercent !== 0) throw new Error(`${line.name}: tax kind ${kind(line)} has no percentage.`);\n" +
    "    if ([\"E\", \"AE\", \"K\", \"G\", \"O\"].includes(kind(line)) && !line.why && missing.push(`why no tax is due on \\u201c${line.name}\\u201d`), line.price < 0) throw new Error(`${line.name}: a price cannot be negative. Use a negative quantity, or a credit note.`);\n" +
    "    return { ...line, category: kind(line), net: toMinor(line.quantity * line.price, code) };\n" +
    "  }), groups = /* @__PURE__ */ new Map();\n" +
    "  for (let line of lines) {\n" +
    "    let key = `${line.category}|${line.taxPercent}`, found = groups.get(key);\n" +
    "    found ? found.net += line.net : groups.set(key, { category: line.category, percent: line.taxPercent, net: line.net, ...line.why ? { why: line.why } : {} });\n" +
    "  }\n" +
    "  let taxes = [...groups.values()].map((group) => ({ ...group, tax: roundWhole(group.net * group.percent / 100) })), net = lines.reduce((sum, line) => sum + line.net, 0), tax = taxes.reduce((sum, one) => sum + one.tax, 0), tag = (name, value, more = \"\") => value === void 0 || value === \"\" ? \"\" : `<cbc:${name}${more}>${xml(value)}</cbc:${name}>`, amount = (name, minor) => tag(name, money(minor), ` currencyID=\"${code}\"`), scheme = (category, percent, name, why) => `<cac:${name}>${tag(\"ID\", category)}${category === \"O\" ? \"\" : tag(\"Percent\", percent)}${why ? tag(\"TaxExemptionReason\", why) : \"\"}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:${name}>`, side = (name, one) => {\n" +
    "    let [area, id] = [one.address?.slice(0, 4), one.address?.slice(5)];\n" +
    "    return `<cac:${name}><cac:Party>${id ? tag(\"EndpointID\", id, ` schemeID=\"${xml(area)}\"`) : \"\"}<cac:PartyName>${tag(\"Name\", one.name)}</cac:PartyName><cac:PostalAddress>${tag(\"StreetName\", one.street)}${tag(\"CityName\", one.city)}${tag(\"PostalZone\", one.postcode)}<cac:Country>${tag(\"IdentificationCode\", one.country)}</cac:Country></cac:PostalAddress>${one.taxId ? `<cac:PartyTaxScheme>${tag(\"CompanyID\", one.taxId)}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : \"\"}<cac:PartyLegalEntity>${tag(\"RegistrationName\", one.name)}${tag(\"CompanyID\", one.companyId)}</cac:PartyLegalEntity>${one.contact || one.email ? `<cac:Contact>${tag(\"Name\", one.contact)}${tag(\"ElectronicMail\", one.email)}</cac:Contact>` : \"\"}</cac:Party></cac:${name}>`;\n" +
    "  }, root = invoice.credit ? \"CreditNote\" : \"Invoice\", count = invoice.credit ? \"CreditedQuantity\" : \"InvoicedQuantity\";\n" +
    "  return { file: `<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n" +
    "<${root} xmlns=\"urn:oasis:names:specification:ubl:schema:xsd:${root}-2\" xmlns:cac=\"urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2\" xmlns:cbc=\"urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2\"><cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID><cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>${tag(\"ID\", invoice.number)}${tag(\"IssueDate\", invoice.date)}${invoice.credit ? \"\" : tag(\"DueDate\", invoice.due)}${invoice.credit ? \"<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>\" : \"<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>\"}${tag(\"Note\", invoice.note)}${tag(\"DocumentCurrencyCode\", code)}${tag(\"BuyerReference\", invoice.buyerRef)}${invoice.order ? `<cac:OrderReference>${tag(\"ID\", invoice.order)}</cac:OrderReference>` : \"\"}${invoice.of ? `<cac:BillingReference><cac:InvoiceDocumentReference>${tag(\"ID\", invoice.of)}</cac:InvoiceDocumentReference></cac:BillingReference>` : \"\"}${side(\"AccountingSupplierParty\", invoice.seller)}${side(\"AccountingCustomerParty\", invoice.buyer)}${invoice.iban ? `<cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${tag(\"PaymentID\", invoice.number)}<cac:PayeeFinancialAccount>${tag(\"ID\", invoice.iban.replace(/\\s/g, \"\"))}</cac:PayeeFinancialAccount></cac:PaymentMeans>` : \"\"}<cac:TaxTotal>${amount(\"TaxAmount\", tax)}${taxes.map((one) => `<cac:TaxSubtotal>${amount(\"TaxableAmount\", one.net)}${amount(\"TaxAmount\", one.tax)}${scheme(one.category, one.percent, \"TaxCategory\", one.why)}</cac:TaxSubtotal>`).join(\"\")}</cac:TaxTotal><cac:LegalMonetaryTotal>${amount(\"LineExtensionAmount\", net)}${amount(\"TaxExclusiveAmount\", net)}${amount(\"TaxInclusiveAmount\", net + tax)}${amount(\"PayableAmount\", net + tax)}</cac:LegalMonetaryTotal>${lines.map((line, index) => `<cac:${root}Line>${tag(\"ID\", index + 1)}${tag(count, line.quantity, ` unitCode=\"${xml(line.unit ?? \"C62\")}\"`)}${amount(\"LineExtensionAmount\", line.net)}<cac:Item>${tag(\"Name\", line.name)}${scheme(line.category, line.taxPercent, \"ClassifiedTaxCategory\")}</cac:Item><cac:Price>${tag(\"PriceAmount\", line.price, ` currencyID=\"${code}\"`)}</cac:Price></cac:${root}Line>`).join(\"\")}</${root}>\n" +
    "`, net: fromMinor(net, code), tax: fromMinor(tax, code), total: fromMinor(net + tax, code), missing: [...new Set(missing)] };\n" +
    "}\n" +
    "function ibanIsRight(iban) {\n" +
    "  let flat = iban.replace(/\\s/g, \"\").toUpperCase();\n" +
    "  if (!/^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/.test(flat)) return !1;\n" +
    "  let rest = 0;\n" +
    "  for (let letter of flat.slice(4) + flat.slice(0, 4)) for (let digit of String(parseInt(letter, 36))) rest = (rest * 10 + Number(digit)) % 97;\n" +
    "  return rest === 1;\n" +
    "}\n" +
    "\n" +
    "function checkDigit(digits2) {\n" +
    "  return (10 - [...digits2].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0) % 10) % 10;\n" +
    "}\n" +
    "\n" +
    "var luhn = (digits2) => [...digits2].reverse().reduce((sum, one, index) => {\n" +
    "  let twice = Number(one) * (index % 2 ? 2 : 1);\n" +
    "  return sum + (twice > 9 ? twice - 9 : twice);\n" +
    "}, 0) % 10 === 0, weighed = (digits2, weights) => weights.reduce((sum, weight, index) => sum + weight * Number(digits2[index]), 0), barcode = (digits2) => checkDigit(digits2.slice(0, -1)) === Number(digits2.at(-1)), parsed = (text2) => {\n" +
    "  try {\n" +
    "    return JSON.parse(text2);\n" +
    "  } catch {\n" +
    "    return;\n" +
    "  }\n" +
    "}, verhoeff = (digits2) => {\n" +
    "  let turn = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], flip = (a, b) => a < 5 ? b < 5 ? (a + b) % 5 : 5 + (a + b) % 5 : b < 5 ? 5 + (a - b + 5) % 5 : (a - b + 5) % 5;\n" +
    "  return [...digits2].reverse().reduce((sum, one, index) => {\n" +
    "    let digit = Number(one);\n" +
    "    for (let step = index % 8; step > 0; step -= 1) digit = turn[digit];\n" +
    "    return flip(sum, digit);\n" +
    "  }, 0) === 0;\n" +
    "}, gstin = (text2) => {\n" +
    "  let signs2 = \"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ\", sum = [...text2.slice(0, 14)].reduce((held, one, index) => {\n" +
    "    let part2 = signs2.indexOf(one) * (index % 2 ? 2 : 1);\n" +
    "    return held + Math.floor(part2 / 36) + part2 % 36;\n" +
    "  }, 0);\n" +
    "  return signs2[(36 - sum % 36) % 36] === text2[14];\n" +
    "}, cpf = (text2) => !/^(\\d)\\1+$/.test(text2) && [9, 10].every((size) => Array.from({ length: size }, (_, index) => (size + 1 - index) * Number(text2[index])).reduce((a, b) => a + b, 0) * 10 % 11 % 10 === Number(text2[size])), cnpj = (text2) => !/^(\\d)\\1+$/.test(text2) && [12, 13].every((size) => {\n" +
    "  let rest = weighed(text2, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2].slice(13 - size)) % 11;\n" +
    "  return (rest < 2 ? 0 : 11 - rest) === Number(text2[size]);\n" +
    "}), isin = (text2) => luhn([...text2].map((one) => parseInt(one, 36)).join(\"\")), isbn10 = (text2) => (weighed(text2.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) + (text2[9] === \"X\" ? 10 : Number(text2[9]))) % 11 === 0, eleven = (text2) => {\n" +
    "  let sum = 0;\n" +
    "  for (let one of text2.slice(0, -1)) sum = (sum + Number(one)) * 2;\n" +
    "  let digit = (12 - sum % 11) % 11;\n" +
    "  return (digit === 10 ? \"X\" : String(digit)) === text2.at(-1);\n" +
    "}, issn = (text2) => {\n" +
    "  let rest = (11 - weighed(text2, [8, 7, 6, 5, 4, 3, 2]) % 11) % 11;\n" +
    "  return (rest === 10 ? \"X\" : String(rest)) === text2[7];\n" +
    "}, ip4 = (text2) => /^(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$/.test(text2), ip6 = (text2) => {\n" +
    "  if (!/^[\\da-f:.]+$/i.test(text2) || !text2.includes(\":\")) return !1;\n" +
    "  try {\n" +
    "    return new URL(`http://[${text2}]/`).hostname.length > 2;\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, named = (type, code) => {\n" +
    "  try {\n" +
    "    let found = new Intl.DisplayNames([\"en\"], { type, fallback: \"none\" }).of(code);\n" +
    "    return !!found && !/unknown|pseudo/i.test(found);\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, domain = (text2) => text2.length <= 253 && /^(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?\\.)+(?:\\p{L}{2,63}|xn--[a-z\\d-]+)$/iu.test(text2), email = (text2) => {\n" +
    "  let at = text2.lastIndexOf(\"@\");\n" +
    "  return at > 0 && at <= 64 && /^[^\\s@\"(),:;<>[\\]\\\\]+$/.test(text2.slice(0, at)) && !/^\\.|\\.\\.|\\.$/.test(text2.slice(0, at)) && domain(text2.slice(at + 1));\n" +
    "}, VAT = { AT: \"U\\\\d{8}\", BE: \"[01]\\\\d{9}\", BG: \"\\\\d{9,10}\", CY: \"\\\\d{8}[A-Z]\", CZ: \"\\\\d{8,10}\", DE: \"\\\\d{9}\", DK: \"\\\\d{8}\", EE: \"\\\\d{9}\", EL: \"\\\\d{9}\", ES: \"[A-Z\\\\d]\\\\d{7}[A-Z\\\\d]\", FI: \"\\\\d{8}\", FR: \"[A-HJ-NP-Z\\\\d]{2}\\\\d{9}\", GB: \"(?:\\\\d{9}|\\\\d{12}|(?:GD|HA)\\\\d{3})\", HR: \"\\\\d{11}\", HU: \"\\\\d{8}\", IE: \"(?:\\\\d{7}[A-Z]{1,2}|\\\\d[A-Z+*]\\\\d{5}[A-Z])\", IT: \"\\\\d{11}\", LT: \"(?:\\\\d{9}|\\\\d{12})\", LU: \"\\\\d{8}\", LV: \"\\\\d{11}\", MT: \"\\\\d{8}\", NL: \"\\\\d{9}B\\\\d{2}\", PL: \"\\\\d{10}\", PT: \"\\\\d{9}\", RO: \"\\\\d{2,10}\", SE: \"\\\\d{12}\", SI: \"\\\\d{8}\", SK: \"\\\\d{10}\", XI: \"\\\\d{9}\" }, THROWAWAY = /* @__PURE__ */ new Set([\"mailinator.com\", \"guerrillamail.com\", \"10minutemail.com\", \"tempmail.com\", \"temp-mail.org\", \"yopmail.com\", \"trashmail.com\", \"sharklasers.com\", \"getnada.com\", \"dispostable.com\", \"maildrop.cc\", \"throwawaymail.com\", \"fakeinbox.com\", \"mintemail.com\", \"mohmal.com\", \"emailondeck.com\"]), KINDS = {\n" +
    "  // Money and tax.\n" +
    "  iban: { tight: !0, form: /^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/, check: ibanIsRight },\n" +
    "  card: { tight: !0, form: /^(?:4\\d{12}(?:\\d{3}){0,2}|5[1-5]\\d{14}|2[2-7]\\d{14}|3[47]\\d{13}|6\\d{15,18}|3(?:0[0-5]|[68]\\d)\\d{11}|35\\d{14}|9792\\d{12})$/, check: luhn },\n" +
    "  isin: { tight: !0, form: /^[A-Z]{2}[A-Z\\d]{9}\\d$/, check: isin },\n" +
    "  gstin: { tight: !0, form: /^\\d{2}[A-Z]{5}\\d{4}[A-Z][A-Z\\d]Z[A-Z\\d]$/, check: gstin },\n" +
    "  cnpj: { tight: !0, form: /^\\d{14}$/, check: cnpj },\n" +
    "  cpf: { tight: !0, form: /^\\d{11}$/, check: cpf },\n" +
    "  aadhaar: { tight: !0, form: /^[2-9]\\d{11}$/, check: verhoeff },\n" +
    "  \"vat number\": { tight: !0, form: (text2) => new RegExp(`^${VAT[text2.slice(0, 2)] ?? \"(?!)\"}$`).test(text2.slice(2)) },\n" +
    "  pan: { tight: !0, form: /^[A-Z]{3}[ABCFGHLJPT][A-Z]\\d{4}[A-Z]$/ },\n" +
    "  cnic: { form: /^\\d{5}-\\d{7}-\\d$/ },\n" +
    "  \"us routing number\": { form: /^\\d{9}$/, check: (text2) => (3 * weighed(text2, [1, 0, 0, 1, 0, 0, 1]) + 7 * weighed(text2, [0, 1, 0, 0, 1, 0, 0, 1]) + weighed(text2, [0, 0, 1, 0, 0, 1, 0, 0, 1])) % 10 === 0, weak: !0 },\n" +
    "  bic: { form: (text2) => /^[A-Z]{4}[A-Z]{2}[A-Z\\d]{2}(?:[A-Z\\d]{3})?$/.test(text2) && named(\"region\", text2.slice(4, 6)), weak: !0 },\n" +
    "  // Things.\n" +
    "  isbn: { tight: !0, form: /^(?:\\d{9}[\\dX]|97[89]\\d{10})$/, check: (text2) => text2.length === 10 ? isbn10(text2) : barcode(text2) },\n" +
    "  issn: { form: /^\\d{4}-\\d{3}[\\dX]$/, check: (text2) => issn(text2.replace(\"-\", \"\")) },\n" +
    "  barcode: { tight: !0, form: /^(?:\\d{8}|\\d{12,14})$/, check: barcode },\n" +
    "  imei: { tight: !0, form: /^\\d{15}$/, check: luhn },\n" +
    "  orcid: { form: /^(?:https:\\/\\/orcid\\.org\\/)?\\d{4}-\\d{4}-\\d{4}-\\d{3}[\\dX]$/, check: (text2) => eleven(text2.slice(-19).replace(/-/g, \"\")) },\n" +
    "  doi: { form: /^(?:https?:\\/\\/(?:dx\\.)?doi\\.org\\/|doi:)?10\\.\\d{4,9}\\/\\S+$/i },\n" +
    "  arxiv: { form: /^(?:arxiv:)?(?:\\d{2}(?:0[1-9]|1[0-2])\\.\\d{4,5}|[a-z-]+(?:\\.[A-Z]{2})?\\/\\d{7})(?:v\\d+)?$/i },\n" +
    "  // Computers.\n" +
    "  uuid: { form: /^[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}$/i },\n" +
    "  mac: { form: /^[\\da-f]{2}([:-])(?:[\\da-f]{2}\\1){4}[\\da-f]{2}$/i },\n" +
    "  ipv4: { form: ip4 },\n" +
    "  ipv6: { form: ip6 },\n" +
    "  \"private ip\": { form: (text2) => ip4(text2) ? /^(?:10|127|192\\.168|169\\.254|172\\.(?:1[6-9]|2\\d|3[01])|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\./.test(text2) : ip6(text2) && /^(?:f[cd]|fe[89ab]|::1$)/i.test(text2) },\n" +
    "  email: { form: email },\n" +
    "  \"throwaway email\": { form: (text2) => email(text2) && THROWAWAY.has(text2.slice(text2.lastIndexOf(\"@\") + 1).toLowerCase()) },\n" +
    "  web: { form: (text2) => {\n" +
    "    try {\n" +
    "      let url = new URL(text2);\n" +
    "      return /^https?:$/.test(url.protocol) && (domain(url.hostname) || ip4(url.hostname) || url.hostname === \"localhost\");\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  domain: { form: domain },\n" +
    "  mime: { form: /^(?:application|audio|font|image|message|model|multipart|text|video)\\/[\\w.+-]+(?:;.*)?$/i },\n" +
    "  sha256: { form: /^[\\da-f]{64}$/i },\n" +
    "  sha1: { form: /^[\\da-f]{40}$/i },\n" +
    "  md5: { form: /^[\\da-f]{32}$/i },\n" +
    "  jwt: { form: (text2) => {\n" +
    "    let [head = \"\", body = \"\", sign] = text2.split(\".\");\n" +
    "    if (sign === void 0 || !/^[\\w-]+$/.test(head + body)) return !1;\n" +
    "    try {\n" +
    "      return typeof parsed(atob(head.replace(/-/g, \"+\").replace(/_/g, \"/\")))?.alg == \"string\";\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  ethereum: { form: /^0x[\\da-f]{40}$/i },\n" +
    "  bitcoin: { form: /^(?:bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/ },\n" +
    "  geojson: { form: (text2) => {\n" +
    "    let read = parsed(text2);\n" +
    "    return !!(read && typeof read == \"object\" && (read.type === \"FeatureCollection\" ? Array.isArray(read.features) : read.type === \"Feature\" ? \"geometry\" in read : /^(?:Multi)?(?:Point|LineString|Polygon)$/.test(String(read.type)) && Array.isArray(read.coordinates)));\n" +
    "  } },\n" +
    "  json: { form: (text2) => /^\\s*[[{]/.test(text2) && parsed(text2) !== void 0 },\n" +
    "  colour: { form: /^#(?:[\\da-f]{3,4}|[\\da-f]{6}|[\\da-f]{8})$/i },\n" +
    "  version: { form: /^v?(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[\\da-z.-]+)?(?:\\+[\\da-z.-]+)?$/i },\n" +
    "  base64: { form: (text2) => text2.length >= 8 && text2.length % 4 === 0 && /^[A-Za-z\\d+/]+={0,2}$/.test(text2), weak: !0 },\n" +
    "  slug: { form: /^[a-z\\d]+(?:-[a-z\\d]+)*$/, weak: !0 },\n" +
    "  \"http status\": { form: /^[1-5]\\d\\d$/, weak: !0 },\n" +
    "  port: { form: (text2) => /^\\d{1,5}$/.test(text2) && Number(text2) > 0 && Number(text2) < 65536, weak: !0 },\n" +
    "  // The world.\n" +
    "  phone: { tight: !0, form: /^\\+[1-9]\\d{6,14}$/ },\n" +
    "  \"time zone\": { form: (text2) => {\n" +
    "    if (!/^(?:UTC|[A-Z][\\w+-]+\\/[\\w+/-]+)$/.test(text2)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.DateTimeFormat(\"en\", { timeZone: text2 }), !0;\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  country: { form: (text2) => {\n" +
    "    if (!/^[A-Z]{2}$/.test(text2) || /^(?:EU|EZ|UN|ZZ|QO|XA|XB)$/.test(text2)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.Locale(`und-${text2}`).region === text2 && named(\"region\", text2);\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  }, weak: !0 },\n" +
    "  currency: { form: (text2) => /^[A-Z]{3}$/.test(text2) && Intl.supportedValuesOf(\"currency\").includes(text2), weak: !0 },\n" +
    "  language: { form: (text2) => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\\d{3}))?$/.test(text2) && named(\"language\", text2), weak: !0 },\n" +
    "  latitude: { form: (text2) => /^-?\\d{1,2}(?:\\.\\d+)?$/.test(text2) && Math.abs(Number(text2)) <= 90, weak: !0 },\n" +
    "  longitude: { form: (text2) => /^-?\\d{1,3}(?:\\.\\d+)?$/.test(text2) && Math.abs(Number(text2)) <= 180, weak: !0 },\n" +
    "  geohash: { form: /^(?=.*\\d)[\\db-hjkmnp-z]{5,12}$/, weak: !0 },\n" +
    "  roman: { form: /^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/, weak: !0 }\n" +
    "}, kindNames = Object.keys(KINDS), signs = (value, kind) => {\n" +
    "  let text2 = String(value ?? \"\").normalize(\"NFKC\").trim();\n" +
    "  return kind.tight ? text2.replace(/[\\s.\\-/()]/g, \"\").toUpperCase() : text2;\n" +
    "};\n" +
    "function checkKind(value, name) {\n" +
    "  let kind = Object.hasOwn(KINDS, name) ? KINDS[name] : void 0;\n" +
    "  if (!kind) throw new Error(`\\u201c${name}\\u201d is not a known kind. There are: ${kindNames.join(\", \")}.`);\n" +
    "  let text2 = signs(value, kind).slice(0, 1e5);\n" +
    "  return (typeof kind.form == \"function\" ? kind.form(text2) : kind.form.test(text2)) ? !kind.check || kind.check(text2) ? { ok: !0 } : { ok: !1, why: \"the check digit does not fit, so a letter or digit is wrong\" } : { ok: !1, why: `this is not the form of ${/^[aeio]/.test(name) ? \"an\" : \"a\"} ${name}` };\n" +
    "}\n" +
    "\n" +
    "function ratios(given) {\n" +
    "  let f = { ...given }, out = [];\n" +
    "  f.equity ??= f.assets !== void 0 && f.liabilities !== void 0 ? f.assets - f.liabilities : void 0, f.profit ??= f.sales !== void 0 && f.cost !== void 0 && f.expenses !== void 0 ? f.sales - f.cost - f.expenses - (f.interest ?? 0) - (f.tax ?? 0) : void 0;\n" +
    "  let days = f.days ?? 365, middle = (name) => f[name] === void 0 ? void 0 : f.before?.[name] === void 0 ? f[name] : (f[name] + f.before[name]) / 2, add = (name, as, how, need, work) => {\n" +
    "    let missing = Object.keys(need).filter((one) => need[one] === void 0), value = missing.length ? NaN : work(need);\n" +
    "    out.push({ name, value: Number.isFinite(value) ? Number((as === \"percent\" ? value * 100 : value).toFixed(as === \"days\" ? 1 : 2)) : null, as, how, ...missing.length ? { missing } : Number.isFinite(value) ? {} : { missing: [\"it would divide by nothing\"] } });\n" +
    "  }, own = middle(\"equity\") === void 0 || middle(\"equity\") > 0 ? middle(\"equity\") : NaN;\n" +
    "  add(\"current ratio\", \"times\", \"current assets \\u00f7 current liabilities\", { currentAssets: f.currentAssets, currentLiabilities: f.currentLiabilities }, (v) => v.currentAssets / v.currentLiabilities), add(\"quick ratio\", \"times\", \"(current assets \\u2212 stock) \\u00f7 current liabilities\", { currentAssets: f.currentAssets, stock: f.stock, currentLiabilities: f.currentLiabilities }, (v) => (v.currentAssets - v.stock) / v.currentLiabilities), add(\"cash ratio\", \"times\", \"cash \\u00f7 current liabilities\", { cash: f.cash, currentLiabilities: f.currentLiabilities }, (v) => v.cash / v.currentLiabilities), add(\"debt to equity\", \"times\", \"liabilities \\u00f7 equity\", { liabilities: f.liabilities, equity: f.equity === void 0 ? void 0 : f.equity > 0 ? f.equity : NaN }, (v) => v.liabilities / v.equity), add(\"gross margin\", \"percent\", \"(sales \\u2212 cost) \\u00f7 sales\", { sales: f.sales, cost: f.cost }, (v) => (v.sales - v.cost) / v.sales), add(\"net margin\", \"percent\", \"profit \\u00f7 sales\", { profit: f.profit, sales: f.sales }, (v) => v.profit / v.sales), add(\"return on assets\", \"percent\", \"profit \\u00f7 assets\", { profit: f.profit, assets: middle(\"assets\") }, (v) => v.profit / v.assets), add(\"return on equity\", \"percent\", \"profit \\u00f7 equity\", { profit: f.profit, equity: own }, (v) => v.profit / v.equity), add(\"interest cover\", \"times\", \"(profit + tax + interest) \\u00f7 interest\", { profit: f.profit, interest: f.interest }, (v) => (v.profit + (f.tax ?? 0) + v.interest) / v.interest), add(\"days until customers pay\", \"days\", \"receivables \\u00f7 sales \\u00d7 days\", { receivables: middle(\"receivables\"), sales: f.sales }, (v) => v.receivables / v.sales * days), add(\"days of stock\", \"days\", \"stock \\u00f7 cost \\u00d7 days\", { stock: middle(\"stock\"), cost: f.cost }, (v) => v.stock / v.cost * days), add(\"days until suppliers are paid\", \"days\", \"payables \\u00f7 purchases \\u00d7 days\", { payables: middle(\"payables\"), purchases: f.purchases ?? f.cost }, (v) => v.payables / v.purchases * days), add(\"break-even sales\", \"amount\", \"fixed costs \\u00f7 gross margin\", { fixedCosts: f.fixedCosts, sales: f.sales, cost: f.cost }, (v) => v.sales > v.cost ? v.fixedCosts / ((v.sales - v.cost) / v.sales) : NaN);\n" +
    "  let read = (name) => out.find((one) => one.name === name)?.value, cycle = [read(\"days until customers pay\"), read(\"days of stock\"), read(\"days until suppliers are paid\")];\n" +
    "  return cycle.every((one) => typeof one == \"number\") && out.push({ name: \"cash cycle\", value: Number((cycle[0] + cycle[1] - cycle[2]).toFixed(1)), as: \"days\", how: \"days until customers pay + days of stock \\u2212 days until suppliers are paid\" }), { ratios: out.filter((one) => one.value !== null), notPossible: out.filter((one) => one.value === null).map((one) => ({ name: one.name, missing: one.missing })), profit: f.profit ?? null, equity: f.equity ?? null };\n" +
    "}\n" +
    "function consolidate(companies, between = [], currency = \"USD\") {\n" +
    "  let debit = (kind) => kind === \"asset\" || kind === \"expense\", total = /* @__PURE__ */ new Map(), problems = [], held = /* @__PURE__ */ new Map(), turned = 0, outside = 0, outsideProfit = 0;\n" +
    "  for (let company of companies) {\n" +
    "    let sum = 0, profit2 = 0, worth = 0, before = 0;\n" +
    "    for (let account of company.accounts) {\n" +
    "      let rate = account.kind === \"income\" || account.kind === \"expense\" ? company.averageRate ?? company.rate ?? 1 : account.kind === \"equity\" ? company.equityRate ?? company.rate ?? 1 : company.rate ?? 1, minor = toMinor(account.amount * rate, currency), sign = debit(account.kind) ? 1 : -1, row = total.get(account.code) ?? { code: account.code, name: account.name ?? account.code, kind: account.kind, amount: 0, from: {} };\n" +
    "      if (row.kind !== account.kind) throw new Error(`Account ${account.code} is ${row.kind} in one company and ${account.kind} in ${company.name}.`);\n" +
    "      before += sign * account.amount, sum += sign * minor, row.amount += minor, row.from[company.name] = fromMinor((row.from[company.name] === void 0 ? 0 : toMinor(row.from[company.name], currency)) + minor, currency), total.set(account.code, row);\n" +
    "      let key = JSON.stringify([company.name, account.code]);\n" +
    "      held.set(key, { kind: account.kind, amount: (held.get(key)?.amount ?? 0) + minor }), account.kind === \"income\" && (profit2 += minor), account.kind === \"expense\" && (profit2 -= minor), account.kind === \"equity\" && (worth += minor);\n" +
    "    }\n" +
    "    Math.abs(before) > 0.01 ? problems.push(`${company.name} does not balance: ${Math.abs(Number(before.toFixed(2)))} too much on the ${before > 0 ? \"debit\" : \"credit\"} side.`) : turned += sum;\n" +
    "    let others = 1 - (company.owned ?? 1);\n" +
    "    others > 0 && (outsideProfit += Math.round(profit2 * others), outside += Math.round((worth + profit2 + (Math.abs(before) > 0.01 ? 0 : sum)) * others));\n" +
    "  }\n" +
    "  let taken = between.map((pair) => {\n" +
    "    let read = (side) => {\n" +
    "      let found = held.get(JSON.stringify([side.company, side.account]));\n" +
    "      if (!found) throw new Error(`${side.company} has no account ${side.account}.`);\n" +
    "      return found;\n" +
    "    }, a = read(pair.one), b = read(pair.other);\n" +
    "    if (debit(a.kind) === debit(b.kind)) throw new Error(`${pair.one.account} and ${pair.other.account} are on the same side, so they cannot cancel out.`);\n" +
    "    let amount = pair.amount === void 0 ? Math.min(a.amount, b.amount) : toMinor(pair.amount, currency);\n" +
    "    return pair.amount === void 0 && a.amount !== b.amount && problems.push(`${pair.one.company} and ${pair.other.company} do not agree: ${fromMinor(a.amount, currency)} against ${fromMinor(b.amount, currency)}. The smaller was taken out.`), (amount > a.amount || amount > b.amount) && problems.push(`More was taken out between ${pair.one.company} and ${pair.other.company} than one of them shows.`), total.get(pair.one.account).amount -= amount, total.get(pair.other.account).amount -= amount, { between: `${pair.one.company} \\u2013 ${pair.other.company}`, accounts: [pair.one.account, pair.other.account], amount: fromMinor(amount, currency) };\n" +
    "  }), rows = [...total.values()], of = (kind) => rows.filter((row) => row.kind === kind).reduce((sum, row) => sum + row.amount, 0), profit = of(\"income\") - of(\"expense\");\n" +
    "  return { accounts: rows.map((row) => ({ ...row, amount: fromMinor(row.amount, currency) })).sort((a, b) => a.code.localeCompare(b.code, \"en\", { numeric: !0 })), assets: fromMinor(of(\"asset\"), currency), liabilities: fromMinor(of(\"liability\"), currency), equity: fromMinor(of(\"equity\"), currency), profit: fromMinor(profit, currency), currencyDifference: fromMinor(turned, currency), outsideOwners: { ofEquity: fromMinor(outside, currency), ofProfit: fromMinor(outsideProfit, currency) }, takenOut: taken, balances: problems.every((one) => !/does not balance/.test(one)) && of(\"asset\") === of(\"liability\") + of(\"equity\") + profit + turned, problems };\n" +
    "}\n" +
    "function taxSummary(papers, from, to, currency = \"USD\") {\n" +
    "  let rows = /* @__PURE__ */ new Map(), check = [], charged = 0, back = 0, blocked = 0, left = 0;\n" +
    "  for (let paper of papers) {\n" +
    "    if (paper.date < from || paper.date > to) {\n" +
    "      left += 1;\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (!(paper.rate >= 0)) throw new Error(`\\u201c${paper.id}\\u201d has no tax rate. Write 0 where there is none.`);\n" +
    "    let sign = paper.credit ? -1 : 1, net = toMinor(Math.abs(paper.net), currency) * sign, expected = Math.round(Number((Math.abs(net) * paper.rate / 100).toPrecision(15))) * sign, tax = paper.tax === void 0 || paper.reverse ? expected : toMinor(Math.abs(paper.tax), currency) * sign;\n" +
    "    Math.abs(tax - expected) > 2 && check.push({ id: paper.id, tax: fromMinor(tax, currency), expected: fromMinor(expected, currency) });\n" +
    "    let key = JSON.stringify([paper.kind, paper.rate, !!paper.reverse]), row = rows.get(key) ?? { kind: paper.kind, rate: paper.rate, reverse: !!paper.reverse, net: 0, tax: 0, papers: 0 }, counts = paper.reverse && paper.kind === \"sale\" ? 0 : tax;\n" +
    "    row.net += net, row.tax += counts, row.papers += 1, rows.set(key, row), paper.kind === \"sale\" ? charged += counts : (paper.reverse && (charged += tax), paper.blocked ? blocked += tax : back += tax);\n" +
    "  }\n" +
    "  let money = (minor) => fromMinor(minor, currency);\n" +
    "  return { rates: [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind) * -1 || b.rate - a.rate).map((row) => ({ ...row, net: money(row.net), tax: money(row.tax) })), charged: money(charged), takenBack: money(back), notTakenBack: money(blocked), toPay: money(charged - back), check, outsidePeriod: left };\n" +
    "}\n" +
    "function accountStatement(moves, from, to, currency = \"USD\") {\n" +
    "  let sorted = moves.map((move, index) => ({ move, index })).sort((a, b) => a.move.date.localeCompare(b.move.date) || a.index - b.index).map(({ move }) => move), signed = (move) => toMinor(Math.abs(move.amount), currency) * (move.kind === \"invoice\" ? 1 : -1), opening = sorted.filter((move) => move.date < from).reduce((sum, move) => sum + signed(move), 0), balance = opening, paid = sorted.filter((move) => move.date <= to && move.kind !== \"invoice\").reduce((sum, move) => sum - signed(move), 0), lines = sorted.filter((move) => move.date >= from && move.date <= to).map((move) => (balance += signed(move), { date: move.date, kind: move.kind, ref: move.ref, amount: fromMinor(signed(move), currency), balance: fromMinor(balance, currency) })), late = sorted.filter((move) => move.kind === \"invoice\" && move.date <= to).map((move) => {\n" +
    "    let all = signed(move), covered = Math.min(paid, all);\n" +
    "    return paid -= covered, { ref: move.ref, due: move.due ?? move.date, left: all - covered };\n" +
    "  }).filter((one) => one.left > 0 && one.due < to).map((one) => ({ ref: one.ref, daysLate: daysBetween(one.due, to), left: fromMinor(one.left, currency) }));\n" +
    "  return { from, to, opening: fromMinor(opening, currency), lines, closing: fromMinor(balance, currency), late, note: \"Payments are counted against the oldest invoices first.\" };\n" +
    "}\n" +
    "function commission(sales, plan, currency = \"USD\") {\n" +
    "  let steps = [...plan.steps].sort((a, b) => a.from - b.from), by = /* @__PURE__ */ new Map();\n" +
    "  if (!steps.length) throw new Error('Give at least one step, such as {\"from\":0,\"percent\":5}.');\n" +
    "  for (let sale of sales) {\n" +
    "    let value = plan.by === \"profit\" ? sale.profit : sale.amount;\n" +
    "    if (value === void 0) throw new Error(`A sale by ${sale.person} has no profit.`);\n" +
    "    let row = by.get(sale.person) ?? { base: 0, waiting: 0, sales: 0 }, minor = toMinor(value, currency);\n" +
    "    row.sales += 1, plan.onlyPaid && !sale.paid ? row.waiting += minor : row.base += minor, by.set(sale.person, row);\n" +
    "  }\n" +
    "  let people = [...by].map(([person, row]) => {\n" +
    "    let reached = steps.filter((step) => row.base >= toMinor(step.from, currency)).at(-1), next = steps.find((step) => toMinor(step.from, currency) > row.base), parts2 = plan.whole ? reached ? [{ on: row.base, percent: reached.percent }] : [] : steps.map((step, index) => ({ on: Math.max(0, Math.min(row.base, steps[index + 1] ? toMinor(steps[index + 1].from, currency) : 1 / 0) - toMinor(step.from, currency)), percent: step.percent })).filter((part2) => part2.on > 0), earned = parts2.reduce((sum, part2) => sum + Math.round(Number((part2.on * part2.percent / 100).toPrecision(15))), 0), paid = plan.most === void 0 ? earned : Math.min(earned, toMinor(plan.most, currency));\n" +
    "    return { person, sales: row.sales, base: fromMinor(row.base, currency), commission: fromMinor(paid, currency), parts: parts2.map((part2) => ({ on: fromMinor(part2.on, currency), percent: part2.percent })), ...paid < earned ? { cutAt: plan.most } : {}, ...row.waiting ? { waitingForPayment: fromMinor(row.waiting, currency) } : {}, ...next ? { toNextStep: fromMinor(toMinor(next.from, currency) - row.base, currency) } : {} };\n" +
    "  }).sort((a, b) => b.commission - a.commission);\n" +
    "  return { people, total: fromMinor(people.reduce((sum, one) => sum + toMinor(one.commission, currency), 0), currency) };\n" +
    "}\n" +
    "var SMALL = \"zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen\".split(\" \"), TENS = \"- - twenty thirty forty fifty sixty seventy eighty ninety\".split(\" \"), words = (value, indian) => {\n" +
    "  if (value < 20) return SMALL[value];\n" +
    "  if (value < 100) return TENS[Math.floor(value / 10)] + (value % 10 ? `-${SMALL[value % 10]}` : \"\");\n" +
    "  if (value < 1e3) return `${SMALL[Math.floor(value / 100)]} hundred${value % 100 ? ` ${words(value % 100, indian)}` : \"\"}`;\n" +
    "  let [size, name] = (indian ? [[1e7, \"crore\"], [1e5, \"lakh\"], [1e3, \"thousand\"]] : [[1e15, \"quadrillion\"], [1e12, \"trillion\"], [1e9, \"billion\"], [1e6, \"million\"], [1e3, \"thousand\"]]).find(([one]) => value >= one), rest = value % size;\n" +
    "  return `${words(Math.floor(value / size), indian)} ${name}${rest ? ` ${words(rest, indian)}` : \"\"}`;\n" +
    "};\n" +
    "function amountInWords(amount, currency = \"USD\", style = /^(?:INR|PKR|BDT|NPR|LKR)$/.test(currency) ? \"indian\" : \"western\") {\n" +
    "  let minor = toMinor(Math.abs(amount), currency), size = 10 ** currencyDigits(currency), whole = Math.floor(minor / size), part2 = minor % size, name = new Intl.NumberFormat(\"en\", { style: \"currency\", currency, currencyDisplay: \"name\" }).formatToParts(whole).find((one) => one.type === \"currency\").value;\n" +
    "  return `${amount < 0 && minor ? \"minus \" : \"\"}${words(whole, style === \"indian\")} ${name}${part2 ? ` and ${String(part2).padStart(String(size).length - 1, \"0\")}/${size}` : \"\"} only`.replace(/^./, (letter) => letter.toUpperCase());\n" +
    "}\n" +
    "var crc = (text2) => {\n" +
    "  let sum = 65535;\n" +
    "  for (let one of text2) {\n" +
    "    sum ^= one.charCodeAt(0) << 8;\n" +
    "    for (let bit = 0; bit < 8; bit += 1) sum = (sum & 32768 ? sum << 1 ^ 4129 : sum << 1) & 65535;\n" +
    "  }\n" +
    "  return sum.toString(16).toUpperCase().padStart(4, \"0\");\n" +
    "}, latin = (text2, most) => text2.normalize(\"NFKD\").replace(/\\p{M}/gu, \"\").replace(/\\u0111/g, \"d\").replace(/\\u0110/g, \"D\").replace(/\\u00df/g, \"ss\").replace(/[^\\x20-\\x7e]/g, \"\").trim().slice(0, most);\n" +
    "function paymentCode(to) {\n" +
    "  if (to.amount !== void 0 && !(to.amount > 0)) throw new Error(\"The amount must be more than nothing.\");\n" +
    "  let currency = { sepa: \"EUR\", upi: \"INR\", pix: \"BRL\", promptpay: \"THB\", paynow: \"SGD\" }[to.kind], amount = to.amount === void 0 ? \"\" : fromMinor(toMinor(to.amount, currency), currency).toFixed(2);\n" +
    "  if (!currency) throw new Error(`There is no payment code of the kind \\u201c${String(to.kind ?? \"\")}\\u201d; use sepa, upi, pix, promptpay or paynow.`);\n" +
    "  if (!to.name?.trim()) throw new Error(\"Say who is paid (name).\");\n" +
    "  if (to.kind === \"sepa\") {\n" +
    "    let read = checkKind(to.iban, \"iban\");\n" +
    "    if (!read.ok) throw new Error(`The IBAN is wrong: ${read.why}.`);\n" +
    "    if (to.amount !== void 0 && to.amount > 99999999999e-2) throw new Error(\"A SEPA code holds at most 999,999,999.99.\");\n" +
    "    if (to.ref && to.text) throw new Error(\"A SEPA code carries either a reference or a text, not both.\");\n" +
    "    if (to.ref && !/^RF\\d{2}[A-Z\\d]{1,21}$/.test(to.ref.replace(/\\s/g, \"\"))) throw new Error(\"A creditor reference begins with RF. Put anything else in text.\");\n" +
    "    let line = (text2, most) => [...text2.replace(/\\s+/g, \" \").trim()].slice(0, most).join(\"\");\n" +
    "    return { currency, reads: \"European bank apps\", text: [\"BCD\", \"002\", \"1\", \"SCT\", (to.bic ?? \"\").replace(/\\s/g, \"\"), line(to.name, 70), to.iban.replace(/\\s/g, \"\").toUpperCase(), amount ? `EUR${amount}` : \"\", \"\", (to.ref ?? \"\").replace(/\\s/g, \"\"), line(to.text ?? \"\", 140)].join(`\n" +
    "`).replace(/\\n+$/, \"\") };\n" +
    "  }\n" +
    "  if (to.kind === \"upi\") {\n" +
    "    if (!/^[\\w.-]{2,256}@[a-zA-Z][\\w.]{1,63}$/.test(to.id)) throw new Error(\"A UPI id looks like name@bank.\");\n" +
    "    return { currency, reads: \"Indian UPI apps\", text: `upi://pay?${[[\"pa\", to.id], [\"pn\", to.name.trim()], [\"am\", amount], [\"cu\", \"INR\"], [\"tn\", to.text?.slice(0, 80)]].filter(([, value]) => value).map(([name, value]) => `${name}=${name === \"pa\" ? value : encodeURIComponent(value)}`).join(\"&\")}` };\n" +
    "  }\n" +
    "  let tag = (id, value) => {\n" +
    "    if (!value) return \"\";\n" +
    "    if (value.length > 99) throw new Error(\"A part of the code is too long.\");\n" +
    "    return `${String(id).padStart(2, \"0\")}${String(value.length).padStart(2, \"0\")}${value}`;\n" +
    "  }, account = \"\", city = \"\", extra = \"\";\n" +
    "  if (to.kind === \"pix\") {\n" +
    "    if (!to.key?.trim()) throw new Error(\"Give the Pix key.\");\n" +
    "    if (account = tag(26, tag(0, \"br.gov.bcb.pix\") + tag(1, to.key.trim()) + tag(2, latin(to.text ?? \"\", Math.max(0, 73 - to.key.trim().length)))), city = latin(to.city ?? \"\", 15), !city) throw new Error(\"A Pix code needs the city of who is paid.\");\n" +
    "    extra = tag(62, tag(5, (to.ref ?? \"\").replace(/[^A-Za-z\\d]/g, \"\").slice(0, 25) || \"***\"));\n" +
    "  } else if (to.kind === \"promptpay\") {\n" +
    "    let digits2 = to.id.replace(/\\D/g, \"\"), phone = digits2.length === 10 && digits2.startsWith(\"0\") ? `0066${digits2.slice(1)}` : digits2.length === 11 && digits2.startsWith(\"66\") ? `00${digits2}` : \"\";\n" +
    "    if (!phone && digits2.length !== 13 && digits2.length !== 15) throw new Error(\"A PromptPay id is a Thai mobile number, a 13-digit tax or identity number, or a 15-digit wallet.\");\n" +
    "    account = tag(29, tag(0, \"A000000677010111\") + (phone ? tag(1, phone) : digits2.length === 13 ? tag(2, digits2) : tag(3, digits2))), city = \"BANGKOK\";\n" +
    "  } else {\n" +
    "    let id = to.id.replace(/\\s/g, \"\").toUpperCase(), mobile = /^(?:\\+?65)?([3689]\\d{7})$/.exec(id);\n" +
    "    if (!mobile && !/^(?:\\d{8,9}|\\d{4}\\d{5}|T\\d{2}[A-Z]{2}\\d{4})[A-Z][A-Z\\d]{0,3}$/.test(id)) throw new Error(\"A PayNow id is a Singapore mobile number or a UEN.\");\n" +
    "    account = tag(26, tag(0, \"SG.PAYNOW\") + tag(1, mobile ? \"0\" : \"2\") + tag(2, mobile ? `+65${mobile[1]}` : id) + tag(3, amount ? \"0\" : \"1\") + tag(4, to.until?.replace(/-/g, \"\"))), city = \"Singapore\", extra = tag(62, tag(1, latin(to.text ?? \"\", 25)));\n" +
    "  }\n" +
    "  let body = `${tag(0, \"01\")}${to.kind === \"pix\" ? \"\" : tag(1, amount ? \"12\" : \"11\")}${account}${tag(52, \"0000\")}${tag(53, { pix: \"986\", promptpay: \"764\", paynow: \"702\" }[to.kind])}${tag(54, amount)}${tag(58, { pix: \"BR\", promptpay: \"TH\", paynow: \"SG\" }[to.kind])}${tag(59, latin(to.name, 25) || \"NA\")}${tag(60, city)}${extra}6304`;\n" +
    "  return { currency, reads: { pix: \"Brazilian bank apps\", promptpay: \"Thai bank apps\", paynow: \"Singapore bank apps\" }[to.kind], text: body + crc(body) };\n" +
    "}\n" },
  'xroga-stock': { global: 'xrogaStock', names: ["StockProblem","abcClasses","checkDigit","compareOffers","controlChart","convertUnits","createStock","explodeParts","inspect","landedCost","machineUse","packParcels","pickList","planParts","predictNext","putAway","readBarcode","reliability","reorder","supplierScores","upkeepDue","useBy"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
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
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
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
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
    "    }\n" +
    "    digits.set(code, found);\n" +
    "  }\n" +
    "  return found;\n" +
    "}\n" +
    "var roundWhole = (value) => {\n" +
    "  let near3 = Number(Math.abs(value).toPrecision(15));\n" +
    "  return Math.round(near3) * (value < 0 ? -1 : 1) || 0;\n" +
    "};\n" +
    "function toMinor(amount, currency) {\n" +
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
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
    "    if (!(one.days > 0)) throw new Error(`\\u201c${one.item}\\u201d needs the number of days its use was counted over.`);\n" +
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
    "      if (state.get(item) === 1) throw new Error(`${[...path.slice(path.indexOf(item)), item].join(\" \\u2192 \")}: a product cannot need itself.`);\n" +
    "      state.set(item, 1);\n" +
    "      for (let part of recipes[item]?.parts ?? []) {\n" +
    "        if (!(part.quantity > 0)) throw new Error(`\\u201c${part.item}\\u201d in \\u201c${item}\\u201d needs a quantity above zero.`);\n" +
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
    "var useBy = (day, shelfDays) => addDays(day, shelfDays);\n" +
    "\n" +
    "var near2 = (value, places = 6) => Number(value.toFixed(places)) || 0;\n" +
    "function convertUnits(amount, from, to, units, whole) {\n" +
    "  let base = (unit) => {\n" +
    "    let worth = 1, at = unit, seen = /* @__PURE__ */ new Set();\n" +
    "    for (; units[at]; ) {\n" +
    "      if (seen.has(at)) throw new Error(`The units run in a circle at \\u201c${at}\\u201d.`);\n" +
    "      seen.add(at);\n" +
    "      let [much, next] = units[at];\n" +
    "      if (!(much > 0)) throw new Error(`One ${at} must be worth more than nothing.`);\n" +
    "      worth *= much, at = next;\n" +
    "    }\n" +
    "    return [worth, at];\n" +
    "  }, [a, one] = base(from), [b, other] = base(to);\n" +
    "  if (one !== other) throw new Error(`\\u201c${from}\\u201d cannot be turned into \\u201c${to}\\u201d: nothing joins them.`);\n" +
    "  let made = Number((amount * a / b).toPrecision(12));\n" +
    "  return whole === \"up\" ? Math.ceil(made) : whole === \"down\" ? Math.floor(made) : near2(made);\n" +
    "}\n" +
    "function checkDigit(digits2) {\n" +
    "  return (10 - [...digits2].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0) % 10) % 10;\n" +
    "}\n" +
    "var GS1 = { \"00\": [\"parcel\", 18], \"01\": [\"product\", 14], \"02\": [\"inside\", 14], 10: [\"batch\", 20, !0], 11: [\"made\", 6], 13: [\"packed\", 6], 15: [\"bestBefore\", 6], 17: [\"expires\", 6], 20: [\"variant\", 2], 21: [\"serial\", 20, !0], 30: [\"count\", 8, !0], 37: [\"units\", 8, !0], 400: [\"order\", 30, !0], 410: [\"shipTo\", 13], 414: [\"place\", 13] };\n" +
    "function readBarcode(scan) {\n" +
    "  let text = scan.trim().replace(/^\\](?:C1|d2|Q3|e0)/, \"\"), flat = text.replace(/[\\s-]/g, \"\");\n" +
    "  if (/^(?:\\d{8}|\\d{12,14})$/.test(flat)) return { kind: \"product\", right: checkDigit(flat.slice(0, -1)) === Number(flat.at(-1)), number: flat, product: flat.padStart(14, \"0\") };\n" +
    "  let human = /^\\(\\d{2,4}\\)/.test(text), out = {}, problems = [], day = (value) => {\n" +
    "    let year = Number(value.slice(0, 2)), date = `${year > 50 && year - (/* @__PURE__ */ new Date()).getUTCFullYear() % 100 > 50 ? 19 : 20}${value.slice(0, 2)}-${value.slice(2, 4)}`;\n" +
    "    try {\n" +
    "      let made = value.endsWith(\"00\") ? monthEnd(`${date}-01`) : `${date}-${value.slice(4)}`;\n" +
    "      return dayNumber(made), made;\n" +
    "    } catch {\n" +
    "      return problems.push(`${value} is not a date`), value;\n" +
    "    }\n" +
    "  }, rest = text.replace(/^\\x1d/, \"\");\n" +
    "  for (; rest; ) {\n" +
    "    let mark = human ? /^\\((\\d{2,4})\\)([^(]*)/.exec(rest) : void 0, weight = /^(?:\\(?)(3[1-2]\\d[0-5])/.exec(rest), code = human ? mark?.[1] : weight?.[1] ?? Object.keys(GS1).find((one) => rest.startsWith(one));\n" +
    "    if (!code) return { kind: \"text\", right: !1, text: scan };\n" +
    "    let known = /^3[1-2]\\d[0-5]$/.test(code) ? [code.startsWith(\"310\") ? \"kilograms\" : code.startsWith(\"320\") ? \"pounds\" : `measure${code.slice(0, 3)}`, 6] : GS1[code];\n" +
    "    if (!known) return { kind: \"text\", right: !1, text: scan };\n" +
    "    let after = human ? mark[2].trim() : rest.slice(code.length), end = human ? after.length : known[2] ? after.indexOf(\"\u001d\") < 0 ? after.length : after.indexOf(\"\u001d\") : known[1], value = after.slice(0, end);\n" +
    "    (!value || value.length > known[1] || !known[2] && value.length !== known[1]) && problems.push(`the ${known[0]} has the wrong length`), out[known[0]] = [\"11\", \"13\", \"15\", \"17\"].includes(code) ? day(value) : /^3[1-2]/.test(code) ? near2(Number(value) / 10 ** Number(code[3])) : [\"30\", \"37\"].includes(code) ? Number(value) : value, [\"00\", \"01\", \"02\", \"410\", \"414\"].includes(code) && checkDigit(value.slice(0, -1)) !== Number(value.at(-1)) && problems.push(`the check digit of the ${known[0]} is wrong`), rest = human ? rest.slice(mark[0].length) : after.slice(end).replace(/^\\x1d/, \"\");\n" +
    "  }\n" +
    "  return Object.keys(out).length ? { kind: \"gs1\", right: !problems.length, ...out, ...problems.length ? { problems } : {} } : { kind: \"text\", right: !1, text: scan };\n" +
    "}\n" +
    "function putAway(goods, places) {\n" +
    "  let free = new Map(places.map((place) => [place.id, (place.room ?? 1 / 0) - Object.values(place.holds ?? {}).reduce((a, b) => a + b, 0)])), moves = [], left = [];\n" +
    "  for (let good of goods) {\n" +
    "    let rest = good.quantity, size = good.size ?? 1, fit = places.filter((place) => !place.for?.length || place.for.includes(good.item)).sort((a, b) => +!!b.for?.length - +!!a.for?.length || +!!b.holds?.[good.item] - +!!a.holds?.[good.item] || (a.order ?? 0) - (b.order ?? 0));\n" +
    "    for (let place of fit) {\n" +
    "      let take = Math.min(rest, Math.floor(near2(free.get(place.id) / size)));\n" +
    "      if (!(take <= 0) && (free.set(place.id, free.get(place.id) - take * size), moves.push({ item: good.item, place: place.id, quantity: take }), rest = near2(rest - take), !rest))\n" +
    "        break;\n" +
    "    }\n" +
    "    rest && left.push({ item: good.item, quantity: rest });\n" +
    "  }\n" +
    "  return { moves, left };\n" +
    "}\n" +
    "function pickList(orders, stock, today) {\n" +
    "  let open = stock.filter((lot) => !(today && lot.expires && dayNumber(lot.expires) < dayNumber(today))).map((lot) => ({ ...lot })).sort((a, b) => (a.expires ?? \"9999\").localeCompare(b.expires ?? \"9999\") || (a.walk ?? 0) - (b.walk ?? 0)), stops = /* @__PURE__ */ new Map(), missing = [];\n" +
    "  for (let order of orders) for (let line of order.lines) {\n" +
    "    let rest = line.quantity;\n" +
    "    for (let lot of open) {\n" +
    "      if (lot.item !== line.item || lot.quantity <= 0) continue;\n" +
    "      let take = Math.min(rest, lot.quantity), key = `${lot.place}|${lot.item}|${lot.expires ?? \"\"}`, stop = stops.get(key) ?? { place: lot.place, item: lot.item, walk: lot.walk ?? 0, ...lot.expires ? { expires: lot.expires } : {}, quantity: 0, for: [] };\n" +
    "      if (lot.quantity = near2(lot.quantity - take), stop.quantity = near2(stop.quantity + take), stop.for.push({ order: order.id, quantity: take }), stops.set(key, stop), rest = near2(rest - take), !rest) break;\n" +
    "    }\n" +
    "    rest && missing.push({ order: order.id, item: line.item, quantity: rest });\n" +
    "  }\n" +
    "  return { stops: [...stops.values()].sort((a, b) => a.walk - b.walk || a.place.localeCompare(b.place, void 0, { numeric: !0 })), missing };\n" +
    "}\n" +
    "var TURNS = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]];\n" +
    "function room(box, placed, corners, piece) {\n" +
    "  for (let at of corners) for (let turn of TURNS) {\n" +
    "    let size = turn.map((axis) => piece[axis]);\n" +
    "    if (!size.some((side, axis) => at[axis] + side > box[axis] + 1e-9) && placed.every((other) => size.some((side, axis) => at[axis] + side <= other.at[axis] + 1e-9 || other.at[axis] + other.size[axis] <= at[axis] + 1e-9)))\n" +
    "      return { at: [...at], size };\n" +
    "  }\n" +
    "}\n" +
    "function packParcels(goods, boxes) {\n" +
    "  let volume = (size) => size ? size[0] * size[1] * size[2] : 0, pieces = goods.flatMap((good) => Array.from({ length: Math.min(good.quantity ?? 1, 5e3) }, () => good)).sort((a, b) => volume(b.size) - volume(a.size) || b.weight - a.weight);\n" +
    "  if (pieces.length > 1500) throw new Error(\"At most 1,500 pieces can be packed at once. Pack a case of each first.\");\n" +
    "  let empty = (box) => ({ box, weight: 0, pieces: [], placed: [], corners: [[0, 0, 0]] }), add = (load, good) => {\n" +
    "    if (load.weight + good.weight + (load.box.own ?? 0) > load.box.weight + 1e-9) return !1;\n" +
    "    if (good.size && load.box.size) {\n" +
    "      let found = room(load.box.size, load.placed, load.corners, good.size);\n" +
    "      if (!found) return !1;\n" +
    "      load.placed.push({ id: good.id, ...found }), load.corners = [...load.corners.filter((at) => at !== void 0 && at.some((value, axis) => value !== found.at[axis])), ...[0, 1, 2].map((axis) => found.at.map((value, index) => index === axis ? value + found.size[index] : value))].sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);\n" +
    "    }\n" +
    "    return load.weight += good.weight, load.pieces.push(good), !0;\n" +
    "  }, bySize = [...boxes].sort((a, b) => volume(b.size) - volume(a.size) || b.weight - a.weight), open = [], cannot = [];\n" +
    "  for (let good of pieces) {\n" +
    "    if (open.some((load) => add(load, good))) continue;\n" +
    "    let fresh = bySize.map(empty).find((load) => add(load, good));\n" +
    "    fresh ? open.push(fresh) : cannot.push(good.id);\n" +
    "  }\n" +
    "  let cheap = [...boxes].sort((a, b) => (a.price ?? volume(a.size)) - (b.price ?? volume(b.size)));\n" +
    "  return { parcels: open.map((load) => {\n" +
    "    let chosen = load;\n" +
    "    for (let box of cheap) {\n" +
    "      if (box === load.box) break;\n" +
    "      let trial = empty(box);\n" +
    "      if (load.pieces.every((good) => add(trial, good))) {\n" +
    "        chosen = trial;\n" +
    "        break;\n" +
    "      }\n" +
    "    }\n" +
    "    let count = {};\n" +
    "    for (let good of chosen.pieces) count[good.id] = (count[good.id] ?? 0) + 1;\n" +
    "    return { box: chosen.box.id, weight: near2(chosen.weight + (chosen.box.own ?? 0), 3), items: count, ...chosen.placed.length && chosen.placed.length <= 60 ? { places: chosen.placed } : {} };\n" +
    "  }), cannot: [...new Set(cannot)], note: \"places gives each piece its corner (at) and the way it is turned (size). A good arrangement, not proven the fewest boxes; padding is not counted.\" };\n" +
    "}\n" +
    "function inspect(readings, sample) {\n" +
    "  let out = readings.map((one) => {\n" +
    "    if (!one.values?.length) return { name: one.name, ok: one.ok ?? null, ...one.ok === void 0 ? { why: \"nothing was measured\" } : {} };\n" +
    "    let count = one.values.length, mean2 = one.values.reduce((a, b) => a + b, 0) / count, spread = count > 1 ? Math.sqrt(one.values.reduce((sum, value) => sum + (value - mean2) ** 2, 0) / (count - 1)) : 0, outside = one.values.filter((value) => one.least !== void 0 && value < one.least || one.most !== void 0 && value > one.most).length, reach = [...one.most === void 0 ? [] : [(one.most - mean2) / (3 * spread)], ...one.least === void 0 ? [] : [(mean2 - one.least) / (3 * spread)]];\n" +
    "    return one.least === void 0 && one.most === void 0 ? { name: one.name, ok: null, mean: near2(mean2), why: \"there are no limits\" } : { name: one.name, ok: !outside, outside, mean: near2(mean2), spread: near2(spread), ...spread && count >= 5 ? { cpk: near2(Math.min(...reach), 2) } : {} };\n" +
    "  }), faults = sample ? sample.faults <= sample.allowed : !0, unknown = out.filter((one) => one.ok === null).map((one) => one.name), bad = out.filter((one) => one.ok === !1).map((one) => one.name);\n" +
    "  return { decision: bad.length || !faults ? \"refuse\" : unknown.length ? \"not decided\" : \"accept\", readings: out, ...sample ? { faultPercent: near2(sample.faults / sample.size * 100, 2) } : {}, bad, unknown };\n" +
    "}\n" +
    "function controlChart(values) {\n" +
    "  if (values.length < 8) throw new Error(\"A control chart needs at least 8 readings.\");\n" +
    "  let mean2 = values.reduce((a, b) => a + b, 0) / values.length, range = values.slice(1).reduce((sum, value, index) => sum + Math.abs(value - values[index]), 0) / (values.length - 1), sigma = range / 1.128, upper = mean2 + 3 * sigma, lower = mean2 - 3 * sigma, signals = [], run = 0;\n" +
    "  return values.forEach((value, index) => {\n" +
    "    (value > upper || value < lower) && signals.push({ at: index + 1, why: \"outside the limits\" });\n" +
    "    let side = Math.sign(value - mean2);\n" +
    "    run = side && Math.sign(run) === side ? run + side : side, Math.abs(run) === 8 && signals.push({ at: index + 1, why: \"eight in a row on one side\" });\n" +
    "  }), { mean: near2(mean2), upper: near2(upper), lower: near2(lower), signals, steady: !signals.length };\n" +
    "}\n" +
    "\n" +
    "function compareOffers(need, offers, terms = {}, options = {}) {\n" +
    "  let currency = options.currency ?? \"USD\", suppliers = [...new Set(offers.map((offer) => offer.supplier))], late = [];\n" +
    "  if (!need.length) throw new Error(\"Say what is needed.\");\n" +
    "  if (suppliers.length > 12) throw new Error(\"At most 12 suppliers can be compared at once. Leave out those that are clearly too dear.\");\n" +
    "  let cost = (offer, wanted) => {\n" +
    "    let quantity = Math.max(wanted, offer.least ?? 0);\n" +
    "    offer.pack && (quantity = Math.ceil(quantity / offer.pack - 1e-9) * offer.pack);\n" +
    "    let step = [...offer.steps ?? []].sort((a, b) => b.from - a.from).find((one) => quantity >= one.from);\n" +
    "    return { quantity, minor: toMinor(quantity * (step?.price ?? offer.price) * (offer.rate ?? 1), currency) };\n" +
    "  }, options_ = need.map(({ item, quantity }) => {\n" +
    "    if (!(quantity > 0)) throw new Error(`How many of \\u201c${item}\\u201d are needed?`);\n" +
    "    return new Map(suppliers.flatMap((supplier) => {\n" +
    "      let found = offers.filter((offer) => offer.supplier === supplier && offer.item === item).flatMap((offer) => {\n" +
    "        let days = offer.days ?? terms[supplier]?.days;\n" +
    "        return options.today && options.needBy && days !== void 0 && addDays(options.today, days) > options.needBy ? (late.push({ supplier, item, arrives: addDays(options.today, days) }), []) : [cost(offer, quantity)];\n" +
    "      }).sort((a, b) => a.minor - b.minor)[0];\n" +
    "      return found ? [[supplier, found]] : [];\n" +
    "    }));\n" +
    "  }), missing = need.filter((_, index) => !options_[index].size).map((one) => one.item), buyable = need.map((one, index) => ({ ...one, from: options_[index] })).filter((one) => one.from.size), buy = (chosen) => {\n" +
    "    let goods = /* @__PURE__ */ new Map(), lines = [], without = [];\n" +
    "    for (let one of buyable) {\n" +
    "      let best2 = chosen.filter((supplier) => one.from.has(supplier)).sort((a, b) => one.from.get(a).minor - one.from.get(b).minor)[0];\n" +
    "      if (!best2) {\n" +
    "        without.push(one.item);\n" +
    "        continue;\n" +
    "      }\n" +
    "      let found = one.from.get(best2);\n" +
    "      goods.set(best2, (goods.get(best2) ?? 0) + found.minor), lines.push({ item: one.item, supplier: best2, quantity: found.quantity, cost: fromMinor(found.minor, currency), ...found.quantity > one.quantity ? { extra: Number((found.quantity - one.quantity).toFixed(6)) } : {} });\n" +
    "    }\n" +
    "    let total = 0, delivery = 0, small = [];\n" +
    "    for (let [supplier, minor] of goods) {\n" +
    "      let term = terms[supplier];\n" +
    "      total += minor, term?.delivery && !(term.freeFrom !== void 0 && minor >= toMinor(term.freeFrom, currency)) && (delivery += toMinor(term.delivery, currency)), term?.leastOrder !== void 0 && minor < toMinor(term.leastOrder, currency) && small.push(supplier);\n" +
    "    }\n" +
    "    return { suppliers: [...goods.keys()], minor: total + delivery, total: fromMinor(total + delivery, currency), goods: fromMinor(total, currency), delivery: fromMinor(delivery, currency), lines, without, small };\n" +
    "  }, alone = suppliers.map((supplier) => buy([supplier])).filter((one) => one.lines.length).sort((a, b) => a.without.length - b.without.length || a.small.length - b.small.length || a.minor - b.minor), best;\n" +
    "  if (buyable.length) for (let mix = 1; mix < 1 << suppliers.length; mix += 1) {\n" +
    "    let one = buy(suppliers.filter((_, index) => mix & 1 << index));\n" +
    "    !one.without.length && !one.small.length && (!best || one.minor < best.minor || one.minor === best.minor && one.suppliers.length < best.suppliers.length) && (best = one);\n" +
    "  }\n" +
    "  let show = ({ minor: _, small, without, ...one }) => ({ ...one, ...without.length ? { without } : {}, ...small.length ? { belowSmallestOrder: small } : {} }), whole = alone.find((one) => !one.without.length && !one.small.length), nearlyFree = (best?.suppliers ?? []).flatMap((supplier) => {\n" +
    "    let term = terms[supplier];\n" +
    "    if (!term?.delivery || term.freeFrom === void 0) return [];\n" +
    "    let short = toMinor(term.freeFrom, currency) - toMinor(best.lines.filter((line) => line.supplier === supplier).reduce((sum, line) => sum + line.cost, 0), currency), fee = toMinor(term.delivery, currency);\n" +
    "    return short > 0 && short < fee ? [{ supplier, buyMore: fromMinor(short, currency), saves: fromMinor(fee - short, currency) }] : [];\n" +
    "  });\n" +
    "  return { ...nearlyFree.length ? { nearlyFree } : {}, best: best ? show(best) : null, alone: alone.map(show), ...best && whole ? { savedByMixing: fromMinor(whole.minor - best.minor, currency) } : {}, notOffered: missing, tooLate: late, note: \"Each item is bought where it is cheapest among the suppliers of a mix; buying more only to reach free delivery or a smallest order is not tried.\" };\n" +
    "}\n" +
    "function supplierScores(deliveries, today, weights = { onTime: 40, complete: 20, quality: 30, price: 10 }) {\n" +
    "  let sum = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);\n" +
    "  if (Math.abs(sum - 100) > 0.01) throw new Error(`The weights add up to ${sum}, not 100.`);\n" +
    "  return [...new Set(deliveries.map((one) => one.supplier))].map((supplier) => {\n" +
    "    let mine = deliveries.filter((one) => one.supplier === supplier), share = (list, value) => list.length ? list.reduce((total, one) => total + value(one), 0) / list.length : void 0, timed = mine.filter((one) => one.due && (one.came || one.due < today)), parts = { onTime: share(timed, (one) => one.came && one.came <= one.due ? 1 : 0), complete: share(mine.filter((one) => one.ordered && one.received !== void 0), (one) => Math.min(one.received / one.ordered, 1)), quality: share(mine.filter((one) => one.received && one.faulty !== void 0), (one) => Math.max(1 - one.faulty / one.received, 0)), price: share(mine.filter((one) => one.agreed && one.charged !== void 0), (one) => Math.min(one.agreed / Math.max(one.charged, 1e-9), 1)) }, known = Object.entries(weights).filter(([name, weight2]) => weight2 && parts[name] !== void 0), weight = known.reduce((total, [, one]) => total + one, 0), score = weight ? known.reduce((total, [name, one]) => total + parts[name] * one, 0) / weight * 100 : null, lateDays = timed.map((one) => Math.max(daysBetween(one.due, one.came ?? today), 0)).filter(Boolean);\n" +
    "    return { supplier, deliveries: mine.length, score: score === null ? null : Number(score.toFixed(1)), ...Object.fromEntries(Object.entries(parts).map(([name, value]) => [name, value === void 0 ? null : Number((value * 100).toFixed(1))])), late: lateDays.length, averageDaysLate: lateDays.length ? Number((lateDays.reduce((a, b) => a + b, 0) / lateDays.length).toFixed(1)) : 0, ...mine.length < 5 ? { few: !0 } : {} };\n" +
    "  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));\n" +
    "}\n" +
    "var mean = (values) => values.reduce((a, b) => a + b, 0) / (values.length || 1);\n" +
    "function smooth(values, ahead, season) {\n" +
    "  let best, cycles = season > 1 ? Math.floor(values.length / season) : 0, base = season > 1 ? Array.from({ length: season }, (_, index) => mean(Array.from({ length: cycles }, (_2, cycle) => values[cycle * season + index] - mean(values.slice(cycle * season, (cycle + 1) * season))))) : [0];\n" +
    "  for (let a of [0.1, 0.2, 0.3, 0.5, 0.8]) for (let b of [0, 0.1, 0.3]) for (let c of season > 1 ? [0.1, 0.3] : [0]) {\n" +
    "    let period = season > 1 ? season : 1, turn = [...base], level = values[0] - turn[0], trend = 0, error = 0;\n" +
    "    if (values.forEach((value, index) => {\n" +
    "      let at = index % period, guess = level + 0.9 * trend + turn[at];\n" +
    "      index && (error += (value - guess) ** 2);\n" +
    "      let before = level;\n" +
    "      level = a * (value - turn[at]) + (1 - a) * (level + 0.9 * trend), trend = b * (level - before) + (1 - b) * 0.9 * trend, turn[at] = c * (value - level) + (1 - c) * turn[at];\n" +
    "    }), !best || error < best.error - 1e-9) {\n" +
    "      let step = 0, sum = level;\n" +
    "      best = { error, ahead: Array.from({ length: ahead }, (_, index) => (step = 0.9 ** (index + 1), sum += step * trend, sum + turn[(values.length + index) % period])) };\n" +
    "    }\n" +
    "  }\n" +
    "  return best.ahead;\n" +
    "}\n" +
    "function predictNext(values, ahead = 3, options = {}) {\n" +
    "  if (values.some((value) => typeof value != \"number\" || !Number.isFinite(value))) throw new Error(\"Every value must be a number. Write 0 where there was nothing.\");\n" +
    "  if (values.length < 6) throw new Error(\"At least 6 values are needed; from fewer nothing can be told.\");\n" +
    "  if (!(ahead >= 1 && ahead <= 366)) throw new Error(\"Ask for 1 to 366 steps ahead.\");\n" +
    "  let season = options.season && options.season > 1 && values.length >= options.season * 2 ? options.season : 1, ways = [\n" +
    "    { name: \"the last value again\", run: (seen, count) => Array(count).fill(seen.at(-1)) },\n" +
    "    { name: \"the average of the last few\", run: (seen, count) => Array(count).fill(mean(seen.slice(-Math.max(3, season)))) },\n" +
    "    { name: \"smoothing with a trend\", run: (seen, count) => smooth(seen, count, 1) },\n" +
    "    ...season > 1 ? [{ name: \"the same as one season before\", run: (seen, count) => Array.from({ length: count }, (_, index) => seen[seen.length - season + index % season]) }, { name: \"smoothing with a trend and a season\", run: (seen, count) => smooth(seen, count, seen.length >= season * 2 ? season : 1) }] : []\n" +
    "  ], tests = Math.min(12, Math.max(3, values.length - Math.max(season * 2, 4))), clean = (value) => {\n" +
    "    let low = options.allowNegative || values.some((one) => one < 0) ? value : Math.max(value, 0);\n" +
    "    return options.whole ? Math.round(low) : Number(low.toPrecision(6));\n" +
    "  }, tried = ways.map((way) => {\n" +
    "    let misses = [];\n" +
    "    for (let back = tests; back >= 1; back -= 1) {\n" +
    "      let seen = values.slice(0, -back);\n" +
    "      seen.length >= 3 && misses.push(values[values.length - back] - way.run(seen, 1)[0]);\n" +
    "    }\n" +
    "    return { way, misses, error: mean(misses.map(Math.abs)) };\n" +
    "  }).sort((a, b) => a.error - b.error), best = tried[0], spread = Math.sqrt(mean(best.misses.map((one) => one ** 2))), size = mean(values.slice(-tests).map(Math.abs)), next = best.way.run(values, ahead).map((value, index) => ({ step: index + 1, value: clean(value), from: clean(value - 1.64 * spread * Math.sqrt(index + 1)), to: clean(value + 1.64 * spread * Math.sqrt(index + 1)) }));\n" +
    "  return { way: best.way.name, next, total: Number(next.reduce((sum, one) => sum + one.value, 0).toPrecision(8)), averageMiss: Number(best.error.toPrecision(4)), ...size ? { missPercent: Number((best.error / size * 100).toFixed(1)) } : {}, testedOn: best.misses.length, others: tried.slice(1).map((one) => ({ way: one.way.name, averageMiss: Number(one.error.toPrecision(4)) })), ...options.season && season === 1 ? { note: `Fewer than two whole seasons of ${options.season}, so no season was looked for.` } : {} };\n" +
    "}\n" +
    "\n" +
    "function upkeepDue(assets, today, soonDays = 14) {\n" +
    "  let rows = assets.flatMap((asset) => {\n" +
    "    let readings = [...asset.readings ?? []].sort((a, b) => a.day.localeCompare(b.day)), last = readings.at(-1), problems = readings.some((one, index) => index > 0 && one.use < readings[index - 1].use) ? [\"the counter went down, so its use cannot be trusted\"] : [], start = readings.find((one) => last && daysBetween(one.day, last.day) <= 90 && one !== last) ?? readings.at(-2), perDay = last && start && last.day > start.day && last.use >= start.use ? (last.use - start.use) / daysBetween(start.day, last.day) : void 0, now = last && perDay !== void 0 ? last.use + perDay * Math.max(daysBetween(last.day, today), 0) : last?.use, state = (day) => day < today ? \"overdue\" : daysBetween(today, day) <= soonDays ? \"soon\" : \"later\";\n" +
    "    return [...(asset.jobs ?? []).map((job) => {\n" +
    "      let from = job.last?.day ?? asset.since, days = [], notes = [...problems];\n" +
    "      if (!job.everyDays && !job.everyMonths && !job.everyUse) throw new Error(`\\u201c${job.name ?? job.id}\\u201d does not say how often.`);\n" +
    "      (job.everyDays || job.everyMonths) && !from ? notes.push(\"nobody wrote when it was last done\") : (job.everyDays && days.push({ day: addDays(from, job.everyDays), by: \"date\" }), job.everyMonths && days.push({ day: addMonths(from, job.everyMonths), by: \"date\" }));\n" +
    "      let left;\n" +
    "      if (job.everyUse) {\n" +
    "        let mark = (job.last?.use ?? (job.last ? NaN : 0)) + job.everyUse;\n" +
    "        now === void 0 || Number.isNaN(mark) ? notes.push(\"there is no counter reading for it\") : (left = Math.round(mark - now), left <= 0 ? days.push({ day: addDays(today, -1), by: \"use\" }) : perDay && days.push({ day: addDays(today, Math.min(Math.floor(left / perDay), 36500)), by: \"use\" }));\n" +
    "      }\n" +
    "      let first = days.sort((a, b) => a.day.localeCompare(b.day))[0];\n" +
    "      return { asset: asset.name ?? asset.id, job: job.name ?? job.id, state: first ? state(first.day) : \"unknown\", ...first ? first.by === \"use\" && left <= 0 ? { by: \"use\" } : { day: first.day, by: first.by } : {}, ...left !== void 0 ? { useLeft: left } : {}, ...notes.length ? { notes } : {} };\n" +
    "    }), ...Object.entries(asset.until ?? {}).map(([what, day]) => ({ asset: asset.name ?? asset.id, job: `${what} runs out`, state: state(day), day, by: \"date\" }))];\n" +
    "  }), order = { overdue: 0, soon: 1, unknown: 2, later: 3 }, at = (row) => row.day ?? \"\";\n" +
    "  return { rows: rows.sort((a, b) => order[a.state] - order[b.state] || at(a).localeCompare(at(b))), overdue: rows.filter((row) => row.state === \"overdue\").length, soon: rows.filter((row) => row.state === \"soon\").length };\n" +
    "}\n" +
    "function reliability(failures, from, to, runsPerDay = 24) {\n" +
    "  let time = (at) => {\n" +
    "    let found = Date.parse(at.length === 10 ? `${at}T00:00:00Z` : /(?:Z|[+-]\\d\\d:?\\d\\d)$/.test(at) ? at : `${at}Z`);\n" +
    "    if (Number.isNaN(found)) throw new Error(`\\u201c${at}\\u201d is not a moment.`);\n" +
    "    return found;\n" +
    "  }, start = time(from), end = time(to), hour = 36e5;\n" +
    "  if (!(end > start)) throw new Error(\"The end must come after the start.\");\n" +
    "  if (!(runsPerDay > 0 && runsPerDay <= 24)) throw new Error(\"It runs more than 0 and at most 24 hours a day.\");\n" +
    "  let share = runsPerDay / 24, inside = failures.map((one) => ({ ...one, a: Math.max(time(one.from), start), b: Math.min(one.to ? time(one.to) : end, end) })).filter((one) => one.b >= one.a && time(one.from) < end).sort((a, b) => a.a - b.a), down = 0, until = start;\n" +
    "  for (let one of inside)\n" +
    "    down += Math.max(0, one.b - Math.max(one.a, until)), until = Math.max(until, one.b);\n" +
    "  let total = (end - start) / hour * share, still = down / hour * share, begun = inside.filter((one) => time(one.from) >= start), mended = inside.filter((one) => one.to && time(one.to) <= end), causes = /* @__PURE__ */ new Map();\n" +
    "  for (let one of inside) {\n" +
    "    let key = one.why ?? \"not said\", row = causes.get(key) ?? { times: 0, hours: 0 };\n" +
    "    row.times += 1, row.hours += (one.b - one.a) / hour * share, causes.set(key, row);\n" +
    "  }\n" +
    "  let between = begun.length ? (total - still) / begun.length : null, latest = begun.at(-1), round = (value) => Number(value.toFixed(1));\n" +
    "  return { hours: round(total), stoppedHours: round(still), available: Number(((total - still) / total * 100).toFixed(2)), failures: begun.length, hoursBetweenFailures: between === null ? null : round(between), hoursToMend: mended.length ? round(mended.reduce((sum, one) => sum + (time(one.to) - time(one.from)) / hour * share, 0) / mended.length) : null, ...between !== null && begun.length >= 3 ? { nextFailureAround: new Date((latest.to ? time(latest.to) : end) + between / share * hour).toISOString().slice(0, 10) } : {}, stillBroken: inside.filter((one) => !one.to).length, causes: [...causes].map(([why, row]) => ({ why, times: row.times, hours: round(row.hours) })).sort((a, b) => b.hours - a.hours) };\n" +
    "}\n" +
    "function machineUse(run) {\n" +
    "  let stopped = (run.stops ?? []).reduce((sum, one) => sum + one.minutes, 0), ran = run.plannedMinutes - stopped;\n" +
    "  if (!(run.plannedMinutes > 0 && run.secondsPerPiece > 0) || ran < 0 || run.good > run.made || run.good < 0) throw new Error(\"Check the figures: stops cannot be longer than the planned time, nor good pieces more than those made.\");\n" +
    "  let could = ran * 60 / run.secondsPerPiece, availability = ran / run.plannedMinutes, speed = could ? run.made / could : 0, quality = run.made ? run.good / run.made : 0, percent = (value) => Number((value * 100).toFixed(1));\n" +
    "  return { oee: percent(availability * speed * quality), availability: percent(availability), speed: percent(speed), quality: percent(quality), lostMinutes: { stops: stopped, slow: Number(Math.max(ran - run.made * run.secondsPerPiece / 60, 0).toFixed(1)), faulty: Number(((run.made - run.good) * run.secondsPerPiece / 60).toFixed(1)) }, stops: [...run.stops ?? []].sort((a, b) => b.minutes - a.minutes), ...speed > 1 ? { note: \"It ran faster than the given time for a piece, so that time is probably wrong.\" } : {} };\n" +
    "}\n" },
  'xroga-booking': { global: 'xrogaBooking', names: ["awayOn","calendarFile","createBookings","freeTimes","makeAgenda","pickPerson","readCalendar","repeatTimes","seatGuests","splitBill"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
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
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${zone}\\u201d is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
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
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`\\u201c${time}\\u201d is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain) return zonedMoment(plain[1], plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`\\u201c${value}\\u201d is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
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
    "    let day = dayText(at), there = person.travel?.find((one) => day >= one.from && day <= one.to)?.zone ?? zone;\n" +
    "    if (!person.away?.some((one) => day >= one.from && day <= one.to))\n" +
    "      for (let [start, end] of person.dates?.[day] ?? week.get(weekday(day)) ?? []) {\n" +
    "        let a = clockMinutes(start), b = clockMinutes(end);\n" +
    "        out.push([zonedMoment(day, a, there), b > a ? zonedMoment(day, b, there) : zonedMoment(addDays(day, 1), b, there)]);\n" +
    "      }\n" +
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
    "function awayOn(people, id, day) {\n" +
    "  let off = (who, at) => people.find((one) => one.id === who)?.away?.find((one) => at >= one.from && at <= one.to), first = off(id, day);\n" +
    "  if (!first) return { away: !1 };\n" +
    "  let back = addDays(first.to, 1);\n" +
    "  for (let next = off(id, back); next; next = off(id, back)) back = addDays(next.to, 1);\n" +
    "  let seen = /* @__PURE__ */ new Set([id]), standIn = first.standIn;\n" +
    "  for (; standIn && !seen.has(standIn) && off(standIn, day); )\n" +
    "    seen.add(standIn), standIn = off(standIn, day).standIn;\n" +
    "  return { away: !0, back, ...standIn && !seen.has(standIn) ? { standIn } : {} };\n" +
    "}\n" +
    "var both = (one, two2) => one.flatMap(([a, b]) => two2.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => y >= x));\n" +
    "function freeTimes(people, ask, need = \"all\") {\n" +
    "  let list = Array.isArray(people) ? people : [people];\n" +
    "  if (!list.length) return [];\n" +
    "  if (!(ask.minutes > 0)) throw new Error(\"A meeting needs a length above zero.\");\n" +
    "  if (dayNumber(ask.to) - dayNumber(ask.from) > 370 || ask.to < ask.from) throw new Error(\"Ask for at most one year at a time, from the earlier day to the later.\");\n" +
    "  let every = Math.max(1, Math.trunc(ask.every ?? ask.minutes)), grid = [60, 30, 20, 15, 10, 5].find((size) => every % size === 0) ?? 1, clock3 = list[0].zone ?? \"UTC\", show = ask.showIn ?? clock3, earliest = Math.max(ask.now === void 0 ? -1 / 0 : moment(ask.now, clock3) + (ask.notice ?? 0) * MINUTE, zonedMoment(ask.from, 0, show)), latest = zonedMoment(addDays(ask.to, 1), 0, show), spans = list.map((person) => startSpans(person, ask)), found = /* @__PURE__ */ new Map();\n" +
    "  return (need === \"all\" ? [spans.reduce(both)] : spans).forEach((group, index) => {\n" +
    "    for (let [a, b] of group) {\n" +
    "      let at = Math.ceil(Math.max(a, earliest) / MINUTE) * MINUTE, off = inZone(at, clock3).minutes % grid;\n" +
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
    "}\n" +
    "\n" +
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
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
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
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
    "var clock2 = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, \"0\")}:${String(minutes % 60).padStart(2, \"0\")}`;\n" +
    "function makeAgenda(talks, rooms, days, options = {}) {\n" +
    "  let pause = options.pause ?? 10, every = options.every ?? 15, byId = new Map(talks.map((talk) => [talk.id, talk])), placed = /* @__PURE__ */ new Map(), left = [];\n" +
    "  if (byId.size !== talks.length) throw new Error(\"Two talks have the same id.\");\n" +
    "  if (!rooms.length || !days.length) throw new Error(\"Give at least one room and one day.\");\n" +
    "  let sorted = [...days].sort((a, b) => dayNumber(a.day) - dayNumber(b.day)), depth = /* @__PURE__ */ new Map(), chain = (id, path = []) => {\n" +
    "    if (path.includes(id)) throw new Error(`${[...path, id].join(\" \\u2192 \")}: these talks wait for each other.`);\n" +
    "    let known = depth.get(id);\n" +
    "    if (known !== void 0) return known;\n" +
    "    let talk = byId.get(id);\n" +
    "    if (!talk) throw new Error(`\\u201c${path.at(-1)}\\u201d comes after \\u201c${id}\\u201d, which is not in the list.`);\n" +
    "    let found = Math.max(0, ...(talk.after ?? []).map((one) => chain(one, [...path, id]) + 1));\n" +
    "    return depth.set(id, found), found;\n" +
    "  };\n" +
    "  talks.forEach((talk) => chain(talk.id));\n" +
    "  let clash = (talk, day, from, room) => {\n" +
    "    let to = from + talk.minutes, hours = sorted.find((one) => one.day === day);\n" +
    "    if (!hours || from < clockMinutes(hours.start) || to > clockMinutes(hours.end)) return \"it lies outside the hours\";\n" +
    "    if (hours.breaks?.some(([a, b]) => from < clockMinutes(b) && to > clockMinutes(a))) return \"it runs into a break\";\n" +
    "    let place = rooms.find((one) => one.id === room);\n" +
    "    if (talk.guests !== void 0 && place.seats !== void 0 && talk.guests > place.seats) return `${room} has too few seats`;\n" +
    "    let lacks = (talk.needs ?? []).filter((one) => !place.has?.includes(one));\n" +
    "    if (lacks.length) return `${room} has no ${lacks.join(\", \")}`;\n" +
    "    for (let who of talk.speakers ?? []) if (options.away?.[who]?.some((one) => one.day === day && from < clockMinutes(one.to ?? \"24:00\") && to > clockMinutes(one.from ?? \"00:00\"))) return `${who} is away`;\n" +
    "    for (let [id, other] of placed) if (id !== talk.id && other.day === day) {\n" +
    "      let near = from < other.to + pause && to + pause > other.from;\n" +
    "      if (near && other.room === room) return `${room} is taken`;\n" +
    "      let who = talk.speakers?.find((one) => byId.get(id).speakers?.includes(one));\n" +
    "      if (near && who) return `${who} speaks at the same time or just before`;\n" +
    "    }\n" +
    "    for (let id of talk.after ?? []) {\n" +
    "      let before = placed.get(id);\n" +
    "      if (!before) return `\\u201c${id}\\u201d has no place yet`;\n" +
    "      if (before.day > day || before.day === day && before.to > from) return `it must come after \\u201c${id}\\u201d`;\n" +
    "    }\n" +
    "  }, settled = talks.filter((talk) => talk.at), clashes = [];\n" +
    "  for (let talk of settled) {\n" +
    "    let at = talk.at, from = clockMinutes(at.start);\n" +
    "    if (!rooms.some((room) => room.id === at.room)) throw new Error(`\\u201c${talk.id}\\u201d is in room \\u201c${at.room}\\u201d, which is not in the list.`);\n" +
    "    placed.set(talk.id, { day: at.day, from, to: from + talk.minutes, room: at.room });\n" +
    "  }\n" +
    "  for (let talk of settled) {\n" +
    "    let why = clash(talk, talk.at.day, clockMinutes(talk.at.start), talk.at.room);\n" +
    "    why && clashes.push({ id: talk.id, why });\n" +
    "  }\n" +
    "  let fits = (talk) => rooms.filter((room) => (talk.guests === void 0 || room.seats === void 0 || room.seats >= talk.guests) && (talk.needs ?? []).every((one) => room.has?.includes(one))), load = (talk) => Math.max(0, ...(talk.speakers ?? []).map((who) => talks.filter((one) => one.speakers?.includes(who)).length));\n" +
    "  for (let talk of talks.filter((one) => !one.at).sort((a, b) => chain(a.id) - chain(b.id) || fits(a).length - fits(b).length || load(b) - load(a) || b.minutes - a.minutes)) {\n" +
    "    let places = fits(talk), best, reasons = /* @__PURE__ */ new Map();\n" +
    "    if (!places.length) {\n" +
    "      left.push({ id: talk.id, why: \"no room is large enough and has what it needs\" });\n" +
    "      continue;\n" +
    "    }\n" +
    "    sorted.forEach((hours, order) => {\n" +
    "      if (!(talk.days && !talk.days.includes(hours.day)))\n" +
    "        for (let from = Math.ceil(clockMinutes(hours.start) / every) * every; from + talk.minutes <= clockMinutes(hours.end); from += every) for (let room of places) {\n" +
    "          let why = clash(talk, hours.day, from, room.id);\n" +
    "          if (why) {\n" +
    "            reasons.set(why, (reasons.get(why) ?? 0) + 1);\n" +
    "            continue;\n" +
    "          }\n" +
    "          let same = talk.topic ? [...placed].filter(([id, one]) => one.day === hours.day && one.from < from + talk.minutes && one.to > from && byId.get(id).topic === talk.topic).length : 0, cost = order * 1440 + from + same * 240 + Math.max(0, (room.seats ?? 0) - (talk.guests ?? 0)) / 10;\n" +
    "          (!best || cost < best.cost) && (best = { cost, day: hours.day, from, room: room.id });\n" +
    "        }\n" +
    "    }), best ? placed.set(talk.id, { day: best.day, from: best.from, to: best.from + talk.minutes, room: best.room }) : left.push({ id: talk.id, why: [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0] ?? \"it is longer than any day\" });\n" +
    "  }\n" +
    "  return { agenda: [...placed].map(([id, one]) => ({ id, title: byId.get(id).title ?? id, day: one.day, start: clock2(one.from), end: clock2(one.to), room: one.room, ...byId.get(id).speakers ? { speakers: byId.get(id).speakers } : {} })).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start) || a.room.localeCompare(b.room)), notPlaced: left, clashes };\n" +
    "}\n" +
    "function seatGuests(parties, tables, stay = 75) {\n" +
    "  let free = tables.map((table) => ({ ...table, at: Math.max(table.freeIn ?? 0, 0) })), most = Math.max(0, ...tables.map((table) => table.seats));\n" +
    "  return [...parties].sort((a, b) => (b.waited ?? 0) - (a.waited ?? 0)).map((party) => {\n" +
    "    let fit = free.filter((table) => table.seats >= party.size && (party.needs ?? []).every((one) => table.has?.includes(one))).sort((a, b) => a.at - b.at || a.seats - b.seats)[0];\n" +
    "    if (!fit) return { id: party.id, size: party.size, table: null, why: party.size > most ? `no table has ${party.size} seats; join tables` : \"no table has what they need\" };\n" +
    "    let minutes = fit.at;\n" +
    "    return fit.at += stay, { id: party.id, size: party.size, table: fit.id, now: minutes === 0, inMinutes: minutes };\n" +
    "  });\n" +
    "}\n" +
    "function splitBill(items, people, options = {}) {\n" +
    "  let currency = options.currency ?? \"USD\", own = people.map(() => 0);\n" +
    "  if (!people.length || new Set(people).size !== people.length) throw new Error(\"Name each person once.\");\n" +
    "  for (let item of items) {\n" +
    "    let weights = people.map((who) => item.shares ? item.shares[who] ?? 0 : !item.by?.length || item.by.includes(who) ? 1 : 0), strange2 = [...item.by ?? [], ...Object.keys(item.shares ?? {})].find((who) => !people.includes(who));\n" +
    "    if (strange2) throw new Error(`\\u201c${strange2}\\u201d is not among the people.`);\n" +
    "    if (!weights.some(Boolean)) throw new Error(`Nobody had \\u201c${item.what}\\u201d.`);\n" +
    "    shareOut(toMinor(item.amount, currency), weights).forEach((part2, index) => {\n" +
    "      own[index] += part2;\n" +
    "    });\n" +
    "  }\n" +
    "  let goods = own.reduce((a, b) => a + b, 0), part = (percent) => Math.round(Number((goods * (percent ?? 0) / 100).toPrecision(15))), extra = part(options.tipPercent) + part(options.taxPercent) + toMinor(options.tip ?? 0, currency) - toMinor(options.discount ?? 0, currency), more = shareOut(extra, goods > 0 ? own.map((one) => Math.max(one, 0)) : people.map(() => 1)), owes = own.map((one, index) => one + more[index]), total = goods + extra, row = people.map((who, index) => ({ who, had: fromMinor(own[index], currency), owes: fromMinor(owes[index], currency), ...options.paid ? { paid: options.paid[who] ?? 0 } : {} }));\n" +
    "  if (!options.paid) return { people: row, total: fromMinor(total, currency) };\n" +
    "  let strange = Object.keys(options.paid).find((who) => !people.includes(who));\n" +
    "  if (strange) throw new Error(`\\u201c${strange}\\u201d is not among the people.`);\n" +
    "  let balance = people.map((who, index) => ({ who, left: toMinor(options.paid[who] ?? 0, currency) - owes[index] })), open = balance.reduce((sum, one) => sum + one.left, 0), give = [];\n" +
    "  for (; ; ) {\n" +
    "    let least = balance.reduce((a, b) => b.left < a.left ? b : a), most = balance.reduce((a, b) => b.left > a.left ? b : a), amount = Math.min(-least.left, most.left);\n" +
    "    if (amount <= 0) break;\n" +
    "    least.left += amount, most.left -= amount, give.push({ from: least.who, to: most.who, amount: fromMinor(amount, currency) });\n" +
    "  }\n" +
    "  return { people: row, total: fromMinor(total, currency), give, ...open ? { [open < 0 ? \"stillToPay\" : \"paidTooMuch\"]: fromMinor(Math.abs(open), currency) } : {} };\n" +
    "}\n" },
  'xroga-plan': { global: 'xrogaPlan', names: ["burndown","comparePlans","earnedValue","forecastFinish","mayMove","planMachines","rankBetween","ranks","schedule","timelineSvg","workload"], body:
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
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
    "    if (!byId.has(task.parent)) throw new Error(`\\u201c${task.id}\\u201d is part of \\u201c${task.parent}\\u201d, which is not in the plan.`);\n" +
    "    children.set(task.parent, [...children.get(task.parent) ?? [], task.id]);\n" +
    "  }\n" +
    "  for (let task of tasks) {\n" +
    "    let seen = /* @__PURE__ */ new Set();\n" +
    "    for (let at = task.id; at !== void 0; at = byId.get(at).parent) {\n" +
    "      if (seen.has(at)) throw new Error(`\\u201c${at}\\u201d is part of itself.`);\n" +
    "      seen.add(at);\n" +
    "    }\n" +
    "  }\n" +
    "  let leaves = (id) => children.has(id) ? children.get(id).flatMap(leaves) : [id], line = [calendar.next(options.start)], dayAt = (place) => {\n" +
    "    for (; line.length <= place; ) line.push(calendar.add(line.at(-1), 1));\n" +
    "    return line[place];\n" +
    "  }, placeOf = (day) => day <= line[0] ? 0 : calendar.count(line[0], day) - (calendar.isWorkday(day) ? 1 : 0), links = /* @__PURE__ */ new Map(), next = /* @__PURE__ */ new Map(), work = tasks.filter((task) => !children.has(task.id)).map((task) => task.id), length = /* @__PURE__ */ new Map();\n" +
    "  for (let id of work) {\n" +
    "    let days = byId.get(id).days ?? 1;\n" +
    "    if (!(days >= 0) || days > 5e3) throw new Error(`\\u201c${id}\\u201d needs a number of days from 0 to 5,000.`);\n" +
    "    length.set(id, Math.ceil(days));\n" +
    "  }\n" +
    "  for (let task of tasks) for (let one of task.after ?? []) {\n" +
    "    let link = typeof one == \"string\" ? { id: one } : one, kind = link.kind ?? \"FS\", lag = Math.trunc(link.lag ?? 0);\n" +
    "    if (!byId.has(link.id)) throw new Error(`\\u201c${task.id}\\u201d waits for \\u201c${link.id}\\u201d, which is not in the plan.`);\n" +
    "    for (let to of leaves(task.id)) for (let from of leaves(link.id)) {\n" +
    "      if (from === to) throw new Error(`\\u201c${task.id}\\u201d waits for itself.`);\n" +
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
    "    throw new Error(`These tasks wait for each other, so none can begin: ${[...path.slice(path.indexOf(back)), back].reverse().join(\" \\u2192 \")}.`);\n" +
    "  }\n" +
    "  let start = /* @__PURE__ */ new Map(), end = (id) => start.get(id) + length.get(id), earliest = (id) => (links.get(id) ?? []).reduce((most, { from, kind, lag }) => Math.max(most, kind === \"FS\" ? end(from) + lag : kind === \"SS\" ? start.get(from) + lag : kind === \"FF\" ? end(from) + lag - length.get(id) : start.get(from) + lag - length.get(id)), 0), taken = /* @__PURE__ */ new Map(), put = (id) => {\n" +
    "    let task = byId.get(id), days = length.get(id), soonest = earliest(id), at = Math.max(soonest, task.notBefore ? placeOf(task.notBefore) : 0);\n" +
    "    if (task.startsOn)\n" +
    "      at = placeOf(task.startsOn), at < soonest && problems.push(`\\u201c${task.name ?? id}\\u201d is fixed on ${task.startsOn}, but what it waits for is ready only on ${dayAt(soonest)}.`);\n" +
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
    "  for (let task of planned) task.late && problems.push(`\\u201c${task.name}\\u201d ends on ${task.end}, after its due date ${byId.get(task.id).due}.`);\n" +
    "  return { start: dayAt(Math.min(...work.map((id) => start.get(id)))), finish: last, workdays: finish, tasks: planned, critical: planned.filter((task) => task.critical && !task.group).map((task) => task.id), problems, doubled };\n" +
    "}\n" +
    "var safe = (text) => text.replace(/[&<>\"']/g, (letter) => `&#${letter.charCodeAt(0)};`).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/g, \"\");\n" +
    "function timelineSvg(plan, options = {}) {\n" +
    "  let width = Math.max(options.width ?? 900, 240), row = options.row ?? 30, side = Math.min(220, width * 0.3), head = 34, days = Math.max(daysBetween(plan.start, plan.finish) + 1, 1), scale = (width - side - 8) / days, height = head + plan.tasks.length * row + 6, x = (day) => side + daysBetween(plan.start, day) * scale, step = [1, 2, 7, 14, 30, 60, 90, 180, 365].find((size) => size * scale >= 64) ?? 365, most = Math.max(4, Math.floor(side / 7.2)), marks = Array.from({ length: Math.floor((days - 1) / step) + 1 }, (_, index) => dayText(dayNumber(plan.start) + index * step));\n" +
    "  return [\n" +
    "    `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ${width} ${height}\" width=\"100%\" role=\"img\" aria-label=\"${safe(options.label ?? `Plan from ${plan.start} to ${plan.finish}`)}\" font-family=\"inherit\" font-size=\"12\">`,\n" +
    "    ...marks.map((day) => `<line x1=\"${x(day).toFixed(1)}\" y1=\"${head - 6}\" x2=\"${x(day).toFixed(1)}\" y2=\"${height}\" stroke=\"currentColor\" stroke-opacity=\".14\"/><text x=\"${(x(day) + 3).toFixed(1)}\" y=\"${head - 12}\" fill=\"currentColor\" fill-opacity=\".7\" font-size=\"11\">${day.slice(5)}</text>`),\n" +
    "    ...plan.tasks.flatMap((task, index) => {\n" +
    "      let y = head + index * row, left = x(task.start), wide = Math.max((daysBetween(task.start, task.end) + 1) * scale - 2, 3), name = [...task.name], shown = name.length > most ? `${name.slice(0, most - 1).join(\"\")}\\u2026` : task.name, fill = task.group ? \"var(--plan-group, #64748b)\" : task.critical ? \"var(--plan-critical, #dc2626)\" : \"var(--plan-bar, #2563eb)\", tip = `<title>${safe(`${task.name}: ${task.start} \\u2013 ${task.end}${task.critical ? \", holds up the end\" : `, ${task.slack} days to spare`}`)}</title>`;\n" +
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
    "  if (!goal) return { ok: !1, why: `There is no step \\u201c${to}\\u201d.` };\n" +
    "  if (card.step === to) return { ok: !0 };\n" +
    "  if (from?.next && !from.next.includes(to)) return { ok: !1, why: `From \\u201c${card.step}\\u201d it can go to ${from.next.length ? from.next.map((id) => `\\u201c${id}\\u201d`).join(\" or \") : \"no other step\"}.` };\n" +
    "  if (goal.who && !goal.who.includes(role ?? \"\")) return { ok: !1, why: `Only ${goal.who.join(\" or \")} may move it to \\u201c${to}\\u201d.` };\n" +
    "  let empty = (goal.needs ?? []).filter((field) => card[field] === void 0 || card[field] === null || String(card[field]).trim() === \"\");\n" +
    "  return empty.length ? { ok: !1, why: `Fill in ${empty.join(\", \")} first.` } : goal.most !== void 0 && all.filter((one) => one.step === to).length >= goal.most ? { ok: !1, why: `\\u201c${to}\\u201d is full: at most ${goal.most} at a time.` } : { ok: !0 };\n" +
    "}\n" +
    "\n" +
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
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
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "\n" +
    "function planMachines(jobs, machines, options) {\n" +
    "  let week = workCalendar(options), start = dayNumber(options.from), units = machines.flatMap((one) => Array.from({ length: one.count ?? 1 }, (_, index) => ({ ...one, unit: (one.count ?? 1) > 1 ? `${one.id} ${index + 1}` : one.id, open: Math.round((one.hours ?? 8) * 60), busy: [] })));\n" +
    "  if (units.some((one) => !(one.open > 0))) throw new Error(\"A machine must be open for some hours.\");\n" +
    "  let calendar = /* @__PURE__ */ new Map(), dayOf = (unit, at) => {\n" +
    "    let days = calendar.get(unit.unit);\n" +
    "    days || calendar.set(unit.unit, days = []);\n" +
    "    for (let next = days.length ? dayNumber(days.at(-1)) + 1 : start; days.length <= at; next += 1) {\n" +
    "      if (next - start > 4e3) throw new Error(`${unit.unit} has no open days for this work in the next ten years.`);\n" +
    "      let day = dayText(next);\n" +
    "      week.isWorkday(day) && !unit.off?.some((off) => dayNumber(off.from) <= next && dayNumber(off.to) >= next) && days.push(day);\n" +
    "    }\n" +
    "    return days[at];\n" +
    "  }, clock = (unit, at, end = !1) => {\n" +
    "    let day = Math.floor((end ? at - 1 : at) / unit.open);\n" +
    "    return { day: dayOf(unit, day), minute: at - day * unit.open };\n" +
    "  }, after = (unit, when) => {\n" +
    "    let index = 0;\n" +
    "    for (; dayNumber(dayOf(unit, index)) < dayNumber(when.day); ) index += 1;\n" +
    "    return index * unit.open + (dayOf(unit, index) === when.day ? Math.min(when.minute, unit.open) : 0);\n" +
    "  }, plan = [], done = /* @__PURE__ */ new Map(), order = [...jobs].sort((a, b) => (b.urgent ?? 0) - (a.urgent ?? 0) || (a.by ?? \"9999\").localeCompare(b.by ?? \"9999\") || a.id.localeCompare(b.id)), cost = 0;\n" +
    "  for (let job of order) {\n" +
    "    let ready = { day: job.notBefore && dayNumber(job.notBefore) > start ? job.notBefore : options.from, minute: 0 };\n" +
    "    job.steps.forEach((step, index) => {\n" +
    "      let minutes = Math.ceil((step.setUp ?? 0) + (step.minutes ?? 0) + (step.perPiece ?? 0) * (job.quantity ?? 1)), able = units.filter((one) => one.id === step.on || one.kind === step.on);\n" +
    "      if (!able.length) throw new Error(`${job.id}: there is no machine \\u201c${step.on}\\u201d.`);\n" +
    "      if (!(minutes > 0)) throw new Error(`${job.id}, step ${index + 1}: it needs minutes.`);\n" +
    "      let tries = able.map((unit2) => {\n" +
    "        let at2 = after(unit2, ready);\n" +
    "        for (let [from2, to2] of unit2.busy) {\n" +
    "          if (at2 + minutes <= from2) break;\n" +
    "          at2 < to2 && (at2 = to2);\n" +
    "        }\n" +
    "        let end = clock(unit2, at2 + minutes, !0);\n" +
    "        return { unit: unit2, at: at2, when: dayNumber(end.day) + end.minute / 1440 };\n" +
    "      }).sort((a, b) => a.when - b.when || a.unit.busy.length - b.unit.busy.length)[0], { unit, at } = tries, from = clock(unit, at), to = clock(unit, at + minutes, !0);\n" +
    "      unit.busy.push([at, at + minutes]), unit.busy.sort((a, b) => a[0] - b[0]), cost += roundWhole(toMinor(unit.perHour ?? 0, options.currency) * minutes / 60), plan.push({ job: job.id, step: index + 1, machine: unit.unit, start: `${from.day} +${Math.floor(from.minute / 60)}h${String(from.minute % 60).padStart(2, \"0\")}`, end: `${to.day} +${Math.floor(to.minute / 60)}h${String(to.minute % 60).padStart(2, \"0\")}`, minutes }), ready = to, done.set(job.id, to.day);\n" +
    "    });\n" +
    "  }\n" +
    "  let last = [...done.values()].sort().at(-1) ?? options.from, load = units.map((unit) => {\n" +
    "    let used = unit.busy.reduce((sum, [from, to]) => sum + to - from, 0), open = 0;\n" +
    "    for (let at = 0; dayNumber(dayOf(unit, at)) <= dayNumber(last); at += 1) open += unit.open;\n" +
    "    return { machine: unit.unit, hours: Number((used / 60).toFixed(2)), usedPercent: open ? Number((used / open * 100).toFixed(1)) : 0 };\n" +
    "  }).sort((a, b) => b.usedPercent - a.usedPercent);\n" +
    "  return { finish: last, plan, jobs: order.map((job) => ({ id: job.id, ready: done.get(job.id) ?? options.from, ...job.by ? { by: job.by, daysLate: Math.max(daysBetween(job.by, done.get(job.id) ?? options.from), 0) } : {} })), late: order.filter((job) => job.by && dayNumber(done.get(job.id) ?? options.from) > dayNumber(job.by)).map((job) => job.id), machines: load, cost: fromMinor(cost, options.currency), note: \"\\u201c+2h30\\u201d is the time after the machine opens that day. The order is a good one, not proven to be the best.\" };\n" +
    "}\n" +
    "function workload(tasks, people, period) {\n" +
    "  let week = workCalendar(period), problems = [];\n" +
    "  return { people: people.map((person) => {\n" +
    "    let open = (day) => week.isWorkday(day) && !person.away?.some((off) => dayNumber(off.from) <= dayNumber(day) && dayNumber(off.to) >= dayNumber(day)) ? person.hoursPerDay ?? 8 : 0, load = /* @__PURE__ */ new Map();\n" +
    "    for (let task of tasks.filter((one) => one.person === person.id)) {\n" +
    "      let days = [];\n" +
    "      for (let at = dayNumber(task.from); at <= dayNumber(task.to); at += 1) open(dayText(at)) && days.push(dayText(at));\n" +
    "      if (!days.length) {\n" +
    "        problems.push(`${task.id}: ${person.id} has no work day in that time.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      for (let day of days) load.set(day, (load.get(day) ?? 0) + task.hours / days.length);\n" +
    "    }\n" +
    "    let have = 0, used = 0, over = [];\n" +
    "    for (let at = dayNumber(period.from); at <= dayNumber(period.to); at += 1) {\n" +
    "      let day = dayText(at), hours = load.get(day) ?? 0;\n" +
    "      have += open(day), used += hours, hours > open(day) + 1e-9 && over.push({ day, hours: Number(hours.toFixed(2)), open: open(day) });\n" +
    "    }\n" +
    "    return { person: person.id, hours: Number(used.toFixed(2)), open: have, usedPercent: have ? Number((used / have * 100).toFixed(1)) : null, free: Number(Math.max(have - used, 0).toFixed(2)), over };\n" +
    "  }), problems: [...problems, ...[...new Set(tasks.filter((task) => !people.some((one) => one.id === task.person)).map((task) => task.person))].map((name) => `${name} is not in the list of people.`)] };\n" +
    "}\n" +
    "function earnedValue(tasks, today, options = {}) {\n" +
    "  let week = workCalendar(options), currency = options.currency, planned = 0, earned = 0, spent = 0, whole = 0, lines = tasks.map((task) => {\n" +
    "    if ((task.done ?? 0) < 0 || (task.done ?? 0) > 100) throw new Error(`${task.id}: done is a percentage from 0 to 100.`);\n" +
    "    let budget = toMinor(task.budget, currency), days = Math.max(week.count(task.from, task.to), 1), passed = dayNumber(today) < dayNumber(task.from) ? 0 : dayNumber(today) >= dayNumber(task.to) ? days : week.count(task.from, today), should = roundWhole(budget * passed / days), has = roundWhole(budget * (task.done ?? 0) / 100), cost = toMinor(task.spent ?? 0, currency);\n" +
    "    return planned += should, earned += has, spent += cost, whole += budget, { id: task.id, planned: fromMinor(should, currency), earned: fromMinor(has, currency), spent: fromMinor(cost, currency), behind: fromMinor(should - has, currency), over: fromMinor(cost - has, currency) };\n" +
    "  }), cpi = spent ? earned / spent : null, spi = planned ? earned / planned : null, big = (amount) => fromMinor(roundWhole(amount), currency);\n" +
    "  return { budget: big(whole), planned: big(planned), earned: big(earned), spent: big(spent), costIndex: cpi === null ? null : Number(cpi.toFixed(2)), timeIndex: spi === null ? null : Number(spi.toFixed(2)), likelyCost: cpi ? big(spent + (whole - earned) / cpi) : null, likelyOver: cpi ? big(spent + (whole - earned) / cpi - whole) : null, tasks: lines };\n" +
    "}\n" +
    "function comparePlans(first, now) {\n" +
    "  let was = new Map(first.map((one) => [one.id, one])), is = new Map(now.map((one) => [one.id, one])), end = (list) => list.map((one) => one.end).sort().at(-1), moved = now.flatMap((one) => {\n" +
    "    let old = was.get(one.id);\n" +
    "    return !old || old.start === one.start && old.end === one.end ? [] : [{ id: one.id, ...one.name ? { name: one.name } : {}, startMoved: daysBetween(old.start, one.start), endMoved: daysBetween(old.end, one.end), longerBy: daysBetween(one.start, one.end) - daysBetween(old.start, old.end) }];\n" +
    "  }).sort((a, b) => b.endMoved - a.endMoved);\n" +
    "  return { added: now.filter((one) => !was.has(one.id)).map((one) => one.id), removed: first.filter((one) => !is.has(one.id)).map((one) => one.id), moved, finishMoved: first.length && now.length ? daysBetween(end(first), end(now)) : null };\n" +
    "}\n" },
  'xroga-crm': { global: 'xrogaCrm', names: ["answerTimes","buyerGroups","cohorts","convertLead","createAccess","dueBy","findDuplicates","firedRules","forecast","learnChances","matches","mergeRecords","openMinutes","sameEmail","samePhone","scoreLead","shareWork","surveyResult"], body:
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "var weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
    "  return number;\n" +
    "}\n" +
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${zone}\\u201d is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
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
    "  let text3 = new Date(wall(at, zone)).toISOString();\n" +
    "  return { day: text3.slice(0, 10), time: text3.slice(11, 16), minutes: Number(text3.slice(11, 13)) * 60 + Number(text3.slice(14, 16)) };\n" +
    "}\n" +
    "function zonedMoment(day, minutes, zone) {\n" +
    "  let wanted = dayNumber(day) * 864e5 + minutes * 6e4, before = wanted - (wall(wanted - 864e5, zone) - (wanted - 864e5)), after = wanted - (wall(wanted + 864e5, zone) - (wanted + 864e5)), right = [before, after].filter((at) => wall(at, zone) === wanted);\n" +
    "  return right.length ? Math.min(...right) : Math.max(before, after);\n" +
    "}\n" +
    "function clockMinutes(time) {\n" +
    "  let found = /^(\\d{1,2}):(\\d{2})$/.exec(String(time).trim()), minutes = found ? Number(found[1]) * 60 + Number(found[2]) : NaN;\n" +
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`\\u201c${time}\\u201d is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain) return zonedMoment(plain[1], plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`\\u201c${value}\\u201d is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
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
    "  let digits = text(value).replace(/[\\u0660-\\u0669\\u06f0-\\u06f9\\u0966-\\u096f]/g, (digit) => String((digit.charCodeAt(0) - (digit < \"\\u06f0\" ? 1632 : digit < \"\\u0966\" ? 1776 : 2406)) % 10)).replace(/(?:ext|x)\\.?\\s*\\d+$/i, \"\").replace(/[^\\d+]/g, \"\");\n" +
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
    "    if (!at) throw new Error(`Deal ${deal.id} is in the stage \\u201c${deal.stage}\\u201d, which is not in the list.`);\n" +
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
    "    case \"ends\":\n" +
    "      return list[0].endsWith(wanted);\n" +
    "    case \"above\":\n" +
    "      return compare() > 0;\n" +
    "    case \"at least\":\n" +
    "      return compare() >= 0;\n" +
    "    case \"at most\":\n" +
    "      return compare() <= 0;\n" +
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
    "      throw new Error(`\\u201c${String(rule.test)}\\u201d is not a test.`);\n" +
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
    "}\n" +
    "\n" +
    "var text2 = (value) => value == null || value === \"\" ? void 0 : String(value).trim().toLowerCase();\n" +
    "function learnChances(finished, open) {\n" +
    "  let won = finished.filter((one) => one.won).length, lost = finished.length - won;\n" +
    "  if (won < 5 || lost < 5) throw new Error(`Chances need at least 5 won and 5 lost deals to learn from; there are ${won} and ${lost}.`);\n" +
    "  let seen = /* @__PURE__ */ new Map(), totals = /* @__PURE__ */ new Map();\n" +
    "  for (let one of finished) for (let [name, value] of Object.entries(one.facts)) {\n" +
    "    let read = text2(value);\n" +
    "    if (read === void 0) continue;\n" +
    "    let key = `${name}\\0${read}`, side = one.won ? \"won\" : \"lost\", cell = seen.get(key), total = totals.get(name);\n" +
    "    total || totals.set(name, total = { won: 0, lost: 0, kinds: 0 }), cell || (seen.set(key, cell = { won: 0, lost: 0 }), total.kinds += 1), cell[side] += 1, total[side] += 1;\n" +
    "  }\n" +
    "  let chance = (facts) => {\n" +
    "    let log = Math.log(won / lost), why = [];\n" +
    "    for (let [name, value] of Object.entries(facts)) {\n" +
    "      let read = text2(value), total = totals.get(name), cell = read === void 0 ? void 0 : seen.get(`${name}\\0${read}`);\n" +
    "      if (!total || !cell || total.kinds < 2) continue;\n" +
    "      let step = Math.log((cell.won + 0.5) / (total.won + 0.5 * total.kinds) / ((cell.lost + 0.5) / (total.lost + 0.5 * total.kinds)));\n" +
    "      log += step, why.push({ fact: name, value: String(value), weight: Number(step.toFixed(2)) });\n" +
    "    }\n" +
    "    return { percent: Math.round(100 / (1 + Math.exp(-log))), why: why.filter((one) => Math.abs(one.weight) >= 0.1).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 5) };\n" +
    "  }, right = 0, tested = 0;\n" +
    "  if (finished.length >= 30 && finished.length <= 3e3) for (let part = 0; part < 5; part += 1) {\n" +
    "    let learn = finished.filter((_, index) => index % 5 !== part), test = finished.filter((_, index) => index % 5 === part);\n" +
    "    if (learn.filter((one) => one.won).length < 5 || learn.filter((one) => !one.won).length < 5) continue;\n" +
    "    let told = learnQuick(learn, test.map((one) => one.facts));\n" +
    "    test.forEach((one, index) => {\n" +
    "      tested += 1, told[index] >= 50 === one.won && (right += 1);\n" +
    "    });\n" +
    "  }\n" +
    "  let guess = Math.max(won, lost) / finished.length * 100;\n" +
    "  return { learnedFrom: finished.length, open: open.map((one) => ({ id: one.id, ...chance(one.facts) })).sort((a, b) => b.percent - a.percent), ...tested ? { rightPercent: Math.round(right / tested * 100), alwaysSamePercent: Math.round(guess), useful: right / tested * 100 > guess + 2 } : { note: \"Too few finished deals to test how often this is right.\" } };\n" +
    "}\n" +
    "function learnQuick(learn, ask) {\n" +
    "  let won = learn.filter((one) => one.won).length, lost = learn.length - won, seen = /* @__PURE__ */ new Map(), totals = /* @__PURE__ */ new Map();\n" +
    "  for (let one of learn) for (let [name, value] of Object.entries(one.facts)) {\n" +
    "    let read = text2(value);\n" +
    "    if (read === void 0) continue;\n" +
    "    let key = `${name}\\0${read}`, total = totals.get(name) ?? [0, 0, 0], cell = seen.get(key);\n" +
    "    cell || (seen.set(key, cell = [0, 0]), total[2] += 1), cell[one.won ? 0 : 1] += 1, total[one.won ? 0 : 1] += 1, totals.set(name, total);\n" +
    "  }\n" +
    "  return ask.map((facts) => {\n" +
    "    let log = Math.log(won / lost);\n" +
    "    for (let [name, value] of Object.entries(facts)) {\n" +
    "      let read = text2(value), total = totals.get(name), cell = read === void 0 ? void 0 : seen.get(`${name}\\0${read}`);\n" +
    "      total && cell && total[2] > 1 && (log += Math.log((cell[0] + 0.5) / (total[0] + 0.5 * total[2]) / ((cell[1] + 0.5) / (total[1] + 0.5 * total[2]))));\n" +
    "    }\n" +
    "    return 100 / (1 + Math.exp(-log));\n" +
    "  });\n" +
    "}\n" +
    "function surveyResult(answers, kind = \"csat\", asked) {\n" +
    "  let top = kind === \"nps\" ? 10 : kind === \"ces\" ? 7 : 5, least = kind === \"nps\" ? 0 : 1, good = kind === \"nps\" ? 9 : kind === \"ces\" ? 5 : 4, read = (list) => {\n" +
    "    let valid = list.filter((one) => Number.isInteger(one.score) && one.score >= least && one.score <= top), count = valid.length, happy = valid.filter((one) => one.score >= good).length, unhappy = kind === \"nps\" ? valid.filter((one) => one.score <= 6).length : 0;\n" +
    "    if (!count) return { answers: 0, score: null, notCounted: list.length };\n" +
    "    let p = happy / count, q = unhappy / count, margin = 1.96 * Math.sqrt((kind === \"nps\" ? p + q - (p - q) ** 2 : p * (1 - p)) / count) * 100;\n" +
    "    return { answers: count, score: Math.round((p - q) * 100), average: Number((valid.reduce((sum, one) => sum + one.score, 0) / count).toFixed(2)), giveOrTake: Math.round(margin), ...count < 30 ? { careful: \"Fewer than 30 answers: treat this as a hint.\" } : {}, ...list.length > count ? { notCounted: list.length - count } : {} };\n" +
    "  }, groups = [...new Set(answers.map((one) => one.group).filter((one) => !!one))];\n" +
    "  return { kind, ...read(answers), ...asked ? { answeredPercent: Math.round(answers.length / asked * 100) } : {}, ...groups.length > 1 ? { groups: groups.map((group) => ({ group, ...read(answers.filter((one) => one.group === group)) })).sort((a, b) => (b.score ?? -101) - (a.score ?? -101)) } : {}, spread: Array.from({ length: top - least + 1 }, (_, index) => ({ score: least + index, count: answers.filter((one) => one.score === least + index).length })) };\n" +
    "}\n" +
    "function cohorts(events, most = 12) {\n" +
    "  let first = /* @__PURE__ */ new Map(), months = /* @__PURE__ */ new Map(), at = (day) => (dayNumber(day), Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1);\n" +
    "  for (let one of events) {\n" +
    "    let month = at(one.day);\n" +
    "    first.set(one.id, Math.min(first.get(one.id) ?? 1 / 0, month));\n" +
    "    let seen = months.get(one.id);\n" +
    "    seen || months.set(one.id, seen = /* @__PURE__ */ new Set()), seen.add(month);\n" +
    "  }\n" +
    "  let last = Math.max(...events.map((one) => at(one.day)));\n" +
    "  return [...new Set(first.values())].sort((a, b) => a - b).map((start) => {\n" +
    "    let people = [...first].filter(([, month]) => month === start).map(([id]) => id);\n" +
    "    return { month: `${Math.floor(start / 12)}-${String(start % 12 + 1).padStart(2, \"0\")}`, people: people.length, back: Array.from({ length: Math.min(last - start, most) }, (_, index) => Math.round(people.filter((id) => months.get(id).has(start + index + 1)).length / people.length * 100)) };\n" +
    "  });\n" +
    "}\n" +
    "function buyerGroups(orders, today) {\n" +
    "  let all = /* @__PURE__ */ new Map();\n" +
    "  for (let one of orders) {\n" +
    "    let found = all.get(one.buyer) ?? { last: -1 / 0, times: 0, amount: 0 };\n" +
    "    found.last = Math.max(found.last, dayNumber(one.day)), found.times += 1, found.amount += one.amount, all.set(one.buyer, found);\n" +
    "  }\n" +
    "  let list = [...all].map(([buyer, one]) => ({ buyer, daysAgo: dayNumber(today) - one.last, times: one.times, amount: Number(one.amount.toFixed(2)) })), rank = (values, value, up) => {\n" +
    "    let below = values.filter((one) => up ? one < value : one > value).length, equal = values.filter((one) => one === value).length;\n" +
    "    return Math.min(5, Math.floor((below + (equal - 1) / 2) / values.length * 5) + 1);\n" +
    "  }, recent = list.map((one) => one.daysAgo), often = list.map((one) => one.times), much = list.map((one) => one.amount);\n" +
    "  return list.map((one) => {\n" +
    "    let r = rank(recent, one.daysAgo, !1), f = rank(often, one.times, !0), m = rank(much, one.amount, !0);\n" +
    "    return { ...one, group: r >= 4 && f >= 4 ? \"best\" : r >= 4 && one.times === 1 ? \"new\" : r <= 2 && (f >= 4 || m >= 4) ? \"win back\" : r <= 2 ? \"asleep\" : f >= 4 || m >= 4 ? \"loyal\" : \"usual\" };\n" +
    "  }).sort((a, b) => b.amount - a.amount);\n" +
    "}\n" },
  'xroga-team': { global: 'xrogaTeam', names: ["billTime","coverage","leaveBalance","leaveDays","payslip","rota","workedHours"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day) => ((dayNumber(day) + 4) % 7 + 7) % 7;\n" +
    "function addMonths(day, months, keep = Number(day.slice(8, 10))) {\n" +
    "  let [year, month] = dayText(dayNumber(day)).split(\"-\").map(Number), first = new Date(Date.UTC(year, month - 1 + months, 1)), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();\n" +
    "  return `${String(first.getUTCFullYear()).padStart(4, \"0\")}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;\n" +
    "}\n" +
    "var NAMES = [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"];\n" +
    "function weekdayNumber(name) {\n" +
    "  let number = typeof name == \"number\" ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());\n" +
    "  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`\\u201c${name}\\u201d is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);\n" +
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
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${zone}\\u201d is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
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
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`\\u201c${time}\\u201d is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain) return zonedMoment(plain[1], plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`\\u201c${value}\\u201d is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
    "  return at;\n" +
    "}\n" +
    "\n" +
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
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
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
    "  let minor = roundWhole(value * 10 ** currencyDigits(currency));\n" +
    "  if (!Number.isSafeInteger(minor)) throw new Error(`${amount} is too large to count exactly.`);\n" +
    "  return minor;\n" +
    "}\n" +
    "var fromMinor = (minor, currency) => Number((minor / 10 ** currencyDigits(currency)).toFixed(currencyDigits(currency)));\n" +
    "\n" +
    "var near = (value, places = 2) => Number(value.toFixed(places)) || 0;\n" +
    "function leaveBalance(plan, person, taken, today) {\n" +
    "  let every = plan.every ?? \"month\", start = plan.yearStarts ?? \"01-01\", share = person.share ?? 1, steps = [];\n" +
    "  if (!/^\\d{2}-\\d{2}$/.test(start)) throw new Error(\"Write the start of the leave year as 04-01.\");\n" +
    "  if (!(share > 0 && share <= 1)) throw new Error(\"The share of full time is more than 0 and at most 1.\");\n" +
    "  let last = person.until && dayNumber(person.until) < dayNumber(today) ? person.until : today, rate = (day) => {\n" +
    "    let found = plan.perYear;\n" +
    "    for (let one of [...plan.later ?? []].sort((a, b) => a.afterYears - b.afterYears)) dayNumber(addMonths(person.from, one.afterYears * 12)) <= dayNumber(day) && (found = one.perYear);\n" +
    "    return found;\n" +
    "  }, events = [], own = 0, carried = 0, lost = 0, earned = 0, used = 0, note = (day, change, why) => {\n" +
    "    Math.abs(change) > 1e-9 && steps.push({ day, change: near(change, 3), why });\n" +
    "  }, yearStart = (year) => addDays(`${year}-${start.slice(0, 2)}-01`, Number(start.slice(3)) - 1), firstYear = Number(person.from.slice(0, 4)) - 1, lastYear = Number(last.slice(0, 4)) + 1, earn = (day, days) => {\n" +
    "    let add = plan.most === void 0 ? days : Math.max(Math.min(days, plan.most - own - carried), 0);\n" +
    "    own += add, earned += add, note(day, add, add < days ? \"earned, up to the most allowed\" : \"earned\");\n" +
    "  };\n" +
    "  for (let year = firstYear; year <= lastYear; year += 1) {\n" +
    "    let begin = yearStart(year), next = yearStart(year + 1), length = daysBetween(begin, next);\n" +
    "    if (dayNumber(begin) > dayNumber(person.from) && events.push({ day: begin, order: 0, do: () => {\n" +
    "      let keep = plan.carry === void 0 ? own + carried : Math.min(own + carried, plan.carry), gone = own + carried - keep;\n" +
    "      gone > 0 && (lost += gone, note(begin, -gone, \"lost at the turn of the leave year\")), carried = Math.max(keep, 0), own = Math.min(keep, 0);\n" +
    "    } }), plan.carryMonths && plan.carry) {\n" +
    "      let end = addMonths(begin, plan.carryMonths);\n" +
    "      events.push({ day: end, order: 1, do: () => {\n" +
    "        carried > 0 && (lost += carried, note(end, -carried, \"carried days ran out\"), carried = 0);\n" +
    "      } });\n" +
    "    }\n" +
    "    let cuts = [begin];\n" +
    "    if (every === \"month\") for (let month = 1; month < 12; month += 1) cuts.push(addMonths(begin, month));\n" +
    "    else if (every === \"day\") for (let at = 1; at < length; at += 1) cuts.push(addDays(begin, at));\n" +
    "    cuts.push(next);\n" +
    "    for (let at = 0; at + 1 < cuts.length; at += 1) {\n" +
    "      let from = cuts[at], to = cuts[at + 1], a = Math.max(dayNumber(from), dayNumber(person.from)), b = Math.min(dayNumber(to), person.until ? dayNumber(person.until) + 1 : 1 / 0);\n" +
    "      if (b <= a) continue;\n" +
    "      let early = plan.when === \"start\", days = (every === \"month\" ? 1 / 12 : every === \"day\" ? 1 / length : 1) * (b - a) / daysBetween(from, to) * share, day = early ? dayText(a) : dayText((b === dayNumber(to), b - 1));\n" +
    "      events.push({ day, order: early ? 2 : 4, do: () => earn(day, days * rate(day)) });\n" +
    "    }\n" +
    "  }\n" +
    "  for (let one of taken) {\n" +
    "    if (!(one.days > 0)) throw new Error(`${one.day}: the days taken must be more than nothing.`);\n" +
    "    events.push({ day: one.day, order: 3, do: () => {\n" +
    "      let first = Math.min(Math.max(carried, 0), one.days);\n" +
    "      carried -= first, own -= one.days - first, used += one.days, note(one.day, -one.days, \"taken\");\n" +
    "    } });\n" +
    "  }\n" +
    "  for (let event of events.filter((one) => dayNumber(one.day) <= dayNumber(last)).sort((a, b) => dayNumber(a.day) - dayNumber(b.day) || a.order - b.order)) event.do();\n" +
    "  let planned = taken.filter((one) => dayNumber(one.day) > dayNumber(last)).reduce((sum, one) => sum + one.days, 0);\n" +
    "  return { left: near(own + carried), carried: near(Math.max(carried, 0)), earned: near(earned), taken: near(used), lost: near(lost), planned: near(planned), ...own + carried < -1e-9 ? { problem: \"More was taken than was earned by then.\" } : {}, steps };\n" +
    "}\n" +
    "function leaveDays(from, to, week = {}, half) {\n" +
    "  if (daysBetween(from, to) < 0) throw new Error(\"The leave ends before it starts.\");\n" +
    "  let open = workCalendar(week), count = open.count(from, to);\n" +
    "  return Math.max(count - (half && half !== \"last\" && open.isWorkday(from) ? 0.5 : 0) - (half && half !== \"first\" && open.isWorkday(to) && (from !== to || half === \"last\") ? 0.5 : 0), 0);\n" +
    "}\n" +
    "function coverage(team, away, ask, least, week = {}) {\n" +
    "  let open = workCalendar(week), short = [];\n" +
    "  for (let at = dayNumber(ask.from); at <= dayNumber(ask.to); at += 1) {\n" +
    "    let day = dayText(at);\n" +
    "    if (!open.isWorkday(day)) continue;\n" +
    "    let there = team.filter((one) => one !== ask.person && !away.some((off) => off.person === one && dayNumber(off.from) <= at && dayNumber(off.to) >= at)).length;\n" +
    "    there < least && short.push({ day, there });\n" +
    "  }\n" +
    "  return { ok: !short.length, short };\n" +
    "}\n" +
    "function workedHours(times, rules = {}) {\n" +
    "  let zone = rules.zone ?? \"UTC\", problems = [], night = rules.night?.map((time) => {\n" +
    "    let [hour, minute] = time.split(\":\").map(Number);\n" +
    "    return hour * 60 + minute;\n" +
    "  });\n" +
    "  return { people: [...new Set(times.map((one) => one.person))].map((person) => {\n" +
    "    let mine = times.filter((one) => one.person === person).map((one) => ({ ...one, start: moment(one.in, zone), end: one.out ? moment(one.out, zone) : void 0 })).sort((a, b) => a.start - b.start), days = /* @__PURE__ */ new Map(), before;\n" +
    "    for (let one of mine) {\n" +
    "      let { day } = inZone(one.start, zone);\n" +
    "      if (one.end === void 0) {\n" +
    "        problems.push(`${person}, ${day}: there is no end.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (one.end <= one.start || one.end - one.start > 24 * 36e5) {\n" +
    "        problems.push(`${person}, ${day}: it ends before it starts, or lasts more than a day.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (before !== void 0 && one.start < before) {\n" +
    "        problems.push(`${person}, ${day}: two times overlap, and the second was left out.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      before !== void 0 && rules.leastRest && one.start - before < rules.leastRest * 36e5 && inZone(before, zone).day !== day && problems.push(`${person}, ${day}: only ${near((one.start - before) / 36e5, 1)} hours of rest.`), before = one.end;\n" +
    "      let whole = (one.end - one.start) / 6e4, rest = one.breakMinutes ?? [...rules.autoBreak ?? []].sort((a, b) => b.after - a.after).find((step2) => whole > step2.after * 60)?.minutes ?? 0, dark = 0;\n" +
    "      if (night) for (let at = one.start; at < one.end; at += 6e4 * 5) {\n" +
    "        let now = inZone(at, zone).minutes;\n" +
    "        (night[0] > night[1] ? now >= night[0] || now < night[1] : now >= night[0] && now < night[1]) && (dark += Math.min(5, (one.end - at) / 6e4));\n" +
    "      }\n" +
    "      let minutes = Math.max(whole - rest, 0), step = rules.roundTo ?? 0, kept = step ? Math.round(minutes / step) * step : minutes, sum = days.get(day) ?? { minutes: 0, night: 0 };\n" +
    "      days.set(day, { minutes: sum.minutes + kept, night: sum.night + Math.min(dark, kept) });\n" +
    "    }\n" +
    "    let weeks = /* @__PURE__ */ new Map(), first = rules.weekStarts ?? 1, over = 0;\n" +
    "    for (let [day, one] of days) {\n" +
    "      let extra = rules.day === void 0 ? 0 : Math.max(one.minutes - rules.day * 60, 0), week = addDays(day, -((weekday(day) - first + 7) % 7)), sum = weeks.get(week) ?? { minutes: 0, over: 0 };\n" +
    "      weeks.set(week, { minutes: sum.minutes + one.minutes, over: sum.over + extra });\n" +
    "    }\n" +
    "    for (let week of weeks.values()) over += week.over + (rules.week === void 0 ? 0 : Math.max(week.minutes - week.over - rules.week * 60, 0));\n" +
    "    let total = [...days.values()].reduce((sum, one) => sum + one.minutes, 0);\n" +
    "    return { person, hours: near(total / 60), normal: near((total - over) / 60), overtime: near(over / 60), ...night ? { night: near([...days.values()].reduce((sum, one) => sum + one.night, 0) / 60) } : {}, days: [...days].map(([day, one]) => ({ day, hours: near(one.minutes / 60) })) };\n" +
    "  }), problems };\n" +
    "}\n" +
    "function billTime(entries, rates, options = {}) {\n" +
    "  let without = /* @__PURE__ */ new Set(), lines = entries.map((entry) => {\n" +
    "    let fits = rates.filter((rate2) => (!rate2.person || rate2.person === entry.person) && (!rate2.project || rate2.project === entry.project) && (!rate2.from || dayNumber(rate2.from) <= dayNumber(entry.day))), exact = (rate2) => (rate2.person ? 2 : 0) + (rate2.project ? 1 : 0), rate = fits.sort((a, b) => exact(b) - exact(a) || (b.from ?? \"\").localeCompare(a.from ?? \"\"))[0], step = options.roundUpTo ? options.roundUpTo / 60 : 0, hours = step ? Math.ceil(Number((entry.hours / step).toFixed(6))) * step : entry.hours;\n" +
    "    if (!(entry.hours >= 0) || entry.hours > 24) throw new Error(`${entry.person}, ${entry.day}: ${entry.hours} hours cannot be right.`);\n" +
    "    return !rate && entry.billable !== !1 && without.add(entry.person), { ...entry, hours: near(hours, 4), rate: rate?.perHour ?? 0, amount: entry.billable === !1 ? 0 : fromMinor(roundWhole(hours * toMinor(rate?.perHour ?? 0, options.currency)), options.currency) };\n" +
    "  }), by = (key) => [...new Set(lines.map((line) => line[key] ?? \"(none)\"))].map((name) => {\n" +
    "    let mine = lines.filter((line) => (line[key] ?? \"(none)\") === name);\n" +
    "    return { [key]: name, hours: near(mine.reduce((sum, line) => sum + line.hours, 0)), amount: fromMinor(mine.reduce((sum, line) => sum + toMinor(line.amount, options.currency), 0), options.currency) };\n" +
    "  });\n" +
    "  return { lines, people: by(\"person\"), projects: by(\"project\"), total: fromMinor(lines.reduce((sum, line) => sum + toMinor(line.amount, options.currency), 0), options.currency), withoutRate: [...without] };\n" +
    "}\n" +
    "function rota(shifts, people, rules = {}) {\n" +
    "  let minutes = (time) => {\n" +
    "    let [hour, minute] = time.split(\":\").map(Number);\n" +
    "    return hour * 60 + (minute || 0);\n" +
    "  }, span = (shift) => {\n" +
    "    let from = dayNumber(shift.day) * 1440 + minutes(shift.start), to = dayNumber(shift.day) * 1440 + minutes(shift.end);\n" +
    "    return [from, to <= from ? to + 1440 : to];\n" +
    "  }, rest = (rules.rest ?? 11) * 60, row = rules.mostInRow ?? 6, has = new Map(people.map((one) => [one.id, []])), names = new Map(shifts.map((one) => [one.id, []])), weekOf = (day) => addDays(day, -((weekday(day) + 6) % 7)), hours = (list) => list.reduce((sum, one) => {\n" +
    "    let [from, to] = span(one);\n" +
    "    return sum + (to - from) / 60;\n" +
    "  }, 0), may = (one, shift) => {\n" +
    "    let mine = has.get(one.id), [from, to] = span(shift), day = dayNumber(shift.day);\n" +
    "    if (shift.skill && !one.skills?.includes(shift.skill) || one.away?.some((off) => dayNumber(off.from) <= day && dayNumber(off.to) >= day) || one.not?.some((off) => [\"sun\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"][weekday(shift.day)] === String(off).slice(0, 3).toLowerCase() || off === weekday(shift.day)) || mine.some((other) => {\n" +
    "      let [a, b] = span(other);\n" +
    "      return from < b && a < to ? !0 : from < b + rest && a < to + rest && !(other.day === shift.day && Math.max(b, to) - Math.min(a, from) <= 1440 - rest);\n" +
    "    }) || one.mostHours !== void 0 && hours(mine.filter((other) => weekOf(other.day) === weekOf(shift.day))) + (to - from) / 60 > one.mostHours) return !1;\n" +
    "    let days = new Set(mine.map((other) => dayNumber(other.day))), run = 1;\n" +
    "    for (let at = day - 1; days.has(at); at -= 1) run += 1;\n" +
    "    for (let at = day + 1; days.has(at); at += 1) run += 1;\n" +
    "    return run <= row;\n" +
    "  }, able = new Map(shifts.map((shift) => [shift.id, people.filter((one) => may(one, shift)).length - (shift.needs ?? 1)]));\n" +
    "  for (let shift of [...shifts].sort((a, b) => able.get(a.id) - able.get(b.id) || span(a)[0] - span(b)[0])) for (let need = shift.needs ?? 1; need > 0; need -= 1) {\n" +
    "    let free = people.filter((one) => !names.get(shift.id).includes(one.id) && may(one, shift)).sort((a, b) => hours(has.get(a.id)) - hours(has.get(b.id)) || (a.skills?.length ?? 0) - (b.skills?.length ?? 0) || a.id.localeCompare(b.id))[0];\n" +
    "    if (!free) break;\n" +
    "    has.get(free.id).push(shift), names.get(shift.id).push(free.id);\n" +
    "  }\n" +
    "  return { shifts: shifts.map((shift) => ({ id: shift.id, day: shift.day, people: names.get(shift.id), missing: (shift.needs ?? 1) - names.get(shift.id).length })), people: people.map((one) => ({ id: one.id, hours: near(hours(has.get(one.id))), shifts: has.get(one.id).length })), open: shifts.reduce((sum, shift) => sum + (shift.needs ?? 1) - names.get(shift.id).length, 0) };\n" +
    "}\n" +
    "function payslip(pay, rules) {\n" +
    "  let currency = pay.currency, small = (amount) => toMinor(amount, currency), big = (amount) => fromMinor(amount, currency), periods = pay.periods ?? 12, extras = pay.extras ?? [];\n" +
    "  if (!(periods > 0) || pay.base < 0) throw new Error(\"Pay and the number of pay days in a year must be more than nothing.\");\n" +
    "  let gross = small(pay.base) + extras.reduce((sum, one) => sum + small(one.amount), 0), counted = gross - extras.filter((one) => one.taxFree).reduce((sum, one) => sum + small(one.amount), 0), taxable = counted, lines = rules.map((rule) => {\n" +
    "    if ([rule.percent, rule.amount, rule.steps].filter((one) => one !== void 0).length !== 1) throw new Error(`${rule.name}: give a percentage, an amount, or steps.`);\n" +
    "    let times = rule.yearly ? periods : 1, whole = (rule.of === \"taxable\" ? taxable : counted) * times, capped = Math.max(Math.min(whole, rule.most === void 0 ? 1 / 0 : small(rule.most)) - small(rule.free ?? 0), 0), steps = [...rule.steps ?? []].sort((a, b) => a.from - b.from), amount = rule.amount !== void 0 ? small(rule.amount) : roundWhole((rule.percent !== void 0 ? capped * rule.percent / 100 : steps.reduce((sum, step, index) => sum + Math.max(Math.min(capped, index + 1 < steps.length ? small(steps[index + 1].from) : 1 / 0) - small(step.from), 0) * step.percent / 100, 0)) / times);\n" +
    "    return rule.beforeTax && !rule.employer && (taxable = Math.max(taxable - amount, 0)), { name: rule.name, on: big(roundWhole(capped / times)), amount, employer: !!rule.employer };\n" +
    "  }), taken = lines.filter((one) => !one.employer).reduce((sum, one) => sum + one.amount, 0), top = lines.filter((one) => one.employer).reduce((sum, one) => sum + one.amount, 0);\n" +
    "  return { gross: big(gross), lines: lines.map((one) => ({ ...one, amount: big(one.amount) })), taken: big(taken), net: big(gross - taken), employerCost: big(gross + top), ...taken > gross ? { problem: \"More is taken than was earned.\" } : {}, note: \"Counted by the rules given, which are not checked against any law.\" };\n" +
    "}\n" },
  'xroga-formula': { global: 'xrogaFormula', names: ["FormulaProblem","calculate","calculateFields","fillText","formulaFields","formulaFunctions","matchColumns"], body:
    "var two = (value) => String(value).padStart(2, \"0\");\n" +
    "function dayNumber(day2) {\n" +
    "  if (day2 == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day2)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day2)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day2, days) => dayText(dayNumber(day2) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from), weekday = (day2) => ((dayNumber(day2) + 4) % 7 + 7) % 7;\n" +
    "function addMonths(day2, months, keep = Number(day2.slice(8, 10))) {\n" +
    "  let [year, month] = dayText(dayNumber(day2)).split(\"-\").map(Number), first = new Date(Date.UTC(year, month - 1 + months, 1)), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();\n" +
    "  return `${String(first.getUTCFullYear()).padStart(4, \"0\")}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;\n" +
    "}\n" +
    "\n" +
    "var FormulaProblem = class extends Error {\n" +
    "  constructor(message, at = 0) {\n" +
    "    super(message);\n" +
    "    this.at = at;\n" +
    "    this.name = \"FormulaProblem\";\n" +
    "  }\n" +
    "  at;\n" +
    "}, clean = (value) => {\n" +
    "  if (!Number.isFinite(value)) throw new FormulaProblem(\"The result is not a number: something is divided by nothing.\");\n" +
    "  return Number(value.toPrecision(15)) || 0;\n" +
    "}, num = (value) => {\n" +
    "  if (value === null || value === \"\") return 0;\n" +
    "  if (typeof value == \"boolean\") return value ? 1 : 0;\n" +
    "  let read = typeof value == \"number\" ? value : typeof value == \"string\" ? Number(value.replace(/[\\s,](?=\\d{3}(?:\\D|$))/g, \"\")) : NaN;\n" +
    "  if (!Number.isFinite(read)) throw new FormulaProblem(`\\u201c${String(value)}\\u201d is not a number.`);\n" +
    "  return read;\n" +
    "}, str = (value) => value === null ? \"\" : Array.isArray(value) ? value.map((one) => str(one)).join(\", \") : String(value), truth = (value) => Array.isArray(value) ? value.length > 0 : typeof value == \"string\" ? value !== \"\" && value.toLowerCase() !== \"false\" : !!value, day = (value) => {\n" +
    "  let text = str(value).slice(0, 10);\n" +
    "  return dayNumber(text), text;\n" +
    "}, flat = (values) => values.flatMap((one) => Array.isArray(one) ? flat(one) : [one]), numbers = (values) => flat(values).filter((one) => one !== null && one !== \"\" && typeof one != \"boolean\").map(num), same = (a, b) => {\n" +
    "  if ((a === null || a === \"\") && (b === null || b === \"\")) return !0;\n" +
    "  if (a === null || b === null) return !1;\n" +
    "  if (typeof a == \"number\" || typeof b == \"number\")\n" +
    "    try {\n" +
    "      return Math.abs(num(a) - num(b)) < 1e-9;\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  return str(a).toLowerCase() === str(b).toLowerCase();\n" +
    "}, order = (a, b) => {\n" +
    "  if (typeof a == \"number\" || typeof b == \"number\") return num(a) - num(b);\n" +
    "  let x = str(a), y = str(b);\n" +
    "  return x < y ? -1 : x > y ? 1 : 0;\n" +
    "}, places = (value) => Math.max(-10, Math.min(10, Math.trunc(value === void 0 ? 0 : num(value)))), roundAt = (value, count, how) => {\n" +
    "  let power = 10 ** count;\n" +
    "  return clean(how(Number((Math.abs(value) * power).toPrecision(14))) / power * Math.sign(value));\n" +
    "}, FUNCTIONS = {\n" +
    "  sum: [1, 99, (v) => clean(numbers(v).reduce((a, b) => a + b, 0))],\n" +
    "  average: [1, 99, (v) => {\n" +
    "    let all = numbers(v);\n" +
    "    return all.length ? clean(all.reduce((a, b) => a + b, 0) / all.length) : null;\n" +
    "  }],\n" +
    "  min: [1, 99, (v) => {\n" +
    "    let all = numbers(v);\n" +
    "    return all.length ? Math.min(...all) : null;\n" +
    "  }],\n" +
    "  max: [1, 99, (v) => {\n" +
    "    let all = numbers(v);\n" +
    "    return all.length ? Math.max(...all) : null;\n" +
    "  }],\n" +
    "  count: [1, 99, (v) => flat(v).filter((one) => one !== null && one !== \"\").length],\n" +
    "  round: [1, 2, ([a, b]) => roundAt(num(a), places(b), Math.round)],\n" +
    "  roundup: [1, 2, ([a, b]) => roundAt(num(a), places(b), Math.ceil)],\n" +
    "  rounddown: [1, 2, ([a, b]) => roundAt(num(a), places(b), Math.floor)],\n" +
    "  floor: [1, 1, ([a]) => Math.floor(num(a))],\n" +
    "  ceil: [1, 1, ([a]) => Math.ceil(num(a))],\n" +
    "  abs: [1, 1, ([a]) => Math.abs(num(a))],\n" +
    "  mod: [2, 2, ([a, b]) => {\n" +
    "    let by = num(b);\n" +
    "    return clean(num(a) - by * Math.floor(num(a) / by));\n" +
    "  }],\n" +
    "  power: [2, 2, ([a, b]) => clean(num(a) ** num(b))],\n" +
    "  sqrt: [1, 1, ([a]) => clean(Math.sqrt(num(a)))],\n" +
    "  len: [1, 1, ([a]) => [...str(a)].length],\n" +
    "  upper: [1, 1, ([a]) => str(a).toUpperCase()],\n" +
    "  lower: [1, 1, ([a]) => str(a).toLowerCase()],\n" +
    "  trim: [1, 1, ([a]) => str(a).trim().replace(/\\s+/g, \" \")],\n" +
    "  concat: [1, 99, (v) => flat(v).map(str).join(\"\")],\n" +
    "  join: [2, 99, ([by, ...v]) => flat(v).map(str).filter(Boolean).join(str(by))],\n" +
    "  left: [2, 2, ([a, b]) => [...str(a)].slice(0, Math.max(num(b), 0)).join(\"\")],\n" +
    "  right: [2, 2, ([a, b]) => {\n" +
    "    let count = Math.max(num(b), 0);\n" +
    "    return count ? [...str(a)].slice(-count).join(\"\") : \"\";\n" +
    "  }],\n" +
    "  mid: [3, 3, ([a, b, c]) => [...str(a)].slice(Math.max(num(b) - 1, 0), Math.max(num(b) - 1, 0) + Math.max(num(c), 0)).join(\"\")],\n" +
    "  contains: [2, 2, ([a, b]) => Array.isArray(a) ? a.some((one) => same(one, b)) : str(a).toLowerCase().includes(str(b).toLowerCase())],\n" +
    "  starts: [2, 2, ([a, b]) => str(a).toLowerCase().startsWith(str(b).toLowerCase())],\n" +
    "  ends: [2, 2, ([a, b]) => str(a).toLowerCase().endsWith(str(b).toLowerCase())],\n" +
    "  replace: [3, 3, ([a, b, c]) => str(b) ? str(a).split(str(b)).join(str(c)) : str(a)],\n" +
    "  not: [1, 1, ([a]) => !truth(a)],\n" +
    "  isblank: [1, 1, ([a]) => a === null || a === \"\" || Array.isArray(a) && !a.length],\n" +
    "  number: [1, 1, ([a]) => num(a)],\n" +
    "  text: [1, 2, ([a, b]) => b === void 0 ? str(a) : num(a).toFixed(Math.max(places(b), 0))],\n" +
    "  today: [0, 0, (_, now) => now],\n" +
    "  year: [1, 1, ([a]) => Number(day(a).slice(0, 4))],\n" +
    "  month: [1, 1, ([a]) => Number(day(a).slice(5, 7))],\n" +
    "  day: [1, 1, ([a]) => Number(day(a).slice(8, 10))],\n" +
    "  weekday: [1, 1, ([a]) => weekday(day(a)) || 7],\n" +
    "  date: [3, 3, ([a, b, c]) => day(`${String(num(a)).padStart(4, \"0\")}-${String(num(b)).padStart(2, \"0\")}-${String(num(c)).padStart(2, \"0\")}`)],\n" +
    "  days: [2, 2, ([a, b]) => daysBetween(day(a), day(b))],\n" +
    "  months: [2, 2, ([a, b]) => {\n" +
    "    let from = day(a), to = day(b), sign = dayNumber(to) < dayNumber(from) ? -1 : 1, [x, y] = sign < 0 ? [to, from] : [from, to], count = (Number(y.slice(0, 4)) - Number(x.slice(0, 4))) * 12 + Number(y.slice(5, 7)) - Number(x.slice(5, 7));\n" +
    "    return dayNumber(addMonths(x, count)) > dayNumber(y) && (count -= 1), count * sign || 0;\n" +
    "  }],\n" +
    "  adddays: [2, 2, ([a, b]) => addDays(day(a), Math.trunc(num(b)))],\n" +
    "  addmonths: [2, 2, ([a, b]) => addMonths(day(a), Math.trunc(num(b)))]\n" +
    "}, LAZY = /* @__PURE__ */ new Set([\"if\", \"ifs\", \"and\", \"or\", \"switch\", \"iferror\", \"first\"]), formulaFunctions = [...Object.keys(FUNCTIONS), ...LAZY].map((name) => name.toUpperCase()).sort();\n" +
    "function parse(source) {\n" +
    "  if (source.length > 4e3) throw new FormulaProblem(\"The formula is too long.\");\n" +
    "  let tokens = [], pattern = /\\s+|(\\d+(?:\\.\\d+)?|\\.\\d+)|\"((?:[^\"\\\\]|\\\\.)*)\"|'((?:[^'\\\\]|\\\\.)*)'|\\{([^{}]+)\\}|\\[([^\\][]+)\\]|([\\p{L}_][\\p{L}\\p{M}\\p{N}_.]*)|(<=|>=|<>|!=|==|&&|\\|\\||[-+*/%^&=<>(),;!])/uy;\n" +
    "  for (let at2 = source.startsWith(\"=\") ? 1 : 0; at2 < source.length; at2 = pattern.lastIndex) {\n" +
    "    pattern.lastIndex = at2;\n" +
    "    let hit = pattern.exec(source);\n" +
    "    if (!hit) throw new FormulaProblem(`\\u201c${source.slice(at2, at2 + 8)}\\u201d cannot be read.`, at2);\n" +
    "    hit[1] ? tokens.push({ kind: \"number\", value: hit[1], at: at2 }) : hit[2] !== void 0 || hit[3] !== void 0 ? tokens.push({ kind: \"text\", value: (hit[2] ?? hit[3]).replace(/\\\\(.)/g, \"$1\"), at: at2 }) : hit[4] || hit[5] ? tokens.push({ kind: \"field\", value: (hit[4] ?? hit[5]).trim(), at: at2 }) : hit[6] ? tokens.push({ kind: \"name\", value: hit[6], at: at2 }) : hit[7] && tokens.push({ kind: \"sign\", value: hit[7], at: at2 });\n" +
    "  }\n" +
    "  let at = 0, deep = 0, is = (...signs) => tokens[at]?.kind === \"sign\" && signs.includes(tokens[at].value), wrong = (what) => new FormulaProblem(tokens[at] ? `${what} is expected before \\u201c${tokens[at].value}\\u201d.` : `${what} is missing at the end.`, tokens[at]?.at ?? source.length), expect = (sign) => {\n" +
    "    if (!is(sign)) throw wrong(`\\u201c${sign}\\u201d`);\n" +
    "    at += 1;\n" +
    "  }, LEVELS = [{ \"||\": \"or\" }, { \"&&\": \"and\" }, { \"=\": \"=\", \"==\": \"=\", \"<>\": \"<>\", \"!=\": \"<>\", \"<\": \"<\", \">\": \">\", \"<=\": \"<=\", \">=\": \">=\" }, { \"&\": \"concat\" }, { \"+\": \"+\", \"-\": \"-\" }, { \"*\": \"*\", \"/\": \"/\", \"%\": \"mod\" }], level = (rank) => {\n" +
    "    if (rank >= LEVELS.length) return unary();\n" +
    "    let left = level(rank + 1);\n" +
    "    for (; tokens[at]?.kind === \"sign\" && LEVELS[rank][tokens[at].value]; ) {\n" +
    "      let call = LEVELS[rank][tokens[at].value];\n" +
    "      at += 1, left = { call, of: [left, level(rank + 1)] };\n" +
    "    }\n" +
    "    return left;\n" +
    "  }, unary = () => {\n" +
    "    if (is(\"-\", \"+\", \"!\")) {\n" +
    "      let sign = tokens[at].value;\n" +
    "      at += 1;\n" +
    "      let of = unary();\n" +
    "      return sign === \"-\" ? { call: \"*\", of: [{ value: -1 }, of] } : sign === \"!\" ? { call: \"not\", of: [of] } : of;\n" +
    "    }\n" +
    "    let base = one();\n" +
    "    return is(\"^\") ? (at += 1, { call: \"power\", of: [base, unary()] }) : base;\n" +
    "  }, one = () => {\n" +
    "    if ((deep += 1) > 200) throw new FormulaProblem(\"The formula has too many parts inside each other.\");\n" +
    "    try {\n" +
    "      let token = tokens[at];\n" +
    "      if (!token) throw wrong(\"A value\");\n" +
    "      if (is(\"(\")) {\n" +
    "        at += 1;\n" +
    "        let inside = level(0);\n" +
    "        return expect(\")\"), inside;\n" +
    "      }\n" +
    "      if (token.kind === \"sign\") throw wrong(\"A value\");\n" +
    "      if (at += 1, token.kind === \"number\") return { value: Number(token.value) };\n" +
    "      if (token.kind === \"text\") return { value: token.value };\n" +
    "      if (token.kind === \"field\") return { field: token.value };\n" +
    "      if (!is(\"(\")) {\n" +
    "        let word = token.value.toLowerCase();\n" +
    "        return word === \"true\" || word === \"false\" ? { value: word === \"true\" } : word === \"blank\" || word === \"null\" ? { value: null } : { field: token.value };\n" +
    "      }\n" +
    "      at += 1;\n" +
    "      let of = [], name = token.value.toLowerCase();\n" +
    "      if (!is(\")\")) do\n" +
    "        of.push(level(0));\n" +
    "      while (is(\",\", \";\") && (at += 1));\n" +
    "      expect(\")\");\n" +
    "      let known = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : void 0;\n" +
    "      if (!known && !LAZY.has(name)) throw new FormulaProblem(`There is no function \\u201c${token.value}\\u201d.`, token.at);\n" +
    "      let least = known ? known[0] : name === \"if\" || name === \"iferror\" ? 2 : name === \"switch\" ? 3 : 1, most = known ? known[1] : name === \"if\" ? 3 : name === \"iferror\" ? 2 : 99;\n" +
    "      if (of.length < least || of.length > most) throw new FormulaProblem(`${token.value.toUpperCase()} takes ${least === most ? least : `${least} to ${most}`} values, not ${of.length}.`, token.at);\n" +
    "      return { call: name, of };\n" +
    "    } finally {\n" +
    "      deep -= 1;\n" +
    "    }\n" +
    "  }, tree = level(0);\n" +
    "  if (at < tokens.length) throw wrong(\"An operator\");\n" +
    "  return tree;\n" +
    "}\n" +
    "function formulaFields(source) {\n" +
    "  let out = /* @__PURE__ */ new Set(), see = (node) => {\n" +
    "    \"field\" in node && out.add(node.field), \"call\" in node && node.of.forEach(see), \"list\" in node && node.list.forEach(see);\n" +
    "  };\n" +
    "  return see(parse(source)), [...out];\n" +
    "}\n" +
    "function calculate(source, read, today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {\n" +
    "  let field = (name) => {\n" +
    "    let found = typeof read == \"function\" ? read(name) : Object.hasOwn(read, name) ? read[name] : (() => {\n" +
    "      let key = Object.keys(read).find((one) => one.toLowerCase() === name.toLowerCase());\n" +
    "      return key === void 0 ? void 0 : read[key];\n" +
    "    })();\n" +
    "    if (found === void 0) throw new FormulaProblem(`There is no field \\u201c${name}\\u201d.`);\n" +
    "    return found instanceof Date ? found.toISOString() : typeof found == \"object\" && found !== null && !Array.isArray(found) ? JSON.stringify(found) : found;\n" +
    "  }, steps = 0, run = (node) => {\n" +
    "    if ((steps += 1) > 2e4) throw new FormulaProblem(\"The formula takes too long.\");\n" +
    "    if (\"value\" in node) return node.value;\n" +
    "    if (\"field\" in node) return field(node.field);\n" +
    "    if (\"list\" in node) return node.list.map(run);\n" +
    "    let { call, of } = node;\n" +
    "    switch (call) {\n" +
    "      case \"if\":\n" +
    "        return truth(run(of[0])) ? run(of[1]) : of[2] ? run(of[2]) : null;\n" +
    "      case \"ifs\":\n" +
    "        for (let at = 0; at + 1 < of.length; at += 2) if (truth(run(of[at]))) return run(of[at + 1]);\n" +
    "        return of.length % 2 ? run(of.at(-1)) : null;\n" +
    "      case \"switch\": {\n" +
    "        let value = run(of[0]);\n" +
    "        for (let at = 1; at + 1 < of.length; at += 2) if (same(value, run(of[at]))) return run(of[at + 1]);\n" +
    "        return of.length % 2 ? null : run(of.at(-1));\n" +
    "      }\n" +
    "      case \"and\":\n" +
    "        return of.every((one) => truth(run(one)));\n" +
    "      case \"or\":\n" +
    "        return of.some((one) => truth(run(one)));\n" +
    "      case \"iferror\":\n" +
    "        try {\n" +
    "          return run(of[0]);\n" +
    "        } catch {\n" +
    "          return run(of[1]);\n" +
    "        }\n" +
    "      case \"first\":\n" +
    "        for (let one of of) {\n" +
    "          let value = run(one);\n" +
    "          if (value !== null && value !== \"\") return value;\n" +
    "        }\n" +
    "        return null;\n" +
    "    }\n" +
    "    let values = of.map(run), [a, b] = values;\n" +
    "    switch (call) {\n" +
    "      // A day plus a number is a day, as in a spreadsheet.\n" +
    "      case \"+\": {\n" +
    "        let date = (value) => typeof value == \"string\" && /^\\d{4}-\\d{2}-\\d{2}$/.test(value);\n" +
    "        return date(a) ? addDays(a, num(b)) : date(b) ? addDays(b, num(a)) : clean(num(a) + num(b));\n" +
    "      }\n" +
    "      case \"-\": {\n" +
    "        let date = (value) => typeof value == \"string\" && /^\\d{4}-\\d{2}-\\d{2}(?:T|$)/.test(value);\n" +
    "        return date(a) ? date(b) ? daysBetween(day(b), day(a)) : addDays(day(a), -num(b)) : clean(num(a) - num(b));\n" +
    "      }\n" +
    "      case \"*\":\n" +
    "        return clean(num(a) * num(b));\n" +
    "      case \"/\":\n" +
    "        return clean(num(a) / num(b));\n" +
    "      case \"=\":\n" +
    "        return same(a, b);\n" +
    "      case \"<>\":\n" +
    "        return !same(a, b);\n" +
    "      case \"<\":\n" +
    "        return order(a, b) < 0;\n" +
    "      case \">\":\n" +
    "        return order(a, b) > 0;\n" +
    "      case \"<=\":\n" +
    "        return order(a, b) <= 0;\n" +
    "      case \">=\":\n" +
    "        return order(a, b) >= 0;\n" +
    "    }\n" +
    "    return FUNCTIONS[call][2](values, today);\n" +
    "  };\n" +
    "  return run(parse(source));\n" +
    "}\n" +
    "function calculateFields(records, formulas, today) {\n" +
    "  let names = Object.keys(formulas), needs = new Map(names.map((name) => [name, formulaFields(formulas[name]).map((one) => names.find((other) => other.toLowerCase() === one.toLowerCase())).filter((one) => !!one)])), line = [], path = [], visit = (name) => {\n" +
    "    if (!line.includes(name)) {\n" +
    "      if (path.includes(name)) throw new FormulaProblem(`These formulas need each other: ${[...path.slice(path.indexOf(name)), name].join(\" \\u2192 \")}.`);\n" +
    "      path.push(name), needs.get(name).forEach(visit), path.pop(), line.push(name);\n" +
    "    }\n" +
    "  };\n" +
    "  names.forEach(visit);\n" +
    "  let problems = [];\n" +
    "  return { records: records.map((record, row) => {\n" +
    "    let next = { ...record };\n" +
    "    for (let name of names) next[name] = null;\n" +
    "    for (let name of line) try {\n" +
    "      next[name] = calculate(formulas[name], next, today);\n" +
    "    } catch (error) {\n" +
    "      if (!(error instanceof Error)) throw error;\n" +
    "      next[name] = null, problems.length < 100 && problems.push({ row: row + 1, field: name, why: error.message });\n" +
    "    }\n" +
    "    return next;\n" +
    "  }), problems };\n" +
    "}\n" +
    "function fillText(text, record, options = {}) {\n" +
    "  let missing = /* @__PURE__ */ new Set(), safe = (value) => options.html ? value.replace(/[&<>\"']/g, (letter) => `&#${letter.charCodeAt(0)};`) : value, find = (name) => name.split(\".\").reduce((at, key) => at && typeof at == \"object\" ? Object.hasOwn(at, key) ? at[key] : Object.entries(at).find(([one]) => one.toLowerCase().replace(/[\\s_-]/g, \"\") === key.toLowerCase().replace(/[\\s_-]/g, \"\"))?.[1] : void 0, record);\n" +
    "  return { text: text.replace(/\\{\\{\\s*([^{}|]+?)\\s*(?:\\|([^{}]*))?\\}\\}/g, (_, name, other) => {\n" +
    "    let value = Object.hasOwn(record, name) ? record[name] : find(name);\n" +
    "    return value != null && value !== \"\" ? safe(String(value)) : (other === void 0 && missing.add(name), safe(other?.trim() ?? \"\"));\n" +
    "  }), missing: [...missing] };\n" +
    "}\n" +
    "var SAME = [[\"email\", \"mail\", \"emailaddress\", \"correo\", \"courriel\", \"\\u0627\\u0644\\u0628\\u0631\\u064a\\u062f\", \"\\u0908\\u092e\\u0947\\u0932\", \"\\u0627\\u06cc\\u0645\\u06cc\\u0644\"], [\"phone\", \"telephone\", \"mobile\", \"tel\", \"phonenumber\", \"cell\", \"whatsapp\", \"telefono\", \"t\\u00e9l\\u00e9phone\", \"telefon\", \"\\u0647\\u0627\\u062a\\u0641\", \"\\u092b\\u094b\\u0928\", \"\\u0641\\u0648\\u0646\"], [\"name\", \"fullname\", \"customer\", \"contact\", \"client\", \"nombre\", \"nom\", \"\\u0627\\u0644\\u0627\\u0633\\u0645\", \"\\u0928\\u093e\\u092e\", \"\\u0646\\u0627\\u0645\"], [\"firstname\", \"givenname\", \"first\"], [\"lastname\", \"surname\", \"familyname\", \"last\"], [\"company\", \"organisation\", \"organization\", \"business\", \"account\", \"empresa\", \"soci\\u00e9t\\u00e9\", \"firma\", \"\\u0634\\u0631\\u0643\\u0629\", \"\\u0915\\u0902\\u092a\\u0928\\u0940\"], [\"amount\", \"total\", \"sum\", \"value\", \"price\", \"importe\", \"montant\", \"betrag\", \"\\u0627\\u0644\\u0645\\u0628\\u0644\\u063a\", \"\\u0930\\u093e\\u0936\\u093f\", \"\\u0631\\u0642\\u0645\"], [\"date\", \"day\", \"createdat\", \"fecha\", \"datum\", \"\\u0627\\u0644\\u062a\\u0627\\u0631\\u064a\\u062e\", \"\\u0924\\u093e\\u0930\\u0940\\u0916\", \"\\u062a\\u0627\\u0631\\u06cc\\u062e\"], [\"quantity\", \"qty\", \"units\", \"count\", \"cantidad\", \"menge\", \"\\u0627\\u0644\\u0643\\u0645\\u064a\\u0629\", \"\\u092e\\u093e\\u0924\\u094d\\u0930\\u093e\"], [\"address\", \"street\", \"direccion\", \"adresse\", \"\\u0627\\u0644\\u0639\\u0646\\u0648\\u0627\\u0646\", \"\\u092a\\u0924\\u093e\", \"\\u067e\\u062a\\u06c1\"], [\"city\", \"town\", \"ciudad\", \"ville\", \"stadt\", \"\\u0627\\u0644\\u0645\\u062f\\u064a\\u0646\\u0629\", \"\\u0936\\u0939\\u0930\", \"\\u0634\\u06c1\\u0631\"], [\"country\", \"pais\", \"pays\", \"land\", \"\\u0627\\u0644\\u062f\\u0648\\u0644\\u0629\", \"\\u0926\\u0947\\u0936\", \"\\u0645\\u0644\\u06a9\"], [\"sku\", \"code\", \"itemcode\", \"productcode\", \"barcode\", \"ref\"], [\"note\", \"notes\", \"comment\", \"description\", \"remarks\"]];\n" +
    "function matchColumns(columns, fields, rows = []) {\n" +
    "  let flatName = (text) => text.toLowerCase().normalize(\"NFKD\").replace(/\\p{Mn}/gu, \"\").replace(/[^\\p{L}\\p{N}]/gu, \"\"), group = (name) => SAME.findIndex((list) => list.some((one) => flatName(one) === name)), looks = (column, field) => {\n" +
    "    let all = rows.slice(0, 200).map((row) => String(row[column] ?? \"\").trim()).filter(Boolean);\n" +
    "    if (!all.length || !field.type || field.type === \"text\") return 0;\n" +
    "    let test = { number: (v) => /^[^\\d-]{0,3}-?[\\d.,\\s]+[^\\d]{0,3}$/.test(v), date: (v) => /^\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{1,4}/.test(v), email: (v) => /^[^\\s@]+@[^\\s@]+\\.\\w+$/.test(v), phone: (v) => /^[+()\\d\\s.-]{7,20}$/.test(v), choice: (v) => (field.choices ?? []).some((one) => flatName(one) === flatName(v)) }, share = all.filter(test[field.type]).length / all.length;\n" +
    "    return share > 0.8 ? 0.35 : share < 0.3 ? -0.6 : 0;\n" +
    "  }, pairs = columns.flatMap((column) => fields.map((field) => {\n" +
    "    let a = flatName(column), names = [flatName(field.id), flatName(field.label ?? field.id)], words = (text) => new Set(text.toLowerCase().split(/[^\\p{L}\\p{N}]+|(?<=\\p{Ll})(?=\\p{Lu})/u).filter(Boolean)), shared = [...words(column)].filter((word) => words(field.label ?? field.id).has(word)).length, byName = names.includes(a) ? 1 : group(a) >= 0 && names.some((name) => group(name) === group(a)) ? 0.8 : shared ? 0.5 : a.length > 3 && names.some((name) => name.length > 3 && (name.includes(a) || a.includes(name))) ? 0.45 : 0, seen = looks(column, field);\n" +
    "    return { column, field: field.id, points: byName ? byName + seen : seen > 0 && field.type !== \"number\" && field.type !== \"date\" ? 0.3 : 0 };\n" +
    "  })).filter((one) => one.points >= 0.3).sort((a, b) => b.points - a.points), map = {}, unsure = [], used = /* @__PURE__ */ new Set();\n" +
    "  for (let one of pairs) !map[one.column] && !used.has(one.field) && (map[one.column] = one.field, used.add(one.field), one.points < 0.75 && unsure.push(one.column));\n" +
    "  return { map, unsure, notUsed: columns.filter((one) => !map[one]), missing: fields.filter((field) => field.must && !used.has(field.id)).map((field) => field.id) };\n" +
    "}\n" },
  'xroga-orders': { global: 'xrogaOrders', names: ["checkBasket","createCard","createOrder","createTill","deliveryWays","giveChange","joinBaskets","pointsFor","preorders","priceCart","priceFor","receiptText","refundFor","sendFrom","splitBySeller","variants"], body:
    "var digits = /* @__PURE__ */ new Map();\n" +
    "function currencyDigits(currency = \"USD\") {\n" +
    "  let code = currency.toUpperCase(), found = digits.get(code);\n" +
    "  if (found === void 0) {\n" +
    "    try {\n" +
    "      found = new Intl.NumberFormat(\"en\", { style: \"currency\", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${currency}\\u201d is not a currency code. Use one such as USD, EUR or PKR.`);\n" +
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
    "  if (amount == null) throw new Error(\"An amount is missing.\");\n" +
    "  let text = typeof amount == \"number\" ? amount : String(amount).trim().replace(/[\\s,_]/g, \"\"), value = Number(text);\n" +
    "  if (text === \"\" || !Number.isFinite(value)) throw new Error(`\\u201c${amount}\\u201d is not an amount.`);\n" +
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
    "  for (let line of lines) if (!(line.quantity > 0) || !Number.isInteger(line.quantity) || !(line.price >= 0)) throw new Error(`\\u201c${line.id}\\u201d needs a whole quantity above zero and a price of zero or more.`);\n" +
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
    "      if (!(value >= 0) || offer.kind === \"percent\" && value > 100) throw new Error(`The value of offer \\u201c${offer.id}\\u201d is not right.`);\n" +
    "      let on = lines.map((line, index) => fits(offer, line) ? index : -1).filter((index) => index >= 0 && left[index] > 0);\n" +
    "      if (offer.kind === \"buy-get\") {\n" +
    "        let buy = Math.trunc(offer.buy ?? 1), get = Math.trunc(offer.get ?? 1);\n" +
    "        if (buy < 1 || get < 1) throw new Error(`Offer \\u201c${offer.id}\\u201d needs whole numbers to buy and to get.`);\n" +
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
    "      if (!one) throw new Error(`\\u201c${line}\\u201d is not in this order.`);\n" +
    "      let most = event.kind === \"sent\" ? one.quantity - units(\"sent\", line) : event.kind === \"delivered\" ? units(\"sent\", line) - units(\"delivered\", line) : units(\"sent\", line) - units(\"returned\", line);\n" +
    "      if (!Number.isInteger(count) || count < 1 || count > most) throw new Error(`At most ${most} of \\u201c${line}\\u201d can be ${event.kind} now.`);\n" +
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
    "}\n" +
    "var sameChoice = (line) => JSON.stringify([line.product, line.choice ?? null]);\n" +
    "function joinBaskets(saved, guest, how = \"newest\", most = 999) {\n" +
    "  let out = /* @__PURE__ */ new Map();\n" +
    "  for (let line of saved) {\n" +
    "    let key = sameChoice(line), held = out.get(key);\n" +
    "    out.set(key, held ? { ...held, quantity: held.quantity + line.quantity } : { ...line });\n" +
    "  }\n" +
    "  let now = /* @__PURE__ */ new Map();\n" +
    "  for (let line of guest) {\n" +
    "    let key = sameChoice(line), held = now.get(key);\n" +
    "    now.set(key, held ? { ...held, quantity: held.quantity + line.quantity } : { ...line });\n" +
    "  }\n" +
    "  for (let [key, line] of now) {\n" +
    "    let held = out.get(key);\n" +
    "    out.set(key, held ? { ...held, ...line, quantity: how === \"sum\" ? held.quantity + line.quantity : how === \"larger\" ? Math.max(held.quantity, line.quantity) : line.quantity } : line);\n" +
    "  }\n" +
    "  return [...out.values()].map((line) => ({ ...line, quantity: Math.min(line.quantity, most) })).filter((line) => line.quantity > 0);\n" +
    "}\n" +
    "function checkBasket(lines, now) {\n" +
    "  let changes = [], used = /* @__PURE__ */ new Map();\n" +
    "  return { lines: lines.flatMap((line) => {\n" +
    "    let at = Object.hasOwn(now, line.product) ? now[line.product] : void 0;\n" +
    "    if (!at || at.gone)\n" +
    "      return changes.push({ product: line.product, is: \"gone\" }), [];\n" +
    "    let room = Math.min(at.left ?? 1 / 0, at.most ?? 1 / 0) - (used.get(line.product) ?? 0), quantity = Math.min(line.quantity, Math.max(room, 0));\n" +
    "    return used.set(line.product, (used.get(line.product) ?? 0) + quantity), quantity < line.quantity && changes.push(quantity ? { product: line.product, is: \"fewer\", before: line.quantity, now: quantity } : { product: line.product, is: \"sold out\" }), quantity && line.price !== void 0 && line.price !== at.price && changes.push({ product: line.product, is: at.price > line.price ? \"dearer\" : \"cheaper\", before: line.price, now: at.price }), quantity ? [{ ...line, quantity, price: at.price }] : [];\n" +
    "  }), changes, mustAsk: changes.some((one) => one.is !== \"cheaper\") };\n" +
    "}\n" +
    "function splitBySeller(order, fees) {\n" +
    "  let currency = order.currency ?? \"USD\", sellers = [...new Set(order.lines.map((line) => line.seller))], goods = sellers.map((seller) => order.lines.filter((line) => line.seller === seller).reduce((sum, line) => sum + toMinor(line.total, currency), 0)), all = goods.reduce((a, b) => a + b, 0), discount = toMinor(order.discount ?? 0, currency);\n" +
    "  if (discount < 0 || discount > all) throw new Error(\"The discount cannot be larger than the goods.\");\n" +
    "  let stray = Object.keys(order.delivery ?? {}).find((one) => !sellers.includes(one));\n" +
    "  if (stray) throw new Error(`\\u201c${stray}\\u201d sells nothing in this order.`);\n" +
    "  let off = shareOut(discount, goods), orders = sellers.map((seller, index) => {\n" +
    "    let delivery = toMinor(order.delivery?.[seller] ?? 0, currency), sold = goods[index] - off[index], own = fees.sellers?.[seller], base = (order.discountBy === \"market\" ? goods[index] : sold) + (fees.onDelivery ? delivery : 0), earns = (order.discountBy === \"market\" ? goods[index] : sold) + delivery, fee = Math.min(roundWhole(base * (own?.percent ?? fees.percent) / 100) + toMinor(own?.fixed ?? fees.fixed ?? 0, currency), earns);\n" +
    "    return { seller, lines: order.lines.filter((line) => line.seller === seller).map((line) => line.id), goods: fromMinor(goods[index], currency), discount: fromMinor(off[index], currency), delivery: fromMinor(delivery, currency), buyerPays: fromMinor(sold + delivery, currency), fee: fromMinor(fee, currency), sellerGets: fromMinor(earns - fee, currency), minor: { pays: sold + delivery, gets: earns - fee } };\n" +
    "  }), paid = orders.reduce((sum, one) => sum + one.minor.pays, 0), gets = orders.reduce((sum, one) => sum + one.minor.gets, 0);\n" +
    "  return { orders: orders.map(({ minor: _, ...one }) => one), paid: fromMinor(paid, currency), marketKeeps: fromMinor(paid - gets, currency) };\n" +
    "}\n" +
    "\n" +
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "\n" +
    "function priceFor(ask, rules, lists = \"lowest\") {\n" +
    "  let currency = ask.currency ?? \"USD\", day = dayNumber(ask.today), quantity = ask.quantity ?? 1, full = toMinor(ask.price, currency), fits2 = (rule) => (!rule.product || rule.product === ask.product) && (!rule.category || rule.category === ask.category) && (!rule.groups?.length || ask.group !== void 0 && rule.groups.includes(ask.group)) && (!rule.countries?.length || ask.country !== void 0 && rule.countries.includes(ask.country)) && (!rule.currency || rule.currency.toUpperCase() === currency.toUpperCase()) && (!rule.from || dayNumber(rule.from) <= day) && (!rule.until || dayNumber(rule.until) >= day), worth = (rule) => {\n" +
    "    if ([rule.price, rule.percentOff, rule.percentOnCost].filter((one) => one !== void 0).length !== 1) throw new Error(`${rule.id}: give a price, a percentage off, or a percentage on the cost.`);\n" +
    "    if (rule.percentOnCost !== void 0 && ask.cost === void 0) throw new Error(`${rule.id}: the cost of ${ask.product} is needed.`);\n" +
    "    let price = rule.price !== void 0 ? rule.price : rule.percentOff !== void 0 ? ask.price * (1 - rule.percentOff / 100) : ask.cost * (1 + rule.percentOnCost / 100);\n" +
    "    return rule.roundTo && (price = Number((Math.round(Number((price / rule.roundTo).toPrecision(12))) * rule.roundTo).toPrecision(12))), price += rule.plus ?? 0, rule.leastMargin !== void 0 && ask.cost !== void 0 && (price = Math.max(price, ask.cost + rule.leastMargin)), Math.max(toMinor(price, currency), 0);\n" +
    "  }, near = (rule) => (rule.product ? 8 : 0) + (rule.category ? 4 : 0) + (rule.groups?.length ? 2 : 0) + (rule.countries?.length ? 1 : 0), best = (count) => {\n" +
    "    let open = rules.filter((rule) => fits2(rule) && (rule.least ?? 1) <= count).map((rule) => ({ price: worth(rule), rule: rule.id, near: near(rule), least: rule.least ?? 1 }));\n" +
    "    if (!open.length) return { price: full };\n" +
    "    let one = open.sort((a, b) => (lists === \"closest\" ? b.near - a.near || b.least - a.least : 0) || a.price - b.price)[0];\n" +
    "    return lists === \"lowest\" && one.price >= full ? { price: full } : { price: one.price, rule: one.rule };\n" +
    "  }, now = best(quantity), later = [...new Set(rules.filter((rule) => fits2(rule) && (rule.least ?? 1) > quantity).map((rule) => rule.least))].sort((a, b) => a - b).map((from) => ({ from, price: best(from).price })).find((step) => step.price < now.price);\n" +
    "  return { price: fromMinor(now.price, currency), full: fromMinor(full, currency), ...now.rule ? { rule: now.rule } : {}, ...later ? { next: { from: later.from, price: fromMinor(later.price, currency) } } : {} };\n" +
    "}\n" +
    "function variants(choices, not = [], most = 1e3) {\n" +
    "  let names = Object.keys(choices), total = names.reduce((all, name) => all * choices[name].length, 1);\n" +
    "  if (total > 5e4) throw new Error(`That makes ${total} variants. Take choices away, or make some of them a note on the order.`);\n" +
    "  let out = [{}];\n" +
    "  for (let name of names) out = out.flatMap((one) => choices[name].map((value) => ({ ...one, [name]: value })));\n" +
    "  if (out = out.filter((one) => !not.some((pair) => Object.keys(pair).length > 0 && Object.keys(pair).every((name) => one[name] === pair[name]))), out.length > most) throw new Error(`${out.length} variants are more than ${most}.`);\n" +
    "  return out;\n" +
    "}\n" +
    "function createCard(setup) {\n" +
    "  let points = setup.kind === \"points\", small = (amount) => points ? Math.trunc(amount) : toMinor(amount, setup.currency), big = (amount) => points ? amount : fromMinor(amount, setup.currency), moves = [], lots = (day) => {\n" +
    "    let open = [], gone = 0, at = dayNumber(day), dead = (now) => {\n" +
    "      for (let lot of open) lot.left && lot.until && dayNumber(lot.until) < now && (gone += lot.left, lot.left = 0);\n" +
    "    };\n" +
    "    for (let move of moves.filter((one) => dayNumber(one.day) <= at).sort((a, b) => dayNumber(a.day) - dayNumber(b.day))) {\n" +
    "      dead(dayNumber(move.day));\n" +
    "      let amount = small(move.amount);\n" +
    "      if (amount > 0) {\n" +
    "        open.push({ left: amount, until: move.until ?? \"\", id: move.id });\n" +
    "        continue;\n" +
    "      }\n" +
    "      for (let lot of open.filter((one) => one.left).sort((a, b) => (a.until || \"9999\").localeCompare(b.until || \"9999\"))) {\n" +
    "        let take = Math.min(lot.left, -amount);\n" +
    "        if (lot.left -= take, amount += take, !amount) break;\n" +
    "      }\n" +
    "    }\n" +
    "    return dead(at), { open: open.filter((lot) => lot.left), gone };\n" +
    "  }, balance = (day) => big(lots(day).open.reduce((sum, lot) => sum + lot.left, 0)), add = (move) => {\n" +
    "    let known = moves.find((one) => one.id === move.id);\n" +
    "    if (known) {\n" +
    "      if (small(known.amount) !== small(move.amount)) throw new Error(`${move.id} is already written with another amount.`);\n" +
    "      return balance(move.day);\n" +
    "    }\n" +
    "    if (!small(move.amount)) throw new Error(\"The amount is nothing.\");\n" +
    "    if (move.amount < 0) {\n" +
    "      if (setup.blocked) throw new Error(\"This card is blocked.\");\n" +
    "      let have = balance(move.day);\n" +
    "      if (small(have) + small(move.amount) < 0) throw new Error(`Only ${have} is left on it.`);\n" +
    "    }\n" +
    "    return moves.push({ ...move }), balance(move.day);\n" +
    "  };\n" +
    "  for (let move of setup.moves ?? []) add(move);\n" +
    "  return {\n" +
    "    add,\n" +
    "    balance,\n" +
    "    moves: () => [...moves],\n" +
    "    /** What it can pay of a total, and what stays to pay in another way. */\n" +
    "    pay(total, day) {\n" +
    "      let use = setup.blocked ? 0 : Math.min(small(balance(day)), small(total));\n" +
    "      return { fromCard: big(use), left: big(small(total) - use) };\n" +
    "    },\n" +
    "    /** What runs out in the next days, to warn about. */\n" +
    "    runsOut(day, days = 30) {\n" +
    "      return lots(day).open.filter((lot) => lot.until && dayNumber(lot.until) <= dayNumber(day) + days).map((lot) => ({ amount: big(lot.left), until: lot.until })).sort((a, b) => a.until.localeCompare(b.until));\n" +
    "    },\n" +
    "    expired: (day) => big(lots(day).gone)\n" +
    "  };\n" +
    "}\n" +
    "function pointsFor(paid, spentBefore, levels, today, lastDays) {\n" +
    "  let order = [...levels].sort((a, b) => a.from - b.from);\n" +
    "  if (!order.length || order[0].from !== 0) throw new Error(\"The lowest level must start at 0, so that everyone has one.\");\n" +
    "  let at = (spent) => order.filter((level2) => level2.from <= spent).at(-1), level = at(spentBefore), after = at(spentBefore + Math.max(paid, 0)), next = order.find((one) => one.from > spentBefore + Math.max(paid, 0));\n" +
    "  return { level: level.name, points: Math.floor(Number((Math.max(paid, 0) * level.perUnit).toPrecision(12))), levelAfter: after.name, ...next ? { toNext: { name: next.name, spend: Number((next.from - spentBefore - Math.max(paid, 0)).toFixed(3)) } } : {}, ...lastDays ? { until: addDays(today, lastDays) } : {} };\n" +
    "}\n" +
    "function preorders(orders, limit, arrivals = []) {\n" +
    "  let line = [...orders].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), taken = [], refused = [], used = 0, come = [...arrivals].sort((a, b) => a.day.localeCompare(b.day));\n" +
    "  for (let order of line) {\n" +
    "    if (!(order.quantity > 0) || used + order.quantity > limit) {\n" +
    "      refused.push(order.id);\n" +
    "      continue;\n" +
    "    }\n" +
    "    used += order.quantity;\n" +
    "    let sum = 0, day = come.find((one) => (sum += one.quantity) >= used)?.day;\n" +
    "    taken.push({ id: order.id, quantity: order.quantity, ...day ? { day } : {} });\n" +
    "  }\n" +
    "  return { taken, refused, left: limit - used };\n" +
    "}\n" +
    "function refundFor(order, back, options = {}) {\n" +
    "  let currency = order.currency;\n" +
    "  if (options.days !== void 0 && order.sentOn && options.today && dayNumber(options.today) - dayNumber(order.sentOn) > options.days) throw new Error(`The ${options.days} days for a return are over.`);\n" +
    "  let lines = back.map((one) => {\n" +
    "    let line = order.lines.find((each) => each.id === one.id);\n" +
    "    if (!line) throw new Error(`There is no line ${one.id} in the order.`);\n" +
    "    let before = line.returned ?? 0;\n" +
    "    if (!(one.quantity > 0) || before + one.quantity > line.quantity) throw new Error(`${one.id}: ${line.quantity - before} can still come back.`);\n" +
    "    let all = toMinor(line.total, currency), upTo = (count) => roundWhole(all * count / line.quantity);\n" +
    "    return { id: one.id, quantity: one.quantity, amount: upTo(before + one.quantity) - upTo(before) };\n" +
    "  }), goods = lines.reduce((sum, line) => sum + line.amount, 0), paid = order.lines.reduce((sum, line) => sum + toMinor(line.total, currency), 0) + toMinor(order.delivery ?? 0, currency), wanted = Math.max(goods + (options.withDelivery ? toMinor(order.delivery ?? 0, currency) : 0) - toMinor(options.fee ?? 0, currency), 0), refund = Math.min(wanted, Math.max(paid - toMinor(order.refunded ?? 0, currency), 0));\n" +
    "  return { refund: fromMinor(refund, currency), lines: lines.map((line) => ({ ...line, amount: fromMinor(line.amount, currency) })) };\n" +
    "}\n" +
    "function giveChange(total, given, pieces = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01], currency = \"USD\", have) {\n" +
    "  let coins = pieces.filter((piece) => fromMinor(toMinor(piece, currency), currency) === piece).map((piece) => toMinor(piece, currency)).filter((piece) => piece > 0).sort((a, b) => b - a), least = coins.at(-1) ?? 1, due = roundWhole(toMinor(total, currency) / least) * least, back = toMinor(given, currency) - due;\n" +
    "  if (back < 0) return { due: fromMinor(due, currency), change: 0, missing: fromMinor(-back, currency), pieces: [] };\n" +
    "  let stock = (piece) => have ? have[String(fromMinor(piece, currency))] ?? 0 : 1 / 0, tries = 0, pay = (left, at) => {\n" +
    "    if (!left) return [];\n" +
    "    if (!(at >= coins.length || (tries += 1) > 2e4))\n" +
    "      for (let count = Math.min(Math.floor(left / coins[at]), stock(coins[at])); count >= 0; count -= 1) {\n" +
    "        let rest = pay(left - count * coins[at], at + 1);\n" +
    "        if (rest) return [count, ...rest];\n" +
    "      }\n" +
    "  }, found = pay(back, 0);\n" +
    "  return { due: fromMinor(due, currency), change: fromMinor(back, currency), pieces: (found ?? []).flatMap((count, index) => count ? [{ piece: fromMinor(coins[index], currency), count }] : []), ...found ? {} : { cannot: \"The drawer does not hold the right pieces.\" } };\n" +
    "}\n" +
    "function createTill(setup) {\n" +
    "  let events = [], small = (amount) => toMinor(amount, setup.currency), big = (amount) => fromMinor(amount, setup.currency), closed, sum = (kind, way) => events.filter((one) => one.kind === kind && (way === void 0 || (one.way ?? \"cash\") === way)).reduce((all, one) => all + small(one.amount), 0), inDrawer = () => small(setup.opened) + sum(\"sale\", \"cash\") - sum(\"refund\", \"cash\") + sum(\"put in\") - sum(\"take out\"), add = (event) => {\n" +
    "    if (closed) throw new Error(\"This shift is closed. Open a new one.\");\n" +
    "    let known = events.find((one) => one.id === event.id);\n" +
    "    if (known) {\n" +
    "      if (known.kind !== event.kind || small(known.amount) !== small(event.amount)) throw new Error(`${event.id} is already written with another amount.`);\n" +
    "      return big(inDrawer());\n" +
    "    }\n" +
    "    if (!(small(event.amount) > 0)) throw new Error(\"The amount must be more than nothing.\");\n" +
    "    if ((event.kind === \"put in\" || event.kind === \"take out\") && !event.why?.trim()) throw new Error(\"Say why money is put in or taken out.\");\n" +
    "    if ((event.kind === \"take out\" || event.kind === \"refund\" && (event.way ?? \"cash\") === \"cash\") && small(event.amount) > inDrawer()) throw new Error(`Only ${big(inDrawer())} is in the drawer.`);\n" +
    "    return events.push({ ...event }), big(inDrawer());\n" +
    "  };\n" +
    "  for (let event of setup.events ?? []) add(event);\n" +
    "  let report = () => {\n" +
    "    let ways = [...new Set(events.filter((one) => one.kind === \"sale\" || one.kind === \"refund\").map((one) => one.way ?? \"cash\"))];\n" +
    "    return { sales: big(sum(\"sale\")), refunds: big(sum(\"refund\")), net: big(sum(\"sale\") - sum(\"refund\")), tax: big(events.reduce((all, one) => all + (one.kind === \"sale\" ? 1 : one.kind === \"refund\" ? -1 : 0) * small(one.tax ?? 0), 0)), count: events.filter((one) => one.kind === \"sale\").length, ways: ways.map((way) => ({ way, amount: big(sum(\"sale\", way) - sum(\"refund\", way)) })), drawer: big(inDrawer()) };\n" +
    "  };\n" +
    "  return {\n" +
    "    add,\n" +
    "    report,\n" +
    "    events: () => [...events],\n" +
    "    close(counted, by = setup.by) {\n" +
    "      if (closed) throw new Error(\"This shift is already closed.\");\n" +
    "      let now = report(), ways = [.../* @__PURE__ */ new Set([\"cash\", ...now.ways.map((one) => one.way), ...Object.keys(counted)])].map((way) => {\n" +
    "        let expected = way === \"cash\" ? now.drawer : now.ways.find((one) => one.way === way)?.amount ?? 0;\n" +
    "        return { way, expected, counted: counted[way] ?? null, difference: counted[way] === void 0 ? null : big(small(counted[way]) - small(expected)) };\n" +
    "      });\n" +
    "      return closed = { by }, { ...now, by, ways, right: ways.every((one) => one.difference === 0) };\n" +
    "    }\n" +
    "  };\n" +
    "}\n" +
    "function receiptText(sale, width = 32) {\n" +
    "  let money = (amount) => fromMinor(toMinor(amount, sale.currency), sale.currency).toFixed(currencyPlaces(sale.currency)), places = (text) => [...text].reduce((all, letter) => all + (/\\p{Mn}/u.test(letter) ? 0 : /[\\u1100-\\u115f\\u2e80-\\ua4cf\\uac00-\\ud7a3\\uf900-\\ufaff\\ufe30-\\ufe6f\\uff00-\\uff60]/.test(letter) ? 2 : 1), 0), row = (left, right) => {\n" +
    "    let room = width - places(right) - 1, parts = [], line = \"\";\n" +
    "    for (let letter of left)\n" +
    "      places(line + letter) > room && (parts.push(line), line = \"\"), line += letter;\n" +
    "    return [...parts, `${line}${\" \".repeat(Math.max(width - places(line) - places(right), 1))}${right}`].join(`\n" +
    "`);\n" +
    "  }, middle = (text) => `${\" \".repeat(Math.max(Math.floor((width - places(text)) / 2), 0))}${text}`, rule = \"-\".repeat(width);\n" +
    "  return [middle(sale.shop), middle(sale.number), middle(sale.at), rule, ...sale.lines.map((line) => row(`${line.quantity} x ${line.name}`, money(line.total))), rule, row(\"Total\", money(sale.total)), ...sale.tax === void 0 ? [] : [row(\"Tax in it\", money(sale.tax))], ...(sale.paid ?? []).map((one) => row(one.way, money(one.amount))), ...sale.change ? [row(\"Change\", money(sale.change))] : [], ...sale.foot ? [rule, middle(sale.foot)] : []].join(`\n" +
    "`);\n" +
    "}\n" +
    "var currencyPlaces = (currency = \"USD\") => String(fromMinor(1, currency)).split(\".\")[1]?.length ?? 0;\n" },
  'xroga-learn': { global: 'xrogaLearn', names: ["attendance","classReport","courseProgress","goalState","markQuiz","mastery","readNumber","readQuiz","reviewNext","rewards","shuffleFor"], body:
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days), daysBetween = (from, to) => dayNumber(to) - dayNumber(from);\n" +
    "var clocks = /* @__PURE__ */ new Map();\n" +
    "function clock(zone) {\n" +
    "  let found = clocks.get(zone);\n" +
    "  if (!found) {\n" +
    "    try {\n" +
    "      found = new Intl.DateTimeFormat(\"en-US\", { timeZone: zone, hourCycle: \"h23\", year: \"numeric\", month: \"2-digit\", day: \"2-digit\", hour: \"2-digit\", minute: \"2-digit\", second: \"2-digit\" });\n" +
    "    } catch {\n" +
    "      throw new Error(`\\u201c${zone}\\u201d is not a time zone. Use a name such as Asia/Karachi or Europe/London.`);\n" +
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
    "  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`\\u201c${time}\\u201d is not a time. Write it as 09:30.`);\n" +
    "  return minutes;\n" +
    "}\n" +
    "function moment(value, zone = \"UTC\") {\n" +
    "  if (typeof value == \"number\") return value;\n" +
    "  let plain2 = /^(\\d{4}-\\d{2}-\\d{2})(?:[T ](\\d{2}:\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?)?$/.exec(value.trim());\n" +
    "  if (plain2) return zonedMoment(plain2[1], plain2[2] ? clockMinutes(plain2[2]) : 0, zone) + Number(plain2[3] ?? 0) * 1e3;\n" +
    "  let at = Date.parse(value);\n" +
    "  if (Number.isNaN(at)) throw new Error(`\\u201c${value}\\u201d is not a date and time. Write it as 2027-03-28T09:30.`);\n" +
    "  return at;\n" +
    "}\n" +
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
    "    if (!byId.has(lesson.parent)) throw new Error(`\\u201c${lesson.id}\\u201d belongs to \\u201c${lesson.parent}\\u201d, which is not in the course.`);\n" +
    "    children.set(lesson.parent, [...children.get(lesson.parent) ?? [], lesson]);\n" +
    "  }\n" +
    "  let part = /* @__PURE__ */ new Map(), path = /* @__PURE__ */ new Set(), read = (lesson) => {\n" +
    "    let known = part.get(lesson.id);\n" +
    "    if (known) return known;\n" +
    "    if (path.has(lesson.id)) throw new Error(`\\u201c${lesson.id}\\u201d is part of itself.`);\n" +
    "    path.add(lesson.id);\n" +
    "    let inside = children.get(lesson.id)?.filter((child) => !child.optional).map(read), weight2 = inside ? inside.reduce((sum, one) => sum + one.weight, 0) : lesson.weight ?? 1, found = { weight: weight2, done: inside ? weight2 ? inside.reduce((sum, one) => sum + one.done * one.weight, 0) / weight2 : 1 : Math.min(Math.max(done[lesson.id] ?? 0, 0), 1) };\n" +
    "    return path.delete(lesson.id), part.set(lesson.id, found), found;\n" +
    "  }, all = lessons.map((lesson) => ({ lesson, ...read(lesson) })), finished = (id) => (part.get(id)?.done ?? 0) >= 1, rows = all.map(({ lesson, done: value }) => ({ id: lesson.id, title: lesson.title ?? lesson.id, done: Number(value.toFixed(4)), state: value >= 1 ? \"done\" : (lesson.needs ?? []).every(finished) && (!lesson.parent || (byId.get(lesson.parent).needs ?? []).every(finished)) ? value > 0 ? \"started\" : \"open\" : \"locked\", group: children.has(lesson.id) })), tops = all.filter(({ lesson }) => !lesson.parent && !lesson.optional), weight = tops.reduce((sum, one) => sum + one.weight, 0), single = rows.filter((row) => !row.group);\n" +
    "  return { lessons: rows, done: weight ? Number((tops.reduce((sum, one) => sum + one.done * one.weight, 0) / weight).toFixed(4)) : 0, next: (single.find((row) => row.state === \"started\") ?? single.find((row) => row.state === \"open\" && !byId.get(row.id).optional))?.id ?? null };\n" +
    "}\n" +
    "var plain = (value) => String(value ?? \"\").normalize(\"NFKC\").toLowerCase().replace(/[.!?\\u3002\\u061f\\u060c\\u06d4\\u0964,;:]+$/u, \"\").replace(/\\s+/g, \" \").trim();\n" +
    "function readNumber(value) {\n" +
    "  let text = String(value ?? \"\").trim().replace(/[\\u0660-\\u0669]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[\\u06f0-\\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 1776)).replace(/[\\u0966-\\u096f]/g, (digit) => String(digit.charCodeAt(0) - 2406)).replace(\"\\u066b\", \".\").replace(/[\\u2212\\u2013]/g, \"-\").replace(/\\s/g, \"\"), part = /^(-?\\d+)\\/(\\d+)$/.exec(text);\n" +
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
    "    else if (question.kind === \"pairs\") {\n" +
    "      let all = Object.entries(question.right), given = answer && typeof answer == \"object\" ? answer : {};\n" +
    "      share2 = all.length ? all.filter(([left, right]) => plain(given[left]) === plain(right)).length / all.length : 0;\n" +
    "    } else {\n" +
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
    "}\n" +
    "function classReport(marks, learners, options = {}) {\n" +
    "  let pass = options.pass ?? 0.6, share = (list) => {\n" +
    "    let read = list.filter((one) => one.score !== void 0 || one.right !== void 0);\n" +
    "    return read.length ? read.reduce((sum, one) => sum + (one.score ?? (one.right ? 1 : 0)), 0) / read.length : null;\n" +
    "  }, percent = (value) => value === null ? null : Math.round(value * 100), lessons = [...new Set(marks.map((one) => one.lesson))], by = new Map(learners.map((one) => [one, marks.filter((mark) => mark.learner === one)])), people = learners.map((learner) => {\n" +
    "    let mine = by.get(learner), score = share(mine), last = mine.map((one) => one.at?.slice(0, 10)).filter((day) => !!day).sort().at(-1), topics = [...new Set(mine.map((one) => one.topic).filter((one) => !!one))].map((topic) => ({ topic, share: share(mine.filter((one) => one.topic === topic)), count: mine.filter((one) => one.topic === topic).length })).filter((one) => one.count >= 2 && one.share !== null && one.share < pass).map((one) => one.topic), quiet = !!(options.today && (!last || (Date.parse(options.today) - Date.parse(last)) / 864e5 > (options.quietDays ?? 7))), state = mine.length ? topics.length || score !== null && score < pass ? \"needs help\" : lessons.every((lesson) => mine.some((one) => one.lesson === lesson && one.done !== !1)) ? \"done\" : \"at work\" : \"not started\";\n" +
    "    return { learner, state, score: percent(score), ...topics.length ? { helpWith: topics } : {}, ...quiet ? { quiet: !0 } : {}, minutes: mine.reduce((sum, one) => sum + (one.minutes ?? 0), 0) };\n" +
    "  }), totals = new Map(people.map((one) => [one.learner, one.score ?? 0])), middle = [...totals.values()].sort((a, b) => a - b)[Math.floor(totals.size / 2)] ?? 0, questions = [...new Set(marks.map((one) => one.question).filter((one) => !!one))].map((question) => {\n" +
    "    let all = marks.filter((one) => one.question === question && one.right !== void 0), strong = all.filter((one) => (totals.get(one.learner) ?? 0) >= middle), weak = all.filter((one) => (totals.get(one.learner) ?? 0) < middle), right = share(all);\n" +
    "    return { question, answers: all.length, rightPercent: percent(right), hard: right !== null && all.length >= 3 && right < 0.5, ...strong.length >= 5 && weak.length >= 5 && share(strong) - share(weak) < 0.05 ? { check: \"Strong and weak learners did equally well: the question or its answer may be wrong or unclear.\" } : {} };\n" +
    "  }).sort((a, b) => (a.rightPercent ?? 101) - (b.rightPercent ?? 101));\n" +
    "  return { learners: people, needHelp: people.filter((one) => one.state === \"needs help\").map((one) => one.learner), notStarted: people.filter((one) => one.state === \"not started\").map((one) => one.learner), questions, lessons: lessons.map((lesson) => {\n" +
    "    let of = marks.filter((one) => one.lesson === lesson);\n" +
    "    return { lesson, score: percent(share(of)), doneBy: new Set(of.filter((one) => one.done !== !1 && learners.includes(one.learner)).map((one) => one.learner)).size, of: learners.length };\n" +
    "  }) };\n" +
    "}\n" +
    "function attendance(records, warnBelow = 85, inRow = 3) {\n" +
    "  let people = [...new Set(records.map((one) => one.person))].map((person) => {\n" +
    "    let mine = records.filter((one) => one.person === person).sort((a, b) => a.day.localeCompare(b.day)), counted = mine.filter((one) => one.is !== \"excused\"), here = counted.filter((one) => one.is !== \"away\").length, run = 0;\n" +
    "    for (let at = counted.length - 1; at >= 0 && counted[at].is === \"away\"; at -= 1) run += 1;\n" +
    "    let percent = counted.length ? Math.round(here / counted.length * 100) : null;\n" +
    "    return { person, percent, here, late: counted.filter((one) => one.is === \"late\").length, away: counted.length - here, excused: mine.length - counted.length, ...run >= inRow ? { missingNow: run } : {}, ask: run >= inRow || percent !== null && counted.length >= 5 && percent < warnBelow };\n" +
    "  });\n" +
    "  return { people, ask: people.filter((one) => one.ask).map((one) => one.person) };\n" +
    "}\n" +
    "var CODES = { amp: \"&\", lt: \"<\", gt: \">\", quot: '\"', apos: \"'\", nbsp: \" \" }, shownText = (xml) => xml.replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, \"$1\").replace(/<[^<>]*>/g, \" \").replace(/&(#x?[\\da-f]+|[a-z]+);/gi, (all, code) => code[0] === \"#\" ? String.fromCodePoint(Math.min((/^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))) || 32, 1114111)) : CODES[code.toLowerCase()] ?? all).replace(/\\s+/g, \" \").trim();\n" +
    "function readQuiz(file) {\n" +
    "  let source = file.replace(/^\\uFEFF/, \"\").replace(/\\r\\n?/g, `\n" +
    "`).slice(0, 5e6), questions = [], problems = [], letter = (index) => index < 26 ? String.fromCharCode(97 + index) : `c${index + 1}`;\n" +
    "  if (/<(?:\\w+:)?(?:qti-)?assessment-?item[\\s>]/i.test(source)) {\n" +
    "    let attribute = (tag, name) => new RegExp(`\\\\s${name}\\\\s*=\\\\s*(?:\"([^\"]*)\"|'([^']*)')`, \"i\").exec(tag)?.slice(1).find((one) => one !== void 0);\n" +
    "    for (let [index, piece] of source.split(/(?=<(?:\\w+:)?(?:qti-)?assessment-?item[\\s>])/i).filter((one) => /^<(?:\\w+:)?(?:qti-)?assessment-?item[\\s>]/i.test(one)).entries()) {\n" +
    "      let item = piece.replace(/(<\\/?)(?:\\w+:)?qti-([\\w-]+)/gi, (_, open, name) => open + name.replace(/-(\\w)/g, (_all, one) => one.toUpperCase())), head = /^<[^>]*>/.exec(item)?.[0] ?? \"\", id = attribute(head, \"identifier\") ?? `q${index + 1}`, title = attribute(head, \"title\"), declared = /<(?:\\w+:)?responseDeclaration\\b[^>]*>[\\s\\S]*?<\\/(?:\\w+:)?responseDeclaration>/i.exec(item)?.[0] ?? \"\", many = item.match(/<(?:\\w+:)?responseDeclaration\\b/gi)?.length ?? 0, right = Array.from((/<(?:\\w+:)?correctResponse\\b[\\s\\S]*?<\\/(?:\\w+:)?correctResponse>/i.exec(declared)?.[0] ?? \"\").matchAll(/<(?:\\w+:)?value\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?value>/gi), (one) => shownText(one[1])), body = /<(?:\\w+:)?itemBody\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?itemBody>/i.exec(item)?.[1] ?? \"\", kind = /<(?:\\w+:)?(\\w+Interaction)\\b[^>]*>/i.exec(body), say = shownText(body.replace(/<(?:\\w+:)?(?:simpleChoice|inlineChoice)\\b[\\s\\S]*?<\\/(?:\\w+:)?(?:simpleChoice|inlineChoice)>/gi, \" \").replace(/<(?:\\w+:)?textEntryInteraction\\b[^>]*\\/?>/gi, \" ____ \")) || title || id, base = { id, text: say, ...title ? { title } : {} }, choices = Array.from(body.matchAll(/<(?:\\w+:)?(?:simpleChoice|inlineChoice)\\b([^>]*)>([\\s\\S]*?)<\\/(?:\\w+:)?(?:simpleChoice|inlineChoice)>/gi), (one) => ({ id: attribute(` ${one[1]}`, \"identifier\") ?? \"\", text: shownText(one[2]) }));\n" +
    "      if (many > 1) {\n" +
    "        problems.push(`\\u201c${id}\\u201d asks several things at once and was left out.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (!kind || !/^(?:choice|inlineChoice|order|textEntry|extendedText)Interaction$/i.test(kind[1])) {\n" +
    "        problems.push(`\\u201c${id}\\u201d is a kind of question that cannot be read here${kind ? ` (${kind[1]})` : \"\"}.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      let type = kind[1].toLowerCase();\n" +
    "      if (type === \"extendedtextinteraction\") {\n" +
    "        questions.push({ ...base, kind: \"open\" });\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (!right.length) {\n" +
    "        problems.push(`\\u201c${id}\\u201d does not say what is right; a person marks it.`), questions.push({ ...base, kind: \"open\", ...choices.length ? { choices } : {} });\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (type === \"textentryinteraction\") {\n" +
    "        let base_ = attribute(declared, \"baseType\") ?? attribute(declared, \"base-type\"), number = /^(?:float|integer)$/i.test(base_ ?? \"\") ? Number(right[0]) : NaN;\n" +
    "        questions.push(Number.isFinite(number) ? { ...base, kind: \"number\", right: number } : { ...base, kind: \"text\", right });\n" +
    "        continue;\n" +
    "      }\n" +
    "      let lost = right.find((one) => !choices.some((choice) => choice.id === one));\n" +
    "      if (lost) {\n" +
    "        problems.push(`\\u201c${id}\\u201d names \\u201c${lost}\\u201d as right, which is not one of its answers.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      questions.push({ ...base, choices, kind: type === \"orderinteraction\" ? \"order\" : /multiple/i.test(attribute(declared, \"cardinality\") ?? \"\") ? \"many\" : \"one\", right });\n" +
    "    }\n" +
    "    return { questions, problems };\n" +
    "  }\n" +
    "  if (/^ANSWER:\\s*[A-Z]\\s*$/m.test(source) && !/(?<!\\\\)\\{/.test(source)) {\n" +
    "    for (let [index, block] of source.split(/^ANSWER:\\s*([A-Z])\\s*$/m).entries()) if (index % 2) {\n" +
    "      let lines = source.split(/^ANSWER:\\s*[A-Z]\\s*$/m)[(index - 1) / 2].trim().split(`\n" +
    "`).filter((line) => line.trim()), choices = lines.flatMap((line) => {\n" +
    "        let found = /^\\s*([A-Z])[.)]\\s*(.+)$/.exec(line);\n" +
    "        return found ? [{ id: found[1], text: found[2].trim() }] : [];\n" +
    "      }), text = lines.filter((line) => !/^\\s*[A-Z][.)]\\s/.test(line)).join(\" \").trim();\n" +
    "      choices.some((one) => one.id === block) && text ? questions.push({ id: `q${(index + 1) / 2}`, text, kind: \"one\", choices, right: [block] }) : problems.push(`Question ${(index + 1) / 2} has no answer ${block}.`);\n" +
    "    }\n" +
    "    return { questions, problems };\n" +
    "  }\n" +
    "  let hide = (text) => text.replace(/\\\\([\\\\~=#{}:n])/g, (_, one) => String.fromCharCode(57344 + one.charCodeAt(0))), show = (text) => shownText(text.replace(/[\\ue000-\\ue07f]/g, (one) => {\n" +
    "    let sign = String.fromCharCode(one.charCodeAt(0) - 57344);\n" +
    "    return sign === \"n\" ? \" \" : sign === \"<\" ? \"&lt;\" : sign;\n" +
    "  }).replace(/^\\s*\\[(?:html|moodle|plain|markdown)\\]/i, \"\")), count = 0;\n" +
    "  for (let block of hide(source).split(`\n" +
    "`).filter((line) => !/^\\s*(?:\\/\\/|\\$CATEGORY:)/.test(line)).join(`\n" +
    "`).split(/\\n\\s*\\n/)) {\n" +
    "    if (!block.trim()) continue;\n" +
    "    count += 1;\n" +
    "    let named = /^\\s*::([\\s\\S]*?)::/.exec(block), rest = named ? block.slice(named[0].length) : block, open = rest.indexOf(\"{\"), close = rest.indexOf(\"}\", open), title = named ? show(named[1]) : void 0, id = title || `q${count}`;\n" +
    "    if (open < 0 || close < 0) {\n" +
    "      named || open >= 0 ? problems.push(`\\u201c${id}\\u201d has no answers in { }.`) : count -= 1;\n" +
    "      continue;\n" +
    "    }\n" +
    "    let after = rest.slice(close + 1).trim(), base = { id: questions.some((one) => one.id === id) ? `${id} (${count})` : id, ...title ? { title } : {}, text: show(`${rest.slice(0, open)}${after ? ` ____ ${after}` : \"\"}`) }, inside = rest.slice(open + 1, close).trim(), feedback = inside.split(\"####\"), body = feedback[0].trim(), note = feedback[1] ? { note: show(feedback[1]) } : {};\n" +
    "    if (!body) {\n" +
    "      questions.push({ ...base, ...note, kind: \"open\" });\n" +
    "      continue;\n" +
    "    }\n" +
    "    let truth = /^(T|TRUE|F|FALSE)(?:#|$)/i.exec(body);\n" +
    "    if (truth) {\n" +
    "      questions.push({ ...base, ...note, kind: \"one\", choices: [{ id: \"true\", text: \"True\" }, { id: \"false\", text: \"False\" }], right: [/^t/i.test(truth[1]) ? \"true\" : \"false\"] });\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (body.startsWith(\"#\")) {\n" +
    "      let first = /^#\\s*=?(?:%\\d+%)?\\s*(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*(?:(:|\\.\\.)\\s*(-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)))?/.exec(body.replace(/\\ue03a/g, \":\"));\n" +
    "      if (!first) {\n" +
    "        problems.push(`The number of \\u201c${id}\\u201d cannot be read.`);\n" +
    "        continue;\n" +
    "      }\n" +
    "      let a = Number(first[1]), b = Number(first[3] ?? 0);\n" +
    "      questions.push({ ...base, ...note, kind: \"number\", ...first[2] === \"..\" ? { right: (a + b) / 2, within: Math.abs(b - a) / 2 } : { right: a, within: Math.abs(b) } }), (body.match(/=/g)?.length ?? 0) > 1 && problems.push(`Only the first right number of \\u201c${id}\\u201d was kept.`);\n" +
    "      continue;\n" +
    "    }\n" +
    "    let answers = Array.from(body.matchAll(/([=~])\\s*(?:%(-?[\\d.]+)%)?([^=~]*)/g), (one) => {\n" +
    "      let [text = \"\", hint] = one[3].split(\"#\");\n" +
    "      return { right: one[1] === \"=\" || Number(one[2] ?? 0) > 0, share: one[2] === void 0 ? void 0 : Number(one[2]), raw: text, text: show(text), hint: hint ? show(hint) : void 0 };\n" +
    "    }).filter((one) => one.text);\n" +
    "    if (!answers.length) {\n" +
    "      problems.push(`The answers of \\u201c${id}\\u201d cannot be read.`);\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (answers.every((one) => one.raw.includes(\"->\"))) {\n" +
    "      let pairs = answers.map((one) => {\n" +
    "        let [left = \"\", right2 = \"\"] = one.raw.split(\"->\");\n" +
    "        return { left: show(left), right: show(right2) };\n" +
    "      });\n" +
    "      questions.push({ ...base, ...note, kind: \"pairs\", right: Object.fromEntries(pairs.map((pair) => [pair.left, pair.right])), pairs });\n" +
    "      continue;\n" +
    "    }\n" +
    "    if (!body.replace(/=[^~]*/g, \"\").includes(\"~\") && answers.every((one) => one.right)) {\n" +
    "      questions.push({ ...base, ...note, kind: \"text\", right: answers.map((one) => one.text) });\n" +
    "      continue;\n" +
    "    }\n" +
    "    let right = answers.flatMap((one, index) => one.right ? [letter(index)] : []);\n" +
    "    if (!right.length) {\n" +
    "      problems.push(`\\u201c${id}\\u201d has no right answer.`);\n" +
    "      continue;\n" +
    "    }\n" +
    "    answers.some((one) => one.share !== void 0 && one.share > 0 && one.share < 100 && Math.abs(one.share * right.length - 100) > 1) && problems.push(`The answers of \\u201c${id}\\u201d are not worth the same in the file; here each right one counts alike.`), questions.push({ ...base, ...note, kind: right.length > 1 ? \"many\" : \"one\", choices: answers.map((one, index) => ({ id: letter(index), text: one.text, ...one.hint ? { answer: one.hint } : {} })), right });\n" +
    "  }\n" +
    "  return !questions.length && !problems.length && problems.push(\"No question was found. It can read GIFT, Aiken and QTI 2 or 3.\"), { questions, problems };\n" +
    "}\n" +
    "\n" +
    "function rewards(deeds, rules) {\n" +
    "  let zone = rules.zone ?? \"UTC\", once = /* @__PURE__ */ new Map();\n" +
    "  for (let deed of deeds) once.has(deed.id) || once.set(deed.id, { ...deed, day: deed.at.length === 10 ? deed.at : inZone(moment(deed.at, zone), zone).day });\n" +
    "  let all = [...once.values()].filter((deed) => deed.day <= rules.today).sort((a, b) => a.day.localeCompare(b.day)), levels = [...rules.levels ?? []].sort((a, b) => a.from - b.from), gap = (rules.freeDays ?? 0) + 1, ranked = [...[...new Set(all.map((deed) => deed.person))].map((person) => {\n" +
    "    let mine = all.filter((deed) => deed.person === person), days = [...new Set(mine.map((deed) => deed.day))], points = mine.reduce((sum, deed) => sum + (deed.points ?? 0), 0), run = 0, longest = 0, runs = days.map((day, index) => (run = index && daysBetween(days[index - 1], day) <= gap ? run + 1 : 1, longest = Math.max(longest, run), { day, run })), last = days.at(-1), alive = last !== void 0 && daysBetween(last, rules.today) <= gap, streak = alive ? runs.at(-1).run : 0, badges = (rules.badges ?? []).flatMap((badge) => {\n" +
    "      if (badge.times === void 0 && badge.points === void 0 && badge.days === void 0) throw new Error(`The badge \\u201c${badge.id}\\u201d does not say how it is earned.`);\n" +
    "      let fit = mine.filter((deed) => !badge.kind || deed.kind === badge.kind);\n" +
    "      for (let [index, deed] of fit.entries()) {\n" +
    "        let seen = fit.slice(0, index + 1).filter((one) => badge.within === void 0 || one.day > addDays(deed.day, -badge.within));\n" +
    "        if ((badge.times === void 0 || seen.length >= badge.times) && (badge.points === void 0 || seen.reduce((sum, one) => sum + (one.points ?? 0), 0) >= badge.points) && (badge.days === void 0 || runs.some((one) => one.day <= deed.day && one.run >= badge.days))) return [{ id: badge.id, since: deed.day }];\n" +
    "      }\n" +
    "      return [];\n" +
    "    }), level = levels.filter((one) => points >= one.from).at(-1), next = levels.find((one) => one.from > points), period = mine.filter((deed) => (!rules.from || deed.day >= rules.from) && (!rules.to || deed.day <= rules.to)).reduce((sum, deed) => sum + (deed.points ?? 0), 0);\n" +
    "    return { person, points, periodPoints: period, ...level ? { level: level.name } : {}, ...next ? { nextLevel: next.name, toNext: next.from - points } : {}, streak, longestStreak: longest, ...alive && last !== rules.today ? { streakEndsAfter: addDays(last, gap) } : {}, badges };\n" +
    "  })].sort((a, b) => b.periodPoints - a.periodPoints || a.person.localeCompare(b.person)), places = ranked.map((one) => ranked.findIndex((other) => other.periodPoints === one.periodPoints) + 1);\n" +
    "  return { people: ranked.map((one, index) => ({ place: places[index], ...one })) };\n" +
    "}\n" +
    "function goalState(goal, today) {\n" +
    "  let start = goal.start ?? 0, days = daysBetween(goal.from, goal.to) + 1;\n" +
    "  if (days < 1) throw new Error(\"A goal cannot end before it begins.\");\n" +
    "  let passed = Math.min(Math.max(daysBetween(goal.from, today) + 1, 0), days), over = today > goal.to, left = Math.max(daysBetween(today, goal.to), 0);\n" +
    "  if (goal.lower)\n" +
    "    return { state: goal.now <= goal.target ? over ? \"reached\" : \"on track\" : \"missed\", room: Number((goal.target - goal.now).toFixed(6)), daysLeft: left, ...passed && !over ? { atThisPace: Number(((goal.now - start) / passed * days + start).toPrecision(6)) } : {} };\n" +
    "  if (goal.target === start) throw new Error(\"The target is where it began.\");\n" +
    "  let share = (goal.now - start) / (goal.target - start), planned = passed / days;\n" +
    "  return { state: share >= 1 ? \"reached\" : over ? \"missed\" : today < goal.from ? \"not begun\" : share >= planned ? \"on track\" : \"behind\", percent: Number((Math.max(share, 0) * 100).toFixed(1)), plannedPercent: Number((planned * 100).toFixed(1)), left: Number(Math.max(share < 1 ? Math.abs(goal.target - goal.now) : 0, 0).toFixed(6)), daysLeft: left, ...share < 1 && left ? { perDay: Number(((goal.target - goal.now) / left).toPrecision(6)) } : {}, ...passed && !over && share < 1 ? { atThisPace: Number((start + (goal.now - start) / passed * days).toPrecision(6)) } : {} };\n" +
    "}\n" },
  'xroga-checks': { global: 'xrogaChecks', names: ["checkKind","checkTable","compareTables","kindNames","quantile","suggestChecks","whatIs"], body:
    "function ibanIsRight(iban) {\n" +
    "  let flat = iban.replace(/\\s/g, \"\").toUpperCase();\n" +
    "  if (!/^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/.test(flat)) return !1;\n" +
    "  let rest = 0;\n" +
    "  for (let letter of flat.slice(4) + flat.slice(0, 4)) for (let digit of String(parseInt(letter, 36))) rest = (rest * 10 + Number(digit)) % 97;\n" +
    "  return rest === 1;\n" +
    "}\n" +
    "\n" +
    "function checkDigit(digits) {\n" +
    "  return (10 - [...digits].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0) % 10) % 10;\n" +
    "}\n" +
    "\n" +
    "var luhn = (digits) => [...digits].reverse().reduce((sum, one, index) => {\n" +
    "  let twice = Number(one) * (index % 2 ? 2 : 1);\n" +
    "  return sum + (twice > 9 ? twice - 9 : twice);\n" +
    "}, 0) % 10 === 0, weighed = (digits, weights) => weights.reduce((sum, weight, index) => sum + weight * Number(digits[index]), 0), barcode = (digits) => checkDigit(digits.slice(0, -1)) === Number(digits.at(-1)), parsed = (text) => {\n" +
    "  try {\n" +
    "    return JSON.parse(text);\n" +
    "  } catch {\n" +
    "    return;\n" +
    "  }\n" +
    "}, verhoeff = (digits) => {\n" +
    "  let turn = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], flip = (a, b) => a < 5 ? b < 5 ? (a + b) % 5 : 5 + (a + b) % 5 : b < 5 ? 5 + (a - b + 5) % 5 : (a - b + 5) % 5;\n" +
    "  return [...digits].reverse().reduce((sum, one, index) => {\n" +
    "    let digit = Number(one);\n" +
    "    for (let step = index % 8; step > 0; step -= 1) digit = turn[digit];\n" +
    "    return flip(sum, digit);\n" +
    "  }, 0) === 0;\n" +
    "}, gstin = (text) => {\n" +
    "  let signs2 = \"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ\", sum = [...text.slice(0, 14)].reduce((held, one, index) => {\n" +
    "    let part = signs2.indexOf(one) * (index % 2 ? 2 : 1);\n" +
    "    return held + Math.floor(part / 36) + part % 36;\n" +
    "  }, 0);\n" +
    "  return signs2[(36 - sum % 36) % 36] === text[14];\n" +
    "}, cpf = (text) => !/^(\\d)\\1+$/.test(text) && [9, 10].every((size) => Array.from({ length: size }, (_, index) => (size + 1 - index) * Number(text[index])).reduce((a, b) => a + b, 0) * 10 % 11 % 10 === Number(text[size])), cnpj = (text) => !/^(\\d)\\1+$/.test(text) && [12, 13].every((size) => {\n" +
    "  let rest = weighed(text, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2].slice(13 - size)) % 11;\n" +
    "  return (rest < 2 ? 0 : 11 - rest) === Number(text[size]);\n" +
    "}), isin = (text) => luhn([...text].map((one) => parseInt(one, 36)).join(\"\")), isbn10 = (text) => (weighed(text.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) + (text[9] === \"X\" ? 10 : Number(text[9]))) % 11 === 0, eleven = (text) => {\n" +
    "  let sum = 0;\n" +
    "  for (let one of text.slice(0, -1)) sum = (sum + Number(one)) * 2;\n" +
    "  let digit = (12 - sum % 11) % 11;\n" +
    "  return (digit === 10 ? \"X\" : String(digit)) === text.at(-1);\n" +
    "}, issn = (text) => {\n" +
    "  let rest = (11 - weighed(text, [8, 7, 6, 5, 4, 3, 2]) % 11) % 11;\n" +
    "  return (rest === 10 ? \"X\" : String(rest)) === text[7];\n" +
    "}, ip4 = (text) => /^(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$/.test(text), ip6 = (text) => {\n" +
    "  if (!/^[\\da-f:.]+$/i.test(text) || !text.includes(\":\")) return !1;\n" +
    "  try {\n" +
    "    return new URL(`http://[${text}]/`).hostname.length > 2;\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, named = (type, code) => {\n" +
    "  try {\n" +
    "    let found = new Intl.DisplayNames([\"en\"], { type, fallback: \"none\" }).of(code);\n" +
    "    return !!found && !/unknown|pseudo/i.test(found);\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, domain = (text) => text.length <= 253 && /^(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?\\.)+(?:\\p{L}{2,63}|xn--[a-z\\d-]+)$/iu.test(text), email = (text) => {\n" +
    "  let at = text.lastIndexOf(\"@\");\n" +
    "  return at > 0 && at <= 64 && /^[^\\s@\"(),:;<>[\\]\\\\]+$/.test(text.slice(0, at)) && !/^\\.|\\.\\.|\\.$/.test(text.slice(0, at)) && domain(text.slice(at + 1));\n" +
    "}, VAT = { AT: \"U\\\\d{8}\", BE: \"[01]\\\\d{9}\", BG: \"\\\\d{9,10}\", CY: \"\\\\d{8}[A-Z]\", CZ: \"\\\\d{8,10}\", DE: \"\\\\d{9}\", DK: \"\\\\d{8}\", EE: \"\\\\d{9}\", EL: \"\\\\d{9}\", ES: \"[A-Z\\\\d]\\\\d{7}[A-Z\\\\d]\", FI: \"\\\\d{8}\", FR: \"[A-HJ-NP-Z\\\\d]{2}\\\\d{9}\", GB: \"(?:\\\\d{9}|\\\\d{12}|(?:GD|HA)\\\\d{3})\", HR: \"\\\\d{11}\", HU: \"\\\\d{8}\", IE: \"(?:\\\\d{7}[A-Z]{1,2}|\\\\d[A-Z+*]\\\\d{5}[A-Z])\", IT: \"\\\\d{11}\", LT: \"(?:\\\\d{9}|\\\\d{12})\", LU: \"\\\\d{8}\", LV: \"\\\\d{11}\", MT: \"\\\\d{8}\", NL: \"\\\\d{9}B\\\\d{2}\", PL: \"\\\\d{10}\", PT: \"\\\\d{9}\", RO: \"\\\\d{2,10}\", SE: \"\\\\d{12}\", SI: \"\\\\d{8}\", SK: \"\\\\d{10}\", XI: \"\\\\d{9}\" }, THROWAWAY = /* @__PURE__ */ new Set([\"mailinator.com\", \"guerrillamail.com\", \"10minutemail.com\", \"tempmail.com\", \"temp-mail.org\", \"yopmail.com\", \"trashmail.com\", \"sharklasers.com\", \"getnada.com\", \"dispostable.com\", \"maildrop.cc\", \"throwawaymail.com\", \"fakeinbox.com\", \"mintemail.com\", \"mohmal.com\", \"emailondeck.com\"]), KINDS = {\n" +
    "  // Money and tax.\n" +
    "  iban: { tight: !0, form: /^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/, check: ibanIsRight },\n" +
    "  card: { tight: !0, form: /^(?:4\\d{12}(?:\\d{3}){0,2}|5[1-5]\\d{14}|2[2-7]\\d{14}|3[47]\\d{13}|6\\d{15,18}|3(?:0[0-5]|[68]\\d)\\d{11}|35\\d{14}|9792\\d{12})$/, check: luhn },\n" +
    "  isin: { tight: !0, form: /^[A-Z]{2}[A-Z\\d]{9}\\d$/, check: isin },\n" +
    "  gstin: { tight: !0, form: /^\\d{2}[A-Z]{5}\\d{4}[A-Z][A-Z\\d]Z[A-Z\\d]$/, check: gstin },\n" +
    "  cnpj: { tight: !0, form: /^\\d{14}$/, check: cnpj },\n" +
    "  cpf: { tight: !0, form: /^\\d{11}$/, check: cpf },\n" +
    "  aadhaar: { tight: !0, form: /^[2-9]\\d{11}$/, check: verhoeff },\n" +
    "  \"vat number\": { tight: !0, form: (text) => new RegExp(`^${VAT[text.slice(0, 2)] ?? \"(?!)\"}$`).test(text.slice(2)) },\n" +
    "  pan: { tight: !0, form: /^[A-Z]{3}[ABCFGHLJPT][A-Z]\\d{4}[A-Z]$/ },\n" +
    "  cnic: { form: /^\\d{5}-\\d{7}-\\d$/ },\n" +
    "  \"us routing number\": { form: /^\\d{9}$/, check: (text) => (3 * weighed(text, [1, 0, 0, 1, 0, 0, 1]) + 7 * weighed(text, [0, 1, 0, 0, 1, 0, 0, 1]) + weighed(text, [0, 0, 1, 0, 0, 1, 0, 0, 1])) % 10 === 0, weak: !0 },\n" +
    "  bic: { form: (text) => /^[A-Z]{4}[A-Z]{2}[A-Z\\d]{2}(?:[A-Z\\d]{3})?$/.test(text) && named(\"region\", text.slice(4, 6)), weak: !0 },\n" +
    "  // Things.\n" +
    "  isbn: { tight: !0, form: /^(?:\\d{9}[\\dX]|97[89]\\d{10})$/, check: (text) => text.length === 10 ? isbn10(text) : barcode(text) },\n" +
    "  issn: { form: /^\\d{4}-\\d{3}[\\dX]$/, check: (text) => issn(text.replace(\"-\", \"\")) },\n" +
    "  barcode: { tight: !0, form: /^(?:\\d{8}|\\d{12,14})$/, check: barcode },\n" +
    "  imei: { tight: !0, form: /^\\d{15}$/, check: luhn },\n" +
    "  orcid: { form: /^(?:https:\\/\\/orcid\\.org\\/)?\\d{4}-\\d{4}-\\d{4}-\\d{3}[\\dX]$/, check: (text) => eleven(text.slice(-19).replace(/-/g, \"\")) },\n" +
    "  doi: { form: /^(?:https?:\\/\\/(?:dx\\.)?doi\\.org\\/|doi:)?10\\.\\d{4,9}\\/\\S+$/i },\n" +
    "  arxiv: { form: /^(?:arxiv:)?(?:\\d{2}(?:0[1-9]|1[0-2])\\.\\d{4,5}|[a-z-]+(?:\\.[A-Z]{2})?\\/\\d{7})(?:v\\d+)?$/i },\n" +
    "  // Computers.\n" +
    "  uuid: { form: /^[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}$/i },\n" +
    "  mac: { form: /^[\\da-f]{2}([:-])(?:[\\da-f]{2}\\1){4}[\\da-f]{2}$/i },\n" +
    "  ipv4: { form: ip4 },\n" +
    "  ipv6: { form: ip6 },\n" +
    "  \"private ip\": { form: (text) => ip4(text) ? /^(?:10|127|192\\.168|169\\.254|172\\.(?:1[6-9]|2\\d|3[01])|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\./.test(text) : ip6(text) && /^(?:f[cd]|fe[89ab]|::1$)/i.test(text) },\n" +
    "  email: { form: email },\n" +
    "  \"throwaway email\": { form: (text) => email(text) && THROWAWAY.has(text.slice(text.lastIndexOf(\"@\") + 1).toLowerCase()) },\n" +
    "  web: { form: (text) => {\n" +
    "    try {\n" +
    "      let url = new URL(text);\n" +
    "      return /^https?:$/.test(url.protocol) && (domain(url.hostname) || ip4(url.hostname) || url.hostname === \"localhost\");\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  domain: { form: domain },\n" +
    "  mime: { form: /^(?:application|audio|font|image|message|model|multipart|text|video)\\/[\\w.+-]+(?:;.*)?$/i },\n" +
    "  sha256: { form: /^[\\da-f]{64}$/i },\n" +
    "  sha1: { form: /^[\\da-f]{40}$/i },\n" +
    "  md5: { form: /^[\\da-f]{32}$/i },\n" +
    "  jwt: { form: (text) => {\n" +
    "    let [head = \"\", body = \"\", sign] = text.split(\".\");\n" +
    "    if (sign === void 0 || !/^[\\w-]+$/.test(head + body)) return !1;\n" +
    "    try {\n" +
    "      return typeof parsed(atob(head.replace(/-/g, \"+\").replace(/_/g, \"/\")))?.alg == \"string\";\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  ethereum: { form: /^0x[\\da-f]{40}$/i },\n" +
    "  bitcoin: { form: /^(?:bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/ },\n" +
    "  geojson: { form: (text) => {\n" +
    "    let read = parsed(text);\n" +
    "    return !!(read && typeof read == \"object\" && (read.type === \"FeatureCollection\" ? Array.isArray(read.features) : read.type === \"Feature\" ? \"geometry\" in read : /^(?:Multi)?(?:Point|LineString|Polygon)$/.test(String(read.type)) && Array.isArray(read.coordinates)));\n" +
    "  } },\n" +
    "  json: { form: (text) => /^\\s*[[{]/.test(text) && parsed(text) !== void 0 },\n" +
    "  colour: { form: /^#(?:[\\da-f]{3,4}|[\\da-f]{6}|[\\da-f]{8})$/i },\n" +
    "  version: { form: /^v?(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[\\da-z.-]+)?(?:\\+[\\da-z.-]+)?$/i },\n" +
    "  base64: { form: (text) => text.length >= 8 && text.length % 4 === 0 && /^[A-Za-z\\d+/]+={0,2}$/.test(text), weak: !0 },\n" +
    "  slug: { form: /^[a-z\\d]+(?:-[a-z\\d]+)*$/, weak: !0 },\n" +
    "  \"http status\": { form: /^[1-5]\\d\\d$/, weak: !0 },\n" +
    "  port: { form: (text) => /^\\d{1,5}$/.test(text) && Number(text) > 0 && Number(text) < 65536, weak: !0 },\n" +
    "  // The world.\n" +
    "  phone: { tight: !0, form: /^\\+[1-9]\\d{6,14}$/ },\n" +
    "  \"time zone\": { form: (text) => {\n" +
    "    if (!/^(?:UTC|[A-Z][\\w+-]+\\/[\\w+/-]+)$/.test(text)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.DateTimeFormat(\"en\", { timeZone: text }), !0;\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  country: { form: (text) => {\n" +
    "    if (!/^[A-Z]{2}$/.test(text) || /^(?:EU|EZ|UN|ZZ|QO|XA|XB)$/.test(text)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.Locale(`und-${text}`).region === text && named(\"region\", text);\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  }, weak: !0 },\n" +
    "  currency: { form: (text) => /^[A-Z]{3}$/.test(text) && Intl.supportedValuesOf(\"currency\").includes(text), weak: !0 },\n" +
    "  language: { form: (text) => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\\d{3}))?$/.test(text) && named(\"language\", text), weak: !0 },\n" +
    "  latitude: { form: (text) => /^-?\\d{1,2}(?:\\.\\d+)?$/.test(text) && Math.abs(Number(text)) <= 90, weak: !0 },\n" +
    "  longitude: { form: (text) => /^-?\\d{1,3}(?:\\.\\d+)?$/.test(text) && Math.abs(Number(text)) <= 180, weak: !0 },\n" +
    "  geohash: { form: /^(?=.*\\d)[\\db-hjkmnp-z]{5,12}$/, weak: !0 },\n" +
    "  roman: { form: /^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/, weak: !0 }\n" +
    "}, kindNames = Object.keys(KINDS), signs = (value, kind) => {\n" +
    "  let text = String(value ?? \"\").normalize(\"NFKC\").trim();\n" +
    "  return kind.tight ? text.replace(/[\\s.\\-/()]/g, \"\").toUpperCase() : text;\n" +
    "};\n" +
    "function checkKind(value, name) {\n" +
    "  let kind = Object.hasOwn(KINDS, name) ? KINDS[name] : void 0;\n" +
    "  if (!kind) throw new Error(`\\u201c${name}\\u201d is not a known kind. There are: ${kindNames.join(\", \")}.`);\n" +
    "  let text = signs(value, kind).slice(0, 1e5);\n" +
    "  return (typeof kind.form == \"function\" ? kind.form(text) : kind.form.test(text)) ? !kind.check || kind.check(text) ? { ok: !0 } : { ok: !1, why: \"the check digit does not fit, so a letter or digit is wrong\" } : { ok: !1, why: `this is not the form of ${/^[aeio]/.test(name) ? \"an\" : \"a\"} ${name}` };\n" +
    "}\n" +
    "function whatIs(value) {\n" +
    "  let found = kindNames.filter((name) => checkKind(value, name).ok).map((name) => ({ kind: name, sure: !!KINDS[name].check, weak: KINDS[name].weak })), firm = found.filter((one) => !one.weak);\n" +
    "  return (firm.length ? firm : found).map(({ kind, sure }) => ({ kind, sure })).sort((a, b) => Number(b.sure) - Number(a.sure));\n" +
    "}\n" +
    "\n" +
    "var isEmpty = (value) => value == null || typeof value == \"string\" && value.trim() === \"\", asNumber = (value) => typeof value == \"number\" ? value : typeof value == \"string\" && /^\\s*[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?\\s*$/i.test(value) ? Number(value) : NaN, SURE = [\"iban\", \"gstin\", \"isin\", \"cnpj\", \"issn\", \"orcid\", \"uuid\", \"mac\", \"ipv4\", \"ethereum\", \"doi\"], DAY = /^\\d{4}-\\d{2}-\\d{2}(?:[T ]\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?:Z|[+-]\\d{2}:?\\d{2})?)?$/, isDay = (value) => typeof value == \"string\" && DAY.test(value) && !Number.isNaN(Date.parse(value.slice(0, 10))) && (/* @__PURE__ */ new Date(`${value.slice(0, 10)}T00:00:00Z`)).toISOString().startsWith(value.slice(0, 10)), TYPES = {\n" +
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
    "    let label = check.note ?? [check.column ?? check.columns?.join(\" + \"), check.is, check.type ?? check.pattern ?? check.list?.slice(0, 6).join(\", \") ?? check.other ?? check.table, check.least !== void 0 || check.most !== void 0 ? `${check.least ?? \"\\u2026\"} to ${check.most ?? \"\\u2026\"}` : check.value].filter((part) => part !== void 0 && part !== \"\").join(\" \"), none = (why) => ({ check: label, ok: null, tested: 0, wrong: 0, examples: [], why }), missing = [check.column, check.other, check.where?.column, ...check.is === \"columns\" ? [] : check.columns ?? []].filter((name) => name !== void 0 && !names.has(name) && !(check.is === \"in table\" && name === check.other));\n" +
    "    if (check.is === \"columns\") {\n" +
    "      let wanted = check.columns ?? [], left = wanted.filter((name) => !names.has(name)), extra = check.strict ? [...names].filter((name) => !wanted.includes(name)) : [];\n" +
    "      return { check: label, ok: !left.length && !extra.length, tested: wanted.length, wrong: left.length + extra.length, examples: [], ...left.length || extra.length ? { why: [left.length && `missing: ${left.join(\", \")}`, extra.length && `not expected: ${extra.join(\", \")}`].filter(Boolean).join(\"; \") } : {} };\n" +
    "    }\n" +
    "    if (check.is === \"rows\") {\n" +
    "      let ok = (check.value === void 0 || rows.length === Number(check.value)) && (check.least === void 0 || rows.length >= Number(check.least)) && (check.most === void 0 || rows.length <= Number(check.most));\n" +
    "      return { check: label, ok, tested: rows.length, wrong: 0, found: rows.length, examples: [] };\n" +
    "    }\n" +
    "    if (missing.length) return none(`there is no column \\u201c${missing[0]}\\u201d`);\n" +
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
    "          return test ? each(test) : kindNames.includes(check.type ?? \"\") ? each((value) => checkKind(value, check.type).ok) : none(`\\u201c${check.type}\\u201d is not a type; use ${[...Object.keys(TYPES), ...kindNames].join(\", \")}`);\n" +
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
    "          if (!other) return none(`there is no table \\u201c${check.table}\\u201d`);\n" +
    "          let field = check.other ?? column;\n" +
    "          if (!other.some((row) => field in row)) return none(`there is no column \\u201c${field}\\u201d in \\u201c${check.table}\\u201d`);\n" +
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
    "        case \"not future\": {\n" +
    "          let now = String(check.value ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));\n" +
    "          return each((value) => isDay(value) && String(value).slice(0, now.length) <= now);\n" +
    "        }\n" +
    "        case \"decimals\":\n" +
    "          return each((value) => {\n" +
    "            let text = String(value).trim();\n" +
    "            return Number.isFinite(asNumber(value)) && !/e/i.test(text) && (/\\.(\\d+)$/.exec(text)?.[1]?.length ?? 0) <= Number(check.most ?? 2);\n" +
    "          });\n" +
    "        case \"no gaps\": {\n" +
    "          let step = String(check.value ?? \"day\"), at = (value) => {\n" +
    "            let day = String(value).slice(0, 10);\n" +
    "            return step === \"month\" ? Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) : step === \"number\" ? asNumber(value) : Date.parse(day) / (step === \"week\" ? 6048e5 : 864e5);\n" +
    "          }, all = picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value));\n" +
    "          if (![\"day\", \"week\", \"month\", \"number\"].includes(step)) return none(\"value must be day, week, month or number\");\n" +
    "          if (!all.length || !all.every((value) => step === \"number\" ? Number.isInteger(asNumber(value)) : isDay(value))) return none(step === \"number\" ? \"not every value is a whole number\" : \"not every value is a date\");\n" +
    "          let first = Math.min(...all.slice(0, 5e4).map(at)), places = [...new Set(all.map((value) => step === \"week\" ? Math.round(at(value) - first) : at(value)))].sort((a, b) => a - b), gaps = [], left = 0;\n" +
    "          return places.forEach((place, index) => {\n" +
    "            let before = places[index - 1];\n" +
    "            before !== void 0 && place - before > 1 && (left += place - before - 1, gaps.length < most && gaps.push({ row: picked.findIndex(({ row }) => !isEmpty(row[column]) && (step === \"week\" ? Math.round(at(row[column]) - first) : at(row[column])) === place) + 1, value: `${place - before - 1} missing before this` }));\n" +
    "          }), { check: label, ok: !left, tested: places.length, wrong: left, examples: gaps };\n" +
    "        }\n" +
    "        case \"first digits\": {\n" +
    "          let digits = picked.map(({ row }) => Math.abs(asNumber(row[column]))).filter((value) => Number.isFinite(value) && value > 0).map((value) => Number(value.toExponential()[0]));\n" +
    "          if (digits.length < 300) return none(\"it needs at least 300 numbers\");\n" +
    "          let off = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => ({ digit, share: digits.filter((one) => one === digit).length / digits.length, usual: Math.log10(1 + 1 / digit) })), miss = off.reduce((sum, one) => sum + Math.abs(one.share - one.usual), 0) / 9;\n" +
    "          return { check: label, ok: miss <= Number(check.most ?? 0.015), tested: digits.length, wrong: 0, found: Number(miss.toFixed(4)), examples: [], why: `${off.filter((one) => Math.abs(one.share - one.usual) > 0.02).map((one) => `${one.digit} begins ${(one.share * 100).toFixed(1)} percent of them, usually ${(one.usual * 100).toFixed(1)}`).join(\"; \") || \"as usual\"}. Only fits amounts that grew freely over several sizes; a difference is a reason to look and proves nothing` };\n" +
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
    "          return none(`\\u201c${check.is}\\u201d is not a check`);\n" +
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
    "    let distinct = new Set(values.map(key)), seen = values.slice(0, 200), known = (name) => seen.every((value) => typeof value == \"string\" && checkKind(value, name).ok) && values.filter((value) => checkKind(value, name).ok).length / values.length >= 0.97, type = SURE.find(known) ?? [\"whole\", \"number\", \"date\", \"email\", \"web\"].find((name) => values.filter(TYPES[name]).length / values.length >= 0.97);\n" +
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
    "}\n" +
    "function chiTail(value, freedom) {\n" +
    "  if (value <= 0) return 1;\n" +
    "  let a = freedom / 2, x = value / 2, logGamma = (z) => {\n" +
    "    let parts = [76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -5395239384953e-18], sum = 1.000000000190015;\n" +
    "    return parts.forEach((one, index) => {\n" +
    "      sum += one / (z + index + 1);\n" +
    "    }), -(z + 5.5) + (z + 0.5) * Math.log(z + 5.5) + Math.log(2.5066282746310007 * sum / z);\n" +
    "  }, front = Math.exp(-x + a * Math.log(x) - logGamma(a));\n" +
    "  if (x < a + 1) {\n" +
    "    let term = 1 / a, sum = term;\n" +
    "    for (let n = 1; n < 1e3 && term > sum * 1e-14; n += 1)\n" +
    "      term *= x / (a + n), sum += term;\n" +
    "    return Math.min(Math.max(1 - sum * front, 0), 1);\n" +
    "  }\n" +
    "  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;\n" +
    "  for (let n = 1; n < 1e3; n += 1) {\n" +
    "    let an = -n * (n - a);\n" +
    "    b += 2, d = 1 / (an * d + b || 1e-300), c = b + an / c || 1e-300;\n" +
    "    let step = d * c;\n" +
    "    if (h *= step, Math.abs(step - 1) < 1e-14) break;\n" +
    "  }\n" +
    "  return Math.min(Math.max(front * h, 0), 1);\n" +
    "}\n" +
    "function compareTables(before, after, columns) {\n" +
    "  let names = (rows) => [...new Set(rows.slice(0, 1e3).flatMap((row) => Object.keys(row)))], was = names(before), now = names(after), empty = (value) => value == null || value === \"\", round = (value) => Number(value.toPrecision(4)), both = (columns ?? was).filter((name) => was.includes(name) && now.includes(name)).map((column) => {\n" +
    "    let read = (rows) => rows.map((row) => row[column]).filter((value) => !empty(value)), a = read(before), b = read(after), gaps = (rows, full) => rows.length ? (rows.length - full.length) / rows.length * 100 : 0, base = { column, gapsBefore: round(gaps(before, a)), gapsNow: round(gaps(after, b)) }, isNumber = (value) => typeof value == \"number\" || typeof value == \"string\" && /^-?\\d+(?:\\.\\d+)?$/.test(value.trim()), more = base.gapsNow - base.gapsBefore > 5 ? [`more gaps: ${base.gapsBefore} to ${base.gapsNow} percent`] : [];\n" +
    "    if (a.length < 20 || b.length < 20) return { ...base, moved: more.length ? !0 : null, why: [...more, \"too few values to compare how they are spread\"] };\n" +
    "    if (a.every(isNumber) && b.every(isNumber)) {\n" +
    "      let x2 = a.map(Number).sort((p, q) => p - q), y2 = b.map(Number).sort((p, q) => p - q), i = 0, j = 0, gap = 0;\n" +
    "      for (; i < x2.length && j < y2.length; ) {\n" +
    "        let at = Math.min(x2[i], y2[j]);\n" +
    "        for (; i < x2.length && x2[i] === at; ) i += 1;\n" +
    "        for (; j < y2.length && y2[j] === at; ) j += 1;\n" +
    "        gap = Math.max(gap, Math.abs(i / x2.length - j / y2.length));\n" +
    "      }\n" +
    "      let size = Math.sqrt(x2.length * y2.length / (x2.length + y2.length)), t = (size + 0.12 + 0.11 / size) * gap, luck2 = 0;\n" +
    "      for (let k = 1; k <= 100; k += 1) luck2 += 2 * (-1) ** (k - 1) * Math.exp(-2 * k * k * t * t);\n" +
    "      luck2 = t < 0.2 ? 1 : Math.min(Math.max(luck2, 0), 1);\n" +
    "      let moved2 = luck2 < 0.01 && gap >= 0.1;\n" +
    "      return { ...base, test: \"Kolmogorov\\u2013Smirnov\", gap: round(gap), byLuck: round(luck2), middleBefore: round(quantile(x2, 0.5)), middleNow: round(quantile(y2, 0.5)), moved: moved2 || more.length > 0, why: [...more, ...moved2 ? [\"the numbers are spread differently\"] : []] };\n" +
    "    }\n" +
    "    let count = (list) => {\n" +
    "      let out = /* @__PURE__ */ new Map();\n" +
    "      for (let one of list) out.set(String(one), (out.get(String(one)) ?? 0) + 1);\n" +
    "      return out;\n" +
    "    }, x = count(a), y = count(b), kinds = /* @__PURE__ */ new Set([...x.keys(), ...y.keys()]);\n" +
    "    if (kinds.size > Math.min(a.length, b.length) / 5 || kinds.size < 2) {\n" +
    "      let fresh2 = [...y.keys()].filter((one) => !x.has(one));\n" +
    "      return { ...base, moved: more.length ? !0 : kinds.size < 2 ? !1 : null, why: [...more, ...kinds.size < 2 ? [] : [\"almost every value differs, so only gaps were compared\"]], ...kinds.size < 2 && fresh2.length ? { newValues: fresh2.slice(0, 5) } : {} };\n" +
    "    }\n" +
    "    let chi = 0, other = [0, 0], cells = 0, total = a.length + b.length, add = (p, q) => {\n" +
    "      for (let [seen, size] of [[p, a.length], [q, b.length]]) {\n" +
    "        let expected = (p + q) * size / total;\n" +
    "        chi += (seen - expected) ** 2 / expected;\n" +
    "      }\n" +
    "      cells += 1;\n" +
    "    };\n" +
    "    for (let kind of kinds) {\n" +
    "      let p = x.get(kind) ?? 0, q = y.get(kind) ?? 0;\n" +
    "      (p + q) * Math.min(a.length, b.length) / total < 5 ? other = [other[0] + p, other[1] + q] : add(p, q);\n" +
    "    }\n" +
    "    other[0] + other[1] && add(...other);\n" +
    "    let luck = cells > 1 ? chiTail(chi, cells - 1) : 1, strength = Math.sqrt(chi / total), fresh = [...y.keys()].filter((one) => !x.has(one)), moved = luck < 0.01 && strength >= 0.1;\n" +
    "    return { ...base, test: \"chi-square\", gap: round(strength), byLuck: round(luck), moved: moved || more.length > 0, why: [...more, ...moved ? [\"the values come in other shares\"] : []], ...fresh.length ? { newValues: fresh.slice(0, 5) } : {} };\n" +
    "  });\n" +
    "  return { rowsBefore: before.length, rowsNow: after.length, added: now.filter((name) => !was.includes(name)), removed: was.filter((name) => !now.includes(name)), columns: both, moved: both.filter((one) => one.moved).map((one) => one.column) };\n" +
    "}\n" },
  'xroga-forms': { global: 'xrogaForms', names: ["checkForm","formState"], body:
    "function dayNumber(day) {\n" +
    "  if (day == null) throw new Error(\"A date is missing. Write it as 2027-03-28.\");\n" +
    "  let found = /^(\\d{4})-(\\d{2})-(\\d{2})(?:$|T)/.exec(String(day)), at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;\n" +
    "  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`\\u201c${String(day)}\\u201d is not a date. Write it as 2027-03-28.`);\n" +
    "  return at / 864e5;\n" +
    "}\n" +
    "var dayText = (number) => new Date(number * 864e5).toISOString().slice(0, 10), addDays = (day, days) => dayText(dayNumber(day) + days);\n" +
    "\n" +
    "var text = (value) => value == null ? \"\" : String(value).trim(), folded = (value) => text(value).normalize(\"NFKD\").replace(/\\p{M}/gu, \"\").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, \" \").trim();\n" +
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
    "    case \"ends\":\n" +
    "      return list[0].endsWith(wanted);\n" +
    "    case \"above\":\n" +
    "      return compare() > 0;\n" +
    "    case \"at least\":\n" +
    "      return compare() >= 0;\n" +
    "    case \"at most\":\n" +
    "      return compare() <= 0;\n" +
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
    "      throw new Error(`\\u201c${String(rule.test)}\\u201d is not a test.`);\n" +
    "  }\n" +
    "}\n" +
    "\n" +
    "function ibanIsRight(iban) {\n" +
    "  let flat = iban.replace(/\\s/g, \"\").toUpperCase();\n" +
    "  if (!/^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/.test(flat)) return !1;\n" +
    "  let rest = 0;\n" +
    "  for (let letter of flat.slice(4) + flat.slice(0, 4)) for (let digit of String(parseInt(letter, 36))) rest = (rest * 10 + Number(digit)) % 97;\n" +
    "  return rest === 1;\n" +
    "}\n" +
    "\n" +
    "function checkDigit(digits) {\n" +
    "  return (10 - [...digits].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0) % 10) % 10;\n" +
    "}\n" +
    "\n" +
    "var luhn = (digits) => [...digits].reverse().reduce((sum, one, index) => {\n" +
    "  let twice = Number(one) * (index % 2 ? 2 : 1);\n" +
    "  return sum + (twice > 9 ? twice - 9 : twice);\n" +
    "}, 0) % 10 === 0, weighed = (digits, weights) => weights.reduce((sum, weight, index) => sum + weight * Number(digits[index]), 0), barcode = (digits) => checkDigit(digits.slice(0, -1)) === Number(digits.at(-1)), parsed = (text2) => {\n" +
    "  try {\n" +
    "    return JSON.parse(text2);\n" +
    "  } catch {\n" +
    "    return;\n" +
    "  }\n" +
    "}, verhoeff = (digits) => {\n" +
    "  let turn = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], flip = (a, b) => a < 5 ? b < 5 ? (a + b) % 5 : 5 + (a + b) % 5 : b < 5 ? 5 + (a - b + 5) % 5 : (a - b + 5) % 5;\n" +
    "  return [...digits].reverse().reduce((sum, one, index) => {\n" +
    "    let digit = Number(one);\n" +
    "    for (let step = index % 8; step > 0; step -= 1) digit = turn[digit];\n" +
    "    return flip(sum, digit);\n" +
    "  }, 0) === 0;\n" +
    "}, gstin = (text2) => {\n" +
    "  let signs2 = \"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ\", sum = [...text2.slice(0, 14)].reduce((held, one, index) => {\n" +
    "    let part = signs2.indexOf(one) * (index % 2 ? 2 : 1);\n" +
    "    return held + Math.floor(part / 36) + part % 36;\n" +
    "  }, 0);\n" +
    "  return signs2[(36 - sum % 36) % 36] === text2[14];\n" +
    "}, cpf = (text2) => !/^(\\d)\\1+$/.test(text2) && [9, 10].every((size) => Array.from({ length: size }, (_, index) => (size + 1 - index) * Number(text2[index])).reduce((a, b) => a + b, 0) * 10 % 11 % 10 === Number(text2[size])), cnpj = (text2) => !/^(\\d)\\1+$/.test(text2) && [12, 13].every((size) => {\n" +
    "  let rest = weighed(text2, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2].slice(13 - size)) % 11;\n" +
    "  return (rest < 2 ? 0 : 11 - rest) === Number(text2[size]);\n" +
    "}), isin = (text2) => luhn([...text2].map((one) => parseInt(one, 36)).join(\"\")), isbn10 = (text2) => (weighed(text2.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) + (text2[9] === \"X\" ? 10 : Number(text2[9]))) % 11 === 0, eleven = (text2) => {\n" +
    "  let sum = 0;\n" +
    "  for (let one of text2.slice(0, -1)) sum = (sum + Number(one)) * 2;\n" +
    "  let digit = (12 - sum % 11) % 11;\n" +
    "  return (digit === 10 ? \"X\" : String(digit)) === text2.at(-1);\n" +
    "}, issn = (text2) => {\n" +
    "  let rest = (11 - weighed(text2, [8, 7, 6, 5, 4, 3, 2]) % 11) % 11;\n" +
    "  return (rest === 10 ? \"X\" : String(rest)) === text2[7];\n" +
    "}, ip4 = (text2) => /^(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$/.test(text2), ip6 = (text2) => {\n" +
    "  if (!/^[\\da-f:.]+$/i.test(text2) || !text2.includes(\":\")) return !1;\n" +
    "  try {\n" +
    "    return new URL(`http://[${text2}]/`).hostname.length > 2;\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, named = (type, code) => {\n" +
    "  try {\n" +
    "    let found = new Intl.DisplayNames([\"en\"], { type, fallback: \"none\" }).of(code);\n" +
    "    return !!found && !/unknown|pseudo/i.test(found);\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, domain = (text2) => text2.length <= 253 && /^(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?\\.)+(?:\\p{L}{2,63}|xn--[a-z\\d-]+)$/iu.test(text2), email = (text2) => {\n" +
    "  let at = text2.lastIndexOf(\"@\");\n" +
    "  return at > 0 && at <= 64 && /^[^\\s@\"(),:;<>[\\]\\\\]+$/.test(text2.slice(0, at)) && !/^\\.|\\.\\.|\\.$/.test(text2.slice(0, at)) && domain(text2.slice(at + 1));\n" +
    "}, VAT = { AT: \"U\\\\d{8}\", BE: \"[01]\\\\d{9}\", BG: \"\\\\d{9,10}\", CY: \"\\\\d{8}[A-Z]\", CZ: \"\\\\d{8,10}\", DE: \"\\\\d{9}\", DK: \"\\\\d{8}\", EE: \"\\\\d{9}\", EL: \"\\\\d{9}\", ES: \"[A-Z\\\\d]\\\\d{7}[A-Z\\\\d]\", FI: \"\\\\d{8}\", FR: \"[A-HJ-NP-Z\\\\d]{2}\\\\d{9}\", GB: \"(?:\\\\d{9}|\\\\d{12}|(?:GD|HA)\\\\d{3})\", HR: \"\\\\d{11}\", HU: \"\\\\d{8}\", IE: \"(?:\\\\d{7}[A-Z]{1,2}|\\\\d[A-Z+*]\\\\d{5}[A-Z])\", IT: \"\\\\d{11}\", LT: \"(?:\\\\d{9}|\\\\d{12})\", LU: \"\\\\d{8}\", LV: \"\\\\d{11}\", MT: \"\\\\d{8}\", NL: \"\\\\d{9}B\\\\d{2}\", PL: \"\\\\d{10}\", PT: \"\\\\d{9}\", RO: \"\\\\d{2,10}\", SE: \"\\\\d{12}\", SI: \"\\\\d{8}\", SK: \"\\\\d{10}\", XI: \"\\\\d{9}\" }, THROWAWAY = /* @__PURE__ */ new Set([\"mailinator.com\", \"guerrillamail.com\", \"10minutemail.com\", \"tempmail.com\", \"temp-mail.org\", \"yopmail.com\", \"trashmail.com\", \"sharklasers.com\", \"getnada.com\", \"dispostable.com\", \"maildrop.cc\", \"throwawaymail.com\", \"fakeinbox.com\", \"mintemail.com\", \"mohmal.com\", \"emailondeck.com\"]), KINDS = {\n" +
    "  // Money and tax.\n" +
    "  iban: { tight: !0, form: /^[A-Z]{2}\\d{2}[A-Z\\d]{11,30}$/, check: ibanIsRight },\n" +
    "  card: { tight: !0, form: /^(?:4\\d{12}(?:\\d{3}){0,2}|5[1-5]\\d{14}|2[2-7]\\d{14}|3[47]\\d{13}|6\\d{15,18}|3(?:0[0-5]|[68]\\d)\\d{11}|35\\d{14}|9792\\d{12})$/, check: luhn },\n" +
    "  isin: { tight: !0, form: /^[A-Z]{2}[A-Z\\d]{9}\\d$/, check: isin },\n" +
    "  gstin: { tight: !0, form: /^\\d{2}[A-Z]{5}\\d{4}[A-Z][A-Z\\d]Z[A-Z\\d]$/, check: gstin },\n" +
    "  cnpj: { tight: !0, form: /^\\d{14}$/, check: cnpj },\n" +
    "  cpf: { tight: !0, form: /^\\d{11}$/, check: cpf },\n" +
    "  aadhaar: { tight: !0, form: /^[2-9]\\d{11}$/, check: verhoeff },\n" +
    "  \"vat number\": { tight: !0, form: (text2) => new RegExp(`^${VAT[text2.slice(0, 2)] ?? \"(?!)\"}$`).test(text2.slice(2)) },\n" +
    "  pan: { tight: !0, form: /^[A-Z]{3}[ABCFGHLJPT][A-Z]\\d{4}[A-Z]$/ },\n" +
    "  cnic: { form: /^\\d{5}-\\d{7}-\\d$/ },\n" +
    "  \"us routing number\": { form: /^\\d{9}$/, check: (text2) => (3 * weighed(text2, [1, 0, 0, 1, 0, 0, 1]) + 7 * weighed(text2, [0, 1, 0, 0, 1, 0, 0, 1]) + weighed(text2, [0, 0, 1, 0, 0, 1, 0, 0, 1])) % 10 === 0, weak: !0 },\n" +
    "  bic: { form: (text2) => /^[A-Z]{4}[A-Z]{2}[A-Z\\d]{2}(?:[A-Z\\d]{3})?$/.test(text2) && named(\"region\", text2.slice(4, 6)), weak: !0 },\n" +
    "  // Things.\n" +
    "  isbn: { tight: !0, form: /^(?:\\d{9}[\\dX]|97[89]\\d{10})$/, check: (text2) => text2.length === 10 ? isbn10(text2) : barcode(text2) },\n" +
    "  issn: { form: /^\\d{4}-\\d{3}[\\dX]$/, check: (text2) => issn(text2.replace(\"-\", \"\")) },\n" +
    "  barcode: { tight: !0, form: /^(?:\\d{8}|\\d{12,14})$/, check: barcode },\n" +
    "  imei: { tight: !0, form: /^\\d{15}$/, check: luhn },\n" +
    "  orcid: { form: /^(?:https:\\/\\/orcid\\.org\\/)?\\d{4}-\\d{4}-\\d{4}-\\d{3}[\\dX]$/, check: (text2) => eleven(text2.slice(-19).replace(/-/g, \"\")) },\n" +
    "  doi: { form: /^(?:https?:\\/\\/(?:dx\\.)?doi\\.org\\/|doi:)?10\\.\\d{4,9}\\/\\S+$/i },\n" +
    "  arxiv: { form: /^(?:arxiv:)?(?:\\d{2}(?:0[1-9]|1[0-2])\\.\\d{4,5}|[a-z-]+(?:\\.[A-Z]{2})?\\/\\d{7})(?:v\\d+)?$/i },\n" +
    "  // Computers.\n" +
    "  uuid: { form: /^[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}$/i },\n" +
    "  mac: { form: /^[\\da-f]{2}([:-])(?:[\\da-f]{2}\\1){4}[\\da-f]{2}$/i },\n" +
    "  ipv4: { form: ip4 },\n" +
    "  ipv6: { form: ip6 },\n" +
    "  \"private ip\": { form: (text2) => ip4(text2) ? /^(?:10|127|192\\.168|169\\.254|172\\.(?:1[6-9]|2\\d|3[01])|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\./.test(text2) : ip6(text2) && /^(?:f[cd]|fe[89ab]|::1$)/i.test(text2) },\n" +
    "  email: { form: email },\n" +
    "  \"throwaway email\": { form: (text2) => email(text2) && THROWAWAY.has(text2.slice(text2.lastIndexOf(\"@\") + 1).toLowerCase()) },\n" +
    "  web: { form: (text2) => {\n" +
    "    try {\n" +
    "      let url = new URL(text2);\n" +
    "      return /^https?:$/.test(url.protocol) && (domain(url.hostname) || ip4(url.hostname) || url.hostname === \"localhost\");\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  domain: { form: domain },\n" +
    "  mime: { form: /^(?:application|audio|font|image|message|model|multipart|text|video)\\/[\\w.+-]+(?:;.*)?$/i },\n" +
    "  sha256: { form: /^[\\da-f]{64}$/i },\n" +
    "  sha1: { form: /^[\\da-f]{40}$/i },\n" +
    "  md5: { form: /^[\\da-f]{32}$/i },\n" +
    "  jwt: { form: (text2) => {\n" +
    "    let [head = \"\", body = \"\", sign] = text2.split(\".\");\n" +
    "    if (sign === void 0 || !/^[\\w-]+$/.test(head + body)) return !1;\n" +
    "    try {\n" +
    "      return typeof parsed(atob(head.replace(/-/g, \"+\").replace(/_/g, \"/\")))?.alg == \"string\";\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  ethereum: { form: /^0x[\\da-f]{40}$/i },\n" +
    "  bitcoin: { form: /^(?:bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/ },\n" +
    "  geojson: { form: (text2) => {\n" +
    "    let read = parsed(text2);\n" +
    "    return !!(read && typeof read == \"object\" && (read.type === \"FeatureCollection\" ? Array.isArray(read.features) : read.type === \"Feature\" ? \"geometry\" in read : /^(?:Multi)?(?:Point|LineString|Polygon)$/.test(String(read.type)) && Array.isArray(read.coordinates)));\n" +
    "  } },\n" +
    "  json: { form: (text2) => /^\\s*[[{]/.test(text2) && parsed(text2) !== void 0 },\n" +
    "  colour: { form: /^#(?:[\\da-f]{3,4}|[\\da-f]{6}|[\\da-f]{8})$/i },\n" +
    "  version: { form: /^v?(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[\\da-z.-]+)?(?:\\+[\\da-z.-]+)?$/i },\n" +
    "  base64: { form: (text2) => text2.length >= 8 && text2.length % 4 === 0 && /^[A-Za-z\\d+/]+={0,2}$/.test(text2), weak: !0 },\n" +
    "  slug: { form: /^[a-z\\d]+(?:-[a-z\\d]+)*$/, weak: !0 },\n" +
    "  \"http status\": { form: /^[1-5]\\d\\d$/, weak: !0 },\n" +
    "  port: { form: (text2) => /^\\d{1,5}$/.test(text2) && Number(text2) > 0 && Number(text2) < 65536, weak: !0 },\n" +
    "  // The world.\n" +
    "  phone: { tight: !0, form: /^\\+[1-9]\\d{6,14}$/ },\n" +
    "  \"time zone\": { form: (text2) => {\n" +
    "    if (!/^(?:UTC|[A-Z][\\w+-]+\\/[\\w+/-]+)$/.test(text2)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.DateTimeFormat(\"en\", { timeZone: text2 }), !0;\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  } },\n" +
    "  country: { form: (text2) => {\n" +
    "    if (!/^[A-Z]{2}$/.test(text2) || /^(?:EU|EZ|UN|ZZ|QO|XA|XB)$/.test(text2)) return !1;\n" +
    "    try {\n" +
    "      return new Intl.Locale(`und-${text2}`).region === text2 && named(\"region\", text2);\n" +
    "    } catch {\n" +
    "      return !1;\n" +
    "    }\n" +
    "  }, weak: !0 },\n" +
    "  currency: { form: (text2) => /^[A-Z]{3}$/.test(text2) && Intl.supportedValuesOf(\"currency\").includes(text2), weak: !0 },\n" +
    "  language: { form: (text2) => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\\d{3}))?$/.test(text2) && named(\"language\", text2), weak: !0 },\n" +
    "  latitude: { form: (text2) => /^-?\\d{1,2}(?:\\.\\d+)?$/.test(text2) && Math.abs(Number(text2)) <= 90, weak: !0 },\n" +
    "  longitude: { form: (text2) => /^-?\\d{1,3}(?:\\.\\d+)?$/.test(text2) && Math.abs(Number(text2)) <= 180, weak: !0 },\n" +
    "  geohash: { form: /^(?=.*\\d)[\\db-hjkmnp-z]{5,12}$/, weak: !0 },\n" +
    "  roman: { form: /^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/, weak: !0 }\n" +
    "}, kindNames = Object.keys(KINDS), signs = (value, kind) => {\n" +
    "  let text2 = String(value ?? \"\").normalize(\"NFKC\").trim();\n" +
    "  return kind.tight ? text2.replace(/[\\s.\\-/()]/g, \"\").toUpperCase() : text2;\n" +
    "};\n" +
    "function checkKind(value, name) {\n" +
    "  let kind = Object.hasOwn(KINDS, name) ? KINDS[name] : void 0;\n" +
    "  if (!kind) throw new Error(`\\u201c${name}\\u201d is not a known kind. There are: ${kindNames.join(\", \")}.`);\n" +
    "  let text2 = signs(value, kind).slice(0, 1e5);\n" +
    "  return (typeof kind.form == \"function\" ? kind.form(text2) : kind.form.test(text2)) ? !kind.check || kind.check(text2) ? { ok: !0 } : { ok: !1, why: \"the check digit does not fit, so a letter or digit is wrong\" } : { ok: !1, why: `this is not the form of ${/^[aeio]/.test(name) ? \"an\" : \"a\"} ${name}` };\n" +
    "}\n" +
    "\n" +
    "function readNumber(value) {\n" +
    "  let text2 = String(value ?? \"\").trim().replace(/[\\u0660-\\u0669]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/[\\u06f0-\\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 1776)).replace(/[\\u0966-\\u096f]/g, (digit) => String(digit.charCodeAt(0) - 2406)).replace(\"\\u066b\", \".\").replace(/[\\u2212\\u2013]/g, \"-\").replace(/\\s/g, \"\"), part = /^(-?\\d+)\\/(\\d+)$/.exec(text2);\n" +
    "  return part ? Number(part[2]) ? Number(part[1]) / Number(part[2]) : NaN : /^-?\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?$/.test(text2) ? Number(text2.replace(/,/g, \"\")) : /^-?\\d*[.,]?\\d+$/.test(text2) ? Number(text2.replace(\",\", \".\")) : NaN;\n" +
    "}\n" +
    "\n" +
    "var empty = (value) => value == null || value === !1 || typeof value == \"string\" && !value.trim() || Array.isArray(value) && !value.length, fieldsOf = (rule) => \"all\" in rule ? rule.all.flatMap(fieldsOf) : \"any\" in rule ? rule.any.flatMap(fieldsOf) : \"not\" in rule ? fieldsOf(rule.not) : [rule.field.split(\".\")[0]], dated = (value, today) => typeof value == \"string\" ? value.replace(/^\\{today(?:([+-]\\d+))?\\}$/, (_, days) => addDays(today, Number(days ?? 0))) : Array.isArray(value) ? value.map((one) => dated(one, today)) : value, filled = (rule, today) => \"all\" in rule ? { all: rule.all.map((one) => filled(one, today)) } : \"any\" in rule ? { any: rule.any.map((one) => filled(one, today)) } : \"not\" in rule ? { not: filled(rule.not, today) } : { ...rule, value: dated(rule.value, today) }, isDay = (value) => {\n" +
    "  try {\n" +
    "    return dayNumber(value) >= 0 || !0;\n" +
    "  } catch {\n" +
    "    return !1;\n" +
    "  }\n" +
    "}, WORDS = { required: \"Please fill this in.\", number: \"Write a number.\", whole: \"Write a whole number.\", date: \"Write a date such as 2027-03-28.\", choice: \"Choose one of the answers.\", least: \"At least {least}.\", most: \"At most {most}.\", short: \"Write at least {least} characters.\", long: \"Write at most {most} characters.\", few: \"Choose at least {least}.\", many: \"Choose at most {most}.\", pattern: \"This is not in the right form.\", same: \"The two do not match.\", file: \"This kind of file is not taken.\", big: \"The file is larger than {most} MB.\", kind: \"Please check this: {why}.\" };\n" +
    "function checkForm(form) {\n" +
    "  let out = [], ids = /* @__PURE__ */ new Set(), pages = (form.pages ?? []).map((page) => page.id), known = new Set(form.fields.map((field) => field.id)), see = (at, rule) => {\n" +
    "    if (rule && typeof rule == \"object\") for (let name of fieldsOf(rule)) known.has(name) || out.push(`${at} asks about \\u201c${name}\\u201d, which is not in the form.`);\n" +
    "  };\n" +
    "  for (let field of form.fields)\n" +
    "    ids.has(field.id) && out.push(`Two fields are called \\u201c${field.id}\\u201d.`), ids.add(field.id), field.page && !pages.includes(field.page) && out.push(`\\u201c${field.id}\\u201d is on page \\u201c${field.page}\\u201d, which does not exist.`), /^choices?$/.test(field.kind ?? \"\") && !field.options?.length && out.push(`\\u201c${field.id}\\u201d has nothing to choose from.`), new Set(field.options?.map((one) => one.value)).size !== (field.options?.length ?? 0) && out.push(`\\u201c${field.id}\\u201d offers the same answer twice.`), field.sameAs && !known.has(field.sameAs) && out.push(`\\u201c${field.id}\\u201d must equal \\u201c${field.sameAs}\\u201d, which is not in the form.`), field.pattern && (field.pattern.length > 300 || /\\([^)]*[+*][^)]*\\)\\s*[+*{]/.test(field.pattern)) && out.push(`The pattern of \\u201c${field.id}\\u201d could take for ever.`), see(`\\u201c${field.id}\\u201d`, field.show), see(`\\u201c${field.id}\\u201d`, field.lock), see(`\\u201c${field.id}\\u201d`, field.required), field.options?.forEach((one) => see(`An answer of \\u201c${field.id}\\u201d`, one.show));\n" +
    "  if (new Set(pages).size !== pages.length && out.push(\"Two pages have the same name.\"), form.pages?.forEach((page, index) => {\n" +
    "    see(`Page \\u201c${page.id}\\u201d`, page.show);\n" +
    "    for (let step of page.next ?? [])\n" +
    "      see(`Page \\u201c${page.id}\\u201d`, step.when), step.to !== \"end\" && pages.indexOf(step.to) <= index && out.push(pages.includes(step.to) ? `Page \\u201c${page.id}\\u201d goes back to \\u201c${step.to}\\u201d, so the form might never end.` : `Page \\u201c${page.id}\\u201d goes to \\u201c${step.to}\\u201d, which does not exist.`);\n" +
    "  }), form.routes?.forEach((route) => see(`The way to \\u201c${route.to}\\u201d`, route.when)), !out.length) try {\n" +
    "    formState(form, {});\n" +
    "  } catch (error) {\n" +
    "    out.push(error.message);\n" +
    "  }\n" +
    "  return out;\n" +
    "}\n" +
    "function formState(form, given, options = {}) {\n" +
    "  let today = options.today ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), pages = form.pages?.length ? form.pages : [{ id: \"\" }], fields = new Map(form.fields.map((field) => [field.id, field])), seen = /* @__PURE__ */ new Map(), asking = [], holds = (rule) => matches(Object.fromEntries([...new Set(fieldsOf(rule))].map((name) => [name, fields.has(name) && shown(name) ? given[name] : void 0])), filled(rule, today)), way = (until) => {\n" +
    "    let out = [];\n" +
    "    for (let at = 0; at < pages.length; ) {\n" +
    "      let page2 = pages[at];\n" +
    "      if (page2.show && !holds(page2.show)) {\n" +
    "        if (page2.id === until) return out;\n" +
    "        at += 1;\n" +
    "        continue;\n" +
    "      }\n" +
    "      if (out.push(page2.id), page2.id === until) return out;\n" +
    "      let step = page2.next?.find((one) => !one.when || holds(one.when));\n" +
    "      if (step?.to === \"end\") return out;\n" +
    "      let to = step ? pages.findIndex((one) => one.id === step.to) : at + 1;\n" +
    "      if (to <= at) throw new Error(`Page \\u201c${page2.id}\\u201d cannot go to \\u201c${step.to}\\u201d.`);\n" +
    "      at = to;\n" +
    "    }\n" +
    "    return out;\n" +
    "  };\n" +
    "  function shown(id) {\n" +
    "    let known = seen.get(id);\n" +
    "    if (known !== void 0) return known;\n" +
    "    if (asking.includes(id)) throw new Error(`${[...asking.slice(asking.indexOf(id)), id].join(\" \\u2192 \")}: these fields wait for each other.`);\n" +
    "    asking.push(id);\n" +
    "    let field = fields.get(id), page2 = field.page ?? pages[0].id, found = way(page2).includes(page2) && (!field.show || holds(field.show));\n" +
    "    return asking.pop(), seen.set(id, found), found;\n" +
    "  }\n" +
    "  let answers = {}, problems = [], points = 0, asked = 0, done = 0, rows = form.fields.map((field) => {\n" +
    "    if (!shown(field.id)) return { id: field.id, shown: !1, required: !1, locked: !1 };\n" +
    "    let required = typeof field.required == \"object\" ? holds(field.required) : !!field.required, locked = field.lock ? holds(field.lock) : !1, choices = field.options?.filter((one) => !one.show || holds(one.show)), kind = field.kind ?? \"text\", wrong = (is, more = {}) => {\n" +
    "      problems.push({ field: field.id, is, text: field.say && is !== \"required\" ? field.say : (form.words?.[is] ?? WORDS[is]).replace(/\\{(\\w+)\\}/g, (_, name) => String({ least: field.least, most: field.most, ...more }[name] ?? \"\")) });\n" +
    "    }, value = locked && options.before ? options.before[field.id] : given[field.id], row = { id: field.id, shown: !0, required, locked, ...choices ? { options: choices.map((one) => one.value) } : {} };\n" +
    "    if (kind === \"note\") return row;\n" +
    "    if (asked += 1, empty(value) && !(value === !1 && kind === \"yes or no\" && !required))\n" +
    "      return required && !locked && wrong(\"required\"), row;\n" +
    "    done += 1, typeof value == \"string\" && (value = value.trim());\n" +
    "    let least = dated(field.least, today), most = dated(field.most, today), within = (size, low, high) => {\n" +
    "      least !== void 0 && size < Number(least) ? wrong(low) : most !== void 0 && size > Number(most) && wrong(high);\n" +
    "    };\n" +
    "    if (kind === \"number\") {\n" +
    "      let read = typeof value == \"number\" ? value : readNumber(value);\n" +
    "      Number.isFinite(read) ? (value = read, field.whole && !Number.isInteger(read) ? wrong(\"whole\") : within(read, \"least\", \"most\")) : wrong(\"number\");\n" +
    "    } else if (kind === \"date\") {\n" +
    "      let day = String(value);\n" +
    "      isDay(day) ? least !== void 0 && day < String(least) ? wrong(\"least\", { least }) : most !== void 0 && day > String(most) && wrong(\"most\", { most }) : wrong(\"date\");\n" +
    "    } else if (kind === \"choice\" || kind === \"choices\") {\n" +
    "      let picked = [...new Set((Array.isArray(value) ? value : [value]).map(String))];\n" +
    "      value = kind === \"choice\" ? picked[0] : picked, kind === \"choice\" && picked.length > 1 || !field.other && picked.some((one) => !choices?.some((option) => option.value === one)) ? wrong(\"choice\") : (kind === \"choices\" && within(picked.length, \"few\", \"many\"), points += (choices ?? []).filter((one) => picked.includes(one.value)).reduce((sum, one) => sum + (one.points ?? 0), 0));\n" +
    "    } else if (kind === \"yes or no\") value = value === !0 || /^(?:true|yes|on|1)$/i.test(String(value));\n" +
    "    else if (kind === \"file\") for (let file of Array.isArray(value) ? value : [value])\n" +
    "      field.accept && !field.accept.some((one) => one.startsWith(\".\") ? file.name?.toLowerCase().endsWith(one.toLowerCase()) : one.endsWith(\"/*\") ? file.type?.startsWith(one.slice(0, -1)) : file.type === one) ? wrong(\"file\") : field.mostMb !== void 0 && !(Number(file.size) <= field.mostMb * 1048576) && wrong(\"big\", { most: field.mostMb });\n" +
    "    else {\n" +
    "      if (kind !== \"text\") {\n" +
    "        let read = checkKind(value, kind);\n" +
    "        read.ok || wrong(\"kind\", { why: read.why });\n" +
    "      }\n" +
    "      let size = [...String(value)].length;\n" +
    "      (least !== void 0 || most !== void 0) && within(size, \"short\", \"long\"), field.pattern && !new RegExp(`^(?:${field.pattern})$`, \"u\").test(String(value).slice(0, 5e3)) && wrong(\"pattern\");\n" +
    "    }\n" +
    "    return field.sameAs && shown(field.sameAs) && String(given[field.sameAs] ?? \"\").trim() !== String(value) && wrong(\"same\"), answers[field.id] = value, row;\n" +
    "  }), path = way(), ready = !problems.length, page = (problem) => fields.get(problem.field).page ?? pages[0].id, result = form.results && [...form.results].sort((a, b) => b.from - a.from).find((one) => points >= one.from), answered = (rule) => matches(answers, filled(rule, today));\n" +
    "  return { fields: rows, pages: path, answers, problems, ready, progress: asked ? Number((done / asked).toFixed(2)) : 1, points, ...ready ? {} : { firstPage: path.find((one) => problems.some((problem) => page(problem) === one)) }, ...result ? { result: { id: result.id, ...result.text ? { text: result.text } : {} } } : {}, ...form.routes ? { to: form.routes.find((route) => !route.when || answered(route.when))?.to ?? null } : {} };\n" +
    "}\n" },
  'xroga-offline': { global: 'xrogaOffline', names: ["createOffline","createSharedText","describeFile","deviceStore","joinChanges","makeRoom","moveInPieces"], body:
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
    "}\n" +
    "function createSharedText(who, saved = []) {\n" +
    "  if (!/^[\\w-]{1,40}$/.test(who)) throw new Error(\"Give this device a short name of letters and digits.\");\n" +
    "  let head = { id: \"\", count: 0, who: \"\", text: \"\", gone: !0 }, known = /* @__PURE__ */ new Map([[\"\", head]]), dead = /* @__PURE__ */ new Set(), waiting = /* @__PURE__ */ new Map(), log = /* @__PURE__ */ new Map(), count = 0, later = (a, b) => a.count > b.count || a.count === b.count && a.who > b.who, put = (op) => {\n" +
    "    let queue = [op];\n" +
    "    for (let one = queue.pop(); one; one = queue.pop()) {\n" +
    "      let cut = one.id.lastIndexOf(\".\"), name = one.id.slice(0, cut), first = Number(one.id.slice(cut + 1));\n" +
    "      if (one.text !== void 0) {\n" +
    "        if (known.has(one.id)) continue;\n" +
    "        let after = known.get(one.after ?? \"\");\n" +
    "        if (!after) {\n" +
    "          waiting.set(one.after, [...waiting.get(one.after) ?? [], one]);\n" +
    "          continue;\n" +
    "        }\n" +
    "        let at = after;\n" +
    "        for (let [index, text] of [...one.text].entries()) {\n" +
    "          let letter = { id: `${name}.${first + index}`, count: first + index, who: name, text, gone: dead.has(`${name}.${first + index}`) };\n" +
    "          for (; at.next && later(at.next, letter); ) at = at.next;\n" +
    "          letter.next = at.next, at.next = letter, known.set(letter.id, letter), at = letter, count = Math.max(count, letter.count);\n" +
    "          let held = waiting.get(letter.id);\n" +
    "          held && (waiting.delete(letter.id), queue.push(...held));\n" +
    "        }\n" +
    "      }\n" +
    "      for (let id of one.gone ?? []) {\n" +
    "        dead.add(id);\n" +
    "        let letter = known.get(id);\n" +
    "        letter && (letter.gone = !0);\n" +
    "      }\n" +
    "      Number.isFinite(first) && (count = Math.max(count, first));\n" +
    "    }\n" +
    "  }, letters = () => {\n" +
    "    let out = [];\n" +
    "    for (let at = head.next; at; at = at.next) at.gone || out.push(at);\n" +
    "    return out;\n" +
    "  }, add = (op) => {\n" +
    "    log.has(op.id) || (log.set(op.id, op), put(op));\n" +
    "  };\n" +
    "  return saved.forEach(add), {\n" +
    "    text: () => letters().map((letter) => letter.text).join(\"\"),\n" +
    "    ops: () => [...log.values()],\n" +
    "    apply: (ops) => ops.forEach(add),\n" +
    "    /** Tells what the text is now, after typing; gives back the ops to send. Only what differs is changed. */\n" +
    "    set(text) {\n" +
    "      let old = letters(), now = [...text], start = 0, end = 0;\n" +
    "      for (; start < old.length && start < now.length && old[start].text === now[start]; ) start += 1;\n" +
    "      for (; end < old.length - start && end < now.length - start && old[old.length - 1 - end].text === now[now.length - 1 - end]; ) end += 1;\n" +
    "      let gone = old.slice(start, old.length - end).map((letter) => letter.id), fresh = now.slice(start, now.length - end).join(\"\");\n" +
    "      if (!gone.length && !fresh) return [];\n" +
    "      let op = { id: `${who}.${count + 1}`, ...fresh ? { after: old[start - 1]?.id ?? \"\", text: fresh } : {}, ...gone.length ? { gone } : {} };\n" +
    "      return add(op), [op];\n" +
    "    },\n" +
    "    /** Where a cursor stands after others have typed: remember the letter before it, then ask for its place. */\n" +
    "    markAt: (place) => letters()[place - 1]?.id ?? \"\",\n" +
    "    placeOf(mark) {\n" +
    "      let place = 0, at = head.next;\n" +
    "      if (!mark) return 0;\n" +
    "      for (; at; at = at.next)\n" +
    "        if (at.gone || (place += 1), at.id === mark) return place;\n" +
    "      return place;\n" +
    "    }\n" +
    "  };\n" +
    "}\n" },
  'xroga-design': { global: 'xrogaDesign', names: ["addPoint","alignLayers","arrange","bounds","createDesign","findLayer","flattenPath","joinLayers","joinShapes","layerPath","movePoint","readPath","readTokens","removePoint","resize","snap","toCss","toPrototype","toSvg","tokenValue","tokensCss","walk","writePath","writeTokens"], body:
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
    "    if (path.includes(name)) throw new Error(`${[...path, name].join(\" \\u2192 \")}: a name cannot stand for itself.`);\n" +
    "    let own = (design.theme ? design.themes?.[design.theme]?.[name] : void 0) ?? design.tokens[name];\n" +
    "    if (own === void 0) throw new Error(`There is no \\u201c${name}\\u201d among the shared values.`);\n" +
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
    "  return layer.children && !layer.flow && !layer.grid && (next.children = layer.children.map((child) => {\n" +
    "    let [x, cw] = fit(child.pinX, child.x, child.w, layer.w, next.w), [y, ch] = fit(child.pinY, child.y, child.h, layer.h, next.h);\n" +
    "    return { ...resize(child, cw, ch), x: round(x), y: round(y) };\n" +
    "  })), next;\n" +
    "}\n" +
    "var pads = (flow) => Array.isArray(flow.padding) ? flow.padding : Array(4).fill(flow.padding ?? 0), areaCells = (grid) => {\n" +
    "  let out = /* @__PURE__ */ new Map();\n" +
    "  return (grid.areas ?? []).forEach((line, row) => line.trim().split(/\\s+/).forEach((name, column) => {\n" +
    "    if (/^\\.+$/.test(name)) return;\n" +
    "    let found = out.get(name);\n" +
    "    found ? (found.across = Math.max(found.across, column + 2 - found.column), found.down = Math.max(found.down, row + 2 - found.row)) : out.set(name, { column: column + 1, row: row + 1, across: 1, down: 1 });\n" +
    "  })), out;\n" +
    "};\n" +
    "function arrangeGrid(layer) {\n" +
    "  let grid = layer.grid, [top, right, bottom, left] = pads(grid), [gapY, gapX] = Array.isArray(grid.gap) ? grid.gap : [Number(grid.gap ?? 0), Number(grid.gap ?? 0)], named = areaCells(grid), shown = layer.children.filter((child) => !child.hidden), count = grid.columns.length;\n" +
    "  if (!count) throw new Error(\"A grid needs at least one column.\");\n" +
    "  let taken = /* @__PURE__ */ new Set(), places = /* @__PURE__ */ new Map(), free = (column, row, across2, down) => {\n" +
    "    for (let r = row; r < row + down; r += 1) for (let c = column; c < column + across2; c += 1) if (c > count || taken.has(`${c},${r}`)) return !1;\n" +
    "    return !0;\n" +
    "  }, take = (child, column, row, across2, down) => {\n" +
    "    for (let r = row; r < row + down; r += 1) for (let c = column; c < column + across2; c += 1) taken.add(`${c},${r}`);\n" +
    "    places.set(child.id, { column, row, across: across2, down });\n" +
    "  }, want = (child) => (child.cell?.area ? named.get(child.cell.area) : void 0) ?? child.cell ?? {}, across = (child) => Math.min(want(child).across ?? 1, count);\n" +
    "  for (let child of shown) {\n" +
    "    let at = want(child);\n" +
    "    at.column && at.row && take(child, Math.min(at.column, count), at.row, Math.min(across(child), count - Math.min(at.column, count) + 1), at.down ?? 1);\n" +
    "  }\n" +
    "  for (let child of shown) if (!places.has(child.id)) {\n" +
    "    let at = want(child), down = at.down ?? 1;\n" +
    "    for (let cell = 0; ; cell += 1) {\n" +
    "      let column = cell % count + 1, row = Math.floor(cell / count) + 1;\n" +
    "      if (!(at.column && at.column !== column || at.row && at.row !== row && cell < 1e4 || !free(column, row, across(child), down))) {\n" +
    "        take(child, column, row, across(child), down);\n" +
    "        break;\n" +
    "      }\n" +
    "    }\n" +
    "  }\n" +
    "  let rowCount = Math.max(grid.rows?.length ?? 0, ...[...places.values()].map((at) => at.row + at.down - 1), 1), rows = Array.from({ length: rowCount }, (_, index) => grid.rows?.[index] ?? \"auto\"), sizes = (tracks, whole, gap, side, from, span, hug) => {\n" +
    "    let fit = tracks.map((track, index) => typeof track == \"number\" ? track : shown.reduce((most, child) => {\n" +
    "      let at = places.get(child.id);\n" +
    "      return at[from] === index + 1 && at[span] === 1 ? Math.max(most, child[side]) : most;\n" +
    "    }, 0)), share = tracks.map((track) => typeof track == \"string\" ? Number(/^([\\d.]+)fr$/.exec(track)?.[1] ?? 0) : 0), all = share.reduce((a, b) => a + b, 0);\n" +
    "    if (!all || hug) return fit;\n" +
    "    let left2 = Math.max(whole - gap * (tracks.length - 1) - fit.reduce((sum, one, index) => sum + (share[index] ? 0 : one), 0), 0);\n" +
    "    return fit.map((one, index) => share[index] ? left2 * share[index] / all : one);\n" +
    "  }, wide = sizes(grid.columns, layer.w - left - right, gapX, \"w\", \"column\", \"across\", !!layer.hugX), tall = sizes(rows, layer.h - top - bottom, gapY, \"h\", \"row\", \"down\", !!layer.hugY), edge = (list, gap, upTo) => list.slice(0, upTo).reduce((sum, one) => sum + one + gap, 0), children = layer.children.map((child) => {\n" +
    "    let at = places.get(child.id);\n" +
    "    if (!at) return child;\n" +
    "    let w = edge(wide, gapX, at.column - 1 + at.across) - edge(wide, gapX, at.column - 1) - gapX, h = edge(tall, gapY, at.row - 1 + at.down) - edge(tall, gapY, at.row - 1) - gapY;\n" +
    "    return { ...w !== child.w || h !== child.h ? arrange(resize(child, w, h)) : child, x: round(left + edge(wide, gapX, at.column - 1)), y: round(top + edge(tall, gapY, at.row - 1)) };\n" +
    "  });\n" +
    "  return { ...layer, children, ...layer.hugX ? { w: round(edge(wide, gapX, wide.length) - gapX + left + right) } : {}, ...layer.hugY ? { h: round(edge(tall, gapY, tall.length) - gapY + top + bottom) } : {} };\n" +
    "}\n" +
    "function arrange(layer) {\n" +
    "  let next = { ...layer, ...layer.children ? { children: layer.children.map(arrange) } : {} };\n" +
    "  if (next.grid && next.children) return arrangeGrid(next);\n" +
    "  let flow = next.flow;\n" +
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
    "    if (!found) throw new Error(`There is no layer \\u201c${id}\\u201d.`);\n" +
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
    "      if (findLayer(design.layers, id)) throw new Error(`There is already a layer \\u201c${id}\\u201d.`);\n" +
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
    "      if (draft.components[name]) throw new Error(`There is already a component \\u201c${name}\\u201d.`);\n" +
    "      let { layer, list, at } = need(draft, id);\n" +
    "      draft.components[name] = copy(layer);\n" +
    "      let mark = (one) => ({ ...one, part: one.id, ...one.children ? { children: one.children.map(mark) } : {} });\n" +
    "      list[at] = { ...mark(layer), of: name };\n" +
    "    }),\n" +
    "    place(name, x, y, into) {\n" +
    "      let from = design.components[name];\n" +
    "      if (!from) throw new Error(`There is no component \\u201c${name}\\u201d.`);\n" +
    "      let layer = { ...fresh(copy(from), name), of: name, x, y };\n" +
    "      return edit((draft) => {\n" +
    "        (into ? need(draft, into).layer.children ??= [] : draft.layers).push(layer);\n" +
    "      }), layer.id;\n" +
    "    },\n" +
    "    /** Changes a component. Its copies follow, except where someone changed a copy by hand. */\n" +
    "    changeComponent: (name, change) => edit((draft) => {\n" +
    "      let before = draft.components[name];\n" +
    "      if (!before) throw new Error(`There is no component \\u201c${name}\\u201d.`);\n" +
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
    "  let found = id ? findLayer(design.layers, id) : void 0, roots = found ? [{ ...found.layer, x: 0, y: 0 }] : design.layers, box = roots.length ? bounds(roots) : { x: 0, y: 0, w: 1, h: 1 }, value = (one) => tokenValue(design, one), clips = [], number = (one, other = 0) => Number.isFinite(Number(one ?? other)) ? Number(one ?? other) : other, note = (text) => {\n" +
    "    let id2 = `c${clips.length}`;\n" +
    "    return clips.push(text(id2)), id2;\n" +
    "  }, blended = (blend, w, h) => note((id2) => {\n" +
    "    let stops = blend.stops.map((stop) => `<stop offset=\"${Math.min(Math.max(number(stop.at), 0), 1)}\" stop-color=\"${xml(value(stop.color))}\"/>`).join(\"\"), angle = number(blend.turn) * Math.PI / 180, long = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2, dx = Math.sin(angle) * long, dy = -Math.cos(angle) * long;\n" +
    "    return blend.kind === \"circle\" ? `<radialGradient id=\"${id2}\">${stops}</radialGradient>` : `<linearGradient id=\"${id2}\" gradientUnits=\"userSpaceOnUse\" x1=\"${round(w / 2 - dx)}\" y1=\"${round(h / 2 - dy)}\" x2=\"${round(w / 2 + dx)}\" y2=\"${round(h / 2 + dy)}\">${stops}</linearGradient>`;\n" +
    "  }), cornered = (w, h, [a, b, c, d]) => {\n" +
    "    let most = Math.min(1, w / Math.max(a + b, c + d, 1e-9), h / Math.max(a + d, b + c, 1e-9)), [p, q, r, s] = [a, b, c, d].map((one) => round(Math.max(one, 0) * most));\n" +
    "    return `M${p} 0H${round(w - q)}A${q} ${q} 0 0 1 ${w} ${q}V${round(h - r)}A${r} ${r} 0 0 1 ${round(w - r)} ${h}H${s}A${s} ${s} 0 0 1 0 ${round(h - s)}V${p}A${p} ${p} 0 0 1 ${p} 0Z`;\n" +
    "  }, softened = (layer) => note((id2) => {\n" +
    "    let parts = [], over = [], under = [];\n" +
    "    layer.blur && parts.push(`<feGaussianBlur in=\"SourceGraphic\" stdDeviation=\"${number(layer.blur) / 2}\" result=\"own\"/>`), (layer.shadows ?? []).forEach((one, index) => {\n" +
    "      let grown = number(one.spread) ? `<feMorphology in=\"${one.inside ? \"back\" : \"SourceAlpha\"}${one.inside ? index : \"\"}\" operator=\"${number(one.spread) > 0 ? \"dilate\" : \"erode\"}\" radius=\"${Math.abs(number(one.spread))}\" result=\"g${index}\"/>` : \"\", from = grown ? `g${index}` : one.inside ? `back${index}` : \"SourceAlpha\";\n" +
    "      parts.push(`${one.inside ? `<feComponentTransfer in=\"SourceAlpha\" result=\"back${index}\"><feFuncA type=\"table\" tableValues=\"1 0\"/></feComponentTransfer>` : \"\"}${grown}<feGaussianBlur in=\"${from}\" stdDeviation=\"${number(one.blur) / 2}\"/><feOffset dx=\"${number(one.x)}\" dy=\"${number(one.y)}\" result=\"o${index}\"/><feFlood flood-color=\"${xml(value(one.color) ?? \"rgba(0,0,0,0.25)\")}\"/><feComposite in2=\"o${index}\" operator=\"in\"${one.inside ? ` result=\"p${index}\"/><feComposite in=\"p${index}\" in2=\"SourceAlpha\" operator=\"in\"` : \"\"} result=\"s${index}\"/>`), (one.inside ? over : under).push(`<feMergeNode in=\"s${index}\"/>`);\n" +
    "    });\n" +
    "    let reach = Math.max(0, number(layer.blur), ...(layer.shadows ?? []).map((one) => Math.max(Math.abs(number(one.x)), Math.abs(number(one.y))) + number(one.blur) + Math.max(number(one.spread), 0))) * 1.5 + 2;\n" +
    "    return `<filter id=\"${id2}\" filterUnits=\"userSpaceOnUse\" x=\"${round(-reach)}\" y=\"${round(-reach)}\" width=\"${round(layer.w + reach * 2)}\" height=\"${round(layer.h + reach * 2)}\" color-interpolation-filters=\"sRGB\">${parts.join(\"\")}<feMerge>${under.reverse().join(\"\")}<feMergeNode in=\"${layer.blur ? \"own\" : \"SourceGraphic\"}\"/>${over.reverse().join(\"\")}</feMerge></filter>`;\n" +
    "  }), draw = (layer) => {\n" +
    "    if (layer.hidden) return \"\";\n" +
    "    let fill = layer.blend?.stops.length ? `url(#${blended(layer.blend, layer.w, layer.h)})` : xml(value(layer.fill) ?? \"none\"), paint = `fill=\"${fill}\"${layer.line ? ` stroke=\"${xml(value(layer.line))}\" stroke-width=\"${Number(value(layer.lineWidth) ?? 1)}\"` : \"\"}`, place = `translate(${layer.x} ${layer.y})${layer.turn ? ` rotate(${layer.turn} ${layer.w / 2} ${layer.h / 2})` : \"\"}`, radius = Number(value(layer.radius) ?? 0), size = `width=\"${layer.w}\" height=\"${layer.h}\"`, body2 = \"\";\n" +
    "    if (layer.kind === \"box\" || layer.kind === \"board\") body2 = layer.corners ? `<path d=\"${cornered(layer.w, layer.h, layer.corners)}\" ${paint}/>` : `<rect ${size} rx=\"${radius}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"ellipse\") body2 = `<ellipse cx=\"${layer.w / 2}\" cy=\"${layer.h / 2}\" rx=\"${layer.w / 2}\" ry=\"${layer.h / 2}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"path\" && /^[MmLlHhVvCcSsQqTtAaZz\\d\\s.,+\\-eE]*$/.test(layer.d ?? \"\")) body2 = `<path d=\"${layer.d ?? \"\"}\" ${paint}/>`;\n" +
    "    else if (layer.kind === \"image\" && /^(?:data:image\\/(?:png|jpeg|webp|gif|avif);base64,|https:\\/\\/)/.test(layer.src ?? \"\")) {\n" +
    "      let crop = layer.crop && layer.crop.w > 0 && layer.crop.h > 0 ? layer.crop : void 0, shape = crop || radius || layer.corners ? note((id2) => `<clipPath id=\"${id2}\">${layer.corners ? `<path d=\"${cornered(layer.w, layer.h, layer.corners)}\"/>` : `<rect ${size} rx=\"${radius}\"/>`}</clipPath>`) : \"\", picture = `<image href=\"${xml(layer.src)}\" ${crop ? `x=\"${round(-crop.x * layer.w / crop.w)}\" y=\"${round(-crop.y * layer.h / crop.h)}\" width=\"${round(layer.w / crop.w)}\" height=\"${round(layer.h / crop.h)}\"` : size} preserveAspectRatio=\"${crop || layer.fit === \"stretch\" ? \"none\" : `xMidYMid ${layer.fit === \"contain\" ? \"meet\" : \"slice\"}`}\"/>`;\n" +
    "      body2 = shape ? `<g clip-path=\"url(#${shape})\">${picture}</g>` : picture;\n" +
    "    } else if (layer.kind === \"text\") {\n" +
    "      let px = Number(value(layer.size) ?? 16), align = layer.textAlign ?? \"left\", at = align === \"left\" ? 0 : align === \"center\" ? layer.w / 2 : layer.w;\n" +
    "      body2 = `<text font-size=\"${px}\" font-weight=\"${layer.weight ?? 400}\" font-family=\"${xml(value(layer.font) ?? \"sans-serif\")}\" text-anchor=\"${align === \"left\" ? \"start\" : align === \"center\" ? \"middle\" : \"end\"}\" fill=\"${layer.blend?.stops.length ? fill : xml(value(layer.fill) ?? \"#000\")}\">${(layer.text ?? \"\").split(`\n" +
    "`).map((line, index) => `<tspan x=\"${at}\" y=\"${round(px * 0.9 + index * px * (layer.leading ?? 1.3))}\">${xml(line) || \" \"}</tspan>`).join(\"\")}</text>`;\n" +
    "    }\n" +
    "    let cut = layer.mask && layer.children?.length ? layer.children[0] : void 0, inside = (cut ? layer.children.slice(1) : layer.children ?? []).map(draw).join(\"\");\n" +
    "    if (cut && inside) {\n" +
    "      let shape = draw({ ...cut, hidden: !1 });\n" +
    "      inside = `<g mask=\"url(#${note((id2) => `<mask id=\"${id2}\" style=\"mask-type:alpha\" maskUnits=\"userSpaceOnUse\" x=\"${cut.x}\" y=\"${cut.y}\" width=\"${cut.w}\" height=\"${cut.h}\">${shape}</mask>`)})\">${inside}</g>`;\n" +
    "    }\n" +
    "    inside && layer.kind === \"board\" && (inside = `<g clip-path=\"url(#${note((id2) => `<clipPath id=\"${id2}\">${layer.corners ? `<path d=\"${cornered(layer.w, layer.h, layer.corners)}\"/>` : `<rect ${size} rx=\"${radius}\"/>`}</clipPath>`)})\">${inside}</g>`);\n" +
    "    let soft = layer.blur || layer.shadows?.length ? ` filter=\"url(#${softened(layer)})\"` : \"\";\n" +
    "    return `<g transform=\"${place}\"${soft}${layer.opacity !== void 0 && layer.opacity < 1 ? ` opacity=\"${layer.opacity}\"` : \"\"}>${body2}${inside}</g>`;\n" +
    "  }, body = roots.map(draw).join(\"\");\n" +
    "  return `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"${box.x} ${box.y} ${box.w} ${box.h}\" width=\"${box.w}\" height=\"${box.h}\">${clips.length ? `<defs>${clips.join(\"\")}</defs>` : \"\"}${body}</svg>`;\n" +
    "}\n" +
    "var cssName = (name) => name.replace(/[^a-z\\d]+/gi, \"-\").replace(/^-|-$/g, \"\").toLowerCase();\n" +
    "function toCss(design, id) {\n" +
    "  let found = findLayer(design.layers, id);\n" +
    "  if (!found) throw new Error(`There is no layer \\u201c${id}\\u201d.`);\n" +
    "  let { layer, parent } = found, rules = [], share = (value, unit = \"\") => {\n" +
    "    let name = typeof value == \"string\" ? /^\\{([^{}]+)\\}$/.exec(value)?.[1] : void 0;\n" +
    "    if (name) return `var(--${cssName(name)})`;\n" +
    "    let read = tokenValue(design, value);\n" +
    "    return typeof read == \"number\" ? `${read}${unit}` : String(read).replace(/[;{}]/g, \"\");\n" +
    "  }, flow = layer.flow, side = { start: \"flex-start\", center: \"center\", end: \"flex-end\", between: \"space-between\", around: \"space-around\", stretch: \"stretch\" };\n" +
    "  if (parent?.grid) {\n" +
    "    let at = layer.cell;\n" +
    "    at?.area ? rules.push(`grid-area: ${cssName(at.area)}`) : at && rules.push(...at.column || at.across ? [`grid-column: ${at.column ?? \"auto\"} / span ${at.across ?? 1}`] : [], ...at.row || at.down ? [`grid-row: ${at.row ?? \"auto\"} / span ${at.down ?? 1}`] : []);\n" +
    "  } else parent && !parent.flow && rules.push(\"position: absolute\", `left: ${layer.x}px`, `top: ${layer.y}px`);\n" +
    "  if (parent?.flow && ((parent.flow.direction ?? \"row\") === \"row\" ? layer.growX : layer.growY) ? rules.push(\"flex: 1\") : layer.hugX || rules.push(`width: ${layer.w}px`), !layer.hugY && layer.kind !== \"text\" && rules.push(`height: ${layer.h}px`), (flow || layer.grid) && rules.push(\"box-sizing: border-box\"), flow ? rules.push(\"display: flex\", `flex-direction: ${flow.direction ?? \"row\"}`, `gap: ${flow.gap ?? 0}px`, `padding: ${pads(flow).map((pad) => `${pad}px`).join(\" \")}`, `justify-content: ${side[flow.justify ?? \"start\"]}`, `align-items: ${side[flow.align ?? \"start\"]}`, ...flow.wrap ? [\"flex-wrap: wrap\"] : []) : layer.children?.length && !parent && rules.push(\"position: relative\"), layer.grid) {\n" +
    "    let track = (one) => typeof one == \"number\" ? `${one}px` : /^(?:[\\d.]+fr|auto)$/.test(one) ? one : \"auto\", gap = layer.grid.gap;\n" +
    "    rules.push(\"display: grid\", \"place-content: start\", `grid-template-columns: ${layer.grid.columns.map(track).join(\" \")}`, ...layer.grid.rows?.length ? [`grid-template-rows: ${layer.grid.rows.map(track).join(\" \")}`] : [], ...layer.grid.areas?.length ? [`grid-template-areas: ${layer.grid.areas.map((line) => `\"${line.trim().split(/\\s+/).map((name) => /^\\.+$/.test(name) ? \".\" : cssName(name)).join(\" \")}\"`).join(\" \")}`] : [], `gap: ${Array.isArray(gap) ? gap.map((one) => `${one}px`).join(\" \") : `${Number(gap ?? 0)}px`}`, `padding: ${pads(layer.grid).map((pad) => `${pad}px`).join(\" \")}`);\n" +
    "  }\n" +
    "  let blend = layer.blend?.stops.length ? `${layer.blend.kind === \"circle\" ? \"radial-gradient(closest-side\" : `linear-gradient(${layer.blend.turn ?? 0}deg`}, ${layer.blend.stops.map((stop) => `${share(stop.color)} ${round(stop.at * 100)}%`).join(\", \")})` : \"\";\n" +
    "  if (blend ? rules.push(`background: ${blend}`, ...layer.kind === \"text\" ? [\"background-clip: text\", \"color: transparent\"] : []) : layer.fill && rules.push(`${layer.kind === \"text\" ? \"color\" : \"background\"}: ${share(layer.fill)}`), layer.line && rules.push(`border: ${share(layer.lineWidth ?? 1, \"px\")} solid ${share(layer.line)}`), layer.kind === \"ellipse\" ? rules.push(\"border-radius: 50%\") : layer.corners ? rules.push(`border-radius: ${layer.corners.map((one) => `${one}px`).join(\" \")}`) : layer.radius && rules.push(`border-radius: ${share(layer.radius, \"px\")}`), layer.kind === \"text\" && rules.push(`font-size: ${share(layer.size ?? 16, \"px\")}`, `font-weight: ${layer.weight ?? 400}`, `line-height: ${layer.leading ?? 1.3}`, ...layer.textAlign ? [`text-align: ${layer.textAlign}`] : []), layer.opacity !== void 0 && layer.opacity < 1 && rules.push(`opacity: ${layer.opacity}`), layer.shadows?.length) {\n" +
    "    let plainText = layer.kind === \"text\";\n" +
    "    rules.push(`${plainText ? \"text-shadow\" : \"box-shadow\"}: ${layer.shadows.filter((one) => !(plainText && one.inside)).map((one) => `${one.inside ? \"inset \" : \"\"}${one.x ?? 0}px ${one.y ?? 0}px ${one.blur ?? 0}px${plainText ? \"\" : ` ${one.spread ?? 0}px`} ${share(one.color ?? \"rgba(0,0,0,0.25)\")}`).join(\", \")}`);\n" +
    "  }\n" +
    "  return layer.blur && rules.push(`filter: blur(${layer.blur / 2}px)`), layer.glass && rules.push(`backdrop-filter: blur(${layer.glass / 2}px)`), layer.kind === \"image\" && rules.push(`object-fit: ${{ cover: \"cover\", contain: \"contain\", stretch: \"fill\" }[layer.fit ?? \"cover\"]}`), layer.turn && rules.push(`transform: rotate(${layer.turn}deg)`), `.${cssName(layer.name ?? layer.id) || \"layer\"} {\n" +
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
    "}\n" +
    "function readTokens(file) {\n" +
    "  let source;\n" +
    "  try {\n" +
    "    source = JSON.parse(file);\n" +
    "  } catch {\n" +
    "    throw new Error(\"This is not a token file: it is not valid JSON.\");\n" +
    "  }\n" +
    "  if (!source || typeof source != \"object\" || Array.isArray(source)) throw new Error(\"This is not a token file.\");\n" +
    "  let unread = [], plain = (value) => {\n" +
    "    if (typeof value == \"number\") return value;\n" +
    "    if (typeof value == \"string\") {\n" +
    "      let size = /^(-?[\\d.]+)(?:px)?$/.exec(value.trim());\n" +
    "      return size && Number.isFinite(Number(size[1])) ? Number(size[1]) : value.trim();\n" +
    "    }\n" +
    "    if (Array.isArray(value) && value.length && value.every((part) => typeof part == \"string\" || typeof part == \"number\")) return value.join(\", \");\n" +
    "    if (!value || typeof value != \"object\") return;\n" +
    "    let one = value;\n" +
    "    if (typeof one.value == \"number\" && typeof one.unit == \"string\") return one.unit === \"px\" ? one.value : `${one.value}${one.unit}`;\n" +
    "    if (typeof one.hex == \"string\") return one.hex + (typeof one.alpha == \"number\" && one.alpha < 1 ? Math.round(one.alpha * 255).toString(16).padStart(2, \"0\") : \"\");\n" +
    "    if (Array.isArray(one.components) && one.components.length === 3 && /^srgb$/i.test(String(one.colorSpace ?? \"srgb\"))) return `#${[...one.components, ...typeof one.alpha == \"number\" && one.alpha < 1 ? [one.alpha] : []].map((part) => Math.round(Math.min(Math.max(Number(part), 0), 1) * 255).toString(16).padStart(2, \"0\")).join(\"\")}`;\n" +
    "  }, read = (root) => {\n" +
    "    let out = {}, see = (group, path, depth) => {\n" +
    "      if (depth > 20) throw new Error(\"The groups lie too deep.\");\n" +
    "      for (let [name, value] of Object.entries(group)) {\n" +
    "        if (name.startsWith(\"$\") || !value || typeof value != \"object\") continue;\n" +
    "        let one = value, at = path ? `${path}.${name}` : name, given = \"$value\" in one ? one.$value : \"value\" in one && \"type\" in one ? one.value : void 0;\n" +
    "        if (given === void 0) {\n" +
    "          see(one, at, depth + 1);\n" +
    "          continue;\n" +
    "        }\n" +
    "        let found = Array.isArray(given) ? given.map(String).join(\", \") : plain(given);\n" +
    "        if (found !== void 0) {\n" +
    "          out[at] = found;\n" +
    "          continue;\n" +
    "        }\n" +
    "        let parts = Object.entries(given).map(([part, inside]) => [part, plain(inside)]).filter(([, inside]) => inside !== void 0);\n" +
    "        if (parts.length) for (let [part, inside] of parts) out[`${at}.${part}`] = inside;\n" +
    "        else unread.push(at);\n" +
    "      }\n" +
    "    };\n" +
    "    return see(root, \"\", 0), out;\n" +
    "  }, top = source, order = top.$metadata?.tokenSetOrder?.filter((name) => top[name]);\n" +
    "  if (!order?.length) return { tokens: read(top), themes: {}, unread };\n" +
    "  let tokens = {}, themes = {};\n" +
    "  for (let name of order) {\n" +
    "    let values = read(top[name]);\n" +
    "    Object.keys(values).some((one) => one in tokens) ? themes[name] = values : Object.assign(tokens, values);\n" +
    "  }\n" +
    "  for (let values of Object.values(themes)) for (let [name, value] of Object.entries(values)) tokens[name] ??= value;\n" +
    "  return { tokens, themes, unread };\n" +
    "}\n" +
    "function writeTokens(design) {\n" +
    "  let kind = (name) => {\n" +
    "    let value;\n" +
    "    try {\n" +
    "      value = tokenValue(design, `{${name}}`);\n" +
    "    } catch {\n" +
    "      return;\n" +
    "    }\n" +
    "    return typeof value == \"number\" ? /weight/i.test(name) ? \"fontWeight\" : /opacity|line-?height|leading|scale|ratio/i.test(name) ? \"number\" : \"dimension\" : /^(?:#[\\da-f]{3,8}|(?:rgb|hsl|oklch|oklab|lab|lch|color)a?\\()/i.test(value ?? \"\") ? \"color\" : /font|family/i.test(name) ? \"fontFamily\" : void 0;\n" +
    "  }, nest = (values) => {\n" +
    "    let root = /* @__PURE__ */ Object.create(null);\n" +
    "    for (let [name, value] of Object.entries(values)) {\n" +
    "      let path = name.split(\".\"), last = path.pop(), at = root;\n" +
    "      for (let part of path) at = at[part] ??= /* @__PURE__ */ Object.create(null);\n" +
    "      let type = kind(name);\n" +
    "      at[last] = { ...at[last], $value: type === \"dimension\" && typeof value == \"number\" ? { value, unit: \"px\" } : value, ...type ? { $type: type } : {} };\n" +
    "    }\n" +
    "    return root;\n" +
    "  }, themes = Object.entries(design.themes ?? {});\n" +
    "  return JSON.stringify(themes.length ? { base: nest(design.tokens), ...Object.fromEntries(themes.map(([name, values]) => [name, nest(values)])), $metadata: { tokenSetOrder: [\"base\", ...themes.map(([name]) => name)] } } : nest(design.tokens), null, 2);\n" +
    "}\n" +
    "\n" +
    "var round2 = (value) => Number(value.toFixed(3)) || 0;\n" +
    "function readPath(d) {\n" +
    "  let parts = d.match(/[a-z]|[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?/gi) ?? [], out = [], at = 0, x = 0, y = 0, line, mark = \"\", cubic, quad, isMark = (part) => part !== void 0 && /^[a-z]$/i.test(part), next = () => {\n" +
    "    let part = parts[at];\n" +
    "    if (part === void 0 || isMark(part)) throw new Error(\"This path is not complete.\");\n" +
    "    return at += 1, Number(part);\n" +
    "  }, start = () => (line || out.push(line = { points: [{ x, y }], closed: !1 }), line), curve = (a, b, to) => {\n" +
    "    let here = start();\n" +
    "    here.points.at(-1).out = a, here.points.push({ x: to[0], y: to[1], in: b }), [x, y] = to;\n" +
    "  }, flag = () => {\n" +
    "    let part = parts[at];\n" +
    "    if (part === void 0 || !/^[01]/.test(part)) throw new Error(\"This path is not complete.\");\n" +
    "    return part.length > 1 ? parts[at] = part.slice(1) : at += 1, part[0] === \"1\";\n" +
    "  };\n" +
    "  for (; at < parts.length; ) {\n" +
    "    if (isMark(parts[at]))\n" +
    "      mark = parts[at], at += 1;\n" +
    "    else if (!mark || /z/i.test(mark)) throw new Error(\"This path is not complete.\");\n" +
    "    let small = mark === mark.toLowerCase(), ox = small ? x : 0, oy = small ? y : 0, kind = mark.toUpperCase(), spot = () => {\n" +
    "      let a = next(), b = next();\n" +
    "      return [a + ox, b + oy];\n" +
    "    };\n" +
    "    if (\"CS\".includes(kind) || (cubic = void 0), \"QT\".includes(kind) || (quad = void 0), kind === \"M\")\n" +
    "      [x, y] = spot(), out.push(line = { points: [{ x, y }], closed: !1 }), mark = small ? \"l\" : \"L\";\n" +
    "    else if (kind === \"L\") {\n" +
    "      let here = start();\n" +
    "      [x, y] = spot(), here.points.push({ x, y });\n" +
    "    } else if (kind === \"H\") {\n" +
    "      let here = start();\n" +
    "      x = next() + ox, here.points.push({ x, y });\n" +
    "    } else if (kind === \"V\") {\n" +
    "      let here = start();\n" +
    "      y = next() + oy, here.points.push({ x, y });\n" +
    "    } else if (kind === \"C\" || kind === \"S\") {\n" +
    "      let a = kind === \"C\" ? spot() : cubic ? [2 * x - cubic[0], 2 * y - cubic[1]] : [x, y], b = spot(), to = spot();\n" +
    "      curve(a, b, to), cubic = b;\n" +
    "    } else if (kind === \"Q\" || kind === \"T\") {\n" +
    "      let middle = kind === \"Q\" ? spot() : quad ? [2 * x - quad[0], 2 * y - quad[1]] : [x, y], to = spot();\n" +
    "      curve([x + (middle[0] - x) * 2 / 3, y + (middle[1] - y) * 2 / 3], [to[0] + (middle[0] - to[0]) * 2 / 3, to[1] + (middle[1] - to[1]) * 2 / 3], to), quad = middle;\n" +
    "    } else if (kind === \"A\") {\n" +
    "      let rx = Math.abs(next()), ry = Math.abs(next()), turn = next() * Math.PI / 180, large = flag(), sweep = flag(), to = spot();\n" +
    "      if (!rx || !ry)\n" +
    "        start().points.push({ x: to[0], y: to[1] }), [x, y] = to;\n" +
    "      else for (let [a, b, end] of arc([x, y], rx, ry, turn, large, sweep, to)) curve(a, b, end);\n" +
    "    } else if (kind === \"Z\") {\n" +
    "      if (line) {\n" +
    "        line.closed = !0;\n" +
    "        let first = line.points[0], last = line.points.at(-1);\n" +
    "        line.points.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6 && (last.in && (first.in = last.in), line.points.pop()), x = first.x, y = first.y;\n" +
    "      }\n" +
    "      line = void 0;\n" +
    "    } else throw new Error(`\\u201c${mark}\\u201d is not a part of a path.`);\n" +
    "  }\n" +
    "  return out.filter((one) => one.points.length > 1);\n" +
    "}\n" +
    "function arc(from, rx, ry, turn, large, sweep, to) {\n" +
    "  let cos = Math.cos(turn), sin = Math.sin(turn), dx = (from[0] - to[0]) / 2, dy = (from[1] - to[1]) / 2, px = cos * dx + sin * dy, py = -sin * dx + cos * dy;\n" +
    "  if (!dx && !dy) return [];\n" +
    "  let grow = Math.sqrt(Math.max(px ** 2 / rx ** 2 + py ** 2 / ry ** 2, 1));\n" +
    "  rx *= grow, ry *= grow;\n" +
    "  let pull = (large === sweep ? -1 : 1) * Math.sqrt(Math.max((rx ** 2 * ry ** 2 - rx ** 2 * py ** 2 - ry ** 2 * px ** 2) / (rx ** 2 * py ** 2 + ry ** 2 * px ** 2), 0)), cx = pull * rx * py / ry, cy = -pull * ry * px / rx, mx = cos * cx - sin * cy + (from[0] + to[0]) / 2, my = sin * cx + cos * cy + (from[1] + to[1]) / 2, a = Math.atan2((py - cy) / ry, (px - cx) / rx), whole = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - a;\n" +
    "  sweep && whole < 0 && (whole += 2 * Math.PI), !sweep && whole > 0 && (whole -= 2 * Math.PI);\n" +
    "  let count = Math.max(Math.ceil(Math.abs(whole) / (Math.PI / 2) - 1e-9), 1), step = whole / count, reach = 4 / 3 * Math.tan(step / 4), put = (u, v) => [mx + cos * rx * u - sin * ry * v, my + sin * rx * u + cos * ry * v];\n" +
    "  return Array.from({ length: count }, (_, index) => {\n" +
    "    let p = a + step * index, q = p + step;\n" +
    "    return [put(Math.cos(p) - reach * Math.sin(p), Math.sin(p) + reach * Math.cos(p)), put(Math.cos(q) + reach * Math.sin(q), Math.sin(q) - reach * Math.cos(q)), index === count - 1 ? to : put(Math.cos(q), Math.sin(q))];\n" +
    "  });\n" +
    "}\n" +
    "function writePath(lines) {\n" +
    "  let n = (...values) => values.map(round2).join(\" \"), join = (a, b) => a.out || b.in ? `C${n(...a.out ?? [a.x, a.y], ...b.in ?? [b.x, b.y], b.x, b.y)}` : `L${n(b.x, b.y)}`;\n" +
    "  return lines.filter((line) => line.points.length > 1).map((line) => {\n" +
    "    let [first] = line.points;\n" +
    "    return `M${n(first.x, first.y)}${line.points.slice(1).map((point, index) => join(line.points[index], point)).join(\"\")}${line.closed ? `${line.points.at(-1).out || first.in ? join(line.points.at(-1), first) : \"\"}Z` : \"\"}`;\n" +
    "  }).join(\"\");\n" +
    "}\n" +
    "function movePoint(lines, line, point, to, what = \"point\", smooth = !1) {\n" +
    "  return lines.map((one, a) => a !== line ? one : { ...one, points: one.points.map((old, b) => {\n" +
    "    if (b !== point) return old;\n" +
    "    if (what === \"point\") {\n" +
    "      let dx = to.x - old.x, dy = to.y - old.y;\n" +
    "      return { x: to.x, y: to.y, ...old.in ? { in: [old.in[0] + dx, old.in[1] + dy] } : {}, ...old.out ? { out: [old.out[0] + dx, old.out[1] + dy] } : {} };\n" +
    "    }\n" +
    "    let other = what === \"in\" ? \"out\" : \"in\", next = { ...old, [what]: [to.x, to.y] }, opposite = old[other];\n" +
    "    if (smooth && opposite) {\n" +
    "      let long = Math.hypot(opposite[0] - old.x, opposite[1] - old.y), way = Math.hypot(to.x - old.x, to.y - old.y);\n" +
    "      way && (next[other] = [old.x - (to.x - old.x) / way * long, old.y - (to.y - old.y) / way * long]);\n" +
    "    }\n" +
    "    return next;\n" +
    "  }) });\n" +
    "}\n" +
    "function addPoint(lines, line, point, share = 0.5) {\n" +
    "  return lines.map((one, index) => {\n" +
    "    let a = one.points[point], b = one.points[point + 1] ?? (one.closed ? one.points[0] : void 0);\n" +
    "    if (index !== line || !a || !b) return one;\n" +
    "    let mix = (p, q) => [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share], points = one.points.map((old) => ({ ...old }));\n" +
    "    if (!a.out && !b.in) {\n" +
    "      let [x2, y2] = mix([a.x, a.y], [b.x, b.y]);\n" +
    "      return points.splice(point + 1, 0, { x: x2, y: y2 }), { ...one, points };\n" +
    "    }\n" +
    "    let p1 = a.out ?? [a.x, a.y], p2 = b.in ?? [b.x, b.y], q0 = mix([a.x, a.y], p1), q1 = mix(p1, p2), q2 = mix(p2, [b.x, b.y]), r0 = mix(q0, q1), r1 = mix(q1, q2), [x, y] = mix(r0, r1);\n" +
    "    return points[point].out = q0, points[(point + 1) % points.length].in = q2, points.splice(point + 1, 0, { x, y, in: r0, out: r1 }), { ...one, points };\n" +
    "  });\n" +
    "}\n" +
    "var removePoint = (lines, line, point) => lines.map((one, index) => index === line ? { ...one, points: one.points.filter((_, at) => at !== point) } : one).filter((one) => one.points.length > 1);\n" +
    "function layerPath(layer) {\n" +
    "  let { w, h } = layer;\n" +
    "  if (layer.kind === \"path\") return layer.d ?? \"\";\n" +
    "  if (layer.kind === \"ellipse\") return `M0 ${h / 2}A${w / 2} ${h / 2} 0 0 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 0 1 0 ${h / 2}Z`;\n" +
    "  let r = Math.min(Number(layer.radius ?? 0) || 0, w / 2, h / 2);\n" +
    "  return r ? `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : `M0 0H${w}V${h}H0Z`;\n" +
    "}\n" +
    "function flattenPath(lines, close = 0.1) {\n" +
    "  return lines.map((line) => {\n" +
    "    let out = [], points = line.closed ? [...line.points, line.points[0]] : line.points;\n" +
    "    return points.forEach((b, index) => {\n" +
    "      let a = points[index - 1];\n" +
    "      if (!a) {\n" +
    "        out.push([b.x, b.y]);\n" +
    "        return;\n" +
    "      }\n" +
    "      if (!a.out && !b.in) {\n" +
    "        out.push([b.x, b.y]);\n" +
    "        return;\n" +
    "      }\n" +
    "      let p1 = a.out ?? [a.x, a.y], p2 = b.in ?? [b.x, b.y], bend = Math.max(Math.hypot(a.x - 2 * p1[0] + p2[0], a.y - 2 * p1[1] + p2[1]), Math.hypot(p1[0] - 2 * p2[0] + b.x, p1[1] - 2 * p2[1] + b.y)), count = Math.min(Math.max(Math.ceil(Math.sqrt(0.75 * bend / close)), 1), 64);\n" +
    "      for (let step = 1; step <= count; step += 1) {\n" +
    "        let t = step / count, u = 1 - t;\n" +
    "        out.push([u ** 3 * a.x + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * b.x, u ** 3 * a.y + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * b.y]);\n" +
    "      }\n" +
    "    }), line.closed && out.pop(), out;\n" +
    "  });\n" +
    "}\n" +
    "function joinShapes(first, second, how) {\n" +
    "  let shapes = [first, second].map((d) => flattenPath(readPath(d)).filter((ring) => ring.length > 2)), snap2 = (value) => Math.round(value * 1e4) / 1e4, key = (p) => `${p[0]},${p[1]}`, edges = shapes.flatMap((rings2) => rings2.flatMap((ring) => ring.map((p, index) => [[snap2(p[0]), snap2(p[1])], [snap2(ring[(index + 1) % ring.length][0]), snap2(ring[(index + 1) % ring.length][1])]]))).filter(([a, b]) => key(a) !== key(b));\n" +
    "  if (edges.length > 6e3) throw new Error(\"These shapes have too many points to be joined.\");\n" +
    "  let cuts = edges.map(() => []), order = edges.map((_, index) => index).sort((a, b) => Math.min(edges[a][0][0], edges[a][1][0]) - Math.min(edges[b][0][0], edges[b][1][0])), on = (p, [a, b]) => {\n" +
    "    let dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy), along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long;\n" +
    "    return along > 0 && along < long && Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / long < 5e-4;\n" +
    "  };\n" +
    "  for (let i = 0; i < order.length; i += 1) {\n" +
    "    let m = order[i], e = edges[m], right = Math.max(e[0][0], e[1][0]);\n" +
    "    for (let j = i + 1; j < order.length; j += 1) {\n" +
    "      let n = order[j], f = edges[n];\n" +
    "      if (Math.min(f[0][0], f[1][0]) > right + 1e-3) break;\n" +
    "      if (Math.max(f[0][1], f[1][1]) < Math.min(e[0][1], e[1][1]) - 1e-3 || Math.min(f[0][1], f[1][1]) > Math.max(e[0][1], e[1][1]) + 1e-3) continue;\n" +
    "      let touched = !1;\n" +
    "      for (let p of f) on(p, e) && (cuts[m].push(p), touched = !0);\n" +
    "      for (let p of e) on(p, f) && (cuts[n].push(p), touched = !0);\n" +
    "      if (touched) continue;\n" +
    "      let [[ax, ay], [bx, by]] = e, [[cx, cy], [dx, dy]] = f, area = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);\n" +
    "      if (!area) continue;\n" +
    "      let s = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / area, t = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / area;\n" +
    "      if (s > 0 && s < 1 && t > 0 && t < 1) {\n" +
    "        let p = [snap2(ax + s * (bx - ax)), snap2(ay + s * (by - ay))];\n" +
    "        cuts[m].push(p), cuts[n].push(p);\n" +
    "      }\n" +
    "    }\n" +
    "  }\n" +
    "  let inside = (rings2, x, y) => {\n" +
    "    let odd = !1;\n" +
    "    for (let ring of rings2) for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {\n" +
    "      let [ax, ay] = ring[i], [bx, by] = ring[j];\n" +
    "      ay > y != by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax && (odd = !odd);\n" +
    "    }\n" +
    "    return odd;\n" +
    "  }, kept = (x, y) => {\n" +
    "    let a = inside(shapes[0], x, y), b = inside(shapes[1], x, y);\n" +
    "    return how === \"union\" ? a || b : how === \"intersect\" ? a && b : how === \"subtract\" ? a && !b : a !== b;\n" +
    "  }, seen = /* @__PURE__ */ new Set(), from = /* @__PURE__ */ new Map(), left = 0;\n" +
    "  edges.forEach(([a, b], index) => {\n" +
    "    let line = [a, ...cuts[index].sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1])), b];\n" +
    "    for (let at = 0; at + 1 < line.length; at += 1) {\n" +
    "      let p = line[at], q = line[at + 1], one = key(p), two = key(q);\n" +
    "      if (one === two) continue;\n" +
    "      let name = one < two ? `${one} ${two}` : `${two} ${one}`;\n" +
    "      if (seen.has(name)) continue;\n" +
    "      seen.add(name);\n" +
    "      let long = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / long * 2e-3, ny = (q[0] - p[0]) / long * 2e-3, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, here = kept(mx + nx, my + ny);\n" +
    "      if (here === kept(mx - nx, my - ny)) continue;\n" +
    "      let [s, e] = here ? [p, q] : [q, p];\n" +
    "      from.set(key(s), [...from.get(key(s)) ?? [], e]), left += 1;\n" +
    "    }\n" +
    "  });\n" +
    "  let rings = [];\n" +
    "  for (let start of from.keys()) for (; from.get(start)?.length; ) {\n" +
    "    let ring = [], at = start.split(\",\").map(Number);\n" +
    "    for (; left >= 0; ) {\n" +
    "      ring.push(at);\n" +
    "      let ways = from.get(key(at));\n" +
    "      if (!ways?.length || (at = ways.pop(), left -= 1, key(at) === start)) break;\n" +
    "    }\n" +
    "    let clean = ring.filter((p, index) => {\n" +
    "      let a = ring[(index + ring.length - 1) % ring.length], b = ring[(index + 1) % ring.length];\n" +
    "      return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6;\n" +
    "    });\n" +
    "    clean.length > 2 && rings.push({ closed: !0, points: clean.map(([x, y]) => ({ x, y })) });\n" +
    "  }\n" +
    "  return writePath(rings);\n" +
    "}\n" +
    "function joinLayers(layers, how, id) {\n" +
    "  if (layers.length < 2) throw new Error(\"Choose at least two shapes.\");\n" +
    "  let placed = (layer) => {\n" +
    "    let angle = (layer.turn ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), cx = layer.w / 2, cy = layer.h / 2, put = (x2, y2) => [layer.x + cx + (x2 - cx) * cos - (y2 - cy) * sin, layer.y + cy + (x2 - cx) * sin + (y2 - cy) * cos];\n" +
    "    return writePath(readPath(layerPath(layer)).map((line2) => ({ ...line2, points: line2.points.map((point) => {\n" +
    "      let [x2, y2] = put(point.x, point.y);\n" +
    "      return { x: x2, y: y2, ...point.in ? { in: put(...point.in) } : {}, ...point.out ? { out: put(...point.out) } : {} };\n" +
    "    }) })));\n" +
    "  }, d = layers.slice(1).reduce((sum, layer) => joinShapes(sum, placed(layer), how), placed(layers[0])), lines = readPath(d), all = lines.flatMap((line2) => line2.points);\n" +
    "  if (!all.length) throw new Error(\"Nothing is left of these shapes.\");\n" +
    "  let x = Math.min(...all.map((p) => p.x)), y = Math.min(...all.map((p) => p.y)), { fill, line, lineWidth, opacity, name } = layers[0];\n" +
    "  return { id, kind: \"path\", ...name ? { name } : {}, x: round2(x), y: round2(y), w: round2(Math.max(...all.map((p) => p.x)) - x), h: round2(Math.max(...all.map((p) => p.y)) - y), d: writePath(lines.map((one) => ({ ...one, points: one.points.map((p) => ({ x: p.x - x, y: p.y - y })) }))), ...fill ? { fill } : {}, ...line ? { line } : {}, ...lineWidth ? { lineWidth } : {}, ...opacity !== void 0 ? { opacity } : {} };\n" +
    "}\n" +
    "function toPrototype(design, links, options = {}) {\n" +
    "  let boards = design.layers.filter((layer) => layer.kind === \"board\" && !layer.hidden), problems = [], safe = (text) => String(text).replace(/[&<>\"']/g, (letter) => `&#${letter.charCodeAt(0)};`), start = options.start ?? boards[0]?.id;\n" +
    "  if (!boards.length || !boards.some((board) => board.id === start)) throw new Error(\"A prototype needs a board to start on.\");\n" +
    "  let reached = /* @__PURE__ */ new Set([start]), usable = links.filter((link) => {\n" +
    "    let act = link.do ?? \"go\", source = findLayer(design.layers, link.from);\n" +
    "    if (!source) problems.push(`There is no layer \\u201c${link.from}\\u201d.`);\n" +
    "    else if ((act === \"go\" || act === \"open over\") && !boards.some((board) => board.id === link.to)) problems.push(`The link from \\u201c${source.layer.name ?? link.from}\\u201d leads to no board.`);\n" +
    "    else if (act === \"address\" && !/^https:\\/\\//.test(link.to ?? \"\")) problems.push(`The address of \\u201c${source.layer.name ?? link.from}\\u201d must begin with https://.`);\n" +
    "    else return !0;\n" +
    "    return !1;\n" +
    "  }), home = (id) => boards.find((board) => board.id === id || findLayer(board.children ?? [], id));\n" +
    "  for (let more = !0; more; ) {\n" +
    "    more = !1;\n" +
    "    for (let link of usable) link.to && boards.some((one) => one.id === link.to) && reached.has(home(link.from)?.id ?? \"\") && !reached.has(link.to) && (reached.add(link.to), more = !0);\n" +
    "  }\n" +
    "  for (let board of boards) reached.has(board.id) || problems.push(`Nothing leads to \\u201c${board.name ?? board.id}\\u201d.`);\n" +
    "  let words = (layer) => {\n" +
    "    let found = layer.text ?? \"\";\n" +
    "    return found || walk(layer.children ?? [], (one) => {\n" +
    "      !found && one.text && (found = one.text);\n" +
    "    }), found || layer.name || layer.id;\n" +
    "  }, screens = boards.map((board) => {\n" +
    "    let mine = usable.filter((link) => home(link.from) === board && link.on !== \"after\"), wait = usable.find((link) => link.on === \"after\" && home(link.from) === board);\n" +
    "    return `<section id=\"s-${safe(board.id)}\" aria-label=\"${safe(board.name ?? board.id)}\" style=\"width:${board.w}px;height:${board.h}px\" hidden${wait ? ` data-wait='${safe(JSON.stringify({ ...wait, after: wait.after ?? 1e3 }))}'` : \"\"}>${toSvg(design, board.id).replace(\"<svg \", '<svg aria-hidden=\"true\" ').replace(/(id=\"|url\\(#)c(\\d)/g, `$1${board.id.replace(/[^\\w-]/g, \"_\")}-c$2`)}${mine.map((link) => {\n" +
    "      let { layer, x, y } = findLayer(design.layers, link.from), whole = layer.id === board.id;\n" +
    "      return `<button type=\"button\" data-link='${safe(JSON.stringify(link))}' aria-label=\"${safe(words(layer).slice(0, 80))}\" style=\"left:${whole ? 0 : round2(x - board.x)}px;top:${whole ? 0 : round2(y - board.y)}px;width:${layer.w}px;height:${layer.h}px\"></button>`;\n" +
    "    }).join(\"\")}</section>`;\n" +
    "  }).join(`\n" +
    "`), raw = (text) => text.replace(/~/g, \"<\");\n" +
    "  return { page: `${raw(`~!doctype html>\n" +
    "~html lang=\"en\">~head>~meta charset=\"utf-8\">~meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">~title>`)}${safe(options.title ?? \"Prototype\")}${raw(`~/title>~style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e7e7ea;overflow:auto}main{position:relative;transform-origin:top left}section{position:relative;overflow:hidden;background:#fff}section[hidden]{display:none}section.over{position:absolute;inset:0;margin:auto;z-index:2;box-shadow:0 0 0 100vmax #0007}section>svg{display:block}button{position:absolute;padding:0;border:0;background:none;cursor:pointer}button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}@keyframes fade{from{opacity:0}}@keyframes slide{from{transform:translateX(100%)}}@media (prefers-reduced-motion:reduce){section{animation:none!important}}~/style>~/head>~body>~main>\n" +
    "`)}${screens}${raw(`\n" +
    "~/main>~script>\n" +
    "(function(){var past=[],over=[],now,timer,at=function(id){return document.getElementById('s-'+id)};\n" +
    "function wide(){return document.documentElement.clientWidth}\n" +
    "function size(){var s=at(now),k=Math.min(wide()/s.offsetWidth,1),m=document.querySelector('main');m.style.transform=k~1?'scale('+k+')':'';m.style.width=s.offsetWidth+'px';m.style.marginRight=k~1?(wide()-s.offsetWidth)+'px':''}\n" +
    "function show(id,l){var s=at(id);s.hidden=false;s.style.animation=l&&l.move&&l.move!=='none'?l.move+' '+(Number(l.ms)||250)+'ms ease':'';clearTimeout(timer);if(s.dataset.wait){var w=JSON.parse(s.dataset.wait);timer=setTimeout(function(){act(w)},w.after)}var f=s.querySelector('button');if(f&&l)f.focus({preventScroll:true})}\n" +
    "function go(id,l,keep){over.splice(0).forEach(hide);if(now){at(now).hidden=true;if(!keep)past.push(now)}now=id;show(id,l);size()}\n" +
    "function hide(id){var s=at(id);s.hidden=true;s.classList.remove('over');s.removeAttribute('role')}\n" +
    "function act(l){var d=l.do||'go';if(d==='go')go(l.to,l);else if(d==='open over'){if(l.to!==now&&over.indexOf(l.to)~0){over.push(l.to);at(l.to).classList.add('over');at(l.to).setAttribute('role','dialog');show(l.to,l)}}else if(d==='close'){if(over.length)hide(over.pop())}else if(d==='back'){if(past.length)go(past.pop(),l,true)}else if(d==='address')open(l.to,'_blank','noopener')}\n" +
    "document.querySelectorAll('[data-link]').forEach(function(b){var l=JSON.parse(b.dataset.link);b.addEventListener('click',function(){act(l)});if(l.on==='hover')b.addEventListener('mouseenter',function(){act(l)})});\n" +
    "addEventListener('keydown',function(e){if(e.key==='Escape'&&over.length)hide(over.pop())});addEventListener('resize',size);go(`)}${JSON.stringify(start).replace(/</g, \"\\\\u003c\")}${raw(`)})();\n" +
    "~/script>~/body>~/html>\n" +
    "`)}`, problems };\n" +
    "}\n" },
};
