#!/usr/bin/env python3
"""Generate public/data/champion-details.json with zh_TW Set 19 roles, abilities, and base stats."""

from __future__ import annotations

import argparse
import json
import math
import re
import urllib.request
from pathlib import Path

DEFAULT_URL = "https://data.metatft.com/lookups/TFTSet19_latest_zh_tw.json"
DDRAGON_PATCH = "16.23.1"

ICON_LABELS = {
    "ap": "魔攻",
    "ad": "物攻",
    "health": "生命",
    "armor": "物防",
    "mr": "魔防",
    "as": "攻速",
}

TAG_ATTR_RE = re.compile(r'([A-Za-z0-9_]+)="([^"]*)"')
CURVE_TAG_RE = re.compile(r"<TFTCurveTable([^>]*)/>")
ATTR_TAG_RE = re.compile(r"<TFTAttribute([^>]*)/>")
IMG_TAG_RE = re.compile(r"<img([^>]*)/>")
OPEN_OR_CLOSE_TAG_RE = re.compile(r"</?(?:Bright|bright|Keyword|keyword|Rules|rules|colorHealth|colorMagic|colorPhysical|colorStat|colorTrue|dim|TFTConditionalStyle)[^>]*>|<\s*/\s*>")


def parse_attrs(raw: str) -> dict[str, str]:
    return {k.lower(): v for k, v in TAG_ATTR_RE.findall(raw)}


def lookup_curve_stars(points: list) -> list[float] | None:
    if not points:
        return None
    pairs = sorted((int(p[0]), float(p[1])) for p in points if isinstance(p, list) and len(p) >= 2)
    if not pairs:
        return None
    out: list[float] = []
    for star in (1, 2, 3):
        val = pairs[0][1]
        for s, v in pairs:
            if s <= star:
                val = v
            else:
                break
        out.append(val)
    return out


def format_num(val: float, fmt: str = "", precision: str | None = None) -> str:
    f = fmt.lower()
    is_pct = False
    if f in ("p", "percent"):
        val = val * 100.0 if abs(val) <= 10.0 else val
        is_pct = True
    elif f == "percentminusone":
        val = (val - 1.0) * 100.0
        is_pct = True
    elif f == "invertedpercent":
        val = (1.0 - val) * 100.0
        is_pct = True

    if precision is not None and precision.isdigit():
        p = int(precision)
        num_str = f"{val:.{p}f}"
    else:
        rounded = round(val, 2)
        if abs(rounded - round(rounded)) < 1e-6:
            num_str = str(int(round(rounded)))
        else:
            num_str = f"{rounded:.2f}".rstrip("0").rstrip(".")
    return f"{num_str}%" if is_pct else num_str


def format_star_values(vals: list[float], fmt: str = "", precision: str | None = None) -> str:
    stars = vals[:3]
    formatted = [format_num(v, fmt, precision) for v in stars]
    if len(set(formatted)) == 1:
        return formatted[0]
    return "/".join(formatted)


def format_icon_suffix(icon_attr: str) -> str:
    if not icon_attr:
        return ""
    labels: list[str] = []
    for part in re.split(r"[,\s]+", icon_attr):
        key = part.strip().lower().replace("icon.", "")
        if key in ICON_LABELS and ICON_LABELS[key] not in labels:
            labels.append(ICON_LABELS[key])
    if not labels:
        return ""
    return f"（{'/'.join(labels)}）"


def resolve_text(raw: str, unit: dict) -> str:
    if not raw:
        return ""
    curve_values = unit.get("curveValues") or {}
    curve_table = unit.get("curveTable") or {}
    ability = unit.get("ability") or {}
    attr_values = {**(unit.get("attributeValues") or {}), **(ability.get("attributeValues") or {})}
    attr_calcs = {**(unit.get("attributeCalcs") or {}), **(ability.get("attributeCalcs") or {})}

    def repl_curve(match: re.Match[str]) -> str:
        attrs = parse_attrs(match.group(1))
        row = attrs.get("row", "")
        pts = curve_values.get(row) or curve_table.get(row)
        stars = lookup_curve_stars(pts) if pts else None
        if not stars:
            return ""
        text = format_star_values(stars, attrs.get("format", ""), attrs.get("precision"))
        suffix = format_icon_suffix(attrs.get("icon", ""))
        return f"{text}{suffix}"

    def repl_attr(match: re.Match[str]) -> str:
        attrs = parse_attrs(match.group(1))
        attr_id = attrs.get("attributeid", "")
        vals = attr_values.get(attr_id)
        if not vals and attr_id in attr_calcs:
            vals = attr_calcs[attr_id].get("values")
        if not vals:
            return ""
        stars = [float(v) for v in vals[:3]]
        text = format_star_values(stars, attrs.get("format", ""), attrs.get("precision"))
        suffix = format_icon_suffix(attrs.get("icon", ""))
        return f"{text}{suffix}"

    def repl_img(match: re.Match[str]) -> str:
        attrs = parse_attrs(match.group(1))
        key = attrs.get("id", "").lower().replace("icon.", "")
        return ICON_LABELS.get(key, "")

    text = CURVE_TAG_RE.sub(repl_curve, raw)
    text = ATTR_TAG_RE.sub(repl_attr, text)
    text = IMG_TAG_RE.sub(repl_img, text)
    text = OPEN_OR_CLOSE_TAG_RE.sub("", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    return text.strip()


def extract_footer_lines(unit: dict) -> list[dict[str, str]]:
    ability = unit.get("ability") or {}
    footers = ability.get("footer") or []
    lines: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in footers:
        if not isinstance(item, dict) or item.get("show") is False:
            continue
        desc = resolve_text(item.get("desc") or "", unit)
        if not desc or desc in seen:
            continue
        seen.add(desc)
        if "：" in desc:
            label, value = desc.split("：", 1)
        elif ":" in desc:
            label, value = desc.split(":", 1)
        else:
            label, value = "數值", desc
        value = value.strip()
        if not any(ch.isdigit() for ch in value):
            continue
        lines.append({"label": label.strip(), "value": value})
    return lines


def build_stats(unit: dict) -> dict:
    s = unit.get("stats") or {}
    hp1 = float(s.get("hp") or 0)
    hp = [int(round(hp1)), int(round(hp1 * 1.8)), int(round(hp1 * 3.24))] if hp1 > 0 else None
    dmg_raw = s.get("damageByStar")
    if isinstance(dmg_raw, list) and len(dmg_raw) >= 3:
        ad = [int(round(float(v))) for v in dmg_raw[:3]]
    else:
        ad1 = float(s.get("damage") or 0)
        ad = [int(round(ad1)), int(round(ad1 * 1.5)), int(round(ad1 * 2.25))]
    return {
        "hp": hp,
        "ad": ad,
        "mana": [int(round(float(s.get("initialMana") or 0))), int(round(float(s.get("mana") or 0)))],
        "ap": 100,
        "armor": int(round(float(s.get("armor") or 0))),
        "mr": int(round(float(s.get("magicResist") or 0))),
        "attackSpeed": round(float(s.get("attackSpeed") or 0), 2),
        "critChance": int(round(float(s.get("critChance") or 0.25) * 100)),
        "critDamage": int(round(float(s.get("critMultiplier") or 1.4) * 100)),
        "range": int(round(float(s.get("range") or 1))),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", help="Optional local path to TFTSet19_latest_zh_tw.json")
    parser.add_argument("--repo", default=".", help="Repo root path")
    args = parser.parse_args()

    repo = Path(args.repo).resolve()
    ref_path = repo / "public" / "data" / "reference.json"
    out_path = repo / "public" / "data" / "champion-details.json"

    ref = json.loads(ref_path.read_text(encoding="utf-8"))
    if args.input:
        raw = json.loads(Path(args.input).read_text(encoding="utf-8"))
    else:
        req = urllib.request.Request(DEFAULT_URL, headers={"User-Agent": "Mozilla/5.0"})
        raw = json.loads(urllib.request.urlopen(req, timeout=25).read().decode("utf-8"))

    units_by_id = {u["apiName"]: u for u in raw.get("units", []) if "apiName" in u}
    roles = raw.get("roles") or {}
    role_data = raw.get("roleData") or {}

    champions_out: dict[str, dict] = {}
    missing: list[str] = []
    leftover_tags: list[str] = []

    for champ in ref["champions"]:
        cid = champ["id"]
        unit = units_by_id.get(cid)
        if not unit:
            missing.append(cid)
            continue

        role_id = unit.get("role") or ""
        role_info = role_data.get(role_id) or {}
        role_name = roles.get(role_id) or role_info.get("name") or ""
        role_desc = (role_info.get("desc") or "").replace("\r\n", "\n").strip()

        ability_raw = unit.get("ability") or {}
        ability_name = (ability_raw.get("name") or "").strip()
        ability_desc = resolve_text(ability_raw.get("desc") or "", unit)
        ability_footer = extract_footer_lines(unit)

        if "<" in ability_desc or ">" in ability_desc:
            leftover_tags.append(f"{cid}: {ability_desc}")

        champions_out[cid] = {
            "id": cid,
            "name": champ["name"],
            "splashUrl": f"https://ddragon.leagueoflegends.com/cdn/{DDRAGON_PATCH}/img/tft-champion/{cid}_Splash.png",
            "role": role_name,
            "roleDesc": role_desc,
            "stats": build_stats(unit),
            "ability": {
                "name": ability_name,
                "desc": ability_desc,
                "scaling": ability_footer,
            },
        }

    doc = {
        "source": {
            "patch": "19.1c",
            "ddragonPatch": DDRAGON_PATCH,
            "locale": "zh_TW",
        },
        "champions": champions_out,
    }
    out_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(champions_out)}/{len(ref['champions'])} champions to {out_path}")
    if missing:
        print("MISSING:", missing)
    if leftover_tags:
        print(f"LEFTOVER TAGS ({len(leftover_tags)}):")
        for line in leftover_tags[:5]:
            print(" ", line[:160])


if __name__ == "__main__":
    main()
