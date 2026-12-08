"""Envío de correos transaccionales (recuperación de contraseña).

Soporta proveedores HTTP gratuitos compatibles con PythonAnywhere Free Tier
(donde los puertos SMTP 25/465/587 están bloqueados, pero HTTPS hacia APIs
autorizadas está permitido) y mantiene SMTP como respaldo para entornos
locales o Docker:

Orden de prioridad:
  1. APPS_SCRIPT_WEBHOOK_URL -> Google Apps Script Web App (100/día gratis desde tu Gmail, sin bloqueos)
  2. BREVO_API_KEY           -> https://api.brevo.com/v3/smtp/email (300/día gratis)
  3. RESEND_API_KEY          -> https://api.resend.com/emails (100/día gratis)
  4. SENDGRID_API_KEY        -> https://api.sendgrid.com/v3/mail/send (100/día gratis)
  5. SMTP_HOST               -> smtplib.SMTP (Gmail App Password / servidor propio)

Solo usa biblioteca estándar de Python (urllib + smtplib): cero dependencias extra.
"""

from email.message import EmailMessage
import html
import json
import smtplib
import urllib.error
import urllib.request


BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"
RESEND_API_URL = "https://api.resend.com/emails"
SENDGRID_API_URL = "https://api.sendgrid.com/v3/mail/send"
DEFAULT_HTTP_TIMEOUT = 12


def _cfg_str(config, key, default=""):
    return str(config.get(key) or default).strip()


def resolve_sender(config):
    """Devuelve (email_remitente, nombre_remitente) desde config."""
    email = (
        _cfg_str(config, "MAIL_FROM")
        or _cfg_str(config, "SMTP_FROM")
        or _cfg_str(config, "SMTP_USER")
        or "no-reply@nucleoteques.local"
    )
    name = _cfg_str(config, "MAIL_FROM_NAME") or "Núcleo Los Teques"
    return email, name


def get_active_mail_provider(config):
    """Identifica qué proveedor de correo está configurado, o None si ninguno."""
    if _cfg_str(config, "APPS_SCRIPT_WEBHOOK_URL"):
        return "apps_script"
    if _cfg_str(config, "BREVO_API_KEY"):
        return "brevo"
    if _cfg_str(config, "RESEND_API_KEY"):
        return "resend"
    if _cfg_str(config, "SENDGRID_API_KEY"):
        return "sendgrid"
    if _cfg_str(config, "SMTP_HOST"):
        return "smtp"
    return None


def build_reset_email(codigo, ttl_min=15, nombre=None):
    """Genera (asunto, texto_plano, html_body) para el correo de recuperación."""
    subject = "Código de recuperación de contraseña — Núcleo Los Teques"
    saludo_txt = f"Hola {nombre}," if nombre else "Hola,"
    saludo_html = f"Hola <strong>{html.escape(str(nombre))}</strong>," if nombre else "Hola,"
    safe_code = html.escape(str(codigo))
    ttl = int(ttl_min or 15)

    plain_text = (
        f"{saludo_txt}\n\n"
        f"Recibimos una solicitud para restablecer tu contraseña en el Sistema de Gestión "
        f"del Núcleo Los Teques.\n\n"
        f"Tu código de verificación es: {codigo}\n"
        f"Este código vence en {ttl} minutos y admite un máximo de 5 intentos.\n\n"
        f"Si no solicitaste este cambio, puedes ignorar este correo de forma segura; "
        f"tu contraseña actual seguirá intacta.\n\n"
        f"— Núcleo Los Teques (El Sistema)"
    )

    html_body = f"""<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><title>{html.escape(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="background:#0f2942;padding:22px 28px;color:#ffffff;">
        <div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#93c5fd;font-weight:600;">El Sistema · Los Teques</div>
        <div style="font-size:20px;font-weight:700;margin-top:4px;">Recuperación de Contraseña</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.5;">{saludo_html}</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;">
          Recibimos una solicitud para restablecer el acceso a tu cuenta en el
          <strong>Sistema de Gestión Integral del Núcleo Los Teques</strong>.
          Usa el siguiente código de verificación:
        </p>
        <div style="background:#f1f5f9;border:2px dashed #0f2942;border-radius:10px;padding:18px;text-align:center;margin:0 0 20px;">
          <div style="font-size:32px;font-weight:800;letter-spacing:8px;color:#0f2942;font-family:'Courier New',monospace;">{safe_code}</div>
          <div style="font-size:12px;color:#475569;margin-top:6px;">Válido por {ttl} minutos</div>
        </div>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">
          Si no solicitaste restablecer tu contraseña, ignora este mensaje. Nadie puede cambiar tu clave sin este código.
        </p>
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
        Núcleo Los Teques · Sistema de Gestión Integral
      </td>
    </tr>
  </table>
</body>
</html>"""

    return subject, plain_text, html_body


def _post_json(url, payload, headers, timeout=DEFAULT_HTTP_TIMEOUT):
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        status = getattr(resp, "status", 200)
        raw = b""
        try:
            raw = resp.read() or b""
        except Exception:
            pass
        return 200 <= status < 300, status, raw


def _send_via_apps_script(config, to_email, subject, plain_text, html_body):
    _, from_name = resolve_sender(config)
    url = _cfg_str(config, "APPS_SCRIPT_WEBHOOK_URL")
    secret = _cfg_str(config, "APPS_SCRIPT_SECRET")
    payload = {
        "secret": secret,
        "to": to_email,
        "subject": subject,
        "text": plain_text,
        "html": html_body or "",
        "from_name": from_name,
    }
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "NucleoLosTeques/1.0",
    }
    ok, _, raw = _post_json(url, payload, headers, timeout=20)
    if not ok:
        return False
    if raw:
        try:
            data = json.loads(raw.decode("utf-8", errors="replace"))
            if isinstance(data, dict) and data.get("ok") is False:
                return False
        except Exception:
            pass
    return True


def _send_via_brevo(config, to_email, subject, plain_text, html_body):
    from_email, from_name = resolve_sender(config)
    payload = {
        "sender": {"name": from_name, "email": from_email},
        "to": [{"email": to_email}],
        "subject": subject,
        "textContent": plain_text,
    }
    if html_body:
        payload["htmlContent"] = html_body
    headers = {
        "api-key": _cfg_str(config, "BREVO_API_KEY"),
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "NucleoLosTeques/1.0",
    }
    ok, _, _ = _post_json(BREVO_API_URL, payload, headers)
    return ok


def _send_via_resend(config, to_email, subject, plain_text, html_body):
    from_email, from_name = resolve_sender(config)
    payload = {
        "from": f"{from_name} <{from_email}>",
        "to": [to_email],
        "subject": subject,
        "text": plain_text,
    }
    if html_body:
        payload["html"] = html_body
    headers = {
        "Authorization": f"Bearer {_cfg_str(config, 'RESEND_API_KEY')}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "NucleoLosTeques/1.0",
    }
    ok, _, _ = _post_json(RESEND_API_URL, payload, headers)
    return ok


def _send_via_sendgrid(config, to_email, subject, plain_text, html_body):
    from_email, from_name = resolve_sender(config)
    content = [{"type": "text/plain", "value": plain_text}]
    if html_body:
        content.append({"type": "text/html", "value": html_body})
    payload = {
        "personalizations": [{"to": [{"email": to_email}]}],
        "from": {"email": from_email, "name": from_name},
        "subject": subject,
        "content": content,
    }
    headers = {
        "Authorization": f"Bearer {_cfg_str(config, 'SENDGRID_API_KEY')}",
        "Content-Type": "application/json",
        "User-Agent": "NucleoLosTeques/1.0",
    }
    ok, _, _ = _post_json(SENDGRID_API_URL, payload, headers)
    return ok


def _send_via_smtp(config, to_email, subject, plain_text, html_body):
    from_email, from_name = resolve_sender(config)
    host = _cfg_str(config, "SMTP_HOST")
    port = int(config.get("SMTP_PORT", 587))
    user = _cfg_str(config, "SMTP_USER")
    password = str(config.get("SMTP_PASSWORD") or "")
    use_tls = bool(config.get("SMTP_USE_TLS", True))

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{from_name} <{from_email}>" if from_name else from_email
    msg["To"] = to_email
    msg.set_content(plain_text)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(host, port, timeout=10) as s:
        if use_tls:
            s.starttls()
        if user:
            s.login(user, password)
        s.send_message(msg)
    return True


def send_email(config, to_email, subject, plain_text, html_body=None, logger=None):
    """Envía un correo usando el primer proveedor configurado.

    Devuelve (enviado: bool, proveedor: str | None).
    Nunca imprime ni registra claves API ni códigos de recuperación.
    """
    provider = get_active_mail_provider(config)
    if not provider:
        return False, None

    dispatch = {
        "apps_script": _send_via_apps_script,
        "brevo": _send_via_brevo,
        "resend": _send_via_resend,
        "sendgrid": _send_via_sendgrid,
        "smtp": _send_via_smtp,
    }
    try:
        ok = dispatch[provider](config, to_email, subject, plain_text, html_body)
        return bool(ok), provider
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode("utf-8", errors="replace")[:250]
        except Exception:
            pass
        if logger:
            logger.error("Fallo envío email (%s) HTTP %s: %s", provider, e.code, detail)
        return False, provider
    except Exception as e:
        if logger:
            logger.error("Fallo envío email (%s): %s", provider, e)
        return False, provider
