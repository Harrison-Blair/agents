// Pi extension: the band of Sidecar above the prompt. It shows the task lists of the band folder of the session, as the
// band of the Claude Code mod `mods/sidecar` does, and gives Pi the skill `tasks` of that mod.
// Linked into ~/.pi/agent/extensions/sidecar by scripts/setup.sh. Pi loads it from its real path, so the relative paths
// below reach the mod in the clone. The band itself is in band.ts.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { matchesKey, type TUI } from "@earendil-works/pi-tui";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BAND_COMMAND } from "../../mods/sidecar/hooks/list.ts";
import { Band, bandFolderOf, bandRowsOf } from "./band.ts";

const here = realpathSync(dirname(fileURLToPath(import.meta.url)));
// The one copy of the skill `tasks`, in the Claude Code mod.
const TASKS_SKILL = join(here, "..", "..", "mods", "sidecar", "skills", "tasks");
// The band reads the band folder each second, also while it is hidden.
const READ_MS = 1000;

export default function (pi: ExtensionAPI) {
  // The band of the session. A session with no session file (pi --no-session) has no band folder.
  let band = new Band("");
  let tui: TUI | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopInput: (() => void) | undefined;
  const redraw = () => tui?.requestRender();

  pi.on("resources_discover", () => ({ skillPaths: [TASKS_SKILL] }));

  pi.on("session_start", async (_event, ctx) => {
    const sessionFile = ctx.sessionManager.getSessionFile();
    band = new Band(sessionFile ? bandFolderOf(getAgentDir(), ctx.cwd, ctx.sessionManager.getSessionId()) : "");
    if (ctx.mode !== "tui" || band.folder === "") return;
    await band.read();
    let isReading = false;
    timer = setInterval(async () => {
      if (isReading) return;
      isReading = true;
      try {
        if (await band.read()) redraw();
      } finally {
        isReading = false;
      }
    }, READ_MS);
    ctx.ui.setWidget("sidecar", (widgetTui, theme) => {
      tui = widgetTui;
      const style = {
        frame: (text: string) => theme.fg("borderMuted", text),
        dim: (text: string) => theme.fg("dim", text),
        bold: (text: string) => theme.bold(text),
        strikethrough: (text: string) => theme.strikethrough(text),
        color: (name: "success" | "warning", text: string) => theme.fg(name, text),
      };
      return {
        render(width: number) {
          // A dialog in the place of the prompt has the keyboard. The prompt editor has `getText`.
          const focus = widgetTui.getFocusedComponent();
          const isDialog = focus !== null && focus !== undefined && !("getText" in focus);
          return band.lines(width, bandRowsOf(widgetTui.terminal.rows, isDialog), style);
        },
        invalidate() {},
        // The wheel over the band scrolls the band, and the transcript stays. A click on the top line presses a name, `+n`,
        // or "Show completed". Pi sends these only in fullscreen mode. Pi sends the click after the release only to the
        // component that took the press.
        handleMouse(event) {
          if (event.type === "wheel" && band.scroll(event.wheelDelta ?? 0)) return { handled: true, render: true };
          if (event.type === "press" && event.y === 0 && band.isTargetAt(event.x)) return { handled: true, render: false };
          if (event.type === "click" && event.y === 0 && band.press(event.x)) return { handled: true, render: true };
          return undefined;
        },
      };
    });
    // The keys of the band reach it also while a question dialog has the keyboard: shift+PageUp and shift+PageDown scroll,
    // alt+[ and alt+] put the list before or after the list in view in view. Other keys go on.
    stopInput = ctx.ui.onTerminalInput((data) => {
      const page = matchesKey(data, "shift+pageUp") ? -1 : matchesKey(data, "shift+pageDown") ? 1 : 0;
      const step = matchesKey(data, "alt+[") ? -1 : matchesKey(data, "alt+]") ? 1 : 0;
      const isUsed = page !== 0 ? band.page(page) : step !== 0 ? band.step(step) : false;
      if (!isUsed) return undefined;
      redraw();
      return { consume: true };
    });
  });

  pi.on("session_shutdown", () => {
    clearInterval(timer);
    stopInput?.();
    timer = undefined;
    stopInput = undefined;
  });

  // The band folder goes to the agent in a section of the system prompt. The skill `tasks` gives the form of a list.
  pi.on("before_agent_start", (event) => {
    if (band.folder === "") return;
    event.systemPromptOptions.sections.sidecar = `The band folder of this session: ${band.folder}. Each Markdown file in it is a task list that the band above the prompt shows. The skill \`tasks\` gives the form of a list.`;
  });

  // /band hides the band, or shows it again. Only the person sees the line.
  pi.registerCommand("band", {
    description: BAND_COMMAND,
    handler: async (args, ctx) => {
      ctx.ui.notify(`sidecar: ${band.command(args)}`, "info");
      redraw();
    },
  });
}
