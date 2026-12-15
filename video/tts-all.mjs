// One mp3 + character alignment per sentence (cached). Key only read in memory, never printed.
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync(new URL('../server/.env.local', import.meta.url), 'utf8').split(/\r?\n/).filter(l => l.includes('=') && !l.startsWith('#')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')] }))
const KEY = process.env.ELEVENLABS_API_KEY || env.ELEVENLABS_API_KEY
const VOICE = 'XrExE9yKIg1WjnnlVkGX'
const SPEED = 1.0
const only = process.argv.slice(2)
const { scenes } = JSON.parse(fs.readFileSync(new URL('./script.json', import.meta.url), 'utf8'))
fs.mkdirSync(new URL('./audio/', import.meta.url), { recursive: true })
for (const sc of scenes) {
  if (only.length && !only.includes(sc.id)) continue
  for (let i = 0; i < sc.sentences.length; i++) {
    const text = sc.sentences[i]
    const mp3 = new URL(`./audio/${sc.id}_${i}.mp3`, import.meta.url), js = new URL(`./audio/${sc.id}_${i}.json`, import.meta.url)
    if (fs.existsSync(js) && JSON.parse(fs.readFileSync(js, 'utf8')).text === text) continue
    const body = { text, model_id: 'eleven_v4', voice_settings: { speed: SPEED },
      previous_text: sc.sentences.slice(0, i).join(' ') || undefined, next_text: sc.sentences.slice(i + 1).join(' ') || undefined }
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!r.ok) { console.error(sc.id, i, 'HTTP', r.status, (await r.text()).slice(0, 300)); process.exit(1) }
    const j = await r.json()
    fs.writeFileSync(mp3, Buffer.from(j.audio_base64, 'base64'))
    fs.writeFileSync(js, JSON.stringify({ text, alignment: j.alignment ?? j.normalized_alignment }))
  }
  console.log(sc.id, 'ok')
}
