title: Seguridad y datos personales
description: Cómo protegemos las señales entrantes y los datos de las personas.

# Seguridad y datos personales

Cada señal que entra trae datos de una persona real. Estas reglas aplican a **todas** las puertas.

## 1. Verificar quién llama

Ningún endpoint que cambie datos queda abierto. Cada puerta usa el mecanismo que le corresponde:

| Puerta | Cómo se verifica |
|---|---|
| Webhooks de Meta | Firma `X-Hub-Signature-256` (HMAC-SHA256 del cuerpo crudo con el App Secret) y `hub.verify_token` |
| Webhooks de Dapta | Secreto `?k=` de 24+ caracteres, comparado en tiempo constante |
| Servicio a servicio (backend ↔ CRM) | Cabecera `X-Machea-Secreto` con secreto compartido de 24+ caracteres |
| Cron de la bandeja | `Authorization: Bearer CRON_SECRET` |
| Formularios públicos | Mismo origen + topes por conexión + señuelo anti-bots |

Dos hábitos comunes: **una ruta sin su secreto configurado se apaga** (`404` o `503`), y las comparaciones de secretos usan **tiempo constante** para que no se puedan adivinar midiendo tiempos.

## 2. Datos mínimos y enmascarados

- Los **logs** nunca llevan teléfonos, correos ni textos de conversaciones completos; se enmascaran (`...4567`).
- La **lista de exclusión** guarda solo los últimos 10 dígitos, sin nombre.
- Las IP no se guardan en claro: se usa su **huella (hash)** para contar los topes.
- Los **tokens de las empresas** (WhatsApp, páginas de Meta, Pixel) se guardan **cifrados** y no se devuelven al navegador.
- A Meta se le envían teléfonos y correos **solo con SHA-256**.

## 3. Aislamiento entre empresas

Cada empresa ve solo lo suyo. Hoy el aislamiento se hace **en la aplicación**: cada consulta lleva el `empresaId` de la persona que la hace, y los leads se procesan siempre dentro de un contexto de empresa (`conEmpresa`). Todo lo que se guarda por empresa lleva su `empresaId`.

!!! warning "Pendiente de endurecer"
    El aislamiento no se apoya todavía en reglas a nivel de base de datos (*row level security*). Es una mejora deseable antes de escalar a muchos clientes.

## 4. Protección contra abuso

- **Topes** por conexión, por correo y globales en las rutas públicas.
- **Señuelo** (`website`): un campo invisible que un humano no llena; si viene lleno, se ignora sin avisar.
- **SSRF**: cuando Machea lee el sitio que escribió una persona, usa una descarga blindada que no puede apuntar a servidores internos.
- **Tamaño máximo** de los cuerpos (64 KB en el quiz).
- **Sin caché** en las respuestas que llevan datos.

## 5. Datos personales y contacto

Colombia exige tratar los datos con autorización previa, expresa e informada (**Ley 1581 de 2012**, Habeas Data) y regula el contacto comercial (**Ley 2300 de 2023**).

| Regla | Cómo la cumplimos |
|---|---|
| Autorización antes de guardar | El lead **no se guarda** sin `autorizacion` (versión, texto y fecha) |
| Horario de contacto | Lunes a viernes 7:00–19:00, sábados 8:00–15:00; nunca domingos ni festivos (`api/horario.py`). Camila usa uno más estricto |
| Salida fácil | Lista de exclusión; quien pide no ser contactado no recibe más llamadas ni mensajes |
| Responsable y encargado | Cada empresa es **responsable** de sus datos; Machea es **encargado**. Requiere contrato de encargo de tratamiento (tarea de Carlos) |
| Datos mínimos | Solo lo necesario para atender el interés de compra |

!!! note "Esto no es asesoría legal"
    Estas páginas describen cómo está construido el sistema, no reemplazan la revisión legal. Los textos de autorización, el contrato de encargo y la presentación de los agentes («de la empresa» frente a «con tecnología de Machea») los revisa Carlos.

## 6. Qué hacer si se filtra algo

1. **Rotar** el secreto afectado (ver [Variables de entorno](variables.html)).
2. **Revisar** los registros de acceso de la ventana afectada.
3. Si hubo datos personales de personas, avisar a la empresa responsable y evaluar el reporte a la **Superintendencia de Industria y Comercio** (SIC).
4. Dejar constancia en la tarea de ClickUp correspondiente.
