"""Build the protected, two-page brief from Dr. Wards' approved targets."""
from pathlib import Path
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import letter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'api/_assets/wayman-path-to-b-brief.pdf'
FOREST, TERRA, INK, MUTED, LINE, PAPER = [colors.HexColor(v) for v in ['#2e5240','#a25331','#263b31','#626d63','#e5e6df','#faf9f7']]
font_path = Path('/System/Library/Fonts/Supplemental/Georgia.ttf')
if font_path.exists():
    pdfmetrics.registerFont(TTFont('PortalSerif', str(font_path)))
TITLE_FONT = 'PortalSerif' if font_path.exists() else 'Times-Roman'
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='PortalTitle', fontName=TITLE_FONT, fontSize=25, leading=31, textColor=FOREST, spaceAfter=15))
styles.add(ParagraphStyle(name='PortalHeading', fontName=TITLE_FONT, fontSize=17, leading=21, textColor=FOREST, spaceBefore=13, spaceAfter=8))
styles.add(ParagraphStyle(name='PortalBody', fontName='Helvetica', fontSize=10, leading=14, textColor=INK, spaceAfter=8))
styles.add(ParagraphStyle(name='PortalSmall', parent=styles['PortalBody'], fontSize=8, leading=11, textColor=MUTED))
styles.add(ParagraphStyle(name='PortalCell', parent=styles['PortalBody'], fontSize=9, leading=12, spaceAfter=0))
styles.add(ParagraphStyle(name='PortalKicker', parent=styles['PortalBody'], fontSize=8, leading=12, textColor=TERRA, spaceAfter=9))
story=[]
def para(text, style='PortalBody'): return Paragraph(text, styles[style])
def add(text, style='PortalBody'): story.append(para(text, style))
def table(data, widths, header=True):
    t=Table([[para(str(c),'PortalCell') for c in row] for row in data], colWidths=widths, repeatRows=1 if header else 0, hAlign='LEFT')
    commands=[('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),10),('RIGHTPADDING',(0,0),(-1,-1),10),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8),('LINEBELOW',(0,0),(-1,-1),.5,LINE)]
    if header: commands += [('BACKGROUND',(0,0),(-1,0),colors.HexColor('#edf1eb'))]
    t.setStyle(TableStyle(commands));return t
add('STRATEGIC BRIEF  /  2026–2027 PLANNING SCALE','PortalKicker')
add('From a D to a B,<br/>one component at a time.','PortalTitle')
add('Wayman Academy of the Arts previously earned <b>205 of 600 points (34%) — a D under the prior grading scale</b>. Under the updated elementary scale, <b>a B begins at 55%</b>: 330 points, or <b>+125 points</b> from that historical result.')
story.append(Spacer(1,9))
story.append(table([
    ['HISTORICAL RESULT','FLOOR · GRADE C','TARGET · GRADE B'],
    ['<b>205</b> / 600<br/>34% · historical D','<b>270</b> points<br/>45% · +65','<b>330</b> points<br/>55% · +125'],
], [168,168,168]))
add('The prior partnership produced a gain of <b>78 points, from F to D</b>. The following component targets show the next planned lift.','PortalSmall')
add('Where the 125 points come from','PortalHeading')
add('Each component contributes up to 100 points. Targets are ordered by the size of the proposed gain.','PortalSmall')
components=[
    ['Math Learning Gains',35,65,'+30','ST Math and bottom-quartile growth through the PM cycle'],
    ['Math Achievement',26,52,'+26','ST Math and a protected daily math block'],
    ['Grade 3 ELA',33,57,'+24','Early-literacy intensive with focused student support'],
    ['Science',25,46,'+21','Extend the focused-block model and benchmark monitoring'],
    ['ELA Achievement',32,48,'+16','Tier-1 instruction and targeted small groups'],
    ['ELA Learning Gains',54,62,'+8',"Protect and extend the prior year's strongest result"],
]
assert sum(r[1] for r in components)==205 and sum(r[2] for r in components)==330
story.append(table([['Component','2026','Target','Gain','Primary lever']]+components,[128,43,54,43,236]))
story.append(PageBreak())
add('THE TARGET  /  IMPLEMENTATION & INVESTMENT','PortalKicker')
add('330 points. A clear path to 55%.','PortalTitle')
story.append(table([['Total · historical result','Total · target','Required gain'],['<b>205</b> points','<b>330</b> points<br/>55% of 600','<b>+125</b> points']], [168,168,168]))
add('Historical Grade D · 34%  →  Planning target Grade B · 55%','PortalSmall')
add('The planning timeline','PortalHeading')
add('<b>Floor · Grade C — 270 points.</b> The updated C threshold is 45%, requiring a 65-point gain from the historical result. Track progress through PM1, PM2, and PM3.')
add('<b>Target · Grade B — 330 points.</b> The full component plan reaches 55%. Review progress at each checkpoint and revise interventions as evidence develops.')
add('The ask — three investments','PortalHeading')
add('<b>1. ST Math — phased rollout.</b> Launch in year one and expand in year two. The two math targets together <b>unlock +56 points</b>, the largest combined lift in the plan.')
add('<b>2. A progress-monitoring system.</b> Maintain a named student roster, tutor and support assignments, stretch goals, actual scores, attendance, and hours on task across PM1/PM2/PM3. Connect the roster to a summary that updates as staff enter data.')
add('<b>3. Protected intervention blocks.</b> Dedicate focused small-group time to students who drive learning gains. Continue executive coaching to support the weekly review cadence.')
story.append(Spacer(1,8))
add('<b>B is 125 points away.</b> Every planned gain has a component, a target, and an instructional lever.','PortalHeading')
add('2026–2027 elementary grading reference','PortalHeading')
story.append(table([['A','B','C','D','F'],['65–100%','55–64%','45–54%','35–44%','0–34%']], [100.8]*5))
add('Source: Florida Department of Education, Grading Scale Changes Overview, September 8, 2026, Elementary Schools / 2026–2027. Targets are planning figures. Confirm the component set and denominator against the official school report card. The historical 34% D label uses the prior scale; it is not a grade under the new thresholds.','PortalSmall')
def page(canvas, doc):
    canvas.setFillColor(PAPER);canvas.rect(0,0,612,792,fill=1,stroke=0)
    canvas.setFillColor(FOREST);canvas.rect(0,780,612,12,fill=1,stroke=0)
    canvas.setFont('Helvetica-Bold',9);canvas.drawString(54,751,'ATTENOR COLLABORATIVE')
    canvas.setFillColor(MUTED);canvas.setFont('Helvetica',8);canvas.drawRightString(558,751,'WAYMAN ACADEMY OF THE ARTS')
    canvas.setStrokeColor(LINE);canvas.line(54,43,558,43)
    canvas.setFont('Helvetica',8);canvas.drawString(54,29,'Private planning brief · Updated December 2026')
    canvas.drawRightString(558,29,f'{doc.page} / 2')
SimpleDocTemplate(str(OUT),pagesize=letter,rightMargin=54,leftMargin=54,topMargin=65,bottomMargin=57,title='Wayman Academy — Path to a B',author='Attenor Collaborative').build(story,onFirstPage=page,onLaterPages=page)
print(OUT)
