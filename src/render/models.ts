import * as THREE from 'three';
import { Entity, Team } from '../game/types';

export interface UnitVisual {
  root: THREE.Group;
  body: THREE.Group;
  weapon?: THREE.Object3D;
  wings?: THREE.Object3D[];
  cannonBarrel?: THREE.Object3D;
  chargeAura?: THREE.Mesh;
  deployRing?: THREE.Mesh;
  stunRing?: THREE.Mesh;
  shadow?: THREE.Mesh;
}

const TEAM_COLORS: Record<Team, { primary: number; dark: number; accent: number }> = {
  blue: { primary: 0x2563eb, dark: 0x1e3a8a, accent: 0x60a5fa },
  red: { primary: 0xdc2626, dark: 0x7f1d1d, accent: 0xf87171 },
};

function mat(color: number, roughness = 0.55, metalness = 0.1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addShadowMesh(mesh: THREE.Object3D): void {
  mesh.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Builds sculpted, unmistakable 3D Clash Royale Towers & Units with articulated parts.
 */
export function createEntityVisual(entity: Entity, stoneTex: THREE.Texture): UnitVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const tc = TEAM_COLORS[entity.team];
  const visual: UnitVisual = { root, body };

  if (entity.kind === 'tower') {
    buildTower(entity, body, tc, stoneTex, visual);
    addShadowMesh(body);
    return visual;
  }

  // Ground contact shadow disc (especially helpful for flying units!)
  const shadowGeo = new THREE.CircleGeometry(Math.max(0.32, entity.radius * 0.95), 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: entity.layer === 'air' ? 0.34 : 0.25,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);
  visual.shadow = shadow;

  // Deploy timer ring
  if (entity.deployTotal > 0) {
    const ringGeo = new THREE.RingGeometry(entity.radius * 0.9, entity.radius * 1.25, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: entity.team === 'blue' ? 0x38bdf8 : 0xf87171,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const deployRing = new THREE.Mesh(ringGeo, ringMat);
    deployRing.rotation.x = -Math.PI / 2;
    deployRing.position.y = 0.06;
    root.add(deployRing);
    visual.deployRing = deployRing;
  }

  // Stun ring (Zap)
  const stunGeo = new THREE.TorusGeometry(entity.radius * 0.85, 0.07, 8, 20);
  const stunMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const stunRing = new THREE.Mesh(stunGeo, stunMat);
  stunRing.rotation.x = Math.PI / 2;
  stunRing.position.y = 1.45;
  stunRing.visible = false;
  body.add(stunRing);
  visual.stunRing = stunRing;

  switch (entity.cardId) {
    case 'knight':
      buildKnight(body, tc, visual);
      break;
    case 'musketeer':
      buildMusketeer(body, tc, visual);
      break;
    case 'hog_rider':
      buildHogRider(body, tc, visual);
      break;
    case 'baby_dragon':
      buildBabyDragon(body, tc, visual);
      break;
    case 'skeleton_army':
      buildSkeleton(body, tc, visual);
      break;
    case 'cannon':
      buildCannon(body, tc, visual);
      break;
    case 'giant':
      buildGiant(body, tc, visual);
      break;
    case 'valkyrie':
      buildValkyrie(body, tc, visual);
      break;
    case 'prince':
      buildPrince(body, tc, visual);
      break;
    case 'archers':
      buildArcher(body, tc, visual);
      break;
    case 'minions':
      buildMinion(body, tc, visual);
      break;
  }

  addShadowMesh(body);
  return visual;
}

function buildTower(
  entity: Entity,
  body: THREE.Group,
  tc: { primary: number; dark: number; accent: number },
  stoneTex: THREE.Texture,
  visual: UnitVisual
): void {
  const isKing = entity.towerKind === 'king';
  const w = isKing ? 3.2 : 2.35;
  const h = isKing ? 3.1 : 2.65;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.78,
    metalness: 0.05,
  });

  // Stone Plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, w + 0.35), mat(0x64748b, 0.85));
  plinth.position.y = 0.275;
  body.add(plinth);

  // Main Keep
  const keep = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), stoneMat);
  keep.position.y = 0.55 + h / 2;
  body.add(keep);

  // Team-colored Velvet Banner on front face
  const dirZ = entity.team === 'blue' ? -1 : 1;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, h * 0.62, 0.14), mat(tc.primary, 0.6));
  banner.position.set(0, 0.55 + h * 0.48, dirZ * (w / 2 + 0.05));
  body.add(banner);

  // Gold emblem on banner
  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(isKing ? 0.34 : 0.24), mat(0xfbbf24, 0.3, 0.7));
  emblem.position.set(0, 0.55 + h * 0.52, dirZ * (w / 2 + 0.14));
  body.add(emblem);

  // Team-colored roof trim & wooden platform
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.28, w + 0.25), mat(tc.dark, 0.6));
  deck.position.y = 0.55 + h + 0.14;
  body.add(deck);

  // Stone battlements (merlons)
  const merlonGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
  const half = w / 2 + 0.02;
  const positions = [
    [-half, -half],
    [0, -half],
    [half, -half],
    [-half, half],
    [0, half],
    [half, half],
    [-half, 0],
    [half, 0],
  ];
  for (const [mx, mz] of positions) {
    const m = new THREE.Mesh(merlonGeo, stoneMat);
    m.position.set(mx, 0.55 + h + 0.48, mz);
    body.add(m);
  }

  // Character on top: King or Princess!
  const topY = 0.55 + h + 0.3;
  if (isKing) {
    const kingGroup = new THREE.Group();
    kingGroup.position.y = topY;
    // Royal robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 0.9, 10), mat(tc.primary, 0.5));
    robe.position.y = 0.45;
    kingGroup.add(robe);
    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), mat(0xffcba4, 0.6));
    head.position.y = 1.05;
    kingGroup.add(head);
    // Golden Crown
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.32, 8), mat(0xfbbf24, 0.25, 0.8));
    crown.position.y = 1.42;
    kingGroup.add(crown);
    body.add(kingGroup);

    // King's Cannon (hidden until activated!)
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.3, 12), mat(0x1e293b, 0.35, 0.75));
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, topY + 0.55, dirZ * 0.95);
    cannon.visible = false;
    body.add(cannon);
    visual.cannonBarrel = cannon;
  } else {
    // Princess Archer on top
    const princess = new THREE.Group();
    princess.position.y = topY;
    const dress = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 10), mat(tc.primary, 0.55));
    dress.position.y = 0.42;
    princess.add(dress);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), mat(0xffcba4, 0.6));
    head.position.y = 0.96;
    princess.add(head);
    const tiara = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 12), mat(0xfbbf24, 0.2, 0.85));
    tiara.rotation.x = Math.PI / 2;
    tiara.position.y = 1.22;
    princess.add(tiara);
    body.add(princess);
    visual.weapon = princess;
  }
}

function buildKnight(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.78, 10), mat(tc.primary));
  torso.position.y = 0.52;
  body.add(torso);

  // Armor chestplate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.42), mat(0xcbd5e1, 0.3, 0.7));
  plate.position.y = 0.62;
  body.add(plate);

  // Head & Helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), mat(0xffcba4));
  head.position.y = 1.12;
  body.add(head);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0x94a3b8, 0.3, 0.75));
  helm.position.y = 1.16;
  body.add(helm);

  // Mustache
  const stache = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.14), mat(0x92400e));
  stache.position.set(0, 1.03, 0.25);
  body.add(stache);

  // Sword
  const swordPivot = new THREE.Group();
  swordPivot.position.set(0.38, 0.75, 0.12);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.16), mat(0xe2e8f0, 0.2, 0.85));
  blade.position.set(0, 0.35, 0.25);
  blade.rotation.x = Math.PI / 4;
  swordPivot.add(blade);
  body.add(swordPivot);
  visual.weapon = swordPivot;
}

function buildMusketeer(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const coat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.88, 10), mat(tc.primary));
  coat.position.y = 0.48;
  body.add(coat);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), mat(0xffcba4));
  head.position.y = 1.08;
  body.add(head);

  // Plumed Helmet/Hat
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 12), mat(0x581c87));
  brim.position.y = 1.24;
  body.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.24, 10), mat(0x7e22ce));
  crown.position.y = 1.36;
  body.add(crown);

  // Long Brass Musket
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.25, 0.78, 0.1);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.05, 8), mat(0x334155, 0.3, 0.8));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.45;
  gunPivot.add(barrel);
  body.add(gunPivot);
  visual.weapon = gunPivot;
}

function buildHogRider(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  // Hog body
  const hog = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 1.05), mat(0x9a5b32, 0.75));
  hog.position.y = 0.42;
  body.add(hog);

  // Snout + Tusks
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.28), mat(0xd49b72));
  snout.position.set(0, 0.42, 0.58);
  body.add(snout);

  // Rider torso
  const rider = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.62, 10), mat(0x7c3f1d));
  rider.position.set(0, 0.96, -0.05);
  body.add(rider);

  // Team belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.16, 10), mat(tc.primary));
  belt.position.set(0, 0.75, -0.05);
  body.add(belt);

  // Rider Head + Mohawk
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), mat(0x6b3416));
  head.position.set(0, 1.42, -0.02);
  body.add(head);

  const mohawk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.42), mat(0x111827));
  mohawk.position.set(0, 1.66, -0.02);
  body.add(mohawk);

  // Hammer
  const hammerPivot = new THREE.Group();
  hammerPivot.position.set(0.36, 1.15, 0.1);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.7, 6), mat(0x78350f));
  handle.position.y = 0.25;
  hammerPivot.add(handle);
  const headH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.44), mat(0x475569, 0.35, 0.75));
  headH.position.y = 0.62;
  hammerPivot.add(headH);
  body.add(hammerPivot);
  visual.weapon = hammerPivot;
}

function buildBabyDragon(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 12), mat(0x10b981, 0.5));
  belly.scale.set(1, 0.9, 1.2);
  belly.position.y = 0.45;
  body.add(belly);

  // Team collar/crest
  const crest = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 6, 12), mat(tc.primary));
  crest.rotation.x = Math.PI / 2;
  crest.position.set(0, 0.62, 0.35);
  body.add(crest);

  // Head + Glowing Eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), mat(0x059669, 0.45));
  head.position.set(0, 0.78, 0.5);
  body.add(head);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mat(0xfef08a, 0.1));
  eyeL.position.set(-0.16, 0.86, 0.76);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.16;
  body.add(eyeL, eyeR);

  // Articulated Wings
  const wingL = new THREE.Group();
  wingL.position.set(-0.42, 0.65, 0.0);
  const wMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.55), mat(0x047857));
  wMeshL.position.x = -0.42;
  wingL.add(wMeshL);

  const wingR = new THREE.Group();
  wingR.position.set(0.42, 0.65, 0.0);
  const wMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.55), mat(0x047857));
  wMeshR.position.x = 0.42;
  wingR.add(wMeshR);

  body.add(wingL, wingR);
  visual.wings = [wingL, wingR];
}

function buildSkeleton(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const ribs = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.38, 8), mat(0xe2e8f0));
  ribs.position.y = 0.28;
  body.add(ribs);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), mat(0xf8fafc));
  skull.position.y = 0.62;
  body.add(skull);

  // Team headband
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 6, 12), mat(tc.primary));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.68;
  body.add(band);

  const sword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.08), mat(0x94a3b8, 0.3, 0.7));
  sword.position.set(0.22, 0.45, 0.18);
  sword.rotation.x = Math.PI / 3;
  body.add(sword);
  visual.weapon = sword;
}

function buildCannon(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  // Base carriage
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 1.15), mat(0x78350f, 0.75));
  base.position.y = 0.24;
  body.add(base);

  // Team trim
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.14, 1.24), mat(tc.primary));
  trim.position.y = 0.1;
  body.add(trim);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12);
  const wheelMat = mat(0x451a03, 0.8);
  const wL = new THREE.Mesh(wheelGeo, wheelMat);
  wL.rotation.z = Math.PI / 2;
  wL.position.set(-0.62, 0.28, 0);
  const wR = wL.clone();
  wR.position.x = 0.62;
  body.add(wL, wR);

  // Rotating Iron Barrel
  const barrelPivot = new THREE.Group();
  barrelPivot.position.y = 0.62;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.25, 14), mat(0x1e293b, 0.3, 0.85));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.25;
  barrelPivot.add(barrel);
  body.add(barrelPivot);
  visual.cannonBarrel = barrelPivot;
}

function buildGiant(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.66, 1.25, 12), mat(0x92400e, 0.75));
  tunic.position.y = 0.75;
  body.add(tunic);

  // Team shoulder sash
  const sash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 0.8), mat(tc.primary));
  sash.position.y = 1.15;
  body.add(sash);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), mat(0xffcba4));
  head.position.y = 1.68;
  body.add(head);

  // Ginger beard
  const beard = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.32), mat(0xd97706));
  beard.position.set(0, 1.48, 0.28);
  body.add(beard);

  // Big Fists
  const fists = new THREE.Group();
  fists.position.y = 1.05;
  const fistGeo = new THREE.SphereGeometry(0.28, 10, 10);
  const fL = new THREE.Mesh(fistGeo, mat(0xffcba4));
  fL.position.set(-0.72, -0.1, 0.25);
  const fR = new THREE.Mesh(fistGeo, mat(0xffcba4));
  fR.position.set(0.72, -0.1, 0.25);
  fists.add(fL, fR);
  body.add(fists);
  visual.weapon = fists;
}

function buildValkyrie(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.82, 10), mat(tc.primary));
  dress.position.y = 0.48;
  body.add(dress);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), mat(0xffcba4));
  head.position.y = 1.1;
  body.add(head);

  // Fiery orange hair
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), mat(0xea580c));
  hair.position.set(0, 1.16, -0.08);
  body.add(hair);

  // Spinning Battle Axe
  const axePivot = new THREE.Group();
  axePivot.position.y = 0.75;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8), mat(0x78350f));
  shaft.rotation.z = Math.PI / 2;
  shaft.position.z = 0.45;
  axePivot.add(shaft);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.42), mat(0xe2e8f0, 0.2, 0.85));
  blade.position.set(0.55, 0, 0.45);
  axePivot.add(blade);
  body.add(axePivot);
  visual.weapon = axePivot;
}

function buildPrince(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  // Warhorse
  const horse = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 1.35), mat(0x78350f, 0.65));
  horse.position.y = 0.52;
  body.add(horse);

  // Horse barding (team colored)
  const barding = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.35, 1.2), mat(tc.primary));
  barding.position.y = 0.58;
  body.add(barding);

  // Golden armored Prince
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.68, 10), mat(0xf59e0b, 0.3, 0.75));
  torso.position.set(0, 1.12, -0.05);
  body.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), mat(0xffcba4));
  head.position.set(0, 1.62, -0.05);
  body.add(head);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.24, 8), mat(0xfbbf24, 0.2, 0.85));
  crown.position.set(0, 1.88, -0.05);
  body.add(crown);

  // Long Golden Lance
  const lancePivot = new THREE.Group();
  lancePivot.position.set(0.34, 1.05, 0.2);
  const lance = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.65, 10), mat(0xfde047, 0.2, 0.85));
  lance.rotation.x = Math.PI / 2;
  lance.position.z = 0.8;
  lancePivot.add(lance);
  body.add(lancePivot);
  visual.weapon = lancePivot;

  // Charge golden aura ring
  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.95, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.08;
  aura.visible = false;
  body.add(aura);
  visual.chargeAura = aura;
}

function buildArcher(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 10), mat(tc.primary));
  cloak.position.y = 0.4;
  body.add(cloak);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), mat(0xffcba4));
  head.position.y = 0.92;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 10), mat(0xec4899));
  hair.position.set(0, 0.98, -0.05);
  body.add(hair);

  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 6, 12, Math.PI), mat(0x92400e));
  bow.position.set(0.18, 0.65, 0.24);
  bow.rotation.y = Math.PI / 2;
  body.add(bow);
  visual.weapon = bow;
}

function buildMinion(body: THREE.Group, tc: { primary: number; dark: number; accent: number }, visual: UnitVisual): void {
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), mat(0x1d4ed8, 0.5));
  core.position.y = 0.35;
  body.add(core);

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 10), mat(tc.primary));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.42;
  body.add(band);

  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.28), mat(0x1e3a8a));
  wingL.position.set(-0.35, 0.45, -0.05);
  const wingR = wingL.clone();
  wingR.position.x = 0.35;
  body.add(wingL, wingR);
  visual.wings = [wingL, wingR];
}
