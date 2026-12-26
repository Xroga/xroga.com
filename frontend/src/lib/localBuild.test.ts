import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { EngineeringArtifact } from './engineeringArtifact';
import { localBuild, staticPreview } from './localBuild';

const artifact = (over: Record<string, unknown>) => ({ repository: null, projectFilesMode: 'snapshot', verified: false, ...over }) as unknown as EngineeringArtifact;
const files = [{ path: 'index.html', content: '<h1>Hi</h1>' }];

test('a build without a repository offers its files, and says whether it was verified', () => {
  assert.deepEqual(localBuild(artifact({ projectFiles: files })), { projectName: null, verified: false, files });
  assert.equal(localBuild(artifact({ projectFiles: files, verified: true }))!.verified, true);
});

test('repository builds, partial file lists and empty builds are left to the existing flow', () => {
  assert.equal(localBuild(artifact({ projectFiles: files, repository: { owner: 'a', repo: 'b' } })), null);
  assert.equal(localBuild(artifact({ projectFiles: files, projectFilesMode: undefined })), null);
  assert.equal(localBuild(artifact({ projectFiles: [] })), null);
});

test('a plain website previews as one page with its own styles and scripts', () => {
  const page = staticPreview([
    { path: 'site/index.html', content: '<head><link rel="stylesheet" href="css/a.css"><script src="/site/early.js" defer></script></head><body><p>x</p><script src="b.js"></script><script src="https://cdn.example/c.js"></script></body>' },
    { path: 'site/css/a.css', content: 'p{color:red}' },
    { path: 'site/b.js', content: 'say("</script>", "$&")' },
    { path: 'site/early.js', content: 'later()' },
  ]);
  assert.match(page, /<style>p\{color:red\}<\/style>/);
  assert.ok(page.includes('say("<\\/script>", "$&")'));
  assert.match(page, /src="https:\/\/cdn\.example\/c\.js"/);
  assert.ok(page.indexOf('later()') > page.indexOf('<p>x</p>'));
});

test('an extension previews its popup, and a project needing a build step offers no broken preview', () => {
  assert.match(staticPreview([
    { path: 'manifest.json', content: '{"manifest_version":3,"action":{"default_popup":"ui/popup.html"}}' },
    { path: 'index.html', content: 'home' },
    { path: 'ui/popup.html', content: 'popup' },
  ]), /^popup$/);
  assert.equal(staticPreview([{ path: 'index.html', content: '<script type="module" src="/src/main.jsx"></script>' }, { path: 'src/main.jsx', content: 'x' }]), '');
  assert.equal(staticPreview([{ path: 'background.js', content: 'x' }]), '');
});

test('the workspace previews project files only when no repository is open', () => {
  const panel = readFileSync(new URL('../components/terminal/DevWorkspacePanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /repo\s*\?\s*''\s*:\s*staticPreview\(projectFiles\)/);
});

test('a site whose script files import each other still has a preview', () => {
  const page = staticPreview([
    { path: 'index.html', content: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><canvas></canvas><script type="module" src="script.js"></script></body></html>' },
    { path: 'styles.css', content: 'canvas{width:100%}' },
    { path: 'script.js', content: "import { start } from './scene.js';\nstart();" },
    { path: 'scene.js', content: "export async function start() { await import('https://cdn.example/three.js'); }" },
  ]);
  assert.match(page, /importmap/);
  assert.match(page, /@xroga\/script\.js/);
  assert.match(page, /@xroga\/scene\.js/);
  assert.match(page, /canvas\{width:100%\}/);
});
