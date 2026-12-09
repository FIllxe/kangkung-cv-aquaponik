"""
Utilitas penulisan naskah .docx bergaya proposal (Times New Roman, rata kanan-kiri,
indentasi baris pertama 432 twip, keterangan gambar/tabel tebal di tengah,
persamaan bertab tengah + nomor rata kanan).

Markah teks sebaris:
    {i:teks}   miring (istilah asing, variabel matematis)
    {b:teks}   tebal
    {bi:teks}  tebal-miring
    {sub:teks} subskrip      {sup:teks} superskrip
    {isub:teks} subskrip miring
    {h:teks}   disorot kuning (penanda data yang belum tersedia)
    {hi:teks}  disorot kuning + miring
"""
import copy
import re

from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm, Emu, RGBColor
from docx.text.paragraph import Paragraph

TOKEN = re.compile(r"\{(i|b|bi|sub|sup|isub|h|hi):([^{}]*)\}")


def isi_run(p, teks, base_bold=False, base_italic=False, size=None):
    """Tambahkan teks bermarkah ke paragraf p."""
    pos = 0
    for m in TOKEN.finditer(teks):
        if m.start() > pos:
            _run(p, teks[pos:m.start()], base_bold, base_italic, None, size)
        k, v = m.group(1), m.group(2)
        r = _run(p, v,
             base_bold or k in ("b", "bi"),
             base_italic or k in ("i", "bi", "isub", "hi"),
             "subscript" if k in ("sub", "isub") else
             "superscript" if k == "sup" else None, size)
        if k in ("h", "hi"):
            from docx.enum.text import WD_COLOR_INDEX
            r.font.highlight_color = WD_COLOR_INDEX.YELLOW
        pos = m.end()
    if pos < len(teks):
        _run(p, teks[pos:], base_bold, base_italic, None, size)
    return p


def _run(p, t, bold, italic, va, size):
    r = p.add_run(t)
    r.font.name = "Times New Roman"
    r.bold = bold or None
    r.italic = italic or None
    if va == "subscript":
        r.font.subscript = True
    elif va == "superscript":
        r.font.superscript = True
    if size:
        r.font.size = Pt(size)
    return r


def _pf(p, before=0, after=0, first=None, left=None, hanging=None,
        align=WD_ALIGN_PARAGRAPH.JUSTIFY, line=None, keep_next=False):
    f = p.paragraph_format
    f.space_before = Pt(before)
    f.space_after = Pt(after)
    if first is not None:
        f.first_line_indent = Emu(first * 635)  # twip -> EMU
    if left is not None:
        f.left_indent = Emu(left * 635)
    if hanging is not None:
        f.first_line_indent = Emu(-hanging * 635)
    if line is not None:
        f.line_spacing = line
    f.alignment = align
    if keep_next:
        f.keep_with_next = True
    return p


class Penulis:
    """Menambahkan paragraf ke akhir dokumen atau setelah elemen tertentu."""

    def __init__(self, doc, setelah=None):
        self.doc = doc
        self.anchor = setelah  # elemen XML; None = tambahkan di akhir body

    def _baru(self, style=None):
        if self.anchor is None:
            p = self.doc.add_paragraph(style=style)
        else:
            el = OxmlElement("w:p")
            self.anchor.addnext(el)
            self.anchor = el
            p = Paragraph(el, self.doc._body)
            if style:
                p.style = self.doc.styles[style]
        return p

    def _pindah(self, el):
        """Untuk elemen non-paragraf (tabel) yang dibuat di akhir body."""
        if self.anchor is not None:
            self.anchor.addnext(el)
            self.anchor = el

    # ── blok teks ────────────────────────────────────────────────────────
    def paragraf(self, teks):
        p = self._baru("List Paragraph")
        _pf(p, after=0, first=432, left=0)
        return isi_run(p, teks)

    def judul_bab(self, nomor, judul):
        p = self._baru("Heading 1")
        p.paragraph_format.page_break_before = True
        _pf(p, before=12, after=12, first=0, align=WD_ALIGN_PARAGRAPH.CENTER)
        r = _run(p, nomor, True, False, None, None)
        r.add_break()
        _run(p, judul, True, False, None, None)
        for r in p.runs:
            r.font.color.rgb = RGBColor(0, 0, 0)
        return p

    def subbab(self, teks, level=2):
        p = self._baru(f"Heading {level}")
        _pf(p, before=6 if level == 3 else 12, after=4, first=0,
            align=WD_ALIGN_PARAGRAPH.LEFT, keep_next=True)
        isi_run(p, teks, base_bold=True, size=12)
        for r in p.runs:
            r.font.color.rgb = RGBColor(0, 0, 0)
        return p

    def persamaan(self, rumus, nomor):
        p = self._baru()
        tabs = p.paragraph_format.tab_stops
        from docx.enum.text import WD_TAB_ALIGNMENT
        tabs.add_tab_stop(Emu(3968 * 635), WD_TAB_ALIGNMENT.CENTER)
        tabs.add_tab_stop(Emu(7937 * 635), WD_TAB_ALIGNMENT.RIGHT)
        _pf(p, before=6, after=6, first=0, align=WD_ALIGN_PARAGRAPH.CENTER)
        _run(p, "\t", True, False, None, None)
        isi_run(p, rumus, base_bold=True, base_italic=True)
        _run(p, f"\t({nomor})", True, False, None, None)
        return p

    def di_mana(self, daftar):
        p = self._baru()
        _pf(p, before=2, after=2, first=0, left=432)
        isi_run(p, "di mana:")
        for sim, arti in daftar:
            q = self._baru()
            q.paragraph_format.tab_stops.add_tab_stop(Emu(1800 * 635))
            _pf(q, after=1, left=1800, hanging=1368)
            isi_run(q, f"{sim}\t= {arti}")

    def butir(self, nomor, teks):
        p = self._baru()
        p.paragraph_format.tab_stops.add_tab_stop(Emu(720 * 635))
        _pf(p, after=0, left=720, hanging=360)
        return isi_run(p, f"{nomor}\t{teks}")

    def gambar(self, path, lebar_cm, keterangan):
        p = self._baru()
        _pf(p, before=6, after=0, first=0, align=WD_ALIGN_PARAGRAPH.CENTER,
            line=1.0, keep_next=True)
        p.add_run().add_picture(str(path), width=Cm(lebar_cm))
        k = self._baru()
        _pf(k, before=4, after=8, first=0, align=WD_ALIGN_PARAGRAPH.CENTER,
            line=1.0)
        isi_run(k, keterangan, base_bold=True)
        return k

    def keterangan_tabel(self, keterangan):
        k = self._baru()
        _pf(k, before=8, after=4, first=0, align=WD_ALIGN_PARAGRAPH.CENTER,
            line=1.0, keep_next=True)
        return isi_run(k, keterangan, base_bold=True)

    def tabel(self, header, baris, lebar_cm, ukuran=10, rata=None):
        t = self.doc.add_table(rows=1 + len(baris), cols=len(header))
        t.style = self.doc.styles["Table Grid"]
        t.alignment = 1
        for j, h in enumerate(header):
            self._sel(t.cell(0, j), h, True, ukuran, WD_ALIGN_PARAGRAPH.CENTER)
            sh = OxmlElement("w:shd")
            sh.set(qn("w:val"), "clear")
            sh.set(qn("w:fill"), "E7E6E6")
            t.cell(0, j)._tc.get_or_add_tcPr().append(sh)
        for i, row in enumerate(baris, 1):
            tebal = str(row[0]).startswith("!")
            for j, v in enumerate(row):
                v = str(v).lstrip("!") if j == 0 else str(v)
                al = (rata[j] if rata else
                      (WD_ALIGN_PARAGRAPH.LEFT if j == 0 else
                       WD_ALIGN_PARAGRAPH.CENTER))
                self._sel(t.cell(i, j), v, tebal, ukuran, al)
        for i, row in enumerate(baris, 1):
            if str(row[0]) == "":
                atas = i - 1
                while atas > 0 and str(baris[atas - 1][0]) == "":
                    atas -= 1
                m = t.cell(atas, 0).merge(t.cell(i, 0))
                for q in m.paragraphs[1:]:
                    if not q.text.strip():
                        q._p.getparent().remove(q._p)
        for row in t.rows:
            for j, c in enumerate(row.cells):
                c.width = Cm(lebar_cm[j])
        # header baris berulang bila tabel terpotong halaman
        trPr = t.rows[0]._tr.get_or_add_trPr()
        th = OxmlElement("w:tblHeader")
        trPr.append(th)
        self._pindah(t._tbl)
        # spasi setelah tabel
        sp = self._baru()
        _pf(sp, after=4, first=0, line=1.0)
        return t

    @staticmethod
    def _sel(cell, teks, bold, ukuran, align):
        cell.text = ""
        p = cell.paragraphs[0]
        _pf(p, before=1, after=1, first=0, align=align, line=1.0)
        isi_run(p, teks, base_bold=bold, size=ukuran)

    # ── QR code pojok kanan atas ─────────────────────────────────────────
    def qr_pojok(self, paragraf, path, lebar_cm):
        """Sisipkan gambar QR mengambang di pojok kanan atas halaman tempat
        `paragraf` berada (anchor relatif margin, teks membungkus)."""
        run = paragraf.add_run()
        run.add_picture(str(path), width=Cm(lebar_cm))
        inline = run._r.find(qn("w:drawing")).find(qn("wp:inline"))
        cx = inline.find(qn("wp:extent")).get("cx")
        cy = inline.find(qn("wp:extent")).get("cy")
        anchor = OxmlElement("wp:anchor")
        for k, v in dict(distT="0", distB="72000", distL="114300", distR="0",
                         simplePos="0", relativeHeight="251659264",
                         behindDoc="0", locked="1", layoutInCell="1",
                         allowOverlap="0").items():
            anchor.set(k, v)
        sp = OxmlElement("wp:simplePos")
        sp.set("x", "0")
        sp.set("y", "0")
        anchor.append(sp)
        ph = OxmlElement("wp:positionH")
        ph.set("relativeFrom", "margin")
        a = OxmlElement("wp:align")
        a.text = "right"
        ph.append(a)
        anchor.append(ph)
        pv = OxmlElement("wp:positionV")
        pv.set("relativeFrom", "margin")
        a = OxmlElement("wp:align")
        a.text = "top"
        pv.append(a)
        anchor.append(pv)
        ext = OxmlElement("wp:extent")
        ext.set("cx", cx)
        ext.set("cy", cy)
        anchor.append(ext)
        ee = OxmlElement("wp:effectExtent")
        for k in ("l", "t", "r", "b"):
            ee.set(k, "0")
        anchor.append(ee)
        ws = OxmlElement("wp:wrapSquare")
        ws.set("wrapText", "left")
        anchor.append(ws)
        for child in list(inline):
            if child.tag in (qn("wp:docPr"), qn("wp:cNvGraphicFramePr"),
                             qn("a:graphic")):
                anchor.append(copy.deepcopy(child))
        inline.getparent().replace(inline, anchor)
        return run
