/**
 * `VideoModule.js` has no web variant and calls these on the native module, which the web build doesn't define.
 * Phones support Picture in Picture; the cache is a size the app sets and reads back.
 */
let cacheSize = 1024 * 1024 * 1024

export default {
  VideoThumbnail: () => {},
  isPictureInPictureSupported: () => true,
  async clearVideoCacheAsync() {},
  async setVideoCacheSizeAsync(sizeBytes: number) {
    cacheSize = sizeBytes
  },
  getCurrentVideoCacheSize: () => 0,
  getVideoCacheSize: () => cacheSize,
}
