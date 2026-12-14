import { headingPresentation, parseMonolithicNote } from "@notebooks/monolithic-notes-parser";
import { overlayMonolithicNoteGlossary } from "./overlay.js";
import { renderMarkdown } from "../markdown/renderer.js";

function slugifyHeading(value) {
  return value.toLowerCase().normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "") || "section";
}

function summaryHeadings(markdown, summaries) {
  const wanted = new Set(summaries.map(({ headingId }) => headingId));
  const counts = new Map();
  const titles = new Map();
  const headingStack = [];
  for (const line of markdown.split(/\r?\n/u)) {
    const hierarchy = line.match(/^(#{1,6})[ \t]+(.+?)\s*#*\s*$/u);
    if (hierarchy) {
      const level = hierarchy[1].length;
      headingStack.length = level - 1;
      headingStack[level - 1] = hierarchy[2].trim();
    }
    const heading = headingPresentation(line);
    if (!heading) continue;
    const { title, id: base } = heading;
    const occurrence = (counts.get(base) ?? 0) + 1;
    counts.set(base, occurrence);
    const id = occurrence === 1 ? base : `${base}-${occurrence}`;
    if (wanted.has(id) && !headingStack.some((section) => /\bcnotes\b/iu.test(section ?? ""))) {
      titles.set(id, title);
    }
  }
  return titles;
}

function headingModel(markdown) {
  const sections = [];
  const headings = new Map();
  const excludedHeadingIds = new Set();
  const counts = new Map();
  let currentSection = null;
  let cnotesDepth = null;
  let cnotesAppendix = false;

  for (const line of markdown.split(/\r?\n/u)) {
    const match = line.match(/^(#{1,6})[ \t]+(.+?)\s*#*\s*$/u);
    if (!match) continue;

    const level = match[1].length;
    const presentation = headingPresentation(line);
    const rawTitle = match[2].trim();
    const title = presentation?.title ?? rawTitle.replace(/[ \t]+\{rating=\d+\}[ \t]*$/iu, "").trim();
    const headingId = presentation?.id ?? slugifyHeading(title);
    const occurrence = (counts.get(headingId) ?? 0) + 1;
    counts.set(headingId, occurrence);
    const id = occurrence === 1 ? headingId : `${headingId}-${occurrence}`;
    const isCnotesHeading = /\bcnotes\b/iu.test(title);
    if (/^Additional[ \t]+CNOTES[ \t]+sections\b/iu.test(title)) cnotesAppendix = true;

    if (cnotesDepth !== null && level <= cnotesDepth && !isCnotesHeading) {
      cnotesDepth = null;
    }
    if (level === 1 && !isCnotesHeading) cnotesAppendix = false;
    if (isCnotesHeading) {
      cnotesDepth = level;
      excludedHeadingIds.add(id);
    }

    const isSection = /^SECTION[ \t]+\d+\b/iu.test(title) && cnotesDepth === null;
    if (level === 1 && !isSection) currentSection = null;
    if (isSection) {
      currentSection = {
        id,
        title,
        rating: presentation?.rating ?? null,
        headingLevel: level,
        summaries: [],
        topics: [],
      };
      sections.push(currentSection);
    }

    const excluded = cnotesDepth !== null || cnotesAppendix;
    if (excluded) excludedHeadingIds.add(id);
    const heading = {
      id,
      title,
      level,
      rating: presentation?.rating ?? null,
      excluded,
      sectionId: excluded ? null : currentSection?.id ?? null,
    };
    headings.set(id, heading);
    if (!excluded && currentSection && level === 3 && !isSection) {
      currentSection.topics.push({ ...heading, summaries: [] });
    }
  }

  return { sections, headings, excludedHeadingIds: [...excludedHeadingIds] };
}

function removeCnotesSectionLabels(text) {
  return text.split(/\r?\n/u)
    .filter((line) => !/^\s*(?:[-*]\s*)?\*\*CNOTES section:\*\*/iu.test(line))
    .join("\n")
    .trim();
}

function prepareHeadings(markdown) {
  const ratings = [];
  let fence = null;
  const lines = markdown.split(/\r?\n/u).map((line) => {
    if (fence) {
      if (new RegExp(`^\\s{0,3}${fence[0]}{${fence.length},}\\s*$`, "u").test(line)) fence = null;
      return line;
    }
    const opening = line.match(/^\s{0,3}(`{3,}|~{3,})/u);
    if (opening) {
      fence = opening[1];
      return line;
    }
    const heading = headingPresentation(line);
    if (!heading) return line;
    ratings.push(heading.rating);
    return `${"#".repeat(heading.level)} ${heading.title}`;
  });
  return { markdown: lines.join("\n"), ratings };
}

function expandBareMath(markdown) {
  const protectedPattern = /`+[^`]*`+|\$\$[^$]*\$\$|\$[^$\n]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)]+|<[^>]+>/gu;
  const implicitMathPattern = /(?<![\p{L}\p{N}_$\\])([A-Za-z][A-Za-z0-9]*)([_^])([A-Za-z0-9]+|\{[^{}\n]+\})(?![\p{L}\p{N}_])/gu;
  const lines = markdown.split(/\r?\n/u);
  let fence = null;
  let displayMath = false;
  let bracketDisplayMath = false;

  return lines.map((line) => {
    const fenceOpening = line.match(/^\s{0,3}(`{3,}|~{3,})/u);
    if (fence) {
      if (fenceOpening && fenceOpening[1][0] === fence[0] && fenceOpening[1].length >= fence.length) {
        fence = null;
      }
      return line;
    }
    if (fenceOpening) {
      fence = fenceOpening[1];
      return line;
    }
    if (/^\s{0,3}#{1,6}\s/u.test(line)) return line;
    const mathLine = line.replace(/^\s{0,3}(?:>\s*)+/u, "");
    if (bracketDisplayMath) {
      if (mathLine.includes("\\]")) bracketDisplayMath = false;
      return line;
    }
    if (mathLine.trim().startsWith("\\[")) {
      if (!mathLine.includes("\\]")) bracketDisplayMath = true;
      return line;
    }
    if (mathLine.trim().startsWith("$$")) {
      if (!mathLine.trim().endsWith("$$") || mathLine.trim().length === 2) displayMath = !displayMath;
      return line;
    }
    if (displayMath) return line;

    const protectedParts = [];
    const masked = line.replace(protectedPattern, (part) => {
      const marker = `\u0000${protectedParts.length}\u0000`;
      protectedParts.push(part);
      return marker;
    });
    const expanded = masked.replace(
      implicitMathPattern,
      (_match, base, operator, value) => `$${base}${operator}${value.startsWith("{") ? value : `{${value}}`}$`
    );
    return expanded.replace(/\u0000(\d+)\u0000/gu, (_match, index) => protectedParts[Number(index)]);
  }).join("\n");
}

function appendRatingBadges(html, ratings) {
  let headingIndex = 0;
  return html.replace(/<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gu, (heading, level, attributes, content) => {
    const rating = ratings[headingIndex++];
    if (!rating) return heading;
    return `<h${level}${attributes} data-rating="${rating}">${content}</h${level}>`;
  });
}

function glossaryCallouts(markdown) {
  const block = markdown.match(/^<G! -- GLOSSARY[ \t]*\r?\n([\s\S]*?)^--G>[ \t]*$/mu)?.[1];
  if (!block) return [];

  const entries = [];
  let current = null;
  let field = null;
  const saveField = () => {
    if (current && field?.text.trim()) current.definitions.push(`${field.label}: ${field.text.trim()}`);
    field = null;
  };
  const saveEntry = () => {
    saveField();
    if (current?.term) {
      entries.push({
        term: current.term,
        aliases: [],
        definition: current.definitions.join("\n")
          || (current.etymology ? `Etymology: ${current.etymology}` : ""),
      });
    }
    current = null;
  };

  for (const rawLine of block.split(/\r?\n/u)) {
    const line = rawLine.replace(/^\s{0,3}>\s?/u, "").trim();
    const callout = line.match(/^\[![\w-]+\]\s*(.+)$/u);
    if (callout) {
      saveEntry();
      const title = callout[1];
      const term = title.split(/\s+\(|\s+—\s+|\s+\[Exam Target/iu, 1)[0].trim();
      const etymology = title.match(/\((.+?)\)/u)?.[1]
        ?.replace(/\s*==>\s*/gu, ": ")
        .trim();
      current = { term, etymology, definitions: [] };
      continue;
    }
    if (!current || !line) continue;

    const definition = line.match(/^\*\*(.+?)\s*==>\s*\*\*\s*(.*)$/u);
    if (definition) {
      saveField();
      field = {
        label: definition[1].replace(/\*/gu, "").trim(),
        text: definition[2].trim(),
      };
    } else if (field) {
      field.text += ` ${line}`;
    }
  }
  saveEntry();
  return entries;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/gu, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderMarkdownWithGlossary(markdown, currentPath, documentPaths, flags, glossary, idPrefix) {
  const matches = flags?.glossary
    ? overlayMonolithicNoteGlossary(markdown, glossary)
    : [];
  const markerMatches = new Map();
  let markerIndex = 0;
  const markdownWithGlossaryMarkers = matches.length
    ? matches.map((segment) => {
      if (segment.type === "text") return segment.text;
      const index = markerIndex++;
      let marker = `NBV2GLOSSARYMARKER${idPrefix}${index}END`;
      while (markdown.includes(marker)) marker += "X";
      markerMatches.set(marker, {
        segment,
        definitionId: `glossary-${idPrefix}${index}`,
      });
      return marker;
    }).join("")
    : markdown;
  let html = renderMarkdown(markdownWithGlossaryMarkers, currentPath, documentPaths, { flags });
  for (const [marker, { segment, definitionId }] of markerMatches) {
    const match = segment;
    const accessibleDefinition = escapeHtml(match.definition).replace(/\r\n|\r|\n/gu, " ");
    const definitionHtml = renderMarkdown(match.definition, currentPath, documentPaths, { flags })
      .replace(/^<p>|<\/p>\s*$/gu, "");
    const tooltip = `<span class="monolithic-glossary-term" tabindex="0" role="term" aria-describedby="${definitionId}" title="${accessibleDefinition}"><abbr>${escapeHtml(match.displayText)}</abbr><span id="${definitionId}" class="monolithic-glossary-sr-only">Definition: ${accessibleDefinition}</span><span class="monolithic-glossary-tooltip" role="tooltip" aria-hidden="true">${definitionHtml}</span></span>`;
    html = html.replaceAll(marker, tooltip);
  }
  return html;
}

export function renderMonolithicNote(markdown, currentPath, documentPaths) {
  const parsed = parseMonolithicNote(expandBareMath(markdown));
  const flags = parsed.mode === "v2" ? parsed.flags : null;
  const prepared = prepareHeadings(parsed.cleanMarkdown);
  const normalizedMarkdown = prepared.markdown;
  const calloutEntries = flags?.glossary
    ? glossaryCallouts(markdown).map((entry) => ({ ...entry, definition: expandBareMath(entry.definition) }))
    : [];
  const glossaryEntries = flags?.glossary
    ? calloutEntries.length ? calloutEntries : parsed.glossary
    : [];
  const usableGlossaryEntries = glossaryEntries.filter(({ definition }) => definition.trim());
  const headings = flags?.summary ? summaryHeadings(normalizedMarkdown, parsed.summaries) : new Map();
  const sectionModel = headingModel(parsed.cleanMarkdown);
  const summaries = flags?.summary
    ? parsed.summaries.filter(({ headingId }) => headings.has(headingId))
      .filter(({ headingId }) => !sectionModel.headings.get(headingId)?.excluded)
      .map((summary, summaryIndex) => {
      const text = removeCnotesSectionLabels(summary.text);
      const heading = sectionModel.headings.get(summary.headingId);
      const section = sectionModel.sections.find(({ id }) => id === heading?.sectionId);
      return {
        ...summary,
        text,
        heading: headings.get(summary.headingId) ?? summary.headingId,
        sectionId: section?.id ?? null,
        headingLevel: heading?.level ?? summary.level,
        rating: heading?.rating ?? null,
        html: renderMarkdownWithGlossary(
          text,
          currentPath,
          documentPaths,
          flags,
          usableGlossaryEntries,
          `summary-${summaryIndex}-`,
        ),
      };
    })
    : [];
  for (const summary of summaries) {
    const section = sectionModel.sections.find(({ id }) => id === summary.sectionId);
    if (!section) continue;
    section.summaries.push(summary);
    const topic = section.topics.find(({ id }) => id === summary.headingId);
    topic?.summaries.push(summary);
  }
  let html = renderMarkdownWithGlossary(
    normalizedMarkdown,
    currentPath,
    documentPaths,
    flags,
    usableGlossaryEntries,
    "note-",
  );
  html = appendRatingBadges(html, prepared.ratings);

  return {
    parsed,
    html,
    summaries,
    sections: sectionModel.sections,
    excludedHeadingIds: sectionModel.excludedHeadingIds,
    summaryCoverage: {
      totalSections: sectionModel.sections.length,
      sectionsWithoutSummaries: sectionModel.sections.filter(({ summaries: items }) => items.length === 0)
        .map(({ id, title }) => ({ id, title })),
      totalTopics: sectionModel.sections.reduce((total, section) => total + section.topics.length, 0),
      topicsWithoutSummaries: sectionModel.sections.flatMap((section) =>
        section.topics.filter(({ summaries: items }) => items.length === 0)
          .map(({ id, title }) => ({ id, title, sectionId: section.id })),
      ),
    },
  };
}
