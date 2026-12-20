"""Generate the YomuVerse installer brand bitmaps.

Outputs (24-bit Windows BMP at the exact sizes NSIS Modern UI expects):

    build/installer/sidebar.bmp   164 x 314   Welcome / Finish page sidebar
    build/installer/header.bmp    150 x 57    inner-page header image

Brand source: resources/logo-mark.png (the open-book mark, transparent PNG).
Run directly or through `npm run build:exe`:

    python scripts/make-installer-assets.py

Requires Pillow (pip install Pillow).
"""

from __future__ import annotations

import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
except ImportError:  # pragma: no cover - developer tooling only
    sys.exit("Pillow is required to generate installer artwork: pip install Pillow")

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "build" / "installer"
LOGO_PATH = ROOT / "resources" / "logo-mark.png"

# Render at 2x and downsample for clean edges on small text and the logo.
SCALE = 2

SIDEBAR_SIZE = (164, 314)
HEADER_SIZE = (150, 57)

# Palette mirrored from the app's @theme tokens (src/renderer/src/index.css).
BG_TOP = (5, 11, 31)
BG_BOTTOM = (15, 27, 74)
ACCENT_BLUE = (46, 168, 255)
ACCENT_PURPLE = (124, 92, 255)
TEXT = (255, 255, 255)
MUTED = (159, 176, 216)

FONT_BOLD = [
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
]
FONT_REGULAR = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def vertical_gradient(size: tuple[int, int], top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    width, height = size
    image = Image.new("RGB", size)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        t = y / max(1, height - 1)
        color = tuple(round(a + (b - a) * t) for a, b in zip(top, bottom))
        draw.line([(0, y), (width, y)], fill=color)
    return image


def add_glow(canvas: Image.Image, center: tuple[int, int], radius: int, color: tuple[int, int, int], alpha: int) -> None:
    cx, cy = center
    glow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse(
        [(cx - radius, cy - radius), (cx + radius, cy + radius)],
        fill=(*color, alpha),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius // 3))
    canvas.alpha_composite(glow)


def logo_rgba(height_px: int) -> Image.Image:
    logo = Image.open(LOGO_PATH).convert("RGBA")
    box = logo.getbbox()
    if box:
        logo = logo.crop(box)
    width, height = logo.size
    new_height = height_px
    new_width = max(1, round(width * new_height / height))
    return logo.resize((new_width, new_height), Image.LANCZOS)


def text_width(font: ImageFont.FreeTypeFont, text: str) -> int:
    return round(font.getlength(text))


def fit_font(candidates: list[str], size: int, text: str, max_width: int) -> ImageFont.FreeTypeFont:
    current = load_font(candidates, size)
    while size > 8 and text_width(current, text) > max_width:
        size -= 1
        current = load_font(candidates, size)
    return current


def draw_centered(draw: ImageDraw.ImageDraw, y: int, text: str, font: ImageFont.FreeTypeFont, fill: tuple[int, int, int, int], width: int) -> None:
    x = (width - text_width(font, text)) / 2
    draw.text((round(x), y), text, font=font, fill=fill)


def make_sidebar() -> Image.Image:
    width, height = (SIDEBAR_SIZE[0] * SCALE, SIDEBAR_SIZE[1] * SCALE)
    base = vertical_gradient((width, height), BG_TOP, BG_BOTTOM).convert("RGBA")
    add_glow(base, (width // 2, round(height * 0.33)), round(width * 0.58), ACCENT_BLUE, 60)
    add_glow(base, (round(width * 0.92), round(height * 0.96)), round(width * 0.52), ACCENT_PURPLE, 52)
    draw = ImageDraw.Draw(base)

    logo = logo_rgba(round(96 * SCALE))
    base.alpha_composite(logo, ((width - logo.width) // 2, round(height * 0.22)))

    wordmark_font = fit_font(FONT_BOLD, 23 * SCALE, "YomuVerse", width - 24 * SCALE)
    wordmark_y = round(height * 0.22) + logo.height + round(26 * SCALE)
    draw_centered(draw, wordmark_y, "YomuVerse", wordmark_font, (*TEXT, 255), width)

    bar_w, bar_h = 30 * SCALE, 3 * SCALE
    bar_x = (width - bar_w) // 2
    bar_y = wordmark_y + round(34 * SCALE)
    bar = Image.new("RGBA", (bar_w, bar_h), (0, 0, 0, 0))
    bar_draw = ImageDraw.Draw(bar)
    for x in range(bar_w):
        t = x / max(1, bar_w - 1)
        color = tuple(round(a + (b - a) * t) for a, b in zip(ACCENT_BLUE, ACCENT_PURPLE))
        bar_draw.line([(x, 0), (x, bar_h)], fill=(*color, 255))
    base.alpha_composite(bar, (bar_x, bar_y))

    tagline_font = load_font(FONT_REGULAR, 11 * SCALE)
    line_one, line_two = "Your library,", "your way."
    for line, y in ((line_one, bar_y + round(16 * SCALE)), (line_two, bar_y + round(32 * SCALE))):
        if text_width(tagline_font, line) > width - 20 * SCALE:
            tagline_font = fit_font(FONT_REGULAR, 11 * SCALE, line, width - 20 * SCALE)
        draw_centered(draw, y, line, tagline_font, (*MUTED, 235), width)

    small_font = load_font(FONT_REGULAR, 8 * SCALE)
    draw_centered(draw, height - round(22 * SCALE), "MANGA READER FOR WINDOWS", small_font, (*MUTED, 170), width)

    return base.resize(SIDEBAR_SIZE, Image.LANCZOS)


def make_header() -> Image.Image:
    width, height = (HEADER_SIZE[0] * SCALE, HEADER_SIZE[1] * SCALE)
    base = vertical_gradient((width, height), (8, 14, 38), (22, 34, 84)).convert("RGBA")
    add_glow(base, (round(width * 0.18), round(height * 0.5)), round(height * 0.72), ACCENT_BLUE, 48)
    draw = ImageDraw.Draw(base)

    word = "YomuVerse"
    logo = logo_rgba(round(26 * SCALE))
    gap = round(5 * SCALE)
    font_size = 14 * SCALE
    available = width - 16 * SCALE
    while True:
        font = load_font(FONT_BOLD, font_size)
        total = logo.width + gap + text_width(font, word)
        if total <= available or font_size <= 10 * SCALE:
            break
        if logo.width > 20 * SCALE:
            logo = logo_rgba(logo.height - SCALE)
        font_size -= 1

    start_x = (width - total) // 2
    logo_y = (height - logo.height) // 2
    base.alpha_composite(logo, (start_x, logo_y))

    bbox = draw.textbbox((0, 0), word, font=font)
    text_h = bbox[3] - bbox[1]
    text_y = (height - text_h) // 2 - bbox[1]
    draw.text((start_x + logo.width + gap, text_y), word, font=font, fill=(*TEXT, 255))

    return base.resize(HEADER_SIZE, Image.LANCZOS)


def save_bmp(image: Image.Image, path: Path, expected: tuple[int, int]) -> None:
    if image.size != expected:
        raise RuntimeError(f"{path.name}: rendered {image.size}, expected {expected}")
    path.parent.mkdir(parents=True, exist_ok=True)
    image.convert("RGB").save(path, format="BMP")
    print(f"wrote {path.relative_to(ROOT)} ({path.stat().st_size} bytes, {image.size[0]}x{image.size[1]})")


def main() -> None:
    if not LOGO_PATH.exists():
        sys.exit(f"brand mark not found: {LOGO_PATH}")
    save_bmp(make_sidebar(), OUT_DIR / "sidebar.bmp", SIDEBAR_SIZE)
    save_bmp(make_header(), OUT_DIR / "header.bmp", HEADER_SIZE)


if __name__ == "__main__":
    main()
