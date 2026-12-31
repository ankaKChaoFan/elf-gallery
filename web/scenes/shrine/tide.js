import { fishPass } from './fish.js';

export function createTide(world, uniforms) {
  const fish = fishPass(uniforms);
  world.add(fish);
  return {
    update(time) {
      // Move the opening above the reef while reusing the static shadow maps.
      const opening = 0.76 * Math.sin(0.046 * time) + 0.24 * Math.sin(0.079 * time);
      uniforms.drift.value.set(
        opening,
        0.011 * time + 0.022 * Math.sin(0.17 * time),
        0.005 * time + 0.019 * Math.sin(0.113 * time),
        0.35 * Math.sin(0.331 * time) + 0.19 * Math.sin(0.51 * time)
      );
      const age = time - 9;
      fish.visible = age >= 0 && age < 14;
      fish.material.uniforms.age.value = age;
    },
  };
}
