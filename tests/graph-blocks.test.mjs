import assert from "node:assert/strict";
import test from "node:test";
import {
  graphSpecStorageKey,
  graphThemeFor,
  hashSource,
  isGraphSpecLike,
  readStoredGraphSpec,
  removeStoredGraphSpec,
  writeStoredGraphSpec,
} from "../src/lib/markdown/graph-blocks.js";
import { renderMarkdown } from "../src/lib/markdown/renderer.js";

const paths = ["Science/chapter.md"];

function sampleSpec(overrides = {}) {
  return {
    version: 1,
    mode: "dsl",
    expressions: [],
    dsl: { source: "y = sin(x)", sliderValues: {} },
    figure: {
      layout: { rows: 1, columns: 1 },
      axisScales: { x: "linear", y: "linear" },
      size: { widthMm: 180, heightMm: 110 },
      theme: "night",
      appearance: {
        showGrid: true,
        showAxes: true,
        showFrame: false,
        tickDirection: "none",
        showLegend: false,
      },
      viewport: { xMin: -10, xMax: 10, yMin: -6, yMax: 6 },
      is3d: false,
      plane: "xy",
      axes3d: { xLogScale: false, yLogScale: false, zLogScale: false },
    },
    ...overrides,
  };
}

function fakeStorage() {
  const entries = new Map();
  return {
    entries,
    getItem: (key) => (entries.has(key) ? entries.get(key) : null),
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
}

test("builds a stable storage key per note, mode, and source", () => {
  const first = graphSpecStorageKey("Science/chapter.md", "2d", "y = sin(x)");
  const second = graphSpecStorageKey("Science/chapter.md", "2d", "y = sin(x)");
  const otherNote = graphSpecStorageKey("Science/other.md", "2d", "y = sin(x)");
  const otherSource = graphSpecStorageKey("Science/chapter.md", "2d", "y = cos(x)");
  const otherMode = graphSpecStorageKey("Science/chapter.md", "3d", "y = sin(x)");

  assert.equal(first, second);
  assert.notEqual(first, otherNote);
  assert.notEqual(first, otherSource);
  assert.notEqual(first, otherMode);
  assert.equal(hashSource("y = sin(x)"), hashSource("y = sin(x)"));
  assert.notEqual(hashSource("y = sin(x)"), hashSource("y = cos(x)"));
});

test("validates the shape of a graph specification", () => {
  assert.equal(isGraphSpecLike(sampleSpec()), true);
  assert.equal(isGraphSpecLike({ ...sampleSpec(), version: 2 }), false);
  assert.equal(isGraphSpecLike({ ...sampleSpec(), mode: "unknown" }), false);
  assert.equal(isGraphSpecLike({ ...sampleSpec(), expressions: "none" }), false);
  assert.equal(isGraphSpecLike({ ...sampleSpec(), figure: null }), false);
  assert.equal(isGraphSpecLike({ ...sampleSpec(), dsl: undefined }), false);
  assert.equal(isGraphSpecLike(null), false);
  assert.equal(isGraphSpecLike([]), false);
});

test("stores and restores a graph specification", () => {
  const storage = fakeStorage();
  const key = graphSpecStorageKey("Science/chapter.md", "2d", "y = sin(x)");
  const spec = sampleSpec();

  assert.equal(readStoredGraphSpec(storage, key), null);
  assert.equal(writeStoredGraphSpec(storage, key, spec), true);
  assert.deepEqual(readStoredGraphSpec(storage, key), spec);

  removeStoredGraphSpec(storage, key);
  assert.equal(readStoredGraphSpec(storage, key), null);
});

test("ignores stored entries that no longer validate", () => {
  const storage = fakeStorage();
  const key = graphSpecStorageKey("Science/chapter.md", "2d", "y = sin(x)");
  storage.setItem(key, "{ not json");
  assert.equal(readStoredGraphSpec(storage, key), null);

  storage.setItem(key, JSON.stringify({ version: 9 }));
  assert.equal(readStoredGraphSpec(storage, key), null);

  assert.equal(writeStoredGraphSpec(storage, key, { version: 9 }), false);
});

test("reads the requested figure theme from a block", () => {
  assert.equal(graphThemeFor({ dataset: { graphTheme: "paper" } }), "paper");
  assert.equal(graphThemeFor({ dataset: { graphTheme: "monochrome" } }), "monochrome");
  assert.equal(graphThemeFor({ dataset: {} }), "night");
  assert.equal(graphThemeFor({ dataset: { graphTheme: "neon" } }), "night");
  assert.equal(graphThemeFor(undefined), "night");
});

test("marks graph blocks with the note path and the requested theme", () => {
  const html = renderMarkdown(
    "```desmos theme=paper height=300\ny = sin(x)\n```\n\n```desmos3d\nz = x^2\n```\n",
    "Science/chapter.md",
    paths,
  );

  assert.match(html, /class="desmos-block"[^>]*data-graph-theme="paper"/);
  assert.match(html, /class="desmos-block"[^>]*data-note-path="Science\/chapter\.md"/);
  assert.match(html, /class="desmos3d-block"[^>]*data-graph-theme="night"/);
  assert.match(html, /class="desmos3d-block"[^>]*data-note-path="Science\/chapter\.md"/);
  assert.match(html, /--graph-height:300px/);
});
