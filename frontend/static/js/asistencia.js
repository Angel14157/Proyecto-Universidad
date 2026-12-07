/* ─────────────────────────────────────────────────────────────
   1. CONTROL DE ASISTENCIA (VISTA POR AGRUPACIÓN + CRONOGRAMA)
   ───────────────────────────────────────────────────────────── */
let _asistResumenCache = [];
let _asistFiltroEstado = 'todas';
let _asistGrupoActual = null;
let _asistFechasData = null;

async function renderAsistencia(){
    if(USER_ROLE === 'alumno'){
        await renderAsistenciaAlumno();
        return;
    }
    _asistGrupoActual = null;
    await renderVistaAgrupacionesAsist();
}

async function renderVistaAgrupacionesAsist(){
    const body = document.getElementById('contentBody');
    body.innerHTML = '<div class="spinner"></div>';

    const res = await apiCall('/asistencia/resumen-agrupaciones');
    if(!res || !res.ok){
        let msg = 'No se pudo cargar el resumen de agrupaciones.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        body.innerHTML = `<div class="asist-error-box"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(msg)}</div>`;
        return;
    }
    _asistResumenCache = await res.json();
    pintarVistaAgrupacionesAsist();
}

function setAsistFiltroEstado(filtro){
    _asistFiltroEstado = filtro;
    pintarVistaAgrupacionesAsist();
}

function pintarVistaAgrupacionesAsist(){
    const grupos = _asistResumenCache || [];
    const totalGrupos = grupos.length;
    const totalCargadas = grupos.reduce((acc, g) => acc + (g.fechas_cargadas || 0), 0);
    const totalPendientes = grupos.reduce((acc, g) => acc + (g.pendientes_cronograma || 0), 0);
    const totalRiesgo = grupos.reduce((acc, g) => acc + (g.alumnos_en_riesgo || 0), 0);

    const filtrados = grupos.filter(g => {
        if(_asistFiltroEstado === 'pendientes') return (g.pendientes_cronograma || 0) > 0;
        if(_asistFiltroEstado === 'aldia') return (g.pendientes_cronograma || 0) === 0;
        return true;
    });

    const html = `
    <div class="asist-kpi-strip">
        <div class="asist-kpi-card">
            <div class="asist-kpi-num">${totalGrupos}</div>
            <div class="asist-kpi-label">Agrupaciones</div>
        </div>
        <div class="asist-kpi-card">
            <div class="asist-kpi-num" style="color:var(--primary);">${totalCargadas}</div>
            <div class="asist-kpi-label">Asistencias Cargadas</div>
        </div>
        <div class="asist-kpi-card">
            <div class="asist-kpi-num" style="color:${totalPendientes > 0 ? '#d97706' : 'var(--primary)'};">${totalPendientes}</div>
            <div class="asist-kpi-label">Ensayos Sin Cargar</div>
        </div>
        <div class="asist-kpi-card">
            <div class="asist-kpi-num" style="color:${totalRiesgo > 0 ? '#c62828' : 'var(--text)'};">${totalRiesgo}</div>
            <div class="asist-kpi-label">En Riesgo (&ge;25%)</div>
        </div>
    </div>

    <div class="asist-overview-toolbar">
        <div>
            <h3 style="margin:0;font-size:1.15rem;color:var(--text);">Asistencia por Agrupación</h3>
            <small style="color:var(--text-muted);">Selecciona una agrupación para pasar lista, revisar fechas cargadas y ensayos pendientes del cronograma.</small>
        </div>
        <div class="asist-filter-pills">
            <button type="button" class="asist-pill ${_asistFiltroEstado==='todas'?'active':''}" onclick="setAsistFiltroEstado('todas')">Todas (${totalGrupos})</button>
            <button type="button" class="asist-pill ${_asistFiltroEstado==='pendientes'?'active':''}" onclick="setAsistFiltroEstado('pendientes')">Con pendientes (${grupos.filter(g=>(g.pendientes_cronograma||0)>0).length})</button>
            <button type="button" class="asist-pill ${_asistFiltroEstado==='aldia'?'active':''}" onclick="setAsistFiltroEstado('aldia')">Al día (${grupos.filter(g=>(g.pendientes_cronograma||0)===0).length})</button>
        </div>
    </div>

    ${filtrados.length === 0
        ? '<p style="padding:24px;text-align:center;color:var(--text-muted);">No hay agrupaciones que coincidan con este filtro.</p>'
        : `<div class="asist-groups-grid">
            ${filtrados.map(g => {
                const tienePct = g.porcentaje_asistencia !== null && g.porcentaje_asistencia !== undefined;
                const pct = tienePct ? g.porcentaje_asistencia : 0;
                const pend = g.pendientes_cronograma || 0;
                const statusBadge = pend > 0
                    ? `<span class="badge badge-warning"><i class="fa-solid fa-clock"></i> ${pend} ensayo${pend===1?'':'s'} sin cargar</span>`
                    : `<span class="badge badge-success"><i class="fa-solid fa-circle-check"></i> Al día</span>`;
                const hoyChip = g.hoy_tiene_evento
                    ? (g.hoy_cargada
                        ? `<span class="badge badge-success"><i class="fa-solid fa-music"></i> Hoy cargado (${g.hoy_registrados}/${g.total_alumnos})</span>`
                        : `<span class="badge badge-danger"><i class="fa-solid fa-bell"></i> Hoy hay ensayo</span>`)
                    : (g.hoy_cargada
                        ? `<span class="badge badge-info">Hoy cargado (${g.hoy_registrados}/${g.total_alumnos})</span>`
                        : '');
                return `
                <article class="asist-group-card">
                    <div class="asist-group-head">
                        <div>
                            <span class="agrup-meta-pill">${escapeHtml(g.tipo).toUpperCase()}</span>
                            <h4 class="asist-group-title">${escapeHtml(g.nombre)}</h4>
                        </div>
                        <div class="asist-group-badges">
                            ${statusBadge}
                            ${hoyChip}
                        </div>
                    </div>

                    <div class="asist-group-metrics">
                        <span><i class="fa-solid fa-users"></i> <strong>${g.total_alumnos}</strong> integrantes</span>
                        <span><i class="fa-solid fa-calendar-check"></i> <strong>${g.fechas_cargadas}</strong> cargadas</span>
                        <span><i class="fa-regular fa-clock"></i> Última: <strong>${escapeHtml(g.ultima_fecha || 'Sin registros')}</strong></span>
                    </div>

                    <div>
                        <div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:5px;">
                            <span style="color:var(--text-muted);">Asistencia acumulada</span>
                            <strong>${tienePct ? pct + '%' : 'Sin registros'}</strong>
                        </div>
                        <div class="agrup-bar-track">
                            <div class="agrup-bar-fill" style="width:${tienePct ? Math.max(4, pct) : 0}%;background:${!tienePct ? 'var(--border-strong)' : pct >= 75 ? 'var(--primary)' : 'var(--secondary)'};"></div>
                        </div>
                    </div>

                    ${g.proxima_pendiente ? `
                    <div class="asist-next-pending">
                        <i class="fa-solid fa-calendar-xmark"></i>
                        <span>Pendiente: <strong>${escapeHtml(g.proxima_pendiente.fecha)}</strong> · ${escapeHtml(g.proxima_pendiente.titulo)}</span>
                    </div>` : ''}

                    ${(g.alumnos_en_riesgo || 0) > 0 ? `
                    <div style="font-size:0.84rem;font-weight:700;color:#c62828;">
                        <i class="fa-solid fa-triangle-exclamation"></i> ${g.alumnos_en_riesgo} integrante${g.alumnos_en_riesgo===1?'':'s'} con &ge;25% de inasistencias
                    </div>` : ''}

                    <div class="asist-group-actions">
                        <button type="button" onclick="abrirAgrupacionAsistencia(${g.id})" class="btn-ui btn-ui-primary" style="flex:1;">
                            <i class="fa-solid fa-clipboard-check"></i> Abrir Agrupación
                        </button>
                        ${pend > 0 ? `
                        <button type="button" onclick="abrirAgrupacionAsistencia(${g.id}, 'fechas')" class="btn-ui btn-ui-soft" title="Ver cargadas y pendientes">
                            <i class="fa-solid fa-list-check"></i> Pendientes (${pend})
                        </button>` : ''}
                        <button type="button" onclick="exportarCSVAsist(${g.id})" class="btn-ui btn-ui-outline" title="Descargar CSV">
                            <i class="fa-solid fa-file-csv"></i> CSV
                        </button>
                    </div>
                </article>`;
            }).join('')}
           </div>`}`;

    document.getElementById('contentBody').innerHTML = html;
}

async function abrirAgrupacionAsistencia(agrupId, initialTab='lista', fechaOpt=null){
    const body = document.getElementById('contentBody');
    body.innerHTML = '<div class="spinner"></div>';

    let grupo = (_asistResumenCache || []).find(g => g.id === agrupId) || null;
    const fRes = await apiCall(`/asistencia/agrupacion/${agrupId}/fechas`);
    if(!fRes || !fRes.ok){
        let msg = 'No se pudo cargar la información de la agrupación.';
        if(fRes){ try { const ej = await fRes.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
        await renderVistaAgrupacionesAsist();
        return;
    }
    _asistFechasData = await fRes.json();
    if(!grupo){
        const ag = _asistFechasData.agrupacion || {};
        grupo = { id: agrupId, nombre: ag.nombre || `Agrupación #${agrupId}`, tipo: ag.tipo || '', total_alumnos: ag.total_alumnos || 0 };
    }
    _asistGrupoActual = grupo;

    const hoy = _asistFechasData.hoy || fechaLocalHoy();
    const primeraPend = (_asistFechasData.fechas_no_cargadas || [])[0];
    const fechaInicial = fechaOpt || (primeraPend ? primeraPend.fecha : hoy);

    const cargadasCount = (_asistFechasData.fechas_cargadas || []).length;
    const pendientesCount = (_asistFechasData.fechas_no_cargadas || []).length;

    body.innerHTML = `
    <div class="asist-detail-header">
        <div class="asist-detail-title-row">
            <button type="button" onclick="renderVistaAgrupacionesAsist()" class="btn-ui btn-ui-soft">
                <i class="fa-solid fa-arrow-left"></i> Agrupaciones
            </button>
            <div>
                <span class="agrup-meta-pill">${escapeHtml(grupo.tipo || '').toUpperCase()}</span>
                <h3 style="margin:4px 0 0;color:var(--text);">${escapeHtml(grupo.nombre)}</h3>
            </div>
        </div>
        <div class="asist-detail-chips">
            <span class="badge badge-info"><i class="fa-solid fa-users"></i> ${grupo.total_alumnos} integrantes</span>
            <span class="badge badge-success" id="chipCargadasDetail"><i class="fa-solid fa-check"></i> ${cargadasCount} cargadas</span>
            <span class="badge ${pendientesCount>0?'badge-warning':'badge-success'}" id="chipPendientesDetail"><i class="fa-solid fa-clock"></i> ${pendientesCount} sin cargar</span>
        </div>
    </div>

    <div class="module-tabs" style="margin-bottom:18px;">
        <button type="button" class="tab-btn" id="asistTabListaBtn" onclick="switchAsistTab('lista')">
            <i class="fa-solid fa-clipboard-user"></i> Pasar / Editar Lista
        </button>
        <button type="button" class="tab-btn" id="asistTabFechasBtn" onclick="switchAsistTab('fechas')">
            <i class="fa-solid fa-calendar-check"></i> Cargadas / No Cargadas (${pendientesCount})
        </button>
        <button type="button" class="tab-btn" id="asistTabReporteBtn" onclick="switchAsistTab('reporte')">
            <i class="fa-solid fa-chart-column"></i> Reporte y CSV
        </button>
    </div>

    <div id="asistPanelLista" style="display:none;">
        <div class="module-toolbar">
            <div class="filter-field">
                <label style="display:block;margin-bottom:5px;font-weight:600;">Fecha de sesión:</label>
                <input type="date" id="fechaAsist" class="login-input" value="${escapeAttr(fechaInicial)}" onchange="cargarListaAsistencia()">
            </div>
            <div class="filter-field filter-field-lg">
                <label style="display:block;margin-bottom:5px;font-weight:600;">Buscar integrante:</label>
                <input type="text" id="buscarAlumnoAsist" class="login-input" placeholder="Nombre o cédula..." oninput="filtrarTablaAsistencia()">
            </div>
            <button type="button" onclick="marcarTodosPresentes()" class="btn-ui btn-ui-soft">
                <i class="fa-solid fa-check-double"></i> Todos Presentes
            </button>
            <button type="button" onclick="guardarAsistencia()" class="btn-ui btn-ui-accent">
                <i class="fa-solid fa-floppy-disk"></i> Guardar Asistencia
            </button>
        </div>
        <div id="estadoFechaAsistBanner"></div>
        <div id="tablaAsistencia"></div>
    </div>

    <div id="asistPanelFechas" style="display:none;"></div>

    <div id="asistPanelReporte" style="display:none;">
        <div class="module-toolbar">
            <div class="filter-field">
                <label style="display:block;margin-bottom:5px;font-weight:600;">Desde (opcional):</label>
                <input type="date" id="repFechaDesde" class="login-input">
            </div>
            <div class="filter-field">
                <label style="display:block;margin-bottom:5px;font-weight:600;">Hasta (opcional):</label>
                <input type="date" id="repFechaHasta" class="login-input">
            </div>
            <button type="button" onclick="verReporteAsist()" class="btn-ui btn-ui-primary">
                <i class="fa-solid fa-filter"></i> Filtrar Reporte
            </button>
            <button type="button" onclick="exportarCSVAsist()" class="btn-ui btn-ui-outline">
                <i class="fa-solid fa-file-csv"></i> Descargar CSV
            </button>
        </div>
        <div id="reporteAsistencia"></div>
    </div>`;

    await switchAsistTab(initialTab);
}

async function switchAsistTab(tab){
    const map = {
        lista: ['asistTabListaBtn', 'asistPanelLista'],
        fechas: ['asistTabFechasBtn', 'asistPanelFechas'],
        reporte: ['asistTabReporteBtn', 'asistPanelReporte'],
    };
    Object.entries(map).forEach(([k, [btnId, panelId]]) => {
        const b = document.getElementById(btnId);
        const p = document.getElementById(panelId);
        if(b) b.classList.toggle('active', k === tab);
        if(p) p.style.display = k === tab ? 'block' : 'none';
    });

    if(tab === 'lista'){
        await cargarListaAsistencia();
    } else if(tab === 'fechas'){
        await renderTabFechasAsistencia();
    } else if(tab === 'reporte'){
        await verReporteAsist();
    }
}

async function irAFechaAsistencia(fecha){
    const inp = document.getElementById('fechaAsist');
    if(inp) inp.value = fecha;
    await switchAsistTab('lista');
}

async function renderTabFechasAsistencia(){
    if(!_asistGrupoActual) return;
    const box = document.getElementById('asistPanelFechas');
    if(!box) return;
    box.innerHTML = '<div class="spinner"></div>';

    const res = await apiCall(`/asistencia/agrupacion/${_asistGrupoActual.id}/fechas`);
    if(!res || !res.ok){
        let msg = 'Error consultando fechas de asistencia.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        box.innerHTML = `<div class="asist-error-box">${escapeHtml(msg)}</div>`;
        return;
    }
    _asistFechasData = await res.json();
    const cargadas = _asistFechasData.fechas_cargadas || [];
    const pendientes = _asistFechasData.fechas_no_cargadas || [];

    const chipC = document.getElementById('chipCargadasDetail');
    const chipP = document.getElementById('chipPendientesDetail');
    const tabBtn = document.getElementById('asistTabFechasBtn');
    if(chipC) chipC.innerHTML = `<i class="fa-solid fa-check"></i> ${cargadas.length} cargadas`;
    if(chipP){
        chipP.className = `badge ${pendientes.length>0?'badge-warning':'badge-success'}`;
        chipP.innerHTML = `<i class="fa-solid fa-clock"></i> ${pendientes.length} sin cargar`;
    }
    if(tabBtn) tabBtn.innerHTML = `<i class="fa-solid fa-calendar-check"></i> Cargadas / No Cargadas (${pendientes.length})`;

    const pendHtml = pendientes.length === 0
        ? `<div class="asist-status-banner is-loaded" style="margin-bottom:20px;">
                <i class="fa-solid fa-circle-check"></i>
                <span><strong>¡Todo al día!</strong> Todos los ensayos programados en el cronograma hasta hoy tienen su asistencia cargada.</span>
           </div>`
        : `<div style="margin-bottom:24px;">
                <h4 style="margin:0 0 10px;color:#b45309;"><i class="fa-solid fa-clock"></i> Ensayos del Cronograma Sin Cargar (${pendientes.length})</h4>
                <div class="asist-pending-list">
                    ${pendientes.map(p => `
                    <div class="asist-pending-item">
                        <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                <strong>${escapeHtml(p.fecha)}</strong>
                                <span class="badge ${p.es_hoy ? 'badge-danger' : 'badge-warning'}">${p.es_hoy ? 'HOY' : escapeHtml(p.tipo).toUpperCase()}</span>
                                <strong>${escapeHtml(p.titulo)}</strong>
                            </div>
                            <small style="color:var(--text-muted);">
                                <i class="fa-regular fa-clock"></i> ${escapeHtml(p.hora_inicio)} – ${escapeHtml(p.hora_fin)} ·
                                <i class="fa-solid fa-location-dot"></i> ${escapeHtml(p.lugar)}
                            </small>
                        </div>
                        <button type="button" onclick="irAFechaAsistencia('${escapeAttr(p.fecha)}')" class="btn-ui btn-ui-primary">
                            <i class="fa-solid fa-pen-to-square"></i> Pasar lista
                        </button>
                    </div>`).join('')}
                </div>
           </div>`;

    const cargHtml = `
        <h4 style="margin:0 0 10px;color:var(--text);"><i class="fa-solid fa-check-to-slot" style="color:var(--primary);"></i> Asistencias Cargadas (${cargadas.length})</h4>
        ${cargadas.length === 0
            ? '<p style="padding:18px;text-align:center;color:var(--text-muted);">Aún no hay asistencias registradas en esta agrupación.</p>'
            : `<div class="table-scroll"><table class="members-table">
                <thead>
                    <tr>
                        <th>Fecha</th>
                        <th>Ensayo / Sesión</th>
                        <th>Registrados</th>
                        <th>Presentes</th>
                        <th>Ausentes</th>
                        <th>Justif.</th>
                        <th>Retrasos</th>
                        <th>% Efectiva</th>
                        <th>Acción</th>
                    </tr>
                </thead>
                <tbody>
                    ${cargadas.map(c => `
                    <tr>
                        <td style="white-space:nowrap;"><strong>${escapeHtml(c.fecha)}</strong></td>
                        <td>${c.evento_titulo ? escapeHtml(c.evento_titulo) : '<span style="color:var(--text-muted);">Sesión regular / manual</span>'}</td>
                        <td><span class="badge ${c.completa?'badge-success':'badge-warning'}">${c.total_registrados}/${c.total_alumnos}</span></td>
                        <td style="color:#2e7d32;font-weight:700;">${c.presentes}</td>
                        <td style="color:#c62828;font-weight:700;">${c.ausentes}</td>
                        <td>${c.justificados}</td>
                        <td>${c.retrasos}</td>
                        <td><strong>${c.porcentaje_asistencia}%</strong></td>
                        <td>
                            <button type="button" onclick="irAFechaAsistencia('${escapeAttr(c.fecha)}')" class="btn-action edit">
                                <i class="fa-solid fa-eye"></i> Ver / Editar
                            </button>
                        </td>
                    </tr>`).join('')}
                </tbody>
               </table></div>`}`;

    box.innerHTML = pendHtml + cargHtml;
}

async function renderAsistenciaAlumno(){
    let alumnoId = localStorage.getItem('alumnoId');
    if(!alumnoId){
        const meRes = await apiCall('/auth/me');
        if(meRes && meRes.ok){
            const me = await meRes.json().catch(()=>null);
            if(me && me.alumno_id) { alumnoId = me.alumno_id; localStorage.setItem('alumnoId', alumnoId); }
            else if(me && me.id) { alumnoId = me.id; }
        }
    }
    if(!alumnoId) alumnoId = USER_ID;
    const res = await apiCall(`/asistencia/alumno/${alumnoId}`);
    if(!res || !res.ok){
        document.getElementById('contentBody').innerHTML = '<p>No se encontraron registros de asistencia personales.</p>';
        return;
    }
    const d = await res.json();
    const html = `
    ${d.truncado ? `<div style="background:#fff8e1;padding:10px;border-radius:8px;margin-bottom:12px;font-weight:600;">Historial parcial: mostrando ${d.total_registros} de ${d.total_reales}. Solicite reporte completo a secretaría.</div>` : ''}
    <div style="background:var(--card-bg-subtle);padding:20px;border-radius:12px;margin-bottom:25px;border:1px solid var(--border);">
        <h3 style="margin-bottom:15px;color:var(--text);">Mi Récord Personal de Asistencia</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:15px;text-align:center;">
            <div style="background:var(--card-bg);border:1px solid var(--border);padding:15px;border-radius:10px;box-shadow:0 2px 5px rgba(0,0,0,0.05);">
                <div style="font-size:1.8rem;font-weight:bold;color:var(--text);">${d.total_registros}</div>
                <div style="font-size:0.85rem;color:var(--text-muted);">Total Clases</div>
            </div>
            <div style="background:var(--card-bg);border:1px solid var(--border);padding:15px;border-radius:10px;box-shadow:0 2px 5px rgba(0,0,0,0.05);">
                <div style="font-size:1.8rem;font-weight:bold;color:#2e7d32;">${d.presentes}</div>
                <div style="font-size:0.85rem;color:var(--text-muted);">Presente</div>
            </div>
            <div style="background:var(--card-bg);border:1px solid var(--border);padding:15px;border-radius:10px;box-shadow:0 2px 5px rgba(0,0,0,0.05);">
                <div style="font-size:1.8rem;font-weight:bold;color:#c62828;">${d.inasistencias_acumuladas}</div>
                <div style="font-size:0.85rem;color:var(--text-muted);">Ausente</div>
            </div>
            <div style="background:var(--card-bg);border:1px solid var(--border);padding:15px;border-radius:10px;box-shadow:0 2px 5px rgba(0,0,0,0.05);">
                <div style="font-size:1.8rem;font-weight:bold;color:#1565c0;">${d.justificados}</div>
                <div style="font-size:0.85rem;color:var(--text-muted);">Justificados</div>
            </div>
            <div style="background:var(--card-bg);border:1px solid var(--border);padding:15px;border-radius:10px;box-shadow:0 2px 5px rgba(0,0,0,0.05);">
                <div style="font-size:1.8rem;font-weight:bold;color:#f57f17;">${d.porcentaje_inasistencias}%</div>
                <div style="font-size:0.85rem;color:var(--text-muted);">% Inasistencias</div>
            </div>
        </div>
        ${d.en_riesgo ? `
        <div style="margin-top:20px;background:#ffebee;color:#c62828;padding:15px;border-radius:8px;font-weight:bold;display:flex;align-items:center;gap:10px;">
            <i class="fa-solid fa-triangle-exclamation fa-lg"></i>
            ATENCIÓN: Tu porcentaje de inasistencias (${d.porcentaje_inasistencias}%) ha superado el umbral permitido (25%). Estás en riesgo de exclusión de la agrupación. Contacta al profesor.
        </div>` : ''}
    </div>
    <h3>Historial de Fechas</h3>
    <div class="table-scroll">
    <table class="members-table">
        <thead><tr><th>Fecha</th><th>Estado</th><th>Observaciones</th></tr></thead>
        <tbody>
            ${d.historial.length === 0 ? '<tr><td colspan="3">Sin registros aún.</td></tr>' :
                d.historial.map(r => `
                    <tr>
                        <td>${escapeHtml(r.fecha) || '-'}</td>
                        <td><span class="badge ${r.estado==='presente'?'badge-success':r.estado==='ausente'?'badge-danger':'badge-warning'}">${escapeHtml(r.estado)}</span></td>
                        <td>${escapeHtml(r.observaciones) || '-'}</td>
                    </tr>`).join('')}
        </tbody>
    </table>
    </div>`;
    document.getElementById('contentBody').innerHTML = html;
}

async function cargarListaAsistencia(){
    const agrupId = _asistGrupoActual ? _asistGrupoActual.id : document.getElementById('selAgrupAsist')?.value;
    const fecha = document.getElementById('fechaAsist')?.value;
    const tablaBox = document.getElementById('tablaAsistencia');
    const bannerBox = document.getElementById('estadoFechaAsistBanner');
    if(!agrupId || !fecha){
        showToast('Selecciona la fecha para cargar la lista.', 'warning');
        return;
    }
    if(tablaBox) tablaBox.innerHTML = '<div class="spinner"></div>';

    const res = await apiCall(`/asistencia/agrupacion/${agrupId}/fecha/${fecha}`);
    if(!res || !res.ok){
        let msg = 'Error al cargar la lista de asistencia.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
        if(bannerBox) bannerBox.innerHTML = '';
        if(tablaBox) tablaBox.innerHTML = `<div class="asist-error-box">${escapeHtml(msg)}</div>`;
        return;
    }
    const alumnos = await res.json();
    window._asistenciaAlumnos = alumnos;

    const registrados = alumnos.filter(a => a.estado && a.estado !== 'no_registrado').length;
    const cargadaInfo = (_asistFechasData?.fechas_cargadas || []).find(f => f.fecha === fecha);
    const pendInfo = (_asistFechasData?.fechas_no_cargadas || []).find(f => f.fecha === fecha);
    const evNombre = cargadaInfo?.evento_titulo || pendInfo?.titulo || '';

    if(bannerBox){
        if(registrados > 0){
            bannerBox.innerHTML = `
            <div class="asist-status-banner is-loaded">
                <i class="fa-solid fa-circle-check"></i>
                <span><strong>Asistencia CARGADA para ${escapeHtml(fecha)}</strong> (${registrados} de ${alumnos.length} registrados)${evNombre ? ` · ${escapeHtml(evNombre)}` : ''}. Puedes editar y guardar cambios.</span>
            </div>`;
        } else {
            bannerBox.innerHTML = `
            <div class="asist-status-banner is-pending">
                <i class="fa-solid fa-clock"></i>
                <span><strong>Asistencia NO CARGADA para ${escapeHtml(fecha)}</strong>${evNombre ? ` · ${escapeHtml(evNombre)}` : ''}. Marca los estados y presiona <strong>Guardar Asistencia</strong>.</span>
            </div>`;
        }
    }

    const html = `<div class="table-scroll"><table class="members-table" id="tablaAsistReal">
        <thead><tr><th>#</th><th>Integrante</th><th>Cédula</th><th>Estado Guardado</th><th>Presente</th><th>Ausente</th><th>Justificado</th><th>Retraso</th><th>Observación</th></tr></thead>
        <tbody>${alumnos.length === 0 ? '<tr><td colspan="9" style="text-align:center;padding:20px;">No se encontraron integrantes asignados a esta agrupación.</td></tr>' :
            alumnos.map((a,i)=>{
                const stBadge = a.estado === 'presente'
                    ? '<span class="badge badge-success">Presente</span>'
                    : a.estado === 'ausente'
                    ? '<span class="badge badge-danger">Ausente</span>'
                    : a.estado === 'justificado'
                    ? '<span class="badge badge-info">Justificado</span>'
                    : a.estado === 'retraso'
                    ? '<span class="badge badge-warning">Retraso</span>'
                    : '<span class="badge" style="background:var(--border);color:var(--text-muted);">Sin registrar</span>';
                return `
                <tr data-search="${escapeAttr((a.nombre + ' ' + (a.cedula||'')).toLowerCase())}">
                    <td>${i+1}</td>
                    <td><strong>${escapeHtml(a.nombre)}</strong></td>
                    <td>${escapeHtml(a.cedula) || '-'}</td>
                    <td>${stBadge}</td>
                    <td><input type="radio" name="asist_${a.alumno_id}" value="presente" ${a.estado==='presente'||a.estado==='no_registrado'?'checked':''}></td>
                    <td><input type="radio" name="asist_${a.alumno_id}" value="ausente" ${a.estado==='ausente'?'checked':''}></td>
                    <td><input type="radio" name="asist_${a.alumno_id}" value="justificado" ${a.estado==='justificado'?'checked':''}></td>
                    <td><input type="radio" name="asist_${a.alumno_id}" value="retraso" ${a.estado==='retraso'?'checked':''}></td>
                    <td><input type="text" id="obs_${a.alumno_id}" class="login-input" style="min-width:140px;margin:0;" maxlength="500" placeholder="Motivo…" value="${escapeAttr(a.observaciones || '')}"></td>
                </tr>`;
            }).join('')}
        </tbody></table></div>`;
    if(tablaBox) tablaBox.innerHTML = html;
    filtrarTablaAsistencia();
}

function filtrarTablaAsistencia(){
    const q = (document.getElementById('buscarAlumnoAsist')?.value || '').trim().toLowerCase();
    const rows = document.querySelectorAll('#tablaAsistReal tbody tr[data-search]');
    rows.forEach(tr => {
        tr.style.display = (!q || tr.dataset.search.includes(q)) ? '' : 'none';
    });
}

function marcarTodosPresentes(){
    const alumnos = window._asistenciaAlumnos || [];
    alumnos.forEach(a => {
        const radios = document.getElementsByName(`asist_${a.alumno_id}`);
        radios.forEach(r => { if(r.value === 'presente') r.checked = true; });
    });
    showToast('Todos marcados como Presente. Presiona Guardar Asistencia.', 'info');
}

async function guardarAsistencia(){
    const agrupId = _asistGrupoActual ? _asistGrupoActual.id : document.getElementById('selAgrupAsist')?.value;
    const fecha = document.getElementById('fechaAsist')?.value;
    const alumnos = window._asistenciaAlumnos || [];
    if(!agrupId || !fecha || alumnos.length === 0){
        showToast('No hay integrantes cargados para guardar.', 'warning');
        return;
    }

    const registros = alumnos.map(a => {
        const radios = document.getElementsByName(`asist_${a.alumno_id}`);
        let estado = 'presente';
        radios.forEach(r => { if(r.checked) estado = r.value; });
        const obsEl = document.getElementById(`obs_${a.alumno_id}`);
        return { alumno_id: a.alumno_id, estado, observaciones: obsEl ? obsEl.value.trim().slice(0,500) : '' };
    });

    const res = await apiCall('/asistencia/registrar', 'POST', {
        agrupacion_id: parseInt(agrupId, 10), fecha, registros
    });
    if(res && res.ok){
        const dj = await res.json().catch(() => ({}));
        showToast(`Asistencia guardada (${dj.total || registros.length} registros).`, 'success');
        // Refrescar resumen y fechas conectadas al cronograma
        const [fRes, rRes] = await Promise.all([
            apiCall(`/asistencia/agrupacion/${agrupId}/fechas`),
            apiCall('/asistencia/resumen-agrupaciones'),
        ]);
        if(fRes && fRes.ok) _asistFechasData = await fRes.json();
        if(rRes && rRes.ok) _asistResumenCache = await rRes.json();
        if(_asistFechasData){
            const cLen = (_asistFechasData.fechas_cargadas || []).length;
            const pLen = (_asistFechasData.fechas_no_cargadas || []).length;
            const chipC = document.getElementById('chipCargadasDetail');
            const chipP = document.getElementById('chipPendientesDetail');
            const tabBtn = document.getElementById('asistTabFechasBtn');
            if(chipC) chipC.innerHTML = `<i class="fa-solid fa-check"></i> ${cLen} cargadas`;
            if(chipP){
                chipP.className = `badge ${pLen>0?'badge-warning':'badge-success'}`;
                chipP.innerHTML = `<i class="fa-solid fa-clock"></i> ${pLen} sin cargar`;
            }
            if(tabBtn) tabBtn.innerHTML = `<i class="fa-solid fa-calendar-check"></i> Cargadas / No Cargadas (${pLen})`;
        }
        await cargarListaAsistencia();
    } else {
        let msg = 'Error al guardar asistencia.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
    }
}

async function verReporteAsist(){
    const agrupId = _asistGrupoActual ? _asistGrupoActual.id : document.getElementById('selAgrupAsist')?.value;
    const box = document.getElementById('reporteAsistencia');
    if(!agrupId){
        showToast('Selecciona una agrupación.', 'warning');
        return;
    }
    if(box) box.innerHTML = '<div class="spinner"></div>';

    const params = new URLSearchParams();
    const fd = document.getElementById('repFechaDesde')?.value;
    const fh = document.getElementById('repFechaHasta')?.value;
    if(fd) params.set('fecha_desde', fd);
    if(fh) params.set('fecha_hasta', fh);
    const qs = params.toString() ? '?' + params.toString() : '';

    const res = await apiCall(`/asistencia/reporte/${agrupId}${qs}`);
    if(!res || !res.ok){
        let msg = 'Error al cargar el reporte de asistencia.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
        if(box) box.innerHTML = `<div class="asist-error-box">${escapeHtml(msg)}</div>`;
        return;
    }
    const data = await res.json();
    const enRiesgoCount = data.filter(r => r.en_riesgo).length;
    const html = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <h3 style="margin:0;">Reporte de Asistencia e Inasistencias</h3>
        <span class="badge ${enRiesgoCount>0?'badge-danger':'badge-success'}">
            ${enRiesgoCount>0 ? `⚠️ ${enRiesgoCount} en riesgo (&ge;25%)` : '✅ Sin alertas de riesgo'}
        </span>
    </div>
    <div class="table-scroll">
    <table class="members-table">
        <thead><tr><th>#</th><th>Integrante</th><th>Cédula</th><th>Sesiones</th><th>% Asistencia</th><th>% Inasistencias</th><th>Estado</th></tr></thead>
        <tbody>${data.length === 0 ? '<tr><td colspan="7" style="text-align:center;padding:20px;">No hay integrantes registrados en esta agrupación.</td></tr>' :
            data.map((r,i)=>`
            <tr class="${r.en_riesgo ? 'asist-risk-row' : ''}">
                <td>${i+1}</td>
                <td><strong>${escapeHtml(r.nombre)}</strong></td>
                <td>${escapeHtml(r.cedula || '-')}</td>
                <td>${r.total_registros}</td>
                <td>${r.porcentaje_asistencia}%</td>
                <td>${r.porcentaje_inasistencias}%</td>
                <td>${r.en_riesgo ? '<span class="badge badge-danger">⚠️ EN RIESGO</span>' : '<span class="badge badge-success">Normal</span>'}</td>
            </tr>`).join('')}
        </tbody></table></div>`;
    if(box) box.innerHTML = html;
}

async function exportarCSVAsist(agrupIdOpt){
    const agrupId = agrupIdOpt || (_asistGrupoActual ? _asistGrupoActual.id : document.getElementById('selAgrupAsist')?.value);
    if(!agrupId){
        showToast('Selecciona una agrupación para exportar.', 'warning');
        return;
    }
    const params = new URLSearchParams();
    if(!agrupIdOpt){
        const fd = document.getElementById('repFechaDesde')?.value;
        const fh = document.getElementById('repFechaHasta')?.value;
        if(fd) params.set('fecha_desde', fd);
        if(fh) params.set('fecha_hasta', fh);
    }
    const qs = params.toString() ? '?' + params.toString() : '';

    const res = await apiCall(`/asistencia/exportar/${agrupId}${qs}`);
    if(!res || !res.ok){
        let msg = 'Error exportando CSV.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        showToast(msg, 'error');
        return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_asistencia_agrupacion_${agrupId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Reporte CSV descargado.', 'success');
}
