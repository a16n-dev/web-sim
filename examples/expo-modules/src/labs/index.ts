import type { ComponentType } from 'react';

import ClipboardLab from './clipboard';
import HapticsLab from './haptics';
import KeepAwakeLab from './keep-awake';
import MailComposerLab from './mail-composer';
import NavigationBarLab from './navigation-bar';
import NotificationsLab from './notifications';
import ScreenOrientationLab from './screen-orientation';
import SharingLab from './sharing';
import SMSLab from './sms';
import StoreReviewLab from './store-review';
import SystemLab from './system';
import SystemUILab from './system-ui';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [SystemLab, HapticsLab, NotificationsLab, ScreenOrientationLab, NavigationBarLab, SystemUILab, StoreReviewLab, SharingLab, SMSLab, MailComposerLab, ClipboardLab, KeepAwakeLab];
