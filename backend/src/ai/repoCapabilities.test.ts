import test from 'node:test';
import assert from 'node:assert/strict';
import { repoAnswerNotes, repoNotes, repoPicks } from './repoCapabilities.js';
import { REPO_CAPABILITIES } from './repoCapabilities.data.js';
import { OWN_VERSIONS } from './repoOwnVersions.js';

test('all 300 repositories are listed, each once, with what it is', () => {
  assert.equal(REPO_CAPABILITIES.length, 300);
  assert.equal(new Set(REPO_CAPABILITIES.map((r) => r.name.toLowerCase())).size, 300);
  for (const repo of REPO_CAPABILITIES) assert.ok(repo.area && repo.about, repo.name);
});

test('every command draws on at least five, and not always the same five', () => {
  const asks = ['build a luxury car showroom website', 'a bakery landing page with a booking form', 'make the hero bigger'];
  const sets = asks.map((request) => repoPicks(request).map((r) => r.name));
  for (const set of sets) assert.ok(set.length >= 5 && set.length <= 12 && new Set(set).size === set.length, set.join());
  assert.ok(new Set(sets.map((set) => set.join())).size > 1);
  // Those drawn on only for how the work is done bring no code, so a small request stays small.
  assert.ok(repoNotes(asks[0]!).length < 5000);
  for (const site of asks.slice(0, 2)) assert.ok(repoPicks(site).length >= 10, 'a site draws on at least ten, for its sections');
});

test('a job with several parts gets several areas, a few at a time', () => {
  const picks = repoPicks('build an AI agent that does OCR on my PDF invoices and lets me chat with my documents');
  assert.ok(picks.length >= 5 && picks.length <= 10, String(picks.length));
  assert.ok(new Set(picks.map((r) => r.area)).size >= 3);
});

test('a repository named outright is always included, and the whole list is given on request', () => {
  const one = REPO_CAPABILITIES[100]!;
  assert.ok(repoPicks(`use ${one.name} in my project`).some((r) => r.name === one.name));
  assert.match(repoNotes('which repositories do you have, Xroga?'), /300 OPEN-SOURCE REPOSITORIES/);
});

test('an answer in words carries them only when software of that kind is the subject', () => {
  for (const request of ['what time is it in Lahore', 'find me good estate agents', 'write a poem about memory']) assert.equal(repoAnswerNotes(request), '', request);
  assert.match(repoAnswerNotes('how do I build an app that reads text out of scanned PDF invoices?'), /OPEN-SOURCE PROJECTS/);
});

test('every project whose licence would bind the person’s code has Xroga’s own way of building it', () => {
  const strict = REPO_CAPABILITIES.filter((r) => /GPL|SSPL|non-?commercial|BUSL|Elastic/i.test(r.licence));
  assert.equal(strict.length, 25);
  for (const repo of strict) assert.ok((OWN_VERSIONS[repo.name] ?? '').length > 80, repo.name);
  assert.match(repoNotes(`use ${strict[0]!.name} in my product`), /write Xroga’s own version/);
});

test('every install command names a package and nothing else', () => {
  for (const repo of REPO_CAPABILITIES) if (repo.install) assert.match(repo.install, /^(?:npm i|pip install|cargo add|go get) [@A-Za-z0-9._\/-]+$/, repo.name);
});
