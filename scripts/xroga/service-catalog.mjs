/**
 * Reads how outside services are called from Activepieces' integration definitions (MIT) and writes backend/src/data/services.json.
 * node scripts/xroga/service-catalog.mjs <activepieces checkout> <its commit>. The code is only read as text, never run.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [from, commit] = process.argv.slice(2), root = join(from, 'packages/pieces/community'), ts = createRequire(new URL('../../package.json', import.meta.url))('typescript');
const files = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((one) => (one.isDirectory() ? files(join(dir, one.name)) : /\.ts$/.test(one.name) && !/(\.(test|d)|schemas?|types|models?)\.ts$/.test(one.name) ? [join(dir, one.name)] : []));
const short = (text, most) => { const flat = String(text ?? '').replace(/\s+/g, ' ').trim(); return flat.length > most ? flat.slice(0, most).replace(/\s\S*$/, '') + '…' : flat; };
/** A string as it stands in the code; what is filled in at run time becomes {name}. */
function written(node, known) {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => { const inner = written(span.expression, known); const name = /([A-Za-z_$][\w$]*)[)\]'"!]*$/.exec(span.expression.getText()); return (inner ?? `{${name ? name[1] : 'value'}}`) + span.literal.text; }).join('');
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) { const a = written(node.left, known), b = written(node.right, known); return a === undefined && b === undefined ? undefined : (a ?? '{value}') + (b ?? '{value}'); }
  if (ts.isIdentifier(node)) return known.get(node.text);
  if (ts.isPropertyAccessExpression(node)) return ts.isIdentifier(node.expression) ? known.get(`${node.expression.text}.${node.name.text}`) : undefined;
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return written(node.expression, known);
  return undefined;
}
const field = (object, name) => object.properties.find((one) => one.name && one.name.getText().replace(/['"]/g, '') === name)?.initializer;
const callName = (node) => { const called = ts.isCallExpression(node) ? node.expression : undefined; return !called ? '' : ts.isIdentifier(called) ? called.text : ts.isPropertyAccessExpression(called) && ts.isIdentifier(called.expression) ? `${called.expression.text}.${called.name.text}` : ''; };
const walk = (node, see) => { see(node); node.forEachChild((child) => walk(child, see)); };
const VERB = /^(?:HttpMethod\.)?['"]?(GET|POST|PUT|PATCH|DELETE)['"]?$/i;

function service(folder) {
  const dir = join(root, folder), list = [join(dir, 'src/index.ts'), ...files(join(dir, 'src/lib'))].filter(existsSync), known = new Map(), parsed = list.map((path) => ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)), out = { id: folder, name: '', about: '', auth: [], base: [], actions: [], events: [] }, hosts = new Map(), heads = new Map();
  for (let round = 0; round < 2; round++) for (const file of parsed) walk(file, (node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const text = written(node.initializer, known); if (text !== undefined && text.length < 300) known.set(node.name.text, text);
      const object = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
      if (ts.isObjectLiteralExpression(object)) for (const one of object.properties) if (ts.isPropertyAssignment(one)) { const value = written(one.initializer, known); if (value !== undefined && value.length < 300) known.set(`${node.name.text}.${one.name.getText()}`, value); }
    }
  });
  for (const file of parsed) walk(file, (node) => {
    const name = callName(node), first = ts.isCallExpression(node) ? node.arguments[0] : undefined, object = first && ts.isObjectLiteralExpression(first) ? first : undefined;
    if (name === 'createPiece' && object) { out.name = written(field(object, 'displayName'), known) ?? folder; out.about = short(written(field(object, 'description'), known), 140); }
    const kind = /^PieceAuth\.(\w+)$/.exec(name)?.[1];
    if (kind && kind !== 'None' && object) {
      const one = { kind: { SecretText: 'key', OAuth2: 'oauth2', BasicAuth: 'basic', CustomAuth: 'fields' }[kind] ?? kind };
      for (const key of ['authUrl', 'tokenUrl']) { const value = written(field(object, key), known); if (value) one[key] = value; }
      const scope = field(object, 'scope'); if (scope && ts.isArrayLiteralExpression(scope)) { const scopes = scope.elements.map((item) => written(item, known)).filter(Boolean); if (scopes.length) one.scopes = scopes.slice(0, 12); }
      const props = field(object, 'props'); if (props && ts.isObjectLiteralExpression(props)) { const names = props.properties.map((item) => item.name?.getText()).filter(Boolean); if (names.length) one.fields = names.slice(0, 8); }
      const text = written(field(object, 'description'), known); if (text) one.how = short(text.replace(/[*#`>]|!?\[([^\]]*)\]\([^)]*\)/g, '$1'), 220);
      if (!out.auth.some((other) => other.kind === one.kind)) out.auth.push(one);
    }
    if (ts.isPropertyAssignment(node) && /^['"]?(?:[a-z]+-)*[a-z]+['"]?$/i.test(node.name.getText()) && node.parent.parent && ts.isPropertyAssignment(node.parent.parent) && node.parent.parent.name.getText() === 'headers') {
      const key = node.name.getText().replace(/['"]/g, ''), value = written(node.initializer, known) ?? node.initializer.getText();
      if (/auth|token|key|secret/i.test(key) && value.length < 80) { const said = /basic/i.test(value) ? 'Basic' : /bearer/i.test(value) ? 'Bearer {key}' : /^(\w+)[ =]\{/.exec(value)?.[0] ? value : '{key}'; heads.set(`${key}: ${said}`, (heads.get(`${key}: ${said}`) ?? 0) + 1); }
    }
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'BEARER_TOKEN') heads.set('Authorization: Bearer {key}', (heads.get('Authorization: Bearer {key}') ?? 0) + 1);
    if ((ts.isStringLiteralLike(node) || ts.isTemplateExpression(node))) {
      const text = written(node, known) ?? '', host = /^https:\/\/((?:[\w-]|\{\w+\})+(?:\.(?:[\w-]|\{\w+\})+)+)(\/(?:(?:api|rest|v\d[\w.]*|\d{4}-\d\d)(?:\/|$))*)?/i.exec(text);
      if (host && !/^(?:docs|help|support|developers?|cdn|www|app|dashboard|console|assets|static)\.|activepieces|github|example|youtube|postman/i.test(host[1])) { const base = `https://${host[1]}${(host[2] ?? '').replace(/\/$/, '')}`; hosts.set(base, (hosts.get(base) ?? 0) + (/BASE|API|URL/i.test(file.text.slice(node.parent.getStart(), node.parent.getStart() + 40)) ? 5 : 1)); }
    }
    if ((name === 'createAction' || name === 'createTrigger') && object) {
      const title = written(field(object, 'displayName'), known); if (!title) return;
      if (name === 'createTrigger') { const how = field(object, 'type')?.getText() ?? ''; out.events.push(/WEBHOOK/.test(how) ? `${title} (webhook)` : title); return; }
      const need = [], props = field(object, 'props');
      if (props && ts.isObjectLiteralExpression(props)) for (const one of props.properties) if (ts.isPropertyAssignment(one) && ts.isCallExpression(one.initializer)) { const about = one.initializer.arguments[0]; if (about && ts.isObjectLiteralExpression(about) && field(about, 'required')?.kind === ts.SyntaxKind.TrueKeyword) need.push(one.name.getText()); }
      let verb, path; const run = object.properties.find((one) => one.name?.getText() === 'run');
      if (run) walk(run, (inner) => {
        if (ts.isPropertyAssignment(inner)) { const key = inner.name.getText(); if (key === 'method') verb ??= VERB.exec(inner.initializer.getText())?.[1]?.toUpperCase(); if (/^(?:url|path|endpoint|resourceUri|resource)$/.test(key)) path ??= written(inner.initializer, known); }
        if (ts.isCallExpression(inner)) for (const [i, argument] of inner.arguments.entries()) { const found = argument.end - argument.pos < 30 ? VERB.exec(argument.getText())?.[1] : undefined; if (found && !verb) { verb = found.toUpperCase(); path ??= inner.arguments.filter((_, at) => at !== i).map((other) => written(other, known)).find((text) => text && /^(?:https:|\/|\{)/.test(text)); } }
      });
      const meta = field(object, 'aiMetadata'), again = meta && ts.isObjectLiteralExpression(meta) ? field(meta, 'idempotent')?.getText() : undefined, call = path && /[\/]/.test(path) ? `${verb ?? 'GET'} ${short(path.replace(/\?.*$/, ''), 130)}` : '';
      out.actions.push([title, call, need.slice(0, 10).join(' '), ...(again === 'false' ? ['once'] : [])]);
    }
  });
  const ranked = [...hosts].sort((a, b) => b[1] - a[1]).map(([base]) => base), logins = out.auth.flatMap((one) => [one.authUrl, one.tokenUrl]).filter(Boolean);
  const top = ranked.filter((base) => !logins.some((login) => login.startsWith(base) && !/api/.test(base)));
  out.base = top.filter((base, i) => !top.slice(0, i).some((earlier) => base.startsWith(earlier))).slice(0, 2);
  const head = [...heads].sort((a, b) => b[1] - a[1])[0]?.[0]; if (head) out.header = head;
  // The same start need not stand in every line.
  out.actions = out.actions.map(([title, call, ...rest]) => [title, out.base[0] ? call.replace(out.base[0], '') : call, ...rest]);
  out.events = out.events.slice(0, 30);
  return out;
}
const services = [], broken = [], started = Date.now();
for (const folder of readdirSync(root)) { try { const at = Date.now(), one = service(folder); if (Date.now() - at > 3000) console.log(folder, Date.now() - at, 'ms'); if (one.name && (one.base.length || one.actions.some((action) => action[1]))) services.push(one); else broken.push(folder); } catch (error) { broken.push(`${folder}: ${error.message}`); } }
const to = new URL('../../backend/src/data/services.json', import.meta.url); mkdirSync(new URL('.', to), { recursive: true });
writeFileSync(to, `{"source":"Activepieces, https://github.com/activepieces/activepieces at ${commit}, MIT, Copyright (c) 2020-2024 Activepieces Inc.","services":[\n${services.map((one) => JSON.stringify(one)).join(',\n')}\n]}\n`);
console.log(Date.now() - started, 'ms;', services.length, 'services', services.reduce((sum, one) => sum + one.actions.length, 0), 'actions', services.reduce((sum, one) => sum + one.actions.filter((action) => action[1]).length, 0), 'with a path;', services.filter((one) => one.header).length, 'with a header;', broken.length, 'without an address:', broken.slice(0, 40).join(' '));
