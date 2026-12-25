/**
 * Files that banks and tax offices use: statements read into plain lines (CAMT.053, MT940, OFX, QIF), and an invoice
 * written as UBL 2.1 for Peppol. Studied in Batch 7 (Odoo, Akaunting, Bigcapital, ERPNext); the code is Xroga's own.
 */
import { dayNumber } from './dates.js';
import { currencyDigits, fromMinor, roundWhole, toMinor } from './money.js';

export interface StatementLine { id: string; date: string; amount: number; text: string; party?: string; account?: string; ref?: string }
export interface Statement { kind: 'camt' | 'mt940' | 'ofx' | 'qif'; account?: string; currency?: string; opening?: number; closing?: number; lines: StatementLine[]; adds?: boolean; problems: string[] }
const plain = (text: string) => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Math.min(Number(code), 0x10ffff))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** The parts of XML with this name, whatever its prefix. Enough for statements, which never nest a name in itself. */
const parts = (xml: string, name: string): string[] => { const out: string[] = [], open = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>`, 'g'); for (let hit = open.exec(xml); hit; hit = open.exec(xml)) { const end = new RegExp(`</(?:[\\w-]+:)?${name}\\s*>`, 'g'); end.lastIndex = open.lastIndex; const stop = end.exec(xml); if (!stop) break; out.push(xml.slice(open.lastIndex, stop.index)); open.lastIndex = end.lastIndex; } return out; };
const part = (xml: string | undefined, ...path: string[]): string | undefined => path.reduce<string | undefined>((at, name) => (at === undefined ? undefined : parts(at, name)[0]), xml);
const text = (xml: string | undefined, ...path: string[]) => { const found = part(xml, ...path); return found === undefined ? undefined : plain(found.replace(/<[^>]+>/g, ' ')) || undefined; };
const day = (value: string): string => { const made = /^\d{8}/.test(value) ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : value.slice(0, 10); dayNumber(made); return made; };

export function readStatement(file: string, options: { currency?: string; dayFirst?: boolean } = {}): Statement {
  const source = file.replace(/^\uFEFF/, '');
  const read = /<(?:\w+:)?(?:BkToCstmrStmt|BkToCstmrAcctRpt)\b/.test(source) ? camt(source) : /^\s*(?:\{1:|:20:)|\n:60[FM]:/.test(source) ? mt940(source) : /<OFX>|OFXHEADER/i.test(source) ? ofx(source) : /^\s*!Type:/im.test(source) ? qif(source, options.dayFirst ?? false) : undefined;
  if (!read) throw new Error('This is not a CAMT.053, MT940, OFX or QIF statement. A CSV or Excel statement can be read as a table.');
  const currency = read.currency ?? options.currency ?? 'USD', used = new Map<string, number>();
  // Banks repeat a reference inside one file; a second one gets a number, so that no line is lost as a copy.
  for (const line of read.lines) { const seen = used.get(line.id) ?? 0; used.set(line.id, seen + 1); if (seen) line.id = `${line.id}#${seen + 1}`; }
  if (read.opening !== undefined && read.closing !== undefined) { read.adds = toMinor(read.opening, currency) + read.lines.reduce((sum, line) => sum + toMinor(line.amount, currency), 0) === toMinor(read.closing, currency); if (!read.adds) read.problems.push('The lines do not add up to the closing balance, so something is missing or could not be read.'); }
  return read;
}
function camt(source: string): Statement {
  const statements = [...parts(source, 'Stmt'), ...parts(source, 'Rpt')], out: Statement = { kind: 'camt', lines: [], problems: [] };
  if (statements.length > 1) out.problems.push(`The file holds ${statements.length} statements; the lines of all are here, without balances.`);
  for (const statement of statements) {
    out.account ??= text(statement, 'Acct', 'Id', 'IBAN') ?? text(statement, 'Acct', 'Id', 'Othr', 'Id');
    if (statements.length === 1) for (const balance of parts(statement, 'Bal')) {
      const code = text(balance, 'Tp', 'CdOrPrtry', 'Cd'), amount = Number(text(balance, 'Amt')) * (text(balance, 'CdtDbtInd') === 'DBIT' ? -1 : 1);
      if ((code === 'OPBD' || code === 'PRCD') && out.opening === undefined) out.opening = amount; if (code === 'CLBD') out.closing = amount;
    }
    for (const entry of parts(statement, 'Ntry')) {
      // A reversal has the opposite of its mark already in it, so only the mark decides the sign.
      const currency = /<(?:\w+:)?Amt\s[^>]*Ccy="([A-Z]{3})"/.exec(entry)?.[1], sign = text(entry, 'CdtDbtInd') === 'DBIT' ? -1 : 1, status = text(entry, 'Sts', 'Cd') ?? text(entry, 'Sts'), date = text(entry, 'BookgDt') ?? text(entry, 'ValDt');
      out.currency ??= currency;
      if (status === 'PDNG' || status === 'INFO') continue;
      const amount = Number(text(entry.replace(/<(?:\w+:)?NtryDtls\b[\s\S]*$/, ''), 'Amt')), details = parts(entry, 'TxDtls'), bank = text(entry, 'AcctSvcrRef') ?? text(entry, 'NtryRef');
      if (!date || !Number.isFinite(amount)) { out.problems.push('One line has no date or amount.'); continue; }
      const shares = details.map((one) => Number(text(one, 'Amt') ?? text(one, 'AmtDtls', 'TxAmt', 'Amt'))), split = details.length > 1 && shares.every(Number.isFinite) && shares.reduce((sum, one) => sum + toMinor(one, currency), 0) === toMinor(amount, currency);
      (split ? details : [details[0] ?? entry]).forEach((one, index) => {
        const who = sign > 0 ? part(one, 'RltdPties', 'Dbtr') : part(one, 'RltdPties', 'Cdtr'), party = text(who, 'Nm'), account = text(sign > 0 ? part(one, 'RltdPties', 'DbtrAcct') : part(one, 'RltdPties', 'CdtrAcct'), 'Id', 'IBAN'), end = text(one, 'Refs', 'EndToEndId'), ref = text(one, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref') ?? (end === 'NOTPROVIDED' ? undefined : end);
        out.lines.push({ id: bank ?? `${date}-${out.lines.length + 1}`, date: day(date), amount: sign * (split ? shares[index]! : amount), text: parts(one, 'Ustrd').map(plain).join(' ') || text(entry, 'AddtlNtryInf') || party || '', ...(party ? { party } : {}), ...(account ? { account } : {}), ...(ref ? { ref } : {}) });
      });
    }
  }
  return out;
}
function mt940(source: string): Statement {
  const out: Statement = { kind: 'mt940', lines: [], problems: [] }, number = (value: string) => Number(value.replace(',', '.')), short = (value: string) => { const year = Number(value.slice(0, 2)); return day(`${year > 79 ? 19 : 20}${value.slice(0, 6)}`); };
  const fields = source.replace(/\r\n?/g, '\n').split(/\n(?=:\d{2}[A-Z]?:)|^(?=:\d{2}[A-Z]?:)/m).map((one) => /^:(\d{2}[A-Z]?):([\s\S]*)$/.exec(one.replace(/\n-\}?\s*$/, ''))).filter((one): one is RegExpExecArray => Boolean(one));
  for (const [, tag, value = ''] of fields) {
    if (tag === '25') out.account = value.trim();
    const balance = /^([CD])\d{6}([A-Z]{3})([\d,]+)/.exec(value);
    if (tag!.startsWith('60') && balance && out.opening === undefined) { out.currency = balance[2]; out.opening = number(balance[3]!) * (balance[1] === 'D' ? -1 : 1); }
    if (tag!.startsWith('62') && balance) out.closing = number(balance[3]!) * (balance[1] === 'D' ? -1 : 1);
    if (tag === '61') {
      const line = /^(\d{6})(\d{4})?(R?[CD])[A-Z]?(\d[\d,]*)([A-Z][A-Z\d]{3})?([^\n]*)/.exec(value);
      if (!line) { out.problems.push(`One line could not be read: ${value.slice(0, 40)}`); continue; }
      const [own, bank] = (line[6] ?? '').split('//'), date = short(line[1]!);
      out.lines.push({ id: bank?.trim() || `${date}-${out.lines.length + 1}`, date, amount: number(line[4]!) * (line[3] === 'C' || line[3] === 'RD' ? 1 : -1), text: '', ...(own?.trim() && own.trim() !== 'NONREF' ? { ref: own.trim() } : {}) });
    }
    if (tag === '86' && out.lines.length) {
      const last = out.lines.at(-1)!, flat = value.replace(/\n/g, ''), coded = [...flat.matchAll(/\?(\d{2})([^?]*)/g)].map((one) => [Number(one[1]), one[2]!.trim()] as const);
      if (!coded.length) { last.text ||= plain(value); continue; }
      const party = coded.filter(([code]) => code === 32 || code === 33).map(([, one]) => one).join('').trim(), account = coded.find(([code]) => code === 31)?.[1];
      last.text = coded.filter(([code]) => (code >= 20 && code <= 29) || (code >= 60 && code <= 63)).map(([, one]) => one).join(' ').trim(); if (party) last.party = party; if (account) last.account = account;
    }
  }
  return out;
}
function ofx(source: string): Statement {
  // Older OFX is not XML: a value has no closing tag, so each is read up to the next tag or line.
  const value = (block: string, name: string) => { const found = new RegExp(`<${name}>([^<\\r\\n]*)`, 'i').exec(block)?.[1]; return found === undefined ? undefined : plain(found) || undefined; };
  const out: Statement = { kind: 'ofx', lines: [], problems: [], ...(value(source, 'CURDEF') ? { currency: value(source, 'CURDEF')! } : {}), ...(value(source, 'ACCTID') ? { account: value(source, 'ACCTID')! } : {}) };
  for (const block of source.split(/<STMTTRN>/i).slice(1).map((one) => one.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]!)) {
    const amount = Number((value(block, 'TRNAMT') ?? '').replace(',', '.')), date = value(block, 'DTPOSTED'), party = value(block, 'NAME'), note = value(block, 'MEMO');
    if (!date || !Number.isFinite(amount)) { out.problems.push('One line has no date or amount.'); continue; }
    out.lines.push({ id: value(block, 'FITID') ?? `${day(date)}-${out.lines.length + 1}`, date: day(date), amount, text: [party, note].filter(Boolean).join(' — '), ...(party ? { party } : {}), ...(value(block, 'CHECKNUM') ? { ref: value(block, 'CHECKNUM')! } : {}) });
  }
  const closing = /<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]*)/i.exec(source)?.[1];
  if (closing) out.closing = Number(closing.trim().replace(',', '.'));
  return out;
}
function qif(source: string, dayFirst: boolean): Statement {
  const out: Statement = { kind: 'qif', lines: [], problems: [] };
  const date = (value: string) => { const found = value.replace(/\s/g, '').split(/[/.'-]/).map(Number); if (found.length !== 3 || found.some(Number.isNaN)) return undefined; const [a, b, c] = found as [number, number, number], [year, month, number] = a > 31 ? [a, b, c] : dayFirst || a > 12 ? [c, b, a] : [c, a, b], full = year < 100 ? year + (year > 79 ? 1900 : 2000) : year; return `${full}-${String(month).padStart(2, '0')}-${String(number).padStart(2, '0')}`; };
  for (const block of source.replace(/\r\n?/g, '\n').split(/^\^\s*$/m)) {
    const field = (mark: string) => new RegExp(`^${mark}(.*)$`, 'm').exec(block.replace(/^!.*$/gm, ''))?.[1]?.trim(), when = field('D'), amount = Number((field('T') ?? field('U') ?? 'x').replace(/,/g, ''));
    if (!when && Number.isNaN(amount)) continue;
    const made = when ? date(when) : undefined;
    try { if (!made || Number.isNaN(amount)) throw new Error(); dayNumber(made); } catch { out.problems.push(`One line could not be read: ${plain(block).slice(0, 40)}`); continue; }
    const party = field('P'), number = field('N');
    out.lines.push({ id: `${made}-${out.lines.length + 1}`, date: made!, amount, text: [party, field('M')].filter(Boolean).join(' — '), ...(party ? { party } : {}), ...(number ? { ref: number } : {}) });
  }
  // The file does not say which comes first, the day or the month.
  if (!dayFirst && out.lines.length && !/^D\d{1,2}[/.-](?:1[3-9]|2\d|3[01])[/.'-]/m.test(source)) out.problems.push('The dates were read with the month first. If your bank writes the day first, say so.');
  return out;
}

export interface Side { name: string; taxId?: string; street?: string; city?: string; postcode?: string; country: string; /** Peppol address, such as 0088:7300010000001. */ address?: string; companyId?: string; contact?: string; email?: string }
export interface EInvoice { number: string; date: string; due?: string; currency: string; seller: Side; buyer: Side; buyerRef?: string; order?: string; note?: string; iban?: string; credit?: boolean; of?: string; lines: ReadonlyArray<{ name: string; quantity: number; unit?: string; price: number; taxPercent: number; category?: 'S' | 'Z' | 'E' | 'AE' | 'K' | 'G' | 'O'; why?: string }> }
const xml = (value: unknown) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Writes the invoice as UBL 2.1 for Peppol BIS 3, tax counted by rate as the standard asks, and says what a receiver would refuse. */
export function eInvoice(invoice: EInvoice): { file: string; net: number; tax: number; total: number; missing: string[] } {
  const code = invoice.currency.toUpperCase(), places = currencyDigits(code), money = (minor: number) => fromMinor(minor, code).toFixed(places), missing: string[] = [];
  const kind = (line: EInvoice['lines'][number]) => line.category ?? (line.taxPercent > 0 ? 'S' : 'Z');
  dayNumber(invoice.date); if (invoice.due) dayNumber(invoice.due);
  if (!invoice.lines.length) throw new Error('An invoice needs at least one line.');
  for (const [who, side] of [['seller', invoice.seller], ['buyer', invoice.buyer]] as const) { if (!/^[A-Z]{2}$/.test(side.country)) throw new Error(`The country of the ${who} must be two letters, such as DE.`); if (!side.address || !/^\d{4}:.+/.test(side.address)) missing.push(`the Peppol address of the ${who}`); if (!side.street || !side.city || !side.postcode) missing.push(`the full address of the ${who}`); }
  if (!invoice.seller.taxId && invoice.lines.some((line) => kind(line) !== 'O')) missing.push('the tax number of the seller');
  if (!invoice.buyerRef && !invoice.order) missing.push('a buyer reference or an order number');
  if (!invoice.due && !invoice.credit) missing.push('the day it is due');
  if (invoice.credit && !invoice.of) missing.push('the number of the invoice this credits');
  if (invoice.lines.some((line) => ['AE', 'K'].includes(kind(line))) && !invoice.buyer.taxId) missing.push('the tax number of the buyer');
  const lines = invoice.lines.map((line) => { if (['Z', 'E', 'AE', 'K', 'G', 'O'].includes(kind(line)) && line.taxPercent !== 0) throw new Error(`${line.name}: tax kind ${kind(line)} has no percentage.`); if (['E', 'AE', 'K', 'G', 'O'].includes(kind(line)) && !line.why) missing.push(`why no tax is due on “${line.name}”`); if (line.price < 0) throw new Error(`${line.name}: a price cannot be negative. Use a negative quantity, or a credit note.`); return { ...line, category: kind(line), net: toMinor(line.quantity * line.price, code) }; });
  const groups = new Map<string, { category: string; percent: number; net: number; why?: string }>();
  for (const line of lines) { const key = `${line.category}|${line.taxPercent}`, found = groups.get(key); if (found) found.net += line.net; else groups.set(key, { category: line.category, percent: line.taxPercent, net: line.net, ...(line.why ? { why: line.why } : {}) }); }
  const taxes = [...groups.values()].map((group) => ({ ...group, tax: roundWhole(group.net * group.percent / 100) })), net = lines.reduce((sum, line) => sum + line.net, 0), tax = taxes.reduce((sum, one) => sum + one.tax, 0);
  const tag = (name: string, value: unknown, more = '') => (value === undefined || value === '' ? '' : `<cbc:${name}${more}>${xml(value)}</cbc:${name}>`), amount = (name: string, minor: number) => tag(name, money(minor), ` currencyID="${code}"`), scheme = (category: string, percent: number, name: string, why?: string) => `<cac:${name}>${tag('ID', category)}${category === 'O' ? '' : tag('Percent', percent)}${why ? tag('TaxExemptionReason', why) : ''}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:${name}>`;
  const side = (name: string, one: Side) => { const [area, id] = [one.address?.slice(0, 4), one.address?.slice(5)]; return `<cac:${name}><cac:Party>${id ? tag('EndpointID', id, ` schemeID="${xml(area)}"`) : ''}<cac:PartyName>${tag('Name', one.name)}</cac:PartyName><cac:PostalAddress>${tag('StreetName', one.street)}${tag('CityName', one.city)}${tag('PostalZone', one.postcode)}<cac:Country>${tag('IdentificationCode', one.country)}</cac:Country></cac:PostalAddress>${one.taxId ? `<cac:PartyTaxScheme>${tag('CompanyID', one.taxId)}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ''}<cac:PartyLegalEntity>${tag('RegistrationName', one.name)}${tag('CompanyID', one.companyId)}</cac:PartyLegalEntity>${one.contact || one.email ? `<cac:Contact>${tag('Name', one.contact)}${tag('ElectronicMail', one.email)}</cac:Contact>` : ''}</cac:Party></cac:${name}>`; };
  const root = invoice.credit ? 'CreditNote' : 'Invoice', count = invoice.credit ? 'CreditedQuantity' : 'InvoicedQuantity';
  const file = `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID><cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>${tag('ID', invoice.number)}${tag('IssueDate', invoice.date)}${invoice.credit ? '' : tag('DueDate', invoice.due)}${invoice.credit ? '<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>' : '<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>'}${tag('Note', invoice.note)}${tag('DocumentCurrencyCode', code)}${tag('BuyerReference', invoice.buyerRef)}${invoice.order ? `<cac:OrderReference>${tag('ID', invoice.order)}</cac:OrderReference>` : ''}${invoice.of ? `<cac:BillingReference><cac:InvoiceDocumentReference>${tag('ID', invoice.of)}</cac:InvoiceDocumentReference></cac:BillingReference>` : ''}${side('AccountingSupplierParty', invoice.seller)}${side('AccountingCustomerParty', invoice.buyer)}${invoice.iban ? `<cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${tag('PaymentID', invoice.number)}<cac:PayeeFinancialAccount>${tag('ID', invoice.iban.replace(/\s/g, ''))}</cac:PayeeFinancialAccount></cac:PaymentMeans>` : ''}<cac:TaxTotal>${amount('TaxAmount', tax)}${taxes.map((one) => `<cac:TaxSubtotal>${amount('TaxableAmount', one.net)}${amount('TaxAmount', one.tax)}${scheme(one.category, one.percent, 'TaxCategory', one.why)}</cac:TaxSubtotal>`).join('')}</cac:TaxTotal><cac:LegalMonetaryTotal>${amount('LineExtensionAmount', net)}${amount('TaxExclusiveAmount', net)}${amount('TaxInclusiveAmount', net + tax)}${amount('PayableAmount', net + tax)}</cac:LegalMonetaryTotal>${lines.map((line, index) => `<cac:${root}Line>${tag('ID', index + 1)}${tag(count, line.quantity, ` unitCode="${xml(line.unit ?? 'C62')}"`)}${amount('LineExtensionAmount', line.net)}<cac:Item>${tag('Name', line.name)}${scheme(line.category, line.taxPercent, 'ClassifiedTaxCategory')}</cac:Item><cac:Price>${tag('PriceAmount', line.price, ` currencyID="${code}"`)}</cac:Price></cac:${root}Line>`).join('')}</${root}>\n`;
  return { file, net: fromMinor(net, code), tax: fromMinor(tax, code), total: fromMinor(net + tax, code), missing: [...new Set(missing)] };
}
/** Whether an IBAN is written right, by its own check digits. It does not say that the account exists. */
export function ibanIsRight(iban: string): boolean {
  const flat = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.test(flat)) return false;
  let rest = 0;
  for (const letter of flat.slice(4) + flat.slice(0, 4)) for (const digit of String(parseInt(letter, 36))) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}
