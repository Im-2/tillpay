/**
 * Pulls a charge id out of anything a buyer might have: the NFC/QR URL
 * (https://<api>/pay/<id>), the app link (tillpay://pay/<id>) or a bare id.
 */
export function parseChargeId(input: string): string | null {
  const s = input.trim()
  const fromPath = /(?:^|\/)pay\/([A-Za-z0-9_-]{8,64})(?:[/?#].*)?$/.exec(s)
  if (fromPath) return fromPath[1]
  if (/^[A-Za-z0-9_-]{12,64}$/.test(s)) return s
  return null
}

export function parsePairingCode(input: string): string | null {
  const s = input.trim()
  const m = /(?:^|\/)pair\/([A-Za-z0-9_-]{16,64})(?:[/?#].*)?$/.exec(s)
  if (m) return m[1]
  if (/^[A-Za-z0-9_-]{20,64}$/.test(s)) return s
  return null
}
