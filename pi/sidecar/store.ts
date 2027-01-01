// The documents of a project for the list of the documents ("+") of Pi: one small JSON file for each document that a session
// of the project showed, in the store folder of the project. Two sessions that show different documents write different
// files, so a write cannot drop the entry of the other session. Also the choice of "Show completed". It imports no Pi package.
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hashOf, isEntryShape } from "../../mods/sidecar/hooks/helpers.ts";

// An entry: the path of the document, its title, and the time of its last show.
export type Entry = { path: string; title: string; shown: number };

// The most files that the store or the list reads at the same time. A project keeps one entry for each path that a
// session showed, and a process can open only a limited number of files.
export const READS = 16;

// `work` for each item, with at most `limit` items at the same time. The results are in the order of the items.
export async function eachLimited<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await work(items[at] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// The error of a file that is not there. Each other error (no permission, too many open files) is not a sign that the
// file is gone.
export function isMissing(error: unknown) {
  const code = (error as { code?: string } | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

// The name of the file of a path: two hashes of the path, so that two paths do not share a file. A name has only hex
// digits, so it is a valid file name on each system, also for a path with odd characters.
export function entryFileOf(path: string) {
  const hex = (value: number) => value.toString(16).padStart(8, "0");
  return `${hex(hashOf(path))}${hex(hashOf([...path].reverse().join("")))}.json`;
}

// The writes of this process, for the names of the temporary files.
let writes = 0;

export class Store {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  // The entries of the project, newest first. A file that has no entry shape is skipped: a person can edit the folder. A
  // file that a different session removes during the read is skipped. Each other error of the system stops the read.
  async read(): Promise<Entry[]> {
    const names = await readdir(this.folder).catch((error) => {
      if (isMissing(error)) return [] as string[];
      throw error;
    });
    const entries = await eachLimited(names.filter((name) => name.endsWith(".json")), READS, async (name) => {
      const one = await this.entryIn(join(this.folder, name));
      return one && entryFileOf(one.path) === name ? one : undefined;
    });
    return entries.filter((one): one is Entry => one !== undefined).sort((a, b) => b.shown - a.shown);
  }

  // A show of the document: its entry gets the title and the time. The record goes to a temporary file in the same
  // folder, and a rename puts it in the place of the entry. So a read finds the old record or the new one, never a part.
  // The read skips the temporary files. Node opens a file with the share mode that permits a rename on Windows, so a
  // reader in a different Pi does not stop the rename. A failed rename removes the temporary file and gives the error.
  async remember(path: string, title: string, shown: number) {
    await mkdir(this.folder, { recursive: true });
    const name = entryFileOf(path);
    const temporary = join(this.folder, `${name}.${process.pid}.${++writes}.tmp`);
    await writeFile(temporary, JSON.stringify({ path, title, shown }));
    try {
      await rename(temporary, join(this.folder, name));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  // The entry of a path as the store has it now, or undefined when the store has no entry for it.
  async get(path: string): Promise<Entry | undefined> {
    const one = await this.entryIn(join(this.folder, entryFileOf(path)));
    return one?.path === path ? one : undefined;
  }

  // The entry in the file `file`, or undefined for a file that is not there, that has no JSON, or that has no entry shape.
  // Each other error of the system stops the read.
  private async entryIn(file: string): Promise<Entry | undefined> {
    const text = await readFile(file, "utf8").catch((error) => {
      if (isMissing(error)) return undefined;
      throw error;
    });
    if (text === undefined) return undefined;
    try {
      const one = JSON.parse(text) as Entry;
      return isEntryShape(one) ? one : undefined;
    } catch {
      return undefined;
    }
  }

  // A rename of a tab: the entry of the document gets the title, and keeps its time.
  async rename(path: string, title: string) {
    const one = await this.get(path);
    if (one) await this.remember(path, title, one.shown);
  }

  // A document whose file is gone leaves the list of the project.
  async remove(path: string) {
    await rm(join(this.folder, entryFileOf(path)), { force: true });
  }
}

// The file of the choice of "Show completed": one for all sessions and projects of the Pi agent folder, beside the project
// folders. The text of the file is `true` or `false`.
const completedFileOf = (agentDir: string) => join(agentDir, "sidecar", "completed.json");

// The choice of the last press. A file that is not there, cannot be read or has a different text gives false.
export async function readCompleted(agentDir: string) {
  return (await readFile(completedFileOf(agentDir), "utf8").catch(() => "")).trim() === "true";
}

export async function keepCompleted(agentDir: string, isCompletedShown: boolean) {
  await mkdir(join(agentDir, "sidecar"), { recursive: true });
  await writeFile(completedFileOf(agentDir), `${isCompletedShown}\n`);
}
