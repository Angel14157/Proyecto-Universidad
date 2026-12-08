/* ─────────────────────────────────────────────────────────────
   5. GESTIÓN Y PRE-REGISTRO DE USUARIOS (ADMIN Y SECRETARÍA)
   ───────────────────────────────────────────────────────────── */
let usuariosGlobalCache = [];
let usuariosTotal = 0;
const PAGE_SIZE_USUARIOS = 50;

async function renderUsuarios(){
    // El shell (filtros) se renderiza UNA vez; loadUsuariosPage solo actualiza
    // tbody/paginación para no destruir el input mientras se escribe.
    document.getElementById('contentBody').innerHTML = `
    <div id="avisoUsuarios"></div>
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:15px;margin-bottom:20px;">
        <div>
            <h3 style="margin:0;font-size:1.4rem;"><i class="fa-solid fa-users-gear" style="color:#009B77;"></i> Gestión y Pre-Registro de Usuarios</h3>
            <span style="color:var(--text-muted);font-size:0.9rem;">Total Registrados: <strong id="conteoUsuarios">… usuarios</strong></span>
        </div>
        <div style="display:flex;gap:10px;">
            <button onclick="mostrarModalCrearUsuario()" class="btn-ui btn-ui-primary">
                <i class="fa-solid fa-id-card"></i> Pre-Registrar por Cédula
            </button>
        </div>
    </div>

    <div class="usuarios-filter-bar">
        <div class="usuarios-filter-search">
            <input type="text" id="busquedaUsuarioInput" class="login-input" placeholder="🔍 Buscar por Cédula, Nombre o Email..." oninput="debouncedLoadUsuarios()" style="margin:0;">
        </div>
        <div class="usuarios-filter-select">
            <select id="filtroRolUsuario" class="login-input" onchange="loadUsuariosPage(1)" style="margin:0;">
                <option value="">-- Todos los Roles --</option>
                <option value="alumno">Alumnos</option>
                <option value="profesor">Profesores</option>
                <option value="secretaria">Secretaría</option>
                <!-- <option value="jurado">Jurados</option> -->
                <option value="admin">Administradores</option>
            </select>
        </div>
        <div class="usuarios-filter-select">
            <select id="filtroEstadoActivacion" class="login-input" onchange="loadUsuariosPage(1)" style="margin:0;">
                <option value="">-- Estado Contraseña --</option>
                <option value="pendiente">⏳ Pendiente Activación</option>
                <option value="activo">✅ Clave Configurada</option>
            </select>
        </div>
    </div>

    <div class="table-scroll">
    <table class="members-table">
        <thead>
            <tr>
                <th>Cédula</th>
                <th>Nombre y Apellido</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Agrupaciones</th>
                <th>Estado Clave</th>
                <th>Cuenta</th>
                <th>Acciones</th>
            </tr>
        </thead>
        <tbody id="tablaUsuariosBody"></tbody>
    </table>
    </div>
    <div id="pagUsuarios"></div>`;
    await loadUsuariosPage(1);
}

async function loadUsuariosPage(page){
    const p = page || 1;
    const q = (document.getElementById('busquedaUsuarioInput')?.value || '').trim();
    const role = document.getElementById('filtroRolUsuario')?.value || '';
    const estado = document.getElementById('filtroEstadoActivacion')?.value || '';
    const params = new URLSearchParams();
    params.set('incluir_inactivos', 'true');
    params.set('page', String(p));
    params.set('per_page', String(PAGE_SIZE_USUARIOS));
    if(q) params.set('q', q);
    if(role) params.set('role', role);
    if(estado) params.set('estado_activacion', estado);

    const res = await apiCall('/usuarios/?' + params.toString());
    if(!res || !res.ok) return;
    const raw = await res.json();
    usuariosGlobalCache = _items(raw);
    usuariosTotal = (!Array.isArray(raw) && raw.total != null) ? raw.total : usuariosGlobalCache.length;
    window._usuariosAviso = _avisoTruncado(raw);
    const aviso = document.getElementById('avisoUsuarios');
    if(aviso) aviso.innerHTML = window._usuariosAviso || '';
    const pag = document.getElementById('pagUsuarios');
    if(pag) pag.innerHTML = _pagControls(raw, 'loadUsuariosPage');
    filtrarUsuariosRows();
}

const debouncedLoadUsuarios = debounce(() => loadUsuariosPage(1), 350);

function filtrarUsuariosRows(){
    // El filtrado q/role/estado lo hace el servidor (page + q + role...);
    // aquí solo se pintan los items de la página actual.
    const list = usuariosGlobalCache;

    const conteo = document.getElementById('conteoUsuarios');
    if(conteo) conteo.textContent = `${list.length} de ${usuariosTotal} usuarios`;

    const tbody = document.getElementById('tablaUsuariosBody');
    if(!tbody) return;
    tbody.innerHTML = list.length === 0
        ? '<tr><td colspan="8" style="text-align:center;padding:20px;">No se encontraron usuarios.</td></tr>'
        : list.map(u => {
            const agNombres = Array.isArray(u.agrupaciones_nombres) ? u.agrupaciones_nombres : [];
            const agHtml = agNombres.length === 0
                ? '<span style="color:var(--text-muted);font-size:0.84rem;">Sin asignar</span>'
                : agNombres.map(n => `<span class="badge badge-info" style="margin:2px 3px 2px 0;display:inline-block;">${escapeHtml(n)}</span>`).join('');
            return `
            <tr>
                <td><strong>${escapeHtml(u.cedula)}</strong></td>
                <td>${escapeHtml(u.nombre)} ${escapeHtml(u.apellido)}</td>
                <td>${escapeHtml(u.email)}</td>
                <td><span class="badge ${u.role==='admin'?'badge-danger':u.role==='profesor'?'badge-info':u.role==='jurado'?'badge-warning':'badge-success'}">${escapeHtml(u.role).toUpperCase()}</span></td>
                <td style="min-width:170px;">${agHtml}</td>
                <td>
                    ${u.requiere_activacion ?
                    '<span class="badge badge-warning" title="El usuario debe ingresar su cédula al sistema para crear su contraseña"><i class="fa-solid fa-clock-rotate-left"></i> Pendiente Activación</span>' :
                    '<span class="badge badge-success"><i class="fa-solid fa-circle-check"></i> Clave Configurada</span>'}
                </td>
                <td>${u.activo ? '<span class="badge badge-success">Activo</span>' : '<span class="badge badge-danger">Inactivo</span>'}</td>
                <td style="white-space:nowrap;">
                    <button onclick="mostrarModalEditarUsuario(${u.id})" style="background:none;border:none;color:#0284c7;cursor:pointer;font-weight:bold;margin-right:8px;" title="Editar Cédula y Datos">
                        <i class="fa-solid fa-pen-to-square"></i> Editar
                    </button>
                    <button onclick="mostrarModalAsignarAgrupacion(${u.id})" style="background:none;border:none;color:#009B77;cursor:pointer;font-weight:bold;margin-right:8px;" title="Asignar o quitar Agrupación">
                        <i class="fa-solid fa-link"></i> Agrupación
                    </button>
                    ${(USER_ROLE === 'admin' || u.role !== 'admin') ? `
                    <button onclick="resetearClaveAsistido(${u.id})" style="background:none;border:none;color:#d97706;cursor:pointer;font-weight:bold;margin-right:8px;" title="Generar clave temporal de 1 uso (reset asistido)">
                        <i class="fa-solid fa-key"></i> Clave
                    </button>` : ''}
                    ${u.activo ? `
                    <button onclick="toggleActivoUsuario(${u.id}, false)" style="background:none;border:none;color:#D81B60;cursor:pointer;">
                        <i class="fa-solid fa-user-slash"></i> Desactivar
                    </button>` : `
                    <button onclick="toggleActivoUsuario(${u.id}, true)" style="background:none;border:none;color:#2e7d32;cursor:pointer;">
                        <i class="fa-solid fa-user-check"></i> Activar
                    </button>`}
                </td>
            </tr>`;
        }).join('');
}

// Compat: recarga la página actual del servidor (antes re-filtraba en cliente)
function filtrarYRenderizarUsuarios(){
    if(!document.getElementById('tablaUsuariosBody')){ renderUsuarios(); return; }
    loadUsuariosPage(1);
}

async function mostrarModalCrearUsuario(){
    const agRes = await apiCall('/usuarios/agrupaciones');
    const agrups = agRes && agRes.ok ? await agRes.json() : [];
    const agChecksHtml = agrups.length === 0
        ? '<p style="font-size:0.85rem;color:var(--text-muted);margin:0;">No hay agrupaciones activas registradas.</p>'
        : `<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:8px;">
            ${agrups.map(a => `
                <label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);cursor:pointer;font-size:0.88rem;">
                    <input type="checkbox" name="agrupacion_chk" value="${a.id}">
                    <span>${escapeHtml(a.nombre)}</span>
                </label>`).join('')}
           </div>`;

    showModal(`
        <h3 style="margin-bottom:15px;color:var(--text-color, #2c3e50);"><i class="fa-solid fa-user-plus" style="color:#009B77;"></i> Pre-Registro / Nuevo Usuario por Cédula</h3>
        <p style="font-size:0.88rem;color:#64748b;margin-bottom:15px;">
            Al pre-registrar un usuario (alumno, profesor, secretaría o admin) con su Cédula, no es necesario asignarle clave inicial. El usuario podrá ingresar su Cédula para registrar su contraseña privada con confirmación doble.
        </p>
        <form id="formCrearUsuarioModal" class="grid-2">
            <div>
                <label style="font-weight:600;">Cédula de Identidad (*):</label>
                <input type="text" name="cedula" class="login-input" required placeholder="V-12345678">
            </div>
            <div>
                <label style="font-weight:600;">Rol del Usuario (*):</label>
                <select name="role" class="login-input" required id="modalUserRoleSelect" onchange="toggleModalUserFields()">
                    <option value="alumno">Alumno / Músico</option>
                    <option value="profesor">Profesor</option>
                    <option value="secretaria">Secretaría</option>
                    <!-- <option value="jurado">Jurado Audición</option> -->
                    <option value="admin">Administrador General</option>
                </select>
            </div>
            <div>
                <label style="font-weight:600;">Nombre (*):</label>
                <input type="text" name="nombre" class="login-input" required placeholder="Ej. Andrea">
            </div>
            <div>
                <label style="font-weight:600;">Apellido (*):</label>
                <input type="text" name="apellido" class="login-input" required placeholder="Ej. Fernández">
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Correo Electrónico (*):</label>
                <input type="email" name="email" class="login-input" required placeholder="andrea@correo.com">
                <small style="display:block;margin-top:4px;color:var(--text-muted);font-size:0.78rem;">
                    <i class="fa-solid fa-shield-halved" style="color:#009B77;"></i> Obligatorio como método de seguridad: se usará para activar la cuenta y recuperar la contraseña por correo si se olvida.
                </small>
            </div>

            <!-- Selección de Agrupaciones (Alumno / Profesor) -->
            <div class="grid-full" id="modalAgrupacionesField" style="background:var(--card-bg-subtle);padding:12px;border-radius:8px;border:1px solid var(--border);">
                <h4 style="margin:0 0 8px 0;font-size:0.9rem;color:var(--text);"><i class="fa-solid fa-music" style="color:#009B77;"></i> Agrupación(es) Asignada(s)</h4>
                ${agChecksHtml}
            </div>

            <!-- Campos Opcionales para Alumnos -->
            <div class="grid-full" id="modalAlumnoFields" style="background:rgba(0,155,119,0.05);padding:12px;border-radius:8px;border:1px dashed #009B77;">
                <h4 style="margin:0 0 10px 0;font-size:0.9rem;color:#009B77;"><i class="fa-solid fa-graduation-cap"></i> Datos Adicionales del Alumno (Opcional)</h4>
                <div class="grid-2">
                    <div>
                        <label style="font-size:0.85rem;">Teléfono:</label>
                        <input type="text" name="telefono" class="login-input" placeholder="0412-1234567">
                    </div>
                    <div>
                        <label style="font-size:0.85rem;">Nombre Representante:</label>
                        <input type="text" name="nombre_representante" class="login-input" placeholder="Sra. Fernández">
                    </div>
                </div>
            </div>

            <!-- Opción de Contraseña -->
            <div class="grid-full" style="margin-top:10px;">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
                    <input type="checkbox" id="chkDefinirPasswordModal" onchange="toggleModalPasswordInput()">
                    Definir contraseña inicial en este momento (de lo contrario, el usuario la creará con su Cédula)
                </label>
            </div>

            <div class="grid-full" id="areaPasswordModal" style="display:none;background:var(--card-bg-subtle);padding:12px;border-radius:8px;margin-top:5px;">
                <div class="grid-2">
                    <div>
                        <label style="font-size:0.85rem;font-weight:600;">Contraseña:</label>
                        <input type="password" name="password" id="modalPasswordInput" class="login-input" placeholder="••••••••">
                    </div>
                    <div>
                        <label style="font-size:0.85rem;font-weight:600;">Confirmar Contraseña:</label>
                        <input type="password" name="confirm_password" id="modalConfirmPasswordInput" class="login-input" placeholder="••••••••">
                    </div>
                </div>
            </div>

            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:15px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">
                    <i class="fa-solid fa-user-check"></i> Completar Registro
                </button>
            </div>
        </form>
    `);

    document.getElementById('formCrearUsuarioModal').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = Object.fromEntries(fd);
        delete body.agrupacion_chk;

        const checkedAgrups = Array.from(e.target.querySelectorAll('input[name="agrupacion_chk"]:checked'))
            .map(el => parseInt(el.value, 10))
            .filter(n => !Number.isNaN(n));
        if(checkedAgrups.length > 0){
            body.agrupaciones_ids = checkedAgrups;
        }

        const chk = document.getElementById('chkDefinirPasswordModal');
        if(!chk.checked){
            delete body.password;
            delete body.confirm_password;
        } else {
            if(body.password !== body.confirm_password){
                showToast('Las contraseñas ingresadas no coinciden.', 'error');
                return;
            }
        }

        const res = await apiCall('/usuarios/', 'POST', body);
        if(res && res.ok){
            showToast('Usuario registrado exitosamente', 'success');
            closeModal();
            renderUsuarios();
        } else {
            const err = await res.json();
            showToast(err.error || 'Error al registrar usuario.', 'error');
        }
    });
}

function toggleModalUserFields(){
    const role = document.getElementById('modalUserRoleSelect')?.value;
    const alumnoFields = document.getElementById('modalAlumnoFields');
    if(alumnoFields){
        alumnoFields.style.display = role === 'alumno' ? 'block' : 'none';
    }
    const agrupFields = document.getElementById('modalAgrupacionesField');
    if(agrupFields){
        agrupFields.style.display = (role === 'alumno' || role === 'profesor') ? 'block' : 'none';
    }
}

function toggleModalPasswordInput(){
    const chk = document.getElementById('chkDefinirPasswordModal');
    const area = document.getElementById('areaPasswordModal');
    if(area){
        area.style.display = chk.checked ? 'block' : 'none';
    }
}

async function mostrarModalEditarUsuario(userId){
    const u = usuariosGlobalCache.find(x => x.id === userId);
    if(!u){
        showToast('No se encontraron los datos del usuario.', 'error');
        return;
    }
    const isAdminUser = USER_ROLE === 'admin';
    showModal(`
        <h3 style="margin-bottom:15px;color:var(--text);"><i class="fa-solid fa-user-pen" style="color:#0284c7;"></i> Editar Usuario</h3>
        <form id="formEditarUsuarioModal" class="grid-2">
            <div>
                <label style="font-weight:600;">Cédula de Identidad (*):</label>
                <input type="text" name="cedula" class="login-input" required value="${escapeAttr(u.cedula || '')}" placeholder="V-12345678">
            </div>
            <div>
                <label style="font-weight:600;">Rol (*):</label>
                <select name="role" class="login-input" required ${(!isAdminUser && u.role === 'admin') ? 'disabled' : ''}>
                    <option value="alumno" ${u.role==='alumno'?'selected':''}>Alumno / Músico</option>
                    <option value="profesor" ${u.role==='profesor'?'selected':''}>Profesor</option>
                    <option value="secretaria" ${u.role==='secretaria'?'selected':''}>Secretaría</option>
                    ${isAdminUser ? `<option value="admin" ${u.role==='admin'?'selected':''}>Administrador General</option>` : ''}
                </select>
            </div>
            <div>
                <label style="font-weight:600;">Nombre (*):</label>
                <input type="text" name="nombre" class="login-input" required value="${escapeAttr(u.nombre || '')}">
            </div>
            <div>
                <label style="font-weight:600;">Apellido (*):</label>
                <input type="text" name="apellido" class="login-input" required value="${escapeAttr(u.apellido || '')}">
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Correo Electrónico (*):</label>
                <input type="email" name="email" class="login-input" required value="${escapeAttr(u.email || '')}">
                <small style="display:block;margin-top:4px;color:var(--text-muted);font-size:0.78rem;">
                    <i class="fa-solid fa-shield-halved" style="color:#009B77;"></i> Método de seguridad: aquí se enviarán los códigos de recuperación de contraseña.
                </small>
            </div>
            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:15px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar Cambios
                </button>
            </div>
        </form>
    `);

    document.getElementById('formEditarUsuarioModal').addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target));
        const res = await apiCall(`/usuarios/${userId}`, 'PUT', body);
        if(res && res.ok){
            showToast('Datos del usuario actualizados.', 'success');
            closeModal();
            await loadUsuariosPage(1);
        } else {
            let msg = 'Error al actualizar el usuario.';
            if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
            showToast(msg, 'error');
        }
    });
}

async function mostrarModalAsignarAgrupacion(userId){
    // El nombre NO se inyecta en onclick (escapeAttr se decodifica en contexto
    // JS → XSS). Se resuelve desde la caché de la página actual por id.
    const u = usuariosGlobalCache.find(x => x.id === userId);
    const userName = u ? `${u.nombre} ${u.apellido}` : `#${userId}`;
    const res = await apiCall('/usuarios/agrupaciones');
    const agrups = res && res.ok ? await res.json() : [];
    const actualesIds = u && Array.isArray(u.agrupaciones) ? u.agrupaciones : [];
    const actuales = agrups.filter(a => actualesIds.includes(a.id));

    showModal(`
        <h3 style="margin-bottom:15px;color:var(--text);">Gestionar Agrupaciones</h3>
        <p style="margin-bottom:12px;">Usuario: <strong>${escapeHtml(userName)}</strong></p>
        <div style="margin-bottom:16px;">
            <label style="font-weight:600;display:block;margin-bottom:6px;">Agrupaciones actuales:</label>
            ${actuales.length === 0
                ? '<p style="color:var(--text-muted);font-size:0.9rem;margin:0;">Sin agrupaciones asignadas.</p>'
                : actuales.map(a => `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;">
                        <span>${escapeHtml(a.nombre)}</span>
                        <button type="button" onclick="desasignarAgrupacionUsuario(${userId}, ${a.id})" style="background:none;border:none;color:#D81B60;cursor:pointer;font-weight:bold;">
                            <i class="fa-solid fa-xmark"></i> Quitar
                        </button>
                    </div>`).join('')}
        </div>
        <form id="formAsignarAgrup">
            <label style="font-weight:600;">Agregar a Agrupación:</label>
            <select id="selAsignarAgrupId" class="login-input" required style="margin-top:5px;">
                <option value="">-- Selecciona --</option>
                ${agrups.map(a => `<option value="${a.id}">${escapeHtml(a.nombre)}</option>`).join('')}
            </select>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:20px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">Asignar</button>
            </div>
        </form>
    `);

    document.getElementById('formAsignarAgrup').addEventListener('submit', async (e) => {
        e.preventDefault();
        const agrupId = parseInt(document.getElementById('selAsignarAgrupId').value);
        const res = await apiCall('/usuarios/asignar-agrupacion', 'POST', {
            usuario_id: userId, agrupacion_id: agrupId
        });
        if(res && res.ok){
            showToast('Agrupación asignada exitosamente.', 'success');
            closeModal();
            await loadUsuariosPage(1);
        } else {
            showToast('Error asignando agrupación.', 'error');
        }
    });
}

async function desasignarAgrupacionUsuario(userId, agrupId){
    const res = await apiCall('/usuarios/desasignar-agrupacion', 'POST', {
        usuario_id: userId, agrupacion_id: agrupId
    });
    if(res && res.ok){
        showToast('Agrupación removida.', 'warning');
        closeModal();
        await loadUsuariosPage(1);
    } else {
        showToast('Error removiendo agrupación.', 'error');
    }
}

async function toggleActivoUsuario(id, activo){
    const res = await apiCall(`/usuarios/${id}`, 'PUT', { activo });
    if(res && res.ok){ renderUsuarios(); }
}

async function resetearClaveAsistido(userId){
    const u = usuariosGlobalCache.find(x => x.id === userId);
    const nombreCompleto = u ? `${u.nombre} ${u.apellido} (${u.cedula})` : `usuario #${userId}`;
    if(!confirm(`¿Generar una contraseña temporal de un solo uso para ${nombreCompleto}?\n\nLa clave actual dejará de funcionar y el usuario deberá cambiarla al iniciar sesión.`)) return;

    const res = await apiCall(`/usuarios/${userId}/reset-password`, 'POST', {});
    if(!res || !res.ok){
        let msg = 'No se pudo restablecer la contraseña.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
        return;
    }
    const data = await res.json();
    const temporal = data.temporal || '';

    showModal(`
        <h3 style="margin-bottom:12px;color:var(--text);"><i class="fa-solid fa-key" style="color:#d97706;"></i> Contraseña Temporal Generada</h3>
        <p style="font-size:0.9rem;color:var(--text-muted);margin-bottom:14px;">
            Usuario: <strong>${escapeHtml(nombreCompleto)}</strong><br>
            Entrega esta clave temporal en persona. Al ingresar, el sistema le exigirá crear una contraseña nueva.
        </p>
        <div style="background:var(--card-bg-subtle);border:2px dashed #d97706;border-radius:10px;padding:16px;text-align:center;margin-bottom:16px;">
            <div style="font-size:0.78rem;text-transform:uppercase;letter-spacing:0.8px;color:var(--text-muted);margin-bottom:6px;">Clave temporal (se muestra una sola vez)</div>
            <div id="claveTempGenerada" style="font-size:1.5rem;font-weight:800;font-family:'Courier New',monospace;letter-spacing:2px;color:var(--text);user-select:all;">${escapeHtml(temporal)}</div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <button type="button" onclick="copiarClaveTemporal()" class="btn-ui btn-ui-soft">
                <i class="fa-solid fa-copy"></i> Copiar clave
            </button>
            <button type="button" onclick="closeModal()" class="btn-ui btn-ui-primary">Listo</button>
        </div>
    `);
    await loadUsuariosPage(1);
}

async function copiarClaveTemporal(){
    const txt = document.getElementById('claveTempGenerada')?.textContent?.trim();
    if(!txt) return;
    try {
        await navigator.clipboard.writeText(txt);
        showToast('Clave temporal copiada al portapapeles.', 'success');
    } catch(_){
        showToast('Selecciona y copia la clave manualmente.', 'info');
    }
}
