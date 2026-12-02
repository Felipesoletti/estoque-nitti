"""Gera a pasta public/ (Cloudflare Pages) a partir de src/index.html.

src/index.html é o sistema em um arquivo só. Para a Cloudflare, os scripts
saem do HTML (permite uma Content-Security-Policy sem 'unsafe-inline' em scripts)
e entra o public/api.js, que liga a página à API.

Uso: python3 tools/gerar_public.py
"""
import pathlib
import re

raiz = pathlib.Path(__file__).resolve().parent.parent
html = (raiz / 'src' / 'index.html').read_text(encoding='utf-8')

scripts = re.findall(r'<script>(.*?)</script>', html, re.S)
assert len(scripts) == 2, f'esperava 2 scripts embutidos, achei {len(scripts)}'
tabela, app = scripts

(raiz / 'public' / 'tabela.js').write_text(tabela.strip() + '\n', encoding='utf-8')
(raiz / 'public' / 'app.js').write_text(app.strip() + '\n', encoding='utf-8')

html = html.replace(f'<script>{tabela}</script>', '<script src="/api.js"></script>\n<script src="/tabela.js"></script>', 1)
html = html.replace(f'<script>{app}</script>', '<script src="/app.js"></script>', 1)
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="referrer" content="same-origin">', 1)
assert '<script>' not in html
(raiz / 'public' / 'index.html').write_text(html, encoding='utf-8')
print('public/ gerada')
