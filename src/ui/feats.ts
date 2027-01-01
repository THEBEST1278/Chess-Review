import { readFeats } from '../lib/badges';
import { load, save } from '../lib/storage';

const FEATS_KEY = 'feats';
export const loadFeats = (): string[] => readFeats(load<unknown>(FEATS_KEY, null));
/** Remember that something was done once; badges look at it. */
export function addFeat(feat: string): void {
  const feats = loadFeats();
  if (!feats.includes(feat)) save(FEATS_KEY, [...feats, feat]);
}
