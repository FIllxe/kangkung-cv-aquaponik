"""
Menyesuaikan proposal dengan jadwal akuisisi lapangan (keputusan 9 Des 2026):
sesi pagi 07.00–09.00, siang 12.00, sore 15.00–18.00 WIB, interval 60 menit di
dalam sesi -> 8 siklus/hari; kamera siaga di luar sesi (menekan panas perangkat).
Kriteria burn-in: 24 jam kontinu, >= 7 dari 8 siklus terjadwal, layanan aktif 100%.

Penggantian dilakukan di tingkat run (format miring/tebal dipertahankan) dan
tidak menyentuh paragraf heading/bookmark.

    python _support/scripts/ubah_jadwal_akuisisi.py
"""
import sys
from pathlib import Path

from docx import Document

DOC = Path(__file__).resolve().parents[2] / "docs" / \
    "PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx"

GANTI = [
    ("direkam otomatis tiap 60 menit selama satu siklus budidaya penuh",
     "direkam otomatis secara terjadwal delapan kali per hari selama satu siklus "
     "budidaya penuh"),
    ("pemantauan berkala tiap 60 menit beserta",
     "pemantauan berkala terjadwal delapan kali per hari pada sesi pagi, siang, "
     "dan sore beserta"),
    ("terotomasi secara kontinyu (tiap 60 menit)",
     "terotomasi secara terjadwal (delapan siklus per hari)"),
    ("pagi (08.00–09.00 WIB), siang (11.00–13.00 WIB), dan sore (15.00–17.00 WIB).",
     "pagi (07.00–09.00 WIB, tiap 60 menit), siang (satu kali pukul 12.00 WIB), dan "
     "sore (15.00–18.00 WIB, tiap 60 menit), sehingga diperoleh delapan siklus "
     "akuisisi per hari. Di luar rentang tersebut kamera berada pada mode siaga untuk "
     "menekan panas perangkat di lokasi terbuka."),
    ("direkam otomatis tiap 60 menit oleh perangkat di lapangan",
     "direkam otomatis delapan kali per hari oleh perangkat di lapangan"),
    ("pagi pukul 08.00–09.00 WIB, siang pukul 11.00–13.00 WIB, dan sore pukul "
     "15.00–17.00 WIB.",
     "pagi pukul 07.00–09.00 WIB, siang pukul 12.00 WIB, dan sore pukul "
     "15.00–18.00 WIB dengan interval 60 menit di dalam setiap rentang, sehingga "
     "diperoleh delapan siklus akuisisi per hari."),
    ("direkam otomatis tiap 60 menit selama pengamatan longitudinal",
     "direkam otomatis delapan kali per hari selama pengamatan longitudinal"),
    ("setiap siklus 60 menit menghasilkan", "setiap siklus akuisisi terjadwal menghasilkan"),
    ("2–3 KB tiap 60 menit", "2–3 KB tiap siklus akuisisi"),
    ("direkam otomatis tiap 60 menit selama 25 hari tanam",
     "direkam otomatis delapan kali per hari selama 25 hari tanam"),
    ("rasio keberhasilan siklus burn-in 24 jam (24 siklus transmisi payload pada "
     "interval 60 menit)",
     "rasio keberhasilan siklus pada uji burn-in 24 jam (delapan siklus transmisi "
     "payload terjadwal dengan layanan pemantauan aktif sepanjang 24 jam)"),
    # tabel
    ("Komputasi pipeline tiap 60 menit", "Komputasi pipeline 8 siklus/hari"),
    ("citra webcam per jam selama 25 HST",
     "citra webcam terjadwal pagi/siang/sore selama 25 HST"),
    ("Pengujian kontinu 24 jam (24 siklus, interval 60 menit)",
     "Pengujian kontinu 24 jam (8 siklus terjadwal pagi/siang/sore)"),
    (">= 23 dari 24 siklus sukses, suhu SoC Pi < 70 °C",
     ">= 7 dari 8 siklus sukses, layanan aktif 100%, suhu SoC Pi < 70 °C"),
]


def ganti_paragraf(p, lama, baru):
    """Ganti `lama` di paragraf walau terpecah beberapa run; teks baru
    mengikuti format run tempat `lama` dimulai."""
    teks = "".join(r.text for r in p.runs)
    i = teks.find(lama)
    if i < 0:
        return False
    j = i + len(lama)
    pos = 0
    pertama = True
    for r in p.runs:
        a, b = pos, pos + len(r.text)
        pos = b
        if b <= i or a >= j:
            continue
        s, e = max(i, a) - a, min(j, b) - a
        if pertama:
            r.text = r.text[:s] + baru + r.text[e:]
            pertama = False
        else:
            r.text = r.text[:s] + r.text[e:]
    return True


def semua_paragraf(d):
    for p in d.paragraphs:
        yield p
    for t in d.tables:
        for row in t.rows:
            for c in row.cells:
                yield from c.paragraphs


def main():
    d = Document(DOC)
    hasil = {}
    for p in semua_paragraf(d):
        if p.style.name.startswith("Heading"):
            continue
        for lama, baru in GANTI:
            while ganti_paragraf(p, lama, baru):
                hasil[lama] = hasil.get(lama, 0) + 1
    gagal = [l for l, _ in GANTI if l not in hasil]
    for l, n in hasil.items():
        print(f"[OK x{n}] {l[:70]}")
    for l in gagal:
        print(f"[TIDAK DITEMUKAN] {l[:70]}")
    d.save(DOC)
    sys.exit(1 if gagal else 0)


if __name__ == "__main__":
    main()
