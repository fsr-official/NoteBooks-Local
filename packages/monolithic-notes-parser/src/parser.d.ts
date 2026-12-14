// Type declarations for @notebooks/monolithic-notes-parser (v1.0.0).
// Implementation lives in src/parser.js (shared, owned by NoteBooks-Local).

export interface ParsedFlags {
  mathjax: boolean;
  mermaid: boolean;
  summary: boolean;
  glossary: boolean;
  tikz: boolean;
  desmos: boolean;
}

export interface Summary {
  headingId: string;
  level: number;
  text: string;
}

export interface GlossaryEntry {
  term: string;
  aliases: string[];
  definition: string;
}

export interface Warning {
  line: number;
  code: string;
  message: string;
}

export interface ParseResult {
  mode: "legacy" | "v2";
  flags: ParsedFlags;
  cleanMarkdown: string;
  summaries: Summary[];
  glossary: GlossaryEntry[];
  warnings: Warning[];
}

export declare const FLAG_DIRECTIVES: Record<string, string>;

export declare const V2_DEFAULT_FLAGS: ParsedFlags;

export declare const LEGACY_FLAGS: ParsedFlags;

export declare function forbiddenFenceOpening(value: string): RegExpMatchArray | null;

export declare function headingPresentation(value: string): {
  level: number;
  title: string;
  rating: number | null;
  id: string;
} | null;

export declare function parseMonolithicNote(markdown: string): ParseResult;
