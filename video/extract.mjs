// Extracts frames for every footage segment in edit.json: frames/<clip>/<abs frame index>.jpg at constant 30 fps, 720x1600.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const edit = JSON.parse(fs.readFileSync('edit.json', 'utf8'))
const need = {}
for (const sc of Object.values(edit)) for (const s of sc.segments || []) {
  if (!s.clip || s.clip.startsWith('st_')) continue
  const n = (need[s.clip] ||= [1e9, 0]); n[0] = Math.min(n[0], s.from); n[1] = Math.max(n[1], s.to + 0.2)
}
for (const [clip, [a, b]] of Object.entries(need)) {
  const dir = `frames/${clip}`; fs.mkdirSync(dir, { recursive: true })
  const start = Math.floor(a * 30)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `raw/${clip}.mp4`, '-vf', `fps=30,select='between(n,${start},${Math.ceil(b * 30)})',scale=720:1600:flags=bicubic,setpts=N/30/TB`, '-fps_mode', 'passthrough', '-pix_fmt', 'yuvj420p', '-start_number', String(start + 1), '-q:v', '3', `${dir}/%05d.jpg`])
  console.log(clip, a, b, fs.readdirSync(dir).length)
}
