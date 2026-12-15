// Scene 1: the story, flat vector illustration. Dramatised.
registerScene('s1', () => {
  const root = h('div', { class: 'scene' })
  const svg = h('svg', { viewBox: '0 0 1920 1080', width: 1920, height: 1080, style: { position: 'absolute', left: 0, top: 0 } })
  root.appendChild(svg)
  const g = (attrs, kids) => h('g', attrs, kids)
  const r = (x, y, w, hh, fill, rx = 0, extra = {}) => h('rect', { x, y, width: w, height: hh, fill, rx, ...extra })
  const c = (cx, cy, rr, fill, extra = {}) => h('circle', { cx, cy, r: rr, fill, ...extra })
  // ---- shop room
  const room = g({ id: 'room' }, [
    r(0, 0, 1920, 800, '#F3E9DA'), r(0, 800, 1920, 280, '#D9C2A3'),
    r(0, 790, 1920, 14, '#C9AE8A'),
    // sign
    r(120, 70, 560, 130, '#0B0B0F', 26), h('text', { x: 400, y: 150, 'text-anchor': 'middle', 'font-size': 62, 'font-weight': 800, fill: '#E7C26B', 'letter-spacing': 8, text: 'JEWELLERS' }),
    // wall shelves with silver pieces
    ...[270, 400, 530].map((y) => g({}, [r(900, y, 800, 14, '#B88A5B', 6), ...[0, 1, 2, 3, 4, 5, 6].map((i) => g({}, [c(960 + i * 110, y - 30, 20 + (i % 3) * 5, 'none', { stroke: '#BFC5CE', 'stroke-width': 9 }), r(940 + i * 110, y - 70 + (i % 2) * 6, 8, 28, '#D3D8DF', 4)]))])),
  ])
  svg.appendChild(room)
  // ---- counter
  const counter = g({}, [
    r(780, 690, 1000, 260, '#B67B4B', 10), r(780, 690, 1000, 22, '#CF9A6B', 8),
    r(800, 600, 960, 92, 'rgba(210,232,244,.62)', 12, { stroke: '#9DB8C8', 'stroke-width': 4 }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => c(860 + i * 105, 660, 22, 'none', { stroke: '#C4CAD3', 'stroke-width': 8 })),
  ])
  // ---- shopkeeper phone on the counter (blank)
  const shopPhone = g({ id: 'shopPhone' }, [
    r(1580, 500, 110, 190, '#0B0B0F', 18), r(1588, 512, 94, 160, '#20232B', 10),
    h('text', { id: 'shopPhoneTxt', x: 1635, y: 598, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 600, fill: '#6B6F7B', text: '' }),
  ])
  // ---- shopkeeper
  const keeper = g({ id: 'keeper' }, [
    r(1330, 470, 200, 240, '#7A4B2E', 40), c(1430, 400, 62, '#C98E63'), h('path', { d: 'M1368 390 Q1430 320 1492 390 Q1480 352 1430 346 Q1380 352 1368 390Z', fill: '#2A1D17' }),
    h('rect', { id: 'keeperArm', x: 1260, y: 520, width: 150, height: 40, rx: 20, fill: '#C98E63', transform: 'rotate(-8 1420 540)' }),
  ])
  const box = g({ id: 'box' }, [r(0, 0, 150, 100, '#DDE1E8', 10), r(0, 38, 150, 22, '#2F6FEB'), r(64, 0, 22, 100, '#2F6FEB'), h('text', { x: 75, y: 90, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 700, fill: '#6B6F7B', text: 'SILVER' })])
  // ---- customer
  const cust = g({ id: 'cust' }, [
    r(-60, 560, 120, 270, '#2A2A38', 20), r(-85, 480, 170, 300, '#3B4A6B', 44), c(0, 420, 64, '#E6B08A'),
    h('path', { d: 'M-62 410 Q0 340 62 410 Q50 372 0 368 Q-50 372 -62 410Z', fill: '#1A1A22' }),
    h('rect', { id: 'custArm', x: 40, y: 500, width: 150, height: 40, rx: 20, fill: '#E6B08A', transform: 'rotate(25 60 520)' }),
    g({ id: 'custPhone' }, [r(-6, -100, 84, 150, '#0B0B0F', 14), r(0, -92, 72, 134, '#20232B', 9)]),
  ])
  svg.appendChild(keeper); svg.appendChild(counter); svg.appendChild(shopPhone); svg.appendChild(cust); svg.appendChild(box)
  // customer phone screen content (becomes green)
  const cpScreen = r(0, 0, 72, 134, '#1FA866', 9, { id: 'cpScreen', opacity: 0 })
  const cpCheck = h('path', { d: 'M18 64 L32 80 L56 46', stroke: '#fff', 'stroke-width': 9, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0 })
  const custPhone = cust.querySelector('#custPhone')
  const cpWrap = g({ transform: 'translate(0,-92)' }, [cpScreen, cpCheck]); custPhone.appendChild(cpWrap)
  // ---- overlays
  const place = h('div', { class: 'chip', style: { position: 'absolute', left: '120px', top: '230px', opacity: 0, fontSize: '34px' }, html: '<span style="width:14px;height:14px;border-radius:50%;background:#2F6FEB;display:inline-block"></span> Muvattupuzha, Kerala' })
  const tag = h('div', { class: 'chip', style: { position: 'absolute', left: '740px', top: '470px', opacity: 0, fontSize: '40px' }, html: 'Silver ornaments · ₹16,000' })
  const big = h('div', { style: { position: 'absolute', left: '0', top: '0', width: '1920px', height: '1080px', background: '#F2F2F4', opacity: 0 } })
  // big callout of the "payment successful" phone (appears at sentence 2)
  const call = h('div', { style: { position: 'absolute', left: '1190px', top: '150px', width: '360px', height: '700px', opacity: 0 }, html:
    `<div style="width:360px;height:700px;background:#0B0B0F;border-radius:60px;padding:14px;box-shadow:0 30px 80px rgba(20,20,40,.3)"><div style="width:100%;height:100%;border-radius:48px;background:#1FA866;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;gap:28px"><svg width="150" height="150" viewBox="0 0 150 150"><circle cx="75" cy="75" r="68" fill="none" stroke="#fff" stroke-width="10"/><path d="M42 78 L66 102 L110 52" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><div style="font-size:44px;font-weight:800;text-align:center;line-height:1.1">Payment<br>successful</div></div></div>` })
  const later = h('div', { class: 'card', style: { position: 'absolute', left: '660px', top: '250px', width: '600px', padding: '40px 50px', textAlign: 'center', opacity: 0, fontSize: '64px', fontWeight: 800 }, html: 'Days later' })
  const blank = h('div', { class: 'card', style: { position: 'absolute', left: '1110px', top: '170px', width: '480px', height: '560px', padding: '40px', opacity: 0, textAlign: 'center' }, html: `<div style="font-size:30px;font-weight:700;color:#6B6B76;margin-bottom:60px">Shop owner's account</div><div style="font-size:48px;font-weight:800;margin-top:120px">No payment received</div><div style="font-size:30px;color:#6B6B76;margin-top:20px">₹16,000 · nothing arrived</div>` })
  // second act (cards over a light background)
  const act2 = h('div', { style: { position: 'absolute', inset: 0, opacity: 0, background: '#F2F2F4' } })
  const t1 = h('div', { class: 'h1', style: { position: 'absolute', left: '0', width: '1920px', top: '150px', textAlign: 'center', fontSize: '110px', opacity: 0 }, text: "He's not alone." })
  const places = ['India', 'Singapore', 'United Kingdom'].map((n, i) => h('div', { class: 'card', style: { position: 'absolute', left: 190 + i * 560 + 'px', top: '330px', width: '500px', height: '420px', padding: '36px', opacity: 0, textAlign: 'center' }, html:
    `<div style="width:130px;height:240px;margin:0 auto;background:#0B0B0F;border-radius:26px;padding:8px"><div style="width:100%;height:100%;border-radius:20px;background:#1FA866;display:flex;align-items:center;justify-content:center"><svg width="60" height="60" viewBox="0 0 60 60"><path d="M14 31 L26 43 L46 18" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div><div style="font-size:46px;font-weight:800;margin-top:24px">${n}</div>` }))
  const sub7 = h('div', { style: { position: 'absolute', left: '0', width: '1920px', top: '790px', textAlign: 'center', fontSize: '40px', fontWeight: 600, color: '#6B6B76', opacity: 0 }, text: 'Shopkeepers caught the same way' })
  const proof = h('div', { class: 'h1', style: { position: 'absolute', left: '0', width: '1920px', top: '110px', textAlign: 'center', fontSize: '92px', opacity: 0 }, text: 'A payment screen proves nothing.' })
  const fake = h('div', { style: { position: 'absolute', left: '0', width: '1920px', top: '800px', textAlign: 'center', fontSize: '60px', fontWeight: 800, color: '#C62A2A', opacity: 0 }, text: 'Anyone can fake it.' })
  const bigPhone = h('div', { style: { position: 'absolute', left: '780px', top: '330px', width: '360px', height: '700px', opacity: 0, transform: 'scale(.62)', transformOrigin: '50% 0%' }, html:
    `<div style="width:360px;height:700px;background:#0B0B0F;border-radius:60px;padding:14px;box-shadow:0 30px 80px rgba(20,20,40,.3)"><div style="width:100%;height:100%;border-radius:48px;background:#1FA866;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;gap:28px"><svg width="150" height="150" viewBox="0 0 150 150"><circle cx="75" cy="75" r="68" fill="none" stroke="#fff" stroke-width="10"/><path d="M42 78 L66 102 L110 52" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><div style="font-size:44px;font-weight:800;text-align:center;line-height:1.1">Payment<br>successful</div></div></div>`, })
  const buyerLbl = h('div', { class: 'chip', style: { position: 'absolute', left: '330px', top: '800px', opacity: 0, fontSize: '40px' }, text: "The buyer's screen" })
  const sellerPh = h('div', { style: { position: 'absolute', left: '1330px', top: '330px', width: '240px', height: '434px', opacity: 0 }, html:
    `<div style="width:260px;height:500px;background:#0B0B0F;border-radius:46px;padding:10px"><div style="width:100%;height:100%;border-radius:36px;background:#20232B"></div></div>` })
  const sellerLbl = h('div', { class: 'chip', style: { position: 'absolute', left: '1260px', top: '800px', opacity: 0, fontSize: '40px' }, text: "The seller's screen" })
  const where = h('div', { class: 'h1', style: { position: 'absolute', left: '0', width: '1920px', top: '110px', textAlign: 'center', fontSize: '96px', opacity: 0 }, html: "The problem isn't the shop.<br><span style='color:#2F6FEB'>It's where the proof lives.</span>" })
  ;[t1, ...places, sub7, proof, fake, bigPhone, buyerLbl, sellerPh, sellerLbl, where].forEach((e) => act2.appendChild(e))
  root.appendChild(act2)
  ;[place, tag, call, later, blank].forEach((e) => root.appendChild(e))
  root.appendChild(h('div', { class: 'badge', text: 'Dramatised' }))
  return { root, refs: { cust, custPhone, cpScreen, cpCheck, keeper, box, place, tag, call, later, blank, shopPhone, room, act2, t1, places, sub7, proof, fake, bigPhone, buyerLbl, sellerPh, sellerLbl, where, counter, big, svg } }
}, (t, refs, S) => {
  const R = refs, s = (i) => S[i]
  // customer walks in, then holds up the phone
  const walk = prog(t, 0.3, s(0) + 3.6)
  const cx = lerp(-200, 560, walk)
  const bob = walk < 1 ? Math.sin(t * 9) * 5 : 0
  R.cust.setAttribute('transform', `translate(${cx},${bob})`)
  const raise = prog(t, s(1), s(1) + 0.9)
  const arm = R.cust.querySelector('#custArm')
  arm.setAttribute('transform', `rotate(${lerp(25, -50, raise)} 60 520)`)
  R.custPhone.setAttribute('transform', `translate(${lerp(70, 150, raise)},${lerp(540, 450, raise)}) scale(${lerp(0.9, 1, raise)})`)
  const green = prog(t, s(2), s(2) + 0.35)
  R.cpScreen.setAttribute('opacity', green); R.cpCheck.setAttribute('opacity', green)
  R.place.style.opacity = prog(t, 0.6, 1.4) * (1 - prog(t, s(2) - 0.3, s(2)))
  R.call.style.opacity = prog(t, s(2) + 0.1, s(2) + 0.8) * (1 - prog(t, s(3) + 1.0, s(3) + 1.6))
  R.call.style.transform = `scale(${lerp(0.9, 1, prog(t, s(2) + 0.1, s(2) + 0.8))})`
  // handover of the box
  const hand = prog(t, s(3) + 0.6, s(3) + 3.0)
  const bx = lerp(1230, cx + 190, hand), by = lerp(640, 620, hand) - Math.sin(hand * Math.PI) * 40
  R.box.setAttribute('transform', `translate(${bx},${by}) scale(${prog(t, s(3), s(3) + 0.6)})`)
  R.box.setAttribute('opacity', prog(t, s(3), s(3) + 0.5))
  R.keeper.querySelector('#keeperArm').setAttribute('transform', `rotate(${lerp(-8, 6, Math.sin(hand * Math.PI))} 1420 540) translate(${-hand * 60},0)`)
  R.tag.style.opacity = prog(t, s(3) + 0.8, s(3) + 1.5) * (1 - prog(t, s(4) - 0.1, s(4) + 0.4))
  // the shop owner's phone stays blank
  const pulse = prog(t, s(4), s(4) + 0.6) * (1 - prog(t, s(5) - 0.4, s(5)))
  R.shopPhone.setAttribute('transform', `translate(${-pulse * 40},${-pulse * 20}) scale(${1 + pulse * 0.25})`)
  R.shopPhone.querySelector('#shopPhoneTxt').textContent = pulse > 0.5 ? 'No payment' : ''
  const later = prog(t, s(5) - 0.1, s(5) + 0.5) * (1 - prog(t, s(5) + 1.6, s(5) + 2.1))
  R.later.style.opacity = later
  R.blank.style.opacity = prog(t, s(5) + 1.9, s(5) + 2.5) * (1 - prog(t, s(6) - 0.2, s(6) + 0.3))
  // act two (cards)
  const a2 = prog(t, s(6) - 0.2, s(6) + 0.4)
  R.act2.style.opacity = a2
  R.t1.style.opacity = prog(t, s(6), s(6) + 0.4) * (1 - prog(t, s(7) - 0.2, s(7) + 0.2))
  R.places.forEach((p, i) => { const k = prog(t, s(7) + i * 0.7, s(7) + i * 0.7 + 0.5) * (1 - prog(t, s(8) - 0.4, s(8))); p.style.opacity = k; p.style.transform = `translateY(${(1 - k) * 40}px)` })
  R.sub7.style.opacity = prog(t, s(7) + 2.2, s(7) + 2.8) * (1 - prog(t, s(8) - 0.4, s(8)))
  R.proof.style.opacity = prog(t, s(8), s(8) + 0.5) * (1 - prog(t, s(10) - 0.3, s(10) + 0.2))
  const bp = prog(t, s(8) + 0.2, s(8) + 1.0)
  R.bigPhone.style.opacity = bp * (1 - prog(t, s(11) + 1.0, s(11) + 1.4)); R.bigPhone.style.transform = `translateX(${-prog(t, s(10), s(10) + 0.8) * 330}px) scale(${lerp(0.5, 0.62, bp)})`
  R.fake.style.opacity = prog(t, s(9) + 0.3, s(9) + 0.9) * (1 - prog(t, s(10) - 0.3, s(10) + 0.2))
  R.buyerLbl.style.opacity = prog(t, s(10) + 0.5, s(10) + 1.1)
  R.sellerPh.style.opacity = prog(t, s(10) + 0.5, s(10) + 1.1)
  R.sellerLbl.style.opacity = prog(t, s(10) + 0.5, s(10) + 1.1)
  R.where.style.opacity = prog(t, s(10) + 0.2, s(10) + 0.8)
})
