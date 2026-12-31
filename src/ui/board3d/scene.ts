/** A chess board in 3D: draws what it is told and reports taps and drags. Knows nothing about rules. */
import {
  AmbientLight, BackSide, BoxGeometry, CanvasTexture, Color, DirectionalLight, DynamicDrawUsage, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, MeshToonMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, RingGeometry, Scene, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, PMREMGenerator,
  type Material, type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { tapedFrame, toonBands } from './atomic';
import { glassMaterials, glassOf, randomOf, type GlassSkin } from './glass';
import { dotShape, pieceShape, ringShape, type Skin } from './pieces';
import { LANDS, lean, pose, TOPPLE_MS } from './topple';
import { eye, fit, FOV, HOME, TARGET, type Fit, type View } from './view';

type Side = 'white' | 'black';
export interface Piece3D {
  role: string;
  color: Side;
}
export interface Mark {
  square: string;
  color: string;
  opacity: number;
}
export interface SceneState {
  pieces: Map<string, Piece3D>;
  orientation: Side;
  /** Tinted squares, bottom to top. */
  marks: Mark[];
  /** Squares the piece in hand can go to. */
  dests: string[];
  destColor: string;
  arrows: { from: string; to: string; color: string }[];
  /** Rings showing where snails go next. */
  rings: string[];
  fog: string[];
  /** Square of a checkmated king: it falls over. */
  mated: string | null;
  light: string;
  dark: string;
  coordinates: boolean;
  duration: number;
}
export interface SceneEvents {
  /** A press on a square; return true to pick up the piece there. */
  press: (square: string | null, behind: string | null) => boolean;
  /** The piece that was picked up was dropped. */
  drop: (from: string, to: string | null) => void;
  /** Something was drawn: move what floats above the board. */
  drawn: () => void;
  /** The camera left its usual place, or came back. */
  looked: (away: boolean) => void;
}

const xOf = (s: string) => s.charCodeAt(0) - 97 - 3.5;
const zOf = (s: string) => 3.5 - (Number(s[1]) - 1);
const HOPPERS = new Set(['knight', 'frog', 'wildebeest']);
const TOP = 0.004;

interface Shown extends Piece3D {
  group: Group;
}
interface Motion {
  until: number;
  /** Called with 0..1; the last call is always 1. */
  step: (t: number) => void;
  start: number;
  /** Eased unless this is set. */
  steady?: boolean;
}

export class BoardScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 1, 60);
  private view: View = { ...HOME };
  private fitted: Fit;
  private turned = 0; // the camera's angle for the side at the bottom
  private shown = new Map<string, Shown>();
  private leaving = new Set<Group>();
  private fallen: Group | null = null;
  private motions: Motion[] = [];
  private marks = new Group();
  private effects = new Group();
  private boardMat: MeshStandardMaterial;
  private glass: GlassSkin | undefined;
  private room: Texture | null = null;
  private frameMat = new MeshStandardMaterial({ roughness: 0.6 });
  private labels = new Group();
  /** Turns with the board, so both players look at the lit side. */
  private lights = new Group();
  /** For each side: the piece, its details, and the line around it. */
  private skins: Record<Side, Material[]>;
  private bands: Texture | null = null;
  private fog: InstancedMesh;
  private state: SceneState | null = null;
  private frame = 0;
  private held: { square: string; group: Group; pointer: number; x: number; y: number; moved: boolean } | null = null;
  private orbit: { pointer: number; x: number; y: number; moved: boolean } | null = null;
  private ray = new Raycaster();
  private ground = new Plane(new Vector3(0, 1, 0), 0);
  private observer: ResizeObserver;
  private away = false;
  private dead = false;

  constructor(
    private box: HTMLElement,
    private on: SceneEvents,
    private skin: Skin = 'classic',
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    const canvas = this.canvas;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '3D chess board');
    box.append(canvas);

    const atomic = skin === 'atomic';
    const glass = (this.glass = glassOf(skin));
    this.fitted = this.fit(1);
    this.boardMat = glass ? new MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.7 }) : new MeshStandardMaterial({ roughness: 0.55 });
    const white = new MeshStandardMaterial({ color: '#f3e8d2', roughness: 0.42 });
    const black = new MeshStandardMaterial({ color: '#2f343d', roughness: 0.38, metalness: 0.1 });
    this.skins = { white: [white, new MeshStandardMaterial({ color: '#33363c', roughness: 0.4 })], black: [black, new MeshStandardMaterial({ color: '#e9e2d2', roughness: 0.4 })] };

    if (atomic) {
      const gradientMap = (this.bands = toonBands());
      const ink = new MeshBasicMaterial({ color: '#0c100b', side: BackSide });
      const toon = (color: string) => new MeshToonMaterial({ color, gradientMap });
      this.skins = { white: [toon('#f4f1de'), toon('#23271f'), ink], black: [toon('#59615d'), toon('#dfe8cf'), ink] };
      this.scene.add(tapedFrame());
    }

    if (glass) {
      for (const m of Object.values(this.skins).flat()) m.dispose();
      this.skins = glassMaterials(glass);
      // Something for the glass to reflect.
      const maker = new PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.room = maker.fromScene(room, 0.03).texture;
      room.dispose();
      maker.dispose();
      this.scene.environment = this.room;
      this.scene.environmentIntensity = glass.light3d.room;
      this.renderer.transmissionResolutionScale = 0.6;
      // Keeps bright glass from washing out to white.
      this.renderer.toneMapping = NeutralToneMapping;
      this.scene.add(glass.slab());
    }
    const lit = glass?.light3d;

    const sun = new DirectionalLight(lit?.sun ?? '#fff4e2', lit?.power ?? (atomic ? 2 : 2.3));
    sun.position.set(-4.5, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.radius = 3;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 24 });
    const rim = new DirectionalLight(lit?.rim ?? (atomic ? '#8dff3a' : '#bcd2ff'), 1.1);
    rim.position.set(5, 6, -7);
    this.lights.add(sun, rim);
    this.scene.add(this.lights, new HemisphereLight('#ffffff', atomic ? '#2f6b1c' : '#5a5148', lit?.fill ?? (atomic ? 0.55 : 1.1)), new AmbientLight('#ffffff', lit ? 0.15 : atomic ? 0.2 : 0.35));

    const top = new Mesh(new PlaneGeometry(8, 8).rotateX(-Math.PI / 2), this.boardMat);
    top.receiveShadow = true;
    const frame = new Mesh(new BoxGeometry(8.7, atomic ? 0.45 : 0.3, 8.7).translate(0, atomic ? -0.227 : -0.152, 0), this.frameMat);
    frame.receiveShadow = true;
    frame.visible = !glass; // it has a slab of its own
    const bed = new Mesh(new SphereGeometry(0.4, 18, 12), new MeshStandardMaterial({ color: '#aab3bf', roughness: 1, emissive: '#4a525e' }));
    this.fog = new InstancedMesh(bed.geometry, bed.material, 64 * 5);
    this.fog.instanceMatrix.setUsage(DynamicDrawUsage);
    this.fog.count = 0;
    this.fog.frustumCulled = false;
    this.scene.add(top, frame, this.labels, this.marks, this.effects, this.fog);

    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('contextmenu', this.noMenu);
    canvas.addEventListener('webglcontextrestored', this.wake);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(box);
    this.resize();
  }

  private get canvas() {
    return this.renderer.domElement;
  }

  /** Show this position; pieces that moved slide (or hop) to their new squares. */
  update(state: SceneState): void {
    const before = this.state;
    this.state = state;
    if (!before || before.light !== state.light || before.dark !== state.dark) this.paint(state);
    if (!before || before.coordinates !== state.coordinates || before.orientation !== state.orientation) this.letter(state);
    if (!before) this.lights.rotation.y = this.view.angle = this.turned = state.orientation === 'white' ? 0 : Math.PI;
    else if (before.orientation !== state.orientation) this.turn(state);
    this.place(state, !before);
    this.topple(state, !before);
    this.mark(state);
    this.spread(state.fog);
    this.wake();
  }

  /** Put the camera back behind the player. */
  resetView(): void {
    const from = { ...this.view };
    const to = { ...HOME, angle: from.angle + shortest(this.turned - from.angle) };
    this.animate(260, (t) => Object.assign(this.view, { angle: mix(from.angle, to.angle, t), tilt: mix(from.tilt, to.tilt, t) }));
    this.look(false);
  }

  /** Where a square is on the screen, in fractions of the board's box. */
  locate(square: string, height = 0): { x: number; y: number } {
    const p = new Vector3(xOf(square), height, zOf(square)).project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  heightAt(square: string): number {
    const piece = this.shown.get(square);
    return piece ? pieceShape(piece.role, this.skin).height : 0;
  }

  /** A fireball on a square; big ones cover the squares around it. */
  explode(square: string, big: boolean): void {
    const size = big ? 1.7 : 0.75;
    const group = new Group();
    group.position.set(xOf(square), 0.3, zOf(square));
    const glow = new Mesh(new SphereGeometry(1, 24, 16), new MeshBasicMaterial({ color: '#ff9a2e', transparent: true, depthWrite: false }));
    const core = new Mesh(glow.geometry, new MeshBasicMaterial({ color: '#fff3c4', transparent: true, depthWrite: false }));
    const rocks = Array.from({ length: big ? 22 : 12 }, (_, i) => {
      const rock = new Mesh(new IcosahedronGeometry(0.05 + (i % 3) * 0.025), new MeshBasicMaterial({ color: i % 2 ? '#ff6a2b' : '#ffd35c', transparent: true }));
      const a = i * 2.4;
      return { rock, x: Math.cos(a) * (0.6 + (i % 4) * 0.2), y: 0.8 + (i % 5) * 0.3, z: Math.sin(a) * (0.6 + (i % 4) * 0.2) };
    });
    group.add(glow, core, ...rocks.map((r) => r.rock));
    this.effects.add(group);
    this.animate(750, (t) => {
      const s = size * (1 - (1 - t) ** 3);
      glow.scale.setScalar(Math.max(0.01, s));
      core.scale.setScalar(Math.max(0.01, s * 0.62));
      glow.material.opacity = 0.85 * (1 - t);
      core.material.opacity = Math.max(0, 1 - t * 1.6);
      for (const { rock, x, y, z } of rocks) {
        rock.position.set(x * t * size * 1.3, y * t * size - 1.6 * t * t, z * t * size * 1.3);
        rock.material.opacity = 1 - t;
      }
      if (t === 1) this.drop3d(group);
    });
  }

  /** A meteor falls onto a square. */
  meteor(square: string, ms: number): void {
    const group = new Group();
    const rock = new Mesh(new IcosahedronGeometry(0.26, 1), new MeshStandardMaterial({ color: '#6b4a3a', emissive: '#c2410c', emissiveIntensity: 0.9, flatShading: true }));
    group.add(rock);
    const [dx, dz] = [Math.cos(this.view.angle), -Math.sin(this.view.angle)];
    for (let i = 1; i < 9; i++) {
      const flame = new Mesh(new SphereGeometry(0.24 * (1 - i / 10), 14, 10), new MeshBasicMaterial({ color: i < 4 ? '#ffc24a' : '#ff6a2b', transparent: true, opacity: 0.75 - i * 0.07, depthWrite: false }));
      flame.position.set(dx * i * 0.17, i * 0.24, dz * i * 0.17);
      group.add(flame);
    }
    this.effects.add(group);
    this.animate(ms, (t) => {
      const up = (1 - t * t) * 6;
      group.position.set(xOf(square) + dx * up * 0.7, 0.25 + up, zOf(square) + dz * up * 0.7);
      rock.rotation.set(t * 5, t * 4, 0);
      if (t === 1) this.drop3d(group);
    });
  }

  destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    // Piece geometry is shared between boards; everything else belongs to this one.
    for (const { group } of this.shown.values()) this.scene.remove(group);
    for (const g of this.leaving) this.scene.remove(g);
    this.drop3d(this.scene);
    for (const m of Object.values(this.skins).flat()) m.dispose();
    this.bands?.dispose();
    this.room?.dispose();
    this.boardMat.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ---------- pieces ----------

  private build(p: Piece3D): Group {
    const { body, detail, outline } = pieceShape(p.role, this.skin);
    const [skin, contrast, ink] = this.skins[p.color];
    const group = new Group();
    // Leans on its own, inside the group that moves around the board.
    const figure = new Group();
    group.add(figure);
    const main = new Mesh(body, skin);
    main.castShadow = main.receiveShadow = true;
    figure.add(main);
    if (detail) figure.add(new Mesh(detail, contrast));
    if (outline) figure.add(new Mesh(outline, ink));
    group.rotation.y = this.turned;
    this.scene.add(group);
    return group;
  }

  private place(state: SceneState, instantly: boolean): void {
    const gone = new Map([...this.shown].filter(([key, s]) => !same(state.pieces.get(key), s)));
    const news = [...state.pieces].filter(([key, p]) => !same(this.shown.get(key), p));
    const duration = instantly ? 0 : state.duration;
    for (const key of gone.keys()) this.shown.delete(key);
    for (const [key, p] of news) {
      // The nearest piece of the same kind that went missing is the one that moved here.
      const from = [...gone].filter(([, s]) => same(s, p)).sort(([a], [b]) => distance(a, key) - distance(b, key))[0];
      const group = from ? from[1].group : this.build(p);
      if (from) gone.delete(from[0]);
      this.shown.set(key, { ...p, group });
      if (from) this.slide(group, key, duration, HOPPERS.has(p.role));
      else group.position.set(xOf(key), 0, zOf(key));
    }
    // Taken pieces stay until the move lands.
    for (const { group } of gone.values()) {
      this.leaving.add(group);
      this.animate(duration, (t) => {
        if (t < 1) return;
        this.scene.remove(group);
        this.leaving.delete(group);
      });
    }
    // Whatever was dragged somewhere it didn't end up goes back.
    for (const [key, { group }] of this.shown) {
      if (group === this.held?.group || group.userData.sliding) continue;
      if (group.position.x !== xOf(key) || group.position.z !== zOf(key) || group.position.y) this.slide(group, key, duration, false);
    }
    if (this.held && ![...this.shown.values()].some((s) => s.group === this.held!.group)) this.held = null;
  }

  /** A checkmated king falls over and stays down; once it is no longer mated it gets up. */
  private topple({ mated, duration }: SceneState, instantly: boolean): void {
    const king = (mated && this.shown.get(mated)) || null;
    if (this.fallen === (king?.group ?? null)) return;
    const { height, body } = pieceShape('king', this.skin);
    if (!body.boundingBox) body.computeBoundingBox();
    const radius = body.boundingBox!.max.x;
    const put = (group: Group, amount: number, side: number) => {
      const { x, y, angle } = pose(amount, height, radius);
      const figure = group.children[0];
      figure.position.set(x * side, y, 0);
      figure.rotation.z = -angle * side;
      Object.assign(group.userData, { lean: amount, side });
    };
    const start = (group: Group) => (group.userData.falls = (group.userData.falls ?? 0) + 1);

    if (this.fallen) {
      const group = this.fallen;
      const id = start(group);
      const { lean: from, side } = group.userData;
      this.animate(instantly ? 0 : duration, (t) => group.userData.falls === id && put(group, from * (1 - t), side));
    }
    this.fallen = king?.group ?? null;
    if (!king || !mated) return;

    const { group } = king;
    const id = start(group);
    // Towards the emptier side, as the player sees it.
    const right = this.turned ? -1 : 1;
    const free = (step: number) => {
      const file = mated.charCodeAt(0) + step * right;
      return file >= 97 && file <= 104 && !this.shown.has(String.fromCharCode(file) + mated[1]);
    };
    const side = free(1) || !free(-1) ? 1 : -1;
    const still = instantly || !duration || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) return put(group, 1, side);
    put(group, 0, side);
    // The mating move lands first.
    const total = duration + TOPPLE_MS;
    let landed = false;
    this.animate(
      total,
      (whole) => {
        if (group.userData.falls !== id) return;
        const t = (whole * total - duration) / TOPPLE_MS;
        put(group, lean(t), side);
        if (t < LANDS || landed) return;
        landed = true;
        this.thud(mated);
      },
      true,
    );
  }

  /** The shockwave and sparks of a king hitting the board. */
  private thud(square: string): void {
    const atomic = this.skin === 'atomic';
    const group = new Group();
    group.position.set(xOf(square), 0.03, zOf(square));
    const glow = (color: string) => new MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    const [one, two] = this.glass?.sparks ?? (atomic ? ['#8dff3a', '#ffd35c'] : ['#ff8a5c', '#ffd35c']);
    const waves = [0, 0.18].map((late) => ({ late, mesh: new Mesh(new RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), glow(this.glass ? one : atomic ? '#e8ff5a' : '#ff5a4a')) }));
    const sparks = Array.from({ length: 16 }, (_, i) => {
      const a = i * 2.4;
      const reach = 0.7 + (i % 4) * 0.22;
      const mesh = new Mesh(new IcosahedronGeometry(0.035 + (i % 3) * 0.015), glow(i % 2 ? two : one));
      return { mesh, x: Math.cos(a) * reach, y: 1.6 + (i % 5) * 0.25, z: Math.sin(a) * reach };
    });
    group.add(...waves.map((w) => w.mesh), ...sparks.map((s) => s.mesh));
    this.effects.add(group);
    this.animate(
      800,
      (t) => {
        for (const { late, mesh } of waves) {
          const own = Math.max(0, (t - late) / (1 - late));
          mesh.scale.setScalar(0.3 + 1.9 * (1 - (1 - own) ** 3));
          mesh.material.opacity = own ? 0.8 * (1 - own) : 0;
        }
        for (const { mesh, x, y, z } of sparks) {
          mesh.position.set(x * t * 1.3, Math.max(0, y * t - 2.2 * t * t), z * t * 1.3);
          mesh.material.opacity = 1 - t * t;
        }
        if (t === 1) this.drop3d(group);
      },
      true,
    );
  }

  private slide(group: Group, key: string, duration: number, hop: boolean): void {
    const from = group.position.clone();
    const [x, z] = [xOf(key), zOf(key)];
    const id = (group.userData.sliding = (group.userData.slides = (group.userData.slides ?? 0) + 1));
    // A piece let go in the air just comes down.
    const arc = hop && from.y === 0 ? 0.9 : 0;
    this.animate(duration, (t) => {
      if (group.userData.sliding !== id) return;
      group.position.set(mix(from.x, x, t), from.y * (1 - t) + arc * Math.sin(Math.PI * t), mix(from.z, z, t));
      if (t === 1) {
        group.position.set(x, 0, z);
        group.userData.sliding = 0;
      }
    });
  }

  // ---------- the board and what lies on it ----------

  private paint({ light, dark }: SceneState): void {
    const canvas = document.createElement('canvas');
    const size = this.glass ? 256 : 128;
    canvas.width = canvas.height = size * 8;
    const c = canvas.getContext('2d')!;
    const random = randomOf(7);
    for (let i = 0; i < 64; i++) {
      if (this.glass) {
        c.save();
        c.translate((i % 8) * size, (i >> 3) * size);
        c.beginPath();
        c.rect(0, 0, size, size);
        c.clip();
        this.glass.square(c, size, ((i % 8) + (i >> 3)) % 2 === 1, random);
        c.restore();
        continue;
      }
      c.fillStyle = ((i % 8) + (i >> 3)) % 2 ? dark : light;
      c.fillRect((i % 8) * size, (i >> 3) * size, size, size);
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    this.boardMat.map?.dispose();
    this.boardMat.map = map;
    this.boardMat.needsUpdate = true;
    this.frameMat.color = new Color(dark).multiplyScalar(0.32);
  }

  private letter({ coordinates, orientation }: SceneState): void {
    this.clear(this.labels);
    if (!coordinates) return;
    const flip = orientation === 'black';
    const put = (text: string, x: number, z: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const c = canvas.getContext('2d')!;
      c.font = '800 46px Manrope Variable, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = this.glass?.letters.color ?? '#e9e4da';
      c.fillText(text, 32, 34);
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.minFilter = LinearMipmapLinearFilter;
      map.magFilter = LinearFilter;
      const label = new Mesh(new PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
      label.position.set(flip ? -x : x, this.glass?.letters.at ?? TOP, flip ? -z : z);
      if (flip) label.rotation.y = Math.PI;
      this.labels.add(label);
    };
    for (let i = 0; i < 8; i++) {
      put('abcdefgh'[flip ? 7 - i : i], i - 3.5, 4.18);
      put(String(flip ? i + 1 : 8 - i), -4.18, i - 3.5);
    }
  }

  private mark(state: SceneState): void {
    this.clear(this.marks);
    const flat = (color: string, opacity: number) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    let y = TOP;
    const lay = (mesh: Mesh, square: string) => {
      mesh.position.set(xOf(square), (y += 0.0004), zOf(square));
      mesh.renderOrder = this.marks.children.length + 1;
      this.marks.add(mesh);
    };
    for (const m of state.marks) lay(new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flat(m.color, m.opacity)), m.square);
    // Dark dots get lost on the dark, busy squares of the glass skins.
    const halo = !!this.glass;
    const night = this.glass?.night;
    for (const s of state.dests) {
      const shape = () => (state.pieces.has(s) ? ringShape() : dotShape());
      if (halo) lay(new Mesh(shape().scale(1.12, 0.5, 1.12), flat(night ? '#05070f' : '#ffffff', 0.6)), s);
      lay(new Mesh(shape(), flat(night ? '#cfe2ff' : state.destColor, halo ? 0.75 : 0.55)), s);
    }
    for (const s of state.rings) lay(new Mesh(ringShape(), flat('#e8541a', 0.9)), s);
    for (const a of state.arrows) {
      const [x, z] = [xOf(a.to) - xOf(a.from), zOf(a.to) - zOf(a.from)];
      // A green arrow on the green board needs a light edge.
      const length = Math.hypot(x, z);
      const layers = this.skin !== 'classic' ? [new Mesh(arrowShape(length, 0.05), flat('#ffffff', 1)), new Mesh(arrowShape(length), flat(a.color, 1))] : [new Mesh(arrowShape(length), flat(a.color, 0.88))];
      for (const mesh of layers) {
        mesh.rotation.y = Math.atan2(-z, x);
        lay(mesh, a.from);
        mesh.position.y = 0.05;
      }
    }
  }

  private spread(squares: string[]): void {
    const puff = new Object3D();
    let n = 0;
    for (const s of squares) {
      for (let i = 0; i < 5; i++) {
        const seed = Math.sin(xOf(s) * 12.9 + zOf(s) * 78.2 + i * 37.7) * 43758.5;
        const r = seed - Math.floor(seed);
        // Four in the corners and one on top.
        const middle = i === 4;
        puff.position.set(xOf(s) + (middle ? 0 : i % 2 ? 0.24 : -0.24), middle ? 0.16 : 0.04 + r * 0.06, zOf(s) + (middle ? 0 : i > 1 ? 0.24 : -0.24));
        puff.scale.set(0.72 + r * 0.1, 0.42 + r * 0.25, 0.72 + (1 - r) * 0.1);
        puff.updateMatrix();
        this.fog.setMatrixAt(n++, puff.matrix);
      }
    }
    this.fog.count = n;
    this.fog.instanceMatrix.needsUpdate = true;
  }

  private clear(group: Object3D): void {
    for (const child of [...group.children]) this.drop3d(child);
  }

  private drop3d(object: Object3D): void {
    object.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      const m = o.material as MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
    });
    object.removeFromParent();
  }

  // ---------- camera ----------

  private turn(state: SceneState): void {
    const by = state.orientation === 'white' ? 0 : Math.PI;
    const from = this.view.angle;
    const to = from + shortest(by - from);
    this.turned = by;
    this.look(false);
    const { tilt } = this.view;
    this.animate(state.duration ? 550 : 0, (t) => {
      // Figures turn too: they always face the player at the bottom.
      this.view = { angle: mix(from, to, t), tilt: mix(tilt, HOME.tilt, t) };
      this.lights.rotation.y = this.view.angle;
      for (const { group } of this.shown.values()) group.rotation.y = mix(by - Math.PI, by, t);
    });
  }

  private look(away: boolean): void {
    if (away !== this.away) this.on.looked((this.away = away));
  }

  private fit(aspect: number): Fit {
    return this.glass ? fit(aspect, this.glass.reach, this.glass.depth) : fit(aspect);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.box;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    const { camera } = this;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    this.fitted = this.fit(camera.aspect);
    // Slide the picture up or down without tilting the board.
    camera.projectionMatrix.elements[9] -= this.fitted.shift;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.wake();
  }

  // ---------- drawing, only when something changes ----------

  private animate(ms: number, step: (t: number) => void, steady = false): void {
    if (ms <= 0) return step(1);
    const start = performance.now();
    this.motions.push({ start, until: start + ms, step, steady });
    step(0);
    this.wake();
  }

  private wake = (): void => {
    if (!this.frame && !this.dead) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (): void => {
    this.frame = 0;
    const now = performance.now();
    const running = this.motions;
    this.motions = [];
    for (const m of running) {
      const t = Math.min(1, (now - m.start) / (m.until - m.start));
      m.step(t < 1 && !m.steady ? ease(t) : t);
      if (t < 1) this.motions.push(m);
    }
    const [x, y, z] = eye(this.view, this.fitted.distance);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(...TARGET);
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.on.drawn();
    if (this.motions.length) this.wake();
  };

  // ---------- fingers and mice ----------

  private aim(e: PointerEvent): void {
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
  }

  /** The square of the board under the pointer, looking through any pieces. */
  private squareUnder(): string | null {
    const p = this.ray.ray.intersectPlane(this.ground, new Vector3());
    if (!p) return null;
    const [f, r] = [Math.floor(p.x + 4), Math.floor(4 - p.z)];
    return f < 0 || f > 7 || r < 0 || r > 7 ? null : 'abcdefgh'[f] + (r + 1);
  }

  private pieceUnder(): string | null {
    const hits = this.ray.intersectObjects([...this.shown.values()].map((s) => s.group), true);
    const group = hits[0]?.object.parent?.parent;
    return [...this.shown].find(([, s]) => s.group === group)?.[0] ?? null;
  }

  private down = (e: PointerEvent): void => {
    if (e.button !== 0 || this.held || this.orbit) return;
    this.aim(e);
    const behind = this.squareUnder();
    const square = this.pieceUnder() ?? behind;
    this.canvas.setPointerCapture(e.pointerId);
    if (this.on.press(square, behind) && square && this.shown.has(square)) {
      this.held = { square, group: this.shown.get(square)!.group, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    } else this.orbit = { pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };

  private move = (e: PointerEvent): void => {
    if (this.held?.pointer === e.pointerId) {
      const h = this.held;
      if (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 5) return;
      h.moved = true;
      this.aim(e);
      const p = this.ray.ray.intersectPlane(this.ground, new Vector3());
      if (!p) return;
      h.group.userData.sliding = 0;
      h.group.position.set(Math.max(-4.6, Math.min(4.6, p.x)), 0.18, Math.max(-4.6, Math.min(4.6, p.z)));
      this.wake();
    } else if (this.orbit?.pointer === e.pointerId) {
      const o = this.orbit;
      const [dx, dy] = [e.clientX - o.x, e.clientY - o.y];
      if (!o.moved && Math.hypot(dx, dy) < 6) return;
      Object.assign(o, { moved: true, x: e.clientX, y: e.clientY });
      this.view.angle -= dx * 0.008;
      this.view.tilt = Math.max(0.03, Math.min(1.3, this.view.tilt - dy * 0.006));
      this.look(true);
      this.wake();
    }
  };

  private up = (e: PointerEvent): void => {
    if (this.held?.pointer === e.pointerId) {
      const { square, moved } = this.held;
      this.held = null;
      if (moved) {
        this.aim(e);
        this.on.drop(square, this.squareUnder());
        // If that wasn't a move, it goes home.
        if (this.state) this.place(this.state, false);
      }
    }
    if (this.orbit?.pointer === e.pointerId) this.orbit = null;
  };

  private cancel = (): void => {
    this.orbit = null;
    this.held = null;
    if (this.state) this.place(this.state, false);
  };

  private noMenu = (e: Event): void => e.preventDefault();
}

const same = (a: Piece3D | undefined, b: Piece3D | undefined) => !!a && !!b && a.role === b.role && a.color === b.color;
const distance = (a: string, b: string) => Math.hypot(xOf(a) - xOf(b), zOf(a) - zOf(b));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
/** The same turn, the short way round. */
const shortest = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** An arrow along +x; `edge` makes it that much bigger all around. */
function arrowShape(length: number, edge = 0): ShapeGeometry {
  const tip = length - 0.12;
  const neck = tip - 0.38;
  const s = new Shape();
  s.moveTo(0.25 - edge, -0.08 - edge);
  s.lineTo(neck - edge, -0.08 - edge);
  s.lineTo(neck - edge, -0.23 - edge * 1.77);
  s.lineTo(tip + edge * 1.93, 0);
  s.lineTo(neck - edge, 0.23 + edge * 1.77);
  s.lineTo(neck - edge, 0.08 + edge);
  s.lineTo(0.25 - edge, 0.08 + edge);
  s.closePath();
  return new ShapeGeometry(s).rotateX(-Math.PI / 2);
}
