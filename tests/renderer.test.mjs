import assert from "node:assert/strict";
import test from "node:test";
import { renderMarkdown } from "../src/lib/markdown/renderer.js";
import { parseDesmosExpressions } from "../src/lib/markdown/enhance.js";
import { compileDesmos2D } from "../src/lib/desmos-2d.js";
import { compileDesmos3D } from "../src/lib/desmos-3d.js";
import { formatDesmosDiagnostic } from "../src/lib/desmos-source.js";

const paths = ["chapter.md", "chapters/next.markdown"];

test("renders the local Markdown dialect and rewrites links to same-origin paths", () => {
  const html = renderMarkdown(`# Motion

> [!tip] Keep this nearby
> Check [[chapters/next|the next page]] and [the standard link](chapters/next.markdown#Heading), then ![[media/study.svg|Study sketch]].

![Inline sketch](media/study.svg)

| Symbol | Meaning |
| --- | --- |
| $v$ | velocity |

\`const x = 1\` and ==important== with H~2~O and x^2.

\`\`\`js
const answer = 42;
\`\`\`

\`\`\`mermaid
graph TD
  A --> B
\`\`\`

\`\`\`tikz
\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}
\`\`\`

\`\`\`desmos
y=x^2
\`\`\`

\`\`\`desmos3d
z=x^2+y^2
\`\`\`
`, "chapter.md", paths);

  assert.match(html, /<h1 id="motion">Motion<\/h1>/);
  assert.match(html, /class="callout" data-type="tip"/);
  assert.match(html, /class="obsidian-wikilink" href="\/\?file=chapters%2Fnext\.markdown"/);
  assert.match(html, /href="\/\?file=chapters%2Fnext\.markdown#heading"/);
  assert.match(html, /<img[^>]+src="\/content\/media\/study\.svg"/);
  assert.match(html, /class="obsidian-image"/);
  assert.match(html, /class="markdown-table-scroll"/);
  assert.match(html, /class="katex"/);
  assert.match(html, /class="hljs"/);
  assert.match(html, /class="obsidian-mermaid"/);
  assert.match(html, /class="tikz-wrapper"/);
  assert.match(html, /class="desmos-block"[^>]*style="--graph-height:420px"/);
  assert.match(html, /class="desmos3d-block"[^>]*style="--graph-height:620px"/);
  assert.match(html, /Preparing native graph/);
  assert.match(html, /<mark>important<\/mark>/);
});

test("mounts the local PDF reader for embedded PDF files", () => {
  const html = renderMarkdown("![[media/lesson.pdf|Lesson handout]]", "Science/chapter.md", paths);

  assert.match(html, /class="obsidian-embed obsidian-pdf"/);
  assert.match(html, /data-pdf-src="\/content\/Science\/media\/lesson\.pdf"/);
  assert.match(html, /data-pdf-file-name="Lesson handout"/);
  assert.match(html, /data-pdf-file-key="media\/lesson\.pdf"/);
});

test("raw HTML is escaped and unsafe link schemes are not emitted", () => {
  const html = renderMarkdown(
    '<script>alert("no")</script>\n\n[bad](javascript:alert(1))\n\n![bad](javascript:alert(1))',
    "chapter.md",
    paths,
  );

  assert.match(html, /&lt;script&gt;alert/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.doesNotMatch(html, /src="javascript:/i);
});

test("supports frontmatter removal, folding callouts, and footnotes", () => {
  const html = renderMarkdown(`---
title: A test
---

> [!note]-
> Fold this away.

A citation[^1].

[^1]: A local footnote.
`, "chapter.md", paths);

  assert.doesNotMatch(html, /title: A test/);
  assert.match(html, /data-fold="-"/);
  assert.match(html, /callout-inline-body/);
  assert.match(html, /class="footnote-ref"/);
  assert.match(html, /A local footnote/);
});

test("parses Desmos line metadata and JSON expressions", () => {
  assert.deepEqual(parseDesmosExpressions(`y=x^2 { color=#c74440 lineWidth=3 hidden=true sliderBounds=[0,5] }
{"id":"surface","latex":"z=x^2+y^2"}`), [
    { id: "expression-0", latex: "y=x^2", color: "#c74440", lineWidth: 3, hidden: true, sliderBounds: [0, 5] },
    { id: "surface", latex: "z=x^2+y^2" },
  ]);
});

test("compiles 2D Desmos DSL expressions and formats located diagnostics", () => {
  const result = compileDesmos2D("// A named curve with a visible label.\n@parabola [color=blue, showLabel]: y=x^2");

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.output.expressions, [
    { id: "parabola", latex: "y=x^2", color: "#2d70b3", showLabel: true, label: "parabola" },
  ]);

  const invalid = compileDesmos2D("@curve [madeUp=true]: y=x");
  assert.equal(invalid.ok, false);
  if (invalid.ok) return;
  assert.match(formatDesmosDiagnostic("@curve [madeUp=true]: y=x", invalid.diagnostics[0]), /E_UNKNOWN_ATTR · line 1/);
});

test("compiles a basic 3D Desmos DSL expression", () => {
  const result = compileDesmos3D("@sphere: x^2+y^2+z^2=9");

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.output.target, "3d");
  assert.deepEqual(result.output.expressions, [
    { id: "sphere", latex: "x^2+y^2+z^2=9" },
  ]);
});

test("renders standard and extended task states only inside list items", () => {
  const html = renderMarkdown("- [x] Finished\n- [/] In progress\n\n[!] This is prose.", "chapter.md", paths);

  assert.match(html, /task-list-item-checkbox/);
  assert.match(html, /task-list-checkbox task-in-progress/);
  assert.match(html, /<p>\[!\] This is prose\.<\/p>/);
});
