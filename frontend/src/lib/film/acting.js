/**
 * Acting: what a face and a body show of a feeling, turning to look at someone, and where a hand holds a thing. Added
 * on top of a pose, so any creature with the right joints can do it. Xroga's own code.
 */
const feelAt = (body, pose, mood, t, mouth) => {
  const turn = (j, x = 0, y = 0, z = 0) => { const at = pose.turns[j.name] || (pose.turns[j.name] = [0, 0, 0]); at[0] += x; at[1] += y; at[2] += z; };
  const raise = pose.raise || (pose.raise = {}), open = pose.open || (pose.open = {});
  const unit = body.height;
  for (const j of body.all) {
    const s = j.side || 1;
    if (j.role === 'mouth') open[j.name] = 1 + mouth * 1.8 + (mood === 'surprised' || mood === 'scared' ? 1.2 : mood === 'happy' ? 0.4 : mood === 'sad' ? -0.3 : 0);
    if (!mood || mood === 'calm') continue;
    if (j.role === 'brow') {
      if (mood === 'angry') { turn(j, 0, 0, 0.42 * s); raise[j.name] = -unit * 0.012; }
      if (mood === 'sad' || mood === 'scared') turn(j, 0, 0, -0.38 * s);
      if (mood === 'surprised' || mood === 'scared') raise[j.name] = unit * 0.025;
      if (mood === 'happy') raise[j.name] = unit * 0.01;
    }
    if (mood === 'sad') { if (j.role === 'head') turn(j, 0.28); if (j.role === 'tail') turn(j, 0.6); if (j.role === 'ear') turn(j, 0.2, 0, 0.5 * s); }
    if (mood === 'angry') { if (j.role === 'head') turn(j, 0.12, Math.sin(t * 17) * 0.02); if (j.role === 'ear') turn(j, -0.3); }
    if (mood === 'happy') { if (j.role === 'head') turn(j, -0.06, 0, Math.sin(t * 3) * 0.09); if (j.role === 'tail') turn(j, -0.15, Math.sin(t * 11) * 0.4); }
    if (mood === 'surprised') { if (j.role === 'head') turn(j, -0.14); if (j.role === 'ear') turn(j, -0.25); }
    if (mood === 'scared') { if (j.role === 'head') turn(j, 0.16, Math.sin(t * 31) * 0.05); if (j.role === 'tail') turn(j, 0.9); if (j.role === 'arm') turn(j, -0.7, 0, -0.3 * s); }
  }
  if (mood === 'happy') pose.lift += Math.abs(Math.sin(t * 5.5)) * unit * 0.012;
  if (mood === 'scared') pose.roll += Math.sin(t * 29) * 0.012;
  if (mood === 'sad') pose.lean += 0.05;
  return pose;
};

/** Turns head (and a little the eyes) toward a point: `yaw` across and `pitch` up, both relative to the body. */
function gaze(body, pose, yaw, pitch) {
  const heads = body.all.filter((j) => j.role === 'head' || j.role === 'neck');
  const share = 1 / Math.max(1, heads.length);
  for (const j of heads) {
    const at = pose.turns[j.name] || (pose.turns[j.name] = [0, 0, 0]);
    at[0] += Math.max(-0.6, Math.min(0.6, -pitch)) * share;
    at[1] += Math.max(-1.2, Math.min(1.2, yaw)) * share;
  }
  return pose;
}

/** The free end of a limb, in the model's own measures: where a hand would hold something. */
function tipOf(joint) {
  const part = joint.parts[joint.parts.length - 1];
  const lower = joint.joints.find((child) => child.role === 'forearm' || child.role === 'shin');
  if (lower) return tipOf(lower);
  if (!part) return joint.pivot;
  if (part.points) { const last = part.points[part.points.length - 1], at = part.at || [0, 0, 0]; return [last[0] + (at[0] || 0), last[1] + (at[1] || 0), (last[2] || 0) + (at[2] || 0)]; }
  const at = part.at || [0, 0, 0];
  return [at[0] || 0, at[1] || 0, at[2] || 0];
}

/** The joint a thing is held by: its name, or a kind ('arm' takes the right one). */
function handOf(body, name = 'arm') {
  return body.all.find((j) => j.name === name) || body.all.find((j) => j.role === name && j.side > 0) || body.all.find((j) => j.role === name) || body.all.find((j) => j.role === 'jaw') || body.root;
}
export { feelAt, gaze, tipOf, handOf };
