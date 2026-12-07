#!/usr/bin/env python3

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs" / "program-design" / "taxonomy.yaml"
OUTPUT = ROOT / "src" / "data" / "program.ts"

DAY_LABELS = {
    "full_a": "全身 A",
    "full_b": "全身 B",
    "full_c": "全身 C",
    "upper_a": "上肢 A",
    "lower_a": "下肢 A",
    "upper_b": "上肢 B",
    "lower_b": "下肢 B",
    "push": "推",
    "pull": "拉",
    "legs": "腿",
    "upper": "上肢",
    "lower": "下肢",
    "push_a": "推 A",
    "pull_a": "拉 A",
    "legs_a": "腿 A",
    "push_b": "推 B",
    "pull_b": "拉 B",
    "legs_b": "腿 B",
}

WEEK_COUNTS = {
    "three_day": 3,
    "four_day": 4,
    "five_day": 5,
    "six_day": 6,
}


def fail(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)


def require_mapping(value, label):
    if not isinstance(value, dict):
        fail(f"{label} is not a mapping")
    return value


def require_list(value, label):
    if not isinstance(value, list):
        fail(f"{label} is not a list")
    return value


def require_text(value, label):
    if not isinstance(value, str) or value == "":
        fail(f"{label} is missing")
    return value


def require_pair(value, label):
    if not isinstance(value, list) or len(value) != 2:
        fail(f"{label} is not a range")
    pair = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, int):
            fail(f"{label} is not a range")
        pair.append(item)
    if pair[0] > pair[1]:
        fail(f"{label} is not a range")
    return pair


def text_list(value, label):
    items = []
    for item in require_list(value, label):
        items.append(require_text(item, label))
    return items


def build(document):
    root = require_mapping(document, "taxonomy")
    doses = require_mapping(root.get("doses"), "doses")
    muscles_in = require_list(root.get("muscles"), "muscles")
    weeks_in = require_mapping(root.get("weeks"), "weeks")
    muscles = []
    categories = []
    movements = []
    seen_muscles = set()
    seen_categories = set()
    seen_movements = set()
    for muscle_in in muscles_in:
        muscle = require_mapping(muscle_in, "muscle")
        muscle_id = require_text(muscle.get("id"), "muscle id")
        if muscle_id in seen_muscles:
            fail(f"duplicate muscle: {muscle_id}")
        seen_muscles.add(muscle_id)
        muscles.append({"id": muscle_id, "label": require_text(muscle.get("label"), "muscle label")})
        for category_in in require_list(muscle.get("categories"), "categories"):
            category = require_mapping(category_in, "category")
            category_id = require_text(category.get("id"), "category id")
            if category_id in seen_categories:
                fail(f"duplicate category: {category_id}")
            seen_categories.add(category_id)
            dose_name = require_text(category.get("dose"), "dose")
            dose = require_mapping(doses.get(dose_name), "dose")
            categories.append(
                {
                    "id": category_id,
                    "muscleId": muscle_id,
                    "label": require_text(category.get("label"), "category label"),
                    "reps": require_pair(dose.get("reps"), "reps"),
                    "rir": require_pair(dose.get("rir"), "rir"),
                    "restSec": require_pair(dose.get("rest_sec"), "rest"),
                }
            )
            for movement_in in require_list(category.get("movements"), "movements"):
                row = require_list(movement_in, "movement")
                if len(row) != 3:
                    fail(f"movement row: {category_id}")
                movement_id = require_text(row[0], "movement id")
                if movement_id in seen_movements:
                    fail(f"duplicate movement: {movement_id}")
                seen_movements.add(movement_id)
                bias = require_text(row[2], "bias")
                if bias not in {"match", "shifted"}:
                    fail(f"unknown bias: {movement_id}")
                movements.append(
                    {
                        "id": movement_id,
                        "categoryId": category_id,
                        "name": require_text(row[1], "movement name"),
                        "bias": bias,
                    }
                )
    if set(weeks_in) != set(WEEK_COUNTS):
        fail("weeks must be the 3, 4, 5, and 6 day shells")
    weeks = []
    for week_id, expected in WEEK_COUNTS.items():
        day_ids = text_list(weeks_in.get(week_id), "week days")
        if len(day_ids) != expected:
            fail(f"week day count does not match: {week_id}")
        days = []
        seen_days = set()
        for day_id in day_ids:
            if day_id not in DAY_LABELS:
                fail(f"day id has no label: {day_id}")
            if day_id in seen_days:
                fail(f"duplicate day: {day_id}")
            seen_days.add(day_id)
            days.append({"id": day_id, "label": DAY_LABELS[day_id], "blocks": []})
        weeks.append({"id": week_id, "dayCount": expected, "days": days})
    return {
        "muscles": muscles,
        "categories": categories,
        "weeks": weeks,
        "seedMovements": movements,
    }


def render(program):
    body = json.dumps(program, ensure_ascii=False, indent=2)
    return f"export const programSource = {body};\n"


def read_document(yaml):
    try:
        document = yaml.safe_load(SOURCE.read_text(encoding="utf-8"))
    except OSError:
        fail("could not read the worked program")
    except yaml.YAMLError:
        fail("worked program is not valid YAML")
    return document


def main():
    try:
        import yaml
    except ImportError:
        print("PyYAML is required.", file=sys.stderr)
        return 1
    text = render(build(read_document(yaml)))
    if "--check" in sys.argv[1:]:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.is_file() else ""
        if current != text:
            print("src/data/program.ts does not match the worked program", file=sys.stderr)
            return 1
        return 0
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(text, encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
