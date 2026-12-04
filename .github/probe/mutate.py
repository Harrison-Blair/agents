"""Temporary. Break the setup branch of scripts/setup.sh, and show that the start test fails."""

from pathlib import Path
import subprocess
import sys

SCRIPT = Path("scripts/setup.sh")
OLD = b'    setup) pull "$@"; reconcile; report_mods; next_steps; pause ;;'
NEW = b'    setup) pull "$@"; exit 3 ;;'
TEST = "test_each_start_from_powershell_runs_to_the_end"

original = SCRIPT.read_bytes()
assert original.count(OLD) == 1
SCRIPT.write_bytes(original.replace(OLD, NEW))
run = subprocess.run([sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests",
                      "-p", "test_windows_setup.py", "-k", TEST],
                     text=True, capture_output=True)
SCRIPT.write_bytes(original)
print("== %s with %r: exit code %d" % (TEST, NEW.decode(), run.returncode))
print(run.stderr)
# A subtest of the README form has the script below the fixture folder "repo",
# with backslashes. The label of a subtest shows each backslash two times.
failed = [line for line in run.stderr.splitlines()
          if line.startswith("FAIL: ") and "repo\\\\scripts\\\\setup.sh" in line]
print("failed subtests of the README form: %d" % len(failed))
sys.exit(0 if len(failed) == 2 else 1)
