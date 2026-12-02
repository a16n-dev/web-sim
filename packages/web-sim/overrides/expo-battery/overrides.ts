import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-battery', [
  {
    versions: '>=58 <59',
    note: 'a battery that is part charged and unplugged, the same all session, draining slowly',
    files: { 'build/ExpoBattery.web.js': './ExpoBattery.ts' },
  },
])
