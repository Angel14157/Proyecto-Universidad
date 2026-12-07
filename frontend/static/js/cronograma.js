/* ─────────────────────────────────────────────────────────────
   3. CRONOGRAMA INTERACTIVO (PESTAÑAS POR AGRUPACIÓN + SEMANA)
   ───────────────────────────────────────────────────────────── */
let _cronoGrupos = [];
let _cronoAgrupId = null;
let _cronoVista = 'calendario'; // 'calendario' | 'lista'
let _cronoWeekStart = null; // Date local (Lunes 00:00)
let _cronoEventosCache = [];
let cronogramaPage = 1;

function _parseLocalDateStr(yyyyMmDd){
    const [y, m, d] = String(yyyyMmDd).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

function _formatISODateLocal(d){
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function _mondayOf(d){
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = copy.getDay(); // 0=Dom..6=Sab
    const diff = dow === 0 ? -6 : 1 - dow;
    copy.setDate(copy.getDate() + diff);
    return copy;
}

function _addDays(d, n){
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    copy.setDate(copy.getDate() + n);
    return copy;
}

const _DIAS_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const _MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

async function renderCronograma(){
    const body = document.getElementById('contentBody');
    body.innerHTML = '<div class="spinner"></div>';

    const res = await apiCall('/usuarios/agrupaciones');
    if(!res || !res.ok){
        body.innerHTML = '<div class="asist-error-box">No se pudieron cargar las agrupaciones.</div>';
        return;
    }
    _cronoGrupos = await res.json();
    if(_cronoGrupos.length === 0){
        body.innerHTML = '<p style="padding:24px;text-align:center;color:var(--text-muted);">No perteneces a ninguna agrupación activa aún.</p>';
        return;
    }

    if(!_cronoAgrupId || !_cronoGrupos.some(g => g.id === _cronoAgrupId)){
        _cronoAgrupId = _cronoGrupos[0].id;
    }
    if(!_cronoWeekStart){
        _cronoWeekStart = _mondayOf(_parseLocalDateStr(fechaLocalHoy()));
    }

    const canCreate = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);
    const tabsHtml = _cronoGrupos.map(g => `
        <button type="button" class="group-tab-pill ${g.id === _cronoAgrupId ? 'active' : ''}" data-crono-agrup="${g.id}" onclick="selectCronoAgrupacion(${g.id})">
            <i class="fa-solid ${g.tipo === 'coral' ? 'fa-microphone-lines' : 'fa-music'}"></i>
            <span>${escapeHtml(g.nombre)}</span>
        </button>`).join('');

    body.innerHTML = `
    <div class="group-tabs-bar" id="cronoGroupTabs">
        ${tabsHtml}
    </div>
    <div id="bannerAlertasCronograma" style="margin-bottom:16px;"></div>
    <div class="module-toolbar">
        <div class="asist-filter-pills">
            <button type="button" id="btnCronoVistaCal" class="asist-pill ${_cronoVista==='calendario'?'active':''}" onclick="setCronoVista('calendario')">
                <i class="fa-solid fa-calendar-week"></i> Calendario Semanal
            </button>
            <button type="button" id="btnCronoVistaLista" class="asist-pill ${_cronoVista==='lista'?'active':''}" onclick="setCronoVista('lista')">
                <i class="fa-solid fa-list-ul"></i> Vista Lista
            </button>
        </div>
        <div class="filter-field">
            <select id="filtroTipoCrono" class="login-input" style="margin:0;" onchange="recargarVistaCronograma()">
                <option value="">Todos los tipos</option>
                <option value="ensayo">Ensayo</option>
                <option value="concierto">Concierto</option>
                <option value="clase">Clase</option>
                <option value="taller">Taller</option>
                <option value="pauta_extra">Pauta Extra</option>
            </select>
        </div>
        ${canCreate ? `
        <div class="toolbar-push-end">
            <button type="button" onclick="mostrarModalCrearEvento(_cronoAgrupId)" class="btn-ui btn-ui-accent">
                <i class="fa-solid fa-plus"></i> Programar Evento
            </button>
        </div>` : ''}
    </div>
    <div id="cronogramaMainBody"></div>`;

    await Promise.all([cargarAlertasCronograma(), recargarVistaCronograma()]);
}

async function selectCronoAgrupacion(agrupId){
    _cronoAgrupId = agrupId;
    document.querySelectorAll('#cronoGroupTabs .group-tab-pill').forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.cronoAgrup, 10) === agrupId);
    });
    await Promise.all([cargarAlertasCronograma(), recargarVistaCronograma()]);
}

async function setCronoVista(vista){
    _cronoVista = vista;
    const bCal = document.getElementById('btnCronoVistaCal');
    const bList = document.getElementById('btnCronoVistaLista');
    if(bCal) bCal.classList.toggle('active', vista === 'calendario');
    if(bList) bList.classList.toggle('active', vista === 'lista');
    await recargarVistaCronograma();
}

async function recargarVistaCronograma(){
    if(_cronoVista === 'calendario'){
        await renderCalendarioSemanal();
    } else {
        await cargarEventosCronograma(1);
    }
}

async function moverSemanaCrono(deltaDias){
    _cronoWeekStart = _addDays(_cronoWeekStart, deltaDias);
    await renderCalendarioSemanal();
}

async function irSemanaHoyCrono(){
    _cronoWeekStart = _mondayOf(_parseLocalDateStr(fechaLocalHoy()));
    await renderCalendarioSemanal();
}

async function cargarAlertasCronograma(){
    const banner = document.getElementById('bannerAlertasCronograma');
    const res = await apiCall('/cronograma/eventos/alertas');
    if(!res || !res.ok){
        if(banner) banner.innerHTML = '';
        return;
    }
    const raw = await res.json();
    const alertas = (_cronoAgrupId ? raw.filter(a => a.agrupacion_id === _cronoAgrupId) : raw);
    if(alertas.length > 0){
        const html = `<div class="cronograma-alert-banner">
            <h4><i class="fa-solid fa-bell"></i> Avisos Destacados y Próximas Actividades (${escapeHtml(alertas[0].agrupacion_nombre || '')})</h4>
            ${alertas.map(a => `
                <div class="crono-alert-item">
                    <strong>[${escapeHtml(a.tipo).toUpperCase()}] ${escapeHtml(a.titulo)}</strong> · 
                    <span><i class="fa-solid fa-calendar-days"></i> ${escapeHtml((a.fecha_inicio||'').replace('T',' ').substring(0,16))}</span> · 
                    <span><i class="fa-solid fa-location-dot"></i> ${escapeHtml(a.lugar)||'Por definir'}</span>
                    ${a.mensaje_alerta ? `<div class="crono-alert-msg"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(a.mensaje_alerta)}</div>` : ''}
                </div>`).join('')}
        </div>`;
        if(banner) banner.innerHTML = html;
    } else if(banner) {
        banner.innerHTML = '';
    }
}

async function renderCalendarioSemanal(){
    const box = document.getElementById('cronogramaMainBody');
    if(!box || !_cronoAgrupId) return;
    box.innerHTML = '<div class="spinner"></div>';

    const weekEnd = _addDays(_cronoWeekStart, 6);
    const lunISO = _formatISODateLocal(_cronoWeekStart);
    const domISO = _formatISODateLocal(weekEnd);
    const hoyISO = fechaLocalHoy();

    const params = new URLSearchParams();
    params.set('agrupacion_id', String(_cronoAgrupId));
    params.set('fecha_desde', lunISO);
    params.set('fecha_hasta', domISO);
    params.set('page', '1');
    params.set('per_page', '100');
    const tipo = document.getElementById('filtroTipoCrono')?.value;
    if(tipo) params.set('tipo', tipo);

    const res = await apiCall('/cronograma/eventos?' + params.toString());
    if(!res || !res.ok){
        let msg = 'Error al cargar el calendario semanal.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        box.innerHTML = `<div class="asist-error-box">${escapeHtml(msg)}</div>`;
        return;
    }
    const raw = await res.json();
    const eventos = _items(raw);
    _cronoEventosCache = eventos;

    const porDia = {};
    eventos.forEach(ev => {
        const dKey = (ev.fecha_inicio || '').substring(0, 10);
        if(!porDia[dKey]) porDia[dKey] = [];
        porDia[dKey].push(ev);
    });

    const rangoTitulo = `${_cronoWeekStart.getDate()} ${_MESES_CORTO[_cronoWeekStart.getMonth()]} – ${weekEnd.getDate()} ${_MESES_CORTO[weekEnd.getMonth()]} ${weekEnd.getFullYear()}`;
    const canCreate = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);

    const colsHtml = Array.from({ length: 7 }, (_, i) => {
        const d = _addDays(_cronoWeekStart, i);
        const dISO = _formatISODateLocal(d);
        const isToday = (dISO === hoyISO);
        const evs = porDia[dISO] || [];

        const cardsHtml = evs.length === 0
            ? '<div class="crono-day-empty">Sin actividades</div>'
            : evs.map(e => {
                const hIni = (e.fecha_inicio || '').substring(11, 16);
                const hFin = (e.fecha_fin || '').substring(11, 16);
                return `
                <button type="button" class="crono-ev-card ev-${escapeAttr(e.tipo)}" onclick="mostrarDetalleEventoCrono(${e.id})">
                    <div class="crono-ev-time">
                        <span><i class="fa-regular fa-clock"></i> ${escapeHtml(hIni)}–${escapeHtml(hFin)}</span>
                        ${e.notificar_cambios ? '<i class="fa-solid fa-bell" title="Aviso destacado"></i>' : ''}
                    </div>
                    <div class="crono-ev-title">${escapeHtml(e.titulo)}</div>
                    <div class="crono-ev-place"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(e.lugar || 'Por definir')}</div>
                </button>`;
            }).join('');

        return `
        <div class="crono-day-col ${isToday ? 'is-today' : ''}">
            <div class="crono-day-head">
                <div>
                    <span class="crono-day-name">${_DIAS_CORTO[i]}</span>
                    <strong class="crono-day-num">${d.getDate()} ${_MESES_CORTO[d.getMonth()]}</strong>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    ${isToday ? '<span class="badge badge-danger" style="font-size:0.68rem;padding:2px 7px;">HOY</span>' : ''}
                    ${canCreate ? `<button type="button" class="crono-day-add-btn" onclick="mostrarModalCrearEvento(_cronoAgrupId, '${dISO}')" title="Programar en ${dISO}"><i class="fa-solid fa-plus"></i></button>` : ''}
                </div>
            </div>
            <div class="crono-day-body">${cardsHtml}</div>
        </div>`;
    }).join('');

    box.innerHTML = `
    <div class="crono-cal-nav">
        <div class="crono-cal-nav-btns">
            <button type="button" onclick="moverSemanaCrono(-7)" class="btn-ui btn-ui-soft"><i class="fa-solid fa-chevron-left"></i> Semana ant.</button>
            <button type="button" onclick="irSemanaHoyCrono()" class="btn-ui btn-ui-primary">Hoy</button>
            <button type="button" onclick="moverSemanaCrono(7)" class="btn-ui btn-ui-soft">Semana sig. <i class="fa-solid fa-chevron-right"></i></button>
        </div>
        <h4 class="crono-cal-range">${escapeHtml(rangoTitulo)}</h4>
        <span class="badge badge-info">${eventos.length} actividad${eventos.length===1?'':'es'} esta semana</span>
    </div>
    <div class="crono-week-grid">${colsHtml}</div>`;
}

async function mostrarDetalleEventoCrono(id){
    let evt = _cronoEventosCache.find(x => x.id === id);
    if(!evt){
        const r = await apiCall('/cronograma/eventos/' + id);
        if(r && r.ok) evt = await r.json();
    }
    if(!evt) return showToast('No se encontró el evento.', 'error');
    const canManage = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);

    showModal(`
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px;">
            <div>
                <span class="badge ${evt.tipo==='concierto'?'badge-danger':evt.tipo==='ensayo'?'badge-info':'badge-warning'}">${escapeHtml(evt.tipo).toUpperCase()}</span>
                <h3 style="margin:8px 0 2px;color:var(--text);">${escapeHtml(evt.titulo)}</h3>
                <small style="color:var(--text-muted);">${escapeHtml(evt.agrupacion_nombre || '')}</small>
            </div>
            <button type="button" onclick="closeModal()" style="border:none;background:none;font-size:1.25rem;cursor:pointer;color:var(--text);">✖</button>
        </div>
        <div style="display:grid;gap:10px;background:var(--card-bg-subtle);padding:14px;border-radius:10px;border:1px solid var(--border);margin-bottom:16px;">
            <div><strong><i class="fa-solid fa-calendar-days"></i> Inicio:</strong> ${escapeHtml((evt.fecha_inicio||'').replace('T',' ').substring(0,16))}</div>
            <div><strong><i class="fa-regular fa-clock"></i> Fin:</strong> ${escapeHtml((evt.fecha_fin||'').replace('T',' ').substring(0,16))}</div>
            <div><strong><i class="fa-solid fa-location-dot"></i> Lugar / Aula:</strong> ${escapeHtml(evt.lugar || 'Por definir')}</div>
            ${evt.descripcion ? `<div><strong><i class="fa-solid fa-align-left"></i> Descripción:</strong> ${escapeHtml(evt.descripcion)}</div>` : ''}
            ${evt.mensaje_alerta ? `<div class="crono-alert-msg"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(evt.mensaje_alerta)}</div>` : ''}
            <div><strong>Creado por:</strong> ${escapeHtml(evt.creado_por_nombre || 'Sistema')}</div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            ${canManage ? `
                <button type="button" onclick="mostrarModalEditarEvento(${evt.id})" class="btn-ui btn-ui-soft"><i class="fa-solid fa-pen-to-square"></i> Editar</button>
                <button type="button" onclick="eliminarEventoCronograma(${evt.id}, true)" class="btn-ui btn-ui-outline" style="color:#c62828;border-color:#c62828;"><i class="fa-solid fa-trash-can"></i> Eliminar</button>
            ` : ''}
            <button type="button" onclick="closeModal()" class="btn-ui btn-ui-primary">Cerrar</button>
        </div>
    `);
}

async function cargarEventosCronograma(page){
    cronogramaPage = page || 1;
    const box = document.getElementById('cronogramaMainBody');
    if(!box || !_cronoAgrupId) return;

    const tipo = document.getElementById('filtroTipoCrono')?.value;
    const params = new URLSearchParams();
    params.set('agrupacion_id', String(_cronoAgrupId));
    if(tipo) params.set('tipo', tipo);
    params.set('page', String(cronogramaPage));
    params.set('per_page', '50');

    const res = await apiCall('/cronograma/eventos?' + params.toString());
    if(!res || !res.ok){
        let msg = 'No tienes permiso para ver eventos de esa agrupación.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        box.innerHTML = `<p style="padding:20px;text-align:center;color:#c62828;">${escapeHtml(msg)}</p>`;
        return;
    }
    const rawE = await res.json();
    const eventos = _items(rawE);
    _cronoEventosCache = eventos;

    const canManage = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);
    box.innerHTML = _avisoTruncado(rawE) + (eventos.length === 0
        ? '<p style="padding:20px;text-align:center;">No hay actividades programadas con los criterios seleccionados.</p>'
        : `<div class="table-scroll"><table class="members-table">
            <thead><tr><th>Título</th><th>Tipo</th><th>Inicio</th><th>Fin</th><th>Lugar</th><th>Creado por</th>${canManage?'<th>Acciones</th>':''}</tr></thead>
            <tbody>${eventos.map(e => `
                <tr>
                    <td><strong>${escapeHtml(e.titulo)}</strong></td>
                    <td><span class="badge ${e.tipo==='concierto'?'badge-danger':e.tipo==='ensayo'?'badge-info':'badge-warning'}">${escapeHtml(e.tipo)}</span></td>
                    <td style="white-space:nowrap;">${escapeHtml((e.fecha_inicio||'').replace('T',' ').substring(0,16))}</td>
                    <td style="white-space:nowrap;">${escapeHtml((e.fecha_fin||'').replace('T',' ').substring(0,16))}</td>
                    <td>${escapeHtml(e.lugar) || '-'}</td>
                    <td>${escapeHtml(e.creado_por_nombre) || 'Sistema'}</td>
                    ${canManage ? `
                    <td style="white-space:nowrap;">
                        <button type="button" onclick="mostrarModalEditarEvento(${e.id})" class="btn-action edit">
                            <i class="fa-solid fa-pen-to-square"></i> Editar
                        </button>
                        <button type="button" onclick="eliminarEventoCronograma(${e.id})" class="btn-action delete" style="margin-left:4px;">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </td>` : ''}
                </tr>`).join('')}
            </tbody>
        </table></div>`) + _pagControls(rawE, 'cargarEventosCronograma');
}

async function mostrarModalEditarEvento(id){
    const evtRes = await apiCall('/cronograma/eventos/' + id);
    if(!evtRes || !evtRes.ok) return showToast('Error al obtener datos del evento.', 'error');
    const evt = await evtRes.json();

    const agrupRes = await apiCall('/usuarios/agrupaciones');
    const agrups = agrupRes && agrupRes.ok ? await agrupRes.json() : [];

    showModal(`
        <h3 style="margin-bottom:15px;">Editar Actividad Programada</h3>
        <form id="formEditarEventoModal" class="grid-2">
            <div class="grid-full">
                <label>Título del Evento (*):</label>
                <input type="text" name="titulo" class="login-input" required value="${escapeAttr(evt.titulo || '')}">
            </div>
            <div>
                <label>Tipo (*):</label>
                <select name="tipo" class="login-input" required>
                    <option value="ensayo" ${evt.tipo==='ensayo'?'selected':''}>Ensayo</option>
                    <option value="concierto" ${evt.tipo==='concierto'?'selected':''}>Concierto</option>
                    <option value="clase" ${evt.tipo==='clase'?'selected':''}>Clase</option>
                    <option value="taller" ${evt.tipo==='taller'?'selected':''}>Taller</option>
                    <option value="pauta_extra" ${evt.tipo==='pauta_extra'?'selected':''}>Pauta Extra</option>
                </select>
            </div>
            <div>
                <label>Agrupación (*):</label>
                <select name="agrupacion_id" class="login-input" required>
                    ${agrups.map(a => `<option value="${a.id}" ${a.id===evt.agrupacion_id?'selected':''}>${escapeHtml(a.nombre)}</option>`).join('')}
                </select>
            </div>
            <div>
                <label>Fecha / Hora Inicio (*):</label>
                <input type="datetime-local" name="fecha_inicio" class="login-input" required value="${(evt.fecha_inicio||'').substring(0,16)}">
            </div>
            <div>
                <label>Fecha / Hora Fin (*):</label>
                <input type="datetime-local" name="fecha_fin" class="login-input" required value="${(evt.fecha_fin||'').substring(0,16)}">
            </div>
            <div class="grid-full">
                <label>Lugar / Aula:</label>
                <input type="text" name="lugar" class="login-input" value="${escapeAttr(evt.lugar || '')}">
            </div>
            <div class="grid-full">
                <label>Descripción:</label>
                <textarea name="descripcion" class="login-input" style="height:60px;">${escapeHtml(evt.descripcion || '')}</textarea>
            </div>
            <div class="grid-full" style="display:flex;align-items:center;gap:10px;">
                <input type="checkbox" id="notifEditCheck" name="notificar_cambios" ${evt.notificar_cambios?'checked':''}>
                <label for="notifEditCheck">Notificar cambios de hora/lugar en cartelera activa</label>
            </div>
            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:15px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">Guardar Cambios</button>
            </div>
        </form>
    `);

    document.getElementById('formEditarEventoModal').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        data.notificar_cambios = document.getElementById('notifEditCheck').checked;
        const res = await apiCall('/cronograma/eventos/' + id, 'PUT', data);
        if(res && res.ok){
            showToast('Evento actualizado con éxito.', 'success');
            closeModal();
            await Promise.all([cargarAlertasCronograma(), recargarVistaCronograma()]);
        } else {
            const err = await res.json();
            showToast(err.error || 'Error al actualizar evento.', 'error');
        }
    });
}

async function eliminarEventoCronograma(id, fromModal=false){
    if(!confirm('¿Estás seguro de eliminar esta actividad del cronograma?')) return;
    const res = await apiCall('/cronograma/eventos/' + id, 'DELETE');
    if(res && res.ok){
        if(fromModal) closeModal();
        showToast('Actividad eliminada del cronograma.', 'warning');
        await Promise.all([cargarAlertasCronograma(), recargarVistaCronograma()]);
    } else {
        showToast('Error al eliminar la actividad.', 'error');
    }
}

async function mostrarModalCrearEvento(agrupIdPre=null, fechaPre=null){
    const res = await apiCall('/usuarios/agrupaciones');
    const agrups = res && res.ok ? await res.json() : [];
    const targetAgrup = agrupIdPre || _cronoAgrupId || (agrups[0] && agrups[0].id);
    const iniVal = fechaPre ? `${fechaPre}T14:00` : '';
    const finVal = fechaPre ? `${fechaPre}T17:00` : '';

    showModal(`
        <h3 style="margin-bottom:15px;color:var(--text);">Programar Nueva Actividad</h3>
        <form id="formCrearEventoModal" class="grid-2">
            <div class="grid-full">
                <label style="font-weight:600;">Título del Evento (*):</label>
                <input type="text" name="titulo" class="login-input" required placeholder="Ej. Ensayo General de Cuerdas">
            </div>
            <div>
                <label style="font-weight:600;">Tipo (*):</label>
                <select name="tipo" class="login-input" required>
                    <option value="ensayo">Ensayo</option>
                    <option value="concierto">Concierto</option>
                    <option value="clase">Clase</option>
                    <option value="taller">Taller</option>
                    <option value="pauta_extra">Pauta Extra</option>
                </select>
            </div>
            <div>
                <label style="font-weight:600;">Agrupación (*):</label>
                <select name="agrupacion_id" class="login-input" required>
                    <option value="">Selecciona Agrupación</option>
                    ${agrups.map(a => `<option value="${a.id}" ${a.id===targetAgrup?'selected':''}>${escapeHtml(a.nombre)}</option>`).join('')}
                </select>
            </div>
            <div>
                <label style="font-weight:600;">Fecha / Hora Inicio (*):</label>
                <input type="datetime-local" name="fecha_inicio" class="login-input" required value="${escapeAttr(iniVal)}">
            </div>
            <div>
                <label style="font-weight:600;">Fecha / Hora Fin (*):</label>
                <input type="datetime-local" name="fecha_fin" class="login-input" required value="${escapeAttr(finVal)}">
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Lugar / Aula:</label>
                <input type="text" name="lugar" class="login-input" placeholder="Ej. Auditorio Principal / Salón Coral">
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Descripción:</label>
                <textarea name="descripcion" class="login-input" style="height:60px;" placeholder="Detalles o repertorio a ensayar..."></textarea>
            </div>
            <div class="grid-full" style="display:flex;align-items:center;gap:10px;">
                <input type="checkbox" id="notifCheck" name="notificar_cambios">
                <label for="notifCheck" style="font-weight:600;">Notificar cambios de hora/lugar en cartelera activa</label>
            </div>
            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:15px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">Crear Evento</button>
            </div>
        </form>
    `);

    document.getElementById('formCrearEventoModal').addEventListener('submit', async (e) => {
        e.preventDefault();
        if(e.target.dataset.enviando === '1') return;
        e.target.dataset.enviando = '1';
        const btnSubmit = e.target.querySelector('button[type="submit"]');
        if(btnSubmit) btnSubmit.disabled = true;
        try {
            const fd = new FormData(e.target);
            const body = Object.fromEntries(fd);
            body.agrupacion_id = parseInt(body.agrupacion_id, 10);
            body.notificar_cambios = document.getElementById('notifCheck').checked;

            const res = await apiCall('/cronograma/eventos', 'POST', body);
            if(res && res.ok){
                showToast('Evento creado exitosamente.', 'success');
                closeModal();
                if(body.agrupacion_id) _cronoAgrupId = body.agrupacion_id;
                document.querySelectorAll('#cronoGroupTabs .group-tab-pill').forEach(btn => {
                    btn.classList.toggle('active', parseInt(btn.dataset.cronoAgrup, 10) === _cronoAgrupId);
                });
                await Promise.all([cargarAlertasCronograma(), recargarVistaCronograma()]);
            } else {
                const err = await res.json();
                showToast(err.error || 'Error al crear evento.', 'error');
            }
        } finally {
            e.target.dataset.enviando = '';
            if(btnSubmit) btnSubmit.disabled = false;
        }
    });
}
