// Tests for pi/agents-autopull/index.ts. Run: node --test tests/test_pi_autopull.ts
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import autopull, { noticeOf } from "../pi/agents-autopull/index.ts";

const NOTICE = "agents repo updated to 2222222. Run /reload-plugins in Claude Code or /reload in Pi, or restart Codex or Cursor, to load it.";
const SCRIPT = join(realpathSync(new URL("..", import.meta.url)), "scripts", "setup.sh");

// A stand-in for the API of Pi: it keeps the handlers, records each exec, and
// answers each exec with the given stdout.
function fakePi(stdout: string) {
  const handlers = new Map<string, (event: unknown, ctx: unknown) => void>();
  const runs: string[][] = [];
  const pi = {
    on: (name: string, handler: (event: unknown, ctx: unknown) => void) => handlers.set(name, handler),
    exec: async (command: string, args: string[]) => {
      runs.push([command, ...args]);
      return { stdout, stderr: "", code: 0, killed: false, truncated: false };
    },
  };
  autopull(pi as never);
  return { handlers, runs };
}

function fakeContext() {
  const notices: string[] = [];
  return { notices, ctx: { hasUI: true, ui: { notify: (message: string) => notices.push(message) } } };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the notice of a sync is its systemMessage", () => {
  assert.equal(noticeOf(JSON.stringify({ systemMessage: NOTICE }) + "\n"), NOTICE);
  assert.equal(noticeOf(""), undefined);
  assert.equal(noticeOf("updated: x"), undefined);
  assert.equal(noticeOf("{}"), undefined);
});

test("startup and the end of each run sync the clone and show the notice", async () => {
  const { handlers, runs } = fakePi(JSON.stringify({ systemMessage: NOTICE }) + "\n");
  const { notices, ctx } = fakeContext();
  handlers.get("session_start")!({ type: "session_start", reason: "startup" }, ctx);
  handlers.get("agent_end")!({ type: "agent_end" }, ctx);
  await settle();
  const shell = process.platform === "win32" ? "bash" : "sh";
  assert.deepEqual(runs, [[shell, SCRIPT, "--sync"], [shell, SCRIPT, "--sync"]]);
  assert.deepEqual(notices, [NOTICE, NOTICE]);
});

test("a sync without a pull shows nothing, and only startup syncs at session start", async () => {
  const { handlers, runs } = fakePi("");
  const { notices, ctx } = fakeContext();
  for (const reason of ["reload", "new", "resume", "fork"]) {
    handlers.get("session_start")!({ type: "session_start", reason }, ctx);
  }
  await settle();
  assert.deepEqual(runs, []);
  handlers.get("agent_end")!({ type: "agent_end" }, ctx);
  await settle();
  assert.equal(runs.length, 1);
  assert.deepEqual(notices, []);
});
