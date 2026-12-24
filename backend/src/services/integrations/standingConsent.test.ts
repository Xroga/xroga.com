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
