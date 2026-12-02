import type { ComponentType } from 'react';

import HapticsLab from './haptics';
import NotificationsLab from './notifications';
import SystemLab from './system';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [SystemLab, HapticsLab, NotificationsLab];
