class TestCronograma:
    def test_create_evento(self, client, prof_h):
        r = client.post("/api/v1/cronograma/eventos", headers=prof_h, json={
            "agrupacion_id": 1, "titulo": "Test", "tipo": "ensayo",
            "fecha_inicio": "2025-07-15T14:00", "fecha_fin": "2025-07-15T17:00"
        })
        assert r.status_code == 201

    def test_list_eventos(self, client, alumno_h):
        r = client.get("/api/v1/cronograma/eventos", headers=alumno_h)
        assert r.status_code == 200

    def test_proximos(self, client, alumno_h):
        r = client.get("/api/v1/cronograma/eventos/proximos", headers=alumno_h)
        assert r.status_code == 200

    def test_alumno_cant_crear(self, client, alumno_h):
        r = client.post("/api/v1/cronograma/eventos", headers=alumno_h, json={
            "agrupacion_id": 1, "titulo": "Hack", "tipo": "ensayo",
            "fecha_inicio": "2025-07-15T14:00", "fecha_fin": "2025-07-15T17:00"
        })
        assert r.status_code == 403


class TestAislamientoAgrupacionesAlumno:
    """Verifica que un alumno solo acceda a agrupaciones, eventos y partituras propias."""

    def test_alumno_solo_ve_sus_agrupaciones_y_eventos(self, client, admin_h, alumno_h, app):
        from datetime import datetime, timedelta
        from backend.models import Usuario

        with app.app_context():
            u = Usuario.query.filter_by(cedula="V-28765432").first()
            mias = {a.id for a in u.agrupaciones}
            assert mias, "El alumno seed debe pertenecer al menos a una agrupación"
            ajena = next(gid for gid in (1, 2, 3) if gid not in mias)

        # /usuarios/agrupaciones devuelve solo las agrupaciones del alumno (no las ajenas)
        r_ag = client.get("/api/v1/usuarios/agrupaciones", headers=alumno_h)
        assert r_ag.status_code == 200
        assert {g["id"] for g in r_ag.get_json()} == mias

        # Admin sigue viendo todas las agrupaciones activas
        r_admin_ag = client.get("/api/v1/usuarios/agrupaciones", headers=admin_h)
        assert r_admin_ag.status_code == 200
        assert ajena in {g["id"] for g in r_admin_ag.get_json()}

        # Crear evento futuro + alerta en agrupación ajena
        inicio = (datetime.now() + timedelta(hours=12)).strftime("%Y-%m-%dT%H:%M")
        fin = (datetime.now() + timedelta(hours=14)).strftime("%Y-%m-%dT%H:%M")
        r_ev = client.post("/api/v1/cronograma/eventos", headers=admin_h, json={
            "agrupacion_id": ajena,
            "titulo": "Ensayo Privado Otra Agrupación",
            "tipo": "ensayo",
            "fecha_inicio": inicio,
            "fecha_fin": fin,
            "notificar_cambios": True,
            "mensaje_alerta": "Solo para miembros",
        })
        assert r_ev.status_code == 201, r_ev.get_json()
        ev_ajeno_id = r_ev.get_json()["id"]

        # Listado, próximos y alertas del alumno NO deben incluir el evento ajeno
        for ep in ("/api/v1/cronograma/eventos", "/api/v1/cronograma/eventos/proximos", "/api/v1/cronograma/eventos/alertas"):
            r = client.get(ep, headers=alumno_h)
            assert r.status_code == 200
            items = r.get_json()
            assert all(e["agrupacion_id"] in mias for e in items), f"{ep} filtró eventos ajenos"
            assert all(e["id"] != ev_ajeno_id for e in items)

        # Acceso directo por query o detalle a agrupación ajena (o id=0) -> 403
        assert client.get(f"/api/v1/cronograma/eventos?agrupacion_id={ajena}", headers=alumno_h).status_code == 403
        assert client.get("/api/v1/cronograma/eventos?agrupacion_id=0", headers=alumno_h).status_code == 403
        assert client.get(f"/api/v1/cronograma/eventos/{ev_ajeno_id}", headers=alumno_h).status_code == 403

    def test_alumno_filtros_partituras_solo_sus_agrupaciones(self, client, admin_h, alumno_h, app):
        import io
        from backend.models import Usuario

        with app.app_context():
            u = Usuario.query.filter_by(cedula="V-28765432").first()
            mias = {a.id for a in u.agrupaciones}
            ajena = next(gid for gid in (1, 2, 3) if gid not in mias)

        # Subir partitura en agrupación ajena con obra/compositor distintivos
        r_up = client.post(
            "/api/v1/partituras/upload",
            headers=admin_h,
            data={
                "titulo": "Partitura Privada Ajena",
                "obra": "ObraSecreta999",
                "compositor": "CompositorSecreto999",
                "catedra": "CatedraSecreta999",
                "agrupacion_id": str(ajena),
                "archivo": (io.BytesIO(b"%PDF-1.4\n%%EOF\n"), "secreta.pdf"),
            },
            content_type="multipart/form-data",
        )
        assert r_up.status_code == 201, r_up.get_json()

        r_fil = client.get("/api/v1/partituras/filtros", headers=alumno_h)
        assert r_fil.status_code == 200
        fil = r_fil.get_json()
        assert {a["id"] for a in fil["agrupaciones"]} == mias
        assert "ObraSecreta999" not in fil["obras"]
        assert "CompositorSecreto999" not in fil["compositores"]
        assert "CatedraSecreta999" not in fil["catedras"]
        assert client.get("/api/v1/partituras/?agrupacion_id=0", headers=alumno_h).status_code == 403
        assert client.get(f"/api/v1/partituras/?agrupacion_id={ajena}", headers=alumno_h).status_code == 403