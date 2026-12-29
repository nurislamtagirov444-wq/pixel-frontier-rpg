#!/usr/bin/env python3
"""
Procedural 16x16 pixel-art spritesheet generator (CC0 / zero-login).
Generates tileset.png, characters.png, and items.png into public/assets/.
Worker 1 can expand or replace any sprites here.
"""
import json
import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public", "assets")
os.makedirs(OUT_DIR, exist_ok=True)
TILE = 16


def put_px(img, ox, oy, x, y, color):
    if 0 <= x < TILE and 0 <= y < TILE:
        img.putpixel((ox + x, oy + y), color)


def generate_tileset():
    # 12 tiles in a row (192 x 16)
    names = [
        "grass", "grass_flower", "path", "water",
        "soil_tilled", "soil_watered", "stone_floor", "wall_wood",
        "roof_red", "tree", "ore_copper", "mining_rig"
    ]
    img = Image.new("RGBA", (TILE * len(names), TILE), (0, 0, 0, 0))

    for idx, name in enumerate(names):
        ox = idx * TILE
        d = ImageDraw.Draw(img)
        if name == "grass":
            d.rectangle([ox, 0, ox + 15, 15], fill=(86, 152, 74, 255))
            for x, y in [(2, 3), (11, 5), (6, 11), (13, 12), (4, 8)]:
                put_px(img, ox, 0, x, y, (108, 178, 86, 255))
                put_px(img, ox, 0, x, y + 1, (68, 126, 62, 255))
        elif name == "grass_flower":
            d.rectangle([ox, 0, ox + 15, 15], fill=(86, 152, 74, 255))
            for fx, fy, col in [(4, 5, (245, 224, 90, 255)), (11, 10, (245, 130, 165, 255))]:
                put_px(img, ox, 0, fx, fy, col)
                put_px(img, ox, 0, fx + 1, fy, col)
                put_px(img, ox, 0, fx, fy + 1, (255, 255, 255, 255))
        elif name == "path":
            d.rectangle([ox, 0, ox + 15, 15], fill=(198, 158, 106, 255))
            for x, y in [(3, 2), (10, 4), (5, 12), (13, 9), (8, 7)]:
                put_px(img, ox, 0, x, y, (172, 132, 84, 255))
                put_px(img, ox, 0, x + 1, y, (218, 180, 126, 255))
        elif name == "water":
            d.rectangle([ox, 0, ox + 15, 15], fill=(56, 122, 184, 255))
            for y in (4, 11):
                for x in range(2, 7):
                    put_px(img, ox, 0, x + (y % 3), y, (118, 186, 232, 255))
        elif name == "soil_tilled":
            d.rectangle([ox, 0, ox + 15, 15], fill=(122, 78, 46, 255))
            for y in (3, 7, 11):
                d.line([ox + 1, y, ox + 14, y], fill=(92, 56, 32, 255))
        elif name == "soil_watered":
            d.rectangle([ox, 0, ox + 15, 15], fill=(78, 48, 30, 255))
            for y in (3, 7, 11):
                d.line([ox + 1, y, ox + 14, y], fill=(54, 32, 20, 255))
        elif name == "stone_floor":
            d.rectangle([ox, 0, ox + 15, 15], fill=(124, 128, 140, 255))
            d.rectangle([ox + 1, 1, ox + 7, 7], outline=(94, 98, 110, 255))
            d.rectangle([ox + 8, 8, ox + 14, 14], outline=(94, 98, 110, 255))
        elif name == "wall_wood":
            d.rectangle([ox, 0, ox + 15, 15], fill=(142, 92, 52, 255))
            for y in range(0, 16, 4):
                d.line([ox, y, ox + 15, y], fill=(96, 58, 32, 255))
            d.rectangle([ox + 4, 4, ox + 11, 10], fill=(126, 200, 228, 255), outline=(72, 42, 24, 255))
        elif name == "roof_red":
            d.rectangle([ox, 0, ox + 15, 15], fill=(176, 66, 58, 255))
            for y in range(2, 16, 4):
                d.line([ox, y, ox + 15, y], fill=(134, 44, 40, 255))
        elif name == "tree":
            d.rectangle([ox, 0, ox + 15, 15], fill=(86, 152, 74, 255))
            d.rectangle([ox + 6, 10, ox + 9, 15], fill=(112, 72, 42, 255))
            d.ellipse([ox + 2, 1, ox + 13, 11], fill=(42, 104, 52, 255))
            d.ellipse([ox + 4, 2, ox + 11, 8], fill=(64, 136, 68, 255))
        elif name == "ore_copper":
            d.rectangle([ox, 0, ox + 15, 15], fill=(124, 128, 140, 255))
            d.polygon([(ox + 3, 13), (ox + 2, 7), (ox + 7, 3), (ox + 13, 6), (ox + 12, 13)], fill=(86, 90, 102, 255))
            for x, y in [(6, 6), (7, 7), (10, 9), (5, 10)]:
                put_px(img, ox, 0, x, y, (226, 128, 54, 255))
        elif name == "mining_rig":
            d.rectangle([ox, 0, ox + 15, 15], fill=(124, 128, 140, 255))
            d.rectangle([ox + 2, 3, ox + 13, 13], fill=(74, 82, 98, 255), outline=(36, 40, 52, 255))
            d.rectangle([ox + 5, 5, ox + 10, 9], fill=(238, 178, 56, 255))
            d.rectangle([ox + 7, 10, ox + 8, 14], fill=(180, 192, 210, 255))

    img.save(os.path.join(OUT_DIR, "tileset.png"))
    return names


def generate_characters():
    # 3 characters (Hero, Martha, Boris) x 16x16
    palettes = [
        ("hero", (62, 128, 218, 255), (242, 196, 154, 255), (86, 54, 34, 255)),
        ("npc_martha", (196, 78, 118, 255), (246, 206, 166, 255), (222, 168, 62, 255)),
        ("npc_boris", (102, 108, 118, 255), (228, 178, 140, 255), (56, 42, 36, 255)),
    ]
    img = Image.new("RGBA", (TILE * len(palettes), TILE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for idx, (_, tunic, skin, hair) in enumerate(palettes):
        ox = idx * TILE
        # Shadow
        d.ellipse([ox + 4, 13, ox + 11, 15], fill=(0, 0, 0, 90))
        # Legs
        d.rectangle([ox + 5, 11, ox + 6, 14], fill=(46, 48, 64, 255))
        d.rectangle([ox + 9, 11, ox + 10, 14], fill=(46, 48, 64, 255))
        # Body
        d.rectangle([ox + 4, 7, ox + 11, 11], fill=tunic)
        # Head
        d.rectangle([ox + 5, 2, ox + 10, 6], fill=skin)
        # Hair
        d.rectangle([ox + 4, 1, ox + 11, 3], fill=hair)
        # Eyes
        put_px(img, ox, 0, 6, 4, (24, 24, 34, 255))
        put_px(img, ox, 0, 9, 4, (24, 24, 34, 255))

    img.save(os.path.join(OUT_DIR, "characters.png"))
    return [p[0] for p in palettes]


def generate_items():
    colors = [
        (178, 212, 108, 255),  # 0 turnip_seed
        (196, 86, 132, 255),   # 1 berry_seed
        (238, 224, 178, 255),  # 2 turnip
        (214, 58, 102, 255),   # 3 berry
        (214, 120, 56, 255),   # 4 copper_ore
        (158, 170, 186, 255),  # 5 iron_ore
        (246, 206, 62, 255),   # 6 gold_ore
        (228, 136, 72, 255),   # 7 copper_ingot
        (194, 206, 222, 255),  # 8 iron_ingot
        (178, 42, 92, 255),    # 9 berry_jam
        (82, 186, 218, 255),   # 10 mining_rig_kit
    ]
    img = Image.new("RGBA", (TILE * len(colors), TILE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for idx, col in enumerate(colors):
        ox = idx * TILE
        d.rounded_rectangle([ox + 3, 3, ox + 12, 12], radius=3, fill=col, outline=(28, 26, 38, 255))
        d.rectangle([ox + 5, 5, ox + 7, 7], fill=(255, 255, 255, 160))
    img.save(os.path.join(OUT_DIR, "items.png"))
    return len(colors)


if __name__ == "__main__":
    tiles = generate_tileset()
    chars = generate_characters()
    items_count = generate_items()
    manifest = {"tileSize": TILE, "tiles": tiles, "characters": chars, "itemsCount": items_count}
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"Generated pixel-art assets in {OUT_DIR}: {len(tiles)} tiles, {len(chars)} chars, {items_count} items")
