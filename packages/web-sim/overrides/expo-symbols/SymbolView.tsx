import type { CSSProperties, ReactNode } from 'react'
import { type ColorValue, View, type ViewProps } from 'react-native'
import { useSimState } from 'web-sim/runtime'
// Compiled in the package's `build` folder, where this resolves to the codepoints the package ships.
// @ts-ignore
import codepoints from './android/symbols.json'

type SymbolWeight = 'unspecified' | 'ultraLight' | 'thin' | 'light' | 'regular' | 'medium' | 'semibold' | 'bold' | 'heavy' | 'black'
type SymbolType = 'monochrome' | 'hierarchical' | 'palette' | 'multicolor'
type AnimationSpec = { effect?: { type: 'bounce' | 'pulse' | 'scale' }; repeating?: boolean; repeatCount?: number; speed?: number }

type SymbolViewProps = {
  name: string | { ios?: string; android?: string; web?: string }
  fallback?: ReactNode
  type?: SymbolType
  scale?: 'default' | 'unspecified' | 'small' | 'medium' | 'large'
  weight?: SymbolWeight | { ios: SymbolWeight; android: unknown }
  colors?: ColorValue | ColorValue[]
  size?: number
  tintColor?: ColorValue
  resizeMode?: string
  animationSpec?: AnimationSpec
} & ViewProps

const FONT_FAMILY = 'Material Symbols Rounded'
const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block'

/**
 * The SF Symbols apps use most, by their nearest Material Symbol. A name ending in `.fill` uses the same symbol,
 * filled. SF Symbols themselves are licensed only for Apple platforms, so none are drawn here.
 */
const SF_TO_MATERIAL: Record<string, string> = {
  house: 'home', gear: 'settings', gearshape: 'settings', 'gearshape.2': 'settings', heart: 'favorite',
  magnifyingglass: 'search', plus: 'add', 'plus.circle': 'add_circle', 'plus.square': 'add_box', minus: 'remove',
  'minus.circle': 'do_not_disturb_on', xmark: 'close', 'xmark.circle': 'cancel', checkmark: 'check',
  'checkmark.circle': 'check_circle', 'checkmark.seal': 'verified', star: 'star', person: 'person',
  'person.circle': 'account_circle', 'person.crop.circle': 'account_circle', 'person.2': 'group',
  'person.3': 'groups', 'person.badge.plus': 'person_add', bell: 'notifications', 'bell.slash': 'notifications_off',
  trash: 'delete', 'square.and.arrow.up': 'ios_share', 'square.and.arrow.down': 'download', paperplane: 'send',
  envelope: 'mail', phone: 'call', message: 'chat_bubble', 'bubble.left': 'chat_bubble',
  'bubble.left.and.bubble.right': 'forum', camera: 'photo_camera', photo: 'image', 'photo.on.rectangle': 'photo_library',
  calendar: 'calendar_today', clock: 'schedule', alarm: 'alarm', location: 'near_me', map: 'map',
  mappin: 'location_on', 'mappin.and.ellipse': 'location_on', bookmark: 'bookmark', cart: 'shopping_cart',
  bag: 'shopping_bag', creditcard: 'credit_card', lock: 'lock', 'lock.open': 'lock_open', key: 'key', eye: 'visibility',
  'eye.slash': 'visibility_off', 'info.circle': 'info', 'exclamationmark.triangle': 'warning',
  'exclamationmark.circle': 'error', 'questionmark.circle': 'help', 'chevron.right': 'chevron_right',
  'chevron.left': 'chevron_left', 'chevron.up': 'expand_less', 'chevron.down': 'expand_more',
  'arrow.right': 'arrow_forward', 'arrow.left': 'arrow_back', 'arrow.up': 'arrow_upward', 'arrow.down': 'arrow_downward',
  'arrow.up.right': 'north_east', 'arrow.up.right.square': 'open_in_new', 'arrow.clockwise': 'refresh',
  'arrow.counterclockwise': 'replay', 'arrow.triangle.2.circlepath': 'sync', 'arrow.uturn.backward': 'undo',
  'arrow.uturn.forward': 'redo', ellipsis: 'more_horiz', 'ellipsis.circle': 'more_horiz', 'line.3.horizontal': 'menu',
  'line.3.horizontal.decrease': 'filter_list', 'slider.horizontal.3': 'tune', 'list.bullet': 'format_list_bulleted',
  'square.grid.2x2': 'grid_view', pencil: 'edit', 'square.and.pencil': 'edit_square', doc: 'description',
  'doc.text': 'description', 'doc.on.doc': 'content_copy', 'square.on.square': 'content_copy', folder: 'folder',
  link: 'link', paperclip: 'attach_file', mic: 'mic', 'mic.slash': 'mic_off', 'speaker.wave.2': 'volume_up',
  'speaker.slash': 'volume_off', play: 'play_arrow', pause: 'pause', stop: 'stop', forward: 'fast_forward',
  backward: 'fast_rewind', 'music.note': 'music_note', video: 'videocam', wifi: 'wifi', 'battery.100': 'battery_full',
  bolt: 'bolt', 'sun.max': 'light_mode', moon: 'dark_mode', cloud: 'cloud', flame: 'local_fire_department', leaf: 'eco',
  globe: 'language', 'hand.thumbsup': 'thumb_up', 'hand.thumbsdown': 'thumb_down', gift: 'redeem', tag: 'sell',
  flag: 'flag', 'chart.bar': 'bar_chart', 'chart.pie': 'pie_chart', 'cup.and.saucer': 'local_cafe',
  'fork.knife': 'restaurant', car: 'directions_car', airplane: 'flight', tray: 'inbox', archivebox: 'archive',
  printer: 'print', qrcode: 'qr_code', faceid: 'face', touchid: 'fingerprint', sparkles: 'auto_awesome',
  'wand.and.stars': 'auto_fix_high', 'square.and.arrow.up.on.square': 'ios_share', 'house.circle': 'home',
  'rectangle.portrait.and.arrow.right': 'logout', 'person.crop.circle.badge.plus': 'person_add',
  'cart.badge.plus': 'add_shopping_cart', 'heart.text.square': 'favorite', 'safari': 'explore', 'compass.drawing': 'explore',
  'chevron.left.forwardslash.chevron.right': 'code', 'hammer': 'build', 'wrench': 'build', 'cube': 'deployed_code',
  'shippingbox': 'package_2', 'timer': 'timer', 'stopwatch': 'timer', 'hourglass': 'hourglass_empty',
  'hand.tap': 'touch_app', iphone: 'smartphone', ipad: 'tablet_mac', 'battery.0': 'battery_0_bar',
  'battery.25': 'battery_2_bar', 'battery.50': 'battery_4_bar', 'battery.75': 'battery_6_bar',
  'battery.100.bolt': 'battery_charging_full', 'wifi.slash': 'wifi_off', 'antenna.radiowaves.left.and.right': 'cell_tower',
  'lock.rotation': 'screen_lock_rotation', 'bell.badge': 'notifications_unread', 'airplane.departure': 'flight_takeoff',
  'airplane.arrival': 'flight_land', 'bed.double': 'bed', 'barcode.viewfinder': 'barcode_scanner', barcode: 'barcode',
  'qrcode.viewfinder': 'qr_code_scanner', 'flashlight.on': 'flashlight_on', 'flashlight.off': 'flashlight_off',
  scope: 'my_location', 'location.north': 'navigation', book: 'menu_book', ticket: 'confirmation_number',
  suitcase: 'luggage', 'suitcase.rolling': 'luggage', building: 'apartment', 'building.2': 'domain', dollarsign: 'attach_money',
  'dollarsign.circle': 'monetization_on',
}

const WEIGHTS: Record<SymbolWeight, number> = {
  unspecified: 400, ultraLight: 100, thin: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 700, black: 700,
}

const SCALES = { default: 1, unspecified: 1, small: 0.84, medium: 1, large: 1.2 }

const symbols = codepoints as Record<string, number>

/** The Material Symbol to draw, and whether it is filled. */
function resolve(name: SymbolViewProps['name'], android: boolean): { symbol: string; fill: boolean } | null {
  if (typeof name === 'object') {
    // An iPhone draws the SF Symbol, so on iOS its nearest Material Symbol comes first.
    const sf = !android && name.ios !== undefined ? resolve(name.ios, android) : null
    if (sf !== null) {
      return sf
    }
    const material = android ? (name.android ?? name.web) : (name.web ?? name.android)
    if (material !== undefined && material in symbols) {
      return { symbol: material, fill: false }
    }
    return name.ios === undefined ? null : resolve(name.ios, android)
  }
  const fill = /\.fill(?=$|\.)/.test(name)
  let base = name.replace(/\.fill(?=$|\.)/g, '')
  // `heart.circle` is drawn as `heart` when it has no entry of its own.
  while (base !== '') {
    const material = SF_TO_MATERIAL[base] ?? (base in symbols ? base : undefined)
    if (material !== undefined) {
      return { symbol: material, fill }
    }
    base = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : ''
  }
  return null
}

function ensureFont(): void {
  if (document.getElementById('web-sim-material-symbols') !== null) {
    return
  }
  const link = document.createElement('link')
  link.id = 'web-sim-material-symbols'
  link.rel = 'stylesheet'
  link.href = FONT_CSS
  document.head.appendChild(link)
  const keyframes = document.createElement('style')
  keyframes.textContent = `
@keyframes web-sim-symbol-bounce { 0%, 100% { transform: translateY(0) } 35% { transform: translateY(-18%) } 65% { transform: translateY(4%) } }
@keyframes web-sim-symbol-pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.35 } }
@keyframes web-sim-symbol-scale { 0%, 100% { transform: scale(1) } 50% { transform: scale(1.22) } }`
  document.head.appendChild(keyframes)
}

function animation(spec: AnimationSpec | undefined): string | undefined {
  const effect = spec?.effect?.type
  if (effect === undefined) {
    return undefined
  }
  const count = spec?.repeating ? 'infinite' : String(spec?.repeatCount ?? 1)
  return `web-sim-symbol-${effect} ${0.9 / (spec?.speed ?? 1)}s ease-in-out ${count}`
}

function color(value: ColorValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function SymbolView({
  name,
  fallback,
  type = 'monochrome',
  scale = 'default',
  weight,
  colors,
  size = 24,
  tintColor,
  resizeMode: _resizeMode,
  animationSpec,
  style,
  ...viewProps
}: SymbolViewProps) {
  const { device, appAppearance: appearance } = useSimState()
  const android = device.platform === 'android'
  const resolved = resolve(name, android)
  if (resolved === null) {
    return <>{fallback}</>
  }
  ensureFont()
  const palette = (Array.isArray(colors) ? colors : colors === undefined ? [] : [colors]).map(color)
  const defaultColor = android ? (appearance === 'dark' ? '#AAC7FF' : '#415F91') : appearance === 'dark' ? '#0A84FF' : '#007AFF'
  const primary = color(tintColor) ?? palette[0] ?? defaultColor
  const wght = WEIGHTS[(typeof weight === 'object' ? weight.ios : weight) ?? 'regular'] ?? 400
  const fontSize = size * SCALES[scale]
  const glyph = String.fromCodePoint(symbols[resolved.symbol])
  const layer = (fill: boolean, layerColor: string, opacity = 1): CSSProperties => ({
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: `'${FONT_FAMILY}'`,
    fontSize,
    lineHeight: 1,
    fontWeight: 'normal',
    fontStyle: 'normal',
    color: layerColor,
    opacity,
    fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' ${wght}, 'GRAD' 0, 'opsz' ${Math.min(48, Math.max(20, fontSize))}`,
    userSelect: 'none',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  })
  // Material Symbols have one layer. Hierarchical and palette symbols are drawn as the filled shape, faint or in the
  // second colour, under the outline.
  const layered = type === 'hierarchical' || (type === 'palette' && palette.length > 1)
  return (
    <View {...viewProps} style={[{ width: size, height: size }, style]}>
      <span aria-hidden style={{ position: 'absolute', inset: 0, animation: animation(animationSpec) }}>
        {layered && <span style={layer(true, type === 'palette' ? (palette[1] ?? primary) : primary, type === 'palette' ? 1 : 0.3)}>{glyph}</span>}
        <span style={layer(resolved.fill && !layered, primary)}>{glyph}</span>
      </span>
    </View>
  )
}
