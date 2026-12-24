#!/usr/bin/env python3
"""5-pass verification and optional live-site health check for Hades TFT."""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import urllib.request

LIVE_BASE = "https://echokong24.github.io/hadestft"

ITEM_ALIASES = {"藍霸符", "狂徒鎧甲", "石像鬼盤核", "保衛者誓約", "夜色鋒刃"}

FRONT_TANKS = {
    "伊莉絲", "凱能", "塔里克", "柯布柯", "歐拉夫", "莉莉亞", "賽特", "伊羅旖", "古拉格斯",
    "納瑟斯", "賈克斯", "雷尼克頓", "加里歐", "卡桑帝", "布郎姆", "斯溫", "泰貝爾", "艾克",
    "阿姆姆", "亞歷斯塔", "希瓦娜", "悟空", "札克", "瑟雷西", "約瑞科", "蓋倫", "雷歐娜",
    "努努和威朗普", "李星", "菲艾", "蒙多醫生", "銳兒", "魔鬥凱薩", "巴龍納什", "銳空", "安妮",
}

HERO_AUG_BACKLINE_OK = {
    ("annie-hero-tibbers", "安妮"),
    ("olaf-hero-axe-crescendo", "歐拉夫"),
}

MELEE_FRONT_CARRIES = {
    "姬亞娜", "斯米奇", "派克", "維爾戈", "犽凝", "犽宿", "關", "阿卡莉",
    "布蕾爾", "卡蜜兒", "卡特蓮娜", "慨影", "伊芙琳", "奈德麗",
}


def check_live_endpoints() -> list[str]:
    errs: list[str] = []
    urls = [
        (f"{LIVE_BASE}/", False),
        (f"{LIVE_BASE}/data/comps.json", True),
        (f"{LIVE_BASE}/data/curated-guides.json", True),
        (f"{LIVE_BASE}/data/reference.json", True),
    ]
    for url, expect_json in urls:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "hades-health-check/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                if resp.status != 200:
                    errs.append(f"[Live] HTTP {resp.status}: {url}")
                    continue
                body = resp.read()
                if expect_json:
                    json.loads(body.decode("utf-8"))
        except Exception as exc:
            errs.append(f"[Live] 無法讀取 {url}: {exc}")
    return errs


def verify_repo(root: pathlib.Path) -> tuple[list[str], list[str], dict]:
    ref = json.loads((root / "public/data/reference.json").read_text("utf-8"))
    comps_doc = json.loads((root / "public/data/comps.json").read_text("utf-8"))
    comps = comps_doc["comps"]
    guides_doc = json.loads((root / "public/data/curated-guides.json").read_text("utf-8"))
    guides = guides_doc["guides"]

    champ_by_id = {c["id"]: c for c in ref["champions"]}
    item_names = {i["name"] for i in ref["items"]}
    item_ids = {i["id"] for i in ref["items"]}
    icons_dir = root / "public/icons/set19"

    errors: list[str] = []
    warnings: list[str] = []
    seen_ids: set[str] = set()

    if comps_doc.get("meta", {}).get("isSample"):
        errors.append("[Pass0] public/data/comps.json 為 sample 測試資料，禁止提交至正式環境")

    for idx, g in enumerate(guides, 1):
        gid = g.get("id", f"#{idx}")
        if gid in seen_ids:
            errors.append(f"[Pass1] 重複攻略 ID: {gid}")
        seen_ids.add(gid)

        for field in ("positioningNote", "commitNote"):
            if not isinstance(g.get(field), str) or not g[field].strip():
                errors.append(f"[Pass1] {gid} 缺少或空白欄位: {field}")

        for arr_field in ("carryNames", "signatureNames", "board", "transitions"):
            if not isinstance(g.get(arr_field), list) or len(g[arr_field]) == 0:
                errors.append(f"[Pass1] {gid} 缺少陣列欄位: {arr_field}")

        coords: set[tuple[int, int]] = set()
        for u in g.get("board", []):
            if u.get("id") not in champ_by_id:
                errors.append(f"[Pass2] {gid} 無效英雄 ID: {u.get('id')} ({u.get('name')})")
            if u.get("icon") and not (icons_dir / u["icon"]).exists():
                errors.append(f"[Pass2] {gid} 缺少頭像檔案: {u.get('icon')}")
            r, c = u.get("row"), u.get("col")
            if r not in (0, 1, 2, 3) or not (isinstance(c, int) and 0 <= c <= 6):
                errors.append(f"[Pass2] {gid} 無效座標: {u.get('name')} ({r},{c})")
            elif (r, c) in coords:
                errors.append(f"[Pass2] {gid} 座標重疊: ({r},{c}) {u.get('name')}")
            else:
                coords.add((r, c))

            uname = u.get("name", "")
            if uname in FRONT_TANKS and r == 3 and (gid, uname) not in HERO_AUG_BACKLINE_OK:
                errors.append(f"[Pass3] {gid} 坦克錯放最後排: {uname} row=3")
            if (
                uname not in FRONT_TANKS
                and uname not in MELEE_FRONT_CARRIES
                and uname in g.get("carryNames", [])
                and r == 0
            ):
                errors.append(f"[Pass3] {gid} 遠程主C錯放第1排: {uname} row=0")

            for it in u.get("items", []):
                if it.startswith("DA_") or (
                    it not in item_names and it not in item_ids and it not in ITEM_ALIASES
                ):
                    errors.append(f"[Pass3] {gid} 裝備未對應 reference.json: {it} ({uname})")

        board_units = g.get("board", [])
        board_slots = sum(2 if u.get("id") == "DA_BaronNashor19" else 1 for u in board_units)
        board_ids = {u.get("id") for u in board_units}
        unlock_reqs = {"DA_Sona19": ("索娜", 10), "DA_Smeech19": ("斯米奇", 9), "DA_Vladimir19": ("弗拉迪米爾", 8)}
        for uid, (uname_req, req_lv) in unlock_reqs.items():
            if uid in board_ids and board_slots < req_lv:
                errors.append(
                    f"[Pass3] {gid} 含 {req_lv} 級解鎖英雄 {uname_req}，但推薦棋盤僅 {board_slots} 人口（需至少 {req_lv} 格）"
                )

        for t in g.get("transitions", []):
            if "summary" in t:
                errors.append(f"[Pass4] {gid} transitions 誤用舊欄位 summary")
            if t.get("stage") not in ("前期", "中期", "後期"):
                errors.append(f"[Pass4] {gid} transitions stage 異常: {t.get('stage')}")
            if not t.get("level") or not t.get("note"):
                errors.append(f"[Pass4] {gid} transitions 缺少 level 或 note")
            units = t.get("units")
            if not isinstance(units, list) or any(not isinstance(u, dict) for u in units):
                errors.append(f"[Pass4] {gid} transitions units 非 BoardUnit 物件陣列")
            else:
                for tu in units:
                    if tu.get("id") not in champ_by_id:
                        errors.append(f"[Pass4] {gid} transitions 無效英雄 ID: {tu.get('id')}")
                    for it in tu.get("items", []):
                        if it.startswith("DA_") or (
                            it not in item_names and it not in item_ids and it not in ITEM_ALIASES
                        ):
                            errors.append(f"[Pass4] {gid} transitions 裝備未對應: {it}")

    # Pass 5: Coverage & shadowed duplicate guide detection
    active_comps = [
        c for c in comps
        if (c["servers"].get("TW2", {}).get("games", 0) + c["servers"].get("NA1", {}).get("games", 0)) > 0
    ]
    unmatched_active: list[str] = []
    first_hit_indices: set[int] = set()
    for c in comps:
        c_name = c["carry"]["name"]
        s_name = c["signature"]["name"]
        hit_idx = next(
            (i for i, g in enumerate(guides) if c_name in g.get("carryNames", []) and s_name in g.get("signatureNames", [])),
            None,
        )
        if hit_idx is not None:
            first_hit_indices.add(hit_idx)
        elif c in active_comps:
            unmatched_active.append(f"{c['name']} (carry={c_name}, sig={s_name})")

    shadowed = [g["id"] for i, g in enumerate(guides) if i not in first_hit_indices]
    if shadowed:
        warnings.append(f"[Pass5] 偵測到 {len(shadowed)} 套被前面重複項蓋住的死檔攻略: {', '.join(shadowed[:10])}")
    if unmatched_active:
        warnings.append(f"[Pass5] 尚有 {len(unmatched_active)} 套有效對局陣容未配對攻略: {', '.join(unmatched_active[:10])}")

    stats = {
        "total_guides": len(guides),
        "active_comps": len(active_comps),
        "matched_active": len(active_comps) - len(unmatched_active),
        "shadowed_guides": shadowed,
        "unmatched_active": unmatched_active,
        "updated_at": guides_doc.get("updatedAt"),
    }
    return errors, warnings, stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify Hades TFT curated guides and live site.")
    parser.add_argument("--repo", default=".", help="Path to repository root")
    parser.add_argument("--check-live", action="store_true", help="Also verify live GitHub Pages endpoints")
    parser.add_argument("--write-summary", default="", help="Write Markdown report to this file")
    args = parser.parse_args()

    root = pathlib.Path(args.repo).resolve()
    errors, warnings, stats = verify_repo(root)
    if args.check_live:
        errors.extend(check_live_endpoints())

    coverage_pct = (stats["matched_active"] / stats["active_comps"] * 100) if stats["active_comps"] else 100.0
    lines = [
        "## Hades TFT 5 輪巡檢報告",
        "",
        f"- 有效攻略總數：`{stats['total_guides']}`（`updatedAt`: `{stats['updated_at']}`）",
        f"- TW2+NA1 有效陣容覆蓋率：`{stats['matched_active']}/{stats['active_comps']}`（`{coverage_pct:.1f}%`）",
        f"- 錯誤數：`{len(errors)}`｜警示數：`{len(warnings)}`",
    ]
    if errors:
        lines.append("")
        lines.append("### 錯誤清單")
        for err in errors[:30]:
            lines.append(f"- {err}")
    if warnings:
        lines.append("")
        lines.append("### 警示清單")
        for warn in warnings[:20]:
            lines.append(f"- {warn}")

    report = "\n".join(lines) + "\n"
    print(report)
    if args.write_summary:
        pathlib.Path(args.write_summary).write_text(report, encoding="utf-8")

    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
