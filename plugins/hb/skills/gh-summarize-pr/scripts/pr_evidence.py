#!/usr/bin/env python3
"""Collect a PR snapshot and render its LOC and verification evidence."""

from __future__ import annotations

import argparse
import html
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote, urlsplit


CATEGORIES = ("Code", "Tests", "Docs", "Other")
# Each result with its mark. The total names the results in this order.
RESULTS = {
    "failed": "❌", "timed out": "❌", "waiting for action": "⚠️", "canceled": "🚫", "stale": "⚠️",
    "not verified": "⚠️", "pending": "⏳", "skipped": "⏭️", "neutral": "➖", "passed": "✅",
}
CI_RESULTS = {
    "success": "passed", "failure": "failed", "error": "failed", "startup_failure": "failed",
    "timed_out": "timed out", "action_required": "waiting for action", "cancelled": "canceled",
    "stale": "stale", "skipped": "skipped", "neutral": "neutral", "pending": "pending", "queued": "pending",
    "in_progress": "pending", "waiting": "pending", "requested": "pending",
}


def require_sha(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", value):
        raise ValueError("Expected a full lowercase commit SHA")
    return value


def require_repository(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", value):
        raise ValueError("Expected repository OWNER/REPO")
    return value


def run(command):
    return subprocess.run(command, check=True, stdout=subprocess.PIPE).stdout


def git(repo_dir, *args):
    return run(["git", "-C", str(repo_dir), *args])


def changed_files(repo_dir, base, head):
    for sha in (base, head):
        require_sha(sha)
        resolved = git(repo_dir, "rev-parse", "--verify", f"{sha}^{{commit}}").decode().strip()
        if resolved != sha:
            raise ValueError("The supplied SHA must identify a commit")
    merge_base = git(repo_dir, "merge-base", base, head).decode().strip()
    require_sha(merge_base)
    # A Git setting of the person must not hide a file.
    args = ("--no-relative", "--ignore-submodules=none", "--find-renames", merge_base, head, "--")
    status_tokens = git(repo_dir, "diff", "--name-status", "-z", *args).split(b"\0")
    statuses = {}
    i = 0
    while i < len(status_tokens) - 1:
        status = status_tokens[i].decode("ascii")
        i += 1
        if not re.fullmatch(r"[AMDT]|R\d+", status):
            raise ValueError(f"Unexpected committed diff status: {status!r}")
        path = status_tokens[i]
        i += 1
        if status.startswith("R"):
            path = status_tokens[i]
            i += 1
        path = path.decode("utf-8")
        if path in statuses:
            raise ValueError("Duplicate diff path")
        statuses[path] = status

    stats = git(repo_dir, "diff", "--numstat", "-z", *args).split(b"\0")
    files = []
    i = 0
    while i < len(stats) - 1:
        added, removed, path = stats[i].split(b"\t", 2)
        i += 1
        if not path:
            # Numstat encodes a rename as counts, NUL, old path, NUL, new path.
            path = stats[i + 1]
            i += 2
        path = path.decode("utf-8")
        binary = added == removed == b"-"
        files.append({
            "path": path, "status": statuses.pop(path),
            "added": None if binary else int(added),
            "removed": None if binary else int(removed), "binary": binary,
        })
    if statuses:
        raise ValueError("Git status and line statistics disagree")
    return merge_base, files


def api_pages(endpoint):
    pages = json.loads(run(["gh", "api", "--method", "GET", "--paginate", "--slurp", endpoint]))
    if not isinstance(pages, list) or not pages:
        raise ValueError("Expected GitHub response pages")
    return pages


def collect(repo_dir, repository, base, head):
    require_repository(repository)
    merge_base, files = changed_files(repo_dir, base, head)
    checks = []
    for page in api_pages(f"repos/{repository}/commits/{head}/check-runs?filter=latest&per_page=100"):
        for check in page["check_runs"]:
            checks.append({
                "name": check["name"],
                "status": check["conclusion"] if check["status"] == "completed" else check["status"],
                "url": check["html_url"], "sha": check["head_sha"],
            })
    contexts = set()
    for page in api_pages(f"repos/{repository}/commits/{head}/status?per_page=100"):
        for check in page["statuses"]:
            if check["context"] in contexts:
                continue
            contexts.add(check["context"])
            checks.append({
                "name": check["context"], "status": check["state"],
                "url": check["target_url"], "sha": page["sha"],
            })
    snapshot = {"repository": repository, "base": base, "head": head,
                "merge_base": merge_base, "files": files, "checks": checks}
    check_snapshot(snapshot)
    return snapshot


def check_snapshot(snapshot):
    require_repository(snapshot["repository"])
    for key in ("base", "head", "merge_base"):
        require_sha(snapshot[key])
    for key in ("files", "checks"):
        if not isinstance(snapshot[key], list):
            raise ValueError(f"Expected a list for {key}")
    paths = set()
    for file in snapshot["files"]:
        path = file["path"]
        if not isinstance(path, str) or not path or path in paths:
            raise ValueError("Expected distinct nonempty file paths")
        paths.add(path)
        if not isinstance(file["status"], str) or not re.fullmatch(r"[AMDT]|R\d+", file["status"]):
            raise ValueError("Unexpected file status")
        if type(file["binary"]) is not bool:
            raise ValueError("Expected a binary flag")
        for key in ("added", "removed"):
            count = file[key]
            if file["binary"]:
                if count is not None:
                    raise ValueError("Binary line counts must be null")
            elif type(count) is not int or count < 0:
                raise ValueError("Expected nonnegative text line counts")
    for check in snapshot["checks"]:
        require_sha(check["sha"])
        if not isinstance(check["name"], str) or not check["name"].strip():
            raise ValueError("Expected a nonempty check name")
        if check["status"] not in CI_RESULTS:
            raise ValueError(f"Unexpected check status: {check['status']!r}")
        url = check["url"]
        if url is not None and (not isinstance(url, str) or urlsplit(url).scheme not in {"http", "https"} or not urlsplit(url).netloc):
            raise ValueError("Expected an HTTP(S) evidence URL or null")


def check_local_checks(local_checks):
    if not isinstance(local_checks, (list, tuple)):
        raise ValueError("Expected a list of local checks")
    for row in local_checks:
        if not isinstance(row, dict) or set(row) != {"result", "check", "evidence", "commit"}:
            raise ValueError("Expected result, check, evidence, and commit for each local check")
        for key in ("result", "check", "evidence"):
            if not isinstance(row[key], str) or not row[key].strip():
                raise ValueError(f"Expected a nonempty {key} for each local check")
        if row["result"] not in RESULTS:
            raise ValueError(f"Unexpected result of a local check: {row['result']!r}")
        if row["result"] != "not verified":
            require_sha(row["commit"])
        elif row["commit"] is not None:
            raise ValueError("Expected the commit null for a check that is not verified")


def markdown_text(value):
    value = html.escape(" ".join(value.split()), quote=False)
    return re.sub(r"([\\`*_[\]|])", r"\\\1", value)


def local_text(value):
    """Keep the Markdown of the author, but no text can end the cell or start an HTML block."""
    def escape(match):
        if match[1]:
            # A backslash in a code span is literal. The table removes only the one before the pipe.
            return match[0].replace("|", r"\|")
        return html.escape(re.sub(r"\\*\|", r"\\|", match[0]), quote=False)

    # A code span ends at a run of backticks with the length of its start.
    return re.sub(r"(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|[^`]+|`+", escape, " ".join(value.splitlines()))


def verification(snapshot, local_checks, no_ci):
    head = snapshot["head"]
    groups = {}
    for check in snapshot["checks"]:
        label = markdown_text(check["name"])
        if check["url"] is not None:
            label = f"[{label}]({quote(check['url'], safe=':/#?=&%+@')})"
        groups.setdefault((CI_RESULTS[check["status"]], check["sha"]), []).append(label)
    rows = [(result, f"CI, {len(names)} job{'s' if len(names) > 1 else ''}", ", ".join(names), sha)
            for (result, sha), names in groups.items()]
    rows += [(row["result"], local_text(row["check"]), local_text(row["evidence"]), row["commit"])
             for row in local_checks]

    total = []
    for result in RESULTS:
        commits = [row[3] for row in rows if row[0] == result]
        if commits:
            noun = "" if total else " check" if len(commits) == 1 else " checks"
            older = sum(commit not in (None, head) for commit in commits)
            total += [f"{len(commits)}{noun} {result}{f' ({older} on an older commit)' if older else ''}."]
    if not rows:
        total = ["No verification evidence available for the reviewed commit."]
    if no_ci:
        total.insert(0, "No CI in this repository.")
    elif not any(check["sha"] == head for check in snapshot["checks"]):
        total.insert(0, "No CI result for the reviewed commit.")

    lines = ["## Verification", "", f"**{' '.join(total)}**", ""]
    if rows:
        lines += ["| Result | Check | Evidence |", "| --- | --- | --- |"]
        for result, check, evidence, commit in rows:
            if commit is not None:
                evidence += f", {'' if commit == head else 'on the older commit '}`{commit[:7]}`"
            lines += [f"| {RESULTS[result]} {result.capitalize()} | {check} | {evidence} |"]
        lines += [""]
    return lines


def report(snapshot, categories, local_checks=(), no_ci=False):
    check_snapshot(snapshot)
    check_local_checks(local_checks)
    if no_ci and snapshot["checks"]:
        raise ValueError("The snapshot has a CI check, so the repository has CI")
    if not isinstance(categories, dict):
        raise ValueError("Expected an object mapping file paths to categories")
    paths = {file["path"] for file in snapshot["files"]}
    if set(categories) != paths:
        raise ValueError("Categories must cover exactly the changed paths")
    if any(value not in CATEGORIES for value in categories.values()):
        raise ValueError("Categories must be Code, Tests, Docs, or Other")
    totals = {category: [0, 0, 0, 0] for category in CATEGORIES}
    for file in snapshot["files"]:
        row = totals[categories[file["path"]]]
        row[0] += 1
        if file["binary"]:
            row[3] += 1
        else:
            row[1] += file["added"]
            row[2] += file["removed"]
    lines = verification(snapshot, local_checks, no_ci)
    lines += ["<details>", "<summary>LOC by category</summary>", ""]
    if paths:
        lines += ["| Category | Files | Added | Removed |", "| --- | ---: | ---: | ---: |"]
        lines += [f"| {category} | {row[0]} | {row[1]} | {row[2]} |" for category, row in totals.items()]
        lines += ["", "*Files counts changed files. Added and Removed count changed text lines. Binary content is excluded.*"]
        for category, row in totals.items():
            if row[3]:
                lines += [f"- {category}: {row[3]} binary file(s) excluded from line counts."]
    else:
        lines += ["No changed files."]
    lines += ["", "</details>", ""]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collector = commands.add_parser("collect", help="Collect Git statistics and existing GitHub evidence")
    collector.add_argument("--repo-dir", required=True, type=Path)
    collector.add_argument("--repo", required=True)
    collector.add_argument("--base", required=True)
    collector.add_argument("--head", required=True)
    reporter = commands.add_parser("report", help="Render the Verification section and the category totals")
    reporter.add_argument("--snapshot", required=True, type=Path)
    reporter.add_argument("--categories", required=True, type=Path)
    reporter.add_argument("--checks", type=Path, help="JSON list of the checks outside CI")
    reporter.add_argument("--no-ci", action="store_true", help="The repository has no CI")
    args = parser.parse_args()
    if args.command == "collect":
        print(json.dumps(collect(args.repo_dir, args.repo, args.base, args.head), indent=2))
    else:
        snapshot = json.loads(args.snapshot.read_text(encoding="utf-8"))
        categories = json.loads(args.categories.read_text(encoding="utf-8"))
        local_checks = json.loads(args.checks.read_text(encoding="utf-8")) if args.checks else []
        # Windows can use an encoding without the marks for a redirected output.
        sys.stdout.reconfigure(encoding="utf-8")
        print(report(snapshot, categories, local_checks, args.no_ci), end="")


if __name__ == "__main__":
    main()
