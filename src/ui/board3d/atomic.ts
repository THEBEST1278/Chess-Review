/** What stands around the board in the Atomic skin: a hazard-striped frame on a dark table, with glowing barrels. */
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, DataTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, NearestFilter, PlaneGeometry, RedFormat, RepeatWrapping,
  SRGBColorSpace, TorusGeometry,
} from 'three';

export const ATOMIC_COLORS = { light: '#b9e487', dark: '#2c7d33' };

const YELLOW = '#ffc61a';
const INK = '#14170f';
const GLOW = '#9dff2e';
const EDGE = 4.35;
const TABLE = -0.45;

function drawn(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Flat bands of light instead of a smooth fade, for the drawn look. */
export function toonBands(): DataTexture {
  const map = new DataTexture(new Uint8Array([70, 165, 255]), 3, 1, RedFormat);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;
  return map;
}

/** One tile of diagonal warning tape. */
const tape = () =>
  drawn(128, 128, (c) => {
    c.fillStyle = YELLOW;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = INK;
    for (const x of [-128, 0, 128]) {
      c.beginPath();
      c.moveTo(x, 128);
      c.lineTo(x + 64, 128);
      c.lineTo(x + 192, 0);
      c.lineTo(x + 128, 0);
      c.fill();
    }
  });

/** The label around a barrel: three radiation signs between dark bands. */
const barrelLabel = () =>
  drawn(768, 256, (c) => {
    c.fillStyle = YELLOW;
    c.fillRect(0, 0, 768, 256);
    c.fillStyle = INK;
    c.fillRect(0, 0, 768, 26);
    c.fillRect(0, 230, 768, 26);
    for (const x of [128, 384, 640]) {
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
        c.beginPath();
        c.arc(x, 128, 78, a - Math.PI / 6, a + Math.PI / 6);
        c.arc(x, 128, 26, a + Math.PI / 6, a - Math.PI / 6, true);
        c.fill();
      }
      c.beginPath();
      c.arc(x, 128, 15, 0, Math.PI * 2);
      c.fill();
    }
  });

const haze = () =>
  drawn(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(157,255,46,0.95)');
    g.addColorStop(0.35, 'rgba(120,230,30,0.4)');
    g.addColorStop(1, 'rgba(90,200,20,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

export function surroundings(): Group {
  const all = new Group();
  const add = (mesh: Mesh, shadow = true) => {
    mesh.receiveShadow = shadow;
    all.add(mesh);
    return mesh;
  };

  add(new Mesh(new CylinderGeometry(6.7, 6.4, 0.5, 72).translate(0, TABLE - 0.25, 0), new MeshStandardMaterial({ color: '#2b322e', roughness: 0.8 })));
  add(new Mesh(new TorusGeometry(6.7, 0.05, 8, 96).rotateX(Math.PI / 2).translate(0, TABLE, 0), new MeshBasicMaterial({ color: GLOW })), false);

  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    const stripes = tape();
    stripes.wrapS = RepeatWrapping;
    stripes.repeat.set(17, 1);
    add(new Mesh(new PlaneGeometry(2 * EDGE, -TABLE).translate(0, TABLE / 2, EDGE + 0.004).rotateY(turn), new MeshStandardMaterial({ map: stripes, roughness: 0.6 })));
    add(new Mesh(new BoxGeometry(2 * EDGE + 0.02, 0.03, 0.07).translate(0, 0, EDGE - 0.025).rotateY(turn), new MeshStandardMaterial({ color: YELLOW, roughness: 0.5 })));

    const barrel = new Group();
    const part = (mesh: Mesh, casts = true) => {
      mesh.castShadow = casts;
      barrel.add(mesh);
    };
    part(new Mesh(new CylinderGeometry(0.44, 0.44, 0.8, 32, 1, true).translate(0, 0.4, 0), new MeshStandardMaterial({ map: barrelLabel(), roughness: 0.45 })));
    for (const y of [0.03, 0.8]) part(new Mesh(new TorusGeometry(0.44, 0.045, 10, 36).rotateX(Math.PI / 2).translate(0, y, 0), new MeshStandardMaterial({ color: INK, roughness: 0.5 })));
    part(new Mesh(new CircleGeometry(0.42, 32).rotateX(-Math.PI / 2).translate(0, 0.77, 0), new MeshBasicMaterial({ color: '#d6ff6b' })), false);
    // The glow, on the table and above the open top.
    for (const [size, y] of [[3, 0.012], [1.9, 0.9]]) {
      part(new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, y, 0), new MeshBasicMaterial({ map: haze(), transparent: true, depthWrite: false, blending: AdditiveBlending })), false);
    }
    barrel.position.set(Math.sin(turn) * 5.3, TABLE, Math.cos(turn) * 5.3);
    all.add(barrel);
  }
  return all;
}
