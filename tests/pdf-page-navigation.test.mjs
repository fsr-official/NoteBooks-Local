import assert from "node:assert/strict";
import test from "node:test";
import { alignPdfPage, getLastPdfSpreadStart } from "../src/lib/pdf-page-navigation.js";
import { resolvePdfPageMode } from "../src/lib/pdf-page-mode.js";

test("keeps dual-page navigation aligned to the first page of each spread", () => {
  assert.equal(alignPdfPage(4, 8, "dual"), 3);
  assert.equal(alignPdfPage(8, 8, "dual"), 7);
  assert.equal(getLastPdfSpreadStart(8, "dual"), 7);
});

test("uses a single-page PDF layout on narrow screens", () => {
  assert.equal(resolvePdfPageMode("dual", 760), "single");
  assert.equal(resolvePdfPageMode("dual", 761), "dual");
  assert.equal(resolvePdfPageMode("single", 1200), "single");
});
