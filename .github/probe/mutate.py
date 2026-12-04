"""Temporary. Break one function of scripts/setup.sh at a time, and show that its test fails."""

from pathlib import Path
import subprocess
import sys

SCRIPT = Path("scripts/setup.sh")
BREAKS = [
    {
        "old": "    prune_junctions \"$dir\" \"$REPO/pi\"",
        "new": "    :",
        "tests": [
            "test_pi_junctions_are_made_and_dead_ones_pruned"
        ]
    },
    {
        "old": "    if mkdir \"$LOCK\" 2>/dev/null; then",
        "new": "    if mkdir -p \"$LOCK\" 2>/dev/null; then",
        "tests": [
            "test_a_new_lock_stops_a_sync_and_an_old_lock_is_reclaimed"
        ]
    },
    {
        "old": "  reexec \"$@\"",
        "new": "  return 0",
        "tests": [
            "test_a_pull_that_moves_head_starts_the_new_script_one_time"
        ]
    },
    {
        "old": "    git clone \"$REPO_URL\" \"$clone\" || { echo \"error: git clone failed\" >&2; return 1; }",
        "new": "    true",
        "tests": [
            "test_a_script_with_no_clone_makes_the_clone_and_gives_the_run_to_it"
        ]
    },
    {
        "old": "    setup) pull \"$@\"; reconcile; report_mods; next_steps; pause ;;",
        "new": "    setup) pull \"$@\"; exit 3 ;;",
        "tests": [
            "test_each_start_from_powershell_runs_to_the_end",
            "test_the_one_line_install_of_the_readme_runs_from_powershell"
        ]
    }
]

original = SCRIPT.read_bytes()
passed = []
for item in BREAKS:
    old, new = item["old"].encode(), item["new"].encode()
    assert original.count(old) == 1, old
    SCRIPT.write_bytes(original.replace(old, new))
    for test in item["tests"]:
        run = subprocess.run([sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests",
                              "-p", "test_windows_setup.py", "-k", test],
                             text=True, capture_output=True)
        print("== %s with %r: exit code %d" % (test, item["new"], run.returncode))
        print(run.stderr[-3000:])
        if run.returncode == 0:
            passed.append(test)
    SCRIPT.write_bytes(original)
print("tests that passed with a broken function:", passed)
sys.exit(1 if passed else 0)
