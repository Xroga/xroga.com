/** Checks on made 3D files. Xroga's own code around the official Khronos glTF Validator (Apache 2.0), fetched when asked. */

const VALIDATOR = 'https://cdn.jsdelivr.net/npm/gltf-validator@2.0.0-dev.3.10/+esm';

/**
 * Whether a .glb or .gltf file is well made: const report = await checkModel(arrayBuffer); report is { ok, errors,
 * warnings, triangles, materials, animations, problems: [{ severity, code, message, at }] }. Run it on every exported or
 * generated model and say what is wrong instead of offering a broken file.
 */
async function checkModel(bytes, { validator, most = 20 } = {}) {
  const tool = validator || await import(/* @vite-ignore */ /* webpackIgnore: true */ VALIDATOR).then((m) => m.default || m);
  const report = await tool.validateBytes(new Uint8Array(bytes.buffer || bytes), { maxIssues: most });
  const { issues, info = {} } = report;
  return {
    ok: issues.numErrors === 0, errors: issues.numErrors, warnings: issues.numWarnings,
    triangles: info.totalTriangleCount || 0, materials: info.materialCount || 0, animations: info.animationCount || 0,
    problems: issues.messages.filter((m) => m.severity < 2).map((m) => ({ severity: m.severity ? 'warning' : 'error', code: m.code, message: m.message, at: m.pointer || '' })),
  };
}

export { checkModel };
