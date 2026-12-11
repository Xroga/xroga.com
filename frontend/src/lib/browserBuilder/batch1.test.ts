import assert from 'node:assert/strict';
import test from 'node:test';
import { staticProblems } from './guards';
import { withDockerfile } from './runPlan';

test('a new page without a viewport tag is a problem', () => {
  assert.equal(staticProblems({ 'index.html': '<head></head><body></body>' }).length, 1);
  assert.equal(staticProblems({ 'index.html': '<head><meta name="viewport" content="width=device-width"></head><body></body>' }).length, 0);
});

test('a server project is downloaded with a Dockerfile and a plain page is not', () => {
  const server = withDockerfile({ 'package.json': '{"scripts":{"start":"node server.js"},"dependencies":{"express":"^4"}}', 'server.js': '' });
  assert.match(server.Dockerfile!, /^FROM node:22-slim[\s\S]*RUN npm install\nCMD npm run start\n$/);
  assert.match(withDockerfile({ 'requirements.txt': 'fastapi\n', 'main.py': 'from fastapi import FastAPI' }).Dockerfile!, /uvicorn \S+ --host 0\.0\.0\.0/);
  assert.equal(withDockerfile({ 'index.html': '<p>hi</p>' }).Dockerfile, undefined);
});
