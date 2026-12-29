#!/usr/bin/env python3
"""Генератор спрайтов Pixel Frontier RPG: characters.png (96x16), items.png (176x16).

Каждый спрайт задан ASCII-матрицей 16x16, спрайты блока стоят рядом через пробел.
'.' - прозрачный пиксель. Тёмный контур добавляется автоматически.
"""
from pathlib import Path

from PIL import Image

SIZE = 16
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets"
OUTLINE = (34, 24, 40, 255)
SHADOW = (20, 16, 32, 90)

# --- Палитры: символ -> цвет (#rrggbb или #rrggbbaa) ---
CHAR_COLORS = {
    "h": "#7a4526", "H": "#a8683a",                  # каштановые волосы
    "s": "#f6c79b", "S": "#d99a6c", "r": "#ee8f80",  # кожа, тень кожи, румянец
    "e": "#22182c", "w": "#ffffff",                  # глаза, белый
    "b": "#2f66c4", "B": "#5c97ec", "d": "#21468f",  # синяя туника
    "l": "#a5683a", "L": "#6b3d22", "y": "#ffd34d",  # кожа ремней, пояс, пряжка
    "p": "#4d4560", "k": "#59351f",                  # штаны, сапоги
    "o": "#e6b34a", "O": "#ffe08a",                  # светлые волосы
    "m": "#96284f", "M": "#cf4f7a",                  # платье Марты
    "f": "#fff3e0", "F": "#dcc3b4",                  # фартук Марты
    "n": "#3b2a28", "N": "#614541",                  # волосы и борода Бориса
    "g": "#7f8798", "G": "#adb5c4",                  # серая рубашка
    "a": "#8a5530", "A": "#b97c48",                  # кожаный фартук
    "t": "#4fc74fd2", "T": "#96f07ad2", "u": "#2c9147d8",  # полупрозрачный слайм
}
ITEM_COLORS = {
    "n": "#d3a266", "N": "#f3d199", "m": "#9c6b3c", "o": "#7a3f22",  # мешковина, шнур
    "g": "#3f9b3b", "G": "#85d755",                                  # зелень
    "w": "#ffffff", "W": "#cfc9dc",                                  # белый, тень
    "v": "#a04fb8", "V": "#d08ae0",                                  # фиолетовый
    "p": "#d6386f", "P": "#ff8fb4",                                  # ягодный узор
    "r": "#dc2f3c", "R": "#ff7a74", "q": "#86152f",                  # ягоды
    "s": "#858493", "S": "#b3b3c0", "d": "#5b5a6b",                  # порода
    "c": "#d2702f", "C": "#ffab66",                                  # медь
    "i": "#a9bccb", "I": "#e8f4fb",                                  # железо
    "y": "#f2b01e", "Y": "#ffe562",                                  # золото, лампа
    "j": "#b81f4e", "J": "#e5507a", "l": "#b5dbe6",                  # джем, стекло
    "b": "#3e689c", "B": "#7eabdb", "D": "#26406a",                  # синяя сталь
}
COPPER = {"1": "#f39a58", "2": "#c9652c", "3": "#863c1e", "4": "#ffd0a0"}
IRON = {"1": "#c3d0dc", "2": "#8697a9", "3": "#536173", "4": "#f4fbff"}

# --- Персонажи: hero, martha, boris, slime ---
CHARACTERS = """
................ ................ ................ ................
.....hhhhhh..... ......oOOo...... .....nnnnnn..... ................
....hHHHhhhh.... .....oooooo..... ....nNNNnnnn.... ................
....hHhhhhhh.... ....oOOooooo.... ....nNssssnn.... ................
....hhsshssh.... ....oossssoo.... ....nssssssn.... ......tttt......
....hsessesh.... ....osesseso.... ....nsessesn.... ....tTTTtttt....
....hsessesh.... ....oresserO.... ....nneSSenn.... ...tTwwTttttt...
.....sssSSs..... .....ssssss..... ....nnnNNnnn.... ..tTeTtttttett..
....lLllllLl.... ....mMffffMm.... ...Gnnnnnnnng... ..tTwettttewtt..
...bBlbbbblbbl.. ...mMmffffmMm... ..GGgannnnaggg.. .tTtwwettewwttu.
...bBblbblbdbl.. ...smffffffms... ..GgaAaaaaaagg.. .tttwettttewttu.
...sLLLyyLLLsl.. ...smffffffms... ..ggaAaaaaaagg.. .ttttttttttttuu.
....bBbbbbbd.... ....mFFFFFFm.... ..ssaaAyyaaass.. .ttttteeeettuuu.
.....pp..pp..... ...mMmffffmMm... ....aaaaaaaa.... .utttttttttuuuu.
.....kk..kk..... ...mmmmmmmmmm... ....kkk..kkk.... ..uuuuuuuuuuuu..
................ ................ ................ ................
"""
# Кадры шага: строки 9-14 героя. Левая нога героя находится справа на экране.
HERO_STEPS = """
...bBlbbbblbbl.. ...bBlbbbblbbl..
...sBblbblbdbl.. ...bBblbblbdsl..
....LLLyyLLLbl.. ...bLLLyyLLL.l..
....bBbbbbbds... ...sbBbbbbbd....
.....kk..pp..... .....pp..kk.....
.........kk..... .....kk.........
"""

# --- Предметы: turnip_seed, berry_seed, turnip, berry ---
ITEMS_A = """
................ ................ ................ ................
.........gg..... ................ ...gg..gg..gg... ........gg......
....gg..gGGg.... ....nn....nn.... ...gGg.gG.gGg... ....ggg.g.......
....gGggGgg..... ....nNnnnnNm.... ....gGggGgGg.... ...gGGGgggg.....
.....ggGg....... .....nNNnnm..... .....ggGggg..... ....gggggGGg....
.....nNNnnm..... .....pppppp..... ....vVVvvvvv.... ..rr...rr...rr..
.....oooooo..... ....nNNnnnnm.... ...vVwVvvvvvv... .rRwrqrRwrqrRwr.
.....nNnnnm..... ...nNPpnnnnnm... ..vVwwVVvvvvvv.. .rrRrqrrRrqrrRr.
....nNNnnnnm.... ..nNNppnnPpnnm.. ..wwwwwVVvvvWW.. ..qqrrqrrqrrqq..
...nNNnnnnnnm... ..nNnnnnnppnnm.. ..wwwwwwwwwwWW.. ...rRwrqqrRwr...
..nNNnngGnnnnm.. ..nNnnPpnnnnnm.. ...wwwwwwwwWW... ...rrRrqqrrRr...
..nNnngGGgnnnm.. ..nNnnppnnPpnm.. ....wwwwwwWW.... ....rrqrrqrr....
..nNnnnggnnnmm.. ..nnnnnnnnppmm.. .....wwwwWW..... ......rRwr......
..nnnnnnnnnnmm.. ..nnnPpnnnnnmm.. .......wWW...... ......rrRr......
...mnnnnnnmmm... ...mmppmmmmmm... ........W....... .......rr.......
................ ................ ................ ................
"""
# --- copper_ore, iron_ore, gold_ore, ingot (один рисунок, две палитры) ---
ITEMS_B = """
................ ................ ................ ................
................ ................ .......YYy...... ................
......SSSs...... .........ss..... .....SYwYyy..... ................
....SSSsssss.... ...SSs..SSsss... ....SSyYyyys.... ................
...SSsccsssss... ..SSssdSSsssdd.. ...SSssyyyssd... .....444444411..
..SSssCccsssdd.. ..SsiIsssiisddd. ..SSssssssssdd.. ....4441111113..
..SsssscCcssdd.. .SssIiissIIisdd. ..SYYysssssdddd. ...44111111133..
.SSsssssCccsddd. .SsssiIssiIisdd. .SYwYyyssYYyddd. ..411111111333..
.SssssssscCccdd. .SSsssdssssssdd. .SyYyyysYwYyydd. .4444444441333..
.ScCssssssccCdd. .SsiisssIissddd. .ssyyyssyYyyydd. .4222222222333..
.sccCssddssscdd. .ssIIissiIissdd. .ssssssssyyysdd. .1222222222333..
.ssccdsdddssddd. .sssiissssisddd. .sssYyssssssddd. .122222222233...
..sssddddddddd.. ..sssddsssdddd.. ..ssyydddddddd.. .33333333333....
...ddddddddd.... ...dddddddddd... ...dddddddddd... ................
................ ................ ................ ................
................ ................ ................ ................
"""
# --- berry_jam, mining_rig_kit ---
ITEMS_C = """
................ ................
....rrwwrrww.... .....iiiii......
...rrwwrrwwrr... .....i...i.YY...
..wwrrwwrrwwrr.. .....i...i.yy...
...woooooooow... .BBBBBBBBBBBBBb.
....wlllllll.... .BbbbbIIbbbbbbD.
...lwJJJJJJjl... .BbbIbIIbIbbYYD.
..lwJJJjjjjjjl.. .BbbbIIIIbbbyyD.
..lwJjjjjjjjjl.. .BbIIIDDIIIbbbD.
..lwjwwwwwwjjl.. .BbIIIDDIIibbbD.
..lJjwwppwwjjl.. .BbbbIIiibbbDDD.
..lJjwwppwwjjl.. .BbbIbiibibbbbD.
..lJjwwwwwwjjl.. .BbbbbiibbbbDDD.
..lJjjjjjjjqql.. .bDDDDDDDDDDDDD.
...llllllllll... ................
................ ................
"""


def parse(block):
    """Делит блок на отдельные матрицы (список строк на каждый спрайт)."""
    columns = [list(col) for col in zip(*(line.split() for line in block.strip().splitlines()))]
    for rows in columns:
        for number, row in enumerate(rows):
            if len(row) != SIZE:
                raise ValueError(f"Строка {number}: {row!r}, длина {len(row)} вместо {SIZE}")
    return columns


def to_rgba(value):
    value = value.lstrip("#")
    channels = tuple(int(value[i:i + 2], 16) for i in range(0, len(value), 2))
    return channels if len(channels) == 4 else channels + (255,)


def render(rows, colors, shadow=False):
    """Рисует матрицу, обводит её контуром и при необходимости кладёт тень."""
    if len(rows) != SIZE:
        raise ValueError(f"Спрайт содержит {len(rows)} строк вместо {SIZE}")
    palette = {key: to_rgba(value) for key, value in colors.items()}
    filled = {(x, y) for y, row in enumerate(rows) for x, char in enumerate(row) if char != "."}
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    if shadow:
        for y, left, right in ((13, 2, 13), (14, 1, 14), (15, 2, 13)):
            for x in range(left, right + 1):
                img.putpixel((x, y), SHADOW)
    for x, y in filled:
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < SIZE and 0 <= ny < SIZE and (nx, ny) not in filled:
                img.putpixel((nx, ny), OUTLINE)
    for x, y in filled:
        img.putpixel((x, y), palette[rows[y][x]])
    return img


def save_sheet(name, frames):
    sheet = Image.new("RGBA", (SIZE * len(frames), SIZE), (0, 0, 0, 0))
    for index, frame in enumerate(frames):
        sheet.paste(frame, (index * SIZE, 0))
    path = OUT_DIR / name
    sheet.save(path)
    print(f"{path}: {sheet.width}x{sheet.height}, кадров: {len(frames)}")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    hero, martha, boris, slime = parse(CHARACTERS)
    step1, step2 = (hero[:9] + rows + hero[15:] for rows in parse(HERO_STEPS))
    people = (hero, martha, boris, step1, step2, slime)
    save_sheet("characters.png", [render(rows, CHAR_COLORS, shadow=True) for rows in people])

    copper_ore, iron_ore, gold_ore, ingot = parse(ITEMS_B)
    icons = [render(rows, ITEM_COLORS) for rows in (*parse(ITEMS_A), copper_ore, iron_ore, gold_ore)]
    icons += [render(ingot, COPPER), render(ingot, IRON)]
    icons += [render(rows, ITEM_COLORS) for rows in parse(ITEMS_C)]
    save_sheet("items.png", icons)


if __name__ == "__main__":
    main()
