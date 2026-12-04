"""Security, scoping, and chart checks; run with python -m unittest."""

import asyncio
import base64
import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from streamlit_dashboard.auth import AccessError, COOKIE_NAME, FacilitatorOnly, admin_hash, environment, preview_enabled, require_admin
from streamlit_dashboard.charts import alignment, conditions, mirror, summary
from streamlit_dashboard.data import DataError, SCHEMA, choose_view, fetch_rows, load_dashboard, normalize_payload

TEST_SECRET = "streamlit-tests-use-a-separate-thirty-two-character-secret"
TEST_HASH = "scrypt$test$configured-password-hash"
NODE_BINARY = shutil.which("node")


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def token(*, purpose="admin", revision=None, exp=None):
    signature = lambda value: b64(hmac.new(TEST_SECRET.encode(), value.encode(), hashlib.sha256).digest())
    body = {"purpose": purpose, "sub": "facilitator", "revision": revision or signature(TEST_HASH), "exp": exp or time.time() + 300}
    payload = b64(json.dumps(body, separators=(",", ":")).encode())
    return f"{COOKIE_NAME}={payload}.{signature(payload)}"


def valid_payload(tracker=True):
    answers = {}
    for section in SCHEMA["sections"] if tracker else SCHEMA["legacySections"]:
        for field in section["fields"]:
            if field.get("multiple"):
                answers[field["id"]] = [] if field.get("optional") else [field["options"][0]]
            else:
                answers[field["id"]] = "" if field.get("optional") else (field["options"][0] if field.get("options") else "Fictional test entry")
    return {"version": 2, **({"format": SCHEMA["format"]} if tracker else {}), "answers": answers}


def row(index, tracker=True):
    return {"id": f"dec50000-0000-4000-8000-{index:012}", "payload": valid_payload(tracker), "label": f"Calibration {index}", "submitted_at": "2026-12-04T12:00:00Z"}


class AuthTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"SESSION_SECRET": TEST_SECRET, "ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH": TEST_HASH, "VERCEL_ENV": "production"}, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_same_cookie_contract_and_revision_invalidation(self):
        self.assertEqual(require_admin(token())["purpose"], "admin")
        for invalid in ("", token(purpose="participant"), token(revision="outdated"), token(exp=time.time() - 1), token() + "altered"):
            with self.subTest(invalid=invalid[:20]), self.assertRaises(AccessError):
                require_admin(invalid)
        os.environ["ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH"] = "rotated-hash"
        with self.assertRaises(AccessError):
            require_admin(token())

    def test_preview_fallback_never_enables_production(self):
        os.environ.pop("ATTENOR_ASSESSMENT_ADMIN_PASSWORD_HASH")
        os.environ["ATTENOR_ASSESSMENT_PREVIEW"] = "1"
        self.assertFalse(preview_enabled())
        with self.assertRaises(AccessError):
            admin_hash()
        os.environ["VERCEL_ENV"] = "preview"
        self.assertTrue(preview_enabled())
        self.assertTrue(admin_hash().startswith("scrypt$attenor-facilitator-preview$"))
        os.environ.pop("ATTENOR_ASSESSMENT_PREVIEW")
        self.assertFalse(preview_enabled())
        os.environ["VERCEL_GIT_COMMIT_REF"] = "test-production"
        self.assertTrue(preview_enabled())
        self.assertEqual(environment(), "test")

    def test_cookie_issued_by_the_node_backend_is_accepted(self):
        if not NODE_BINARY:
            self.skipTest("Node is unavailable")
        script = "const a=require('./api/_lib/assessments').facilitatorAuth;process.stdout.write(a.cookieName()+'='+a.signedToken('admin','facilitator',a.signature(a.adminHash())))"
        issued = subprocess.run([NODE_BINARY, "-e", script], cwd=Path(__file__).resolve().parents[1], env=os.environ, capture_output=True, text=True, check=True).stdout
        self.assertEqual(require_admin(issued)["purpose"], "admin")

    def test_http_and_socket_gates_reject_clients_and_cross_site(self):
        async def invoke(kind, cookie="", host="portal.example", origin=None):
            events = []
            async def next_app(scope, receive, send):
                if kind == "websocket":
                    await send({"type": "websocket.accept"})
                else:
                    await send({"type": "http.response.start", "status": 200, "headers": []})
            async def receive():
                return {"type": "http.request", "body": b""}
            async def send(message):
                events.append(message)
            headers = [(b"host", host.encode()), (b"cookie", cookie.encode())]
            if origin:
                headers.append((b"origin", origin.encode()))
            await FacilitatorOnly(next_app)({"type": kind, "headers": headers}, receive, send)
            return events
        self.assertEqual(asyncio.run(invoke("http"))[0]["status"], 401)
        self.assertEqual(asyncio.run(invoke("websocket"))[0]["code"], 4401)
        self.assertEqual(asyncio.run(invoke("websocket", token()))[0]["type"], "websocket.accept")
        accepted = asyncio.run(invoke("http", token()))
        self.assertEqual(accepted[0]["status"], 200)
        self.assertIn((b"cache-control", b"private, no-store"), accepted[0]["headers"])
        self.assertEqual(asyncio.run(invoke("http", token(), origin="https://other.example"))[0]["status"], 403)
        self.assertEqual(asyncio.run(invoke("http", token(), host="wayman.attenorcollab.com"))[0]["status"], 404)
        self.assertEqual(asyncio.run(invoke("websocket", token(), host="wayman.attenorcollab.com"))[0]["code"], 4403)


class DataTests(unittest.TestCase):
    def test_chart_metadata_matches_the_shared_javascript_schema(self):
        if not NODE_BINARY:
            self.skipTest("Node is unavailable")
        script = "const c=require('./assets/coherence-v2');process.stdout.write(JSON.stringify(Object.fromEntries(['format','sections','legacySections','alignment','alignmentLabels','legacyAlignment','mirror','conditions','summary','summaryDimensions'].map(k=>[k,c[k]]))))"
        issued = subprocess.run([NODE_BINARY, "-e", script], cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True, check=True).stdout
        self.assertEqual(SCHEMA, json.loads(issued))

    def test_server_query_environment_cannot_be_overridden(self):
        observed = []
        def fake_urlopen(request, timeout):
            observed.append(request.full_url)
            return io.BytesIO(b"[]")
        with patch.dict(os.environ, {"VERCEL_ENV": "preview"}, clear=True), patch("streamlit_dashboard.data._connection", return_value=("https://example.supabase.co", {"apikey": "server-only"})), patch("streamlit_dashboard.data.urlopen", side_effect=fake_urlopen):
            self.assertEqual(fetch_rows("portal_assessment_responses", {"environment": "eq.production", "session_id": "eq.team-a"}), [])
        query = parse_qs(urlsplit(observed[0]).query)
        self.assertEqual(query["environment"], ["eq.test"])
        self.assertEqual(query["session_id"], ["eq.team-a"])

    def test_formats_are_separate_and_selection_is_session_scoped(self):
        session = {"id": "team-a", "slug": "team-a", "type": "leadership", "expected_participants": 5}
        records = [row(1), row(2, False), {"id": row(3)["id"], "payload": {"version": 2, "answers": {}}}]
        with patch("streamlit_dashboard.data.fetch_rows", side_effect=[[session], records]) as mocked:
            data = load_dashboard("team-a")
        self.assertEqual(len(data["cohort"]), 1)
        self.assertEqual(len(data["responses"]), 2)
        self.assertEqual(data["invalid_count"], 1)
        self.assertEqual(mocked.call_args_list[1].args[1]["session_id"], "eq.team-a")
        self.assertFalse(choose_view(data, "aggregate", None)["aggregate_ready"])
        individual = choose_view(data, "individual", row(2)["id"])
        self.assertEqual(individual["selected"]["id"], row(2)["id"])
        self.assertIsNone(individual["cohort"][0]["payload"].get("format"))
        with self.assertRaises(DataError):
            choose_view(data, "individual", row(99)["id"])

    def test_malformed_payloads_do_not_enter_charts(self):
        self.assertIsNotNone(normalize_payload(valid_payload()))
        malformed = valid_payload()
        malformed["answers"]["mirror0"] = "9"
        self.assertIsNone(normalize_payload(malformed))
        incomplete = valid_payload()
        incomplete["answers"]["move1"] = "Unfinished optional row"
        self.assertIsNone(normalize_payload(incomplete))


class ChartTests(unittest.TestCase):
    def test_compact_layout_keeps_the_same_selected_chart_data(self):
        records = [row(1), row(2)]
        selected = records[1]
        for render in (alignment, mirror, conditions):
            _, desktop = render(records, selected)
            figure, compact = render(records, selected, compact=True)
            self.assertEqual(compact, desktop)
            self.assertTrue(figure.to_json())
        _, desktop = summary(records, 0, selected)
        figure, compact = summary(records, 0, selected, compact=True)
        self.assertEqual(compact, desktop)
        self.assertTrue(figure.to_json())

    def test_each_chart_highlights_the_selected_calibration(self):
        records = [row(1), row(2)]
        records[1]["payload"]["answers"]["alignment"] = "5"
        records[1]["payload"]["answers"]["mirror0"] = "5"
        records[1]["payload"]["answers"]["condition0"] = "Needs Work"
        records[1]["payload"]["answers"]["summary0"] = "Mixed"
        selected = records[1]
        fig, table = alignment(records, selected)
        self.assertEqual(list(fig.data[0].x), [1, 0, 0, 0, 1])
        self.assertIn("Not aligned", fig.data[0].y[0])
        self.assertIn("Highly aligned", fig.data[0].y[-1])
        self.assertTrue(table[-1]["Selected"])
        mirror_fig, mirror_table = mirror(records, selected)
        self.assertEqual(mirror_fig.data[1].x[0], 5)
        self.assertEqual(mirror_table[0]["Team average"], 3)
        _, condition_table = conditions(records, selected)
        self.assertEqual(condition_table[0]["Selected calibration"], "Needs Work")
        pie, _ = summary(records, 0, selected)
        self.assertEqual(list(pie.data[0].values), [1, 1, 0])
        self.assertEqual(list(pie.data[0].pull), [0, 0.09, 0])


if __name__ == "__main__":
    unittest.main()
