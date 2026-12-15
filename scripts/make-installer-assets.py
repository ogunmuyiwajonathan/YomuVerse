"""Generate YomuVerse NSIS installer artwork (sidebar + header BMPs).

Brand source: resources/logo-mark.png (open-book logo, transparent).
Output: build/installer/sidebar.bmp (164x314), build/installer/header.bmp (150x57)
— the exact sizes NSIS MUI expects. Re-run anytime the logo changes:

    python scripts/make-installer-assets.py

Requires Pillow (pip install Pillow). Fonts fall back gracefully.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "installer"
LOGO = ROOT / "resources" / "logo-mark.png"

NAVY_TOP = (7, 11, 24)
NAVY_BOTTOM = (22, 38, 92)
ACCENT_BLUE = (91, 141, 239)
ACCENT_PURPLE = (155, 93, 229)
TEXT_SOFT = (159, 180, 232)

FONT_CANDIDATES_BOLD = [
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
]
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]


def font(candidates, size):
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def vertical_gradient(w, h, top, bottom):
    img = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(h - 1, 1)
        c = tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        draw.line([(0, y), (w, y)], fill=c)
    return img


def accent_line(draw, x0, x1, y):
    steps = max(x1 - x0, 1)
    for x in range(x0, x1):
        t = (x - x0) / steps
        c = tuple(round(ACCENT_BLUE[i] + (ACCENT_PURPLE[i] - ACCENT_BLUE[i]) * t) for i in range(3))
        draw.line([(x, y), (x, y + 2)], fill=c)


def paste_logo(base, logo_px, cx, cy):
    logo = Image.open(LOGO).convert("RGBA")
    logo.thumbnail((logo_px, logo_px), Image.LANCZOS)
    base.paste(logo, (cx - logo.width // 2, cy - logo.height // 2), logo)
    return logo.height


def make_sidebar():
    w, h = 164, 314
    img = vertical_gradient(w, h, NAVY_TOP, NAVY_BOTTOM)
    draw = ImageDraw.Draw(img)
    paste_logo(img, 96, w // 2, 92)
    name_font = font(FONT_CANDIDATES_BOLD, 19)
    text = "YomuVerse"
    bbox = draw.textbbox((0, 0), text, font=name_font)
    tw = bbox[2] - bbox[0]
    draw.text(((w - tw) // 2, 158), text, font=name_font, fill=(255, 255, 255))
    accent_line(draw, (w - tw) // 2, (w + tw) // 2, 188)
    tag_font = font(FONT_CANDIDATES, 10)
    tag = "Your library, your way."
    bbox = draw.textbbox((0, 0), tag, font=tag_font)
    tw = bbox[2] - bbox[0]
    draw.text(((w - tw) // 2, 200), tag, font=tag_font, fill=TEXT_SOFT)
    return img


def make_header():
    w, h = 150, 57
    img = Image.new("RGB", (w, h), (10, 18, 38))
    draw = ImageDraw.Draw(img)
    # subtle diagonal accent sheen
    for x in range(w):
        t = x / max(w - 1, 1)
        c = tuple(round(NAVY_TOP[i] + (NAVY_BOTTOM[i] - NAVY_TOP[i]) * t) for i in range(3))
        draw.line([(x, 0), (x, h)], fill=c)
    paste_logo(img, 38, 26, h // 2)
    name_font = font(FONT_CANDIDATES_BOLD, 14)
    draw.text((50, h // 2 - 9), "YomuVerse", font=name_font, fill=(255, 255, 255))
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sidebar = make_sidebar()
    header = make_header()
    assert sidebar.size == (164, 314), sidebar.size
    assert header.size == (150, 57), header.size
    sidebar.save(OUT / "sidebar.bmp")
    header.save(OUT / "header.bmp")
    print(f"wrote {OUT / 'sidebar.bmp'} {sidebar.size}")
    print(f"wrote {OUT / 'header.bmp'} {header.size}")


if __name__ == "__main__":
    main()
