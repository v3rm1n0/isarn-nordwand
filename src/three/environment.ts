import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, SphereGeometry, ShaderMaterial, type Texture, type WebGLRenderer } from 'three';

export type Ambience = 'day' | 'night';

/**
 * Light rig rendered into a reflection map. The long ceiling panels draw the highlights along
 * the shoulders, dark flags between them give the paint its contrast.
 */
export function buildEnvironment(renderer: WebGLRenderer, mode: Ambience): Texture {
  const s = new Scene();
  const day = mode === 'day';
  const dome = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      top: { value: new Color().setScalar(day ? 0.34 : 0.012) },
      mid: { value: new Color().setRGB(...((day ? [0.78, 0.83, 0.85] : [0.03, 0.045, 0.055]) as [number, number, number])) },
      low: { value: new Color().setRGB(...((day ? [0.2, 0.22, 0.23] : [0.012, 0.016, 0.019]) as [number, number, number])) },
    },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, mid, low;
      void main(){ float h = normalize(d).y;
        vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.05, 0.5, h)) : mix(mid * 0.62, low, smoothstep(0.0, 0.12, -h));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  s.add(new Mesh(new SphereGeometry(40, 48, 32), dome));
  const panel = (x: number, y: number, z: number, w: number, h: number, d: number, v: number, tint: [number, number, number] = [1, 1, 1]) => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(tint[0] * v, tint[1] * v, tint[2] * v) }));
    m.position.set(x, y, z);
    s.add(m);
  };
  if (day) {
    panel(0, 6, 0, 13, 0.1, 1.5, 7.5);
    panel(0, 5.2, 4.6, 12, 0.1, 0.8, 4.5, [0.96, 0.99, 1]);
    panel(0, 5.2, -4.6, 12, 0.1, 0.8, 4.5, [0.96, 0.99, 1]);
    panel(11, 3, 0, 0.1, 1.6, 9, 3);
    panel(-11, 3.2, 0, 0.1, 1.2, 8, 3);
  } else {
    panel(0, 5.5, 2.4, 12, 0.1, 0.35, 11, [0.9, 0.97, 1]);
    panel(0, 5.5, -2.4, 12, 0.1, 0.35, 11, [0.9, 0.97, 1]);
    panel(-10, 2.4, 0, 0.1, 0.5, 9, 4, [0.75, 0.9, 1]);
    panel(10, 2.2, 5, 0.1, 0.4, 5, 2.4, [1, 0.88, 0.72]);
  }
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.004, 0.1, 100, { size: 512 });
  pmrem.dispose();
  s.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  return rt.texture;
}
