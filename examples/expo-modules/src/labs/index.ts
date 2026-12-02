import type { ComponentType } from 'react';

import HapticsLab from './haptics';
import SystemLab from './system';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [SystemLab, HapticsLab];
