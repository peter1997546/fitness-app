#!/usr/bin/env python3
"""Check program-design citations and the live muscle list."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOC = ROOT / "docs" / "program-design"
GRADED = ("model.md", "layers.md")
TOKEN = re.compile(r"\{(?:study|coach|mixed):([a-z0-9]+)\}|\{system\}")
KEY_IN_TOKEN = re.compile(r"\{(?:study|coach|mixed):([a-z0-9]+)\}")
HEADING = re.compile(r"^## ([a-z0-9]+)\s*$")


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

def self_test():
    assert graded_problems("a.md", "# 第 1 層\n\n起點 10 組。 {system}\n") == []
    assert graded_problems("a.md", "起點 10 組。\n")
    sections, problems = source_index("## ab\n\nURL: https://example.com/a\n\nSupports: One claim.\n")
    assert problems == []
    assert "ab" in sections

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
    problems.extend(taxonomy_problems(yaml))
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        return 1
    print(f"ok {len(sections)} sources")
    return 0


EXPECTED = (
    ("胸", ("水平推", "上斜推", "孤立")),
    ("三頭", ("過頭伸展", "下壓")),
    ("前三角", ("肩推",)),
    ("臀", ("複合", "弓步", "孤立")),
    ("背闊", ("水平拉", "垂直拉")),
    ("中上背", ("水平拉",)),
    ("二頭", ("孤立",)),
    ("股四", ("蹲", "孤立")),
    ("腿後", ("孤立",)),
    ("側三角", ("孤立",)),
    ("後三角", ("孤立",)),
)


def taxonomy_problems(yaml_module):
    try:
        document = yaml_module.safe_load((DOC / "taxonomy.yaml").read_text(encoding="utf-8"))
    except OSError:
        return ["taxonomy.yaml: missing"]
    except yaml_module.YAMLError:
        return ["taxonomy.yaml: invalid"]
    muscles = document.get("muscles") if isinstance(document, dict) else None
    if not isinstance(muscles, list):
        return ["taxonomy.yaml: muscles missing"]
    found = []
    for muscle in muscles:
        if not isinstance(muscle, dict):
            return ["taxonomy.yaml: muscle is not a mapping"]
        labels = []
        for category in muscle.get("categories", []):
            if isinstance(category, dict):
                labels.append(category.get("label"))
        found.append((muscle.get("label"), tuple(labels)))
    if tuple(found) != EXPECTED:
        return ["taxonomy.yaml: muscles do not match the training list"]
    return []


if __name__ == "__main__":
    sys.exit(main())
