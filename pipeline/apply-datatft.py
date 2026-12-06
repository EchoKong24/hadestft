"""Merge the transcribed DataTFT Set 19 file into public/data/reference.json.

Names, costs, and icons already on the page stay. Traits, breakpoints,
item recipes/effects, augment tiers, and reward tables come only from
pipeline/datatft-reference.md. This script does not call Riot and does
not write comps.json.
"""

from __future__ import annotations

import html
import json
import re
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MD_PATH = ROOT / "pipeline" / "datatft-reference.md"
JSON_PATH = ROOT / "public" / "data" / "reference.json"

PHRASES = [
    ("热力值", "熱力值"),
    ("真实伤害", "真實傷害"),
    ("微型复制器", "微型複製器"),
    ("冠冕类装备", "冠冕類裝備"),
    ("可获得的纹章（按对局筛选）", "可獲得的紋章（按對局篩選）"),
    ("可获得的纹章（按对局篩選）", "可獲得的紋章（按對局篩選）"),
    ("它必须做点什么", "它必須做點什麼"),
    ("不然它怎么会在这里", "不然它怎麼會在這裡"),
    ("选取强化", "選取強化"),
    ("造成80点玩家伤害", "造成80點玩家傷害"),
    ("免费刷新", "免費刷新"),
    ("持有少于", "持有少於"),
    ("后续", "後續"),
    ("点数", "點數"),
    ("复制", "複製"),
    ("筛选", "篩選"),
    ("纹章", "紋章"),
    ("类装备", "類裝備"),
]


def trad(value: str) -> str:
    value = html.unescape(value)
    value = value.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n")
    value = re.sub(r"<[^>]+>", "", value)
    for src, dst in PHRASES:
        value = value.replace(src, dst)
    value = re.sub(r"(\d)张", r"\1 張", value)
    value = re.sub(r"(\d)張", r"\1 張", value)
    lines = [re.sub(r"[ \t]{2,}", " ", line).strip() for line in value.split("\n")]
    return "\n".join(line for line in lines if line != "" or True).strip()


def slug(title: str) -> str:
    cleaned = re.sub(r"[^\w]+", "-", title.lower(), flags=re.UNICODE).strip("-")
    return cleaned[:48] or "section"


def split_h2(text: str) -> list[tuple[str, str]]:
    parts = re.split(r"\n(?=## )", text)
    sections: list[tuple[str, str]] = []
    for part in parts:
        if not part.startswith("## "):
            continue
        title, _, body = part.partition("\n")
        sections.append((title[3:].strip(), body))
    return sections


def split_h3(body: str) -> tuple[str, list[tuple[str, str]]]:
    chunks = re.split(r"\n(?=### )", body)
    prelude = chunks[0]
    found: list[tuple[str, str]] = []
    for chunk in chunks[1:]:
        title, _, rest = chunk.partition("\n")
        found.append((title[4:].strip(), rest))
    return prelude, found


def parse_table(lines: list[str]) -> tuple[list[str], list[list[str]]]:
    headers: list[str] | None = None
    rows: list[list[str]] = []
    for line in lines:
        cells = [trad(cell.strip()) for cell in line.strip().strip("|").split("|")]
        if cells and all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells):
            continue
        if headers is None:
            headers = cells
        else:
            rows.append(cells)
    return headers or [], rows


def short_title(title: str) -> str:
    matched = re.match(r"【(.+?)】", title)
    if matched:
        return trad(matched.group(1))
    return trad(re.sub(r"（.+）", "", title).strip())


def extract_blocks(body: str) -> tuple[list[dict], list[dict], list[str]]:
    groups: list[dict] = []
    lists: list[dict] = []
    notes: list[str] = []
    heading = ""
    pending: str | None = None
    lines = body.splitlines()
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        if line.startswith("#### "):
            heading = trad(line[5:].strip())
            pending = None
            index += 1
            continue
        if line.startswith("|"):
            table_lines: list[str] = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                table_lines.append(lines[index].strip())
                index += 1
            columns, rows = parse_table(table_lines)
            label = heading
            if columns and columns[0] == "觸發條件":
                label = "觸發條件"
            groups.append({"heading": label, "columns": columns, "rows": rows})
            continue
        bold = re.match(r"^\*\*(.+?)\*\*(.*)$", line)
        if bold:
            pending = trad(bold.group(1).strip("：:"))
            index += 1
            continue
        if pending and line and not line.startswith(("-", "#", "|")):
            items = [trad(item.strip()) for item in re.split(r"[,，]", line) if item.strip()]
            lists.append({"heading": pending, "items": items})
            pending = None
            index += 1
            continue
        if line.startswith("- "):
            notes.append(trad(line[2:].strip()))
            index += 1
            continue
        if line.startswith("（") and "http" not in line:
            notes.append(trad(line))
            index += 1
            continue
        index += 1
    return groups, lists, notes


def clean_notes(notes: list[str]) -> str:
    kept: list[str] = []
    for note in notes:
        note = note.replace("**", "").replace("`", "").strip()
        note = re.sub(r"^URL：?\s*", "", note).strip()
        note = re.sub(r"https?://\S+", "", note).strip()
        if not note or note.startswith("頁面標題"):
            continue
        if any(word in note for word in ("rowspan", "下表已展開", "照錄", "HTML", "DOM", ".reward-")):
            note = re.sub(r"（[^）]*(照錄|rowspan)[^）]*）", "", note).strip()
            if any(word in note for word in ("rowspan", "下表已展開", "HTML", "DOM")):
                continue
        if not note:
            continue
        kept.append(note)
    return " ".join(kept)


def section_payload(title: str, body: str) -> dict:
    groups, lists, notes = extract_blocks(body)
    name = short_title(title)
    payload = {
        "id": slug(name),
        "title": name,
        "note": clean_notes(notes),
        "groups": groups,
        "lists": lists,
    }
    if name == "合作":
        payload["note"] = "【合作】是 40 套陣容，不是兌現表。這裡不列出那 40 套。"
        payload["groups"] = []
        payload["lists"] = []
    return payload


def find_section(sections: list[tuple[str, str]], needle: str) -> str:
    for title, body in sections:
        if needle in title:
            return body
    raise SystemExit(f"missing section {needle}")


def norm(value: str) -> str:
    value = re.sub(r"\s+", "", value)
    return value.replace("，", ",").replace("。", "").replace("、", "")


def similar(left: str, right: str) -> float:
    a, b = norm(left), norm(right)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if a in b or b in a:
        return min(len(a), len(b)) / max(len(a), len(b))
    return SequenceMatcher(None, a, b).ratio()


def descriptions_match(official: str, transcribed: str) -> bool:
    score = similar(official, transcribed)
    return score >= 0.8


def threshold_number(heading: str) -> str | None:
    matched = re.search(r"門檻：\s*(\d+)", heading)
    return matched.group(1) if matched else None


def recipe_from(cell: str) -> tuple[list[str], str]:
    if not cell or "未顯示" in cell or "無法合成" in cell:
        note = "無法合成" if "無法合成" in cell else ""
        return [], note
    if "+" in cell:
        return [part.strip() for part in cell.split("+") if part.strip()], ""
    return [], cell


def main() -> None:
    markdown = MD_PATH.read_text(encoding="utf-8")
    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    sections = split_h2(markdown)

    true_body = find_section(sections, "True Damage")
    _, true_parts = split_h3(true_body)
    true_rows: list[list[str]] = []
    for title, body in true_parts:
        groups, _, _ = extract_blocks(body)
        # The threshold heading is on the h3's parent via #### inside body.
        for group in groups:
            number = threshold_number(group["heading"]) or threshold_number(title)
            for row in group["rows"]:
                if len(row) < 2 or number is None:
                    continue
                true_rows.append([number, row[0], row[1]])

    trait_reward_body = find_section(sections, "其他羈絆")
    _, trait_reward_parts = split_h3(trait_reward_body)
    trait_rewards = [section_payload(title, body) for title, body in trait_reward_parts]

    augment_reward_body = find_section(sections, "符文 / 增幅")
    _, augment_parts = split_h3(augment_reward_body)
    augment_sections = [section_payload(title, body) for title, body in augment_parts]

    refresh_body = find_section(sections, "強化符文刷新")
    refresh_groups, _, refresh_notes = extract_blocks(refresh_body)
    augment_sections.append(
        {
            "id": "augment-refresh",
            "title": "強化符文刷新機率",
            "note": clean_notes(refresh_notes),
            "groups": refresh_groups,
            "lists": [],
        }
    )

    trait_body = find_section(sections, "羈絆斷點")
    _, trait_parts = split_h3(trait_body)
    transcribed_traits: dict[str, dict] = {}
    for title, body in trait_parts:
        name = trad(title)
        intro_lines: list[str] = []
        for line in body.splitlines():
            if line.strip().startswith("|"):
                break
            stripped = line.strip()
            if not stripped or stripped.startswith(("-", "#")):
                continue
            intro_lines.append(trad(stripped))
        groups, _, _ = extract_blocks(body)
        levels: list[dict[str, str]] = []
        for group in groups:
            for row in group["rows"]:
                if len(row) >= 2:
                    levels.append({"level": row[0], "effect": row[1]})
        transcribed_traits[name] = {"intro": "\n".join(intro_lines), "breakpoints": levels}

    traits_by_name = {trait["name"]: trait for trait in data["traits"]}
    missing_traits: list[str] = []
    for name, payload in transcribed_traits.items():
        trait = traits_by_name.get(name)
        if trait is None:
            trait = {"id": f"datatft-{slug(name)}", "name": name, "icon": "", "breakpoints": None, "effect": None}
            data["traits"].append(trait)
            traits_by_name[name] = trait
            missing_traits.append(name)
        trait["breakpoints"] = payload["breakpoints"]
        trait["effect"] = payload["intro"] or None
    traits_without_text = [trait["name"] for trait in data["traits"] if not trait.get("breakpoints")]

    unit_body = find_section(sections, "弈子")
    _, unit_rows = parse_table([line for line in unit_body.splitlines() if line.strip().startswith("|")])
    champions = data["champions"]
    used_ids: set[str] = set()
    unmatched_units: list[str] = []
    for row in unit_rows:
        name, cost_text, trait_text = row[0], row[1], row[2]
        cost = int(cost_text)
        traits = [part.strip() for part in trait_text.split(",") if part.strip()]
        candidates = [champ for champ in champions if champ["name"] == name and champ["cost"] == cost and champ["id"] not in used_ids]
        if name == "阿卡莉":
            if "K/DA" in traits and "True Damage" not in traits:
                candidates = [champ for champ in candidates if champ["id"] == "DA_AkaliKDA19"]
            elif "True Damage" in traits:
                candidates = [champ for champ in candidates if champ["id"] == "DA_Akali_TrueDamage19"]
        if len(candidates) != 1:
            unmatched_units.append(f"{name} {cost} -> {len(candidates)}")
            continue
        candidates[0]["traits"] = traits
        used_ids.add(candidates[0]["id"])
    champions_without_traits = [champ["name"] for champ in champions if not champ["traits"]]

    item_body = find_section(sections, "裝備配方")
    _, item_parts = split_h3(item_body)
    items_by_name: dict[str, list[dict]] = {}
    for item in data["items"]:
        items_by_name.setdefault(item["name"], []).append(item)
    seen_items: set[int] = set()
    ordered_items: list[dict] = []
    unmatched_items: list[str] = []
    for title, body in item_parts:
        category = short_title(title)
        groups, _, _ = extract_blocks(body)
        for group in groups:
            columns = group["columns"]
            for row in group["rows"]:
                record = dict(zip(columns, row))
                name = record.get("裝備", "")
                recipe, recipe_note = recipe_from(record.get("配方", ""))
                stats = record.get("屬性（頁面可見）", "")
                effect = record.get("效果", "")
                pieces = [part for part in (stats, effect) if part]
                effect_text = "\n".join(pieces) or None
                pool = [item for item in items_by_name.get(name, []) if id(item) not in seen_items]
                if pool:
                    item = pool[0]
                    seen_items.add(id(item))
                else:
                    item = {"id": f"datatft-{slug(name)}", "name": name, "icon": "", "recipe": [], "effect": None}
                    unmatched_items.append(name)
                item["recipe"] = recipe
                item["recipeNote"] = recipe_note
                item["effect"] = effect_text
                item["category"] = category
                ordered_items.append(item)
    for item in data["items"]:
        if id(item) not in seen_items:
            item["category"] = "沒有合成與效果"
            ordered_items.append(item)
    data["items"] = ordered_items

    augment_body = find_section(sections, "強化符文層級")
    _, augment_parts = split_h3(augment_body)
    transcribed_augments: list[dict] = []
    for title, body in augment_parts:
        tier = trad(title.split("（")[0].strip())
        groups, _, _ = extract_blocks(body)
        for group in groups:
            for row in group["rows"]:
                if len(row) < 4:
                    continue
                transcribed_augments.append(
                    {"tier": tier, "name": row[0], "tags": row[1], "rounds": row[2], "effect": row[3]}
                )

    official = data["augments"]
    used_official: set[int] = set()
    linked: list[dict] = []
    extra_augments: list[dict] = []
    for entry in transcribed_augments:
        best_index = -1
        best_score = 0.0
        for index, item in enumerate(official):
            if index in used_official or item["name"] != entry["name"]:
                continue
            score = similar(item.get("description") or "", entry["effect"])
            if score > best_score:
                best_score = score
                best_index = index
        if best_index >= 0:
            item = official[best_index]
            used_official.add(best_index)
            item["tier"] = entry["tier"]
            item["tags"] = entry["tags"]
            item["rounds"] = entry["rounds"]
            if not descriptions_match(item.get("description") or "", entry["effect"]):
                item["description"] = entry["effect"]
            linked.append(item)
        else:
            extra_augments.append(
                {
                    "id": f"datatft-{slug(entry['tier'] + '-' + entry['name'])}-{len(extra_augments)}",
                    "name": entry["name"],
                    "icon": "",
                    "tier": entry["tier"],
                    "tags": entry["tags"],
                    "rounds": entry["rounds"],
                    "description": entry["effect"],
                }
            )
    leftover = [item for index, item in enumerate(official) if index not in used_official]
    tier_order = {"白銀": 0, "黃金": 1, "棱彩": 2}
    data["augments"] = sorted(linked, key=lambda item: (tier_order.get(item.get("tier") or "", 9), item["name"])) + extra_augments + leftover

    true_trait = next(trait for trait in data["traits"] if trait["id"] == "DA_TrueDamage19")
    data["source"]["datatft"] = {
        "version": "19.1",
        "updated": "2026/12/04 00:59",
        "note": "",
    }
    data["source"]["champions"] = "名稱、費用和圖示來自 Data Dragon。"
    data["source"]["traits"] = "名稱和圖示來自 Data Dragon。神祕樂器沒有斷點表，所以那一列留空。缺圖示的屬性只保留看得到的數字。"
    data["source"]["items"] = "名稱和圖示來自 Data Dragon。沒有合成式的列標成無法合成。部分效果的屬性圖示沒有文字名稱，只留下看得到的數字。"
    data["source"]["augments"] = "圖示來自 Data Dragon。"
    data["trueDamageRewards"] = {
        "available": True,
        "currency": "閃光",
        "note": "貨幣標成閃光。同一列的獎勵是該選項一次給出的組合。",
        "traitId": true_trait["id"],
        "traitName": true_trait["name"],
        "traitIcon": true_trait["icon"],
        "columns": ["閃光", "機率", "獎勵"],
        "rows": true_rows,
    }
    data["augmentRewards"] = {
        "available": True,
        "note": "符文相關獎勵，以及白銀、黃金、棱彩的刷新機率。",
        "columns": [],
        "rows": [],
        "sections": augment_sections,
    }
    data["traitRewards"] = {
        "available": True,
        "note": "【合作】是 40 套陣容，不是兌現表，這裡不列出那 40 套。",
        "sections": trait_rewards,
    }

    JSON_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    thresholds = sorted({int(row[0]) for row in true_rows}, key=int)
    print("true damage rows", len(true_rows), "thresholds", thresholds)
    print("trait reward sections", [section["title"] for section in trait_rewards])
    print("augment reward sections", [section["title"] for section in augment_sections])
    print("traits transcribed", len(transcribed_traits), "without text", traits_without_text, "added", missing_traits)
    print("units unmatched", unmatched_units, "without traits", champions_without_traits)
    print("items", len(data["items"]), "new", unmatched_items)
    print("augments linked", len(linked), "extra", len(extra_augments), "leftover official", len(leftover))
    if leftover:
        print("leftover names", [item["name"] for item in leftover][:30])


if __name__ == "__main__":
    main()
