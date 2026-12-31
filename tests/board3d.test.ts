import { describe, expect, it } from 'vitest';
import { ROLES } from '../src/ui/Board';
import { sanitize } from '../src/ui/boardPrefs';
import { pieceShape } from '../src/ui/board3d/pieces';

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
  it('is off until somebody turns it on', () => {
    expect(sanitize(null).view3d).toBe(false);
    expect(sanitize({ view3d: true }).view3d).toBe(true);
  });
});
