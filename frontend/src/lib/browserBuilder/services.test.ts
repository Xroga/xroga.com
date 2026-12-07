import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repositoryName, usesSupabase, withSupabase } from './services';

const files = { 'script.js': 'createClient("__SUPABASE_URL__", "__SUPABASE_ANON_KEY__")' };

test('placeholders are filled only when the account has a project', () => {
  assert.equal(usesSupabase(files), true);
  assert.deepEqual(withSupabase(files, {}), files);
  assert.equal(withSupabase(files, { url: 'https://a.supabase.co', publicKey: 'pk' })['script.js'], 'createClient("https://a.supabase.co", "pk")');
});

test('a request becomes a safe repository name', () => {
  assert.equal(repositoryName('Make me a To-Do app!'), 'make-me-a-to-do-app');
  assert.equal(repositoryName('ایک ایپ'), 'xroga-build');
});
