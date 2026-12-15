/** One theme for the whole app: colours, radii, spacing, shadows. */
export const T = {
  bg: '#F2F2F4',
  card: '#FFFFFF',
  ink: '#0B0B0F',
  /** Labels and secondary text. */
  sub: '#8A8A93',
  /** Slightly darker grey for small secondary text, so it stays readable on white. */
  subText: '#6B6B75',
  line: '#ECECF0',
  blue: '#2F6FEB',
  blueTint: '#E3ECFD',
  purple: '#8B5CF6',
  mint: '#DDF7E3',
  green: '#1F9D55',
  lilac: '#EFD9F7',
  lilacInk: '#8A3FA8',
  redTint: '#FDE3E3',
  red: '#D64545',
  amberTint: '#FFF1CC',
  amber: '#9A6A00',
  glass: 'rgba(96,96,104,0.62)',
  radius: { card: 24, md: 16, sm: 12, pill: 999 },
  space: { xs: 6, sm: 10, md: 16, lg: 20, xl: 28 },
  /** Soft card shadow: about 0 8 24 at 6% black. */
  shadow: {
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  /** Minimum touch target. */
  touch: 48,
} as const

export const TOKEN_COLORS: Record<string, string> = {
  SOL: '#8B5CF6',
  tUSDC: '#2775CA',
  tSKR: '#E8A317',
  tBONK: '#F97316',
  tJUP: '#16A34A',
  tJUNK: '#8A8A93',
}
