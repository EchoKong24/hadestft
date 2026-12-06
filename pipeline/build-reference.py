"""Build public/data/reference.json from official Set 19 files.

Data Dragon 16.23.1 (zh_TW) supplies champion, trait, item, and augment
names plus icons. Community Dragon's TFT item list supplies component
recipes for DA_ items. Neither file contains trait breakpoints, item
effect text, augment tiers, or the two reward tracks. Those fields stay
empty instead of being filled from third-party tables.
"""

from __future__ import annotations

import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data" / "reference.json"
ICON_ROOT = ROOT / "public" / "icons" / "set19"
VERSION = "16.23.1"
LOCALE = "zh_TW"
DD = f"https://ddragon.leagueoflegends.com/cdn/{VERSION}"
CD = "https://raw.communitydragon.org/latest/cdragon/tft/zh_tw.json"

GROUPS = {
    "tft-champion": "champions",
    "tft-trait": "traits",
    "tft-augment": "augments",
    "tft-item": "items",
}

AUGMENT_REWARD_NOTE = (
    "Data Dragon 16.23.1 的 tft-augments.json 只有符文名稱和說明，沒有門檻獎勵表。"
    "Community Dragon 的 TFT JSON（2026-12-01）也沒有 Set 19 的符文獎勵軌道。"
    "這張表先留空，不填推測的金幣、道具或機率。"
)
TRUE_DAMAGE_NOTE = (
    "Data Dragon 16.23.1 的 True Damage 羈絆只有名稱和圖示。"
    "珠光兌換的門檻、獎勵和機率不在這份檔，也不在 Community Dragon 2026-12-01 的 Set 19 資料裡。"
    "這張表先留空，不抄第三方網站的數字。"
)
TRAIT_NOTE = "Data Dragon 16.23.1 的羈絆檔只有名稱和圖示，沒有斷點或效果文字。欄位留空，不沿用本站陣容目錄裡的斷點。"
ITEM_NOTE = (
    "合成公式來自 Community Dragon 的 composition。這些裝備的效果欄是空的，所以這裡不寫效果。"
    "Data Dragon 另有一筆未完成的 TFT_Emblem_CHANGEME，沒有放進列表。"
)
CHAMPION_NOTE = "Data Dragon 的英雄檔只有名稱、費用和頭像，沒有羈絆欄。羈絆欄留空，避免把本站陣容目錄當成官方全表。"
AUGMENT_NOTE = "Data Dragon 的符文檔沒有階位欄。說明裡的 <rules> 標籤已去掉，文字本身沒有改。"


def fetch_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "hades-reference/0.1"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.load(response)


def clean_text(value: str) -> str:
    text = re.sub(r"<[^>]*>", "", value)
    text = text.replace("\r", " ").replace("\n", " ")
    return re.sub(r"\s+", " ", text).strip()


def icon_path(group: str, filename: str) -> str:
    return f"{GROUPS[group]}/{filename}"


def download(url: str, dest: Path) -> str:
    if dest.exists() and dest.stat().st_size > 0:
        return "kept"
    dest.parent.mkdir(parents=True, exist_ok=True)
    encoded = quote(url, safe=":/")
    try:
        request = urllib.request.Request(encoded, headers={"User-Agent": "hades-reference/0.1"})
        with urllib.request.urlopen(request, timeout=60) as response:
            dest.write_bytes(response.read())
    except Exception as error:  # noqa: BLE001 - report and continue
        if dest.exists():
            dest.unlink()
        return f"fail {error}"
    return "ok"


def main() -> None:
    champions = fetch_json(f"{DD}/data/{LOCALE}/tft-champion.json")["data"]
    traits = fetch_json(f"{DD}/data/{LOCALE}/tft-trait.json")["data"]
    items = fetch_json(f"{DD}/data/{LOCALE}/tft-item.json")["data"]
    augments = fetch_json(f"{DD}/data/{LOCALE}/tft-augments.json")["data"]
    cdragon = fetch_json(CD)
    by_api = {item["apiName"]: item for item in cdragon["items"] if item.get("apiName")}

    jobs: list[tuple[str, Path]] = []

    def queue(group: str, filename: str) -> None:
        jobs.append((f"{DD}/img/{group}/{filename}", ICON_ROOT / GROUPS[group] / filename))

    champion_rows = []
    for entry in champions.values():
        # The JSON points at a wide splash. The shop portrait is the same
        # file name without "_Splash", still in img/tft-champion.
        filename = entry["image"]["full"].replace("_Splash.png", ".png")
        queue(entry["image"]["group"], filename)
        champion_rows.append(
            {
                "id": entry["id"],
                "name": entry["name"],
                "cost": entry["cost"],
                "icon": icon_path(entry["image"]["group"], filename),
                "traits": [],
            }
        )
    champion_rows.sort(key=lambda row: (row["cost"], row["name"]))

    trait_rows = []
    for entry in traits.values():
        filename = entry["image"]["full"]
        queue(entry["image"]["group"], filename)
        trait_rows.append(
            {
                "id": entry["id"],
                "name": entry["name"],
                "icon": icon_path(entry["image"]["group"], filename),
                "breakpoints": None,
                "effect": None,
            }
        )
    trait_rows.sort(key=lambda row: row["name"])

    item_rows = []
    for entry in items.values():
        if "CHANGEME" in entry["id"]:
            continue
        filename = entry["image"]["full"]
        queue(entry["image"]["group"], filename)
        recipe: list[str] = []
        source = by_api.get(entry["id"])
        if source and source.get("composition"):
            for part in source["composition"]:
                named = by_api.get(part) or items.get(part)
                recipe.append(named["name"] if named and named.get("name") else part)
        item_rows.append(
            {
                "id": entry["id"],
                "name": entry["name"],
                "icon": icon_path(entry["image"]["group"], filename),
                "recipe": recipe,
                "effect": None,
            }
        )
    item_rows.sort(key=lambda row: (0 if row["id"].startswith("DA_Component_") else 1, row["name"]))

    augment_rows = []
    for entry in augments.values():
        filename = entry["image"]["full"]
        queue(entry["image"]["group"], filename)
        augment_rows.append(
            {
                "id": entry["id"],
                "name": entry["name"],
                "icon": icon_path(entry["image"]["group"], filename),
                "tier": None,
                "description": clean_text(entry.get("description") or ""),
            }
        )
    augment_rows.sort(key=lambda row: row["name"])

    true_damage = next(row for row in trait_rows if row["id"] == "DA_TrueDamage19")
    payload = {
        "source": {
            "patch": VERSION,
            "locale": LOCALE,
            "champions": CHAMPION_NOTE,
            "traits": TRAIT_NOTE,
            "items": ITEM_NOTE,
            "augments": AUGMENT_NOTE,
        },
        "champions": champion_rows,
        "traits": trait_rows,
        "items": item_rows,
        "augments": augment_rows,
        "augmentRewards": {
            "available": False,
            "note": AUGMENT_REWARD_NOTE,
            "columns": ["門檻", "獎勵", "機率"],
            "rows": [],
        },
        "trueDamageRewards": {
            "available": False,
            "note": TRUE_DAMAGE_NOTE,
            "traitId": true_damage["id"],
            "traitName": true_damage["name"],
            "traitIcon": true_damage["icon"],
            "columns": ["珠光門檻", "獎勵", "機率"],
            "rows": [],
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    unique_jobs = list({dest: (url, dest) for url, dest in jobs}.values())
    kept = ok = failed = 0
    failures: list[str] = []
    with ThreadPoolExecutor(max_workers=16) as pool:
        futures = {pool.submit(download, url, dest): dest for url, dest in unique_jobs}
        for future in as_completed(futures):
            result = future.result()
            if result == "kept":
                kept += 1
            elif result == "ok":
                ok += 1
            else:
                failed += 1
                failures.append(f"{futures[future].name}: {result}")
    print(
        f"champions {len(champion_rows)} traits {len(trait_rows)} "
        f"items {len(item_rows)} augments {len(augment_rows)}"
    )
    print(f"icons kept {kept} downloaded {ok} failed {failed}")
    for line in failures:
        print(line)


if __name__ == "__main__":
    main()
