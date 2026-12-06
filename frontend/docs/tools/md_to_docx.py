import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

NAVY = RGBColor(0x00, 0x24, 0x5D)
DARK = RGBColor(0x1A, 0x1A, 0x1A)
GRAY = RGBColor(0x55, 0x5F, 0x6D)
CODE_BG = "F2F4F7"
HEADER_BG = "00245D"
ALT_BG = "F7F9FC"

INLINE_RE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`)")


def set_cell_shading(cell, color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    tc_pr.append(shd)


def set_paragraph_shading(paragraph, color):
    p_pr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    p_pr.append(shd)


def set_paragraph_border(paragraph, side="left", color="9AA4B2", size=18, space=8):
    p_pr = paragraph._p.get_or_add_pPr()
    borders = p_pr.find(qn("w:pBdr"))
    if borders is None:
        borders = OxmlElement("w:pBdr")
        p_pr.append(borders)
    el = OxmlElement(f"w:{side}")
    el.set(qn("w:val"), "single")
    el.set(qn("w:sz"), str(size))
    el.set(qn("w:space"), str(space))
    el.set(qn("w:color"), color)
    borders.append(el)


def add_page_number(paragraph):
    run = paragraph.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr_text)
    run._r.append(fld_char2)


def add_inline(paragraph, text, base_size=None, base_color=None, bold=False, italic=False):
    parts = INLINE_RE.split(text)
    for part in parts:
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            add_inline(
                paragraph,
                part[2:-2],
                base_size=base_size,
                base_color=base_color,
                bold=True,
                italic=italic,
            )
            continue
        if part.startswith("`") and part.endswith("`") and len(part) > 2:
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Consolas"
            run._element.rPr.rFonts.set(qn("w:eastAsia"), "Consolas")
            run.font.size = Pt((base_size or 10.5) - 0.8)
            run.font.color.rgb = RGBColor(0xB0, 0x2A, 0x3A)
            run.bold = bold
            run.italic = italic
            continue
        run = paragraph.add_run(part)
        if base_size:
            run.font.size = Pt(base_size)
        if base_color is not None:
            run.font.color.rgb = base_color
        run.bold = bold
        run.italic = italic


def style_document(doc):
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(1.8)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)

    normal = doc.styles["Normal"]
    normal.font.name = "Arial"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = DARK
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.15

    for name, size in (("Heading 1", 19), ("Heading 2", 14.5), ("Heading 3", 12)):
        st = doc.styles[name]
        st.font.name = "Arial"
        st._element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = NAVY
        st.paragraph_format.keep_with_next = True
        st.paragraph_format.space_before = Pt(16 if name == "Heading 1" else 11)
        st.paragraph_format.space_after = Pt(6)


def add_cover(doc):
    for _ in range(5):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run("NEXA")
    run.font.name = "Arial"
    run.font.size = Pt(54)
    run.font.bold = True
    run.font.color.rgb = NAVY

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run("Mobile")
    run.font.size = Pt(30)
    run.font.bold = True
    run.font.color.rgb = NAVY

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run("Detail Information — Frontend Flutter")
    run.font.size = Pt(16)
    run.font.color.rgb = GRAY

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run("Your Intelligent Academic Companion")
    run.font.size = Pt(12)
    run.italic = True
    run.font.color.rgb = GRAY

    for _ in range(6):
        doc.add_paragraph()

    meta = [
        ("Repository", "NEXA- / frontend"),
        ("Branch", "nzfa-work"),
        ("Commit", "70f00e8 (5 Desember 2026)"),
        ("Versi aplikasi", "1.0.0+1"),
        ("Package", "mobile"),
        ("Arsitektur", "Offline-first: UI ← Drift ← REST API"),
        ("Tanggal dokumen", "5 Desember 2026"),
    ]
    table = doc.add_table(rows=len(meta), cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    table.autofit = True
    for i, (k, v) in enumerate(meta):
        c0, c1 = table.rows[i].cells
        c0.text = ""
        c1.text = ""
        p0 = c0.paragraphs[0]
        r0 = p0.add_run(k)
        r0.bold = True
        r0.font.size = Pt(9.5)
        r0.font.color.rgb = NAVY
        p1 = c1.paragraphs[0]
        r1 = p1.add_run(v)
        r1.font.size = Pt(9.5)
        if i % 2 == 0:
            set_cell_shading(c0, "EEF3FA")
            set_cell_shading(c1, "EEF3FA")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(24)
    run = p.add_run("Dokumen ini menjelaskan frontend mobile NEXA secara menyeluruh.")
    run.font.size = Pt(9.5)
    run.font.color.rgb = GRAY

    doc.add_page_break()


def add_footer(doc):
    section = doc.sections[0]
    footer = section.footer
    p = footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run("NEXA Mobile — Detail Information  |  ")
    run.font.size = Pt(8)
    run.font.color.rgb = GRAY
    add_page_number(p)


def is_table_separator(line):
    s = line.strip()
    if not s.startswith("|"):
        return False
    cells = [c.strip() for c in s.strip("|").split("|")]
    return bool(cells) and all(re.fullmatch(r":?-{2,}:?", c) for c in cells)


def split_row(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def add_table(doc, rows):
    header = split_row(rows[0])
    body = [split_row(r) for r in rows[2:]]
    ncols = max(len(header), max((len(r) for r in body), default=0))
    table = doc.add_table(rows=1, cols=ncols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True

    hdr = table.rows[0]
    for i in range(ncols):
        cell = hdr.cells[i]
        cell.text = ""
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.space_before = Pt(2)
        text = header[i] if i < len(header) else ""
        add_inline(p, text, base_size=9, base_color=RGBColor(0xFF, 0xFF, 0xFF), bold=True)
        set_cell_shading(cell, HEADER_BG)

    for ri, row in enumerate(body):
        cells = table.add_row().cells
        for i in range(ncols):
            cell = cells[i]
            cell.text = ""
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.space_before = Pt(2)
            text = row[i] if i < len(row) else ""
            add_inline(p, text, base_size=9)
            if ri % 2 == 1:
                set_cell_shading(cell, ALT_BG)

    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def add_code_block(doc, lines):
    for idx, line in enumerate(lines):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        p.paragraph_format.left_indent = Cm(0.3)
        set_paragraph_shading(p, CODE_BG)
        run = p.add_run(line if line else " ")
        run.font.name = "Consolas"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "Consolas")
        run.font.size = Pt(8.2)
        run.font.color.rgb = RGBColor(0x1F, 0x2A, 0x37)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def add_image(doc, md_dir, rel_path, alt):
    path = (Path(md_dir) / rel_path).resolve()
    if not path.exists():
        p = doc.add_paragraph()
        run = p.add_run(f"[Gambar tidak ditemukan: {rel_path}]")
        run.italic = True
        run.font.color.rgb = RGBColor(0xB0, 0x2A, 0x3A)
        return
    with Image.open(path) as im:
        w, h = im.size
    ratio = h / w if w else 1.0
    try:
        if ratio > 1.2:
            # Phone screenshots: keep them tall but inside one page.
            if ratio * 8.0 > 22.0:
                doc.add_picture(str(path), height=Cm(22))
            else:
                doc.add_picture(str(path), width=Cm(8.0))
        elif ratio * 16.8 > 16.5:
            doc.add_picture(str(path), height=Cm(16.5))
        else:
            doc.add_picture(str(path), width=Cm(16.8))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        doc.paragraphs[-1].paragraph_format.space_after = Pt(2)
    except Exception as exc:  # pragma: no cover - defensive
        p = doc.add_paragraph()
        run = p.add_run(f"[Gagal memuat gambar {rel_path}: {exc}]")
        run.italic = True
        run.font.color.rgb = RGBColor(0xB0, 0x2A, 0x3A)
        return
    if alt:
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_after = Pt(8)
        run = cap.add_run(alt)
        run.italic = True
        run.font.size = Pt(8.5)
        run.font.color.rgb = GRAY


def convert(md_path, docx_path):
    md_path = Path(md_path)
    md_dir = md_path.parent
    lines = md_path.read_text(encoding="utf-8").splitlines()
    doc = Document()
    style_document(doc)
    add_cover(doc)
    add_footer(doc)

    i = 0
    first_h1_skipped = False
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if stripped.startswith("```"):
            i += 1
            code_lines = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i].rstrip("\n"))
                i += 1
            add_code_block(doc, code_lines)
            i += 1
            continue

        if not stripped:
            i += 1
            continue

        if stripped == "---":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(6)
            set_paragraph_border(p, "bottom", "D9DEE5", 8, 1)
            i += 1
            continue

        m = re.match(r"^(#{1,3})\s+(.*)$", stripped)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            if level == 1 and not first_h1_skipped:
                first_h1_skipped = True
                i += 1
                continue
            p = doc.add_paragraph(style=f"Heading {level}")
            add_inline(p, text)
            if level == 1:
                set_paragraph_border(p, "bottom", "C9D4E4", 10, 4)
            i += 1
            continue

        if stripped.startswith("|") and i + 1 < len(lines) and is_table_separator(lines[i + 1]):
            rows = [stripped]
            i += 1
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i].strip())
                i += 1
            add_table(doc, rows)
            continue

        if stripped.startswith("> "):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.4)
            p.paragraph_format.space_before = Pt(4)
            p.paragraph_format.space_after = Pt(8)
            set_paragraph_border(p, "left", "9AA4B2", 18, 8)
            add_inline(p, stripped[2:].strip(), base_size=9.5, base_color=GRAY)
            for run in p.runs:
                run.italic = True
            i += 1
            continue

        m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", stripped)
        if m:
            add_image(doc, md_dir, m.group(2).strip(), m.group(1).strip())
            i += 1
            continue

        m = re.match(r"^(\s*)[-*]\s+(.*)$", line)
        if m:
            indent = len(m.group(1).replace("\t", "    "))
            level = min(indent // 2, 2)
            bullet = ["•", "◦", "▪"][level]
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.5 + 0.45 * level)
            p.paragraph_format.first_line_indent = Cm(-0.3)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.1
            run = p.add_run(f"{bullet}  ")
            run.font.size = Pt(10.5)
            run.font.color.rgb = NAVY
            add_inline(p, m.group(2))
            i += 1
            continue

        m = re.match(r"^(\s*)(\d+)\.\s+(.*)$", line)
        if m:
            indent = len(m.group(1).replace("\t", "    "))
            level = min(indent // 2, 2)
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.55 + 0.45 * level)
            p.paragraph_format.first_line_indent = Cm(-0.45)
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.1
            run = p.add_run(f"{m.group(2)}.  ")
            run.font.size = Pt(10.5)
            run.font.bold = True
            run.font.color.rgb = NAVY
            add_inline(p, m.group(3))
            i += 1
            continue

        # Paragraph: merge consecutive plain lines.
        para_lines = [stripped]
        i += 1
        while i < len(lines):
            nxt = lines[i].strip()
            if (not nxt or nxt.startswith("#") or nxt.startswith("|") or
                    nxt.startswith("```") or nxt.startswith("> ") or
                    nxt.startswith("![") or
                    nxt == "---" or re.match(r"^[-*]\s+", nxt) or
                    re.match(r"^\d+\.\s+", nxt)):
                break
            para_lines.append(nxt)
            i += 1
        p = doc.add_paragraph()
        add_inline(p, " ".join(para_lines))

    doc.save(docx_path)
    return doc


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    d = convert(src, dst)
    print(f"OK: {dst}")
    print(f"paragraphs={len(d.paragraphs)} tables={len(d.tables)} sections={len(d.sections)}")
