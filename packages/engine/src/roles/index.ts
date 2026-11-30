import type { RoleDefinition } from '../core/types';
import { assassinRole } from './assassin';
import { bodyguardRole } from './bodyguard';
import { bombRole } from './bomb';
import { busDriverRole } from './bus-driver';
import { copRole, insaneCopRole, naiveCopRole, paranoidCopRole } from './cop';
import { detectiveRole } from './detective';
import { doctorRole } from './doctor';
import { godfatherRole } from './godfather';
import { gunsmithRole } from './gunsmith';
import { pgoRole } from './pgo';
import { poisonerRole } from './poisoner';
import { prostituteRole } from './prostitute';
import { roleblockerRole } from './roleblocker';
import { serialKillerRole } from './serial-killer';
import { trackerRole } from './tracker';
import { vanillaRole } from './vanilla';
import { vigilanteRole } from './vigilante';
import { watcherRole } from './watcher';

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
