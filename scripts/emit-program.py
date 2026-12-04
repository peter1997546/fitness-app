#!/usr/bin/env python3

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs" / "program-design" / "example.yaml"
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


def label_for(labels, key, kind):
    value = labels.get(key)
    if not isinstance(value, str) or value == "":
        fail(f"{kind} has no label: {key}")
    return value


def build(document):
    root = require_mapping(document, "worked program")
    labels = require_mapping(root.get("labels"), "labels")
    catalog = require_mapping(root.get("catalog"), "catalog")
    weeks_in = require_list(root.get("weeks"), "weeks")

    categories = []
    seen_categories = set()
    slots = []
    seen_slots = set()
    movements = []
    seen_movements = set()

    for slot_id, entry_in in catalog.items():
        slot_name = require_text(slot_id, "slot id")
        entry = require_mapping(entry_in, slot_name)
        if slot_name in seen_slots:
            fail(f"duplicate slot: {slot_name}")
        seen_slots.add(slot_name)
        role = require_text(entry.get("role"), "role")
        if role not in {"compound", "isolation"}:
            fail(f"unknown role: {role}")
        category_id = require_text(entry.get("category"), "category")
        category_label = label_for(labels, category_id, "category")
        if category_id not in seen_categories:
            seen_categories.add(category_id)
            categories.append({"id": category_id, "label": category_label})
        slots.append(
            {
                "id": slot_name,
                "bucket": require_text(entry.get("bucket"), "bucket"),
                "role": role,
                "categoryId": category_id,
                "reps": require_pair(entry.get("reps"), "reps"),
                "rir": require_pair(entry.get("rir"), "rir"),
                "restSec": require_pair(entry.get("rest_sec"), "rest"),
            }
        )
        groups = [
            (text_list([entry.get("primary")], "primary"), "match"),
            (text_list(entry.get("alternates"), "alternates"), "match"),
            (text_list(entry.get("bias_alternates", []), "bias alternates"), "shifted"),
        ]
        for names, bias in groups:
            for movement_id in names:
                if movement_id in seen_movements:
                    fail(f"duplicate movement: {movement_id}")
                seen_movements.add(movement_id)
                movements.append(
                    {
                        "id": movement_id,
                        "categoryId": category_id,
                        "name": label_for(labels, movement_id, "movement"),
                        "bias": bias,
                    }
                )

    weeks = []
    seen_weeks = set()
    for week_in in weeks_in:
        week = require_mapping(week_in, "week")
        week_id = require_text(week.get("id"), "week id")
        if week_id not in WEEK_COUNTS:
            fail(f"unknown week: {week_id}")
        if week_id in seen_weeks:
            fail(f"duplicate week: {week_id}")
        seen_weeks.add(week_id)
        expected = WEEK_COUNTS[week_id]
        profile = require_mapping(week.get("profile"), "profile")
        if profile.get("days") != expected:
            fail(f"week day count does not match: {week_id}")
        days = []
        seen_days = set()
        for day_in in require_list(week.get("days"), "days"):
            day = require_mapping(day_in, "day")
            day_id = require_text(day.get("id"), "day id")
            if day_id not in DAY_LABELS:
                fail(f"day id has no label: {day_id}")
            if day_id in seen_days:
                fail(f"duplicate day: {day_id}")
            seen_days.add(day_id)
            blocks = []
            seen_day_slots = set()
            for assignment_in in require_list(day.get("assignments"), "assignments"):
                assignment = require_mapping(assignment_in, "assignment")
                slot_name = require_text(assignment.get("slot"), "assignment slot")
                if slot_name not in seen_slots:
                    fail(f"unknown slot: {slot_name}")
                if slot_name in seen_day_slots:
                    fail(f"duplicate slot on {day_id}: {slot_name}")
                seen_day_slots.add(slot_name)
                sets = assignment.get("sets")
                if isinstance(sets, bool) or not isinstance(sets, int) or sets < 1:
                    fail(f"sets are invalid: {slot_name}")
                blocks.append({"slotId": slot_name, "sets": sets})
            days.append({"id": day_id, "label": DAY_LABELS[day_id], "blocks": blocks})
        if len(days) != expected:
            fail(f"week day count does not match: {week_id}")
        weeks.append({"id": week_id, "dayCount": expected, "days": days})

    if seen_weeks != set(WEEK_COUNTS):
        fail("weeks must be the 3, 4, 5, and 6 day plans")

    return {
        "categories": categories,
        "slots": slots,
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
