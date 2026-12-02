import { getPermission, requestPermission } from 'web-sim/runtime'
// @ts-expect-error The package's web manager, for what the simulator leaves as it is (scanning images by URL).
import original from 'web-sim:original'

type Camera = {
  takePicture(options: unknown): Promise<unknown>
  pausePreview(): Promise<void>
  resumePreview(): Promise<void>
  getAvailablePictureSizes(ratio?: string): Promise<string[]>
}

/**
 * The camera manager on the simulated phone: both cameras are there, and the permissions are the simulator's.
 */
export default {
  ...original,
  isModernBarcodeScannerAvailable: false,
  isDocumentScannerAvailable: false,
  toggleRecordingAsyncAvailable: false,
  async isAvailableAsync() {
    return true
  },
  async getAvailableCameraTypesAsync() {
    return ['front', 'back']
  },
  async takePicture(options: unknown, camera: Camera) {
    return camera.takePicture(options)
  },
  async pausePreview(camera: Camera) {
    return camera.pausePreview()
  },
  async resumePreview(camera: Camera) {
    return camera.resumePreview()
  },
  async getAvailablePictureSizes(ratio: string | undefined, camera: Camera) {
    return camera.getAvailablePictureSizes(ratio)
  },
  async getPermissionsAsync() {
    return getPermission('camera')
  },
  async requestPermissionsAsync() {
    return requestPermission('camera')
  },
  async getCameraPermissionsAsync() {
    return getPermission('camera')
  },
  async requestCameraPermissionsAsync() {
    return requestPermission('camera')
  },
  async getMicrophonePermissionsAsync() {
    return getPermission('microphone')
  },
  async requestMicrophonePermissionsAsync() {
    return requestPermission('microphone')
  },
}
