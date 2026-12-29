import type { EngineInterface } from 'claude-code'
import type { Entry } from '../types/index.d.ts'
import { closedOf, documentFolderOf, isEntryShape } from './helpers'
import { readDocs, updateChoices } from './state'

// The list of the documents of the project in the store of the mod: its key, its entries, and the choices of the selector.

// The store of the mod keeps one list for each project: each document shown there, newest first.
// The sessions of a project share the list. A write that a different session beat reads the list again.
async function storeKey($: EngineInterface) {
  const { transcriptPath } = await $.session.info()
  return `documents ${documentFolderOf(transcriptPath).replace(/^.*[\\/]/, '')}`
}

// The store is a file on disk: keep only the entries that have the form of an entry.
function entriesOf(value: unknown): Entry[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('sidecar: the store has no list of documents')
  return value.filter(one => isEntryShape(one))
}

export async function changeList($: EngineInterface, change: (list: Entry[]) => Entry[]) {
  const key = await storeKey($)
  for (;;) {
    const held = await $.store.get(key, { isVersioned: true })
    const { isSet } = await $.store.set(key, change(entriesOf(held.value)), { ifVersion: held.version })
    if (isSet) return
  }
}

export async function remember($: EngineInterface, path: string, title: string) {
  const shown = await $.clock.now()
  await changeList($, list => [{ path, title, shown }, ...list.filter(one => one.path !== path)])
}

// The title of the document `path` in the list of the project, or undefined.
export async function titleOf($: EngineInterface, path: string) {
  return entriesOf(await $.store.get(await storeKey($))).find(one => one.path === path)?.title
}

// A read that failed because the file is not there. Claude Code ends the text of the error with the code of the system:
// "failed: ENOENT" for a file that is not there, "failed: ENOTDIR" for a path below a file, and "failed: EACCES" for a file
// with no read permission (a live probe of Claude Code 2.1.334 and 2.1.354). Each other error is no sign that the file is
// gone, as in Pi.
export function isMissing(failure: unknown) {
  return failure instanceof Error && /: (?:ENOENT|ENOTDIR)$/.test(failure.message)
}

// The selector lists the documents of the project, also the open tabs.
// A document with no tab whose file is not there leaves the list of the project. A file that is there but cannot be read
// keeps its row.
export async function listChoices($: EngineInterface) {
  const list = entriesOf(await $.store.get(await storeKey($)))
  const closed = closedOf(list, await readDocs($))
  const files = await Promise.all(closed.map(async one => ({ one, isGone: await $.fs.read(one.path).then(() => false, isMissing) })))
  const gone = new Set(files.filter(each => each.isGone).map(each => each.one.path))
  if (gone.size > 0) await changeList($, all => all.filter(one => !gone.has(one.path)))
  await updateChoices($, () => list.filter(one => !gone.has(one.path)))
}
