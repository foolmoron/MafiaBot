import type { ModDefinition } from '../core/types';
import { bulletproofComponent, bulletproofMod } from './bulletproof';
import { innoComponent, innoMod } from './inno';
import { masonComponent, masonMod } from './mason';
import { millerComponent, millerMod } from './miller';
import { twoShotComponent, twoShotMod } from './two-shot';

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
