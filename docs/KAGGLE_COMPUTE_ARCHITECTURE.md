# Arquitectura de ejecución remota con Kaggle

Estado: proveedor integrado en backend; conexión real pendiente de credenciales y despliegue.
Rama: `architecture/modular-refactor`.

## Propósito

Kaggle es un proveedor de ejecución por trabajos, no el servidor web de Data Analyzer.
El frontend solicita una operación al backend; el backend valida el tipo y los parámetros,
envía un script fijo y privado a Kaggle Kernels y recupera un `result.json`. La interfaz
recibe el resultado mediante la API normal de Data Analyzer.

## Flujo

1. El usuario autenticado solicita `POST /api/v1/jobs` e indica `execution_provider`.
2. Pydantic valida el contrato; el router comprueba límites y la lista permitida.
3. Para `execution_provider="kaggle"`, el backend guarda el trabajo y envía un kernel
   privado único con `kaggle kernels push`. El payload JSON se incorpora como dato
   literal dentro del runner fijo, evitando depender de archivos auxiliares que el
   envío del script no garantice incluir.
4. El backend guarda el identificador remoto dentro de los metadatos internos del trabajo.
5. El cliente consulta `GET /api/v1/jobs/{id}`; el backend pregunta por el estado remoto.
6. Al completarse, el backend descarga y valida `result.json`, y persiste el resultado
   en el registro del trabajo.

## Separación de responsabilidades

- Frontend: formulario, estado visual, consulta de trabajos y visualización de resultados.
- FastAPI: autenticación, validación, límites, propiedad de los trabajos y coordinación.
- Kaggle CLI: autenticación con el token del backend, envío del kernel, consulta y descarga.
- Kernel remoto: únicamente el runner versionado dentro del repositorio y el payload JSON.
- Base de datos: dueño, tipo, estado, parámetros y resultado.

Las tareas pequeñas de presentación, importación y renderizado de gráficos no necesitan
Kaggle. El proveedor se utiliza para cálculos científicos que se hayan implementado
explícitamente como tareas permitidas. No se ejecuta Python arbitrario enviado por el usuario.

## Seguridad

- `KAGGLE_API_TOKEN` y `KAGGLE_USERNAME` solo existen en el entorno del backend.
- El token nunca se devuelve por endpoints ni se escribe en archivos del repositorio.
- El proceso invoca Kaggle CLI con argumentos separados y sin shell.
- Los kernels se crean privados y sin acceso a Internet.
- El runner acepta exclusivamente los tipos `monte_carlo_pi` y
  `descriptive_statistics`; el código fuente no se construye a partir del payload.
- Los trabajos y resultados se consultan con autenticación y aislamiento por propietario.
- La salida descargada debe contener exactamente un `result.json` de hasta 25 MB.

## Configuración

Variables de entorno del backend:

- `KAGGLE_USERNAME`: username público del perfil Kaggle, no el correo.
- `KAGGLE_API_TOKEN`: token generado en Kaggle Settings → API.
- `KAGGLE_CLI_PATH`: opcional; por defecto `kaggle`.
- `KAGGLE_CLI_TIMEOUT_SECONDS`: opcional; por defecto 300.

La dependencia Kaggle CLI se instala desde `backend/requirements.txt`.
No se deben almacenar credenciales en GitHub, JavaScript, notebooks públicos ni en el navegador.

## Endpoints

- `GET /api/v1/compute/providers`: configuración disponible sin exponer secretos.
- `POST /api/v1/compute/providers/kaggle/test`: prueba de autenticación real.
- `POST /api/v1/jobs`: enviar una tarea con `execution_provider="kaggle"`.
- `GET /api/v1/jobs/{id}`: actualizar el estado remoto y recoger el resultado.

## Límites conocidos y trabajo pendiente

1. La conexión real no se puede certificar hasta configurar token y username en un backend
   desplegado y ejecutar el endpoint de prueba.
2. La interfaz todavía no ofrece un panel de conexión ni un selector visual de proveedor;
   el adaptador `BackendClient` ya expone los métodos necesarios.
3. Los tipos de trabajo remotos actuales son pruebas de integración, no simulaciones de
   transporte neutrónico ni OpenMC/Geant4.
4. Cada trabajo crea un kernel privado independiente; hace falta una política de retención
   y limpieza para un uso sostenido.
5. La persistencia de trabajos requiere PostgreSQL en el despliegue, no SQLite efímero.
6. La API debe tener acceso de salida a Kaggle y disponer de tiempo suficiente para enviar
   el kernel. Los límites, cuotas y disponibilidad de Kaggle siguen aplicándose.
7. Antes de abrir el servicio a otros usuarios, añadir cuotas por cuenta, límite global de
   concurrencia, cancelación, reintentos controlados y observabilidad.

## Criterio de aceptación

La integración estará lista para uso real cuando:
- CI pase los tests del adaptador y del ciclo de vida de trabajos;
- el backend desplegado informe Kaggle configurado;
- `POST /api/v1/compute/providers/kaggle/test` devuelva `ok: true`;
- una tarea de prueba termine en Kaggle y su resultado sea recuperado por
  `GET /api/v1/jobs/{id}`;
- el resultado se pueda consumir desde el frontend autenticado.

Hasta entonces, el estado correcto es **integración implementada y preparada; conexión real no verificada**.
