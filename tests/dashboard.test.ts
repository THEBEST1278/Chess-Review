import { describe, expect, it } from 'vitest';
import { greeting } from '../src/ui/Dashboard';

describe('home screen', () => {
  it('greets by the time of day', () => {
    expect([2, 5, 11, 12, 17, 18, 23].map(greeting)).toEqual(['Still up?', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']);
  });
});
