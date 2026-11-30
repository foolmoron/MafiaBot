import type { RoleComponent } from '../components/types';
import type { ModId, ModDefinition } from '../core/types';

export const bulletproofComponent: RoleComponent = () => ({
  bulletproof: true,
});

export const bulletproofMod: ModDefinition = {
  id: 'bulletproof' as ModId,
  name: 'Bulletproof',
  description: 'You are immune to bullet kills at night (Mafia, Vigilante, PGO).',
  component: bulletproofComponent,
};
