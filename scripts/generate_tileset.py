"""Генерация тайлсета Pixel Frontier RPG: 20 тайлов 16x16 в один ряд (320x16, RGBA)."""
import os
import random

from PIL import Image

T = 16
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets", "tileset.png")

# Общая палитра: один символ паттерна = один цвет, "." = прозрачный пиксель.
HEX = {
    "k": "2b1a18", "a": "4d2d1a", "b": "7d4c28", "c": "a96e38", "d": "d39c57",  # контур, дерево
    "e": "1f4f2b", "f": "2f7d36", "g": "4fa83e", "h": "93d85c",                 # листва
    "m": "454958", "n": "686e7e", "o": "9097a6", "p": "c3cad5",                 # камень, металл
    "q": "96401a", "r": "e0752c", "s": "ffc078",                                # медь, огонь
    "t": "5480a8", "u": "a4d0ea", "v": "f4fcff",                                # железо
    "w": "8f1d30", "x": "d8353f", "y": "ff9d94",                                # красный
    "z": "eda922", "Y": "ffe36e", "W": "fffaea",                                # свет, золото
    "P": "8a4399", "Q": "c57bd0", "C": "f0e2cf", "D": "cbb09c",                 # репа
}
PAL = {ch: tuple(bytes.fromhex(v)) + (255,) for ch, v in HEX.items()}
PAL["S"] = (20, 16, 32, 80)  # полупрозрачная тень

# Спрайты записаны листами: в каждой строке по три тайла через пробел.
SHEET_A = """
.....kkkkkk..... ................ ......kkkk......
...kkgghhggkk... .....kkkkk...... .....kzYYzk.....
..kgghhhhgggfk.. ...kkoppook..... .....kYWYzk.....
.kgghhhggfghhgk. ..kop23poonkk... ..kkkkkkkkkkkk..
.kghhggfgghhhgk. .kop1232onnoopk. .kpppooooooonnk.
kfgggfggghhggffk .ko11221onn23nk. .kpokkkkoonnmnk.
kfghhggffgggfgek .konn11nnn1232k. .kokpookkozznmk.
kfghhhggfffgggek koponnnnoo1221nk .kokokokkoYYnmk.
keffggggfghhgfek kon23nnoonn11nmk .kokpookkozznmk.
.keffgffgghgfek. ko1232noonnnnnmk .konkkkkonnnmmk.
.kkeeffffggfeek. kn1221nnn23nnmmk .kmmmmmmmmmmmmk.
...kkeeeffeekk.. knn11nnn1232nmmk ..kkkkkpokkkkk..
.....kkcbakk.... .knnnnmn1221mmk. .kbk.kponmk.kbk.
...SSSkcbakSSS.. .kkmnnmmm11mmkk. .kbk..konk..kbk.
..SSSkcbbbakSSS. ..SkkkkmmmkkkS.. .kbkSSkpmkSSkbk.
....SSkkkkkSS... ...SSSSkkkSSSS.. .kkkSSSkkSSSkkk.
"""
SHEET_B = """
................ ...kk...kk..kk.. ................
................ ..khgk.kghkkhgk. .....kkkkkk.....
................ ..kghgkkghkghgk. ...kkghhgggkk...
..........kkk... ...kfghkghgggfk. ..kghhgyxgghgk..
...kkk...khhgk.. ....kfggghgfkk.. .kghyxgxwggyxgk.
..khhgk.khhggk.. .....kkfgfkk.... .kggxwhggggxwfk.
..kghhgkkhggfk.. ....kkWCPPkk.... kghggghhgyxgggfk
..kfghhkgggfk... ...kPWCQQPPPk... kgyxggggfxwghgfk
...kffghgfkk.... ..kQWWCQQQPPPk.. kgxwfghgggggyxfk
....kkkghk...... ..kWWCCCCQQPPk.. kfgffgyxghgfxwek
......kfgkkk.... ..kWWWCCCCCCDk.. kfggggxwfggffgek
......kfghhgk... ..kCWWCCCCCDDk.. .kfyxffgggyxfek.
......kfgffk.... ...kCCCCCCDDk... .kexwefffexweek.
.....akfgkka.... ....kkCCDDkk.... ..kkeeeekeeekk..
....abbbbbbba... ..SSSkkCDkSSS... ..SSkkkbckkkSS..
.....aaaaaaa.... ....SSSkkSSS.... ....SSSSSSSS....
"""
SHEET_C = """
................ ................ .........kkkk...
..kkkk....kkkk.. ..kkkk......kk.. .........knmk...
..kdck....kdck.. ..kopnk....kuk.. ....kkkkkkonkk..
..kdck....kdck.. ..kkbkk...kuk... ...koopoonoonmk.
kkkdckkkkkkdckkk ...kbk...kxk.... ..kopponoopoonmk
ddkpckddddkpckdd .kkkckkkkkxkkkk. ..koonkkkkkknnmk
cckdckcccckdckcc kdddcddddddddddk ..kpokqrrrrqkomk
kkkdckkkkkkdckkk kdcdddWWWWWdcddk ..konkrzYYzrknmk
.SkdckSSSSkdckSS kddddcWuuuWdddck ..kookzYWWYzkomk
kkkdckkkkkkdckkk kcccccccccccccbk ..kpnkrYWWYrknmk
cckpckcccckpckcc kkkkkkkkkkkkkkkk ..kookaqzzqakomk
bbkcbkbbbbkcbkbb .kcbkbbbbbbkcbk. ..konkkkkkkkknmk
kkkcbkkkkkkcbkkk .kcbkaaaaaakcbk. ..koonoopoonommk
..kcbk....kcbk.. .kcbkkkkkkkkcbk. ..kmmmmmmmmmmmmk
.SkkkkSS.SkkkkSS .kbakSSSSSSkbak. .Skkkkkkkkkkkkkk
.SSSSSS..SSSSSS. .kkkSSSSSSSSkkk. ..SSSSSSSSSSSSSS
"""
SHEET_D = """
kkkkkkkkkkkkkkkk ................ ................
kxxWWxxWWxxWWxxk ................ ................
kyxWWyxWWyxWWyxk ..kkkkkkkkkkkk.. ................
kxxWWxxWWxxWWxxk ..kgfkYYYzkgfk.. ...W............
kwwCCwwCCwwCCwwk ..kggkYWYzkggk.. ..WzW......x....
kkkCCkkCCkkCCkkk ..kgfkYYzzkgfk.. ...W......xYx...
kbaaaaaaaaaaaabk ..kefkkkkkkefk.. ...f.......x....
kbaaYYaaayxaaabk ..kggkYYzzkggk.. ...gf......f....
kbazzYzaagxxgabk ..kgfkYzzrkgfk.. ..........gf....
kddddddddddddddk ..kggkzzrrkggk.. ................
kdWddddddddddcck ..kkkkkkkkkkkk.. ......Y.........
kkkkkkkkkkkkkkkk ..kdddddddddck.. .....YrY........
kcbccbkccbkccbck ...kkkkkkkkkk... ......Y.........
kcbbcbkcbbkcbbck ................ ......f.........
kbaabakbaakbaabk ................ .....gf.........
kkkkkkkkkkkkkkkk ................ ................
"""


def rgb(value):
    return tuple(bytes.fromhex(value)) + (255,)


def put(img, x, y, color):
    """Пиксель с переносом через край, чтобы фактура стыковалась без швов."""
    img.putpixel((x % T, y % T), color)


def noise(base, shades, count, seed):
    """Основа плюс случайные короткие мазки оттенков."""
    img, rng = Image.new("RGBA", (T, T), rgb(base)), random.Random(seed)
    for _ in range(count):
        x, y, color = rng.randrange(T), rng.randrange(T), rgb(rng.choice(shades))
        for dx in range(rng.choice((1, 1, 2))):
            put(img, x + dx, y, color)
    return img


def sprite(sheet, col, swap=None):
    """Собрать спрайт из столбца листа; swap заменяет символы палитры."""
    img, table = Image.new("RGBA", (T, T)), str.maketrans(swap or {})
    for y, line in enumerate(sheet.strip().splitlines()):
        for x, ch in enumerate(line.split()[col].translate(table)):
            if ch != ".":
                img.putpixel((x, y), PAL[ch])
    return img


def grass():
    img = noise("63b344", ("5aa83f", "6dbd4b"), 34, 3)
    for x, y in ((2, 3), (9, 1), (13, 6), (5, 8), (10, 11), (1, 13), (14, 14)):
        for dx, dy, color in ((-1, -1, "8ed660"), (1, -2, "a5e570"), (0, -1, "4a9638"),
                              (1, -1, "4a9638"), (0, 0, "3b8233")):
            put(img, x + dx, y + dy, rgb(color))
    return img


def path():
    img = noise("cfa066", ("c4945b", "d9ad73", "c99a60", "deb57e"), 60, 8)
    for x, y, w in ((2, 2, 3), (10, 4, 2), (6, 8, 2), (12, 11, 3), (3, 13, 2)):
        for dx in range(w):
            for dy, color in enumerate(("efd3a4", "b58d62", "936a42")):
                put(img, x + dx, y + dy, rgb(color))
    return img


def water():
    img = noise("2b6cc4", ("2763b8", "3076cd"), 40, 5)
    for x, y, w in ((1, 3, 5), (9, 6, 6), (3, 10, 4), (11, 13, 4)):
        for dx in range(w):
            edge = 1 if dx in (0, w - 1) else 0
            put(img, x + dx, y + edge, rgb("6fb7f0"))
            put(img, x + dx, y + edge + 1, rgb("1f529f"))
        put(img, x + w // 2, y, rgb("d8f4ff"))
    for x, y in ((8, 2), (1, 8), (14, 10), (8, 14)):
        put(img, x, y, rgb("b9e6ff"))
    return img


def soil(rows, frame, specks, seed, drops=()):
    """Грядка: волнистые борозды, комья земли, рамка и капли воды в точках drops."""
    img, rng = Image.new("RGBA", (T, T)), random.Random(seed)
    for y in range(T):
        for x in range(T):
            color = rows[(y - 2 + (x // 2 % 2)) % 4]
            if rng.random() < 0.2:
                color = rng.choice(specks)
            if x in (0, 15) or y in (0, 15):
                color = frame[0]
            elif x in (1, 14) or y in (1, 14):
                color = frame[1]
            put(img, x, y, rgb(color))
    for x, y in drops:
        for dx, dy, color in ((0, 0, "e2f6ff"), (1, 0, "7fb4dc"), (0, 1, "4f7fae")):
            put(img, x + dx, y + dy, rgb(color))
    return img


def stone():
    img = noise("8a8f9c", ("828795", "9398a5", "7c818f"), 60, 6)
    for y in range(T):
        for x in range(T):
            lx, ly = (x + (4 if y >= 8 else 0)) % 8, y % 8
            for edge, color in ((7, "5b5f6e"), (0, "a9aebb"), (6, "757a88")):  # шов, блик, тень
                if edge in (lx, ly):
                    put(img, x, y, rgb(color))
                    break
    for x, y in ((2, 1), (3, 2), (3, 3), (4, 4), (9, 10), (8, 11), (8, 12), (7, 13), (13, 3), (12, 4)):
        put(img, x, y, rgb("4c505e"))
    return img


def wall():
    img, rng = Image.new("RGBA", (T, T)), random.Random(7)
    for y in range(T):
        for x in range(T):
            worn = y % 4 in (1, 2) and rng.random() < 0.16
            put(img, x, y, PAL["dbca"[y % 4] if worn else "dcba"[y % 4]])
    return Image.alpha_composite(img, sprite(SHEET_D, 1))


def roof():
    img = Image.new("RGBA", (T, T))
    for y in range(T):
        for x in range(T):
            row, ly = y // 4, y % 4
            lx = (x + 2 * (row % 2)) % 4
            color = ("a92c33", "d8453f", "c73a3a", "8f2430")[ly]
            if ly == 1 and lx == 1:
                color = "f47a62"
            elif lx == 3:
                color = "7a1c2a" if ly else "661726"
            elif ly == 3 and lx in (0, 2):
                color = "5a1322"
            img.putpixel((x, y), rgb(color))
    return img


def build_tiles():
    turf, floor, on = grass(), stone(), Image.alpha_composite
    copper, iron = (on(floor, sprite(SHEET_A, 1, dict(zip("123", m)))) for m in ("qrs", "tuv"))
    tilled = soil(("a06a44", "7d4d30", "6d4129", "4a2a1b"), ("3d2218", "5c3824"),
                  ("b98055", "8a5736", "553220"), 2)
    watered = soil(("6b452f", "553424", "4a2c20", "331d18"), ("2a1714", "40261c"),
                   ("5d3b2a", "3d241c"), 4, ((3, 3), (10, 2), (7, 7), (12, 8), (4, 11), (10, 12)))
    return [
        turf, on(turf, sprite(SHEET_D, 2)), path(), water(), tilled,             # 0-4
        watered, floor, wall(), roof(), on(turf, sprite(SHEET_A, 0)),            # 5-9
        copper, on(floor, sprite(SHEET_A, 2)), *(sprite(SHEET_B, i) for i in range(3)),  # 10-14
        *(on(turf, sprite(SHEET_C, i)) for i in range(3)), sprite(SHEET_D, 0), iron,     # 15-19
    ]


if __name__ == "__main__":
    tiles = build_tiles()
    img = Image.new("RGBA", (T * len(tiles), T))
    for index, tile in enumerate(tiles):
        img.paste(tile, (index * T, 0))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img.save(OUT)
    print("OK tileset:", img.size)
