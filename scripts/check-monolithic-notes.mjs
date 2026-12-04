#!/usr/bin/env node

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseMonolithicNote } from "../src/lib/monolithic-notes/parser.js";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultNotesRoot = path.resolve(
  scriptDirectory,
  "../NCERT-REPOSITORIES/NCERT-Science/AI-NOTES",
);
const notesRoot = path.resolve(process.argv[2] ?? defaultNotesRoot);
const findings = [];

async function findMarkdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return findMarkdownFiles(entryPath);
      return entry.isFile() && entry.name.endsWith(".md") ? [entryPath] : [];
    }),
  );
  return nested.flat().sort();
}

function isFenceClose(line, marker) {
  const character = marker[0] === "`" ? "`" : "~";
  return new RegExp("^\\s{0,3}" + character + `{${marker.length},}\\s*$`).test(line);
}

function codeAwareLines(source) {
  const lines = source.split(/\r?\n/);
  const visible = [];
  let fence = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (fence) {
      if (isFenceClose(line, fence)) fence = null;
      visible.push(null);
      continue;
    }

    const opening = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (opening) {
      fence = opening[1];
      visible.push(null);
      continue;
    }

    visible.push(line.replace(/(`+).*?\1/g, ""));
  }

  return visible;
}

function collectMarkerFindings(relativePath, lines) {
  const stack = [];
  const markerPattern = /<([HSG])!|--([HSG])>/g;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === null) continue;

    for (const match of line.matchAll(markerPattern)) {
      const type = match[1] ?? match[2];
      if (match[1]) {
        if (stack.length > 0) {
          findings.push({
            path: relativePath,
            line: index + 1,
            code: "BLOCK_NESTED",
            message: `Block opener <${type}! appears before --${stack.at(-1).type}> closes.`,
          });
        }
        stack.push({ type, line: index + 1 });
        continue;
      }

      const openIndex = stack.map((block) => block.type).lastIndexOf(type);
      if (openIndex < 0) {
        findings.push({
          path: relativePath,
          line: index + 1,
          code: "BLOCK_STRAY_TERMINATOR",
          message: `Terminator --${type}> has no matching opener.`,
        });
      } else {
        if (openIndex !== stack.length - 1) {
          findings.push({
            path: relativePath,
            line: index + 1,
            code: "BLOCK_TERMINATOR_ORDER",
            message: `Terminator --${type}> closes before the innermost block.`,
          });
        }
        stack.splice(openIndex, 1);
      }
    }
  }

  for (const block of stack) {
    findings.push({
      path: relativePath,
      line: block.line,
      code: "BLOCK_UNCLOSED",
      message: `Block opener <${block.type}! has no matching terminator.`,
    });
  }
}

function collectBraceFindings(relativePath, lines) {
  const openings = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === null) continue;

    for (let column = 0; column < line.length; column += 1) {
      const character = line[column];
      if ((character !== "{" && character !== "}") || line[column - 1] === "\\") continue;
      if (character === "{") {
        openings.push(index + 1);
      } else if (openings.length > 0) {
        openings.pop();
      } else {
        findings.push({
          path: relativePath,
          line: index + 1,
          code: "BRACE_UNMATCHED_CLOSE",
          message: "Closing brace has no preceding unescaped opening brace.",
        });
      }
    }
  }

  for (const line of openings) {
    findings.push({
      path: relativePath,
      line,
      code: "BRACE_UNMATCHED_OPEN",
      message: "Opening brace has no following unescaped closing brace.",
    });
  }
}

async function inspectFile(filePath) {
  const source = await readFile(filePath, "utf8");
  const relativePath = path.relative(notesRoot, filePath);
  const parsed = parseMonolithicNote(source);

  for (const warning of parsed.warnings) {
    findings.push({
      path: relativePath,
      line: warning.line,
      code: warning.code,
      message: warning.message,
    });
  }

  const lines = codeAwareLines(source);
  collectMarkerFindings(relativePath, lines);
  collectBraceFindings(relativePath, lines);
}

const files = await findMarkdownFiles(notesRoot);
if (files.length === 0) {
  console.error(`No Markdown files found under ${notesRoot}`);
  process.exitCode = 2;
} else {
  for (const file of files) await inspectFile(file);

  findings.sort((left, right) =>
    left.path.localeCompare(right.path) || left.line - right.line || left.code.localeCompare(right.code),
  );

  for (const finding of findings) {
    console.log(`${finding.path}:${finding.line}: ${finding.code}: ${finding.message}`);
  }
  console.log(
    `Scanned ${files.length} Markdown files; found ${findings.length} issue(s). ` +
      "Brace and stray-marker reports are heuristic and require review.",
  );
  if (findings.length > 0) process.exitCode = 1;
}
