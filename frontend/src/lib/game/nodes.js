/**
 * Models built from a graph of procedural nodes, cooked in the browser by TopoTopo (Apache-2.0, loaded at run time).
 * No graphics card and no server: terrain with erosion, rocks, buildings from a footprint, trees from growth rules,
 * sweeps, booleans, scattering, remeshing and UVs. Xroga's own host and wrapper.
 *
 * const made = await nodeModel(THREE, { GLTFLoader }, { nodes: { ball: { type: 'sphere', params: { radius: 2 } },
 *   rock: { type: 'noise_displace', in: ['ball'], params: { amplitude: 0.6 } } }, output: 'rock' });
 * scene.add(made.object);
 */
const graphEngines = new Map();

/**
 * The engine, started once for each way of running it. A graph is data: its code nodes and "=expressions" are refused
 * unless the app asks for them for a graph it wrote itself, never for one that came from a person, a file or a network.
 */
async function nodeEngine(code = false) {
  if (!graphEngines.has(code)) {
    const starting = (async () => {
      const lib = await import('https://esm.sh/topotopo@0.5.3');
      const none = () => { throw new Error('A graph built in the page cannot read files'); };
      // The compiled kernels (roofs, erosion, voxels) are read from the published package.
      const readFile = async (at) => { const found = String(at).split('/kernels/')[1]; if (!found) return none(); const got = await fetch(`https://cdn.jsdelivr.net/npm/topotopo@0.5.3/kernels/${found}`); if (!got.ok) throw new Error(`A kernel answered ${got.status}`); return new Uint8Array(await got.arrayBuffer()); };
      const engine = new lib.Engine({ exists: () => false, read: none, readText: none, readFile, compile: (source) => {
        if (!code) throw new Error('This graph holds code, which is refused: pass { code: true } only for a graph this app wrote itself');
        return source === 'globalThis' ? globalThis : (0, eval)(source);
      } });
      await engine.init();
      return { lib, engine };
    })();
    starting.catch(() => graphEngines.delete(code));
    graphEngines.set(code, starting);
  }
  return graphEngines.get(code);
}

/**
 * Finds node types by words and gives what each takes: [{ type, summary, inputs, params: { name: what it is },
 * example }]. There are about 250: generators, curves, sweeps, deformers, polygon and UV tools, scattering, booleans,
 * remeshing, heightfields, L-systems, textures and bakes. Give an exact type name to see that one.
 */
async function nodeHelp(words, most = 8) {
  const { lib } = await nodeEngine();
  const asked = String(words).toLowerCase().split(/[^a-z0-9_]+/).filter(Boolean);
  const all = Object.values(lib.allNodeDefs());
  const exact = all.filter((d) => asked.includes(d.type));
  const scored = all.map((d) => ({ d, score: asked.reduce((sum, w) => sum + (d.type.includes(w) ? 3 : `${d.summary} ${(d.aliases || []).join(' ')}`.toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter((one) => one.score > 0 && !exact.includes(one.d)).sort((a, b) => b.score - a.score).map((one) => one.d);
  return [...exact, ...scored].slice(0, most).map((d) => ({
    type: d.type, summary: d.summary, inputs: (d.inputs || []).map((i) => i.name), example: d.example,
    params: Object.fromEntries(Object.entries(d.params || {}).map(([name, p]) => [name, [p.type, p.default !== undefined ? `default ${JSON.stringify(p.default)}` : '', p.desc || ''].filter(Boolean).join('; ')])),
  }));
}

/**
 * Cooks a graph { nodes: { name: { type, in: [names], params } }, output: name } and gives { object } (three.js, sizes
 * in metres, y up). A graph that does not cook throws an Error naming each node that failed and what it accepts.
 */
async function nodeModel(THREE, { GLTFLoader }, graph, { code = false } = {}) {
  const { lib, engine } = await nodeEngine(code === true);
  const cooked = await engine.cook(graph, {});
  if (!cooked.ok) throw new Error(cooked.errors.map((e) => `${e.node}: ${e.message}${e.hint ? ` (${e.hint})` : ''}`).join('\n'));
  const written = await lib.exportGeometryAsync(cooked.geo, 'glb', { tangents: false });
  const bytes = written instanceof Uint8Array ? written : written.data || written.files[0].data;
  const loaded = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  loaded.scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return { object: loaded.scene, warnings: cooked.warnings };
}

export { nodeModel, nodeHelp };
