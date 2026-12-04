"""Interactive figures keep the selected calibration distinct from team totals."""

import plotly.graph_objects as go
from streamlit_dashboard.data import SCHEMA

GREEN = "#315b4a"
GOLD = "#b77a40"
MUTED = "#d9e4dd"
INK = "#233c32"
TERRA = "#ae654f"
STATUS_COLORS = [GREEN, GOLD, TERRA]


def style(figure, height=320):
    figure.update_layout(height=height, margin={"l": 12, "r": 16, "t": 28, "b": 20}, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", font={"family": "Arial, sans-serif", "color": INK, "size": 14}, legend={"orientation": "h", "y": 1.12, "x": 0}, hoverlabel={"bgcolor": "white", "font_size": 14}, dragmode="select")
    figure.update_xaxes(showgrid=False, zeroline=False)
    figure.update_yaxes(gridcolor="#edf0ec", zeroline=False)
    return figure


def answers(rows):
    return [row["payload"]["answers"] for row in rows]


def alignment(rows, selected=None):
    tracker = bool(rows and rows[0]["payload"].get("format"))
    options = SCHEMA["alignment"] if tracker else SCHEMA["legacyAlignment"]
    labels = [f"{value} · {label}" for value, label in zip(options, SCHEMA["alignmentLabels"])] if tracker else options
    values = answers(rows)
    counts = [sum(entry["alignment"] == option for entry in values) for option in options]
    chosen = selected["payload"]["answers"]["alignment"] if selected else None
    figure = go.Figure(go.Bar(x=options, y=counts, text=counts, textposition="outside", customdata=labels, marker_color=[GREEN if not selected or option == chosen else MUTED for option in options], hovertemplate="%{customdata}<br>%{y} calibrations<extra></extra>"))
    figure.update_layout(yaxis_title="Calibrations", xaxis_title="Alignment rating" if tracker else "Earlier guide category", showlegend=False)
    figure.update_xaxes(type="category")
    figure.update_yaxes(rangemode="tozero", dtick=1)
    return style(figure), [{"Answer": label, "Calibrations": count, "Selected": option == chosen} for option, label, count in zip(options, labels, counts)]


def mirror(rows, selected=None):
    labels = [item[0] for item in SCHEMA["mirror"]]
    values = answers(rows)
    averages = [round(sum(int(entry[f"mirror{i}"]) for entry in values) / len(values), 2) for i in range(len(labels))]
    figure = go.Figure(go.Bar(x=averages, y=labels, orientation="h", name="Team average", marker_color=MUTED if selected else GREEN, hovertemplate="%{y}<br>Team average %{x:.2f} / 5<extra></extra>"))
    table = [{"Leadership rating": label, "Team average": average} for label, average in zip(labels, averages)]
    if selected:
        ratings = [int(selected["payload"]["answers"][f"mirror{i}"]) for i in range(len(labels))]
        figure.add_trace(go.Scatter(x=ratings, y=labels, mode="markers+text", name=selected["label"], text=ratings, textposition="middle right", marker={"color": GOLD, "size": 16, "line": {"color": "white", "width": 2}}, hovertemplate="%{y}<br>This calibration %{x} / 5<extra></extra>"))
        for row, rating in zip(table, ratings):
            row["Selected calibration"] = rating
    figure.update_layout(xaxis={"range": [0, 5.5], "tickvals": [1, 2, 3, 4, 5], "title": "Rating · 1–5"}, yaxis={"autorange": "reversed"}, showlegend=bool(selected))
    return style(figure), table


def conditions(rows, selected=None):
    labels = SCHEMA["conditions"]
    short = ["Ownership", "Decision rights", "Accountability", "Meeting cadence", "KPI review", "Resources / capacity", "Learning / development", "Shared communication"]
    values = answers(rows)
    table = []
    figure = go.Figure()
    for category, color in (("Clear", GREEN), ("Needs Work", TERRA)):
        counts = [sum(entry[f"condition{i}"] == category for entry in values) for i in range(len(labels))]
        colors = [color if not selected or selected["payload"]["answers"][f"condition{i}"] == category else MUTED for i in range(len(labels))]
        figure.add_trace(go.Bar(x=counts, y=short, orientation="h", name=category, marker_color=colors, customdata=labels, hovertemplate=f"%{{customdata}}<br>{category}: %{{x}} calibrations<extra></extra>"))
    for i, label in enumerate(labels):
        row = {"Condition": label, "Clear": sum(entry[f"condition{i}"] == "Clear" for entry in values), "Needs Work": sum(entry[f"condition{i}"] == "Needs Work" for entry in values)}
        if selected:
            row["Selected calibration"] = selected["payload"]["answers"][f"condition{i}"]
        table.append(row)
    figure.update_layout(barmode="stack", xaxis_title="Calibrations", yaxis={"autorange": "reversed"})
    figure.update_xaxes(dtick=1)
    return style(figure, 420), table


def summary(rows, dimension, selected=None):
    options = SCHEMA["summary"]
    values = answers(rows)
    counts = [sum(entry[f"summary{dimension}"] == option for entry in values) for option in options]
    chosen = selected["payload"]["answers"][f"summary{dimension}"] if selected else None
    figure = go.Figure(go.Pie(labels=options, values=counts, hole=0.35, sort=False, textinfo="label+percent", textposition="inside", marker={"colors": [color if not selected or option == chosen else MUTED for option, color in zip(options, STATUS_COLORS)], "line": {"color": "white", "width": 2}}, pull=[0.09 if option == chosen else 0 for option in options], hovertemplate="%{label}<br>%{value} calibrations · %{percent}<extra></extra>"))
    figure.update_layout(showlegend=False, dragmode=False)
    return style(figure, 350), [{"Summary category": option, "Calibrations": count, "Selected": option == chosen} for option, count in zip(options, counts)]
