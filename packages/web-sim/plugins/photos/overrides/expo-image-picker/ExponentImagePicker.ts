import { CodedError } from 'expo'
import {
  type CapturedPhoto,
  cropToAspect,
  dataUrlInfo,
  getPermission,
  getState,
  type PermissionResponse,
  platform,
  plugin,
  requestPermission,
  showDialog,
} from 'web-sim/runtime'
import { type CameraState, feedsOf, INITIAL_CAMERA } from '../../../camera/state.ts'
import { type LibraryPhoto, libraryAlbums, libraryPhoto, libraryPhotos, photoDataUrl } from '../../appLibrary.ts'
import { photoThumbnail } from '../../library.ts'

type MediaType = 'images' | 'videos' | 'livePhotos'

type Options = {
  mediaTypes?: MediaType | MediaType[] | 'All' | 'Images' | 'Videos'
  allowsEditing?: boolean
  aspect?: [number, number]
  quality?: number
  base64?: boolean
  exif?: boolean
  allowsMultipleSelection?: boolean
  selectionLimit?: number
  orderedSelection?: boolean
  cameraType?: 'front' | 'back'
}

function mediaTypes(value: Options['mediaTypes']): MediaType[] {
  if (value === undefined || value === 'Images') {
    return ['images']
  }
  if (value === 'Videos') {
    return ['videos']
  }
  if (value === 'All') {
    return ['images', 'videos']
  }
  return Array.isArray(value) ? value : [value]
}

function libraryPermission(response: PermissionResponse) {
  return { ...response, accessPrivileges: response.granted ? 'all' : 'none' }
}

/**
 * The editing step crops: to a square on iOS, which ignores `aspect`; to `aspect` on Android.
 */
async function edited(photo: CapturedPhoto, options: Options): Promise<CapturedPhoto> {
  if (!options.allowsEditing || options.allowsMultipleSelection) {
    return photo
  }
  const aspect = platform() === 'ios' ? ([1, 1] as [number, number]) : options.aspect
  return aspect === undefined ? photo : cropToAspect(photo, aspect, options.quality ?? 1)
}

function asset(photo: CapturedPhoto, options: Options, source: { library?: LibraryPhoto; fileName: string }) {
  const { base64, size } = dataUrlInfo(photo.uri)
  const { device } = getState()
  return {
    uri: photo.uri,
    assetId: source.library?.id ?? null,
    width: photo.width,
    height: photo.height,
    type: 'image',
    fileName: source.fileName,
    fileSize: size,
    mimeType: 'image/jpeg',
    exif: options.exif
      ? {
          Make: device.platform === 'ios' ? 'Apple' : 'Google',
          Model: device.label,
          Orientation: 1,
          PixelXDimension: photo.width,
          PixelYDimension: photo.height,
          ...(source.library?.location && {
            GPSLatitude: Math.abs(source.library.location.latitude),
            GPSLatitudeRef: source.library.location.latitude >= 0 ? 'N' : 'S',
            GPSLongitude: Math.abs(source.library.location.longitude),
            GPSLongitudeRef: source.library.location.longitude >= 0 ? 'E' : 'W',
          }),
        }
      : null,
    base64: options.base64 ? base64 : null,
    duration: null,
    pairedVideoAsset: null,
  }
}

/**
 * The image picker on the simulated phone. The library opens the system photo picker over the photos panel's library,
 * which needs no permission, as on iOS 14+ and Android's photo picker. The camera opens the system camera on the
 * camera panel's feeds, which needs the camera permission first, as the module requires.
 */
export default {
  async launchImageLibraryAsync(options: Options = {}) {
    const multiple = options.allowsMultipleSelection ?? false
    const library = libraryPhotos()
    const result = await showDialog({
      kind: 'photo-picker',
      multiple,
      limit: multiple ? (options.selectionLimit ?? 0) : 1,
      ordered: options.orderedSelection,
      mediaTypes: mediaTypes(options.mediaTypes),
      photos: await Promise.all(library.map(async (photo) => ({ id: photo.id, filename: photo.filename, favorite: photo.favorite, thumbnail: await photoThumbnail(photo) }))),
      albums: libraryAlbums().map(({ id, title, assetIds }) => ({ id, title, assetIds })),
    })
    if (result.button !== 1 || !result.selected?.length) {
      return { canceled: true, assets: null }
    }
    const photos = result.selected.map((id) => libraryPhoto(id)).filter((photo) => photo !== null)
    const assets = await Promise.all(
      photos.map(async (library) => {
        const photo = await edited(await photoDataUrl(library, { quality: options.quality ?? 1 }), options)
        return asset(photo, options, { library, fileName: library.filename })
      }),
    )
    return { canceled: false, assets }
  },

  async launchCameraAsync(options: Options = {}) {
    if (getPermission('camera').status !== 'granted') {
      throw platform() === 'ios'
        ? new CodedError('ERR_MISSING_CAMERA_PERMISSIONS', 'Missing camera or camera roll permission')
        : new CodedError('ERR_USER_REJECTED_PERMISSIONS', 'User rejected permissions')
    }
    const camera = plugin<CameraState>('camera', INITIAL_CAMERA).get()
    const result = await showDialog({ kind: 'camera', facing: options.cameraType ?? 'back', feeds: feedsOf(camera) })
    if (result.button !== 1 || result.photo === undefined) {
      return { canceled: true, assets: null }
    }
    const photo = await edited(result.photo, options)
    const fileName = platform() === 'ios' ? null : `${crypto.randomUUID()}.jpeg`
    return { canceled: false, assets: [asset(photo, options, { fileName: fileName as string })] }
  },

  async getCameraPermissionsAsync() {
    return getPermission('camera')
  },
  async requestCameraPermissionsAsync() {
    return requestPermission('camera')
  },
  async getMediaLibraryPermissionsAsync(_writeOnly?: boolean) {
    return libraryPermission(getPermission('photos'))
  },
  async requestMediaLibraryPermissionsAsync(_writeOnly?: boolean) {
    return libraryPermission(await requestPermission('photos'))
  },
}
