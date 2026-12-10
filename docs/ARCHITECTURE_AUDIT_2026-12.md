# Auditoría arquitectónica — Data Analyzer

Fecha: 2026-12-02  
Rama auditada: `architecture/modular-refactor`  
Commit de referencia: `251062f1a6fcb12464d661cb7ab5676bbb153bc5`  
Alcance: frontend del análisis manual GEANT4/neutrones, contratos de datos, simulador demostrativo, pruebas y convivencia con la aplicación heredada.

## Resumen ejecutivo

La rama ya contiene una primera separación por módulos (`data`, `io`, `simulation`, `analysis`, `ui`, `ai-core`) y un modelo canónico común. No es todavía una arquitectura completamente desacoplada: el flujo nuevo coexiste con un frontend heredado, hay más de un almacén de estado y algunos componentes de interfaz invocan directamente servicios de dominio.

La auditoría se ha centrado en errores verificables y correcciones de bajo riesgo. No se ha realizado una reescritura global ni se ha conectado IA, backend de análisis ni proveedores externos.

## Hallazgos

| ID | Severidad | Hallazgo | Acción |
|---|---|---|---|
| ARC-01 | Alta | El frontend heredado (`assets/legacy-app.js`) sigue siendo un módulo monolítico y coexiste con la nueva aplicación modular. | Documentado como límite de migración; no se elimina para evitar regresiones en módulos ajenos al gráfico GEANT4. |
| ARC-02 | Alta | `DataStore` y `DataSourceManager` mantienen almacenes distintos. El flujo de neutrones usa el segundo; el primero permanece expuesto como puente de compatibilidad. | Documentado; la consolidación requiere auditar todos los consumidores del frontend heredado antes de retirar el almacén anterior. |
| ARC-03 | Alta | Los paneles UI conocen e invocan `DataSourceManager`, por lo que presentación y coordinación de casos de uso no están totalmente separadas. | Documentado como refactor pendiente; se conserva la API actual para no romper los tres orígenes de datos. |
| ARC-04 | Media | El mapeo GEANT4 permitía seleccionar la misma columna como energía e identificador de evento; identificadores vacíos podían agrupar pasos sin identidad. | Corregido en `extractEnergies`; se añadieron pruebas de regresión. |
| ARC-05 | Media | La simulación demostrativa presentaba parámetros y limitaciones en un bloque compacto, sin explicar suficientemente el origen de los datos ni un recorrido de uso. | Corregido: contexto visual, procedencia, ecuaciones, guía de uso y ejemplo resuelto independiente. |
| ARC-06 | Media | El ejemplo CSV de `docs/examples` puede confundirse con una salida real de GEANT4 por su cabecera compatible. | El nombre y la arquitectura lo identifican como ejemplo sintético; la interfaz nueva advierte explícitamente que la simulación demostrativa no es GEANT4. Mantener esta advertencia en futuras muestras. |
| ARC-07 | Media | El gráfico depende de Plotly servido desde CDN; los cálculos pueden ejecutarse sin conexión, pero no el renderizado. | Documentado como dependencia externa pendiente de adaptador/estrategia de empaquetado. |
| ARC-08 | Media | `DataSourceManager` conserva conjuntos solo en memoria y el estado de análisis no es un proyecto persistente reproducible tras recargar. | Documentado como decisión pendiente; no se introduce persistencia prematura antes de definir el contrato de proyecto. |
| ARC-09 | Media | El contrato canónico está especializado en una energía por evento y no representa aún peso estadístico, detector, geometría ni múltiples magnitudes. | Se mantiene explícitamente limitado al caso de uso actual; ampliar el esquema requiere versionado y migración deliberados. |
| ARC-10 | Baja | La verificación de sintaxis del paquete cubría solo una lista parcial de módulos. | Corregido: `npm run check` recorre ahora todos los archivos JavaScript de `src/` y `assets/`. |

## Correcciones aplicadas en esta iteración

### Validación GEANT4
- Rechazar que `eventColumn` y `energyColumn` sean el mismo índice.
- Rechazar identificadores de evento vacíos antes de agregar depósitos.
- Añadir pruebas de regresión para ambos casos.

### Simulación demostrativa
- Separar visualmente el contexto físico, los parámetros, las acciones y la guía.
- Explicar el sistema representado (neutrones monoenergéticos sobre polietileno), las hipótesis simplificadoras y el origen pseudoaleatorio de los valores.
- Mostrar las ecuaciones del modelo: (N_H=2\rho N_A/M_{CH_2}), (Sigma=N_H\sigma_{np}), (P=1-e^{-\Sigma t}) y (E_{dep}=E_0U) si hay interacción; cero en caso contrario.
- Aclarar que el resultado no es dato experimental ni salida de GEANT4.
- Incorporar una guía operativa y un ejemplo numérico resuelto separado de los datos que genera el simulador.

### Ejemplo resuelto incluido en la guía

Para diez eventos con depósitos (MeV) (0,0,0,0.2,0.4,0.6,0.8,1.0,0,0):
- (N=10), (k=5), (f=k/N=0.50).
- (E_{media}=\sum E_i/N=3.0/10=0.30\;MeV).
- Sobre los cinco depósitos positivos, mediana (=0.60\;MeV).
- Con cuantiles tipo 7, (P95=0.96\;MeV), (Q1=0.40\;MeV), (Q3=0.80\;MeV) e (IQR=0.40\;MeV).

Este ejemplo es didáctico y no es la muestra de prueba del simulador.

## Arquitectura objetivo y reglas de dependencia

1. **Presentation:** DOM/controles/representación; no calcula estadísticas ni interpreta archivos.
2. **Application:** casos de uso (importar, validar, ejecutar análisis, exportar), coordinación y estado del workspace.
3. **Domain:** modelo canónico, unidades, invariantes y contratos independientes del navegador.
4. **Infrastructure:** parser GEANT4/CSV, almacenamiento, CDN/adaptadores y exportadores.
5. **Scientific services:** simulación, estadística y construcción de especificaciones de figura, expuestos mediante interfaces.

Dirección de dependencias deseada: Presentation → Application → Domain. Infrastructure implementa puertos definidos por Application/Domain. El dominio no importa DOM, Plotly, almacenamiento ni proveedores de IA.

## Límites que permanecen abiertos (no declararlos resueltos)

- Migración gradual de `legacy-app.js` a módulos sin cambiar el comportamiento de File Explorer y otros módulos.
- Consolidación de `DataStore` y `DataSourceManager`.
- Introducción de una fachada/casos de uso para eliminar llamadas directas desde UI a `DataSourceManager`.
- Persistencia versionada de proyectos y configuraciones.
- Estrategia offline para Plotly y otros recursos externos.
- Parser CSV robusto frente a campos entrecomillados y formatos más amplios.
- Soporte futuro para ROOT/HDF5/columnas vectoriales/pesos de eventos, solo tras especificación independiente.
- Pruebas de navegador reales y validación con un archivo de salida GEANT4 auténtico proporcionado por el usuario.

## Criterio de aceptación de esta auditoría

La arquitectura no debe marcarse como «finalizada» solo porque los módulos existan. Se considerará estabilizada cuando las dependencias estén verificadas automáticamente, los contratos estén versionados, los casos de uso puedan probarse sin DOM, el estado del proyecto sea reproducible y el flujo completo pase pruebas de navegador con datos de referencia.

## Estado de verificación

Durante la primera ejecución, CI detectó un cierre de paréntesis incorrecto en el nuevo panel y dos fixtures de prueba con saltos de línea mal escapados. Ambos problemas se corrigieron en commits posteriores; el nuevo CI se está ejecutando sobre el último commit. Las modificaciones se han subido a la rama de desarrollo. La publicación debe verificarse en GitHub Actions antes de considerar desplegada la interfaz. No se ha modificado `main`.
