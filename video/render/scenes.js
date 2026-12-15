window.LOGO = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1024 1024\" width=\"100%\" height=\"100%\"><rect width=\"1024\" height=\"1024\" rx=\"229.1\" fill=\"#2F6FEB\"/><g transform=\"translate(205.2 205.2) scale(1.18)\"><defs><mask id=\"lg\" maskUnits=\"userSpaceOnUse\" x=\"-40\" y=\"-40\" width=\"600\" height=\"600\">  <rect x=\"-40\" y=\"-40\" width=\"600\" height=\"600\" fill=\"#fff\"/>  <rect x=\"-26\" y=\"-26\" width=\"572\" height=\"192\" rx=\"66\" fill=\"#000\"/>  <rect x=\"200\" y=\"226\" width=\"120\" height=\"250\" rx=\"38\" fill=\"#000\"/></mask></defs><rect x=\"150\" y=\"60\" width=\"220\" height=\"460\" rx=\"72\" fill=\"#fff\" mask=\"url(#lg)\"/><rect x=\"0\" y=\"0\" width=\"520\" height=\"140\" rx=\"42\" fill=\"#fff\"/></g></svg>"
// Scenes 2-9. Footage scenes share one layout: notes on the left, real phone footage in a device frame on the right.
const PH = 860 // phone screen height on canvas
function footageScene(id, opts = {}) {
  registerScene(id, () => {
    const root = h('div', { class: 'scene' })
    const ph = makePhone(opts.px ?? 1010, 38, PH)
    const sped = h('div', { class: 'chip', style: { position: 'absolute', left: '110px', top: '140px', opacity: 0, fontSize: '26px', background: '#0B0B0F', color: '#fff', zIndex: 5 }, text: '' })
    const notes = ((EDIT[id] && EDIT[id].notes) || []).map((n, i) => h('div', { class: 'card', style: { position: 'absolute', left: '110px', top: (n.y ?? 300) + 'px', width: '780px', padding: '34px 44px', opacity: 0, fontSize: '52px', fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.1 }, html: n.html || n.text }))
    const cards = ((EDIT[id] && EDIT[id].cards) || []).map((n) => h('div', { class: 'card', style: { position: 'absolute', left: n.left ?? '1010px', top: n.top ?? '120px', width: n.width ?? '700px', padding: '44px', opacity: 0, textAlign: 'center' }, html: `<div style="font-size:${n.icon ? 120 : 0}px;line-height:1">${n.icon || ''}</div><div style="font-size:50px;font-weight:800;margin-top:14px;letter-spacing:-1px">${n.title}</div><div style="font-size:32px;color:#6B6B76;margin-top:14px;line-height:1.3">${n.sub || ''}</div><div style="margin-top:22px;display:inline-block;font-size:26px;font-weight:700;background:#F2F2F4;padding:8px 22px;border-radius:999px">${n.label || 'Feature card, not screen footage'}</div>` }))
    const attr = h('div', { class: 'attrib', style: { opacity: 0 }, text: 'Data from CoinGecko' })
    const head = opts.title ? h('div', { style: { position: 'absolute', left: '110px', top: '70px', fontSize: '34px', fontWeight: 700, color: '#2F6FEB', letterSpacing: '2px', textTransform: 'uppercase' }, text: opts.title }) : null
    ;[ph.box, sped, ...notes, ...cards, attr, head].forEach((e) => e && root.appendChild(e))
    return { root, refs: { ph, sped, notes, cards, attr } }
  }, async (t, R, S) => {
    const f = footageAt(id, t)
    const ed = EDIT[id] || {}
    R.ph.box.style.display = f && f.clip ? 'block' : 'none'
    if (f && f.clip) await setFootage(R.ph.img, f.clip, f.idx, f.zoom, f.origin)
    const lab = f && f.clip && f.seg.label && (!f.held || f.clip.startsWith('st_')) ? f.seg.label : ''
    R.sped.textContent = lab; R.sped.style.opacity = lab ? 1 : 0
    ;(ed.notes || []).forEach((n, i) => { const k = prog(t, n.at, n.at + 0.45) * (1 - prog(t, n.to - 0.35, n.to)); R.notes[i].style.opacity = k; R.notes[i].style.transform = `translateY(${(1 - k) * 24}px)` })
    ;(ed.cards || []).forEach((n, i) => { const k = prog(t, n.at, n.at + 0.5) * (1 - prog(t, n.to - 0.4, n.to)); R.cards[i].style.opacity = k; R.cards[i].style.transform = `scale(${lerp(0.94, 1, k)})` })
    R.attr.style.opacity = ed.attr ? prog(t, ed.attr[0], ed.attr[0] + 0.4) * (1 - prog(t, ed.attr[1] - 0.3, ed.attr[1])) : 0
  })
}
footageScene('s3', { title: 'The seller charges' })
footageScene('s5', { title: 'The buyer pays' })
footageScene('s6', { title: 'Any token in, any token out' })
footageScene('s7', { title: 'Running a shop' })

// ---- Scene 2: idea
registerScene('s2', () => {
  const root = h('div', { class: 'scene' })
  const logo = h('div', { class: 'h1', style: { position: 'absolute', left: 0, width: '1920px', top: '270px', textAlign: 'center', fontSize: '210px', opacity: 0 }, html: `<div style="display:flex;align-items:center;justify-content:center;gap:56px"><div style="width:260px;height:260px">${LOGO}</div><span>Till Pay</span></div>` })
  const line = h('div', { style: { position: 'absolute', left: 0, width: '1920px', top: '610px', textAlign: 'center', fontSize: '70px', fontWeight: 700, opacity: 0 }, text: 'The proof lives on the seller\u2019s phone.' })
  const ring = h('div', { style: { position: 'absolute', left: '860px', top: '110px', width: '200px', height: '200px', borderRadius: '50%', border: '10px solid #2F6FEB', opacity: 0 } })
  ;[ring, logo, line].forEach((e) => root.appendChild(e))
  return { root, refs: { logo, line, ring } }
}, (t, R, S) => {
  const a = prog(t, 0.2, 1.0)
  R.logo.style.opacity = a; R.logo.style.transform = `translateY(${(1 - a) * 40}px) scale(${lerp(0.96, 1.0, prog(t, 0.2, 6))})`
  R.line.style.opacity = prog(t, S[1] - 0.1, S[1] + 0.6)
  R.line.style.transform = `translateY(${(1 - prog(t, S[1] - 0.1, S[1] + 0.6)) * 30}px)`
  const k = prog(t, S[1], S[1] + 1.2)
  R.ring.style.opacity = 0
})

// ---- Scene 4: the tap (illustration) then the real QR and link
registerScene('s4', () => {
  const root = h('div', { class: 'scene' })
  const ill = h('div', { style: { position: 'absolute', inset: 0 } })
  const mk = (cls, x, y, w, hh, inner) => h('div', { style: { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px', background: '#0B0B0F', borderRadius: '54px', padding: '12px' }, html: `<div style="width:100%;height:100%;border-radius:44px;overflow:hidden;position:relative">${inner}</div>` })
  const seller = mk('s', 400, 170, 330, 640, `<div style="position:absolute;inset:0;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px"><div style="font-size:26px;font-weight:700;color:#6B6B76">Seller</div><div style="font-size:78px;font-weight:800">$2.00</div><div style="font-size:26px;font-weight:700;color:#2F6FEB">Waiting for payment…</div></div>`)
  const buyer = mk('b', 1190, 170, 330, 640, `<div id="bscr" style="position:absolute;inset:0;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px"><div style="font-size:26px;font-weight:700;color:#6B6B76">Buyer</div><div id="bamt" style="font-size:78px;font-weight:800;opacity:0">$2.00</div><div id="bsub" style="font-size:26px;font-weight:700;color:#2F6FEB;opacity:0">Payment request received</div></div>`)
  const rings = [0, 1, 2].map(() => h('div', { style: { position: 'absolute', left: '0', top: '0', width: '160px', height: '160px', borderRadius: '50%', border: '8px solid #2F6FEB', opacity: 0 } }))
  const tag = h('div', { class: 'badge', text: 'Illustration of the tap flow' })
  const lab = h('div', { class: 'chip', style: { position: 'absolute', left: '560px', top: '860px', opacity: 0, fontSize: '36px' }, text: 'Tap' })
  ;[seller, buyer, ...rings, tag].forEach((e) => ill.appendChild(e))
  root.appendChild(ill)
  const ph = makePhone(1010, 38, PH)
  const hdr = h('div', { style: { position: 'absolute', left: '110px', top: '70px', fontSize: '34px', fontWeight: 700, color: '#2F6FEB', letterSpacing: '2px', textTransform: 'uppercase' }, text: 'The tap' })
  const note1 = h('div', { class: 'card', style: { position: 'absolute', left: '110px', top: '250px', width: '780px', padding: '34px 44px', opacity: 0, fontSize: '52px', fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.1 }, text: 'QR code and payment link as backups' })
  const note2 = h('div', { class: 'card', style: { position: 'absolute', left: '110px', top: '480px', width: '780px', padding: '34px 44px', opacity: 0, fontSize: '40px', fontWeight: 700, color: '#6B6B76', lineHeight: 1.2 }, text: 'This emulator has no NFC, so the real footage shows the QR code and the link.' })
  ;[ph.box, hdr, note1, note2].forEach((e) => root.appendChild(e))
  return { root, refs: { ill, seller, buyer, rings, tag, ph, hdr, note1, note2 } }
}, async (t, R, S) => {
  const split = S[2] - 0.5
  const illK = 1 - prog(t, split, split + 0.5)
  R.ill.style.opacity = illK; R.ill.style.display = illK > 0 ? 'block' : 'none'
  // buyer phone glides towards seller
  const move = prog(t, S[0] + 0.5, S[0] + 3.2)
  R.buyer.style.left = lerp(1190, 790, move) + 'px'
  const near = move > 0.98
  const bamt = R.buyer.querySelector('#bamt'), bsub = R.buyer.querySelector('#bsub')
  const k = prog(t, S[1] + 0.2, S[1] + 0.9)
  bamt.style.opacity = k; bsub.style.opacity = k
  R.rings.forEach((r, i) => { const p = ((t - (S[0] + 2.4) - i * 0.5) % 1.5) / 1.5; const on = t > S[0] + 2.4 && t < S[2] - 0.4 && p >= 0; r.style.opacity = on ? (1 - p) * 0.8 : 0; r.style.left = 700 - 0 + 'px'; r.style.top = 330 + 'px'; r.style.transform = `scale(${1 + p * 2.2})` })
  R.tag.style.opacity = illK
  const f = footageAt('s4', t)
  R.ph.box.style.display = f && illK < 1 ? 'block' : 'none'
  R.ph.box.style.opacity = prog(t, split + 0.2, split + 0.8)
  if (f) await setFootage(R.ph.img, f.clip, f.idx, f.zoom, f.origin)
  R.hdr.style.opacity = prog(t, split, split + 0.5)
  R.note1.style.opacity = prog(t, split + 0.3, split + 0.9); R.note2.style.opacity = prog(t, split + 1.2, split + 1.8)
})

// ---- Scene 8: how it's built
registerScene('s8', () => {
  const root = h('div', { class: 'scene' })
  const title = h('div', { class: 'h1', style: { position: 'absolute', left: 0, width: '1920px', top: '70px', textAlign: 'center', fontSize: '84px', opacity: 0 }, text: 'How it\u2019s built' })
  const items = [
    ['CoinGecko', 'Live prices and liquidity checks', 'Data from CoinGecko'],
    ['Solana Mobile', 'Mobile Wallet Adapter signs every transaction', 'Wallet signing'],
    ['Our server', 'Checks every transaction before it signs', 'Server-side checks'],
  ].map((x, i) => h('div', { class: 'card', style: { position: 'absolute', left: 120 + i * 590 + 'px', top: '260px', width: '540px', height: '520px', padding: '48px', opacity: 0 }, html: `<div style="font-size:30px;font-weight:700;color:#2F6FEB">${x[2]}</div><div style="font-size:68px;font-weight:800;letter-spacing:-2px;margin-top:30px;line-height:1">${x[0]}</div><div style="font-size:40px;font-weight:600;color:#3A3A44;margin-top:30px;line-height:1.25">${x[1]}</div>` }))
  const attr = h('div', { class: 'attrib', style: { left: 0, width: '1920px', textAlign: 'center', bottom: '190px', fontSize: '34px', opacity: 0 }, text: 'Data from CoinGecko. Tokens on devnet are test tokens.' })
  ;[title, ...items, attr].forEach((e) => root.appendChild(e))
  return { root, refs: { title, items, attr } }
}, (t, R, S) => {
  R.title.style.opacity = prog(t, 0.2, 0.8)
  R.items.forEach((c, i) => { const k = prog(t, S[i] - 0.1 + (i === 0 ? 0 : 0), S[i] + 0.5); c.style.opacity = k; c.style.transform = `translateY(${(1 - k) * 40}px)` })
  R.attr.style.opacity = prog(t, S[0] + 0.6, S[0] + 1.2)
})

// ---- Scene 9: end card
registerScene('s9', () => {
  const root = h('div', { class: 'scene' })
  const logo = h('div', { class: 'h1', style: { position: 'absolute', left: 0, width: '1920px', top: '230px', textAlign: 'center', fontSize: '200px', opacity: 0 }, html: `<div style="display:flex;align-items:center;justify-content:center;gap:50px"><div style="width:240px;height:240px">${LOGO}</div><span>Till Pay</span></div>` })
  const line = h('div', { style: { position: 'absolute', left: 0, width: '1920px', top: '560px', textAlign: 'center', fontSize: '60px', fontWeight: 700, opacity: 0 }, text: 'The proof lives on the seller\u2019s phone.' })
  const gh = h('div', { class: 'chip', style: { position: 'absolute', left: '590px', top: '720px', fontSize: '44px', opacity: 0 }, text: 'github.com/Im-2/tillpay' })
  const ev = h('div', { style: { position: 'absolute', left: 0, width: '1920px', top: '840px', textAlign: 'center', fontSize: '38px', fontWeight: 600, color: '#6B6B76', opacity: 0 }, text: 'Built for the Long Tail hackathon' })
  ;[logo, line, gh, ev].forEach((e) => root.appendChild(e))
  return { root, refs: { logo, line, gh, ev } }
}, (t, R, S) => {
  R.logo.style.opacity = prog(t, 0.1, 0.8)
  R.line.style.opacity = prog(t, S[0] - 0.1, S[0] + 0.5) 
  R.gh.style.opacity = prog(t, S[1] + 0.1, S[1] + 0.7)
  R.ev.style.opacity = prog(t, S[1] + 0.5, S[1] + 1.1)
})
