"""Plants one fault in each file and expects officecheck to name it, and nothing in the good files.
python -m pip install openpyxl python-docx python-pptx pillow, then: python scripts/computer/officecheck-selftest.py
On Windows the PowerShell twin is run on the same files and must print the same lines."""
import datetime, os, re, subprocess, sys, tempfile, zipfile
import docx, openpyxl, pptx
from docx.shared import Inches as DIn
from openpyxl.chart import BarChart, Reference
from PIL import Image
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Inches, Pt

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, '..', '..', 'frontend', 'public', 'connect')
work = tempfile.mkdtemp(prefix='officecheck-')
at = lambda n: os.path.join(work, n)
Image.new('RGB', (400, 200), 'navy').save(at('p.png'))


def book(name, change=None):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Sales 2026'
    ws.append(['Date', 'Item', 'Amount'])
    for i in range(12):
        ws.append([datetime.date(2026, 1, i + 1), f'Item {i}', 1234567.5 + i])
        ws.cell(i + 2, 3).number_format = '#,##0.00'
    ws.column_dimensions['A'].width = 12; ws.column_dimensions['C'].width = 16
    c = BarChart(); c.title = 'Sales'; c.add_data(Reference(ws, min_col=3, min_row=1, max_row=13), titles_from_data=True); ws.add_chart(c, 'F2')
    if change: change(wb, ws, c)
    wb.save(at(name))


def deck(name, change=None):
    p = pptx.Presentation(); s = p.slides.add_slide(p.slide_layouts[5]); s.shapes.title.text = 'Results of the year'
    b = s.shapes.add_textbox(Inches(1), Inches(2), Inches(4), Inches(1.5)); b.text_frame.word_wrap = True; b.text_frame.text = 'Sales grew in every region.'
    d = CategoryChartData(); d.categories = ['A', 'B']; d.add_series('S', (1, 2)); s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(5.5), Inches(2), Inches(4), Inches(4), d)
    if change: change(p, s, b)
    p.save(at(name))


def paper(name, change=None):
    d = docx.Document(); d.add_heading('Offer', 0); d.add_heading('Price', 1); d.add_paragraph('Good work at a fair price. ' * 20); d.add_picture(at('p.png'), width=DIn(5))
    if change: change(d)
    d.save(at(name))


def without(name, source, part):
    with zipfile.ZipFile(at(source)) as a, zipfile.ZipFile(at(name), 'w') as b:
        for i in a.namelist():
            if not re.search(part, i): b.writestr(i, a.read(i))


def setv(ref, v): return lambda wb, ws, c: ws.__setitem__(ref, v)
def error(wb, ws, c): ws['D2'] = '#DIV/0!'; ws['D2'].data_type = 'e'
def dates(wb, ws, c): ws['D2'] = datetime.datetime(2026, 1, 1, 10)
def narrow(wb, ws, c): ws.column_dimensions['C'].width = 6
def empty_chart(wb, ws, c): c.series.clear(); c.add_data(Reference(ws, min_col=9, min_row=1, max_row=5))
def big(p, s, b): b.text_frame.text = 'Far too many words for such a small box. ' * 15
def off(p, s, b): b.left = Inches(8)
def over(p, s, b): t = s.shapes.add_textbox(Inches(1), Inches(2), Inches(4), Inches(1)); t.text_frame.text = 'Another text here on top'
def blank(p, s, b): p.slides.add_slide(p.slide_layouts[6])
def holder(p, s, b): p.slides.add_slide(p.slide_layouts[1]).shapes.title.text = 'Only a title'

CASES = []
def case(make, name, change, want): make(name, change); CASES.append((name, want))
case(book, 'good.xlsx', None, None); case(deck, 'good.pptx', None, None); case(paper, 'good.docx', None, None)
case(book, 'error.xlsx', error, r'ERROR VALUES.*D2 #DIV/0!')
case(book, 'ref.xlsx', setv('D2', '=#REF!+1'), r'ERROR VALUES.*#REF!')
case(book, 'narrow.xlsx', narrow, r'TOO NARROW.*column C')
case(book, 'dates.xlsx', dates, r'TOO NARROW.*column D')
case(book, 'nochart.xlsx', empty_chart, r'EMPTY chart')
case(book, 'text.xlsx', setv('D2', '42.5'), r'~numbers stored as text.*D2')
case(book, 'formula.xlsx', setv('D2', '=SUM(C2:C5)'), r'~1 formulas have no stored result')
case(deck, 'big.pptx', big, r'TEXT DOES NOT FIT'); case(deck, 'off.pptx', off, r'OUTSIDE slide 1'); case(deck, 'over.pptx', over, r'TEXT OVER TEXT')
case(deck, 'blank.pptx', blank, r'EMPTY slide 2'); case(deck, 'holder.pptx', holder, r'~placeholder')
case(paper, 'todo.docx', lambda d: d.add_paragraph('Dear [Your Name], lorem ipsum'), r'~unfinished.*Your Name')
case(paper, 'wide.docx', lambda d: d.add_picture(at('p.png'), width=DIn(9)), r'TOO WIDE')
without('lost.docx', 'good.docx', r'media/'); CASES.append(('lost.docx', 'MISSING inside'))
open(at('broken.xlsx'), 'wb').write(b'not a zip'); CASES.append(('broken.xlsx', 'cannot be opened'))

bad = 0
for name, want in CASES:
    told = subprocess.run([sys.executable, os.path.join(TOOLS, 'officecheck.py'), at(name)], capture_output=True, encoding='utf-8')
    text = told.stdout
    calm = want is None or want.startswith('~')
    ok = not told.stderr and ('nothing open' in text) == calm and (want is None or re.search(want.lstrip('~'), text))
    if os.name == 'nt' and os.path.exists(os.path.join(TOOLS, 'officecheck.ps1')):
        twin = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(TOOLS, 'officecheck.ps1'), at(name)], capture_output=True, encoding='utf-8')
        cut = lambda t: re.sub(r'(cannot be opened).*', r'\1', t).split('\n')
        same = cut(twin.stdout.replace('\r', '')) == cut(text)
        if not same: print('--- PowerShell differs on', name); print(twin.stdout, twin.stderr[:1500])
        ok = ok and same
    print('ok  ' if ok else 'FAIL', name)
    if not ok: bad += 1; print(text, told.stderr[-800:])
print(f'{len(CASES) - bad} of {len(CASES)}, files in {work}')
sys.exit(bool(bad))
