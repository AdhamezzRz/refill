"""REFILL · the menu as an Excel file.
    node menu/tools/build.js && python3 menu/tools/build_xlsx.py
Reads menu/out/menu.json (written by build.js from the website's menu-data.js) -> menu/out/REFILL-Menu.xlsx
One row per item; an item with flavours (croissant, juice, frappé…) gets one row per flavour.
"""
import json, os
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out')
data = json.load(open(os.path.join(OUT, 'menu.json'), encoding='utf-8'))
rows, cur, vat = data['rows'], data.get('currency', 'EGP'), data.get('vat') or 0

BROWN, CREAM, CARAMEL, SAND = '653D26', 'F2E9DB', 'C7AD91', 'FAF5EC'
COLS = [  # header, key, width, alignment
    ('#', None, 5, 'center'), ('Section', 'section', 14, 'left'), ('Category', 'category', 19, 'left'),
    ('Item', 'item', 30, 'left'), ('Option / flavour', 'option', 17, 'left'),
    (f'Hot ({cur})', 'hot', 11, 'right'), (f'Iced ({cur})', 'iced', 11, 'right'), (f'Price ({cur})', 'price', 12, 'right'),
    ('Description', 'desc', 64, 'left'),
    ('الصنف', 'ar', 26, 'right'), ('الفئة', 'categoryAr', 18, 'right'), ('القسم', 'sectionAr', 14, 'right'),
]
line = Side(style='thin', color='E3D6C3')

wb = Workbook()
ws = wb.active
ws.title = 'Menu'
ws.sheet_properties.tabColor = BROWN
ws.sheet_view.showGridLines = False

ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(COLS))
ws['A1'] = 'REFILL · Specialty Coffee · Menu'
ws['A1'].font = Font(name='Calibri', size=18, bold=True, color=BROWN)
ws['A1'].alignment = Alignment(vertical='center', indent=1)
ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(COLS))
ws['A2'] = (f'Prices in Egyptian pounds ({cur})' + (f', without VAT: + {vat:g}% VAT is added to the bill' if vat else '') +
            '. Drinks have a Hot and/or Iced price; everything else uses the Price column.')
ws['A2'].font = Font(name='Calibri', size=10, italic=True, color='8E847E')
ws['A2'].alignment = Alignment(vertical='center', indent=1)
ws.row_dimensions[1].height, ws.row_dimensions[2].height = 34, 20

HEAD = 4
for c, (title, _, width, align) in enumerate(COLS, 1):
    cell = ws.cell(row=HEAD, column=c, value=title)
    cell.font = Font(name='Calibri', size=11, bold=True, color='FFFFFF')
    cell.fill = PatternFill('solid', fgColor=BROWN)
    cell.alignment = Alignment(horizontal=align, vertical='center', readingOrder=2 if align == 'right' and c > 9 else 0)
    ws.column_dimensions[get_column_letter(c)].width = width
ws.row_dimensions[HEAD].height = 24

prev_section = None
for i, r in enumerate(rows, 1):
    y = HEAD + i
    band = PatternFill('solid', fgColor=SAND if i % 2 == 0 else 'FFFFFF')
    first = r['section'] != prev_section
    prev_section = r['section']
    for c, (_, key, _, align) in enumerate(COLS, 1):
        v = i if key is None else r.get(key)
        cell = ws.cell(row=y, column=c, value=v if v not in ('', None) else None)
        arabic = c > 9
        cell.font = Font(name='Calibri', size=11, bold=(key == 'item'), color='8E847E' if key is None else '2C1A10')
        cell.fill = band
        cell.alignment = Alignment(horizontal=align, vertical='center', wrap_text=(key == 'desc'), readingOrder=2 if arabic else 0)
        cell.border = Border(bottom=line, top=Side(style='medium', color=CARAMEL) if first else None)
        if key in ('hot', 'iced', 'price'):
            cell.number_format = '#,##0'
    ws.row_dimensions[y].height = 30 if len(r.get('desc') or '') > 70 else 20

last = HEAD + len(rows)
ws.freeze_panes = ws.cell(row=HEAD + 1, column=5)          # header row and the item name stay in view
ws.auto_filter.ref = f'A{HEAD}:{get_column_letter(len(COLS))}{last}'
ws.print_title_rows = f'{HEAD}:{HEAD}'
ws.page_setup.orientation, ws.page_setup.paperSize, ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 'landscape', 9, 1, 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

# summary: rows per section and category (formulas, so it follows edits to the Menu sheet)
s = wb.create_sheet('Summary')
s.sheet_view.showGridLines = False
s['A1'] = 'REFILL · Menu summary'
s['A1'].font = Font(size=16, bold=True, color=BROWN)
for c, h in enumerate(['Section', 'Category', 'Rows'], 1):
    cell = s.cell(row=3, column=c, value=h)
    cell.font, cell.fill = Font(bold=True, color='FFFFFF'), PatternFill('solid', fgColor=BROWN)
    cell.alignment = Alignment(horizontal='left' if c < 3 else 'right', vertical='center')
rng = lambda col: f"Menu!${col}${HEAD + 1}:${col}${last}"
seen, y = [], 4
for r in rows:
    k = (r['section'], r['category'])
    if k in seen: continue
    seen.append(k)
    s.cell(row=y, column=1, value=k[0]); s.cell(row=y, column=2, value=k[1])
    s.cell(row=y, column=3, value=f'=COUNTIFS({rng("B")},A{y},{rng("C")},B{y})')
    for c in range(1, 4): s.cell(row=y, column=c).border = Border(bottom=line)
    y += 1
s.cell(row=y, column=1, value='Total').font = Font(bold=True)
s.cell(row=y, column=3, value=f'=SUM(C4:C{y - 1})').font = Font(bold=True)
s.cell(row=y + 2, column=1, value='A row is one item, or one flavour of an item (croissant, juice, frappé).').font = Font(italic=True, color='8E847E')
s.cell(row=y + 3, column=1, value='Drinks and kitchen prices follow the costing sheet. Bakehouse prices are placeholders until its price list is confirmed.').font = Font(italic=True, color='8E847E')
for col, w in zip('ABC', (16, 22, 9)): s.column_dimensions[col].width = w

path = os.path.join(OUT, 'REFILL-Menu.xlsx')
wb.save(path)
print('wrote', os.path.normpath(path), '·', len(rows), 'rows')
