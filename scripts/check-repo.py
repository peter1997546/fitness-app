#!/usr/bin/env python3

import subprocess
import sys
from pathlib import Path

KNOWN_KEYS = {
    "charset",
    "end_of_line",
    "insert_final_newline",
    "trim_trailing_whitespace",
    "indent_style",
    "indent_size",
}

REQUIRED = [
    ".editorconfig",
    ".gitattributes",
    ".gitignore",
    "eslint.config.mjs",
    "prettier.config.mjs",
    ".prettierignore",
    "scripts/complexity-gates.json",
    "scripts/coverage-gates.json",
    "scripts/branch-coverage-gates.json",
    "scripts/line-coverage-gates.json",
    "scripts/coverage-baseline.json",
    "scripts/branch-coverage-baseline.json",
    "scripts/line-coverage-baseline.json",
    "scripts/uiux-gates.json",
    "scripts/uiux-baseline.json",
    "scripts/scripts-coverage-gates.json",
    "scripts/mutation-gates.json",
    "scripts/mutation-baseline.json",
    "tsconfig.scripts.json",
    "tsconfig.dts.json",
    "scripts/check-unit-coverage.mjs",
    "scripts/check-scripts-coverage.mjs",
    "scripts/measure-scripts-coverage.mjs",
    "scripts/check-mutation.mjs",
    "AGENTS.md",
    "README.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    "LICENSE",
    "CODE_OF_CONDUCT.md",
    ".github/PULL_REQUEST_TEMPLATE.md",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/bug.yml",
    ".github/ISSUE_TEMPLATE/feature.yml",
    ".github/dependabot.yml",
    ".github/workflows/ci.yml",
    ".github/workflows/codeql.yml",
    ".nvmrc",
    "scripts/check-repo.py",
    "scripts/run-actionlint.sh",
]

ROOT_FILES = [
    ".editorconfig",
    ".gitattributes",
    ".gitignore",
    "README.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    "LICENSE",
    "CODE_OF_CONDUCT.md",
    ".nvmrc",
]

ROOT_DIRS = [".github", "scripts", "src"]

HEADINGS = [
    "## Why",
    "## What changed",
    "## Scope",
    "## Tradeoffs",
    "## Blast Radius",
    "## Verification",
]

REQUIRED_JOBS = ("hygiene", "mobile", "client", "boot", "audit", "apk", "mutation")

ADVISORY_URL = "https://github.com/peter1997546/fitness-app/security/advisories/new"
CONDUCT_EMAIL = "peter1997546@gmail.com"


class CheckError(Exception):
    pass


def parse_editorconfig(text):
    sections = []
    current = None
    saw_root = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(";"):
            continue
        if line.startswith("[") and line.endswith("]"):
            pattern = line[1:-1]
            if pattern != "*" and not _simple_extension(pattern):
                raise CheckError(f"unsupported editorconfig pattern: {pattern}")
            current = {}
            sections.append((pattern, current))
            continue
        if "=" not in line:
            raise CheckError(f"bad editorconfig line: {raw}")
        key, value = (part.strip() for part in line.split("=", 1))
        if current is None:
            if key == "root" and value == "true":
                saw_root = True
                continue
            raise CheckError(f"editorconfig key outside a section: {key}")
        if key not in KNOWN_KEYS:
            raise CheckError(f"unsupported editorconfig key: {key}")
        current[key] = value
    if not saw_root:
        raise CheckError(".editorconfig root is not true")
    if not sections:
        raise CheckError(".editorconfig has no sections")
    return sections


def _simple_extension(pattern):
    return (
        pattern.startswith("*.")
        and pattern.count("*") == 1
        and "/" not in pattern
        and len(pattern) > 2
    )


def props_for(sections, filename):
    props = {}
    for pattern, body in sections:
        if pattern == "*" or filename.endswith(pattern[1:]):
            props.update(body)
    return props


def problems_in_text(name, text, props):
    problems = []
    if props.get("charset") != "utf-8":
        problems.append(f"{name}: charset is not utf-8")
    if props.get("end_of_line") != "lf":
        problems.append(f"{name}: end_of_line is not lf")
    elif "\r" in text:
        problems.append(f"{name}: carriage return")
    final_newline = props.get("insert_final_newline")
    if final_newline not in {"true", "false"}:
        problems.append(f"{name}: insert_final_newline is missing")
    elif final_newline == "true" and not text.endswith("\n"):
        problems.append(f"{name}: missing final newline")
    trim = props.get("trim_trailing_whitespace")
    if trim not in {"true", "false"}:
        problems.append(f"{name}: trim_trailing_whitespace is missing")
    indent = props.get("indent_style")
    if indent not in {"space", "tab"}:
        problems.append(f"{name}: indent_style is missing")
    size = props.get("indent_size")
    if size is not None and (not size.isdigit() or int(size) < 1):
        problems.append(f"{name}: indent_size is invalid")
    for number, line in enumerate(text.splitlines(), start=1):
        if trim == "true" and line.rstrip(" \t") != line:
            problems.append(f"{name}:{number}: trailing whitespace")
        if indent == "space" and line.startswith("\t"):
            problems.append(f"{name}:{number}: tab indent")
        if indent == "tab" and line.startswith(" "):
            problems.append(f"{name}:{number}: space indent")
    return problems


def workflow_problems(name, data):
    if not isinstance(data, dict):
        return [f"{name}: workflow is not a mapping"]
    if name != "ci.yml" and not name.endswith("/ci.yml"):
        return []
    problems = []
    if data.get("permissions") != {"contents": "read"}:
        problems.append(f"{name}: permissions must set contents to read")
    jobs = data.get("jobs")
    present = jobs if isinstance(jobs, dict) else {}
    for job in REQUIRED_JOBS:
        if job not in present:
            problems.append(f"{name}: missing job {job}")
    return problems


def dependabot_problems(data):
    if not isinstance(data, dict):
        return [".github/dependabot.yml: not a mapping"]
    problems = []
    if data.get("version") != 2:
        problems.append(".github/dependabot.yml: version is not 2")
    updates = data.get("updates")
    ecosystems = []
    if isinstance(updates, list):
        for item in updates:
            if isinstance(item, dict):
                ecosystems.append(item.get("package-ecosystem"))
    if "github-actions" not in ecosystems:
        problems.append(".github/dependabot.yml: missing github-actions")
    return problems


def issue_config_problems(data):
    if not isinstance(data, dict):
        return [".github/ISSUE_TEMPLATE/config.yml: not a mapping"]
    problems = []
    if "blank_issues_enabled" not in data:
        problems.append(".github/ISSUE_TEMPLATE/config.yml: blank_issues_enabled is missing")
    links = data.get("contact_links")
    urls = []
    if isinstance(links, list):
        for item in links:
            if isinstance(item, dict):
                urls.append(item.get("url"))
    if ADVISORY_URL not in urls:
        problems.append(".github/ISSUE_TEMPLATE/config.yml: missing vulnerability url")
    return problems


def issue_form_problems(name, data):
    if not isinstance(data, dict):
        return [f"{name}: form is not a mapping"]
    problems = []
    if not isinstance(data.get("name"), str) or not data["name"]:
        problems.append(f"{name}: name is missing")
    body = data.get("body")
    if not isinstance(body, list) or not body:
        problems.append(f"{name}: body is missing")
        return problems
    required = False
    for item in body:
        if not isinstance(item, dict):
            continue
        validations = item.get("validations")
        if isinstance(validations, dict) and validations.get("required") is True:
            required = True
    if not required:
        problems.append(f"{name}: no required field")
    return problems


def template_problems(text):
    problems = []
    cursor = -1
    for heading in HEADINGS:
        found = text.find(heading)
        if found < 0:
            problems.append(f".github/PULL_REQUEST_TEMPLATE.md: missing {heading}")
            continue
        if found < cursor:
            problems.append(f".github/PULL_REQUEST_TEMPLATE.md: {heading} is out of order")
        cursor = found
    return problems


def license_problems(text):
    problems = []
    if not text.startswith("MIT License\n"):
        problems.append("LICENSE: missing MIT heading")
    if "Copyright (c) 2026 peter1997546\n" not in text:
        problems.append("LICENSE: missing copyright line")
    if "Permission is hereby granted" not in text:
        problems.append("LICENSE: missing grant")
    return problems


def conduct_problems(text):
    problems = []
    if "Contributor Covenant Code of Conduct" not in text:
        problems.append("CODE_OF_CONDUCT.md: missing Contributor Covenant title")
    if "version 2.1" not in text:
        problems.append("CODE_OF_CONDUCT.md: missing version 2.1")
    if "[INSERT CONTACT METHOD]" in text:
        problems.append("CODE_OF_CONDUCT.md: contact method is still a placeholder")
    if CONDUCT_EMAIL not in text:
        problems.append("CODE_OF_CONDUCT.md: missing contact email")
    return problems


def readme_problems(text):
    problems = []
    if "There is no license file" in text:
        problems.append("README.md: still says there is no license")
    if "MIT License" not in text:
        problems.append("README.md: missing MIT License")
    if "CODE_OF_CONDUCT.md" not in text:
        problems.append("README.md: missing code of conduct path")
    return problems


def contributing_problems(text):
    if "CODE_OF_CONDUCT.md" not in text:
        return ["CONTRIBUTING.md: missing code of conduct path"]
    return []


def gitignore_problems(text):
    lines = set(text.splitlines())
    problems = []
    for required in (".env", ".env.*", "!.env.example"):
        if required not in lines:
            problems.append(f".gitignore: missing {required}")
    return problems


def yaml_problems(rel, data):
    if rel.startswith(".github/workflows/") and rel.endswith((".yml", ".yaml")):
        return workflow_problems(rel, data)
    if rel == ".github/dependabot.yml":
        return dependabot_problems(data)
    if rel == ".github/ISSUE_TEMPLATE/config.yml":
        return issue_config_problems(data)
    if rel.startswith(".github/ISSUE_TEMPLATE/") and rel.endswith((".yml", ".yaml")):
        return issue_form_problems(rel, data)
    return []


def is_ignored(root, path):
    rel = path.relative_to(root).as_posix()
    result = subprocess.run(
        ["git", "check-ignore", "-q", "--", rel],
        cwd=root,
        capture_output=True,
    )
    if result.returncode == 0:
        return True
    if result.returncode == 1:
        return False
    raise CheckError(result.stderr.decode() or f"git check-ignore failed for {rel}")


def iter_files(root):
    files = []
    for rel in ROOT_FILES:
        path = root / rel
        if path.is_file() and not is_ignored(root, path):
            files.append(path)
    for rel in ROOT_DIRS:
        directory = root / rel
        if not directory.is_dir():
            continue
        for path in directory.rglob("*"):
            if path.is_file() and not is_ignored(root, path):
                files.append(path)
    audit = root / ".audit"
    if audit.is_dir():
        for path in audit.rglob("*"):
            if path.is_file() and not is_ignored(root, path):
                files.append(path)
    return files


def collect_problems(root, yaml_loader):
    problems = []
    for rel in REQUIRED:
        path = root / rel
        if not path.is_file():
            problems.append(f"missing {rel}")
        elif is_ignored(root, path):
            problems.append(f"ignored {rel}")
    try:
        sections = parse_editorconfig((root / ".editorconfig").read_text(encoding="utf-8"))
    except (CheckError, UnicodeDecodeError, OSError) as exc:
        return [f".editorconfig: {exc}"]

    for path in iter_files(root):
        rel = path.relative_to(root).as_posix()
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            problems.append(f"{rel}: not utf-8")
            continue
        problems.extend(problems_in_text(rel, text, props_for(sections, path.name)))
        if rel == ".gitignore":
            problems.extend(gitignore_problems(text))
        if rel == "LICENSE":
            problems.extend(license_problems(text))
        if rel == "CODE_OF_CONDUCT.md":
            problems.extend(conduct_problems(text))
        if rel == "README.md":
            problems.extend(readme_problems(text))
        if rel == "CONTRIBUTING.md":
            problems.extend(contributing_problems(text))
        if rel == ".github/PULL_REQUEST_TEMPLATE.md":
            problems.extend(template_problems(text))
        if path.suffix in {".yml", ".yaml"}:
            try:
                data = yaml_loader(text)
            except Exception as exc:
                if type(exc).__module__.split(".")[0] != "yaml":
                    raise
                problems.append(f"{rel}: invalid YAML")
                continue
            problems.extend(yaml_problems(rel, data))
    return problems


def self_test():
    space = {
        "charset": "utf-8",
        "end_of_line": "lf",
        "insert_final_newline": "true",
        "trim_trailing_whitespace": "true",
        "indent_style": "space",
        "indent_size": "2",
    }
    assert problems_in_text("a.txt", "ok\n", space) == []
    assert problems_in_text("a.txt", "ok \n", space)
    assert problems_in_text("a.txt", "ok\r\n", space)
    assert problems_in_text("a.txt", "ok", space)
    assert problems_in_text("a.txt", "\tok\n", space)
    markdown = dict(space)
    markdown["trim_trailing_whitespace"] = "false"
    assert problems_in_text("a.md", "ok \n", markdown) == []
    table = dict(space)
    table["indent_style"] = "tab"
    assert problems_in_text("a.tsv", "\tok\n", table) == []
    assert problems_in_text("a.tsv", " ok\n", table)
    sections = parse_editorconfig(
        "root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\n"
        "insert_final_newline = true\ntrim_trailing_whitespace = true\n"
        "indent_style = space\n\n[*.md]\ntrim_trailing_whitespace = false\n"
    )
    assert props_for(sections, "README.md")["trim_trailing_whitespace"] == "false"
    assert props_for(sections, "notes.txt")["indent_style"] == "space"
    complete_jobs = {job: {} for job in REQUIRED_JOBS}
    assert workflow_problems("ci.yml", {"permissions": {"contents": "read"}, "jobs": {}})
    assert workflow_problems(
        "ci.yml",
        {"permissions": {"contents": "read"}, "jobs": {"hygiene": {}}},
    )
    for missing in REQUIRED_JOBS:
        jobs = dict(complete_jobs)
        del jobs[missing]
        problems = workflow_problems(
            "ci.yml",
            {"permissions": {"contents": "read"}, "jobs": jobs},
        )
        assert problems == [f"ci.yml: missing job {missing}"]
    assert workflow_problems(
        "ci.yml",
        {"permissions": {"contents": "read"}, "jobs": complete_jobs},
    ) == []
    assert (
        workflow_problems(
            ".github/workflows/codeql.yml",
            {
                "permissions": {"contents": "read"},
                "jobs": {"analyze": {}},
            },
        )
        == []
    )
    assert template_problems("\n".join(HEADINGS) + "\n") == []
    assert gitignore_problems(".env\n.env.*\n!.env.example\n") == []
    assert license_problems(
        "MIT License\n\nCopyright (c) 2026 peter1997546\n\nPermission is hereby granted\n"
    ) == []
    assert license_problems("nope\n")
    assert conduct_problems(
        "Contributor Covenant Code of Conduct\nversion 2.1\npeter1997546@gmail.com\n"
    ) == []
    assert any(
        "placeholder" in item
        for item in conduct_problems(
            "Contributor Covenant Code of Conduct\nversion 2.1\n"
            "[INSERT CONTACT METHOD]\npeter1997546@gmail.com\n"
        )
    )
    try:
        parse_editorconfig("[lib/**]\nindent_size = 2\n")
    except CheckError:
        pass
    else:
        raise AssertionError("broad editorconfig pattern was accepted")


def main():
    self_test()
    try:
        import yaml
    except ImportError:
        print("PyYAML is required. Install python3-yaml or pyyaml.", file=sys.stderr)
        return 1
    root = Path(__file__).resolve().parent.parent
    problems = collect_problems(root, yaml.safe_load)
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        return 1
    print(f"ok {len(iter_files(root))} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
