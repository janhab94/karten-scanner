#!/usr/bin/env python3
"""Bereitet die Kartenbilder auf und baut eine einfache data/looks.bin. Danach tools/train-looks.py ausführen, das sie durch die gelernte Fassung ersetzt. Aufruf: build-looks.py <Ordner mit <Kartennummer>.webp> <Arbeitsordner>"""
import glob, os, pathlib, subprocess, sys
import numpy as np
from PIL import Image
source, work = sys.argv[1:3]; here = pathlib.Path(__file__).parent; os.makedirs(work, exist_ok=True)
for f in glob.glob(source + "/*.webp"):
    target = f"{work}/{pathlib.Path(f).stem}.rgba"
    if os.path.exists(target): continue
    try: image = Image.open(f).convert("RGBA")
    except Exception: continue
    if image.width < image.height: open(target, "wb").write(image.resize((96, 132), Image.BOX).tobytes())
subprocess.run(["node", here / "build-looks.mjs", work, work + "/all.f32"], check=True)
data = np.fromfile(work + "/all.f32", np.float32); data = data.reshape(-1, 289); owners = data[:, 0].astype(np.uint32); x = data[:, 1:]
SIZE = 64; mean = x.mean(0); values, vectors = np.linalg.eigh(np.cov((x - mean).T)); order = np.argsort(values)[::-1][:SIZE]
axes = (vectors[:, order] / (values[order] ** 0.25)).T.astype(np.float32)  # halb ausgeglichen: Feinheiten zählen mit, Rauschen nicht zu sehr
f = (x - mean) @ axes.T; f = np.clip(np.round(f / np.abs(f).max(1, keepdims=True) * 127), -127, 127).astype(np.int8)
s = np.fromfile(work + "/all.f32.symbols", np.float32).reshape(-1, 289); types = s[:, 0].astype(np.uint8); s = s[:, 1:]
s = np.round(s / np.abs(s).max(1, keepdims=True) * 127).astype(np.int8)
out = here.parent / "data/looks.bin"
out.write_bytes(np.array([len(f), SIZE, len(s)], np.uint32).tobytes() + mean.astype(np.float32).tobytes() + axes.tobytes() + owners.tobytes() + f.tobytes() + types.tobytes() + s.tobytes())
print(len(f), "Karten,", out.stat().st_size // 1024, "KB")
