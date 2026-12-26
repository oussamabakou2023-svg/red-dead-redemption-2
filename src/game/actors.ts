import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { models, type ModelKey } from "./assets";

const heights = new Map<ModelKey, { s: number; y: number }>();

function measure(key: ModelKey, obj: THREE.Object3D, target: number) {
  let m = heights.get(key);
  if (!m) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    obj.traverse((o) => {
      const sk = o as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh) {
        sk.skeleton.update();
        sk.computeBoundingBox();
        box.union(tmp.copy(sk.boundingBox!).applyMatrix4(sk.matrixWorld));
      } else if ((o as THREE.Mesh).isMesh) box.expandByObject(o);
    });
    const s = target / (box.max.y - box.min.y);
    m = { s, y: -box.min.y * s };
    heights.set(key, m);
  }
  return m;
}

export class Actor {
  root = new THREE.Group();
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  current = "";
  private bones = new Map<string, THREE.Object3D>();

  constructor(public key: ModelKey, height: number, tint?: Record<string, string>) {
    const g = models[key];
    this.model = clone(g.scene);
    const m = measure(key, this.model, height);
    this.model.scale.multiplyScalar(m.s);
    this.model.position.y = m.y;
    this.root.add(this.model);
    const mats = new Map<THREE.Material, THREE.Material>();
    this.model.traverse((o) => {
      this.bones.set(o.name, o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const conv = (src: THREE.Material) => {
        let c = mats.get(src) as THREE.MeshStandardMaterial | undefined;
        if (!c) {
          c = (src as THREE.MeshStandardMaterial).clone();
          c.metalness = 0;
          c.roughness = 0.85;
          if (tint?.[src.name]) c.color.set(tint[src.name]);
          mats.set(src, c);
        }
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of g.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.play("Idle");
    this.mixer.update(Math.random() * 2);
  }

  bone(name: string) {
    return this.bones.get(name);
  }

  play(name: string, once = false, speed = 1, fade = 0.18) {
    const a = this.actions.get(name);
    if (!a) return;
    a.timeScale = speed;
    if (this.current === name) return;
    const prev = this.actions.get(this.current);
    a.reset();
    a.enabled = true;
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _w = new THREE.Quaternion();

/** يدير العظمة بحيث يشير الاتجاه نحو ابنها إلى dir في فضاء العالم */
export function aimBone(bone: THREE.Object3D, childWorld: THREE.Vector3, dir: THREE.Vector3) {
  bone.getWorldPosition(_a);
  _b.copy(childWorld).sub(_a).normalize();
  _q.setFromUnitVectors(_b, dir);
  bone.getWorldQuaternion(_w);
  bone.parent!.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(_q.multiply(_w)));
  bone.updateMatrixWorld(true);
}

/** شخصية بشرية مع وضعيتي التصويب والركوب */
export class Human extends Actor {
  private shin = new Map<string, THREE.Vector3>();
  private footRest = new Map<string, THREE.Vector3>();

  constructor(key: ModelKey, tint?: Record<string, string>, height = 1.86) {
    super(key, height, tint);
    this.root.updateMatrixWorld(true);
    for (const s of ["L", "R"]) {
      const low = this.bone("LowerLeg" + s), foot = this.bone("Foot" + s);
      if (low && foot) {
        this.shin.set(s, low.worldToLocal(foot.getWorldPosition(new THREE.Vector3())));
        this.footRest.set(s, foot.position.clone());
      }
    }
  }

  aimArm(dir: THREE.Vector3) {
    const up = this.bone("UpperArmR"), low = this.bone("LowerArmR"), fist = this.bone("WristR");
    if (!up || !low || !fist) return;
    this.root.updateMatrixWorld(true);
    aimBone(up, low.getWorldPosition(new THREE.Vector3()), dir);
    aimBone(low, fist.getWorldPosition(new THREE.Vector3()), dir);
  }

  hand(out: THREE.Vector3) {
    const f = this.bone("WristR");
    if (f) f.getWorldPosition(out);
    else out.copy(this.root.position).y += 1.2;
    return out;
  }

  ride(yaw: number) {
    this.root.updateMatrixWorld(true);
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    for (const s of ["L", "R"]) {
      const up = this.bone("UpperLeg" + s), low = this.bone("LowerLeg" + s), foot = this.bone("Foot" + s), end = this.shin.get(s);
      if (!up || !low || !foot || !end) continue;
      const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(s === "L" ? 1 : -1);
      const thigh = side.clone().multiplyScalar(0.62).addScaledVector(fwd, 0.55).setY(-0.55).normalize();
      aimBone(up, low.getWorldPosition(new THREE.Vector3()), thigh);
      const shinDir = fwd.clone().multiplyScalar(-0.25).addScaledVector(side, 0.08).setY(-1).normalize();
      aimBone(low, low.localToWorld(end.clone()), shinDir);
      const w = low.localToWorld(end.clone());
      foot.position.copy(foot.parent!.worldToLocal(w));
    }
  }

  unride() {
    for (const s of ["L", "R"]) {
      const foot = this.bone("Foot" + s), r = this.footRest.get(s);
      if (foot && r) foot.position.copy(r);
    }
  }
}

/** قبعة غربية تثبّت على عظمة الرأس */
export function addHat(h: Human, color: string, band = "#2a1a10") {
  const head = h.bone("Head");
  if (!head) return;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  const hat = new THREE.Group();
  const brim = new THREE.CylinderGeometry(0.25, 0.25, 0.022, 20, 1);
  const p = brim.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.pow(Math.abs(p.getX(i)) / 0.25, 3) * 0.07);
  brim.computeVertexNormals();
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [brim, mat],
    [new THREE.CylinderGeometry(0.105, 0.138, 0.14, 16).translate(0, 0.075, 0), mat],
    [new THREE.CylinderGeometry(0.135, 0.141, 0.035, 16).translate(0, 0.028, 0), new THREE.MeshStandardMaterial({ color: band })],
  ];
  for (const [g, m] of parts) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    hat.add(mesh);
  }
  h.root.updateMatrixWorld(true);
  const top = new THREE.Box3();
  h.model.traverse((o) => {
    const sk = o as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh && /head/i.test(sk.name + sk.parent?.name)) {
      sk.skeleton.update();
      sk.computeBoundingBox();
      top.union(sk.boundingBox!.clone().applyMatrix4(sk.matrixWorld));
    }
  });
  const hp = head.getWorldPosition(new THREE.Vector3());
  const y = top.isEmpty() ? hp.y + 0.25 : top.max.y - 0.07;
  hat.position.set(hp.x, y, hp.z + 0.01);
  h.root.add(hat);
  head.attach(hat);
}

/** معطف بونشو منسوج للبطل */
export function addPoncho(h: Human) {
  const chest = h.bone("Chest") || h.bone("Torso");
  if (!chest) return;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  [["#1d5f60", 0, 64], ["#d2b06a", 40, 4], ["#8a2f22", 46, 6], ["#d2b06a", 54, 3]].forEach(([col, y, hh]) => {
    g.fillStyle = col as string;
    g.fillRect(0, y as number, 64, hh as number);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CylinderGeometry(0.11, 0.31, 0.43, 20, 3, true);
  geo.scale(1, 1, 0.66);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 1 }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  h.root.updateMatrixWorld(true);
  const neck = (h.bone("Neck") || chest).getWorldPosition(new THREE.Vector3());
  mesh.position.set(neck.x, neck.y - 0.2, neck.z);
  h.root.add(mesh);
  chest.attach(mesh);
}

export function makeGun(rifle: boolean) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: "#2c2a2a", metalness: 0.85, roughness: 0.35 });
  const wood = new THREE.MeshStandardMaterial({ color: "#5b351d", roughness: 0.7 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    g.add(mesh);
  };
  if (rifle) {
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.85, 8).rotateX(Math.PI / 2).translate(0, 0.05, 0.45), metal);
    add(new THREE.BoxGeometry(0.06, 0.1, 0.25).translate(0, 0.02, 0.02), metal);
    add(new THREE.BoxGeometry(0.055, 0.06, 0.4).translate(0, 0, 0.32), wood);
    add(new THREE.BoxGeometry(0.055, 0.12, 0.38).rotateX(-0.15).translate(0, -0.03, -0.28), wood);
  } else {
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8).rotateX(Math.PI / 2).translate(0, 0.07, 0.2), metal);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10).rotateX(Math.PI / 2).translate(0, 0.055, 0.04), metal);
    add(new THREE.BoxGeometry(0.045, 0.15, 0.065).rotateX(0.35).translate(0, -0.035, -0.04), wood);
  }
  return g;
}
