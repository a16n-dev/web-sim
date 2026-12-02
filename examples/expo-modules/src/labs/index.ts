import type { ComponentType } from 'react';

import ApplicationLab from './application';
import BatteryLab from './battery';
import BrightnessLab from './brightness';
import ConstantsLab from './constants';
import DeviceLab from './device';
import FileSystemLab from './file-system';
import GlassLab from './glass';
import HapticsLab from './haptics';
import LocalizationLab from './localization';
import NetworkLab from './network';
import SecureStoreLab from './secure-store';
import SensorsLab from './sensors';
import SymbolsLab from './symbols';
import SystemLab from './system';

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
];
