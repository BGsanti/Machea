# Webinar «Del lead al cierre» · enero de 2027

Dos sesiones en vivo de 75 minutos para inmobiliarias y constructoras. Meta: que pidan el piloto (25 días o hasta 30 leads).
Fecha **propuesta**: miércoles 20 y jueves 21 de enero, 10:00 a. m. (hora de Colombia).

| Qué | Dónde |
|---|---|
| Inscripción | `www.machea.co/webinar/` (y `webinar.machea.co` cuando exista el dominio) |
| Pedir piloto (código QR) | `www.machea.co/webinar/?quiero=piloto` |
| Presentación | `www.machea.co/webinar/presentacion/` |
| Respaldo sin internet | `Machea_Webinar_Enero2027_Presentacion.html` |

**Teclas:** → avanza, ← vuelve, M índice, P notas del presentador (otra ventana), T cuenta regresiva de 5 minutos, F pantalla completa.
Las notas viajan dentro de la página pública: no escribir ahí nada interno.

## Qué se puede afirmar
- **21 veces** es la probabilidad de *calificar* un lead contactado a los 5 minutos y no a los 30 (Oldroyd, 2007). No es «vender 21 veces más».
- Multiplicar cierres se explica con aritmética: cuatro pasos 20 % mejores dan 2,07 veces las ventas (1,2 × 1,2 × 1,2 × 1,2).
- No prometer llamadas «en segundos» mientras `LLAMADA_INMEDIATA` siga apagada, ni mostrar WhatsApp o reactivación como funciones ya disponibles.

## Día 1 · Que ningún lead se enfríe
| Minuto | Diapositiva | Dura |
|---|---|---|
| 0 | 1. Portada · día 1 | 5 min |
| 5 | 2. Seis pisos, dos días | 3 min |
| 8 | 3. El lead de las 9:47 p. m. | 4 min |
| 12 | 4. 21 veces | 4 min |
| 16 | 5. Calcula tu fuga (en vivo) | 8 min |
| 24 | 6. Los 7 pasos de la venta | 5 min |
| 29 | 7. Anatomía de un anuncio | 7 min |
| 36 | 8. Ganchos por sector | 6 min |
| 42 | 9. Lead barato contra lead bueno | 5 min |
| 47 | 10. Seis datos en una conversación | 6 min |
| 53 | 11. Tarea y cierre del día 1 | 18 min |

La última incluye 15 minutos de preguntas. Quedan 4 de margen.

## Día 2 · Que ninguna venta se caiga
| Minuto | Diapositiva | Dura |
|---|---|---|
| 0 | 12. Portada · día 2 | 5 min |
| 5 | 13. El camino por sector | 5 min |
| 10 | 14. Citas que sí se cumplen | 6 min |
| 16 | 15. De la separación a la firma | 6 min |
| 22 | 16. Cuatro objeciones | 5 min |
| 27 | 17. Leads olvidados | 6 min |
| 33 | 18. Tres mensajes y la ley | 5 min |
| 38 | 19. El tablero de los lunes | 4 min |
| 42 | 20. Demostración en vivo | 12 min |
| 54 | 21. Antes y ahora | 4 min |
| 58 | 22. 25 días, con tus leads | 4 min |
| 62 | 23. El piloto (CTA) | 5 min |
| 67 | 24. Preguntas | 8 min |

## Roles
- **Presentador:** conduce y avanza las diapositivas.
- **Segundo presentador:** hace de comprador en las objeciones (16) y toma el relevo si falla algo.
- **Chat:** responde, comparte enlaces y anota a quien escriba PILOTO.
- **Técnico:** sala, grabación, demostración y video de respaldo.
- **Ventas:** contacta el mismo día, en horario legal, a quien pidió el piloto.

## Correos (salen solos)
| Cuándo | A quién |
|---|---|
| Al inscribirse | Todos |
| 24 horas antes del día 1 | Inscritos con más de un día de anticipación |
| 1 hora antes de cada día | Todos |
| 2 horas después del día 2, con el enlace del piloto | Solo quien marcó que acepta contacto comercial |

Quien responda BAJA: poner `baja = true` en su fila de `inscripciones_webinar`.
Si el servidor no responde o falta la migración, la página guarda a la persona en `solicitudes_demo` con el problema «Inscripción al webinar enero-2027». **Esas personas no reciben correos automáticos**: hay que revisarlas y escribirles a mano.

## Para publicarlo (en orden)
1. Confirmar la fecha. Si cambia: `frontend/public/webinar/config.js` y `DIAS` en `backend/api/webinar.py` (una prueba avisa si no coinciden).
2. Correr `supabase/migrations/20261224150000_inscripciones_webinar.sql` en Supabase.
3. Mezclar el PR. Vercel publica la página; en Render hay que hacer Manual Deploy.
4. En Render, crear `WEBINAR_SALA_URL` con el enlace de la sala (empieza por `https://`).
5. En Vercel, proyecto de la landing: agregar el dominio `webinar.machea.co` y crear en el DNS el registro que Vercel indique.
6. Inscribirse con un correo propio y comprobar que llega la confirmación.
7. Confirmar que el cron de `/api/captacion/cola` está activo: ese mismo mueve los recordatorios.

## Lista del día
- [ ] Una hora antes: demostración completa de principio a fin.
- [ ] Video de la demostración abierto en otra pestaña.
- [ ] Copia sin internet abierta en un segundo computador.
- [ ] Notificaciones apagadas y cargador conectado.
- [ ] Grabación encendida, y avisar al público que se graba.
- [ ] Voluntario de la demostración: acepta en voz alta recibir la llamada.

**Si falla:** la página → copia sin internet. La llamada → video. El internet del presentador → sigue el segundo presentador.

## Textos para invitar por WhatsApp
Solo a contactos que ya autorizaron recibir mensajes.

> Hola, [nombre]. El 20 y 21 de enero hacemos un webinar gratis para inmobiliarias y constructoras: cómo atender, confirmar y recuperar leads con IA. Son dos sesiones de 75 minutos. ¿Te aparto un cupo? machea.co/webinar

> [Nombre], mañana a las 10:00 a. m. empezamos. Una prueba rápida antes: deja tus datos en tu propio anuncio y mide cuánto tardan en contactarte. Con eso abrimos.

## Qué medir
Inscritos por sector (`GET /api/webinar/resumen`), asistentes de cada día, pilotos pedidos y pilotos iniciados.

## Por confirmar
Fecha y hora, presentadores, plataforma de la sala y, con ventas, el reparto de los 25 días de la diapositiva 22.
