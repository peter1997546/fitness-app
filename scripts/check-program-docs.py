#!/usr/bin/env python3
"""Check the program-design documents and the worked week."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOC = ROOT / "docs" / "program-design"
GRADED = ("model.md", "layers.md")
TOKEN = re.compile(r"\{(?:study|coach|mixed):([a-z0-9]+)\}|\{system\}")
KEY_IN_TOKEN = re.compile(r"\{(?:study|coach|mixed):([a-z0-9]+)\}")
HEADING = re.compile(r"^## ([a-z0-9]+)\s*$")

ROLE_REPS = {"compound": (5, 10), "isolation": (10, 20)}
ROLE_RIR = {"compound": (1, 3), "isolation": (1, 2)}
ROLE_REST = {"compound": (120, 180), "isolation": (60, 90)}
SESSION_CAP = 50
BUCKET_CAP = 10


class CheckError(Exception):
    pass


def graded_problems(name, text):
    problems = []
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if re.search(r"\d", line) and not TOKEN.search(line):
            problems.append(f"{name}:{number}: number without a grade")
    return problems


def source_index(text):
    sections = {}
    current = None
    body = []
    for raw in text.splitlines():
        match = HEADING.match(raw.strip())
        if match:
            if current is not None:
                sections[current] = "\n".join(body)
            current = match.group(1)
            body = []
            continue
        if current is not None:
            body.append(raw)
    if current is not None:
        sections[current] = "\n".join(body)
    problems = []
    for key, block in sections.items():
        if not re.search(r"^URL: https://\S+", block, re.M):
            problems.append(f"sources.md: {key} missing URL")
        if not re.search(r"^Supports: \S+", block, re.M):
            problems.append(f"sources.md: {key} missing Supports")
    return sections, problems


def citation_problems(docs_text, source_keys):
    used = set()
    problems = []
    for name, text in docs_text.items():
        for key in KEY_IN_TOKEN.findall(text):
            used.add(key)
            if key not in source_keys:
                problems.append(f"{name}: unknown source {key}")
    for key in sorted(source_keys - used):
        problems.append(f"sources.md: {key} is never cited")
    return problems


def _span(name, pair, low, high):
    if not isinstance(pair, list) or len(pair) != 2:
        raise CheckError(f"{name}: range must be two numbers")
    start, end = pair
    if not isinstance(start, int) or not isinstance(end, int):
        raise CheckError(f"{name}: range must be integers")
    if start < low or end > high or start > end:
        raise CheckError(f"{name}: {start}-{end} outside {low}-{high}")


def week_problems(data):
    problems = []
    try:
        _week_ok(data)
    except CheckError as exc:
        problems.append(str(exc))
    return problems


def _week_ok(data):
    if data.get("count") != "direct":
        raise CheckError("example: count is not direct")
    profile = data["profile"]
    if profile["days"] != len(data["days"]):
        raise CheckError("example: profile days differ from listed days")
    slots = data["slots"]
    priority_list = list(profile["priority"])
    priority = set(priority_list)
    maintain = set(profile["maintain"])
    seen = {key: 0 for key in slots}
    bucket_days = {}
    for day in data["days"]:
        total = 0
        bucket_sets = {}
        last_key = None
        for item in day["assignments"]:
            slot_id = item["slot"]
            if slot_id not in slots:
                raise CheckError(f"{day['id']}: unknown slot {slot_id}")
            slot = slots[slot_id]
            sets = item["sets"]
            if not isinstance(sets, int) or sets < 1:
                raise CheckError(f"{day['id']}: bad sets for {slot_id}")
            seen[slot_id] += sets
            total += sets
            bucket = slot["bucket"]
            bucket_sets[bucket] = bucket_sets.get(bucket, 0) + sets
            bucket_days.setdefault(bucket, set()).add(day["id"])
            allowed = {slot["primary"], *slot.get("alternates", []), *slot.get("bias_alternates", [])}
            if item["exercise"] not in allowed:
                raise CheckError(f"{day['id']}: {item['exercise']} is not in {slot_id}")
            if item["exercise"] == slot.get("category"):
                raise CheckError(f"{day['id']}: {slot_id} uses the category as the exercise")
            role = slot["role"]
            listed = priority_list.index(bucket) if bucket in priority_list else len(priority_list)
            key = (listed, 0 if role == "compound" else 1)
            if last_key is not None and key < last_key:
                if key[0] < last_key[0]:
                    raise CheckError(f"{day['id']}: priority slot after a non-priority slot")
                raise CheckError(f"{day['id']}: isolation precedes compound")
            last_key = key
        if total > SESSION_CAP:
            raise CheckError(f"{day['id']}: {total} sets over {SESSION_CAP}")
        for bucket, count in bucket_sets.items():
            if count > BUCKET_CAP:
                raise CheckError(f"{day['id']}: {bucket} has {count} sets")
    for slot_id, slot in slots.items():
        if seen[slot_id] != slot["sets"]:
            raise CheckError(f"{slot_id}: assigned {seen[slot_id]} of {slot['sets']}")
        role = slot["role"]
        _span(slot_id + " reps", slot["reps"], *ROLE_REPS[role])
        _span(slot_id + " rir", slot["rir"], *ROLE_RIR[role])
        _span(slot_id + " rest", slot["rest_sec"], *ROLE_REST[role])
        alternates = slot.get("alternates", [])
        bias = slot.get("bias_alternates", [])
        if len(alternates) < 2 or len(alternates) > 3:
            raise CheckError(f"{slot_id}: needs 2 or 3 alternates")
        if slot["primary"] in alternates:
            raise CheckError(f"{slot_id}: primary is listed as an alternate")
        category = slot.get("category")
        if not category:
            raise CheckError(f"{slot_id}: missing category")
        if category in {slot["primary"], *alternates, *bias}:
            raise CheckError(f"{slot_id}: category is listed as an exercise")
    for bucket in priority:
        if len(bucket_days.get(bucket, ())) < 2:
            raise CheckError(f"{bucket}: priority bucket appears fewer than 2 days")
    for bucket in maintain:
        if len(bucket_days.get(bucket, ())) < 1:
            raise CheckError(f"{bucket}: maintain bucket is missing")


def self_test():
    assert graded_problems("a.md", "# 第 1 層\n\n起點 10 組。 {system}\n") == []
    assert graded_problems("a.md", "起點 10 組。\n")
    sections, problems = source_index("## ab\n\nURL: https://example.com/a\n\nSupports: One claim.\n")
    assert problems == []
    assert "ab" in sections
    bad = {"slots": {}, "days": [], "count": "fractional", "profile": {"days": 0, "priority": [], "maintain": []}}
    assert week_problems(bad)


def main():
    self_test()
    try:
        import yaml
    except ImportError:
        print("PyYAML is required.", file=sys.stderr)
        return 1
    problems = []
    texts = {}
    for path in sorted(DOC.glob("*.md")):
        texts[path.name] = path.read_text(encoding="utf-8")
    for name in GRADED:
        problems.extend(graded_problems(name, texts[name]))
    sections, source_problems = source_index(texts["sources.md"])
    problems.extend(source_problems)
    problems.extend(citation_problems(texts, set(sections)))
    catalog = yaml.safe_load((DOC / "example.yaml").read_text(encoding="utf-8"))
    weeks = [expand_week(catalog, item) for item in catalog["weeks"]]
    lines = []
    for week in weeks:
        week_id = week["id"]
        problems.extend(f"{week_id}: {item}" for item in week_problems(week))
        problems.extend(f"{week_id}: {item}" for item in floor_problems(week))
        problems.extend(f"{week_id}: {item}" for item in spread_problems(week))
        buckets = {}
        for slot in week["slots"].values():
            buckets[slot["bucket"]] = buckets.get(slot["bucket"], 0) + slot["sets"]
        lines.append(week_id + " " + ", ".join(f"{name} {count}" for name, count in buckets.items()))
    problems.extend(display_problems(catalog, catalog["weeks"], texts["example.md"]))
    four = next(item for item in weeks if item["id"] == "four_day")
    swapped = __import__("copy").deepcopy(four)
    first_day = swapped["days"][0]["assignments"]
    first_day[0], first_day[1] = first_day[1], first_day[0]
    if not any("isolation precedes compound" in item for item in week_problems(swapped)):
        problems.append("self-check: swapped order was accepted")
    crossed = __import__("copy").deepcopy(four)
    lower = crossed["days"][1]["assignments"]
    hinge_at = next(index for index, item in enumerate(lower) if item["slot"] == "hinge")
    knee_at = next(index for index, item in enumerate(lower) if item["slot"] == "knee_extension")
    lower[hinge_at], lower[knee_at] = lower[knee_at], lower[hinge_at]
    if not any("isolation precedes compound" in item for item in week_problems(crossed)):
        problems.append("self-check: cross-bucket isolation was accepted")
    buried = __import__("copy").deepcopy(four)
    upper = buried["days"][0]["assignments"]
    upper.append(upper.pop(0))
    if not any("priority slot after a non-priority slot" in item for item in week_problems(buried)):
        problems.append("self-check: buried priority was accepted")
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        return 1
    print(f"ok {len(sections)} sources")
    for line in lines:
        print(line)
    return 0


FLOORS = {"lats": 10, "side_delts": 18, "rear_delts": 8, "glute_med": 4, "calves": 3}
CLOSED = {"front_delts", "glute_max"}


def expand_week(catalog, week):
    slots = {}
    for slot_id, sets in week["slots"].items():
        slot = dict(catalog["catalog"][slot_id])
        slot["sets"] = sets
        slots[slot_id] = slot
    return {
        "id": week["id"],
        "count": catalog["count"],
        "profile": week["profile"],
        "slots": slots,
        "days": week["days"],
    }


def floor_problems(week):
    totals = {}
    for slot in week["slots"].values():
        totals[slot["bucket"]] = totals.get(slot["bucket"], 0) + slot["sets"]
    problems = []
    for bucket, floor in FLOORS.items():
        if totals.get(bucket, 0) < floor:
            problems.append(f"{bucket} has {totals.get(bucket, 0)} sets, floor is {floor}")
    for bucket in CLOSED:
        if totals.get(bucket, 0):
            problems.append(f"{bucket} is booked")
    if totals.get("chest", 0) < 2 or totals.get("quads", 0) < 2 or totals.get("hamstrings", 0) < 2:
        problems.append("press or hip-extension work is missing, so a closed bucket was not earned")
    priority = set(week["profile"]["priority"])
    if "glute_med" not in priority and totals.get("glute_med", 0) >= 10:
        problems.append("glute med is at the trial dose while it is not a priority")
    if totals.get("lats", 0) >= 10 and totals.get("mid_back", 0) > 6:
        problems.append("open-elbow rows add a second back landmark on top of 10 lat sets")
    if totals.get("triceps", 0) >= 4:
        tri_slots = {slot_id for slot_id, slot in week["slots"].items() if slot["bucket"] == "triceps"}
        if "overhead_extension" not in tri_slots or "arms_down_extension" not in tri_slots:
            problems.append("triceps has 4 or more sets but only one elbow-extension slot")
    return problems


def slots_that_fit_every_day(week, bucket, prefix):
    day_count = sum(1 for day in week["days"] if str(day["id"]).startswith(prefix))
    minimum = 2 * day_count
    return {
        slot_id
        for slot_id, slot in week["slots"].items()
        if slot["bucket"] == bucket and slot["sets"] >= minimum
    }


def spread_problems(week):
    problems = []
    slot_count = {}
    for slot in week["slots"].values():
        slot_count[slot["bucket"]] = slot_count.get(slot["bucket"], 0) + 1
    for day in week["days"]:
        present = {}
        for item in day["assignments"]:
            present.setdefault(item["slot"], {"sets": 0, "exercise": item["exercise"]})
            present[item["slot"]]["sets"] += item["sets"]
        by_bucket = {}
        for slot_id, info in present.items():
            bucket = week["slots"][slot_id]["bucket"]
            by_bucket.setdefault(bucket, []).append((slot_id, info["sets"]))
        for bucket, rows in by_bucket.items():
            if slot_count.get(bucket, 0) < 2:
                continue
            ids = {slot_id for slot_id, _sets in rows}
            for slot_id, sets in rows:
                if sets >= 5 and len(ids) == 1:
                    problems.append(f"{day['id']}: {sets} sets of {slot_id} with the other {bucket} slot absent")
        day_id = day["id"]
        have = set(present)
        if day_id.startswith("pull"):
            needed = slots_that_fit_every_day(week, "lats", "pull")
            if not needed <= have:
                problems.append(f"{day_id}: pull day is missing a lat slot")
        if day_id.startswith("push"):
            needed = slots_that_fit_every_day(week, "chest", "push")
            if len(needed) >= 2 and not needed <= have:
                problems.append(f"{day_id}: push day is missing a chest slot")
    return problems


def display_problems(catalog, weeks, prose):
    labels = catalog.get("labels") or {}
    problems = []
    needed = {}
    for slot_id, slot in catalog["catalog"].items():
        category = slot.get("category")
        if not category:
            problems.append(f"{slot_id}: missing category")
            continue
        if category not in labels:
            problems.append(f"missing label for {category}")
        pool = {slot["primary"], *slot.get("alternates", []), *slot.get("bias_alternates", [])}
        if category in pool:
            problems.append(f"{slot_id}: category is listed as an exercise")
    for week in weeks:
        for day in week["days"]:
            for item in day["assignments"]:
                exercise = item["exercise"]
                if exercise not in labels:
                    problems.append(f"missing label for {exercise}")
                    continue
                category = catalog["catalog"][item["slot"]]["category"]
                pair = f"{labels[category]}，{labels[exercise]}"
                needed[pair] = needed.get(pair, 0) + 1
    for pair, count in needed.items():
        found = prose.count(pair)
        if found < count:
            problems.append(f"example.md shows {pair} {found} times, weeks use it {count}")
    return problems


if __name__ == "__main__":
    sys.exit(main())
