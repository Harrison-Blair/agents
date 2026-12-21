"""Filesystem regression tests: python3 -m unittest discover -s tests -v.

Fixtures redirect the script's home references to AGENTS_TEST_HOME rather than
changing HOME or touching the user's actual configuration. Windows command
boundaries are simulated; native junction behavior needs a Git Bash smoke test.
"""

import json
import os
from pathlib import Path
import select
import shutil
import subprocess
import sys
import tempfile
import time
import unittest


SOURCE = Path(__file__).resolve().parents[1]

# Offline stand-in for git. Every fixture repo is a plain directory, so the
# work-tree probe has to be answered for the script to accept it as a clone.
STUB_GIT = r"""#!/bin/sh
[ "$3" = rev-parse ] && [ "$4" = --show-toplevel ] && { echo "$2"; exit 0; }
exit 1
"""

# A fake git whose pull moves HEAD and rewrites the script, so the sync has to
# hand off to the new copy. The inserted line records every run of that copy.
REEXEC_GIT = r"""#!/bin/sh
repo="$2"
state="$repo/.pulled"
case "$3 ${4:-}" in
  "rev-parse --show-toplevel") echo "$repo" ;;
  "rev-parse HEAD") if [ -e "$state" ]; then echo 2222222; else echo 1111111; fi ;;
  pull*)
    : > "$state"
    awk 'BEGIN { patched = 0 }
      /^main "\$@"$/ && patched == 0 {
        print "printf reexec >> \"$AGENTS_TEST_HOME/reexec-marker\""
        patched = 1
      }
      { print }' "$repo/scripts/setup.sh" > "$repo/scripts/setup.new"
    mv "$repo/scripts/setup.new" "$repo/scripts/setup.sh"
    chmod +x "$repo/scripts/setup.sh"
    ;;
  *) exit 1 ;;
esac
"""

# A fake git that records every pull, so the network throttle can be observed.
COUNTING_GIT = r"""#!/bin/sh
[ "$3" = rev-parse ] && [ "$4" = --show-toplevel ] && { echo "$2"; exit 0; }
[ "$3" = rev-parse ] && [ "$4" = HEAD ] && { echo 1111111; exit 0; }
[ "$3" = pull ] && { printf 'pull\n' >> "$AGENTS_TEST_HOME/pulls"; exit 0; }
exit 1
"""

# A fake git that "clones" by copying the fixture repo, so bootstrap can be
# exercised without a network. It records the URL it was asked for.
BOOTSTRAP_GIT = r"""#!/bin/sh
if [ "$1" = clone ]; then
  printf '%s\n' "$2" > "$AGENTS_TEST_HOME/cloned-url"
  cp -R "$AGENTS_FIXTURE" "$3" || exit 1
  exit 0
fi
[ "$3" = rev-parse ] && [ "$4" = --show-toplevel ] && { echo "$2"; exit 0; }
exit 1
"""

# A fake git whose pull moves HEAD and adds a dependency to the manifest of the
# plugin, as a pulled commit does.
DEPENDENCY_GIT = r"""#!/bin/sh
repo="$2"
state="$repo/.pulled"
case "$3 ${4:-}" in
  "rev-parse --show-toplevel") echo "$repo" ;;
  "rev-parse HEAD") if [ -e "$state" ]; then echo 2222222; else echo 1111111; fi ;;
  pull*)
    : > "$state"
    printf '%s\n' '{"name": "hb", "dependencies": ["mermaid-render", "new-mod"]}' \
      > "$repo/plugins/hb/.claude-plugin/plugin.json"
    ;;
  *) exit 1 ;;
esac
"""

# Stand-in for the claude command. It records each call and keeps the catalog
# list as the real command does: an install adds the catalog by its path, and
# a second source for the same catalog name is refused. An uninstall of a
# plugin that is not installed fails, as the real command does.
STUB_CLAUDE = r"""#!/bin/sh
state="$CLAUDE_STUB"
mkdir -p "$state"
printf '%s\n' "$*" >> "$state/calls"
case "$*" in
  "plugin install hb --marketplace "*)
    if [ -e "$state/install-error" ]; then
      cat "$state/install-error" >&2
      exit 1
    fi
    if [ -e "$state/list" ] && ! grep -qF "\"path\": \"$5\"" "$state/list"; then
      echo "Failed to add marketplace: Marketplace \"harrison-blair\" is already added from a different source." >&2
      exit 1
    fi
    printf '[{"name": "harrison-blair", "source": "directory", "path": "%s"}]\n' "$5" > "$state/list"
    : > "$state/installed"
    echo "Successfully installed plugin: hb@harrison-blair"
    ;;
  "plugin marketplace list --json") cat "$state/list" 2>/dev/null || echo "[]" ;;
  "plugin update "*" --scope user")
    if [ -e "$state/update-error" ]; then
      cat "$state/update-error"
      exit 1
    fi
    ;;
  "plugin list --json")
    if [ -e "$state/plugins-error" ]; then
      cat "$state/plugins-error" >&2
      exit 1
    fi
    cat "$state/plugins" 2>/dev/null || echo "[]"
    ;;
  "plugin uninstall hb@harrison-blair --prune -y")
    if ! rm "$state/installed" 2>/dev/null; then
      echo 'Plugin "hb@harrison-blair" not found in installed plugins' >&2
      exit 1
    fi
    ;;
  "plugin marketplace remove harrison-blair")
    rm "$state/list" || exit 1
    rm -f "$state/installed"
    ;;
  *) echo "claude stub: unexpected call: $*" >&2; exit 2 ;;
esac
"""

# The skills of the plugin hb in this repository.
PLUGIN_SKILLS = (
    "agnostic-skill", "asd-ste100", "deslop-visual", "deslop-writing", "dispatch",
    "gh-fix-ci", "gh-issue", "gh-summarize-pr", "guru-patterns",
    "guru-refactor", "herdr-use", "interrogate", "mermaid",
)


class SetupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="agents setup ")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.repo = self.base / "repo"
        self.home = self.base / "home"
        self.shared = self.home / ".agents/skills"
        self.claude = self.home / ".claude/skills"
        self.shared.mkdir(parents=True)
        self.claude.parent.mkdir(parents=True)
        (self.repo / "scripts").mkdir(parents=True)
        shutil.copytree(SOURCE / "hooks", self.repo / "hooks")
        shutil.copytree(SOURCE / "statusline", self.repo / "statusline")
        (self.repo / "global").mkdir()
        shutil.copy2(SOURCE / "global/AGENTS.md", self.repo / "global/AGENTS.md")
        (self.repo / "AGENTS.md").write_text("Repository-only instructions must never be installed.\n")
        self.script = self.repo / "scripts/setup.sh"
        self.script.write_text(
            (SOURCE / "scripts/setup.sh").read_text().replace(
                "$HOME", "$AGENTS_TEST_HOME"
            )
        )
        self.env = dict(os.environ, AGENTS_TEST_HOME=str(self.home))
        # Sync exercises the real linking flow with a deterministic offline pull.
        bin_dir = self.base / "bin"
        bin_dir.mkdir()
        git = bin_dir / "git"
        git.write_text(STUB_GIT)
        git.chmod(0o755)
        self.env["PATH"] = str(bin_dir) + os.pathsep + self.env["PATH"]
        # The claude command is always a stand-in: the real one would change the
        # plugins of the person who runs the tests.
        self.claude_state = self.base / "claude-stub"
        self.env["CLAUDE_STUB"] = str(self.claude_state)
        claude = bin_dir / "claude"
        claude.write_text(STUB_CLAUDE)
        claude.chmod(0o755)
        self.skill = self.add_skill(self.repo / "plugins/hb/skills/shared-one")
        # The manifest of the plugin, with no dependency.
        (self.repo / "plugins/hb/.claude-plugin").mkdir()
        (self.repo / "plugins/hb/.claude-plugin/plugin.json").write_text('{"name": "hb"}\n')
        # The catalog of the clone, with the plugin hb.
        (self.repo / ".claude-plugin").mkdir()
        self.write_catalog("hb")
        (self.repo / "pi/agents-autopull").mkdir(parents=True)
        (self.repo / "pi/example-extension").mkdir(parents=True)

    def write_catalog(self, *names):
        """Make the catalog of the clone list these plugins."""
        plugins = [{"name": name, "source": "./%s" % name} for name in names]
        (self.repo / ".claude-plugin/marketplace.json").write_text(
            json.dumps({"name": "harrison-blair", "plugins": plugins}) + "\n")

    def add_skill(self, path):
        path.mkdir(parents=True)
        (path / "SKILL.md").write_text("local contents must survive\n")
        return path

    def run_setup(self, mode="setup", shell="bash"):
        result = subprocess.run(
            [shell, str(self.script), mode], env=self.env,
            text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return result

    def sync_command(self, repo=None):
        """The hook command line setup.sh writes for a clone."""
        return 'sh "%s/scripts/setup.sh" --sync' % Path(repo or self.repo).resolve()

    def hook_commands(self, path, event="SessionStart"):
        data = json.loads(Path(path).read_text())
        return [h["command"] for g in data["hooks"].get(event, []) for h in g["hooks"]]

    def assert_shared_link(self):
        """The skill is shared, and Claude Code has no link to it."""
        self.assertTrue(self.claude.is_dir())
        self.assertFalse(self.claude.is_symlink())
        self.assertEqual((self.shared / "shared-one").resolve(), self.skill.resolve())
        self.assertFalse((self.claude / "shared-one").is_symlink())

    def claude_calls(self):
        """The arguments of each call of the claude stand-in, one line per call."""
        calls = self.claude_state / "calls"
        return calls.read_text().splitlines() if calls.exists() else []

    def install_call(self, repo=None):
        return "plugin install hb --marketplace %s" % Path(repo or self.repo).resolve()

    def setup_calls(self, repo=None):
        """The calls of a setup run: the install, then the list of the plugins."""
        return [self.install_call(repo), "plugin list --json"]

    def hide_claude(self):
        """Take the claude command off the PATH, also a real one."""
        (self.base / "bin/claude").unlink()
        self.hide_command("claude")

    def hide_command(self, name):
        """Take each command with this name off the PATH."""
        entries = []
        for number, entry in enumerate(self.env["PATH"].split(os.pathsep)):
            if not shutil.which(name, path=entry):
                entries.append(entry)
                continue
            # The directory of the command can also hold tools that the
            # script needs, so a copy of it without the command takes its place.
            mirror = self.base / ("path-%s-%d" % (name, number))
            mirror.mkdir()
            for tool in Path(entry).iterdir():
                if tool.name != name:
                    (mirror / tool.name).symlink_to(tool)
            entries.append(str(mirror))
        self.env["PATH"] = os.pathsep.join(entries)

    def add_python(self, name, runs):
        """Put a python command with this name first on the PATH."""
        command = self.base / "bin" / name
        if runs:
            command.write_text('#!/bin/sh\nexec "%s" "$@"\n' % sys.executable)
        else:
            # A command that is there and cannot start, as the Windows Store alias.
            command.write_text("#!/bin/sh\necho 'Python was not found' >&2\nexit 49\n")
        command.chmod(0o755)

    def add_other_clone(self):
        """A second clone that still exists, with the layout that setup.sh looks for."""
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        (other / "scripts/setup.sh").touch()
        (other / "hooks").mkdir()
        return other

    def add_old_links(self):
        """The links setup made before Claude Code got the plugin."""
        if not (self.shared / "shared-one").is_symlink():
            (self.shared / "shared-one").symlink_to(self.skill.resolve())
        self.claude.mkdir(exist_ok=True)
        skill_link = self.claude / "shared-one"
        skill_link.symlink_to(self.shared / "shared-one")
        mod = self.repo / "mods/mermaid-render"
        mod.mkdir(parents=True, exist_ok=True)
        mod_link = self.claude / "mermaid-render"
        mod_link.symlink_to(mod.resolve())
        return skill_link, mod_link

    def test_fresh_setup_and_repeat_preserve_hooks(self):
        settings = self.claude.parent / "settings.json"
        settings.write_text('{"hooks": {}, "custom": "keep"}\n')
        self.run_setup()
        self.assert_shared_link()
        first_settings = settings.read_bytes()
        self.run_setup()
        self.assert_shared_link()
        self.assertEqual(settings.read_bytes(), first_settings)
        self.assertIn('"custom": "keep"', settings.read_text())

    def test_legacy_symlink_migrates_on_setup_and_sync(self):
        local = self.add_skill(self.shared / "machine-shared")
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                self.claude.symlink_to(self.shared, target_is_directory=True)
                self.run_setup(mode)
                self.assert_shared_link()
                self.assertEqual((self.claude / local.name).resolve(), local.resolve())
                self.assertEqual([p.name for p in self.claude.iterdir()], [local.name])
                self.assertEqual((local / "SKILL.md").read_text(),
                                 "local contents must survive\n")
                shutil.rmtree(self.claude)

    def test_existing_local_folders_and_conflicts_survive(self):
        local = self.add_skill(self.claude / "claude-only")
        conflict = self.add_skill(self.claude / "shared-one")
        shared_conflict = self.add_skill(self.shared / "shared-one")
        for mode in ("setup", "--sync"):
            result = self.run_setup(mode)
            self.assertIn("left untouched", result.stderr)
            for path in (local, conflict, shared_conflict):
                self.assertFalse(path.is_symlink())
                self.assertEqual((path / "SKILL.md").read_text(),
                                 "local contents must survive\n")
        self.assertFalse((self.shared / "claude-only").exists())
        self.assertFalse((self.repo / "plugins/hb/skills/claude-only").exists())

    def test_a_broken_link_in_the_claude_folder_goes_only_with_the_name_of_its_target(self):
        # The same test runs with junctions in test_windows_setup.py.
        local = self.add_skill(self.shared / "machine-shared")
        self.run_setup()
        different = self.claude / "different-name"
        different.symlink_to(self.shared / "gone")
        shutil.rmtree(local)
        result = self.run_setup()
        self.assertIn("pruned: claude/machine-shared", result.stdout.splitlines())
        self.assertNotIn("pruned: claude/different-name", result.stdout.splitlines())
        self.assertFalse((self.claude / "machine-shared").is_symlink())
        self.assertTrue(different.is_symlink())

    def test_sync_adds_shared_skills_and_prunes_only_managed_links(self):
        self.run_setup()
        external = self.add_skill(self.base / "external")
        (self.claude / "external").symlink_to(external)
        (self.claude / "unrelated-broken").symlink_to(self.base / "missing")
        (self.claude / "different-name").symlink_to(self.shared / "missing")
        (self.shared / "unrelated-broken").symlink_to(self.base / "missing")
        local = self.add_skill(self.claude / "claude-only")
        shared_local = self.add_skill(self.shared / "machine-shared")
        added = self.add_skill(self.repo / "plugins/hb/skills/new-skill")
        shutil.rmtree(self.skill)
        self.run_setup("--sync")
        self.assertFalse((self.shared / "shared-one").is_symlink())
        self.assertFalse((self.claude / "shared-one").is_symlink())
        self.assertEqual((self.shared / "new-skill").resolve(), added.resolve())
        self.assertFalse((self.claude / "new-skill").is_symlink())
        self.assertEqual((self.claude / shared_local.name).resolve(), shared_local.resolve())
        self.assertEqual((self.claude / "external").resolve(), external.resolve())
        for name in ("unrelated-broken", "different-name"):
            self.assertTrue((self.claude / name).is_symlink())
        self.assertTrue((self.shared / "unrelated-broken").is_symlink())
        self.assertTrue((local / "SKILL.md").is_file())

    def test_sync_from_moved_clone_replaces_dangling_links(self):
        extensions = self.home / ".pi/agent/extensions"
        extensions.parent.mkdir(parents=True)
        # A second clone that still exists keeps its link: only a link whose
        # target is gone is this setup's to replace.
        other = self.add_skill(self.base / "other/skills/elsewhere")
        (self.shared / "elsewhere").symlink_to(other)
        self.add_skill(self.repo / "plugins/hb/skills/elsewhere")
        self.run_setup()
        moved = self.base / "moved"
        self.repo.rename(moved)
        self.script = moved / "scripts/setup.sh"
        for link in (self.shared / "shared-one", extensions / "agents-autopull"):
            self.assertTrue(link.is_symlink())
            self.assertFalse(link.exists(), link)
        result = self.run_setup("--sync")
        self.assertEqual((self.shared / "shared-one").resolve(),
                         (moved / "plugins/hb/skills/shared-one").resolve())
        self.assertFalse((self.claude / "shared-one").is_symlink())
        self.assertEqual((extensions / "agents-autopull").resolve(),
                         (moved / "pi/agents-autopull").resolve())
        self.assertIn("elsewhere", result.stderr)
        self.assertIn("left untouched", result.stderr)
        self.assertEqual((self.shared / "elsewhere").readlink(), other)
        self.assertTrue((other / "SKILL.md").is_file())

    def test_new_install_links_each_skill_of_the_plugin_folder(self):
        # The fixture gets the skills of the repository itself, so the test
        # fails when setup.sh and the repository do not agree on the folder.
        shutil.rmtree(self.skill)
        shutil.copytree(SOURCE / "plugins/hb/skills", self.repo / "plugins/hb/skills",
                        dirs_exist_ok=True)
        self.run_setup()
        self.assertEqual(sorted(path.name for path in self.shared.iterdir()),
                         sorted(PLUGIN_SKILLS))
        for name in PLUGIN_SKILLS:
            with self.subTest(name=name):
                self.assertEqual((self.shared / name).readlink(),
                                 self.repo.resolve() / "plugins/hb/skills" / name)
        # Claude Code gets the skills from the plugin, so it gets no link.
        self.assertEqual(list(self.claude.iterdir()), [])

    def add_old_layout_link(self):
        """The link setup made when the skills were in skills/ of the clone: dangling now."""
        link = self.shared / "shared-one"
        link.symlink_to(self.repo.resolve() / "skills/shared-one")
        return link

    def test_a_link_into_the_old_skills_folder_is_relinked(self):
        moved = self.repo.resolve() / "plugins/hb/skills/shared-one"
        link = self.add_old_layout_link()
        result = self.run_setup()
        self.assertIn("relinked: shared-one", result.stdout.splitlines())
        self.assertEqual(link.readlink(), moved)
        self.assertFalse((self.claude / "shared-one").is_symlink())
        # The session-start hook runs --sync, which prints nothing.
        link.unlink()
        link = self.add_old_layout_link()
        self.run_setup("--sync")
        self.assertEqual(link.readlink(), moved)
        self.assertFalse((self.claude / "shared-one").is_symlink())

    def test_a_link_into_an_old_skills_folder_that_stays_is_relinked(self):
        # Git removes only tracked files. An ignored file keeps the old folder
        # after the pull that moved the skills, so the old link has a target.
        leftover = self.repo / "skills/shared-one/scripts/__pycache__/tool.pyc"
        leftover.parent.mkdir(parents=True)
        leftover.write_bytes(b"")
        moved = self.repo.resolve() / "plugins/hb/skills/shared-one"
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                link = self.add_old_layout_link()
                result = self.run_setup(mode)
                self.assertEqual(result.stderr, "")
                self.assertEqual(link.readlink(), moved)
                self.assertFalse((self.claude / "shared-one").is_symlink())
                self.assertTrue(leftover.is_file())
                # --sync prints nothing on stdout.
                if mode == "setup":
                    self.assertIn("relinked: shared-one", result.stdout.splitlines())
                    self.assertNotIn("relinked:", self.run_setup(mode).stdout)
                link.unlink()

    def add_old_layout_home(self):
        """Links into skills/ of the clone, the old place of the skills, and entries of other owners.

        "shared-one" is a skill of the clone and "gone" is not: both links are
        dangling. An ignored file keeps the old folder of "stays", which is
        not a skill of the clone now.
        """
        old = self.repo.resolve() / "skills"
        self.leftover = self.repo / "skills/stays/scripts/__pycache__/tool.pyc"
        self.leftover.parent.mkdir(parents=True)
        self.leftover.write_bytes(b"")
        links = [self.add_old_layout_link()]
        for name in ("gone", "stays"):
            links.append(self.shared / name)
            links[-1].symlink_to(old / name)
        self.local = self.add_skill(self.shared / "machine-shared")
        self.external = self.add_skill(self.base / "external")
        (self.shared / "external").symlink_to(self.external)
        # A second clone that still has the old layout.
        self.theirs = self.add_skill(self.add_other_clone() / "skills/theirs")
        (self.shared / "theirs").symlink_to(self.theirs)
        return links

    def assert_other_owners_are_unchanged(self):
        self.assertTrue(self.leftover.is_file())
        self.assertFalse(self.local.is_symlink())
        self.assertTrue((self.local / "SKILL.md").is_file())
        self.assertEqual((self.shared / "external").readlink(), self.external)
        self.assertEqual((self.shared / "theirs").readlink(), self.theirs)
        self.assertTrue((self.theirs / "SKILL.md").is_file())

    def test_links_into_the_old_skills_folder_for_removed_skills_are_pruned(self):
        skill, gone, stays = self.add_old_layout_home()
        result = self.run_setup()
        lines = result.stdout.splitlines()
        self.assertIn("pruned: gone", lines)
        self.assertIn("pruned: stays", lines)
        self.assertEqual(result.stdout.count("pruned:"), 2, result.stdout)
        self.assertEqual(result.stderr, "")
        for link in (gone, stays):
            self.assertFalse(link.is_symlink(), link)
        self.assertEqual(skill.readlink(), self.repo.resolve() / "plugins/hb/skills/shared-one")
        self.assert_other_owners_are_unchanged()
        # The session-start hook runs --sync, which prints nothing on stdout.
        for link in (gone, stays):
            link.symlink_to(self.repo.resolve() / "skills" / link.name)
        self.run_setup("--sync")
        for link in (gone, stays):
            self.assertFalse(link.is_symlink(), link)
        self.assert_other_owners_are_unchanged()

    def test_uninstall_with_no_setup_run_after_the_move_removes_the_old_links(self):
        links = self.add_old_layout_home()
        result = self.run_setup("--uninstall")
        for link in links:
            self.assertFalse(link.is_symlink(), link)
            self.assertIn("removed: %s" % link, result.stdout.splitlines())
        self.assert_other_owners_are_unchanged()

    def test_uninstall_with_no_setup_run_after_the_move_removes_the_old_claude_links(self):
        # The home of the setup from before the plugin: Claude Code has a link
        # to each entry of ~/.agents/skills.
        links = self.add_old_layout_home()
        self.claude.mkdir()
        for link in list(links):
            links.append(self.claude / link.name)
            links[-1].symlink_to(link)
        local_link = self.claude / "machine-shared"
        local_link.symlink_to(self.local)
        result = self.run_setup("--uninstall")
        for link in links:
            self.assertFalse(link.is_symlink(), link)
            self.assertIn("removed: %s" % link, result.stdout.splitlines())
        self.assertEqual(local_link.readlink(), self.local)
        self.assert_other_owners_are_unchanged()

    def test_a_home_from_before_the_plugin_migrates_in_one_run_after_the_move(self):
        moved = self.repo.resolve() / "plugins/hb/skills/shared-one"
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                link = self.add_old_layout_link()
                skill_link, mod_link = self.add_old_links()
                self.run_setup(mode)
                calls = self.setup_calls() if mode == "setup" else [self.install_call()]
                self.assertEqual(self.claude_calls(), calls)
                self.assertEqual(link.readlink(), moved)
                for old in (skill_link, mod_link):
                    self.assertFalse(old.is_symlink(), old)
                # A second run changes nothing.
                state = self.home_state()
                result = self.run_setup(mode)
                self.assertEqual(self.home_state(), state)
                self.assertEqual(result.stderr, "")
                self.assertNotIn("relinked:", result.stdout)
                self.assertNotIn("removed:", result.stdout)
                link.unlink()
                (self.claude_state / "calls").unlink()

    def test_uninstall_removes_the_links_into_the_plugin_folder(self):
        local = self.add_skill(self.shared / "machine-shared")
        self.run_setup()
        link = self.shared / "shared-one"
        self.assertEqual(link.readlink(), self.repo.resolve() / "plugins/hb/skills/shared-one")
        result = self.run_setup("--uninstall")
        self.assertIn("removed: %s" % link, result.stdout.splitlines())
        self.assertFalse(link.is_symlink())
        self.assertTrue((self.skill / "SKILL.md").is_file())
        self.assertTrue((local / "SKILL.md").is_file())

    def test_unrelated_root_symlinks_are_never_followed(self):
        for exists in (True, False):
            with self.subTest(exists=exists):
                target = self.base / ("external" if exists else "missing")
                if exists:
                    self.add_skill(target)
                self.claude.symlink_to(target, target_is_directory=True)
                result = self.run_setup("--sync")
                self.assertIn("left untouched", result.stderr)
                self.assertEqual(self.claude.readlink(), target)
                self.assertFalse((target / "shared-one").exists())
                self.claude.unlink()

    def test_conflicting_external_links_are_preserved(self):
        # A live link elsewhere is kept; a dangling one holds nothing and is
        # replaced with the link setup wanted there.
        self.claude.mkdir()
        local = self.add_skill(self.shared / "machine-shared")
        for exists in (True, False):
            with self.subTest(exists=exists):
                target = self.base / ("external" if exists else "missing")
                if exists:
                    self.add_skill(target)
                link = self.claude / "machine-shared"
                link.symlink_to(target, target_is_directory=True)
                result = self.run_setup("--sync")
                if exists:
                    self.assertIn("left untouched", result.stderr)
                    self.assertEqual(link.readlink(), target)
                else:
                    self.assertNotIn("left untouched", result.stderr)
                    self.assertEqual(link.readlink(), local)
                link.unlink()

    def test_file_in_place_of_root_is_preserved(self):
        self.claude.write_text("preserve")
        result = self.run_setup()
        self.assertIn("left untouched", result.stderr)
        self.assertEqual(self.claude.read_text(), "preserve")

    def test_missing_claude_is_not_created(self):
        self.claude.parent.rmdir()
        self.run_setup("--sync")
        self.assertFalse(self.claude.parent.exists())

    def test_sh_hook_entrypoint(self):
        self.claude.symlink_to(self.shared, target_is_directory=True)
        self.run_setup("--sync", shell="sh")
        self.assert_shared_link()

    def test_sync_merges_hooks_into_both_harness_files(self):
        (self.home / ".codex").mkdir()
        settings = self.claude.parent / "settings.json"
        codex = self.home / ".codex/hooks.json"
        result = self.run_setup("--sync")
        self.assertEqual(result.stdout, "")
        for path in (settings, codex):
            for event in ("SessionStart", "Stop"):
                self.assertEqual(self.hook_commands(path, event), [self.sync_command()])
        hooks = json.loads(codex.read_text())["hooks"]
        self.assertTrue(hooks["SessionStart"][0]["hooks"][0]["async"])
        # Codex cancels an async hook when the session exits, so the sync at the
        # end of a turn runs in the foreground.
        self.assertNotIn("async", hooks["Stop"][0]["hooks"][0])

    def test_stop_hooks_follow_the_rules_of_the_start_hooks(self):
        settings = self.claude.parent / "settings.json"
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        unmanaged = {"hooks": [{"type": "command", "command": "echo local"}]}
        live = {"hooks": [{"type": "command", "command": self.sync_command(other)}]}
        dead = {"hooks": [{"type": "command", "command": self.sync_command(self.base / "gone")}]}
        outdated = {"hooks": [{"type": "command", "command": self.sync_command(), "timeout": 5}]}
        settings.write_text(json.dumps(
            {"hooks": {"Stop": [unmanaged, outdated, live, dead, outdated]}}))
        result = self.run_setup("--sync")
        self.assertIn("keeps a Stop hook for another clone", result.stderr)
        ours = {"hooks": [{"type": "command", "command": self.sync_command(), "timeout": 30}]}
        self.assertEqual(json.loads(settings.read_text())["hooks"]["Stop"],
                         [unmanaged, ours, live])
        first = settings.read_bytes()
        self.run_setup("--sync")
        self.assertEqual(settings.read_bytes(), first)
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(settings.read_text())["hooks"]["Stop"], [unmanaged, live])

    def test_uninstall_leaves_no_empty_event_list_that_it_emptied(self):
        settings = self.claude.parent / "settings.json"
        settings.write_text(json.dumps({"hooks": {"PreToolUse": []}}))
        self.run_setup("--sync")
        self.assertEqual(self.hook_commands(settings, "Stop"), [self.sync_command()])
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(settings.read_text()), {"hooks": {"PreToolUse": []}})

    def test_managed_hook_entry_is_updated_and_others_left_alone(self):
        settings = self.claude.parent / "settings.json"
        unmanaged = {"matcher": "startup",
                     "hooks": [{"type": "command", "command": "echo local"}]}
        outdated = {"matcher": "*",
                    "hooks": [{"type": "command", "command": self.sync_command(),
                               "timeout": 5}]}
        settings.write_text(json.dumps(
            {"hooks": {"SessionStart": [unmanaged, outdated]}, "custom": "keep"}
        ))
        self.run_setup("--sync")
        data = json.loads(settings.read_text())
        self.assertEqual(data["custom"], "keep")
        groups = data["hooks"]["SessionStart"]
        self.assertEqual(groups[0], unmanaged)
        self.assertEqual(groups[1], {"matcher": "startup", "hooks": [
            {"type": "command", "command": self.sync_command(), "timeout": 30}]})
        self.assertEqual(len(groups), 2)
        first = settings.read_bytes()
        self.run_setup("--sync")
        self.assertEqual(settings.read_bytes(), first)

    def test_hook_file_permissions_survive_a_rewrite(self):
        settings = self.claude.parent / "settings.json"
        settings.write_text('{"hooks": {}}\n')
        settings.chmod(0o644)
        self.run_setup("--sync")
        self.assertEqual(self.hook_commands(settings), [self.sync_command()])
        # The merge writes a temp file and renames it; the mode of the file it
        # replaces has to come along, not the 0600 a temp file is born with.
        self.assertEqual(settings.stat().st_mode & 0o777, 0o644)

    def test_unusable_hook_files_are_left_alone_without_failing_a_session(self):
        settings = self.claude.parent / "settings.json"
        for content in ("   \n\t\n", "[1, 2]", '"text"', "{", '{"hooks": null}',
                        '{"hooks": [1, 2]}',
                        '{"hooks": {"SessionStart": {"not": "a list"}}}'):
            with self.subTest(content=content):
                settings.write_text(content)
                result = self.run_setup("--sync")  # a session must not fail
                self.assertEqual(settings.read_text(), content)
                self.assertEqual(result.stdout, "")
                self.assertNotIn("Traceback", result.stderr)
                # No half-written temp file from the atomic replace is left.
                self.assertEqual(list(settings.parent.glob(".hooks-*")), [])

    def test_duplicate_managed_entries_collapse_to_one(self):
        settings = self.claude.parent / "settings.json"
        entry = {"hooks": [{"type": "command", "command": self.sync_command()}]}
        settings.write_text(json.dumps({"hooks": {"SessionStart": [entry, entry]}}))
        self.run_setup("--sync")
        self.assertEqual(self.hook_commands(settings), [self.sync_command()])

    def test_entry_for_a_missing_clone_goes_and_a_live_one_stays(self):
        settings = self.claude.parent / "settings.json"
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        gone = self.sync_command(self.base / "gone")
        live = self.sync_command(other)
        settings.write_text(json.dumps({"hooks": {"SessionStart": [
            {"matcher": "startup", "hooks": [{"type": "command", "command": gone}]},
            {"matcher": "startup", "hooks": [{"type": "command", "command": live}]},
        ]}}))
        result = self.run_setup("--sync")
        self.assertEqual(self.hook_commands(settings), [live, self.sync_command()])
        self.assertIn("another clone", result.stderr)

    def status_command(self, repo=None, harness="claude", python="python3"):
        """The statusLine command setup.sh writes for a clone."""
        return '%s "%s/statusline/statusline.py" render %s' % (
            python, Path(repo or self.repo).resolve(), harness)

    def test_setup_points_both_harnesses_at_the_statusline(self):
        (self.home / ".codex").mkdir()
        settings = self.claude.parent / "settings.json"
        toml = self.home / ".codex/config.toml"
        toml.write_text('model = "keep"\n')
        self.run_setup()
        self.assertEqual(json.loads(settings.read_text())["statusLine"],
                         {"type": "command", "command": self.status_command()})
        check = subprocess.run(
            ["python3", str(self.repo / "statusline/statusline.py"), "--config",
             str(self.repo / "statusline/config.json"), "check", "codex",
             "--target", str(toml)], text=True, capture_output=True)
        self.assertEqual(check.returncode, 0, check.stdout + check.stderr)
        self.assertIn('model = "keep"', toml.read_text())
        before = (settings.read_bytes(), toml.read_bytes())
        result = self.run_setup("--sync")
        self.assertEqual((result.stdout, result.stderr), ("", ""))
        self.assertEqual((settings.read_bytes(), toml.read_bytes()), before)

    def test_only_a_custom_statusline_needs_force(self):
        settings = self.claude.parent / "settings.json"
        for command in ("~/.claude/statusline-command.sh",
                        # ${HOME}: the fixture rewrites every bare $HOME in the script.
                        "bash \"${HOME}/.claude/statusline-command.sh\"",
                        self.status_command(self.base / "old-clone")):
            with self.subTest(command=command):
                settings.write_text(json.dumps(
                    {"statusLine": {"type": "command", "command": command, "padding": 1}}))
                self.run_setup("--sync")
                self.assertEqual(json.loads(settings.read_text())["statusLine"], {
                    "type": "command", "command": self.status_command(), "padding": 1})
        custom = {"type": "command", "command": "my-line"}
        settings.write_text(json.dumps({"statusLine": custom}))
        result = self.run_setup("--sync")
        self.assertIn("custom statusLine", result.stderr)
        self.assertEqual(json.loads(settings.read_text())["statusLine"], custom)
        self.run_setup("--force")
        self.assertEqual(json.loads(settings.read_text())["statusLine"]["command"],
                         self.status_command())

    def test_retired_statuslines_hooks_are_dropped(self):
        (self.home / ".codex").mkdir()
        old = 'sh "/gone or not/statuslines/scripts/setup.sh" --sync --hook=statuslines'
        other = {"matcher": "startup",
                 "hooks": [{"type": "command", "command": "echo local"}]}
        paths = (self.claude.parent / "settings.json", self.home / ".codex/hooks.json")
        for path in paths:
            path.write_text(json.dumps({"hooks": {"SessionStart": [
                other, {"matcher": "startup",
                        "hooks": [{"type": "command", "command": old}]}]}}))
        self.run_setup("--sync")
        for path in paths:
            self.assertEqual(self.hook_commands(path),
                             ["echo local", self.sync_command()])

    def test_uninstall_removes_only_this_clones_statusline(self):
        settings = self.claude.parent / "settings.json"
        self.run_setup()
        self.assertIn("statusLine", json.loads(settings.read_text()))
        self.run_setup("--uninstall")
        self.assertNotIn("statusLine", json.loads(settings.read_text()))
        custom = {"type": "command", "command": "my-line"}
        settings.write_text(json.dumps({"statusLine": custom}))
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(settings.read_text())["statusLine"], custom)

    def test_a_pull_that_moves_head_reexecs_the_new_script_once(self):
        git = self.base / "bin/git"
        git.write_text(REEXEC_GIT)
        git.chmod(0o755)
        result = self.run_setup("--sync")
        self.assert_shared_link()
        self.assertEqual((self.home / "reexec-marker").read_text(), "reexec")
        self.assertFalse((self.repo / ".sync.lock").exists())
        # The harness loaded the old files before the pull: the sync says how
        # to load the new ones, in the systemMessage of the hook output.
        self.assertEqual(json.loads(result.stdout), {"systemMessage": (
            "agents repo updated to 2222222. Run /reload-plugins in Claude Code"
            " or /reload in Pi, or restart Codex or Cursor, to load it.")})
        self.assertEqual(result.stdout.count("\n"), 1)
        # Within the throttle window the next sync does not pull: no notice.
        self.assertEqual(self.run_setup("--sync").stdout, "")
        # The script before this change hands off with AGENTS_SYNC_REEXEC only.
        self.env["AGENTS_SYNC_REEXEC"] = "1"
        self.assertIn("agents repo updated to 2222222.",
                      json.loads(self.run_setup("--sync").stdout)["systemMessage"])
        del self.env["AGENTS_SYNC_REEXEC"]
        # A pull that finds nothing new prints nothing either.
        old = time.time() - 600
        os.utime(self.repo / ".sync-stamp", (old, old))
        self.assertEqual(self.run_setup("--sync").stdout, "")

    def test_a_fresh_lock_makes_sync_do_nothing(self):
        lock = self.repo / ".sync.lock"
        lock.mkdir()
        result = self.run_setup("--sync")
        self.assertEqual(result.stdout, "")
        self.assertEqual(result.stderr, "")
        self.assertFalse((self.shared / "shared-one").exists())
        self.assertTrue(lock.is_dir())

    def test_a_recent_stamp_skips_the_network_pull(self):
        git = self.base / "bin/git"
        git.write_text(COUNTING_GIT)
        git.chmod(0o755)
        pulls = self.home / "pulls"
        stamp = self.repo / ".sync-stamp"
        self.run_setup("--sync")
        self.assertEqual(pulls.read_text().count("pull"), 1)
        self.assertTrue(stamp.is_file())
        # Half a minute old is inside the throttle window. BSD find (macOS)
        # rounds an age up to the next whole minute, so the window has to be
        # spelled as "not older than a minute" to hold here at all.
        recent = time.time() - 30
        os.utime(stamp, (recent, recent))
        self.run_setup("--sync")
        self.assertEqual(pulls.read_text().count("pull"), 1)
        # Well outside it: the next session start fetches again.
        old = time.time() - 600
        os.utime(stamp, (old, old))
        self.run_setup("--sync")
        self.assertEqual(pulls.read_text().count("pull"), 2)

    def test_a_stale_lock_is_reclaimed(self):
        lock = self.repo / ".sync.lock"
        lock.mkdir()
        stale = time.time() - 3600
        os.utime(lock, (stale, stale))
        result = self.run_setup("--sync")
        self.assertIn("stale lock", result.stderr)
        self.assert_shared_link()
        self.assertFalse(lock.exists())

    def add_command(self, skill, name, output):
        target = skill / "bin" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("#!/bin/sh\necho %s \"$@\"\n" % output)
        target.chmod(0o755)
        return target

    def test_skill_commands_get_wrappers_on_path(self):
        self.add_command(self.skill, "hello", "hi")
        bin_dir = self.home / ".local/bin"
        result = self.run_setup()
        wrapper = bin_dir / "hello"
        run = subprocess.run([str(wrapper), "there"], text=True, capture_output=True)
        self.assertEqual(run.stdout, "hi there\n")
        self.assertIn("not on PATH", result.stderr)
        before = wrapper.stat().st_mtime_ns
        self.run_setup("--sync")
        self.assertEqual(wrapper.stat().st_mtime_ns, before, "unchanged wrappers are not rewritten")

    def test_foreign_files_and_live_clones_keep_their_command_names(self):
        bin_dir = self.home / ".local/bin"
        bin_dir.mkdir(parents=True)
        (bin_dir / "mine").write_text("#!/bin/sh\necho local\n")
        other = self.add_command(self.add_skill(self.base / "other/skills/x"), "theirs", "other")
        (bin_dir / "theirs").write_text("#!/bin/sh\n# agents repo command: %s\nexec \"%s\" \"$@\"\n" % (other, other))
        (bin_dir / "stale").write_text("#!/bin/sh\n# agents repo command: /gone/skills/x/bin/stale\nexec /gone \"$@\"\n")
        for name in ("mine", "theirs", "stale"):
            self.add_command(self.skill, name, "ours")
        result = self.run_setup()
        self.assertEqual((bin_dir / "mine").read_text(), "#!/bin/sh\necho local\n")
        self.assertIn(str(other), (bin_dir / "theirs").read_text())
        self.assertIn(str(self.repo.resolve()), (bin_dir / "stale").read_text(), "a dead clone's wrapper is taken over")
        self.assertIn("mine exists and is not an agents command wrapper", result.stderr)
        self.assertIn("from another clone", result.stderr)

    def test_removed_commands_are_pruned_and_uninstall_removes_the_rest(self):
        gone = self.add_command(self.skill, "gone", "x")
        self.add_command(self.skill, "kept", "y")
        bin_dir = self.home / ".local/bin"
        self.run_setup()
        (bin_dir / "unrelated").write_text("#!/bin/sh\n")
        gone.unlink()
        self.run_setup("--sync")
        self.assertFalse((bin_dir / "gone").exists())
        self.assertTrue((bin_dir / "kept").exists())
        self.run_setup("--uninstall")
        self.assertFalse((bin_dir / "kept").exists())
        self.assertTrue((bin_dir / "unrelated").exists())

    def test_uninstall_removes_only_what_setup_installed(self):
        (self.home / ".codex").mkdir()
        extensions = self.home / ".pi/agent/extensions"
        extensions.parent.mkdir(parents=True)
        settings = self.claude.parent / "settings.json"
        unmanaged = {"matcher": "startup",
                     "hooks": [{"type": "command", "command": "echo local"}]}
        settings.write_text(json.dumps(
            {"hooks": {"SessionStart": [unmanaged]}, "custom": "keep"}
        ))
        # A machine-local shared skill: Claude gets a link to it, but the link
        # vouches for nothing inside the clone, so it is not this repo's to drop.
        shared_local = self.add_skill(self.shared / "machine-shared")
        self.run_setup()
        self.assertTrue((self.claude / "machine-shared").is_symlink())
        # A link of an older setup that no install has removed.
        (self.claude / "shared-one").symlink_to(self.shared / "shared-one")
        # Every folder under pi/ is linked as an extension of the same name.
        self.assertTrue((extensions / "agents-autopull").is_symlink())
        self.assertTrue((extensions / "example-extension").is_symlink())
        # Everything below is somebody else's and has to come through untouched.
        local = self.add_skill(self.claude / "claude-only")
        external = self.add_skill(self.base / "external")
        (self.shared / "external").symlink_to(external)
        (self.claude / "external").symlink_to(external)

        result = self.run_setup("--uninstall")
        self.assertIn("removed:", result.stdout)
        for gone in (self.claude / "shared-one", self.shared / "shared-one",
                     extensions / "agents-autopull", extensions / "example-extension"):
            self.assertFalse(gone.is_symlink(), gone)
            self.assertFalse(gone.exists(), gone)
        self.assertTrue(self.claude.is_dir())
        self.assertTrue((self.skill / "SKILL.md").is_file())
        self.assertTrue((local / "SKILL.md").is_file())
        self.assertTrue((shared_local / "SKILL.md").is_file())
        self.assertTrue((external / "SKILL.md").is_file())
        self.assertEqual((self.claude / "machine-shared").readlink(), shared_local)
        for kept in (self.shared / "external", self.claude / "external"):
            self.assertEqual(kept.readlink(), external)
        self.assertEqual(json.loads(settings.read_text()),
                         {"hooks": {"SessionStart": [unmanaged]}, "custom": "keep"})
        self.assertEqual(self.hook_commands(self.home / ".codex/hooks.json"), [])

    def test_uninstall_keeps_other_clones_entries_and_the_repo(self):
        settings = self.claude.parent / "settings.json"
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        live = self.sync_command(other)
        gone = self.sync_command(self.base / "gone")
        settings.write_text(json.dumps({"hooks": {"SessionStart": [
            {"matcher": "startup", "hooks": [{"type": "command", "command": live}]},
            {"matcher": "startup", "hooks": [{"type": "command", "command": gone}]},
            {"matcher": "startup",
             "hooks": [{"type": "command", "command": self.sync_command()}]},
        ]}}))
        self.run_setup("--uninstall")
        # An entry for a clone that is missing belongs to whoever owns it; this
        # clone's uninstall is not the place to tidy it away.
        self.assertEqual(self.hook_commands(settings), [live, gone])
        self.assertTrue((self.repo / "scripts/setup.sh").is_file())

    def test_uninstall_writes_nothing_to_files_holding_none_of_its_hooks(self):
        (self.home / ".codex").mkdir()
        settings = self.claude.parent / "settings.json"
        codex = self.home / ".codex/hooks.json"
        settings.write_text('{"custom": "keep"}')
        self.run_setup("--uninstall")
        # Neither file had an entry for this clone, so neither gains an empty
        # hooks block -- and the one that was never there is not created.
        self.assertEqual(settings.read_text(), '{"custom": "keep"}')
        self.assertFalse(codex.exists())
        # Same when a hooks object is there but the template's event is not.
        foreign = {"hooks": {"PreToolUse": [
            {"hooks": [{"type": "command", "command": "echo local"}]}]}}
        settings.write_text(json.dumps(foreign))
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(settings.read_text()), foreign)
        self.assertFalse(codex.exists())

    def test_uninstall_removes_the_legacy_whole_directory_link(self):
        local = self.add_skill(self.shared / "machine-shared")
        self.claude.symlink_to(self.shared, target_is_directory=True)
        self.run_setup("--uninstall")
        self.assertFalse(self.claude.is_symlink())
        self.assertFalse(self.claude.exists())
        self.assertTrue((local / "SKILL.md").is_file())

    def run_standalone(self, script, cwd=None, clone=None):
        """Run a copy of the script that has no clone around it."""
        env = dict(self.env, AGENTS_FIXTURE=str(self.repo))
        if clone is not None:
            env["AGENTS_HOME"] = str(clone)
        git = self.base / "bin/git"
        git.write_text(BOOTSTRAP_GIT)
        git.chmod(0o755)
        if isinstance(script, Path):
            return subprocess.run(["sh", str(script)], env=env, cwd=cwd,
                                  text=True, capture_output=True)
        return subprocess.run(["sh", "-s"], input=script, env=env, cwd=cwd,
                              text=True, capture_output=True)

    def test_a_downloaded_script_clones_and_hands_over(self):
        clone = self.base / "clone"
        loose = self.base / "loose/setup.sh"
        loose.parent.mkdir()
        shutil.copy2(self.script, loose)
        result = self.run_standalone(loose, clone=clone)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("cloning", result.stdout)
        self.assertEqual((self.home / "cloned-url").read_text().strip(),
                         "https://github.com/Harrison-Blair/agents.git")
        # The run continued inside the clone: its skills are linked, its plugin
        # is installed, and the hook names the clone, not the directory the
        # loose copy sat in.
        self.assertEqual((self.shared / "shared-one").resolve(),
                         (clone / "plugins/hb/skills/shared-one").resolve())
        self.assertEqual(self.claude_calls(), self.setup_calls(clone))
        self.assertEqual(self.hook_commands(self.claude.parent / "settings.json"),
                         [self.sync_command(clone)])
        self.assertIn("Next steps", result.stdout)

    def test_a_piped_script_ignores_the_directory_it_was_run_from(self):
        # $0 is the shell's own name here, so the enclosing directory -- which
        # is a clone -- must not be mistaken for the script's own.
        clone = self.base / "clone"
        result = self.run_standalone(self.script.read_text(),
                                     cwd=self.repo / "plugins/hb/skills", clone=clone)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("cloning", result.stdout)
        self.assertEqual(self.hook_commands(self.claude.parent / "settings.json"),
                         [self.sync_command(clone)])

    def test_an_existing_clone_is_reused_rather_than_cloned_over(self):
        loose = self.base / "loose/setup.sh"
        loose.parent.mkdir()
        shutil.copy2(self.script, loose)
        result = self.run_standalone(loose, clone=self.repo)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertFalse((self.home / "cloned-url").exists())
        self.assertIn("using clone: %s" % self.repo, result.stdout)
        self.assert_shared_link()

    def test_bootstrap_refuses_to_clone_over_an_unrelated_directory(self):
        occupied = self.add_skill(self.base / "occupied")
        loose = self.base / "loose/setup.sh"
        loose.parent.mkdir()
        shutil.copy2(self.script, loose)
        result = self.run_standalone(loose, clone=occupied)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("is not a clone of", result.stderr)
        self.assertEqual([p.name for p in occupied.iterdir()], ["SKILL.md"])
        self.assertFalse((self.claude.parent / "settings.json").exists())

    def run_junction_prune(self, directory, prefix, junctions):
        """Drive prune_junctions against a simulated `dir /AL` listing."""
        def windows(path):
            return "X:" + str(path).replace("/", "\\")

        listing = [" Volume in drive X has no label.",
                   " Directory of %s" % windows(directory), "",
                   "09/12/2026  09:41 AM    <DIR>          ."]
        listing += ["09/12/2026  09:41 AM    <JUNCTION>     %s [%s]"
                    % (name, windows(target)) for name, target in junctions]
        listing.append("               0 File(s)              0 bytes")
        (self.home / "listing").write_text("\r\n".join(listing) + "\r\n")
        definitions = self.script.read_text().split('\nmain "$@"')[0]
        harness = self.repo / "scripts/windows-prune.sh"
        harness.write_text(definitions + r'''
is_windows() { return 0; }
cygpath() {
  case "$1" in
    -w) printf 'X:%s\n' "$(printf '%s' "$2" | tr '/' '\\')" ;;
    -u) printf '%s\n' "$(printf '%s' "${2#X:}" | tr '\\' '/')" ;;
    *) printf '%s\n' "$2" ;;
  esac
}
cmd() {
  case "$2" in
    dir) [ "$3" = /AL ] || exit 91; cat "$AGENTS_TEST_HOME/listing" ;;
    rmdir)
      [ "$#" = 3 ] || exit 92
      printf '%s\n' "$3" >> "$AGENTS_TEST_HOME/removed"
      rmdir "$(printf '%s' "${3#X:}" | tr '\\' '/')"
      ;;
    *) exit 93 ;;
  esac
}
prune_junctions "$1" "$2"
''')
        return subprocess.run(
            ["bash", str(harness), str(directory), str(prefix)],
            env=self.env, text=True, capture_output=True,
        )

    def test_windows_prunes_only_stale_junctions_into_managed_targets(self):
        external = self.add_skill(self.base / "external")
        for name in ("shared-one", "gone", "outside", "stray"):
            (self.shared / name).mkdir()
        result = self.run_junction_prune(self.shared, self.repo / "plugins/hb/skills", [
            ("shared-one", self.skill),                 # managed, target alive
            ("gone", self.repo / "plugins/hb/skills/gone"),        # managed, target gone
            ("outside", external),                      # not ours, alive
            ("stray", self.base / "missing"),           # not ours, broken
        ])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.split(), ["pruned:", "gone"])
        self.assertFalse((self.shared / "gone").exists())
        for kept in ("shared-one", "outside", "stray"):
            self.assertTrue((self.shared / kept).is_dir(), kept)
        self.assertTrue((self.skill / "SKILL.md").is_file())
        self.assertTrue((external / "SKILL.md").is_file())
        # Exactly one rmdir crossed the command boundary, with one argument.
        self.assertEqual((self.home / "removed").read_text().splitlines(),
                         ["X:" + str(self.shared / "gone").replace("/", "\\")])

    def run_windows_boundary(self, fail_removal=False, unrelated=False, installed=True):
        # Represent a junction as a real directory and emulate its resolution.
        # The actual target contains a sentinel; it must not be removed.
        self.claude.mkdir()
        sentinel = self.add_skill(self.shared / "sentinel")
        definitions = self.script.read_text().split('\nmain "$@"')[0]
        harness = self.repo / "scripts/windows-test.sh"
        harness.write_text(definitions + r'''
is_windows() { return 0; }
resolve() {
  if [ "$1" = "$AGENTS_TEST_HOME/.claude/skills" ]; then
    if [ "$TEST_UNRELATED" = 1 ]; then echo /unrelated; else (cd "$AGENTS_SKILLS" && pwd -P); fi
  else
    (cd "$1" && pwd -P)
  fi
}
cygpath() { echo "$2"; }
cmd() {
  case "$2" in
    dir) [ -e "$AGENTS_TEST_HOME/unlinked" ] || echo skills ;;
    rmdir)
      [ "$#" = 3 ] || exit 91
      [ "$3" = "$AGENTS_TEST_HOME/.claude/skills" ] || exit 92
      echo removal > "$AGENTS_TEST_HOME/removal"
      [ "$TEST_FAIL_REMOVAL" = 0 ] || return 1
      rmdir "$3" && : > "$AGENTS_TEST_HOME/unlinked"
      ;;
    mklink)
      [ "$#" = 5 ] && [ "$3" = /J ] || exit 93
      mkdir "$4"
      echo "$5" > "$4/target"
      ;;
    *) exit 94 ;;
  esac
}
link_claude_skills "$1"
''')
        result = subprocess.run(
            ["bash", str(harness), str(int(installed))], text=True, capture_output=True,
            env=dict(self.env, TEST_FAIL_REMOVAL=str(int(fail_removal)),
                     TEST_UNRELATED=str(int(unrelated))),
        )
        self.assertTrue((sentinel / "SKILL.md").is_file())
        return result

    def test_windows_junction_migration_command_boundary(self):
        result = self.run_windows_boundary()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((self.home / "removal").is_file())
        self.assertEqual((self.claude / "sentinel/target").read_text().strip(),
                         str(self.shared / "sentinel"))

    def test_windows_failed_removal_stops_migration(self):
        result = self.run_windows_boundary(fail_removal=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue((self.home / "removal").is_file())
        self.assertEqual(list(self.claude.iterdir()), [])

    def test_windows_junction_stays_while_the_plugin_is_not_installed(self):
        result = self.run_windows_boundary(installed=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((self.home / "removal").exists())
        self.assertEqual(list(self.claude.iterdir()), [])

    def test_windows_unrelated_junction_is_preserved(self):
        result = self.run_windows_boundary(unrelated=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("left untouched", result.stderr)
        self.assertFalse((self.home / "removal").exists())
        self.assertEqual(list(self.claude.iterdir()), [])

    # --- The Claude Code plugin -------------------------------------------

    def set_catalog(self, entry):
        """Make the claude stand-in list one catalog."""
        self.claude_state.mkdir(exist_ok=True)
        (self.claude_state / "list").write_text(json.dumps([entry]) + "\n")

    def assert_old_links_remain(self, skill_link, mod_link):
        self.assertEqual(skill_link.readlink(), self.shared / "shared-one")
        self.assertEqual(mod_link.resolve(), (self.repo / "mods/mermaid-render").resolve())

    def test_setup_installs_the_plugin_from_this_clone(self):
        result = self.run_setup()
        self.assertEqual(self.claude_calls(), self.setup_calls())
        self.assertIn("plugin: hb@harrison-blair", result.stdout)
        self.assert_shared_link()

    def test_setup_without_claude_says_skip_and_keeps_the_old_links(self):
        skill_link, mod_link = self.add_old_links()
        local = self.add_skill(self.shared / "machine-shared")
        self.add_skill(self.repo / "plugins/hb/skills/new-skill")
        self.hide_claude()
        result = self.run_setup()
        skips = [line for line in result.stdout.splitlines() if "claude not on PATH" in line]
        self.assertEqual(len(skips), 1, result.stdout)
        self.assertTrue(skips[0].startswith("skip:"), skips[0])
        self.assertIn("run scripts/setup.sh again", skips[0])
        self.assert_old_links_remain(skill_link, mod_link)
        # No new link to a skill of the clone: that is the task of the plugin.
        self.assertTrue((self.shared / "new-skill").is_symlink())
        self.assertFalse((self.claude / "new-skill").is_symlink())
        # The steps that need only ~/.claude ran: the machine-local skill, the
        # instructions, the hook, and the statusline.
        self.assertEqual((self.claude / "machine-shared").readlink(), local)
        self.assertTrue((self.claude.parent / "CLAUDE.md").is_symlink())
        settings = self.claude.parent / "settings.json"
        self.assertEqual(self.hook_commands(settings), [self.sync_command()])
        self.assertIn("statusLine", json.loads(settings.read_text()))

    def test_a_successful_install_removes_the_old_links_and_keeps_the_others(self):
        skill_link, mod_link = self.add_old_links()
        local = self.add_skill(self.shared / "machine-shared")
        (self.claude / "machine-shared").symlink_to(local)
        added = self.add_skill(self.shared / "machine-new")
        own = self.add_skill(self.claude / "claude-only")
        external = self.add_skill(self.base / "external")
        (self.claude / "external").symlink_to(external)
        result = self.run_setup()
        for link in (skill_link, mod_link):
            self.assertFalse(link.is_symlink(), link)
            self.assertIn("removed: %s" % link, result.stdout)
        self.assertEqual(result.stdout.count("removed:"), 2, result.stdout)
        self.assertEqual((self.claude / "machine-shared").readlink(), local)
        self.assertEqual((self.claude / "machine-new").readlink(), added)
        self.assertEqual((self.claude / "external").readlink(), external)
        self.assertTrue((own / "SKILL.md").is_file())
        # Codex, Cursor and Pi read the shared directory, which keeps the skill.
        self.assertEqual((self.shared / "shared-one").resolve(), self.skill.resolve())
        self.assertTrue((self.skill / "SKILL.md").is_file())
        self.assertTrue((self.repo / "mods/mermaid-render").is_dir())

    def test_a_failed_install_warns_with_the_reason_and_changes_nothing(self):
        skill_link, mod_link = self.add_old_links()
        self.claude_state.mkdir()
        (self.claude_state / "install-error").write_text("Failed to install: no network\n")
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                result = self.run_setup(mode)
                self.assertIn("warn: claude plugin install hb failed", result.stderr)
                self.assertIn("run scripts/setup.sh again", result.stderr)
                self.assertIn("Failed to install: no network", result.stderr)
                self.assert_old_links_remain(skill_link, mod_link)

    def test_a_catalog_from_another_source_warns_and_changes_nothing(self):
        other = self.base / "other-clone"
        other.mkdir()
        entries = (
            {"name": "harrison-blair", "source": "directory", "path": str(other)},
            {"name": "harrison-blair", "source": "github", "repo": "Harrison-Blair/agents"},
        )
        skill_link, mod_link = self.add_old_links()
        for entry in entries:
            with self.subTest(source=entry["source"]):
                self.set_catalog(entry)
                result = self.run_setup()
                self.assertIn("already added from a different source", result.stderr)
                self.assert_old_links_remain(skill_link, mod_link)
                self.assertEqual(json.loads((self.claude_state / "list").read_text()), [entry])
                self.assertNotIn("plugin marketplace remove harrison-blair", self.claude_calls())

    def test_a_skill_link_of_another_clone_gets_no_claude_link(self):
        # Claude Code has that skill from the plugin of the other clone.
        other = self.add_skill(self.add_other_clone() / "plugins/hb/skills/shared-one")
        (self.shared / "shared-one").symlink_to(other)
        local = self.add_skill(self.shared / "local-skill")
        self.set_catalog({"name": "harrison-blair", "source": "directory",
                          "path": str(self.base / "other-clone")})
        result = self.run_setup()
        self.assertIn("already added from a different source", result.stderr)
        self.assertFalse((self.claude / "shared-one").is_symlink())
        self.assertEqual((self.claude / "local-skill").resolve(), local.resolve())
        self.assertEqual((self.shared / "shared-one").readlink(), other)

    def test_a_skill_that_only_another_clone_has_gets_no_claude_link(self):
        other = self.add_skill(self.add_other_clone() / "plugins/hb/skills/newer-only")
        (self.shared / "newer-only").symlink_to(other)
        self.set_catalog({"name": "harrison-blair", "source": "directory",
                          "path": str(self.base / "other-clone")})
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                self.run_setup(mode)
                self.assertFalse((self.claude / "newer-only").is_symlink())
                self.assertEqual((self.shared / "newer-only").readlink(), other)

    def test_a_link_to_a_place_that_is_not_a_clone_gets_its_claude_link(self):
        # The name of a skill of this clone and the path of the skills in a
        # clone do not make the target a clone.
        notes = self.add_skill(self.base / "notes/plugins/hb/skills/shared-one")
        (self.shared / "shared-one").symlink_to(notes)
        self.run_setup()
        self.assertEqual((self.claude / "shared-one").readlink(), self.shared / "shared-one")

    def test_a_plain_directory_with_the_name_of_a_skill_gets_its_claude_link(self):
        local = self.add_skill(self.shared / "shared-one")
        self.run_setup()
        self.assertEqual((self.claude / "shared-one").readlink(), local)

    def test_a_catalog_of_a_clone_that_is_gone_is_replaced(self):
        skill_link, mod_link = self.add_old_links()
        self.set_catalog({"name": "harrison-blair", "source": "directory",
                          "path": str(self.base / "gone")})
        result = self.run_setup()
        self.assertEqual(result.stderr, "")
        self.assertEqual(self.claude_calls(), [
            self.install_call(), "plugin marketplace list --json",
            "plugin marketplace remove harrison-blair", self.install_call(),
            "plugin list --json",
        ])
        self.assertEqual(json.loads((self.claude_state / "list").read_text())[0]["path"],
                         str(self.repo.resolve()))
        self.assertFalse(skill_link.is_symlink())
        self.assertFalse(mod_link.is_symlink())

    def test_sync_installs_the_plugin_only_while_old_links_remain(self):
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [])
        skill_link, mod_link = self.add_old_links()
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        self.assertFalse(skill_link.is_symlink())
        self.assertFalse(mod_link.is_symlink())
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        # One old link is enough, also when it is the link of the mod alone.
        mod_link.symlink_to((self.repo / "mods/mermaid-render").resolve())
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()] * 2)
        self.assertFalse(mod_link.is_symlink())

    def add_mod(self, name):
        """A mod of the clone: a folder below mods/ with the manifest of a plugin."""
        manifest = self.repo / "mods" / name / ".claude-plugin/plugin.json"
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({"name": name}) + "\n")

    def set_plugins(self, *plugins):
        """Make the claude stand-in list these installed plugins.

        Each plugin is an id at user scope, or a full entry of the list.
        """
        self.claude_state.mkdir(exist_ok=True)
        entries = [one if isinstance(one, dict) else {"id": one, "scope": "user"}
                   for one in plugins]
        (self.claude_state / "plugins").write_text(json.dumps(entries) + "\n")

    def update_call(self, name):
        return "plugin update %s@harrison-blair --scope user" % name

    def update_calls(self):
        return [call for call in self.claude_calls() if call.startswith("plugin update ")]

    def test_setup_lists_each_mod_and_says_if_claude_code_has_it(self):
        self.add_mod("alpha")
        self.add_mod("beta")
        # A plugin with the name of a mod, from a different catalog, is not the mod.
        self.set_plugins("hb@harrison-blair", "alpha@harrison-blair", "beta@other-catalog")
        result = self.run_setup()
        self.assertIn("mods:\n  alpha: installed\n  beta: not installed\n", result.stdout)
        self.assertEqual(self.claude_calls(),
                         self.setup_calls() + [self.update_call("hb")])
        # The run has no terminal, so it does not wait for a key.
        self.assertNotIn("Press any button", result.stdout)

    def test_setup_updates_each_installed_plugin_of_the_catalog(self):
        self.add_mod("alpha")
        self.add_mod("beta")
        self.write_catalog("hb", "alpha", "beta")
        # beta is not installed; gamma of another catalog has the same name as no mod.
        self.set_plugins("hb@harrison-blair", "alpha@harrison-blair", "gamma@other-catalog")
        result = self.run_setup()
        self.assertEqual(self.claude_calls(), self.setup_calls() + [
            self.update_call("hb"), self.update_call("alpha"),
        ])
        self.assertEqual(result.stderr, "")
        self.assertIn("mods:\n  alpha: installed\n  beta: not installed\n", result.stdout)

    def test_setup_updates_only_the_user_install_once(self):
        # A project of the person also has hb: claude lists the id twice.
        self.set_plugins({"id": "hb@harrison-blair", "scope": "project"}, "hb@harrison-blair")
        self.run_setup()
        self.assertEqual(self.update_calls(), [self.update_call("hb")])

    def test_setup_does_not_update_a_plugin_only_a_project_has(self):
        self.set_plugins({"id": "hb@harrison-blair", "scope": "project"})
        self.run_setup()
        self.assertEqual(self.update_calls(), [])

    def test_setup_does_not_update_a_plugin_that_the_catalog_no_longer_lists(self):
        # ledger was a mod until it became part of sidecar; old installs keep it.
        self.set_plugins("hb@harrison-blair", "ledger@harrison-blair")
        result = self.run_setup()
        self.assertEqual(self.update_calls(), [self.update_call("hb")])
        self.assertEqual(result.stderr, "")

    def test_setup_updates_nothing_when_the_catalog_is_from_another_clone(self):
        other = self.base / "other-clone"
        other.mkdir()
        self.add_mod("alpha")
        self.write_catalog("hb", "alpha")
        self.set_catalog({"name": "harrison-blair", "source": "directory", "path": str(other)})
        self.set_plugins("hb@harrison-blair", "alpha@harrison-blair")
        result = self.run_setup()
        self.assertIn("warn: claude plugin install hb failed", result.stderr)
        self.assertEqual(self.update_calls(), [])
        self.assertIn("mods:\n  alpha: installed\n", result.stdout)

    def test_a_failed_update_warns_and_setup_goes_on(self):
        self.add_mod("alpha")
        self.write_catalog("hb", "alpha")
        self.set_plugins("hb@harrison-blair", "alpha@harrison-blair")
        (self.claude_state / "update-error").write_text("Error: the plugin record is locked\n")
        result = self.run_setup()
        self.assertEqual(self.update_calls(), [self.update_call("hb"), self.update_call("alpha")])
        self.assertIn("warn: claude plugin update hb@harrison-blair failed: "
                      "Error: the plugin record is locked", result.stderr)
        self.assertIn("warn: claude plugin update alpha@harrison-blair failed: ", result.stderr)
        self.assertIn("mods:\n  alpha: installed\n", result.stdout)
        self.assertIn("Next steps", result.stdout)

    def test_sync_does_not_ask_claude_code_for_the_mods(self):
        self.add_mod("alpha")
        self.write_catalog("hb", "alpha")
        self.set_plugins("hb@harrison-blair", "alpha@harrison-blair")
        result = self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [])
        self.assertEqual(result.stdout, "")

    def test_setup_without_claude_lists_no_mods(self):
        self.add_mod("alpha")
        self.hide_claude()
        result = self.run_setup()
        self.assertNotIn("mods:", result.stdout)

    def test_a_plugin_list_that_claude_cannot_give_warns_and_lists_no_mods(self):
        self.add_mod("alpha")
        self.claude_state.mkdir()
        (self.claude_state / "plugins-error").write_text("Error: the plugin list is locked\n")
        result = self.run_setup()
        self.assertNotIn("mods:", result.stdout)
        self.assertIn("warn: could not read the plugins of Claude Code", result.stderr)
        self.assertIn("the plugin list is locked", result.stderr)

    def run_in_terminal(self, mode, shell, key=None, flags=(), stderr=None):
        """Run the script with a terminal. Return its output and its exit code.

        With a key, wait for the prompt, check that the run waits, then send the key.
        With stderr, a file descriptor, the error lines go there and not to the terminal.
        """
        import pty

        pid, terminal = pty.fork()
        if pid == 0:
            if stderr is not None:
                os.dup2(stderr, 2)
            os.execvpe(shell, [shell, *flags, str(self.script), mode], self.env)
        output = b""
        prompt = b"Press any button to continue..."
        sent = False
        try:
            while True:
                ready, _, _ = select.select([terminal], [], [], 30)
                self.assertTrue(ready, "no output for 30 seconds: %r" % output)
                try:
                    data = os.read(terminal, 4096)
                except OSError:
                    break
                if not data:
                    break
                output += data
                if key is not None and not sent and prompt in output:
                    # The run waits: it has not ended, and it does not hold the lock.
                    time.sleep(0.5)
                    self.assertEqual(os.waitpid(pid, os.WNOHANG), (0, 0))
                    self.assertFalse((self.repo / ".sync.lock").exists())
                    os.write(terminal, key)
                    sent = True
        finally:
            os.close(terminal)
        status = os.waitpid(pid, 0)[1]
        return output.decode(), os.waitstatus_to_exitcode(status)

    @unittest.skipIf(os.name == "nt", "the test needs a pseudo-terminal")
    def test_in_a_terminal_setup_and_uninstall_wait_for_one_key_at_the_end(self):
        shells = ["bash"] + (["dash"] if shutil.which("dash") else [])
        for shell in shells:
            for mode in ("setup", "--uninstall"):
                with self.subTest(shell=shell, mode=mode):
                    # One key with no Enter ends the wait.
                    output, code = self.run_in_terminal(mode, shell, key=b"x")
                    self.assertEqual(code, 0, output)
                    self.assertTrue(
                        output.rstrip().endswith("Press any button to continue..."), output
                    )
                    # The key is not shown.
                    self.assertNotIn("...x", output)

    @unittest.skipIf(os.name == "nt", "the test needs a pseudo-terminal")
    def test_in_a_terminal_sync_does_not_wait_for_a_key(self):
        output, code = self.run_in_terminal("--sync", "bash")
        self.assertEqual(code, 0, output)
        self.assertNotIn("Press any button", output)

    def interactive_home(self, profile=""):
        """Make the fixture home the home of an interactive bash. Return its history file.

        An interactive bash reads the profile of its home and writes its history
        there. The home of the person who runs the tests must not be that home.
        """
        (self.home / ".bashrc").write_text(profile)
        history = self.home / ".bash_history"
        history.write_text("first\nsecond\nthird\n")
        self.env.update(HOME=str(self.home), HISTFILE=str(history),
                        BASH_SILENCE_DEPRECATION_WARNING="1")
        return history

    def run_interactive(self):
        """Start setup with `bash -i` in a terminal. Return its output, its error lines, and its exit code."""
        with open(self.base / "errors", "w+b") as errors:
            output, code = self.run_in_terminal("setup", "bash", key=b"x", flags=("-i",),
                                                stderr=errors.fileno())
            errors.seek(0)
            return output, errors.read().decode(), code

    @unittest.skipIf(os.name == "nt", "the test needs a pseudo-terminal")
    def test_an_interactive_bash_start_runs_to_the_end_and_keeps_the_history(self):
        history = self.interactive_home()
        output, errors, code = self.run_interactive()
        self.assertEqual((errors, code), ("", 0), output)
        self.assertTrue(output.rstrip().endswith("Press any button to continue..."), output)
        self.assertEqual(history.read_text(), "first\nsecond\nthird\n")

    @unittest.skipIf(os.name == "nt", "the test needs a pseudo-terminal")
    def test_an_interactive_bash_start_ignores_the_aliases_of_the_profile(self):
        # With this alias, rm asks before it removes the dangling link below.
        # An alias with the name of a function of the script breaks its definition.
        self.interactive_home("alias rm='rm -i'\nalias pull='git pull'\n")
        self.add_harnesses()
        shared, _ = self.agents_paths()
        shared.symlink_to(self.base / "missing")
        output, errors, code = self.run_interactive()
        self.assertEqual((errors, code), ("", 0), output)
        self.assertIn("relinked: %s" % shared, output)
        self.assert_agents_linked()
        self.assertTrue(output.rstrip().endswith("Press any button to continue..."), output)

    def test_a_python3_that_cannot_run_gives_the_work_to_python(self):
        self.add_python("python3", runs=False)
        self.add_python("python", runs=True)
        self.set_dependencies("mermaid-render")
        result = self.run_setup()
        self.assertNotIn("Python was not found", result.stderr)
        settings = self.claude.parent / "settings.json"
        self.assertEqual(self.hook_commands(settings), [self.sync_command()])
        self.assertEqual((self.repo / ".plugin-deps").read_text(), '["mermaid-render"]\n')
        self.assertEqual(json.loads(settings.read_text())["statusLine"]["command"],
                         self.status_command(python="python"))
        self.run_setup("--uninstall")
        self.assertIn("plugin uninstall hb@harrison-blair --prune -y", self.claude_calls())
        self.assertFalse((self.claude_state / "list").exists())

    def test_the_statusline_runs_with_a_python_that_has_only_the_name_python(self):
        self.hide_command("python3")
        self.add_python("python", runs=True)
        self.run_setup()
        settings = json.loads((self.claude.parent / "settings.json").read_text())
        command = settings["statusLine"]["command"]
        self.assertEqual(command, self.status_command(python="python"))
        # Claude Code gives the command to a shell, with the session as JSON.
        line = subprocess.run(command, shell=True, input='{"model": {"display_name": "Example"}}',
                              env=self.env, text=True, capture_output=True)
        self.assertEqual(line.returncode, 0, line.stderr)
        self.assertIn("Example", line.stdout)

    def test_uninstall_removes_the_statusline_that_another_python_name_wrote(self):
        settings = self.claude.parent / "settings.json"
        self.hide_command("python3")
        self.add_python("python", runs=True)
        self.run_setup()
        self.assertEqual(json.loads(settings.read_text())["statusLine"]["command"],
                         self.status_command(python="python"))
        # Uninstall finds python3, so the command that it makes has a different name.
        self.add_python("python3", runs=True)
        self.run_setup("--uninstall")
        self.assertNotIn("statusLine", json.loads(settings.read_text()))
        other = {"type": "command", "command": self.status_command(self.add_other_clone())}
        settings.write_text(json.dumps({"statusLine": other}))
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(settings.read_text())["statusLine"], other)

    def set_dependencies(self, *names):
        """Write the manifest of the plugin with this dependency list."""
        manifest = self.repo / "plugins/hb/.claude-plugin/plugin.json"
        manifest.write_text(json.dumps({"name": "hb", "dependencies": list(names)}) + "\n")

    def forget_claude_calls(self):
        (self.claude_state / "calls").unlink()

    def test_sync_installs_a_new_dependency_one_time(self):
        self.set_dependencies("mermaid-render")
        self.run_setup()
        self.forget_claude_calls()
        # Setup recorded the list, so the first sync does not start claude.
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [])
        self.set_dependencies("mermaid-render", "new-mod")
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])

    def test_a_pull_that_adds_a_dependency_installs_it_in_the_same_sync(self):
        self.set_dependencies("mermaid-render")
        self.run_setup()
        self.forget_claude_calls()
        git = self.base / "bin/git"
        git.write_text(DEPENDENCY_GIT)
        git.chmod(0o755)
        # Setup pulled a moment ago: an old stamp lets this sync pull again.
        old = time.time() - 600
        os.utime(self.repo / ".sync-stamp", (old, old))
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])

    def test_a_failed_install_of_a_new_dependency_is_tried_again_at_the_next_sync(self):
        self.run_setup()
        self.forget_claude_calls()
        self.set_dependencies("new-mod")
        failure = self.claude_state / "install-error"
        failure.write_text("Failed to install: no network\n")
        # run_setup checks the exit status: a failed install does not fail a sync.
        result = self.run_setup("--sync")
        self.assertIn("Failed to install: no network", result.stderr)
        self.assertEqual(self.claude_calls(),
                         [self.install_call(), "plugin marketplace list --json"])
        failure.unlink()
        self.forget_claude_calls()
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])

    def test_the_first_sync_of_a_home_from_before_the_record_installs_one_time(self):
        # Setup made no record before sync installed new dependencies.
        self.set_dependencies("mermaid-render")
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])

    def test_uninstall_removes_the_dependency_record(self):
        self.set_dependencies("mermaid-render")
        self.run_setup()
        record = self.repo / ".plugin-deps"
        self.assertEqual(json.loads(record.read_text()), ["mermaid-render"])
        self.run_setup("--uninstall")
        self.assertFalse(record.exists())
        # With no record, the next sync installs the plugin again.
        self.forget_claude_calls()
        self.run_setup("--sync")
        self.assertEqual(self.claude_calls(), [self.install_call()])

    def test_whole_directory_link_stays_until_the_plugin_is_installed(self):
        local = self.add_skill(self.shared / "machine-shared")
        self.claude.symlink_to(self.shared, target_is_directory=True)
        self.claude_state.mkdir()
        (self.claude_state / "install-error").write_text("Failed to install: no network\n")
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                self.run_setup(mode)
                self.assertEqual(self.claude.readlink(), self.shared)
        (self.claude_state / "install-error").unlink()
        self.run_setup("--sync")
        self.assertFalse(self.claude.is_symlink())
        self.assertEqual([p.name for p in self.claude.iterdir()], [local.name])

    def test_uninstall_removes_the_plugin_and_the_catalog_of_this_clone(self):
        self.run_setup()
        result = self.run_setup("--uninstall")
        self.assertEqual(self.claude_calls()[2:], [
            "plugin marketplace list --json",
            "plugin uninstall hb@harrison-blair --prune -y",
            "plugin marketplace remove harrison-blair",
        ])
        self.assertIn("removed: Claude Code plugin hb@harrison-blair", result.stdout)
        self.assertIn("removed: Claude Code catalog harrison-blair", result.stdout)

    def test_uninstall_removes_the_catalog_after_the_user_uninstalled_the_plugin(self):
        self.run_setup()
        (self.claude_state / "installed").unlink()
        result = self.run_setup("--uninstall")
        self.assertIn("not found in installed plugins", result.stderr)
        self.assertIn("removed: Claude Code catalog harrison-blair", result.stdout)
        self.assertFalse((self.claude_state / "list").exists())

    def test_uninstall_leaves_a_catalog_that_is_not_from_this_clone(self):
        other = self.base / "other-clone"
        other.mkdir()
        entries = (
            {"name": "harrison-blair", "source": "directory", "path": str(other)},
            {"name": "harrison-blair", "source": "github", "repo": "Harrison-Blair/agents"},
            {"name": "another-catalog", "source": "directory", "path": str(self.repo.resolve())},
        )
        for entry in entries:
            with self.subTest(entry=entry):
                self.set_catalog(entry)
                result = self.run_setup("--uninstall")
                self.assertEqual(result.stderr, "")
                self.assertEqual(self.claude_calls(), ["plugin marketplace list --json"])
                self.assertEqual("kept: Claude Code catalog" in result.stdout,
                                 entry["name"] == "harrison-blair")
                (self.claude_state / "calls").unlink()

    def test_uninstall_without_claude_says_skip(self):
        self.hide_claude()
        result = self.run_setup("--uninstall")
        self.assertIn("skip: claude not on PATH", result.stdout)
        self.assertIn("an installed plugin stays", result.stdout)
        self.assertNotIn("run scripts/setup.sh again", result.stdout)
        self.assertEqual(result.stderr, "")

    def test_repeated_runs_change_nothing_and_print_no_error(self):
        self.add_old_links()
        self.add_skill(self.shared / "machine-shared")
        for mode in ("setup", "--sync", "--uninstall"):
            with self.subTest(mode=mode):
                self.run_setup(mode)
                state = self.home_state()
                result = self.run_setup(mode)
                self.assertEqual(self.home_state(), state)
                self.assertEqual(result.stderr, "")
        self.assertEqual(self.claude_calls(), self.setup_calls() * 2 + [
            "plugin marketplace list --json",
            "plugin uninstall hb@harrison-blair --prune -y",
            "plugin marketplace remove harrison-blair",
            "plugin marketplace list --json",
        ])

    # --- AGENTS.md linking ------------------------------------------------

    def agents_paths(self):
        """The shared AGENTS.md entry and the three harness files that use it."""
        shared = self.home / ".agents/AGENTS.md"
        return shared, [self.home / ".claude/CLAUDE.md", self.home / ".codex/AGENTS.md",
                        self.home / ".pi/agent/AGENTS.md"]

    def add_harnesses(self):
        (self.home / ".codex").mkdir(exist_ok=True)
        (self.home / ".pi/agent").mkdir(parents=True, exist_ok=True)

    def assert_agents_linked(self, repo=None):
        repo = Path(repo or self.repo)
        shared, downstream = self.agents_paths()
        self.assertEqual(shared.readlink(), repo.resolve() / "global/AGENTS.md")
        for path in downstream:
            self.assertEqual(path.readlink(), shared, path)
            self.assertEqual(path.read_text(), (repo / "global/AGENTS.md").read_text())

    def marked_copy(self, repo):
        """A managed copy of the tracked AGENTS.md written for a clone."""
        first, rest = (SOURCE / "global/AGENTS.md").read_text().split("\n", 1)
        return first.replace("<clone>", str(repo)) + "\n" + rest

    def snapshot(self, path):
        if path.is_symlink():
            return ("link", os.readlink(path))
        if path.is_dir():
            return ("dir",)
        return ("file", path.read_bytes())

    def test_tracked_agents_md_carries_the_marker(self):
        first = (SOURCE / "global/AGENTS.md").read_text().split("\n", 1)[0]
        self.assertEqual(first, "<!-- Managed by the agents repository: <clone>/global/AGENTS.md. "
                                "Edit it there; this copy is rewritten at sync. -->")

    def test_setup_links_agents_md_into_every_harness(self):
        self.add_harnesses()
        self.run_setup()
        self.assert_agents_linked()
        result = self.run_setup("--sync")
        self.assertEqual(result.stderr, "")
        self.assert_agents_linked()

    def legacy_marked_copy(self, repo):
        return self.marked_copy(repo).replace("/global/AGENTS.md. Edit it there", "/AGENTS.md. Edit it there", 1)

    def test_setup_and_sync_migrate_legacy_instruction_links(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                shared.symlink_to(self.repo.resolve() / "AGENTS.md")
                for path in downstream:
                    path.symlink_to(shared)
                self.run_setup(mode)
                self.assert_agents_linked()
                self.assertEqual(self.run_setup("--sync").stderr, "")
                for path in (shared, *downstream):
                    path.unlink()

    def test_legacy_direct_harness_links_migrate(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        shared.symlink_to(self.repo.resolve() / "AGENTS.md")
        for path in downstream:
            path.symlink_to(self.repo.resolve() / "AGENTS.md")
        self.run_setup("--sync")
        self.assert_agents_linked()

    def test_setup_and_sync_migrate_legacy_instruction_copies(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        for mode in ("setup", "--sync"):
            with self.subTest(mode=mode):
                for path in (shared, *downstream):
                    path.write_text(self.legacy_marked_copy(self.repo.resolve()))
                self.run_setup(mode)
                self.assert_agents_linked()
                for path in (shared, *downstream):
                    path.unlink()

    def test_windows_copy_fallback_migrates_legacy_marker(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        for path in (shared, *downstream):
            path.write_text(self.legacy_marked_copy(self.repo.resolve()))
        result = self.run_copy_fallback()
        self.assertEqual(result.returncode, 0, result.stderr)
        for path in (shared, *downstream):
            self.assertEqual(path.read_text(), self.marked_copy(self.repo.resolve()))
        self.assertEqual(self.run_copy_fallback().stderr, "")

    def test_legacy_copy_in_a_clone_named_global_migrates(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        renamed = self.base / "global"
        shutil.copytree(self.repo, renamed)
        for path in (shared, *downstream):
            path.write_text(self.legacy_marked_copy(renamed.resolve()))
        result = subprocess.run(["bash", str(renamed / "scripts/setup.sh"), "--sync"],
                                env=self.env, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assert_agents_linked(renamed)

    def test_uninstall_handles_legacy_links_and_both_copy_markers(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        for kind in ("legacy links", "legacy copies", "current copies"):
            with self.subTest(kind=kind):
                if kind == "legacy links":
                    shared.symlink_to(self.repo.resolve() / "AGENTS.md")
                    for path in downstream:
                        path.symlink_to(shared)
                else:
                    content = (self.legacy_marked_copy(self.repo.resolve())
                               if kind == "legacy copies" else self.marked_copy(self.repo.resolve()))
                    for path in (shared, *downstream):
                        path.write_text(content)
                self.run_setup("--uninstall")
                for path in (shared, *downstream):
                    self.assertFalse(path.exists() or path.is_symlink(), path)

    def test_another_live_clones_legacy_install_is_preserved(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        other = self.base / "other-clone"
        other.mkdir()
        (other / "AGENTS.md").write_text("other global rules\n")
        for kind in ("link", "copy"):
            with self.subTest(kind=kind):
                if kind == "link":
                    shared.symlink_to(other / "AGENTS.md")
                else:
                    shared.write_text(self.legacy_marked_copy(other))
                for path in downstream:
                    path.write_text("local rules\n")
                before = [self.snapshot(path) for path in (shared, *downstream)]
                result = self.run_setup("--sync")
                self.run_setup("--uninstall")
                self.assertEqual([self.snapshot(path) for path in (shared, *downstream)], before)
                self.assertIn(str(shared), result.stderr)
                for path in (shared, *downstream):
                    path.unlink()

    def test_agents_md_is_not_linked_for_a_missing_harness(self):
        self.run_setup()
        self.assertTrue((self.home / ".claude/CLAUDE.md").is_symlink())
        self.assertFalse((self.home / ".codex").exists())
        self.assertFalse((self.home / ".pi").exists())

    def test_a_real_claude_md_survives_with_one_warning(self):
        self.add_harnesses()
        claude_md = self.home / ".claude/CLAUDE.md"
        claude_md.write_text("my own instructions\n")
        for mode in ("setup", "--force", "--sync"):
            with self.subTest(mode=mode):
                result = self.run_setup(mode)
                self.assertEqual(claude_md.read_text(), "my own instructions\n")
                self.assertFalse(claude_md.is_symlink())
                self.assertEqual(result.stderr.count(str(claude_md)), 1, result.stderr)
        self.assertTrue((self.home / ".codex/AGENTS.md").is_symlink())
        self.run_setup("--uninstall")
        self.assertEqual(claude_md.read_text(), "my own instructions\n")

    def test_dangling_agents_md_links_are_relinked(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        shared.symlink_to(self.base / "gone/AGENTS.md")
        downstream[1].symlink_to(self.base / "gone/AGENTS.md")
        result = self.run_setup()
        self.assertIn("relinked: %s" % shared, result.stdout)
        self.assertIn("relinked: %s" % downstream[1], result.stdout)
        self.assert_agents_linked()

    def test_unowned_shared_entry_blocks_every_harness_file(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        unrelated = self.base / "unrelated.md"
        unrelated.write_text("not this repo's\n")
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        cases = {
            "link elsewhere": lambda: shared.symlink_to(unrelated),
            "real file": lambda: shared.write_text("hand written\n"),
            "empty file": lambda: shared.write_text(""),
            "directory": lambda: shared.mkdir(),
            "another live clone's copy": lambda: shared.write_text(self.marked_copy(other)),
        }
        for name, make in cases.items():
            with self.subTest(case=name):
                make()
                before = self.snapshot(shared)
                result = self.run_setup()
                self.assertEqual(self.snapshot(shared), before)
                self.assertEqual(result.stderr.count("warn:"), 1, result.stderr)
                self.assertIn(str(shared), result.stderr)
                for path in downstream:
                    self.assertFalse(path.exists() or path.is_symlink(), path)
                self.run_setup("--uninstall")
                self.assertEqual(self.snapshot(shared), before)
                if shared.is_dir() and not shared.is_symlink():
                    shared.rmdir()
                else:
                    shared.unlink()
        self.assertEqual(unrelated.read_text(), "not this repo's\n")

    def test_harness_link_elsewhere_is_left_with_a_warning(self):
        self.add_harnesses()
        _, downstream = self.agents_paths()
        unrelated = self.base / "unrelated.md"
        unrelated.write_text("mine\n")
        downstream[2].symlink_to(unrelated)
        result = self.run_setup()
        self.assertEqual(downstream[2].readlink(), unrelated)
        self.assertIn(str(downstream[2]), result.stderr)
        self.assertTrue(downstream[0].is_symlink())
        self.run_setup("--uninstall")
        self.assertEqual(downstream[2].readlink(), unrelated)

    def test_marked_copies_of_this_or_a_dead_clone_become_links(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        for owner in (self.repo.resolve(), self.base / "dead-clone"):
            with self.subTest(owner=owner):
                for path in (shared, *downstream):
                    path.write_text(self.marked_copy(owner))
                self.run_setup()
                self.assert_agents_linked()
                for path in (shared, *downstream):
                    path.unlink()

    def test_two_live_clones_uninstall_only_their_own(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        other = self.base / "other-clone"
        shutil.copytree(self.repo, other, symlinks=True)
        with (other / "global/AGENTS.md").open("a") as handle:
            handle.write("other\n")
        # The other clone, set up first, owns the shared entry.
        subprocess.run(["bash", str(other / "scripts/setup.sh")], env=self.env,
                       check=True, capture_output=True)
        result = self.run_setup()
        self.assertIn(str(shared), result.stderr)
        self.assert_agents_linked(other)
        self.run_setup("--uninstall")
        self.assert_agents_linked(other)
        # The owner's own uninstall takes all four away.
        subprocess.run(["bash", str(other / "scripts/setup.sh"), "--uninstall"],
                       env=self.env, check=True, capture_output=True)
        for path in (shared, *downstream):
            self.assertFalse(path.exists() or path.is_symlink(), path)

    def run_copy_fallback(self, ln_body="return 1"):
        """Run the AGENTS.md step as on Windows where `ln -s` cannot link."""
        definitions = self.script.read_text().split('\nmain "$@"')[0]
        harness = self.repo / "scripts/windows-copy.sh"
        harness.write_text(definitions + '''
is_windows() { return 0; }
ln() { %s; }
REPO="$1"
link_agents_md
''' % ln_body)
        return subprocess.run(["bash", str(harness), str(self.repo.resolve())],
                              env=self.env, text=True, capture_output=True)

    def test_windows_copy_fallback_writes_and_refreshes_marked_copies(self):
        self.add_harnesses()
        shared, downstream = self.agents_paths()
        tracked = (self.repo / "global/AGENTS.md").read_text()
        # Git Bash's default `ln -s` silently copies instead of failing.
        for ln_body in ("return 1", 'cp "$2" "$3"'):
            with self.subTest(ln=ln_body):
                (self.repo / "global/AGENTS.md").write_text(tracked)
                result = self.run_copy_fallback(ln_body)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stderr.count("warn:"), 4, result.stderr)
                for path in (shared, *downstream):
                    self.assertFalse(path.is_symlink(), path)
                    self.assertEqual(path.read_text(), self.marked_copy(self.repo.resolve()))
                # Unchanged content: nothing written, nothing said.
                self.assertEqual(self.run_copy_fallback(ln_body).stderr, "")
                # A content update refreshes every copy.
                with (self.repo / "global/AGENTS.md").open("a") as handle:
                    handle.write("new rule\n")
                result = self.run_copy_fallback(ln_body)
                self.assertEqual(result.stderr.count("warn:"), 4, result.stderr)
                for path in (shared, *downstream):
                    self.assertTrue(path.read_text().endswith("new rule\n"), path)
                # Uninstall removes copies naming this clone.
                self.run_setup("--uninstall")
                for path in (shared, *downstream):
                    self.assertFalse(path.exists(), path)
        # Once a link can be made again, it replaces the copies.
        self.run_copy_fallback()
        self.run_setup("--sync")
        self.assert_agents_linked()

    # --- Cursor hook and status line ---------------------------------------

    HERDR = {"command": "bash '/home/x/.cursor/herdr-agent-state.sh' session"}

    def cursor_entry(self, repo=None):
        return {"command": self.sync_command(repo), "timeout": 30}

    def cursor_status(self, repo=None):
        return {"type": "command", "command": self.status_command(repo, "cursor")}

    def test_cursor_hook_is_created_beside_a_foreign_entry(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        hooks = cursor / "hooks.json"
        self.run_setup("--sync")
        self.assertEqual(json.loads(hooks.read_text()), {"version": 1, "hooks": {
            "sessionStart": [self.cursor_entry()], "stop": [self.cursor_entry()]}})
        hooks.write_text(json.dumps({"hooks": {"sessionStart": [self.HERDR]},
                                     "version": 1, "extra": {"keep": True}}))
        hooks.chmod(0o640)
        self.run_setup("--sync")
        data = json.loads(hooks.read_text())
        self.assertEqual(data["hooks"]["sessionStart"], [self.HERDR, self.cursor_entry()])
        self.assertEqual(data["hooks"]["stop"], [self.cursor_entry()])
        self.assertEqual(data["extra"], {"keep": True})
        self.assertEqual(hooks.stat().st_mode & 0o777, 0o640)
        first = hooks.read_bytes()
        self.run_setup("--sync")
        self.assertEqual(hooks.read_bytes(), first)
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(hooks.read_text())["hooks"], {"sessionStart": [self.HERDR]})

    def test_cursor_hook_rewrites_ours_drops_dead_and_keeps_live_clones(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        other = self.base / "other-clone"
        (other / "scripts").mkdir(parents=True)
        live = {"command": self.sync_command(other), "timeout": 30}
        retired = {"command": 'sh "/gone/statuslines/scripts/setup.sh" --sync --hook=statuslines'}
        hooks = cursor / "hooks.json"
        hooks.write_text(json.dumps({"version": 1, "hooks": {
            "sessionStart": [{"command": self.sync_command(), "timeout": 5}, self.HERDR,
                             {"command": self.sync_command(self.base / "gone")}, live,
                             retired],
            "stop": [{"command": "echo stop"}]}}))
        result = self.run_setup("--sync")
        self.assertIn("another clone", result.stderr)
        data = json.loads(hooks.read_text())
        self.assertEqual(data["hooks"]["sessionStart"],
                         [self.cursor_entry(), self.HERDR, live])
        self.assertEqual(data["hooks"]["stop"], [{"command": "echo stop"}, self.cursor_entry()])

    def test_unusable_cursor_hook_files_are_untouched_and_the_entry_printed(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        hooks = cursor / "hooks.json"
        for content in ("{", "[1]", '{"hooks": []}', '{"hooks": {"sessionStart": {}}}'):
            for mode in ("--sync", "--uninstall"):
                with self.subTest(content=content, mode=mode):
                    hooks.write_text(content)
                    result = self.run_setup(mode)
                    self.assertEqual(hooks.read_text(), content)
                    self.assertIn(str(self.repo.resolve()), result.stderr)
                    self.assertIn("by hand", result.stderr)
                    self.assertNotIn("Traceback", result.stderr)
                    self.assertEqual(list(cursor.glob(".hooks-*")), [])

    def test_unusable_claude_hook_file_prints_the_entry(self):
        settings = self.claude.parent / "settings.json"
        settings.write_text("{")
        result = self.run_setup("--sync")
        self.assertEqual(settings.read_text(), "{")
        self.assertIn(json.dumps(self.sync_command())[1:-1], result.stderr)

    def test_no_cursor_directory_means_no_cursor_files(self):
        self.run_setup()
        self.assertFalse((self.home / ".cursor").exists())

    def test_cursor_statusline_policy(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        config = cursor / "cli-config.json"
        self.run_setup("--sync")
        self.assertEqual(json.loads(config.read_text()), {"statusLine": self.cursor_status()})
        for command in (self.status_command(self.base / "old", "cursor"),
                        self.status_command(self.base / "old", "claude")):
            with self.subTest(command=command):
                config.write_text(json.dumps({"version": 1, "editor": {"vimMode": False},
                                              "statusLine": {"type": "command",
                                                             "command": command}}))
                config.chmod(0o600)
                self.run_setup("--sync")
                data = json.loads(config.read_text())
                self.assertEqual(data, {"version": 1, "editor": {"vimMode": False},
                                        "statusLine": self.cursor_status()})
                self.assertEqual(config.stat().st_mode & 0o777, 0o600)
        custom = {"type": "command", "command": "my-line"}
        config.write_text(json.dumps({"statusLine": custom}))
        result = self.run_setup("--sync")
        self.assertIn("custom statusLine", result.stderr)
        self.assertEqual(json.loads(config.read_text())["statusLine"], custom)
        self.run_setup("--force")
        self.assertEqual(json.loads(config.read_text())["statusLine"], self.cursor_status())
        config.write_text(json.dumps({"version": 1, "statusLine": self.cursor_status()}))
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(config.read_text()), {"version": 1})
        config.write_text(json.dumps({"statusLine": custom}))
        self.run_setup("--uninstall")
        self.assertEqual(json.loads(config.read_text())["statusLine"], custom)

    def test_malformed_cursor_config_is_untouched_and_the_entry_printed(self):
        cursor = self.home / ".cursor"
        cursor.mkdir()
        config = cursor / "cli-config.json"
        for content in ("{", "[]"):
            with self.subTest(content=content):
                config.write_text(content)
                result = self.run_setup("--sync")
                self.assertEqual(config.read_text(), content)
                self.assertIn('"statusLine"', result.stderr)
                self.assertIn("render cursor", result.stderr)
                self.assertNotIn("Traceback", result.stderr)

    # --- Rename and migration ----------------------------------------------

    def test_old_marker_wrappers_are_taken_over(self):
        bin_dir = self.home / ".local/bin"
        bin_dir.mkdir(parents=True)
        # The pre-rename script recorded the physical path, as pwd -P gives it.
        mine = self.add_command(self.skill, "hello", "hi").resolve()
        old = "#!/bin/sh\n# skills repo command: %s\nexec \"%s\" \"$@\"\n" % (mine, mine)
        (bin_dir / "hello").write_text(old)
        result = self.run_setup()
        self.assertNotIn("hello", result.stderr)
        self.assertEqual((bin_dir / "hello").read_text().splitlines()[1],
                         "# agents repo command: %s" % mine)
        (bin_dir / "hello").write_text(old)
        self.run_setup("--uninstall")
        self.assertFalse((bin_dir / "hello").exists())

    def test_old_reexec_flag_hands_its_lock_to_the_new_script(self):
        git = self.base / "bin/git"
        git.write_text(COUNTING_GIT)
        git.chmod(0o755)
        # What the pre-rename script does after a pull moved HEAD: it holds the
        # lock, exports its own flag, and execs the freshly pulled file.
        old = self.base / "old-setup.sh"
        old.write_text('mkdir "$1/.sync.lock" || exit 1\nexport SKILLS_SYNC_REEXEC=1\n'
                       'exec sh "$1/scripts/setup.sh" --sync\n')
        result = subprocess.run(["sh", str(old), str(self.repo)], env=self.env,
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assert_shared_link()
        self.assertFalse((self.home / "pulls").exists(), "the new script pulled again")
        self.assertFalse((self.repo / ".sync.lock").exists())

    def test_pi_links_are_renamed_and_dead_ones_pruned(self):
        extensions = self.home / ".pi/agent/extensions"
        extensions.mkdir(parents=True)
        old = extensions / "old-extension"
        old.symlink_to(self.repo.resolve() / "pi/old-extension")
        foreign = extensions / "foreign"
        foreign.symlink_to(self.base / "missing")
        result = self.run_setup()
        self.assertIn("pruned: old-extension", result.stdout)
        self.assertFalse(old.is_symlink())
        self.assertTrue(foreign.is_symlink())
        self.assertEqual((extensions / "agents-autopull").resolve(),
                         (self.repo / "pi/agents-autopull").resolve())
        # Uninstall takes every link into this clone's pi/, whatever its name.
        old.symlink_to(self.repo.resolve() / "pi/old-extension")
        self.run_setup("--uninstall")
        self.assertEqual(sorted(p.name for p in extensions.iterdir()), ["foreign"])

    def test_the_pi_link_mermaid_goes_and_mermaid_render_takes_its_place(self):
        # pi/mermaid became pi/mermaid-render. The link of an older install has no target now.
        (self.repo / "pi/mermaid-render").mkdir(parents=True)
        extensions = self.home / ".pi/agent/extensions"
        extensions.mkdir(parents=True)
        old = extensions / "mermaid"
        for option in ((), ("--sync",)):
            old.symlink_to(self.repo.resolve() / "pi/mermaid")
            result = self.run_setup(*option)
            # A sync writes no report.
            if not option:
                self.assertIn("pruned: mermaid", result.stdout.splitlines())
            self.assertFalse(old.is_symlink(), option)
            self.assertEqual((extensions / "mermaid-render").resolve(),
                             (self.repo / "pi/mermaid-render").resolve())

    def test_bootstrap_honours_an_empty_or_spaced_agents_home(self):
        loose = self.base / "loose/setup.sh"
        loose.parent.mkdir()
        shutil.copy2(self.script, loose)
        for clone, expected in (("", self.home / "source/agents"),
                                (self.base / "my clone", self.base / "my clone")):
            with self.subTest(clone=clone):
                result = self.run_standalone(loose, clone=clone)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn("cloning", result.stdout)
                self.assertTrue((expected / "scripts/setup.sh").is_file())
                self.assertEqual(self.hook_commands(self.claude.parent / "settings.json"),
                                 [self.sync_command(expected)])
                subprocess.run(["sh", str(expected / "scripts/setup.sh"), "--uninstall"],
                               env=self.env, check=True, capture_output=True)

    def test_renamed_clone_moves_every_hook_and_link(self):
        self.add_harnesses()
        (self.home / ".cursor").mkdir()
        self.run_setup()
        moved = self.base / "moved"
        self.repo.rename(moved)
        self.script = moved / "scripts/setup.sh"
        result = self.run_setup("--sync")
        self.assertEqual(result.stderr, "")
        for path in (self.claude.parent / "settings.json", self.home / ".codex/hooks.json"):
            self.assertEqual(self.hook_commands(path), [self.sync_command(moved)])
        self.assertEqual(json.loads((self.home / ".cursor/hooks.json").read_text())
                         ["hooks"]["sessionStart"], [self.cursor_entry(moved)])
        self.assertEqual(json.loads((self.home / ".cursor/cli-config.json").read_text())
                         ["statusLine"], self.cursor_status(moved))
        self.assert_agents_linked(moved)

    def home_state(self):
        """Every file and link under the fixture home, with its content."""
        state = {}
        for path in sorted(self.home.rglob("*")):
            if path.is_symlink():
                state[str(path)] = ("link", os.readlink(path))
            elif path.is_file():
                state[str(path)] = ("file", path.read_bytes())
        return state

    def test_full_setup_repeat_and_uninstall(self):
        self.add_harnesses()
        cursor = self.home / ".cursor"
        cursor.mkdir()
        local = {"matcher": "startup", "hooks": [{"type": "command", "command": "echo local"}]}
        (self.claude.parent / "settings.json").write_text(json.dumps(
            {"hooks": {"SessionStart": [local]}, "custom": "keep"}))
        (self.home / ".codex/hooks.json").write_text(json.dumps(
            {"hooks": {"SessionStart": [local]}}))
        (cursor / "hooks.json").write_text(json.dumps(
            {"hooks": {"sessionStart": [self.HERDR]}, "version": 1}))
        (cursor / "cli-config.json").write_text(json.dumps({"version": 1, "editor": {}}))
        before = self.home_state()
        self.run_setup()
        self.assert_agents_linked()
        self.assertEqual(json.loads((cursor / "hooks.json").read_text())["hooks"]
                         ["sessionStart"], [self.HERDR, self.cursor_entry()])
        self.assertEqual(json.loads((cursor / "cli-config.json").read_text())["statusLine"],
                         self.cursor_status())
        installed = self.home_state()
        result = self.run_setup()
        self.assertEqual(self.home_state(), installed)
        self.assertEqual(result.stderr, "")
        for word in ("updated:", "relinked:", "removed:", "pruned:"):
            self.assertNotIn(word, result.stdout)
        self.run_setup("--uninstall")
        after = self.home_state()
        # Codex keeps its [tui].status_line by design.
        after.pop(str(self.home / ".codex/config.toml"))

        def parsed(state):
            return {k: (json.loads(v[1]) if k.endswith(".json") else v)
                    for k, v in state.items()}
        self.assertEqual(parsed(after), parsed(before))

    def test_unwritable_harness_dirs_warn_once_per_write_and_change_nothing(self):
        if os.geteuid() == 0:
            self.skipTest("root ignores directory permissions")
        (self.home / ".cursor").mkdir()
        claude, cursor = self.home / ".claude", self.home / ".cursor"
        targets = [claude / "settings.json", cursor / "hooks.json",
                   cursor / "cli-config.json"]
        # settings.json is written by the hook merge and by the statusLine
        # writer, so it gets one warning from each; the others get one.
        expected = {str(claude / "settings.json"): 2, str(cursor / "hooks.json"): 1,
                    str(cursor / "cli-config.json"): 1}

        def locked_run(mode):
            for directory in (claude, cursor):
                directory.chmod(0o555)
                self.addCleanup(directory.chmod, 0o755)
            before = {t: t.read_bytes() for t in targets}
            result = self.run_setup(mode)
            for directory in (claude, cursor):
                directory.chmod(0o755)
            self.assertNotIn("Traceback", result.stderr)
            self.assertEqual({t: t.read_bytes() for t in targets}, before)
            warns = [l for l in result.stderr.splitlines()
                     if l.startswith("warn: cannot write ")]
            for path, count in expected.items():
                self.assertEqual(
                    len([l for l in warns if l.startswith("warn: cannot write %s: " % path)]),
                    count, result.stderr)
            self.assertEqual(len(warns), sum(expected.values()), result.stderr)

        self.run_setup()
        locked_run("--uninstall")
        for target, text in zip(targets, ('{"custom": "keep"}\n', '{"version": 1}\n', "{}\n")):
            target.write_text(text)
        locked_run("--sync")

    def test_empty_config_files_count_as_missing_and_malformed_ones_are_left(self):
        (self.home / ".codex").mkdir()
        (self.home / ".cursor").mkdir()
        files = [self.home / ".claude/settings.json", self.home / ".codex/hooks.json",
                 self.home / ".cursor/hooks.json", self.home / ".cursor/cli-config.json"]
        for path in files:
            path.write_bytes(b"")
        result = self.run_setup()
        self.assertNotIn("warn: ", result.stderr)
        keys = [{"hooks", "statusLine"}, {"hooks"}, {"version", "hooks"}, {"statusLine"}]
        for path, expected in zip(files, keys):
            data = json.loads(path.read_text())
            self.assertEqual(set(data), expected, path)
            if "hooks" in expected:
                self.assertIn(json.dumps(self.sync_command())[1:-1], path.read_text())
        for path in files:
            path.write_bytes(b"{")
        result = self.run_setup()
        for path in files:
            self.assertEqual(path.read_bytes(), b"{")
            self.assertIn("warn: %s is not" % path, result.stderr)
        self.assertIn("add this to it by hand", result.stderr)


    def test_unreadable_config_paths_warn_and_are_left_alone(self):
        (self.home / ".codex").mkdir()
        (self.home / ".cursor").mkdir()
        claude, codex, cursor = (self.home / d for d in (".claude", ".codex", ".cursor"))
        # path -> (hook merge reads it, statusLine reader reads it)
        files = {claude / "settings.json": (True, True), codex / "hooks.json": (True, True),  # statusLine pass drops the retired hook
                 cursor / "hooks.json": (True, False), cursor / "cli-config.json": (False, True)}
        root = os.geteuid() == 0
        for kind in ("directory", "unreadable", "dangling"):
            if kind == "unreadable" and root:
                continue
            for mode in ("setup", "--sync"):
                with self.subTest(kind=kind, mode=mode):
                    for path in files:
                        if path.is_symlink() or path.is_file():
                            path.chmod(0o644) if path.is_file() else None
                            path.unlink()
                        elif path.is_dir():
                            shutil.rmtree(path)
                    for path in files:
                        if kind == "directory":
                            path.mkdir()
                            (path / "keep").write_text("inside\n")
                        elif kind == "unreadable":
                            path.write_text("{}\n")
                            path.chmod(0)
                        else:
                            path.symlink_to(self.base / "gone.json")
                    snapshot = {p: (os.readlink(p) if p.is_symlink() else None) for p in files}
                    try:
                        result = self.run_setup(mode)
                    finally:
                        modes = {p: p.stat().st_mode & 0o777 for p in files if p.is_file()}
                        for path in modes:
                            path.chmod(0o644)
                    self.assertNotIn("Traceback", result.stderr)
                    for path, (hooks, status) in files.items():
                        line = ("warn: %s is a dangling link; " % path
                                if kind == "dangling" else "warn: cannot read %s: " % path)
                        count = int(hooks) + int(status)
                        self.assertEqual(
                            len([l for l in result.stderr.splitlines() if l.startswith(line)]),
                            count, (path, result.stderr))
                        if kind == "dangling":
                            self.assertTrue(path.is_symlink())
                            self.assertEqual(os.readlink(path), snapshot[path])
                            self.assertFalse(path.exists())
                        elif kind == "directory":
                            self.assertTrue(path.is_dir())
                            self.assertEqual([c.name for c in path.iterdir()], ["keep"])
                        else:
                            self.assertEqual(modes[path], 0)
                            self.assertEqual(path.read_text(), "{}\n")
                    self.assertIn("add this to it by hand", result.stderr)
                    self.assertIn('"statusLine"', result.stderr)

    def test_dangling_codex_config_toml_is_left_alone(self):
        (self.home / ".codex").mkdir()
        toml = self.home / ".codex/config.toml"
        toml.symlink_to(self.base / "gone.toml")
        result = self.run_setup()
        self.assertNotIn("Traceback", result.stderr)
        self.assertIn("warn: Codex status line not synced", result.stderr)
        self.assertTrue(toml.is_symlink())
        self.assertFalse(toml.exists())
        self.assertEqual(toml.readlink(), self.base / "gone.toml")


class ModTests(unittest.TestCase):
    """Plugin setup and cleanup of renderer caches from older installations."""

    # The SetupTests fixture, without running its tests a second time.
    run_setup = SetupTests.run_setup
    add_skill = SetupTests.add_skill
    hide_claude = SetupTests.hide_claude
    hide_command = SetupTests.hide_command
    add_python = SetupTests.add_python
    claude_calls = SetupTests.claude_calls
    write_catalog = SetupTests.write_catalog

    def setUp(self):
        SetupTests.setUp(self)
        self.mod = self.repo / "mods/mermaid-render"
        (self.mod / ".claude-plugin").mkdir(parents=True)
        (self.mod / ".claude-plugin/plugin.json").write_text('{"name": "mermaid-render"}\n')
        self.cache = self.home / ".cache/mermaid-render"
        for name in ("curl", "npm"):
            stub = self.base / "bin" / name
            stub.write_text(f'#!/bin/sh\necho called >> "$AGENTS_TEST_HOME/{name}-log"\nexit 1\n')
            stub.chmod(0o755)

    def make_legacy_cache(self):
        (self.cache / "bin").mkdir(parents=True)
        (self.cache / "bin/mermaid-ascii").touch()
        (self.cache / ".agents-managed").touch()

    def log(self, name):
        path = self.home / name
        return path.read_text().splitlines() if path.exists() else []

    def test_setup_links_no_mod_and_downloads_nothing(self):
        self.run_setup()
        self.assertFalse((self.claude / "mermaid-render").is_symlink())
        self.assertFalse(self.cache.exists())
        self.assertEqual(self.log("curl-log"), [])

    def test_setup_installs_no_image_renderer(self):
        result = self.run_setup()
        self.assertEqual(self.log("npm-log"), [])
        self.assertFalse((self.cache / "node_modules").exists())
        self.assertNotIn("mermaid-cli", result.stdout + result.stderr)

    def test_sync_links_no_mod_and_downloads_nothing(self):
        self.run_setup("--sync")
        self.assertFalse((self.claude / "mermaid-render").is_symlink())
        self.assertFalse(self.cache.exists())
        self.assertEqual(self.log("curl-log"), [])

    def test_an_unmanaged_cache_is_left_alone(self):
        self.cache.mkdir(parents=True)
        (self.cache / "mine").write_text("keep\n")
        self.assertEqual(sorted(p.name for p in self.cache.iterdir()), ["mine"])
        self.assertEqual(self.log("curl-log"), [])
        self.run_setup("--uninstall")
        self.assertEqual((self.cache / "mine").read_text(), "keep\n")

    def test_uninstall_removes_old_mod_links_and_the_cache(self):
        self.run_setup()
        self.make_legacy_cache()
        # Links of an older setup: the mod, and a mod that is gone from the clone.
        mod_link = self.claude / "mermaid-render"
        mod_link.symlink_to(self.mod.resolve())
        old = self.claude / "old-mod"
        old.symlink_to(self.repo.resolve() / "mods/old-mod")
        foreign = self.claude / "foreign"
        foreign.symlink_to(self.base / "missing")
        self.run_setup("--uninstall")
        self.assertFalse(mod_link.is_symlink())
        self.assertFalse(old.is_symlink())
        self.assertFalse(self.cache.exists())
        self.assertTrue(foreign.is_symlink())

    def test_uninstall_keeps_the_cache_while_another_clone_links_the_mod(self):
        self.run_setup()
        self.make_legacy_cache()
        other = self.base / "other/mods/mermaid-render"
        other.mkdir(parents=True)
        (self.claude / "mermaid-render").symlink_to(other)
        self.run_setup("--uninstall")
        self.assertTrue((self.claude / "mermaid-render").is_symlink())
        self.assertTrue((self.cache / "bin/mermaid-ascii").is_file())

    def test_uninstall_keeps_the_cache_while_a_catalog_from_another_source_remains(self):
        self.make_legacy_cache()
        self.claude_state.mkdir()
        (self.claude_state / "list").write_text(
            '[{"name": "harrison-blair", "source": "github", "repo": "Harrison-Blair/agents"}]\n')
        self.run_setup("--uninstall")
        self.assertTrue((self.cache / "bin/mermaid-ascii").is_file())

    def test_uninstall_keeps_the_plugin_and_the_cache_when_python_fails(self):
        self.run_setup()
        self.make_legacy_cache()
        # No Python that can start: setup.sh uses python3, else python.
        for name in ("python3", "python"):
            self.add_python(name, runs=False)
        result = self.run_setup("--uninstall")
        self.assertIn("warn: could not read the Claude Code catalogs", result.stderr)
        self.assertNotIn("plugin uninstall hb@harrison-blair --prune -y", self.claude_calls())
        self.assertTrue((self.claude_state / "list").exists())
        self.assertTrue((self.cache / "bin/mermaid-ascii").is_file())

    def test_uninstall_without_claude_removes_the_cache(self):
        self.make_legacy_cache()
        self.hide_claude()
        self.run_setup("--uninstall")
        self.assertFalse(self.cache.exists())


if __name__ == "__main__":
    unittest.main()
