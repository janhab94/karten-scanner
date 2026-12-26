"""Erzeugt data/catalog.json aus catalog.sqlite (siehe Trading Card Manager, Tools/build-catalog.ts).
   python3 tools/export-catalog.py <catalog.sqlite> data/catalog.json"""
import json, sqlite3, sys
db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
SKIP = {"id", "th"}  # tragen teils englische Namen und würden die Sprache verfälschen
sets, index = [], {}
set_names = {}
for i, l, n in db.execute("select set_id, lang, name from set_names order by lang"): set_names.setdefault(i, {})[l] = n
for i, region, serie, official, total, date, abbr in db.execute("select id, region, serie_id, official_count, total_count, release_date, abbreviation from sets order by id"):
    n = set_names.get(i, {})
    index[i] = len(sets)
    sets.append([i, n.get("de") or n.get("en") or next(iter(n.values()), i), region, serie, official, abbr, int(date[:4]) if date else None])
names = {}
for i, l, n in db.execute("select card_id, lang, name from card_names order by lang"):
    if l not in SKIP: names.setdefault(i, {}).setdefault(n, []).append(l)
cards = [[index[s], local, hp, {n: ",".join(ls) for n, ls in names[i].items()}] + ([1] if category == "Energy" else [])  # 1 = Energiekarte
         for i, s, local, hp, category in db.execute("select id, set_id, local_id, hp, category from cards order by set_id, local_id") if i in names]
json.dump({"sets": sets, "cards": cards}, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(sets), "Sets,", len(cards), "Karten")
