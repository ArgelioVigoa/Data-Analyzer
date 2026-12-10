# Despliegue del backend y conexión con Kaggle

Esta guía corresponde exclusivamente a la rama `architecture/modular-refactor`. No se debe desplegar desde `main` ni fusionar ramas como parte de este procedimiento.

## Estado y alcance

El backend ya contiene:
- API autenticada para crear y consultar trabajos (`/api/v1/jobs`).
- Adaptador Kaggle CLI (`app/compute/kaggle_provider.py`).
- Prueba de conexión (`POST /api/v1/compute/providers/kaggle/test`).
- Tipos de trabajo de prueba permitidos: `monte_carlo_pi` y `descriptive_statistics`.

Esto todavía no convierte todos los módulos del frontend en ejecuciones remotas ni implementa transporte neutrónico/OpenMC. La primera prueba remota es un trabajo acotado de Monte Carlo para estimar pi.

## 1. Preparar PostgreSQL gratuito

El backend en modo producción rechaza SQLite porque el disco de un servicio Render Free es efímero. Se necesita PostgreSQL externo.

Si se utiliza un proyecto Supabase Free existente:
1. Abrir el proyecto en Supabase.
2. Seleccionar **Connect**.
3. Elegir **Session pooler** (no Transaction pooler) para un backend persistente como este servicio.
4. Copiar la cadena PostgreSQL y sustituir el marcador de contraseña por la contraseña real de la base de datos.
5. Añadir `?sslmode=require` al final si la cadena todavía no contiene parámetros SSL.
6. Mantener esa cadena privada: contiene la contraseña de la base de datos.

Supabase Free ofrece almacenamiento limitado y puede pausar proyectos con poca actividad durante siete días. No es almacenamiento con garantía de disponibilidad.

Alternativa de prueba: Render Free Postgres, pero caduca a los 30 días. No utilizarlo como almacenamiento duradero.

## 2. Crear el servicio en Render desde la rama correcta

1. Abrir https://dashboard.render.com/ e iniciar sesión.
2. Seleccionar **New** y después **Blueprint**.
3. Conectar el repositorio `ArgelioVigoa/Data-Analyzer`.
4. Seleccionar explícitamente la rama `architecture/modular-refactor`.
5. Usar el archivo Blueprint raíz `render.yaml`.
6. Revisar que el servicio se llame `data-analyzer-api`, que el directorio raíz sea `backend` y que el plan sea **Free**.
7. Cuando Render solicite variables manuales, introducir:
   - `DATABASE_URL`: cadena de conexión PostgreSQL del paso 1.
   - `KAGGLE_USERNAME`: nombre de usuario de Kaggle, no el correo.
   - `KAGGLE_API_TOKEN`: token API privado generado en Kaggle.
8. No escribir el token en el repositorio, en archivos del frontend, en commits ni en conversaciones.
9. Confirmar la creación y esperar a que el primer despliegue termine.

El Blueprint genera `JWT_SECRET_KEY` automáticamente. No reemplazarlo por un valor público o fijo.

## 3. Verificar el backend

Abrir la URL pública que Render asigna al servicio:
- `https://<servicio>.onrender.com/health`: debe devolver estado OK y base de datos conectada.
- `https://<servicio>.onrender.com/docs`: abre Swagger, la interfaz para probar la API.

Si Render Free estaba dormido, la primera petición puede tardar alrededor de un minuto. No significa necesariamente que el despliegue haya fallado.

## 4. Verificar las credenciales Kaggle

En Swagger:
1. Registrar una cuenta de Data Analyzer con `POST /api/v1/auth/register`, si todavía no existe.
2. Obtener el token de sesión con `POST /api/v1/auth/token`. En Swagger, pulsar **Authorize** y utilizar las credenciales de Data Analyzer.
3. Ejecutar `GET /api/v1/compute/providers`.
4. Confirmar que el proveedor Kaggle muestra `configured: true`, `username_configured: true` y `token_configured: true`.
5. Ejecutar `POST /api/v1/compute/providers/kaggle/test`. Debe responder con `ok: true` y `connection: authenticated`.

La respuesta de autenticación solo confirma que el backend puede comunicarse con Kaggle. No prueba todavía una ejecución de kernel.

## 5. Ejecutar el primer trabajo remoto

Usar `POST /api/v1/jobs` con este cuerpo:

```json
{
  "job_type": "monte_carlo_pi",
  "execution_provider": "kaggle",
  "payload": {
    "samples": 100000,
    "seed": 42
  }
}
```

La respuesta incluye el identificador del trabajo y la referencia del kernel remoto. Consultar `GET /api/v1/jobs/{job_id}` hasta que el estado sea `completed`. El resultado debe identificar `execution_engine: kaggle-kernel`.

Esta prueba verifica el trayecto backend → Kaggle → resultados → backend. No es una simulación de física nuclear.

## 6. Limitaciones conocidas

- Render Free suspende el servicio web tras 15 minutos sin tráfico; la siguiente petición puede tardar cerca de un minuto en reactivarlo.
- El sistema de archivos local de Render Free es efímero. Los datos persistentes deben residir en PostgreSQL u otro almacenamiento externo.
- Supabase Free puede pausar el proyecto por inactividad; Render Free Postgres caduca a los 30 días.
- Kaggle ejecuta notebooks por trabajos y no es un servidor HTTP permanente. No enviar trabajos grandes hasta verificar límites, cuotas y tiempos.
- El endpoint de envío actual llama a Kaggle CLI durante la petición HTTP. Para cargas largas o producción convendrá separar el envío en un worker/cola persistente.
- Los tipos permitidos actualmente son solo `monte_carlo_pi` y `descriptive_statistics`. OpenMC/transporte neutrónico y la conexión de todos los módulos frontend siguen pendientes.

## 7. Diagnóstico rápido

- Error en el build: revisar **Logs → Deploy** en Render.
- `/health` devuelve error de base de datos: revisar `DATABASE_URL`, contraseña, SSL y que se haya elegido Session pooler.
- Proveedor `configured: false`: revisar nombres exactos de las variables de entorno.
- Prueba Kaggle devuelve error de autenticación: comprobar que el token no haya sido revocado y volver a introducirlo desde Render Environment.
- Kernel falla: abrir la referencia privada del kernel en Kaggle y revisar sus logs.

Nunca copiar valores secretos en incidencias, capturas públicas o GitHub.
