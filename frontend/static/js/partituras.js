/* ─────────────────────────────────────────────────────────────
   2. BIBLIOTECA VIRTUAL DE PARTITURAS (PESTAÑAS + REPERTORIO + VISOR)
   ───────────────────────────────────────────────────────────── */
let _partGrupos = [];
let _partAgrupId = null;
let _partInstrs = [];
let _partItemsCache = [];
let _partSelectedId = null;
let _partPreviewBlobUrl = null;
let partiturasPage = 1;

function _buildInstrumentoOptgroupsHtml(instrs){
    const groups = new Map();
    (instrs || []).forEach(i => {
        const fam = i.familia || 'General';
        if(!groups.has(fam)) groups.set(fam, []);
        groups.get(fam).push(i);
    });
    let out = '';
    groups.forEach((items, fam) => {
        out += `<optgroup label="${escapeAttr(fam)}">`;
        items.forEach(i => {
            out += `<option value="${i.id}">${escapeHtml(i.nombre)}</option>`;
        });
        out += '</optgroup>';
    });
    return out;
}

function _revokePartPreviewBlob(){
    if(_partPreviewBlobUrl){
        try { URL.revokeObjectURL(_partPreviewBlobUrl); } catch(_){}
        _partPreviewBlobUrl = null;
    }
}

async function renderPartituras(){
    const body = document.getElementById('contentBody');
    body.innerHTML = '<div class="spinner"></div>';

    const [agrupRes, instrRes] = await Promise.all([
        apiCall('/usuarios/agrupaciones'),
        apiCall('/usuarios/instrumentos'),
    ]);
    if(!agrupRes || !agrupRes.ok){
        body.innerHTML = '<div class="asist-error-box">No se pudieron cargar las agrupaciones de partituras.</div>';
        return;
    }
    _partGrupos = await agrupRes.json();
    _partInstrs = (instrRes && instrRes.ok) ? await instrRes.json() : [];

    if(_partGrupos.length === 0){
        body.innerHTML = '<p style="padding:24px;text-align:center;color:var(--text-muted);">No tienes agrupaciones asignadas para ver repertorio.</p>';
        return;
    }
    if(!_partAgrupId || !_partGrupos.some(g => g.id === _partAgrupId)){
        _partAgrupId = _partGrupos[0].id;
    }

    const canUpload = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);
    const tabsHtml = _partGrupos.map(g => `
        <button type="button" class="group-tab-pill ${g.id === _partAgrupId ? 'active' : ''}" data-part-agrup="${g.id}" onclick="selectPartAgrupacion(${g.id})">
            <i class="fa-solid ${g.tipo === 'coral' ? 'fa-microphone-lines' : 'fa-music'}"></i>
            <span>${escapeHtml(g.nombre)}</span>
        </button>`).join('');

    body.innerHTML = `
    <div class="group-tabs-bar" id="partGroupTabs">
        ${tabsHtml}
    </div>
    <div class="module-toolbar">
        <div class="filter-field filter-field-lg">
            <label style="display:block;margin-bottom:5px;font-weight:600;">Buscar en repertorio:</label>
            <input type="text" id="filtroTextoPart" class="login-input" placeholder="Obra, parte, compositor o cátedra..." oninput="filtrarPartiturasLocal()">
        </div>
        <div class="filter-field">
            <label style="display:block;margin-bottom:5px;font-weight:600;">Parte / Voz / Instrumento:</label>
            <select id="filtroInstPart" class="login-input" onchange="actualizarListaPartituras(1)">
                <option value="">Todas las partes</option>
                ${_buildInstrumentoOptgroupsHtml(_partInstrs)}
            </select>
        </div>
        ${canUpload ? `
        <div class="toolbar-push-end">
            <button type="button" onclick="mostrarModalSubirPartitura(_partAgrupId)" class="btn-ui btn-ui-accent">
                <i class="fa-solid fa-cloud-arrow-up"></i> Subir PDF
            </button>
        </div>` : ''}
    </div>

    <div class="part-workspace">
        <div class="part-repertorio-col" id="listaPartituras"></div>
        <aside class="part-preview-col" id="partPreviewCol">
            <div class="part-preview-panel">
                <div class="part-preview-empty">
                    <i class="fa-regular fa-file-pdf fa-2x"></i>
                    <p>Selecciona una partitura para ver la vista previa.</p>
                </div>
            </div>
        </aside>
    </div>`;

    await actualizarListaPartituras(1);
}

async function selectPartAgrupacion(agrupId){
    _partAgrupId = agrupId;
    _partSelectedId = null;
    document.querySelectorAll('#partGroupTabs .group-tab-pill').forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.partAgrup, 10) === agrupId);
    });
    await actualizarListaPartituras(1);
}

async function actualizarListaPartituras(page){
    partiturasPage = page || 1;
    const listBox = document.getElementById('listaPartituras');
    if(!listBox || !_partAgrupId) return;
    listBox.innerHTML = '<div class="spinner"></div>';

    const instId = document.getElementById('filtroInstPart')?.value;
    const params = new URLSearchParams();
    params.set('agrupacion_id', String(_partAgrupId));
    if(instId) params.set('instrumento_id', instId);
    params.set('page', String(partiturasPage));
    params.set('per_page', '100');

    const res = await apiCall('/partituras/?' + params.toString());
    if(!res || !res.ok){
        let msg = 'No tienes permiso para ver partituras de esa agrupación.';
        if(res){ try { const ej = await res.json(); msg = ej.error || msg; } catch(_){} }
        listBox.innerHTML = `<div class="asist-error-box">${escapeHtml(msg)}</div>`;
        return;
    }
    const rawP = await res.json();
    _partItemsCache = _items(rawP);
    pintarRepertorioPartituras(rawP);
}

function filtrarPartiturasLocal(){
    pintarRepertorioPartituras(null);
}

function pintarRepertorioPartituras(rawP){
    const listBox = document.getElementById('listaPartituras');
    if(!listBox) return;
    const q = (document.getElementById('filtroTextoPart')?.value || '').trim().toLowerCase();
    const filtradas = (_partItemsCache || []).filter(p => {
        if(!q) return true;
        const blob = `${p.titulo||''} ${p.obra||''} ${p.compositor||''} ${p.catedra||''} ${p.instrumento_nombre||''}`.toLowerCase();
        return blob.includes(q);
    });

    if(filtradas.length === 0){
        listBox.innerHTML = '<p style="padding:24px;text-align:center;color:var(--text-muted);">No hay partituras registradas con esos criterios en esta agrupación.</p>';
        const prevCol = document.getElementById('partPreviewCol');
        if(prevCol){
            prevCol.innerHTML = `<div class="part-preview-panel"><div class="part-preview-empty"><i class="fa-regular fa-file-pdf fa-2x"></i><p>Sin partituras para mostrar.</p></div></div>`;
        }
        return;
    }

    // Agrupar por obra para mostrar Repertorio -> Partes
    const obrasMap = new Map();
    filtradas.forEach(p => {
        const key = (p.obra || 'Repertorio General').trim();
        if(!obrasMap.has(key)) obrasMap.set(key, []);
        obrasMap.get(key).push(p);
    });

    const canManage = ['profesor', 'secretaria', 'admin'].includes(USER_ROLE);
    let html = rawP ? _avisoTruncado(rawP) : '';

    obrasMap.forEach((partes, obraNom) => {
        const comp = partes.find(x => x.compositor)?.compositor || '';
        const cat = partes.find(x => x.catedra)?.catedra || '';
        html += `
        <section class="part-obra-card">
            <div class="part-obra-head">
                <div>
                    <h4 class="part-obra-title">${escapeHtml(obraNom)}</h4>
                    <small style="color:var(--text-muted);">
                        ${comp ? escapeHtml(comp) : 'Compositor no especificado'}
                        ${cat ? ` · Cátedra: ${escapeHtml(cat)}` : ''}
                    </small>
                </div>
                <span class="badge badge-info">${partes.length} parte${partes.length===1?'':'s'}</span>
            </div>
            <div class="part-items-list">
                ${partes.map(p => `
                <div class="part-item-row ${p.id === _partSelectedId ? 'active' : ''}" data-part-id="${p.id}">
                    <div class="part-item-info" onclick="seleccionarPartitura(${p.id})">
                        <span class="badge badge-info">${escapeHtml(p.instrumento_nombre || 'General')}</span>
                        <div class="part-item-title">${escapeHtml(p.titulo)}</div>
                    </div>
                    <div class="part-item-actions">
                        <button type="button" onclick="seleccionarPartitura(${p.id}, true)" class="btn-ui btn-ui-soft" style="padding:6px 10px;font-size:0.8rem;" title="Vista Previa">
                            <i class="fa-solid fa-eye"></i> Vista previa
                        </button>
                        <button type="button" onclick="descargarPartitura(${p.id})" class="btn-ui btn-ui-outline" style="padding:6px 10px;font-size:0.8rem;" title="Descargar PDF">
                            <i class="fa-solid fa-download"></i>
                        </button>
                        ${canManage ? `
                        <button type="button" onclick="eliminarPartitura(${p.id})" style="background:none;border:none;color:#D81B60;cursor:pointer;padding:6px;" title="Eliminar partitura">
                            <i class="fa-solid fa-trash"></i>
                        </button>` : ''}
                    </div>
                </div>`).join('')}
            </div>
        </section>`;
    });

    if(rawP) html += _pagControls(rawP, 'actualizarListaPartituras');
    listBox.innerHTML = html;

    // En escritorio, autoseleccionar y previsualizar la primera partitura
    const sigueVisible = filtradas.some(p => p.id === _partSelectedId);
    if(window.innerWidth > 960 && (!sigueVisible || !_partSelectedId)){
        seleccionarPartitura(filtradas[0].id, false);
    }
}

async function seleccionarPartitura(id, openModalOnMobile=false){
    _partSelectedId = id;
    document.querySelectorAll('.part-item-row').forEach(el => {
        el.classList.toggle('active', parseInt(el.dataset.partId, 10) === id);
    });

    if(window.innerWidth <= 960 && openModalOnMobile){
        await previsualizarPartitura(id);
        return;
    }

    const col = document.getElementById('partPreviewCol');
    const p = (_partItemsCache || []).find(x => x.id === id);
    if(!col || !p) return;

    col.innerHTML = `
    <div class="part-preview-panel">
        <div class="part-preview-head">
            <div>
                <span class="badge badge-info">${escapeHtml(p.instrumento_nombre || 'General')}</span>
                <h4 style="margin:6px 0 2px;color:var(--text);">${escapeHtml(p.titulo)}</h4>
                <small style="color:var(--text-muted);">${escapeHtml(p.obra || '')}${p.compositor ? ' · ' + escapeHtml(p.compositor) : ''}</small>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" onclick="previsualizarPartitura(${p.id})" class="btn-ui btn-ui-soft" style="padding:6px 12px;font-size:0.82rem;">
                    <i class="fa-solid fa-expand"></i> Ampliar
                </button>
                <button type="button" onclick="descargarPartitura(${p.id})" class="btn-ui btn-ui-primary" style="padding:6px 12px;font-size:0.82rem;">
                    <i class="fa-solid fa-download"></i> Descargar
                </button>
            </div>
        </div>
        <div id="partInlinePreviewBody" class="part-preview-body">
            <div class="spinner"></div>
        </div>
    </div>`;

    const pdfRes = await apiCall(`/partituras/${encodeURIComponent(id)}/preview`);
    const bodyBox = document.getElementById('partInlinePreviewBody');
    if(!bodyBox) return;
    if(!pdfRes || !pdfRes.ok){
        bodyBox.innerHTML = '<div class="asist-error-box">No se pudo cargar la vista previa del PDF.</div>';
        return;
    }
    const blob = await pdfRes.blob();
    _revokePartPreviewBlob();
    _partPreviewBlobUrl = URL.createObjectURL(blob);
    bodyBox.innerHTML = `<iframe src="${_partPreviewBlobUrl}" class="part-preview-frame" title="Vista previa PDF"></iframe>`;
}

async function descargarPartitura(id){
    const res = await apiCall(`/partituras/${id}/descargar`);
    if(!res || !res.ok){
        showToast('Error al descargar la partitura.', 'error');
        return;
    }
    const blob = await res.blob();
    let filename = `partitura_${id}.pdf`;
    const disp = res.headers.get('Content-Disposition') || '';
    const m = disp.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    if(m && m[1]) filename = decodeURIComponent(m[1]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Partitura descargada.', 'success');
}

async function previsualizarPartitura(id){
    const pCached = (_partItemsCache || []).find(x => x.id === id);
    let titulo = pCached ? pCached.titulo : 'Partitura';
    if(!pCached){
        const res = await apiCall('/partituras/' + id);
        if(res && res.ok) titulo = (await res.json()).titulo;
    }
    showModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:15px;flex-wrap:wrap;">
            <h3 style="margin:0;font-size:1.05rem;">Previsualización: ${escapeHtml(titulo)}</h3>
            <div style="display:flex;align-items:center;gap:8px;">
                <button type="button" onclick="descargarPartitura(${id})" class="btn-ui btn-ui-soft" style="padding:6px 12px;font-size:0.82rem;">
                    <i class="fa-solid fa-download"></i> Descargar
                </button>
                <button type="button" onclick="closeModal()" style="border:none;background:none;font-size:1.25rem;cursor:pointer;color:var(--text);padding:4px 8px;" aria-label="Cerrar">✖</button>
            </div>
        </div>
        <div id="previewPartBody" style="text-align:center;padding:20px;">Cargando PDF…</div>
    `);
    const pdfRes = await apiCall(`/partituras/${encodeURIComponent(id)}/preview`);
    const box = document.getElementById('previewPartBody');
    if(!box) return;
    if(!pdfRes || !pdfRes.ok){ box.innerHTML = '<p>Error al cargar la previsualización.</p>'; return; }
    const blob = await pdfRes.blob();
    const url = URL.createObjectURL(blob);
    box.innerHTML = `<iframe src="${url}" style="width:100%;height:70vh;height:70dvh;border:none;border-radius:8px;background:#fff;"></iframe>`;
}

async function eliminarPartitura(id){
    if(!confirm('¿Estás seguro de eliminar esta partitura?')) return;
    const res = await apiCall(`/partituras/${id}`, 'DELETE');
    if(res && res.ok){
        showToast('Partitura eliminada.', 'warning');
        if(_partSelectedId === id) _partSelectedId = null;
        await actualizarListaPartituras(partiturasPage);
    } else {
        showToast('Error al eliminar partitura.', 'error');
    }
}

async function mostrarModalSubirPartitura(agrupIdPre=null){
    const agrups = _partGrupos.length ? _partGrupos : await (await apiCall('/usuarios/agrupaciones'))?.json().catch(()=>[]) || [];
    const instrs = _partInstrs.length ? _partInstrs : await (await apiCall('/usuarios/instrumentos'))?.json().catch(()=>[]) || [];
    const targetAgrup = agrupIdPre || _partAgrupId || (agrups[0] && agrups[0].id);

    showModal(`
        <h3 style="margin-bottom:15px;color:var(--text);">Subir Nueva Partitura (PDF)</h3>
        <form id="formSubirPartitura" enctype="multipart/form-data" class="grid-2">
            <div class="grid-full">
                <label style="font-weight:600;">Archivo PDF (*):</label>
                <input type="file" name="archivo" accept=".pdf" class="login-input" required>
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Título (*):</label>
                <input type="text" name="titulo" class="login-input" required placeholder="Ej. Violín I - Quinta Sinfonía">
            </div>
            <div>
                <label style="font-weight:600;">Obra:</label>
                <input type="text" name="obra" class="login-input" placeholder="Ej. 5ta Sinfonía Op. 67">
            </div>
            <div>
                <label style="font-weight:600;">Compositor:</label>
                <input type="text" name="compositor" class="login-input" placeholder="Ej. L. v. Beethoven">
            </div>
            <div>
                <label style="font-weight:600;">Cátedra:</label>
                <input type="text" name="catedra" class="login-input" placeholder="Ej. Cuerdas / Canto Coral">
            </div>
            <div>
                <label style="font-weight:600;">Agrupación (*):</label>
                <select name="agrupacion_id" class="login-input" required>
                    <option value="">Selecciona Agrupación</option>
                    ${agrups.map(a => `<option value="${a.id}" ${a.id===targetAgrup?'selected':''}>${escapeHtml(a.nombre)}</option>`).join('')}
                </select>
            </div>
            <div class="grid-full">
                <label style="font-weight:600;">Parte / Voz / Instrumento Destino (opcional):</label>
                <select name="instrumento_id" class="login-input">
                    <option value="">General / Todas las partes</option>
                    ${_buildInstrumentoOptgroupsHtml(instrs)}
                </select>
            </div>
            <div class="grid-full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:15px;">
                <button type="button" onclick="closeModal()" style="padding:10px 20px;border:none;background:var(--border-strong);color:var(--text);border-radius:6px;cursor:pointer;">Cancelar</button>
                <button type="submit" class="btn-submit" style="width:auto;margin:0;padding:10px 25px;">Subir Partitura</button>
            </div>
        </form>
    `);

    document.getElementById('formSubirPartitura').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const res = await fetch(API + '/partituras/upload', {
            method: 'POST',
            headers: authHeaders(),
            body: fd
        });
        if(res.ok){
            const created = await res.json().catch(()=>null);
            showToast('Partitura subida exitosamente.', 'success');
            closeModal();
            if(created && created.agrupacion_id){
                _partAgrupId = created.agrupacion_id;
                _partSelectedId = created.id;
                document.querySelectorAll('#partGroupTabs .group-tab-pill').forEach(btn => {
                    btn.classList.toggle('active', parseInt(btn.dataset.partAgrup, 10) === _partAgrupId);
                });
            }
            await actualizarListaPartituras(1);
        } else {
            const err = await res.json().catch(()=>({}));
            showToast(err.error || 'Error al subir partitura.', 'error');
        }
    });
}
