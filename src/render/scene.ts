import * as THREE from 'three';
import {
  ARENA_H,
  ARENA_W,
  BRIDGE_HALF_WIDTH,
  CARDS,
  LEFT_BRIDGE_X,
  RIGHT_BRIDGE_X,
  RIVER_BOTTOM,
  RIVER_CENTER,
  RIVER_TOP,
} from '../game/constants';
import { ClashEngine } from '../game/engine';
import { CardId, Entity, GameEvent } from '../game/types';
import { createEntityVisual, UnitVisual } from './models';
import { createGrassTexture, createStoneTexture, createWaterTexture, createWoodTexture } from './textures';

interface VFXItem {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  update: (t: number, dt: number) => void;
}

interface FloatingLabel {
  el: HTMLDivElement;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

export class ArenaScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private canvas: HTMLCanvasElement;
  private overlayEl: HTMLDivElement;

  private stoneTex: THREE.CanvasTexture;
  private waterTex: THREE.CanvasTexture;
  private waterMesh!: THREE.Mesh;

  private unitVisuals = new Map<number, UnitVisual>();
  private hpBars = new Map<number, HTMLDivElement>();
  private projectileMeshes = new Map<number, THREE.Mesh>();
  private spellComets = new Map<number, THREE.Mesh>();
  private vfx: VFXItem[] = [];
  private floatingLabels: FloatingLabel[] = [];
  private rubbleMeshes: THREE.Object3D[] = [];

  // Interactive placement overlays
  private invalidOverlayGroup = new THREE.Group();
  private invalidTopLeft!: THREE.Mesh;
  private invalidTopRight!: THREE.Mesh;
  private invalidBack!: THREE.Mesh;
  private previewGroup = new THREE.Group();
  private previewRing!: THREE.Mesh;
  private previewDot!: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private shakeTimer = 0;
  private baseCamPos = new THREE.Vector3(ARENA_W / 2, 35.2, ARENA_H + 10.6);
  private camTarget = new THREE.Vector3(ARENA_W / 2, 0, ARENA_H / 2 - 0.5);

  constructor(canvas: HTMLCanvasElement, overlayEl: HTMLDivElement) {
    this.canvas = canvas;
    this.overlayEl = overlayEl;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b3a5c);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 120);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.camTarget);

    this.stoneTex = createStoneTexture();
    this.waterTex = createWaterTexture();

    this.setupLighting();
    this.buildArenaEnvironment();
    this.buildPlacementOverlays();
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement!;
    const w = parent.clientWidth || 480;
    const h = parent.clientHeight || 720;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;

    // Fit full 18x32 Royal Arena cleanly across both portrait and desktop landscape viewports
    const aspect = w / h;
    if (aspect < 0.62) {
      this.camera.fov = 44;
      this.baseCamPos.set(ARENA_W / 2, 38.0, ARENA_H + 11.4);
    } else {
      this.camera.fov = 39;
      this.baseCamPos.set(ARENA_W / 2, 35.2, ARENA_H + 10.6);
    }
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.camTarget);
    this.camera.updateProjectionMatrix();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x2f5e2e, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4d6, 1.65);
    sun.position.set(22, 36, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 85;
    sun.shadow.bias = -0.0005;
    sun.target.position.set(ARENA_W / 2, 0, ARENA_H / 2);
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Cool rim light from top-left for classic 3D depth
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.45);
    rim.position.set(-12, 18, -10);
    this.scene.add(rim);
  }

  private buildArenaEnvironment(): void {
    const grassTex = createGrassTexture();
    const woodTex = createWoodTexture();

    // Outer stadium apron (rich dark forest green)
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 70),
      new THREE.MeshStandardMaterial({ color: 0x356b2c, roughness: 0.92 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(ARENA_W / 2, -0.35, ARENA_H / 2);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Playable 18x32 Arena turf
    const turf = new THREE.Mesh(
      new THREE.BoxGeometry(ARENA_W, 0.4, ARENA_H),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.85 })
    );
    turf.position.set(ARENA_W / 2, -0.2, ARENA_H / 2);
    turf.receiveShadow = true;
    this.scene.add(turf);

    // Royal lane paths (cobble/sandstone subtle lane roads connecting towers to bridges)
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd6c39c, roughness: 0.9 });
    const makePath = (x: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, h), pathMat);
      m.position.set(x, 0.01, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    // Left & Right lane paths
    makePath(LEFT_BRIDGE_X, 16, 1.9, 20.5);
    makePath(RIGHT_BRIDGE_X, 16, 1.9, 20.5);
    // Horizontal royal connectors
    makePath(ARENA_W / 2, 6.5, 11.2, 1.5);
    makePath(ARENA_W / 2, 25.5, 11.2, 1.5);

    // Royal Velvet Carpets in front of King Towers
    const redCarpet = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.05, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.75 })
    );
    redCarpet.position.set(ARENA_W / 2, 0.02, 4.9);
    this.scene.add(redCarpet);

    const blueCarpet = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.05, 3.6),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.75 })
    );
    blueCarpet.position.set(ARENA_W / 2, 0.02, ARENA_H - 4.9);
    this.scene.add(blueCarpet);

    // River trench & shimmering water (contained cleanly inside arena stone walls)
    const riverBed = new THREE.Mesh(
      new THREE.BoxGeometry(ARENA_W + 0.1, 0.35, RIVER_BOTTOM - RIVER_TOP + 0.2),
      new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.9 })
    );
    riverBed.position.set(ARENA_W / 2, -0.22, RIVER_CENTER);
    this.scene.add(riverBed);

    this.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_W + 0.1, RIVER_BOTTOM - RIVER_TOP),
      new THREE.MeshStandardMaterial({
        map: this.waterTex,
        roughness: 0.2,
        metalness: 0.15,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.set(ARENA_W / 2, 0.04, RIVER_CENTER);
    this.scene.add(this.waterMesh);

    // Stone Riverbanks
    const bankMat = new THREE.MeshStandardMaterial({ map: this.stoneTex, roughness: 0.85 });
    for (const z of [RIVER_TOP - 0.1, RIVER_BOTTOM + 0.1]) {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(ARENA_W + 0.4, 0.22, 0.32), bankMat);
      bank.position.set(ARENA_W / 2, 0.06, z);
      bank.receiveShadow = true;
      this.scene.add(bank);
    }

    // Two Iconic Bridges!
    const bridgeMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 });
    for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(BRIDGE_HALF_WIDTH * 2, 0.26, RIVER_BOTTOM - RIVER_TOP + 0.9),
        bridgeMat
      );
      bridge.position.set(bx, 0.14, RIVER_CENTER);
      bridge.castShadow = true;
      bridge.receiveShadow = true;
      this.scene.add(bridge);

      // Bridge stone side-rails
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.45, RIVER_BOTTOM - RIVER_TOP + 0.9),
          railMat
        );
        rail.position.set(bx + side * (BRIDGE_HALF_WIDTH + 0.05), 0.26, RIVER_CENTER);
        rail.castShadow = true;
        this.scene.add(rail);
      }
    }

    // Stone Perimeter Arena Walls + Corner Turrets + Trees
    const wallMat = new THREE.MeshStandardMaterial({ map: this.stoneTex, roughness: 0.8 });
    const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.35, ARENA_H + 1.8), wallMat);
    wallLeft.position.set(-0.45, 0.55, ARENA_H / 2);
    wallLeft.castShadow = true;
    wallLeft.receiveShadow = true;
    this.scene.add(wallLeft);

    const wallRight = wallLeft.clone();
    wallRight.position.x = ARENA_W + 0.45;
    this.scene.add(wallRight);

    const wallTop = new THREE.Mesh(new THREE.BoxGeometry(ARENA_W + 1.8, 1.5, 1.0), wallMat);
    wallTop.position.set(ARENA_W / 2, 0.6, -0.5);
    wallTop.castShadow = true;
    this.scene.add(wallTop);

    const wallBottom = wallTop.clone();
    wallBottom.position.z = ARENA_H + 0.5;
    this.scene.add(wallBottom);

    // Decorative stylized pine trees & banners outside arena walls
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x227636, roughness: 0.8 });
    const treeCoords = [
      [-2.5, 4], [-2.8, 10], [-2.6, 22], [-2.5, 28],
      [ARENA_W + 2.5, 4], [ARENA_W + 2.8, 10], [ARENA_W + 2.6, 22], [ARENA_W + 2.5, 28],
      [2, -2.5], [16, -2.5], [2, ARENA_H + 2.5], [16, ARENA_H + 2.5],
    ];
    for (const [tx, tz] of treeCoords) {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.1, 7), trunkMat);
      trunk.position.y = 0.55;
      tree.add(trunk);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.0, 8), leafMat);
      cone1.position.y = 1.9;
      cone1.castShadow = true;
      tree.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.5, 8), leafMat);
      cone2.position.y = 2.9;
      cone2.castShadow = true;
      tree.add(cone2);
      this.scene.add(tree);
    }
  }

  private buildPlacementOverlays(): void {
    const redMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    // Back enemy zone (y: 0..10.5) always invalid for troops
    this.invalidBack = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_W, 10.5), redMat);
    this.invalidBack.rotation.x = -Math.PI / 2;
    this.invalidBack.position.set(ARENA_W / 2, 0.08, 5.25);

    // Left pocket (x: 0..9, y: 10.5..17)
    this.invalidTopLeft = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_W / 2, 6.5), redMat);
    this.invalidTopLeft.rotation.x = -Math.PI / 2;
    this.invalidTopLeft.position.set(ARENA_W / 4, 0.08, 13.75);

    // Right pocket (x: 9..18, y: 10.5..17)
    this.invalidTopRight = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_W / 2, 6.5), redMat);
    this.invalidTopRight.rotation.x = -Math.PI / 2;
    this.invalidTopRight.position.set((ARENA_W * 3) / 4, 0.08, 13.75);

    this.invalidOverlayGroup.add(this.invalidBack, this.invalidTopLeft, this.invalidTopRight);
    this.invalidOverlayGroup.visible = false;
    this.scene.add(this.invalidOverlayGroup);

    // Placement target ring + dot
    this.previewRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.05, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.previewRing.rotation.x = -Math.PI / 2;
    this.previewRing.position.y = 0.12;

    this.previewDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 })
    );
    this.previewDot.rotation.x = -Math.PI / 2;
    this.previewDot.position.y = 0.13;

    this.previewGroup.add(this.previewRing, this.previewDot);
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);
  }

  public screenToArena(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    if (hit.x < 0 || hit.x > ARENA_W || hit.z < 0 || hit.z > ARENA_H) return null;
    return { x: hit.x, y: hit.z };
  }

  public updatePlacementPreview(
    engine: ClashEngine,
    cardId: CardId | null,
    hoverPos: { x: number; y: number } | null
  ): void {
    if (!cardId) {
      this.invalidOverlayGroup.visible = false;
      this.previewGroup.visible = false;
      return;
    }

    const card = CARDS[cardId];
    if (card.type === 'spell') {
      this.invalidOverlayGroup.visible = false;
    } else {
      this.invalidOverlayGroup.visible = true;
      this.invalidTopLeft.visible = engine.hasTower('red', 'princess_left');
      this.invalidTopRight.visible = engine.hasTower('red', 'princess_right');
    }

    if (!hoverPos) {
      this.previewGroup.visible = false;
      return;
    }

    const valid = engine.isValidPlacement('blue', cardId, hoverPos.x, hoverPos.y);
    this.previewGroup.visible = true;
    this.previewGroup.position.set(hoverPos.x, 0, hoverPos.y);

    const radius =
      card.type === 'spell'
        ? card.spellRadius ?? 2.5
        : card.type === 'building'
        ? card.range ?? 5.5
        : 0.95;

    this.previewRing.scale.set(radius, radius, 1);
    const ringMat = this.previewRing.material as THREE.MeshBasicMaterial;
    const dotMat = this.previewDot.material as THREE.MeshBasicMaterial;

    if (!valid) {
      ringMat.color.setHex(0xef4444);
      dotMat.color.setHex(0xef4444);
    } else if (card.type === 'spell') {
      ringMat.color.setHex(cardId === 'zap' ? 0x38bdf8 : 0xf97316);
      dotMat.color.setHex(0xfef08a);
    } else {
      ringMat.color.setHex(0x4ade80);
      dotMat.color.setHex(0x86efac);
    }
  }

  public handleEvent(ev: GameEvent): void {
    if (ev.type === 'spell_impact') {
      if (ev.cardId === 'fireball') {
        this.shakeTimer = 0.25;
        this.spawnExplosionVFX(ev.x, ev.y, ev.radius, 0xf97316, 0xfde047);
      } else if (ev.cardId === 'zap') {
        this.spawnZapVFX(ev.x, ev.y, ev.radius);
      } else if (ev.cardId === 'arrows') {
        this.spawnArrowsVFX(ev.x, ev.y, ev.radius);
      }
    } else if (ev.type === 'hit') {
      if (ev.splash > 0) {
        this.spawnRingVFX(ev.x, ev.y, ev.splash, ev.color === '#fb923c' ? 0xf97316 : 0xfef08a, 0.28);
      }
      if (ev.damage >= 180) {
        this.spawnFloatingNumber(ev.x, ev.y, ev.z + 0.5, `-${ev.damage}`, ev.team === 'blue' ? '#fde047' : '#fca5a5');
      }
    } else if (ev.type === 'tower_destroyed') {
      this.shakeTimer = 0.45;
      this.spawnExplosionVFX(ev.x, ev.y, 2.8, 0xf59e0b, 0x94a3b8);
      this.spawnTowerRubble(ev.x, ev.y);
      this.spawnFloatingNumber(ev.x, ev.y, 2.4, '👑 +1', '#fde047');
    } else if (ev.type === 'king_activated') {
      this.spawnRingVFX(ev.x, ev.y, 2.6, 0xfbbf24, 0.6);
      this.spawnFloatingNumber(ev.x, ev.y, 3.2, '👑 国王塔激活！', '#fde047');
    } else if (ev.type === 'charge_start') {
      this.spawnRingVFX(ev.x, ev.y, 1.3, 0xfde047, 0.35);
    }
  }

  private spawnTowerRubble(x: number, y: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, y);
    const rubbleMat = new THREE.MeshStandardMaterial({ map: this.stoneTex, roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const s = 0.35 + Math.random() * 0.45;
      const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s), rubbleMat);
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const r = 0.3 + Math.random() * 0.85;
      b.position.set(Math.cos(a) * r, s * 0.35, Math.sin(a) * r);
      b.rotation.set(Math.random(), Math.random(), Math.random());
      b.castShadow = true;
      grp.add(b);
    }
    this.scene.add(grp);
    this.rubbleMeshes.push(grp);
  }

  private spawnRingVFX(x: number, y: number, radius: number, color: number, duration: number): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.32, 28),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.14, y);
    this.scene.add(mesh);
    this.vfx.push({
      mesh,
      life: duration,
      maxLife: duration,
      update: (t) => {
        const s = 0.4 + t * radius * 3.1;
        mesh.scale.set(s, s, 1);
        (mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      },
    });
  }

  private spawnExplosionVFX(x: number, y: number, radius: number, c1: number, c2: number): void {
    this.spawnRingVFX(x, y, radius, c1, 0.42);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 14, 14),
      new THREE.MeshBasicMaterial({ color: c2, transparent: true, opacity: 0.9 })
    );
    sphere.position.set(x, 0.7, y);
    this.scene.add(sphere);
    this.vfx.push({
      mesh: sphere,
      life: 0.4,
      maxLife: 0.4,
      update: (t) => {
        const s = 0.6 + t * radius * 1.45;
        sphere.scale.set(s, s * 0.85, s);
        (sphere.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      },
    });
  }

  private spawnZapVFX(x: number, y: number, radius: number): void {
    this.spawnRingVFX(x, y, radius, 0x38bdf8, 0.34);
    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.38, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.95 })
    );
    bolt.position.set(x, 6, y);
    this.scene.add(bolt);
    this.vfx.push({
      mesh: bolt,
      life: 0.22,
      maxLife: 0.22,
      update: (t) => {
        bolt.scale.set(1 - t * 0.7, 1, 1 - t * 0.7);
        (bolt.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      },
    });
  }

  private spawnArrowsVFX(x: number, y: number, radius: number): void {
    this.spawnRingVFX(x, y, radius, 0xf87171, 0.3);
    const grp = new THREE.Group();
    const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let i = 0; i < 14; i++) {
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * radius;
      a.position.set(x + Math.cos(ang) * dist, 5.5 + Math.random() * 2.5, y + Math.sin(ang) * dist);
      a.rotation.x = 0.25;
      grp.add(a);
    }
    this.scene.add(grp);
    this.vfx.push({
      mesh: grp,
      life: 0.26,
      maxLife: 0.26,
      update: (t) => {
        grp.position.y = -t * 6.2;
      },
    });
  }

  private spawnFloatingNumber(x: number, y: number, z: number, text: string, color: string): void {
    const el = document.createElement('div');
    el.className = 'floating-dmg';
    el.textContent = text;
    el.style.color = color;
    this.overlayEl.appendChild(el);
    this.floatingLabels.push({ el, x, y, z, life: 0.75, maxLife: 0.75 });
  }

  public clearDynamic(): void {
    for (const v of this.unitVisuals.values()) this.scene.remove(v.root);
    this.unitVisuals.clear();
    for (const el of this.hpBars.values()) el.remove();
    this.hpBars.clear();
    for (const m of this.projectileMeshes.values()) this.scene.remove(m);
    this.projectileMeshes.clear();
    for (const m of this.spellComets.values()) this.scene.remove(m);
    this.spellComets.clear();
    for (const r of this.rubbleMeshes) this.scene.remove(r);
    this.rubbleMeshes = [];
    for (const v of this.vfx) this.scene.remove(v.mesh);
    this.vfx = [];
    for (const l of this.floatingLabels) l.el.remove();
    this.floatingLabels = [];
  }

  public syncAndRender(engine: ClashEngine, dt: number): void {
    // Animate flowing river water
    this.waterTex.offset.x += dt * 0.14;

    // Camera subtle impact shake
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeTimer * 0.85;
      this.camera.position.set(
        this.baseCamPos.x + (Math.random() - 0.5) * amp,
        this.baseCamPos.y + (Math.random() - 0.5) * amp,
        this.baseCamPos.z
      );
    } else {
      this.camera.position.copy(this.baseCamPos);
    }

    // 1. Sync Entities & Health Bars
    const activeIds = new Set<number>();
    for (const e of engine.entities) {
      if (e.dead) continue;
      activeIds.add(e.id);
      let vis = this.unitVisuals.get(e.id);
      if (!vis) {
        vis = createEntityVisual(e, this.stoneTex);
        this.scene.add(vis.root);
        this.unitVisuals.set(e.id, vis);
      }

      vis.root.position.set(e.x, 0, e.y);
      vis.body.position.y = e.z;

      // Facing orientation (Three.js +Z is south, engine +Y is south)
      if (e.kind === 'troop') {
        const yaw = Math.atan2(Math.cos(e.facing), Math.sin(e.facing));
        vis.body.rotation.y = yaw;
        // Walking bob
        const moving = Math.hypot(e.vx, e.vy) > 0.1;
        if (moving && e.layer === 'ground' && e.jumpTimer <= 0) {
          vis.body.position.y = e.z + Math.abs(Math.sin(e.walkPhase)) * 0.12;
        }
      }

      // Wing flapping for flying units
      if (vis.wings) {
        const flap = Math.sin(engine.elapsed * 14 + e.id) * 0.55;
        vis.wings[0].rotation.z = flap;
        vis.wings[1].rotation.z = -flap;
      }

      // Weapon attack animation
      if (vis.weapon) {
        if (e.cardId === 'valkyrie' && e.attackAnim > 0) {
          vis.weapon.rotation.y += dt * 26;
        } else if (e.attackAnim > 0) {
          vis.weapon.rotation.x = -Math.sin((e.attackAnim / 0.28) * Math.PI) * 1.1;
        } else {
          vis.weapon.rotation.x = 0;
        }
      }

      // Cannon & King Tower Cannon aiming
      if (vis.cannonBarrel) {
        if (e.kind === 'tower') {
          vis.cannonBarrel.visible = e.active;
        } else {
          const yaw = Math.atan2(Math.cos(e.facing), Math.sin(e.facing));
          vis.cannonBarrel.rotation.y = yaw;
        }
      }

      // Prince Charge Aura
      if (vis.chargeAura) {
        vis.chargeAura.visible = e.isCharging;
        if (e.isCharging) vis.chargeAura.rotation.z += dt * 8;
      }

      // Deploy ring progress
      if (vis.deployRing) {
        vis.deployRing.visible = e.deployRemaining > 0;
        if (e.deployRemaining > 0) {
          const frac = e.deployRemaining / Math.max(0.01, e.deployTotal);
          vis.deployRing.scale.setScalar(0.55 + frac * 0.55);
        }
      }

      // Stun ring
      if (vis.stunRing) {
        vis.stunRing.visible = e.stunTimer > 0;
        if (e.stunTimer > 0) vis.stunRing.rotation.z += dt * 12;
      }

      // Update projected HTML HP bar
      this.syncHealthBar(e);
    }

    // Remove visuals for dead entities
    for (const [id, vis] of this.unitVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.root);
        this.unitVisuals.delete(id);
      }
    }
    for (const [id, el] of this.hpBars.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.hpBars.delete(id);
      }
    }

    // 2. Sync Projectiles
    const projIds = new Set<number>();
    for (const p of engine.projectiles) {
      projIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        const size = p.kind === 'fire_orb' ? 0.28 : p.kind === 'cannonball' ? 0.22 : 0.14;
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(size, 8, 8),
          new THREE.MeshBasicMaterial({ color: p.color })
        );
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, p.z, p.y);
    }
    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!projIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // 3. Sync Traveling Spell Comets (Fireball arc from King Tower!)
    const spellIds = new Set<number>();
    for (const s of engine.spells) {
      if (s.cardId !== 'fireball' || s.elapsed >= s.travelTime) continue;
      spellIds.add(s.id);
      let comet = this.spellComets.get(s.id);
      if (!comet) {
        comet = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xf97316 })
        );
        this.scene.add(comet);
        this.spellComets.set(s.id, comet);
      }
      const t = Math.min(1, s.elapsed / s.travelTime);
      const cx = s.startX + (s.targetX - s.startX) * t;
      const cy = s.startY + (s.targetY - s.startY) * t;
      const cz = 2.4 + Math.sin(t * Math.PI) * 6.5;
      comet.position.set(cx, cz, cy);
    }
    for (const [id, mesh] of this.spellComets.entries()) {
      if (!spellIds.has(id)) {
        this.scene.remove(mesh);
        this.spellComets.delete(id);
      }
    }

    // 4. Update VFX
    for (const item of this.vfx) {
      item.life -= dt;
      const t = 1 - Math.max(0, item.life) / item.maxLife;
      item.update(t, dt);
      if (item.life <= 0) {
        this.scene.remove(item.mesh);
      }
    }
    this.vfx = this.vfx.filter((v) => v.life > 0);

    // 5. Update Floating Damage Labels
    for (const lbl of this.floatingLabels) {
      lbl.life -= dt;
      lbl.z += dt * 1.4;
      const screen = this.projectToScreen(lbl.x, lbl.z, lbl.y);
      lbl.el.style.transform = `translate(-50%, -50%) translate(${screen.x}px, ${screen.y}px)`;
      lbl.el.style.opacity = String(Math.max(0, lbl.life / lbl.maxLife));
      if (lbl.life <= 0) lbl.el.remove();
    }
    this.floatingLabels = this.floatingLabels.filter((l) => l.life > 0);

    this.renderer.render(this.scene, this.camera);
  }

  private syncHealthBar(e: Entity): void {
    // Show HP bar for towers always (unless full dormant king), and for troops/buildings when damaged or big
    const show =
      e.kind === 'tower'
        ? e.active || e.hp < e.maxHp
        : e.hp < e.maxHp || e.kind === 'building' || e.cardId === 'giant' || e.cardId === 'hog_rider' || e.cardId === 'prince';

    let el = this.hpBars.get(e.id);
    if (!show) {
      if (el) el.style.display = 'none';
      return;
    }

    if (!el) {
      el = document.createElement('div');
      el.className = `hp-bar ${e.team} ${e.kind === 'tower' ? 'tower-hp' : ''}`;
      el.innerHTML = `<div class="hp-fill"></div><span class="hp-text"></span>`;
      this.overlayEl.appendChild(el);
      this.hpBars.set(e.id, el);
    }

    el.style.display = 'flex';
    const pct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
    const fill = el.firstElementChild as HTMLDivElement;
    const text = el.lastElementChild as HTMLSpanElement;
    fill.style.width = `${pct}%`;
    text.textContent = e.kind === 'tower' ? `${Math.ceil(e.hp)}` : '';

    const yOffset = e.kind === 'tower' ? (e.towerKind === 'king' ? 5.2 : 4.5) : e.z + 1.85;
    const pos = this.projectToScreen(e.x, yOffset, e.y);
    el.style.transform = `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px)`;
  }

  private projectToScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const w = this.overlayEl.clientWidth || 480;
    const h = this.overlayEl.clientHeight || 720;
    return {
      x: ((v.x + 1) / 2) * w,
      y: ((-v.y + 1) / 2) * h,
    };
  }
}
