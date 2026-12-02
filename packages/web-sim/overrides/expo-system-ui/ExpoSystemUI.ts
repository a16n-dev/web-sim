/**
 * The root view's background colour, which shows behind the app's views. The app's document is the device's screen,
 * so it is the document's background. Read back in hex, as the device reports it, or null until it is set.
 */
const SET = 'webSimSystemUiBackground'

function hex(color: string): string | null {
  const match = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(color)
  if (match === null) {
    return null
  }
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => Math.round(Number(part)).toString(16).padStart(2, '0'))
  const alpha = match[4] === undefined ? 1 : Number(match[4])
  return `#${r}${g}${b}${alpha < 1 ? Math.round(alpha * 255).toString(16).padStart(2, '0') : ''}`.toUpperCase()
}

export default {
  async getBackgroundColorAsync(): Promise<string | null> {
    if (document.documentElement.dataset[SET] === undefined) {
      return null
    }
    return hex(getComputedStyle(document.documentElement).backgroundColor)
  },
  async setBackgroundColorAsync(color: string | null) {
    const root = document.documentElement
    if (color === null) {
      root.style.removeProperty('background-color')
      delete root.dataset[SET]
      return
    }
    root.style.backgroundColor = color
    root.dataset[SET] = ''
  },
}
