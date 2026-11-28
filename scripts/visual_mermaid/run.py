"""Run an interactive visual pass on seeded and agent-authored Mermaid diagrams."""
import argparse
import concurrent.futures
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import platform
import shutil
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

from cases import CASES, SECOND_GRAPH
from checks import evaluate
from sessions import Session

ROOT = Path(__file__).resolve().parents[2]
ROWS = 90
NORMAL = 96
NARROW = 48
STAGES = ("normal", "narrow", "wide", "reopen")


class Terminal:
    def __init__(self, process):
        self.process = process

    def request(self, op, **values):
        self.process.stdin.write(json.dumps({"op": op, **values}) + "\n")
        self.process.stdin.flush()
        response = self.process.stdout.readline()
        if not response:
            raise RuntimeError("Terminal capture process exited. See its diagnostic log.")
        message = json.loads(response)
        if not message["ok"]:
            raise RuntimeError(message["error"])
        return message.get("result")


@contextmanager
def terminal(log):
    with log.open("w", encoding="utf-8") as stderr:
        with subprocess.Popen(["node", str(Path(__file__).with_name("terminal.cjs"))],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=stderr,
                              text=True, encoding="utf-8") as process:
            try:
                yield Terminal(process)
            finally:
                process.stdin.close()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()


def region(screen):
    """Ignore prompt and chrome. A marker can share a line with a harness bullet."""
    lines = screen.split("\n")
    begins = [i for i, line in enumerate(lines) if line.strip().lstrip("●•").strip() == "MVA_BEGIN"]
    if not begins:
        return None
    first = begins[-1] + 1
    last = next((i for i in range(first, len(lines)) if lines[i].strip() == "MVA_END"), len(lines))
    return first, last - 1, "\n".join(lines[first:last]), last < len(lines)


def wait_frame(term, session, stage, deadline, observe=None):
    """Wait for stable display and a completed answer. Post-resize redrawing may lag."""
    previous = ""
    stable_since = time.monotonic()
    while time.monotonic() < deadline:
        frame = term.request("read")
        screen = frame["text"]
        if frame["died"]:
            raise RuntimeError("Harness exited before the requested display state.")
        keys = session.interact(screen)
        if keys:
            term.request("write", value=keys.decode())
        boundaries = region(screen)
        if not boundaries or not boundaries[3]:
            answer = session.answer()
            if answer and ("MVA_BEGIN" not in answer or "MVA_END" not in answer):
                raise RuntimeError("The authored answer omitted a requested audit boundary.")
        if boundaries:
            _, _, body, ended = boundaries
            if observe and not ended:
                observe(boundaries)
            if ended:
                if previous != body:
                    previous, stable_since = body, time.monotonic()
                elif time.monotonic() - stable_since >= 1 and session.answer():
                    return
        time.sleep(0.12)
    raise TimeoutError(f"{stage}: no settled marked response in the visible terminal.")


def frame_result(term, directory, case, harness, stage, width):
    pixels = term.request("save", file=str(directory / f"{stage}.png"), inspect=True, streaming=stage == "stream")
    screen = pixels.pop("text")
    (directory / f"{stage}.txt").write_text(screen, encoding="utf-8")
    bounds = region(screen)
    text = bounds[2] if bounds else ""
    status, reason = evaluate(case, text, harness, stage, width)
    if stage == "stream" and bounds and bounds[3]:
        status, reason = "unverified", "Reply completed during frame capture."
    if pixels["invisible"] and status == "passed":
        status = "failed"
        reason = f'{pixels["invisible"]} text or connector cells showed no discernible glyph contrast.'
    return {"stage": stage, "width": width, "status": status, "reason": reason,
            "image": f"{stage}.png", "screen": f"{stage}.txt", "pixels": pixels}


def fixture_matches(case, answer):
    if not case.source:
        return True
    blocks = re.findall(r"^[ \t]*```mermaid[ \t]*\r?\n(.*?)^[ \t]*```[ \t]*$", answer,
                        re.MULTILINE | re.DOTALL)
    expected = [case.source, SECOND_GRAPH] if case.id == "stream" else [case.source]

    def normalize(block):
        return [line.strip() for line in block.splitlines() if line.strip()]

    return [normalize(block) for block in blocks] == [normalize(block) for block in expected]


def audit_case(term, harness, case, directory, scratch, timeout):
    directory.mkdir()
    session = Session(harness, ROOT, scratch)
    results = []

    def observe(bounds):
        if any(item["stage"] == "stream" for item in results) or session.answer():
            return
        if evaluate(case, bounds[2], harness, "stream")[0] == "passed":
            results.append(frame_result(term, directory, case, harness, "stream", NORMAL))

    try:
        for stage, cols in zip(STAGES, (NORMAL, NARROW, NORMAL, NORMAL)):
            try:
                if stage in ("normal", "reopen"):
                    term.request("start", argv=session.command(case.prompt, resume=(stage == "reopen")),
                                 cwd=str(session.cwd), env=session.env, cols=cols, rows=ROWS)
                else:
                    term.request("resize", cols=cols, rows=ROWS)
                duration = timeout if stage == "normal" else min(timeout, 20)
                observer = observe if case.id == "stream" and stage == "normal" else None
                wait_frame(term, session, stage, time.monotonic() + duration, observer)
                results.append(frame_result(term, directory, case, harness, stage, cols))
            except (RuntimeError, OSError, ValueError) as err:
                result = {"stage": stage, "width": cols, "status": "unverified", "reason": str(err)}
                # Retain evidence of a missing/offscreen answer without saving an authentication screen.
                if session.answer():
                    frame = term.request("save", file=str(directory / f"{stage}.png"), inspect=False)
                    (directory / f"{stage}.txt").write_text(frame["text"], encoding="utf-8")
                    result.update(image=f"{stage}.png", screen=f"{stage}.txt")
                results.append(result)
                if stage == "normal" and not session.answer():
                    break
    finally:
        term.request("stop")

    answer = session.answer()
    if answer:
        (directory / "answer.md").write_text(answer, encoding="utf-8")
        if not fixture_matches(case, answer):
            for row in results:
                row.update(status="unverified", reason="Authored Mermaid differs from the requested fixture. See answer.md.")
    for stage in STAGES + (("stream",) if case.id == "stream" else ()):
        if not any(row["stage"] == stage for row in results):
            reason = ("No sampled intermediate frame showed the first drawing alone."
                      if stage == "stream" else "No completed answer available for this state.")
            results.append({"stage": stage, "width": NARROW if stage == "narrow" else NORMAL,
                            "status": "unverified", "reason": reason})
    return results


def audit_harness(harness, cases, output, timeout):
    directory = output / harness
    directory.mkdir()
    launcher = shutil.which(harness)
    if launcher:
        info = subprocess.run([launcher, "--version"], capture_output=True, text=True, timeout=15)
        if info.returncode == 0:
            (directory / "version.txt").write_text(info.stdout.strip() + "\n", encoding="utf-8")
    records = []
    with terminal(directory / "capture.log") as term:
        for case in cases:
            with tempfile.TemporaryDirectory(prefix=f"mermaid-{harness}-") as scratch:
                try:
                    rows = audit_case(term, harness, case, directory / case.id, Path(scratch), timeout)
                except (OSError, ValueError, RuntimeError) as err:
                    rows = [{"stage": "launch", "status": "unverified", "reason": str(err)}]
            for row in rows:
                row.update(harness=harness, case=case.id)
            records.extend(rows)
            (directory / "results.json").write_text(json.dumps(records, indent=2), encoding="utf-8")
            print(harness, case.id, ", ".join(r["stage"] + "=" + r["status"] for r in rows), flush=True)
    return records


def write_report(output, rows):
    lines = ["# Mermaid terminal visual audit", "", f"Platform: {platform.platform()}", "",
             "Chromium rasterized a live xterm.js screen from each interactive harness. "
             "Screenshots use the browser monospace font and the audit terminal palette. "
             "Host-terminal fonts, GPU compositing and monitor settings can differ.", "",
             "| Harness | Passed | Failed | Unverified |", "| --- | ---: | ---: | ---: |"]
    for harness in sorted({row["harness"] for row in rows}):
        counts = Counter(row["status"] for row in rows if row["harness"] == harness)
        version = output / harness / "version.txt"
        name = f"[{harness}]({harness}/version.txt)" if version.exists() else harness
        lines.append(f"| {name} | {counts['passed']} | {counts['failed']} | {counts['unverified']} |")
    findings = {}
    for row in rows:
        if row["status"] != "passed":
            key = (row["harness"], row["case"], row["reason"])
            findings.setdefault(key, []).append(row)
    if findings:
        lines += ["", "## Findings", ""]
        for (harness, case, reason), observations in findings.items():
            stages = ", ".join(item["stage"] for item in observations)
            sample = observations[0]
            label = f"{harness} / {case}"
            if sample.get("image"):
                label = f"[{label}]({harness}/{case}/{sample['image']})"
            lines.append(f"- {label} ({stages}). {reason}")
    lines += ["", "## Observations", "",
              "| Harness | Case | State | Columns | Result | Evidence | Observation |",
              "| --- | --- | --- | ---: | --- | --- | --- |"]
    for row in rows:
        reason = row["reason"].replace("|", "\\|").replace("\n", " ")
        evidence = "—"
        if row.get("image"):
            directory = row["harness"] + "/" + row["case"] + "/"
            evidence = f"[PNG]({directory}{row['image']}) · [cells]({directory}{row['screen']})"
        lines.append(f"| {row['harness']} | {row['case']} | {row['stage']} | {row.get('width','—')} "
                     f"| {row['status']} | {evidence} | {reason} |")
    (output / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (output / "results.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--harness", choices=["claude", "codex", "pi"], action="append")
    parser.add_argument("--case", choices=[case.id for case in CASES], action="append")
    parser.add_argument("--output", type=Path, default=ROOT / "test-results/mermaid-visual")
    parser.add_argument("--timeout", type=int, default=120, help="Seconds for each new answer")
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive")
    cases = [case for case in CASES if not args.case or case.id in args.case]
    output = args.output.resolve() / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    output.mkdir(parents=True)
    rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(audit_harness, name, cases, output, args.timeout): name
                   for name in dict.fromkeys(args.harness or ["claude", "codex", "pi"])}
        for future in concurrent.futures.as_completed(futures):
            try:
                rows.extend(future.result())
            except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as err:
                rows.append({"harness": futures[future], "case": "setup", "stage": "launch",
                             "status": "unverified", "reason": str(err)})
    rows.sort(key=lambda row: (row["harness"], row["case"]))
    write_report(output, rows)
    print(output / "report.md")
    return int(any(row["status"] != "passed" for row in rows))


if __name__ == "__main__":
    sys.exit(main())
