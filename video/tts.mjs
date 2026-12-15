// Generates one voiceover mp3 per scene. Key is read from server/.env.local into memory only.
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync(new URL('../server/.env.local', import.meta.url), 'utf8').split(/\r?\n/).filter(l => l.includes('=') && !l.startsWith('#')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')] }))
const KEY = process.env.ELEVENLABS_API_KEY || env.ELEVENLABS_API_KEY
const VOICE = 'XrExE9yKIg1WjnnlVkGX'
export async function tts(text, out, model = 'eleven_v4', extra = {}) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: model, ...extra }),
  })
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 400)}`)
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()))
}
if (process.argv[2] === 'test') {
  await tts('So we built Till Pay. The proof lives on the seller\'s own phone.', new URL('./audio/test.mp3', import.meta.url))
  console.log('ok', fs.statSync(new URL('./audio/test.mp3', import.meta.url)).size)
}
