import assert from "node:assert/strict";
import test from "node:test";
import { parseMonolithicNote } from "../src/lib/monolithic-notes/parser.js";
import { renderMonolithicNote } from "../src/lib/monolithic-notes/render.js";

const v2Note = [
  "<H! -- FLAGS",
  "@EnableMathJaxRendering",
  "@EnableMermaidRendering",
  "@EnableSummaryParsing",
  "@EnableGlossaryParsing",
  "@EnableTikzJaxRendering",
  "@EnableDesmosRendering",
  "--H>",
  "# Conversion probe",
  "",
  "## 1. Section ⭐",
  "",
  "<S! -- SUMMARY",
  "A concise summary with Term and $x^2$.",
  "--S>",
  "",
  "The original body remains visible. Term is used here.",
  "",
  "```mermaid",
  "graph TD",
  "  A --> B",
  "```",
  "",
  "```tikz",
  "\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}",
  "```",
  "",
  "```desmos",
  "y=x^2",
  "```",
  "",
  "<G! -- GLOSSARY",
  "Term | Alias ==> A short definition.",
  "--G>",
].join("\n");

test("extracts v2 flags, summaries, and glossary while preserving clean Markdown", () => {
  const parsed = parseMonolithicNote(v2Note);

  assert.equal(parsed.mode, "v2");
  assert.deepEqual(parsed.flags, {
    mathjax: true,
    mermaid: true,
    summary: true,
    glossary: true,
    tikz: true,
    desmos: true,
  });
  assert.deepEqual(parsed.summaries, [{
    headingId: "1-section",
    level: 2,
    text: "A concise summary with Term and $x^2$.",
  }]);
  assert.deepEqual(parsed.glossary, [{
    term: "Term",
    aliases: ["Alias"],
    definition: "A short definition.",
  }]);
  assert.match(parsed.cleanMarkdown, /The original body remains visible\./);
  assert.doesNotMatch(parsed.cleanMarkdown, /<H!|<S!|<G!/);
  assert.deepEqual(parsed.warnings, []);
});

test("renders glossary hover definitions and keeps summaries outside the note HTML", () => {
  const { html, summaries } = renderMonolithicNote(v2Note, "probe.md", ["probe.md"]);

  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].heading, "1. Section");
  assert.match(summaries[0].html, /A concise summary with/);
  assert.match(summaries[0].html, /<abbr>Term<\/abbr>/);
  assert.match(summaries[0].html, /id="glossary-summary-0-0"/);
  assert.doesNotMatch(summaries[0].html, /NBV2GLOSSARYMARKER/);
  assert.match(summaries[0].html, /class="katex"/);
  assert.doesNotMatch(summaries[0].html, /class="monolithic-glossary"/);
  assert.doesNotMatch(html, /class="monolithic-summary"/);
  assert.doesNotMatch(html, /class="monolithic-glossary"/);
  assert.doesNotMatch(html, /Aliases: Alias/);
  assert.match(html, /class="obsidian-mermaid"/);
  assert.match(html, /class="tikz-wrapper"/);
  assert.match(html, /class="desmos-block"/);
  assert.match(html, /class="monolithic-glossary-term"[^>]+role="term"/);
  assert.match(html, /class="monolithic-glossary-tooltip" role="tooltip"/);
  assert.match(html, /Definition: A short definition\./);
  assert.doesNotMatch(html, /NBV2GLOSSARYMARKER/);
  assert.doesNotMatch(html, /<H!|<S!|<G!/);
});

test("keeps glossary markers out of math-enabled summaries", () => {
  const source = [
    "<H! -- FLAGS",
    "@EnableMathJaxRendering",
    "@EnableSummaryParsing",
    "@EnableGlossaryParsing",
    "--H>",
    "## Force",
    "<S! -- SUMMARY",
    "1 N = $1 kg m s^{-2} = 10^5 dyne$; $1 kgf = 9.8 N$, since kgf = g force in N.",
    "--S>",
    "<G! -- GLOSSARY",
    "kgf ==> kilogram-force.",
    "--G>",
  ].join("\n");
  const { summaries } = renderMonolithicNote(source, "force.md", ["force.md"]);
  const summaryHtml = summaries[0].html;

  assert.match(summaryHtml, /class="katex"/);
  assert.equal((summaryHtml.match(/<abbr>kgf<\/abbr>/gu) ?? []).length, 1);
  assert.match(summaryHtml, /id="glossary-summary-0-0"/);
  assert.doesNotMatch(summaryHtml, /NBV2GLOSSARYMARKER/);
});

test("glossary overlays in summaries follow the glossary flag", () => {
  const source = [
    "<H! -- FLAGS",
    "@EnableSummaryParsing",
    "@DisableGlossaryParsing",
    "--H>",
    "## Section",
    "<S! -- SUMMARY",
    "Term appears in the summary.",
    "--S>",
    "<G! -- GLOSSARY",
    "Term ==> The definition.",
    "--G>",
  ].join("\n");
  const { summaries } = renderMonolithicNote(source, "probe.md", ["probe.md"]);

  assert.match(summaries[0].html, /Term appears in the summary/);
  assert.doesNotMatch(summaries[0].html, /monolithic-glossary-term/);
});

test("omits CNOTES sections and their nested summaries from the summary pane", () => {
  const source = [
    "<H! -- FLAGS",
    "@EnableSummaryParsing",
    "--H>",
    "# SECTION 1 — Work",
    "## 1.1 Scalar Product",
    "<S! -- SUMMARY",
    "**CNOTES section:** 1.1 Definition",
    "Keep this section summary.",
    "--S>",
    "# CNOTES",
    "## Archived CNOTES material",
    "<S! -- SUMMARY",
    "Do not show this CNOTES summary.",
    "--S>",
    "# SECTION 2 — Energy",
    "## 2.1 Work-Energy Theorem",
    "<S! -- SUMMARY",
    "Keep this section summary too.",
    "--S>",
  ].join("\n");
  const { parsed, summaries } = renderMonolithicNote(source, "cnotes.md", ["cnotes.md"]);

  assert.equal(parsed.summaries.length, 3);
  assert.deepEqual(summaries.map(({ heading }) => heading), ["1.1 Scalar Product", "2.1 Work-Energy Theorem"]);
  assert.doesNotMatch(summaries.map(({ text, html }) => `${text}\n${html}`).join("\n"), /CNOTES section:|Do not show this CNOTES summary/u);
});

test("highlights every occurrence of each glossary term in a section", () => {
  const source = [
    "<H! -- FLAGS",
    "@EnableGlossaryParsing",
    "--H>",
    "# Repeated terms",
    "Term appears once. A second term appears here, and TERM appears a third time.",
    "<G! -- GLOSSARY",
    "Term ==> A short definition.",
    "--G>",
  ].join("\n");
  const { html } = renderMonolithicNote(source, "repeated.md", ["repeated.md"]);

  assert.equal((html.match(/class="monolithic-glossary-term"/gu) ?? []).length, 3);
});

test("feature flags disable associated renderer output", () => {
  const source = v2Note.replace("@EnableMathJaxRendering", "@DisableMathJaxRendering")
    .replace("@EnableMermaidRendering", "@DisableMermaidRendering")
    .replace("@EnableSummaryParsing", "@DisableSummaryParsing")
    .replace("@EnableGlossaryParsing", "@DisableGlossaryParsing")
    .replace("@EnableTikzJaxRendering", "@DisableTikzJaxRendering")
    .replace("@EnableDesmosRendering", "@DisableDesmosRendering");
  const { parsed, html } = renderMonolithicNote(source, "probe.md", ["probe.md"]);

  assert.equal(parsed.flags.mathjax, false);
  assert.equal(parsed.flags.mermaid, false);
  assert.equal(parsed.flags.summary, false);
  assert.equal(parsed.flags.glossary, false);
  assert.equal(parsed.flags.tikz, false);
  assert.equal(parsed.flags.desmos, false);
  assert.doesNotMatch(html, /class="katex"/);
  assert.doesNotMatch(html, /class="obsidian-mermaid"/);
  assert.doesNotMatch(html, /class="monolithic-summary"/);
  assert.doesNotMatch(html, /class="monolithic-glossary"/);
  assert.doesNotMatch(html, /class="tikz-wrapper"/);
  assert.doesNotMatch(html, /class="desmos-block"/);
  assert.ok(parsed.warnings.some(({ code }) => code === "MATHJAX_DISABLED_DEPENDENCY"));
});

test("legacy notes keep the existing renderer behavior", () => {
  const { parsed, html } = renderMonolithicNote("# Legacy\n\n$1+1=2$\n\n```mermaid\ngraph TD\nA-->B\n```", "legacy.md", ["legacy.md"]);

  assert.equal(parsed.mode, "legacy");
  assert.match(html, /class="katex"/);
  assert.match(html, /class="obsidian-mermaid"/);
});

test("supports glossary callouts preserved inside converted v2 blocks", () => {
  const source = [
    "<H! -- FLAGS",
    "@EnableGlossaryParsing",
    "--H>",
    "# Biology",
    "## Classification",
    "Monera includes prokaryotes.",
    "Protista contains eukaryotes.",
    "<G! -- GLOSSARY",
    "> [!info] Monera (Greek ==> single) — [Exam Target: Both]",
    "> **Scientific Definition ==> ** All prokaryotes.",
    "> **Occurrence ==> ** Found across many habitats.",
    "> [!info] Protista (Greek ==> first, primitive) — [Exam Target: Both]",
    "--G>",
  ].join("\n");
  const { html } = renderMonolithicNote(source, "biology.md", ["biology.md"]);

  assert.match(html, /<abbr>Monera<\/abbr>/);
  assert.match(html, /Scientific Definition: All prokaryotes\./);
  assert.match(html, /Occurrence: Found across many habitats\./);
  assert.match(html, /Etymology: Greek: first, primitive/);
  assert.doesNotMatch(html, /<abbr>&gt; \[!info\]/);
});
