import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import hero from "../assets/Male_Adventurer.glb?url";
import farmer from "../assets/Male_Farmer.glb?url";
import worker from "../assets/Male_Worker.glb?url";
import casual from "../assets/Male_Casual2.glb?url";
import woman from "../assets/Female_Casual.glb?url";
import suit from "../assets/Male_Suit.glb?url";
import horse from "../assets/horse.glb?url";
import bull from "../assets/bull.glb?url";
import cow from "../assets/cow.glb?url";
import donkey from "../assets/donkey.glb?url";
import stag from "../assets/stag.glb?url";
import wolf from "../assets/wolf.glb?url";

import sand from "../assets/red_sand_s.jpg";
import sandN from "../assets/sand_n.jpg";
import rocky from "../assets/rocky_terrain_02_s.jpg";
import planks from "../assets/weathered_brown_planks_s.jpg";
import planks2 from "../assets/brown_planks_03_s.jpg";
import rock from "../assets/rock_face_s.jpg";
import iron from "../assets/corrugated_iron_s.jpg";

export { default as artMenu } from "../assets/menu.jpg";
export { default as art1 } from "../assets/load1.jpg";
export { default as art2 } from "../assets/load2.jpg";
export { default as art3 } from "../assets/load3.jpg";

const MODELS = { hero, farmer, worker, casual, woman, suit, horse, bull, cow, donkey, stag, wolf };
const TEXTURES = { sand, sandN, rocky, planks, planks2, rock, iron };

export type ModelKey = keyof typeof MODELS;
export const models = {} as Record<ModelKey, GLTF>;
export const tex = {} as Record<keyof typeof TEXTURES, THREE.Texture>;

export async function loadAssets(onProgress: (p: number) => void) {
  const gl = new GLTFLoader();
  gl.setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader();
  const total = Object.keys(MODELS).length + Object.keys(TEXTURES).length;
  let done = 0;
  const tick = () => onProgress(++done / total);
  await Promise.all([
    ...(Object.keys(MODELS) as ModelKey[]).map(async (k) => {
      models[k] = await gl.loadAsync(MODELS[k]);
      tick();
    }),
    ...(Object.keys(TEXTURES) as (keyof typeof TEXTURES)[]).map(async (k) => {
      const t = await tl.loadAsync(TEXTURES[k]);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (k !== "sandN") t.colorSpace = THREE.SRGBColorSpace;
      tex[k] = t;
      tick();
    }),
  ]);
}
