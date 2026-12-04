// Transpiled from NoteBooks-Framework's monolithic-notes/overlay.ts.
const SUMMARY_START = "<S! -- SUMMARY";
const SUMMARY_END = "--S>";
const GLOSSARY_START = "<G! -- GLOSSARY";
const GLOSSARY_END = "--G>";
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;
function splitLines(source) {
  const lines = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf("\n", start);
    const end = newline < 0 ? source.length : newline + 1;
    const raw = source.slice(start, end);
    lines.push({
      start,
      end,
      text: raw.replace(/\r?\n$/u, "").replace(/\r$/u, "")
    });
    start = end;
  }
  return lines;
}
function stripContainerPrefixes(value) {
  let result = value;
  for (; ; ) {
    const withoutIndent = result.replace(/^ {0,3}/u, "");
    if (/^>/u.test(withoutIndent)) {
      result = withoutIndent.slice(1).replace(/^ ?/u, "");
      continue;
    }
    const withoutListMarker = withoutIndent.replace(/^(?:[-+*]|\d{1,9}[.)])[ \t]+/u, "");
    if (withoutListMarker !== withoutIndent) {
      result = withoutListMarker;
      continue;
    }
    return withoutIndent;
  }
}
function fenceOpening(line) {
  const content = stripContainerPrefixes(line);
  const opening = content.match(/^(`{3,}|~{3,})(.*)$/u);
  if (!opening || opening[1][0] === "`" && opening[2].includes("`")) return null;
  return { character: opening[1][0], length: opening[1].length };
}
function closesFence(line, fence) {
  const content = stripContainerPrefixes(line);
  const marker = fence.character === "`" ? "`" : "~";
  return new RegExp(`^${marker}{${fence.length},}[ \\t]*$`, "u").test(content);
}
function headingLevel(line) {
  const match = stripContainerPrefixes(line).match(/^(#{1,6})(?:[ \t]+|$)/u);
  return match?.[1].length ?? null;
}
function markRange(mask, start, end) {
  mask.fill(1, Math.max(0, start), Math.min(mask.length, end));
}
function hasUnescapedPipe(line) {
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] !== "|") continue;
    let slashes = 0;
    for (let previous = index - 1; previous >= 0 && line[previous] === "\\"; previous -= 1) {
      slashes += 1;
    }
    if (slashes % 2 === 0) return true;
  }
  return false;
}
function isTableSeparator(line) {
  if (!hasUnescapedPipe(line)) return false;
  const cells = line.trim().replace(/^\||\|$/gu, "").split("|");
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/u.test(cell.trim()));
}
function referenceLabel(value) {
  return value.trim().replace(/\s+/gu, " ").normalize("NFKC").toLowerCase();
}
function markBlockExclusions(source) {
  const lines = splitLines(source);
  const mask = new Uint8Array(source.length);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.text.trim();
    const fence = fenceOpening(line.text);
    if (fence) {
      let closingIndex = index + 1;
      while (closingIndex < lines.length && !closesFence(lines[closingIndex].text, fence)) {
        closingIndex += 1;
      }
      const end = closingIndex < lines.length ? lines[closingIndex].end : source.length;
      markRange(mask, line.start, end);
      if (closingIndex === lines.length) break;
      index = closingIndex;
      continue;
    }
    const blockKind = trimmed === SUMMARY_START ? "summary" : trimmed === GLOSSARY_START ? "glossary" : null;
    if (blockKind) {
      const terminator = blockKind === "summary" ? SUMMARY_END : GLOSSARY_END;
      let depth = 1;
      let closingIndex = index + 1;
      for (; closingIndex < lines.length; closingIndex += 1) {
        const content = lines[closingIndex].text.trim();
        if (content === (blockKind === "summary" ? SUMMARY_START : GLOSSARY_START)) depth += 1;
        if (!content.includes(terminator)) continue;
        depth -= 1;
        if (depth === 0) break;
      }
      const end = closingIndex < lines.length ? lines[closingIndex].end : source.length;
      markRange(mask, line.start, end);
      if (closingIndex === lines.length) break;
      index = closingIndex;
      continue;
    }
    if (/^ {0,3}\[[^\]]+\]:/u.test(line.text)) {
      markRange(mask, line.start, line.end);
      continue;
    }
    const level = headingLevel(line.text);
    if (level !== null) {
      markRange(mask, line.start, line.end);
      continue;
    }
    const nextLine = lines[index + 1];
    if (nextLine && hasUnescapedPipe(stripContainerPrefixes(line.text)) && isTableSeparator(stripContainerPrefixes(nextLine.text))) {
      let lastTableLine = index + 1;
      while (lastTableLine + 1 < lines.length) {
        const row = lines[lastTableLine + 1];
        if (!row.text.trim() || !hasUnescapedPipe(stripContainerPrefixes(row.text))) break;
        lastTableLine += 1;
      }
      markRange(mask, line.start, lines[lastTableLine].end);
      index = lastTableLine;
      continue;
    }
    const setext = nextLine && stripContainerPrefixes(nextLine.text).match(/^(=+|-+)[ \t]*$/u);
    if (nextLine && line.text.trim() && setext) {
      markRange(mask, line.start, nextLine.end);
      index += 1;
    }
  }
  return mask;
}
function isEscaped(source, index) {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && source[cursor] === "\\"; cursor -= 1) slashes += 1;
  return slashes % 2 === 1;
}
function runLength(source, start, character) {
  let end = start;
  while (source[end] === character) end += 1;
  return end - start;
}
function findCodeSpanEnd(source, start, length) {
  for (let index = start + length; index < source.length; ) {
    if (source[index] !== "`") {
      index += 1;
      continue;
    }
    const closingLength = runLength(source, index, "`");
    if (closingLength === length) return index + closingLength;
    index += closingLength;
  }
  return -1;
}
function findMathEnd(source, start, closing) {
  for (let index = start; index < source.length; ) {
    const found = source.indexOf(closing, index);
    if (found < 0) return -1;
    if (!isEscaped(source, found)) return found + closing.length;
    index = found + closing.length;
  }
  return -1;
}
function findEnvironmentEnd(source, start, name) {
  const marker = new RegExp(String.raw`\\(begin|end)\{${escapeRegExp(name)}\}`, "gu");
  marker.lastIndex = start;
  let depth = 1;
  for (let match = marker.exec(source); match; match = marker.exec(source)) {
    if (isEscaped(source, match.index)) continue;
    if (match[1] === "begin") depth += 1;
    else depth -= 1;
    if (depth === 0) return marker.lastIndex;
  }
  return -1;
}
function findBracketEnd(source, start) {
  let depth = 1;
  for (let index = start + 1; index < source.length; ) {
    if (source[index] === "\\" && index + 1 < source.length) {
      index += 2;
      continue;
    }
    if (source[index] === "`" && !isEscaped(source, index)) {
      const length = runLength(source, index, "`");
      const end = findCodeSpanEnd(source, index, length);
      if (end > 0) {
        index = end;
        continue;
      }
    }
    if (source[index] === "[") depth += 1;
    if (source[index] === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}
function findParenthesisEnd(source, start) {
  let depth = 1;
  let quote = null;
  for (let index = start + 1; index < source.length; index += 1) {
    if (isEscaped(source, index)) continue;
    const character = source[index];
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "(") depth += 1;
    if (character === ")") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}
function hasMaskedCharacter(mask, start, end) {
  for (let index = start; index < end; index += 1) {
    if (mask[index]) return true;
  }
  return false;
}
function markInlineExclusions(source, mask) {
  const referenceLabels = /* @__PURE__ */ new Set();
  for (const line of splitLines(source)) {
    const definition = line.text.match(/^ {0,3}\[([^\]]+)\]:/u);
    if (definition) referenceLabels.add(referenceLabel(definition[1]));
  }
  for (let index = 0; index < source.length; ) {
    if (mask[index]) {
      index += 1;
      continue;
    }
    if (source[index] === "`") {
      const length = runLength(source, index, "`");
      const end = findCodeSpanEnd(source, index, length);
      if (end > 0) {
        markRange(mask, index, end);
        index = end;
        continue;
      }
      index += length;
      continue;
    }
    if (!isEscaped(source, index)) {
      let mathEnd = -1;
      if (source.startsWith("$$", index)) {
        mathEnd = findMathEnd(source, index + 2, "$$");
      } else if (source[index] === "$" && source[index + 1] !== "$" && !/\s/u.test(source[index + 1] ?? "")) {
        const end = findMathEnd(source, index + 1, "$");
        const closingStart = end - 1;
        if (end > 0 && source[closingStart - 1] !== "$" && source[end] !== "$" && !/\s/u.test(source[end] ?? "")) mathEnd = end;
      } else if (source.startsWith("\\(", index)) {
        mathEnd = findMathEnd(source, index + 2, "\\)");
      } else if (source.startsWith("\\[", index)) {
        mathEnd = findMathEnd(source, index + 2, "\\]");
      } else if (source.startsWith("\\begin{", index)) {
        const opening = source.slice(index).match(/^\\begin\{([A-Za-z*]+)\}/u);
        if (opening) {
          const end = findEnvironmentEnd(source, index + opening[0].length, opening[1]);
          if (end > 0) mathEnd = end;
        }
      }
      if (mathEnd > index) {
        markRange(mask, index, mathEnd);
        index = mathEnd;
        continue;
      }
    }
    const imageOffset = source[index] === "!" && source[index + 1] === "[" ? 1 : 0;
    if (source[index + imageOffset] === "[" && !isEscaped(source, index + imageOffset)) {
      const open = index + imageOffset;
      const close = findBracketEnd(source, open);
      if (close > 0) {
        let linkEnd = -1;
        if (source[close + 1] === "(") {
          linkEnd = findParenthesisEnd(source, close + 1);
        } else if (source[close + 1] === "[") {
          const referenceEnd = findBracketEnd(source, close + 1);
          if (referenceEnd > 0) linkEnd = referenceEnd + 1;
        } else {
          const label = source.slice(open + 1, close);
          if (referenceLabels.has(referenceLabel(label)) || label.trimStart().startsWith("^")) {
            linkEnd = close + 1;
          }
        }
        if (linkEnd > 0) {
          const start = index;
          markRange(mask, start, linkEnd);
          index = linkEnd;
          continue;
        }
      }
    }
    if (source[index] === "<") {
      const autoLink = source.slice(index).match(/^<(?:https?:\/\/|mailto:)[^>\s]+>|^<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>/iu);
      if (autoLink) {
        markRange(mask, index, index + autoLink[0].length);
        index += autoLink[0].length;
        continue;
      }
    }
    index += 1;
  }
  const linkLike = /(?:https?:\/\/|www\.)[^\s<]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu;
  for (let match = linkLike.exec(source); match; match = linkLike.exec(source)) {
    let end = match.index + match[0].length;
    while (end > match.index && /[.,!?;:)\]}]$/u.test(source.slice(match.index, end))) end -= 1;
    if (end > match.index) markRange(mask, match.index, end);
  }
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
function foldedName(value) {
  return value.normalize("NFKC").toLowerCase();
}
function namesForEntry(entry) {
  const variants = /* @__PURE__ */ new Map();
  for (const name of [entry.term, ...entry.aliases]) {
    const trimmed = name.trim();
    if (!trimmed) continue;
    for (const surface of [trimmed, `${trimmed}s`, `${trimmed}es`]) {
      const key = foldedName(surface);
      if (!variants.has(key)) variants.set(key, { name: trimmed, surface });
    }
  }
  return [...variants.values()];
}
function hasWordBoundaries(source, start, end) {
  const first = source[start];
  const last = source[end - 1];
  const before = start > 0 ? source[start - 1] : "";
  const after = end < source.length ? source[end] : "";
  return !(WORD_CHARACTER.test(first) && WORD_CHARACTER.test(before)) && !(WORD_CHARACTER.test(last) && WORD_CHARACTER.test(after));
}
function collectCandidates(source, glossary, mask) {
  const candidates = [];
  glossary.forEach((entry, entryIndex) => {
    for (const { name, surface } of namesForEntry(entry)) {
      const matcher = new RegExp(escapeRegExp(surface), "giu");
      for (let match = matcher.exec(source); match; match = matcher.exec(source)) {
        const start = match.index;
        const end = start + match[0].length;
        if (!hasWordBoundaries(source, start, end) || hasMaskedCharacter(mask, start, end)) continue;
        candidates.push({ start, end, entryIndex, surface, name });
      }
    }
  });
  return candidates.sort(
    (left, right) => left.start - right.start || right.end - left.end || left.entryIndex - right.entryIndex
  );
}
function collectForcedMatches(source, glossary, mask) {
  const byName = /* @__PURE__ */ new Map();
  const namesByEntry = glossary.map((entry, entryIndex) => {
    const names = [entry.term, ...entry.aliases].map((name) => name.trim()).filter(Boolean);
    for (const name of names) {
      const entries = byName.get(foldedName(name)) ?? /* @__PURE__ */ new Set();
      entries.add(entryIndex);
      byName.set(foldedName(name), entries);
    }
    return names;
  });
  const protectedMask = new Uint8Array(mask);
  const matches = [];
  for (let start = source.indexOf("[["); start >= 0; start = source.indexOf("[[", start + 2)) {
    const close = source.indexOf("]]", start + 2);
    if (close < 0) continue;
    const end = close + 2;
    const inner = source.slice(start + 2, close);
    if (inner.includes("[") || inner.includes("]") || /[\r\n]/u.test(inner)) continue;
    markRange(protectedMask, start, end);
    if (hasMaskedCharacter(mask, start, end)) continue;
    const matchedName = inner.trim();
    const entryIndexes = byName.get(foldedName(matchedName));
    if (!entryIndexes || entryIndexes.size !== 1) continue;
    const entryIndex = [...entryIndexes][0];
    const name = namesByEntry[entryIndex].find(
      (candidate) => foldedName(candidate) === foldedName(matchedName)
    );
    if (!name) continue;
    matches.push({
      start,
      end,
      entryIndex,
      matchedName: name,
      displayText: matchedName,
      forced: true
    });
  }
  return { matches, protectedMask };
}
function collectAutomaticMatches(source, glossary, mask, forcedMatches) {
  const candidates = collectCandidates(source, glossary, mask);
  const forced = [...forcedMatches].sort((left, right) => left.start - right.start);
  const matches = [];
  let forcedIndex = 0;
  let cursor = 0;
  for (let index = 0; index < candidates.length; ) {
    const first = candidates[index];
    while (forcedIndex < forced.length && forced[forcedIndex].end <= first.start) forcedIndex += 1;
    if (first.start < cursor) {
      index += 1;
      continue;
    }
    if (forced[forcedIndex] && first.start < forced[forcedIndex].end && first.end > forced[forcedIndex].start) {
      cursor = forced[forcedIndex].end;
      index += 1;
      continue;
    }
    let groupEnd = index + 1;
    while (groupEnd < candidates.length && candidates[groupEnd].start === first.start) groupEnd += 1;
    const longestEnd = candidates[index].end;
    const longest = candidates.slice(index, groupEnd).filter(({ end }) => end === longestEnd);
    const entryIndexes = new Set(longest.map(({ entryIndex: entryIndex2 }) => entryIndex2));
    cursor = longestEnd;
    if (entryIndexes.size !== 1) {
      index = groupEnd;
      continue;
    }
    const selected = longest[0];
    matches.push({
      start: selected.start,
      end: selected.end,
      entryIndex: selected.entryIndex,
      matchedName: selected.name,
      displayText: source.slice(selected.start, selected.end),
      forced: false
    });
    index = groupEnd;
  }
  return matches;
}
function buildSegments(source, glossary, matches) {
  const ordered = matches.sort((left, right) => left.start - right.start || left.end - right.end);
  const segments = [];
  let offset = 0;
  for (const match of ordered) {
    if (match.start < offset) continue;
    if (match.start > offset) {
      segments.push({
        type: "text",
        start: offset,
        end: match.start,
        text: source.slice(offset, match.start)
      });
    }
    const entry = glossary[match.entryIndex];
    segments.push({
      type: "glossary",
      start: match.start,
      end: match.end,
      text: source.slice(match.start, match.end),
      displayText: match.displayText,
      term: entry.term,
      definition: entry.definition,
      matchedName: match.matchedName,
      forced: match.forced
    });
    offset = match.end;
  }
  if (offset < source.length) {
    segments.push({
      type: "text",
      start: offset,
      end: source.length,
      text: source.slice(offset)
    });
  }
  return segments;
}
export function overlayMonolithicNoteGlossary(cleanMarkdown, glossary, enabled = true) {
  if (!enabled || cleanMarkdown.length === 0 || glossary.length === 0) {
    return cleanMarkdown.length === 0 ? [] : [{ type: "text", start: 0, end: cleanMarkdown.length, text: cleanMarkdown }];
  }
  const mask = markBlockExclusions(cleanMarkdown);
  markInlineExclusions(cleanMarkdown, mask);
  const { matches: forcedMatches, protectedMask } = collectForcedMatches(cleanMarkdown, glossary, mask);
  const automaticMatches = collectAutomaticMatches(
    cleanMarkdown,
    glossary,
    protectedMask,
    forcedMatches
  );
  return buildSegments(cleanMarkdown, glossary, [...forcedMatches, ...automaticMatches]);
}
