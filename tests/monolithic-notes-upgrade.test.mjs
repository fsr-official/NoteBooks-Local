import assert from "node:assert/strict";
import test from "node:test";
import { headingPresentation } from "../src/lib/monolithic-notes/parser.js";
import { renderMonolithicNote } from "../src/lib/monolithic-notes/render.js";

test("renders bare subscripts and superscripts, table math, Mermaid, and heading ratings", () => {
  const markdown = [
    "<H! -- FLAGS",
    "@EnableMathJaxRendering",
    "@EnableMermaidRendering",
    "--H>",
    "## Rated section ⭐️⭐️",
    "",
    "In prose, K_i and K^i should render; inline code `K_i` should remain literal.",
    "",
    "| Subscript | Superscript |",
    "| --- | --- |",
    "| K_i | K^i |",
    "",
    "```mermaid",
    "flowchart LR",
    "A-->B",
    "```",
    "",
    "```text",
    "K_i remains source text in a code fence.",
    "```",
  ].join("\n");
  const rendered = renderMonolithicNote(markdown, "test.md", []);

  assert.equal(headingPresentation("## Rated section ⭐️⭐️")?.rating, 2);
  assert.match(rendered.html, /<h2 id="rated-section" data-rating="2">Rated section<\/h2>/u);
  assert.doesNotMatch(rendered.html, /2\/3/u);
  assert.doesNotMatch(rendered.html, /Rated section ⭐/u);
  assert.equal((rendered.html.match(/<eq>/gu) ?? []).length, 4);
  assert.match(rendered.html, /<code>K_i<\/code>/u);
  assert.match(rendered.html, /<div class="obsidian-mermaid">flowchart LR/u);
  assert.match(rendered.html, /K_i remains source text in a code fence/u);
  assert.equal(rendered.parsed.warnings.length, 0);
});

test("supports a numeric relative rating in heading metadata", () => {
  const rendered = renderMonolithicNote(
    "<H! -- FLAGS\n--H>\n### Important point {rating=3}\nText.",
    "test.md",
    [],
  );
  assert.match(rendered.html, /<h3 id="important-point" data-rating="3">Important point<\/h3>/u);
  assert.doesNotMatch(rendered.html, /3\/3/u);
});

test("does not expand bare indices inside explicit math with nested parentheses", () => {
  const markdown = [
    "<H! -- FLAGS",
    "@EnableMathJaxRendering",
    "--H>",
    "Inline: \\(f(x_1) = \\left(\\frac{x_1}{y_1}\\right)\\).",
    "",
    "\\[",
    "\\begin{aligned}",
    "(z_1 + z_2)^2 &= z_1^2 + 2z_1z_2 + z_2^2",
    "\\end{aligned}",
    "\\]",
    "",
  ].join("\n");
  const rendered = renderMonolithicNote(markdown, "test.md", []);

  assert.equal((rendered.html.match(/class="katex"/gu) ?? []).length, 2);
  assert.doesNotMatch(rendered.html, /katex-error/u);
});

test("does not expand bare indices inside blockquoted display math", () => {
  const markdown = [
    "<H! -- FLAGS",
    "@EnableMathJaxRendering",
    "--H>",
    "> $$",
    "> P(\\text{at least 3 Kings}) = \\frac{C_7}{C_3}",
    "> $$",
    "",
    "> \\[",
    "> \\begin{aligned}",
    "> R_1^2 &= x_1^2 + y_1^2",
    "> \\end{aligned}",
    "> \\]",
  ].join("\n");
  const rendered = renderMonolithicNote(markdown, "test.md", []);

  assert.equal((rendered.html.match(/class="katex"/gu) ?? []).length, 2);
  assert.doesNotMatch(rendered.html, /katex-error/u);
});
