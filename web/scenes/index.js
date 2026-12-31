// A scene provides create(renderer), returning a world and a set of camera poses.
export const scenes = {
  hearth: () => import('./hearth/scene.js'),
  torii: () => import('./torii/scene.js'),
  lantern: () => import('./lantern/scene.js'),
  shrine: () => import('./shrine/scene.js'),
};
