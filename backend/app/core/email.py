"""Transactional email through Brevo's HTTPS API. Render's free plan blocks SMTP."""

import logging
from html import escape

import httpx

from app.core.config import Settings


BREVO_URL = "https://api.brevo.com/v3/smtp/email"
logger = logging.getLogger(__name__)


async def send_password_reset(settings: Settings, email: str, link: str, minutes: int) -> None:
    """Send one reset link. Failures are logged without the address, the link or the key."""

    lines = [
        "Someone asked to reset the password for your TalkBuddy account.",
        f"The link works once and expires in {minutes} minutes.",
        "If this wasn't you, ignore this email. Your password stays the same.",
    ]
    href = escape(link, quote=True)
    message = {
        "sender": {"name": "TalkBuddy", "email": settings.email_from.strip()},
        "to": [{"email": email}],
        "subject": "Reset your TalkBuddy password",
        "textContent": f"{lines[0]}\n\nChoose a new password:\n{link}\n\n{lines[1]}\n\n{lines[2]}\n",
        "htmlContent": (
            '<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1a2b;max-width:480px">'
            f'<p>{escape(lines[0])}</p>'
            f'<p><a href="{href}" style="display:inline-block;padding:12px 24px;border-radius:24px;'
            'background:#1d1a2b;color:#ffffff;text-decoration:none;font-weight:bold">Choose a new password</a></p>'
            f'<p>{escape(lines[1])}</p><p>{escape(lines[2])}</p></div>'
        ),
    }
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                BREVO_URL, json=message, headers={"api-key": settings.brevo_api_key.get_secret_value().strip()}
            )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else 0
        logger.error("Password reset email failed (%s, status %s)", type(exc).__name__, status)
