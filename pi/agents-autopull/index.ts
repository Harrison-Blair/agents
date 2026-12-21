// Pi extension: pull the agents repo and re-link it at session start and at
// the end of each agent run.
// Linked into ~/.pi/agent/extensions/agents-autopull by scripts/setup.sh.
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The text of the notice that setup.sh --sync prints after a pull that moved
// HEAD, or undefined. Every other sync prints nothing.
export function noticeOf(stdout: string): string | undefined {
  try {
    const message = JSON.parse(stdout).systemMessage;
    return typeof message === "string" ? message : undefined;
  } catch {
    return undefined;
  }
}

export default function (pi: ExtensionAPI) {
  // realpath resolves the symlink/junction back into the clone.
  const repo = join(realpathSync(dirname(fileURLToPath(import.meta.url))), "..", "..");
  const shell = process.platform === "win32" ? "bash" : "sh";
  // Fire and forget: never block or fail the session.
  const sync = (ctx: ExtensionContext) => {
    void (async () => {
      try {
        const result = await pi.exec(shell, [join(repo, "scripts", "setup.sh"), "--sync"], {
          timeout: 30_000,
        });
        const notice = noticeOf(result.stdout);
        if (notice && ctx.hasUI) ctx.ui.notify(notice, "info");
      } catch {
        // Offline, missing shell, timeout, or a session that has ended: ignore.
      }
    })();
  };
  pi.on("session_start", (event, ctx) => {
    if (event.reason === "startup") sync(ctx);
  });
  // Pi loads its files at startup, before the first sync ends. A sync at the
  // end of each run keeps the clone current for the next session.
  pi.on("agent_end", (_event, ctx) => sync(ctx));
}
