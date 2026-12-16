#!/usr/bin/env python3
"""Resize and palette-optimize Set 19 PNG icons in public/icons/set19/ while preserving .png paths and Retina clarity."""

from __future__ import annotations

import argparse
import io
from pathlib import Path
from PIL import Image

FOLDER_SPECS: dict[str, tuple[int, bool]] = {
    # (max_dim, quantize_to_256)
    "champions": (128, True),  # Displayed up to 68-84px (Retina 2x crisp)
    "items": (96, True),       # Displayed up to 52px (Retina ~2x)
    "augments": (96, True),    # Displayed up to 44px (>2x Retina; originally 256x256)
    "traits": (32, False),     # Already 32x32 tiny alpha silhouettes (~204KB total)
}


def optimize_png_bytes(src_path: Path, max_dim: int, quantize: bool) -> bytes:
    with Image.open(src_path) as im:
        rgba = im.convert("RGBA")
        if max(rgba.size) > max_dim:
            rgba.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        if quantize:
            # FASTOCTREE handles RGBA transparency accurately without halo artifacts.
            out_img = rgba.quantize(
                colors=256,
                method=Image.Quantize.FASTOCTREE,
                dither=Image.Dither.FLOYDSTEINBERG,
            )
        else:
            out_img = rgba

        buf = io.BytesIO()
        out_img.save(buf, format="PNG", optimize=True, compress_level=9)
        return buf.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path("."))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    icons_root = args.repo / "public" / "icons" / "set19"
    total_before = 0
    total_after = 0
    changed = 0

    for folder, (max_dim, quantize) in FOLDER_SPECS.items():
        dir_path = icons_root / folder
        if not dir_path.is_dir():
            continue
        f_before = 0
        f_after = 0
        f_changed = 0
        for png in sorted(dir_path.glob("*.png")):
            raw = png.read_bytes()
            f_before += len(raw)
            if not quantize and max_dim <= 32:
                f_after += len(raw)
                continue
            optimized = optimize_png_bytes(png, max_dim=max_dim, quantize=quantize)
            if len(optimized) < len(raw):
                f_after += len(optimized)
                f_changed += 1
                if not args.dry_run:
                    png.write_bytes(optimized)
            else:
                f_after += len(raw)

        total_before += f_before
        total_after += f_after
        changed += f_changed
        pct = (1.0 - f_after / f_before) * 100.0 if f_before else 0.0
        print(
            f"{folder:10s}: {f_before / 1024:7.1f} KB -> {f_after / 1024:7.1f} KB "
            f"(-{pct:4.1f}%, {f_changed} files)"
        )

    total_pct = (1.0 - total_after / total_before) * 100.0 if total_before else 0.0
    mode = "[DRY-RUN] " if args.dry_run else ""
    print(
        f"{mode}TOTAL     : {total_before / (1024 * 1024):.2f} MB -> {total_after / (1024 * 1024):.2f} MB "
        f"(-{total_pct:.1f}%, {changed} files updated)"
    )


if __name__ == "__main__":
    main()
