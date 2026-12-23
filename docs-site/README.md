# Documentación de Machea (sitio estático)

Sitio de documentación interna: arquitectura, WhatsApp, Meta (Lead Ads, Pixel, API de Conversiones), señales de captación, agentes y referencia de endpoints.

## Ver el sitio

Ya está generado en `dist/`. Se abre con cualquier servidor estático:

```bash
python3 -m http.server 3140 --directory docs-site/dist
# → http://localhost:3140
```

## Cambiar una página

1. Edita el archivo `.md` en `content/` (la primera línea es `title:`, la segunda `description:`).
2. Si agregas una página, súmala a `nav.json`.
3. Regenera:

```bash
cd docs-site
pip install markdown pygments
python build.py
```

El buscador, el índice lateral y los enlaces «Anterior / Siguiente» se generan solos.

## Reglas

- Cada página marca lo que describe como **Existe hoy**, **Planeado** o **Externo**. Cuando algo pase a existir, se cambia la etiqueta en el mismo PR.
- Nunca se escriben valores de claves, contraseñas ni cadenas de conexión: solo el **nombre** de la variable.
- Los datos de Meta (versiones, tarifas, permisos) cambian. Cada página enlaza a la fuente oficial; se revisa contra ella antes de construir.

## Publicación

`dist/` lleva `noindex` y **no está enlazado desde la landing**. Antes de publicarlo en una dirección pública, decidir si debe quedar detrás de una clave: describe la arquitectura, los endpoints y el estado interno del proyecto.
