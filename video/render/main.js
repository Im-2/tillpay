// Driver: window.setT(globalSeconds) renders one frame.
window.boot = async (tl, edit) => {
  TL = tl; EDIT = edit
  const stage = document.getElementById('stage')
  window.built = {}
  for (const sc of tl.scenes) {
    const def = SCENES[sc.id]
    const b = def.build()
    window.built[sc.id] = b; stage.appendChild(b.root)
  }
  await document.fonts.ready
}
window.setT = async (T) => {
  let cur = null
  for (const sc of TL.scenes) if (T >= sc.start && T < sc.start + sc.length) cur = sc
  if (!cur) cur = TL.scenes[TL.scenes.length - 1]
  const t = T - cur.start
  const FADE = 0.35
  for (const sc of TL.scenes) {
    const b = built[sc.id]
    const on = sc === cur
    // short cross-fade at scene boundaries
    let o = on ? Math.min(1, t / FADE, (cur.length - t) / FADE + (cur === TL.scenes[TL.scenes.length - 1] ? 1 : 0)) : 0
    if (sc.id === 's1' && on) o = Math.min(1, (cur.length - t) / FADE)
    b.root.style.opacity = clamp(on ? Math.max(o, 0) : 0)
    b.root.style.display = on ? 'block' : 'none'
  }
  const b = built[cur.id]
  const S = cur.sentences.map((s) => s.start)
  await SCENES[cur.id].update(t, b.refs, S)
  // gentle push-in on the whole scene
  const k = clamp(t / cur.length)
  b.root.style.transform = `scale(${1 + 0.018 * ease(k)})`
  b.root.style.transformOrigin = '50% 45%'
  // caption
  const cap = TL.captions.find((c) => T >= c.start && T < c.end + 0.05)
  const el = document.querySelector('#caption span')
  el.style.display = cap ? 'inline-block' : 'none'
  if (cap) el.textContent = cap.text
}
