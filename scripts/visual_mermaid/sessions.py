"""Start one interactive harness with isolated settings, auth copies and history."""
import json
import os
import shutil
import uuid
from pathlib import Path


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def copy_if_present(source, destination):
    if source.is_file():
        shutil.copy2(source, destination)


def messages(path):
    if path.is_file():
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                if line.endswith("\n"):
                    yield json.loads(line)


class Session:
    """The caller owns the private scratch directory for the session's lifetime."""

    def __init__(self, harness, repo, scratch):
        self.harness = harness
        self.scratch = Path(scratch).resolve()
        self.scratch.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.cwd = self.scratch / "workspace"
        self.cwd.mkdir()
        self.config = self.scratch / "config"
        self.config.mkdir(mode=0o700)
        self.id = str(uuid.uuid4())
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("HERDR_")}
        self.env.update(TERM="xterm-256color", COLORTERM="truecolor")
        # These inherited IDs identify the parent agent, not this terminal.
        for key in ("CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CODEX_THREAD_ID", "CODEX_SESSION_ID"):
            self.env.pop(key, None)
        self.base = [harness]
        repo = Path(repo).resolve()
        home = Path.home()
        skill = repo / "plugins/hb/skills/mermaid"
        if harness == "claude":
            source = Path(os.environ.get("CLAUDE_CONFIG_DIR", home / ".claude"))
            self.env.update(CLAUDE_CONFIG_DIR=str(self.config), DISABLE_AUTOUPDATER="1")
            copy_if_present(source / ".credentials.json", self.config / ".credentials.json")
            # Keep the account/onboarding metadata needed by OAuth without importing history.
            metadata = read_json(source / ".claude.json" if (source / ".claude.json").exists()
                                 else home / ".claude.json")
            config = {k: metadata[k] for k in ("hasCompletedOnboarding", "lastOnboardingVersion",
                      "oauthAccount", "theme", "userID") if k in metadata}
            config["projects"] = {str(self.cwd): {"hasTrustDialogAccepted": True}}
            (self.config / ".claude.json").write_text(json.dumps(config), encoding="utf-8")
            prefs = read_json(source / "settings.json")
            settings = {k: prefs[k] for k in ("model", "theme") if k in prefs}
            (self.config / "settings.json").write_text(json.dumps(settings), encoding="utf-8")
            # Claude generates types beside local development plugin manifests.
            for source_dir in [repo / "plugins/hb", repo / "mods/mermaid-render"]:
                plugin = self.scratch / source_dir.name
                shutil.copytree(source_dir, plugin)
                self.base += ["--plugin-dir", str(plugin)]
            self.base += ["--strict-mcp-config", "--tools", "Read,Skill"]
        elif harness == "codex":
            source = Path(os.environ.get("CODEX_HOME", home / ".codex"))
            self.env["CODEX_HOME"] = str(self.config)
            for name in ("auth.json", "models_cache.json"):
                copy_if_present(source / name, self.config / name)
            shutil.copytree(skill, self.cwd / ".agents/skills/mermaid")
            self.base += ["--no-daemon", "-s", "read-only", "-a", "never", "-c",
                          f'projects.{json.dumps(str(self.cwd))}.trust_level="trusted"']
            # Follow the installed CLI's configured model when one is selected.
            if (source / "config.toml").exists():
                import tomllib
                settings = tomllib.loads((source / "config.toml").read_text(encoding="utf-8"))
                if settings.get("model"):
                    self.base += ["-m", settings["model"]]
        elif harness == "pi":
            source = Path(os.environ.get("PI_CODING_AGENT_DIR", home / ".pi/agent"))
            self.env["PI_CODING_AGENT_DIR"] = str(self.config)
            for name in ("auth.json", "models.json"):
                copy_if_present(source / name, self.config / name)
            prefs = read_json(source / "settings.json")
            settings = {k: prefs[k] for k in ("defaultProvider", "defaultModel", "theme",
                        "hideThinkingBlock", "lastChangelogVersion") if k in prefs}
            (self.config / "settings.json").write_text(json.dumps(settings), encoding="utf-8")
            self.base += ["--offline", "--no-extensions", "--no-mcp", "--no-context-files", "--no-skills",
                          "-e", str(repo / "pi/mermaid-render"),
                          "--skill", str(skill), "--tools", "read", "--session-dir",
                          str(self.config / "sessions"), "--session-id", self.id]
        else:
            raise ValueError(f"Unknown harness: {harness}")

    def command(self, prompt, *, resume=False):
        if self.harness == "claude":
            args = ["--resume" if resume else "--session-id", self.id]
        elif self.harness == "codex" and resume:
            # Use the isolated rollout's ID; never resume the last user session.
            meta = next(messages(self._rollout()))
            args = ["resume", meta["payload"]["id"]]
        else:
            args = []
        return self.base + args + ([] if resume else ["--", prompt])

    def _rollout(self):
        files = list((self.config / "sessions").glob("**/rollout-*.jsonl"))
        if len(files) != 1:
            raise FileNotFoundError(f"Expected one audit rollout, found {len(files)}")
        return files[0]

    def interact(self, screen):
        # Configuration trusts only this freshly created scratch workspace.
        return b""

    def answer(self):
        """Read only this run's transcript. Return completed assistant text, never prompt echo."""
        if self.harness == "codex":
            try:
                path = self._rollout()
            except FileNotFoundError:
                return None
            for event in messages(path):
                item = event.get("payload", {})
                if event.get("type") == "event_msg" and item.get("type") in ("task_complete", "turn_complete"):
                    return item.get("last_agent_message")
            return None
        if self.harness == "claude":
            files = list((self.config / "projects").glob(f"*/{self.id}.jsonl"))
            if not files:
                return None
            path = files[0]
        else:
            files = list((self.config / "sessions").rglob(f"*{self.id}*.jsonl"))
            if not files:
                return None
            path = files[0]
        answer = None
        for event in messages(path):
            message = event.get("message") or {}
            if message.get("role") == "assistant" and (message.get("stop_reason") == "end_turn"
                    or message.get("stopReason") in ("stop", "length")):
                answer = "\n".join(part["text"] for part in message.get("content", [])
                                   if part.get("type") == "text")
        return answer or None
