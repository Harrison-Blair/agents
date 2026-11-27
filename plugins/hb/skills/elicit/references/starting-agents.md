# Starting agents

Read this reference when you start an explorer, a scribe, or a checker. Use the first method in this list that the computer supports.

## 1. Herdr

Run this check before you load a Herdr skill:

```sh
test "${HERDR_ENV:-}" = 1
```

If the check fails, the lead does not run in Herdr. Do not load `herdr-use`. Use the next method. Do not set the variable yourself.

If the check passes, load [herdr-use](../../herdr-use/SKILL.md).

Herdr starts a recognized agent of a named kind in a pane. Thus the checker can use a different harness and a different model family. Use the commands that `herdr-use` describes. Read the installed help before you use an option.

## 2. An installed program

Use this method when Herdr does not run. Check which of these programs the computer has: `codex`, `pi`, and `claude`. You can also use a different program that can run an agent with a prompt and then exit.

Read the help of the program before you use it. Find these options:

- The mode that runs one prompt and exits.
- The option that sets the model.
- The option that prevents changes to files, for an explorer and a checker.

Verified behavior, with codex-cli 0.172.0 on Linux: this command runs one brief with no file changes. It writes the last message of the agent to a file.

```sh
codex exec -m <model> -s read-only -o <report-file> - < <brief-file>
```

Not verified, from the installed help only: `claude` 2.1.332 and `pi` 1.4.0 each have `-p` for one prompt and `--model` for the model.

A program of a different harness usually gives a different model family. Check the effective model. State it in the team table.

## 3. The agents of the harness

Use this method when the computer has no other program. Start the agent with the agent tool of the harness of the lead. Such an agent usually has the same model family as the lead. Tell the user about this limit for the checker.

## How an agent reports

Each report goes to a path in `reports/`. An agent that can write files writes its report to that path. An agent that cannot write files gives the full report as its last message, and the lead saves that message to the path. Tell each agent which delivery it uses and how it signals the lead:

| Method | Signal |
| --- | --- |
| Herdr | The agent stops work after it delivers the report. The lead waits for the agent with a time limit, as `herdr-use` describes. If the agent cannot write files, the lead reads its last message from the pane and saves it to the report path. Then the lead reads the report file. |
| An installed program | The process exits. If the agent cannot write files, the lead saves its last message to the report path. The `-o` option of `codex exec` does this. Then the lead reads the report file. |
| The agents of the harness | The agent returns its report to the lead. |

If a report is late, read the output of the agent yourself. Do not ask the user to pass a report to you.

## Models

State the effective model of each agent in the team table. Mark an unknown model as unknown. If the model that the user named is not available, tell the user before you use a different model.
