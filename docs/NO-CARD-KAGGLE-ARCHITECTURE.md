# Data Analyzer — arquitectura sin tarjeta para ejecución en Kaggle

Estado: **andamiaje de arquitectura preparado; despliegue y ejecución real pendientes de configuración y prueba**.
Rama: `architecture/modular-refactor`. No modificar ni fusionar a `main` sin autorización.

## Diseño

Data Analyzer (GitHub Pages) → Supabase Auth → Supabase Edge Function → GitHub Actions → Kaggle Kernels. Supabase guarda la cola y los resultados; GitHub Actions coordina el trabajo y Kaggle realiza el cálculo. Render queda fuera del diseño.

## Archivos añadidos

- `supabase/migrations/202612090001_create_computation_jobs.sql`: tabla de trabajos, índices y Row Level Security (RLS). Los usuarios solo leen sus propios trabajos.
- `supabase/functions/data-analyzer/index.ts`: valida el JWT de Supabase Auth, valida los parámetros permitidos, crea el trabajo y solicita el workflow de GitHub.
- `.github/workflows/kaggle-worker.yml`: trabajador remoto que se ejecuta bajo demanda.
- `backend/scripts/kaggle_actions_worker.py`: obtiene el trabajo de Supabase, reutiliza el adaptador Kaggle existente, espera el kernel y guarda el resultado.
- `src/services/supabase-jobs-client.js`: adaptador de navegador para enviar trabajos y leer resultados.
- `.github/workflows/deploy-supabase-function.yml`: despliega la Edge Function desde la rama de desarrollo.

El payload científico se almacena primero en Supabase. GitHub recibe solo el UUID y el tipo de trabajo; el runner recupera los parámetros mediante una clave service-role. Así no se exponen parámetros grandes en los inputs del workflow.

## Secretos pendientes

En GitHub → Settings → Secrets and variables → Actions, crear estos Repository secrets:

- `SUPABASE_ACCESS_TOKEN`: token de acceso de Supabase para desplegar la función.
- `SUPABASE_PROJECT_ID`: project reference de Supabase (no la URL).
- `SUPABASE_URL`: URL del proyecto.
- `SUPABASE_SERVICE_ROLE_KEY`: clave de servidor, nunca para el navegador.
- `KAGGLE_USERNAME`: nombre de usuario de Kaggle.
- `KAGGLE_API_TOKEN`: token privado de Kaggle.

En Supabase → Edge Functions → Secrets, configurar:

- `DATA_ANALYZER_GITHUB_TOKEN`: Fine-grained GitHub token con permiso Actions: write limitado a este repositorio.
- `DATA_ANALYZER_GITHUB_REPOSITORY`: `ArgelioVigoa/Data-Analyzer`.
- `DATA_ANALYZER_GITHUB_WORKFLOW`: `kaggle-worker.yml`.
- `DATA_ANALYZER_GITHUB_REF`: `architecture/modular-refactor`.

Supabase inyecta `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` en el entorno de Edge Functions. No introducir ninguna clave privada en HTML, JavaScript del navegador ni commits.

## Configuración inicial

1. En Supabase → SQL Editor, ejecutar el contenido de `supabase/migrations/202612090001_create_computation_jobs.sql`.
2. En Supabase → Authentication → Providers, habilitar Email y crear un usuario de prueba.
3. Añadir los cuatro secretos `DATA_ANALYZER_*` en Edge Functions → Secrets.
4. Añadir los seis Repository secrets en GitHub Actions.
5. Cambiar el despliegue de la Edge Function mediante el workflow de GitHub, una vez añadidos `SUPABASE_ACCESS_TOKEN` y `SUPABASE_PROJECT_ID`.
6. Configurar la rama por defecto del repositorio como se explica en la siguiente sección.

## Condición crítica: rama por defecto de GitHub

GitHub solo permite disparar un workflow mediante `workflow_dispatch` si el archivo de workflow existe en la rama por defecto. `kaggle-worker.yml` está en `architecture/modular-refactor`; por tanto, el disparo remoto no funcionará mientras esa rama no sea la predeterminada o el workflow no se incorpore a la rama predeterminada.

Para respetar la instrucción de no modificar `main`, la opción sin merge es cambiar GitHub → Settings → General → Default branch a `architecture/modular-refactor`. Esto cambia la configuración del repositorio, no el contenido de `main`. No se ha realizado ese cambio automáticamente.

Los runners estándar de GitHub Actions son gratuitos para repositorios públicos. En repositorios privados se aplican los minutos incluidos y límites del plan. No se promete ejecución ilimitada.

## Límites y seguridad

- Solo están permitidos `monte_carlo_pi` y `descriptive_statistics` en esta primera etapa.
- No se ejecuta Python arbitrario enviado por el usuario.
- RLS limita la lectura de trabajos al propietario.
- Las claves service-role, GitHub y Kaggle nunca se envían al navegador.
- El adaptador Kaggle crea kernels privados y sin Internet.
- No están implementados todavía cancelación, cuotas por usuario, concurrencia global, reintentos ni limpieza de kernels.
- El inicio de sesión actual del frontend todavía usa el JWT propio de FastAPI. La integración de Supabase Auth en las pantallas y la conexión del panel de trabajos son una fase posterior; el adaptador de trabajos ya está creado, pero no se declara conectado a toda la interfaz.
- Los módulos de análisis existentes no se redirigen automáticamente a Kaggle. Cada algoritmo deberá convertirse en una tarea permitida e integrarse explícitamente.

## Criterios para declarar la conexión funcional

1. Migración SQL aplicada y RLS verificado.
2. Edge Function desplegada y rechaza llamadas sin sesión.
3. GitHub Actions recibe el workflow dispatch.
4. Kaggle CLI autentica con las credenciales de GitHub Secrets.
5. Un kernel privado completa una tarea y genera `result.json`.
6. El runner persiste el resultado en Supabase y el usuario puede leerlo.
7. CI y pruebas del worker pasan.

Hasta entonces, el estado es **arquitectura preparada en código; todavía no desplegada ni verificada de extremo a extremo**.