# Documentación de Machea (sitio estático)

Sitio de documentación interna: arquitectura, WhatsApp, Meta (Lead Ads, Pixel, API de Conversiones), señales de captación, agentes y referencia de endpoints.

## Dónde está y cómo se entra

- Se publica en **https://www.machea.co/docs**, detrás de clave.
- Los archivos generados viven en `frontend/docs-privado/` (a propósito **fuera de `public/`**): Vercel no los sirve solo, únicamente los entrega `frontend/api/docs.js` cuando hay sesión.
- La clave es la variable de entorno **`DOCS_CLAVE`** (mínimo 12 caracteres) del proyecto de Vercel `my-project`. Sin ella, `/docs` queda cerrado y no muestra nada. Cambiarla cierra todas las sesiones abiertas. La sesión dura 7 días; para salir: `/docs/salir`.
- No pongas la clave en el repositorio, en el chat ni en ClickUp: se escribe directamente en Vercel (Settings → Environment Variables) y se comparte por el gestor de claves del equipo.
- Pruebas del acceso: `cd frontend && npm run test:docs`.

## Cambiar una página

1. Edita el archivo `.md` en `content/` (la primera línea es `title:`, la segunda `description:`).
2. Si agregas una página, súmala a `nav.json`.
3. Regenera (escribe en `frontend/docs-privado/`):

```bash
cd docs-site
pip install markdown pygments
python build.py
```

Haz commit también de `frontend/docs-privado/`. El buscador, el índice lateral y los enlaces «Anterior / Siguiente» se generan solos.

## Reglas

- Cada página marca lo que describe como **Existe hoy**, **Planeado** o **Externo**. Cuando algo pase a existir, se cambia la etiqueta en el mismo PR.
- Nunca se escriben valores de claves, contraseñas ni cadenas de conexión: solo el **nombre** de la variable.
- Los datos de Meta (versiones, tarifas, permisos) cambian. Cada página enlaza a la fuente oficial; se revisa contra ella antes de construir.

## Publicación

Cada cambio a `main` se despliega solo con la landing. La documentación describe la arquitectura, los endpoints y el estado interno, por eso **nunca** debe moverse a `public/` ni quedar sin clave.
