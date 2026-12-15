/**
 * Phone-to-phone tap. The seller's phone emulates an NFC Forum Type 4 tag
 * (Host Card Emulation, AID D2760000850101) holding one URI record: the payment
 * link. The buyer's phone reads it in reader mode. Android only.
 */
import { NfcError, decodeUriRecord, isUriRecord, nfc } from 'react-native-nfc-kit'
import { hce, type NdefEmulationSession } from 'react-native-nfc-kit/hce'
import { createUriRecord, encodeMessage } from 'react-native-nfc-kit/ndef'

export type NfcState =
  | { kind: 'ready' }
  | { kind: 'unsupported' }
  | { kind: 'disabled' }

export async function nfcState(): Promise<NfcState> {
  try {
    if (!(await nfc.isSupported())) return { kind: 'unsupported' }
    if (!(await nfc.isEnabled())) return { kind: 'disabled' }
    return { kind: 'ready' }
  } catch {
    return { kind: 'unsupported' }
  }
}

export async function canEmulate(): Promise<boolean> {
  try {
    return await hce.isSupported()
  } catch {
    return false
  }
}

export const openNfcSettings = () => nfc.openSettings().catch(() => undefined)

/** Starts serving `url` as an NDEF tag. Call `stop()` when the charge is paid or cancelled. */
export async function startEmitting(url: string): Promise<NdefEmulationSession> {
  return hce.emulateNdef(encodeMessage([createUriRecord(url)]))
}

/**
 * Waits for one tap and returns the URI on it. Rejects with an NfcError
 * (`aborted` when the signal fires, `tagLost` / read errors on a bad tap).
 */
export async function readOneUri(signal: AbortSignal): Promise<string> {
  return nfc.withTag({ tech: ['ndef'], signal }, async (tag) => {
    if (!tag.is('ndef')) throw new Error('That tag has no payment link on it.')
    const records = await tag.readNdef()
    const uriRecord = records.find((r) => isUriRecord(r))
    if (!uriRecord) throw new Error('That tag has no payment link on it.')
    return decodeUriRecord(uriRecord).uri
  })
}

export function describeNfcError(e: unknown): string {
  if (e instanceof NfcError) {
    switch (e.code) {
      case 'nfcUnsupported':
        return 'This phone has no NFC. Scan the QR code instead.'
      case 'nfcDisabled':
        return 'NFC is switched off. Turn it on, or scan the QR code.'
      case 'tagLost':
        return 'The phones moved apart too soon. Hold them together a moment longer.'
      default:
        return `Could not read the other phone (${e.code}). Try again or scan the QR code.`
    }
  }
  return (e as Error)?.message ?? 'Could not read the other phone. Try again or scan the QR code.'
}
