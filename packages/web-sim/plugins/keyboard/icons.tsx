import type { ReactNode } from 'react'

type IconProps = {
  width: number
  height: number
  viewBox: string
  children: ReactNode
}

function Icon({ width, height, viewBox, children }: IconProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

export function ShiftIcon({ state }: { state: 'off' | 'on' | 'locked' }) {
  if (state === 'locked') {
    return (
      <Icon width={20} height={17} viewBox="0 0 20 17">
        <path d="M10 0.9 L19.1 7.9 H14.4 V12 H5.6 V7.9 H0.9 Z" fill="currentColor" strokeWidth={1.6} />
        <rect x={5.6} y={14.4} width={8.8} height={2.2} rx={0.7} fill="currentColor" stroke="none" />
      </Icon>
    )
  }
  return (
    <Icon width={20} height={17} viewBox="0 0 20 17">
      <path
        d="M10 0.9 L19.1 8.6 H14.4 V16.1 H5.6 V8.6 H0.9 Z"
        fill={state === 'on' ? 'currentColor' : 'none'}
        strokeWidth={1.6}
      />
    </Icon>
  )
}

export function DeleteIcon() {
  return (
    <Icon width={20.3} height={17} viewBox="0 0 20.3 17">
      <path
        d="M7 0.85 H17.5 A2 2 0 0 1 19.5 2.85 V14.15 A2 2 0 0 1 17.5 16.15 H7 A1.8 1.8 0 0 1 5.7 15.6 L1 9.3 A1.4 1.4 0 0 1 1 7.7 L5.7 1.4 A1.8 1.8 0 0 1 7 0.85 Z"
        strokeWidth={1.6}
      />
      <path d="M9.6 5.6 L15.2 11.4 M15.2 5.6 L9.6 11.4" strokeWidth={1.6} />
    </Icon>
  )
}

export function ReturnIcon() {
  return (
    <Icon width={19.7} height={17} viewBox="0 0 19.7 17">
      <path d="M10.8 0.9 H16.8 A2 2 0 0 1 18.8 2.9 V6.8 A3 3 0 0 1 15.8 9.8 H1.3" strokeWidth={1.7} />
      <path d="M6.8 4.1 L1.1 9.8 L6.8 15.5" strokeWidth={1.7} />
    </Icon>
  )
}

export function SearchIcon() {
  return (
    <Icon width={21} height={21} viewBox="0 0 24 24">
      <circle cx={10} cy={10} r={7} strokeWidth={2.2} />
      <path d="M15.2 15.2 L21.5 21.5" strokeWidth={2.6} />
    </Icon>
  )
}

export function ArrowRightIcon() {
  return (
    <Icon width={21} height={21} viewBox="0 0 24 24">
      <path d="M3 12 H20 M13.5 5.5 L20 12 L13.5 18.5" strokeWidth={2.2} />
    </Icon>
  )
}

export function ArrowUpIcon() {
  return (
    <Icon width={21} height={21} viewBox="0 0 24 24">
      <path d="M12 21 V4 M5.5 10.5 L12 4 L18.5 10.5" strokeWidth={2.2} />
    </Icon>
  )
}

export function CheckmarkIcon() {
  return (
    <Icon width={21} height={21} viewBox="0 0 24 24">
      <path d="M4 12.5 L9.5 18 L20 6" strokeWidth={2.4} />
    </Icon>
  )
}

export function EmojiIcon() {
  return (
    <Icon width={26.7} height={26.7} viewBox="0 0 26.7 26.7">
      <circle className="icon-fillable" cx={13.35} cy={13.35} r={12.4} strokeWidth={1.9} />
      <g className="icon-cutout">
        <ellipse cx={9.4} cy={9.9} rx={1.75} ry={2.4} stroke="none" />
        <ellipse cx={17.3} cy={9.9} rx={1.75} ry={2.4} stroke="none" />
        <path d="M6.6 14.3 H20.1 A6.75 6.75 0 0 1 6.6 14.3 Z" strokeWidth={1.4} />
      </g>
      <path
        className="icon-teeth"
        d="M7.9 15.7 H18.8 A6.3 6.3 0 0 1 18.2 17.2 H8.5 A6.3 6.3 0 0 1 7.9 15.7 Z"
        stroke="none"
      />
    </Icon>
  )
}

export function MicIcon() {
  return (
    <Icon width={18.3} height={27.7} viewBox="0 0 18.3 27.7">
      <rect className="icon-fillable" x={4.45} y={0.9} width={9.4} height={17.4} rx={4.7} strokeWidth={1.8} />
      <path d="M0.9 12.6 A8.25 8.25 0 0 0 17.4 12.6" strokeWidth={1.8} />
      <path d="M9.15 20.9 V26.8 M4.9 26.8 H13.4" strokeWidth={1.8} />
    </Icon>
  )
}

/* Gboard's icons, after Material Symbols (rounded, 24dp grid). */

function Material({ size = 22, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      {children}
    </svg>
  )
}

export function MaterialShift({ state }: { state: 'off' | 'on' | 'locked' }) {
  const arrow = 'M12 3.6 3.4 12.6h4.9V19h7.4v-6.4h4.9Z'
  return (
    <Material>
      <path d={arrow} fill={state === 'off' ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" />
      {state === 'locked' && <rect x={8.3} y={20.6} width={7.4} height={1.9} rx={0.6} />}
    </Material>
  )
}

export function MaterialBackspace() {
  return (
    <Material>
      <path
        d="M8.2 5h11.3A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5H8.2a1.5 1.5 0 0 1-1.2-.6L2.7 12.6a1 1 0 0 1 0-1.2L7 5.6A1.5 1.5 0 0 1 8.2 5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <path d="m10.5 9 6 6m0-6-6 6" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
    </Material>
  )
}

export function MaterialReturn() {
  return (
    <Material>
      <path d="M19 6v5.5a2 2 0 0 1-2 2H6m4-4.5-4.5 4.5L10 18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Material>
  )
}

export function MaterialSearch() {
  return (
    <Material>
      <circle cx={10} cy={10} r={6} fill="none" stroke="currentColor" strokeWidth={2} />
      <path d="m14.5 14.5 5.5 5.5" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
    </Material>
  )
}

export function MaterialArrow() {
  return (
    <Material>
      <path d="M4 12h15m-6-6.5 6.5 6.5-6.5 6.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Material>
  )
}

export function MaterialNext() {
  return (
    <Material>
      <path d="M5 12h12m-5-5 5 5-5 5M20 6v12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Material>
  )
}

export function MaterialSend() {
  return (
    <Material>
      <path d="M4 19.5V14l7-2-7-2V4.5L21 12Z" />
    </Material>
  )
}

export function MaterialCheck() {
  return (
    <Material>
      <path d="m5 12.5 4.5 4.5L19.5 7" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Material>
  )
}

export function MaterialEmoji() {
  return (
    <Material>
      <circle cx={12} cy={12} r={8.6} fill="none" stroke="currentColor" strokeWidth={1.8} />
      <circle cx={9} cy={10} r={1.25} />
      <circle cx={15} cy={10} r={1.25} />
      <path d="M8.4 14a4.2 4.2 0 0 0 7.2 0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
    </Material>
  )
}

export function MaterialMic() {
  return (
    <Material>
      <rect x={9} y={3.5} width={6} height={11} rx={3} />
      <path d="M5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7v3" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
    </Material>
  )
}

export function MaterialApps() {
  return (
    <Material>
      {[5, 12, 19].flatMap((x) => [5, 12, 19].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={1.9} />))}
    </Material>
  )
}

export function MaterialSticker() {
  return (
    <Material>
      <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5V12l-8.5-8.5Z" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M12 3.5V9a3 3 0 0 0 3 3h5.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" />
    </Material>
  )
}

export function MaterialGif() {
  return (
    <Material>
      <rect x={2.8} y={5.5} width={18.4} height={13} rx={2.5} fill="none" stroke="currentColor" strokeWidth={1.8} />
      <text x={12} y={15.2} textAnchor="middle" fontSize={7.4} fontWeight={700} fontFamily="Roboto, system-ui, sans-serif">
        GIF
      </text>
    </Material>
  )
}

export function MaterialClipboard() {
  return (
    <Material>
      <rect x={5} y={5} width={14} height={16} rx={2} fill="none" stroke="currentColor" strokeWidth={1.8} />
      <rect x={8.5} y={3} width={7} height={4} rx={1.2} />
    </Material>
  )
}

export function MaterialSettings() {
  return (
    <Material>
      <path
        d="M12 2.8l2 2.1 2.9-.4.8 2.8 2.6 1.4-1 2.7 1 2.7-2.6 1.4-.8 2.8-2.9-.4-2 2.1-2-2.1-2.9.4-.8-2.8-2.6-1.4 1-2.7-1-2.7 2.6-1.4.8-2.8 2.9.4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <circle cx={12} cy={12} r={3} fill="none" stroke="currentColor" strokeWidth={1.7} />
    </Material>
  )
}
