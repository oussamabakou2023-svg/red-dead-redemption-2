import * as THREE from "three";

/** نظام جسيمات خفيف: دخان وغبار (عادي) أو نار وشرر (إضافي) */
export class Particles {
  points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private col: Float32Array;
  private data: Float32Array; // size, alpha
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private base: Float32Array; // size, grow, alpha, gravity
  private i = 0;
  private c = new THREE.Color();

  constructor(n: number, additive: boolean) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.data = new Float32Array(n * 2);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.base = new Float32Array(n * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    g.setAttribute("data", new THREE.BufferAttribute(this.data, 2));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: `attribute vec2 data; attribute vec3 color; varying vec3 vC; varying float vA;
          void main(){ vC=color; vA=data.y; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=min(400., data.x*700./-mv.z); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `varying vec3 vC; varying float vA;
          void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.1,d)*vA; if(a<.01) discard; gl_FragColor=vec4(vC,a); }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  emit(p: THREE.Vector3, v: [number, number, number], color: string, size: number, life: number, alpha = 0.6, grow = 1, gravity = 0, spread = 0) {
    const i = (this.i = (this.i + 1) % this.n);
    this.pos.set([p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread], i * 3);
    this.vel.set(v, i * 3);
    this.c.set(color);
    this.col.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.life[i] = this.max[i] = life;
    this.base.set([size, grow, alpha, gravity], i * 4);
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.data[i * 2 + 1] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = 1 - this.life[i] / this.max[i];
      this.vel[i * 3 + 1] -= this.base[i * 4 + 3] * dt;
      for (let a = 0; a < 3; a++) this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt;
      this.data[i * 2] = this.base[i * 4] * (1 + this.base[i * 4 + 1] * k);
      this.data[i * 2 + 1] = Math.max(0, this.base[i * 4 + 2] * (1 - k));
    }
    const at = this.points.geometry.attributes;
    at.position.needsUpdate = at.color.needsUpdate = at.data.needsUpdate = true;
  }
}

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFocus: { value: 0 },
    uHurt: { value: 0 },
    uBars: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uFocus,uHurt,uBars; varying vec2 vUv;
    void main(){
      vec2 q=vUv-.5; float r=dot(q,q);
      vec2 off=q*r*(.004+uFocus*.02);
      vec3 c=vec3(texture2D(tDiffuse,vUv+off).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv-off).b);
      float l=dot(c,vec3(.299,.587,.114));
      c=mix(vec3(l),c,1.08);
      c*=mix(vec3(.95,.98,1.07), vec3(1.06,1.0,.92), smoothstep(.1,.8,l));
      c=mix(c, vec3(l)*vec3(1.25,.95,.6), uFocus*.75);
      c*=1.-r*(.55+uFocus*.8);
      c=mix(c, vec3(.45,.02,.0), uHurt*smoothstep(.05,.45,r));
      c+=(fract(sin(dot(vUv*vec2(913.,719.)+fract(uTime),vec2(12.9,78.2)))*43758.5)-.5)*.035;
      c*=step(uBars*.11, vUv.y)*step(uBars*.11, 1.-vUv.y);
      gl_FragColor=vec4(c,1.);
    }`,
};
