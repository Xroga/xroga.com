/**
 * Seats a rider: the hips come down to the seat and the legs bend round the mount's body, over whatever the rider is
 * playing. One piece of code for the sculpted animals and the artist-made ones. seat is an object on the mount's back.
 */
function seatRider(THREE, seat, rider) {
  const body = rider?.object || rider;
  if (!seat || !body) return rider;
  const find = (pattern) => { const out = []; body.traverse((part) => { if (part.isBone && pattern.test(part.name)) out.push(part); }); return out; };
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  seat.add(body);
  body.updateWorldMatrix(true, true);
  const hips = find(/pelvis|hips?(_|$)|^hip/i)[0], at = new THREE.Vector3(), foot = new THREE.Vector3();
  const height = hips ? hips.getWorldPosition(at).y - body.getWorldPosition(foot).y : new THREE.Box3().setFromObject(body).getSize(at).y * 0.52;
  body.position.y = -height * 0.92;
  const side = (name) => (/(_|\.|-|\s|^)l(_|\.|-|\s|\d|$)|left/i.test(name) ? 1 : -1);
  const bends = [
    ...find(/thigh|up_?leg|upper_?leg/i).filter((bone) => !/twist/i.test(bone.name)).map((bone) => ({ bone, x: -1.25, z: 0.45 * side(bone.name) })),
    ...find(/calf|shin|lower_?leg|(left|right)leg(_\d+)?$/i).filter((bone) => !/twist/i.test(bone.name)).map((bone) => ({ bone, x: 1.35, z: -0.2 * side(bone.name) })),
  ];
  const whole = new THREE.Quaternion(), parent = new THREE.Quaternion(), turn = new THREE.Quaternion(), euler = new THREE.Euler();
  const pose = () => {
    body.updateWorldMatrix(true, false);
    body.getWorldQuaternion(whole);
    for (const bend of bends) {
      // Put back what the pose changed last time, unless the animation has written the bone since.
      if (bend.posed && bend.bone.quaternion.equals(bend.posed)) bend.bone.quaternion.copy(bend.before);
      bend.before = bend.bone.quaternion.clone();
      bend.bone.parent.updateWorldMatrix(true, false);
      bend.bone.parent.getWorldQuaternion(parent);
      turn.copy(whole).multiply(new THREE.Quaternion().setFromEuler(euler.set(bend.x, 0, bend.z))).multiply(whole.clone().invert());
      bend.bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
      bend.posed = bend.bone.quaternion.clone();
    }
  };
  if (typeof rider.update === 'function') {
    const update = rider.update.bind(rider);
    rider.update = (...args) => { const out = update(...args); pose(); return out; };
  }
  pose();
  return rider;
}

export { seatRider };
