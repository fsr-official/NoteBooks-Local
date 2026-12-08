import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { renderMonolithicNote } from "../src/lib/monolithic-notes/render.js";

const physicsChapterPath = fileURLToPath(new URL(
  "../docs/NCERT-Science/AI-NOTES/PHYSICS/PHYSICS05-WORK_ENERGY_AND_POWER-NOTES.md",
  import.meta.url,
));

function renderWithSummaries(body) {
  return renderMonolithicNote([
    "<H! -- FLAGS",
    "@EnableSummaryParsing",
    "--H>",
    "# Study model probe",
    body,
  ].join("\n"), "study-model.md", ["study-model.md"]);
}

test("groups every summary under its owning section in source order", () => {
  const rendered = renderWithSummaries([
    "## SECTION 1 — Work {rating=2}",
    "### 1.1 Definition {rating=3}",
    "<S! -- SUMMARY",
    "The first section topic.",
    "--S>",
    "### 1.2 Sign",
    "<S! -- SUMMARY",
    "The second section topic.",
    "--S>",
    "## SECTION 2 — Energy {rating=3}",
    "<S! -- SUMMARY",
    "The second section overview.",
    "--S>",
    "### 2.1 Kinetic energy",
    "<S! -- SUMMARY",
    "The second section topic.",
    "--S>",
  ].join("\n"));

  assert.deepEqual(
    rendered.sections.map(({ id, rating, summaries }) => ({
      id,
      rating,
      summaryIds: summaries.map(({ headingId }) => headingId),
    })),
    [
      {
        id: "section-1-work",
        rating: 2,
        summaryIds: ["1-1-definition", "1-2-sign"],
      },
      {
        id: "section-2-energy",
        rating: 3,
        summaryIds: ["section-2-energy", "2-1-kinetic-energy"],
      },
    ],
  );
  assert.equal(rendered.sections[0].topics[0].rating, 3);
  assert.deepEqual(rendered.sections[0].topics[0].summaries.map(({ headingId }) => headingId), [
    "1-1-definition",
  ]);
});

test("excludes CNOTES headings and their summaries from the study model", () => {
  const rendered = renderWithSummaries([
    "## SECTION 1 — Work",
    "### 1.1 Definition",
    "<S! -- SUMMARY",
    "**CNOTES section:** 1.1 Definition",
    "Keep this teaching summary.",
    "--S>",
    "## CNOTES",
    "### Archived CNOTES material",
    "<S! -- SUMMARY",
    "Do not show this appendix summary.",
    "--S>",
    "## SECTION 2 — Energy",
    "### 2.1 Theorem",
    "<S! -- SUMMARY",
    "Keep this teaching summary too.",
    "--S>",
  ].join("\n"));

  assert.deepEqual(rendered.sections.map(({ id }) => id), ["section-1-work", "section-2-energy"]);
  assert.deepEqual(rendered.summaries.map(({ headingId }) => headingId), [
    "1-1-definition",
    "2-1-theorem",
  ]);
  assert.deepEqual(rendered.sections[0].summaries.map(({ headingId, text }) => [headingId, text]), [
    ["1-1-definition", "Keep this teaching summary."],
  ]);
  assert.ok(rendered.excludedHeadingIds.includes("archived-cnotes-material"));
  assert.doesNotMatch(
    rendered.summaries.map(({ heading, text, html }) => `${heading}\n${text}\n${html}`).join("\n"),
    /CNOTES section:|appendix summary/u,
  );
});

test("Physics Chapter 5 retains section summaries and ratings used by study views", async () => {
  const markdown = await readFile(physicsChapterPath, "utf8");
  const rendered = renderMonolithicNote(markdown, physicsChapterPath, [physicsChapterPath]);
  const section1 = rendered.sections.find(({ id }) => id === "section-1-introduction-and-the-scalar-dot-product");
  const section2 = rendered.sections.find(({ id }) => id === "section-2-the-work-energy-theorem-for-a-constant-force");

  assert.ok(section1);
  assert.ok(section2);
  assert.deepEqual(section1.summaries.map(({ headingId }) => headingId), [
    "1-1-why-everyday-words-need-precise-definitions",
    "1-2-the-scalar-product-definition",
    "1-7-solved-example-ncert-5-1",
  ]);
  assert.deepEqual(section2.summaries.map(({ headingId }) => headingId), [
    "section-2-the-work-energy-theorem-for-a-constant-force",
    "2-1-starting-point-kinematics",
    "2-2-derivation-1d-3d",
  ]);
  assert.equal(section1.rating, 2);
  assert.equal(section2.rating, 3);

  const sectionOwnedSummaries = rendered.summaries.filter(({ sectionId }) => sectionId);
  assert.ok(sectionOwnedSummaries.every(({ headingId, sectionId, text }) =>
    !rendered.excludedHeadingIds.includes(headingId)
    && rendered.sections.some((section) =>
      section.id === sectionId && section.summaries.some((summary) => summary.headingId === headingId))
    && !/CNOTES section:/u.test(text)));
  assert.ok(rendered.summaries.every(({ text }) => !/CNOTES section:/u.test(text)));
});

test("renders inline, display, and table LaTeX inside Physics summary blocks", async () => {
  const markdown = await readFile(physicsChapterPath, "utf8");
  const rendered = renderMonolithicNote(markdown, physicsChapterPath, [physicsChapterPath]);
  const summary = rendered.sections
    .find(({ id }) => id === "section-1-introduction-and-the-scalar-dot-product")
    ?.summaries.find(({ headingId }) => headingId === "1-1-why-everyday-words-need-precise-definitions");
  const workSummaries = rendered.sections
    .find(({ id }) => id === "section-3-work")
    ?.summaries.filter(({ headingId }) => ["section-3-work", "3-1-definition"].includes(headingId));

  assert.ok(summary);
  assert.match(summary.html, /class="katex"/u);
  assert.match(summary.html, /class="katex-display"/u);
  assert.match(summary.html, /class="mfrac"/u);
  assert.match(summary.html, /class="markdown-table-scroll"><table/u);
  assert.equal(workSummaries?.length, 2);
  assert.ok(workSummaries.every(({ html, text }) =>
    html.includes('class="katex"') && !/Fd cos\(theta\)|F dot d/u.test(text)));
  assert.ok(rendered.summaries.every(({ html }) => !html.includes("katex-error")));
  assert.equal(rendered.parsed.warnings.length, 0);
});
