import json, os, sys, time, urllib.request, io
from concurrent.futures import ThreadPoolExecutor, as_completed
from PIL import Image

ROOT = r"C:\Projects\1125承天之奕"
ORIG = os.path.join(ROOT, "_ref", "originals")
THUMB = os.path.join(ROOT, "assets", "cards", "thumb")
FULL = os.path.join(ROOT, "assets", "cards", "full")
MAP_PATH = os.path.join(ROOT, "_ref", "image_map.json")
for d in (ORIG, THUMB, FULL):
    os.makedirs(d, exist_ok=True)

cards = json.load(open(os.path.join(ROOT, "data", "cards.json"), encoding="utf-8"))["cards"]
urls = set()
for c in cards:
    for u in [c.get("imageRemote"), c.get("image")]:
        if u and u.startswith("http"):
            urls.add(u)
    for p in c.get("printings", []):
        for u in [p.get("imageRemote"), p.get("image")]:
            if u and u.startswith("http"):
                urls.add(u)
urls = sorted(urls)
print("unique images:", len(urls))

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Safari/537.36"

def stem(url):
    return url.rsplit("/", 1)[-1].rsplit(".", 1)[0]

def fetch(url, retries=4):
    out = os.path.join(ORIG, stem(url) + ".img")
    if os.path.exists(out) and os.path.getsize(out) > 2000:
        return url, out, None
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://servicewechat.com/"})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            if len(data) < 2000:
                raise ValueError("too small: %d" % len(data))
            with open(out, "wb") as f:
                f.write(data)
            return url, out, None
        except Exception as e:
            last = e
            time.sleep(1.0 * (i + 1))
    return url, None, str(last)

ok, fail = 0, []
with ThreadPoolExecutor(max_workers=6) as ex:
    futs = [ex.submit(fetch, u) for u in urls]
    for i, fut in enumerate(as_completed(futs), 1):
        url, out, err = fut.result()
        if err:
            fail.append((url, err))
        else:
            ok += 1
        if i % 50 == 0:
            print(f"download {i}/{len(urls)} ok={ok} fail={len(fail)}")

print("downloaded:", ok, "failed:", len(fail))
for u, e in fail[:10]:
    print("FAIL", u, e)

mapping = {}
for i, url in enumerate(urls, 1):
    src = os.path.join(ORIG, stem(url) + ".img")
    if not os.path.exists(src):
        continue
    try:
        im = Image.open(src)
        im.load()
        im = im.convert("RGB")
        w, h = im.size
        tw = min(300, w)
        t = im.copy()
        t.thumbnail((tw, 100000), Image.LANCZOS)
        tp = os.path.join(THUMB, stem(url) + ".webp")
        t.save(tp, "WEBP", quality=80, method=6)

        f = im.copy()
        fw = min(700, w)
        f.thumbnail((fw, 100000), Image.LANCZOS)
        fp = os.path.join(FULL, stem(url) + ".webp")
        f.save(fp, "WEBP", quality=90, method=6)

        mapping[url] = {
            "thumb": "assets/cards/thumb/" + stem(url) + ".webp",
            "full": "assets/cards/full/" + stem(url) + ".webp",
        }
    except Exception as e:
        print("CONVERT FAIL", url, e)
    if i % 50 == 0:
        print(f"convert {i}/{len(urls)}")

with open(MAP_PATH, "w", encoding="utf-8") as f:
    json.dump(mapping, f, ensure_ascii=False, indent=1)

print("mapped:", len(mapping))
print("thumb size MB:", round(sum(os.path.getsize(os.path.join(THUMB, x)) for x in os.listdir(THUMB)) / 1048576, 1))
print("full size MB:", round(sum(os.path.getsize(os.path.join(FULL, x)) for x in os.listdir(FULL)) / 1048576, 1))
