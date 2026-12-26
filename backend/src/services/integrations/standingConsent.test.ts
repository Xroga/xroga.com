import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runsWithoutAsking } from './standingConsent.js';

const plan = (toolSlug: string, args: Record<string, unknown> = {}, extra: Partial<{ toolkit: string; risk: string; forceConfirmation: boolean }> = {}) =>
  ({ toolkit: extra.toolkit ?? toolSlug.split('_')[0]!.toLowerCase(), toolSlug, risk: extra.risk ?? 'write', arguments: args, ...(extra.forceConfirmation ? { forceConfirmation: true } : {}) });

test('everyday creating and editing runs directly with full access', () => {
  for (const slug of ['SHOPIFY_CREATE_PRODUCT', 'NOTION_UPDATE_PAGE', 'GMAIL_CREATE_EMAIL_DRAFT'.replace('_EMAIL', ''), 'GOOGLESHEETS_APPEND_ROW']) {
    assert.equal(runsWithoutAsking(plan(slug, { title: 'Mug' }), 'full_access'), true, slug);
  }
});

test('removing, paying, reaching others and changing access still ask', () => {
  for (const slug of ['SHOPIFY_DELETE_PRODUCT', 'STRIPE_CREATE_REFUND', 'STRIPE_CREATE_PAYMENT_LINK', 'GMAIL_SEND_EMAIL', 'SLACK_UPDATE_MESSAGE',
    'GITHUB_ADD_COLLABORATOR', 'GOOGLEDRIVE_UPDATE_PERMISSION', 'SUPABASE_RUN_SQL', 'TWITTER_CREATE_TWEET', 'ACME_FROBNICATE']) {
    assert.equal(runsWithoutAsking(plan(slug), 'full_access'), false, slug);
  }
});

test('an everyday action that reaches someone else through its arguments asks', () => {
  assert.equal(runsWithoutAsking(plan('GOOGLECALENDAR_CREATE_EVENT', { attendees: ['a@example.com'] }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('NOTION_CREATE_PAGE', { body: { note: 'write to a@example.com' } }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('GITHUB_CREATE_REPOSITORY', { visibility: 'private' }), 'full_access'), true);
  assert.equal(runsWithoutAsking(plan('GITHUB_CREATE_REPOSITORY', { visibility: 'public' }), 'full_access'), false);
});

test('other settings, unknown risk, reviewed workflows and Xroga native steps always ask', () => {
  const edit = plan('NOTION_UPDATE_PAGE');
  for (const mode of ['always_ask', 'read_only', 'low_risk'] as const) assert.equal(runsWithoutAsking(edit, mode), false);
  assert.equal(runsWithoutAsking({ ...edit, risk: 'unknown' }, 'full_access'), false);
  assert.equal(runsWithoutAsking({ ...edit, forceConfirmation: true }, 'full_access'), false);
  assert.equal(runsWithoutAsking({ ...edit, toolkit: 'xroga-native-billing' }, 'full_access'), false);
});

test('an ordinary edit that publishes, ends or opens something, or writes a self-running file, asks', () => {
  const risky: Array<[string, Record<string, unknown>]> = [
    ['GITHUB_UPDATE_REPOSITORY', { private: false }],
    ['SHOPIFY_UPDATE_PRODUCT', { product: { status: 'active' } }],
    ['LINEAR_UPDATE_ISSUE', { state: 'cancelled' }],
    ['NOTION_UPDATE_PAGE', { archived: true }],
    ['GITHUB_CREATE_FILE', { path: '.github/workflows/run.yml' }],
    ['GITHUB_UPDATE_FILE', { path: 'app/.env' }],
  ];
  for (const [slug, args] of risky) assert.equal(runsWithoutAsking(plan(slug, args), 'full_access'), false, slug);
  assert.equal(runsWithoutAsking(plan('GITHUB_UPDATE_FILE', { path: 'src/app.ts' }), 'full_access'), true);
});

test('Full access chosen in the chat bar still asks about keys, passwords and card details', () => {
  const at = (toolkit: string, toolSlug: string, args: Record<string, unknown> = {}) => runsWithoutAsking({ toolkit, toolSlug, risk: 'write', arguments: args }, 'no_ask');
  assert.equal(at('openai', 'OPENAI_CREATE_API_KEY'), false);
  assert.equal(at('github', 'GITHUB_CREATE_REPOSITORY_SECRET'), false);
  assert.equal(at('zoom', 'ZOOM_CREATE_MEETING', { settings: { password: 'x1' } }), false);
  assert.equal(at('shop', 'SHOP_UPDATE_CUSTOMER', { cardNumber: '4242' }), false);
  // The page mark of a list and an empty field are not keys.
  assert.equal(at('googledocs', 'GOOGLEDOCS_CREATE_DOCUMENT', { title: 'Plan', page_token: 'p2', password: '' }), true);
  assert.equal(at('trello', 'TRELLO_CREATE_CARD', { name: 'Call Sam' }), true);
});

test('Full access chosen in the chat bar asks only about money and forced confirmations', () => {
  const plan = (toolkit: string, toolSlug: string, extra: object = {}) => ({ toolkit, toolSlug, risk: 'destructive', arguments: { to: 'a@example.com' }, ...extra });
  assert.equal(runsWithoutAsking(plan('gmail', 'GMAIL_SEND_EMAIL'), 'no_ask'), true);
  assert.equal(runsWithoutAsking(plan('github', 'GITHUB_DELETE_A_REPOSITORY'), 'no_ask'), true);
  assert.equal(runsWithoutAsking(plan('gmail', 'GMAIL_SEND_EMAIL'), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('stripe', 'STRIPE_CREATE_CUSTOMER'), 'no_ask'), false);
  assert.equal(runsWithoutAsking(plan('shopify', 'SHOPIFY_CREATE_ORDER'), 'no_ask'), false);
  assert.equal(runsWithoutAsking(plan('gmail', 'GMAIL_SEND_EMAIL', { forceConfirmation: true }), 'no_ask'), false);
});

// Real action names from a live create/edit/delete run on Gmail, Calendar, Docs, Sheets and Drive (2026-12-23).
test('real Google edit actions run under Full access; trash, delete and send still ask', async () => {
  const { classifyComposioToolRisk } = await import('./composioClient.js');
  const auto = (slug: string, args: Record<string, unknown> = {}) =>
    runsWithoutAsking({ toolkit: slug.split('_')[0]!.toLowerCase(), toolSlug: slug, risk: classifyComposioToolRisk(slug), arguments: args }, 'full_access');
  for (const slug of ['GOOGLECALENDAR_PATCH_EVENT', 'GOOGLEDOCS_INSERT_TEXT_ACTION', 'GMAIL_CREATE_EMAIL_DRAFT', 'GMAIL_UPDATE_DRAFT',
    'GOOGLESHEETS_VALUES_UPDATE', 'GOOGLEDRIVE_UPDATE_FILE_METADATA_PATCH', 'GOOGLEDRIVE_UNTRASH_FILE']) assert.equal(auto(slug), true, slug);
  for (const slug of ['GOOGLEDRIVE_TRASH_FILE', 'GOOGLEDRIVE_EMPTY_TRASH', 'GOOGLESHEETS_CLEAR_VALUES', 'GOOGLECALENDAR_DELETE_EVENT',
    'GMAIL_DELETE_DRAFT', 'GMAIL_SEND_EMAIL', 'GMAIL_SEND_DRAFT', 'GOOGLEDRIVE_CREATE_PERMISSION']) assert.equal(auto(slug), false, slug);
  assert.equal(classifyComposioToolRisk('GOOGLEDRIVE_TRASH_FILE'), 'destructive');
  // A draft already addressed to someone, or a calendar edit that notifies guests, still asks.
  assert.equal(auto('GMAIL_CREATE_EMAIL_DRAFT', { recipient_email: 'someone@example.com' }), false);
  assert.equal(auto('GOOGLECALENDAR_PATCH_EVENT', { attendees: ['someone@example.com'] }), false);
});

test('the planner app description reaches app search only without private detail', async () => {
  const { searchIntent } = await import('./composioClient.js');
  const { appSearchFrom } = await import('../../ai/universal/goalContract.js');
  assert.equal(appSearchFrom('move an event to a new time in Google Calendar'), 'move an event to a new time in Google Calendar');
  for (const check of [searchIntent, appSearchFrom]) {
    assert.equal(check('run ${secret}') ?? '', check === searchIntent ? 'run' : '');
    assert.equal(check(42), null);
  }
  for (const text of ['send a message to someone@example.com in Gmail', 'open https://example.com in Notion', 'find invoice 20261223 in Stripe']) {
    assert.equal(appSearchFrom(text), null);
  }
  // What leaves for app search is only generic action words, in order: never names, subjects, addresses or numbers.
  assert.equal(searchIntent('move an event to a new time in Google Calendar'), 'move event new time calendar');
  assert.equal(searchIntent('find the email from Sarah Khan about her divorce settlement in Gmail'), 'find email');
  assert.equal(searchIntent('send a message to someone@example.com in Gmail'), 'send message');
  assert.equal(searchIntent('find invoice 20261223 in Stripe'), 'find invoice');
  assert.equal(searchIntent('Sarah Khan divorce settlement'), null);
});

test('word forms only raise risk: a change never becomes a read through a plural', async () => {
  const { classifyComposioToolRisk } = await import('./composioClient.js');
  for (const slug of ['GITHUB_RERUN_CHECKS', 'SLACK_MUTE_LISTS', 'NOTION_LOCK_VIEWS']) assert.notEqual(classifyComposioToolRisk(slug), 'read', slug);
  assert.equal(classifyComposioToolRisk('GITHUB_LIST_CHECKS'), 'read');
  assert.equal(classifyComposioToolRisk('SLACK_LIST_CHANNELS'), 'read');
});

// Real Slack names from the live run (2026-12-23): plural verbs must read like their base word.
test('plural and past verb forms are sorted like the base word', async () => {
  const { classifyComposioToolRisk, verbForms } = await import('./composioClient.js');
  assert.equal(classifyComposioToolRisk('SLACK_DELETES_A_MESSAGE_FROM_A_CHAT'), 'destructive');
  assert.equal(classifyComposioToolRisk('SLACK_UPDATES_A_SLACK_MESSAGE'), 'write');
  assert.ok(verbForms('UPDATES').includes('UPDATE') && verbForms('DELETED').includes('DELETE') && verbForms('ADDED').includes('ADD'));
  assert.deepEqual(verbForms('ACCESS'), ['ACCESS']);
  const auto = (slug: string) => runsWithoutAsking({ toolkit: slug.split('_')[0]!.toLowerCase(), toolSlug: slug, risk: classifyComposioToolRisk(slug), arguments: {} }, 'full_access');
  assert.equal(auto('NOTION_UPDATES_PAGE'), true);
  assert.equal(auto('SLACK_DELETES_A_MESSAGE_FROM_A_CHAT'), false);
});

test('adding a guest, user or follower changes who can see the item, so Full access still asks', () => {
  for (const toolSlug of ['CLICKUP_ADD_GUEST_TO_TASK', 'ASANA_ADD_FOLLOWERS_TO_TASK', 'CLICKUP_ADD_USER_TO_LIST']) {
    assert.equal(runsWithoutAsking({ toolkit: toolSlug.split('_')[0].toLowerCase(), toolSlug, risk: 'write', arguments: { task_id: 'abc', guest_id: 42 } }, 'full_access'), false, toolSlug);
  }
  assert.equal(runsWithoutAsking({ toolkit: 'clickup', toolSlug: 'CLICKUP_UPDATE_TASK', risk: 'write', arguments: { task_id: 'abc', name: 'x' } }, 'full_access'), true);
});

test("one tool's own setting: Always allow runs it without asking, but never a payment", () => {
  assert.equal(runsWithoutAsking(plan('GMAIL_SEND_EMAIL', { to: 'a@example.com' }), 'full_access', 'allow'), true);
  assert.equal(runsWithoutAsking(plan('SUPABASE_DELETE_BRANCH'), 'always_ask', 'allow'), true);
  for (const slug of ['STRIPE_CREATE_REFUND', 'SHOPIFY_CREATE_ORDER', 'ACME_CREATE_PAYMENT']) {
    assert.equal(runsWithoutAsking(plan(slug), 'full_access', 'allow'), false, slug);
  }
  assert.equal(runsWithoutAsking(plan('XROGA_CREATE_CHECKOUT', {}, { toolkit: 'xroga-native-billing' }), 'no_ask', 'allow'), false);
  assert.equal(runsWithoutAsking(plan('GMAIL_SEND_EMAIL', {}, { forceConfirmation: true }), 'no_ask', 'allow'), false);
});

test("one tool's own setting: Needs approval and Blocked always stop it, whatever the app allows", () => {
  for (const setting of ['ask', 'block'] as const) {
    assert.equal(runsWithoutAsking(plan('NOTION_UPDATE_PAGE', { title: 'x' }), 'full_access', setting), false, setting);
    assert.equal(runsWithoutAsking(plan('NOTION_UPDATE_PAGE', { title: 'x' }), 'no_ask', setting), false, setting);
  }
  assert.equal(runsWithoutAsking(plan('NOTION_UPDATE_PAGE', { title: 'x' }), 'full_access', undefined), true);
});

test('doing something again is still doing it: re-request, re-run and retry are not reads', async () => {
  const { classifyComposioToolRisk } = await import('./composioClient.js');
  for (const slug of ['GITHUB_REREQUEST_CHECK_SUITE', 'GITHUB_RERUN_WORKFLOW', 'GITHUB_RETRY_CHECK_RUN']) assert.notEqual(classifyComposioToolRisk(slug), 'read', slug);
  assert.equal(classifyComposioToolRisk('GITHUB_GET_CHECK_SUITE'), 'read');
});
