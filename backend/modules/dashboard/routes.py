from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required
from backend.extensions.db import db
from backend.models import (
    Usuario,
    Agrupacion,
    Asistencia,
    Aspirante,
    PuntuacionAudicion,
    Partitura,
    EventoCronograma,
    _utcnow,
)
from backend.utils.auth import role_required

dashboard_bp = Blueprint("inicio", __name__, url_prefix="/api/v1/dashboard")


@dashboard_bp.get("/stats")
@jwt_required()
@role_required("admin")
def dashboard_stats():
    from sqlalchemy import func

    total_usuarios = Usuario.query.filter_by(activo=True).count()
    total_agrupaciones = Agrupacion.query.filter_by(activa=True).count()
    total_partituras = db.session.query(func.count(Partitura.id)).scalar() or 0

    total_asistencias = db.session.query(func.count(Asistencia.id)).scalar() or 0
    presentes = db.session.query(func.count(Asistencia.id)).filter(
        Asistencia.estado.in_(["presente", "justificado", "retraso"])
    ).scalar() or 0
    pct_asistencia = round(presentes / total_asistencias * 100, 1) if total_asistencias else 0.0

    # Pendientes sin evaluar con una sola query (evita N+1)
    pendientes_sin_evaluar = db.session.query(func.count(Aspirante.id)).outerjoin(
        PuntuacionAudicion, PuntuacionAudicion.aspirante_id == Aspirante.id
    ).filter(Aspirante.estado == "pendiente", PuntuacionAudicion.id.is_(None)).scalar() or 0

    # Distribución de usuarios activos por rol
    roles_rows = db.session.query(Usuario.role, func.count(Usuario.id)).filter(
        Usuario.activo.is_(True)
    ).group_by(Usuario.role).all()
    roles_distribucion = {
        "alumno": 0,
        "profesor": 0,
        "secretaria": 0,
        "jurado": 0,
        "admin": 0,
    }
    for role, count in roles_rows:
        if role in roles_distribucion:
            roles_distribucion[role] = count

    # Resumen por agrupación (miembros alumnos y % de asistencia)
    agrupaciones = Agrupacion.query.filter_by(activa=True).order_by(Agrupacion.nombre.asc()).all()
    asist_totales = dict(
        db.session.query(Asistencia.agrupacion_id, func.count(Asistencia.id))
        .group_by(Asistencia.agrupacion_id)
        .all()
    )
    asist_presentes = dict(
        db.session.query(Asistencia.agrupacion_id, func.count(Asistencia.id))
        .filter(Asistencia.estado.in_(["presente", "justificado", "retraso"]))
        .group_by(Asistencia.agrupacion_id)
        .all()
    )
    agrupaciones_resumen = []
    for ag in agrupaciones:
        tot = asist_totales.get(ag.id, 0)
        pres = asist_presentes.get(ag.id, 0)
        pct = round(pres / tot * 100, 1) if tot else None
        alumnos_count = sum(1 for u in ag.usuarios if u.activo and u.role == "alumno")
        agrupaciones_resumen.append({
            "id": ag.id,
            "nombre": ag.nombre,
            "tipo": ag.tipo,
            "alumnos": alumnos_count,
            "total_registros": tot,
            "porcentaje_asistencia": pct,
        })

    # Próximos eventos del cronograma
    ahora = _utcnow().replace(tzinfo=None)
    eventos = (
        EventoCronograma.query
        .filter(EventoCronograma.activo.is_(True), EventoCronograma.fecha_inicio >= ahora)
        .order_by(EventoCronograma.fecha_inicio.asc())
        .limit(4)
        .all()
    )
    proximos_eventos = [
        {
            "id": ev.id,
            "titulo": ev.titulo,
            "tipo": ev.tipo,
            "lugar": ev.lugar or "Por definir",
            "fecha_inicio": ev.fecha_inicio.isoformat() if ev.fecha_inicio else "",
            "agrupacion_nombre": ev.agrupacion.nombre if ev.agrupacion else "",
        }
        for ev in eventos
    ]

    return jsonify({
        "total_usuarios": total_usuarios,
        "total_agrupaciones": total_agrupaciones,
        "total_partituras": total_partituras,
        "porcentaje_asistencia_global": pct_asistencia,
        "postulaciones_pendientes": pendientes_sin_evaluar,
        "roles_distribucion": roles_distribucion,
        "agrupaciones_resumen": agrupaciones_resumen,
        "proximos_eventos": proximos_eventos,
    }), 200
