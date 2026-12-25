import { Color, MeshPhysicalMaterial, Vector2, Vector4 } from 'three';
import { ARCH_F, ARCH_R } from './bodyField';
import { CARBON_GLSL } from './carbon';
import type { Finish } from '../state/config';

/** Distance between the light gates of the test tunnel in m */
export const GATE_SPACING = 14;

export const shellUniforms = {
  uPaint: { value: new Color('#0c5463') },
  /** x gloss, y matte, z metallic, w carbon; blended while switching */
  uFinish: { value: new Vector4(0, 0, 1, 0) },
  uCarbonParts: { value: new Vector2(0, 0) },
  uDrl: { value: 0 },
  uTail: { value: 0 },
  uBrake: { value: 0 },
  uDist: { value: 0 },
  uGate: { value: 0 },
  uGateBlur: { value: 0 },
};

export const FINISH_VECTOR: Record<Finish, [number, number, number, number]> = {
  gloss: [1, 0, 0, 0],
  matte: [0, 1, 0, 0],
  metallic: [0, 0, 1, 0],
  carbon: [0, 0, 0, 1],
};

/** Headlamp slit in the front view, shared by the shell cut-out and the clear cover */
export const LAMP_GLSL = /* glsl */ `
float lampSdf(vec3 p) {
  vec2 a = vec2(0.47, 0.497), b = vec2(0.835, 0.592);
  vec2 q = vec2(p.z, p.y);
  float h = clamp(dot(q - a, b - a) / dot(b - a, b - a), 0.0, 1.0);
  float d = length(q - a - (b - a) * h) - mix(0.013, 0.036, h);
  return max(d, 1.55 - p.x);
}
`;

const SHELL_GLSL = /* glsl */ `
uniform vec3 uPaint; uniform vec4 uFinish; uniform vec2 uCarbonParts;
uniform float uDrl, uTail, uBrake, uDist, uGate, uGateBlur;
varying vec3 vObj; varying vec3 vObjN; varying vec3 vWorld; varying float vCabin;
${CARBON_GLSL}
${LAMP_GLSL}
float box(vec2 p, vec2 c, vec2 h, float r) {
  vec2 q = abs(p - c) - h + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float cover(float d) { float w = max(fwidth(d), 1e-5); return 1.0 - smoothstep(-0.7 * w, 0.7 * w, d); }
float seam(float d, float width) {
  float w = max(fwidth(d), 1e-5);
  float half_ = max(width, 0.6 * w);
  return (1.0 - smoothstep(half_ - 0.6 * w, half_ + 0.6 * w, abs(d))) * min(1.0, width / (0.6 * w) + 0.25);
}
float archSdf(vec3 p, vec3 a) {
  vec2 q = p.xy - a.xy;
  float d = q.y > 0.0 ? length(q) : abs(q.x);
  // Above the belly only the outer flank is cut, never the inner slope of the wing.
  return max(d - a.z, (p.y < 0.3 ? 0.5 : 0.74) - p.z);
}
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hexGrille(vec2 p) {
  p *= 62.0;
  vec2 r = vec2(1.0, 1.732); vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g);
  float d = 0.5 - max(g.x, dot(g, normalize(r)));
  float w = max(fwidth(p.x), fwidth(p.y));
  return mix(1.0 - smoothstep(0.08, 0.08 + w, d), 0.3, smoothstep(0.35, 1.0, w));
}
`;

const REGION_GLSL = /* glsl */ `
vec3 p = vec3(vObj.xy, abs(vObj.z));
vec3 on = normalize(vObjN);
float arch = min(archSdf(p, vec3(${ARCH_F.x}, ${ARCH_F.y}, ${ARCH_F.r})), archSdf(p, vec3(${ARCH_R.x}, ${ARCH_R.y}, ${ARCH_R.r})));
float lamp = lampSdf(p);
if (min(arch, lamp) < 0.0) discard;

// Side glass and windscreen form one wrap-around visor; the roof skin is laid on top of it.
float sill = 0.822 + 0.022 * smoothstep(0.3, -1.0, p.x) - 0.075 * smoothstep(0.45, 1.05, p.x);
float glassSide = max(max(sill - p.y, p.x - 1.0), -(p.x + 0.93 + (p.y - 0.85) * 0.9));
float roofEdge = 0.395 - 0.16 * smoothstep(-0.3, -1.5, p.x);
float roof = max(p.z - roofEdge, p.x - (0.12 - 1.1 * p.z * p.z));
float inCabin = min(p.y - sill, vCabin - 0.012);
glassSide = max(glassSide, 0.012 - vCabin);
float glass = cover(max(glassSide, -roof + 0.004));
float roofSkin = cover(-inCabin) * cover(roof);

// Carbon tub: sills, front lip and diffuser surround
float lowEdge = 0.178 + 0.03 * smoothstep(0.4, -0.9, p.x) + 0.2 * smoothstep(-1.75, -1.95, p.x) + 0.004 * smoothstep(1.7, 2.0, p.x);
float carbonMask = cover(p.y - lowEdge);

float hood = max(box(vec2(p.x, p.z), vec2(1.42, 0.0), vec2(0.60, 0.50), 0.12), 0.3 - on.y);
carbonMask = max(carbonMask, roofSkin * uCarbonParts.x);
carbonMask = max(carbonMask, cover(hood) * uCarbonParts.y * (1.0 - glass));
carbonMask = max(carbonMask, uFinish.w * (1.0 - glass));

// Openings
float voidMask = 0.0, grille = 0.0;
float frontOuter = box(vec2(p.z - 0.12 * (p.y - 0.28), p.y), vec2(0.665, 0.276), vec2(0.172, 0.117), 0.035);
float frontMid = box(p.zy, vec2(0.0, 0.226), vec2(0.38, 0.056), 0.02);
float front = cover(max(min(frontOuter, frontMid), 1.6 - p.x));
grille = front;
float sideIn = cover(max(max(abs(p.x + 0.665) - 0.06, 0.30 - on.x), max(0.19 - p.y, p.y - 0.70)));
float gill = cover(max(max(abs(p.x - 0.95) - 0.075, on.x + 0.30), max(0.22 - p.y, p.y - 0.68)));
float rear = cover(max(box(p.zy, vec2(0.0, 0.558), vec2(0.775, 0.122), 0.03), p.x + 1.8));
grille = max(grille, rear);
voidMask = max(max(front, rear), max(sideIn, gill));

// Engine cover slats and bonnet outlets
float engineBay = max(box(vec2(p.x, p.z), vec2(-1.40, 0.0), vec2(0.40, 0.235 + 0.10 * (p.x + 1.4)), 0.05), 0.2 - on.y);
float slat = fract((p.x + p.z * p.z * 0.9) * 11.0);
float slatMask = cover(engineBay) * smoothstep(0.42, 0.42 + fwidth(p.x) * 14.0 + 0.02, slat);
float vent = max(box(vec2(p.x - 0.2 * p.z, p.z), vec2(1.05, 0.33), vec2(0.085, 0.115), 0.03), 0.2 - on.y);
float ventMask = cover(vent) * smoothstep(0.35, 0.40, fract(p.x * 26.0));
voidMask = max(voidMask, max(slatMask, ventMask));

// Shut lines
float skinTop = smoothstep(0.2, 0.35, on.y), skinSide = smoothstep(0.35, 0.6, on.z);
float door = box(p.xy, vec2(0.10 + 0.10 * (p.y - 0.5), 0.60), vec2(0.66, 0.40), 0.10);
float lines = seam(door, 0.0022) * skinSide * step(p.y, sill) * step(0.2, p.y);
lines = max(lines, seam(box(vec2(p.x, p.z), vec2(1.42, 0.0), vec2(0.60, 0.50), 0.12), 0.0022) * skinTop);
float clam = p.x + 0.955 - 0.55 * max(0.0, p.y - 0.80) + 0.1 * (0.8 - p.z);
lines = max(lines, seam(clam, 0.0022) * step(0.70, p.y) * (1.0 - glass) * step(0.40, p.z));
lines = max(lines, seam(p.x + 1.93, 0.002) * step(0.38, p.y) * smoothstep(0.55, 0.65, p.z));
if (vObj.z > 0.0) lines = max(lines, seam(length(vec2(p.x + 0.86, p.y - 0.735)) - 0.052, 0.0018) * step(0.6, p.z));
lines = max(lines, seam(roof, 0.003) * cover(-inCabin));
lines = max(lines, seam(engineBay, 0.003));
lines *= (1.0 - voidMask) * (1.0 - glass);

vec4 tw = twill(vObj, on);
float paintMask = (1.0 - glass) * (1.0 - voidMask) * (1.0 - carbonMask);
float flakeFade = 1.0 - smoothstep(0.0012, 0.006, max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z))));
vec3 cellId = floor(vObj * 700.0);
float flake = hash(cellId);

vec3 base = uPaint * (1.0 + uFinish.z * paintMask * flakeFade * (flake - 0.5) * 0.3);
vec3 carbonCol = vec3(tw.w) * vec3(0.95, 1.0, 1.04);
base = mix(base, carbonCol, carbonMask);
base = mix(base, vec3(0.008, 0.011, 0.013), glass);
base = mix(base, vec3(0.004), voidMask);
base = mix(base, vec3(0.05), grille * hexGrille(vec2(p.z, p.y)));
base = mix(base, vec3(0.003), lines);
diffuseColor.rgb = base;

float rough = dot(uFinish, vec4(0.5, 0.56, 0.36, 0.4));
float metal = dot(uFinish, vec4(0.0, 0.4, 0.78, 0.3));
float coat = dot(uFinish, vec4(1.0, 0.0, 1.0, 1.0));
rough = mix(rough, 0.38, carbonMask); metal = mix(metal, 0.35, carbonMask);
coat = mix(coat, uFinish.y > 0.5 ? 0.3 : 0.9, carbonMask);
rough = mix(rough, 0.04, glass); metal = mix(metal, 0.0, glass); coat = mix(coat, 1.0, glass);
float dull = max(voidMask, lines);
rough = mix(rough, 0.75, dull); metal = mix(metal, 0.0, dull); coat *= 1.0 - dull;
`;

const EMISSIVE_GLSL = /* glsl */ `
{
  float bar = cover(max(max(abs(p.y - 0.728 - 0.02 * p.z * p.z) - 0.0085, p.z - 0.88), max(p.x + 1.7, on.x + 0.12)));
  float barHousing = cover(max(max(abs(p.y - 0.728 - 0.02 * p.z * p.z) - 0.019, p.z - 0.895), max(p.x + 1.7, on.x + 0.12)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.004, 0.005), barHousing);
  float outer = smoothstep(0.42, 0.5, p.z);
  totalEmissiveRadiance += vec3(1.0, 0.018, 0.012) * bar * (uTail * 1.6 + uBrake * (1.5 + 5.0 * outer)) ;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.006, 0.006), bar);
}
`;

/** Light gates of the test tunnel mirrored in the clear coat, traced against the plane they hang in */
const GATE_GLSL = /* glsl */ `
if (uGate > 0.001) {
  vec3 wn = inverseTransformDirection(clearcoatNormalOrBase, viewMatrix);
  vec3 vd = normalize(vWorld - cameraPosition);
  vec3 r = reflect(vd, wn);
  float up = max(r.y, 0.03);
  vec3 hit = vWorld + r * ((3.4 - vWorld.y) / up);
  float phase = abs(fract((hit.x + uDist) / ${GATE_SPACING.toFixed(1)} + 0.5) - 0.5) * ${GATE_SPACING.toFixed(1)};
  float halfW = 0.12 + uGateBlur * 1.6;
  float band = 1.0 - smoothstep(halfW * 0.7, halfW * 1.3 + 0.05, phase);
  band *= step(0.03, r.y) * (1.0 - smoothstep(3.6, 4.4, abs(hit.z))) * (1.0 - smoothstep(18.0, 40.0, abs(hit.x)));
  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(-vd, wn), 0.0), 5.0);
  outgoingLight += vec3(0.92, 0.97, 1.0) * band * fres * coat * uGate * mix(7.0, 2.4, uGateBlur);
}
`;

export function makeShellMaterial(): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.025, metalness: 0.5, roughness: 0.4 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shellUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; varying vec3 vWorld; attribute float cabin; varying float vCabin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCabin = cabin; vObj = position; vObjN = normal; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHELL_GLSL}`)
      .replace('#include <color_fragment>', REGION_GLSL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `
        vec3 clearcoatNormalOrBase = normal;
        vec3 bump = tw.xyz * carbonMask * (1.0 - glass) * (1.0 - dull);
        bump += (vec3(hash(cellId + 3.1), hash(cellId + 7.7), hash(cellId + 5.3)) - 0.5) * 0.2 * uFinish.z * paintMask * flakeFade;
        normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', EMISSIVE_GLSL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= coat;')
      .replace('#include <opaque_fragment>', `${GATE_GLSL}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'shell';
  return m;
}

/** Clear lens over the headlamp: the same surface, kept only where the shell is cut out */
export function makeLampCoverMaterial(): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color: '#0b1114', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDrl = shellUniforms.uDrl;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uDrl;\n${LAMP_GLSL}`)
      .replace('#include <color_fragment>', `
        vec3 p = vec3(vObj.xy, abs(vObj.z));
        float lamp = lampSdf(p);
        if (lamp > 0.0) discard;`)
      .replace('#include <emissivemap_fragment>', `
        // Daytime running light follows the lower edge of the lens
        vec2 along = normalize(vec2(0.365, 0.095));
        float side = dot(vec2(p.z, p.y) - vec2(0.47, 0.497), vec2(-along.y, along.x));
        float drl = (1.0 - smoothstep(0.004, 0.0052, abs(lamp + 0.0065))) * step(side, 0.004);
        totalEmissiveRadiance += vec3(0.86, 0.95, 1.0) * drl * uDrl * 5.0;
        diffuseColor.a = mix(diffuseColor.a, 1.0, drl * (0.35 + 0.65 * uDrl));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6), drl);`);
  };
  m.customProgramCacheKey = () => 'lampcover';
  return m;
}
