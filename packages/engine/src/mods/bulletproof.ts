import type { RoleComponent } from '../components/types.js';
import type { ModId, ModDefinition } from '../core/types.js';

export const bulletproofComponent: RoleComponent = () => ({
  bulletproof: true,
});

export const bulletproofMod: ModDefinition = {
  id: 'bulletproof' as ModId,
  name: 'Bulletproof',
  description: 'You are immune to bullet kills at night (Mafia, Vigilante, PGO).',
  component: bulletproofComponent,
};
