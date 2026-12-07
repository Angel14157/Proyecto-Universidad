class TestSecurityHardening:
    def test_login_bruteforce_returns_real_429(self, client):
        for _ in range(5):
            r = client.post("/api/v1/auth/login", json={"cedula": "V-00000001", "password": "wrong"})
            assert r.status_code == 401
        blocked = client.post("/api/v1/auth/login", json={"cedula": "V-00000001", "password": "wrong"})
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers

    def test_login_password_spraying_blocked_by_ip(self, client):
        for i in range(15):
            r = client.post("/api/v1/auth/login", json={"cedula": f"V-99900{i:03d}", "password": "wrong"})
            assert r.status_code == 401
        blocked = client.post("/api/v1/auth/login", json={"cedula": "V-99900999", "password": "wrong"})
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers

    def test_verificar_cedula_rotation_blocked_by_ip(self, client):
        for i in range(10):
            r = client.post("/api/v1/auth/verificar-cedula", json={"cedula": f"V-88800{i:03d}"})
            assert r.status_code == 200
        blocked = client.post("/api/v1/auth/verificar-cedula", json={"cedula": "V-88800999"})
        assert blocked.status_code == 429

    def test_malformed_json_types_never_500(self, client):
        r1 = client.post("/api/v1/auth/login", json={"cedula": 12345, "password": ["bad"]})
        assert r1.status_code == 400
        r2 = client.post("/api/v1/auth/verificar-cedula", json={"cedula": {"nested": True}})
        assert r2.status_code == 400
        r3 = client.post("/api/v1/auth/activar-cuenta", json={"cedula": 1, "email": 2, "password": 3, "confirm_password": 4})
        assert r3.status_code == 400