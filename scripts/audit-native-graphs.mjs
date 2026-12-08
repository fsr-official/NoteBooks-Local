import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sampleDesmosDsl } from "../../NoteBooks-Calculator/src/engine.ts";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "..");
const corpusRoot = path.join(repositoryRoot, "docs");
const wasmPath = path.resolve(repositoryRoot, "../NoteBooks-Calculator/src/engine.wasm");
const sampleCount = 512;
const fencePattern = /^```(desmos3d|desmos)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

async function markdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await markdownFiles(filePath));
    } else if (entry.isFile() && /\.(md|markdown)$/i.test(entry.name)) {
      files.push(filePath);
    }
  }
  return files;
}

function countFiniteGeometry(result) {
  let finite = 0;
  let total = 0;
  const graphRegionIds = new Set();
  for (const sample of result.samples ?? []) {
    finite += sample.values.filter(Number.isFinite).length;
    total += sample.values.length;
  }
  for (const pathResult of result.paths ?? []) {
    finite += pathResult.points.filter(Boolean).length;
    total += pathResult.points.length;
  }
  for (const surface of result.surfaces ?? []) {
    finite += surface.zValues.filter(Number.isFinite).length;
    total += surface.zValues.length;
  }
  for (const region of result.regions ?? []) {
    const hasArea = region.xValues.some((x, index) =>
      index + 1 < region.xValues.length &&
      Number.isFinite(x) &&
      Number.isFinite(region.xValues[index + 1]) &&
      Number.isFinite(region.lowerValues[index]) &&
      Number.isFinite(region.upperValues[index]) &&
      Number.isFinite(region.lowerValues[index + 1]) &&
      Number.isFinite(region.upperValues[index + 1]) &&
      x < region.xValues[index + 1] &&
      (region.lowerValues[index] < region.upperValues[index] ||
        region.lowerValues[index + 1] < region.upperValues[index + 1]),
    );
    finite += region.lowerValues.filter((value) => Number.isFinite(value)).length;
    finite += region.upperValues.filter((value) => Number.isFinite(value)).length;
    total += region.xValues.length * 2;
    if (hasArea) graphRegionIds.add(region.id);
  }

  const graphPrimitives = new Set();
  const nonPlotContent = new Set();
  for (const expression of result.output?.expressions ?? []) {
    if (!expression.visible) continue;
    if (
      expression.point ||
      expression.point3 ||
      expression.vector ||
      expression.vector3 ||
      expression.transformedVector ||
      expression.tableSeries?.some((series) => series.visible && series.points.length > 0)
    ) {
      graphPrimitives.add(expression.id);
    }
    if (expression.text) nonPlotContent.add(expression.id);
  }
  for (const id of graphRegionIds) graphPrimitives.add(id);
  return {
    finite,
    total,
    graphPrimitives: graphPrimitives.size,
    nonPlotContent: nonPlotContent.size,
    hasGeometry: finite > 0 || graphPrimitives.size > 0,
  };
}

function addToGroup(groups, key, row) {
  const group = groups.get(key) ?? { fences: new Map(), severity: row.severity };
  group.fences.set(`${row.file}:${row.fenceLine}`, row);
  groups.set(key, group);
}

function summarize(rows) {
  const diagnosticGroups = new Map();
  const featureGroups = new Map();
  for (const row of rows) {
    for (const diagnostic of row.diagnostics) {
      addToGroup(diagnosticGroups, `${diagnostic.severity}:${diagnostic.code}`, {
        file: row.file,
        fenceLine: row.line,
        line: diagnostic.line || row.line,
        severity: diagnostic.severity,
      });
    }
    for (const feature of row.features) {
      const affected = featureGroups.get(feature) ?? new Set();
      affected.add(`${row.file}:${row.line}`);
      featureGroups.set(feature, affected);
    }
  }

  const groups = [...diagnosticGroups].map(([key, group]) => ({
    diagnostic: key,
    fences: group.fences.size,
    examples: [...group.fences.keys()].slice(0, 3),
  })).sort((left, right) => right.fences - left.fences || left.diagnostic.localeCompare(right.diagnostic));
  const features = [...featureGroups].map(([feature, fences]) => ({
    feature,
    fences: fences.size,
  })).sort((left, right) => right.fences - left.fences || left.feature.localeCompare(right.feature));

  const errors = rows.filter((row) => row.category !== "renderable");
  const phases = new Map();
  for (const row of rows) {
    for (const diagnostic of row.diagnostics) {
      const affected = phases.get(diagnostic.phase) ?? new Set();
      affected.add(`${row.file}:${row.line}`);
      phases.set(diagnostic.phase, affected);
    }
  }
  return {
    corpusRoot: path.relative(repositoryRoot, corpusRoot),
    fences: rows.length,
    sourceFiles: new Set(rows.map((row) => row.file)).size,
    modes: {
      "2d": rows.filter((row) => row.mode === "2d").length,
      "3d": rows.filter((row) => row.mode === "3d").length,
    },
    outcomes: {
      cleanGeometry: rows.filter((row) => row.category === "renderable").length,
      partialGeometryWithErrors: rows.filter((row) => row.category === "partial-geometry-with-errors").length,
      errorsWithoutGeometry: rows.filter((row) => row.category === "errors-without-geometry").length,
      emptyWithoutErrors: rows.filter((row) => row.category === "empty-without-errors").length,
    },
    diagnosticPhases: [...phases].map(([phase, fences]) => ({ phase, fences: fences.size })),
    featureFrequency: features,
    diagnostics: groups,
    failures: errors.map((row) => ({
      file: row.file,
      line: row.line,
      mode: row.mode,
      category: row.category,
      features: row.features,
      sourcePreview: row.sourcePreview,
      geometry: row.geometry,
      diagnostics: row.diagnostics.map(({ severity, code, message, line }) => ({
        severity,
        code,
        message,
        line,
      })),
    })),
  };
}

async function main() {
  const wasmBytes = await readFile(wasmPath);
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const engine = instance.exports;
  const rows = [];

  for (const filePath of await markdownFiles(corpusRoot)) {
    const markdown = await readFile(filePath, "utf8");
    for (const match of markdown.matchAll(fencePattern)) {
      const source = match[2];
      const mode = match[1] === "desmos3d" ? "3d" : "2d";
      const line = markdown.slice(0, match.index).split("\n").length;
      const relativeFile = path.relative(corpusRoot, filePath).split(path.sep).join("/");
      const features = [];
      if (/\\\{[^}]*?(?:\\(?:le|ge|lt|gt)|[<>]=?)/.test(source)) {
        features.push("domain-restrictions");
      }
      if (/^%vector\b/m.test(source)) features.push("3d-vectors");
      if (/^%point3\b/m.test(source)) features.push("3d-points");
      if (/^%view[^\n]*\bz\s*=/m.test(source)) features.push("3d-z-view-bounds");
      if (/\\sum\b|\\binom\b|\\operatorname\{sequence\}/.test(source)) {
        features.push("sequence-or-summation");
      }
      if (/\\left\\\{[^}]*:/.test(source)) features.push("piecewise-expressions");
      if (/(?:y\s*(?:[<>]=?|\\(?:leq?|geq?|lt|gt))|(?:[<>]=?|\\(?:leq?|geq?|lt|gt))\s*y)/.test(source)) {
        features.push("inequalities");
      }
      try {
        const result = sampleDesmosDsl(
          engine,
          source,
          -10,
          10,
          -10,
          10,
          sampleCount,
          {},
          true,
          { is3d: mode === "3d" },
        );
        const geometry = result.ok
          ? countFiniteGeometry(result)
          : { finite: 0, total: 0, graphPrimitives: 0, nonPlotContent: 0, hasGeometry: false };
        if (result.output?.expressions.some((expression) => expression.curveKind === "implicit")) {
          features.push("implicit-equations");
        }
        const hasErrors = result.diagnostics.some((diagnostic) => diagnostic.severity === "error");
        const category = geometry.hasGeometry
          ? hasErrors ? "partial-geometry-with-errors" : "renderable"
          : hasErrors || !result.ok ? "errors-without-geometry" : "empty-without-errors";
        rows.push({
          file: relativeFile,
          line,
          mode,
          sourcePreview: source.replace(/\s+/g, " ").trim().slice(0, 240),
          features,
          category,
          geometry,
          diagnostics: result.diagnostics,
        });
      } catch (error) {
        rows.push({
          file: relativeFile,
          line,
          mode,
          sourcePreview: source.replace(/\s+/g, " ").trim().slice(0, 240),
          category: "errors-without-geometry",
          geometry: { finite: 0, total: 0, graphPrimitives: 0, nonPlotContent: 0, hasGeometry: false },
          diagnostics: [{
            severity: "error",
            code: "E_AUDIT_RUNTIME",
            message: error instanceof Error ? error.message : String(error),
            line,
          }],
        });
      }
    }
  }

  const report = summarize(rows);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`Audited ${report.fences} graph fences across ${report.sourceFiles} files in ${report.corpusRoot}.`);
  console.log(`Modes: ${report.modes["2d"]} 2D, ${report.modes["3d"]} 3D.`);
  console.log(
    `Outcome: ${report.outcomes.cleanGeometry} clean; ` +
    `${report.outcomes.partialGeometryWithErrors} partial with errors; ` +
    `${report.outcomes.errorsWithoutGeometry} errors without geometry; ` +
    `${report.outcomes.emptyWithoutErrors} empty without errors.`,
  );
  console.log(`Diagnostic phases: ${report.diagnosticPhases.map(({ phase, fences }) => `${phase}=${fences}`).join(", ") || "none"}.`);
  console.log("Most frequent diagnostics (number of affected fences):");
  for (const group of report.diagnostics.slice(0, 12)) {
    console.log(`  ${group.diagnostic}: ${group.fences} [${group.examples.join(", ")}]`);
  }
  console.log("Non-renderable fences:");
  for (const row of report.failures) {
    const codes = [...new Set(row.diagnostics.map((diagnostic) => diagnostic.code))].join(", ");
    console.log(`  ${row.file}:${row.line} (${row.mode}; ${row.category}; ${codes})`);
  }
}

await main();
