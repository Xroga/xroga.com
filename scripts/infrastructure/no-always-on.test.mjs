import test from 'node:test';
import assert from 'node:assert/strict';
import { checkManifestText, checkCommand, checkLive, checkFiles } from './no-always-on.mjs';

test('the repository scan finds always-on settings in deploy files and names the file', () => {
  const found = checkFiles([
    { path: 'deploy/a.yaml', text: "run.googleapis.com/cpu-throttling: 'false'\n" },
    { path: '.github/workflows/b.yml', text: '        run: gcloud run deploy x --min-instances 2\n' },
    { path: 'deploy/ok.yaml', text: "run.googleapis.com/cpu-throttling: 'true'\n" },
    { path: 'docs/c.md', text: 'gcloud run deploy x --no-cpu-throttling' },
    { path: 'scripts/x.test.mjs', text: 'gcloud run deploy x --no-cpu-throttling' },
    { path: 'scripts/infrastructure/no-always-on.mjs', text: '--no-cpu-throttling' },
  ]);
  assert.deepEqual(found.map(f => f.split(':')[0]), ['deploy/a.yaml', '.github/workflows/b.yml']);
});

const revision = (annotations = {}) => ({ metadata: { name: 'r1', annotations } });
const ok = { 'run.googleapis.com/cpu-throttling': 'true', 'autoscaling.knative.dev/minScale': '0' };
const service = (over = {}) => ({ metadata: { name: 'api', annotations: {} }, spec: { template: { metadata: { annotations: ok } } },
  status: { traffic: [{ revisionName: 'r1', percent: 100 }] }, ...over });

test('request-based commands pass', () => {
  for (const c of ['gcloud run deploy api --image x --cpu-throttling --min-instances=0',
    'gcloud run services update api --min 0 --region us-east4', 'gcloud run services update-traffic api --to-latest',
    'gcloud run services list', 'git commit -m "never use --no-cpu-throttling"', 'grep -rn min-instances docs'])
    assert.deepEqual(checkCommand(c), [], c);
});

test('commands that bring always-on billing back are refused', () => {
  for (const c of ['gcloud run deploy api --image x --no-cpu-throttling',
    'gcloud run services update api --min-instances=1', 'gcloud run services update api --min 2',
    'gcloud beta run deploy api --min-instances default', 'gcloud run services update api --scaling=1',
    '"/c/Program Files/gcloud.cmd" run deploy api --no-cpu-throttling', 'cd x && gcloud run deploy api \\\n --min-instances 3',
    'gcloud run services update api --update-annotations=run.googleapis.com/cpu-throttling=false',
    'gcloud run services update-traffic api --set-tags=a=r1 --min-instances=1'])
    assert.ok(checkCommand(c).length, c);
});

test('a manifest passed to services replace is read', () => {
  const read = () => "annotations:\n  run.googleapis.com/cpu-throttling: 'false'\n";
  assert.ok(checkCommand('gcloud run services replace svc.yaml --region us-east4', { read }).length);
  assert.deepEqual(checkCommand('gcloud run services replace svc.yaml', { read: () => "run.googleapis.com/cpu-throttling: 'true'" }), []);
  assert.ok(checkCommand('gcloud run services replace gone.yaml', { read: () => { throw new Error('no file'); } }).length);
});

test('traffic cannot move to or tag an always-on revision', () => {
  const describe = () => revision({ 'run.googleapis.com/cpu-throttling': 'false' });
  assert.ok(checkCommand('gcloud run services update-traffic api --to-revisions=r1=100', { describe }).length);
  assert.ok(checkCommand('gcloud run services update-traffic api --update-tags old=r1', { describe }).length);
  assert.deepEqual(checkCommand('gcloud run services update-traffic api --to-revisions=r1=100', { describe: () => revision(ok) }), []);
});

test('manifest text: every prohibited form', () => {
  for (const text of ['"autoscaling.knative.dev/minScale": "1"', "run.googleapis.com/minScale: 2", 'minInstanceCount: 1',
    'run.googleapis.com/scalingMode: manual', '"run.googleapis.com/cpu-throttling":"false"', 'cpuIdle: false'])
    assert.ok(checkManifestText(text).length, text);
  assert.deepEqual(checkManifestText('autoscaling.knative.dev/maxScale: "3"\nautoscaling.knative.dev/minScale: "0"'), []);
});

test('live check covers the service, its template and every tagged or serving revision', () => {
  assert.deepEqual(checkLive([service()], { r1: revision(ok) }), []);
  assert.ok(checkLive([service({ metadata: { name: 'api', annotations: { 'run.googleapis.com/minScale': '1' } } })], { r1: revision(ok) }).length);
  const tagged = service({ status: { traffic: [{ revisionName: 'r1', percent: 100 }, { revisionName: 'old', tag: 'old' }] } });
  assert.match(checkLive([tagged], { r1: revision(ok), old: revision({ 'autoscaling.knative.dev/minScale': '1' }) }).join(), /old/);
  assert.ok(checkLive([tagged], { r1: revision(ok) }).length, 'an unreadable revision is not a pass');
  assert.ok(checkLive([], {}).length, 'no services read is not a pass');
});
