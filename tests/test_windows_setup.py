"""Native junction tests; this module intentionally fails on Windows without Git Bash."""

import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

from test_setup import STUB_CLAUDE

# The two lines that an interactive bash prints when it has no terminal.
NO_TERMINAL = ("bash: cannot set terminal process group", "bash: no job control in this shell")

# Stand-ins for git. They are functions from BASH_ENV, not PATH entries:
# bash.exe of Git puts its own git before each PATH entry that the test gives.
# This pull moves HEAD and puts a new script into the clone.
PULL_GIT = r"""git() {
  case "$3 ${4:-}" in
    "rev-parse HEAD") if [ -e "$2/.pulled" ]; then echo 2222222; else echo 1111111; fi ;;
    pull*)
      : > "$2/.pulled"
      cp "$2/pulled-setup.sh" "$2/scripts/setup.new" && mv "$2/scripts/setup.new" "$2/scripts/setup.sh"
      ;;
    *) return 1 ;;
  esac
}
"""

# This clone copies the fixture and records the URL.
CLONE_GIT = r"""git() {
  [ "$1" = clone ] || return 1
  printf '%s\n' "$2" > "$HOME/cloned-url"
  cp -R "$AGENTS_FIXTURE" "$3"
}
"""


@unittest.skipUnless(os.name == "nt", "native junction tests run on Windows CI")
class WindowsSetupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="agents setup ")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.home = self.base / "home"
        self.repo = self.base / "repo"
        self.shared = self.home / ".agents/skills"
        self.claude = self.home / ".claude/skills"
        self.claude.parent.mkdir(parents=True)
        self.repo.mkdir()
        (self.repo / "scripts").mkdir()
        shutil.copy2(
            Path(__file__).parents[1] / "scripts/setup.sh",
            self.repo / "scripts/setup.sh",
        )
        shutil.copytree(Path(__file__).parents[1] / "hooks", self.repo / "hooks")
        shutil.copytree(Path(__file__).parents[1] / "statusline", self.repo / "statusline")
        (self.repo / "global").mkdir()
        shutil.copy2(Path(__file__).parents[1] / "global/AGENTS.md", self.repo / "global/AGENTS.md")
        (self.repo / "AGENTS.md").write_text("Repository-only instructions must never be installed.\n")
        self.add_skill(self.repo / "plugins/hb/skills/shared-one")
        # The manifest of the plugin, with no dependency.
        (self.repo / "plugins/hb/.claude-plugin").mkdir()
        (self.repo / "plugins/hb/.claude-plugin/plugin.json").write_text('{"name": "hb"}\n')
        # The catalog of the clone, with the plugin hb.
        (self.repo / ".claude-plugin").mkdir()
        (self.repo / ".claude-plugin/marketplace.json").write_text(
            '{"name": "harrison-blair", "plugins": [{"name": "hb", "source": "./plugins/hb"}]}\n')
        self.env = dict(os.environ)
        # Git Bash accepts drive-letter paths with forward slashes and uses HOME
        # for the script's machine-local destinations.
        self.env["HOME"] = self.home.as_posix()
        self.env["USERPROFILE"] = self.home.as_posix()
        # The claude command is a stand-in: the real one would change the
        # plugins of the person who runs the tests.
        bin_dir = self.base / "bin"
        bin_dir.mkdir()
        (bin_dir / "claude").write_text(STUB_CLAUDE, encoding="utf-8", newline="\n")
        self.claude_state = self.base / "claude-stub"
        self.env["CLAUDE_STUB"] = self.claude_state.as_posix()
        self.env["PATH"] = str(bin_dir) + os.pathsep + self.env["PATH"]
        self.bash = shutil.which("bash")
        if not self.bash:
            raise AssertionError("Git for Windows Bash is required for native junction tests")
        version = subprocess.run([self.bash, "--version"], text=True, capture_output=True)
        self.assertEqual(version.returncode, 0, version.stderr)

    def add_skill(self, path):
        path.mkdir(parents=True)
        (path / "SKILL.md").write_text(
            "---\nname: %s\ndescription: Test skill.\n---\n" % path.name,
            encoding="utf-8",
        )
        return path

    def run_setup(self, mode="setup"):
        result = subprocess.run(
            [self.bash, "scripts/setup.sh", mode], cwd=self.repo,
            env=self.env, text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return result

    @staticmethod
    def is_junction(path):
        return path.is_junction()

    def make_junction(self, link, target):
        result = subprocess.run(
            ["cmd.exe", "/d", "/c", "mklink", "/J", str(link), str(target)],
            text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertTrue(self.is_junction(link), link)

    def remove_empty_directory(self, path):
        for child in path.iterdir():
            if child.is_junction():
                result = subprocess.run(
                    ["cmd.exe", "/d", "/c", "rmdir", str(child)],
                    text=True, capture_output=True,
                )
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            elif child.is_symlink():
                child.unlink()
            elif child.is_dir():
                shutil.rmtree(child)
            else:
                child.unlink()
        path.rmdir()

    def targets(self, *links):
        """For a failure message: each junction with the target that it records."""
        return "; ".join(
            "%s -> %s" % (link, os.readlink(link) if self.is_junction(link) else "(no junction)")
            for link in links
        )

    def claude_calls(self):
        """The arguments of each call of the claude stand-in, one line per call."""
        return (self.claude_state / "calls").read_text(encoding="utf-8").splitlines()

    def bash_env(self, definitions):
        """Give these definitions to each bash that is not interactive."""
        shim = self.base / "bash-env.sh"
        shim.write_text(definitions, encoding="utf-8", newline="\n")
        self.env["BASH_ENV"] = shim.as_posix()

    def git_root(self):
        """The folder of Git for Windows."""
        root = subprocess.run([self.bash, "-c", "cygpath -w /"], text=True, capture_output=True)
        self.assertEqual(root.returncode, 0, root.stderr)
        return Path(root.stdout.strip())

    def settings(self):
        return json.loads((self.home / ".claude/settings.json").read_text(encoding="utf-8"))

    def hook_command(self):
        """The command that setup wrote for the session start of Claude Code."""
        commands = [entry["command"] for group in self.settings()["hooks"]["SessionStart"]
                    for entry in group["hooks"]]
        self.assertEqual(len(commands), 1, commands)
        return commands[0]

    def assert_hook_names(self, clone):
        shell, script, mode = shlex.split(self.hook_command())
        self.assertTrue(Path(shell).is_file(), shell)
        self.assertTrue(os.path.samefile(script, clone / "scripts/setup.sh"), script)
        self.assertEqual(mode, "--sync")

    def start_interactive(self, profile):
        """Start setup as the .sh file type of Git for Windows starts it: bash --login -i.

        Return the result, and the error lines that are not from bash with no terminal.
        """
        (self.home / ".bash_profile").write_text(profile, encoding="utf-8", newline="\n")
        history = self.home / ".bash_history"
        history.write_text("first\nsecond\nthird\n", encoding="utf-8", newline="\n")
        self.env["HISTFILE"] = history.as_posix()
        # The path is full: the profile runs before bash opens the file.
        result = subprocess.run(
            [self.bash, "--login", "-i", (self.repo / "scripts/setup.sh").as_posix()],
            cwd=self.repo, env=self.env, text=True, capture_output=True,
            stdin=subprocess.DEVNULL,
        )
        errors = [line for line in result.stderr.splitlines()
                  if not line.startswith(NO_TERMINAL)]
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Next steps:", result.stdout)
        self.assertEqual(history.read_bytes(), b"first\nsecond\nthird\n")
        return result, errors

    def test_an_interactive_login_start_with_no_symlink_right_runs_to_the_end(self):
        paths = self.agents_paths()
        # The profile gives the function to the interactive shell. BASH_ENV
        # gives it to each other bash.
        no_links = "ln() { return 1; }\n"
        self.bash_env(no_links)
        _, errors = self.start_interactive(no_links)
        self.assertEqual(len(errors), 4, errors)
        for line in errors:
            self.assertIn("wrote a managed copy", line)
        for path in paths:
            self.assertEqual(path.read_text(encoding="utf-8"), self.marked_copy())
        self.assert_hook_names(self.repo)
        self.assertIn("statusline.py", self.settings()["statusLine"]["command"])

    def test_an_interactive_login_start_ignores_the_aliases_of_the_profile(self):
        # An alias with the name of a function of the script breaks its definition.
        _, errors = self.start_interactive("alias rm='rm -i'\nalias pull='git pull'\n")
        # A machine with no symlink right gets copies, with one line for each.
        self.assertEqual([line for line in errors if "wrote a managed copy" not in line], [])
        self.assertTrue(self.is_junction(self.shared / "shared-one"))
        self.assert_hook_names(self.repo)

    def processes(self, name):
        """The id and the command line of each process with this name."""
        listing = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command",
             "Get-CimInstance Win32_Process -Filter \"Name='%s'\" | "
             "ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.CommandLine }" % name],
            text=True, capture_output=True, stdin=subprocess.DEVNULL)
        self.assertEqual(listing.returncode, 0, listing.stderr)
        return [line.split(" ", 1) for line in listing.stdout.splitlines() if " " in line]

    def test_a_start_in_a_terminal_of_git_bash_waits_for_a_key_and_ends(self):
        # PowerShell gives ./scripts/setup.sh to the program of the .sh file
        # type. Git for Windows registers git-bash.exe, which runs
        # bash --login -i with the file in a terminal. mintty is the terminal
        # here, because it can write a log.
        log = self.base / "terminal.log"
        history = self.home / ".bash_history"
        history.write_text("first\n", encoding="utf-8", newline="\n")
        self.env.update(MSYSTEM="MINGW64", CHERE_INVOKING="1", HISTFILE=history.as_posix())

        def terminals():
            return [pid for pid, command in self.processes("mintty.exe")
                    if log.as_posix() in command]

        def key_waits():
            return [pid for pid, command in self.processes("dd.exe")
                    if "bs=1 count=1" in command]

        def close():
            for pid in terminals():
                subprocess.run(["taskkill", "/F", "/T", "/PID", pid], capture_output=True)

        terminal = subprocess.Popen(
            [str(self.git_root() / "usr/bin/mintty.exe"), "--log", log.as_posix(), "--exec",
             "/usr/bin/bash", "--login", "-i", str(self.repo / "scripts/setup.sh")],
            cwd=self.repo, env=self.env,
        )
        # The cleanups run in the opposite order: close, then wait.
        self.addCleanup(terminal.wait, 30)
        self.addCleanup(close)
        limit = time.time() + 120
        while not key_waits():
            self.assertLess(time.time(), limit, "the run did not get to the key wait")
            time.sleep(2)
        # The run waits for the key, and it does not hold the lock.
        time.sleep(2)
        waits = key_waits()
        self.assertEqual(len(waits), 1, waits)
        self.assertFalse((self.repo / ".sync.lock").exists())
        # The end of dd is the key. Then the script ends, and the window closes.
        subprocess.run(["taskkill", "/F", "/PID", waits[0]], capture_output=True, check=True)
        limit = time.time() + 60
        while terminals():
            self.assertLess(time.time(), limit, "the window did not close")
            time.sleep(2)
        text = log.read_text(encoding="utf-8", errors="replace")
        self.assertIn("Next steps:", text)
        self.assertIn("Press any button to continue...", text)
        for error in ("event not found", "syntax error", "command not found"):
            self.assertNotIn(error, text)
        self.assert_hook_names(self.repo)
        self.assertEqual(history.read_bytes(), b"first\n")

    def test_the_hook_command_runs_a_sync_with_the_path_of_a_default_git_installation(self):
        self.run_setup()
        command = self.hook_command()
        self.add_skill(self.repo / "plugins/hb/skills/new-skill")
        windows = Path(os.environ["SystemRoot"])
        # The installer of Git puts only its cmd folder on the PATH.
        path = [windows / "System32", windows, windows / "System32/WindowsPowerShell/v1.0",
                self.git_root() / "cmd", Path(sys.executable).parent, self.base / "bin"]
        env = dict(self.env, PATH=os.pathsep.join(str(entry) for entry in path))
        result = subprocess.run(command, shell=True, env=env, text=True, capture_output=True)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))
        self.assertTrue(self.is_junction(self.shared / "new-skill"))

    def test_a_python3_that_cannot_start_gives_the_work_to_python(self):
        # The Store alias of Windows has the name python3 and starts no Python.
        self.bash_env('python3() { echo "Python was not found" >&2; return 49; }\n')
        result = self.run_setup()
        self.assertNotIn("Python was not found", result.stderr)
        self.assert_hook_names(self.repo)
        command = self.settings()["statusLine"]["command"]
        self.assertTrue(command.startswith('python "'), command)
        # Claude Code gives the command to a shell, with the session as JSON.
        line = subprocess.run(command, shell=True, env=self.env, capture_output=True,
                              input=b'{"model": {"display_name": "Example"}}')
        self.assertEqual(line.returncode, 0, line.stderr)
        self.assertIn(b"Example", line.stdout)
        self.run_setup("--uninstall")
        self.assertNotIn("statusLine", self.settings())

    def dangling_junction(self, link, target):
        target.mkdir(parents=True)
        self.make_junction(link, target.resolve())
        target.rmdir()

    def test_pi_junctions_are_made_and_dead_ones_pruned(self):
        (self.repo / "pi/agents-autopull").mkdir(parents=True)
        extensions = self.home / ".pi/agent/extensions"
        extensions.mkdir(parents=True)
        old = extensions / "old-extension"
        self.dangling_junction(old, self.repo / "pi/old-extension")
        foreign = extensions / "foreign"
        self.dangling_junction(foreign, self.base / "missing")
        result = self.run_setup()
        self.assertIn("pruned: old-extension", result.stdout.splitlines())
        self.assertFalse(self.is_junction(old), self.targets(old))
        self.assertTrue(self.is_junction(foreign))
        link = extensions / "agents-autopull"
        self.assertTrue(self.is_junction(link))
        self.assertEqual(link.resolve(), (self.repo / "pi/agents-autopull").resolve())
        # Uninstall takes each junction into the pi folder of this clone.
        self.dangling_junction(old, self.repo / "pi/old-extension")
        self.run_setup("--uninstall")
        self.assertEqual(sorted(p.name for p in extensions.iterdir()), ["foreign"])

    def test_the_pi_junction_mermaid_goes_and_mermaid_render_takes_its_place(self):
        # pi/mermaid became pi/mermaid-render. The junction of an older install has no target now.
        (self.repo / "pi/mermaid-render").mkdir(parents=True)
        extensions = self.home / ".pi/agent/extensions"
        extensions.mkdir(parents=True)
        old = extensions / "mermaid"
        for option in ((), ("--sync",)):
            self.dangling_junction(old, self.repo / "pi/mermaid")
            result = self.run_setup(*option)
            # A sync writes no report.
            if not option:
                self.assertIn("pruned: mermaid", result.stdout.splitlines())
            self.assertFalse(self.is_junction(old), self.targets(old))
            link = extensions / "mermaid-render"
            self.assertTrue(self.is_junction(link))
            self.assertEqual(link.resolve(), (self.repo / "pi/mermaid-render").resolve())

    def test_a_broken_junction_in_the_claude_folder_goes_only_with_the_name_of_its_target(self):
        # The same test runs with symlinks in test_setup.py.
        local = self.add_skill(self.shared / "machine-shared")
        self.run_setup()
        different = self.claude / "different-name"
        self.dangling_junction(different, self.shared / "gone")
        shutil.rmtree(local)
        result = self.run_setup()
        self.assertIn("pruned: claude/machine-shared", result.stdout.splitlines())
        self.assertNotIn("pruned: claude/different-name", result.stdout.splitlines())
        self.assertFalse(self.is_junction(self.claude / "machine-shared"))
        self.assertTrue(self.is_junction(different), result.stdout)

    def test_a_new_lock_stops_a_sync_and_an_old_lock_is_reclaimed(self):
        lock = self.repo / ".sync.lock"
        lock.mkdir()
        result = self.run_setup("--sync")
        self.assertEqual((result.stdout, result.stderr), ("", ""))
        self.assertFalse(self.is_junction(self.shared / "shared-one"))
        self.assertTrue(lock.is_dir())
        old = time.time() - 3600
        os.utime(lock, (old, old))
        result = self.run_setup("--sync")
        self.assertIn("stale lock", result.stderr)
        self.assertTrue(self.is_junction(self.shared / "shared-one"))
        self.assertFalse(lock.exists())

    def test_a_pull_that_moves_head_starts_the_new_script_one_time(self):
        script = (self.repo / "scripts/setup.sh").read_bytes()
        marker = b'\nprintf pulled >> "$HOME/pulled-runs"\nmain "$@"'
        self.assertEqual(script.count(b'\nmain "$@"'), 1)
        (self.repo / "pulled-setup.sh").write_bytes(script.replace(b'\nmain "$@"', marker))
        self.bash_env(PULL_GIT)
        self.run_setup("--sync")
        self.assertEqual((self.home / "pulled-runs").read_text(encoding="utf-8"), "pulled")
        self.assertTrue(self.is_junction(self.shared / "shared-one"))
        self.assertFalse((self.repo / ".sync.lock").exists())

    def test_a_script_with_no_clone_makes_the_clone_and_gives_the_run_to_it(self):
        clone = self.base / "clone"
        loose = self.base / "loose/setup.sh"
        loose.parent.mkdir()
        shutil.copy2(self.repo / "scripts/setup.sh", loose)
        self.bash_env(CLONE_GIT)
        self.env.update(AGENTS_HOME=clone.as_posix(), AGENTS_FIXTURE=self.repo.as_posix())
        result = subprocess.run([self.bash, loose.as_posix()], cwd=self.base, env=self.env,
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("cloning", result.stdout)
        self.assertEqual((self.home / "cloned-url").read_text(encoding="utf-8").strip(),
                         "https://github.com/Harrison-Blair/agents.git")
        link = self.shared / "shared-one"
        self.assertTrue(self.is_junction(link))
        self.assertEqual(link.resolve(), (clone / "plugins/hb/skills/shared-one").resolve())
        self.assert_hook_names(clone)
        # The install, then the list of the plugins.
        self.assertEqual(len(self.claude_calls()), 2)
        self.assertIn("Next steps:", result.stdout)

    def run_powershell(self, shell, command, folder=None):
        return subprocess.run([shell, "-NoProfile", "-NonInteractive", "-Command", command],
                              cwd=folder or self.repo, env=self.env, text=True,
                              capture_output=True, stdin=subprocess.DEVNULL)

    def test_each_start_from_powershell_runs_to_the_end(self):
        git_bash = self.git_root() / "bin/bash.exe"
        ways = {"bash scripts/setup.sh": self.repo, "bash .\\scripts\\setup.sh": self.repo,
                '& "%s" scripts/setup.sh' % git_bash: self.repo,
                # The command of the README: the full Windows path of the script,
                # from a folder that is not the clone.
                '& "%s" "%s"' % (git_bash, self.repo / "scripts/setup.sh"): self.home}
        if shutil.which("sh"):
            ways["sh scripts/setup.sh"] = self.repo
        for shell in filter(shutil.which, ("powershell", "pwsh")):
            for way, folder in ways.items():
                with self.subTest(shell=shell, way=way):
                    result = self.run_powershell(shell, way, folder)
                    self.assertEqual((result.returncode, result.stderr), (0, ""), result.stdout)
                    self.assertIn("repo: ", result.stdout)
                    self.assertIn("Next steps:", result.stdout)
                    self.assert_hook_names(self.repo)

    def test_the_one_line_install_of_the_readme_runs_from_powershell(self):
        # The README gives this line with the URL of the script on GitHub.
        url = (self.repo / "scripts/setup.sh").resolve().as_uri()
        line = '& "%s" -c "curl -fsSL %s | sh"' % (self.git_root() / "bin/bash.exe", url)
        self.env["AGENTS_HOME"] = self.repo.as_posix()
        for shell in filter(shutil.which, ("powershell", "pwsh")):
            with self.subTest(shell=shell):
                result = self.run_powershell(shell, line)
                self.assertEqual((result.returncode, result.stderr), (0, ""), result.stdout)
                self.assertIn("using clone: ", result.stdout)
                self.assertIn("Next steps:", result.stdout)
                self.assert_hook_names(self.repo)

    def test_fresh_and_repeated_setup_create_real_root_and_junctions(self):
        local = self.add_skill(self.shared / "machine-shared")
        for _ in range(2):
            self.run_setup()
            self.assertTrue(self.claude.is_dir())
            self.assertFalse(self.is_junction(self.claude))
            link = self.shared / "shared-one"
            self.assertTrue(self.is_junction(link))
            self.assertEqual(link.resolve(), (self.repo / "plugins/hb/skills/shared-one").resolve())
            # Claude Code gets the skill of the clone from the plugin, and a
            # junction only for the machine-local skill.
            self.assertFalse((self.claude / "shared-one").exists())
            self.assertTrue(self.is_junction(self.claude / "machine-shared"))
            self.assertEqual((self.claude / "machine-shared").resolve(), local.resolve())
        # Each setup ran one install and asked one time for the plugins.
        calls = self.claude_calls()
        self.assertEqual(len(calls), 4)
        self.assertTrue(all(call.startswith("plugin install hb --marketplace ")
                            for call in calls[::2]))
        self.assertEqual(calls[1::2], ["plugin list --json"] * 2)

    def test_legacy_junction_migration_preserves_targets(self):
        self.run_setup()
        self.add_skill(self.shared / "machine-shared")
        self.remove_empty_directory(self.claude)
        self.make_junction(self.claude, self.shared)
        self.run_setup("--sync")
        self.assertFalse(self.is_junction(self.claude))
        migrated = self.claude / "machine-shared"
        self.assertTrue(self.is_junction(migrated))
        self.assertEqual(migrated.resolve(), (self.shared / "machine-shared").resolve())
        self.assertFalse((self.claude / "shared-one").exists())
        self.assertTrue((self.shared / "machine-shared/SKILL.md").is_file())

    def test_stale_junctions_are_pruned_and_other_junctions_survive(self):
        doomed = self.add_skill(self.repo / "plugins/hb/skills/doomed")
        doomed_local = self.add_skill(self.shared / "doomed-local")
        self.run_setup()
        self.assertTrue(self.is_junction(self.shared / "doomed"))
        self.assertTrue(self.is_junction(self.claude / "doomed-local"))
        external = self.add_skill(self.base / "external")
        self.make_junction(self.shared / "unrelated", external)
        local = self.add_skill(self.shared / "machine-shared")
        shutil.rmtree(doomed)
        shutil.rmtree(doomed_local)
        result = self.run_setup("--sync")
        self.assertFalse(self.is_junction(self.shared / "doomed"))
        self.assertFalse((self.shared / "doomed").exists())
        self.assertFalse(self.is_junction(self.claude / "doomed-local"))
        self.assertFalse((self.claude / "doomed-local").exists())
        # A junction out of this setup's reach, and the real directories on the
        # far side of every junction, are untouched.
        self.assertTrue(self.is_junction(self.shared / "unrelated"))
        self.assertEqual((self.shared / "unrelated").resolve(), external.resolve())
        self.assertTrue((external / "SKILL.md").is_file())
        self.assertTrue((local / "SKILL.md").is_file())
        self.assertTrue(self.is_junction(self.shared / "shared-one"))
        self.assertEqual(result.returncode, 0)

    def test_uninstall_removes_junctions_and_leaves_real_directories(self):
        self.run_setup()
        # A junction of an older setup that no install has removed.
        self.make_junction(self.claude / "shared-one", self.shared / "shared-one")
        external = self.add_skill(self.base / "external")
        self.make_junction(self.claude / "unrelated", external)
        local = self.add_skill(self.claude / "claude-only")
        result = self.run_setup("--uninstall")
        self.assertIn("removed:", result.stdout)
        for gone in (self.claude / "shared-one", self.shared / "shared-one"):
            self.assertFalse(self.is_junction(gone), gone)
            self.assertFalse(gone.exists(), gone)
        self.assertTrue(self.claude.is_dir())
        self.assertFalse(self.is_junction(self.claude))
        self.assertTrue(self.is_junction(self.claude / "unrelated"))
        self.assertTrue((external / "SKILL.md").is_file())
        self.assertTrue((local / "SKILL.md").is_file())
        self.assertTrue((self.repo / "plugins/hb/skills/shared-one/SKILL.md").is_file())
        self.assertEqual(self.claude_calls()[2:], [
            "plugin marketplace list --json",
            "plugin uninstall hb@harrison-blair --prune -y",
            "plugin marketplace remove harrison-blair",
        ])

    def test_local_folders_conflicts_and_unrelated_junctions_survive(self):
        self.run_setup()
        local = self.add_skill(self.claude / "claude-only")
        external = self.add_skill(self.base / "external")
        unrelated = self.claude / "unrelated"
        self.make_junction(unrelated, external)
        # A machine-local skill that has the name of the folder of Claude Code.
        self.add_skill(self.shared / "claude-only")
        self.add_skill(self.repo / "plugins/hb/skills/new-skill")
        result = self.run_setup("--sync")
        self.assertIn("left untouched", result.stderr)
        self.assertTrue((local / "SKILL.md").is_file())
        self.assertFalse(self.is_junction(local))
        self.assertTrue(self.is_junction(unrelated))
        self.assertEqual(unrelated.resolve(), external.resolve())
        self.assertTrue(self.is_junction(self.shared / "new-skill"))
        self.assertFalse((self.claude / "new-skill").exists())

    def test_a_junction_into_another_clone_gets_no_claude_junction(self):
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        (other / "scripts/setup.sh").touch()
        (other / "hooks").mkdir()
        skill = self.add_skill(other / "plugins/hb/skills/newer-only")
        self.add_skill(self.shared / "machine-shared")
        self.make_junction(self.shared / "newer-only", skill)
        self.run_setup()
        self.assertFalse((self.claude / "newer-only").exists())
        self.assertTrue(self.is_junction(self.claude / "machine-shared"))
        self.assertTrue(self.is_junction(self.shared / "newer-only"))

    def test_sync_from_moved_clone_replaces_dangling_junctions(self):
        self.run_setup()
        link = self.shared / "shared-one"
        self.assertTrue(self.is_junction(link))
        moved = self.base / "moved"
        self.repo.rename(moved)
        self.repo = moved
        self.assertFalse(link.exists())
        self.run_setup("--sync")
        self.assertTrue(self.is_junction(link))
        self.assertEqual(link.resolve(), (moved / "plugins/hb/skills/shared-one").resolve())

    def test_a_junction_into_an_old_skills_folder_that_stays_is_replaced(self):
        # Git removes only tracked files. An ignored file keeps the old folder
        # after the pull that moved the skills, so the old junction has a target.
        old = self.repo / "skills/shared-one"
        leftover = old / "scripts/__pycache__/tool.pyc"
        leftover.parent.mkdir(parents=True)
        leftover.write_bytes(b"")
        self.shared.mkdir(parents=True)
        link = self.shared / "shared-one"
        # setup.sh wrote the physical path of the clone, which has long names.
        self.make_junction(link, old.resolve())
        result = self.run_setup()
        self.assertIn("relinked: shared-one", result.stdout.splitlines())
        self.assertNotIn("left untouched", result.stderr)
        self.assertTrue(self.is_junction(link), self.targets(link))
        self.assertEqual(link.resolve(), (self.repo / "plugins/hb/skills/shared-one").resolve())
        self.assertFalse((self.claude / "shared-one").exists())
        self.assertTrue(leftover.is_file())

    def test_junctions_into_the_old_skills_folder_for_removed_skills_are_pruned(self):
        # "gone" has no target. An ignored file keeps the old folder of "stays".
        # No one of the two is a skill of the clone now.
        gone = self.repo / "skills/gone"
        gone.mkdir(parents=True)
        leftover = self.repo / "skills/stays/scripts/__pycache__/tool.pyc"
        leftover.parent.mkdir(parents=True)
        leftover.write_bytes(b"")
        external = self.add_skill(self.base / "external")
        self.shared.mkdir(parents=True)
        self.make_junction(self.shared / "gone", gone.resolve())
        self.make_junction(self.shared / "stays", (self.repo / "skills/stays").resolve())
        self.make_junction(self.shared / "unrelated", external)
        gone.rmdir()
        result = self.run_setup()
        for name in ("gone", "stays"):
            self.assertIn("pruned: %s" % name, result.stdout.splitlines())
            self.assertFalse(self.is_junction(self.shared / name), self.targets(self.shared / name))
            self.assertFalse((self.shared / name).exists(), name)
        self.assertTrue(leftover.is_file())
        self.assertTrue(self.is_junction(self.shared / "unrelated"))
        self.assertTrue((external / "SKILL.md").is_file())
        self.assertTrue(self.is_junction(self.shared / "shared-one"))

    def test_old_junctions_go_after_the_plugin_install_and_local_ones_stay(self):
        mod = self.repo / "mods/example-mod"
        (mod / ".claude-plugin").mkdir(parents=True)
        (mod / ".claude-plugin/plugin.json").write_text('{"name": "example-mod"}\n')
        local = self.add_skill(self.shared / "machine-shared")
        self.run_setup()
        # The junctions that setup made before Claude Code got the plugin.
        skill_link = self.claude / "shared-one"
        mod_link = self.claude / "example-mod"
        self.make_junction(skill_link, self.shared / "shared-one")
        # setup.sh wrote the physical path of the clone, which has long names.
        # The temporary directory of the test can have a short name in it.
        self.make_junction(mod_link, mod.resolve())
        for _ in range(2):
            self.run_setup("--sync")
            for link in (skill_link, mod_link):
                # setup.sh takes a junction for its own by the spelling of the
                # target, so a failure shows it beside one that setup.sh wrote.
                self.assertFalse(self.is_junction(link),
                                 self.targets(link, self.shared / "shared-one"))
                self.assertFalse(link.exists(), link)
            self.assertTrue(self.is_junction(self.claude / "machine-shared"))
            self.assertEqual((self.claude / "machine-shared").resolve(), local.resolve())
            self.assertTrue(self.is_junction(self.shared / "shared-one"))
            self.assertTrue((self.repo / "plugins/hb/skills/shared-one/SKILL.md").is_file())
            self.assertTrue((mod / ".claude-plugin/plugin.json").is_file())
        # Setup ran one install and asked one time for the plugins, to list the mod.
        # The first --sync ran one install. The second --sync found no old junction and ran no install.
        calls = self.claude_calls()
        self.assertEqual(calls.count("plugin list --json"), 1)
        self.assertEqual(len(calls), 3)
        self.make_junction(mod_link, mod.resolve())
        result = self.run_setup("--uninstall")
        self.assertFalse(self.is_junction(mod_link), self.targets(mod_link) + "\n" + result.stdout)
        self.assertFalse(mod_link.exists())
        self.assertTrue((mod / ".claude-plugin/plugin.json").is_file())

    def agents_paths(self):
        (self.home / ".codex").mkdir(exist_ok=True)
        (self.home / ".pi/agent").mkdir(parents=True, exist_ok=True)
        return [self.home / ".agents/AGENTS.md", self.home / ".claude/CLAUDE.md",
                self.home / ".codex/AGENTS.md", self.home / ".pi/agent/AGENTS.md"]

    def marked_copy(self):
        first, rest = (self.repo / "global/AGENTS.md").read_text(encoding="utf-8").split("\n", 1)
        clone = subprocess.run([self.bash, "-c", "cd \"$1\" && pwd -P", "_",
                                self.repo.as_posix()], text=True, capture_output=True)
        return first.replace("<clone>", clone.stdout.strip()) + "\n" + rest

    def test_agents_md_links_are_real_symlinks_when_allowed(self):
        paths = self.agents_paths()
        result = self.run_setup()
        if "wrote a managed copy" in result.stderr:
            self.skipTest("this runner cannot create symlinks: " + result.stderr)
        for path in paths:
            self.assertTrue(path.is_symlink(), path)
            self.assertEqual(path.read_text(encoding="utf-8"),
                             (self.repo / "global/AGENTS.md").read_text(encoding="utf-8"))
        self.run_setup("--uninstall")
        for path in paths:
            self.assertFalse(path.exists() or path.is_symlink(), path)

    def test_agents_md_falls_back_to_marked_copies_and_refreshes_them(self):
        paths = self.agents_paths()
        # An `ln` that cannot link stands in for missing symlink rights. It is
        # a function from BASH_ENV, not a PATH entry: Git's bash.exe launcher
        # puts /usr/bin ahead of any PATH the test passes in.
        calls = self.base / "ln-calls"
        shim = self.base / "no-symlinks.sh"
        shim.write_text('ln() { echo "$*" >> "%s"; return 1; }\n' % calls.as_posix(),
                        encoding="utf-8")
        self.env["BASH_ENV"] = shim.as_posix()
        result = self.run_setup()
        self.assertTrue(calls.is_file(), "the ln shim never ran")
        self.assertEqual(result.stderr.count("wrote a managed copy"), 4, result.stderr)
        for path in paths:
            self.assertFalse(path.is_symlink(), path)
            self.assertEqual(path.read_text(encoding="utf-8"), self.marked_copy())
        result = self.run_setup("--sync")
        self.assertNotIn("wrote a managed copy", result.stderr)
        with (self.repo / "global/AGENTS.md").open("a", encoding="utf-8") as handle:
            handle.write("new rule\n")
        result = self.run_setup("--sync")
        self.assertEqual(result.stderr.count("wrote a managed copy"), 4, result.stderr)
        for path in paths:
            self.assertTrue(path.read_text(encoding="utf-8").endswith("new rule\n"), path)
        self.run_setup("--uninstall")
        for path in paths:
            self.assertFalse(path.exists(), path)

    def test_legacy_agents_md_symlink_migrates(self):
        paths = self.agents_paths()
        result = self.run_setup()
        if "wrote a managed copy" in result.stderr:
            self.skipTest("this runner cannot create symlinks: " + result.stderr)
        paths[0].unlink()
        paths[0].symlink_to(self.repo / "AGENTS.md")
        self.run_setup("--sync")
        for path in paths:
            self.assertEqual(path.resolve(), (self.repo / "global/AGENTS.md").resolve())
            self.assertEqual(path.read_text(encoding="utf-8"),
                             (self.repo / "global/AGENTS.md").read_text(encoding="utf-8"))
        self.assertNotIn("wrote a managed copy", self.run_setup("--sync").stderr)

    def test_legacy_agents_md_copies_migrate_without_symlink_rights(self):
        paths = self.agents_paths()
        paths[0].parent.mkdir(parents=True, exist_ok=True)
        legacy = self.marked_copy().replace("/global/AGENTS.md. Edit it there", "/AGENTS.md. Edit it there", 1)
        for path in paths:
            path.write_text(legacy, encoding="utf-8")
        shim = self.base / "no-symlinks.sh"
        shim.write_text('ln() { return 1; }\n', encoding="utf-8")
        self.env["BASH_ENV"] = shim.as_posix()
        self.run_setup("--sync")
        for path in paths:
            self.assertFalse(path.is_symlink(), path)
            self.assertEqual(path.read_text(encoding="utf-8"), self.marked_copy())
        self.assertNotIn("wrote a managed copy", self.run_setup("--sync").stderr)
        self.run_setup("--uninstall")
        for path in paths:
            self.assertFalse(path.exists(), path)

    def run_powershell_merge(self, hooks, action="merge"):
        """Merge the Cursor template with no Python, so PowerShell runs."""
        definitions = (self.repo / "scripts/setup.sh").read_text(encoding="utf-8")
        harness = self.repo / "scripts/powershell-merge.sh"
        # The definitions leave PYTHON empty: only main looks for a Python.
        harness.write_text(definitions.split('\nmain "$@"')[0] + r'''
merge_hooks "$1" "$REPO/hooks/cursor.json" "$2"
''', encoding="utf-8")
        return subprocess.run([self.bash, "scripts/powershell-merge.sh", hooks.as_posix(),
                               action], cwd=self.repo, env=self.env, text=True,
                              capture_output=True)

    def test_powershell_merges_cursor_hooks_and_leaves_bad_files(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        hooks = cursor / "hooks.json"
        herdr = {"command": "bash '/home/x/.cursor/herdr-agent-state.sh' session"}
        hooks.write_text(json.dumps({"hooks": {"sessionStart": [herdr]}, "version": 1}),
                         encoding="utf-8")
        result = self.run_powershell_merge(hooks)
        self.assertEqual(result.returncode, 0, result.stderr)
        entries = json.loads(hooks.read_text(encoding="utf-8"))["hooks"]["sessionStart"]
        self.assertEqual(entries[0], herdr)
        self.assertEqual(len(entries), 2, [entries, result.stdout, result.stderr])
        self.assertTrue(entries[1]["command"].endswith('/scripts/setup.sh" --sync'))
        result = self.run_powershell_merge(hooks, "remove")
        self.assertEqual(json.loads(hooks.read_text(encoding="utf-8"))["hooks"]["sessionStart"],
                         [herdr])
        for content in ("{", '{"hooks": []}', '{"hooks": {"sessionStart": {}}}'):
            with self.subTest(content=content):
                hooks.write_text(content, encoding="utf-8")
                result = self.run_powershell_merge(hooks)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(hooks.read_text(encoding="utf-8"), content)
                self.assertIn("by hand", result.stderr)


if __name__ == "__main__":
    unittest.main()
