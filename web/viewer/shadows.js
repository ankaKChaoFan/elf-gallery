import * as T from 'three';

// Only the depth attachment is sampled. Use R8 for the colour attachment
// required by Three.js, retaining the original depth precision and size.
export function depthTarget(size) {
  const target = new T.WebGLRenderTarget(size, size, { format: T.RedFormat });
  target.depthTexture = new T.DepthTexture(size, size, T.UnsignedIntType);
  return target;
}

export function setupStaticShadow(renderer, light, size) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  const target = depthTarget(size);
  const depth = target.depthTexture;
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  light.shadow.map = target;
}
