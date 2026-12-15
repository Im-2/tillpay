// Core: time helpers, scene registry, phone footage component, caption.
const NS = 'http://www.w3.org/2000/svg'
window.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
window.ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) // in-out cubic
window.prog = (t, a, b) => ease(clamp((t - a) / (b - a)))      // eased 0..1 between a and b
window.lerp = (a, b, k) => a + (b - a) * k
window.h = (tag, attrs = {}, kids = []) => {
  const svg = ['svg','g','rect','circle','path','ellipse','line','text','polygon','defs','linearGradient','stop','clipPath','tspan'].includes(tag)
  const e = svg ? document.createElementNS(NS, tag) : document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style' && typeof v === 'object') Object.assign(e.style, v)
    else if (k === 'html') e.innerHTML = v
    else if (k === 'text') e.textContent = v
    else e.setAttribute(k, v)
  }
  ;(Array.isArray(kids) ? kids : [kids]).forEach((c) => c && e.appendChild(c))
  return e
}
window.SCENES = {}
window.registerScene = (id, build, update) => { SCENES[id] = { build, update } }
window.TL = null
window.EDIT = null

// Phone with real footage inside. seg list: [{clip, from, to, at, speed, zoom:[z0,z1], origin:[x,y]}]
window.makePhone = (x, y, hgt) => {
  const w = hgt * 0.45
  const box = h('div', { class: 'phone', style: { left: x + 'px', top: y + 'px', width: w + 28 + 'px', height: hgt + 28 + 'px' } })
  const screen = h('div', { class: 'screen' })
  const img = h('img', { src: '' })
  screen.appendChild(img); box.appendChild(screen)
  return { box, img, w: w + 28, h: hgt + 28 }
}
window.setFootage = async (img, clip, idx, zoom, origin) => {
  const src = `../frames/${clip}/${String(idx).padStart(5, '0')}.jpg`
  if (img.getAttribute('src') !== src) { img.setAttribute('src', src); try { await img.decode() } catch (e) {} }
  img.style.transform = `scale(${zoom})`
  img.style.transformOrigin = `${origin[0]}% ${origin[1]}%`
}
// seg: {clip, from, to, at, speed, zoom:[z0,z1], origin:[x,y]} ; frame idx = abs frame number in the clip at 30 fps
window.footageAt = (sceneId, t) => {
  const segs = (EDIT[sceneId] && EDIT[sceneId].segments) || []
  let seg = null
  for (const s of segs) if (t >= s.at) seg = s
  if (!seg) return null
  const local = t - seg.at
  const speed = seg.speed || 1
  const clipT = Math.min(seg.to, seg.from + local * speed)
  const idx = Math.floor(clipT * 30) + 1
  const dur = (seg.to - seg.from) / speed
  const k = clamp(local / Math.max(0.01, seg.zdur || dur))
  const z = seg.zoom ? lerp(seg.zoom[0], seg.zoom[1], ease(k)) : 1
  const over = t - seg.at > dur + 0.05
  return { clip: seg.clip, idx, zoom: z, origin: seg.origin || [50, 50], seg, sped: speed > 1.5 && !over, held: over && speed > 1 }
}
