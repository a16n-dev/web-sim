import type { ComponentType } from 'react';

import HapticsLab from './haptics';
import NavigationBarLab from './navigation-bar';
import NotificationsLab from './notifications';
import ScreenOrientationLab from './screen-orientation';
import SystemLab from './system';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [SystemLab, HapticsLab, NotificationsLab, ScreenOrientationLab, NavigationBarLab];
