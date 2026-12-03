# Gera o jogo num arquivo HTML só (battle-island.html): CSS, scripts e assets embutidos (base64).
# uso: python3 tools/build_single.py battle-island.html
#   EXCLUDE='regex'  deixa de fora os assets que casarem (o link publicado serve esses arquivos ao lado;
#                    os .bin passam a ser procurados como .wasm, que é um tipo de arquivo aceito na publicação)
#   OMIT='regex'     deixa de fora de vez (ex.: texturas 2K das armas no HTML único; o jogo usa as de 1K)
import sys, base64, os, json, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
html = open('index.html', encoding='utf-8').read()
body = html[html.index('<body>') + 6:html.index('<script src="js/three.min.js">')]
css = open('css/game.css', encoding='utf-8').read()
assets = {}
mime = {'.bin': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json'}
ex = os.environ.get('EXCLUDE')
omit = os.environ.get('OMIT')
for root in ['assets', 'assets/chars', 'assets/chars/tex', 'assets/sfx', 'assets/wpn']:
    for f in sorted(os.listdir(root)):
        p = root + '/' + f
        if not os.path.isfile(p) or os.path.splitext(f)[1] not in mime:
            continue
        if omit and re.search(omit, p):
            continue
        if ex and re.search(ex, p):
            assets[p] = p[:-4] + '.wasm' if p.endswith('.bin') else p
            continue
        assets[p] = 'data:%s;base64,%s' % (mime[os.path.splitext(f)[1]], base64.b64encode(open(p, 'rb').read()).decode())
def js(n):
    return '<script>\n' + open('js/%s.js' % n, encoding='utf-8').read().replace('</script', '<\\/script') + '\n</script>\n'
scripts = ''.join(js(n) for n in ['util', 'textures', 'world', 'maps', 'mapas_v7', 'weapons', 'character', 'effects', 'game', 'cs', 'team', 'peerjs.min', 'net', 'post', 'account', 'lobby', 'friends', 'ui'])
out = '''<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0b1220">
<title>Battle Island</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Ops+One&family=Oswald:wght@400;500;600;700&display=swap">
<style>
''' + css + '''
</style></head><body>''' + body + '''<script>window.ASSETS = ''' + json.dumps(assets) + ''';</script>
<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>
''' + scripts + '</body></html>\n'
for dst in sys.argv[1:]:
    open(dst, 'w', encoding='utf-8').write(out)
print(round(len(out) / 1e6, 2), 'MB', len(assets), 'assets')
