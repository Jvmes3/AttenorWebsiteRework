"""One ASGI function serves the protected Streamlit app and its WebSocket/assets."""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("STREAMLIT_SERVER_BASE_URL_PATH", "facilitator-charts")
os.environ.setdefault("STREAMLIT_SERVER_HEADLESS", "true")
os.environ.setdefault("STREAMLIT_BROWSER_GATHER_USAGE_STATS", "false")
os.environ.setdefault("STREAMLIT_CLIENT_TOOLBAR_MODE", "minimal")
os.environ.setdefault("STREAMLIT_CLIENT_SHOW_ERROR_DETAILS", "none")

import streamlit as st
from starlette.middleware import Middleware
from streamlit_dashboard.auth import FacilitatorOnly

app = st.App(ROOT / "streamlit_dashboard" / "app.py", middleware=[Middleware(FacilitatorOnly)])
