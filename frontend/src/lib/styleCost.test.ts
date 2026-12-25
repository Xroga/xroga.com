import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));

/** The last part of a selector: what the rule styles. Text inside brackets is not split. */
function subject(selector: string): string {
  let depth = 0, start = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const sign = selector[i]!;
    if ('(['.includes(sign)) depth += 1;
    else if (')]'.includes(sign)) depth -= 1;
    else if (!depth && /[\s>+~]/.test(sign)) start = i + 1;
  }
  return selector.slice(start);
}
function parts(list: string): string[] {
  const out = ['']; let depth = 0;
  for (const sign of list) { if (sign === '(') depth += 1; if (sign === ')') depth -= 1; if (sign === ',' && !depth) out.push(''); else out[out.length - 1] += sign; }
  return out.map(part => part.trim()).filter(Boolean);
}
/** A rule that looks inside with :has() and then styles "anything": the browser restyles the whole page at every change. */
export const costly = (selector: string) => parts(selector).filter(one => {
  const last = subject(one), before = one.slice(0, one.length - last.length);
  return before.includes(':has(') && !/^[a-z]/i.test(last) && !/[.#[]/.test(last.replace(/:(?:not|has)\((?:[^()]|\([^()]*\))*\)/g, '')) && !/^:(?:is|where)\(\s*[a-z.#[]/i.test(last) && !/^::/.test(last);
});

test('a rule that looks inside and styles anything is found', () => {
  assert.equal(costly('.a:has(> .b):not(.c) > * + *').length, 1);
  assert.equal(costly('.t:has(> tr > th:nth-child(4)) tr > :first-child').length, 1);
  assert.equal(costly('.t:has(> tr) tr > :is(th, td):first-child, .a:has(.b), .a:has(> .b) > * + .c, .a > * + *, .a:has(x) > li').length, 0);
});

test('no style of the site makes the browser restyle the whole page at every added word', () => {
  // Measured on 2026-12-25 in the live Workspace: four such rules made one added element cost 277 ms instead of about 10.
  const slow = (readdirSync(root, { recursive: true }) as string[]).filter(file => file.endsWith('.css')).flatMap(file => {
    const text = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    return [...text.matchAll(/([^{};]+)\{/g)].filter(([, selector]) => selector!.includes(':has(')).flatMap(([, selector]) => costly(selector!.trim()).map(one => `${file}: ${one}`));
  });
  assert.deepEqual(slow, []);
});
