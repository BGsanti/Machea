#!/usr/bin/env python3
"""Genera el sitio de documentación de Machea (HTML estático) desde docs-site/content/*.md.

Uso:   pip install markdown pygments && python build.py
Salida: frontend/docs-privado/ (NO está en public/: solo la sirve frontend/api/docs.js, detrás de clave).

La navegación sale de nav.json. Cada página es un .md con dos líneas de cabecera (title y description).
"""

from __future__ import annotations

import html
import json
import re
import shutil
from datetime import date
from pathlib import Path

import markdown
from pygments.formatters import HtmlFormatter

RAIZ = Path(__file__).parent
CONTENIDO = RAIZ / "content"
SALIDA = RAIZ.parent / "frontend" / "docs-privado"
ACTIVOS = RAIZ / "assets"


def leer_nav() -> list[dict]:
    return json.loads((RAIZ / "nav.json").read_text(encoding="utf-8"))


def plano(texto_html: str) -> str:
    """HTML → texto plano, para el buscador."""
    t = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", texto_html, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    return re.sub(r"\s+", " ", html.unescape(t)).strip()


def render_md(ruta: Path) -> tuple[str, dict, list[dict]]:
    md = markdown.Markdown(
        extensions=["meta", "tables", "fenced_code", "toc", "admonition", "attr_list", "codehilite", "sane_lists"],
        extension_configs={
            "toc": {"toc_depth": "2-3", "permalink": False},
            "codehilite": {"guess_lang": False, "css_class": "codehilite", "noclasses": False},
        },
    )
    cuerpo = md.convert(ruta.read_text(encoding="utf-8"))
    meta = {k: " ".join(v) for k, v in md.Meta.items()}
    return cuerpo, meta, md.toc_tokens


def toc_html(tokens: list[dict]) -> str:
    if not tokens:
        return ""
    # El primer token es el h1 de la página; el índice lateral lista sus hijos (h2) y nietos (h3).
    hijos = tokens[0]["children"] if len(tokens) == 1 and tokens[0]["level"] == 1 else tokens
    if not hijos:
        return ""

    def nivel(items: list[dict]) -> str:
        filas = []
        for t in items:
            sub = nivel(t["children"]) if t["children"] else ""
            filas.append(f'<li><a href="#{t["id"]}">{html.escape(t["name"])}</a>{sub}</li>')
        return "<ul>" + "".join(filas) + "</ul>"

    return '<p class="toc-t">En esta página</p>' + nivel(hijos)


def barra_lateral(nav: list[dict], actual: str, base: str) -> str:
    partes = []
    for sec in nav:
        items = []
        for p in sec["pages"]:
            clase = ' class="on" aria-current="page"' if p["path"] == actual else ""
            items.append(f'<li><a{clase} href="{base}{p["path"]}.html">{html.escape(p["title"])}</a></li>')
        partes.append(f'<div class="sec"><p>{html.escape(sec["title"])}</p><ul>{"".join(items)}</ul></div>')
    return "".join(partes)


PLANTILLA = """<!doctype html>
<html lang="es" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{titulo} · Documentación de Machea</title>
<meta name="description" content="{descripcion}">
<meta name="robots" content="noindex,nofollow">
<link rel="icon" href="{base}assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{base}assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{base}assets/docs.css">
<script>try{{var t=localStorage.getItem('machea-docs-tema');if(t)document.documentElement.dataset.theme=t;}}catch(e){{}}</script>
</head>
<body>
<header class="top">
  <button class="burger" aria-label="Abrir el menú" aria-expanded="false">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
  </button>
  <a class="brand" href="{base}index.html"><img src="{base}assets/favicon.svg" alt="" width="26" height="26"><b>machea</b><span>Docs</span></a>
  <button class="buscar" type="button" aria-label="Buscar en la documentación">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <span>Buscar…</span><kbd>/</kbd>
  </button>
  <a class="ext" href="https://www.machea.co" rel="noopener">machea.co</a>
  <button class="tema" type="button" aria-label="Cambiar entre tema claro y oscuro">
    <svg class="i-luna" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
    <svg class="i-sol" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
  </button>
</header>
<div class="capa" hidden></div>
<div class="layout">
  <nav class="lado" aria-label="Documentación">{lateral}</nav>
  <main class="art" id="contenido">
    <article>
      {cuerpo}
    </article>
    <nav class="pager" aria-label="Páginas vecinas">{anterior}{siguiente}</nav>
    <footer class="pie">Documentación interna de Machea · Actualizada el {fecha} · <a href="{base}referencia/estado.html">Estado y pendientes</a></footer>
  </main>
  <aside class="der" aria-label="En esta página">{toc}</aside>
</div>
<div class="modal" role="dialog" aria-modal="true" aria-label="Buscar" hidden>
  <div class="caja">
    <input type="search" placeholder="Buscar en la documentación…" aria-label="Buscar" autocomplete="off">
    <ul class="res"></ul>
    <p class="ayuda">↑↓ para moverte · Enter para abrir · Esc para cerrar</p>
  </div>
</div>
<script>window.__BASE__={base_json};</script>
<script src="{base}assets/search-index.js"></script>
<script src="{base}assets/docs.js"></script>
</body>
</html>
"""


def vecino(p: dict | None, base: str, rotulo: str, clase: str) -> str:
    if not p:
        return ""
    return f'<a class="{clase}" href="{base}{p["path"]}.html"><span>{rotulo}</span><b>{html.escape(p["title"])}</b></a>'


def main() -> None:
    nav = leer_nav()
    paginas = [p | {"seccion": s["title"]} for s in nav for p in s["pages"]]
    if SALIDA.exists():
        shutil.rmtree(SALIDA)
    (SALIDA / "assets").mkdir(parents=True)
    shutil.copytree(ACTIVOS, SALIDA / "assets", dirs_exist_ok=True)

    # Colores del código (siempre oscuro, igual en tema claro y oscuro).
    css = HtmlFormatter(style="github-dark", cssclass="codehilite").get_style_defs(".codehilite")
    (SALIDA / "assets" / "codigo.css").write_text(css, encoding="utf-8")

    hoy = date.today().strftime("%d/%m/%Y")
    indice = []
    for i, p in enumerate(paginas):
        fuente = CONTENIDO / f"{p['path']}.md"
        if not fuente.exists():
            raise SystemExit(f"Falta la página {fuente}")
        cuerpo, meta, tokens = render_md(fuente)
        profundidad = p["path"].count("/")
        base = "../" * profundidad
        titulo = meta.get("title", p["title"])
        pagina = PLANTILLA.format(
            titulo=html.escape(titulo),
            descripcion=html.escape(meta.get("description", "")),
            base=base,
            base_json=json.dumps(base),
            lateral=barra_lateral(nav, p["path"], base),
            cuerpo=cuerpo,
            toc=toc_html(tokens),
            anterior=vecino(paginas[i - 1] if i > 0 else None, base, "← Anterior", "ant"),
            siguiente=vecino(paginas[i + 1] if i + 1 < len(paginas) else None, base, "Siguiente →", "sig"),
            fecha=hoy,
        )
        destino = SALIDA / f"{p['path']}.html"
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(pagina, encoding="utf-8")
        indice.append({"t": titulo, "s": p["seccion"], "u": f"{p['path']}.html", "x": plano(cuerpo)[:6000]})

    (SALIDA / "assets" / "search-index.js").write_text(
        "window.__DOCS_INDEX__=" + json.dumps(indice, ensure_ascii=False) + ";", encoding="utf-8"
    )
    # El CSS del resaltado se carga junto al principal.
    principal = SALIDA / "assets" / "docs.css"
    principal.write_text(principal.read_text(encoding="utf-8") + "\n" + css, encoding="utf-8")
    print(f"Listo: {len(paginas)} páginas en {SALIDA}")


if __name__ == "__main__":
    main()
