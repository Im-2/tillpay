// Reads script.json + per-sentence audio/alignment, computes scene lengths from audio, writes timeline.json, captions.srt and the mixed voice track.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const FFPROBE = 'ffprobe', FFMPEG = 'ffmpeg'
const { scenes } = JSON.parse(fs.readFileSync('script.json', 'utf8'))
const cfg = JSON.parse(fs.readFileSync('timing.json', 'utf8')) // per-scene {lead, tail, gap, min}
const dur = (f) => parseFloat(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString())

let t0 = 0
const out = { fps: 30, scenes: [], captions: [] }
const mixInputs = []
for (const sc of scenes) {
  const c = { lead: 0.6, tail: 0.9, gap: sc.gap, min: 0, ...(cfg[sc.id] || {}) }
  let t = c.lead
  const sents = []
  sc.sentences.forEach((text, i) => {
    const f = `audio/${sc.id}_${i}.mp3`
    const d = dur(f)
    const al = JSON.parse(fs.readFileSync(`audio/${sc.id}_${i}.json`, 'utf8')).alignment
    // word timings from character alignment
    const chars = al.characters, st = al.character_start_times_seconds, en = al.character_end_times_seconds
    const words = []; let cur = null
    chars.forEach((ch, k) => {
      if (/\s/.test(ch)) { if (cur) { words.push(cur); cur = null } return }
      if (!cur) cur = { w: '', s: st[k], e: en[k] }
      cur.w += ch; cur.e = en[k]
    })
    if (cur) words.push(cur)
    sents.push({ text, file: f, start: t, dur: d, words })
    mixInputs.push({ f, at: t0 + t })
    t += d + c.gap
  })
  t = t - c.gap + c.tail
  const length = Math.max(t, c.min)
  out.scenes.push({ id: sc.id, start: t0, length, sentences: sents })
  // captions: chunks of up to 7 words, broken at punctuation
  for (const s of sents) {
    let chunk = []
    const flush = (endsAt) => { if (!chunk.length) return; out.captions.push({ start: t0 + s.start + chunk[0].s, end: t0 + s.start + chunk[chunk.length - 1].e + 0.15, text: chunk.map((w) => w.w).join(' ') }); chunk = [] }
    for (const w of s.words) {
      chunk.push(w)
      if (/[.,;:!?]$/.test(w.w) && chunk.length >= 3 || chunk.length >= 7) flush()
    }
    flush()
  }
  t0 += length
}
out.total = t0
// srt
const ts = (x) => { const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), s = Math.floor(x % 60), ms = Math.round((x % 1) * 1000); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}` }
// make captions non-overlapping
for (let i = 0; i < out.captions.length - 1; i++) if (out.captions[i].end > out.captions[i + 1].start) out.captions[i].end = out.captions[i + 1].start
fs.writeFileSync('till-pay-demo.srt', out.captions.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join('\n'))
fs.writeFileSync('timeline.json', JSON.stringify(out, null, 1))
// voice mix: place each sentence at its absolute time (PCM sum in memory), then normalise to -16 LUFS
const SR = 44100
const total = Math.ceil(out.total * SR)
const mix = new Float32Array(total)
for (const m of mixInputs) {
  const pcm = execFileSync(FFMPEG, ['-v', 'error', '-i', m.f, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 28 })
  const f = new Float32Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 4))
  const off = Math.round(m.at * SR)
  for (let i = 0; i < f.length && off + i < total; i++) mix[off + i] += f[i]
}
fs.writeFileSync('audio/voice_raw.f32', Buffer.from(mix.buffer))
execFileSync(FFMPEG, ['-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', 'audio/voice_raw.f32', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', 'audio/voice.wav'], { stdio: ['ignore', 'ignore', 'inherit'] })
console.log('total', out.total.toFixed(1), out.scenes.map((s) => `${s.id}:${s.length.toFixed(1)}`).join(' '))
