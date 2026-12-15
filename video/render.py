import json, subprocess, sys, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent
tl = json.load(open(root/'timeline.json', encoding='utf-8'))
edit = json.load(open(root/'edit.json', encoding='utf-8'))
mode = sys.argv[1]  # 'stills' or 'full'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--allow-file-access-from-files', '--force-device-scale-factor=1'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1080})
    pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.on('console', lambda m: print('CONSOLE', m.text) if m.type == 'error' else None)
    pg.goto((root/'render'/'index.html').as_uri())
    pg.evaluate('([tl,edit]) => boot(tl,edit)', [tl, edit])
    if mode == 'stills':
        out = root/'out'; out.mkdir(exist_ok=True)
        for sc in tl['scenes']:
            for frac in [float(x) for x in sys.argv[2:]] or [0.5]:
                T = sc['start'] + sc['length'] * frac
                pg.evaluate('(T) => setT(T)', T)
                pg.screenshot(path=str(out/f"still_{sc['id']}_{int(frac*100):03d}.png"))
        print('stills done')
    else:
        total = tl['total']; n = int(total * 30)
        ff = subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-i',str(root/'audio'/'voice.wav'),
            '-map','0:v','-map','1:a','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p','-r','30','-c:a','aac','-b:a','192k','-t',f'{total:.3f}','-movflags','+faststart', str(root/'till-pay-demo.mp4')], stdin=subprocess.PIPE)
        for i in range(n):
            pg.evaluate('(T) => setT(T)', i / 30)
            ff.stdin.write(pg.screenshot(type='jpeg', quality=95))
            if i % 300 == 0: print(i, '/', n, flush=True)
        ff.stdin.close(); ff.wait()
        print('rendered')
    b.close()
