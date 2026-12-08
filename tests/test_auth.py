class TestAuth:
    def test_login_ok(self, client):
        r = client.post("/api/v1/auth/login", json={"cedula": "V-00000001", "password": "admin123"})
        assert r.status_code == 200
        data = r.get_json()
        assert "access_token" in data
        assert data["role"] == "admin"

    def test_login_bad(self, client):
        r = client.post("/api/v1/auth/login", json={"cedula": "V-00000001", "password": "mal"})
        assert r.status_code == 401

    def test_me(self, client, admin_h):
        r = client.get("/api/v1/auth/me", headers=admin_h)
        assert r.status_code == 200
        assert r.get_json()["role"] == "admin"

    def test_menu_admin(self, client, admin_h):
        r = client.get("/api/v1/auth/menu", headers=admin_h)
        assert r.status_code == 200
        menus = r.get_json()
        assert any(m["name"] == "usuarios" for m in menus)

    def test_menu_alumno(self, client, alumno_h):
        r = client.get("/api/v1/auth/menu", headers=alumno_h)
        menus = r.get_json()
        assert all(m["name"] != "usuarios" for m in menus)
        assert len(menus) == 3


class TestPasswordRecoveryMailer:
    def test_brevo_api_payload_and_full_reset_flow(self, app, client, monkeypatch):
        import json
        import urllib.request
        from backend.utils.mailer import BREVO_API_URL

        captured = {}

        class _FakeResp:
            status = 201

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return b'{"messageId":"<test@brevo>"}'

        def _fake_urlopen(req, timeout=None):
            captured["url"] = req.full_url
            captured["headers"] = {k.lower(): v for k, v in req.header_items()}
            captured["body"] = json.loads(req.data.decode("utf-8"))
            captured["timeout"] = timeout
            return _FakeResp()

        monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)
        app.config["BREVO_API_KEY"] = "xkeysib-test-key"
        app.config["MAIL_FROM"] = "nucleo.pruebas@gmail.com"
        app.config["MAIL_FROM_NAME"] = "Núcleo Los Teques"
        try:
            r = client.post("/api/v1/auth/forgot", json={"cedula": "V-28765432"})
            assert r.status_code == 200
            code = r.get_json()["code_debug"]
            assert len(code) == 6 and code.isdigit()

            assert captured["url"] == BREVO_API_URL
            assert captured["headers"]["api-key"] == "xkeysib-test-key"
            assert captured["body"]["sender"]["email"] == "nucleo.pruebas@gmail.com"
            assert captured["body"]["to"][0]["email"] == "andrea@correo.com"
            assert code in captured["body"]["textContent"]
            assert code in captured["body"]["htmlContent"]

            # Verify code -> Reset password -> Login with new password
            rv = client.post("/api/v1/auth/verify-code", json={"cedula": "V-28765432", "codigo": code})
            assert rv.status_code == 200
            assert rv.get_json()["ok"] is True

            rr = client.post("/api/v1/auth/reset", json={
                "cedula": "V-28765432",
                "codigo": code,
                "password": "NuevaClave2026",
                "confirm_password": "NuevaClave2026",
            })
            assert rr.status_code == 200

            assert client.post("/api/v1/auth/login", json={"cedula": "V-28765432", "password": "alumno123"}).status_code == 401
            assert client.post("/api/v1/auth/login", json={"cedula": "V-28765432", "password": "NuevaClave2026"}).status_code == 200
        finally:
            app.config["BREVO_API_KEY"] = ""

    def test_resend_and_sendgrid_providers(self, monkeypatch):
        import json
        import urllib.request
        from backend.utils.mailer import RESEND_API_URL, SENDGRID_API_URL, get_active_mail_provider, send_email

        calls = []

        class _FakeResp:
            status = 202

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def _fake_urlopen(req, timeout=None):
            calls.append((req.full_url, {k.lower(): v for k, v in req.header_items()}, json.loads(req.data.decode("utf-8"))))
            return _FakeResp()

        monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)

        cfg_resend = {"RESEND_API_KEY": "re_test_123", "MAIL_FROM": "no-reply@nucleo.org"}
        assert get_active_mail_provider(cfg_resend) == "resend"
        ok, prov = send_email(cfg_resend, "dest@test.com", "Asunto", "Texto 123456", "<p>123456</p>")
        assert ok is True and prov == "resend"
        assert calls[-1][0] == RESEND_API_URL
        assert calls[-1][1]["authorization"] == "Bearer re_test_123"

        cfg_sg = {"SENDGRID_API_KEY": "SG.test_456", "MAIL_FROM": "no-reply@nucleo.org"}
        assert get_active_mail_provider(cfg_sg) == "sendgrid"
        ok, prov = send_email(cfg_sg, "dest@test.com", "Asunto", "Texto 123456", "<p>123456</p>")
        assert ok is True and prov == "sendgrid"
        assert calls[-1][0] == SENDGRID_API_URL
        assert calls[-1][1]["authorization"] == "Bearer SG.test_456"

    def test_provider_http_error_handled_gracefully(self, monkeypatch):
        import io
        import urllib.error
        import urllib.request
        from backend.utils.mailer import send_email

        def _boom(req, timeout=None):
            raise urllib.error.HTTPError(req.full_url, 401, "Unauthorized", {}, io.BytesIO(b'{"message":"invalid api key"}'))

        monkeypatch.setattr(urllib.request, "urlopen", _boom)
        ok, prov = send_email({"BREVO_API_KEY": "bad-key", "MAIL_FROM": "a@b.com"}, "dest@test.com", "Asunto", "Texto")
        assert ok is False and prov == "brevo"

    def test_build_reset_email_escapes_html(self):
        from backend.utils.mailer import build_reset_email

        subj, plain, html_body = build_reset_email("654321", ttl_min=15, nombre='<script>alert(1)</script>')
        assert "Núcleo Los Teques" in subj
        assert "654321" in plain and "654321" in html_body
        assert "<script>" not in html_body
        assert "&lt;script&gt;" in html_body

    def test_apps_script_webhook_provider(self, monkeypatch):
        import json
        import urllib.request
        from backend.utils.mailer import get_active_mail_provider, send_email

        captured = {}

        class _FakeResp:
            status = 200

            def __init__(self, payload_bytes):
                self._payload = payload_bytes

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return self._payload

        def _fake_urlopen(req, timeout=None):
            captured["url"] = req.full_url
            captured["body"] = json.loads(req.data.decode("utf-8"))
            return _FakeResp(b'{"ok": true}')

        monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)
        cfg = {
            "APPS_SCRIPT_WEBHOOK_URL": "https://script.google.com/macros/s/AKfycb_test/exec",
            "APPS_SCRIPT_SECRET": "sec-demo-123",
            "MAIL_FROM_NAME": "Núcleo Los Teques",
        }
        assert get_active_mail_provider(cfg) == "apps_script"
        ok, prov = send_email(cfg, "angelx07mb@gmail.com", "Asunto", "Codigo 123456", "<b>123456</b>")
        assert ok is True and prov == "apps_script"
        assert captured["url"] == cfg["APPS_SCRIPT_WEBHOOK_URL"]
        assert captured["body"]["secret"] == "sec-demo-123"
        assert captured["body"]["to"] == "angelx07mb@gmail.com"

        # If Apps Script returns ok: false (e.g. bad secret), send_email returns False
        monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout=None: _FakeResp(b'{"ok": false, "error": "unauthorized"}'))
        ok2, prov2 = send_email(cfg, "angelx07mb@gmail.com", "Asunto", "Codigo 123456")
        assert ok2 is False and prov2 == "apps_script"
