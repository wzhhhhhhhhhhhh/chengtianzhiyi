import json, os, collections

RAW = r"C:\Projects\1125承天之奕\_ref\cards_raw.json"
OUTDIR = r"C:\Projects\1125承天之奕\data"
os.makedirs(OUTDIR, exist_ok=True)

raw = json.load(open(RAW, encoding="utf-8"))
print("printings:", len(raw))

MAP_PATH = r"C:\Projects\1125承天之奕\_ref\image_map.json"
IMAGE_MAP = json.load(open(MAP_PATH, encoding="utf-8")) if os.path.exists(MAP_PATH) else {}

def thumb_url(u):
    return (IMAGE_MAP.get(u) or {}).get("thumb") or u

def full_url(u):
    return (IMAGE_MAP.get(u) or {}).get("full") or u

groups = collections.OrderedDict()
for v in raw.values():
    key = (v["type"], v["name"], v.get("title", ""))
    groups.setdefault(key, []).append(v)

cards = []
for (ctype, name, title), ps in groups.items():
    ps.sort(key=lambda x: (x.get("rarity_id", 0), x["id"]))
    # use the base (lowest-rarity) printing: the high-rarity scans are foil/holo
    base = ps[0]
    camps = []
    for p in ps:
        for c in p.get("camps", []):
            if c["name"] not in camps:
                camps.append(c["name"])
    subtypes = []
    for p in ps:
        for s in p.get("subtypes", []):
            if s["name"] not in subtypes:
                subtypes.append(s["name"])
    series = []
    for p in ps:
        n = p.get("series", {}).get("name")
        if n and n not in series:
            series.append(n)
    rarities = []
    for p in ps:
        n = p.get("rarity", {}).get("name")
        if n and n not in rarities:
            rarities.append(n)
    sources = []
    for p in ps:
        for s in p.get("sources", []):
            if s["name"] not in sources:
                sources.append(s["name"])
    qas = []
    seen_q = set()
    for p in ps:
        for q in p.get("qas", []):
            qid = q.get("id")
            if qid in seen_q:
                continue
            seen_q.add(qid)
            qas.append({
                "question": q.get("question", ""),
                "answer": q.get("answer", ""),
            })

    effect = base.get("effect", "")
    is_lb = any(p.get("is_limit_break") for p in ps)
    # If any printing carries the limit-break wording, use that wording.
    for p in ps:
        if p.get("is_limit_break") and "界限突破" in p.get("effect", ""):
            effect = p.get("effect", "")
            break

    card = {
        "id": base["id"],
        "name": name,
        "title": title,
        "type": ctype,            # 1 = 主帅, 2 = 武将
        "camp": camps[0] if camps else "",
        "rest": base.get("rest", 0),
        "effect": effect,
        "subtypes": subtypes,
        "series": series,
        "rarities": rarities,
        "rarity": base.get("rarity", {}).get("name", ""),
        "image": thumb_url(base.get("image", "")),
        "imageFull": full_url(base.get("image", "")),
        "imageRemote": base.get("image", ""),
        "images": list(dict.fromkeys([thumb_url(p.get("image", "")) for p in ps if p.get("image")])),
        "codes": [p.get("code", "") for p in ps],
        "isLimitBreak": bool(is_lb),
        "sources": sources,
        "qas": qas,
        "printings": [
            {
                "id": p["id"],
                "code": p.get("code", ""),
                "rarity": p.get("rarity", {}).get("name", ""),
                "image": thumb_url(p.get("image", "")),
                "imageFull": full_url(p.get("image", "")),
                "imageRemote": p.get("image", ""),
                "series": p.get("series", {}).get("name", ""),
            }
            for p in ps
        ],
    }
    cards.append(card)

# sort: camp order, type (commander first), then name
camp_order = {"魏": 1, "蜀": 2, "吴": 3, "群": 4}
cards.sort(key=lambda c: (camp_order.get(c["camp"], 9), c["type"], len(c["name"]), c["name"]))

meta = {
    "generatedAt": "2026-11-25",
    "source": "三国集卡小程序 承天之弈图鉴",
    "camps": [
        {"name": n, "count": sum(1 for c in cards if c["camp"] == n)}
        for n in ["魏", "蜀", "吴", "群"]
    ],
    "rarities": [
        {"name": n, "count": sum(1 for c in cards if n in c["rarities"])}
        for n in ["普通", "稀有", "史诗", "传说", "限定", "至臻", "神话"]
    ],
    "series": [
        {"name": n, "count": sum(1 for c in cards if n in c["series"])}
        for n in ["布将为子", "逆命天澜"]
    ],
    "subtypes": [
        {"name": n, "count": sum(1 for c in cards if n in c["subtypes"])}
        for n in ["猛将", "智将", "神射", "军师", "谋士", "巧匠", "文臣", "名士", "主公", "巾帼", "红颜", "皇室", "南蛮", "黄巾", "宦官"]
    ],
}

data = dict(meta)
data["cards"] = cards
data["stats"] = {
    "total": len(cards),
    "commanders": sum(1 for c in cards if c["type"] == 1),
    "generals": sum(1 for c in cards if c["type"] == 2),
    "printings": len(raw),
}

with open(os.path.join(OUTDIR, "cards.json"), "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)

with open(os.path.join(OUTDIR, "cards.js"), "w", encoding="utf-8") as f:
    f.write("window.CTY_DATA = ")
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print("cards:", len(cards), "commanders:", data["stats"]["commanders"], "generals:", data["stats"]["generals"])
print("output:", os.path.join(OUTDIR, "cards.js"), os.path.getsize(os.path.join(OUTDIR, "cards.js")), "bytes")
