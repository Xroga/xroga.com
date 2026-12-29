/**
 * Thirteen finished cars with cabins, working wheels, steering, doors, lamps and dials, served by Xroga. The models are
 * from mcfletch/blender-vehicles (CC0, commit 7298506), built in Blender and compressed for the web.
 */
import { keepQuality } from './fidelity.js';
import { supercar, SUPERCARS } from './supercar.js';

const GARAGE_CARS = {
  coupe72: '1972 fastback sports coupe', muscle68: 'late 1960s two door fastback', roadster66: '1960s open two seat sports car',
  evsedan24: 'modern electric saloon', hatch79: 'small 1979 hatchback', coupe50: '1950s two tone hardtop coupe',
  saloon68: '1968 British grand touring saloon', compact84: '1984 compact family saloon', sedan76: '1970s full size American saloon',
  wagon79: '1970s estate wagon with woodgrain sides', suv90: '1990 four door off roader', cargovan75: '1970s cab forward cargo van', fullvan75: '1970s full size cargo van',
};

/** Where the car files are: beside the page that shows the game, else Xroga itself (so a downloaded game still finds them). */
function garageBase(where = typeof location === 'object' ? location : null) {
  const above = where?.ancestorOrigins?.[0];
  const own = where?.origin && /^https?:/.test(where.origin) && /^(localhost|127\.|\[::1\]|(.*\.)?xroga\.com)/.test(where.hostname || '') ? where.origin : null;
  return `${above && /^https?:/.test(above) ? above : own || 'https://xroga.com'}/game-assets/cars/`;
}

/* Whether an id names a car drawn in code (supercar.js), where that module is part of the build. */
const garageDrawn = (id) => typeof SUPERCARS === 'object' && Object.hasOwn(SUPERCARS, id);

async function garageLoader(THREE, GLTFLoader) {
  const loader = new GLTFLoader();
  const { MeshoptDecoder } = await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/libs/meshopt_decoder.module.js');
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

/** One loaded car made ready to use: it faces +z, stands on y 0 and its userData works its parts. */
function garageDress(THREE, scene, colour) {
  const car = new THREE.Group(), body = scene.clone(true), turned = new THREE.Group();
  turned.rotation.y = Math.PI; turned.add(body); car.add(turned);
  let spec = null;
  body.traverse((o) => { if (!spec && o.userData?.vehicle) spec = o.userData.vehicle; });
  const part = (name) => name ? body.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) : null;
  const materials = new Map(), lamps = new Map();
  body.traverse((o) => {
    if (!o.isMesh) return;
    let material = materials.get(o.material);
    if (!material) {
      material = o.material.clone(); materials.set(o.material, material);
      // Glass that bends light costs a second picture of the whole scene; tinted glass does not.
      if (/glass|lens/.test(material.name) && !/light/.test(material.name)) {
        material.transmission = 0; material.transparent = true; material.depthWrite = false;
        material.opacity = /lens/.test(material.name) ? 0.2 : 0.32; material.color.set('#20303a'); material.roughness = 0.04; material.metalness = 0.6;
      }
      if (colour && /\.paint$/.test(material.name)) material.color.set(colour);
      if (/\.paint$/.test(material.name) && 'clearcoat' in material) { material.clearcoat = 1; material.clearcoatRoughness = 0.06; }
      const lamp = /\.light\.(.+)$/.exec(material.name);
      if (lamp) { lamps.set(lamp[1], material); material.userData.full = material.emissiveIntensity; material.emissiveIntensity = 0; }
    }
    o.material = material; o.castShadow = !material.transparent; o.receiveShadow = false;
  });
  keepQuality(THREE, { capabilities: { getMaxAnisotropy: () => 8 } }, body);
  const wheels = (spec?.wheels || []).map((w) => ({ roll: part(w.node), steer: part(w.steer), radius: w.radius, sign: w.forward_sign || -1 })).filter((w) => w.roll);
  const doors = (spec?.doors || []).map((d) => ({ node: part(d.node), open: (d.open_degrees || 0) * Math.PI / 180, motion: d.motion })).filter((d) => d.node && d.motion === 'hinge');
  const wheel = part(spec?.steering?.node), turns = spec?.steering?.turns_lock_to_lock || 3;
  const light = (prefix, on) => { for (const [name, m] of lamps) if (name.startsWith(prefix)) m.emissiveIntensity = on ? m.userData.full || 4 : 0; };
  const eye = spec?.driver_eye || [-0.38, 1.18, 0.4];
  car.userData = {
    wheels: wheels.map((w) => w.roll), fronts: wheels.map((w) => w.steer).filter(Boolean), spec,
    /** Where the driver's eyes are, in the car's own space. */
    eye: [-eye[0], eye[1], -eye[2]],
    roll(distance, turn = 0) {
      for (const w of wheels) { w.roll.rotation.x += w.sign * distance / w.radius; if (w.steer) w.steer.rotation.y = turn; }
      if (wheel) wheel.rotation.y = turn * turns * 2.5;
    },
    /** 0 shut to 1 open. */
    doors(amount) { for (const d of doors) d.node.rotation.y = d.open * Math.max(0, Math.min(1, amount)); },
    light, headlights(on) { light('headlamp', on); light('tail', on); }, brake(on) { light('tail', on); },
  };
  return car;
}

/**
 * const garage = await carFleet(THREE, GLTFLoader, { cars: ['muscle68', 'evsedan24'] });
 * const car = garage.make('#b3121f', 'muscle68'); scene.add(car); car.userData.roll(metres, steerRadians).
 * far: true loads the light versions for traffic. The kinds in SUPERCARS ('supercar', 'gt', ...) may be named too:
 * those are drawn in code and load nothing.
 */
async function carFleet(THREE, GLTFLoader, { cars = ['coupe72'], base = garageBase(), far = false } = {}) {
  const wanted = [...new Set(cars.filter((id) => GARAGE_CARS[id] || garageDrawn(id)))];
  if (!wanted.length) throw new Error(`no such car; choose from ${Object.keys(GARAGE_CARS).join(', ')}`);
  const filed = wanted.filter((id) => !garageDrawn(id));
  const loader = filed.length ? await garageLoader(THREE, GLTFLoader) : null;
  const loaded = new Map(await Promise.all(filed.map(async (id) => [id, (await loader.loadAsync(`${base}${id}${far ? '-far' : ''}.glb`)).scene])));
  let next = 0;
  return {
    credit: filed.length ? 'Cars: mcfletch/blender-vehicles (CC0)' : 'Cars: drawn by Xroga', ids: wanted,
    make(colour, id) {
      const chosen = wanted.includes(id) ? id : wanted[next++ % wanted.length];
      return garageDrawn(chosen) ? supercar(THREE, { kind: chosen, colour, detail: far ? 0.5 : undefined }) : garageDress(THREE, loaded.get(chosen), colour);
    },
  };
}

export { carFleet, GARAGE_CARS };
export { garageBase };
