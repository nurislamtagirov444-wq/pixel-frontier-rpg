"""Pytest suite validating Pixel Frontier RPG procedural pixel-art generators."""
from pathlib import Path
import subprocess
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = ROOT / "public" / "assets"


def test_generators_run_cleanly():
    for script in ("scripts/generate_tileset.py", "scripts/generate_sprites.py"):
        proc = subprocess.run(
            [sys.executable, str(ROOT / script)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"{script} failed: {proc.stderr}"


def test_tileset_sheet_integrity():
    img = Image.open(ASSETS_DIR / "tileset.png")
    assert img.mode == "RGBA"
    assert img.size == (320, 16)
    for idx in range(20):
        tile = img.crop((idx * 16, 0, (idx + 1) * 16, 16))
        colors = tile.getcolors(maxcolors=512)
        assert colors is not None
        visible = sum(count for count, px in colors if px[3] > 0)
        assert visible >= 40, f"Tile {idx} has too few visible pixels ({visible})"
    # Crops (frames 12, 13, 14) must have transparent background pixels
    for crop_idx in (12, 13, 14):
        crop = img.crop((crop_idx * 16, 0, (crop_idx + 1) * 16, 16))
        transparent = sum(1 for px in crop.getdata() if px[3] == 0)
        assert transparent > 20, f"Crop frame {crop_idx} must have transparency"


def test_characters_sheet_integrity():
    img = Image.open(ASSETS_DIR / "characters.png")
    assert img.mode == "RGBA"
    assert img.size == (96, 16)
    for idx in range(6):
        frame = img.crop((idx * 16, 0, (idx + 1) * 16, 16))
        visible = sum(1 for px in frame.getdata() if px[3] > 0)
        transparent = sum(1 for px in frame.getdata() if px[3] == 0)
        assert visible >= 80, f"Character frame {idx} looks empty"
        assert transparent >= 30, f"Character frame {idx} missing transparent bg"


def test_items_sheet_integrity():
    img = Image.open(ASSETS_DIR / "items.png")
    assert img.mode == "RGBA"
    assert img.size == (176, 16)
    for idx in range(11):
        frame = img.crop((idx * 16, 0, (idx + 1) * 16, 16))
        visible = sum(1 for px in frame.getdata() if px[3] > 0)
        transparent = sum(1 for px in frame.getdata() if px[3] == 0)
        assert visible >= 50, f"Item frame {idx} looks empty"
        assert transparent >= 20, f"Item frame {idx} missing transparent bg"
