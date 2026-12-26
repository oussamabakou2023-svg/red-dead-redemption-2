import * as THREE from "three";

/** مطر وعواصف رعدية + نسور تحلّق */
export class Weather {
  rain = 0; // الشدة الحالية 0..1
  private target = 0;
  private timer = 150;
  private lines: THREE.LineSegments;
  private drops: Float32Array;
  private birds: { g: THREE.Group; wings: THREE.Mesh[]; r: number; a: number; h: number; cx: number; cz: number }[] = [];
  flash = 0;
  thunderIn = -1;

  constructor(scene: THREE.Scene) {
    const n = 1400;
    this.drops = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) this.reset(i, Math.random() * 25);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.drops, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#b9c8dc", transparent: true, opacity: 0, depthWrite: false }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);

    const mat = new THREE.MeshBasicMaterial({ color: "#1c1612", side: THREE.DoubleSide });
    const spots = [[215, -185], [215, -185], [215, -185], [-20, 10], [-20, 10], [205, 235], [205, 235], [-210, -210]];
    spots.forEach(([cx, cz], i) => {
      const b = new THREE.Group();
      const wings = [-1, 1].map((s) => {
        const w = new THREE.BufferGeometry();
        w.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.3, s * 1.6, 0, -0.1, 0, 0, -0.3], 3));
        const m = new THREE.Mesh(w, mat);
        b.add(m);
        return m;
      });
      scene.add(b);
      this.birds.push({ g: b, wings, r: 16 + i * 3, a: i * 2.1, h: 30 + (i % 3) * 7, cx, cz });
    });
  }

  private reset(i: number, y: number) {
    const x = (Math.random() - 0.5) * 40, z = (Math.random() - 0.5) * 40;
    this.drops.set([x, y, z, x + 0.08, y + 0.7, z], i * 6);
  }

  force(v: number, seconds = 60) {
    this.target = v;
    this.timer = seconds;
  }

  update(dt: number, time: number, cam: THREE.Vector3) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.target = this.target > 0 ? 0 : Math.random() < 0.6 ? 1 : 0;
      this.timer = this.target ? 50 + Math.random() * 40 : 120 + Math.random() * 120;
    }
    this.rain += Math.sign(this.target - this.rain) * Math.min(Math.abs(this.target - this.rain), dt * 0.12);
    this.lines.visible = this.rain > 0.02;
    if (this.lines.visible) {
      (this.lines.material as THREE.LineBasicMaterial).opacity = this.rain * 0.45;
      for (let i = 0; i < this.drops.length / 6; i++) {
        this.drops[i * 6 + 1] -= dt * 28;
        this.drops[i * 6 + 4] -= dt * 28;
        if (this.drops[i * 6 + 1] < -6) this.reset(i, 16 + Math.random() * 6);
      }
      this.lines.position.copy(cam);
      this.lines.geometry.attributes.position.needsUpdate = true;
      if (this.rain > 0.7 && Math.random() < dt * 0.07) {
        this.flash = 1;
        this.thunderIn = 0.4 + Math.random() * 1.6;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 4);
    for (const b of this.birds) {
      b.a += dt * 0.25;
      b.g.position.set(b.cx + Math.cos(b.a) * b.r, b.h + Math.sin(b.a * 2) * 2, b.cz + Math.sin(b.a) * b.r);
      b.g.rotation.set(0, -b.a, 0.2);
      const flap = Math.sin(time * 4 + b.r) * 0.35 * (Math.sin(time * 0.6 + b.r) > 0 ? 1 : 0.15);
      b.wings[0].rotation.z = flap;
      b.wings[1].rotation.z = -flap;
    }
  }
}
