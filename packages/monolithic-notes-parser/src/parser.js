// Shared monolithic-notes parser (v1.0.0).
// Transpiled from NoteBooks-Framework's monolithic-notes/parser.ts.
//
// This package is the single owner of the monolithic-notes parsing logic
// (FLAG_DIRECTIVES, V2_DEFAULT_FLAGS, LEGACY_FLAGS, forbiddenFenceOpening and
// parseMonolithicNote). It implements the note-format spec owned by
// NoteBooks-Developers (spec/note-format.md) and must not duplicate that spec.
// Consumers: NoteBooks-Local and NoteBooks-Client; NoteBooks-Electron receives
// the parser through the Client build.
const HEADER_START = "<H! -- FLAGS";
const HEADER_END = "--H>";
const SUMMARY_START = "<S! -- SUMMARY";
const SUMMARY_END = "--S>";
const GLOSSARY_START = "<G! -- GLOSSARY";
const GLOSSARY_END = "--G>";
const FLAG_DIRECTIVES = {
  EnableMathJaxRendering: "mathjax",
  DisableMathJaxRendering: "mathjax",
  EnableMermaidRendering: "mermaid",
  DisableMermaidRendering: "mermaid",
  EnableSummaryParsing: "summary",
  DisableSummaryParsing: "summary",
  EnableGlossaryParsing: "glossary",
  DisableGlossaryParsing: "glossary",
  EnableTikzJaxRendering: "tikz",
  DisableTikzJaxRendering: "tikz",
  EnableDesmosRendering: "desmos",
  DisableDesmosRendering: "desmos"
};
const V2_DEFAULT_FLAGS = {
  mathjax: true,
  mermaid: true,
  summary: false,
  glossary: false,
  tikz: false,
  desmos: false
};
const LEGACY_FLAGS = {
  mathjax: false,
  mermaid: false,
  summary: false,
  glossary: false,
  tikz: false,
  desmos: false
};
function splitSourceLines(markdown) {
  const rawLines = markdown.match(/[^\n]*(?:\n|$)/g) ?? [];
  return rawLines.filter((raw) => raw.length > 0).map((raw, index) => ({ raw, line: index + 1 }));
}
function lineText(line) {
  return line.raw.replace(/\r?\n$/, "").replace(/\r$/, "");
}
function legacyResult(markdown) {
  return {
    mode: "legacy",
    flags: { ...LEGACY_FLAGS },
    cleanMarkdown: markdown,
    summaries: [],
    glossary: [],
    warnings: []
  };
}
function addWarning(warnings, line, code, message) {
  warnings.push({ line: Math.max(1, line), code, message });
}
function findHeaderEnd(lines) {
  if (!lines.length || lineText(lines[0]) !== HEADER_START) return null;
  for (let index = 1; index < lines.length; index += 1) {
    const markerIndex = lineText(lines[index]).indexOf(HEADER_END);
    if (markerIndex >= 0) return { index, markerIndex };
  }
  return null;
}
function parseFlags(headerLines, warnings) {
  const flags = { ...V2_DEFAULT_FLAGS };
  const flagLines = {
    mathjax: headerLines[0]?.line ?? 1,
    mermaid: headerLines[0]?.line ?? 1,
    summary: headerLines[0]?.line ?? 1,
    glossary: headerLines[0]?.line ?? 1,
    tikz: headerLines[0]?.line ?? 1,
    desmos: headerLines[0]?.line ?? 1
  };
  const seenValues = /* @__PURE__ */ new Map();
  const conflicted = /* @__PURE__ */ new Set();
  for (const line of headerLines.slice(1)) {
    const value = lineText(line).trim();
    if (!value.startsWith("@")) continue;
    const directive = value.slice(1);
    const feature = FLAG_DIRECTIVES[directive];
    if (!feature) {
      addWarning(warnings, line.line, "FLAG_UNKNOWN", `Unknown header flag "${value}".`);
      continue;
    }
    const enabled = directive.startsWith("Enable");
    const previousValue = seenValues.get(feature);
    if (previousValue !== void 0 && previousValue !== enabled && !conflicted.has(feature)) {
      addWarning(
        warnings,
        line.line,
        "FLAG_CONFLICT",
        `Conflicting ${feature} flags were specified; the last flag wins.`
      );
      conflicted.add(feature);
    }
    seenValues.set(feature, enabled);
    flags[feature] = enabled;
    flagLines[feature] = line.line;
  }
  return { flags, flagLines };
}
function slugifyHeading(value) {
  return value.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
}
export function headingPresentation(value) {
  const match = value.match(/^(#{2,3})[ \t]+(.+?)\s*#*\s*$/);
  if (!match) return null;
  let title = match[2].trim();
  let rating = null;
  const explicitRating = title.match(/[ \t]+\{rating=(\d+)\}[ \t]*$/iu);
  if (explicitRating) {
    rating = Math.min(3, Math.max(1, Number(explicitRating[1])));
    title = title.slice(0, explicitRating.index).trimEnd();
  } else {
    const trailingStars = title.match(/[ \t]+(\*{1,3}|(?:(?:⭐|★)\uFE0F?)+)[ \t]*$/u);
    if (trailingStars) {
      const count = [...trailingStars[1].replace(/\uFE0F/gu, "")].length;
      rating = Math.min(3, count);
      title = title.slice(0, trailingStars.index).trimEnd();
    }
  }
  const decorativeStars = title.match(/[⭐★]\uFE0F?/gu);
  if (decorativeStars) {
    rating = Math.max(rating ?? 0, Math.min(3, decorativeStars.length));
    title = title.replace(/[⭐★]\uFE0F?/gu, "").trim();
  }
  return {
    level: match[1].length,
    title,
    rating,
    id: slugifyHeading(title)
  };
}
function headingDetails(value) {
  const heading = headingPresentation(value);
  return heading ? { level: heading.level, id: heading.id } : null;
}
function nearestHeading(lines) {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const text = lineText(lines[index]);
    if (!text.trim()) continue;
    return headingDetails(text) ? lines[index] : null;
  }
  return null;
}
function findBlockEnd(lines, start, terminator) {
  for (let index = start + 1; index < lines.length; index += 1) {
    const markerIndex = lineText(lines[index]).indexOf(terminator);
    if (markerIndex >= 0) return { index, markerIndex };
  }
  return null;
}
function lineEnding(raw) {
  return raw.match(/(?:\r\n|\n|\r)$/)?.[0] ?? "";
}
function forbiddenFenceOpening(value) {
  return value.match(/^\s{0,3}(`{3,}|~{3,})\s*(mermaid|tikz|desmos(?:3d)?|graph-2d|graph-3d|scientific|dsl|data|smiles)\b.*$/i);
}
function isFenceClosing(value, marker) {
  const character = marker[0] === "`" ? "`" : "~";
  const escapedCharacter = character === "`" ? "`" : "~";
  const closingFence = new RegExp(`^\\s{0,3}${escapedCharacter}{${marker.length},}\\s*$`);
  return closingFence.test(value);
}
function stripForbiddenDiagramFences(lines, blockType, warnings) {
  const retained = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const opening = forbiddenFenceOpening(lineText(line));
    if (!opening) {
      retained.push(line);
      continue;
    }
    const marker = opening[1];
    const language = opening[2].toLowerCase();
    addWarning(
      warnings,
      line.line,
      "DIAGRAM_FORBIDDEN_IN_BLOCK",
      `${language} diagram fences are not allowed in ${blockType} blocks and were removed.`
    );
    let closingIndex = index + 1;
    while (closingIndex < lines.length && !isFenceClosing(lineText(lines[closingIndex]), marker)) {
      closingIndex += 1;
    }
    if (closingIndex === lines.length) {
      addWarning(
        warnings,
        line.line,
        "DIAGRAM_FENCE_UNTERMINATED",
        `The ${language} diagram fence in the ${blockType} block is unterminated.`
      );
      return retained;
    }
    index = closingIndex;
  }
  return retained;
}
function parseGlossaryEntries(lines, warnings) {
  const entries = [];
  const claimedNames = /* @__PURE__ */ new Set();
  for (const line of lines) {
    const value = lineText(line);
    if (!value.trim()) continue;
    const arrowIndex = value.indexOf("==>");
    if (arrowIndex < 0) {
      if (/^\s/.test(value) && entries.length > 0) {
        entries[entries.length - 1].definition += `
${value.trim()}`;
      } else {
        addWarning(
          warnings,
          line.line,
          "GLOSSARY_MALFORMED_ENTRY",
          "Glossary lines must use term | alias ==> definition; only indented lines may continue a definition."
        );
      }
      continue;
    }
    const names = value.slice(0, arrowIndex).split("|").map((name) => name.trim());
    const term = names.shift() ?? "";
    const aliases = names.filter(Boolean);
    const definition = value.slice(arrowIndex + 3).trim();
    if (!term || !definition || names.some((name) => !name.trim())) {
      addWarning(
        warnings,
        line.line,
        "GLOSSARY_MALFORMED_ENTRY",
        "Glossary entries need a term and a non-empty definition."
      );
      continue;
    }
    const normalizedNames = [term, ...aliases].map((name) => name.toLowerCase());
    const duplicateNames = normalizedNames.filter(
      (name, index) => normalizedNames.indexOf(name) !== index || claimedNames.has(name)
    );
    if (duplicateNames.length > 0) {
      addWarning(
        warnings,
        line.line,
        "GLOSSARY_DUPLICATE",
        `Glossary term or alias "${duplicateNames[0]}" was already defined; the first entry wins.`
      );
      continue;
    }
    for (const name of normalizedNames) claimedNames.add(name);
    entries.push({ term, aliases, definition });
  }
  return entries;
}
function firstLineContaining(lines, character) {
  return lines.find((line) => lineText(line).includes(character))?.line ?? null;
}
function diagramFeatures(lines) {
  const found = /* @__PURE__ */ new Set();
  for (const line of lines) {
    const opening = forbiddenFenceOpening(lineText(line));
    if (!opening) continue;
    const language = opening[2].toLowerCase();
    if (language === "mermaid") found.add("mermaid");
    if (language === "tikz") found.add("tikz");
    if (language === "desmos" || language === "desmos3d") found.add("desmos");
    if (language === "graph-2d" || language === "graph-3d" || language === "scientific" || language === "dsl" || language === "data") found.add("calculator-block");
    if (language === "smiles") found.add("chemistry");
  }
  return found;
}
function firstFeatureLine(lines, feature) {
  if (feature === "mathjax") {
    return lines.find((line) => lineText(line).includes("$")
      || /(?<![\p{L}\p{N}_$\\])[A-Za-z][A-Za-z0-9]*[_^](?:[A-Za-z0-9]+|\{[^{}\n]+\})(?![\p{L}\p{N}_])/u.test(lineText(line)))?.line ?? null;
  }
  if (feature === "summary") {
    return lines.find((line) => lineText(line).trim() === SUMMARY_START)?.line ?? null;
  }
  if (feature === "glossary") {
    return lines.find((line) => lineText(line).trim() === GLOSSARY_START)?.line ?? null;
  }
  for (const line of lines) {
    const opening = forbiddenFenceOpening(lineText(line));
    if (!opening) continue;
    const language = opening[2].toLowerCase();
    if (feature === "mermaid" && language === "mermaid") return line.line;
    if (feature === "tikz" && language === "tikz") return line.line;
    if (feature === "desmos" && (language === "desmos" || language === "desmos3d")) return line.line;
    if (feature === "calculator-block" && (language === "graph-2d" || language === "graph-3d" || language === "scientific" || language === "dsl" || language === "data")) return line.line;
    if (feature === "chemistry" && language === "smiles") return line.line;
  }
  return null;
}
function parseV2(lines, headerEnd) {
  const warnings = [];
  const headerLines = lines.slice(0, headerEnd.index);
  const { flags, flagLines } = parseFlags(headerLines, warnings);
  const terminatorLine = lines[headerEnd.index];
  const headerSuffix = lineText(terminatorLine).slice(headerEnd.markerIndex + HEADER_END.length);
  const bodyLines = [
    ...headerSuffix ? [{ raw: `${headerSuffix}${lineEnding(terminatorLine.raw)}`, line: terminatorLine.line }] : [],
    ...lines.slice(headerEnd.index + 1)
  ];
  const cleanLines = [];
  const featureLines = [];
  const summaries = [];
  const summaryHeadings = /* @__PURE__ */ new Set();
  let glossary = [];
  let summaryBlockCount = 0;
  let glossaryBlockCount = 0;
  for (let index = 0; index < bodyLines.length; ) {
    const line = bodyLines[index];
    const value = lineText(line);
    const isSummary = value.trim() === SUMMARY_START;
    const isGlossary = value.trim() === GLOSSARY_START;
    const malformedSummaryStart = value.trimStart().startsWith("<S!");
    const malformedGlossaryStart = value.trimStart().startsWith("<G!");
    if (!isSummary && !isGlossary) {
      if (malformedSummaryStart || malformedGlossaryStart) {
        addWarning(
          warnings,
          line.line,
          malformedSummaryStart ? "SUMMARY_MALFORMED_BLOCK" : "GLOSSARY_MALFORMED_BLOCK",
          "Malformed block opener was preserved as Markdown."
        );
      }
      cleanLines.push(line);
      featureLines.push(line);
      index += 1;
      continue;
    }
    const blockType = isSummary ? "summary" : "glossary";
    const terminator = isSummary ? SUMMARY_END : GLOSSARY_END;
    const blockEnd = findBlockEnd(bodyLines, index, terminator);
    if (!blockEnd) {
      addWarning(
        warnings,
        line.line,
        isSummary ? "SUMMARY_UNTERMINATED" : "GLOSSARY_UNTERMINATED",
        `The ${blockType} block has no ${terminator} terminator; its source was preserved.`
      );
      for (const preservedLine of bodyLines.slice(index)) {
        cleanLines.push(preservedLine);
        featureLines.push(preservedLine);
      }
      break;
    }
    const endLine = bodyLines[blockEnd.index];
    const endText = lineText(endLine);
    const prefix = endText.slice(0, blockEnd.markerIndex);
    const suffix = endText.slice(blockEnd.markerIndex + terminator.length);
    const blockContent = bodyLines.slice(index + 1, blockEnd.index);
    if (prefix.trim()) blockContent.push({ raw: prefix, line: endLine.line });
    const safeContent = stripForbiddenDiagramFences(blockContent, blockType, warnings);
    featureLines.push(...safeContent);
    if (isSummary) {
      summaryBlockCount += 1;
      if (!flags.summary) {
        addWarning(
          warnings,
          line.line,
          "FEATURE_DISABLED_CONTENT",
          "A summary block is present while summary parsing is disabled."
        );
      }
      if (flags.summary) {
        const heading = nearestHeading(cleanLines);
        const details = heading ? headingDetails(lineText(heading)) : null;
        const text = safeContent.map(lineText).join("\n").trim();
        if (!heading || !details) {
          addWarning(
            warnings,
            line.line,
            "SUMMARY_NO_HEADING",
            "Summary block is not bound to a preceding ## or ### heading with only blank lines between."
          );
        } else if (summaryHeadings.has(heading.line)) {
          addWarning(
            warnings,
            line.line,
            "SUMMARY_DUPLICATE",
            `A summary is already defined for heading "${details.id}"; the first summary wins.`
          );
        } else {
          summaryHeadings.add(heading.line);
          if (!text) {
            addWarning(warnings, line.line, "SUMMARY_EMPTY", "Summary block contains no text.");
          }
          summaries.push({ headingId: details.id, level: details.level, text });
        }
      }
    } else {
      glossaryBlockCount += 1;
      if (!flags.glossary) {
        addWarning(
          warnings,
          line.line,
          "FEATURE_DISABLED_CONTENT",
          "A glossary block is present while glossary parsing is disabled."
        );
      }
      if (glossaryBlockCount === 1 && flags.glossary) {
        glossary = parseGlossaryEntries(safeContent, warnings);
      } else if (glossaryBlockCount > 1) {
        addWarning(
          warnings,
          line.line,
          "GLOSSARY_DUPLICATE_BLOCK",
          "Only one glossary block is allowed; the first block wins."
        );
      }
    }
    if (suffix) {
      const suffixLine = { raw: `${suffix}${lineEnding(endLine.raw)}`, line: endLine.line };
      cleanLines.push(suffixLine);
      featureLines.push(suffixLine);
    }
    index = blockEnd.index + 1;
  }
  const featuresWithContent = diagramFeatures(featureLines);
  if (firstLineContaining(featureLines, "$") !== null) featuresWithContent.add("mathjax");
  if (summaryBlockCount > 0) featuresWithContent.add("summary");
  if (glossaryBlockCount > 0) featuresWithContent.add("glossary");
  const featureNames = ["mathjax", "mermaid", "summary", "glossary", "tikz", "desmos"];
  for (const feature of featureNames) {
    if (flags[feature] && !featuresWithContent.has(feature)) {
      addWarning(
        warnings,
        flagLines[feature],
        "FEATURE_ENABLED_NO_CONTENT",
        `${feature} is enabled, but the file contains no matching content.`
      );
    } else if (!flags[feature] && featuresWithContent.has(feature) && feature !== "summary" && feature !== "glossary") {
      addWarning(
        warnings,
        firstFeatureLine(featureLines, feature) ?? flagLines[feature],
        "FEATURE_DISABLED_CONTENT",
        `${feature} content is present while ${feature} is disabled.`
      );
    }
  }
  if (!flags.mathjax) {
    const dollarLine = firstLineContaining(featureLines, "$");
    if (dollarLine !== null) {
      addWarning(
        warnings,
        dollarLine,
        "MATHJAX_DISABLED_DEPENDENCY",
        "Dollar-delimited math is present while MathJax rendering is disabled."
      );
    }
  }
  warnings.sort((left, right) => left.line - right.line);
  return {
    mode: "v2",
    flags,
    cleanMarkdown: cleanLines.map((line) => line.raw).join(""),
    summaries,
    glossary,
    warnings
  };
}
export function parseMonolithicNote(markdown) {
  const lines = splitSourceLines(markdown);
  const headerEnd = findHeaderEnd(lines);
  if (!headerEnd) return legacyResult(markdown);
  return parseV2(lines, headerEnd);
}
