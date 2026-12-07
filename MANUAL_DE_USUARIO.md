# Manual de Usuario — Sistema de Gestión Integral del Conservatorio (Núcleo Los Teques)

**Institución:** Sistema Nacional de Orquestas y Coros Juveniles e Infantiles de Venezuela — Núcleo Los Teques  
**Versión del sistema:** 1.0  
**Fecha:** Noviembre 2026  

---

## 1. Introducción y Objetivo del Sistema

El **Sistema de Gestión Integral del Núcleo Los Teques** es una aplicación web diseñada para centralizar y simplificar la operación administrativa y académica del conservatorio, tanto para el programa **orquestal** como para el **coral**.

### Funcionalidades principales
- **Gestión de Usuarios y Pre-Registro por Cédula:** administración de cuentas, roles, asignación a agrupaciones musicales y activación segura sin contraseñas iniciales compartidas.
- **Control de Asistencia:** registro masivo por agrupación y fecha, historial individual para el alumno, alertas automáticas por riesgo de inasistencia (umbral del 25%) y exportación a CSV.
- **Biblioteca Virtual de Partituras:** carga, catalogación, búsqueda por múltiples filtros, previsualización integrada y descarga de partituras en formato PDF.
- **Cronograma Activo:** programación de ensayos, conciertos, clases, talleres y pautas extras, con cartelera de avisos destacados para eventos próximos (48 horas).
- **Admisiones y Audiciones:** creación y control de convocatorias, registro de aspirantes, programación de audiciones, matriz de evaluación interna para jurados y registro de decisión final.

> **Alcance de la versión 1.0:**
> - Los usuarios gestionan la recuperación de su contraseña mediante su correo electrónico registrado.
> - **No existen calificaciones académicas públicas.** Los puntajes asignados por el jurado (máximo 50 puntos) son estrictamente un **insumo interno** del proceso de admisión; al aspirante únicamente se le comunica el estado final (`pendiente`, `admitido`, `no_admitido` o `en_espera`).

---

## 2. Requisitos e Inicio del Sistema

### 2.1 Requisitos mínimos
- Navegador web actualizado (Mozilla Firefox, Google Chrome o Microsoft Edge).
- Resolución adaptable: funciona en computadoras de escritorio, laptops y dispositivos móviles (menú lateral plegable).

### 2.2 Arranque local en la laptop (comando rápido)
Para iniciar el sistema en el equipo local tras encender o reiniciar la laptop, abra la terminal y ejecute:

```bash
conservatorio
```

Este comando inicia automáticamente el servidor local en `http://localhost:5000`, verifica la base de datos y abre el sistema directamente en Google Chrome (incluso si el servidor ya estaba encendido).

Comandos auxiliares disponibles:
- `conservatorio status` — verifica si el servidor está en ejecución.
- `conservatorio stop` — detiene el servidor de forma segura.
- `conservatorio logs` — muestra el registro técnico de eventos del servidor.

### 2.3 Tema visual (Claro / Oscuro)
En la barra superior derecha de todas las pantallas (Inicio, Acceso y Dashboard) encontrará el botón con el ícono de **Luna / Sol** (`Oscuro` / `Claro`) para alternar el modo visual. La preferencia se guarda automáticamente en el navegador.

---

## 3. Roles y Permisos del Sistema

El sistema aplica control de acceso basado en roles (**RBAC**). Al iniciar sesión, la barra lateral muestra únicamente los módulos autorizados para el rol del usuario:

| Rol | Dashboard Inicio | Gestión de Usuarios | Control de Asistencia | Biblioteca de Partituras | Cronograma | Admisiones y Audiciones |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Administrador (`admin`)** | Completo | Completo (crear, asignar, activar/desactivar) | Tomar asistencia, reportes y CSV | Ver, descargar, previsualizar, subir y eliminar | Ver, crear, editar y eliminar | Completo (convocatorias, aspirantes, programar, puntuar, decidir) |
| **Secretaría (`secretaria`)** | — | Completo (crear, asignar, activar/desactivar) | Tomar asistencia, reportes y CSV | Ver, descargar, previsualizar, subir y eliminar | Ver, crear, editar y eliminar | Ver convocatorias, crear aspirantes, ver expedientes y emitir decisión final |
| **Profesor (`profesor`)** | — | — | Tomar asistencia, reportes y CSV | Ver, descargar, previsualizar, subir y eliminar | Ver, crear, editar y eliminar | — *(puede registrar aspirantes vía API/permiso interno)* |
| **Jurado (`jurado`)** | — | — | — | — | — | Ver convocatorias, consultar expedientes y evaluar con la matriz del jurado |
| **Alumno (`alumno`)** | — | — | Ver su récord personal e historial | Ver, filtrar, previsualizar y descargar PDFs | Ver avisos y cronograma (solo lectura) | — |

---

## 4. Acceso al Sistema y Gestión de Cuenta

Al abrir la dirección del sistema (`http://localhost:5000`) se muestra la **Página Principal** informativa del Núcleo Los Teques. Haga clic en el botón **Iniciar sesión** en la barra superior para ingresar a la pantalla de acceso (`/login`), que cuenta con tres pestañas:

### 4.1 Iniciar Sesión
1. Seleccione la pestaña **Iniciar Sesión**.
2. Ingrese su **Cédula de Identidad** (ejemplo: `V-12345678`).
3. Ingrese su **Contraseña** (puede pulsar el ícono del ojo para mostrarla u ocultarla).
4. Haga clic en **Ingresar**. Será redirigido automáticamente al panel principal (`/dashboard`).

> Si intenta iniciar sesión con una cuenta pre-registrada que aún no tiene contraseña configurada, el sistema lo detectará automáticamente y lo llevará a la pestaña de **Activar Cuenta por Cédula**.

### 4.2 Activar Cuenta por Cédula (Primer Ingreso)
Cuando el Administrador o Secretaría pre-registra a un usuario sin contraseña inicial, el usuario debe activar su cuenta así:
1. En la pantalla de acceso, abra la pestaña **Activar Cuenta por Cédula**.
2. **Paso 1:** Ingrese su número de cédula y pulse **Verificar Cédula**.
3. **Paso 2:** Si la cédula está pendiente de activación, complete:
   - **Email de pre-registro:** debe coincidir exactamente con el correo registrado por administración.
   - **Nueva Contraseña:** mínimo 8 caracteres, incluyendo al menos una letra y un número.
   - **Confirmar Contraseña:** el indicador en pantalla confirma en tiempo real si ambas coinciden.
4. Pulse **Registrar Contraseña y Entrar**. La cuenta quedará activa y accederá directamente al panel.

### 4.3 Recuperar Contraseña ("Olvidé mi clave")
1. Seleccione la pestaña **Olvidé mi clave**.
2. Ingrese su **cédula o correo electrónico** y pulse **Enviar código**.
3. El sistema genera un **código de 6 dígitos** con validez de **15 minutos** enviado al correo registrado.
4. Ingrese el código recibido, escriba su nueva contraseña (mínimo 8 caracteres, letra y número), confírmela y pulse **Cambiar contraseña**.

> **Nota operativa:** Si el servidor no tiene correo SMTP configurado (por ejemplo, en demostración local), la alternativa es solicitar al Administrador o Secretaría un restablecimiento asistido presencial.

### 4.4 Cambiar Contraseña y Cerrar Sesión
- **Cambiar contraseña:** dentro del Dashboard, haga clic en **Clave** (barra superior derecha). Ingrese su contraseña actual/temporal, la nueva contraseña y su confirmación, luego pulse **Guardar**. Si ingresó con una contraseña temporal obligatoria, el sistema bloqueará las demás operaciones hasta completar este cambio.
- **Cerrar sesión:** haga clic en **Salir** en la esquina superior derecha. Esto invalida el token de sesión de forma inmediata y lo devuelve a la pantalla de acceso.

---

## 5. Guía Paso a Paso por Módulo

### 5.1 Dashboard de Administración (`Inicio`)
*Disponible para: **Administrador**.*

Es la pantalla de bienvenida para el administrador y presenta cuatro tarjetas de resumen en tiempo real:
1. **Usuarios Registrados:** total de cuentas registradas en la plataforma.
2. **Agrupaciones Activas:** número de orquestas, coros o bandas habilitadas.
3. **Asistencia Global (%):** porcentaje consolidado de asistencia en el núcleo.
4. **Postulaciones Pendientes:** cantidad de aspirantes en proceso de admisión sin decisión final.

---

### 5.2 Gestión Integral de Usuarios
*Disponible para: **Administrador** y **Secretaría**.*

Permite administrar todo el directorio de músicos, docentes, jurados y personal administrativo.

#### Buscar y filtrar usuarios
- Utilice el campo de búsqueda para filtrar en tiempo real por **cédula, nombre o correo**.
- Combine con los selectores desplegables de **Rol** (`Alumnos`, `Profesores`, `Secretaría`, `Jurados`, `Administradores`) y **Estado Contraseña** (`Pendiente Activación` o `Clave Configurada`).
- Si existen más de 50 usuarios, utilice los botones **◀ Anterior** y **Siguiente ▶** al final de la tabla.

#### Pre-registrar o crear un nuevo usuario
1. Haga clic en el botón **Pre-Registrar por Cédula**.
2. Complete los campos obligatorios: **Cédula de Identidad**, **Rol del Usuario**, **Nombre**, **Apellido** y **Correo Electrónico**.
3. Si el rol elegido es **Alumno / Músico**, aparecerá una sección opcional para indicar **Teléfono** y **Nombre Representante**.
4. **Contraseña:**
   - *Recomendado (por defecto):* deje desmarcada la casilla de contraseña inicial para que el usuario cree su propia clave privada mediante su cédula y correo.
   - *Opcional:* marque *"Definir contraseña inicial en este momento"* e ingrese contraseña y confirmación.
5. Pulse **Completar Registro**.

#### Asignar a una agrupación musical
1. En la fila del usuario, haga clic en **Agrupación** (`🔗`).
2. Seleccione la agrupación deseada (por ejemplo, *Coro Juvenil Los Teques*, *Orquesta Sinfónica Infantil* o *Banda Show Municipal*).
3. Pulse **Asignar**. Un usuario puede pertenecer a varias agrupaciones.

#### Activar o desactivar una cuenta
- Pulse **Desactivar** para suspender el acceso de un usuario sin borrar su historial (borrado lógico). Sus sesiones activas quedan revocadas automáticamente.
- Pulse **Activar** para rehabilitar una cuenta previamente desactivada.

---

### 5.3 Control de Asistencia

#### A) Vista de Profesor, Secretaría y Administrador
1. Seleccione la **Agrupación** y la **Fecha** (por defecto muestra la fecha local actual).
2. Haga clic en **Cargar Lista**. Aparecerá la nómina de alumnos pertenecientes a esa agrupación.
3. Para cada alumno, marque una de las cuatro opciones:
   - **Presente** *(seleccionado por defecto si no había registro previo)*
   - **Ausente**
   - **Justificado**
   - **Retraso**
4. Opcionalmente, escriba un **Motivo / Observación** (hasta 500 caracteres).
5. Haga clic en **Guardar Asistencia**. Aparecerá una notificación confirmando la cantidad de registros guardados.

#### Reporte de agrupación y alertas de riesgo
- Haga clic en **Reporte Agrupación** para visualizar el resumen por alumno: clases totales, % de asistencia, % de inasistencias y **Estado de Riesgo**.
- Si un alumno supera el **25% de inasistencias**, su fila se resalta en rojo con la etiqueta **`⚠️ EN RIESGO DE EXCLUSIÓN`**.
- Haga clic en **Exportar CSV** para descargar el reporte completo de la agrupación en formato compatible con Excel o LibreOffice Calc.

#### B) Vista del Alumno
Al ingresar a **Control de Asistencia**, el alumno visualiza automáticamente **Mi Récord Personal de Asistencia**:
- Cinco tarjetas resumen: **Total Clases**, **Presente**, **Ausente**, **Justificados** y **% Inasistencias**.
- Si supera el 25% de inasistencias, se muestra un banner rojo de advertencia recomendando contactar al profesor.
- Debajo se muestra la tabla **Historial de Fechas** con la fecha, estado y observaciones de cada clase.

---

### 5.4 Biblioteca Virtual de Partituras
*Disponible para: **Administrador**, **Secretaría**, **Profesor** y **Alumno**.*

#### Consultar, previsualizar y descargar partituras (todos los roles)
1. Use cualquiera de los filtros superiores para localizar el material: **Agrupación**, **Instrumento**, **Cátedra**, **Obra** o **Compositor**.
2. En la tabla de resultados, cada partitura ofrece:
   - **Descargar:** guarda el archivo PDF directamente en el dispositivo.
   - **Previsualizar:** abre el PDF dentro de una ventana modal sin salir del sistema. (Pulse `✖` o la tecla `ESC` para cerrar).

#### Subir y eliminar partituras (Profesor, Secretaría y Administrador)
1. Haga clic en **Subir PDF**.
2. Seleccione un archivo en formato **`.pdf`** (tamaño máximo: **10 MB**).
3. Complete el **Título** (obligatorio), **Obra**, **Compositor**, **Cátedra**, **Agrupación** (obligatoria) e **Instrumento Destino** (opcional; dejar en *"Todos los instrumentos"* si aplica a toda la agrupación).
4. Pulse **Subir Partitura**.
5. Para retirar una partitura, haga clic en el ícono de papelera (`🗑️`) en su fila y confirme la eliminación.

---

### 5.5 Cronograma Activo
*Disponible para: **Administrador**, **Secretaría**, **Profesor** y **Alumno**.*

#### Cartelera de alertas y consulta (todos los roles)
- En la parte superior se despliega automáticamente el panel **Avisos Destacados y Próximos Eventos (48h)** con el tipo de actividad, agrupación, fecha/hora, lugar y mensajes de alerta.
- Filtre el listado inferior por **Agrupación** y/o **Tipo de Actividad**: `Ensayo`, `Concierto`, `Clase`, `Taller` o `Pauta Extra`.

#### Programar, editar y eliminar eventos (Profesor, Secretaría y Administrador)
1. Pulse **Programar Evento**.
2. Rellene **Título del Evento**, **Tipo**, **Agrupación**, **Fecha / Hora Inicio**, **Fecha / Hora Fin**, **Lugar / Aula** y **Descripción**.
3. Marque la casilla **"Notificar cambios de hora/lugar en cartelera activa"** si desea destacar un aviso en el banner superior.
4. Pulse **Crear Evento**.
5. Desde la columna **Acciones** de cada evento puede pulsar **Editar** para modificar horarios o lugar, o el ícono de papelera para eliminarlo.

---

### 5.6 Admisiones y Audiciones
*Disponible para: **Administrador**, **Secretaría** y **Jurado**.*

El módulo se organiza en dos pestañas:

#### Pestaña 1: Convocatorias de Admisión
- Muestra el listado de convocatorias registradas con su título, descripción, rango de fechas y estado (`ACTIVA` o `CERRADA`).
- **Crear convocatoria (solo Admin):** pulse **+ Nueva Convocatoria**, ingrese título, fecha de apertura, fecha de cierre y descripción/requisitos, y haga clic en **Abrir Convocatoria**.
- **Abrir / Cerrar convocatoria (solo Admin):** pulse **Cerrar** o **Activar** en la columna Acciones.

#### Pestaña 2: Aspirantes & Matriz de Evaluación
- **Registrar aspirante (`+ Nuevo aspirante`, Admin / Secretaría):** seleccione una convocatoria activa e ingrese nombre, apellido, cédula, correo, teléfono e instrumento postulado.
- **Programar audición (`+ Programar audición`, solo Admin):** seleccione agrupación, lugar, fecha y hora (`HH:MM`) para agendar la sesión de audición.
- **Consultar expediente:** use el selector de convocatoria en la columna izquierda y haga clic sobre cualquier aspirante para abrir su expediente a la derecha.

#### Evaluación interna del jurado (Jurado y Administrador)
Cuando el expediente está en estado **`pendiente`**, aparece la **Evaluación interna del jurado**:
1. Asigne un puntaje de **0 a 10** (admite incrementos de `0.5`) en cada uno de los cinco criterios:
   - **Técnica (0–10)**
   - **Interpretación (0–10)**
   - **Afinación (0–10)**
   - **Ritmo (0–10)**
   - **Presencia (0–10)**
2. El sistema suma automáticamente el **Puntaje interno acumulado (máx. 50 pts)**.
3. Añada **Observaciones del Jurado** y pulse **Guardar Evaluación**.

#### Decisión final de admisión (Administrador y Secretaría)
En el bloque **Decisión final (se comunica al aspirante)** se dispone de los botones:
- **Admitir** (`admitido`)
- **No admitir** (`no_admitido`)
- **En espera** (`en_espera`)
- **Reabrir** (devuelve el expediente a `pendiente` para permitir nuevas evaluaciones)
- **Eliminar expediente** (elimina permanentemente el aspirante y sus evaluaciones)

> Una vez emitida una decisión final distinta de `pendiente`, la evaluación del jurado queda cerrada automáticamente para garantizar la integridad del proceso.

---

## 6. Credenciales de Prueba (Entorno de Demostración)

La base de datos inicial incluye los siguientes usuarios precargados para realizar pruebas y demostraciones de cada rol:

| Rol | Nombre | Cédula | Contraseña | Agrupación asignada |
|---|---|---|---|---|
| **Administrador** | Administrador General | `V-00000001` | `admin123` | Todas (Coro, Orquesta, Banda) |
| **Profesor** | Yared Martínez | `V-12345678` | `prof123` | Coro Juvenil, Orquesta Sinfónica |
| **Secretaría** | María González | `V-23456789` | `prof123` | Banda Show Municipal |
| **Jurado** | Carlos Juez | `V-34567890` | `jurado123` | — |
| **Alumno 1** | Andrea Fernández | `V-28765432` | `alumno123` | Coro Juvenil Los Teques (Voz) |
| **Alumno 2** | José Rivas | `V-29555333` | `alumno123` | Coro Juvenil Los Teques (Voz) |
| **Alumno 3** | Diana Torres | `V-30444444` | `alumno123` | Banda Show Municipal (Percusión) |
| **Alumno 4** | Luis Peña | `V-31111111` | `alumno123` | Orquesta Sinfónica Infantil (Violín, Flauta) |
| **Alumno (Pre-registrado)** | Carlos Mendoza | `V-99999999` | *(Pendiente de activar)* | Email: `carlos.mendoza@correo.com` |

> **Consejo para demostración:** Puede usar la cédula `V-99999999` con el correo `carlos.mendoza@correo.com` en la pestaña **Activar Cuenta por Cédula** para mostrar en vivo el flujo completo de activación de cuenta.

---

## 7. Preguntas Frecuentes y Solución de Problemas

- **Al abrir `http://localhost:5000` el navegador dice que no puede conectar:**  
  Ejecute `conservatorio` en la terminal. Si el problema persiste, revise `conservatorio logs`.
- **Me devuelve a la pantalla de inicio de sesión automáticamente:**  
  El token de acceso dura 2 horas y se renueva automáticamente con el token de refresco (7 días). Si la sesión fue cerrada, revocada o se cambió la contraseña, deberá iniciar sesión nuevamente.
- **Error al subir una partitura:**  
  Verifique que el archivo tenga extensión `.pdf` y no supere los **10 MB**.
- **No aparece el botón "Subir PDF" o "Programar Evento":**  
  Estos botones están restringidos a los roles `profesor`, `secretaria` y `admin`. Los alumnos tienen acceso de solo lectura.
- **No puedo evaluar a un aspirante como jurado:**  
  Verifique que el estado del aspirante sea `pendiente` y que la convocatoria correspondiente esté marcada como `ACTIVA`.
- **Necesito cerrar cualquier ventana modal rápidamente:**  
  Presione la tecla `ESC` o haga clic fuera del recuadro modal.
