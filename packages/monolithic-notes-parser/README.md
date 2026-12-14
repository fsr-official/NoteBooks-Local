# @notebooks/monolithic-notes-parser

Shared, versioned parser for the NoteBooks monolithic-notes format.

- Owner: NoteBooks-Local (single owner).
- Version: 1.0.0
- Format spec: NoteBooks-Developers `spec/note-format.md` (this package implements the spec; it does not duplicate it).
- Consumers: NoteBooks-Local, NoteBooks-Client. NoteBooks-Electron receives the parser through the Client build — there is no duplicate parser implementation in Electron.

Exports `parseMonolithicNote(markdown)` and `headingPresentation(value)` plus the flag constants `FLAG_DIRECTIVES`, `V2_DEFAULT_FLAGS`, `LEGACY_FLAGS` and `forbiddenFenceOpening` are preserved exactly as in the original NoteBooks-Local implementation.
