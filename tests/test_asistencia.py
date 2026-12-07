from datetime import date


class TestAsistencia:
    def test_list_alumnos_by_fecha(self, client, prof_h):
        hoy = date.today().isoformat()
        r = client.get(f"/api/v1/asistencia/agrupacion/1/fecha/{hoy}", headers=prof_h)
        assert r.status_code == 200
        alumnos = r.get_json()
        assert len(alumnos) >= 1

    def test_registrar_asistencia(self, client, prof_h):
        hoy = date.today().isoformat()
        alumnos = client.get(f"/api/v1/asistencia/agrupacion/1/fecha/{hoy}", headers=prof_h).get_json()
        r = client.post("/api/v1/asistencia/registrar", headers=prof_h, json={
            "agrupacion_id": 1, "fecha": hoy,
            "registros": [{"alumno_id": a["alumno_id"], "estado": "presente", "observaciones": ""} for a in alumnos]
        })
        assert r.status_code == 201

    def test_historial_alumno(self, client, prof_h):
        r = client.get("/api/v1/asistencia/alumno/1", headers=prof_h)
        assert r.status_code == 200
        assert "porcentaje_inasistencias" in r.get_json()

    def test_reporte_agrupacion(self, client, prof_h):
        r = client.get("/api/v1/asistencia/reporte/1", headers=prof_h)
        assert r.status_code == 200
        assert len(r.get_json()) >= 1

    def test_exportar_csv(self, client, prof_h):
        r = client.get("/api/v1/asistencia/exportar/1", headers=prof_h)
        assert r.status_code == 200
        assert "text/csv" in r.content_type

    def test_resumen_agrupaciones_y_fechas_con_cronograma(self, client, admin_h, prof_h, alumno_h):
        from datetime import datetime, timedelta, timezone

        # Alumno no puede acceder a vistas de gestión de asistencia
        assert client.get("/api/v1/asistencia/resumen-agrupaciones", headers=alumno_h).status_code == 403
        assert client.get("/api/v1/asistencia/agrupacion/1/fechas", headers=alumno_h).status_code == 403

        ven_tz = timezone(timedelta(hours=-4), "America/Caracas")
        hoy_ven = datetime.now(ven_tz).date()
        hoy_str = hoy_ven.isoformat()

        # Programar un ensayo hoy en Cronograma para la agrupación 1
        r_ev = client.post("/api/v1/cronograma/eventos", headers=prof_h, json={
            "agrupacion_id": 1,
            "titulo": "Ensayo General Miércoles",
            "tipo": "ensayo",
            "fecha_inicio": f"{hoy_str}T14:00",
            "fecha_fin": f"{hoy_str}T17:00",
            "lugar": "Salón Principal",
        })
        assert r_ev.status_code == 201, r_ev.get_json()

        # Antes de cargar asistencia: debe aparecer pendiente en resumen y en fechas_no_cargadas
        r_res = client.get("/api/v1/asistencia/resumen-agrupaciones", headers=admin_h)
        assert r_res.status_code == 200
        grupos = r_res.get_json()
        assert len(grupos) == 3
        g1 = next(g for g in grupos if g["id"] == 1)
        assert g1["hoy_tiene_evento"] is True
        assert g1["pendientes_cronograma"] >= 1
        assert g1["proxima_pendiente"]["fecha"] == hoy_str

        r_f1 = client.get("/api/v1/asistencia/agrupacion/1/fechas", headers=prof_h)
        assert r_f1.status_code == 200
        d1 = r_f1.get_json()
        assert any(p["fecha"] == hoy_str and p["titulo"] == "Ensayo General Miércoles" for p in d1["fechas_no_cargadas"])

        # Registrar asistencia hoy y comprobar que pasa a fechas_cargadas
        alumnos = client.get(f"/api/v1/asistencia/agrupacion/1/fecha/{hoy_str}", headers=prof_h).get_json()
        r_reg = client.post("/api/v1/asistencia/registrar", headers=prof_h, json={
            "agrupacion_id": 1,
            "fecha": hoy_str,
            "registros": [{"alumno_id": a["alumno_id"], "estado": "presente", "observaciones": ""} for a in alumnos],
        })
        assert r_reg.status_code in (200, 201), r_reg.get_json()

        r_f2 = client.get("/api/v1/asistencia/agrupacion/1/fechas", headers=prof_h)
        assert r_f2.status_code == 200
        d2 = r_f2.get_json()
        assert all(p["fecha"] != hoy_str for p in d2["fechas_no_cargadas"])
        assert any(c["fecha"] == hoy_str and c["evento_titulo"] == "Ensayo General Miércoles" for c in d2["fechas_cargadas"])