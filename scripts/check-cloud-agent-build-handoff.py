#!/usr/bin/env python3
"""Fail a reply that asks the user to activate a build without the build page URL."""

import re
import sys

BUILD_ID = re.compile(
    r"bld-[0-9]{8}-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)
BUILD_PAGE = re.compile(
    r"https://(?:grok|cursor)\.com/dashboard/cloud-agents/builds/"
    r"(bld-[0-9]{8}-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"
)
ACTIVATE = re.compile(r"activat|啟用", re.IGNORECASE)
ABOUT_BUILD = re.compile(
    r"draft(?: environment)? build|environment build|draft environment",
    re.IGNORECASE,
)


def check(text):
    if not ACTIVATE.search(text):
        return None
    mentioned = BUILD_ID.findall(text)
    if not mentioned and not ABOUT_BUILD.search(text):
        return None

    linked = set(BUILD_PAGE.findall(text))
    if mentioned and linked.intersection(mentioned):
        return None
    if not mentioned and linked:
        return None

    target = mentioned[-1] if mentioned else "<buildId>"
    return (
        f"activation handoff is missing the build page URL for {target}\n"
        f"Run: bash scripts/cloud-agent-build-page-url.sh {target}\n"
        "Give that build page URL. The environment overview page is not the activation page."
    )


def main():
    error = check(sys.stdin.read())
    if error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
