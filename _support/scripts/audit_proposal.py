# -*- coding: utf-8 -*-
"""Comprehensive audit of PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx before Bab 4."""
import re
import docx

doc = docx.Document(r"docs\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx")
draft = docx.Document(r"docs\Draft.docx")

print(f"Proposal paras={len(doc.paragraphs)}, tables={len(doc.tables)}, shapes={len(doc.inline_shapes)}")
print(f"Draft    paras={len(draft.paragraphs)}, tables={len(draft.tables)}, shapes={len(draft.inline_shapes)}")
diffs = sum(1 for a, b in zip(doc.paragraphs, draft.paragraphs) if a.text != b.text)
print("Paragraph diffs Proposal vs Draft:", diffs)

# 1. Bookmarks & Hyperlinks check
bms = set()
for p in doc.paragraphs:
    for b in p._p.xpath(".//w:bookmarkStart"):
        nm = b.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}name")
        if nm and not nm.startswith("_"):
            bms.add(nm)
anchors = set()
for p in doc.paragraphs:
    for hl in p._p.xpath(".//w:hyperlink"):
        anc = hl.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}anchor")
        if anc:
            anchors.add(anc)
print(f"Bookmarks={len(bms)}, TOC hyperlinks={len(anchors)}, broken hyperlinks={sorted(anchors - bms)}")

# 2. Citations check
body_text = "\n".join(p.text for p in doc.paragraphs[85:284])
for t in doc.tables[2:8]:
    for r in t.rows:
        for c in r.cells:
            body_text += "\n" + c.text

cited = set()
for m in re.finditer(r"\[(\d+)\]", body_text):
    cited.add(int(m.group(1)))

dp_nums = []
dp_dups = []
for i, p in enumerate(doc.paragraphs):
    if 284 <= i < 320:
        m = re.match(r"^\[(\d+)\]", p.text.strip())
        if m:
            n = int(m.group(1))
            if n in dp_nums:
                dp_dups.append(n)
            dp_nums.append(n)

print("Cited in body+tables:", sorted(cited))
print("Daftar Pustaka count:", len(dp_nums), "min..max:", (min(dp_nums), max(dp_nums)), "dups:", dp_dups)
print("In DP but NOT cited in body:", sorted(set(dp_nums) - cited))
print("Cited in body but NOT in DP:", sorted(cited - set(dp_nums)))

# 3. Check sequential Equations, Figures, Tables, Appendices
eqs = []
for i in range(85, 284):
    t = doc.paragraphs[i].text
    for m in re.finditer(r"\((2\.\d+[a-z]?)\)", t):
        eqs.append((i, m.group(1)))
print("Equation markers:", eqs)

print("\n--- TABLE CAPTIONS & REFERENCES ---")
for i in range(85, 284):
    t = doc.paragraphs[i].text.strip()
    if "Tabel " in t:
        print(f"  P{i}: {t[:120]}")

print("\n--- FIGURE CAPTIONS & REFERENCES ---")
for i in range(85, len(doc.paragraphs)):
    t = doc.paragraphs[i].text.strip()
    if re.search(r"\b[Gg]ambar\b", t):
        print(f"  P{i}: {t[:130]}")

print("\n--- LAMPIRAN CHECK ---")
for i in range(85, len(doc.paragraphs)):
    t = doc.paragraphs[i].text.strip()
    if "Lampiran" in t:
        print(f"  P{i}: {t[:130]}")

print("\n--- KEYWORD / LEFTOVER CHECK ---")
for kw in ["Atlas", "Seneye", "Bluelab", "Draft Skripsi", "skripsi", "fuzzy", "pompa", "Rafly", "18 video", "lima foto", "24 jam", "10 menit", "1 jam", "2 m", "2,0 m", "gambar 3", "Tabel 1.1", "Subbab 1."]:
    hits = []
    for i, p in enumerate(doc.paragraphs):
        if i >= 85 and kw.lower() in p.text.lower():
            hits.append(i)
    if hits:
        print(f"  '{kw}' -> {hits}")

print("\n--- LIST ALL BODY PARAGRAPHS 85..284 HEADINGS & SHORT CHECKS ---")
for i in range(85, 285):
    p = doc.paragraphs[i]
    t = p.text.strip()
    if not t:
        continue
    # Check font / italics / punctuation on edited or long paragraphs
    fonts = set(r.font.name for r in p.runs if r.font.name)
    sizes = set(r.font.size.pt for r in p.runs if r.font.size)
    if re.match(r"^(BAB |[0-9]+\.[0-9]+|Tabel |Gambar )", t):
        print(f"  [HEAD/CAP] P{i}: {t[:90]} | align={p.alignment} | fonts={fonts} | sizes={sizes}")
    else:
        # check if missing terminal punctuation (ignore formulas/eqs)
        if not re.search(r"[.?:)\d]$", t) and len(t) > 30:
            print(f"  [PUNCT!] P{i}: ends with {repr(t[-20:])}")
        if fonts and fonts != {"Times New Roman"}:
            print(f"  [FONT!] P{i}: {fonts} -> {t[:50]}")
        if sizes and not sizes.issubset({12.0, 11.0, 10.0}):
            print(f"  [SIZE!] P{i}: {sizes} -> {t[:50]}")
