#!/usr/bin/env python3
"""
Generate Alking Screen brand assets from assets/logo-source.png:
  - android/app/src/main/res/mipmap-*/ic_launcher.png        (legacy square)
  - android/app/src/main/res/mipmap-*/ic_launcher_round.png  (legacy round)
  - android/app/src/main/res/mipmap-*/ic_launcher_foreground.png (adaptive, safe zone)
  - android/app/src/main/res/drawable*/splash.png            (brand splash)
  - public/ favicons + PWA icons
  - assets/icon-master-1024.png                              (master artwork)

Run from the repository root:  python scripts/generate-icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "logo-source.png"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
PUBLIC = ROOT / "public"

# Emblem area in the 1254x1254 source logo (screen + film + play + scissors, no wordmark).
EMBLEM_BOX = (20, 0, 1235, 781)
EMBLEM_BRIGHT_X = (112, 1158)   # bright emblem bounds inside the source
EMBLEM_BRIGHT_Y = (74, 762)
BG_COLOR = (2, 5, 15)           # #02050F, launcher background colour

# mipmap folder -> (legacy px, foreground px)
MIPMAPS = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}

SPLASHES = {
    "drawable/splash.png": (480, 320),
    "drawable-port-mdpi/splash.png": (320, 480),
    "drawable-port-hdpi/splash.png": (480, 800),
    "drawable-port-xhdpi/splash.png": (720, 1280),
    "drawable-port-xxhdpi/splash.png": (960, 1600),
    "drawable-port-xxxhdpi/splash.png": (1280, 1920),
    "drawable-land-mdpi/splash.png": (480, 320),
    "drawable-land-hdpi/splash.png": (800, 480),
    "drawable-land-xhdpi/splash.png": (1280, 720),
    "drawable-land-xxhdpi/splash.png": (1600, 960),
    "drawable-land-xxxhdpi/splash.png": (1920, 1280),
}


def feather_mask(w, h, f):
    xs = np.minimum(np.arange(w), np.arange(w)[::-1]).astype(np.float32)
    ys = np.minimum(np.arange(h), np.arange(h)[::-1]).astype(np.float32)
    ax = np.clip(xs / max(1.0, f), 0, 1)
    ay = np.clip(ys / max(1.0, f), 0, 1)
    a = ay[:, None] * ax[None, :]
    return Image.fromarray(np.round(a * 255).astype(np.uint8), "L")


def blur_image(img, radius, darken=1.0):
    out = img.filter(ImageFilter.GaussianBlur(max(1.0, radius)))
    if darken != 1.0:
        arr = np.asarray(out).astype(np.float32) * darken
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    return out


def paste_with_padded_bg(canvas_w, canvas_h, art, left, top, blur_frac=0.045, feather_frac=0.022):
    """Place `art` at (left, top) on a canvas whose background continues the art's own edges."""
    a = np.asarray(art.convert("RGB")).astype(np.float32)
    h, w, _ = a.shape
    ys = np.clip(np.arange(canvas_h) - top, 0, h - 1)
    xs = np.clip(np.arange(canvas_w) - left, 0, w - 1)
    extended = a[ys][:, xs]
    bg = Image.fromarray(np.clip(extended, 0, 255).astype(np.uint8), "RGB")
    canvas = blur_image(bg, max(2.0, blur_frac * max(canvas_w, canvas_h)))
    mask = feather_mask(w, h, max(2.0, feather_frac * max(canvas_w, canvas_h)))
    canvas.paste(art, (left, top), mask)
    return canvas


def emblem_crop():
    src = Image.open(SRC).convert("RGB")
    crop = src.crop(EMBLEM_BOX)
    bw = (EMBLEM_BRIGHT_X[1] - EMBLEM_BRIGHT_X[0]) / crop.width
    cy = ((EMBLEM_BRIGHT_Y[0] + EMBLEM_BRIGHT_Y[1]) / 2 - EMBLEM_BOX[1]) / crop.height
    return crop, bw, cy


def place_emblem(canvas_size, emblem_width_ratio):
    """Render the emblem at `emblem_width_ratio` (bright width / canvas) on a blended background."""
    crop, bw, cy = emblem_crop()
    disp_w = int(round(emblem_width_ratio * canvas_size / bw))
    disp_h = int(round(crop.height * disp_w / crop.width))
    art = crop.resize((disp_w, disp_h), Image.LANCZOS)
    left = (canvas_size - disp_w) // 2
    top = int(round(canvas_size * 0.5 - cy * disp_h))
    return paste_with_padded_bg(canvas_size, canvas_size, art, left, top)


def round_mask(size):
    big = size * 4
    m = Image.new("L", (big, big), 0)
    ImageDraw.Draw(m).ellipse((0, 0, big - 1, big - 1), fill=255)
    return m.resize((size, size), Image.LANCZOS)


def compose_splash(w, h):
    logo = Image.open(SRC).convert("RGB")
    side = int(round(min(w, h) * 0.9))
    art = logo.resize((side, side), Image.LANCZOS)
    left = (w - side) // 2
    top = int(round(h * 0.46 - side / 2))
    return paste_with_padded_bg(w, h, art, left, top, blur_frac=0.05, feather_frac=0.03)


def main():
    PUBLIC.mkdir(exist_ok=True)

    master = place_emblem(1024, 0.86)
    master.save(ROOT / "assets" / "icon-master-1024.png")

    for density, (legacy, fg_size) in MIPMAPS.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        sq = master.resize((legacy, legacy), Image.LANCZOS)
        sq.convert("RGB").save(folder / "ic_launcher.png", optimize=True)

        rnd = sq.convert("RGBA")
        rnd.putalpha(round_mask(legacy))
        rnd.save(folder / "ic_launcher_round.png", optimize=True)

        # Adaptive foreground layer (108dp canvas): emblem kept inside the 66dp safe circle.
        fg = place_emblem(fg_size, 0.52)
        fg.convert("RGB").save(folder / "ic_launcher_foreground.png", optimize=True)

    for rel, (w, h) in SPLASHES.items():
        p = RES / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        compose_splash(w, h).save(p, optimize=True)

    # Web icons / favicons
    master.resize((512, 512), Image.LANCZOS).save(PUBLIC / "icon-512.png", optimize=True)
    master.resize((192, 192), Image.LANCZOS).save(PUBLIC / "icon-192.png", optimize=True)
    master.resize((180, 180), Image.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    master.resize((64, 64), Image.LANCZOS).save(PUBLIC / "favicon.png", optimize=True)
    master.resize((32, 32), Image.LANCZOS).save(PUBLIC / "favicon-32.png", optimize=True)
    master.resize((48, 48), Image.LANCZOS).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

    print("Generated launcher icons, adaptive foregrounds, splash screens, and favicons.")


if __name__ == "__main__":
    main()
