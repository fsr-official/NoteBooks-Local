# NoteBooks Local

NoteBooks Local is a single-user reader for Markdown notes and PDFs in
`docs/`. It preserves the folder hierarchy, serves local links and media, and
lets you create notes and folders from the reader while its development
server is running.

## Contents

- [Run locally](#run-locally)
- [Notes, PDFs, and generated files](#notes-pdfs-and-generated-files)
- [Markdown and graph support](#markdown-and-graph-support)
- [Build and test](#build-and-test)
- [Local network safety](#local-network-safety)
- [Licensing](#licensing)

## Run locally

Use Node.js supported by the installed Vite version and pnpm 12.18.0.

The native graph renderer uses the sibling `NoteBooks-Calculator` checkout.
Install dependencies in both projects before running Local:

```sh
cd ../NoteBooks-Calculator
pnpm install
cd ../NoteBooks-Local
pnpm install
pnpm dev
```

The server binds to `127.0.0.1`; open the URL printed by Vite. It indexes
`docs/` on startup and watches for changes, so added, changed, and removed
content appears in the explorer while the server is running.

## Notes, PDFs, and generated files

The `docs/` directory is the source for reader content. Use **New folder** and
**New note** in the development reader to add content there. New notes are
saved as Markdown; existing files are not overwritten by the creation flow.
The development server's write API is local to that server.

At startup and after content changes, the app indexes Markdown and PDF files
and stages them with referenced local media under `public/content/`. The
`public/files.json` manifest is generated from the same source. These outputs
are rebuilt by the sync scripts; edit the source files in `docs/`, not their
staged copies. PDF.js worker, character-map, and font assets are also copied
locally for PDF rendering.

PDFs can be opened from the explorer or embedded in a Markdown note. Local
Markdown links stay inside the reader, and relative images and other media
resolve beneath `/content/`.

## Markdown and graph support

The reader supports Markdown tables, task lists, footnotes, subscript and
superscript, strikethrough, syntax-highlighted code, KaTeX math, Obsidian-style
callouts, `[[wikilinks]]`, `![[embeds]]`, highlights, tags, and `mermaid`,
`tikz`, `desmos`, and `desmos3d` fences. Raw HTML is disabled. KaTeX, Mermaid,
Highlight.js, TikZJax, and PDF.js assets are served locally.

`desmos` and `desmos3d` blocks use the native graph renderer; they do not call
the Desmos API and do not require an API key. Native support is a subset with
calculator-specific extensions, not a change to the production NoteBooks DSL
compiler. See the calculator's
[native support inventory](../NoteBooks-Calculator/DSL_SUPPORT.md) and its
[README](../NoteBooks-Calculator/README.md) for implemented features and
limitations.

## Build and test

Run the focused Local tests with:

```sh
pnpm test
```

Build and preview the static site with:

```sh
pnpm build
pnpm preview
```

The build syncs content and PDF.js assets before creating the Vite bundle.
Preview serves the static build read-only; the note-creation API is available
only in development mode.

## Local network safety

For testing on a trusted LAN, start the explicitly network-bound development
server:

```sh
pnpm dev:lan
```

This binds Vite to `0.0.0.0` and is **unauthenticated**. Anyone who can reach
the server can read notes and referenced files and create folders or Markdown
files under `docs/`. Writes are confined to `docs/`, and the creation flow
does not overwrite existing files. Use this only on a trusted network and stop
the server when finished. It does not configure a firewall or publish the
reader.

## Licensing

See [`NOTICE.md`](./NOTICE.md) for source and licensing details.
