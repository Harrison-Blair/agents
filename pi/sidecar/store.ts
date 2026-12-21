// The documents of a project for the list of closed documents of Pi: one small JSON file for each document that a session
// of the project showed, in the store folder of the project. Two sessions that show different documents write different
// files, so a write cannot drop the entry of the other session. It imports no Pi package.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hashOf, isTabShape } from "../../mods/sidecar/hooks/helpers.ts";

// An entry: the path of the document, its title, and the time of its last show.
export type Entry = { path: string; title: string; shown: number };

// The name of the file of a path: two hashes of the path, so that two paths do not share a file. A name has only hex
// digits, so it is a valid file name on each system, also for a path with odd characters.
export function entryFileOf(path: string) {
  const hex = (value: number) => value.toString(16).padStart(8, "0");
  return `${hex(hashOf(path))}${hex(hashOf([...path].reverse().join("")))}.json`;
}

export class Store {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  // The entries of the project, newest first. A file that cannot be read or that has no entry shape is skipped: a person
  // can edit the folder, and a read can meet a file that a different session writes now.
  async read(): Promise<Entry[]> {
    const names = await readdir(this.folder).catch(() => [] as string[]);
    const entries = await Promise.all(names.filter((name) => name.endsWith(".json")).map(async (name) => {
      try {
        const one = JSON.parse(await readFile(join(this.folder, name), "utf8")) as Entry;
        return isTabShape(one) && typeof one.shown === "number" && entryFileOf(one.path) === name ? one : undefined;
      } catch {
        return undefined;
      }
    }));
    return entries.filter((one): one is Entry => one !== undefined).sort((a, b) => b.shown - a.shown);
  }

  // A show of the document: its entry gets the title and the time. The write replaces the file in place, with no rename,
  // so it does not depend on the rules of a system for a rename over a file that is open.
  async remember(path: string, title: string, shown: number) {
    await mkdir(this.folder, { recursive: true });
    await writeFile(join(this.folder, entryFileOf(path)), JSON.stringify({ path, title, shown }));
  }

  // A rename of a tab: the entry of the document gets the title, and keeps its time.
  async rename(path: string, title: string) {
    const one = (await this.read()).find((entry) => entry.path === path);
    if (one) await this.remember(path, title, one.shown);
  }

  // A document whose file is gone leaves the list of the project.
  async remove(path: string) {
    await rm(join(this.folder, entryFileOf(path)), { force: true });
  }
}
