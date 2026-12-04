"""Streamlit chart body embedded in the existing facilitator workspace."""

import streamlit as st

from streamlit_dashboard.auth import AccessError, require_admin
from streamlit_dashboard.charts import alignment, conditions, mirror, summary
from streamlit_dashboard.data import DataError, SCHEMA, choose_view, load_dashboard

st.set_page_config(page_title="Facilitator charts", layout="wide", initial_sidebar_state="collapsed")
st.html("""<style>
  .stApp { background: #fafbf8; color: #233c32; }
  .stMainBlockContainer { padding: 1.5rem 1.6rem 2rem; max-width: 1500px; }
  [data-testid="stHeader"], [data-testid="stToolbar"] { display: none; }
  h2, h3 { font-size: 1.5rem !important; color: #315b4a; }
  [data-testid="stCaptionContainer"] { color: #52665b; font-size: 1rem; line-height: 1.6; }
  [data-testid="stVerticalBlockBorderWrapper"] { margin-bottom: 1.25rem; }
</style>""")


def query(name, default=""):
    values = st.query_params.get_all(name)
    if len(values) > 1:
        raise DataError("Choose a single dashboard view in the facilitator workspace.")
    return values[0] if values else default


def plot(figure, table, key, description, selection=True):
    st.plotly_chart(figure, key=key, width="stretch", theme=None, config={"displayModeBar": False, "scrollZoom": False, "responsive": True}, on_select="rerun" if selection else "ignore", selection_mode="points", alt=description)
    with st.expander("View chart data"):
        st.dataframe(table, hide_index=True, width="stretch")


def main():
    # Recheck auth during every rerun, not only on the original socket upgrade.
    require_admin(st.context.headers.get("cookie", ""))
    data = load_dashboard(query("session"))
    view = choose_view(data, query("mode", "aggregate"), query("response") or None)
    compact = query("compact", "0") == "1"
    selected = view["selected"]
    rows = view["cohort"]
    if not rows:
        st.info("No completed version 2 calibrations have been saved for this session yet.")
        return
    if data["environment"] == "test":
        st.caption("TEST PORTAL · Practice data is separate from production.")
    if not view["aggregate_ready"] and not selected:
        st.info(f"Team charts appear after {view['threshold']} complete entries in the same format. {len(rows)} received so far. Individual entries remain available to facilitators.")
        return
    if not view["aggregate_ready"]:
        rows = [selected]
        st.caption(f"{selected['label']} only · Team distributions appear after {view['threshold']} completed entries.")
    elif selected:
        st.caption(f"{selected['label']} is highlighted against {len(rows)} team entries. Other answers remain muted.")
    else:
        st.caption(f"Team overview · {len(rows)} completed workshop entries. Hover or select chart bars to inspect the counts.")
    if rows[0]["payload"].get("format") is None:
        st.caption("Earlier full-guide format · Its four alignment categories are kept separate from the current five-point calibration.")
    if st.button("Refresh chart data", key="refresh_charts"):
        st.rerun()

    with st.container(border=True):
        st.subheader("Strategic alignment")
        if rows[0]["payload"].get("format"):
            st.caption("1 · Not aligned through 5 · Highly aligned")
        fig, table = alignment(rows, selected, compact=compact)
        if selected:
            value = selected["payload"]["answers"]["alignment"]
            label = f"{value} · {SCHEMA['alignmentLabels'][int(value) - 1]}" if selected["payload"].get("format") else value
            st.caption(f"Selected answer: {label}")
        plot(fig, table, "alignment_chart", "Number of calibrations for each strategic alignment answer; the selected calibration is highlighted.")
    with st.container(border=True):
        st.subheader("Leadership mirror")
        st.caption("Ratings use the 1–5 self-reflection scale.")
        fig, table = mirror(rows, selected, compact=compact)
        plot(fig, table, "mirror_chart", "Five leadership mirror ratings, showing team averages and the selected calibration when present.")

    with st.container(border=True):
        st.subheader("Enabling conditions")
        st.caption("Clear and Needs Work counts for each condition.")
        fig, table = conditions(rows, selected, compact=compact)
        plot(fig, table, "conditions_chart", "Clear and Needs Work response counts across eight enabling conditions; selected answers retain their color.")
    with st.container(border=True):
        st.subheader("Team coherence summary")
        dimension_label = st.selectbox("Summary dimension", SCHEMA["summaryDimensions"], key="summary_dimension")
        dimension = SCHEMA["summaryDimensions"].index(dimension_label)
        if selected:
            st.caption(f"Selected answer: {selected['payload']['answers'][f'summary{dimension}']}")
        fig, table = summary(rows, dimension, selected, compact=compact)
        plot(fig, table, "summary_chart", f"Aligned, Mixed and Needs Attention shares for {dimension_label}.", selection=False)


try:
    main()
except (AccessError, DataError) as error:
    st.warning(str(error))
    st.stop()
