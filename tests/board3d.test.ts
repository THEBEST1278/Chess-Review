import { describe, expect, it } from 'vitest';
import { ROLES } from '../src/ui/Board';
import { sanitize } from '../src/ui/boardPrefs';
import { GLASS } from '../src/ui/board3d/glass';
import { SKINS_3D } from '../src/ui/boardPrefs';
import { fit, FOV, HOME } from '../src/ui/board3d/view';
import { pieceShape } from '../src/ui/board3d/pieces';

describe('3D camera', () => {
  it.each([0.8, 1, 1.28, 2])('fits the whole board in a view of shape %s', (aspect) => {
    const { distance, shift } = fit(aspect);
    const lens = 1 / Math.tan((FOV * Math.PI) / 360);
    const seen = [[0, 4.35], [0, -4.35], [1.35, 3.6], [1.35, -3.6]].map(([y, z]) => {
      const depth = distance - y * Math.cos(HOME.tilt) - z * Math.sin(HOME.tilt);
      return [(lens * 4.35) / depth / aspect, (lens * (y * Math.sin(HOME.tilt) - z * Math.cos(HOME.tilt))) / depth + shift];
    });
    expect(Math.max(...seen.flat().map(Math.abs))).toBeLessThanOrEqual(1);
    // And it isn't left tiny either.
    expect(Math.max(...seen.flat().map(Math.abs))).toBeGreaterThan(0.9);
  });
});

describe('glass skins', () => {
  it('are all in the picker, and survive being saved', () => {
    for (const id of Object.keys(GLASS)) {
      expect(SKINS_3D.map((s) => s.id)).toContain(id);
      expect(sanitize({ skin3d: id }).skin3d).toBe(id);
    }
  });
  it.each(Object.values(GLASS))('stand far enough back for a wider board', ({ reach, depth }) => {
    expect(fit(1, reach, depth).distance).toBeGreaterThan(fit(1).distance);
  });
  it.each(Object.values(ROLES))('know how high every point of a %s is', (role) => {
    for (const skin of ['emerald', 'cosmos'] as const) {
      const { body, height, detail } = pieceShape(role, skin);
      const lift = [...body.attributes.lift.array];
      expect(lift).toHaveLength(body.attributes.position.count);
      expect(Math.max(...lift)).toBeCloseTo(1);
      expect(Math.min(...lift)).toBe(0);
      expect(height).toBeLessThan(1.5);
      detail?.computeBoundingBox();
      if (detail) expect(Math.max(detail.boundingBox!.max.x, -detail.boundingBox!.min.x)).toBeLessThan(0.55);
    }
  });
});

describe('3D pieces', () => {
  it.each(Object.values(ROLES))('has a %s that stands on its square', (role) => {
    const { body, height } = pieceShape(role);
    const { min, max } = body.boundingBox!;
    expect(min.y).toBeGreaterThan(-0.05);
    expect(height).toBeGreaterThan(0.4);
    expect(height).toBeLessThan(1.5);
    expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(0.55);
    expect([...body.attributes.position.array].every(Number.isFinite)).toBe(true);
  });
  it.each(Object.values(ROLES))('has an Atomic %s with a closed line around it', (role) => {
    const { body, outline, height } = pieceShape(role, 'atomic');
    const { min, max } = body.boundingBox!;
    expect(min.y).toBeGreaterThan(-0.05);
    expect(height).toBeLessThan(1.5);
    expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(0.55);
    expect([...outline!.attributes.position.array].every(Number.isFinite)).toBe(true);
    outline!.computeBoundingBox();
    expect(outline!.boundingBox!.max.y).toBeGreaterThan(height);
  });
  it('remembers the 3D skin, and only a real one', () => {
    expect(sanitize(null).skin3d).toBe('classic');
    expect(sanitize({ skin3d: 'atomic' }).skin3d).toBe('atomic');
    expect(sanitize({ skin3d: 'evil' }).skin3d).toBe('classic');
  });
  it('is off until somebody turns it on', () => {
    expect(sanitize(null).view3d).toBe(false);
    expect(sanitize({ view3d: true }).view3d).toBe(true);
  });
});
