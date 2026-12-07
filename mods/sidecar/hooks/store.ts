import type { EngineInterface } from 'claude-code'
import type { Entry } from '../types/index.d.ts'
import { documentFolderOf, isTabShape } from './helpers'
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
  return value.filter(one => isTabShape(one) && typeof one.shown === 'number')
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

// The selector lists the documents of the project that are not open as tabs.
// A document whose file cannot be read leaves the list of the project.
export async function listChoices($: EngineInterface) {
  const open = new Set((await readDocs($)).map(one => one.path))
  const list = entriesOf(await $.store.get(await storeKey($))).filter(one => !open.has(one.path))
  const files = await Promise.all(list.map(async one => ({ one, text: await $.fs.read(one.path).catch(() => undefined) })))
  const gone = new Set(files.filter(each => each.text === undefined).map(each => each.one.path))
  if (gone.size > 0) await changeList($, all => all.filter(one => !gone.has(one.path)))
  await updateChoices($, () => list.filter(one => !gone.has(one.path)))
}
