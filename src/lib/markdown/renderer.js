// Adapted for local Markdown paths from NoteBooks-Framework's Markdown renderer.
// Copyright (C) 2024-2026 Federation of Socialist Republics, United Boys Socialist Republic.
// SPDX-License-Identifier: GPL-3.0-only
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import sub from "markdown-it-sub";
import sup from "markdown-it-sup";
import taskLists from "markdown-it-task-lists";
import texmath from "markdown-it-texmath";
import katex from "katex";
import hljs from "highlight.js/lib/common";
import { headingPresentation } from "@notebooks/monolithic-notes-parser";

const calloutTypes = {
  abstract: "note", attention: "warning", bug: "warning", caution: "warning", cite: "note",
  danger: "warning", done: "success", error: "warning", example: "example", failure: "warning",
  fail: "warning", formula: "formula", faq: "note", help: "note", hint: "tip", jee: "tip",
  "key-principle": "principle", key: "principle", "common-mistake": "warning",
  important: "principle", info: "note", missing: "warning", neet: "tip", note: "note",
  question: "note", quote: "note", summary: "note", success: "success", tip: "tip",
  tldr: "note", todo: "note", warning: "warning", check: "success",
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

function slugify(value) {
  return value.toLowerCase().normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "") || "section";
}

function normalizePath(value, currentPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(value.replace(/\\/g, "/"));
  } catch {
    return null;
  }
  const segments = decoded.startsWith("/") ? [] : currentPath.split("/").slice(0, -1);
  for (const part of decoded.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!segments.length) return null;
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return segments.join("/") || null;
}

function resolveMarkdownPath(target, currentPath, documentPaths) {
  const cleanTarget = target.trim().replace(/\\/g, "/");
  if (!cleanTarget) return currentPath;
  const base = normalizePath(cleanTarget, currentPath);
  if (!base) return null;
  const paths = new Map(documentPaths.map((item) => [item.toLowerCase(), item]));
  const candidates = /\.[^/]+$/.test(base) ? [base] : [`${base}.md`, `${base}.markdown`];
  for (const candidate of candidates) {
    const match = paths.get(candidate.toLowerCase());
    if (match) return match;
  }
  if (!cleanTarget.includes("/")) {
    const basename = base.split("/").at(-1).toLowerCase();
    const matches = documentPaths.filter((item) => {
      const name = item.split("/").at(-1).replace(/\.(?:md|markdown)$/i, "");
      return name.toLowerCase() === basename;
    });
    if (matches.length === 1) return matches[0];
  }
  return base;
}

function encodedPath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function localHref(reference, currentPath, documentPaths, image = false) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) return reference;
  const hashIndex = reference.indexOf("#");
  const queryIndex = reference.indexOf("?");
  const pathEnd = [hashIndex, queryIndex].filter((index) => index >= 0).sort((a, b) => a - b)[0] ?? reference.length;
  const rawPath = reference.slice(0, pathEnd);
  const suffix = reference.slice(pathEnd);
  if (!rawPath) return suffix.startsWith("#") ? suffix : `/${suffix}`;
  const resolved = normalizePath(rawPath, currentPath);
  if (!resolved) return "#";

  if (!image && /\.(?:md|markdown)$/i.test(resolved)) {
    const knownPath = documentPaths.find((item) => item.toLowerCase() === resolved.toLowerCase()) ?? resolved;
    return `/?file=${encodeURIComponent(knownPath)}${suffix.includes("#") ? `#${encodeURIComponent(slugify(suffix.slice(suffix.indexOf("#") + 1)))}` : ""}`;
  }
  return `/content/${encodedPath(resolved)}${suffix}`;
}

function wikilinkHref(target, anchor, currentPath, documentPaths) {
  if (!target && anchor) return `#${encodeURIComponent(slugify(anchor))}`;
  const path = resolveMarkdownPath(target, currentPath, documentPaths);
  if (!path) return "#";
  const suffix = anchor ? `#${encodeURIComponent(slugify(anchor))}` : "";
  return `/?file=${encodeURIComponent(path)}${suffix}`;
}

function renderEmbed(rawValue, currentPath, documentPaths, md) {
  const [filePart = "", rawLabel] = rawValue.split("|", 2).map((part) => part.trim());
  const targetPath = filePart.split("#", 1)[0];
  const extension = targetPath.split(".").at(-1)?.toLowerCase();
  const size = rawLabel?.match(/^(\d{1,4})(?:x(\d{1,4}))?$/);
  const dimensions = size ? ` width="${size[1]}"${size[2] ? ` height="${size[2]}"` : ""}` : "";
  const label = rawLabel && !size ? rawLabel : targetPath;
  const safeLabel = escapeHtml(label);
  const src = localHref(filePart, currentPath, documentPaths, true);

  if (/^(?:png|jpe?g|gif|svg|webp|bmp|avif)$/i.test(extension ?? "")) {
    return `<img class="obsidian-embed obsidian-image" loading="lazy" src="${escapeHtml(src)}" alt="${safeLabel}"${dimensions}>`;
  }
  if (/^(?:mp3|wav|ogg|flac|aac|m4a|opus)$/i.test(extension ?? "")) {
    return `<audio class="obsidian-embed obsidian-audio" controls src="${escapeHtml(src)}">${safeLabel}</audio>`;
  }
  if (/^(?:mp4|webm|ogv|mov|mkv)$/i.test(extension ?? "")) {
    return `<video class="obsidian-embed obsidian-video" controls src="${escapeHtml(src)}"${dimensions}>${safeLabel}</video>`;
  }
  if (extension === "pdf") {
    return `<div class="obsidian-embed obsidian-pdf" data-pdf-src="${escapeHtml(src)}" data-pdf-file-name="${safeLabel}" data-pdf-file-key="${escapeHtml(targetPath)}"></div>`;
  }
  const href = wikilinkHref(targetPath, null, currentPath, documentPaths);
  return `<a class="obsidian-embed obsidian-transclusion" href="${escapeHtml(href)}">Embedded file: ${safeLabel}</a>`;
}

function replaceObsidianInline(text, currentPath, documentPaths, md) {
  const pattern = /!\[\[([^\]]+)\]\]|\[\[([^\]]+)\]\]|==((?!\s)[\s\S]*?(?<!\s))==|(?<![\w/])#([A-Za-z][\w/-]*)/g;
  let output = "";
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    output += escapeHtml(text.slice(cursor, index));
    if (match[1]) {
      output += renderEmbed(match[1], currentPath, documentPaths, md);
    } else if (match[2]) {
      const [rawTarget, alias] = match[2].split("|", 2).map((part) => part.trim());
      const hash = rawTarget.indexOf("#");
      const target = hash < 0 ? rawTarget : rawTarget.slice(0, hash);
      const anchor = hash < 0 ? null : rawTarget.slice(hash + 1);
      const label = alias || (anchor ? `${target}#${anchor}` : target);
      output += `<a class="obsidian-wikilink" href="${escapeHtml(wikilinkHref(target, anchor, currentPath, documentPaths))}" data-target="${escapeHtml(target)}">${escapeHtml(label)}</a>`;
    } else if (match[3]) {
      output += `<mark>${md.renderInline(match[3])}</mark>`;
    } else if (!/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(match[4])) {
      output += `<span class="obsidian-tag">#${escapeHtml(match[4])}</span>`;
    } else {
      output += escapeHtml(match[0]);
    }
    cursor = index + match[0].length;
  }
  return output + escapeHtml(text.slice(cursor));
}

function featureEnabled(flags, feature) {
  return flags ? flags[feature] : true;
}

function createParser(currentPath, documentPaths, options) {
  const { flags, glossary = [] } = options;
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: true,
    highlight(code, language) {
      if (!language || !hljs.getLanguage(language)) return "";
      try {
        return `<span class="hljs">${hljs.highlight(code, { language, ignoreIllegals: true }).value}</span>`;
      } catch {
        return "";
      }
    },
  });
  md.use(footnote).use(sub).use(sup).use(taskLists, { enabled: true });
  if (featureEnabled(flags, "mathjax")) {
    md.use(texmath, {
      engine: katex,
      delimiters: ["dollars", "brackets", "beg_end"],
      katexOptions: { throwOnError: false, strict: "ignore", output: "html" },
    });
  }

  md.block.ruler.before("paragraph", "local_standalone_callout", (state, startLine, _endLine, silent) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const line = state.src.slice(start, state.eMarks[startLine]);
    const match = line.match(/^\[!([a-zA-Z][a-zA-Z0-9_-]*)\]([+-])?\s*(.*)$/);
    if (!match || state.level !== 0 || state.blkIndent !== 0 || state.parentType !== "root") return false;
    if (silent) return true;
    const rawType = match[1].toLowerCase().replace(/_/g, "-");
    const type = Object.hasOwn(calloutTypes, rawType) ? calloutTypes[rawType] : rawType;
    const opening = state.push("blockquote_open", "blockquote", 1);
    opening.block = true;
    opening.map = [startLine, startLine + 1];
    opening.attrJoin("class", "callout");
    opening.attrSet("data-type", type);
    opening.meta = { calloutTitle: rawType.replace(/-/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) };
    if (match[2]) opening.attrSet("data-fold", match[2]);
    const paragraph = state.push("paragraph_open", "p", 1);
    paragraph.map = [startLine, startLine + 1];
    const inline = state.push("inline", "", 0);
    inline.content = match[3];
    inline.map = [startLine, startLine + 1];
    inline.children = [];
    state.push("paragraph_close", "p", -1);
    const closing = state.push("blockquote_close", "blockquote", -1);
    closing.block = true;
    closing.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  }, { alt: ["paragraph"] });

  md.core.ruler.push("local_callouts_and_obsidian", (state) => {
    const tokens = state.tokens;
    for (let index = 0; index < tokens.length; index += 1) {
      const opening = tokens[index];
      if (opening.type === "blockquote_open") {
        let nested = 0;
        let inline;
        for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
          if (tokens[cursor].type === "blockquote_open") nested += 1;
          else if (tokens[cursor].type === "blockquote_close") {
            if (nested === 0) break;
            nested -= 1;
          } else if (tokens[cursor].type === "inline" && nested === 0) {
            inline = tokens[cursor];
            break;
          }
        }
        if (opening.meta?.calloutTitle && inline) {
          const title = new state.Token("html_inline", "", 0);
          title.content = `<span class="callout-title">${escapeHtml(opening.meta.calloutTitle)}</span>`;
          const content = inline.children ?? [];
          if (content.length) {
            const bodyOpen = new state.Token("html_inline", "", 0);
            bodyOpen.content = '<span class="callout-inline-body">';
            const bodyClose = new state.Token("html_inline", "", 0);
            bodyClose.content = "</span>";
            inline.children = [title, bodyOpen, ...content, bodyClose];
          } else {
            inline.children = [title];
          }
        } else {
          const match = inline?.content.match(/^\s*\[!([A-Z0-9_-]+)\]([+-])?(?:[ \t]+([^\r\n]*))?/i);
          if (match && inline) {
            const rawType = match[1].toLowerCase().replace(/_/g, "-");
            opening.attrJoin("class", "callout");
            opening.attrSet("data-type", Object.hasOwn(calloutTypes, rawType) ? calloutTypes[rawType] : rawType);
            if (match[2]) opening.attrSet("data-fold", match[2]);
            const titleText = match[3]?.trim() || rawType.replace(/-/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
            const title = new state.Token("html_inline", "", 0);
            title.content = `<span class="callout-title">${md.renderInline(titleText)}</span>`;
            inline.content = inline.content.replace(match[0], "").replace(/^\s+/, "");
            const content = md.parseInline(inline.content, {}).flatMap((token) => token.children ?? []);
            if (content.length) {
              const bodyOpen = new state.Token("html_inline", "", 0);
              bodyOpen.content = '<span class="callout-inline-body">';
              const bodyClose = new state.Token("html_inline", "", 0);
              bodyClose.content = "</span>";
              inline.children = [title, bodyOpen, ...content, bodyClose];
            } else {
              inline.children = [title];
            }
          }
        }
      }

      if (opening.type !== "inline" || !opening.children) continue;
      let listDepth = 0;
      for (let cursor = 0; cursor < index; cursor += 1) {
        if (tokens[cursor].type === "list_item_open") listDepth += 1;
        if (tokens[cursor].type === "list_item_close") listDepth -= 1;
      }
      const item = listDepth > 0
        ? tokens.slice(0, index).reverse().find((token) => token.type === "list_item_open")
        : null;
      const firstText = opening.children.find((child) => child.type === "text");
      const extendedTask = firstText?.content.match(/^\[([/\\\-<>!?ib])\]\s+/i);
      if (item && firstText && extendedTask) {
        const statusByMark = { "/": "in-progress", "-": "cancelled", ">": "deferred", "<": "scheduled", "!": "important", "?": "question", i: "info", b: "bookmark" };
        const status = statusByMark[extendedTask[1].toLowerCase()];
        item.attrJoin("class", "task-list-item");
        firstText.content = firstText.content.slice(extendedTask[0].length);
        opening.content = opening.content.slice(extendedTask[0].length);
        const checkbox = new state.Token("html_inline", "", 0);
        checkbox.content = `<input class="task-list-checkbox task-${status}" type="checkbox" disabled aria-label="${status}">`;
        opening.children.unshift(checkbox);
      }
      const transformed = [];
      for (const child of opening.children) {
        if (child.type !== "text") {
          transformed.push(child);
          continue;
        }
        const html = replaceObsidianInline(child.content.replace(/%%[\s\S]*?%%/g, ""), currentPath, documentPaths, md);
        if (html) {
          const token = new state.Token("html_inline", "", 0);
          token.content = html;
          transformed.push(token);
        }
      }
      opening.children = transformed;
    }
  });

  md.renderer.rules.table_open = (tokens, index, options, env, renderer) =>
    `<div class="markdown-table-scroll"><table${renderer.renderAttrs(tokens[index])}>`;
  md.renderer.rules.table_close = () => "</table></div>";

  const originalLinkOpen = md.renderer.rules.link_open;
  md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
    const href = tokens[index].attrGet("href");
    if (href && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(href)) {
      tokens[index].attrSet("href", localHref(href, currentPath, documentPaths));
    }
    return originalLinkOpen
      ? originalLinkOpen(tokens, index, options, env, renderer)
      : renderer.renderToken(tokens, index, options);
  };
  md.renderer.rules.image = (tokens, index, options, env, renderer) => {
    const src = tokens[index].attrGet("src");
    if (src) tokens[index].attrSet("src", localHref(src, currentPath, documentPaths, true));
    tokens[index].attrJoin("class", "obsidian-image");
    tokens[index].attrSet("loading", "lazy");
    return renderer.renderToken(tokens, index, options);
  };

  md.core.ruler.before("local_callouts_and_obsidian", "local_heading_ids", (state) => {
    const counts = new Map();
    for (let index = 0; index < state.tokens.length; index += 1) {
      const token = state.tokens[index];
      if (token.type !== "heading_open") continue;
      const inline = state.tokens[index + 1];
      const tokenTitle = (inline?.children ?? [])
        .filter((child) => child.type === "text" || child.type === "code_inline")
        .map((child) => child.content).join("");
      const level = Number(token.tag.slice(1));
      const presentation = headingPresentation(`${"#".repeat(level)} ${inline?.content ?? tokenTitle}`);
      const base = presentation?.id ?? slugify(tokenTitle);
      const count = (counts.get(base) ?? 0) + 1;
      counts.set(base, count);
      token.attrSet("id", count === 1 ? base : `${base}-${count}`);
    }
  });

  const originalFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
    const token = tokens[index];
    const [language = "", ...optionsText] = token.info.trim().split(/\s+/);
    const kind = language.toLowerCase();
    if (kind === "mermaid" && featureEnabled(flags, "mermaid")) {
      return `<div class="obsidian-mermaid">${escapeHtml(token.content.trim())}</div>\n`;
    }
    if (kind === "tikz" && featureEnabled(flags, "tikz")) {
      return `<div class="tikz-wrapper"><p class="diagram-status">Preparing TikZ figure…</p><pre class="tikz-source" hidden>${escapeHtml(token.content.trim())}</pre></div>\n`;
    }
    if (kind === "smiles" && featureEnabled(flags, "chemistry")) {
      return `<div class="smiles" data-smiles="${escapeHtml(token.content.trim())}"></div>\n`;
    }
    if ((kind === "desmos" || kind === "desmos3d") && featureEnabled(flags, "desmos")) {
      const settings = Object.fromEntries(optionsText.map((item) => item.split("=", 2)).filter((item) => item.length === 2));
      const height = Math.min(900, Math.max(240, Number.parseInt(settings.height, 10) || (kind === "desmos" ? 420 : 620)));
      const lock = ["none", "expressions", "sliders", "all"].includes(settings.lock) ? settings.lock : "none";
      const zoom = settings.zoom !== "false";
      const theme = ["paper", "night", "monochrome"].includes(settings.theme) ? settings.theme : "night";
      return `<div class="${kind}-block" data-lock="${lock}" data-zoom="${zoom}" data-height="${height}" data-graph-theme="${theme}" data-note-path="${escapeHtml(currentPath || "")}" style="--graph-height:${height}px"><p class="diagram-status">Preparing native graph…</p><pre class="desmos-source" hidden>${escapeHtml(token.content.trim())}</pre></div>\n`;
    }
    if (kind === "graph-2d" || kind === "graph-3d" || kind === "scientific" || kind === "dsl" || kind === "data") {
      return `<div class="${kind}-block" data-block-type="${kind}" data-note-path="${escapeHtml(currentPath || "")}" style="--graph-height:420px"><p class="diagram-status">Native graph block (‘${kind}’). Use the standalone calculator to view.</p><pre class="desmos-source" hidden>${escapeHtml(token.content.trim())}</pre></div>\n`;
    }
    return originalFence
      ? originalFence(tokens, index, options, env, renderer)
      : renderer.renderToken(tokens, index, options);
  };

  return md;
}

function renderGlossary(md, entries) {
  if (!entries.length) return "";
  const definitions = entries.map(({ term, aliases, definition }) => {
    const aliasMarkup = aliases.length
      ? `<span class="monolithic-glossary-aliases">Aliases: ${aliases.map((alias) => md.renderInline(alias)).join(", ")}</span>`
      : "";
    return `<div class="monolithic-glossary-entry"><dt>${md.renderInline(term)}</dt>${aliasMarkup}<dd>${md.renderInline(definition)}</dd></div>`;
  }).join("");
  return `<section class="monolithic-glossary" aria-label="Glossary"><h2>Glossary</h2><dl>${definitions}</dl></section>\n`;
}

export function renderMarkdown(markdown, currentPath = "", documentPaths = [], options = {}) {
  const source = markdown.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  const path = currentPath || documentPaths[0] || "note.md";
  const md = createParser(path, documentPaths, options);
  return `${md.render(source)}${renderGlossary(md, options.flags?.glossary ? options.glossary ?? [] : [])}`;
}
