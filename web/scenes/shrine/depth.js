import { depthControl } from '../../viewer/depth.js';

// The first gate is about seven metres away in the opening shot. Give
// distant geometry more disparity without multiplying foreground parallax.
// Clip w is axial depth in metres for the gallery's perspective camera.
export const depthVertex = `
  uniform float seaShift;
  void seaDepth(inout vec4 clip, float depth){
    float d=max(0.,depth);
    clip.x+=clip.w*seaShift*(d*d/(49.+d*d));
  }
`;

export function seaStereo(shift) {
  const depth = depthControl({
    scene: 'shrine',
    label: '遠景の奥行き',
    title: '海の遠景に視差を追加します。',
    min: 0,
    max: 5,
    initial: 3,
    reference: 0,
    format: (n) => (n ? n + ' / 5' : 'なし'),
  });
  return {
    ...depth,
    eye(frame, index, width) {
      // One step adds up to 16 pixels between the two eyes at 63 mm IPD.
      // Use the driver's actual separation, including its strength setting.
      // Keep the tracked midpoint and the calibrated lens routing unchanged.
      const eyes = frame.view.eyes;
      const separation = (eyes[1].x - eyes[0].x) / 63;
      shift.value =
        !frame.view.routing || frame.mode !== 'stereo'
          ? 0
          : ((index === 0 ? -1 : 1) * depth.value() * 16 * separation) / width;
    },
    reset() {
      shift.value = 0;
    },
  };
}
