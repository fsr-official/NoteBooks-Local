# NoteBooks Local

A static, single-user reader for Markdown notes and PDFs stored in `docs/`. It keeps their folder hierarchy and stages notes, PDFs, and referenced local media under the app's same-origin `public/content/`.

## Run locally

```sh
pnpm install
pnpm dev
```

The development server binds to `127.0.0.1`. Open the URL printed by Vite. It scans `docs/` at startup and watches it while running, so added, changed, or removed files appear in the explorer automatically. Use **New folder** and **New note** to add content directly to `docs/`. The production files are built with:

```sh
pnpm build
pnpm preview
```

`pnpm test` runs the focused manifest and renderer tests. PDFs are rendered in-app both when opened from the explorer and when embedded in a Markdown note.

## Create folders and notes

The reader can create folders and Markdown files while its Vite development server is running. New notes are saved as `.md` files, and their Markdown content can be entered in the creation form. Existing files are never overwritten. The write API is local to the development server; `pnpm preview` serves the static build read-only.

## Share on the local network

```sh
pnpm dev:lan
```

This explicitly binds Vite to `0.0.0.0`, making the reader reachable by clients that can connect to this machine on the LAN. It is **unauthenticated**: anyone who can reach the server can read notes and referenced files, and create folders and Markdown files under `docs/`. Writes are confined to `docs/`; existing notes cannot be overwritten through the reader. Use only on a trusted network and stop the process when finished. This command does not change firewall settings, publish the site, or expose it through a deployment provider.

## Markdown support

The reader supports Markdown tables, task lists, footnotes, subscript/superscript, strikethrough, syntax-highlighted code, KaTeX math, Obsidian-style callouts, `[[wikilinks]]`, `![[embeds]]`, highlights, tags, and `mermaid`, `tikz`, `desmos`, and `desmos3d` fences. Raw HTML is disabled. Local Markdown links navigate within the reader; relative images and other referenced local media resolve beneath `/content/`.

KaTeX, Mermaid, Highlight.js, and TikZJax assets are served locally. Desmos fences use the official Desmos API and are the only rendering feature that makes an external API request. To enable them, place `DESMOS_API_KEY` in the ignored `.env.local` file. Vite explicitly defines only `import.meta.env.DESMOS_API_KEY`; the key is necessarily visible to browser users while a Desmos graph is being used. Do not put other secrets in frontend code.

See `NOTICE.md` for source and licensing details.
