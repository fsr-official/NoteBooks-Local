# Source and licensing notes

The Markdown renderer adapts behavior from `NoteBooks-Framework/src/lib/markdown/renderer.ts`, including the Markdown-it/KaTeX dialect, callouts, Obsidian-style links and embeds, and specialized diagram fences. Its local-path resolution and browser integration are original adaptations for this static Vite reader. The source Framework includes the GNU GPL version 3 license; see `LICENSE`.

The local TikZJax runtime and font stylesheet in `public/vendor/tikzjax/` are copied from the read-only Framework checkout at `public/bin/tikzjax/output/`. They are loaded from this app's own origin. The Framework checkout did not include a separate license file beside those generated runtime files; the Framework repository's GNU GPL version 3 license is included here.

KaTeX, Mermaid, and Highlight.js are installed from their npm packages and bundled by Vite. Desmos is the only external rendering API; its official API script is requested only when a Desmos fence is present.
