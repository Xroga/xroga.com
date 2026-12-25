import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELPERS, withHelpers } from './helpers';
import { SHOP, SHOP3D, SHOP3D_NAMES, SHOP_NAMES } from './shopHelper';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (body: string, names: readonly string[], around: Record<string, unknown> = {}): any => new Function(...Object.keys(around), `${body};return { ${names.join(', ')} };`)(...Object.values(around));
/** As much of three.js as the clothes are made with; apps bring the real one. */
class Colour { value = ''; constructor(value = '') { this.value = value; } set(value: string) { this.value = value; return this; } multiplyScalar() { return this; } }
class Material { color: Colour; map: unknown; constructor(ask: any = {}) { this.color = new Colour(ask.color); this.map = ask.map; } clone() { return new Material({ color: this.color.value, map: this.map }); } }
const spot = () => ({ x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); } });
class Shape { attributes: any = {}; index: number[] = []; setAttribute(name: string, value: unknown) { this.attributes[name] = value; } setIndex(index: number[]) { this.index = index; } computeVertexNormals() {} }
class Numbers { array: number[]; count: number; constructor(array: number[], size: number) { this.array = array; this.count = array.length / size; } }
class Thing { name = ''; children: any[] = []; userData: any = {}; position = spot(); rotation = spot(); scale = { ...spot(), x: 1, y: 1, z: 1 }; geometry: any; material: any; constructor(geometry?: unknown, material?: unknown) { this.geometry = geometry; this.material = material; } add(one: unknown) { this.children.push(one); } }
const THREE = { Group: Thing, Mesh: Thing, MeshStandardMaterial: Material, BufferGeometry: Shape, Float32BufferAttribute: Numbers, TorusGeometry: Shape, CylinderGeometry: Shape, SphereGeometry: Shape, PlaneGeometry: Shape, DoubleSide: 2 };
const storage = () => { const kept = new Map<string, string>(); return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }; };
const products = [
  { id: 1, title: 'Linen shirt', brand: 'Olive', category: 'Shirts', price: 3000, colour: 'white', tags: ['summer'], variants: [{ options: { size: 'M' }, stock: 3 }, { options: { size: 'L' }, stock: 1, price: 3500 }] },
  { id: 2, title: 'Café mug', brand: 'Clay', category: 'Kitchen', price: 1200, colour: 'blue', stock: 10 },
  { id: 3, title: 'Cotton shirt', brand: 'Olive', category: 'Shirts', price: 2500, colour: 'blue', tags: ['summer'], stock: 5 },
  { id: 4, title: 'Wool coat', brand: 'North', category: 'Coats', price: 12000, colour: 'black', stock: 0 },
];
const shop = (over = {}, localStorage = storage()) => load(SHOP, SHOP_NAMES, { localStorage }).createCart({ products, delivery: 500, freeFrom: 6000, coupons: [{ code: 'Welcome', percent: 10, from: 2000 }], ...over });

test('sizes are separate lines, stock is never passed, and the saved cart comes back', () => {
  const saved = storage(), cart = shop({}, saved);
  assert.deepEqual(cart.add(1, { size: 'M' }, 2), { added: 2, short: false });
  assert.deepEqual(cart.add(1, { size: 'M' }, 5), { added: 1, short: true });
  assert.deepEqual(cart.add(1, { size: 'L' }), { added: 1, short: false });
  assert.deepEqual(cart.add(1, { size: 'XXL' }), { added: 0, short: true });
  assert.deepEqual(cart.lines().map((line: any) => [line.options.size, line.quantity, line.total]), [['M', 3, 9000], ['L', 1, 3500]]);
  assert.equal(shop({}, saved).count(), 4);
  saved.setItem('cart', '{"lines":[null]}');
  assert.equal(shop({}, saved).count(), 0);
});

test('delivery is judged after the discount, and a code says why it does not count', () => {
  const cart = shop({ taxRate: 0.2, taxIncluded: true });
  cart.add(1, { size: 'M' }, 2);
  assert.equal(cart.totals().delivery, 0);
  assert.equal(cart.useCoupon(' welcome '), '');
  assert.deepEqual({ ...cart.totals() }, { subtotal: 6000, discount: 600, coupon: 'Welcome', couponProblem: '', delivery: 500, untilFree: 600, tax: 983, total: 5900 });
  assert.equal(cart.useCoupon('nope'), 'unknown');
  const small = shop(); small.add(2); assert.equal(small.useCoupon('WELCOME'), 'minimum');
});

test('after an order only what was bought leaves the cart', () => {
  const cart = shop();
  cart.add(2, {}, 2);
  const order = cart.order();
  cart.add(2); cart.add(3);
  cart.bought(order);
  assert.deepEqual(cart.lines().map((line: any) => [line.product.id, line.quantity]), [[2, 1], [3, 1]]);
  cart.saveForLater('3'); assert.deepEqual([cart.count(), cart.later().length], [1, 1]);
  cart.backToCart('3'); assert.deepEqual([cart.count(), cart.later().length], [2, 0]);
});

test('search forgives a slip and accents, filters count their alternatives, and the address keeps them', () => {
  const { findProducts, toAddress, fromAddress, related } = load(SHOP, SHOP_NAMES);
  assert.deepEqual(findProducts(products, { text: 'cafe' }).items.map((one: any) => one.id), [2]);
  assert.deepEqual(findProducts(products, { text: 'shrit' }).items.length, 0);
  assert.deepEqual(findProducts(products, { text: 'linnen shirt' }).items.map((one: any) => one.id), [1]);
  const ask = { text: 'shirt', where: { colour: ['blue'], price: { from: 1000, to: 2600 } }, sort: '-price', page: 1, count: ['colour'] }, found = findProducts(products, ask);
  assert.deepEqual([found.items.map((one: any) => one.id), found.counts.colour], [[3], { blue: 1 }]);
  const back = fromAddress(toAddress(ask));
  assert.deepEqual([back.text, back.where, back.sort], ['shirt', { colour: ['blue'], price: { from: 1000, to: 2600 } }, '-price']);
  assert.deepEqual(findProducts(products, { sort: 'price', perPage: 2, page: 99 }).items.map((one: any) => one.id), [1, 4]);
  assert.deepEqual(related(products, products[0], 3).map((one: any) => one.id), [3]);
});

test('an overtaken search answers nothing, and colours find the nearest product', async () => {
  const { latestOnly, mainColours, alikeByColour, formatMoney } = load(SHOP, SHOP_NAMES), search = latestOnly(async (text: string, wait: number) => { await new Promise(resolve => setTimeout(resolve, wait)); return text; });
  assert.deepEqual(await Promise.all([search('a', 20), search('b', 1)]), [undefined, 'b']);
  const picture = (r: number, g: number, b: number) => ({ data: Uint8ClampedArray.from({ length: 400 }, (_v, i) => { const at = i >> 2, inner = at % 10 > 1 && at % 10 < 8 && at > 19 && at < 80; return i % 4 === 3 ? 255 : inner ? [r, g, b][i % 4]! : 250; }) });
  const stock = [['red', 200, 20, 30], ['navy', 20, 30, 110], ['green', 30, 140, 60]].map(([id, r, g, b]) => ({ id, colours: mainColours(picture(r as number, g as number, b as number)) }));
  assert.equal(alikeByColour(stock, mainColours(picture(35, 40, 130)), 1)[0].id, 'navy');
  assert.equal(formatMoney(1999, 'USD', 'en-US'), '$19.99'); assert.equal(formatMoney(1999, 'JPY', 'en-US'), '¥1,999');
});

test('garments are closed, finite, named and recoloured without building again', () => {
  const { makeGarment } = load(SHOP3D, SHOP3D_NAMES);
  for (const kind of ['tshirt', 'longsleeve', 'hoodie', 'sweater', 'shirt', 'polo', 'jacket', 'biker', 'coat', 'tank', 'dress', 'trousers', 'shorts', 'skirt']) {
    const garment = makeGarment(THREE, { kind, colour: '#334455' }), named = garment.children.map((one: any) => one.name);
    assert.ok(named.every(Boolean) && new Set(named).size === named.length, `${kind}: ${named}`);
    for (const part of garment.children.filter((one: any) => one.geometry.index.length)) {
      const { array } = part.geometry.attributes.position, at = (i: number) => array.slice(i * 3, i * 3 + 3) as number[];
      assert.ok(array.every(Number.isFinite), kind);
      // Every triangle of the cloth faces away from the middle of its part.
      let right = 0, all = 0;
      for (let i = 0; i < part.geometry.index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => at(part.geometry.index[i + k])) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), v = c.map((w, k) => w - a[k]!);
        const out = (u[1]! * v[2]! - u[2]! * v[1]!) * a[0]! + (u[0]! * v[1]! - u[1]! * v[0]!) * a[2]!;
        all += 1; if (out > 0) right += 1;
      }
      assert.ok(right / all > 0.9, `${kind} ${part.name} faces outward: ${right / all}`);
    }
  }
  const shirt = makeGarment(THREE, { kind: 'tshirt', colour: '#ff0000' }); shirt.userData.recolour('#00ff00');
  assert.equal(shirt.children[0].material.color.value, '#00ff00');
});

test('the rail settles on one garment after a throw, swings, and comes to rest', () => {
  const rail = load(SHOP3D, SHOP3D_NAMES).createRail({ count: 9 });
  rail.drag(-0.5); rail.let(-6);
  let swung = 0, steps = 0;
  while (rail.step(1 / 60) && steps < 2000) { steps += 1; swung = Math.max(swung, Math.abs(rail.at(0).sway)); }
  assert.ok(steps > 30 && steps < 900 && swung > 0.05, `${steps} ${swung}`);
  const [here] = Array.from({ length: 9 }, (_v, i) => rail.at(i)).filter(one => one.active);
  assert.ok(Math.abs(here!.x) < 0.001 && here!.sway === 0);
  rail.go(2); while (rail.step(1 / 60)); assert.equal(rail.active(), 2);
});

test('a visitor walks, slides along shelves, never through them, and a drag is not a tap', () => {
  const heard: Record<string, any> = {}, target = { addEventListener: (name: string, run: unknown) => { heard[name] = run; }, removeEventListener: (name: string) => { delete heard[name]; } }, taps: number[][] = [];
  const { createWalk } = load(SHOP3D, SHOP3D_NAMES, { window: target }), camera = { position: spot(), rotation: { ...spot(), order: 'XYZ' } }, element = { ...target, style: {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }) };
  const walk = createWalk({ camera, element, bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 }, blocks: [{ minX: -1, maxX: 1, minZ: -2, maxZ: -1 }], onTap: (x: number, y: number) => taps.push([x, y]) });
  heard.keydown({ code: 'KeyW', target: {} });
  for (let i = 0; i < 300; i += 1) walk.step(1 / 60);
  assert.ok(camera.position.z > -0.71 && camera.position.z < -0.6, String(camera.position.z));
  heard.keydown({ code: 'KeyD', target: {} });
  for (let i = 0; i < 400; i += 1) walk.step(1 / 60);
  assert.ok(camera.position.x > 1.3 && camera.position.z < -2);
  heard.pointerdown({ pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 100 }); heard.pointerup({ type: 'pointerup', pointerId: 1, clientX: 150, clientY: 100 });
  heard.pointerdown({ pointerId: 2, pointerType: 'mouse', clientX: 150, clientY: 100 }); heard.pointermove({ pointerId: 2, clientX: 190, clientY: 100 }); heard.pointerup({ type: 'pointerup', pointerId: 2, clientX: 190, clientY: 100 });
  assert.deepEqual(taps, [[0, 0]]);
  walk.dispose(); assert.deepEqual(Object.keys(heard), []);
});

test('a build that imports the shop parts gets them in its own module style', () => {
  const files = withHelpers({ 'src/main.ts': "import { createCart } from './xroga-shop';\nimport { makeGarment } from './xroga-shop3d';", 'index.html': '<script src="xroga-shop.js"></script>' });
  assert.match(files['src/xroga-shop.js']!, /export \{ createCart/);
  assert.match(files['src/xroga-shop3d.js']!, /export \{ makeGarment/);
  assert.match(files['xroga-shop.js']!, /window\.xrogaShop = /);
});

test('every library is added when it is imported or loaded by a page, also from another folder', () => {
  for (const name of Object.keys(HELPERS)) {
    assert.ok(withHelpers({ 'src/a.ts': `import { x } from './${name}';` })[`src/${name}.js`], name);
    // One that needs an installed package cannot run in a plain page, so it is not put there.
    assert.equal(withHelpers({ 'index.html': `<script src="${name}.js"></script>` })[`${name}.js`] !== undefined, !HELPERS[name]!.needs, name);
  }
});
