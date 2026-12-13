#!/usr/bin/env python3
"""Enrich public/data/reference.json items with official zh_TW stat names and values from MetaTFT Set 19 lookup."""

from __future__ import annotations

import argparse
import json
import re
import urllib.request
from pathlib import Path

DEFAULT_URL = "https://data.metatft.com/lookups/TFTSet19_latest_zh_tw.json"

STAT_LABELS = {
    "ad": "物攻",
    "ap": "魔攻",
    "as": "攻速",
    "armor": "物防",
    "mr": "魔防",
    "health": "生命",
    "mana": "魔力",
    "manaregen": "魔力回復",
    "critchance": "暴擊率",
    "omnivamp": "全能吸血",
    "damageamp": "傷害增幅",
    "dura": "傷害減免",
}

PCT_ICONS = {"ad", "ap", "as", "critchance", "omnivamp", "damageamp", "dura"}

TAG_ATTR_RE = re.compile(r'([A-Za-z0-9_]+)="([^"]*)"')
STAT_TAG_RE = re.compile(r"<TFT(?:CurveTable|Attribute)([^>]*)/>")
BARE_STAT_LINE_RE = re.compile(r"^(?:[+\-]\d+(?:\.\d+)?%?(?:\s+|$))+")
NAMED_STAT_LINE_RE = re.compile(
    r"^(?:物攻|魔攻|攻速|物防|魔防|生命|魔力|魔力回復|暴擊率?|全能吸血|傷害增幅|傷害減免)\s*[+\-]\d"
)


def extract_num(value: object) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, list) and value:
        first = value[0]
        if isinstance(first, list) and len(first) >= 2 and isinstance(first[1], (int, float)):
            return float(first[1])
        return extract_num(first)
    return None


def format_num(val: float, fmt: str = "", icon_key: str = "") -> str:
    f = fmt.lower()
    is_pct = False
    if f in ("p", "percent"):
        val = val * 100.0 if abs(val) <= 10.0 else val
        is_pct = True
    elif f == "percentminusone":
        val = (val - 1.0) * 100.0
        is_pct = True
    elif not f and icon_key in PCT_ICONS:
        if 0 < abs(val) <= 2.5:
            val = val * 100.0
        is_pct = True

    rounded = round(val, 2)
    if abs(rounded - round(rounded)) < 1e-6:
        num_str = str(int(round(rounded)))
    else:
        num_str = f"{rounded:.2f}".rstrip("0").rstrip(".")
    sign = "+" if rounded >= 0 else ""
    return f"{sign}{num_str}%" if is_pct else f"{sign}{num_str}"


def parse_stat_line(meta_item: dict) -> list[str]:
    stat_line = (meta_item.get("statLine") or "").strip()
    if not stat_line:
        return []
    curve_values = meta_item.get("curveValues") or meta_item.get("curveTable") or {}
    attr_values = meta_item.get("attributeValues") or {}
    out: list[str] = []
    for match in STAT_TAG_RE.finditer(stat_line):
        attrs = {k.lower(): v for k, v in TAG_ATTR_RE.findall(match.group(1))}
        row_key = attrs.get("row") or attrs.get("fallbackrow") or ""
        attr_id = attrs.get("attributeid") or ""
        val = None
        if row_key and row_key in curve_values:
            val = extract_num(curve_values[row_key])
        if val is None and attr_id and attr_id in attr_values:
            val = extract_num(attr_values[attr_id])
        if val is None:
            continue
        icon_key = attrs.get("icon", "").lower().replace("icon.", "")
        label = STAT_LABELS.get(icon_key)
        if not label:
            continue
        out.append(f"{label} {format_num(val, attrs.get('format', ''), icon_key)}")
    return out


def is_existing_stat_line(line: str) -> bool:
    stripped = line.strip()
    if not stripped:
        return False
    if "圖示未在文字中標名" in stripped:
        return True
    if BARE_STAT_LINE_RE.match(stripped):
        return True
    if NAMED_STAT_LINE_RE.match(stripped):
        return True
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path("."))
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--input", type=Path, default=None)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    ref_path = args.repo / "public" / "data" / "reference.json"
    ref = json.loads(ref_path.read_text(encoding="utf-8"))

    if args.input:
        meta = json.loads(args.input.read_text(encoding="utf-8"))
    else:
        req = urllib.request.Request(args.url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            meta = json.loads(resp.read().decode("utf-8"))

    all_meta = (meta.get("items") or []) + (meta.get("armory_items") or [])
    by_api = {it.get("apiName"): it for it in all_meta if it.get("apiName")}
    by_name = {it.get("name"): it for it in all_meta if it.get("name")}

    updated = 0
    replaced_bare = 0
    for item in ref.get("items", []):
        meta_item = by_api.get(item.get("id")) or by_name.get(item.get("name"))
        if not meta_item:
            continue
        stats = parse_stat_line(meta_item)
        if not stats:
            continue

        stat_header = "；".join(stats)
        old_effect = (item.get("effect") or "").strip()
        lines = old_effect.split("\n") if old_effect else []
        if lines and is_existing_stat_line(lines[0]):
            if "圖示未在文字中標名" in lines[0] or BARE_STAT_LINE_RE.match(lines[0].strip()):
                replaced_bare += 1
            new_lines = [stat_header, *lines[1:]]
        elif lines:
            new_lines = [stat_header, *lines]
        else:
            new_lines = [stat_header]

        new_effect = "\n".join(new_lines)
        if item.get("effect") != new_effect or item.get("stats") != stats:
            item["stats"] = stats
            item["effect"] = new_effect
            updated += 1

    print(f"Enriched {updated} items (fixed {replaced_bare} bare/unnamed stat lines).")
    if not args.dry_run:
        ref_path.write_text(json.dumps(ref, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {ref_path}")


if __name__ == "__main__":
    main()
