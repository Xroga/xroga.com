/**
 * xroga-graph, written into a build that imports it: a drag-and-connect editor of boxes and lines, and running what it
 * draws. From the editors of ComfyUI, n8n, Flowise, FLUJO and Windmill. The code is Xroga's.
 */
export const GRAPH = String.raw`
/**
 * const graph = createGraph({ types: { text: { outputs: ['text'], params: { value: '' } , run: (_, p) => ({ text: p.value }) },
 *   upper: { inputs: ['in'], outputs: ['out'], run: ({ in: v }) => ({ out: String(v).toUpperCase() }) } } });
 * const a = graph.add('text', { x: 40, y: 40, params: { value: 'hi' } }), b = graph.add('upper', { x: 320, y: 40 });
 * graph.connect(a, 'text', b, 'in');  const results = await graph.run();  // results[b].out === 'HI'
 * graphEditor(element, graph, { onChange }) draws it: drag boxes, drag from an output to an input, click a line or a box
 * and press Delete to remove, drag the background to move about, wheel to zoom. graph.save() and load(data) are plain data.
 */
function createGraph(options) {
  var types = options.types, nodes = [], links = [], count = 0, memory = new Map();
  var find = function (id) { var n = nodes.filter(function (x) { return x.id === id; })[0]; if (!n) throw new Error('No box ' + id); return n; };
  var reaches = function (from, to) { return from === to || links.some(function (l) { return l.from === from && reaches(l.to, to); }); };
  var graph = {
    types: types,
    get nodes() { return nodes; },
    get links() { return links; },
    add: function (type, at) {
      var t = types[type];
      if (!t) throw new Error('No kind of box called ' + type);
      var id = 'n' + (++count);
      nodes.push({ id: id, type: type, x: (at && at.x) || 0, y: (at && at.y) || 0, params: Object.assign({}, t.params, at && at.params) });
      return id;
    },
    set: function (id, params) { Object.assign(find(id).params, params); },
    move: function (id, x, y) { var n = find(id); n.x = x; n.y = y; },
    remove: function (id) { nodes = nodes.filter(function (n) { return n.id !== id; }); links = links.filter(function (l) { return l.from !== id && l.to !== id; }); },
    connect: function (from, output, to, input) {
      if ((types[find(from).type].outputs || []).indexOf(output) < 0) throw new Error('No output ' + output);
      if ((types[find(to).type].inputs || []).indexOf(input) < 0) throw new Error('No input ' + input);
      if (reaches(to, from)) throw new Error('That line would make a circle.');
      links = links.filter(function (l) { return !(l.to === to && l.input === input); });
      links.push({ from: from, output: output, to: to, input: input });
    },
    disconnect: function (to, input) { links = links.filter(function (l) { return !(l.to === to && l.input === input); }); },
    save: function () { return JSON.parse(JSON.stringify({ nodes: nodes, links: links })); },
    load: function (data) {
      nodes = []; links = []; count = 0; memory.clear();
      (data.nodes || []).forEach(function (n) {
        if (!types[n.type]) throw new Error('No kind of box called ' + n.type);
        nodes.push({ id: String(n.id), type: n.type, x: Number(n.x) || 0, y: Number(n.y) || 0, params: Object.assign({}, types[n.type].params, n.params) });
        count = Math.max(count, Number(String(n.id).replace(/^n/, '')) || 0);
      });
      (data.links || []).forEach(function (l) { graph.connect(l.from, l.output, l.to, l.input); });
    },
    /** Each box runs when what feeds it is done, boxes side by side at once; one that has not changed is not run again. */
    run: function (o) {
      o = o || {};
      var done = {}, errors = {};
      var one = function (id) {
        if (done[id]) return done[id];
        return (done[id] = (async function () {
          var node = find(id), type = types[node.type], inputs = {}, from = links.filter(function (l) { return l.to === id; });
          for (var l of from) { var out = await one(l.from); if (out === undefined) { errors[id] = 'Waiting on ' + l.from; return undefined; } inputs[l.input] = out[l.output]; }
          var key = null;
          try { key = JSON.stringify([node.type, node.params, inputs]); } catch (e) {}
          var kept = memory.get(id);
          if (!type.always && key !== null && kept && kept.key === key) return kept.out;
          if (o.onStep) o.onStep(id, 'working');
          try {
            var result = (await type.run(inputs, node.params, { id: id, signal: o.signal })) || {};
            if (o.signal && o.signal.aborted) throw new Error('Stopped');
            if (key !== null) memory.set(id, { key: key, out: result });
            if (o.onStep) o.onStep(id, 'done', result);
            return result;
          } catch (e) { errors[id] = String((e && e.message) || e); if (o.onStep) o.onStep(id, 'failed', errors[id]); return undefined; }
        })());
      };
      return Promise.all(nodes.map(function (n) { return one(n.id); })).then(function (list) {
        var out = {};
        nodes.forEach(function (n, i) { out[n.id] = list[i]; });
        Object.defineProperty(out, 'errors', { value: errors });
        return out;
      });
    },
  };
  return graph;
}
function graphEditor(element, graph, options) {
  var o = options || {}, NS = 'http://www.w3.org/2000/svg', view = { x: 0, y: 0, k: 1 }, picked = null, drag = null;
  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('tabindex', '0'); svg.setAttribute('role', 'application'); svg.setAttribute('aria-label', 'Box and line editor');
  svg.style.cssText = 'width:100%;height:100%;min-height:320px;touch-action:none;user-select:none;font:13px system-ui,sans-serif;color:inherit;outline-offset:-2px';
  element.appendChild(svg);
  var make = function (tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); (parent || svg).appendChild(e); return e; };
  var WIDE = 180, HEAD = 30, ROW = 22;
  var port = function (node, side, name) {
    var t = graph.types[node.type], list = (side === 'in' ? t.inputs : t.outputs) || [];
    return { x: node.x + (side === 'in' ? 0 : WIDE), y: node.y + HEAD + ROW * list.indexOf(name) + ROW / 2 };
  };
  var curve = function (a, b) { var d = Math.max(40, Math.abs(b.x - a.x) / 2); return 'M' + a.x + ' ' + a.y + 'C' + (a.x + d) + ' ' + a.y + ' ' + (b.x - d) + ' ' + b.y + ' ' + b.x + ' ' + b.y; };
  var changed = function () { draw(); if (o.onChange) o.onChange(graph.save()); };
  var draw = function () {
    svg.textContent = '';
    var world = make('g', { transform: 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')' });
    var node = function (id) { return graph.nodes.filter(function (n) { return n.id === id; })[0]; };
    graph.links.forEach(function (l) {
      var on = picked && picked.to === l.to && picked.input === l.input;
      var path = make('path', { d: curve(port(node(l.from), 'out', l.output), port(node(l.to), 'in', l.input)), fill: 'none', stroke: on ? '#e5484d' : '#7c6cf6', 'stroke-width': on ? 4 : 2.5 }, world);
      path.dataset.to = l.to; path.dataset.input = l.input;
    });
    graph.nodes.forEach(function (n) {
      var t = graph.types[n.type], rows = Math.max(1, (t.inputs || []).length, (t.outputs || []).length);
      var g = make('g', {}, world); g.dataset.node = n.id;
      make('rect', { x: n.x, y: n.y, width: WIDE, height: HEAD + rows * ROW + 6, rx: 8, fill: 'Canvas', stroke: picked && picked.node === n.id ? '#7c6cf6' : '#8886', 'stroke-width': picked && picked.node === n.id ? 2 : 1 }, g);
      make('text', { x: n.x + 12, y: n.y + 20, fill: 'currentColor', 'font-weight': 600 }, g).textContent = t.title || n.type;
      ['in', 'out'].forEach(function (side) {
        ((side === 'in' ? t.inputs : t.outputs) || []).forEach(function (name) {
          var at = port(n, side, name), dot = make('circle', { cx: at.x, cy: at.y, r: 7, fill: side === 'in' ? '#21a67a' : '#7c6cf6' }, g);
          dot.dataset.side = side; dot.dataset.port = name; dot.dataset.of = n.id;
          make('text', { x: at.x + (side === 'in' ? 12 : -12), y: at.y + 4, fill: 'currentColor', 'text-anchor': side === 'in' ? 'start' : 'end' }, g).textContent = name;
        });
      });
    });
    if (drag && drag.line) make('path', { d: curve(drag.line, drag.to || drag.line), fill: 'none', stroke: '#7c6cf6', 'stroke-width': 2, 'stroke-dasharray': '6 4', 'pointer-events': 'none' }, world);
  };
  var point = function (e) { var r = svg.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }; };
  svg.addEventListener('pointerdown', function (e) {
    var t = e.target, at = point(e), box = t.closest('[data-node]');
    e.preventDefault(); svg.focus(); picked = null;
    if (t.dataset.side === 'out') {
      var n = graph.nodes.filter(function (x) { return x.id === t.dataset.of; })[0];
      drag = { from: t.dataset.of, output: t.dataset.port, line: port(n, 'out', t.dataset.port) };
    } else if (t.dataset.to) picked = { to: t.dataset.to, input: t.dataset.input };
    else if (box) {
      var node = graph.nodes.filter(function (x) { return x.id === box.dataset.node; })[0];
      picked = { node: node.id }; drag = { node: node.id, dx: at.x - node.x, dy: at.y - node.y };
      if (o.onPick) o.onPick(node);
    } else drag = { pan: true, x: e.clientX - view.x, y: e.clientY - view.y };
    if (drag) svg.setPointerCapture(e.pointerId);
    draw();
  });
  svg.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var at = point(e);
    if (drag.node) graph.move(drag.node, Math.round(at.x - drag.dx), Math.round(at.y - drag.dy));
    else if (drag.pan) { view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; }
    else drag.to = at;
    draw();
  });
  svg.addEventListener('pointerup', function (e) {
    var was = drag; drag = null;
    if (was && was.from) {
      var t = document.elementFromPoint(e.clientX, e.clientY);
      if (t && t.dataset && t.dataset.side === 'in') {
        try { graph.connect(was.from, was.output, t.dataset.of, t.dataset.port); changed(); return; } catch (error) { if (o.onRefused) o.onRefused(error.message); }
      }
      draw(); return;
    }
    if (was && was.node) changed(); else draw();
  });
  svg.addEventListener('wheel', function (e) {
    e.preventDefault();
    var at = point(e), k = Math.min(2.5, Math.max(0.3, view.k * Math.exp(-e.deltaY / 500))), r = svg.getBoundingClientRect();
    view = { k: k, x: e.clientX - r.left - at.x * k, y: e.clientY - r.top - at.y * k };
    draw();
  }, { passive: false });
  svg.addEventListener('keydown', function (e) {
    if (!picked || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
    e.preventDefault();
    if (picked.node) graph.remove(picked.node); else graph.disconnect(picked.to, picked.input);
    picked = null; changed();
  });
  draw();
  return { draw: draw, remove: function () { svg.remove(); } };
}
`;
export const GRAPH_NAMES = ['createGraph', 'graphEditor'] as const;
