/**
 * xroga-shop and xroga-shop3d, written into a build that imports them: a cart that counts right, search and filters,
 * and the pieces of a 3D shop (clothes, a rail that swings, a store to walk through, camera moves, AR). The faults they
 * leave out were found in the Batch 5 shop projects: lines merged across sizes, timers in place of orders, carts emptied
 * of what was added meanwhile. The code is Xroga's.
 */
export const SHOP = String.raw`
/** Amounts are whole numbers of the smallest unit (cents, paise), so nothing is lost to rounding. */
function formatMoney(amount, currency, locale) {
  var one = new Intl.NumberFormat(locale, { style: 'currency', currency: currency }), digits = one.resolvedOptions().maximumFractionDigits;
  return one.format(amount / Math.pow(10, digits));
}

function keep(key, fallback, check) {
  var value = fallback;
  try { var saved = JSON.parse(localStorage.getItem(key)); if (check(saved)) value = saved; } catch (e) { /* Private windows and damaged entries start empty. */ }
  return { value: value, save: function (next) { try { localStorage.setItem(key, JSON.stringify(next)); } catch (e) { /* It still works until the page closes. */ } } };
}

/** The same product in another size or colour is another line, whatever order the options are named in. */
function lineId(product, options) {
  return String(product.id) + Object.keys(options || {}).sort().map(function (name) { return '|' + encodeURIComponent(name) + '=' + encodeURIComponent(options[name]); }).join('');
}

/**
 * createCart({ products, key: 'cart', delivery: 500, freeFrom: 5000, taxRate: 0.2, taxIncluded: true, coupons: [{ code: 'WELCOME', percent: 10, from: 2000 }] })
 * products: [{ id, title, price, stock, variants: [{ options: { size: 'M' }, price, stock }] }], prices in the smallest unit.
 * Totals shown here are for the buyer; a server works them out again from its own prices before taking money.
 */
function createCart(shop) {
  var valid = function (v) { return v && Array.isArray(v.lines) && Array.isArray(v.later) && v.lines.concat(v.later).every(function (l) { return l && l.product !== undefined && l.quantity > 0; }); };
  var kept = keep(shop.key || 'cart', { lines: [], later: [], coupon: '' }, valid), state = kept.value, heard = [];
  var product = function (id) { return shop.products.filter(function (p) { return String(p.id) === String(id); })[0]; };
  var variant = function (p, options) { return (p.variants || []).filter(function (v) { return Object.keys(v.options).every(function (name) { return v.options[name] === (options || {})[name]; }); })[0]; };
  var facts = function (line) {
    var p = product(line.product), v = p && variant(p, line.options), stock = p ? (v && v.stock !== undefined ? v.stock : p.stock) : 0;
    return { product: p, price: p ? (v && v.price !== undefined ? v.price : p.price) : 0, stock: stock === undefined ? Infinity : stock, gone: !p || (p.variants && p.variants.length > 0 && !v) };
  };
  var change = function (next) { state = { lines: next.lines || state.lines, later: next.later || state.later, coupon: next.coupon === undefined ? state.coupon : next.coupon }; kept.save(state); heard.slice().forEach(function (run) { run(); }); };
  // Another tab of the same shop shares this cart.
  if (typeof addEventListener === 'function') addEventListener('storage', function (event) { if (event.key !== (shop.key || 'cart')) return; try { var next = JSON.parse(event.newValue); if (valid(next)) { state = next; heard.slice().forEach(function (run) { run(); }); } } catch (e) { /* keep what is here */ } });
  var put = function (list, line) {
    var id = lineId({ id: line.product }, line.options), there = list.filter(function (l) { return l.id === id; })[0], room = facts(line).stock, wanted = (there ? there.quantity : 0) + line.quantity, quantity = Math.min(room, wanted);
    if (quantity < 1) return { list: list, added: 0, short: true };
    var next = { id: id, product: line.product, options: line.options || {}, quantity: quantity };
    return { list: there ? list.map(function (l) { return l.id === id ? next : l; }) : list.concat([next]), added: quantity - (there ? there.quantity : 0), short: quantity < wanted };
  };
  var lines = function (list) {
    return list.map(function (l) { var f = facts(l), quantity = f.gone ? 0 : Math.min(l.quantity, f.stock); return { id: l.id, product: f.product, options: l.options, quantity: quantity, wanted: l.quantity, price: f.price, total: f.price * quantity, stock: f.stock, available: quantity > 0 }; });
  };
  var totals = function () {
    var subtotal = lines(state.lines).reduce(function (sum, l) { return sum + l.total; }, 0);
    var coupon = (shop.coupons || []).filter(function (c) { return c.code.toUpperCase() === state.coupon; })[0], fits = coupon && subtotal >= (coupon.from || 0) && (!coupon.until || new Date(coupon.until) > new Date());
    var discount = fits ? Math.min(subtotal, coupon.percent ? Math.round(subtotal * coupon.percent / 100) : coupon.amount || 0) : 0, after = subtotal - discount;
    // Free delivery is judged on what is really paid.
    var delivery = !subtotal || (fits && coupon.freeDelivery) || (shop.freeFrom !== undefined && after >= shop.freeFrom) ? 0 : shop.delivery || 0;
    var rate = shop.taxRate || 0, tax = shop.taxIncluded ? Math.round((after + delivery) - (after + delivery) / (1 + rate)) : Math.round((after + delivery) * rate);
    return { subtotal: subtotal, discount: discount, coupon: fits ? coupon.code : '', couponProblem: state.coupon && !fits ? (coupon ? (subtotal < (coupon.from || 0) ? 'minimum' : 'expired') : 'unknown') : '', delivery: delivery, untilFree: shop.freeFrom !== undefined && delivery ? shop.freeFrom - after : 0, tax: tax, total: after + delivery + (shop.taxIncluded ? 0 : tax) };
  };
  return {
    /** Answers { added, short }: short is true when there is less in stock than was asked for. */
    add: function (id, options, quantity) { var p = product(id); if (!p || facts({ product: id, options: options }).gone) return { added: 0, short: true }; var result = put(state.lines, { product: p.id, options: options || {}, quantity: Math.max(1, Math.floor(quantity || 1)) }); if (result.added) change({ lines: result.list }); return { added: result.added, short: result.short }; },
    setQuantity: function (id, quantity) { var n = Math.floor(Number(quantity)); if (!isFinite(n)) return; change({ lines: n < 1 ? state.lines.filter(function (l) { return l.id !== id; }) : state.lines.map(function (l) { return l.id === id ? Object.assign({}, l, { quantity: Math.max(1, Math.min(n, facts(l).stock)) }) : l; }) }); },
    remove: function (id) { change({ lines: state.lines.filter(function (l) { return l.id !== id; }), later: state.later.filter(function (l) { return l.id !== id; }) }); },
    saveForLater: function (id) { var l = state.lines.filter(function (x) { return x.id === id; })[0]; if (l) change({ lines: state.lines.filter(function (x) { return x.id !== id; }), later: state.later.filter(function (x) { return x.id !== id; }).concat([l]) }); },
    backToCart: function (id) { var l = state.later.filter(function (x) { return x.id === id; })[0]; if (!l) return; var result = put(state.lines, l); if (result.added) change({ lines: result.list, later: state.later.filter(function (x) { return x.id !== id; }) }); },
    useCoupon: function (code) { change({ coupon: String(code || '').trim().toUpperCase() }); return totals().couponProblem; },
    lines: function () { return lines(state.lines); }, later: function () { return lines(state.later); }, totals: totals,
    count: function () { return lines(state.lines).reduce(function (sum, l) { return sum + l.quantity; }, 0); },
    /** What is being bought now, with today's titles and prices, to send with the order. */
    order: function () { return { lines: lines(state.lines).filter(function (l) { return l.available; }).map(function (l) { return { id: l.id, product: l.product.id, title: l.product.title, options: l.options, quantity: l.quantity, price: l.price }; }), totals: totals() }; },
    /** After the server has stored that order: takes away exactly what was bought, so what was added meanwhile stays. */
    bought: function (order) {
      change({ coupon: '', lines: state.lines.map(function (l) { var b = order.lines.filter(function (x) { return x.id === l.id; })[0]; return b ? Object.assign({}, l, { quantity: l.quantity - b.quantity }) : l; }).filter(function (l) { return l.quantity > 0; }) });
    },
    onChange: function (run) { heard.push(run); return function () { heard = heard.filter(function (x) { return x !== run; }); }; }
  };
}

/** A saved list of product ids: a wishlist, or what was looked at last (max: 12). */
function createList(key, max) {
  var kept = keep(key, [], function (v) { return Array.isArray(v); }), ids = kept.value, heard = [];
  var change = function (next) { ids = max ? next.slice(0, max) : next; kept.save(ids); heard.slice().forEach(function (run) { run(); }); };
  return {
    all: function () { return ids.slice(); }, has: function (id) { return ids.indexOf(id) >= 0; },
    add: function (id) { change([id].concat(ids.filter(function (x) { return x !== id; }))); }, remove: function (id) { change(ids.filter(function (x) { return x !== id; })); },
    toggle: function (id) { var there = ids.indexOf(id) >= 0; change(there ? ids.filter(function (x) { return x !== id; }) : [id].concat(ids)); return !there; },
    onChange: function (run) { heard.push(run); return function () { heard = heard.filter(function (x) { return x !== run; }); }; }
  };
}

var plain = function (text) { return String(text === undefined || text === null ? '' : text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
/** Letters that must change to turn one word into the other, up to the limit. */
function apart(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  var row = Array.from({ length: b.length + 1 }, function (_v, i) { return i; });
  for (var i = 1; i <= a.length; i++) { var last = row[0], least = row[0] = i; for (var j = 1; j <= b.length; j++) { var up = row[j]; row[j] = a[i - 1] === b[j - 1] ? last : 1 + Math.min(last, up, row[j - 1]); last = up; least = Math.min(least, row[j]); } if (least > limit) return limit + 1; }
  return row[b.length];
}
var valuesOf = function (item, field) { var v = item[field]; return Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]; };

/**
 * findProducts(products, { text, where: { brand: ['A', 'B'], price: { from: 1000, to: 5000 } }, sort: 'price' or '-price', page: 1, perPage: 24, count: ['brand', 'colour'] })
 * Every word must be found; a small typing mistake still finds. counts say how many each choice would show.
 */
function findProducts(products, ask) {
  var words = plain(ask.text).split(/\s+/).filter(Boolean), where = ask.where || {}, fields = ask.searchIn || ['title', 'brand', 'category', 'tags', 'description'];
  var scored = products.map(function (item, at) {
    var score = 0;
    for (var w = 0; w < words.length; w++) {
      var best = 0;
      fields.forEach(function (field, i) { valuesOf(item, field).forEach(function (value) { plain(value).split(/[^\p{L}\p{N}]+/u).forEach(function (one) {
        if (!one) return;
        var limit = words[w].length > 7 ? 2 : words[w].length > 3 ? 1 : 0, hit = one === words[w] ? 4 : one.indexOf(words[w]) === 0 ? 3 : words[w].length > 2 && one.indexOf(words[w]) > 0 ? 2 : limit && apart(words[w], one, limit) <= limit ? 1 : 0;
        best = Math.max(best, hit * (fields.length - i));
      }); }); });
      if (!best) return null;
      score += best;
    }
    return { item: item, at: at, score: score };
  }).filter(Boolean);
  var passes = function (item, except) {
    return Object.keys(where).every(function (field) {
      var wanted = where[field];
      if (field === except || wanted === undefined || wanted === null || (Array.isArray(wanted) && !wanted.length)) return true;
      if (typeof wanted === 'object' && !Array.isArray(wanted)) return valuesOf(item, field).some(function (v) { return (wanted.from === undefined || v >= wanted.from) && (wanted.to === undefined || v <= wanted.to); });
      return valuesOf(item, field).some(function (v) { return [].concat(wanted).map(String).indexOf(String(v)) >= 0; });
    });
  };
  var found = scored.filter(function (one) { return passes(one.item); }), sort = ask.sort || '', down = sort[0] === '-', field = sort.replace(/^-/, '');
  found.sort(function (a, b) {
    var x = a.item[field], y = b.item[field], by = !field ? b.score - a.score : x === y ? 0 : x === undefined ? 1 : y === undefined ? -1 : (typeof x === 'string' ? x.localeCompare(y, undefined, { numeric: true }) : x < y ? -1 : 1) * (down ? -1 : 1);
    return by || a.at - b.at;
  });
  var counts = {};
  // A choice is counted as if nothing else were chosen in its own group, so other choices do not vanish.
  (ask.count || []).forEach(function (name) { counts[name] = {}; scored.forEach(function (one) { if (passes(one.item, name)) valuesOf(one.item, name).forEach(function (v) { counts[name][v] = (counts[name][v] || 0) + 1; }); }); });
  var per = ask.perPage || 24, pages = Math.max(1, Math.ceil(found.length / per)), page = Math.max(1, Math.min(pages, Math.floor(ask.page) || 1));
  return { items: found.slice((page - 1) * per, page * per).map(function (one) { return one.item; }), total: found.length, page: page, pages: pages, counts: counts };
}

/** Filters as the end of an address, and back, so a filtered list can be shared and Back works. */
function toAddress(ask) {
  var out = new URLSearchParams(), where = ask.where || {};
  if (ask.text) out.set('q', ask.text);
  Object.keys(where).sort().forEach(function (field) { var v = where[field]; if (Array.isArray(v)) v.forEach(function (one) { out.append('f.' + field, one); }); else if (v && typeof v === 'object') { if (v.from !== undefined || v.to !== undefined) out.set('r.' + field, (v.from === undefined ? '' : v.from) + '~' + (v.to === undefined ? '' : v.to)); } else if (v !== undefined && v !== null && v !== '') out.append('f.' + field, v); });
  if (ask.sort) out.set('sort', ask.sort);
  if (ask.page > 1) out.set('page', ask.page);
  var text = out.toString();
  return text ? '?' + text : '';
}
function fromAddress(search) {
  var where = {}, params = new URLSearchParams(search);
  params.forEach(function (value, name) {
    var field = name.slice(2);
    if (!/^[fr]\../.test(name) || field === '__proto__') return;
    if (name[0] === 'f') where[field] = (where[field] || []).concat([value]);
    else { var both = value.split('~'), range = {}; if (both[0] !== '' && isFinite(both[0])) range.from = Number(both[0]); if (both[1] && isFinite(both[1])) range.to = Number(both[1]); where[field] = range; }
  });
  return { text: params.get('q') || '', where: where, sort: params.get('sort') || '', page: Math.max(1, Math.floor(Number(params.get('page'))) || 1) };
}

/** Products like this one: shared words of its category, brand and tags, and a price nearby. */
function related(products, one, count) {
  var fields = ['category', 'brand', 'tags', 'colour', 'color'];
  return products.filter(function (p) { return p.id !== one.id && p.stock !== 0; }).map(function (p, at) {
    var score = 0;
    fields.forEach(function (field, i) { var mine = valuesOf(one, field).map(plain); valuesOf(p, field).forEach(function (v) { if (mine.indexOf(plain(v)) >= 0) score += [4, 2, 1.5, 1, 1][i]; }); });
    if (score && one.price && p.price) score += 1 - Math.min(1, Math.abs(Math.log(p.price / one.price)));
    return { p: p, score: score, at: at };
  }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score || a.at - b.at; }).slice(0, count || 4).map(function (x) { return x.p; });
}

/** Wraps a search: an answer that a newer question has overtaken comes back as undefined, and its request is stopped. */
function latestOnly(run) {
  var stop;
  return async function () {
    if (stop) stop.abort();
    var mine = stop = new AbortController();
    try { var result = await run.apply(null, Array.from(arguments).concat([mine.signal])); return mine.signal.aborted ? undefined : result; } catch (error) { if (mine.signal.aborted) return undefined; throw error; }
  };
}

/** The main colours of a picture, light background left out: [{ colour: [r, g, b], share }]. Takes an img, a canvas or ImageData. */
function mainColours(picture, count) {
  var data = picture.data;
  if (!data) { var c = document.createElement('canvas'), k = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 48; k.drawImage(picture, 0, 0, 48, 48); data = k.getImageData(0, 0, 48, 48).data; }
  var side = Math.sqrt(data.length / 4), rim = [0, 0, 0], n = 0, bins = {};
  for (var i = 0; i < data.length / 4; i++) if (i < side || i >= data.length / 4 - side) { rim[0] += data[i * 4]; rim[1] += data[i * 4 + 1]; rim[2] += data[i * 4 + 2]; n++; }
  rim = rim.map(function (v) { return v / n; });
  for (var j = 0; j < data.length; j += 4) {
    if (data[j + 3] < 128 || Math.hypot(data[j] - rim[0], data[j + 1] - rim[1], data[j + 2] - rim[2]) < 40) continue;
    var key = (data[j] >> 5) + ',' + (data[j + 1] >> 5) + ',' + (data[j + 2] >> 5), b = bins[key] = bins[key] || [0, 0, 0, 0];
    b[0] += data[j]; b[1] += data[j + 1]; b[2] += data[j + 2]; b[3]++;
  }
  var all = Object.keys(bins).map(function (k) { return bins[k]; }).sort(function (a, b) { return b[3] - a[3]; }).slice(0, count || 4), sum = all.reduce(function (s, b) { return s + b[3]; }, 0);
  return all.map(function (b) { return { colour: [b[0] / b[3], b[1] / b[3], b[2] / b[3]].map(Math.round), share: b[3] / sum }; });
}
/** Search by picture: products whose colours (from mainColours, kept with each product) are nearest. */
function alikeByColour(products, colours, count) {
  var far = function (a, b) { return a.reduce(function (sum, x) { return sum + x.share * Math.min.apply(null, b.map(function (y) { var m = (x.colour[0] + y.colour[0]) / 2, r = x.colour[0] - y.colour[0], g = x.colour[1] - y.colour[1], l = x.colour[2] - y.colour[2]; return Math.sqrt((2 + m / 256) * r * r + 4 * g * g + (3 - m / 256) * l * l); })); }, 0); };
  return products.filter(function (p) { return p.colours && p.colours.length; }).map(function (p) { return { p: p, far: (far(colours, p.colours) + far(p.colours, colours)) / 2 }; }).sort(function (a, b) { return a.far - b.far; }).slice(0, count || 8).map(function (x) { return x.p; });
}
`;
export const SHOP_NAMES = ['createCart', 'createList', 'findProducts', 'toAddress', 'fromAddress', 'related', 'latestOnly', 'mainColours', 'alikeByColour', 'formatMoney'] as const;

export const SHOP3D = String.raw`
/**
 * makeGarment(THREE, { kind: 'tshirt' | 'longsleeve' | 'hoodie' | 'sweater' | 'shirt' | 'polo' | 'jacket' | 'biker' | 'coat' | 'tank' | 'dress' | 'trousers' | 'shorts' | 'skirt', colour: '#1f2937', texture, print, trim })
 * A soft, closed piece of clothing about 1 unit tall, hanging with its shoulders or waist at y = 0. texture covers the
 * cloth; print is a texture for the front of the chest. Each part is named (Body, SleeveLeft, Neck, Hood,
 * Collar, Front, Button1, Zip, PocketLeft, Belt, Print). shirt, polo, jacket (denim) and coat have buttons, biker a slanted metal zip; trim colours them.
 */
function makeGarment(THREE, ask) {
  var kind = ask.kind || 'tshirt', group = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: ask.texture && !ask.colour ? '#ffffff' : ask.colour || '#d1d5db', map: ask.texture || null, roughness: kind === 'biker' ? 0.42 : 0.92, metalness: 0, side: THREE.DoubleSide });
  var rib = cloth.clone(); rib.color.multiplyScalar(0.82); rib.map = null;
  var noise = function (x, y) { return Math.sin(x * 7.1 + y * 2.3) * 0.5 + Math.sin(x * 13.7 - y * 5.1) * 0.3 + Math.sin(y * 9.3 + x * 1.7) * 0.2; };
  // Two sheets joined at the sides: half width at each height, thicker in the middle, with folds that grow downwards.
  var tube = function (name, half, deep, tall, folds, material) {
    var across = 40, down = 36, spots = [], uv = [], index = [];
    for (var j = 0; j <= down; j++) for (var i = 0; i <= across; i++) {
      var v = j / down, turn = i / across * Math.PI * 2, w = half(v), d = deep(v), c = Math.cos(turn), s = Math.sin(turn), fold = noise(c * 1.6 + s * 0.9, v * 2 + s * 0.7) * folds * v;
      spots.push(c * w * (1 + fold * 0.25), -v * tall, s * d * (1 + fold)); uv.push(s >= 0 ? (1 + c) / 2 : (1 - c) / 2, 1 - v);
    }
    for (var y = 0; y < down; y++) for (var x = 0; x < across; x++) { var a = y * (across + 1) + x, b = a + across + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
    var shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); shape.setIndex(index); shape.computeVertexNormals();
    var mesh = new THREE.Mesh(shape, material || cloth); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  var mix = function (a, b, t) { return a + (b - a) * Math.max(0, Math.min(1, t)); }, top = ['tshirt', 'longsleeve', 'hoodie', 'sweater', 'shirt', 'polo', 'jacket', 'biker', 'coat', 'tank', 'dress'].indexOf(kind) >= 0;
  var open = ['shirt', 'polo', 'jacket', 'biker', 'coat'].indexOf(kind) >= 0, loose = ['hoodie', 'sweater', 'jacket', 'biker', 'coat'].indexOf(kind) >= 0;
  if (top) {
    var tall = { dress: 1.35, coat: 1.32, jacket: 0.78, biker: 0.74, shirt: 0.98 }[kind] || 0.92, chest = loose ? 0.36 : 0.33, flare = { dress: 0.52, coat: 0.43, biker: 0.31, jacket: 0.33 }[kind] || chest * 0.98;
    // The shoulders slope from the neck, then the sides run down.
    var deep = function (v) { return v < 0.12 ? mix(0.07, 0.13, v / 0.12) : kind === 'dress' ? mix(0.13, 0.3, (v - 0.4) / 0.6) : kind === 'coat' ? mix(0.13, 0.19, (v - 0.12) / 0.88) : 0.135; }, folds = kind === 'dress' ? 0.55 : open || kind === 'sweater' ? 0.16 : 0.28;
    var half = function (v) { return v < 0.12 ? mix(0.13, chest, Math.sqrt(v / 0.12)) : kind === 'dress' ? (v < 0.42 ? mix(chest, 0.25, (v - 0.12) / 0.3) : mix(0.25, flare, (v - 0.42) / 0.58)) : mix(chest, flare, (v - 0.12) / 0.88); };
    tube('Body', half, deep, tall, folds);
    // A piece of cloth that lies on the body: from one side to the other (in units from the middle of the front), between two heights.
    var onFront = function (x, v, lift) { var w = half(v), c = Math.max(-0.98, Math.min(0.98, x / w)), s = Math.sqrt(1 - c * c), fold = noise(c * 1.6 + s * 0.9, v * 2 + s * 0.7) * folds * v; return [x, -v * tall, s * deep(v) * (1 + fold) + lift]; };
    var patch = function (name, left, right, from, to, lift, material) {
      var spots = [], uv = [], index = [], across = 10, down = 24;
      for (var j = 0; j <= down; j++) for (var i = 0; i <= across; i++) { var t = j / down, u = i / across, edge = (i === 0 || i === across || j === 0 || j === down) ? 0 : 1; spots.push.apply(spots, onFront(mix(right(t), left(t), u), mix(from, to, t), lift * (0.35 + 0.65 * edge))); uv.push(1 - u, 1 - t); }
      for (var y = 0; y < down; y++) for (var x = 0; x < across; x++) { var a = y * (across + 1) + x, b = a + across + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
      var shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); shape.setIndex(index); shape.computeVertexNormals();
      var mesh = new THREE.Mesh(shape, material || rib); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
    }, line = function (x) { return function () { return x; }; };
    var neck = new THREE.Mesh(new THREE.TorusGeometry(0.125, kind === 'hoodie' ? 0.03 : 0.014, 10, 40), rib); neck.name = 'Neck'; neck.rotation.x = Math.PI / 2 - 0.12; neck.scale.set(1, 0.62, 1); neck.position.y = -0.004; group.add(neck);
    if (open) {
      var metal = new THREE.MeshStandardMaterial({ color: ask.trim || { biker: '#c9ccd1', jacket: '#b87333', coat: '#2b2320' }[kind] || '#f3f1ea', metalness: kind === 'biker' || kind === 'jacket' ? 0.9 : 0.05, roughness: 0.35 }), slant = kind === 'biker' ? function (t) { return mix(0.13, 0.02, t); } : line(0), end = kind === 'polo' ? 0.3 : 0.985;
      patch('Front', function (t) { return slant(t) - 0.02; }, function (t) { return slant(t) + 0.02; }, 0.05, end, 0.012);
      if (kind === 'biker') patch('Zip', function (t) { return slant(t) - 0.007; }, function (t) { return slant(t) + 0.007; }, 0.06, end, 0.019, metal);
      else for (var b = 0, many = { polo: 2, coat: 5, jacket: 6 }[kind] || 7; b < many; b++) { var at = mix(kind === 'coat' ? 0.27 : 0.09, kind === 'polo' ? 0.24 : kind === 'coat' ? 0.72 : 0.94, many > 1 ? b / (many - 1) : 0), size = kind === 'coat' ? 0.017 : 0.0095, button = new THREE.Mesh(new THREE.CylinderGeometry(size, size, 0.008, 20), metal), spot = onFront(0, at, 0.019); button.name = 'Button' + (b + 1); button.rotation.x = Math.PI / 2; button.position.set(spot[0], spot[1], spot[2]); group.add(button); }
      // The collar stands at the neck and falls outwards, open at the front.
      var gap = kind === 'coat' || kind === 'biker' ? 1.5 : 0.7, collar = new THREE.Mesh(new THREE.CylinderGeometry(0.128, kind === 'coat' ? 0.2 : 0.176, kind === 'coat' ? 0.11 : 0.075, 48, 4, true, gap / 2, Math.PI * 2 - gap), cloth); collar.name = 'Collar'; collar.scale.z = 0.72; collar.position.y = kind === 'coat' ? -0.022 : -0.008; group.add(collar);
      if (kind === 'coat' || kind === 'biker') [-1, 1].forEach(function (side) { var wide = function (t) { return side * mix(0.115, 0.012, t) + side * 0.045 * Math.sin(Math.min(1, t * 2.2) * Math.PI); }, inner = function (t) { return side * mix(0.075, 0.004, t); }; patch(side < 0 ? 'LapelLeft' : 'LapelRight', side < 0 ? wide : inner, side < 0 ? inner : wide, 0.045, kind === 'coat' ? 0.27 : 0.3, 0.024, cloth); });
      if (kind !== 'polo') [-1, 1].forEach(function (side) {
        if (kind === 'shirt' && side < 0) return;
        var high = { coat: 0.6, biker: 0.62, jacket: 0.3, shirt: 0.27 }[kind], long = { coat: 0.17, biker: 0.16, jacket: 0.2, shirt: 0.17 }[kind], x = side * (kind === 'coat' ? 0.2 : 0.165), w = kind === 'biker' ? 0.008 : 0.06, lean = kind === 'biker' || kind === 'coat' ? side * 0.05 : 0;
        patch(side < 0 ? 'PocketLeft' : 'PocketRight', function (t) { return x - w + lean * t; }, function (t) { return x + w + lean * t; }, high, high + long, 0.011, kind === 'biker' ? metal : cloth);
        if (kind === 'jacket' || kind === 'coat') patch(side < 0 ? 'FlapLeft' : 'FlapRight', line(x - w - 0.006), line(x + w + 0.006), high - 0.012, high + 0.045, 0.02);
      });
      if (kind === 'jacket') [-1, 1].forEach(function (side) { patch(side < 0 ? 'SeamLeft' : 'SeamRight', function (t) { return side * mix(0.1, 0.075, t) - 0.003; }, function (t) { return side * mix(0.1, 0.075, t) + 0.003; }, 0.52, 0.93, 0.009, new THREE.MeshStandardMaterial({ color: '#c98a3c', roughness: 0.8 })); });
    }
    if (kind === 'coat' || kind === 'sweater' || kind === 'jacket' || kind === 'biker') {
      // A belt or hem goes all the way round, just above the cloth.
      var from = kind === 'coat' ? 0.44 : 0.93, to = kind === 'coat' ? 0.49 : 1, round = [], roundUv = [], roundIndex = [];
      for (var q = 0; q <= 4; q++) for (var r = 0; r <= 64; r++) { var bv = mix(from, to, q / 4), a = r / 64 * Math.PI * 2, bc = Math.cos(a), bs = Math.sin(a), bf = noise(bc * 1.6 + bs * 0.9, bv * 2 + bs * 0.7) * folds * bv, out = q === 0 || q === 4 ? 0.004 : 0.012; round.push(bc * (half(bv) * (1 + bf * 0.25) + out), -bv * tall, bs * (deep(bv) * (1 + bf) + out)); roundUv.push(r / 64, 1 - q / 4); }
      for (var m = 0; m < 4; m++) for (var k = 0; k < 64; k++) { var one = m * 65 + k; roundIndex.push(one, one + 1, one + 65, one + 1, one + 66, one + 65); }
      var ring = new THREE.BufferGeometry(); ring.setAttribute('position', new THREE.Float32BufferAttribute(round, 3)); ring.setAttribute('uv', new THREE.Float32BufferAttribute(roundUv, 2)); ring.setIndex(roundIndex); ring.computeVertexNormals();
      var belt = new THREE.Mesh(ring, rib); belt.name = kind === 'coat' ? 'Belt' : 'Hem'; belt.castShadow = true; group.add(belt);
    }
    if (kind !== 'tank') [-1, 1].forEach(function (side) {
      var long = loose || kind === 'longsleeve' || kind === 'shirt', length = long ? 0.82 : 0.36, sleeve = tube(side < 0 ? 'SleeveLeft' : 'SleeveRight', function (v) { var y = v * length; return y < 0.1 ? 0.1 * Math.sqrt(1 - Math.pow(1 - y / 0.1, 2)) : mix(0.1, long ? 0.06 : 0.108, (y - 0.1) / (length - 0.1)); }, function (v) { var y = v * length; return y < 0.1 ? 0.1 * Math.sqrt(1 - Math.pow(1 - y / 0.1, 2)) : mix(0.1, long ? 0.055 : 0.094, (y - 0.1) / (length - 0.1)); }, length, 0.16);
      // A rounded top that starts inside the shoulder, so no edge stands open.
      sleeve.position.set(side * chest * 0.68, -0.035, 0); sleeve.rotation.z = side * (long ? 0.24 : 0.5);
      if (long) { var cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.056, 0.06, 24, 1, true), rib); cuff.name = side < 0 ? 'CuffLeft' : 'CuffRight'; cuff.position.y = -length; sleeve.add(cuff); }
    });
    if (kind === 'hoodie') {
      var hood = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth); hood.name = 'Hood'; hood.rotation.x = -1.15; hood.position.set(0, 0.0, -0.07); hood.scale.set(1, 1, 0.8); group.add(hood);
      var pocket = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17, 12, 1), rib); pocket.name = 'Pocket'; pocket.position.set(0, -0.66, 0.163); group.add(pocket);
    }
    if (ask.print) {
      var sheet = new THREE.PlaneGeometry(0.34, 0.34, 16, 1), spot = sheet.attributes.position;
      for (var p = 0; p < spot.count; p++) spot.setZ(p, 0.135 * Math.sqrt(Math.max(0, 1 - Math.pow(spot.getX(p) / chest, 2))) + 0.02);
      sheet.computeVertexNormals();
      var print = new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ map: ask.print, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })); print.name = 'Print'; print.position.set(0, -0.36, 0); group.add(print);
    }
  } else {
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.22, 0.06, 40, 1, true), rib); band.name = 'Waist'; band.scale.z = 0.62; band.position.y = -0.03; group.add(band);
    if (kind === 'skirt') tube('Body', function (v) { return mix(0.22, 0.46, v); }, function (v) { return mix(0.136, 0.32, v); }, 0.62, 0.6);
    else {
      var shorts = kind === 'shorts';
      tube('Hips', function (v) { return mix(0.22, 0.25, v); }, function (v) { return mix(0.136, 0.155, v); }, 0.3, 0.1);
      [-1, 1].forEach(function (side) { var leg = tube(side < 0 ? 'LegLeft' : 'LegRight', function (v) { return mix(0.126, shorts ? 0.135 : 0.088, v); }, function (v) { return mix(0.15, shorts ? 0.14 : 0.088, v); }, shorts ? 0.3 : 0.82, 0.12); leg.position.set(side * 0.123, -0.285, 0); leg.rotation.z = side * 0.02; });
    }
  }
  group.name = 'Garment';
  /** Another colour or cloth without building it again. */
  group.userData.recolour = function (colour, texture) { cloth.color.set(colour || '#ffffff'); rib.color.set(colour || '#ffffff').multiplyScalar(0.82); if (texture !== undefined) { cloth.map = texture; cloth.needsUpdate = true; } };
  return group;
}

/**
 * createRail({ count, spacing: 1.1 }): clothes on an endless rail that is dragged, thrown and settles on the nearest one.
 * drag(units) while a finger moves, let(unitsPerSecond) when it lifts, go(index); step(seconds) each frame answers true
 * while anything still moves. at(i) gives { x, z, sway, scale, active }: sway is the swing in radians, as a hanger has.
 */
function createRail(ask) {
  var n = ask.count, gap = ask.spacing || 1.1, whole = n * gap, at = 0, speed = 0, held = false, aim = null, swing = Array.from({ length: n }, function () { return { a: 0, v: 0 }; });
  var wrap = function (x) { return ((x + whole / 2) % whole + whole) % whole - whole / 2; }, near = function () { return ((Math.round(at / gap) % n) + n) % n; };
  return {
    drag: function (by) { held = true; aim = null; at -= by; speed = 0; swing.forEach(function (s) { s.v -= by * 2.2; }); },
    let: function (thrown) { held = false; speed = -Math.max(-14, Math.min(14, thrown || 0)); aim = null; },
    go: function (i) { held = false; speed = 0; aim = at + wrap(i * gap - at); }, active: near,
    step: function (seconds) {
      var dt = Math.min(0.05, seconds), before = at, moving = held;
      if (!held) {
        if (aim === null && Math.abs(speed) > 0.6) { at += speed * dt; speed *= Math.exp(-2.6 * dt); }
        else { if (aim === null) aim = Math.round((at + speed * 0.12) / gap) * gap; speed += ((aim - at) * 70 - speed * 14) * dt; at += speed * dt; }
        if (aim !== null && Math.abs(aim - at) < 0.0005 && Math.abs(speed) < 0.005) { at = aim; speed = 0; } else moving = true;
      }
      var push = (at - before) / Math.max(dt, 0.001);
      // Each hanger is a small pendulum pushed by the rail; neighbours start a little later.
      swing.forEach(function (s, i) { var pace = 1 + (i % 3) * 0.08; s.v += (-46 * pace * s.a - 3.2 * s.v + push * 0.9) * dt; s.a = Math.max(-0.5, Math.min(0.5, s.a + s.v * dt)); if (Math.abs(s.a) > 0.0008 || Math.abs(s.v) > 0.004) moving = true; else { s.a = 0; s.v = 0; } });
      if (Math.abs(at) > whole * 50) { var back = Math.trunc(at / whole) * whole; at -= back; if (aim !== null) aim -= back; }
      return moving;
    },
    at: function (i) { var x = wrap(i * gap - at), far = Math.min(1, Math.abs(x) / (gap * 2.5)); return { x: x, z: -far * far * 0.7, sway: swing[i].a, scale: 1 - far * 0.14, active: near() === i, visible: n < 6 || Math.abs(x) < whole / 2 - gap * 0.4 }; }
  };
}

/**
 * createWalk({ camera, element, bounds: { minX, maxX, minZ, maxZ }, blocks: [{ minX, maxX, minZ, maxZ }], height: 1.6, speed: 2.6 })
 * First person walking in a store: WASD or arrow keys, dragging to look, and on touch the left third walks while the rest
 * looks. Shelves and walls stop the visitor, who slides along them. Call step(seconds) each frame, dispose() at the end.
 * onTap(x, y) hears a tap or click that was not a drag, as -1 to 1, ready for a raycaster.
 */
function createWalk(ask) {
  var camera = ask.camera, el = ask.element, wide = ask.radius || 0.3, keys = {}, yaw = camera.rotation.y, pitch = 0, walk = { x: 0, z: 0 }, fingers = {}, off = [], pace = { x: 0, z: 0 };
  camera.rotation.order = 'YXZ'; camera.position.y = ask.height || 1.6;
  var on = function (target, name, run, opts) { target.addEventListener(name, run, opts); off.push(function () { target.removeEventListener(name, run, opts); }); };
  var typing = function (event) { var t = event.target; return t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); };
  var free = function (x, z) {
    var b = ask.bounds;
    if (b && (x < b.minX + wide || x > b.maxX - wide || z < b.minZ + wide || z > b.maxZ - wide)) return false;
    return !(ask.blocks || []).some(function (o) { return x > o.minX - wide && x < o.maxX + wide && z > o.minZ - wide && z < o.maxZ + wide; });
  };
  on(window, 'keydown', function (event) { if (typing(event) || event.ctrlKey || event.metaKey || event.altKey) return; if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(event.code)) { keys[event.code] = true; if (event.code.indexOf('Arrow') === 0) event.preventDefault(); } });
  on(window, 'keyup', function (event) { keys[event.code] = false; });
  on(window, 'blur', function () { keys = {}; fingers = {}; walk = { x: 0, z: 0 }; });
  on(el, 'pointerdown', function (event) { var r = el.getBoundingClientRect(); fingers[event.pointerId] = { x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY, far: 0, walks: event.pointerType !== 'mouse' && event.clientX - r.left < r.width / 3 }; try { el.setPointerCapture(event.pointerId); } catch (e) { /* the pointer is already gone */ } });
  on(el, 'pointermove', function (event) {
    var f = fingers[event.pointerId];
    if (!f) return;
    f.far = Math.max(f.far, Math.hypot(event.clientX - f.sx, event.clientY - f.sy));
    if (f.walks) { var x = (event.clientX - f.sx) / 60, z = (event.clientY - f.sy) / 60, size = Math.max(1, Math.hypot(x, z)); walk = { x: x / size, z: z / size }; }
    else { yaw -= (event.clientX - f.x) * 0.0045; pitch = Math.max(-1.2, Math.min(1.2, pitch - (event.clientY - f.y) * 0.0045)); }
    f.x = event.clientX; f.y = event.clientY;
  });
  var up = function (event) { var f = fingers[event.pointerId]; if (!f) return; delete fingers[event.pointerId]; if (f.walks) walk = { x: 0, z: 0 }; if (f.far < 10 && event.type === 'pointerup' && ask.onTap) { var r = el.getBoundingClientRect(); ask.onTap((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2); } };
  on(el, 'pointerup', up); on(el, 'pointercancel', up);
  el.style.touchAction = 'none';
  return {
    step: function (seconds) {
      var dt = Math.min(0.05, seconds), x = walk.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), z = walk.z + (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0), size = Math.max(1, Math.hypot(x, z)), top = ask.speed || 2.6, soft = 1 - Math.exp(-12 * dt);
      pace.x += (x / size * top - pace.x) * soft; pace.z += (z / size * top - pace.z) * soft;
      var c = Math.cos(yaw), s = Math.sin(yaw), dx = (pace.x * c + pace.z * s) * dt, dz = (pace.z * c - pace.x * s) * dt, p = camera.position;
      // Each direction alone, so a visitor slides along a shelf instead of sticking to it.
      if (free(p.x + dx, p.z)) p.x += dx; if (free(p.x, p.z + dz)) p.z += dz;
      camera.rotation.set(pitch, yaw, 0);
      return Math.hypot(pace.x, pace.z) > 0.01 || Object.keys(fingers).length > 0;
    },
    /** The product in front of the visitor: the nearest within reach and in view, not behind a shelf. */
    facing: function (items, reach) {
      var p = camera.position, best, least = reach || 2.5;
      items.forEach(function (item) {
        var q = item.position, dx = q.x - p.x, dz = q.z - p.z, far = Math.hypot(dx, dz);
        if (far >= least || (far > 0.01 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / far < 0.75)) return;
        for (var t = 0.1; t < 0.9; t += 0.1) if ((ask.blocks || []).some(function (o) { var x = p.x + dx * t, z = p.z + dz * t; return x > o.minX && x < o.maxX && z > o.minZ && z < o.maxZ && !(q.x > o.minX && q.x < o.maxX && q.z > o.minZ && q.z < o.maxZ); })) return;
        best = item; least = far;
      });
      return best;
    },
    dispose: function () { off.forEach(function (run) { run(); }); off = []; }
  };
}

/**
 * createCameraMoves(camera, controls, { whole: { from: [0, 1, 3], to: [0, 0.5, 0] }, sole: { ... } }): go('sole') when a
 * part is being chosen; step(seconds) each frame. Someone who turns the model by hand is never pulled back.
 */
function createCameraMoves(camera, controls, places) {
  var aim = null, look = controls && controls.target ? controls.target : { x: 0, y: 0, z: 0 }, calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (controls && controls.addEventListener) controls.addEventListener('start', function () { aim = null; });
  var toward = function (spot, goal, share) { spot.x += (goal[0] - spot.x) * share; spot.y += (goal[1] - spot.y) * share; spot.z += (goal[2] - spot.z) * share; return Math.hypot(goal[0] - spot.x, goal[1] - spot.y, goal[2] - spot.z); };
  return {
    go: function (name) { if (!places[name]) throw new Error('No camera place called ' + name); aim = places[name]; },
    step: function (seconds) {
      if (!aim) return false;
      var share = calm ? 1 : 1 - Math.exp(-5 * Math.min(0.05, seconds)), left = toward(camera.position, aim.from, share) + toward(look, aim.to, share);
      if (controls && controls.update) controls.update(); else if (camera.lookAt) camera.lookAt(look.x, look.y, look.z);
      if (left < 0.002) aim = null;
      return true;
    }
  };
}

/** A link that shows a product in the room through the phone's own viewer, or nothing where there is none. Files need full https addresses. */
function arLink(ask) {
  var agent = navigator.userAgent, a = document.createElement('a');
  if (/android/i.test(agent) && ask.glb) a.href = 'intent://arvr.google.com/scene-viewer/1.0?file=' + encodeURIComponent(new URL(ask.glb, location.href).href) + '&mode=ar_preferred' + (ask.title ? '&title=' + encodeURIComponent(ask.title) : '') + '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;end;';
  else if (a.relList && a.relList.supports && a.relList.supports('ar') && ask.usdz) { a.rel = 'ar'; a.href = ask.usdz; a.appendChild(document.createElement('img')); }
  else return null;
  a.appendChild(document.createTextNode(ask.label || 'See it in your room'));
  return a;
}
`;
export const SHOP3D_NAMES = ['makeGarment', 'createRail', 'createWalk', 'createCameraMoves', 'arLink'] as const;
