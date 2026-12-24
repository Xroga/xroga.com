import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folderPlans, runPlan, runWords } from './runPlan';

test('each kind of project says how it is installed and started', () => {
  const start = (files: Record<string, string>) => runPlan(files)?.start;
  assert.deepEqual(runPlan({ 'package.json': '{"scripts":{"build":"next build","start":"next start"}}', '.nvmrc': 'v22\n' }), { language: 'Node.js', version: '22', install: 'npm install', build: 'npm run build', start: 'npm run start' });
  assert.equal(start({ 'manage.py': '', 'requirements.txt': 'django' }), 'python manage.py migrate && python manage.py runserver');
  assert.equal(start({ 'main.py': 'from fastapi import FastAPI' }), 'uvicorn main:app');
  assert.equal(runPlan({ 'go.mod': 'module x\ngo 1.23\n' })?.version, '1.23');
  assert.equal(start({ 'Cargo.toml': '' }), 'cargo run');
  assert.equal(start({ 'artisan': '', 'composer.json': '{}' }), 'php artisan serve');
  assert.equal(start({ 'pom.xml': 'spring-boot' }), 'mvn spring-boot:run');
  assert.equal(start({ 'Api.csproj': '' }), 'dotnet run');
  assert.equal(start({ 'mix.exs': ':phoenix' }), 'mix phx.server');
  assert.equal(start({ 'pubspec.yaml': 'flutter:\n' }), 'flutter run');
  assert.equal(runPlan({ 'notes.txt': 'x' }), undefined);
});

test('a project with its parts in folders says how to start each of them', () => {
  const files = { 'README.md': 'x', 'web/package.json': '{"scripts":{"dev":"vite"}}', 'web/tools/package.json': '{}', 'services/api/requirements.txt': 'fastapi', 'services/api/main.py': 'from fastapi import FastAPI', 'scripts/clean.py': '' };
  assert.equal(runPlan(files), undefined);
  assert.deepEqual(folderPlans(files).map((part) => part.folder), ['web', 'services/api']);
  assert.equal(runWords(folderPlans(files)[1]!.plan, 'services/api'), 'To run the part in services/api on your computer (Python): cd services/api, then pip install -r requirements.txt, then uvicorn main:app');
});
