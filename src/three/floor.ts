import {
  CanvasTexture, CircleGeometry, Color, HalfFloatType, Mesh, MeshDepthMaterial, NoBlending, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, UniformsLib, UniformsUtils, Vector2, WebGLRenderTarget, type Object3D, type WebGLRenderer,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GATE_SPACING } from './shellMaterial';

const AREA = { x: 7, z: 4 };

/** Soft occlusion under the car: a depth pass from below, blurred twice. Re-rendered only on change. */
export class ContactShadow {
  private readonly a = new WebGLRenderTarget(512, 292, { type: HalfFloatType });
  private readonly b = new WebGLRenderTarget(512, 292, { type: HalfFloatType });
  private readonly camera = new OrthographicCamera(-AREA.x / 2, AREA.x / 2, AREA.z / 2, -AREA.z / 2, 0, 0.75);
  private readonly depth = new MeshDepthMaterial({ blending: NoBlending });
  private readonly quadScene = new Scene();
  private readonly quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blur: ShaderMaterial;

  constructor() {
    this.camera.position.y = -0.001;
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(0, 1, 0);
    this.camera.updateMatrixWorld();
    this.depth.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/, 'gl_FragColor = vec4(vec3(pow(1.0 - fragCoordZ, 1.6)), 1.0);');
    };
    this.blur = new ShaderMaterial({
      uniforms: { map: { value: null }, dir: { value: new Vector2() } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 v; uniform sampler2D map; uniform vec2 dir;
        void main(){ float s = 0.0, w = 0.0;
          for (int i = -10; i <= 10; i++) { float k = exp(-float(i * i) / 38.0); s += k * texture2D(map, v + dir * float(i)).r; w += k; }
          gl_FragColor = vec4(vec3(s / w), 1.0); }`,
      depthTest: false,
    });
    this.quadScene.add(new Mesh(new PlaneGeometry(2, 2), this.blur));
  }

  get texture() {
    return this.a.texture;
  }

  render(renderer: WebGLRenderer, scene: Scene, hide: Object3D[]): void {
    const visible = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    const { background, environment } = scene;
    scene.background = null;
    scene.overrideMaterial = this.depth;
    const autoShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const clear = renderer.getClearColor(new Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.a);
    renderer.clear();
    renderer.render(scene, this.camera);
    scene.overrideMaterial = null;
    scene.background = background;
    scene.environment = environment;
    hide.forEach((o, i) => (o.visible = visible[i]));
    for (const spread of [1.6, 0.7]) {
      this.pass(renderer, this.a, this.b, spread / 512, 0);
      this.pass(renderer, this.b, this.a, 0, spread / 292);
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = autoShadow;
  }

  private pass(r: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number): void {
    this.blur.uniforms.map.value = from.texture;
    this.blur.uniforms.dir.value.set(x, y);
    r.setRenderTarget(to);
    r.render(this.quadScene, this.quadCam);
  }
}

/** Dimension drawing on the showroom floor. Values are those of the 3D model. */
function drawingTexture(): CanvasTexture {
  const W = 2048;
  const H = 1170;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const X = (x: number) => W / 2 + (x / AREA.x) * W;
  const Z = (z: number) => H / 2 + (z / AREA.z) * H;
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 2.2;
  g.font = '500 31px "Archivo Variable", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    g.beginPath();
    g.moveTo(X(x0), Z(z0));
    g.lineTo(X(x1), Z(z1));
    g.stroke();
  };
  const tick = (x: number, z: number) => {
    g.beginPath();
    g.moveTo(X(x) - 9, Z(z) + 9);
    g.lineTo(X(x) + 9, Z(z) - 9);
    g.stroke();
  };
  const dim = (x0: number, x1: number, z: number, label: string, flip: boolean) => {
    const mid = (x0 + x1) / 2;
    const half = g.measureText(label).width / 2 + 16;
    line(x0, z, mid - (half / W) * AREA.x, z);
    line(mid + (half / W) * AREA.x, z, x1, z);
    tick(x0, z);
    tick(x1, z);
    g.save();
    g.translate(X(mid), Z(z));
    if (flip) g.rotate(Math.PI);
    g.fillText(label, 0, 1);
    g.restore();
  };
  for (const s of [1, -1]) {
    const flip = s < 0;
    dim(-1.36, 1.36, s * 1.42, '2720', flip);
    dim(1.36, 2.385, s * 1.42, '1025', flip);
    dim(-2.285, -1.36, s * 1.42, '925', flip);
    dim(-2.285, 2.385, s * 1.68, '4670 mm', flip);
    for (const x of [-1.36, 1.36]) line(x, s * 1.12, x, s * 1.47);
    for (const x of [-2.285, 2.385]) line(x, s * 1.12, x, s * 1.73);
  }
  const t = new CanvasTexture(c);
  t.anisotropy = 16;
  return t;
}

const FLOOR_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse, uContact, uDrawing;
uniform vec3 uFloor, uHaze, uInk;
uniform float uMirror, uDrive, uDist, uBlur, uLow, uTail, uDrawingAlpha, uShade;
varying vec4 vUvP; varying vec3 vW;
#include <common>
#include <dithering_pars_fragment>
float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float stripe(float x, float period, float duty, float soft) {
  float f = abs(fract(x / period) - 0.5) * period;
  return 1.0 - smoothstep(duty * 0.5 - soft, duty * 0.5 + soft, f);
}
void main() {
  float r = length(vW.xz);
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  float grazing = 1.0 - clamp(toCam.y / dist, 0.0, 1.0);
  vec2 cuv = vec2(vW.x / ${AREA.x.toFixed(1)} + 0.5, vW.z / ${AREA.z.toFixed(1)} + 0.5);
  float inside = step(0.0, cuv.x) * step(cuv.x, 1.0) * step(0.0, cuv.y) * step(cuv.y, 1.0);
  float occ = texture2D(uContact, cuv).r * inside;

  // Polished resin: reflections stay sharp near the tyres and soften with distance
  vec2 uv = vUvP.xy / vUvP.w;
  float spread = (0.0014 + 0.0024 * smoothstep(0.0, 3.0, abs(vW.z))) ;
  float rot = hash2(gl_FragCoord.xy) * 6.2832;
  vec3 refl = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float a = rot + float(i) * 2.39996;
    vec2 o = vec2(cos(a), sin(a) * 1.8) * sqrt((float(i) + 0.5) / 12.0) * spread;
    refl += min(texture2D(tDiffuse, uv + o).rgb, vec3(1.6));
  }
  refl *= (1.0 - 0.8 * occ) / 12.0;

  vec3 base = uFloor;
  // Turntable joint
  float w = fwidth(r);
  float joint = 1.0 - smoothstep(0.006, 0.006 + w * 1.5, abs(r - 3.35));
  base *= 1.0 - 0.45 * joint * (1.0 - uDrive);
  base = mix(base, uInk, texture2D(uDrawing, vec2(cuv.x, 1.0 - cuv.y)).r * inside * uDrawingAlpha * (1.0 - uDrive));

  // Test tunnel: belt edges and lane marks run below the car
  float x = vW.x + uDist;
  float soft = 0.02 + uBlur * 0.5 + fwidth(vW.x);
  float lane = 1.0 - smoothstep(0.05, 0.05 + fwidth(vW.z) * 1.5, abs(abs(vW.z) - 1.75));
  float dash = mix(stripe(x, 6.0, 3.0, soft), 0.5, smoothstep(0.5, 1.0, uBlur));
  float seamX = stripe(x, 3.0, 0.03, 0.01 + fwidth(vW.x)) * (1.0 - smoothstep(0.02, 0.25, uBlur)) * step(abs(vW.z), 1.75);
  base = mix(base, uInk, uDrive * (lane * dash * 0.75 + seamX * 0.35));
  float gate = abs(fract(x / ${GATE_SPACING.toFixed(1)} + 0.5) - 0.5) * ${GATE_SPACING.toFixed(1)};
  float gw = 0.9 + uBlur * 3.0;
  base *= 1.0 + uDrive * 0.35 * mix(exp(-gate * gate / (gw * gw)), 0.35, smoothstep(0.4, 1.0, uBlur));

  base *= mix(1.0, 1.0 - 0.94 * pow(clamp(occ, 0.0, 1.0), 0.8), uShade);

  // Low beam pools and tail light spill
  vec3 pool = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float z0 = i == 0 ? 0.7 : -0.7;
    float d = vW.x - 2.3;
    float width = 0.35 + 0.30 * max(d, 0.0);
    float g = exp(-pow((vW.z - z0 * (1.0 + 0.05 * d)) / width, 2.0));
    pool += vec3(0.86, 0.94, 1.0) * g * smoothstep(0.0, 1.6, d) * exp(-max(d, 0.0) * 0.27);
  }
  base += (uFloor * 2.6 + 0.05) * pool * uLow;
  float td = max(-2.3 - vW.x, 0.0);
  base += vec3(0.5, 0.012, 0.01) * uTail * step(vW.x, -2.2) * exp(-td * 1.9) * smoothstep(0.0, 0.25, td) * exp(-vW.z * vW.z * 0.9) * 0.22;

  float fres = 0.05 + 0.6 * pow(grazing, 5.0);
  vec3 col = mix(base, refl, clamp((uMirror + fres) * (1.0 - 0.5 * occ), 0.0, 0.72));
  // Pure haze at the rim: extrapolated varyings there can turn the reflection into NaN.
  float far = smoothstep(5.0, 17.0, r);
  col = far < 0.999 ? mix(col, uHaze, far) : uHaze;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <dithering_fragment>
}
`;

export function makeFloor(contact: ContactShadow, size: number): { mesh: Reflector; uniforms: Record<string, { value: unknown }> } {
  const shader = {
    name: 'ShowroomFloor',
    uniforms: UniformsUtils.merge([UniformsLib.common, {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uContact: { value: null }, uDrawing: { value: null },
      uFloor: { value: new Color() }, uHaze: { value: new Color() }, uInk: { value: new Color() }, uMirror: { value: 0.1 }, uDrive: { value: 0 },
      uDist: { value: 0 }, uBlur: { value: 0 }, uLow: { value: 0 }, uTail: { value: 0 }, uDrawingAlpha: { value: 0.6 }, uShade: { value: 1 },
    }]),
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUvP; varying vec3 vW;
      void main(){ vUvP = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: FLOOR_FRAGMENT,
  };
  const mesh = new Reflector(new CircleGeometry(24, 96), { textureWidth: size, textureHeight: size, clipBias: 0.001, shader, multisample: 4 });
  mesh.rotation.x = -Math.PI / 2;
  const uniforms = (mesh.material as ShaderMaterial).uniforms;
  uniforms.uContact.value = contact.texture;
  uniforms.uDrawing.value = drawingTexture();
  return { mesh, uniforms };
}
