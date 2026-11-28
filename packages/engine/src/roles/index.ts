import type { RoleDefinition } from '../core/types.js';
import { assassinRole } from './assassin.js';
import { bodyguardRole } from './bodyguard.js';
import { bombRole } from './bomb.js';
import { busDriverRole } from './bus-driver.js';
import { copRole } from './cop.js';
import { detectiveRole } from './detective.js';
import { doctorRole } from './doctor.js';
import { godfatherRole } from './godfather.js';
import { gunsmithRole } from './gunsmith.js';
import { insaneCopRole } from './insane-cop.js';
import { naiveCopRole } from './naive-cop.js';
import { paranoidCopRole } from './paranoid-cop.js';
import { pgoRole } from './pgo.js';
import { poisonerRole } from './poisoner.js';
import { prostituteRole } from './prostitute.js';
import { roleblockerRole } from './roleblocker.js';
import { serialKillerRole } from './serial-killer.js';
import { trackerRole } from './tracker.js';
import { vanillaRole } from './vanilla.js';
import { vigilanteRole } from './vigilante.js';
import { watcherRole } from './watcher.js';

export {
  assassinRole,
  bodyguardRole,
  bombRole,
  busDriverRole,
  copRole,
  detectiveRole,
  doctorRole,
  godfatherRole,
  gunsmithRole,
  insaneCopRole,
  naiveCopRole,
  paranoidCopRole,
  pgoRole,
  poisonerRole,
  prostituteRole,
  roleblockerRole,
  serialKillerRole,
  trackerRole,
  vanillaRole,
  vigilanteRole,
  watcherRole,
};

export const defaultRoles: Readonly<Record<string, RoleDefinition>> = {
  vanilla: vanillaRole,
  godfather: godfatherRole,
  cop: copRole,
  'insane-cop': insaneCopRole,
  'naive-cop': naiveCopRole,
  'paranoid-cop': paranoidCopRole,
  detective: detectiveRole,
  gunsmith: gunsmithRole,
  doctor: doctorRole,
  bodyguard: bodyguardRole,
  'bus-driver': busDriverRole,
  roleblocker: roleblockerRole,
  prostitute: prostituteRole,
  tracker: trackerRole,
  watcher: watcherRole,
  vigilante: vigilanteRole,
  assassin: assassinRole,
  bomb: bombRole,
  pgo: pgoRole,
  poisoner: poisonerRole,
  'serial-killer': serialKillerRole,
};
