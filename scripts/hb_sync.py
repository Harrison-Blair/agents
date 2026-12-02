#!/usr/bin/env python3
"""Prepare and verify hb updates from snapshots read through connected tools.

This program does not use the network or publish releases. The cloud agent reads
GitHub and Plugin Creator, then supplies complete JSON snapshots to this program.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import zipfile


PLUGIN_ID = "plugins_6b036036e3d48191bd12c9ea925a9380"
SOURCE_PREFIX = "plugins/hb/"
MANIFESTS = ("plugin.json", ".codex-plugin/plugin.json")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_path(value):
    require(isinstance(value, str) and bool(value), "Missing file path")
    path = PurePosixPath(value)
    require(not path.is_absolute() and "\\" not in value
            and all(part not in ("", ".", "..") for part in value.split("/"))
            and ":" not in value, f"Unsafe file path: {value!r}")
    return value


def managed(path):
    return path == "LICENSE" or path.startswith("skills/")


def source_files(snapshot):
    require(re.fullmatch(r"[0-9a-f]{40}", snapshot["commit"]), "Invalid source commit")
    tree = snapshot["tree"]
    require(tree["truncated"] is False, "Incomplete GitHub tree")
    files = {}
    for entry in tree["tree"]:
        source_path = safe_path(entry["path"])
        if source_path == "LICENSE":
            target = source_path
        elif source_path.startswith(SOURCE_PREFIX + "skills/"):
            target = source_path.removeprefix(SOURCE_PREFIX)
        else:
            continue
        if entry["type"] == "tree":
            continue
        require(entry["type"] == "blob" and entry["mode"] in ("100644", "100755"),
                f"Unsupported source entry: {source_path}")
        require(target not in files, f"Duplicate source path: {target}")
        data = snapshot["contents"][source_path].encode("utf-8")
        require(len(data) == entry["size"], f"Source size mismatch: {source_path}")
        digest = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
        require(digest == entry["sha"], f"Source hash mismatch: {source_path}")
        files[target] = data
    require("LICENSE" in files, "Source LICENSE is missing")
    require(any(re.fullmatch(r"skills/[^/]+/SKILL\.md", path) for path in files),
            "Source skills are missing")
    return files


def destination_files(snapshot):
    plugin = snapshot["plugin"]
    require(plugin["plugin_id"] == PLUGIN_ID and plugin["name"] == "hb"
            and plugin["scope"] == "USER" and plugin["discoverability"] == "PRIVATE",
            "Destination identity or privacy mismatch")
    require(bool(plugin["current_release_id"]), "Missing destination release")
    require(snapshot["next_offset"] is None, "Incomplete destination inventory")
    require(not snapshot.get("missing_paths") and not snapshot.get("size_limited_paths"),
            "Incomplete destination contents")
    files = {}
    for entry in snapshot["files"]:
        path = safe_path(entry["path"])
        require(path not in files, f"Duplicate destination path: {path}")
        data = snapshot["contents"][path].encode("utf-8")
        require(len(data) == entry["size_bytes"], f"Destination size mismatch: {path}")
        files[path] = data
    require("plugin.json" in files, "Destination plugin.json is missing")
    for path in MANIFESTS:
        if path in files:
            manifest = json.loads(files[path])
            require(manifest["name"] == "hb" and manifest["version"] == plugin["version"],
                    f"Destination manifest identity or version mismatch: {path}")
    return files


def next_version(version):
    match = re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version)
    require(match is not None, f"Unsupported hosted version: {version!r}")
    major, minor, patch = match.groups()
    return f"{major}.{minor}.{int(patch) + 1}"


def prepare(source, before, output):
    wanted = source_files(source)
    existing = destination_files(before)
    changed = sorted(path for path, data in wanted.items() if existing.get(path) != data)
    deleted = sorted(path for path in existing if managed(path) and path not in wanted)
    report = {
        "source_commit": source["commit"],
        "source_files": len(wanted),
        "changed_paths": changed,
        "delete_paths": deleted,
        "expected_release_id": before["plugin"]["current_release_id"],
        "version": before["plugin"]["version"],
        "status": "changed" if changed or deleted else "unchanged",
    }
    uploads = {path: wanted[path] for path in changed}
    if report["status"] == "changed":
        report["version"] = next_version(before["plugin"]["version"])
        for path in MANIFESTS:
            if path in existing:
                manifest = json.loads(existing[path])
                manifest["version"] = report["version"]
                uploads[path] = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    output.mkdir(parents=True, exist_ok=False)
    if uploads:
        archive = output / "update.zip"
        with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as package:
            for path, data in sorted(uploads.items()):
                entry = zipfile.ZipInfo(path)
                entry.create_system = 3
                entry.compress_type = zipfile.ZIP_DEFLATED
                mode = next((item["mode"] for item in source["tree"]["tree"]
                             if item["path"] == SOURCE_PREFIX + path), "100644")
                entry.external_attr = int(mode, 8) << 16
                package.writestr(entry, data)
        with zipfile.ZipFile(archive) as package:
            require(package.testzip() is None, "Invalid update archive")
            require(set(package.namelist()) == set(uploads), "Archive inventory mismatch")
            require(all(package.read(path) == data for path, data in uploads.items()),
                    "Archive contents mismatch")
        request = {"archive": str(archive.resolve()), "plugin_id": PLUGIN_ID,
                   "expected_release_id": report["expected_release_id"], "delete_paths": deleted}
        write_json(output / "request.json", request)
    write_json(output / "report.json", report)
    return report


def verify(source, before, after, report, release_id):
    wanted = source_files(source)
    existing = destination_files(before)
    actual = destination_files(after)
    require(report["source_commit"] == source["commit"], "Source snapshot changed")
    require(report["expected_release_id"] == before["plugin"]["current_release_id"],
            "Destination snapshot changed")
    require(after["plugin"]["current_release_id"] == release_id, "Release changed during verification")
    require(after["plugin"]["version"] == report["version"], "Published version mismatch")
    expected = {path: data for path, data in existing.items() if not managed(path)}
    expected.update(wanted)
    require(set(actual) == set(expected), "Published file inventory mismatch")
    for path, data in expected.items():
        if path in MANIFESTS:
            manifest = json.loads(data)
            manifest["version"] = report["version"]
            require(json.loads(actual[path]) == manifest, f"Published manifest changed: {path}")
        else:
            require(actual[path] == data, f"Published contents mismatch: {path}")
    old_metadata = copy.deepcopy(before["plugin"])
    new_metadata = copy.deepcopy(after["plugin"])
    for metadata in (old_metadata, new_metadata):
        metadata.pop("current_release_id")
        metadata.pop("version")
    require(old_metadata == new_metadata, "Published plugin metadata changed")
    return {"status": "verified", "source_commit": source["commit"],
            "release_id": release_id, "version": report["version"], "source_files": len(wanted)}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    prepare_parser = commands.add_parser("prepare")
    prepare_parser.add_argument("source", type=Path)
    prepare_parser.add_argument("before", type=Path)
    prepare_parser.add_argument("output", type=Path)
    verify_parser = commands.add_parser("verify")
    verify_parser.add_argument("source", type=Path)
    verify_parser.add_argument("before", type=Path)
    verify_parser.add_argument("after", type=Path)
    verify_parser.add_argument("report", type=Path)
    verify_parser.add_argument("release_id")
    commands.add_parser("task-prompt")
    args = parser.parse_args()
    if args.command == "task-prompt":
        script = Path(__file__).resolve()
        template = script.parents[1] / "docs/hb-sync-task.md"
        print(template.read_text(encoding="utf-8").replace(
            "<!-- SYNC_HELPER -->", "```python\n" + script.read_text(encoding="utf-8") + "```"))
        return
    read = lambda path: json.loads(path.read_text(encoding="utf-8"))
    if args.command == "prepare":
        result = prepare(read(args.source), read(args.before), args.output)
    else:
        result = verify(read(args.source), read(args.before), read(args.after),
                        read(args.report), args.release_id)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
