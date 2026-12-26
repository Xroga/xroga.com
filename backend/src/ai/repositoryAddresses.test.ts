import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repositoryForBuilder } from './browserBuilderStep.js';

test('the map of a large repository tells which addresses each unseen file answers', () => {
  const big = '// filler\n'.repeat(60);
  const { outline } = repositoryForBuilder([
    { path: 'api/orders.ts', content: `${big}router.get('/orders/:id', show);\nrouter.post("/orders", make);\nconst map = new Map(); map.get('/no');` },
    { path: 'api/users.py', content: `${big}@app.get("/users")\ndef users(): pass\nurlpatterns = [\n    path("admin/", admin),\n]` },
    { path: 'src/Pay.java', content: `${big}@PostMapping("/pay")\npublic void pay() {}` },
    { path: 'routes/web.php', content: `${big}Route::get('/home', [Home::class, 'show']);` },
  ], 10);
  assert.match(outline, /api\/orders\.ts[\s\S]*answers: router\.get \/orders\/:id, router\.post \/orders\n/);
  assert.match(outline, /answers: .*@?app\.get \/users, path admin\//);
  assert.match(outline, /answers: @PostMapping \/pay/);
  assert.match(outline, /answers: Route::get \/home/);
  assert.doesNotMatch(outline, /answers:.*\/no\b/);
});
