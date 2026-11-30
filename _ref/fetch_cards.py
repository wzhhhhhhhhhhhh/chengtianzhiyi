import json, re, time, urllib.request, urllib.error, os
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE = "https://xyxxcx.sanguosha.com/api/v1"
RAW = r"C:\Projects\1125承天之奕\_ref"
SAZ = os.path.join(RAW, "saz", "raw", "236_c.txt")

# Token: set the CTY_TOKEN environment variable with the Bearer token captured
# from the mini program (it expires after ~7 days). As a fallback, the script
# can read it from a Fiddler SAZ extract at _ref/saz/raw/236_c.txt.
token = os.environ.get("CTY_TOKEN", "").strip()
if not token:
    if os.path.exists(SAZ):
        with open(SAZ, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if line.lower().startswith("authorization: bearer "):
                    token = line.split("Bearer ", 1)[1].strip()
                    break
assert token, "token not found: set CTY_TOKEN or provide the SAZ extract"

HEADERS = {
    "Authorization": "Bearer " + token,
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2542035) XWEB/26513",
    "xweb_xhr": "1",
    "Content-Type": "application/json",
    "Accept": "*/*",
    "Referer": "https://servicewechat.com/wxc16cdd115c458263/312/page-frame.html",
}

def get(path, retries=4):
    url = BASE + path
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            last = e
            time.sleep(1.2 * (i + 1))
    raise last

# 1) options metadata
try:
    options = get("/tcg/card/options")
    with open(os.path.join(RAW, "card_options.json"), "w", encoding="utf-8") as f:
        json.dump(options, f, ensure_ascii=False, indent=2)
    print("options ok")
except Exception as e:
    print("options failed:", e)

# 2) all list pages
items = []
page = 1
last_page = 1
while True:
    res = get(f"/tcg/card/list?page={page}&deck_slot=0")
    data = res.get("data", {})
    last_page = data.get("last_page", page)
    items.extend(data.get("data", []))
    print(f"page {page}/{last_page}: {len(data.get('data', []))} (total {len(items)})")
    if page >= last_page:
        break
    page += 1

with open(os.path.join(RAW, "list_items.json"), "w", encoding="utf-8") as f:
    json.dump(items, f, ensure_ascii=False, indent=2)
print("list total:", len(items), "unique ids:", len({x["id"] for x in items}))

# 3) details
details = {}
ids = sorted({x["id"] for x in items})
def fetch_one(cid):
    return cid, get(f"/tcg/card/detail/{cid}").get("data")

with ThreadPoolExecutor(max_workers=6) as ex:
    futs = [ex.submit(fetch_one, cid) for cid in ids]
    done = 0
    for fut in as_completed(futs):
        try:
            cid, d = fut.result()
            details[str(cid)] = d
        except Exception as e:
            print("detail failed:", e)
        done += 1
        if done % 50 == 0:
            print(f"details {done}/{len(ids)}")

with open(os.path.join(RAW, "cards_raw.json"), "w", encoding="utf-8") as f:
    json.dump(details, f, ensure_ascii=False, indent=2)
print("details saved:", len(details))
