#!/usr/bin/env python3
"""Ergänzt data/looks.bin um Karten, zu denen TCGdex kein Bild hat (Galerien, McDonald's, neue Basis-Energien, …).
Quelle: Kartendaten von github.com/PokemonTCG/pokemon-tcg-data, Bilder von images.pokemontcg.io. Die gelernten Achsen bleiben, neue Karten werden damit nur verdichtet.
Aufruf nach train-looks.py: extra-looks.py <Arbeitsordner>"""
import json, os, pathlib, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
work = pathlib.Path(sys.argv[1]); here = pathlib.Path(__file__).parent; looks = here.parent / "data/looks.bin"; (work / "bild").mkdir(parents=True, exist_ok=True)
SETS = {'swsh4.5sv': 'swsh45sv', 'sm7.5': 'sm75', 'swsh12.5gg': 'swsh12pt5gg', 'smp': 'smp', 'ecard3': 'ecard3', 'ecard2': 'ecard2', 'swsh9tg': 'swsh9tg', 'swsh10tg': 'swsh10tg', 'swsh11tg': 'swsh11tg', 'swsh12tg': 'swsh12tg', 'cel25cc': 'cel25c',
        '2021swsh': 'mcd21', 'sve': 'sve', 'swshp': 'swshp', 'svp': 'svp', '2022swsh': 'mcd22', '2019sm': 'mcd19', '2018sm': 'mcd18', '2017sm': 'mcd17', '2016xy': 'mcd16', '2015xy': 'mcd15', '2014xy': 'mcd14', '2012bw': 'mcd12', '2011bw': 'mcd11',
        '30th-c': 'me55c',  # andere Zählung als im Katalog, deshalb nur nach Namen; Bilder von images.scrydex.com, doppelte Namen von Hand
        'hgssp': 'hsp', 'bog': 'bp', 'exu': 'ex10', 'tk-ex-latia': 'tk1a', 'tk-ex-latio': 'tk1b', 'tk-ex-p': 'tk2a', 'tk-ex-m': 'tk2b'}
load = lambda url, to: to.exists() or subprocess.run(["curl", "-sf", "--retry", "2", "-m", "40", "-o", to, url]).returncode == 0
cat = json.load(open(here.parent / "data/catalog.json")); b = looks.read_bytes(); count, size, symbols = np.frombuffer(b, np.uint32, 3); at = 12 + 1152 * (1 + size)
owners = np.frombuffer(b, np.uint32, count, at); known = set(owners.tolist()); number = lambda s: re.sub(r'^([A-Z]*)0+(?=\d)', r'\1', s.upper()); plain = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
cards = {}; jobs = []
for i, c in enumerate(cat["cards"]):
    source = SETS.get(cat["sets"][c[0]][0]); english = next((n for n, l in c[3].items() if "en" in l.split(",")), None)
    if i in known or not source or not english: continue
    if source not in cards:
        f = work / f"{source}.json"; cards[source] = json.load(open(f)) if load(f"https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en/{source}.json", f) else []
    a = plain(english); hit = [d for d in cards[source] if (number(d["number"]) == number(c[1]) or source in ("cel25c", "me55c")) and (plain(d["name"]) in a or a in plain(d["name"]))]
    if len(hit) == 1: jobs.append((i, hit[0]["images"]["small"]))  # Nummer und Name müssen passen
def fetch(job):
    i, url = job; f = work / f"bild/{i}.png"
    if load(url, f): (work / f"{i}.rgba").write_bytes(Image.open(f).convert("RGBA").resize((96, 132), Image.BOX).tobytes())
with ThreadPoolExecutor(8) as pool: list(pool.map(fetch, jobs))
subprocess.run(["node", here / "build-looks.mjs", work, work / "all.f32"], check=True)
x = np.fromfile(work / "all.f32", np.float32).reshape(-1, 289); x = x[~np.isin(x[:, 0].astype(int), owners)]
mean = np.frombuffer(b, np.float32, 288, 12); axes = np.frombuffer(b, np.float32, 288 * size, 12 + 1152).reshape(size, 288); f = (x[:, 1:] - mean) @ axes.T; f = np.clip(np.round(f / np.abs(f).max(1, keepdims=True) * 127), -127, 127).astype(np.int8)
end = at + 4 * count
looks.write_bytes(np.array([count + len(x), size, symbols], np.uint32).tobytes() + b[12:end] + x[:, 0].astype(np.uint32).tobytes() + b[end:end + count * size] + f.tobytes() + b[end + count * size:])
print(len(x), "Karten ergänzt")
