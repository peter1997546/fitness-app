#!/usr/bin/env python3

import copy
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DESIGN = ROOT / "docs" / "program-design"

IMPLEMENTS = ("barbell", "dumbbell", "kettlebell", "cable", "machine", "smith")
GOALS = {"hypertrophy", "strength", "general", "all"}
COVERAGE_GOALS = ("hypertrophy",)
STATUSES = {"untrained", "trained"}
GRADES = {
    "experimental",
    "practitioner-consensus",
    "contested",
    "preference",
    "unsupported",
    "product-constraint",
}
DISPOSITIONS = {"hard-rule", "forbidden", "tradeoff", "input"}
GRADE_FOR_DISPOSITION = {
    "hard-rule": {"experimental", "product-constraint"},
    "forbidden": {"experimental", "unsupported"},
    "tradeoff": {
        "experimental",
        "practitioner-consensus",
        "contested",
        "preference",
    },
    "input": {
        "experimental",
        "practitioner-consensus",
        "contested",
        "preference",
        "product-constraint",
    },
}
ACCESS = {"full-text", "abstract-only", "secondary"}
EDGES = {"practical-default", "experimental-bound"}
KEBAB = re.compile(r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$")
SNAKE = re.compile(r"^[a-z][a-z0-9]*(_[a-z0-9]+)*$")
LAYOUT = {
    "claims.yaml",
    "families.yaml",
    "bands.yaml",
    "tradeoffs.yaml",
    "coverage.yaml",
    "procedure.yaml",
    "explanation.md",
    "how-to-design-a-program.md",
    "reference.md",
    "arrangements.yaml",
    "examples",
}


@dataclass(frozen=True)
class Source:
    title: str
    year: int
    url: str
    access: str


@dataclass(frozen=True)
class Claim:
    id: str
    grade: str
    disposition: str
    goal: str
    number: str
    sources: tuple


@dataclass(frozen=True)
class Count:
    muscle: str
    halves: int
    claim: str | None


@dataclass(frozen=True)
class Family:
    id: str
    counts: tuple
    primary: frozenset
    secondary: frozenset


@dataclass(frozen=True)
class Band:
    goal: str
    status: str
    muscle: str
    low: int
    high: int
    edges: str
    claim: str


@dataclass(frozen=True)
class Window:
    goal: str
    kind: str
    low: int
    high: int
    edges: str
    claim: str


@dataclass(frozen=True)
class Cap:
    goal: str
    status: str
    max_direct_sets: int
    edges: str
    claim: str


@dataclass(frozen=True)
class GroupBand:
    goal: str
    status: str
    group: str
    muscles: tuple
    low: int
    high: int
    edges: str
    claim: str
    account: str = "sum"


@dataclass(frozen=True)
class SlotCap:
    goal: str
    max_sets: int
    min_sets: int
    edges: str
    claim: str


@dataclass(frozen=True)
class SessionTotal:
    goal: str
    max_sets: int
    edges: str
    claim: str


@dataclass(frozen=True)
class Expansion:
    min_days: int
    families: tuple
    muscles: tuple


@dataclass(frozen=True)
class SetFloor:
    min_days: int
    max_days: int
    min_sets: int
    families: tuple


@dataclass(frozen=True)
class Option:
    id: str
    min_days: int | None
    max_days: int | None


@dataclass(frozen=True)
class Tradeoff:
    id: str
    claim: str
    practical_default: str
    options: tuple
    binds_example: bool


@dataclass(frozen=True)
class Coverage:
    muscles: tuple
    families: tuple
    expansions: tuple
    floors: tuple


@dataclass(frozen=True)
class Step:
    id: str
    uses: tuple


@dataclass(frozen=True)
class Model:
    muscles: frozenset
    families: dict
    claims: dict
    bands: tuple
    windows: tuple
    caps: tuple
    group_bands: tuple
    slot_caps: tuple
    session_totals: tuple
    tradeoffs: tuple
    coverage: dict
    steps: tuple


@dataclass(frozen=True)
class Slot:
    day: int
    family: str
    sets: int
    reps_low: int
    reps_high: int
    rir: int


@dataclass(frozen=True)
class Example:
    name: str
    goal: str
    status: str
    days: int
    count_indirect: bool
    choices: dict
    slots: tuple


def _mapping(value, where, problems):
    if not isinstance(value, dict):
        problems.append(f"{where}: expected a mapping")
        return False
    return True


def _text(mapping, key, where, problems):
    value = mapping.get(key)
    if not isinstance(value, str) or not value.strip():
        problems.append(f"{where}: {key} must be non-empty text")
        return None
    return value.strip()


def _kebab(value, where, problems):
    if not isinstance(value, str) or KEBAB.fullmatch(value) is None:
        problems.append(f"{where}: id must be kebab-case")
        return None
    return value


def _extra(mapping, allowed, where, problems):
    for key in mapping:
        if key not in allowed:
            problems.append(f"{where}: unknown key {key}")


def _missing(mapping, required, where, problems):
    for key in required:
        if key not in mapping:
            problems.append(f"{where}: missing {key}")


def _halves(value, where, problems):
    if value == 1:
        return 2
    if value == 0.5:
        return 1
    problems.append(f"{where}: share must be 1 or 0.5")
    return None


def _year(value, where, problems):
    if isinstance(value, bool) or not isinstance(value, int):
        problems.append(f"{where}: year must be an integer")
        return None
    if value < 1950 or value > 2026:
        problems.append(f"{where}: year is outside 1950-2026")
        return None
    return value


def _https(value, where, problems, allow_example_urls):
    if not isinstance(value, str):
        problems.append(f"{where}: url must be text")
        return None
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc:
        problems.append(f"{where}: url must be https")
        return None
    if parsed.netloc == "example.com" and not allow_example_urls:
        problems.append(f"{where}: example.com is only for the self-test")
        return None
    return value


def _bounds(low, high, where, problems):
    if isinstance(low, bool) or isinstance(high, bool):
        problems.append(f"{where}: bounds must be integers")
        return None
    if not isinstance(low, int) or not isinstance(high, int):
        problems.append(f"{where}: bounds must be integers")
        return None
    if low < 0 or high < low:
        problems.append(f"{where}: low must be <= high")
        return None
    return low, high


def _number_mentions(number, low, high):
    found = {int(item) for item in re.findall(r"\d+", number)}
    return low in found and high in found


def _implement_hit(text):
    lowered = text.lower()
    return [word for word in IMPLEMENTS if word in lowered]


def parse_claims(data, problems, allow_example_urls):
    claims = []
    if not _mapping(data, "claims.yaml", problems):
        return claims
    _extra(data, {"claims"}, "claims.yaml", problems)
    rows = data.get("claims")
    if not isinstance(rows, list) or not rows:
        problems.append("claims.yaml: claims must be a non-empty list")
        return claims
    for index, row in enumerate(rows):
        where = f"claims[{index}]"
        if not _mapping(row, where, problems):
            continue
        _missing(
            row,
            {
                "id",
                "statement",
                "grade",
                "disposition",
                "goal",
                "population",
                "comparison",
                "measured",
                "number",
                "what_else",
                "bound",
                "falsifier",
                "sources",
            },
            where,
            problems,
        )
        allowed = {
            "id",
            "statement",
            "grade",
            "disposition",
            "goal",
            "population",
            "comparison",
            "measured",
            "number",
            "what_else",
            "bound",
            "falsifier",
            "sources",
            "constraint_note",
        }
        _extra(row, allowed, where, problems)
        claim_id = _kebab(row.get("id"), where, problems)
        for key in (
            "statement",
            "population",
            "comparison",
            "measured",
            "number",
            "what_else",
            "bound",
            "falsifier",
        ):
            _text(row, key, where, problems)
        grade = row.get("grade")
        disposition = row.get("disposition")
        goal = row.get("goal")
        if grade not in GRADES:
            problems.append(f"{where}: unknown grade")
        if disposition not in DISPOSITIONS:
            problems.append(f"{where}: unknown disposition")
        if goal not in GOALS:
            problems.append(f"{where}: unknown goal")
        if grade in GRADES and disposition in DISPOSITIONS:
            if grade not in GRADE_FOR_DISPOSITION[disposition]:
                problems.append(f"{where}: {grade} cannot be {disposition}")
        if grade == "product-constraint":
            _text(row, "constraint_note", where, problems)
        sources = []
        raw_sources = row.get("sources")
        if not isinstance(raw_sources, list):
            problems.append(f"{where}: sources must be a list")
        else:
            if grade == "experimental" and not raw_sources:
                problems.append(f"{where}: experimental claim needs a source")
            if grade == "product-constraint" and raw_sources:
                problems.append(f"{where}: product constraint has no paper source")
            if disposition == "hard-rule" and grade == "experimental" and not raw_sources:
                problems.append(f"{where}: hard rule needs a source")
            for source_index, source in enumerate(raw_sources):
                source_where = f"{where}.sources[{source_index}]"
                if not _mapping(source, source_where, problems):
                    continue
                _missing(
                    source,
                    {"title", "year", "url", "access"},
                    source_where,
                    problems,
                )
                _extra(source, {"title", "year", "url", "access"}, source_where, problems)
                title = _text(source, "title", source_where, problems)
                year = _year(source.get("year"), source_where, problems)
                url = _https(
                    source.get("url"),
                    source_where,
                    problems,
                    allow_example_urls,
                )
                access = source.get("access")
                if access not in ACCESS:
                    problems.append(f"{source_where}: unknown access")
                    continue
                if title and year and url:
                    sources.append(Source(title, year, url, access))
        if grade == "experimental" and sources:
            if not any(source.access != "secondary" for source in sources):
                problems.append(f"{where}: experimental claim needs a primary source")
        if (
            claim_id
            and grade in GRADES
            and disposition in DISPOSITIONS
            and goal in GOALS
        ):
            number = row.get("number")
            number_text = number.strip() if isinstance(number, str) else ""
            claims.append(
                Claim(claim_id, grade, disposition, goal, number_text, tuple(sources))
            )
    return claims


def parse_families(data, problems):
    muscles = []
    families = []
    if not _mapping(data, "families.yaml", problems):
        return muscles, families
    _extra(data, {"muscles", "families"}, "families.yaml", problems)
    raw_muscles = data.get("muscles")
    if not isinstance(raw_muscles, list) or not raw_muscles:
        problems.append("families.yaml: muscles must be a non-empty list")
    else:
        for index, row in enumerate(raw_muscles):
            where = f"muscles[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(row, {"id", "display"}, where, problems)
            _extra(row, {"id", "display"}, where, problems)
            muscle_id = _kebab(row.get("id"), where, problems)
            _text(row, "display", where, problems)
            if muscle_id:
                muscles.append(muscle_id)
    raw_families = data.get("families")
    if not isinstance(raw_families, list) or not raw_families:
        problems.append("families.yaml: families must be a non-empty list")
        return muscles, families
    for index, row in enumerate(raw_families):
        where = f"families[{index}]"
        if not _mapping(row, where, problems):
            continue
        _missing(
            row,
            {
                "id",
                "display",
                "joint_actions",
                "body_position",
                "primary_muscles",
                "secondary_muscles",
                "counts",
                "examples",
            },
            where,
            problems,
        )
        _extra(
            row,
            {
                "id",
                "display",
                "joint_actions",
                "body_position",
                "primary_muscles",
                "secondary_muscles",
                "counts",
                "examples",
            },
            where,
            problems,
        )
        family_id = _kebab(row.get("id"), where, problems)
        display = _text(row, "display", where, problems)
        identity = f"{row.get('id', '')} {row.get('display', '')}"
        for word in _implement_hit(identity):
            problems.append(f"{where}: identity names the implement {word}")
        actions = row.get("joint_actions")
        if not isinstance(actions, list) or not actions:
            problems.append(f"{where}: joint_actions must be a non-empty list")
        else:
            for action in actions:
                if not isinstance(action, str) or SNAKE.fullmatch(action) is None:
                    problems.append(f"{where}: bad joint action")
        _text(row, "body_position", where, problems)
        for key in ("primary_muscles", "secondary_muscles"):
            listed = row.get(key)
            if not isinstance(listed, list):
                problems.append(f"{where}: {key} must be a list")
        counts = []
        raw_counts = row.get("counts")
        if not isinstance(raw_counts, list) or not raw_counts:
            problems.append(f"{where}: counts must be a non-empty list")
        else:
            for count_index, count in enumerate(raw_counts):
                count_where = f"{where}.counts[{count_index}]"
                if not _mapping(count, count_where, problems):
                    continue
                _missing(count, {"muscle", "share"}, count_where, problems)
                _extra(count, {"muscle", "share", "claim"}, count_where, problems)
                muscle = _kebab(count.get("muscle"), count_where, problems)
                halves = _halves(count.get("share"), count_where, problems)
                claim = count.get("claim")
                if halves == 1:
                    if not isinstance(claim, str) or not claim.strip():
                        problems.append(f"{count_where}: indirect count needs a claim")
                        claim = None
                    else:
                        claim = _kebab(claim, count_where, problems)
                elif claim is not None:
                    problems.append(f"{count_where}: direct count has no claim")
                    claim = None
                if muscle and halves:
                    counts.append(Count(muscle, halves, claim))
        examples = row.get("examples")
        if not isinstance(examples, list) or len(examples) < 2:
            problems.append(f"{where}: examples need two members")
        else:
            cleaned = []
            for example in examples:
                if not isinstance(example, str) or not example.strip():
                    problems.append(f"{where}: example must be text")
                    continue
                cleaned.append(example.strip().lower())
            if len(set(cleaned)) < 2:
                problems.append(f"{where}: examples must differ")
        primary = _id_set(row.get("primary_muscles"), where, problems)
        secondary = _id_set(row.get("secondary_muscles"), where, problems)
        if family_id and display:
            families.append(Family(family_id, tuple(counts), primary, secondary))
    return muscles, families


def parse_bands(data, problems):
    bands = []
    windows = []
    caps = []
    if not _mapping(data, "bands.yaml", problems):
        return bands, windows, caps, [], [], []
    _extra(data, {"bands", "windows", "session_caps", "slot_caps", "session_totals", "group_bands"}, "bands.yaml", problems)
    raw_bands = data.get("bands")
    if not isinstance(raw_bands, list) or not raw_bands:
        problems.append("bands.yaml: bands must be a non-empty list")
    else:
        for index, row in enumerate(raw_bands):
            where = f"bands[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(
                row,
                {"goal", "status", "muscle", "low", "high", "edges", "claim"},
                where,
                problems,
            )
            _extra(
                row,
                {"goal", "status", "muscle", "low", "high", "edges", "claim"},
                where,
                problems,
            )
            goal = row.get("goal")
            status = row.get("status")
            muscle = _kebab(row.get("muscle"), where, problems)
            bounds = _bounds(row.get("low"), row.get("high"), where, problems)
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if status not in STATUSES:
                problems.append(f"{where}: unknown status")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            if muscle and bounds and claim and goal in COVERAGE_GOALS and status in STATUSES and edges in EDGES:
                bands.append(Band(goal, status, muscle, bounds[0], bounds[1], edges, claim))
    raw_windows = data.get("windows")
    if not isinstance(raw_windows, list) or not raw_windows:
        problems.append("bands.yaml: windows must be a non-empty list")
    else:
        for index, row in enumerate(raw_windows):
            where = f"windows[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(row, {"goal", "kind", "low", "high", "edges", "claim"}, where, problems)
            _extra(row, {"goal", "kind", "low", "high", "edges", "claim"}, where, problems)
            goal = row.get("goal")
            kind = row.get("kind")
            bounds = _bounds(row.get("low"), row.get("high"), where, problems)
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if kind not in {"reps", "rir"}:
                problems.append(f"{where}: kind must be reps or rir")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            if bounds and claim and goal in COVERAGE_GOALS and kind in {"reps", "rir"} and edges in EDGES:
                windows.append(Window(goal, kind, bounds[0], bounds[1], edges, claim))
    raw_caps = data.get("session_caps")
    if not isinstance(raw_caps, list) or not raw_caps:
        problems.append("bands.yaml: session_caps must be a non-empty list")
    else:
        for index, row in enumerate(raw_caps):
            where = f"session_caps[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(
                row,
                {"goal", "status", "max_direct_sets", "edges", "claim"},
                where,
                problems,
            )
            _extra(
                row,
                {"goal", "status", "max_direct_sets", "edges", "claim"},
                where,
                problems,
            )
            goal = row.get("goal")
            status = row.get("status")
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            amount = row.get("max_direct_sets")
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if status not in STATUSES:
                problems.append(f"{where}: unknown status")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            if isinstance(amount, bool) or not isinstance(amount, int) or amount < 1:
                problems.append(f"{where}: max_direct_sets must be a positive integer")
            elif claim and goal in COVERAGE_GOALS and status in STATUSES and edges in EDGES:
                caps.append(Cap(goal, status, amount, edges, claim))
    raw_slots = data.get("slot_caps")
    slot_caps = []
    if not isinstance(raw_slots, list) or not raw_slots:
        problems.append("bands.yaml: slot_caps must be a non-empty list")
    else:
        for index, row in enumerate(raw_slots):
            where = f"slot_caps[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(row, {"goal", "max_sets", "edges", "claim"}, where, problems)
            _extra(row, {"goal", "max_sets", "min_sets", "edges", "claim"}, where, problems)
            goal = row.get("goal")
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            amount = row.get("max_sets")
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            minimum = row.get("min_sets", 1)
            if isinstance(amount, bool) or not isinstance(amount, int) or amount < 1:
                problems.append(f"{where}: max_sets must be a positive integer")
                amount = None
            if isinstance(minimum, bool) or not isinstance(minimum, int) or minimum < 1:
                problems.append(f"{where}: min_sets must be a positive integer")
                minimum = None
            elif amount is not None and minimum > amount:
                problems.append(f"{where}: min_sets is above max_sets")
            if claim and goal in COVERAGE_GOALS and edges in EDGES and amount and minimum:
                slot_caps.append(SlotCap(goal, amount, minimum, edges, claim))
    raw_totals = data.get("session_totals")
    session_totals = []
    if not isinstance(raw_totals, list) or not raw_totals:
        problems.append("bands.yaml: session_totals must be a non-empty list")
    else:
        for index, row in enumerate(raw_totals):
            where = f"session_totals[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(row, {"goal", "max_sets", "edges", "claim"}, where, problems)
            _extra(row, {"goal", "max_sets", "edges", "claim"}, where, problems)
            goal = row.get("goal")
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            amount = row.get("max_sets")
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            if isinstance(amount, bool) or not isinstance(amount, int) or amount < 1:
                problems.append(f"{where}: max_sets must be a positive integer")
            elif claim and goal in COVERAGE_GOALS and edges in EDGES:
                session_totals.append(SessionTotal(goal, amount, edges, claim))
    raw_groups = data.get("group_bands", [])
    group_bands = []
    if not isinstance(raw_groups, list):
        problems.append("bands.yaml: group_bands must be a list")
    else:
        for index, row in enumerate(raw_groups):
            where = f"group_bands[{index}]"
            if not _mapping(row, where, problems):
                continue
            _missing(row, {"goal", "status", "group", "muscles", "low", "high", "edges", "claim"}, where, problems)
            _extra(row, {"goal", "status", "group", "muscles", "low", "high", "edges", "claim", "account"}, where, problems)
            goal = row.get("goal")
            status = row.get("status")
            edges = row.get("edges")
            claim = _kebab(row.get("claim"), where, problems)
            group = _kebab(row.get("group"), where, problems)
            bounds = _bounds(row.get("low"), row.get("high"), where, problems)
            muscles = row.get("muscles")
            muscle_ids = []
            if not isinstance(muscles, list) or not muscles:
                problems.append(f"{where}: muscles must be a non-empty list")
            else:
                for muscle in muscles:
                    muscle_id = _kebab(muscle, where, problems)
                    if muscle_id:
                        muscle_ids.append(muscle_id)
            if goal not in COVERAGE_GOALS:
                problems.append(f"{where}: unknown goal")
            if status not in STATUSES:
                problems.append(f"{where}: unknown status")
            if edges not in EDGES:
                problems.append(f"{where}: unknown edges")
            account = row.get("account", "sum")
            if account not in {"sum", "once"}:
                problems.append(f"{where}: account must be sum or once")
                account = ""
            if bounds and claim and group and muscle_ids and account and goal in COVERAGE_GOALS and status in STATUSES and edges in EDGES:
                group_bands.append(GroupBand(goal, status, group, tuple(muscle_ids), bounds[0], bounds[1], edges, claim, account))
    return bands, windows, caps, slot_caps, session_totals, group_bands


def parse_tradeoffs(data, problems):
    tradeoffs = []
    if not _mapping(data, "tradeoffs.yaml", problems):
        return tradeoffs
    _extra(data, {"tradeoffs"}, "tradeoffs.yaml", problems)
    rows = data.get("tradeoffs")
    if not isinstance(rows, list) or not rows:
        problems.append("tradeoffs.yaml: tradeoffs must be a non-empty list")
        return tradeoffs
    for index, row in enumerate(rows):
        where = f"tradeoffs[{index}]"
        if not _mapping(row, where, problems):
            continue
        _missing(
            row,
            {"id", "claim", "practical_default", "binds_example", "options"},
            where,
            problems,
        )
        _extra(
            row,
            {"id", "claim", "practical_default", "binds_example", "options"},
            where,
            problems,
        )
        tradeoff_id = _kebab(row.get("id"), where, problems)
        claim = _kebab(row.get("claim"), where, problems)
        default = _kebab(row.get("practical_default"), where, problems)
        binds = row.get("binds_example")
        if not isinstance(binds, bool):
            problems.append(f"{where}: binds_example must be a boolean")
            binds = False
        options = []
        raw_options = row.get("options")
        if not isinstance(raw_options, list) or len(raw_options) < 2:
            problems.append(f"{where}: options need two entries")
        else:
            for option_index, option in enumerate(raw_options):
                option_where = f"{where}.options[{option_index}]"
                if not _mapping(option, option_where, problems):
                    continue
                _missing(option, {"id", "improves", "costs"}, option_where, problems)
                _extra(
                    option,
                    {"id", "improves", "costs", "min_days", "max_days"},
                    option_where,
                    problems,
                )
                option_id = _kebab(option.get("id"), option_where, problems)
                improves = _text(option, "improves", option_where, problems)
                costs = _text(option, "costs", option_where, problems)
                if improves and costs and improves == costs:
                    problems.append(f"{option_where}: improves and costs must differ")
                min_days = option.get("min_days")
                max_days = option.get("max_days")
                if (min_days is None) != (max_days is None):
                    problems.append(f"{option_where}: day bounds must come as a pair")
                    min_days = None
                    max_days = None
                if min_days is not None:
                    bounds = _bounds(min_days, max_days, option_where, problems)
                    if bounds is None or bounds[0] < 1 or bounds[1] > 7:
                        problems.append(f"{option_where}: day bounds must be inside 1-7")
                        min_days = None
                        max_days = None
                    else:
                        min_days, max_days = bounds
                if option_id:
                    options.append(Option(option_id, min_days, max_days))
        if tradeoff_id and claim and default and isinstance(row.get("binds_example"), bool):
            tradeoffs.append(
                Tradeoff(tradeoff_id, claim, default, tuple(options), binds)
            )
    return tradeoffs


def _family_floor(floors, days, family_id):
    matched = [
        floor.min_sets
        for floor in floors
        if floor.min_days <= days <= floor.max_days
        and (not floor.families or family_id in floor.families)
    ]
    if not matched:
        return 0
    return max(matched)


def _expansions(rows, where, problems):
    found = []
    if rows is None:
        return found
    if not isinstance(rows, list):
        problems.append(f"{where}: expansions must be a list")
        return found
    for index, row in enumerate(rows):
        item_where = f"{where}.expansions[{index}]"
        if not _mapping(row, item_where, problems):
            continue
        _missing(row, {"min_days", "families"}, item_where, problems)
        _extra(row, {"min_days", "families", "muscles"}, item_where, problems)
        min_days = row.get("min_days")
        families = row.get("families")
        if isinstance(min_days, bool) or not isinstance(min_days, int) or min_days < 1:
            problems.append(f"{item_where}: min_days must be a positive integer")
            continue
        if not isinstance(families, list) or not families:
            problems.append(f"{item_where}: families must be a non-empty list")
            continue
        family_ids = []
        for family in families:
            family_id = _kebab(family, item_where, problems)
            if family_id:
                family_ids.append(family_id)
        muscle_ids = []
        muscles = row.get("muscles", [])
        if not isinstance(muscles, list):
            problems.append(f"{item_where}: muscles must be a list")
            continue
        for muscle in muscles:
            muscle_id = _kebab(muscle, item_where, problems)
            if muscle_id:
                muscle_ids.append(muscle_id)
        if family_ids:
            found.append(Expansion(min_days, tuple(family_ids), tuple(muscle_ids)))
    return found


def _set_floors(rows, where, problems):
    found = []
    if rows is None:
        return found
    if not isinstance(rows, list):
        problems.append(f"{where}: set_floors must be a list")
        return found
    for index, row in enumerate(rows):
        item_where = f"{where}.set_floors[{index}]"
        if not _mapping(row, item_where, problems):
            continue
        _missing(row, {"min_sets"}, item_where, problems)
        _extra(row, {"min_days", "max_days", "min_sets", "families"}, item_where, problems)
        min_days = row.get("min_days", 1)
        max_days = row.get("max_days", 6)
        min_sets = row.get("min_sets")
        if isinstance(min_days, bool) or not isinstance(min_days, int) or min_days < 1:
            problems.append(f"{item_where}: min_days must be a positive integer")
            continue
        if isinstance(max_days, bool) or not isinstance(max_days, int) or max_days < min_days:
            problems.append(f"{item_where}: max_days must be at least min_days")
            continue
        if isinstance(min_sets, bool) or not isinstance(min_sets, int) or min_sets < 1:
            problems.append(f"{item_where}: min_sets must be a positive integer")
            continue
        family_ids = []
        families = row.get("families", [])
        if not isinstance(families, list):
            problems.append(f"{item_where}: families must be a list")
            continue
        for family in families:
            family_id = _kebab(family, item_where, problems)
            if family_id:
                family_ids.append(family_id)
        found.append(SetFloor(min_days, max_days, min_sets, tuple(family_ids)))
    return found


def parse_coverage(data, problems):
    coverage = {}
    if not _mapping(data, "coverage.yaml", problems):
        return coverage
    _extra(data, {"coverage"}, "coverage.yaml", problems)
    rows = data.get("coverage")
    if not isinstance(rows, list) or not rows:
        problems.append("coverage.yaml: coverage must be a non-empty list")
        return coverage
    for index, row in enumerate(rows):
        where = f"coverage[{index}]"
        if not _mapping(row, where, problems):
            continue
        _missing(row, {"goal", "muscles", "families"}, where, problems)
        _extra(row, {"goal", "muscles", "families", "expansions", "set_floors"}, where, problems)
        goal = row.get("goal")
        if goal not in COVERAGE_GOALS:
            problems.append(f"{where}: unknown goal")
            continue
        muscles = row.get("muscles")
        families = row.get("families")
        if not isinstance(muscles, list) or not muscles:
            problems.append(f"{where}: muscles must be a non-empty list")
            continue
        if not isinstance(families, list):
            problems.append(f"{where}: families must be a list")
            continue
        muscle_ids = []
        family_ids = []
        for muscle in muscles:
            muscle_id = _kebab(muscle, where, problems)
            if muscle_id:
                muscle_ids.append(muscle_id)
        for family in families:
            family_id = _kebab(family, where, problems)
            if family_id:
                family_ids.append(family_id)
        expansions = _expansions(row.get("expansions", []), where, problems)
        floors = _set_floors(row.get("set_floors", []), where, problems)
        coverage[goal] = Coverage(tuple(muscle_ids), tuple(family_ids), tuple(expansions), tuple(floors))
    return coverage


def parse_steps(data, problems):
    steps = []
    if not _mapping(data, "procedure.yaml", problems):
        return steps
    _extra(data, {"steps"}, "procedure.yaml", problems)
    rows = data.get("steps")
    if not isinstance(rows, list) or not rows:
        problems.append("procedure.yaml: steps must be a non-empty list")
        return steps
    for index, row in enumerate(rows):
        where = f"steps[{index}]"
        if not _mapping(row, where, problems):
            continue
        _missing(row, {"id", "uses"}, where, problems)
        _extra(row, {"id", "uses"}, where, problems)
        step_id = _kebab(row.get("id"), where, problems)
        uses = row.get("uses")
        claim_ids = []
        if not isinstance(uses, list):
            problems.append(f"{where}: uses must be a list")
        else:
            for claim in uses:
                claim_id = _kebab(claim, where, problems)
                if claim_id:
                    claim_ids.append(claim_id)
        if step_id:
            steps.append(Step(step_id, tuple(claim_ids)))
    return steps


def parse_example(data, name, problems):
    where = name
    if not _mapping(data, where, problems):
        return None
    _missing(
        data,
        {"goal", "status", "days", "count_indirect", "choices", "slots"},
        where,
        problems,
    )
    _extra(
        data,
        {"goal", "status", "days", "count_indirect", "choices", "slots"},
        where,
        problems,
    )
    goal = data.get("goal")
    status = data.get("status")
    days = data.get("days")
    indirect = data.get("count_indirect")
    if goal not in COVERAGE_GOALS:
        problems.append(f"{where}: unknown goal")
    if status not in STATUSES:
        problems.append(f"{where}: unknown status")
    if isinstance(days, bool) or not isinstance(days, int) or days < 1 or days > 7:
        problems.append(f"{where}: days must be 1-7")
        days = None
    if not isinstance(indirect, bool):
        problems.append(f"{where}: count_indirect must be a boolean")
    choices = {}
    raw_choices = data.get("choices")
    if not isinstance(raw_choices, dict) or not raw_choices:
        problems.append(f"{where}: choices must be a mapping")
    else:
        for key, value in raw_choices.items():
            choice_id = _kebab(key, f"{where}.choices", problems)
            option_id = _kebab(value, f"{where}.choices", problems)
            if choice_id and option_id:
                choices[choice_id] = option_id
    slots = []
    raw_slots = data.get("slots")
    if not isinstance(raw_slots, list) or not raw_slots:
        problems.append(f"{where}: slots must be a non-empty list")
    else:
        for index, row in enumerate(raw_slots):
            slot_where = f"{where}.slots[{index}]"
            if not _mapping(row, slot_where, problems):
                continue
            _missing(
                row,
                {"day", "family", "sets", "reps_low", "reps_high", "rir"},
                slot_where,
                problems,
            )
            _extra(
                row,
                {"day", "family", "sets", "reps_low", "reps_high", "rir"},
                slot_where,
                problems,
            )
            family = _kebab(row.get("family"), slot_where, problems)
            day = row.get("day")
            sets = row.get("sets")
            reps_low = row.get("reps_low")
            reps_high = row.get("reps_high")
            rir = row.get("rir")
            numbers = {
                "day": day,
                "sets": sets,
                "reps_low": reps_low,
                "reps_high": reps_high,
                "rir": rir,
            }
            bad_number = False
            for key, value in numbers.items():
                if isinstance(value, bool) or not isinstance(value, int):
                    problems.append(f"{slot_where}: {key} must be an integer")
                    bad_number = True
            if bad_number or family is None or days is None:
                continue
            if day < 1 or day > days:
                problems.append(f"{slot_where}: day is outside the week")
            if sets < 1:
                problems.append(f"{slot_where}: sets must be positive")
            if reps_low < 1 or reps_high < reps_low:
                problems.append(f"{slot_where}: rep range is inverted")
            if rir < 0:
                problems.append(f"{slot_where}: rir must be >= 0")
            slots.append(Slot(day, family, sets, reps_low, reps_high, rir))
    if (
        goal in COVERAGE_GOALS
        and status in STATUSES
        and isinstance(days, int)
        and isinstance(indirect, bool)
        and slots
    ):
        return Example(name, goal, status, days, indirect, choices, tuple(slots))
    return None


def _id_set(value, where, problems):
    found = set()
    if not isinstance(value, list):
        return frozenset()
    for item in value:
        item_id = _kebab(item, where, problems)
        if item_id:
            found.add(item_id)
    return frozenset(found)


def _duplicates(ids, label, problems):
    seen = set()
    for item in ids:
        if item in seen:
            problems.append(f"duplicate {label} {item}")
        seen.add(item)


def link_model(muscles, families, claims, bands, windows, caps, slot_caps, session_totals, group_bands, tradeoffs, coverage, steps, problems, require_all_goals):
    muscle_set = set(muscles)
    _duplicates(muscles, "muscle", problems)
    _duplicates([family.id for family in families], "family", problems)
    _duplicates([claim.id for claim in claims], "claim", problems)
    _duplicates([tradeoff.id for tradeoff in tradeoffs], "tradeoff", problems)
    _duplicates([step.id for step in steps], "step", problems)
    claim_by_id = {}
    for claim in claims:
        claim_by_id.setdefault(claim.id, claim)
    family_by_id = {}
    for family in families:
        family_by_id.setdefault(family.id, family)
        direct = set()
        indirect = set()
        for count in family.counts:
            if count.muscle not in muscle_set:
                problems.append(f"{family.id}: unknown muscle {count.muscle}")
            if count.halves == 1:
                indirect.add(count.muscle)
                if count.claim not in claim_by_id:
                    problems.append(f"{family.id}: unknown fractional claim")
                else:
                    grade = claim_by_id[count.claim].grade
                    if grade == "unsupported":
                        problems.append(f"{family.id}: fractional claim is unsupported")
            if count.halves == 2:
                direct.add(count.muscle)
        if not direct:
            problems.append(f"{family.id}: needs a direct muscle")
        if family.primary != direct:
            problems.append(f"{family.id}: primary muscles must match direct counts")
        if family.secondary != indirect:
            problems.append(f"{family.id}: secondary muscles must match indirect counts")
    required_secondary = {
        "horizontal-press": {"triceps-lateral"},
        "incline-press": {"triceps-lateral"},
        "vertical-press": {"triceps-lateral", "side-delts"},
        "vertical-pull": {"biceps"},
        "horizontal-row": {"biceps", "rear-delts"},
        "partial-shoulder-extension": {"biceps"},
        "full-shoulder-extension": {"mid-chest"},
    }
    for family_id, muscles_needed in required_secondary.items():
        family = family_by_id.get(family_id)
        if family is None:
            continue
        missing = sorted(muscles_needed - family.secondary)
        for muscle in missing:
            problems.append(f"{family_id}: missing secondary {muscle}")
    chest_regions = {"upper-chest", "mid-chest", "lower-chest"}
    for family in families:
        if not (family.primary & chest_regions):
            continue
        counted = {count.muscle for count in family.counts if count.muscle in chest_regions}
        missing_regions = sorted(chest_regions - counted)
        if missing_regions:
            problems.append(
                f"{family.id}: chest bias omits {', '.join(missing_regions)}"
            )
    if require_all_goals:
        missing_goals = [goal for goal in COVERAGE_GOALS if goal not in coverage]
        for goal in missing_goals:
            problems.append(f"coverage missing {goal}")
    for goal, covered in coverage.items():
        for muscle in covered.muscles:
            if muscle not in muscle_set:
                problems.append(f"coverage {goal}: unknown muscle {muscle}")
            else:
                owners = [
                    family.id
                    for family in families
                    if any(count.muscle == muscle and count.halves == 2 for count in family.counts)
                ]
                if not owners:
                    problems.append(f"coverage {goal}: no family trains {muscle}")
        for family_id in covered.families:
            if family_id not in family_by_id:
                problems.append(f"coverage {goal}: unknown family {family_id}")
        for status in STATUSES:
            matches = [
                band
                for band in bands
                if band.goal == goal and band.status == status
            ]
            for muscle in covered.muscles:
                found = [band for band in matches if band.muscle == muscle]
                if len(found) != 1:
                    problems.append(f"band {goal} {status} {muscle}: need exactly one")
            cap_found = [cap for cap in caps if cap.goal == goal and cap.status == status]
            if len(cap_found) != 1:
                problems.append(f"session cap {goal} {status}: need exactly one")
        slot_found = [item for item in slot_caps if item.goal == goal]
        if len(slot_found) != 1:
            problems.append(f"slot cap {goal}: need exactly one")
        total_found = [item for item in session_totals if item.goal == goal]
        if len(total_found) != 1:
            problems.append(f"session total {goal}: need exactly one")
        for kind in ("reps", "rir"):
            found = [window for window in windows if window.goal == goal and window.kind == kind]
            if len(found) != 1:
                problems.append(f"window {goal} {kind}: need exactly one")
    for band in bands:
        _bound_claim(band.claim, band.edges, band.low, band.high, claim_by_id, f"band {band.muscle}", problems)
    for window in windows:
        _bound_claim(window.claim, window.edges, window.low, window.high, claim_by_id, f"window {window.kind}", problems)
    for cap in caps:
        _bound_claim(cap.claim, cap.edges, cap.max_direct_sets, cap.max_direct_sets, claim_by_id, "session cap", problems)
    for slot_cap in slot_caps:
        _bound_claim(slot_cap.claim, slot_cap.edges, slot_cap.max_sets, slot_cap.max_sets, claim_by_id, "slot cap", problems)
    for total in session_totals:
        _bound_claim(total.claim, total.edges, total.max_sets, total.max_sets, claim_by_id, "session total", problems)
    tradeoff_claims = set()
    for tradeoff in tradeoffs:
        tradeoff_claims.add(tradeoff.claim)
        claim = claim_by_id.get(tradeoff.claim)
        if claim is None:
            problems.append(f"{tradeoff.id}: unknown claim")
        elif claim.disposition != "tradeoff":
            problems.append(f"{tradeoff.id}: claim is not a tradeoff")
        option_ids = [option.id for option in tradeoff.options]
        _duplicates(option_ids, f"option in {tradeoff.id}", problems)
        if tradeoff.practical_default not in option_ids:
            problems.append(f"{tradeoff.id}: practical default is not an option")
    for claim in claims:
        if claim.disposition == "tradeoff" and claim.id not in tradeoff_claims:
            problems.append(f"{claim.id}: tradeoff claim has no options")
    used = {claim_id for step in steps for claim_id in step.uses}
    for claim in claims:
        if claim.disposition in {"hard-rule", "forbidden", "input"} and claim.id not in used:
            problems.append(f"{claim.id}: procedure never uses it")
        if claim.id in used and claim.id not in claim_by_id:
            problems.append(f"procedure uses unknown claim {claim.id}")
    for step in steps:
        for claim_id in step.uses:
            if claim_id not in claim_by_id:
                problems.append(f"{step.id}: unknown claim {claim_id}")
    if problems:
        return None
    return Model(
        frozenset(muscle_set),
        family_by_id,
        claim_by_id,
        tuple(bands),
        tuple(windows),
        tuple(caps),
        tuple(group_bands),
        tuple(slot_caps),
        tuple(session_totals),
        tuple(tradeoffs),
        coverage,
        tuple(steps),
    )


def _bound_claim(claim_id, edges, low, high, claim_by_id, where, problems):
    claim = claim_by_id.get(claim_id)
    if claim is None:
        problems.append(f"{where}: unknown claim")
        return
    if claim.disposition == "forbidden":
        problems.append(f"{where}: uses a forbidden claim")
    if edges == "experimental-bound":
        if claim.grade != "experimental":
            problems.append(f"{where}: experimental bound needs experimental grade")
        elif not _number_mentions(claim.number, low, high):
            problems.append(f"{where}: claim number does not contain the bounds")


def _group_sets(group, example, model, members, weekly):
    if group.account != "once":
        return sum(weekly[muscle] / 2 for muscle in members)
    member_set = set(members)
    total = 0
    for slot in example.slots:
        family = model.families.get(slot.family)
        if family is None:
            continue
        shares = []
        for count in family.counts:
            if count.muscle not in member_set:
                continue
            if count.halves == 2:
                shares.append(1)
            elif example.count_indirect and count.halves == 1:
                shares.append(0.5)
        if shares:
            total += slot.sets * max(shares)
    return total


def example_problems(model, example):
    problems = []
    covered = model.coverage.get(example.goal)
    if covered is None:
        problems.append(f"{example.name}: goal has no coverage")
        return problems
    for tradeoff in model.tradeoffs:
        if not tradeoff.binds_example:
            continue
        chosen = example.choices.get(tradeoff.id)
        option_ids = {option.id for option in tradeoff.options}
        if chosen is None:
            problems.append(f"{example.name}: missing choice {tradeoff.id}")
        elif chosen not in option_ids:
            problems.append(f"{example.name}: {tradeoff.id} has unknown option")
    unknown_choices = set(example.choices) - {tradeoff.id for tradeoff in model.tradeoffs}
    for choice in sorted(unknown_choices):
        problems.append(f"{example.name}: unknown choice {choice}")
    windows = {
        window.kind: window
        for window in model.windows
        if window.goal == example.goal
    }
    cap = next(
        (item for item in model.caps if item.goal == example.goal and item.status == example.status),
        None,
    )
    if cap is None:
        problems.append(f"{example.name}: missing session cap")
    applicable = set(covered.muscles)
    for expansion in covered.expansions:
        if example.days >= expansion.min_days:
            applicable.update(expansion.muscles)
    if not example.count_indirect:
        problems.append(f"{example.name}: secondary muscles must be counted")
    direct_days = {muscle: set() for muscle in applicable}
    direct_session = {}
    family_day = {}
    weekly = {muscle: 0 for muscle in model.muscles}
    slot_cap = next((item for item in model.slot_caps if item.goal == example.goal), None)
    if slot_cap is None:
        problems.append(f"{example.name}: missing slot cap")
    for slot in example.slots:
        family = model.families.get(slot.family)
        if family is None:
            problems.append(f"{example.name}: unknown family {slot.family}")
            continue
        rep_window = windows.get("reps")
        rir_window = windows.get("rir")
        if rep_window and (
            slot.reps_low < rep_window.low or slot.reps_high > rep_window.high
        ):
            problems.append(f"{example.name}: {slot.family} leaves the rep window")
        if rir_window and (slot.rir < rir_window.low or slot.rir > rir_window.high):
            problems.append(f"{example.name}: {slot.family} leaves the RIR window")
        for count in family.counts:
            if count.halves == 2:
                direct_session[(slot.day, count.muscle)] = (
                    direct_session.get((slot.day, count.muscle), 0) + slot.sets
                )
                if count.muscle in direct_days:
                    direct_days[count.muscle].add(slot.day)
                weekly[count.muscle] += slot.sets * 2
            elif example.count_indirect and count.halves == 1:
                direct_session[(slot.day, count.muscle)] = (
                    direct_session.get((slot.day, count.muscle), 0) + (slot.sets / 2)
                )
                weekly[count.muscle] += slot.sets
        family_day[(slot.day, slot.family)] = family_day.get((slot.day, slot.family), 0) + slot.sets
    if slot_cap is not None:
        for (day, family_id), sets in family_day.items():
            if sets > slot_cap.max_sets:
                problems.append(
                    f"{example.name}: day {day} {family_id} exceeds the slot cap"
                )
            if sets < slot_cap.min_sets:
                problems.append(
                    f"{example.name}: day {day} {family_id} is below the slot floor"
                )
    day_sets = {}
    for (day, _family_id), sets in family_day.items():
        day_sets[day] = day_sets.get(day, 0) + sets
    session_total = next((item for item in model.session_totals if item.goal == example.goal), None)
    if session_total is None:
        problems.append(f"{example.name}: missing session total")
    else:
        for day, sets in day_sets.items():
            if sets > session_total.max_sets:
                problems.append(
                    f"{example.name}: day {day} has {sets} sets above the session total"
                )
    if cap is not None:
        for (day, muscle), sets in direct_session.items():
            if sets > cap.max_direct_sets:
                problems.append(
                    f"{example.name}: day {day} {muscle} exceeds the session cap"
                )
    for tradeoff in model.tradeoffs:
        if not tradeoff.binds_example:
            continue
        chosen = example.choices.get(tradeoff.id)
        option = next((item for item in tradeoff.options if item.id == chosen), None)
        if option is None or option.min_days is None:
            continue
        for muscle, days in direct_days.items():
            count = len(days)
            if count < option.min_days or count > option.max_days:
                problems.append(
                    f"{example.name}: {muscle} is on {count} days under {tradeoff.id}"
                )
    for muscle in sorted(applicable):
        band = next(
            (
                item
                for item in model.bands
                if item.goal == example.goal
                and item.status == example.status
                and item.muscle == muscle
            ),
            None,
        )
        if band is None:
            continue
        total = weekly[muscle] / 2
        low = band.low
        if example.status == "trained" and example.days <= 3:
            low = min(band.low, 4)
        if total < low or total > band.high:
            problems.append(
                f"{example.name}: {muscle} weekly sets {total} outside {band.low}-{band.high}"
            )
    for group in model.group_bands:
        if group.goal != example.goal or group.status != example.status:
            continue
        members = [muscle for muscle in group.muscles if muscle in applicable]
        if not members:
            continue
        total = _group_sets(group, example, model, members, weekly)
        if total < group.low or total > group.high:
            problems.append(
                f"{example.name}: {group.group} weekly sets {total} outside {group.low}-{group.high}"
            )
    required = set(covered.families)
    for expansion in covered.expansions:
        if example.days >= expansion.min_days:
            required.update(expansion.families)
    for family_id in sorted(required):
        total = sum(
            sets for (_day, slot_family), sets in family_day.items() if slot_family == family_id
        )
        if total == 0:
            problems.append(f"{example.name}: missing required family {family_id}")
            continue
        floor = _family_floor(covered.floors, example.days, family_id)
        if floor and total < floor:
            problems.append(
                f"{example.name}: {family_id} weekly sets {total} below {floor}"
            )
    return problems


def document_problems(model, explanation, how_to):
    problems = []
    for claim_id in model.claims:
        if claim_id not in explanation:
            problems.append(f"explanation.md: missing {claim_id}")
    for tradeoff in model.tradeoffs:
        if tradeoff.id not in explanation:
            problems.append(f"explanation.md: missing {tradeoff.id}")
    for step in model.steps:
        if step.id not in how_to:
            problems.append(f"how-to-design-a-program.md: missing {step.id}")
    return problems


def evaluate(parts, examples, docs, allow_example_urls, require_all_goals):
    problems = []
    claims = parse_claims(parts["claims"], problems, allow_example_urls)
    muscles, families = parse_families(parts["families"], problems)
    bands, windows, caps, slot_caps, session_totals, group_bands = parse_bands(parts["bands"], problems)
    tradeoffs = parse_tradeoffs(parts["tradeoffs"], problems)
    coverage = parse_coverage(parts["coverage"], problems)
    steps = parse_steps(parts["steps"], problems)
    parsed_examples = []
    for name, data in examples:
        parsed = parse_example(data, name, problems)
        if parsed is not None:
            parsed_examples.append(parsed)
    model = link_model(
        muscles,
        families,
        claims,
        bands,
        windows,
        caps,
        slot_caps,
        session_totals,
        group_bands,
        tradeoffs,
        coverage,
        steps,
        problems,
        require_all_goals,
    )
    if model is None:
        return problems
    for example in parsed_examples:
        problems.extend(example_problems(model, example))
    if docs is not None:
        problems.extend(document_problems(model, docs["explanation"], docs["how_to"]))
    return problems


def _source(title="Volume paper"):
    return {
        "title": title,
        "year": 2017,
        "url": "https://example.com/volume",
        "access": "abstract-only",
    }


def _claim(claim_id, grade, disposition, goal="hypertrophy", number="none"):
    row = {
        "id": claim_id,
        "statement": claim_id,
        "grade": grade,
        "disposition": disposition,
        "goal": goal,
        "population": "fixture",
        "comparison": "fixture",
        "measured": "fixture",
        "number": number,
        "what_else": "fixture",
        "bound": "fixture",
        "falsifier": "fixture",
        "sources": [],
    }
    if grade == "product-constraint":
        row["constraint_note"] = "fixture"
    if grade == "experimental":
        row["sources"] = [_source(claim_id)]
    return row


def _bundle():
    claims = {
        "claims": [
            _claim("prescribe-families", "product-constraint", "hard-rule", "all"),
            _claim("volume-direction", "experimental", "hard-rule"),
            _claim("skip-muscle", "unsupported", "forbidden"),
            _claim("pain-limit", "practitioner-consensus", "input", "all"),
            _claim("fractional-sets", "experimental", "tradeoff", "all"),
            _claim("weekly-frequency", "experimental", "tradeoff", "all"),
            _claim("session-quality", "practitioner-consensus", "tradeoff"),
            _claim("effort-band", "practitioner-consensus", "tradeoff"),
        ]
    }
    families = {
        "muscles": [
            {"id": "chest", "display": "Chest"},
            {"id": "back", "display": "Back"},
        ],
        "families": [
            {
                "id": "flat-press",
                "display": "Flat press",
                "joint_actions": ["shoulder_horizontal_adduction"],
                "body_position": "supine",
                "primary_muscles": ["chest"],
                "secondary_muscles": ["back"],
                "counts": [
                    {"muscle": "chest", "share": 1},
                    {"muscle": "back", "share": 0.5, "claim": "fractional-sets"},
                ],
                "examples": ["barbell flat press", "dumbbell flat press"],
            },
            {
                "id": "row",
                "display": "Row",
                "joint_actions": ["shoulder_extension"],
                "body_position": "torso hinged",
                "primary_muscles": ["back"],
                "secondary_muscles": [],
                "counts": [{"muscle": "back", "share": 1}],
                "examples": ["dumbbell row", "machine row"],
            },
        ],
    }
    def band(status, muscle):
        return {
            "goal": "hypertrophy",
            "status": status,
            "muscle": muscle,
            "low": 4,
            "high": 12,
            "edges": "practical-default",
            "claim": "volume-direction",
        }
    bands = {
        "bands": [
            band("trained", "chest"),
            band("trained", "back"),
            band("untrained", "chest"),
            band("untrained", "back"),
        ],
        "windows": [
            {
                "goal": "hypertrophy",
                "kind": "reps",
                "low": 5,
                "high": 30,
                "edges": "practical-default",
                "claim": "effort-band",
            },
            {
                "goal": "hypertrophy",
                "kind": "rir",
                "low": 0,
                "high": 3,
                "edges": "practical-default",
                "claim": "effort-band",
            },
        ],
        "session_caps": [
            {
                "goal": "hypertrophy",
                "status": "trained",
                "max_direct_sets": 6,
                "edges": "practical-default",
                "claim": "session-quality",
            },
            {
                "goal": "hypertrophy",
                "status": "untrained",
                "max_direct_sets": 6,
                "edges": "practical-default",
                "claim": "session-quality",
            },
        ],
        "slot_caps": [
            {
                "goal": "hypertrophy",
                "max_sets": 4,
                "edges": "practical-default",
                "claim": "session-quality",
            }
        ],
        "session_totals": [
            {
                "goal": "hypertrophy",
                "max_sets": 20,
                "edges": "practical-default",
                "claim": "session-quality",
            }
        ],
    }
    def option(option_id, improves, costs, min_days=None, max_days=None):
        row = {"id": option_id, "improves": improves, "costs": costs}
        if min_days is not None:
            row["min_days"] = min_days
            row["max_days"] = max_days
        return row
    tradeoffs = {
        "tradeoffs": [
            {
                "id": "fractional-sets",
                "claim": "fractional-sets",
                "practical_default": "direct-only",
                "binds_example": True,
                "options": [
                    option("direct-only", "Counts only the target.", "Ignores overlap."),
                    option("count-half", "Accounts for overlap.", "The half is a convention."),
                ],
            },
            {
                "id": "weekly-frequency",
                "claim": "weekly-frequency",
                "practical_default": "twice",
                "binds_example": True,
                "options": [
                    option("once", "Fewer sessions.", "More sets per session.", 1, 1),
                    option("twice", "Splits the sets.", "Needs two days.", 2, 2),
                ],
            },
            {
                "id": "session-quality",
                "claim": "session-quality",
                "practical_default": "capped",
                "binds_example": True,
                "options": [
                    option("capped", "Stops a session before the sets sprawl.", "May need another day."),
                    option("uncapped", "Fits a short week.", "Later sets are easier to rush."),
                ],
            },
            {
                "id": "effort-band",
                "claim": "effort-band",
                "practical_default": "moderate",
                "binds_example": True,
                "options": [
                    option("moderate", "Repeats the lift.", "Stops before failure."),
                    option("failure", "Extracts the last reps.", "Costs more recovery."),
                ],
            },
        ]
    }
    coverage = {
        "coverage": [
            {"goal": "hypertrophy", "muscles": ["chest", "back"], "families": []}
        ]
    }
    steps = {
        "steps": [
            {"id": "ask-inputs", "uses": ["pain-limit"]},
            {
                "id": "apply-rules",
                "uses": [
                    "prescribe-families",
                    "volume-direction",
                    "skip-muscle",
                    "fractional-sets",
                    "weekly-frequency",
                    "session-quality",
                    "effort-band",
                ],
            },
        ]
    }
    example = {
        "goal": "hypertrophy",
        "status": "trained",
        "days": 3,
        "count_indirect": True,
        "choices": {
            "fractional-sets": "direct-only",
            "weekly-frequency": "twice",
            "session-quality": "capped",
            "effort-band": "moderate",
        },
        "slots": [
            {"day": 1, "family": "flat-press", "sets": 4, "reps_low": 8, "reps_high": 12, "rir": 2},
            {"day": 2, "family": "row", "sets": 4, "reps_low": 8, "reps_high": 12, "rir": 2},
            {"day": 3, "family": "flat-press", "sets": 4, "reps_low": 8, "reps_high": 12, "rir": 2},
            {"day": 3, "family": "row", "sets": 4, "reps_low": 8, "reps_high": 12, "rir": 2},
        ],
    }
    docs = {
        "explanation": " ".join(claim["id"] for claim in claims["claims"])
        + " fractional-sets weekly-frequency session-quality effort-band",
        "how_to": "ask-inputs apply-rules",
    }
    parts = {
        "claims": claims,
        "families": families,
        "bands": bands,
        "tradeoffs": tradeoffs,
        "coverage": coverage,
        "steps": steps,
    }
    return parts, [("three-day.yaml", example)], docs


def _expect(label, problems, snippet):
    if not any(snippet in problem for problem in problems):
        raise AssertionError(f"{label}: missing {snippet} in {problems}")


def self_test():
    parts, examples, docs = _bundle()
    assert evaluate(parts, examples, docs, True, False) == []
    crowded = copy.deepcopy(examples)
    crowded[0][1]["slots"][0]["sets"] = 5
    _expect(
        "slot",
        evaluate(parts, crowded, docs, True, False),
        "exceeds the slot cap",
    )
    floored = copy.deepcopy(parts)
    floored["bands"]["slot_caps"][0]["min_sets"] = 3
    thin = copy.deepcopy(examples)
    thin[0][1]["slots"][0]["sets"] = 2
    _expect(
        "slot-floor",
        evaluate(floored, thin, docs, True, False),
        "below the slot floor",
    )
    missing_source = copy.deepcopy(parts)
    missing_source["claims"]["claims"][1]["sources"] = []
    _expect(
        "source",
        evaluate(missing_source, examples, docs, True, False),
        "experimental claim needs a source",
    )
    named = copy.deepcopy(parts)
    named["families"]["families"][0]["id"] = "barbell-press"
    _expect(
        "implement",
        evaluate(named, examples, docs, True, False),
        "names the implement barbell",
    )
    preference = copy.deepcopy(parts)
    preference["claims"]["claims"][1]["grade"] = "preference"
    preference["claims"]["claims"][1]["sources"] = []
    _expect(
        "preference",
        evaluate(preference, examples, docs, True, False),
        "preference cannot be hard-rule",
    )
    equipment = copy.deepcopy(examples)
    equipment[0][1]["slots"][0]["equipment"] = "barbell"
    _expect(
        "equipment",
        evaluate(parts, equipment, docs, True, False),
        "unknown key equipment",
    )
    uncovered = copy.deepcopy(examples)
    uncovered[0][1]["slots"] = [
        slot for slot in uncovered[0][1]["slots"] if slot["family"] != "row"
    ]
    _expect(
        "coverage",
        evaluate(parts, uncovered, docs, True, False),
        "back is on 0 days",
    )
    one_option = copy.deepcopy(parts)
    one_option["tradeoffs"]["tradeoffs"][0]["options"] = (
        one_option["tradeoffs"]["tradeoffs"][0]["options"][:1]
    )
    _expect(
        "options",
        evaluate(one_option, examples, docs, True, False),
        "options need two entries",
    )
    secondary = copy.deepcopy(parts)
    secondary["claims"]["claims"][1]["sources"][0]["access"] = "secondary"
    _expect(
        "secondary",
        evaluate(secondary, examples, docs, True, False),
        "needs a primary source",
    )
    half = copy.deepcopy(parts)
    del half["families"]["families"][0]["counts"][1]["claim"]
    _expect(
        "half",
        evaluate(half, examples, docs, True, False),
        "indirect count needs a claim",
    )
    mismatched = copy.deepcopy(parts)
    mismatched["families"]["families"][0]["secondary_muscles"] = []
    _expect(
        "secondary list",
        evaluate(mismatched, examples, docs, True, False),
        "secondary muscles must match indirect counts",
    )
    _expect(
        "example url",
        evaluate(parts, examples, docs, False, False),
        "example.com is only for the self-test",
    )
    far = copy.deepcopy(examples)
    far[0][1]["slots"][0]["rir"] = 9
    _expect(
        "rir",
        evaluate(parts, far, docs, True, False),
        "leaves the RIR window",
    )
    often = copy.deepcopy(examples)
    often[0][1]["slots"].append(
        {"day": 2, "family": "flat-press", "sets": 4, "reps_low": 8, "reps_high": 12, "rir": 2}
    )
    _expect(
        "days",
        evaluate(parts, often, docs, True, False),
        "chest is on 3 days",
    )
    silent = copy.deepcopy(docs)
    silent["explanation"] = "ask-inputs"
    _expect(
        "docs",
        evaluate(parts, examples, silent, True, False),
        "explanation.md: missing prescribe-families",
    )
    assert _number_mentions("about 5 to 30 reps", 5, 30)
    assert not _number_mentions("about 6 to 12 reps", 5, 30)


def _load(path, loader):
    text = path.read_text(encoding="utf-8")
    try:
        data = loader(text)
    except Exception as exc:
        if type(exc).__module__.split(".")[0] != "yaml":
            raise
        return None, [f"{path.relative_to(ROOT).as_posix()}: invalid YAML"]
    return data, []


def arrangement_problems(parts, data):
    problems = []
    if not isinstance(data, dict):
        return ["arrangements.yaml: expected a mapping"]
    _extra(data, {"arrangements"}, "arrangements.yaml", problems)
    rows = data.get("arrangements")
    if not isinstance(rows, list) or not rows:
        return problems + ["arrangements.yaml: arrangements must be a non-empty list"]
    family_ids = set()
    for row in parts["families"].get("families", []):
        if isinstance(row, dict) and isinstance(row.get("id"), str):
            family_ids.add(row["id"])
    required = set()
    for row in parts["coverage"].get("coverage", []):
        if isinstance(row, dict) and row.get("goal") == "hypertrophy":
            for family in row.get("families", []):
                required.add(family)
    seen_days = set()
    for index, row in enumerate(rows):
        where = f"arrangements[{index}]"
        if not isinstance(row, dict):
            problems.append(f"{where}: expected a mapping")
            continue
        _missing(row, {"id", "days", "split", "sessions"}, where, problems)
        _extra(row, {"id", "days", "split", "sessions"}, where, problems)
        _kebab(row.get("id"), where, problems)
        days = row.get("days")
        if days not in {2, 3, 4, 5, 6}:
            problems.append(f"{where}: days must be 2 to 6")
        else:
            seen_days.add(days)
        if row.get("split") not in {"full-body", "upper-lower", "push-pull-legs"}:
            problems.append(f"{where}: unknown split")
        covered = set()
        sessions = row.get("sessions")
        if not isinstance(sessions, list) or not sessions:
            problems.append(f"{where}: sessions must be a non-empty list")
            continue
        if isinstance(days, int) and len(sessions) != days:
            problems.append(f"{where}: session count must match days")
        for session_index, session in enumerate(sessions):
            session_where = f"{where}.sessions[{session_index}]"
            if not isinstance(session, dict):
                problems.append(f"{session_where}: expected a mapping")
                continue
            _missing(session, {"name", "families"}, session_where, problems)
            _extra(session, {"name", "families"}, session_where, problems)
            _text(session, "name", session_where, problems)
            families = session.get("families")
            if not isinstance(families, list) or not families:
                problems.append(f"{session_where}: families must be a non-empty list")
                continue
            for family in families:
                if family not in family_ids:
                    problems.append(f"{session_where}: unknown family {family}")
                else:
                    covered.add(family)
        needed = set(required)
        if isinstance(days, int):
            for row in parts["coverage"].get("coverage", []):
                if not isinstance(row, dict) or row.get("goal") != "hypertrophy":
                    continue
                for expansion in row.get("expansions", []) or []:
                    if not isinstance(expansion, dict):
                        continue
                    min_days = expansion.get("min_days")
                    if isinstance(min_days, int) and days >= min_days:
                        for family in expansion.get("families", []) or []:
                            needed.add(family)
        missing = sorted(needed - covered)
        for family in missing:
            problems.append(f"{where}: missing {family}")
    for days in (2, 3, 4, 5, 6):
        if days not in seen_days:
            problems.append(f"arrangements.yaml: missing a {days}-day arrangement")
    return problems


def collect_problems(loader):
    problems = []
    if not DESIGN.is_dir():
        return ["missing docs/program-design"]
    found = {path.name for path in DESIGN.iterdir()}
    for name in sorted(found - LAYOUT):
        problems.append(f"docs/program-design/{name}: unexpected file")
    for name in sorted(LAYOUT - found):
        problems.append(f"missing docs/program-design/{name}")
    if problems:
        return problems
    parts = {}
    for key, filename in (
        ("claims", "claims.yaml"),
        ("families", "families.yaml"),
        ("bands", "bands.yaml"),
        ("tradeoffs", "tradeoffs.yaml"),
        ("coverage", "coverage.yaml"),
        ("steps", "procedure.yaml"),
        ("arrangements", "arrangements.yaml"),
    ):
        data, parse_problems = _load(DESIGN / filename, loader)
        problems.extend(parse_problems)
        parts[key] = data if data is not None else {}
    examples = []
    example_dir = DESIGN / "examples"
    if not example_dir.is_dir():
        problems.append("missing docs/program-design/examples")
    else:
        files = sorted(example_dir.iterdir())
        if not files:
            problems.append("docs/program-design/examples: empty")
        for path in files:
            if path.suffix != ".yaml":
                problems.append(f"{path.relative_to(ROOT).as_posix()}: not yaml")
                continue
            data, parse_problems = _load(path, loader)
            problems.extend(parse_problems)
            if data is not None:
                examples.append((path.name, data))
    if problems:
        return problems
    docs = {
        "explanation": (DESIGN / "explanation.md").read_text(encoding="utf-8"),
        "how_to": (DESIGN / "how-to-design-a-program.md").read_text(encoding="utf-8"),
    }
    problems.extend(evaluate(parts, examples, docs, False, True))
    problems.extend(arrangement_problems(parts, parts["arrangements"]))
    return problems


def main():
    self_test()
    if "--self-test" in sys.argv:
        print("ok self-test")
        return 0
    try:
        import yaml
    except ImportError:
        print("PyYAML is required. Install python3-yaml or pyyaml.", file=sys.stderr)
        return 1
    problems = collect_problems(yaml.safe_load)
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        return 1
    print("ok program design")
    return 0


if __name__ == "__main__":
    sys.exit(main())
