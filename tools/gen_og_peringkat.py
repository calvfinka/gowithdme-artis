"""Kartu pratinjau 1200x630 (JPG) untuk halaman peringkat artis: og:image / twitter:image.

Kenapa perlu: tautan yang dibagikan ke WhatsApp/Instagram/X tampil sebagai kartu; gambar logo yang sama untuk semua halaman
kurang menarik. Kartu ini memuat tiga artis teratas beserta angkanya.

Nama file memuat hash isi kartu (og/peringkat-<bahasa>-<hash>.jpg): bila peringkat berubah, URL berubah, sehingga platform yang
menyimpan pratinjau lama (cache) memuat gambar baru. Berkas lama dibersihkan otomatis.

Dipanggil dari build.py: build(root, lang, title, rows, foot) -> "peringkat-id-ab12cd34.jpg" atau None.
Butuh Pillow (pip install pillow). Tanpa Pillow, build tetap jalan dan halaman memakai gambar bawaan situs.
"""
import os, glob, hashlib

W, H = 1200, 630
BG1, BG2 = (14, 90, 70), (6, 48, 37)
ACCENT, WHITE, SOFT, PANEL = (228, 80, 26), (255, 255, 255), (196, 226, 214), (255, 255, 255, 30)
FONT_DIRS = ["tools/fonts", "assets/fonts", "/usr/share/fonts/opentype/inter", "/usr/share/fonts/truetype/dejavu"]
FONT_REG = ["PlusJakartaSans-Medium.ttf", "Inter-Medium.otf", "DejaVuSans.ttf"]
FONT_BOLD = ["PlusJakartaSans-ExtraBold.ttf", "Inter-Bold.otf", "DejaVuSans-Bold.ttf"]


def _font(ImageFont, root, names, size):
    for d in FONT_DIRS:
        base = d if os.path.isabs(d) else os.path.join(root, d)
        for n in names:
            p = os.path.join(base, n)
            if os.path.exists(p):
                return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def _fit(draw, ImageFont, root, names, text, size, maxw, minsize=26):
    """Kecilkan huruf sampai muat; bila masih lebar, potong dengan '…'."""
    while size >= minsize:
        f = _font(ImageFont, root, names, size)
        if draw.textlength(text, font=f) <= maxw:
            return f, text
        size -= 2
    f = _font(ImageFont, root, names, minsize)
    while len(text) > 1 and draw.textlength(text + "\u2026", font=f) > maxw:
        text = text[:-1]
    return f, text.rstrip() + "\u2026"


def _key(lang, title, rows, foot):
    return hashlib.sha1("|".join([lang, title, foot] + ["~".join(r) for r in rows]).encode("utf-8")).hexdigest()[:8]


def build(root, lang, title, rows, foot):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return None
    rows = list(rows)[:3]
    if not rows:
        return None
    name = f"peringkat-{lang}-{_key(lang, title, rows, foot)}.jpg"
    out_dir = os.path.join(root, "og")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, name)
    for old in glob.glob(os.path.join(out_dir, f"peringkat-{lang}-*.jpg")):
        if os.path.basename(old) != name:
            os.remove(old)
    if os.path.exists(path):
        return name

    # latar: gradasi vertikal hijau merek
    im = Image.new("RGB", (W, H), BG1)
    px = ImageDraw.Draw(im)
    for y in range(H):
        t = y / (H - 1)
        px.line([(0, y), (W, y)], fill=tuple(round(BG1[i] + (BG2[i] - BG1[i]) * t) for i in range(3)))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    m = 72

    # tiga baris peringkat (panel transparan)
    y0, rh, gap = 244, 88, 12
    for i in range(len(rows)):
        y = y0 + i * (rh + gap)
        od.rounded_rectangle([m, y, W - m, y + rh], radius=22, fill=PANEL)
    im = Image.alpha_composite(im.convert("RGBA"), ov)
    d = ImageDraw.Draw(im)

    # kepala: tanda merek + judul
    d.rounded_rectangle([m, 62, m + 44, 106], radius=11, fill=ACCENT)
    d.text((m + 22, 84), "G", font=_font(ImageFont, root, FONT_BOLD, 30), fill=WHITE, anchor="mm")
    d.text((m + 60, 84), "GoWithDME", font=_font(ImageFont, root, FONT_BOLD, 30), fill=WHITE, anchor="lm")
    tf, tt = _fit(d, ImageFont, root, FONT_BOLD, title, 68, W - 2 * m)
    d.text((m, 172), tt, font=tf, fill=WHITE, anchor="lm")

    for i, (nm, stat) in enumerate(rows):
        y = y0 + i * (rh + gap)
        cy = y + rh // 2
        d.ellipse([m + 22, cy - 26, m + 74, cy + 26], fill=ACCENT)
        d.text((m + 48, cy), str(i + 1), font=_font(ImageFont, root, FONT_BOLD, 30), fill=WHITE, anchor="mm")
        sf = _font(ImageFont, root, FONT_REG, 30)
        sw = d.textlength(stat, font=sf)
        d.text((W - m - 28, cy), stat, font=sf, fill=SOFT, anchor="rm")
        nf, nt = _fit(d, ImageFont, root, FONT_BOLD, nm, 48, W - 2 * m - 130 - sw - 60)
        d.text((m + 104, cy), nt, font=nf, fill=WHITE, anchor="lm")

    ff = _font(ImageFont, root, FONT_REG, 26)
    d.text((m, H - 46), foot, font=ff, fill=SOFT, anchor="lm")
    d.text((W - m, H - 46), "artis.gowithdme.com", font=_font(ImageFont, root, FONT_BOLD, 26), fill=WHITE, anchor="rm")
    im.convert("RGB").save(path, "JPEG", quality=88, optimize=True)
    return name
