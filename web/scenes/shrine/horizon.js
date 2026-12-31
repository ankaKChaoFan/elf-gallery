export function extendGates(model, front) {
  // Reuse textures, materials and GPU buffers. Turn the middle gate so the
  // broken corner, encrustations and trailing vegetation face the other way.
  for (const [y, z, s, angle] of [
    [3.528, -11.68, 0.735, Math.PI - 0.033],
    [6.216, -20.25, 0.69, 0.041],
  ]) {
    const gate = front.clone();
    gate.position.set(0, y, z);
    gate.scale.setScalar(s);
    gate.rotation.y = angle;
    model.add(gate);
  }
}

// Optional six-minute journey. Both turns happen while stationary. A smooth
// approximation of the terrain keeps the camera from bobbing over each step.
const smooth = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
function travel(t) {
  const ramp = (x) => (x <= 0 ? 0 : x < 14 ? (x * x) / 28 : x - 7);
  return (ramp(t) - ramp(t - 110)) / 110;
}
export function voyage(seconds) {
  const t = seconds % 360;
  const outward = travel(t - 12),
    home = travel(t - 186);
  const s = outward - home,
    along = -3.38 + 28.24 * s;
  const top = smooth((t - 148) / 26),
    bottom = smooth((t - 322) / 26);
  const bearing = Math.PI * (top + bottom);
  const rounding = (x) => (x + Math.sqrt(x * x + 0.7)) * 0.5;
  const rise = [
    [0.3, 6],
    [4.55, 15],
    [13.1, 16],
    [21.55, 13],
  ].reduce((h, [base, n]) => {
    const d = along - base + 0.2;
    return h + 0.42 * (rounding(d) - rounding(d - 0.4 * n));
  }, 0);
  const lift = smooth(s * 4.7),
    turn = top - bottom;
  const x = -0.5 + 0.54 * lift - 0.21 * Math.sin(4 * Math.PI * s);
  const y = 0.62 + lift * (rise + 0.65) + 0.38 * turn;
  const glance = -0.39 * Math.exp(-(((along - 2.32) / 1.12) ** 2)) * (1 - turn);
  // Follow the opening in the offshore arch as the last steps fall away.
  const sea = turn * (1 - smooth((along - 1) / 9));
  const yaw = bearing + glance + (1 - lift) * 0.0705 * (1 - turn) + sea * 0.45;
  const pitch = 0.216 + lift * 0.105 - turn * (0.527 - 0.33 * sea) - 0.14 * glance * glance;
  const r = 6.8;
  return {
    eye: [x, y, -along],
    look: [x + r * Math.sin(yaw), y + r * Math.tan(pitch), -along - r * Math.cos(yaw)],
    fov: 89,
  };
}
