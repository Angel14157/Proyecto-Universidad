const API = '/api/v1';
const USER_ROLE = localStorage.getItem('role') || 'alumno';
const USER_ID = localStorage.getItem('userId');

const getToken = () => localStorage.getItem('token');
const authHeaders = () => ({"Authorization": "Bearer " + getToken()});

// Sanitización XSS: escapa datos de usuario antes de insertar en innerHTML
function escapeHtml(str){
    if(str == null) return '';
    return String(str).replace(/[&<>"']/g, function(m){
        return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];
    });
}
function escapeAttr(str){ return escapeHtml(str).replace(/`/g, '&#96;'); }
function _items(d){ return Array.isArray(d) ? d : ((d && d.items) ? d.items : []); }
function _avisoTruncado(d){
    if(d && !Array.isArray(d) && (d.truncated || (d.total && d.items && d.total > d.items.length))){
        const total = d.total || '?';
        const n = (d.items || []).length;
        return `<div style="background:#fff8e1;padding:10px;border-radius:8px;margin-bottom:12px;font-weight:600;">Mostrando ${n} de ${total}. Use la paginación o filtros para ver el resto.</div>`;
    }
    return '';
}
// Controles de paginación para respuestas {items,total,page,pages}.
// fnName: función global que recibe el número de página (1-based).
function _pagControls(d, fnName){
    if(!d || Array.isArray(d) || !d.pages || d.pages <= 1) return '';
    const page = d.page || 1;
    const total = (d.total != null) ? d.total : '?';
    const btn = 'padding:8px 14px;border:1px solid var(--border-color,#e2e8f0);background:var(--card-bg,#fff);color:var(--text,#1e293b);border-radius:6px;cursor:pointer;font-weight:600;';
    const prev = page > 1 ? `<button type="button" style="${btn}" onclick="${fnName}(${page-1})">◀ Anterior</button>` : '';
    const next = page < d.pages ? `<button type="button" style="${btn}" onclick="${fnName}(${page+1})">Siguiente ▶</button>` : '';
    return `<div style="display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap;margin:14px 0;font-weight:600;text-align:center;">
        ${prev}<span>Página ${page} de ${d.pages} · ${total} en total</span>${next}
    </div>`;
}

function checkAuth(){
    if(!getToken()){ window.location.href = '/login'; return false; }
    const nombre = localStorage.getItem('nombre') || 'Usuario';
    document.getElementById('userName').textContent = nombre;
    const roleBadge = document.getElementById('userRoleBadge');
    if(roleBadge) roleBadge.textContent = USER_ROLE.toUpperCase();
    const mobileUser = document.getElementById('sidebarMobileUser');
    if(mobileUser){
        mobileUser.innerHTML = `
            <div class="sidebar-mobile-user-head">
                <div class="sidebar-mobile-avatar"><i class="fa-solid fa-user"></i></div>
                <div class="sidebar-mobile-meta">
                    <strong>${escapeHtml(nombre)}</strong>
                    <span class="badge badge-info">${escapeHtml(USER_ROLE.toUpperCase())}</span>
                </div>
            </div>`;
    }
    return true;
}

async function apiCall(path, method='GET', body, _retried){
    const opts = { method, headers: authHeaders() };
    if(body && !(body instanceof FormData)){
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
    } else if(body instanceof FormData){
        opts.body = body;
    }
    try {
        const res = await fetch(API + path, opts);
        if(res.status === 403){
            try {
                const clone = res.clone();
                const ej = await clone.json().catch(()=>null);
                if(ej && ej.requiere_cambio_clave){
                    mostrarModalCambioClave(true);
                    return res;
                }
            } catch(e){}
        }
        if(res.status === 401 && !_retried && localStorage.getItem('refresh_token')){
            // Intenta rotar access con refresh (access ahora dura 2h)
            try {
                const rr = await fetch(API + '/auth/refresh', {
                    method: 'POST',
                    headers: {"Authorization": "Bearer " + localStorage.getItem('refresh_token')}
                });
                if(rr.ok){
                    const dj = await rr.json();
                    localStorage.setItem('token', dj.access_token);
                    return apiCall(path, method, body, true);
                }
            } catch(e){ /* cae a logout */ }
            localStorage.clear(); window.location.href='/login'; return null;
        }
        if(res.status === 401){ localStorage.clear(); window.location.href='/login'; return null; }
        return res;
    } catch(e) {
        console.error('API call failed', e);
        return null;
    }
}

function debounce(fn, ms){
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function fechaLocalHoy(){
    // Fecha local del navegador (evita el desfase UTC de toISOString en Venezuela UTC-4)
    const d = new Date();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const day = String(d.getDate()).padStart(2,'0');
    return `${d.getFullYear()}-${m}-${day}`;
}

async function loadSidebar(){
    const res = await apiCall('/auth/menu');
    if(!res) return;
    const items = await res.json();
    const sidebar = document.getElementById('sidebarContent');
    sidebar.innerHTML = items.map((it, i) =>
        `<button class="side-btn ${i===0 ? 'active':''}" data-module="${it.name}" onclick="navigateTo('${it.name}')">
            <i class="fa-solid ${it.icon}"></i> ${it.label}
        </button>`
    ).join('') + `
    <hr class="sidebar-divider">
    <a href="/" class="side-btn"><i class="fa-solid fa-house"></i> Inicio Portal</a>`;
    
    if(items.length > 0) navigateTo(items[0].name);
}

async function navigateTo(module){
    const titles = {
        inicio: 'Dashboard de Administración',
        asistencia: 'Control de Asistencia',
        partituras: 'Biblioteca Virtual de Partituras',
        cronograma: 'Cronograma Activo',
        audiciones: 'Admisiones y Audiciones',
        usuarios: 'Gestión Integral de Usuarios',
    };
    document.getElementById('contentTitle').textContent = titles[module] || module;
    const body = document.getElementById('contentBody');
    body.classList.remove('fade-enter');
    body.innerHTML = '<div class="spinner"></div>';
    document.querySelectorAll('.side-btn').forEach(b => b.classList.remove('active'));
    const btn = document.querySelector(`[data-module="${module}"]`);
    if(btn) btn.classList.add('active');

    if(window.innerWidth <= 860){
        const sidebar = document.getElementById('mainSidebar');
        const overlay = document.getElementById('sidebarOverlay');
        sidebar.classList.remove('open');
        overlay.classList.remove('show');
    }
    try {
        if(module === 'inicio') await renderInicio();
        else if(module === 'asistencia') await renderAsistencia();
        else if(module === 'partituras') await renderPartituras();
        else if(module === 'cronograma') await renderCronograma();
        else if(module === 'audiciones') await renderAudiciones();
        else if(module === 'usuarios') await renderUsuarios();
        document.getElementById('contentBody').classList.add('fade-enter');
    } catch(e){
        document.getElementById('contentBody').innerHTML = '<p style="color:#c62828;padding:20px;text-align:center;">Error al cargar el módulo.</p>';
        console.error(e);
    }
}

function showModal(html){
    const el = document.getElementById('modalContainer');
    // html aquí es generado internamente, no datos de usuario directo; si contiene datos, ya vienen escapados con escapeHtml
    el.innerHTML = `<div class="modal-overlay" onclick="closeModal(event)"><div class="modal-box" onclick="event.stopPropagation()">${html}</div></div>`;
    el.style.display = 'block';
}

function closeModal(e){
    if(e) e.stopPropagation();
    document.getElementById('modalContainer').style.display = 'none';
}

function showToast(msg, type='success'){
    const container = document.getElementById('toastContainer');
    if(!container) return;
    const icons = {success:'fa-check-circle', error:'fa-exclamation-circle', warning:'fa-exclamation-triangle', info:'fa-info-circle'};
    const icon = icons[type] || icons.info;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<i class="fa-solid ${icon}"></i> ${escapeHtml(msg)}`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('toast-exit');
        setTimeout(() => toast.remove(), 400);
    }, 3000);
}

function applyTheme(theme){
    const valid = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', valid);
    const meta = document.getElementById('metaColorScheme');
    if(meta) meta.setAttribute('content', valid === 'dark' ? 'only dark' : 'only light');
    const tc = document.getElementById('metaThemeColor');
    if(tc) tc.setAttribute('content', valid === 'dark' ? '#0e141d' : '#111827');
    updateThemeUI(valid);
}

function initTheme(){
    applyTheme(localStorage.getItem('theme') || 'light');
}

function toggleTheme(){
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', next);
    applyTheme(next);
}

function updateThemeUI(theme){
    const icon = document.getElementById('themeIcon');
    const label = document.getElementById('themeLabel');
    if(!icon || !label) return;
    if(theme === 'dark'){
        icon.className = 'fa-solid fa-sun';
        label.textContent = 'Claro';
    } else {
        icon.className = 'fa-solid fa-moon';
        label.textContent = 'Oscuro';
    }
}

/* ─────────────────────────────────────────────────────────────
   0. DASHBOARD DE ADMINISTRACIÓN (ESTADÍSTICAS Y GRÁFICOS)
   ───────────────────────────────────────────────────────────── */
function animateCounter(el, target, suffix=''){
    if(!el) return;
    const isFloat = String(target).includes('.');
    const end = parseFloat(target) || 0;
    const duration = 650;
    const startTime = performance.now();
    function tick(now){
        const p = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = end * eased;
        el.textContent = (isFloat ? val.toFixed(1) : Math.round(val)) + suffix;
        if(p < 1) requestAnimationFrame(tick);
        else el.textContent = (isFloat ? end.toFixed(1) : Math.round(end)) + suffix;
    }
    requestAnimationFrame(tick);
}

function renderDonutRolesSVG(roles){
    const items = [
        { key: 'alumno', label: 'Alumnos', color: '#008f6b' },
        { key: 'profesor', label: 'Profesores', color: '#0284c7' },
        { key: 'secretaria', label: 'Secretaría', color: '#d97706' },
        // { key: 'jurado', label: 'Jurados', color: '#7c3aed' }, // Oculto temporalmente con audiciones
        { key: 'admin', label: 'Admins', color: '#d9485f' },
    ];
    const total = items.reduce((acc, it) => acc + (roles[it.key] || 0), 0);
    const radius = 46;
    const circ = 2 * Math.PI * radius;
    let offset = 0;
    const segments = total > 0 ? items.map(it => {
        const v = roles[it.key] || 0;
        if(v === 0) return '';
        const dash = (v / total) * circ;
        const seg = `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${it.color}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)" />`;
        offset += dash;
        return seg;
    }).join('') : `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="var(--border)" stroke-width="14" />`;

    const legend = items.map(it => `
        <div class="donut-legend-item">
            <span class="donut-dot" style="background:${it.color};"></span>
            <span class="donut-legend-label">${it.label}</span>
            <strong class="donut-legend-val">${roles[it.key] || 0}</strong>
        </div>`).join('');

    return `
    <div class="donut-wrap">
        <div class="donut-svg-box">
            <svg viewBox="0 0 120 120" width="128" height="128" aria-label="Distribución de usuarios por rol">
                <circle cx="60" cy="60" r="${radius}" fill="none" stroke="var(--border)" stroke-width="14" opacity="0.35" />
                ${segments}
            </svg>
            <div class="donut-center">
                <div class="donut-center-num">${total}</div>
                <div class="donut-center-sub">Activos</div>
            </div>
        </div>
        <div class="donut-legend">${legend}</div>
    </div>`;
}

async function renderInicio(){
    const res = await apiCall('/dashboard/stats');
    if(!res || !res.ok){
        document.getElementById('contentBody').innerHTML = '<p>Error al cargar estadísticas.</p>';
        return;
    }
    const s = await res.json();
    const agrupaciones = s.agrupaciones_resumen || [];
    const roles = s.roles_distribucion || {};
    const eventos = s.proximos_eventos || [];

    const agrupBarsHtml = agrupaciones.length === 0
        ? '<p class="dash-empty">No hay agrupaciones activas registradas.</p>'
        : agrupaciones.map(ag => {
            const tieneAsist = ag.porcentaje_asistencia !== null && ag.porcentaje_asistencia !== undefined;
            const pct = tieneAsist ? ag.porcentaje_asistencia : 0;
            const barColor = !tieneAsist ? 'var(--border-strong)' : pct >= 75 ? 'var(--primary)' : 'var(--secondary)';
            return `
            <div class="agrup-bar-row">
                <div class="agrup-bar-head">
                    <div>
                        <strong>${escapeHtml(ag.nombre)}</strong>
                        <span class="agrup-meta-pill">${escapeHtml(ag.tipo)} · ${ag.alumnos} alumno${ag.alumnos === 1 ? '' : 's'}</span>
                    </div>
                    <span class="agrup-pct">${tieneAsist ? pct + '%' : 'Sin registros'}</span>
                </div>
                <div class="agrup-bar-track">
                    <div class="agrup-bar-fill" style="width:${tieneAsist ? Math.max(4, pct) : 0}%;background:${barColor};"></div>
                </div>
            </div>`;
        }).join('');

    const eventosHtml = eventos.length === 0
        ? `<div class="dash-empty-box">
                <i class="fa-regular fa-calendar"></i>
                <div>
                    <strong>Sin ensayos ni conciertos próximos</strong>
                    <p>Programa una actividad en el cronograma para mostrarla aquí.</p>
                </div>
           </div>`
        : eventos.map(ev => `
            <div class="dash-event-item">
                <span class="badge ${ev.tipo==='concierto'?'badge-danger':ev.tipo==='ensayo'?'badge-info':'badge-warning'}">${escapeHtml(ev.tipo)}</span>
                <div class="dash-event-info">
                    <strong>${escapeHtml(ev.titulo)}</strong>
                    <small>${escapeHtml(ev.agrupacion_nombre)} · ${escapeHtml((ev.fecha_inicio||'').replace('T',' ').substring(0,16))} · ${escapeHtml(ev.lugar)}</small>
                </div>
            </div>`).join('');

    const html = `
    <div class="stats-grid">
        <div class="stat-card">
            <div class="stat-icon"><i class="fa-solid fa-users"></i></div>
            <div class="stat-info">
                <div class="stat-number" id="kpiUsuarios">0</div>
                <div class="stat-label">Usuarios Activos</div>
            </div>
        </div>
        <div class="stat-card">
            <div class="stat-icon"><i class="fa-solid fa-music"></i></div>
            <div class="stat-info">
                <div class="stat-number" id="kpiAgrup">0</div>
                <div class="stat-label">Agrupaciones Activas</div>
            </div>
        </div>
        <div class="stat-card">
            <div class="stat-icon"><i class="fa-solid fa-calendar-check"></i></div>
            <div class="stat-info">
                <div class="stat-number" id="kpiAsist">0%</div>
                <div class="stat-label">Asistencia Global</div>
            </div>
        </div>
        <div class="stat-card">
            <div class="stat-icon stat-icon-accent"><i class="fa-solid fa-file-pdf"></i></div>
            <div class="stat-info">
                <div class="stat-number" id="kpiPart">0</div>
                <div class="stat-label">Partituras en Biblioteca</div>
            </div>
        </div>
    </div>

    <div class="dash-panels-grid">
        <section class="dash-panel">
            <div class="dash-panel-head">
                <div>
                    <h3><i class="fa-solid fa-chart-column"></i> Agrupaciones y Asistencia</h3>
                    <p>Rendimiento de asistencia y matrícula por agrupación</p>
                </div>
                <button type="button" class="btn-ui btn-ui-soft" onclick="navigateTo('asistencia')">
                    Pasar lista <i class="fa-solid fa-arrow-right"></i>
                </button>
            </div>
            <div class="agrup-bars-list">${agrupBarsHtml}</div>
        </section>

        <section class="dash-panel">
            <div class="dash-panel-head">
                <div>
                    <h3><i class="fa-solid fa-chart-pie"></i> Comunidad por Rol</h3>
                    <p>Distribución de cuentas activas del núcleo</p>
                </div>
                <button type="button" class="btn-ui btn-ui-soft" onclick="navigateTo('usuarios')">
                    Gestionar <i class="fa-solid fa-arrow-right"></i>
                </button>
            </div>
            ${renderDonutRolesSVG(roles)}
        </section>
    </div>

    <div class="dash-panels-grid" style="margin-top:20px;">
        <section class="dash-panel">
            <div class="dash-panel-head">
                <div>
                    <h3><i class="fa-solid fa-calendar-days"></i> Próximas Actividades</h3>
                    <p>Ensayos, conciertos y clases programadas</p>
                </div>
                <button type="button" class="btn-ui btn-ui-soft" onclick="navigateTo('cronograma')">
                    Ver cronograma <i class="fa-solid fa-arrow-right"></i>
                </button>
            </div>
            <div class="dash-events-list">${eventosHtml}</div>
        </section>

        <section class="dash-panel">
            <div class="dash-panel-head">
                <div>
                    <h3><i class="fa-solid fa-bolt"></i> Acciones Rápidas</h3>
                    <p>Atajos frecuentes de administración (${s.total_partituras || 0} partitura${s.total_partituras === 1 ? '' : 's'} en biblioteca)</p>
                </div>
            </div>
            <div class="quick-actions-grid">
                <button type="button" class="quick-action-card" onclick="navigateTo('usuarios')">
                    <i class="fa-solid fa-id-card"></i>
                    <span>Pre-registrar por cédula</span>
                </button>
                <button type="button" class="quick-action-card" onclick="navigateTo('partituras')">
                    <i class="fa-solid fa-file-pdf"></i>
                    <span>Biblioteca de partituras</span>
                </button>
                <button type="button" class="quick-action-card" onclick="navigateTo('cronograma')">
                    <i class="fa-solid fa-calendar-days"></i>
                    <span>Programar actividades</span>
                </button>
            </div>
        </section>
    </div>`;

    document.getElementById('contentBody').innerHTML = html;

    animateCounter(document.getElementById('kpiUsuarios'), s.total_usuarios || 0);
    animateCounter(document.getElementById('kpiAgrup'), s.total_agrupaciones || 0);
    animateCounter(document.getElementById('kpiAsist'), s.porcentaje_asistencia_global || 0, '%');
    animateCounter(document.getElementById('kpiPart'), s.total_partituras || 0);
}

function mostrarModalCambioClave(obligatorio=false){
    if(document.getElementById('formCambioClave')) return;
    showModal(`
        <h3 style="margin-bottom:10px;">${obligatorio ? 'Cambio de contraseña temporal obligatorio' : 'Cambiar contraseña'}</h3>
        ${obligatorio ? '<p style="color:#b45309;font-weight:600;">Tu clave temporal no permite operar hasta cambiarla.</p>' : ''}
        <form id="formCambioClave" class="grid-2">
            <div class="grid-full"><label>Contraseña actual / temporal (*):</label>
                <input type="password" id="ccActual" class="login-input" required></div>
            <div><label>Nueva (mín 8, letra y número) (*):</label>
                <input type="password" id="ccNueva" class="login-input" required></div>
            <div><label>Confirmar nueva (*):</label>
                <input type="password" id="ccConf" class="login-input" required></div>
            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
                ${obligatorio ? '' : '<button type="button" onclick="closeModal()" style="padding:10px 18px;border:none;background:var(--border-strong);border-radius:6px;cursor:pointer;">Cancelar</button>'}
                <button class="btn-submit" style="width:auto;margin:0;padding:10px 22px;">Guardar</button>
            </div>
        </form>`);
    document.getElementById('formCambioClave').addEventListener('submit', async (e)=>{
        e.preventDefault();
        const cur = document.getElementById('ccActual').value;
        const nw = document.getElementById('ccNueva').value;
        const cf = document.getElementById('ccConf').value;
        if(nw !== cf){ showToast('Las contraseñas no coinciden.','error'); return; }
        const res = await apiCall('/auth/change-password', 'POST', { current_password: cur, password: nw, confirm_password: cf });
        if(res && res.ok){
            const dj = await res.json().catch(()=>null);
            if(dj && dj.access_token){ localStorage.setItem('token', dj.access_token); }
            if(dj && dj.refresh_token){ localStorage.setItem('refresh_token', dj.refresh_token); }
            closeModal(); showToast('Contraseña cambiada.','success');
        } else { let m='Error al cambiar.'; try{ m=(await res.json()).error||m; }catch(e){} showToast(m,'error'); }
    });
}

async function forzarCambioClaveSiRequerido(){
    const res = await apiCall('/auth/me');
    if(!res || !res.ok) return;
    const me = await res.json().catch(()=>null);
    if(me && me.alumno_id) localStorage.setItem('alumnoId', me.alumno_id);
    if(me && me.requiere_cambio_clave) mostrarModalCambioClave(true);
}

function toggleSidebar(){
    const sidebar = document.getElementById('mainSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    sidebar.classList.toggle('open');
    overlay.classList.toggle('show');
}

document.addEventListener('click', function(e){
    const sidebar = document.getElementById('mainSidebar');
    const hamburger = document.getElementById('hamburgerBtn');
    if(window.innerWidth <= 860 && sidebar.classList.contains('open') && 
       !sidebar.contains(e.target) && !hamburger.contains(e.target)){
        toggleSidebar();
    }
});

// Cerrar modal con ESC
document.addEventListener('keydown', function(e){
    if(e.key === 'Escape'){
        const mc = document.getElementById('modalContainer');
        if(mc && mc.style.display === 'block') closeModal();
    }
});

document.getElementById('btnChangePass')?.addEventListener('click', (e)=>{ e.preventDefault(); mostrarModalCambioClave(false); });

document.getElementById('btnLogout').addEventListener('click', async (e) => {
    e.preventDefault();
    try {
        const headers = authHeaders();
        headers['Content-Type'] = 'application/json';
        await fetch(API + '/auth/logout', { method: 'POST', headers, body: JSON.stringify({ refresh_token: localStorage.getItem('refresh_token') }) });
    } catch(err){}
    localStorage.clear();
    window.location.href = '/login';
});
