import type { ComponentType } from 'react';

import ApplicationLab from './application';
import BatteryLab from './battery';
import BrightnessLab from './brightness';
import CalendarLab from './calendar';
import CameraLab from './camera';
import ClipboardLab from './clipboard';
import ConstantsLab from './constants';
import ContactsLab from './contacts';
import DeviceLab from './device';
import FileSystemLab from './file-system';
import GlassLab from './glass';
import HapticsLab from './haptics';
import ImagePickerLab from './image-picker';
import KeepAwakeLab from './keep-awake';
import KeyboardLab from './keyboard';
import LocalAuthenticationLab from './local-authentication';
import LocalizationLab from './localization';
import LocationLab from './location';
import MailComposerLab from './mail-composer';
import MediaLibraryLab from './media-library';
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
import TrackingTransparencyLab from './tracking-transparency';
import WebViewLab from './webview';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [
  SystemLab,
  HapticsLab,
  LocalAuthenticationLab,
  CameraLab,
  ImagePickerLab,
  MediaLibraryLab,
  LocationLab,
  ContactsLab,
  CalendarLab,
  TrackingTransparencyLab,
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
  KeyboardLab,
  WebViewLab,
];
