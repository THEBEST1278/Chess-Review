/** What the Atomic skin adds to the board itself: its colors, its light, and a hazard-striped frame. */
import { BoxGeometry, CanvasTexture, DataTexture, Group, Mesh, MeshStandardMaterial, NearestFilter, PlaneGeometry, RedFormat, RepeatWrapping, SRGBColorSpace } from 'three';

export const ATOMIC_COLORS = { light: '#b9e487', dark: '#2c7d33' };

const YELLOW = '#ffc61a';
const INK = '#14170f';
const EDGE = 4.35;
const DEPTH = 0.45;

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

/** Warning tape along the sides of the board, and a yellow rim on top. */
export function tapedFrame(): Group {
  const all = new Group();
  const add = (mesh: Mesh) => {
    mesh.receiveShadow = true;
    all.add(mesh);
  };
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    const stripes = tape();
    stripes.wrapS = RepeatWrapping;
    stripes.repeat.set(17, 1);
    add(new Mesh(new PlaneGeometry(2 * EDGE, DEPTH).translate(0, -DEPTH / 2, EDGE + 0.004).rotateY(turn), new MeshStandardMaterial({ map: stripes, roughness: 0.6 })));
    add(new Mesh(new BoxGeometry(2 * EDGE + 0.02, 0.03, 0.07).translate(0, 0, EDGE - 0.025).rotateY(turn), new MeshStandardMaterial({ color: YELLOW, roughness: 0.5 })));
  }
  return all;
}
