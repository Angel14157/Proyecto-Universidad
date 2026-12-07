import csv
import io

from flask import Blueprint, request, jsonify, Response, current_app
from flask_jwt_extended import jwt_required, current_user
from backend.extensions.db import db
from backend.models import Alumno, Agrupacion, Asistencia, Usuario, EventoCronograma
from backend.utils.auth import role_required, puede_gestionar_agrupacion
from sqlalchemy.exc import IntegrityError
from datetime import datetime, date, time, timedelta, timezone

asistencia_bp = Blueprint("asistencia", __name__, url_prefix="/api/v1/asistencia")

ESTADOS_VALIDOS = ["presente", "ausente", "justificado", "retraso"]
VEN_TZ = timezone(timedelta(hours=-4), "America/Caracas")


def _hoy_ven():
    return datetime.now(VEN_TZ).date()


def _umbral():
    try:
        return int(current_app.config.get("UMBRAL_INASISTENCIA_PERCENT", 25))
    except Exception:
        return 25


def serialize_asistencia(a):
    return {
        "id": a.id,
        "alumno_id": a.alumno_id,
        "agrupacion_id": a.agrupacion_id,
        "fecha": a.fecha.isoformat() if a.fecha else None,
        "estado": a.estado,
        "observaciones": a.observaciones,
        "registrado_por": a.registrado_por,
        "creado_en": a.creado_en.isoformat() if a.creado_en else None,
    }


def _alumnos_de_agrupacion(agrupacion_id):
    agrupacion = db.session.get(Agrupacion, agrupacion_id)
    if not agrupacion:
        return None, []
    alumnos = []
    for usuario in agrupacion.usuarios:
        if not usuario.activo:
            continue
        if usuario.role == "alumno" and getattr(usuario, "alumno", None):
            alumnos.append(usuario.alumno)
    return agrupacion, alumnos


def _agrupacion_ids_de_alumno(alumno):
    if not alumno or not alumno.usuario:
        return set()
    return {a.id for a in alumno.usuario.agrupaciones}


@asistencia_bp.post("/registrar")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def registrar_asistencia():
    data = request.get_json() or {}
    agrupacion_id = data.get("agrupacion_id")
    fecha_str = data.get("fecha")
    registros = data.get("registros") or []

    if not agrupacion_id or not fecha_str or not isinstance(registros, list):
        return jsonify({"error": "agrupacion_id, fecha y registros son requeridos"}), 400
    if len(registros) > 500:
        return jsonify({"error": "Máximo 500 registros por llamada"}), 400

    try:
        agrupacion_id = int(agrupacion_id)
    except (TypeError, ValueError):
        return jsonify({"error": "agrupacion_id debe ser numérico"}), 400

    try:
        fecha = datetime.strptime(fecha_str, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "fecha debe tener formato YYYY-MM-DD"}), 400

    hoy_max = max(date.today(), _hoy_ven())
    hoy_min = min(date.today(), _hoy_ven())
    if fecha > hoy_max:
        return jsonify({"error": "No se puede registrar asistencia en fecha futura"}), 400

    # Ventana de corrección: profesor/secretaria hasta 7 días atrás; histórico
    # más antiguo solo admin (decisión D5). Evita reescritura silenciosa del pasado.
    if fecha < hoy_min - timedelta(days=7) and current_user.role != "admin":
        return jsonify({"error": "Solo un administrador puede modificar asistencias con más de 7 días"}), 403

    agrupacion = db.session.get(Agrupacion, agrupacion_id)
    if not agrupacion:
        return jsonify({"error": "Agrupación no encontrada"}), 400

    if not puede_gestionar_agrupacion(current_user, agrupacion_id):
        return jsonify({"error": "No perteneces a esa agrupación"}), 403

    usuario_id = current_user.id
    miembros = _agrupacion_ids_de_alumno
    _, alumnos_grupo = _alumnos_de_agrupacion(agrupacion_id)
    ids_validos = {a.id for a in alumnos_grupo}

    total = 0
    errores = []
    for idx, reg in enumerate(registros):
        if not isinstance(reg, dict):
            errores.append({"index": idx, "error": "registro inválido"})
            continue
        alumno_id_raw = reg.get("alumno_id")
        estado = reg.get("estado")
        observaciones = reg.get("observaciones")
        try:
            alumno_id = int(alumno_id_raw)
        except (TypeError, ValueError):
            errores.append({"index": idx, "alumno_id": alumno_id_raw, "error": "alumno_id y estado válido requeridos"})
            continue
        if observaciones and len(str(observaciones)) > 500:
            errores.append({"index": idx, "alumno_id": alumno_id, "error": "observaciones máx 500 caracteres"})
            continue
        if estado not in ESTADOS_VALIDOS:
            errores.append({"index": idx, "alumno_id": alumno_id, "error": "alumno_id y estado válido requeridos"})
            continue
        alumno = db.session.get(Alumno, alumno_id)
        if not alumno:
            errores.append({"index": idx, "alumno_id": alumno_id, "error": "Alumno no encontrado"})
            continue
        # Pertenencia: el alumno debe estar en la agrupación y activo
        if alumno_id not in ids_validos:
            errores.append({"index": idx, "alumno_id": alumno_id, "error": "El alumno no pertenece a la agrupación"})
            continue

        existente = Asistencia.query.filter_by(
            alumno_id=alumno_id, agrupacion_id=agrupacion_id, fecha=fecha
        ).first()
        if existente:
            existente.estado = estado
            existente.observaciones = observaciones
            existente.registrado_por = usuario_id
        else:
            db.session.add(
                Asistencia(
                    alumno_id=alumno_id,
                    agrupacion_id=agrupacion_id,
                    fecha=fecha,
                    estado=estado,
                    observaciones=observaciones,
                    registrado_por=usuario_id,
                )
            )
        total += 1

    if total == 0:
        db.session.rollback()
        return jsonify({"error": "Ningún registro válido", "errores": errores}), 400
    try:
        db.session.commit()
    except IntegrityError:
        # Doble clic / carrera: uq_asistencia_dia ya existía; tratar como éxito.
        db.session.rollback()
        return jsonify({"mensaje": "Asistencia registrada", "total": total, "errores": errores}), 200
    return jsonify({"mensaje": "Asistencia registrada", "total": total, "errores": errores}), 201


@asistencia_bp.get("/agrupacion/<int:agrupacion_id>/fecha/<fecha>")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def listar_por_fecha(agrupacion_id, fecha):
    try:
        fecha_dt = datetime.strptime(fecha, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "fecha debe tener formato YYYY-MM-DD"}), 400

    if not puede_gestionar_agrupacion(current_user, agrupacion_id):
        return jsonify({"error": "No perteneces a esa agrupación"}), 403

    agrupacion, alumnos = _alumnos_de_agrupacion(agrupacion_id)
    if agrupacion is None:
        return jsonify({"error": "Agrupación no encontrada"}), 404

    resultado = []
    for alumno in alumnos:
        registro = Asistencia.query.filter_by(
            alumno_id=alumno.id, agrupacion_id=agrupacion_id, fecha=fecha_dt
        ).first()
        resultado.append(
            {
                "id": alumno.id,
                "alumno_id": alumno.id,
                "nombre": f"{alumno.usuario.nombre} {alumno.usuario.apellido}" if alumno.usuario else "",
                "cedula": alumno.usuario.cedula if alumno.usuario else "",
                "estado": registro.estado if registro else "no_registrado",
                "observaciones": registro.observaciones if registro else None,
                "registro_id": registro.id if registro else None,
            }
        )
    return jsonify(resultado), 200


@asistencia_bp.get("/alumno/<int:alumno_id>")
@jwt_required()
def historial_alumno(alumno_id):
    current_u = current_user
    param = alumno_id
    # Resolución sin ambigüedad: se acepta Alumno.id (canónico) o Usuario.id
    # (compat). Si ambos existen y difieren, el canónico es Alumno.id, salvo
    # para el propio alumno que siempre resuelve a su ficha con cualquiera.
    alumno_by_id = db.session.get(Alumno, param)
    alumno_by_usuario = Alumno.query.filter_by(usuario_id=param).first()
    if current_u.role == "alumno":
        propio = current_u.alumno.id if getattr(current_u, "alumno", None) else None
        propio_usuario_id = current_u.id
        if propio is None:
            return jsonify({"error": "No tienes permisos para ver el historial de otro alumno"}), 403
        if param == propio:
            alumno = db.session.get(Alumno, propio)
            alumno_id = propio
        elif param == propio_usuario_id:
            alumno = db.session.get(Alumno, propio)
            alumno_id = propio
        else:
            return jsonify({"error": "No tienes permisos para ver el historial de otro alumno"}), 403
    elif current_u.role not in ("profesor", "secretaria", "admin"):
        return jsonify({"error": "Permisos insuficientes"}), 403
    else:
        if alumno_by_id is not None:
            alumno = alumno_by_id
            alumno_id = alumno.id
        elif alumno_by_usuario is not None:
            alumno = alumno_by_usuario
            alumno_id = alumno.id
        else:
            return jsonify({"error": "Alumno no encontrado"}), 404
        # Profesor solo sus agrupaciones (paridad con reporte/exportar/por-fecha)
        if current_u.role == "profesor":
            mias = {a.id for a in getattr(current_u, "agrupaciones", []) or []}
            suyas = _agrupacion_ids_de_alumno(alumno)
            if not (mias & suyas):
                return jsonify({"error": "No perteneces a esa agrupación"}), 403

    if alumno is None:
        alumno = db.session.get(Alumno, alumno_id)
    if not alumno:
        return jsonify({"error": "Alumno no encontrado"}), 404

    registros = (
        Asistencia.query.filter_by(alumno_id=alumno_id)
        .order_by(Asistencia.fecha.desc())
        .limit(500)
        .all()
    )
    total_reales = Asistencia.query.filter_by(alumno_id=alumno_id).count()
    truncado = total_reales > len(registros)
    total = len(registros)
    inasistencias = sum(1 for r in registros if r.estado == "ausente")
    presentes = sum(1 for r in registros if r.estado == "presente")
    justificados = sum(1 for r in registros if r.estado == "justificado")
    retrasos = sum(1 for r in registros if r.estado == "retraso")

    # Asistencia efectiva incluye justificados y retrasos (decisión D8).
    asistencias_efectivas = presentes + justificados + retrasos
    porcentaje_inasistencias = (inasistencias / total * 100) if total else 0.0
    porcentaje_asistencia = (asistencias_efectivas / total * 100) if total else 0.0

    en_riesgo = porcentaje_inasistencias >= _umbral()

    return jsonify(
        {
            "alumno_id": alumno.id,
            "nombre": f"{alumno.usuario.nombre} {alumno.usuario.apellido}" if alumno.usuario else None,
            "historial": [serialize_asistencia(r) for r in registros],
            "total_registros": total,
            "total_reales": total_reales,
            "truncado": truncado,
            "inasistencias_acumuladas": inasistencias,
            "presentes": presentes,
            "justificados": justificados,
            "retrasos": retrasos,
            "porcentaje_asistencia": round(porcentaje_asistencia, 2),
            "porcentaje_inasistencias": round(porcentaje_inasistencias, 2),
            "en_riesgo": en_riesgo,
        }
    ), 200


def _celda_csv(valor):
    """Neutraliza formula injection en Excel/Sheets (=, +, -, @ al inicio)."""
    s = "" if valor is None else str(valor)
    if s.startswith(("=", "+", "-", "@")):
        return "'" + s
    return s


def _aplicar_filtro_fechas(query):
    fd = request.args.get("fecha_desde")
    fh = request.args.get("fecha_hasta")
    if fd:
        try:
            query = query.filter(Asistencia.fecha >= datetime.strptime(fd, "%Y-%m-%d").date())
        except ValueError:
            return None, "fecha_desde debe tener formato YYYY-MM-DD"
    if fh:
        try:
            query = query.filter(Asistencia.fecha <= datetime.strptime(fh, "%Y-%m-%d").date())
        except ValueError:
            return None, "fecha_hasta debe tener formato YYYY-MM-DD"
    return query, None


@asistencia_bp.get("/reporte/<int:agrupacion_id>")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def reporte_agrupacion(agrupacion_id):
    if not puede_gestionar_agrupacion(current_user, agrupacion_id):
        return jsonify({"error": "No perteneces a esa agrupación"}), 403
    agrupacion, alumnos = _alumnos_de_agrupacion(agrupacion_id)
    if agrupacion is None:
        return jsonify({"error": "Agrupación no encontrada"}), 404

    query, err = _aplicar_filtro_fechas(Asistencia.query.filter_by(agrupacion_id=agrupacion_id))
    if err:
        return jsonify({"error": err}), 400
    todas = query.all()
    from collections import defaultdict
    agrupadas = defaultdict(list)
    for r in todas:
        agrupadas[r.alumno_id].append(r)

    reporte = []
    for alumno in alumnos:
        registros = agrupadas.get(alumno.id, [])
        total = len(registros)
        inasistencias = sum(1 for r in registros if r.estado == "ausente")
        presentes = sum(1 for r in registros if r.estado == "presente")
        justificados_rep = sum(1 for r in registros if r.estado == "justificado")
        retrasos_rep = sum(1 for r in registros if r.estado == "retraso")
        porcentaje_asistencia = ((presentes + justificados_rep + retrasos_rep) / total * 100) if total else 0.0
        porcentaje_inasistencias = (inasistencias / total * 100) if total else 0.0
        en_riesgo = porcentaje_inasistencias >= _umbral()

        reporte.append(
            {
                "id": alumno.id,
                "nombre": f"{alumno.usuario.nombre} {alumno.usuario.apellido}" if alumno.usuario else None,
                "cedula": alumno.usuario.cedula if alumno.usuario else None,
                "total_registros": total,
                "porcentaje_asistencia": round(porcentaje_asistencia, 2),
                "porcentaje_inasistencias": round(porcentaje_inasistencias, 2),
                "en_riesgo": en_riesgo,
            }
        )
    return jsonify(reporte), 200


@asistencia_bp.get("/exportar/<int:agrupacion_id>")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def exportar_csv(agrupacion_id):
    if not puede_gestionar_agrupacion(current_user, agrupacion_id):
        return jsonify({"error": "No perteneces a esa agrupación"}), 403
    agrupacion = db.session.get(Agrupacion, agrupacion_id)
    if not agrupacion:
        return jsonify({"error": "Agrupación no encontrada"}), 404

    query, err = _aplicar_filtro_fechas(
        Asistencia.query.filter_by(agrupacion_id=agrupacion_id).order_by(Asistencia.fecha.asc())
    )
    if err:
        return jsonify({"error": err}), 400
    registros = query.all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "alumno_id", "nombre", "cedula", "agrupacion_id", "fecha", "estado", "observaciones"])
    for r in registros:
        nombre = f"{r.alumno.usuario.nombre} {r.alumno.usuario.apellido}" if r.alumno and r.alumno.usuario else ""
        cedula = r.alumno.usuario.cedula if r.alumno and r.alumno.usuario else ""
        writer.writerow(
            [
                r.id,
                r.alumno_id,
                _celda_csv(nombre),
                _celda_csv(cedula),
                r.agrupacion_id,
                r.fecha.isoformat() if r.fecha else "",
                _celda_csv(r.estado),
                _celda_csv(r.observaciones or ""),
            ]
        )

    csv_data = output.getvalue()
    output.close()
    return Response(
        csv_data,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=asistencia_agrupacion_{agrupacion_id}.csv",
            "Cache-Control": "private, no-store",
        },
    )


@asistencia_bp.get("/resumen-agrupaciones")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def resumen_agrupaciones():
    """Resumen por agrupación conectado con el Cronograma: cargadas, pendientes y riesgo."""
    from collections import defaultdict

    if current_user.role in ("admin", "secretaria"):
        grupos = Agrupacion.query.filter_by(activa=True).order_by(Agrupacion.id.asc()).all()
    else:
        grupos = sorted(
            [g for g in (getattr(current_user, "agrupaciones", []) or []) if g.activa],
            key=lambda g: g.id,
        )

    hoy = _hoy_ven()
    fin_hoy = datetime.combine(hoy, time(23, 59, 59))
    umbral = _umbral()
    gids = [g.id for g in grupos]

    registros_por_grupo = defaultdict(list)
    eventos_por_grupo = defaultdict(dict)
    if gids:
        for r in Asistencia.query.filter(Asistencia.agrupacion_id.in_(gids)).all():
            registros_por_grupo[r.agrupacion_id].append(r)

        evs = (
            EventoCronograma.query.filter(
                EventoCronograma.agrupacion_id.in_(gids),
                EventoCronograma.activo.is_(True),
                EventoCronograma.fecha_inicio <= fin_hoy,
            )
            .order_by(EventoCronograma.fecha_inicio.asc())
            .all()
        )
        for ev in evs:
            if ev.fecha_inicio:
                f_ev = ev.fecha_inicio.date()
                eventos_por_grupo[ev.agrupacion_id].setdefault(f_ev, ev)

    resultado = []
    for g in grupos:
        alumnos_activos = [
            u.alumno
            for u in g.usuarios
            if u.activo and u.role == "alumno" and getattr(u, "alumno", None)
        ]
        alumnos_ids = {a.id for a in alumnos_activos}
        regs = registros_por_grupo.get(g.id, [])
        ev_map = eventos_por_grupo.get(g.id, {})

        fechas_cargadas_set = {r.fecha for r in regs if r.fecha}
        ultima_fecha = max(fechas_cargadas_set).isoformat() if fechas_cargadas_set else None
        hoy_regs = [r for r in regs if r.fecha == hoy]

        total = len(regs)
        efectivos = sum(1 for r in regs if r.estado in ("presente", "justificado", "retraso"))
        pct = round(efectivos / total * 100, 1) if total else None

        por_alumno = defaultdict(list)
        for r in regs:
            if r.alumno_id in alumnos_ids:
                por_alumno[r.alumno_id].append(r)
        en_riesgo = 0
        for aid in alumnos_ids:
            ar = por_alumno.get(aid, [])
            if ar:
                aus = sum(1 for r in ar if r.estado == "ausente")
                if (aus / len(ar) * 100) >= umbral:
                    en_riesgo += 1

        pendientes_fechas = sorted(
            [f for f in ev_map.keys() if f not in fechas_cargadas_set],
            reverse=True,
        )
        proxima_pendiente = None
        if pendientes_fechas:
            pf = pendientes_fechas[0]
            pev = ev_map[pf]
            proxima_pendiente = {
                "fecha": pf.isoformat(),
                "titulo": pev.titulo,
                "tipo": pev.tipo,
            }

        hoy_ev = ev_map.get(hoy)
        resultado.append({
            "id": g.id,
            "nombre": g.nombre,
            "tipo": g.tipo,
            "total_alumnos": len(alumnos_activos),
            "fechas_cargadas": len(fechas_cargadas_set),
            "ultima_fecha": ultima_fecha,
            "hoy": hoy.isoformat(),
            "hoy_cargada": len(hoy_regs) > 0,
            "hoy_registrados": len(hoy_regs),
            "hoy_tiene_evento": hoy_ev is not None,
            "hoy_evento_titulo": hoy_ev.titulo if hoy_ev else None,
            "pendientes_cronograma": len(pendientes_fechas),
            "proxima_pendiente": proxima_pendiente,
            "total_registros": total,
            "porcentaje_asistencia": pct,
            "alumnos_en_riesgo": en_riesgo,
        })

    return jsonify(resultado), 200


@asistencia_bp.get("/agrupacion/<int:agrupacion_id>/fechas")
@jwt_required()
@role_required("profesor", "secretaria", "admin")
def listar_fechas_agrupacion(agrupacion_id):
    """Devuelve asistencias cargadas y ensayos del cronograma sin cargar hasta hoy."""
    from collections import defaultdict

    if not puede_gestionar_agrupacion(current_user, agrupacion_id):
        return jsonify({"error": "No perteneces a esa agrupación"}), 403

    agrupacion, alumnos = _alumnos_de_agrupacion(agrupacion_id)
    if agrupacion is None:
        return jsonify({"error": "Agrupación no encontrada"}), 404

    total_alumnos = len(alumnos)
    hoy = _hoy_ven()
    fin_hoy = datetime.combine(hoy, time(23, 59, 59))

    registros = (
        Asistencia.query.filter_by(agrupacion_id=agrupacion_id)
        .order_by(Asistencia.fecha.desc())
        .all()
    )
    evs = (
        EventoCronograma.query.filter(
            EventoCronograma.agrupacion_id == agrupacion_id,
            EventoCronograma.activo.is_(True),
            EventoCronograma.fecha_inicio <= fin_hoy,
        )
        .order_by(EventoCronograma.fecha_inicio.asc())
        .all()
    )

    ev_map = {}
    for ev in evs:
        if ev.fecha_inicio:
            ev_map.setdefault(ev.fecha_inicio.date(), ev)

    por_fecha = defaultdict(list)
    for r in registros:
        if r.fecha:
            por_fecha[r.fecha].append(r)

    fechas_cargadas = []
    for f in sorted(por_fecha.keys(), reverse=True):
        items = por_fecha[f]
        presentes = sum(1 for r in items if r.estado == "presente")
        ausentes = sum(1 for r in items if r.estado == "ausente")
        justificados = sum(1 for r in items if r.estado == "justificado")
        retrasos = sum(1 for r in items if r.estado == "retraso")
        tot = len(items)
        pct = round((presentes + justificados + retrasos) / tot * 100, 1) if tot else 0.0
        ev = ev_map.get(f)
        fechas_cargadas.append({
            "fecha": f.isoformat(),
            "evento_titulo": ev.titulo if ev else None,
            "evento_tipo": ev.tipo if ev else None,
            "total_registrados": tot,
            "total_alumnos": total_alumnos,
            "completa": total_alumnos > 0 and tot >= total_alumnos,
            "presentes": presentes,
            "ausentes": ausentes,
            "justificados": justificados,
            "retrasos": retrasos,
            "porcentaje_asistencia": pct,
        })

    fechas_cargadas_set = set(por_fecha.keys())
    fechas_no_cargadas = []
    for f in sorted(ev_map.keys(), reverse=True):
        if f not in fechas_cargadas_set:
            ev = ev_map[f]
            fechas_no_cargadas.append({
                "fecha": f.isoformat(),
                "titulo": ev.titulo,
                "tipo": ev.tipo,
                "hora_inicio": ev.fecha_inicio.strftime("%H:%M") if ev.fecha_inicio else "",
                "hora_fin": ev.fecha_fin.strftime("%H:%M") if ev.fecha_fin else "",
                "lugar": ev.lugar or "Por definir",
                "es_hoy": f == hoy,
            })

    return jsonify({
        "agrupacion": {
            "id": agrupacion.id,
            "nombre": agrupacion.nombre,
            "tipo": agrupacion.tipo,
            "total_alumnos": total_alumnos,
        },
        "hoy": hoy.isoformat(),
        "fechas_cargadas": fechas_cargadas,
        "fechas_no_cargadas": fechas_no_cargadas,
    }), 200
