// The composition root (CLAUDE.md#composition-root): each repository interface gets its backend
// here alone, so moving to SQLite WASM + OPFS (CHRONICLE_PLAN.md) changes only this file.

import { ChronicleDatabase } from './chronicleDatabase'
import { DexieDraftRepository } from './dexieDraftRepository'
import { DexieEntryRepository } from './dexieEntryRepository'
import { DexieMarkSetRepository } from './dexieMarkSetRepository'
import type { DraftRepository } from './draftRepository'
import type { EntryRepository } from './entryRepository'
import type { MarkSetRepository } from './markSetRepository'
import type { MediaRepository } from './mediaRepository'
import { OpfsMediaRepository } from './opfsMediaRepository'

/** One connection, since sealing touches entries and drafts in the same breath. */
const database = new ChronicleDatabase()

export const entryRepository: EntryRepository = new DexieEntryRepository(database)
export const draftRepository: DraftRepository = new DexieDraftRepository(database)
export const markSetRepository: MarkSetRepository = new DexieMarkSetRepository(database)
export const mediaRepository: MediaRepository = new OpfsMediaRepository()
