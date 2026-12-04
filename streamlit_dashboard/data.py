"""Read only the selected environment/session from private portal storage."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from streamlit_dashboard.auth import environment

SCHEMA = json.loads(Path(__file__).with_name("coherence-schema.json").read_text())
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.I)


class DataError(Exception):
    pass


def _connection():
    origin = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SECRET_KEY", "")
    parsed = urlsplit(origin)
    if not key or parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith(".supabase.co") or parsed.path not in ("", "/") or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise DataError("Chart storage has not been configured yet.")
    headers = {"apikey": key, "accept": "application/json"}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    return origin.rstrip("/"), headers


def fetch_rows(table: str, params: dict) -> list:
    if table not in ("portal_assessment_sessions", "portal_assessment_responses"):
        raise DataError("This chart storage request is unavailable.")
    origin, headers = _connection()
    # Caller cannot override the environment filter, including through query params.
    query = urlencode({**params, "environment": f"eq.{environment()}"})
    request = Request(f"{origin}/rest/v1/{table}?{query}", headers=headers)
    try:
        with urlopen(request, timeout=15) as response:
            rows = json.load(response)
    except (HTTPError, URLError, TimeoutError, ValueError):
        raise DataError("Chart data could not be loaded. Refresh the facilitator workspace to try again.") from None
    if not isinstance(rows, list):
        raise DataError("Chart storage returned an incomplete response.")
    return rows


def normalize_payload(payload: dict) -> dict | None:
    if not isinstance(payload, dict) or payload.get("version") != 2 or payload.get("format") not in (None, SCHEMA["format"]):
        return None
    fields = SCHEMA["sections"] if payload.get("format") else SCHEMA["legacySections"]
    source = payload.get("answers")
    if not isinstance(source, dict):
        return None
    answers = {}
    for section in fields:
        for field in section["fields"]:
            value = source.get(field["id"], [] if field.get("multiple") else "")
            options = field.get("options")
            if field.get("multiple"):
                if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
                    return None
                value = [item.strip() for item in value]
                if len(value) > len(options) or len(set(value)) != len(value) or any(item not in options for item in value) or (not field.get("optional") and not value):
                    return None
                value = [item for item in options if item in value]
            else:
                value = value.strip() if isinstance(value, str) else ""
                if len(value.encode("utf-16-le")) // 2 > 1000 or (not field.get("optional") and not value) or (value and options and value not in options):
                    return None
            answers[field["id"]] = value
    for index in (1, 2):
        for names in (("narrative", "underneath", "test", "barrier", "evidence", "perspective", "assumption"), ("move", "owner", "signal", "result", "cadence")):
            values = [answers[name + str(index)] for name in names]
            if any(values) and not all(values):
                return None
    return {"version": 2, **({"format": SCHEMA["format"]} if payload.get("format") else {}), "answers": answers}


def load_dashboard(slug: str) -> dict:
    if not SLUG.fullmatch(slug or ""):
        raise DataError("Choose a valid leadership session in the facilitator workspace.")
    sessions = fetch_rows("portal_assessment_sessions", {"slug": f"eq.{slug}", "type": "eq.leadership", "select": "id,slug,name,organization,type,expected_participants", "limit": "2"})
    if len(sessions) != 1 or sessions[0].get("type") != "leadership":
        raise DataError("This leadership session was not found in the current environment.")
    session = sessions[0]
    rows = []
    for offset in range(0, 5001, 500):
        page = fetch_rows("portal_assessment_responses", {"session_id": f"eq.{session['id']}", "type": "eq.leadership", "select": "id,payload,submitted_at", "order": "submitted_at.asc,id.asc", "offset": str(offset), "limit": "1" if offset == 5000 else "500"})
        rows.extend(page)
        if len(rows) > 5000:
            raise DataError("This session has more responses than can be charted at once.")
        if len(page) < 500:
            break
    valid = []
    for row in rows:
        normalized = normalize_payload(row.get("payload"))
        if UUID.fullmatch(str(row.get("id", ""))) and normalized:
            valid.append({"id": row["id"], "payload": normalized, "submitted_at": row.get("submitted_at"), "label": f"Calibration {len(valid) + 1}"})
    trackers = [row for row in valid if row["payload"].get("format") == SCHEMA["format"]]
    legacy = [row for row in valid if row["payload"].get("format") is None]
    return {"session": session, "responses": valid, "cohort": trackers if trackers else legacy, "invalid_count": len(rows) - len(valid), "environment": environment()}


def choose_view(data: dict, mode: str, response_id: str | None):
    if mode not in ("aggregate", "individual"):
        raise DataError("Choose a valid dashboard view.")
    selected = None
    cohort = data["cohort"]
    if mode == "individual":
        if not UUID.fullmatch(response_id or ""):
            raise DataError("Select a calibration in the Individual answers tab.")
        selected = next((row for row in data["responses"] if row["id"] == response_id), None)
        if selected is None:
            raise DataError("This calibration is not part of the selected session.")
        cohort = [row for row in data["responses"] if row["payload"].get("format") == selected["payload"].get("format")]
    threshold = data["session"].get("expected_participants") or 15
    if not isinstance(threshold, int) or not 5 <= threshold <= 15:
        threshold = 15
    return {"cohort": cohort, "selected": selected, "aggregate_ready": len(cohort) >= threshold, "threshold": threshold}
