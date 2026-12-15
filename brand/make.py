"""Till Pay brand assets. Everything is generated from the geometry below: SVGs first, PNGs rendered from the SVGs with Chromium."""
import pathlib, base64
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).parent
REPO = ROOT.parent
BLUE, INK, BG = '#2F6FEB', '#0B0B0F', '#F2F2F4'

# ---- the mark: a card (the bar of the T) tapping against a phone (the stem). Local box 520 x 520.
def mark(fill='#fff', gap_fill=None, uid='m'):
    # phone body with a screen hole and a gap cut around the card, so card and phone read as two objects (works on any background, incl. transparent)
    return f'''<defs><mask id="{uid}" maskUnits="userSpaceOnUse" x="-40" y="-40" width="600" height="600">
  <rect x="-40" y="-40" width="600" height="600" fill="#fff"/>
  <rect x="-26" y="-26" width="572" height="192" rx="66" fill="#000"/>
  <rect x="200" y="226" width="120" height="250" rx="38" fill="#000"/>
</mask></defs>
<rect x="150" y="60" width="220" height="460" rx="72" fill="{fill}" mask="url(#{uid})"/>
<rect x="0" y="0" width="520" height="140" rx="42" fill="{fill}"/>'''

def icon_svg(size=1024, scale=1.0, rounded=True, fg='#fff', bg=BLUE, with_bg=True, uid='m'):
    s = 520 * scale; o = (size - s) / 2
    r = size * 0.2237 if rounded else 0
    bgr = f'<rect width="{size}" height="{size}" rx="{r:.1f}" fill="{bg}"/>' if with_bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">{bgr}<g transform="translate({o:.1f} {o:.1f}) scale({scale})">{mark(fg, uid=uid)}</g></svg>'

# ---- wordmark: text converted to outlines from Inter Bold (no font needed to view the SVG)
FONT = TTFont(str(REPO / 'video/node_modules/@fontsource/inter/files/inter-latin-700-normal.woff2'))
def text_path(txt, px, x=0, y=0, tracking=-0.02):
    gs = FONT.getGlyphSet(); cmap = FONT.getBestCmap(); upm = FONT['head'].unitsPerEm; sc = px / upm
    d = []; cx = x
    for ch in txt:
        gn = cmap[ord(ch)]; pen = SVGPathPen(gs)
        tp = TransformPen(pen, (sc, 0, 0, -sc, cx, y)); gs[gn].draw(tp)
        d.append(pen.getCommands()); cx += gs[gn].width * sc + tracking * px
    return ' '.join(d), cx - x

def wordmark_svg(h=240, bg=None, color=INK):
    # icon tile on the left, "Till Pay" on the right; total height h
    tile = h; px = h * 0.62
    d, w = text_path('Till Pay', px, x=tile + h * 0.22, y=h * 0.5 + px * 0.36)
    total = tile + h * 0.22 + w + h * 0.04
    inner = icon_svg(1024, 1.0).replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">', f'<g transform="scale({tile/1024:.5f})" >').replace('</svg>', '</g>')
    b = f'<rect width="{total:.1f}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total:.1f} {h}" width="{total:.1f}" height="{h}">{b}{inner}<path d="{d}" fill="{color}"/></svg>', total

def write(p, s): p.parent.mkdir(parents=True, exist_ok=True); p.write_text(s, encoding='utf-8')
SV = ROOT / 'svg'
write(SV / 'icon.svg', icon_svg(1024, 1.18))                              # rounded-square app icon, blue
write(SV / 'icon-square.svg', icon_svg(1024, 1.18, rounded=False))        # full-bleed (stores and Expo mask it)
write(SV / 'mark-white.svg', icon_svg(1024, 1.0, with_bg=False))
write(SV / 'adaptive-foreground.svg', icon_svg(1024, 0.84, rounded=False, with_bg=False, uid='f'))   # mark 520/1024 = 51 percent, inside the 66 percent safe zone
write(SV / 'adaptive-background.svg', f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="{BLUE}"/></svg>')
write(SV / 'adaptive-monochrome.svg', icon_svg(1024, 0.84, rounded=False, fg='#000', with_bg=False, uid='mo'))
wm, wmw = wordmark_svg(240)
write(SV / 'wordmark.svg', wm)
write(SV / 'wordmark-on-light.svg', wordmark_svg(240, bg=BG)[0])

def html(svg, w, h, bg='transparent'):
    return f'<html><body style="margin:0;background:{bg}">{svg}</body></html>'

def png(pg, svg, out, w, h, bg=None):
    pg.set_viewport_size({'width': w, 'height': h})
    pg.set_content(f'<html><body style="margin:0;width:{w}px;height:{h}px;overflow:hidden;background:{bg or "transparent"};display:flex;align-items:center;justify-content:center">{svg}</body></html>')
    pg.screenshot(path=str(out), omit_background=(bg is None), clip={'x': 0, 'y': 0, 'width': w, 'height': h})

def sized(svg, w, h):
    return svg.replace('width="1024" height="1024"', f'width="{w}" height="{h}"', 1)

with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page()
    A = REPO / 'app/assets/images'
    P = ROOT / 'png'; P.mkdir(exist_ok=True)
    icon = (SV / 'icon.svg').read_text(); square = (SV / 'icon-square.svg').read_text()
    png(pg, sized(icon, 1024, 1024), P / 'icon-rounded-1024.png', 1024, 1024)
    png(pg, sized(square, 1024, 1024), A / 'icon.png', 1024, 1024, bg=BLUE)               # opaque
    png(pg, sized((SV / 'adaptive-foreground.svg').read_text(), 1024, 1024), A / 'android-icon-foreground.png', 1024, 1024)
    png(pg, sized((SV / 'adaptive-background.svg').read_text(), 1024, 1024), A / 'android-icon-background.png', 1024, 1024, bg=BLUE)
    png(pg, sized((SV / 'adaptive-monochrome.svg').read_text(), 1024, 1024), A / 'android-icon-monochrome.png', 1024, 1024)
    png(pg, sized(icon, 512, 512), A / 'splash-icon.png', 512, 512)                      # splash mark (rounded tile on the light splash background)
    png(pg, sized(icon, 48, 48), A / 'favicon.png', 48, 48)
    png(pg, sized(square, 512, 512), REPO / 'docs/listing/icon-512.png', 512, 512, bg=BLUE)   # dApp Store icon: opaque 512x512
    # splash screen 1284x2778 (light background, tile + wordmark)
    wmsvg = wm.replace('width="%.1f" height="240"' % wmw, 'width="760" height="%.1f"' % (760 * 240 / wmw))
    png(pg, wmsvg, P / 'splash-1284x2778.png', 1284, 2778, bg=BG)
    # 1200x600 banner: wordmark large plus one line, on the light background
    banner = f'<div style="display:flex;flex-direction:column;align-items:center;gap:34px;font-family:Inter,sans-serif">{wm.replace("width=%s" % chr(34)+("%.1f" % wmw)+chr(34), "width=%s" % chr(34)+"760"+chr(34)).replace("height=%s240%s" % (chr(34), chr(34)), "height=%s%.1f%s" % (chr(34), 760*240/wmw, chr(34)))}</div>'
    png(pg, banner, ROOT / 'png' / 'banner-1200x600.png', 1200, 600, bg=BG)
    png(pg, banner, REPO / 'docs/listing/banner-1200x600.png', 1200, 600, bg=BG)
    # wordmark png (transparent) + README header
    png(pg, wmsvg, P / 'wordmark.png', 1000, 400)
    # legibility sheet: icon at many sizes
    cells = ''.join(f'<div style="display:flex;flex-direction:column;align-items:center;gap:8px;font:14px Inter,sans-serif">{sized(icon, s, s)}<span>{s}px</span></div>' for s in (256, 128, 96, 72, 48, 36, 24, 16))
    png(pg, f'<div style="display:flex;gap:28px;align-items:flex-end;padding:30px">{cells}</div>', P / 'sizes.png', 1000, 340, bg=BG)
    b.close()
print('done')
