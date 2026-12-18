import { InjectionToken } from '@angular/core';
import config from '../../../shared/config.json';

export type SharedConfig = {
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly minVertices: number;
  readonly maxVertices: number;
  readonly maxNameLength: number;
};

// The JSON import is type-checked at build time. Check numerical limits at startup.
export const sharedConfig: SharedConfig = Object.freeze(config);
for (const [key, value] of Object.entries(sharedConfig)) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid shared setting: ${key}`);
}
if (sharedConfig.minVertices < 3 || sharedConfig.minVertices > sharedConfig.maxVertices)
  throw new Error('Invalid vertex limits');

export const SHARED_CONFIG = new InjectionToken<SharedConfig>('SHARED_CONFIG');
