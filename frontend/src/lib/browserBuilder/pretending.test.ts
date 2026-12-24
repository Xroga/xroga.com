import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataWarnings, staticProblems } from './guards';
import { mergesVariants } from './pretending';

test('an order confirmed by a timer is told to the person and is not a repair', () => {
  const page = `export function Checkout(){ const pay = () => { setLoading(true); setTimeout(() => { clearCart(); setOrderPlaced(true); }, 1800); }; return <button onClick={pay}>Place order</button>; }`;
  assert.match(dataWarnings({ 'src/Checkout.tsx': page }).join(), /No payment is taken/);
  assert.deepEqual(staticProblems({ 'src/Checkout.tsx': page }), []);
  const awaited = `async function submit(){ await new Promise((r) => setTimeout(r, 2000)); setOrderNumber('NX-' + Date.now()); } // checkout`;
  assert.match(dataWarnings({ 'src/checkout.tsx': awaited }).join(), /No payment is taken/);
  // Nothing is said about one that really asks a server, says it is a demo, or was there before.
  assert.deepEqual(dataWarnings({ 'src/Checkout.tsx': page.replace('setLoading(true);', "await fetch('/api/orders');") }), []);
  assert.deepEqual(dataWarnings({ 'src/Checkout.tsx': page.replace('Place order', 'Place demo order') }), []);
  assert.deepEqual(dataWarnings({ 'src/Checkout.tsx': page }, { 'src/Checkout.tsx': page }), []);
});

test('a sign-in nobody checks and a wait added on purpose are named', () => {
  const login = `const onSubmit = () => { setTimeout(() => { setUser({ name: email }); }, 800); }; <input type="password" />`;
  assert.match(dataWarnings({ 'Login.jsx': login }).join(), /without checking the password/);
  assert.match(dataWarnings({ 'api.ts': `export const products = async () => { await new Promise((resolve) => setTimeout(resolve, 500)); return list; };` }).join(), /waits 500 ms on purpose/);
  for (const fine of [
    `const id = setTimeout(() => setCopied(false), 1500);`,
    `async function retry(){ for (let attempt = 0; ; attempt++) { try { return await fetch(url); } catch { await new Promise((r) => setTimeout(r, 400)); } } }`,
    `useEffect(() => { const t = setTimeout(() => setQuery(text), 250); return () => clearTimeout(t); }, [text]);`,
  ]) assert.deepEqual(dataWarnings({ 'a.ts': fine }), [], fine);
});

test('a cart that joins two sizes of one product is repaired; one that keeps them apart is not', () => {
  const wrong = `const addToCart = (product, size, color) => setCart((cart) => { const found = cart.find((item) => item.id === product.id); return found ? cart.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item) : [...cart, { ...product, size, color, quantity: 1 }]; });`;
  assert.match(staticProblems({ 'cart.ts': wrong }).join(), /two sizes or colours/);
  assert.equal(mergesVariants(wrong.replace('item.id === product.id)', 'item.id === product.id && item.size === size)')), false);
  assert.equal(mergesVariants("addToCart = (product, size) => { const id = `${product.id}-${size}`; const found = cart.find((item) => item.id === id); quantity }"), false);
  assert.equal(mergesVariants(`const addToCart = (product) => { const found = cart.find((item) => item.id === product.id); if (found) found.quantity += 1; }`), false);
  assert.deepEqual(staticProblems({ 'cart.ts': wrong }, { 'cart.ts': wrong }), []);
});
