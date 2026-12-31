import { silverFish, plankton, embers } from './shoal.js';
import { passage } from './passage.js';

const lengths = { ray: 49, silver: 22, night: 54, lights: 30, storm: 30 };
const names = Object.keys(lengths);
const ramp = (x) => ((x = Math.max(0, Math.min(1, x))), x * x * (3 - 2 * x));

export function encounters(world, u, random, requested = 'auto') {
  const ray = passage(world, u);
  const fish = silverFish(u, random),
    stars = plankton(u, random);
  const sparks = embers(u, random);
  world.add(fish.mesh, stars, sparks);
  // At an uninterrupted six-minute pace, the school passes near the
  // entrance or on the descent. Leave the centre of the climb quiet.
  // Each entry gives start time, effect and allowed variation in seconds.
  const events = [
    [6, 'silver', 3],
    [212, 'ray', 14],
    [351, 'night', 21],
    [592, 'silver', 12],
    [819, 'storm', 21],
    [945, 'silver', 12],
    [1079, 'ray', 5],
    [1311, 'night', 21],
    [1444, 'lights', 5],
    [1660, 'silver', 12],
  ];
  let name = names.includes(requested) || requested === 'none' ? requested : 'auto';
  let start = 0,
    last = 0;
  function current(time) {
    if (name !== 'auto') return [name, time - start];
    const cycle = Math.floor(time / 1800);
    for (const [at, kind, jitter] of events) {
      const age = (time % 1800) - at - jitter * Math.sin(phase + cycle * 4.31 + at);
      if (age >= 0 && age < lengths[kind]) return [kind, age];
    }
    return ['none', 0];
  }
  const phase = Math.random() * 6.28;
  return {
    command(key) {
      if (key === 'h') {
        const i = names.indexOf(name);
        name = i === names.length - 1 ? 'auto' : names[i + 1];
        start = last;
      }
      if (key === 'i' && names.includes(name)) start = last;
    },
    update(time, daylight) {
      last = time;
      let [kind, t] = current(time);
      if (!(t >= 0 && t < lengths[kind])) kind = 'none';
      const fade = (scene, seconds) =>
        kind === scene ? ramp(t / seconds) * ramp((lengths[scene] - t) / seconds) : 0;
      const night = fade('night', 6),
        storm = fade('storm', 6),
        lights = fade('lights', 4);
      const distant =
        storm * (Math.exp(-(((t - 9) / 0.68) ** 2)) + 0.69 * Math.exp(-(((t - 19) / 1.13) ** 2)));
      u.weather.value.set(night, storm, distant);
      u.procession.value.set(lights, t, Math.min(30, (t - 5) * 1.52), 0);
      u.drift.value.w += storm * (1.1 + 0.42 * Math.sin(1.15 * t));
      fish.mesh.visible = kind === 'silver';
      fish.age.value = t;
      stars.visible = night > 0;
      sparks.visible = lights > 0;
      ray.update(kind === 'ray' ? t : -1);
      const dim = Math.max(night, lights, 0.92 * storm);
      return (daylight + (1 - daylight) * dim) * (1 - 0.62 * distant);
    },
  };
}
