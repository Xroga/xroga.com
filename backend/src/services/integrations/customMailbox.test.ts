import test, { after, before } from 'node:test';
import { receivedFile, refsIn, schemaWithFiles, withFiles } from './appFiles.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { createTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { executeAuthorizedAction } from '../../security/authority/enforce.js';
import { preparedActionDigest } from '../../security/authority/digest.js';
import { configureCredentialVaultProvider } from './credentialVaultRuntime.js';
import { DevelopmentCryptoProvider } from './cryptoProvider.js';
import { runsWithoutAsking } from './standingConsent.js';
import { businessActionAuthorityScope } from './businessAction.js';
import { MAILBOX_OPERATIONS, MailboxProblem, findMailServers, runMailbox, setMailNetworkForTests, type MailNetwork, type Mailbox } from './customMailbox.js';
import { customApiCandidates, customApiPlannerNote, executeCustomApiPlan, prepareCustomApiPlan, registerCustomApi, setCustomApiReceiptStoreForTests, setCustomApiStoreForTests, type CustomApiRow } from './customApi.js';

const SECRET = 'synthetic app password 42';
process.env.NODE_ENV = 'test'; delete process.env.VERCEL_ENV; delete process.env.FLY_APP_NAME;
configureCredentialVaultProvider(new DevelopmentCryptoProvider('mailbox-test', new Map([['mailbox-test', Buffer.alloc(32, 9)]])));

/** A small mail server that speaks the real protocols, so that the real libraries are tested and not a copy of them. */
interface Mail { uid: number; flags: Set<string>; raw: string }
const folders = new Map<string, { use?: string; mails: Mail[] }>();
const sent: Array<{ from: string; to: string[]; data: string }> = [];
let refuseSend = '', nextUid = 100;
const put = (folder: string, uid: number, headers: string, body: string, flags: string[] = []) => folders.get(folder)!.mails.push({ uid, flags: new Set(flags), raw: `${headers}\r\n\r\n${body}` });
const header = (raw: string, name: string) => new RegExp(`^${name}: (.*(?:\\r\\n[ \\t].*)*)`, 'mi').exec(raw.split('\r\n\r\n')[0]!)?.[1]?.replace(/\r\n\s+/g, ' ') ?? '';
const quoted = (text: string) => (text ? `"${text.replace(/(["\\])/g, '\\$1')}"` : 'NIL');
const person = (text: string) => { const [, name = '', user = '', host = ''] = /^(?:"?([^"<]*?)"?\s*<)?([^<@\s]+)@([^>\s]+)>?$/.exec(text.trim()) ?? []; return user ? `((${quoted(name)} NIL ${quoted(user)} ${quoted(host)}))` : 'NIL'; };
const envelope = (raw: string) => `(${quoted(header(raw, 'Date'))} ${quoted(header(raw, 'Subject'))} ${person(header(raw, 'From'))} ${person(header(raw, 'From'))} ${person(header(raw, 'From'))} ${person(header(raw, 'To'))} NIL NIL ${quoted(header(raw, 'In-Reply-To'))} ${quoted(header(raw, 'Message-ID'))})`;
const inRange = (range: string, uid: number, last: number) => range.split(',').some(part => { const [from, to = from] = part.split(':').map(one => (one === '*' ? last : Number(one))); return uid >= from! && uid <= to!; });

function imap(socket: Socket) {
  let folder = '', buffer = '', wait: { size: number; done(text: string): void } | undefined;
  const say = (line: string) => socket.write(`${line}\r\n`, 'binary');
  const act = (line: string) => {
    const [, tag = '', rest = ''] = /^(\S+) (.*)$/s.exec(line) ?? [], word = rest.replace(/^UID /i, '').split(' ')[0]!.toUpperCase(), args = (rest.match(/"((?:[^"\\]|\\.)*)"|\S+/g) ?? []).map(one => one.replace(/^"|"$/g, ''));
    const ok = (text = 'done') => say(`${tag} OK ${text}`), mails = folders.get(folder)?.mails ?? [], last = Math.max(0, ...mails.map(one => one.uid));
    const chosen = () => mails.filter(one => inRange(args[2]!, one.uid, last));
    if (word === 'CAPABILITY') { say('* CAPABILITY IMAP4rev1 UIDPLUS MOVE SPECIAL-USE'); ok(); }
    else if (word === 'LOGIN') { if (args[2] === SECRET) ok(); else say(`${tag} NO [AUTHENTICATIONFAILED] wrong`); }
    else if (word === 'LIST') { if (args[2] === '') say('* LIST (\\Noselect) "/" ""'); else for (const [name, { use }] of folders) say(`* LIST (${use ?? ''}) "/" "${name}"`); ok(); }
    else if (word === 'STATUS') { const all = folders.get(args[1]!)?.mails ?? []; say(`* STATUS "${args[1]}" (MESSAGES ${all.length} UNSEEN ${all.filter(one => !one.flags.has('\\Seen')).length})`); ok(); }
    else if (word === 'SELECT' || word === 'EXAMINE') {
      folder = args[1]!; const all = folders.get(folder)!.mails;
      say('* FLAGS (\\Seen \\Answered \\Flagged \\Deleted \\Draft)'); say('* OK [PERMANENTFLAGS (\\Seen \\Answered \\Flagged \\Deleted \\Draft \\*)] ok'); say(`* ${all.length} EXISTS`); say('* OK [UIDVALIDITY 1] ok'); say('* OK [UIDNEXT 500] ok'); ok(word === 'EXAMINE' ? '[READ-ONLY] done' : '[READ-WRITE] done');
    } else if (word === 'SEARCH') {
      const text = rest.replace(/^UID SEARCH /i, ''), from = /\bFROM "?([^"\s]+)"?/i.exec(text)?.[1]?.toLowerCase(), uid = /\bUID (\S+)/i.exec(text)?.[1];
      say(`* SEARCH ${mails.filter(one => (!from || header(one.raw, 'From').toLowerCase().includes(from)) && (!uid || inRange(uid, one.uid, last)) && (!/UNSEEN/i.test(text) || !one.flags.has('\\Seen'))).map(one => one.uid).join(' ')}`.trimEnd()); ok();
    } else if (word === 'FETCH') {
      for (const one of chosen()) {
        const parts = [`UID ${one.uid}`, `FLAGS (${[...one.flags].join(' ')})`, ...(/ENVELOPE/i.test(rest) ? [`ENVELOPE ${envelope(one.raw)}`] : [])];
        const part = /BODY\.PEEK\[(HEADER\.FIELDS \([^)]*\))?\](?:<0\.\d+>)?/i.exec(rest);
        assert.ok(!/BODY\[/i.test(rest), 'reading never marks an email as read');
        if (part) { const text = part[1] ? `${['References', 'In-Reply-To'].map(name => (header(one.raw, name) ? `${name}: ${header(one.raw, name)}\r\n` : '')).join('')}\r\n` : one.raw; parts.push(`BODY[${part[1] ?? ''}]${/<0\./.test(part[0]) ? '<0>' : ''} {${Buffer.byteLength(text, 'binary')}}\r\n${text}`); }
        say(`* ${mails.indexOf(one) + 1} FETCH (${parts.join(' ')})`);
      }
      ok();
    } else if (word === 'STORE') { const flags = /\(([^)]*)\)/.exec(rest)![1]!.split(' '); for (const one of chosen()) for (const flag of flags) if (/\+FLAGS/i.test(rest)) one.flags.add(flag); else one.flags.delete(flag); ok(); }
    else if (word === 'MOVE') { for (const one of chosen()) { folders.get(args[3]!)!.mails.push(one); mails.splice(mails.indexOf(one), 1); } ok(); }
    else if (word === 'APPEND') {
      const size = Number(/\{(\d+)\+?\}$/.exec(rest)![1]); say('+ go');
      wait = { size, done: raw => { const uid = nextUid++; folders.get(args[1]!)!.mails.push({ uid, flags: new Set(/\(([^)]*)\)/.exec(rest)?.[1]?.split(' ') ?? []), raw }); ok(`[APPENDUID 1 ${uid}] done`); } };
    } else if (word === 'LOGOUT') { say('* BYE'); ok(); socket.end(); } else ok();
  };
  say('* OK ready');
  socket.on('error', () => undefined).on('data', chunk => {
    buffer += chunk.toString('binary');
    for (;;) {
      if (wait) { if (buffer.length < wait.size + 2) return; const { size, done } = wait; const text = buffer.slice(0, size); buffer = buffer.slice(size + 2); wait = undefined; done(text); continue; }
      const end = buffer.indexOf('\r\n'); if (end < 0) return;
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 2); act(line);
    }
  });
}
function smtp(socket: Socket) {
  let buffer = '', body = false, mail = { from: '', to: [] as string[], data: '' };
  const say = (line: string) => socket.write(`${line}\r\n`);
  say('220 ready');
  socket.on('error', () => undefined).on('data', chunk => {
    buffer += chunk.toString('binary');
    for (;;) {
      if (body) { const end = buffer.indexOf('\r\n.\r\n'); if (end < 0) return; mail.data = buffer.slice(0, end); buffer = buffer.slice(end + 5); body = false; sent.push(mail); mail = { from: '', to: [], data: '' }; say('250 taken'); continue; }
      const end = buffer.indexOf('\r\n'); if (end < 0) return;
      const line = buffer.slice(0, end), word = line.slice(0, 4).toUpperCase(); buffer = buffer.slice(end + 2);
      if (word === 'EHLO') { say('250-test'); say('250 AUTH PLAIN'); }
      else if (word === 'AUTH') say(Buffer.from(line.split(' ')[2]!, 'base64').toString().split('\0')[2] === SECRET ? '235 ok' : '535 wrong');
      else if (word === 'MAIL') { mail.from = /<(.*?)>/.exec(line)![1]!; say('250 ok'); }
      else if (word === 'RCPT') { const to = /<(.*?)>/.exec(line)![1]!; if (to === refuseSend) say(`550 no such person ${SECRET}`); else { mail.to.push(to); say('250 ok'); } }
      else if (word === 'DATA') { body = true; say('354 go'); } else if (word === 'QUIT') { say('221 bye'); socket.end(); } else say('250 ok');
    }
  });
}

let servers: Server[] = [], imapPort = 0, smtpPort = 0;
const tried: string[] = [];
const answering = new Set(['imap.firm.example:993', 'smtp.firm.example:465']);
const network: MailNetwork = {
  plain: true,
  reach: async ({ port }) => ({ host: '127.0.0.1', port: port === 993 || port === 143 ? imapPort : smtpPort }),
  mx: async domain => (domain === 'gone.example' ? ['gone-example.mail.protection.outlook.com'] : domain === 'hosted.example' ? ['aspmx.l.google.com'] : domain === 'amt.example' ? ['mx.gv.at'] : domain === 'kanzlei.example' ? ['mx1.post.firma.gv.at'] : []),
  srv: async name => (name === '_imaps._tcp.said.example' ? [{ host: 'box.other.example', port: 993 }] : []),
  answers: async ({ host, port }) => (tried.push(host), answering.has(`${host}:${port}`)),
};
before(async () => {
  servers = [createServer(imap), createServer(smtp)];
  [imapPort, smtpPort] = await Promise.all(servers.map(server => new Promise<number>(resolve => { server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)); }))) as [number, number];
  setMailNetworkForTests(network);
  for (const [name, use] of [['INBOX'], ['Sent Items', '\\Sent'], ['Entwürfe'.normalize('NFD').replace(/[^\x20-\x7e]/g, ''), '\\Drafts'], ['Trash', '\\Trash'], ['Bills']] as Array<[string, string?]>) folders.set(name, { use, mails: [] });
  put('INBOX', 5, 'From: "Amina" <amina@client.example>\r\nTo: me@firm.example\r\nSubject: Offer\r\nDate: Mon, 01 Dec 2026 10:00:00 +0000\r\nMessage-ID: <three@client.example>\r\nReferences: <one@firm.example>\r\n <two@client.example>\r\nIn-Reply-To: <two@client.example>', 'Is the offer still open?');
  put('INBOX', 7, 'From: Shop <news@shop.example>\r\nTo: me@firm.example\r\nSubject: Sale\r\nDate: Tue, 02 Dec 2026 10:00:00 +0000\r\nMessage-ID: <s@shop.example>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b', '--b\r\nContent-Type: text/html\r\n\r\n<p>Everything <b>half price</b></p>\r\n--b\r\nContent-Type: application/pdf; name=list.pdf\r\nContent-Disposition: attachment; filename=list.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\nQUJD\r\n--b--\r\n', ['\\Seen']);
  put('INBOX', 9, 'From: amina@client.example\r\nTo: me@firm.example\r\nSubject: Second question\r\nDate: Wed, 03 Dec 2026 10:00:00 +0000\r\nMessage-ID: <q@client.example>', 'And the price?');
});
after(() => { setMailNetworkForTests(); for (const server of servers) server.close(); });

const box: Mailbox = { address: 'me@firm.example', user: 'me@firm.example', secret: SECRET, imap: { host: 'imap.firm.example', port: 993 }, smtp: { host: 'smtp.firm.example', port: 465 } };
const run = (key: string, args: Record<string, unknown> = {}) => runMailbox(box, key, args) as Promise<Record<string, any>>;

test('the mail servers are found from the address, and what cannot be found is asked for by name', async () => {
  assert.deepEqual(await findMailServers('me@firm.example'), { imap: box.imap, smtp: box.smtp });
  answering.add('box.other.example:993').add('smtp.said.example:587').add('imap.gmail.com:993').add('smtp.gmail.com:465');
  assert.deepEqual(await findMailServers('a@said.example'), { imap: { host: 'box.other.example', port: 993 }, smtp: { host: 'smtp.said.example', port: 587 } });
  assert.deepEqual((await findMailServers('a@hosted.example')).imap, { host: 'imap.gmail.com', port: 993 });
  assert.deepEqual((await findMailServers('a@nowhere.example', { imap: 'imaps://imap.firm.example', smtp: 'smtp.firm.example:465' })).imap, box.imap);
  await assert.rejects(findMailServers('a@nowhere.example'), /could not find the server that reads mail for nowhere\.example/);
  // The password never goes to a name that anybody could register under a public ending such as gv.at.
  tried.length = 0;
  await assert.rejects(findMailServers('a@amt.example'), /could not find/);
  assert.ok(tried.includes('mx.gv.at') && !tried.includes('imap.gv.at') && !tried.includes('mail.gv.at'));
  answering.add('imap.firma.gv.at:993').add('smtp.firma.gv.at:465');
  assert.equal((await findMailServers('a@kanzlei.example')).imap.host, 'imap.firma.gv.at');
  assert.ok(!tried.includes('imap.gv.at'));
  await assert.rejects(findMailServers('a@gone.example'), /Connect Outlook under Plugins/);
  answering.add('imap.outlook.com:993');
  await assert.rejects(findMailServers('a@outlook.com'), /Connect Outlook under Plugins/);
  for (const imap of ['imap.firm.example:22', '127.0.0.1', 'localhost', 'a b.example']) await assert.rejects(findMailServers('a@firm.example', { imap }), /Write the mail server like this/, imap);
  await assert.rejects(findMailServers('not an address'), /full email address/);
});

test('emails are listed newest first in pages, found by sender, and read without being marked as read', async () => {
  const first = await run('SEARCH_EMAILS', { limit: 2 });
  assert.deepEqual(first.emails.map((one: any) => [one.id, one.subject, one.unread]), [[9, 'Second question', true], [7, 'Sale', false]]);
  assert.equal(first.found, 3); assert.equal(first.next_before_id, 7);
  assert.deepEqual((await run('SEARCH_EMAILS', { limit: 2, before_id: 7 })).emails.map((one: any) => one.id), [5]);
  assert.deepEqual((await run('SEARCH_EMAILS', { from: 'amina', unread: true })).emails.map((one: any) => one.id), [9, 5]);
  const read = await run('READ_EMAILS', { ids: [7, 5] });
  assert.match(read.emails[0].text, /half price/); assert.doesNotMatch(read.emails[0].text, /<b>/);
  assert.deepEqual(read.emails[0].attachments, [{ name: 'list.pdf', type: 'application/pdf', bytes: 3 }]);
  assert.equal(read.emails[1].from, 'Amina <amina@client.example>'); assert.equal(read.emails[1].text, 'Is the offer still open?');
  assert.ok(!folders.get('INBOX')!.mails[0]!.flags.has('\\Seen'));
  await assert.rejects(run('READ_EMAILS', { ids: [5, 44] }), /no email with the id 44/);
  await assert.rejects(run('SEARCH_EMAILS', { folder: 'Taxes' }), /no folder "Taxes"\. It has: INBOX, Sent Items/);
});

test('emails are marked, moved, and deleted into the trash, never erased', async () => {
  await run('MARK_EMAILS', { ids: [5], as: 'starred' });
  assert.ok(folders.get('INBOX')!.mails[0]!.flags.has('\\Flagged'));
  await run('MARK_EMAILS', { ids: [7], as: 'unread' });
  assert.ok(!folders.get('INBOX')!.mails[1]!.flags.has('\\Seen'));
  assert.deepEqual(await run('MOVE_EMAILS', { ids: [9], to_folder: 'bills' }), { moved: 1, to_folder: 'Bills' });
  await assert.rejects(run('MOVE_EMAILS', { ids: [7], to_folder: 'trash' }), /use the delete action/);
  assert.deepEqual(await run('DELETE_EMAILS', { ids: [7] }), { moved: 1, to_folder: 'Trash' });
  assert.deepEqual(folders.get('Trash')!.mails.map(one => one.uid), [7]);
  await assert.rejects(run('DELETE_EMAILS', { ids: [7], folder: 'trash' }), /already in the trash/);
  assert.deepEqual((await run('LIST_FOLDERS')).folders.find((one: any) => one.folder === 'Trash'), { folder: 'Trash', kind: 'trash', unread: 1, total: 1 });
});

test('a reply keeps the conversation together, a hidden copy stays hidden, and a copy is kept in the sent folder', async () => {
  const done = await run('SEND_EMAIL', { to: ['amina@client.example'], bcc: ['boss@firm.example'], subject: 'Re: Offer', text: 'Yes, it is.', reply_to_id: 5 });
  assert.equal(done.sent, true); assert.equal(done.copy_in_sent_folder, true);
  assert.deepEqual(sent[0]!.to, ['amina@client.example', 'boss@firm.example']);
  assert.equal(header(sent[0]!.data, 'In-Reply-To'), '<three@client.example>');
  assert.equal(header(sent[0]!.data, 'References'), '<one@firm.example> <two@client.example> <three@client.example>');
  assert.doesNotMatch(sent[0]!.data, /boss@firm/);
  assert.match(folders.get('Sent Items')!.mails[0]!.raw, /Yes, it is\./);
  assert.ok(folders.get('INBOX')!.mails[0]!.flags.has('\\Answered'));
  const draft = await run('SAVE_DRAFT', { subject: 'Later', text: 'Not yet' });
  assert.equal(draft.saved, true); assert.equal(sent.length, 1);
  // A line break in the subject cannot add a recipient.
  await run('SEND_EMAIL', { to: ['amina@client.example'], subject: 'Hi\r\nBcc: thief@evil.example', text: 'x' });
  assert.deepEqual(sent[1]!.to, ['amina@client.example']); assert.equal(header(sent[1]!.data, 'Bcc'), '');
  refuseSend = 'nobody@client.example';
  await assert.rejects(run('SEND_EMAIL', { to: ['nobody@client.example'], subject: 'a', text: 'b' }), (error: MailboxProblem) => error.before && /did not send/.test(error.message));
  await assert.rejects(runMailbox({ ...box, secret: 'wrong' }, 'LIST_FOLDERS', {}), /did not accept the user name and password/);
});

test('a mailbox takes the same path as any own API: sealed, owner only, sending and deleting ask, and the password never comes out', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const rows: CustomApiRow[] = [], receipts: string[] = [];
  setCustomApiReceiptStoreForTests(async (_context, receipt) => { receipts.push(JSON.stringify(receipt)); return undefined; });
  setCustomApiStoreForTests((context: TenantContext) => {
    const mine = () => rows.filter(row => row.userId === context.userId);
    return { list: async () => mine(), names: async () => mine().map(row => ({ name: row.name, mailbox: row.authStyle === 'mailbox' })), get: async id => mine().find(row => row.id === id), insert: async row => { rows.push(structuredClone(row)); }, revoke: async () => true, saveSignIn: async () => true, reserveCall: async () => true };
  });
  const context = createTenantContext({ userId: '11111111-1111-4111-8111-111111111111', via: 'remote_getuser' }), stranger = createTenantContext({ userId: '22222222-2222-4222-8222-222222222222', via: 'remote_getuser' });
  const connect = (apiKey: string) => registerCustomApi(context, { name: 'Work mail', baseUrl: '', authStyle: 'mailbox', apiKey, signIn: { username: 'me@firm.example' } });
  await assert.rejects(connect('wrong password'), /did not accept/);
  assert.equal(rows.length, 0);
  const api = await connect(SECRET);
  assert.ok(!JSON.stringify([rows, api]).includes(SECRET)); assert.equal(api.host, 'imap.firm.example');
  assert.match(await customApiPlannerNote(context), /"Work mail" \(a mailbox/);
  assert.deepEqual(await customApiCandidates(stranger, 'read', 'read my work mail'), []);
  assert.ok((await customApiCandidates(context, 'read', 'find emails from Amina')).some(tool => tool.slug.endsWith('_SEARCH_EMAILS')));
  assert.ok((await customApiCandidates(context, 'action', 'reply to Amina from work mail')).some(tool => tool.slug.endsWith('_SEND_EMAIL')));
  const plan = (key: string, args: Record<string, unknown>) => prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_${key}`, arguments: args, useCase: 'mail' });
  const go = async (key: string, args: Record<string, unknown>) => {
    const made = await plan(key, args), scope = businessActionAuthorityScope(made);
    const claim = { id: 'synthetic-claim', userId: context.userId, scopeDigest: preparedActionDigest(scope), expiresAt: scope.expiresAt, claimedAt: new Date().toISOString() };
    return executeAuthorizedAction({ context, scope, claim, revalidateBeforeEffect: async () => claim }, permit => executeCustomApiPlan(context.userId, made, permit));
  };
  const mail = { to: ['amina@client.example'], subject: 'Hello', text: `long ${'text '.repeat(20_000)}` };
  assert.equal(runsWithoutAsking(await plan('SEND_EMAIL', mail), 'full_access'), false);
  assert.equal(runsWithoutAsking(await plan('DELETE_EMAILS', { ids: [5] }), 'full_access'), false);
  assert.equal(runsWithoutAsking(await plan('MARK_EMAILS', { ids: [5], as: 'read' }), 'full_access'), true);
  assert.equal(runsWithoutAsking(await plan('SEND_EMAIL', mail), 'no_ask'), true);
  await assert.rejects(plan('SEND_EMAIL', { subject: 'x', text: 'y' }), /missing: to/);
  // A file from the chat goes with the mail, and one that was not approved or is gone sends nothing.
  const offer = { name: 'Offer ü.pdf', mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4 synthetic offer') };
  const tool = (await customApiCandidates(context, 'action', 'send an email from work mail')).find(one => one.slug.endsWith('_SEND_EMAIL'))!;
  assert.deepEqual((schemaWithFiles(tool.inputSchema, [offer.name]).schema as any).properties.attachments.items.enum, [offer.name]);
  const placed = withFiles(context.userId, tool.inputSchema, { to: mail.to, subject: 'Your offer', text: 'Attached.', attachments: [offer.name] }, [offer]);
  assert.equal(placed.missing, false);
  await go('SEND_EMAIL', placed.arguments);
  assert.match(sent.at(-1)!.data, /Content-Type: application\/pdf/); assert.ok(sent.at(-1)!.data.replace(/\s/g, '').includes(offer.bytes.toString('base64')));
  const count = sent.length, [ref] = refsIn(placed.arguments);
  await assert.rejects(go('SEND_EMAIL', { ...placed.arguments, attachments: [{ ...ref, sha256: createHash('sha256').update('another file').digest('hex') }] }), /no longer here, so nothing was sent/);
  assert.equal(sent.length, count);
  // The files of a received email are opened only when asked for; a logo inside the text is not one of them.
  put('INBOX', 11, 'From: amina@client.example\r\nTo: me@firm.example\r\nSubject: Bill\r\nDate: Thu, 04 Dec 2026 10:00:00 +0000\r\nMessage-ID: <b@client.example>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=mix',
    `--mix\r\nContent-Type: multipart/related; boundary=rel\r\n\r\n--rel\r\nContent-Type: text/html\r\n\r\n<p>See the bill <img src="cid:logo"></p>\r\n--rel\r\nContent-Type: image/png\r\nContent-ID: <logo>\r\nContent-Transfer-Encoding: base64\r\n\r\niVBORw0KGgo=\r\n--rel--\r\n--mix\r\nContent-Type: text/csv; name="bill.csv"\r\nContent-Disposition: attachment; filename="bill.csv"\r\n\r\nitem,price\r\nlamp,40\r\n--mix--`);
  assert.equal((await go('READ_EMAILS', { ids: [11] })).files, undefined);
  const bill = (await go('READ_EMAILS', { ids: [11], open_attachments: true })).files!;
  assert.deepEqual(bill.map(one => one.name), ['bill.csv']); assert.match(bill[0]!.text, /lamp,40/);
  assert.match(receivedFile(bill[0]!.id)!.bytes.toString(), /lamp,40/);
  folders.get('INBOX')!.mails.pop();
  const before = sent.length;
  assert.equal(((await go('SEND_EMAIL', mail)).data as { sent: boolean }).sent, true);
  assert.equal(sent.length, before + 1);
  assert.ok(receipts.some(one => one.includes(createHash('sha256').update('https://smtp.firm.example/').digest('hex'))));
  const listed = await go('SEARCH_EMAILS', { From: 'amina' });
  assert.deepEqual((listed.data as { emails: Array<{ id: number }> }).emails.map(one => one.id), [5]);
  await assert.rejects(go('SEND_EMAIL', { ...mail, to: ['nobody@client.example'] }), (error: Error & { providerMessage?: string }) => /no such person/.test(error.providerMessage ?? '') && !JSON.stringify([error.message, error.providerMessage]).includes(SECRET));
  for (const op of MAILBOX_OPERATIONS) assert.ok(op.summary.length < 90 && op.parameters.every(one => one.description), op.key);
});
