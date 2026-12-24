import { registerMutation } from '../engine';
import type { MutationDef } from '../types';
import { BILLIARD_MAX_BOUNCES, billiardMutation, createBilliardMutation } from './billiard';
import {
  CHARGED_PIN_TAG,
  chargePinnedPieces,
  detonateChargedPins,
  pinBombMutation,
} from './pinBomb';
import { pistonMutation } from './piston';
import { INHERITED_ROOK_VECTORS_TAG, vengeanceMutation } from './vengeance';
import { createXrayMutation, XRAY_PIERCE_COUNT, xrayMutation } from './xray';

export const CORE_MUTATIONS: readonly MutationDef[] = [
  billiardMutation,
  xrayMutation,
  pistonMutation,
  pinBombMutation,
  vengeanceMutation,
];

export function registerCoreMutations(): void {
  for (const mutation of CORE_MUTATIONS) {
    registerMutation(mutation);
  }
}

export {
  BILLIARD_MAX_BOUNCES,
  billiardMutation,
  CHARGED_PIN_TAG,
  chargePinnedPieces,
  createBilliardMutation,
  createXrayMutation,
  detonateChargedPins,
  INHERITED_ROOK_VECTORS_TAG,
  pinBombMutation,
  pistonMutation,
  vengeanceMutation,
  XRAY_PIERCE_COUNT,
  xrayMutation,
};
