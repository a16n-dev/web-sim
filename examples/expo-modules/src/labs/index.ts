import type { ComponentType } from 'react';

import ApplicationLab from './application';
import BatteryLab from './battery';
import BrightnessLab from './brightness';
import ClipboardLab from './clipboard';
import ConstantsLab from './constants';
import DeviceLab from './device';
import FileSystemLab from './file-system';
import GlassLab from './glass';
import HapticsLab from './haptics';
import KeepAwakeLab from './keep-awake';
import LocalizationLab from './localization';
import MailComposerLab from './mail-composer';
import NavigationBarLab from './navigation-bar';
import NetworkLab from './network';
import NotificationsLab from './notifications';
import ScreenOrientationLab from './screen-orientation';
import SecureStoreLab from './secure-store';
import SensorsLab from './sensors';
import SharingLab from './sharing';
import SMSLab from './sms';
import StoreReviewLab from './store-review';
import SymbolsLab from './symbols';
import SystemLab from './system';
import SystemUILab from './system-ui';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [
  SystemLab,
  HapticsLab,
  DeviceLab,
  ConstantsLab,
  ApplicationLab,
  BatteryLab,
  NetworkLab,
  LocalizationLab,
  BrightnessLab,
  SensorsLab,
  SymbolsLab,
  GlassLab,
  SecureStoreLab,
  FileSystemLab,
  NotificationsLab,
  ScreenOrientationLab,
  NavigationBarLab,
  SystemUILab,
  StoreReviewLab,
  SharingLab,
  SMSLab,
  MailComposerLab,
  ClipboardLab,
  KeepAwakeLab,
];
