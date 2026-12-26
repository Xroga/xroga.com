/**
 * A person's own mailbox at any mail provider, over IMAP and SMTP (RFC-005, one more way of connecting beside a web API). The idea
 * and the rules for replies come from open-connector's mail connector (Apache-2.0); the protocols are spoken by imapflow (MIT),
 * nodemailer (MIT-0) and postal-mime (MIT-0). The person gives an address and a password; the servers are found from the domain.
 *
 * Every connection is encrypted with a checked certificate, goes to a public address looked up once, and lasts for one call.
 * Nothing here decides whether an action may run: that is done before, by the approval that every custom API call has.
 */
import { lookup, resolveMx, resolveSrv } from 'node:dns/promises';
import { connect as openPlain } from 'node:net';
import { connect as openTls } from 'node:tls';
import { ImapFlow, type FetchMessageObject, type SearchObject } from 'imapflow';
import { createTransport } from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import PostalMime from 'postal-mime';
import { getDomain } from 'tldts';
import { readableText } from '../../ai/pageText.js';
import { admitPublicTarget } from '../../security/egress/urlPolicy.js';
import { refsIn, type AppFile } from './appFiles.js';
import type { CustomApiConsent, CustomApiOperation, CustomApiParameter } from './customApi.js';

type Json = Record<string, unknown>;
export interface MailServer { host: string; port: number }
export interface Mailbox { address: string; user: string; secret: string; imap: MailServer; smtp: MailServer }
/** What went wrong, in words for the person. "before" means that nothing was sent or changed. */
export class MailboxProblem extends Error {
  constructor(message: string, readonly before = true, readonly said = '') { super(message); }
}

const CONNECT_MS = 15_000, CALL_MS = 60_000, LOOK_MS = 6_000;
const MOST_BYTES = 10 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------------------------------------
// What a mailbox can do

const field = (name: string, schema: Json, description: string, required = false): CustomApiParameter => ({ name, in: 'query', required, schema, description });
const text = { type: 'string' }, list = (items: Json) => ({ type: 'array', items, minItems: 1 }), day = { type: 'string', format: 'date' };
const folder = field('folder', text, 'Folder name as listed, or inbox, sent, drafts, trash, junk, archive. Default: inbox.');
const ids = field('ids', list({ type: 'integer' }), 'The id numbers of the emails, as given by the search, all from the same folder.', true);
const operation = (key: string, method: CustomApiOperation['method'], consent: CustomApiConsent, actionClass: CustomApiOperation['actionClass'], summary: string, parameters: CustomApiParameter[]): CustomApiOperation =>
  ({ key, method, path: `/mailbox/${key.toLowerCase().replace(/_/g, '-')}`, summary, parameters, consent, actionClass });
const letter = [
  field('subject', text, 'Subject line.', true), field('text', text, 'The message in plain text.', true), field('html', text, 'The same message in HTML, only when it needs formatting.'),
  field('attachments', list({ type: 'string', file_uploadable: true }), 'Files to attach.'),
  field('cc', list(text), 'Copy to these addresses.'), field('bcc', list(text), 'Hidden copy to these addresses.'),
  field('reply_to_id', { type: 'integer' }, 'When this answers an email: its id, so that the answer stays in the same conversation.'), field('folder', text, 'The folder of the email that is answered. Default: inbox.'),
];

export const MAILBOX_OPERATIONS: readonly CustomApiOperation[] = [
  operation('SEARCH_EMAILS', 'GET', 'read', 'READ', 'Find or list emails in the mailbox, newest first', [
    folder, field('text', text, 'Words anywhere in the email.'), field('from', text, 'Sender name or address.'), field('to', text, 'Recipient name or address.'), field('subject', text, 'Words in the subject.'),
    field('since', day, 'From this day on, YYYY-MM-DD.'), field('before', day, 'Before this day, YYYY-MM-DD.'), field('unread', { type: 'boolean' }, 'true: only unread ones.'),
    field('limit', { type: 'integer', minimum: 1 }, 'How many to list. Default: 25.'), field('before_id', { type: 'integer' }, 'For the next page: next_before_id of the page before.'),
  ]),
  operation('READ_EMAILS', 'GET', 'read', 'READ', 'Read the full text of one or more emails in the mailbox, and the files attached to them', [ids, field('open_attachments', { type: 'boolean' }, 'true: also open the attached files, to read what they say or to give them to the person. Without it only their names are listed.'), folder]),
  operation('LIST_FOLDERS', 'GET', 'read', 'READ', 'List the folders of the mailbox with their unread and total counts', []),
  operation('SAVE_DRAFT', 'POST', 'everyday', 'CREATE', 'Save an email as a draft in the mailbox without sending it', [field('to', list(text), 'Recipient addresses.'), ...letter]),
  operation('MARK_EMAILS', 'PATCH', 'everyday', 'UPDATE', 'Mark emails as read, unread, starred or not starred', [ids, field('as', { type: 'string', enum: ['read', 'unread', 'starred', 'unstarred'] }, 'How to mark them.', true), folder]),
  operation('MOVE_EMAILS', 'PATCH', 'everyday', 'UPDATE', 'Move emails to another folder of the mailbox', [ids, field('to_folder', text, 'The folder they go to.', true), folder]),
  operation('DELETE_EMAILS', 'DELETE', 'asks', 'DELETE', 'Delete emails: they go to the trash folder of the mailbox', [ids, folder]),
  operation('SEND_EMAIL', 'POST', 'asks', 'SEND_COMMUNICATION', 'Send an email or a reply from the mailbox', [field('to', list(text), 'Recipient addresses.', true), ...letter]),
];

// ---------------------------------------------------------------------------------------------------------------------------
// Reaching the servers

/** The network, replaced as a whole in tests. */
export interface MailNetwork {
  /** Where a server is: its one public address, looked up now. */
  reach(server: MailServer): Promise<MailServer>;
  mx(domain: string): Promise<string[]>;
  srv(name: string): Promise<MailServer[]>;
  /** Whether a server answers there, with a valid certificate where the port is encrypted from the start. */
  answers(server: MailServer): Promise<boolean>;
  /** Only tests speak without encryption, to a server inside the test. */
  plain?: boolean;
}
const ENCRYPTED = new Set([993, 465]);
const internet: MailNetwork = {
  async reach({ host, port }) {
    const found = await admitPublicTarget(new URL(`https://${host}/`), name => lookup(name, { all: true, verbatim: true }), AbortSignal.timeout(LOOK_MS));
    return new Promise((resolve, reject) => found(host, {}, (error, address) => error ? reject(error) : resolve({ host: String(address), port })));
  },
  mx: async domain => (await resolveMx(domain)).sort((a, b) => a.priority - b.priority).map(one => one.exchange),
  srv: async name => (await resolveSrv(name)).sort((a, b) => a.priority - b.priority).map(one => ({ host: one.name, port: one.port })),
  async answers({ host, port }) {
    const { host: address } = await this.reach({ host, port });
    return new Promise(resolve => {
      const done = (good: boolean) => { socket.destroy(); resolve(good); };
      const socket = ENCRYPTED.has(port) ? openTls({ host: address, port, servername: host }, () => done(true)) : openPlain({ host: address, port }, () => done(true));
      socket.setTimeout(LOOK_MS, () => done(false)).on('error', () => done(false));
    });
  },
};
let network = internet;
export function setMailNetworkForTests(value?: MailNetwork): void { network = value ?? internet; }

const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i;
/** "mail.example.com" or "mail.example.com:993". Only the ports mail programs use. */
function typedServer(value: string | undefined, ports: readonly number[]): MailServer | undefined {
  if (!value?.trim()) return undefined;
  const [host = '', port] = value.trim().replace(/^(?:imaps?|smtps?|https?|ssl):\/\//i, '').replace(/\/+$/, '').split(':');
  if (!HOST.test(host) || (port && !ports.includes(Number(port)))) throw new MailboxProblem(`Write the mail server like this: mail.example.com, or mail.example.com:${ports[0]}.`);
  return { host: host.toLowerCase(), port: port ? Number(port) : 0 };
}
/** Providers whose servers have another name than their mail exchange. */
const ELSEWHERE: Array<[RegExp, string, string]> = [
  [/(?:^|\.)google(?:mail)?\.com$/, 'imap.gmail.com', 'smtp.gmail.com'], [/(?:^|\.)yahoodns\.net$/, 'imap.mail.yahoo.com', 'smtp.mail.yahoo.com'], [/(?:^|\.)icloud\.com$/, 'imap.mail.me.com', 'smtp.mail.me.com'],
];
/** The domain someone registered, by the public list of domain endings: "mx.firm.gv.at" belongs to firm.gv.at, and nobody is asked under gv.at itself. */
const registered = (host: string) => getDomain(host.replace(/\.$/, ''), { allowPrivateDomains: true })?.toLowerCase();

/** The servers of an address: as typed, as the domain publishes them (RFC 6186), or under the names providers use. The password goes nowhere yet. */
export async function findMailServers(address: string, typed: { imap?: string; smtp?: string } = {}): Promise<{ imap: MailServer; smtp: MailServer }> {
  const domain = address.split('@')[1]?.toLowerCase() ?? '';
  if (!/^[^\s@<>"]+@[^\s@<>"]+$/.test(address) || !HOST.test(domain)) throw new MailboxProblem('Enter the full email address of the mailbox.');
  const imap = typedServer(typed.imap, [993, 143]), smtp = typedServer(typed.smtp, [465, 587, 2525]);
  const quiet = <T>(work: Promise<T[]>) => Promise.race([work.catch(() => [] as T[]), new Promise<T[]>(resolve => { setTimeout(() => resolve([]), LOOK_MS).unref(); })]);
  const [mx, imapsHere, submissionsHere, submissionHere] = imap && smtp ? [[], [], [], []]
    : await Promise.all([quiet(network.mx(domain)), quiet(network.srv(`_imaps._tcp.${domain}`)), quiet(network.srv(`_submissions._tcp.${domain}`)), quiet(network.srv(`_submission._tcp.${domain}`))]);
  const atMicrosoft = (hosts: readonly string[]) => { if (hosts.some(one => /(?:^|\.)(?:outlook\.com|office365\.com|mx\.microsoft)\.?$/i.test(one))) throw new MailboxProblem('This mailbox is at Microsoft, which no longer lets other programs in with a password. Connect Outlook under Plugins instead.'); };
  if (!imap) atMicrosoft(mx);
  const provider = mx[0] ? registered(mx[0]) : undefined, homes = [domain, ...(provider && provider !== domain ? [provider] : [])], known = ELSEWHERE.find(([name]) => mx.some(one => name.test(one.toLowerCase().replace(/\.$/, ''))));
  const places = (typedOne: MailServer | undefined, published: MailServer[], names: string[], ports: number[]) => (typedOne ? (typedOne.port ? [typedOne] : ports.map(port => ({ host: typedOne.host, port })))
    : [...published.filter(one => HOST.test(one.host) && ports.includes(one.port)), ...[...new Set(names)].flatMap(host => ports.map(port => ({ host, port })))]);
  const first = async (all: MailServer[]) => {
    const good = await Promise.all(all.map(one => network.answers(one).catch(() => false)));
    return all[good.indexOf(true)];
  };
  const [reads, sends] = await Promise.all([
    first(places(imap, imapsHere, [...(known ? [known[1]] : []), ...homes.flatMap(home => [`imap.${home}`, `mail.${home}`]), ...mx.slice(0, 1).map(one => one.toLowerCase().replace(/\.$/, ''))], [993, 143])),
    first(places(smtp, [...submissionsHere, ...submissionHere], [...(known ? [known[2]] : []), ...homes.flatMap(home => [`smtp.${home}`, `mail.${home}`]), ...(imap ? [imap.host] : []), ...mx.slice(0, 1).map(one => one.toLowerCase().replace(/\.$/, ''))], [465, 587])),
  ]);
  if (reads) atMicrosoft([reads.host]);
  if (!reads || !sends) throw new MailboxProblem(`Xroga could not find the ${reads ? 'server that sends' : 'server that reads'} mail for ${domain}. Open "More details" and enter its name, as the mail provider's help page gives it.`);
  return { imap: reads, smtp: sends };
}

const REFUSED = 'The mail server did not accept the user name and password. Some providers want an app password, which you make in the security settings of the mailbox.';
const said = (error: unknown) => { const one = error as { responseText?: unknown; response?: unknown }; return String(one?.responseText ?? (typeof one?.response === 'string' ? one.response : '') ?? '').replace(/\s+/g, ' ').trim().slice(0, 500); };

async function withMailbox<T>(box: Mailbox, work: (client: ImapFlow) => Promise<T>): Promise<T> {
  const { host, port } = box.imap, at = await network.reach(box.imap).catch(() => { throw new MailboxProblem('Xroga could not reach the mail server.'); });
  const client = new ImapFlow({
    ...at, servername: host, secure: ENCRYPTED.has(port) && !network.plain,
    ...(ENCRYPTED.has(port) ? {} : { doSTARTTLS: !network.plain }), auth: { user: box.user, pass: box.secret }, logger: false, disableAutoIdle: true, connectionTimeout: CONNECT_MS, greetingTimeout: CONNECT_MS, socketTimeout: CALL_MS,
  });
  // A connection that breaks also fails the command that waits for it; without a listener it would end the process.
  client.on('error', () => undefined);
  const late = setTimeout(() => client.close(), CALL_MS);
  let open = false;
  try {
    await client.connect();
    open = true;
    return await work(client);
  } catch (error) {
    if (error instanceof MailboxProblem) throw error;
    if ((error as { authenticationFailed?: boolean }).authenticationFailed) throw new MailboxProblem(REFUSED);
    throw open ? new MailboxProblem('The mail server did not do this.', false, said(error)) : new MailboxProblem('Xroga could not connect safely to the mail server.', true, said(error));
  } finally { clearTimeout(late); client.close(); }
}

async function sender(box: Mailbox) {
  const { host, port } = box.smtp, at = await network.reach(box.smtp).catch(() => { throw new MailboxProblem('Xroga could not reach the server that sends mail.'); });
  return createTransport({
    ...at, secure: ENCRYPTED.has(port) && !network.plain,
    requireTLS: !ENCRYPTED.has(port) && !network.plain, ignoreTLS: network.plain === true, tls: { servername: host }, auth: { user: box.user, pass: box.secret },
    connectionTimeout: CONNECT_MS, greetingTimeout: CONNECT_MS, socketTimeout: CALL_MS, disableFileAccess: true, disableUrlAccess: true,
  });
}

/** Signs in to both servers once, so that a wrong password is told while connecting. */
export async function tryMailbox(box: Mailbox): Promise<void> {
  const sends = async () => {
    const transport = await sender(box);
    try { await transport.verify(); } catch (error) {
      throw new MailboxProblem((error as { code?: string }).code === 'EAUTH' ? REFUSED : 'Xroga could read this mailbox but could not sign in to the server that sends its mail.', true, said(error));
    } finally { transport.close(); }
  };
  await withMailbox(box, async () => undefined);
  await sends();
}

// ---------------------------------------------------------------------------------------------------------------------------
// Doing one thing in the mailbox

const SPECIAL: Record<string, string> = { sent: '\\Sent', drafts: '\\Drafts', draft: '\\Drafts', trash: '\\Trash', bin: '\\Trash', junk: '\\Junk', spam: '\\Junk', archive: '\\Archive' };
async function findFolder(client: ImapFlow, wanted: unknown): Promise<string> {
  const name = typeof wanted === 'string' ? wanted.trim() : '';
  if (!name || /^inbox$/i.test(name)) return 'INBOX';
  const all = await client.list(), low = name.toLowerCase();
  const found = all.find(one => one.path === name) ?? all.find(one => one.path.toLowerCase() === low) ?? all.find(one => one.specialUse && one.specialUse === SPECIAL[low]) ?? all.find(one => one.name.toLowerCase() === low);
  if (!found) throw new MailboxProblem(`This mailbox has no folder "${name.slice(0, 80)}". It has: ${all.map(one => one.path).slice(0, 60).join(', ')}.`);
  return found.path;
}
const special = async (client: ImapFlow, use: string) => (await client.list()).find(one => one.specialUse === use)?.path;

const people = (all: ReadonlyArray<{ name?: string; address?: string }> | undefined) => (all ?? []).map(one => one.name && one.address ? `${one.name} <${one.address}>` : one.address ?? one.name ?? '').filter(Boolean).join(', ');
const lineOf = (message: FetchMessageObject) => ({
  id: message.uid, from: people(message.envelope?.from), to: people(message.envelope?.to), subject: message.envelope?.subject ?? '', date: message.envelope?.date instanceof Date && !Number.isNaN(+message.envelope.date) ? message.envelope.date.toISOString() : null,
  unread: !message.flags?.has('\\Seen'), ...(message.flags?.has('\\Flagged') ? { starred: true } : {}),
});
const numbers = (value: unknown): number[] => {
  const all = [...new Set((Array.isArray(value) ? value : [value]).map(Number))];
  if (!all.length || all.some(one => !Number.isSafeInteger(one) || one < 1)) throw new MailboxProblem('Give the id numbers of the emails, as the search lists them.');
  return all;
};
const dayOf = (value: unknown): Date | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const found = new Date(String(value));
  if (Number.isNaN(+found)) throw new MailboxProblem('Write a day like this: 2026-01-31.');
  return found;
};
const words = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
/** The emails that are still there; an id that is gone is told, never passed over. */
async function present(client: ImapFlow, wanted: number[]): Promise<number[]> {
  const found = await client.search({ uid: wanted.join(',') }, { uid: true });
  const there = new Set(Array.isArray(found) ? found : []), gone = wanted.filter(one => !there.has(one));
  if (gone.length) throw new MailboxProblem(`There is no email with the id ${gone.join(', ')} in this folder. Search again and use the ids it lists, with their folder.`);
  return wanted;
}

async function compose(box: Mailbox, args: Json, client: ImapFlow, given?: ReadonlyMap<string, AppFile>) {
  const answered = args.reply_to_id === undefined ? undefined : numbers(args.reply_to_id)[0];
  let thread: { inReplyTo?: string; references?: string[] } = {};
  if (answered) {
    await client.mailboxOpen(await findFolder(client, args.folder), { readOnly: true });
    const parentMail = await client.fetchOne(String(answered), { envelope: true, headers: ['references', 'in-reply-to'] }, { uid: true });
    if (!parentMail) throw new MailboxProblem('The email this answers is no longer in that folder. Search for it again.');
    const own = parentMail.envelope?.messageId, before = (parentMail.headers?.toString('utf8') ?? '').match(/<[^<>\s]+>/g) ?? [];
    // The whole chain, not only the last email, keeps the conversation together (RFC 5322, 3.6.4).
    if (own) thread = { inReplyTo: own, references: [...new Set([...before.filter(one => one !== own), own])] };
  }
  const to = (value: unknown) => (Array.isArray(value) ? value : value === undefined ? [] : [value]).map(String);
  const mail = new MailComposer({ from: box.address, to: to(args.to), cc: to(args.cc), bcc: to(args.bcc), subject: String(args.subject ?? ''), text: String(args.text ?? ''), ...(words(args.html) ? { html: String(args.html) } : {}),
    attachments: refsIn(args.attachments).flatMap(ref => { const file = given?.get(ref.sha256); return file ? [{ filename: ref.name, contentType: ref.mimetype, content: file.bytes }] : []; }),
    ...thread, disableFileAccess: true, disableUrlAccess: true }).compile();
  return { envelope: mail.getEnvelope(), messageId: mail.messageId(), raw: await mail.build(), answered };
}

/** Does one of MAILBOX_OPERATIONS. The arguments were checked against its description before. Files to send come in "given"; files that were attached to an email go to "opened". */
export async function runMailbox(box: Mailbox, key: string, args: Json, files: { given?: ReadonlyMap<string, AppFile>; opened?: AppFile[] } = {}): Promise<unknown> {
  if (key === 'SEND_EMAIL') {
    const mail = await withMailbox(box, client => compose(box, args, client, files.given));
    if (!mail.envelope.to.length) throw new MailboxProblem('Give at least one address to send this to.');
    const transport = await sender(box);
    let refused: string[];
    try { refused = ((await transport.sendMail({ envelope: mail.envelope, raw: mail.raw })).rejected ?? []).map(String); } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'EAUTH') throw new MailboxProblem(REFUSED);
      const before = ['EENVELOPE', 'EDNS', 'ETLS'].includes(code ?? '') || (error as { command?: string }).command === 'CONN' || Number((error as { responseCode?: number }).responseCode) >= 400;
      throw new MailboxProblem(before ? 'The mail server did not send this email.' : 'The connection broke while the email was sent. It may or may not have gone out; look in the sent folder before trying again.', before, said(error));
    } finally { transport.close(); }
    // It is sent now; that a copy could not be kept must not look like a failure. These providers keep one themselves.
    const kept = /(?:^|\.)(?:gmail|googlemail)\.com$/.test(box.smtp.host) || await withMailbox(box, async client => {
      const sent = await special(client, '\\Sent');
      if (mail.answered) { await client.mailboxOpen(await findFolder(client, args.folder)); await client.messageFlagsAdd(String(mail.answered), ['\\Answered'], { uid: true }).catch(() => false); }
      return sent ? Boolean(await client.append(sent, mail.raw, ['\\Seen'])) : false;
    }).catch(() => false);
    return { sent: true, message_id: mail.messageId, to: mail.envelope.to, ...(refused.length ? { not_accepted_for: refused } : {}), copy_in_sent_folder: kept };
  }
  return withMailbox(box, async client => {
    if (key === 'LIST_FOLDERS') {
      const all = await client.list({ statusQuery: { messages: true, unseen: true } });
      return { folders: all.map(one => ({ folder: one.path, ...(one.specialUse ? { kind: one.specialUse.replace(/^\\/, '').toLowerCase() } : {}), unread: one.status?.unseen, total: one.status?.messages })) };
    }
    if (key === 'SAVE_DRAFT') {
      const mail = await compose(box, args, client, files.given), place = await special(client, '\\Drafts') ?? await findFolder(client, 'Drafts');
      const kept = await client.append(place, mail.raw, ['\\Draft', '\\Seen']);
      if (!kept) throw new MailboxProblem('The mail server did not save the draft.');
      return { saved: true, folder: place, ...(kept.uid ? { id: kept.uid } : {}) };
    }
    const place = await findFolder(client, args.folder), reads = key === 'SEARCH_EMAILS' || key === 'READ_EMAILS';
    await client.mailboxOpen(place, { readOnly: reads });
    if (key === 'SEARCH_EMAILS') {
      const before = args.before_id === undefined ? undefined : numbers(args.before_id)[0]!;
      const wanted: SearchObject = { ...(words(args.text) ? { text: words(args.text) } : {}), ...(words(args.from) ? { from: words(args.from) } : {}), ...(words(args.to) ? { to: words(args.to) } : {}), ...(words(args.subject) ? { subject: words(args.subject) } : {}),
        ...(dayOf(args.since) ? { since: dayOf(args.since) } : {}), ...(dayOf(args.before) ? { before: dayOf(args.before) } : {}), ...(args.unread === true ? { seen: false } : {}), ...(before && before > 1 ? { uid: `1:${before - 1}` } : {}) };
      const found = before === 1 ? [] : await client.search(Object.keys(wanted).length ? wanted : { all: true }, { uid: true });
      if (!Array.isArray(found)) throw new MailboxProblem('The mail server could not search for this. Try other words.');
      const newest = found.sort((a, b) => b - a), page = newest.slice(0, Math.max(1, Number(args.limit) || 25));
      const lines = page.length ? await client.fetchAll(page.join(','), { envelope: true, flags: true }, { uid: true }) : [];
      return { folder: place, found: newest.length, emails: lines.sort((a, b) => b.uid - a.uid).map(lineOf), ...(newest.length > page.length ? { next_before_id: page.at(-1) } : {}) };
    }
    const wanted = await present(client, numbers(args.ids)), range = wanted.join(',');
    if (key === 'READ_EMAILS') {
      const emails: Json[] = [];
      for (const id of wanted) {
        const one = await client.fetchOne(String(id), { envelope: true, flags: true, source: { maxLength: args.open_attachments === true ? 3 * MOST_BYTES : MOST_BYTES } }, { uid: true });
        if (!one || !one.source) continue;
        const mail = await PostalMime.parse(one.source);
        // Pictures that belong to the text itself, like a logo under a signature, are not what somebody attached.
        if (args.open_attachments === true) for (const file of mail.attachments.filter(each => !each.related)) {
          files.opened?.push({ name: file.filename ?? 'attachment', mimeType: file.mimeType, bytes: typeof file.content === 'string' ? Buffer.from(file.content) : Buffer.from(file.content as ArrayBuffer) });
        }
        emails.push({ ...lineOf(one), ...(people(one.envelope?.cc) ? { cc: people(one.envelope?.cc) } : {}), text: (mail.text?.trim() || readableText(mail.html ?? '')).trim(),
          ...(mail.attachments.length ? { attachments: mail.attachments.map(file => ({ name: file.filename ?? 'unnamed', type: file.mimeType, bytes: typeof file.content === 'string' ? file.content.length : file.content.byteLength })) } : {}) });
      }
      return { folder: place, emails };
    }
    if (key === 'MARK_EMAILS') {
      const flag = /star/.test(String(args.as)) ? '\\Flagged' : '\\Seen', on = args.as === 'read' || args.as === 'starred';
      if (!['read', 'unread', 'starred', 'unstarred'].includes(String(args.as))) throw new MailboxProblem('Emails can be marked as read, unread, starred or unstarred.');
      if (!await (on ? client.messageFlagsAdd(range, [flag], { uid: true }) : client.messageFlagsRemove(range, [flag], { uid: true }))) throw new MailboxProblem('The mail server did not mark these emails.');
      return { marked: wanted.length, as: args.as };
    }
    const trash = await special(client, '\\Trash');
    let target: string;
    if (key === 'DELETE_EMAILS') {
      // Never erased for good here: without a trash folder the person is told instead.
      if (!trash) throw new MailboxProblem('This mailbox has no trash folder, so nothing was deleted. Move the emails to a folder instead.');
      if (trash === place) throw new MailboxProblem('These emails are already in the trash folder.');
      target = trash;
    } else if (key === 'MOVE_EMAILS') {
      target = await findFolder(client, args.to_folder);
      if (target === trash) throw new MailboxProblem('To put emails in the trash, use the delete action.');
    } else throw new MailboxProblem('That mailbox action is not available.');
    if (!await client.messageMove(range, target, { uid: true })) throw new MailboxProblem('The mail server did not move these emails.');
    return { moved: wanted.length, to_folder: target };
  });
}
