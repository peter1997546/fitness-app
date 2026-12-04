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
SESSION_CAP = 20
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
    priority = set(profile["priority"])
    maintain = set(profile["maintain"])
    seen = {key: 0 for key in slots}
    bucket_days = {}
    for day in data["days"]:
        total = 0
        bucket_sets = {}
        last_role_index = {}
        priority_open = True
        for index, item in enumerate(day["assignments"]):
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
            if bucket in priority:
                if not priority_open:
                    raise CheckError(f"{day['id']}: priority slot after a non-priority slot")
            else:
                priority_open = False
            role = slot["role"]
            previous = last_role_index.get(bucket)
            if previous is not None and previous[0] == "isolation" and role == "compound":
                raise CheckError(f"{day['id']}: {bucket} isolation precedes compound")
            last_role_index[bucket] = (role, index)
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
        if len(alternates) < 2 or len(alternates) > 3:
            raise CheckError(f"{slot_id}: needs 2 or 3 alternates")
        if slot["primary"] in alternates:
            raise CheckError(f"{slot_id}: primary is listed as an alternate")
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
    week = yaml.safe_load((DOC / "example.yaml").read_text(encoding="utf-8"))
    problems.extend(week_problems(week))
    swapped = __import__("copy").deepcopy(week)
    first_day = swapped["days"][0]["assignments"]
    first_day[0], first_day[1] = first_day[1], first_day[0]
    if not any("isolation precedes compound" in item for item in week_problems(swapped)):
        problems.append("self-check: swapped order was accepted")
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        return 1
    buckets = {}
    for slot in week["slots"].values():
        buckets[slot["bucket"]] = buckets.get(slot["bucket"], 0) + slot["sets"]
    order = ", ".join(f"{name} {count}" for name, count in buckets.items())
    print(f"ok {len(sections)} sources, week {order}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
