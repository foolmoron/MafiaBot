import type { ModDefinition } from '../core/types.js';
import { bulletproofComponent, bulletproofMod } from './bulletproof.js';
import { innoComponent, innoMod } from './inno.js';
import { masonComponent, masonMod } from './mason.js';
import { millerComponent, millerMod } from './miller.js';
import { twoShotComponent, twoShotMod } from './two-shot.js';

export {
  bulletproofComponent,
  bulletproofMod,
  innoComponent,
  innoMod,
  masonComponent,
  masonMod,
  millerComponent,
  millerMod,
  twoShotComponent,
  twoShotMod,
};

export const defaultMods: Readonly<Record<string, ModDefinition>> = {
  'two-shot': twoShotMod,
  bulletproof: bulletproofMod,
  inno: innoMod,
  miller: millerMod,
  mason: masonMod,
};
