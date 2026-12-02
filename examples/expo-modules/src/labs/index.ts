import type { ComponentType } from 'react';

import CalendarLab from './calendar';
import CameraLab from './camera';
import ContactsLab from './contacts';
import HapticsLab from './haptics';
import ImagePickerLab from './image-picker';
import LocalAuthenticationLab from './local-authentication';
import LocationLab from './location';
import MediaLibraryLab from './media-library';
import SystemLab from './system';
import TrackingTransparencyLab from './tracking-transparency';

/** Every module lab, in the order the Labs tab lists them. */
export const LABS: ComponentType[] = [SystemLab, HapticsLab, LocalAuthenticationLab, CameraLab, ImagePickerLab, MediaLibraryLab, LocationLab, ContactsLab, CalendarLab, TrackingTransparencyLab];
