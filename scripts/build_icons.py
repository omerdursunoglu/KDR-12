"""Generate crisp PWA icons (192x192, 512x512, maskable) for KDR-12 using Pillow."""

import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public")
os.makedirs(OUT_DIR, exist_ok=True)


def draw_icon(size: int, filename: str):
    img = Image.new("RGBA", (size, size), (10, 13, 16, 255))
    d = ImageDraw.Draw(img)
    cx, cy = size // 2, size // 2
    s = size / 512.0

    # Subtle outer frame
    pad = int(28 * s)
    r = int(84 * s)
    d.rounded_rectangle([pad, pad, size - pad, size - pad], radius=r, fill=(18, 22, 27, 255), outline=(40, 50, 62, 255), width=max(2, int(6 * s)))

    # Concentric tactical reticle rings
    ring_outer = int(162 * s)
    ring_mid = int(102 * s)
    ring_inner = int(34 * s)
    w_outer = max(2, int(14 * s))
    w_mid = max(2, int(8 * s))

    d.ellipse([cx - ring_outer, cy - ring_outer, cx + ring_outer, cy + ring_outer], outline=(241, 245, 249, 235), width=w_outer)
    d.ellipse([cx - ring_mid, cy - ring_mid, cx + ring_mid, cy + ring_mid], outline=(150, 162, 175, 190), width=w_mid)

    # Crosshair ticks (cardinal)
    tick_w = max(2, int(14 * s))
    gap = int(52 * s)
    ext = int(196 * s)
    d.line([cx - ext, cy, cx - gap, cy], fill=(217, 155, 38, 255), width=tick_w)
    d.line([cx + gap, cy, cx + ext, cy], fill=(217, 155, 38, 255), width=tick_w)
    d.line([cx, cy - ext, cx, cy - gap], fill=(217, 155, 38, 255), width=tick_w)
    d.line([cx, cy + gap, cx, cy + ext], fill=(217, 155, 38, 255), width=tick_w)

    # Center amber dot
    d.ellipse([cx - ring_inner, cy - ring_inner, cx + ring_inner, cy + ring_inner], fill=(217, 155, 38, 255))

    path = os.path.join(OUT_DIR, filename)
    img.save(path, "PNG")
    print(f"ICON: {path}")


if __name__ == "__main__":
    draw_icon(192, "icon-192.png")
    draw_icon(512, "icon-512.png")
