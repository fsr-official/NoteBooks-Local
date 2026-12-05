import { createElement } from "react";
import { createRoot } from "react-dom/client";

let mermaidModule;
let tikzPromise;
let desmosPromise;
let pdfReaderModule;
let diagramObserver;
let diagramCleanupObserver;
let diagramCleanupObserving = false;
const pendingDiagrams = new Map();
const desmosCalculators = new Map();
const pdfReaders = new Map();

function showStatus(container, message) {
  const status = container.querySelector(".diagram-status");
  if (status) status.textContent = message;
}

async function renderMermaid(root, selected = null) {
  const diagrams = selected ?? [...root.querySelectorAll(".obsidian-mermaid:not([data-rendered])")];
  if (!diagrams.length) return;
  try {
    mermaidModule ??= await import("mermaid");
    const mermaid = mermaidModule.default;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "default" });
    for (const diagram of diagrams) {
      diagram.dataset.rendered = "true";
      try {
        await mermaid.run({ nodes: [diagram] });
      } catch {
        diagram.dataset.rendered = "error";
        diagram.textContent = "This Mermaid diagram could not be rendered.";
      }
    }
  } catch {
    diagrams.forEach((diagram) => {
      diagram.dataset.rendered = "error";
      diagram.textContent = "Mermaid could not be loaded.";
    });
  }
}

function loadTikz() {
  if (tikzPromise) return tikzPromise;
  tikzPromise = new Promise((resolve, reject) => {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = "/vendor/tikzjax/fonts.css";
    document.head.append(stylesheet);
    const script = document.createElement("script");
    script.src = "/vendor/tikzjax/tikzjax.js";
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("TikZ runtime failed to load"));
    document.head.append(script);
  });
  return tikzPromise;
}

function splitTikzPreamble(source) {
  const preamble = [];
  const body = [];
  let inBody = false;
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    if (inBody) {
      body.push(line);
    } else if (/^\\(?:usepackage|usetikzlibrary)\b/.test(trimmed)
      || (/^\\[A-Za-z]/.test(trimmed) && !/^\\begin\b/.test(trimmed))) {
      preamble.push(trimmed);
    } else {
      inBody = true;
      body.push(line);
    }
  }
  let content = body.join("\n").trimEnd();
  if (!content.includes("\\end{document}")) content += "\n\\end{document}";
  return {
    preamble: `${preamble.join("")}\\DeclareFontShape{OT1}{cmtt}{m}{it}{<->ssub*cmr/m/it}{}\\begin{document}`,
    body: content.replace(/\u00b7/g, "\\ensuremath{\\cdot}")
      .replace(/\\usetikzlibrary\{([^}]*)\}/g, (_match, libraries) => {
        const supported = libraries.split(",").map((library) => library.trim()).filter((library) => library && library.toLowerCase() !== "arrows.meta");
        return supported.length ? `\\usetikzlibrary{${supported.join(",")}}` : "";
      })
      .replace(/<={[^}]*}\s*,\s*/g, "")
      .replace(/,\s*<={[^}]*}/g, "")
      .replace(/\bStealth(?:\s*\[[^\]]*\])?/g, "stealth"),
  };
}

async function renderTikz(root, selected = null) {
  const wrappers = selected ?? [...root.querySelectorAll(".tikz-wrapper:not([data-rendered])")];
  if (!wrappers.length) return;
  try {
    await loadTikz();
    for (const wrapper of wrappers) {
      const source = wrapper.querySelector(".tikz-source")?.textContent ?? "";
      const parsed = splitTikzPreamble(source);
      const script = document.createElement("script");
      script.type = "text/tikz";
      script.setAttribute("data-add-to-preamble", parsed.preamble);
      script.textContent = parsed.body;
      wrapper.dataset.rendered = "true";
      const observer = new MutationObserver(() => {
        const brokenImage = wrapper.querySelector('img[src="//invalid.site/img-not-found.png"]');
        if (brokenImage) {
          brokenImage.remove();
          wrapper.dataset.rendered = "error";
          showStatus(wrapper, "TikZ could not render this figure. Check its syntax.");
          observer.disconnect();
        } else if (wrapper.querySelector("svg")) {
          wrapper.querySelector(".diagram-status")?.remove();
          observer.disconnect();
        }
      });
      observer.observe(wrapper, { childList: true, subtree: true });
      wrapper.append(script);
    }
  } catch {
    wrappers.forEach((wrapper) => {
      wrapper.dataset.rendered = "error";
      showStatus(wrapper, "TikZ could not be loaded.");
    });
  }
}

function parseMetadata(source) {
  const metadata = Object.create(null);
  let cursor = 0;
  while (cursor < source.length) {
    while (/[\s,]/.test(source[cursor] ?? "")) cursor += 1;
    if (cursor >= source.length) break;
    const keyStart = cursor;
    while (cursor < source.length && !/[=\s,]/.test(source[cursor])) cursor += 1;
    const key = source.slice(keyStart, cursor);
    while (/\s/.test(source[cursor] ?? "")) cursor += 1;
    if (!key) {
      cursor += 1;
      continue;
    }
    if (source[cursor] !== "=") {
      metadata[key] = true;
      continue;
    }
    cursor += 1;
    while (/\s/.test(source[cursor] ?? "")) cursor += 1;
    const start = cursor;
    const opening = source[cursor];
    if (opening === "[" || opening === "{") {
      const closing = opening === "[" ? "]" : "}";
      let depth = 0;
      let quote = "";
      while (cursor < source.length) {
        const character = source[cursor];
        if (quote) {
          if (character === quote && source[cursor - 1] !== "\\") quote = "";
        } else if (character === '"' || character === "'") {
          quote = character;
        } else if (character === opening) {
          depth += 1;
        } else if (character === closing && --depth === 0) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
    } else {
      while (cursor < source.length && !/[\s,]/.test(source[cursor])) cursor += 1;
    }
    const raw = source.slice(start, cursor);
    if (!raw) {
      metadata[key] = "";
    } else if (raw === "true" || raw === "false") {
      metadata[key] = raw === "true";
    } else if (!Number.isNaN(Number(raw))) {
      metadata[key] = Number(raw);
    } else if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      metadata[key] = raw.slice(1, -1);
    } else {
      try {
        metadata[key] = JSON.parse(raw);
      } catch {
        metadata[key] = raw;
      }
    }
  }
  return metadata;
}

export function parseDesmosExpressions(source) {
  return source.split(/\r?\n/).map((line, index) => {
    const value = line.trim();
    if (!value) return null;
    if (value.startsWith("{")) {
      try {
        const expression = JSON.parse(value);
        if (!expression.id) expression.id = `expression-${index}`;
        return expression;
      } catch {
        return { id: `expression-${index}`, latex: value };
      }
    }
    const match = value.match(/\s*\{([\s\S]*)\}\s*$/);
    const latex = match ? value.slice(0, match.index).trim() : value;
    const metadata = match ? parseMetadata(match[1]) : {};
    const expression = { id: metadata.id || `expression-${index}`, latex };
    for (const key of ["type", "color", "lineStyle", "lineWidth", "hidden", "secret", "readonly", "label", "sliderBounds", "parametricDomain"]) {
      if (metadata[key] !== undefined) expression[key] = metadata[key];
    }
    return expression;
  }).filter(Boolean);
}

function loadDesmos() {
  if (desmosPromise) return desmosPromise;
  const apiKey = import.meta.env.DESMOS_API_KEY;
  if (!apiKey) return Promise.reject(new Error("Desmos API key is not configured"));
  desmosPromise = new Promise((resolve, reject) => {
    if (window.Desmos) {
      resolve(window.Desmos);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://www.desmos.com/api/v1.11/calculator.js?apiKey=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.onload = () => resolve(window.Desmos);
    script.onerror = () => reject(new Error("Desmos API could not be loaded"));
    document.head.append(script);
  });
  return desmosPromise;
}

async function renderDesmos(root, selector, apiName, selected = null) {
  const blocks = selected ?? [...root.querySelectorAll(`${selector}:not([data-rendered])`)];
  if (!blocks.length) return;
  try {
    const api = await loadDesmos();
    for (const block of blocks) {
      const is3d = apiName === "Calculator3D";
      const calculatorFactory = api?.[apiName];
      const source = block.querySelector(".desmos-source")?.textContent ?? "";
      const usesDsl = source.split(/\r?\n/).some((line) => /^\s*(?:[@%]|\/\/)/.test(line));
      let result = null;
      let formatDiagnostic;
      if (usesDsl) {
        const [compiler, diagnostics] = await Promise.all([
          is3d ? import("../desmos-3d.js") : import("../desmos-2d.js"),
          import("../desmos-source.js"),
        ]);
        result = (is3d ? compiler.compileDesmos3D : compiler.compileDesmos2D)(source);
        formatDiagnostic = diagnostics.formatDesmosDiagnostic;
      }
      if (result && !result.ok) {
        showStatus(block, result.diagnostics
          .map((diagnostic) => formatDiagnostic(source, diagnostic))
          .join("\n\n"));
        block.dataset.rendered = "error";
        continue;
      }
      if (typeof calculatorFactory !== "function") {
        showStatus(block, is3d
          ? "3D graphs are not enabled for this Desmos API key."
          : "Desmos graphing is unavailable.");
        block.dataset.rendered = "error";
        continue;
      }
      let calculator;
      try {
        const lock = block.dataset.lock || "none";
        const options = {
          invertedColors: false,
          settingsMenu: false,
          zoomButtons: block.dataset.zoom !== "false",
          lockViewport: lock === "all",
          expressions: true,
          keypad: lock === "none",
          ...(result?.output.options ?? {}),
          zoomButtons: block.dataset.zoom !== "false",
          lockViewport: lock === "all",
          keypad: lock === "none",
        };
        calculator = calculatorFactory(block, options);
        const expressions = result?.output.expressions
          ?? parseDesmosExpressions(source);
        const lockedExpressions = expressions.map((expression) => ({ ...expression }));
        for (const expression of lockedExpressions) {
          const slider = expression.latex && /^[a-zA-Z_0-9]+\s*=\s*[0-9]/.test(expression.latex);
          if (lock === "expressions" && !slider) expression.secret = true;
          if (lock === "sliders" && !slider) expression.secret = true;
          if (lock === "sliders" && slider) expression.readonly = true;
          if (lock === "all") expression.secret = true;
        }

        const setExpressions = calculator.setExpressions;
        const setExpression = calculator.setExpression;
        const updateSettings = calculator.updateSettings;
        const setMathBounds = calculator.setMathBounds;
        const setCamera = calculator.setCamera;
        const capabilities = [
          ...(typeof setExpressions !== "function" && typeof setExpression !== "function"
            ? ["This API build does not expose setExpressions() or setExpression()."]
            : []),
          ...(result?.output.settings && typeof updateSettings !== "function" ? ["This graph requires updateSettings(), which this API build does not expose."] : []),
          ...(result?.output.bounds && typeof setMathBounds !== "function" ? ["This graph requires setMathBounds(), which this API build does not expose."] : []),
          ...(is3d && result?.output.camera && typeof setCamera !== "function" ? ["This graph requires setCamera(), which this API build does not expose."] : []),
        ];
        if (is3d && result?.output.zDragIds.length) {
          const dragModes = api.DragModes;
          if (!dragModes || !["Z", "XZ", "YZ", "XYZ"].every((key) => key in dragModes)) {
            capabilities.push(`3D drag modes are unavailable for: ${result.output.zDragIds.join(", ")}.`);
          }
        }
        if (capabilities.length) {
          calculator.destroy?.();
          showStatus(block, capabilities.join("\n"));
          block.dataset.rendered = "error";
          continue;
        }

        if (result?.output.settings) updateSettings.call(calculator, result.output.settings);
        if (typeof setExpressions === "function") setExpressions.call(calculator, lockedExpressions);
        else lockedExpressions.forEach((expression) => setExpression.call(calculator, expression));
        if (result?.output.bounds) setMathBounds.call(calculator, result.output.bounds);
        if (is3d && result?.output.camera) setCamera.call(calculator, result.output.camera);
        desmosCalculators.set(block, calculator);
        block.dataset.rendered = "true";
        block.querySelector(".diagram-status")?.remove();
      } catch (error) {
        calculator?.destroy?.();
        desmosCalculators.get(block)?.destroy?.();
        desmosCalculators.delete(block);
        block.dataset.rendered = "error";
        showStatus(block, `This Desmos graph could not be initialized.\n${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    const message = error.message === "Desmos API key is not configured"
      ? "Set DESMOS_API_KEY in .env.local to use Desmos graphs."
      : error.message === "Desmos API could not be loaded"
        ? "Desmos could not be reached. Check the network connection."
        : `The Desmos renderer could not be loaded.\n${error instanceof Error ? error.message : String(error)}`;
    blocks.forEach((block) => {
      block.dataset.rendered = "error";
      showStatus(block, message);
    });
  }
}

function prepareCallouts(root) {
  for (const callout of root.querySelectorAll(".callout[data-fold]")) {
    const title = callout.querySelector(".callout-title");
    if (!title || title.querySelector("button")) continue;
    const toggle = document.createElement("button");
    toggle.className = "callout-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-label", "Toggle callout");
    const expanded = callout.dataset.fold !== "-";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.textContent = expanded ? "−" : "+";
    title.append(toggle);
    callout.dataset.collapsed = String(!expanded);
    toggle.addEventListener("click", () => {
      const collapsed = callout.dataset.collapsed !== "true";
      callout.dataset.collapsed = String(collapsed);
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.textContent = collapsed ? "+" : "−";
    });
  }
}

function positionGlossaryTooltip(term) {
  if (window.innerWidth > 760) return;
  const tooltip = term.querySelector(".monolithic-glossary-tooltip");
  if (!tooltip) return;

  const gutter = 12;
  const maxWidth = Math.max(160, window.innerWidth - gutter * 2);
  tooltip.style.maxWidth = `${maxWidth}px`;
  const termRect = term.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();
  const left = Math.max(gutter, Math.min(termRect.left, window.innerWidth - tooltipRect.width - gutter));
  const above = termRect.top - tooltipRect.height - 8;
  const top = above >= gutter
    ? above
    : Math.min(window.innerHeight - tooltipRect.height - gutter, termRect.bottom + 8);
  tooltip.style.setProperty("--tooltip-left", `${left}px`);
  tooltip.style.setProperty("--tooltip-top", `${Math.max(gutter, top)}px`);
}

function prepareGlossaryTooltips(root) {
  for (const term of root.querySelectorAll(".monolithic-glossary-term:not([data-tooltip-positioner])")) {
    term.dataset.tooltipPositioner = "true";
    term.addEventListener("pointerenter", () => positionGlossaryTooltip(term));
    term.addEventListener("focus", () => positionGlossaryTooltip(term));
  }
}

function diagramTask(node, flags) {
  if ((!flags || flags.mermaid) && node.matches(".obsidian-mermaid")) {
    return () => renderMermaid(node, [node]);
  }
  if ((!flags || flags.tikz) && node.matches(".tikz-wrapper")) {
    return () => renderTikz(node, [node]);
  }
  if (!flags || flags.desmos) {
    if (node.matches(".desmos-block")) return () => renderDesmos(node, ".desmos-block", "GraphingCalculator", [node]);
    if (node.matches(".desmos3d-block")) return () => renderDesmos(node, ".desmos3d-block", "Calculator3D", [node]);
  }
  return null;
}

function queueVisibleDiagrams(root, flags) {
  const selectors = [".obsidian-mermaid", ".tikz-wrapper", ".desmos-block", ".desmos3d-block"];
  const nodes = selectors.flatMap((selector) => [...root.querySelectorAll(selector)]);
  if (root.matches?.(selectors.join(","))) nodes.unshift(root);
  const tasks = nodes
    .filter((node) => !node.dataset.rendered)
    .map((node) => [node, diagramTask(node, flags)])
    .filter(([, task]) => task);

  if (!tasks.length) return;

  observeGeneratedContentCleanup();

  if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
    tasks.forEach(([, task]) => { void task(); });
    return;
  }

  diagramObserver ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const task = pendingDiagrams.get(entry.target);
      if (!task) continue;
      if (!entry.target.isConnected) {
        diagramObserver.unobserve(entry.target);
        pendingDiagrams.delete(entry.target);
      } else if (entry.isIntersecting) {
        diagramObserver.unobserve(entry.target);
        pendingDiagrams.delete(entry.target);
        void task();
      }
    }
  }, { rootMargin: "420px 0px" });

  for (const [node, task] of tasks) {
    pendingDiagrams.set(node, task);
    diagramObserver.observe(node);
  }
}

function observeGeneratedContentCleanup() {
  diagramCleanupObserver ??= new MutationObserver(() => {
    for (const node of pendingDiagrams.keys()) {
      if (node.isConnected) continue;
      diagramObserver?.unobserve(node);
      pendingDiagrams.delete(node);
    }
    for (const [container, readerRoot] of pdfReaders) {
      if (container.isConnected) continue;
      readerRoot.unmount();
      pdfReaders.delete(container);
    }
    for (const [block, calculator] of desmosCalculators) {
      if (block.isConnected) continue;
      calculator.destroy?.();
      desmosCalculators.delete(block);
    }
  });
  if (!diagramCleanupObserving) {
    diagramCleanupObserver.observe(document.documentElement, { childList: true, subtree: true });
    diagramCleanupObserving = true;
  }
}

async function renderPdfReaders(root, revision) {
  const selector = ".obsidian-pdf[data-pdf-src]";
  const containers = [...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) containers.unshift(root);
  if (!containers.length) return;
  observeGeneratedContentCleanup();

  try {
    pdfReaderModule ??= await import("../../components/pdf-reader.tsx");
  } catch (error) {
    console.error("Could not load the local PDF reader.", error);
    for (const container of containers) {
      container.setAttribute("role", "alert");
      container.textContent = "The PDF reader could not be loaded.";
    }
    return;
  }

  for (const container of containers) {
    if (!container.isConnected) continue;
    let readerRoot = pdfReaders.get(container);
    if (!readerRoot) {
      readerRoot = createRoot(container);
      pdfReaders.set(container, readerRoot);
    }
    readerRoot.render(createElement(pdfReaderModule.default, {
      key: revision,
      src: container.dataset.pdfSrc,
      fileName: container.dataset.pdfFileName || "Embedded PDF",
      fileKey: container.dataset.pdfFileKey || container.dataset.pdfSrc,
    }));
  }
}

export async function enhanceMarkdown(root, flags = null, revision = 0) {
  if (!root) return;
  prepareCallouts(root);
  prepareGlossaryTooltips(root);
  void renderPdfReaders(root, revision);
  queueVisibleDiagrams(root, flags);
}
