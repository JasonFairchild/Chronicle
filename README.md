# Chronicle

Local-first Progressive Web App for personal life mapping and journaling. Records are append-only: each is an immutable **Entry**, and a revision, update, annotation or connection is a new entry related to the one it's about, never an overwrite.

## Tech stack

- Vue 3 + TypeScript + Vite
- TipTap 3 on ProseMirror (the editor; its steps are the authoring trace)
- Tailwind CSS (class-based dark mode ready via CSS variables)
- Pinia + Vue Router
- Dexie over IndexedDB, and OPFS for media (SQLite WASM + OPFS planned)
- vite-plugin-pwa (offline shell)
- Vitest (unit + Browser Mode on Playwright) and Cypress component testing (with Testing Library)

## Architecture

<a id="repository-interfaces"></a>Storage sits behind four repository interfaces — entries, drafts, mark sets, media — and a single composition root ([`repositories/index.ts`](/src/repositories/index.ts)) decides which adapter implements each. Nothing in the stores, views, or domain layer names a concrete adapter, so changing a backend is a one-line change. Each interface has one adapter today (Dexie, or OPFS for media). Entries and drafts, the two a SQLite backend is planned for, each have a .contract.ts: the behavioral suite the replacement must pass, which is what makes that swap trustworthy rather than merely claimed.

What's shown is computed from what's stored. An entry as it reads now, or at any earlier moment, is built by folding in its revisions ([ENTRY_MODEL.md, "Version chains"](/docs/ENTRY_MODEL.md#version-chains)). A writing session's edit steps are saved beside its text, and replay to it exactly ([AUTHORING.md, "Authoring capture"](/docs/AUTHORING.md#authoring-capture)). The points in its history worth stopping at are worked out from those steps, so a session can be read under rules written after it ([AUTHORING.md, "Marks"](/docs/AUTHORING.md#marks)); each result is cached as a [`MarkSet`](/src/types/markSet.ts), which can be deleted, since it can always be worked out again. This logic is pure functions over plain data, tested in node.

[ARCHITECTURE.md](/docs/ARCHITECTURE.md) is the whole app on one page: each layer, and how data moves between them. [ENTRY_MODEL.md](/docs/ENTRY_MODEL.md) covers the data model and the reasoning behind it; [AUTHORING.md](/docs/AUTHORING.md) covers how writing is captured, drafted, and read back.

## Testing

Tests are written from the user's perspective where there is one: they simulate real interaction and assert what a user can see. The aim is a spec of its own for every source file: in node where it needs no browser, otherwise the same cases in both Vitest Browser Mode and Cypress, to compare the two. Specs that need storage run real stores over real repositories on an isolated database, with Dexie on fake-indexeddb in node. A component spec is for one screen: storage is seeded beneath it and never read back. A flow spec (.flow.) mounts the app at a route and follows one path from the click down to what's stored, across as many screens as it takes.

[TESTING.md](/docs/TESTING.md) has the full guidelines.

## Getting started

```bash
npm install
npx playwright install chromium   # first-time setup for Vitest browser tests
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Scripts

### Most used

| Command          | Description                                 |
| ---------------- | ------------------------------------------- |
| `npm run dev`    | Start Vite dev server                       |
| `npm run cy:run` | Cypress component tests (headless)          |
| `npm run cy`     | Cypress component test runner (interactive) |
| `npm run cy:par` | Cypress component tests, 2 in parallel      |
| `npm run verify` | typecheck, lint, format, unused, citations  |

### Vitest

| Command                     | Description                 |
| --------------------------- | --------------------------- |
| `npm run test`              | Unit project                |
| `npm run test:watch`        | Unit project in watch mode  |
| `npm run test:browser`      | Browser project             |
| `npm run test:browser:open` | Browser project, headed     |
| `npm run test:coverage`     | Both projects with coverage |

To run only the flow specs: `npm run test:browser -- .flow.`, or `npm run cy:run -- --spec "src/**/*.flow.cy.ts"`

### Checks, each in `verify`, and their fixers

| Command                | Description                                                         |
| ---------------------- | ------------------------------------------------------------------- |
| `npm run typecheck`    | Type-check all project references (vue-tsc)                         |
| `npm run lint`         | ESLint                                                              |
| `npm run lint:fix`     | ESLint with autofix                                                 |
| `npm run format:check` | Prettier check (no writes)                                          |
| `npm run format`       | Prettier write                                                      |
| `npm run unused`       | Unused files, exports and dependencies (knip)                       |
| `npm run unused:tests` | The same, for test helpers and dev dependencies                     |
| `npm run citations`    | Every citation between docs and code resolves, and every link opens |

### Tools the agent and hooks run

| Command                   | Description                                          |
| ------------------------- | ---------------------------------------------------- |
| `npm run cite -- '<ref>'` | Print the section or rule a citation names           |
| `npm run comments`        | List comments changed since HEAD, or another commit  |
| `npm run stats`           | Count the repo by kind of file, or between commits   |
| `npm run diagram`         | Render ARCHITECTURE.md's diagram to check its layout |
| `npm run drive`           | Start the app, run a flow in Chromium, stop both     |
| `npm run hover:package`   | Package the citation hover for VS Code               |

### Build

| Command           | Description                     |
| ----------------- | ------------------------------- |
| `npm run build`   | Type-check and production build |
| `npm run preview` | Preview production build        |

## <a id="git-hooks"></a>Git hooks

[Lefthook](https://lefthook.dev) is installed via the `prepare` script. On **pre-commit** it runs Prettier, ESLint, the typecheck, the unit specs, the unused-code check (knip) and the citation check, aborting the commit on any failure. Prettier and ESLint only check here, so every change a commit holds is one you've seen. On **pre-push** it runs the Vitest browser tests and then Cypress.

## Citation hover, for VS Code

Docs and code comments cite each other. A cited rule or section carries an id, an anchor written just before it, and a citation names the file and that id: `[DOC.md §2.1](DOC.md#rule-id)` in a doc, `DOC.md#rule-id (§2.1)` in a comment. `npm run citations` fails one that doesn't land. The citation hover ([`extension.ts`](/tools/citation-hover/extension.ts)) is a VS Code extension, on the same resolver ([`citations.ts`](/scripts/prose/citations.ts)), that makes them navigable in the editor:

- **Citations** are linked and underlined. Hover one to see what it cites; follow it with Ctrl+click or F12, or peek with Alt+F12.
- **A code span naming a repo file** opens it with the same keys, and its hover shows the file's opening. It can name the file by its path, or by a name with its extension that only one file has.
- **A cited heading or rule** is underlined dotted, and hovering it lists what cites it. A CodeLens above it counts its citers in docs and in comments, and clicking it opens them in a peek list, as "N references" does on code.
- **A code span naming a declaration** opens it with the same keys, and its hover shows what hovering the declaration itself would, TypeScript's signature and doc comment included. It can be written `name`, `name()` or `Prefix.name`, the prefix being its container, its file's name, or a variable at a call site. A cited declaration gets the same CodeLens and citer list.
- **Citations inside a hover are links too**: in a cited section, a file's opening, or a declaration's doc comment. In code, TypeScript's own hover shows a doc comment's citations only as text, so a link to each is added alongside it.
- **Problems show as you type.** A citation the check would fail is marked as an error, as is an id nothing cites, with a quick fix that removes it. A backticked name that could mean several declarations is marked as information, with a quick fix for each way to write it that names just one.

To install it, run `npm run hover:package`, then in VS Code's Extensions tab, near the top, click **…** ("Views and More Actions...") › **Install from VSIX…** on `node_modules/.tmp/citation-hover.vsix`. It runs the repo's own resolver, so a change there needs only **Developer: Restart Extension Host**; a change to the extension needs packaging and installing again, then the same restart.

## Clearing local data by hand

If records written by an older version of the code give errors, delete the database from DevTools → Application → IndexedDB → chronicle; the app makes a new one when reloaded. To keep your entries and clear only drafts, run this in the browser console:

```js
const req = indexedDB.open('chronicle')
req.onsuccess = () => {
  const tx = req.result.transaction(['drafts', 'draftEvents'], 'readwrite')
  tx.objectStore('drafts').clear()
  tx.objectStore('draftEvents').clear()
}
```

## Roadmap

See [PRODUCT.md](/docs/PRODUCT.md) for how the app behaves today, and [CHRONICLE_PLAN.md](/docs/CHRONICLE_PLAN.md) for what comes next and what's decided or imagined beyond it.
