import { Color, MeshPhysicalMaterial } from 'three';

/** 2/2 twill weave, projected along the dominant axis of the object-space normal. */
export const CARBON_GLSL = /* glsl */ `
vec4 twill(vec3 p, vec3 n) {
  vec3 an = abs(n);
  vec2 uv = an.y > max(an.x, an.z) ? p.xz : (an.z > an.x ? p.xy : p.zy);
  uv *= 82.0;
  float fade = 1.0 - smoothstep(0.35, 0.9, max(fwidth(uv.x), fwidth(uv.y)));
  vec2 cell = floor(uv);
  vec2 f = fract(uv) - 0.5;
  float warp = step(mod(cell.x + cell.y, 4.0), 1.5);
  float across = warp > 0.5 ? f.x : f.y;
  float tilt = across * 0.55 * fade;
  vec3 axis = an.y > max(an.x, an.z)
    ? (warp > 0.5 ? vec3(1, 0, 0) : vec3(0, 0, 1))
    : (an.z > an.x ? (warp > 0.5 ? vec3(1, 0, 0) : vec3(0, 1, 0)) : (warp > 0.5 ? vec3(0, 0, 1) : vec3(0, 1, 0)));
  float shade = mix(0.028, mix(0.012, 0.055, warp) * (1.0 - 1.3 * across * across), fade);
  return vec4(axis * tilt, shade);
}
`;

export function makeCarbonMaterial(): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color: new Color(1, 1, 1), roughness: 0.38, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.06 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj; varying vec3 vObjN;\n${CARBON_GLSL}`)
      .replace('#include <color_fragment>', 'vec4 tw = twill(vObj, normalize(vObjN)); diffuseColor.rgb = vec3(tw.w) * vec3(0.95, 1.0, 1.04);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(tw.xyz, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'carbon';
  return m;
}
