import * as T from 'three';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';

export async function loadTorii() {
  const { scene: object } = await new GLTFLoader().loadAsync(new URL('torii.glb', import.meta.url).href);
  let timber;
  object.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    if (m.material.name === 'Cinnabar') timber = m.material;
    m.material.map.anisotropy = 4;
  });
  const red = timber.map;
  const rain = await new T.TextureLoader().loadAsync(new URL('rain.png', import.meta.url).href);
  rain.flipY = false;
  rain.wrapS = red.wrapS;
  rain.wrapT = red.wrapT;
  rain.anisotropy = red.anisotropy;
  timber.customProgramCacheKey = () => 'torii-runoff';
  timber.onBeforeCompile = (shader) => {
    shader.uniforms.rainMap = { value: rain };
    shader.vertexShader =
      'attribute float _runoff; varying float exposureWeight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nexposureWeight=_runoff;'
      );
    shader.fragmentShader =
      'varying float exposureWeight; uniform sampler2D rainMap;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec3 rain=texture2D(rainMap,vMapUv).rgb;
        float wet=exposureWeight;
        float loss=clamp((rain.r+.48*wet)*21.-10.84,0.,1.)*clamp(wet*8.,0.,1.);
        vec3 wood=vec3(.69,.42,.209)*rain.g+rain.b;
        diffuseColor.rgb=mix(diffuseColor.rgb,wood,loss);`
      );
  };
  return object;
}
