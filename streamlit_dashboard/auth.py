"""Verify the website's existing facilitator cookie on HTTP and WebSockets."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import os
import time
from urllib.parse import unquote, urlsplit

COOKIE_NAME = "attenor_assessment_admin"


class AccessError(Exception):
    def __init__(self, message: str, status: int = 401):
        super().__init__(message)
        self.status = status


def preview_enabled() -> bool:
    return os.getenv("VERCEL_ENV") != "production" and (
        os.getenv("ATTENOR_ASSESSMENT_PREVIEW") == "1"
        or (os.getenv("VERCEL_ENV") == "preview" and os.getenv("VERCEL_GIT_COMMIT_REF") == "test-production")
    )


def environment() -> str:
    return "production" if os.getenv("VERCEL_ENV") == "production" else "test"


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _secret() -> bytes:
    secret = os.getenv("SESSION_SECRET", "")
    if len(secret) < 32:
        raise AccessError("Facilitator access has not been configured yet.", 503)
    return secret.encode("utf-8")


def _signature(value: str) -> str:
    return _b64(hmac.new(_secret(), value.encode("utf-8"), hashlib.sha256).digest())


def admin_hash() -> str:
    configured = os.getenv("ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH")
    if configured:
        return configured
    if preview_enabled():
        salt = "attenor-facilitator-preview"
        derived = hashlib.scrypt(b"Facilitator26!", salt=salt.encode(), n=16384, r=8, p=1, dklen=64)
        return f"scrypt${salt}${_b64(derived)}"
    raise AccessError("Facilitator access has not been configured yet.", 503)


def require_admin(cookie_header: str) -> dict:
    """Match api/_lib/assessments.js requireAdmin, including password revision."""
    expected_revision = _signature(admin_hash())
    token = next((part.strip()[len(COOKIE_NAME) + 1:] for part in cookie_header.split(";") if part.strip().startswith(COOKIE_NAME + "=")), "")
    if not token or len(token) > 4000:
        raise AccessError("Facilitator sign-in is required.")
    try:
        payload, signature = unquote(token).split(".")
        if not hmac.compare_digest(_signature(payload), signature):
            raise ValueError("signature")
        parsed = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if not isinstance(parsed, dict):
            raise ValueError("payload")
        expiry = parsed.get("exp")
        if isinstance(expiry, bool) or not isinstance(expiry, (int, float)) or not math.isfinite(expiry) or expiry <= time.time():
            raise ValueError("expiry")
        if parsed.get("purpose") != "admin" or parsed.get("sub") != "facilitator":
            raise ValueError("role")
        if not hmac.compare_digest(str(parsed.get("revision", "")), expected_revision):
            raise ValueError("revision")
        return parsed
    except (ValueError, TypeError, KeyError, UnicodeError, json.JSONDecodeError):
        raise AccessError("Facilitator sign-in is required.") from None


class FacilitatorOnly:
    """Reject anonymous/client requests before Streamlit serves HTML or a socket."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        headers = {key.decode("latin-1").lower(): value.decode("latin-1") for key, value in scope.get("headers", [])}
        try:
            host = headers.get("host", "").lower()
            if host.split(":")[0] == "wayman.attenorcollab.com":
                raise AccessError("This page is not part of the student benchmark site.", 404)
            if headers.get("sec-fetch-site") == "cross-site":
                raise AccessError("Open the facilitator workspace on this website.", 403)
            origin = headers.get("origin")
            if origin:
                try:
                    parsed = urlsplit(origin)
                except ValueError:
                    raise AccessError("Open the facilitator workspace on this website.", 403) from None
                if parsed.scheme not in ("http", "https") or parsed.netloc.lower() != host:
                    raise AccessError("Open the facilitator workspace on this website.", 403)
            require_admin(headers.get("cookie", ""))
        except AccessError as error:
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 4401 if error.status == 401 else 4403})
            else:
                body = json.dumps({"error": str(error)}).encode()
                await send({"type": "http.response.start", "status": error.status, "headers": [(b"content-type", b"application/json"), (b"cache-control", b"private, no-store")]})
                await send({"type": "http.response.body", "body": body})
            return

        async def secure_send(message):
            if message["type"] == "http.response.start":
                protected = {b"cache-control", b"content-security-policy", b"x-frame-options", b"referrer-policy"}
                message = {**message, "headers": [(key, value) for key, value in message.get("headers", []) if key.lower() not in protected] + [
                    (b"cache-control", b"private, no-store"),
                    (b"content-security-policy", b"frame-ancestors 'self'"),
                    (b"x-frame-options", b"SAMEORIGIN"),
                    (b"referrer-policy", b"same-origin"),
                ]}
            await send(message)

        await self.app(scope, receive, secure_send)
