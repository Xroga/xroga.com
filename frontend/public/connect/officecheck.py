# Xroga office check: measures a finished workbook, document or presentation, and changes nothing.
#   python3 officecheck.py report.xlsx        (.xlsx, .xlsm, .docx, .pptx)
# Needs no Office program. Every line that starts with CHECK is a measurement; what is wrong is for the person's request to say.
# officecheck.ps1 is the same for Windows: change both together.
import math
import os
import posixpath
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
opened = 0


def say(text, fault=False):
    global opened
    opened += fault
    print('CHECK ' + text)


def tag(node):
    return node.tag.rsplit('}', 1)[-1]


def every(node, name):
    return [n for n in node.iter() if tag(n) == name]


def first(node, *names):
    for name in names:
        node = next((n for n in node if tag(n) == name), None) if node is not None else None
    return node


def some(items, most=8):
    return ', '.join(items[:most]) + (f' and {len(items) - most} more' if len(items) > most else '')


class Pack:
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.names = set(self.zip.namelist())

    def xml(self, name):
        if name not in self.names:
            return None
        if self.zip.getinfo(name).file_size > 300_000_000:
            raise ValueError(f'{name} is too large to measure')
        text = self.zip.read(name)
        # Office never writes one, and it could make the reader open other files or fill the memory.
        if b'<!DOCTYPE' in text or b'<!ENTITY' in text:
            raise ValueError(f'{name} holds a document type')
        return ET.fromstring(text)

    def links(self, part):
        """What a part points to inside the file: id -> (kind, name)."""
        folder, name = posixpath.split(part)
        tree = self.xml(posixpath.join(folder, '_rels', name + '.rels'))
        found = {}
        for r in tree if tree is not None else ():
            if r.get('TargetMode') != 'External':
                to = r.get('Target', '')
                found[r.get('Id')] = (r.get('Type', '').rsplit('/', 1)[-1], to.lstrip('/') if to.startswith('/') else posixpath.normpath(posixpath.join(folder, to)))
        return found

    def lost(self):
        bad = []
        for name in sorted(self.names):
            if name.endswith('.rels'):
                folder, file = posixpath.split(name)
                part = posixpath.join(posixpath.dirname(folder), file[:-5])
                bad += [to for kind, to in self.links(part).values() if to not in self.names and kind in ('image', 'chart', 'worksheet', 'slide', 'media', 'video', 'audio')]
        if bad:
            say(f'MISSING inside the file: {some(sorted(set(bad)))}', True)


def column(letters):
    n = 0
    for c in letters:
        n = n * 26 + ord(c) - 64
    return n


def width_of(value, code):
    """How many characters a number takes in its number format, or 0 when that cannot be told."""
    code = re.sub(r'"([^"]*)"|\\(.)|\[[^\]]*\]|_.|\*.', lambda m: m.group(1) or m.group(2) or '', code.split(';')[0])
    if re.search(r'[ymdhs]', code, re.I):
        return len(re.sub(r'AM/PM', 'AM', code, flags=re.I)) if re.search(r'yy|d', code, re.I) and not re.search(r'mmmm|dddd', code, re.I) else 0
    if 'E' in code or '?' in code or not re.search('[0#]', code):
        return 0
    if '%' in code:
        value *= 100
    decimals = len(m.group(1)) if (m := re.search(r'\.(0+)', code)) else 0
    text = f'{abs(value):,.{decimals}f}' if re.search(r'#,|0,0', code) else f'{abs(value):.{decimals}f}'
    return len(text) + (value < 0) + len(re.sub(r'[0#.,]', '', code))


BUILT_IN = {1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'mm/dd/yyyy', 15: 'd-mmm-yy', 22: 'm/d/yy h:mm'}


def workbook(pack):
    book, links = pack.xml('xl/workbook.xml'), pack.links('xl/workbook.xml')
    strings = pack.xml('xl/sharedStrings.xml')
    strings = [''.join(t.text or '' for t in every(si, 't')) for si in strings] if strings is not None else []
    styles, formats = pack.xml('xl/styles.xml'), []
    if styles is not None:
        own = {int(n.get('numFmtId')): n.get('formatCode', '') for n in every(styles, 'numFmt')}
        formats = [own.get(i, BUILT_IN.get(i, '')) for i in (int(x.get('numFmtId', 0)) for c in every(styles, 'cellXfs') for x in c)]
    filled, charts, waiting = {}, [], 0
    for sheet in every(book, 'sheet'):
        name, (kind, part) = sheet.get('name'), links.get(sheet.get(R + 'id'), ('', ''))
        tree = pack.xml(part)
        if tree is None or kind != 'worksheet':
            continue
        view = first(tree, 'sheetFormatPr')
        usual = float(view.get('defaultColWidth') or 8.43) if view is not None else 8.43
        widths = {}
        for c in every(tree, 'col'):
            for i in range(int(c.get('min')), min(int(c.get('max')), int(c.get('min')) + 500) + 1):
                widths[i] = 0 if c.get('hidden') in ('1', 'true') else float(c.get('width') or usual)
        merged = {m.get('ref', '').split(':')[0] for m in every(tree, 'mergeCell')}
        have, wrong, texts, narrow, formulas = set(), [], [], {}, 0
        for cell in every(tree, 'c'):
            at, kind = cell.get('r') or '', cell.get('t')
            v, f = first(cell, 'v'), first(cell, 'f')
            value = v.text if v is not None else ''.join(t.text or '' for t in every(cell, 't')) or None
            formulas += f is not None
            if f is not None and not value:
                waiting += 1
            if f is not None and '#REF!' in (f.text or ''):
                wrong.append(f'{at} #REF!')
            elif kind == 'e':
                wrong.append(f'{at} {value}')
            if value is None and f is None:
                continue
            have.add(at)
            if kind == 's' and value and value.isdigit() and int(value) < len(strings):
                value = strings[int(value)]
            if kind in ('s', 'str', 'inlineStr'):
                if f is None and re.fullmatch(r'\s*-?\d[\d,]*(\.\d+)?\s*', value or ''):
                    texts.append(at)
            elif kind in (None, 'n') and value and at not in merged:
                letters = re.match('[A-Z]*', at).group()
                style = int(cell.get('s') or 0)
                need = width_of(float(value), formats[style]) if style < len(formats) and formats[style] else 0
                room = widths.get(column(letters), usual)
                if room and need > room + 0.6:
                    narrow[letters] = max(narrow.get(letters, 0), need)
        filled[name] = have
        rows = {re.sub('[A-Z]', '', a) for a in have}
        say(f'sheet "{name}": {len(rows)} rows, {len({re.sub("[0-9]", "", a) for a in have})} columns with content, {formulas} formulas' if have else f'sheet "{name}": empty')
        if wrong:
            say(f'ERROR VALUES in "{name}": {some(wrong)}', True)
        if narrow:
            say(f'TOO NARROW in "{name}": numbers or dates show as #### in column ' + some([f'{c} (needs {n} characters)' for c, n in sorted(narrow.items())]), True)
        if texts:
            say(f'numbers stored as text in "{name}", so they are not added up (right for codes and phone numbers): {some(texts)}')
        for kind, drawing in pack.links(part).values():
            if kind == 'drawing':
                charts += [(name, to) for kind, to in pack.links(drawing).values() if kind == 'chart']
    if waiting:
        say(f'{waiting} formulas have no stored result yet: Excel works them out when it opens the file, a preview or another program shows them empty')
    for name, part in charts:
        chart_of(pack, f'chart in "{name}"', part, filled)


def chart_of(pack, where, part, filled=None):
    tree = pack.xml(part)
    if tree is None:
        return
    series = every(tree, 'ser')
    title = ''.join(t.text or '' for n in every(tree, 'title')[:1] for t in every(n, 't'))
    if not series:
        return say(f'EMPTY {where}: it has no data', True)
    bare = []
    for i, s in enumerate(series):
        values = next((n for n in s if tag(n) in ('val', 'yVal')), None)
        points = [p.text for p in every(values, 'v')] if values is not None else []
        ref = next((n.text for n in every(values, 'f')), '') if values is not None else ''
        m = re.fullmatch(r"'?(.+?)'?!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?", ref or '')
        if m and filled is not None:
            sheet, a, r1, b, r2 = m.group(1).replace("''", "'"), column(m.group(2)), int(m.group(3)), column(m.group(4) or m.group(2)), int(m.group(5) or m.group(3))
            if sheet not in filled or not any(a <= column(re.match('[A-Z]*', c).group()) <= b and r1 <= int(re.sub('[A-Z]', '', c)) <= r2 for c in filled[sheet]):
                bare.append(f'series {i + 1} ({ref})')
        elif not points and not m:
            bare.append(f'series {i + 1}')
    if bare:
        say(f'EMPTY {where}: no data in {some(bare)}', True)
    else:
        say(f'{where}: {len(series)} series' + (f', "{title}"' if title else ', no title'))


LEFT = re.compile(r'lorem ipsum|\{\{[^}]*\}\}|\[(?:your|name|date|company|insert|address|title)\b[^\]]*\]|\bT(?:ODO|BD)\b|click to add', re.I)


def leftovers(text, where=''):
    found = sorted({m.group() for m in LEFT.finditer(text)})
    if found:
        say(f'text that looks unfinished{where}: {some(found)}')


def document(pack):
    tree = pack.xml('word/document.xml')
    styles = pack.xml('word/styles.xml')
    named = {s.get(s.tag.split('}')[0] + '}styleId'): (first(s, 'name').attrib.popitem()[1] if first(s, 'name') is not None else '') for s in every(styles, 'style')} if styles is not None else {}
    words, heads = [], []
    for p in every(tree, 'p'):
        text = ''.join(t.text or '' for t in every(p, 't')).strip()
        style = next((list(s.attrib.values())[0] for s in every(p, 'pStyle')), '')
        words += text.split()
        if text and re.match(r'(heading|title)', named.get(style, style), re.I):
            heads.append(text)
    pictures = [n for n in every(tree, 'blip')]
    say(f'document: {len(words)} words, {len(heads)} headings, {len(every(tree, "tbl"))} tables, {len(pictures)} pictures')
    if len(words) > 400 and not heads:
        say('no heading styles, so there is no outline and no table of contents')
    if not words and not pictures:
        say('EMPTY document', True)
    wide = next((n for n in every(tree, 'pgSz')), None)
    if wide is not None:
        size = {k.rsplit('}', 1)[-1]: v for k, v in wide.attrib.items()}
        margin = next(({k.rsplit('}', 1)[-1]: v for k, v in n.attrib.items()} for n in every(tree, 'pgMar')), {})
        room = (float(size.get('w', 12240)) - float(margin.get('left', 1440)) - float(margin.get('right', 1440))) * 635
        over = [n for n in every(tree, 'inline') if first(n, 'extent') is not None and float(first(n, 'extent').get('cx')) > room * 1.02]
        if over:
            say(f'TOO WIDE: {len(over)} pictures are wider than the text area of the page', True)
    leftovers(' '.join(words))


def slides(pack):
    show, links = pack.xml('ppt/presentation.xml'), pack.links('ppt/presentation.xml')
    size = every(show, 'sldSz')[0]
    W, H = float(size.get('cx')), float(size.get('cy'))
    order = [links[s.get(R + 'id')][1] for s in every(show, 'sldId') if s.get(R + 'id') in links]
    say(f'presentation: {len(order)} slides, {W / 914400:.2f} x {H / 914400:.2f} inches')

    def spot(shape):
        x = next((n for n in shape.iter() if tag(n) == 'xfrm' and first(n, 'ext') is not None), None)
        return x is not None and [float(first(x, 'off').get('x')), float(first(x, 'off').get('y')), float(first(x, 'ext').get('cx')), float(first(x, 'ext').get('cy'))]

    def holder(shape):
        ph = next((n for n in shape.iter() if tag(n) == 'ph'), None)
        return ph is not None and (ph.get('type', 'body').replace('ctrTitle', 'title'), ph.get('idx', '0'))

    for number, part in enumerate(order, 1):
        tree = pack.xml(part)
        layout = next((to for kind, to in pack.links(part).values() if kind == 'slideLayout'), None)
        master = next((to for kind, to in pack.links(layout).values() if kind == 'slideMaster'), None) if layout else None
        above = [pack.xml(p) for p in (layout, master) if p]
        base = {k: next((float(n.get('sz')) / 100 for s in every(above[-1], k) for n in every(s, 'defRPr') if n.get('sz')), 18) for k in ('titleStyle', 'bodyStyle')} if above else {}
        boxes, texts, outside, full, pics = [], [], [], [], []
        content = first(tree, 'cSld', 'spTree')
        for shape in content if content is not None else ():
            if tag(shape) not in ('sp', 'pic', 'graphicFrame', 'cxnSp'):
                continue
            name = next((n.get('name') for n in shape.iter() if tag(n) == 'cNvPr'), '') or tag(shape)
            at, ph = spot(shape), holder(shape)
            size_here = 0
            if ph:
                like = [s for a in above for s in every(a, 'sp') if holder(s) and (holder(s)[0] == ph[0] or holder(s)[1] == ph[1] != '0')]
                at = at or next((spot(s) for s in like if spot(s)), None)
                size_here = next((float(n.get('sz')) / 100 for s in like for n in every(s, 'defRPr') if n.get('sz')), 0) or base.get('titleStyle' if ph[0] == 'title' else 'bodyStyle', 18)
            body = first(shape, 'txBody')
            text = '\n'.join(''.join(t.text or '' for t in every(p, 't')) for p in every(body, 'p')) if body is not None else ''
            if ph and tag(shape) == 'sp' and not text.strip() and ph[0] not in ('dt', 'ftr', 'sldNum'):
                say(f'slide {number}: the placeholder "{name}" is empty')
            if not at:
                continue
            x, y, w, h = at
            # a picture that fills the slide is a background, and words on it are meant
            if tag(shape) == 'pic' and w * h < 0.6 * W * H:
                pics.append((name, x, y, w, h))
            if tag(shape) != 'cxnSp' and (tag(shape) != 'sp' or text.strip()):
                if x + w <= 0 or y + h <= 0 or x >= W or y >= H:
                    outside.append(f'{name} (not on the slide at all)')
                elif min(x, y) < -W * 0.01 or x + w > W * 1.01 or y + h > H * 1.01:
                    over = max(-x, -y, x + w - W, y + h - H) / 914400
                    outside.append(f'{name} ({over:.2f} inches over the edge)')
            if text.strip():
                texts.append(text)
                props = first(body, 'bodyPr')
                inset = [float(props.get(k, d)) for k, d in (('lIns', 91440), ('rIns', 91440), ('tIns', 45720), ('bIns', 45720))]
                room, need, wrap = w - inset[0] - inset[1], 0.0, props.get('wrap') != 'none'
                fit = first(props, 'normAutofit')
                scale = float(fit.get('fontScale', 100000)) / 100000 if fit is not None else 1
                for p in every(body, 'p'):
                    line = ''.join(t.text or '' for t in every(p, 't'))
                    pt = max([float(r.get('sz')) / 100 for r in every(p, 'rPr') if r.get('sz')] or [size_here or 18]) * scale
                    # letters are about half as wide as high; wide scripts are as wide as high
                    long = sum(1.0 if ord(c) > 0x2E80 else 0.5 for c in line) * pt * 12700
                    need += max(1, math.ceil(long / room) if wrap and room > 0 else 1) * pt * 1.2 * 12700
                turned = shape is not None and any(n.get('rot') for n in shape.iter() if tag(n) == 'xfrm') or props.get('vert', 'horz') != 'horz'
                if first(props, 'spAutoFit') is not None:
                    h = max(h, need + inset[2] + inset[3])
                    if y + h > H * 1.02 and not turned:
                        full.append(f'{name} (grows past the bottom edge)')
                elif not turned and need > (h - inset[2] - inset[3]) * 1.25:
                    full.append(f'{name} (needs about {need / max(1, h - inset[2] - inset[3]):.1f} times its height)')
                if not turned:
                    boxes.append((name, x, y, w, min(h, need + inset[2] + inset[3])))
        for kind, to in pack.links(part).values():
            if kind == 'chart':
                chart_of(pack, f'chart on slide {number}', to)
        if outside:
            say(f'OUTSIDE slide {number}: {some(outside)}', True)
        if full:
            say(f'TEXT DOES NOT FIT on slide {number}: {some(full)}', True)
        clash = []
        for i, a in enumerate(boxes):
            for b in boxes[i + 1:]:
                wide = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
                high = min(a[2] + a[4], b[2] + b[4]) - max(a[2], b[2])
                if wide > 0 and high > 0 and wide * high > 0.25 * min(a[3] * a[4], b[3] * b[4]):
                    clash.append(f'{a[0]} and {b[0]}')
        lies = [f'{a[0]} on {b[0]}' for a in boxes for b in pics
                if (min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])) > 0.02 * W and (min(a[2] + a[4], b[2] + b[4]) - max(a[2], b[2])) > 0.02 * H]
        if lies:
            say(f'words lie on a picture on slide {number}, look whether that is meant and can be read: {some(lies)}')
        if clash:
            say(f'TEXT OVER TEXT on slide {number}: {some(clash)}', True)
        if content is not None and not texts and not any(tag(n) in ('pic', 'graphicFrame', 'grpSp') for n in content):
            say(f'EMPTY slide {number}', True)
        leftovers('\n'.join(texts), f' on slide {number}')


def main():
    path = sys.argv[1]
    try:
        pack = Pack(path)
        pack.lost()
        if 'xl/workbook.xml' in pack.names:
            workbook(pack)
        elif 'word/document.xml' in pack.names:
            document(pack)
        elif 'ppt/presentation.xml' in pack.names:
            slides(pack)
        else:
            say('cannot be opened: this is not an Office file', True)
    except (OSError, zipfile.BadZipFile, ET.ParseError, KeyError, ValueError) as problem:
        say(f'cannot be opened: {type(problem).__name__}: {problem}', True)
    print(f'CHECK RESULT {os.path.basename(path)}: ' + (f'{opened} open' if opened else 'nothing open'))


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    main()
