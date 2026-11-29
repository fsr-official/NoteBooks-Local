let mermaidModule;
let tikzPromise;
let desmosPromise;

function showStatus(container, message) {
  const status = container.querySelector(".diagram-status");
  if (status) status.textContent = message;
}

async function renderMermaid(root) {
  const diagrams = [...root.querySelectorAll(".obsidian-mermaid:not([data-rendered])")];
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

async function renderTikz(root) {
  const wrappers = [...root.querySelectorAll(".tikz-wrapper:not([data-rendered])")];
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

async function renderDesmos(root, selector, apiName) {
  const blocks = [...root.querySelectorAll(`${selector}:not([data-rendered])`)];
  if (!blocks.length) return;
  try {
    const api = await loadDesmos();
    for (const block of blocks) {
      const is3d = apiName === "Calculator3D";
      const calculatorFactory = api?.[apiName];
      if (typeof calculatorFactory !== "function") {
        showStatus(block, is3d
          ? "3D graphs are not enabled for this Desmos API key."
          : "Desmos graphing is unavailable.");
        block.dataset.rendered = "error";
        continue;
      }
      try {
        const lock = block.dataset.lock || "none";
        const calculator = calculatorFactory(block, {
          invertedColors: false,
          settingsMenu: false,
          zoomButtons: block.dataset.zoom !== "false",
          lockViewport: lock === "all",
          expressions: true,
          keypad: lock === "none",
        });
        for (const expression of parseDesmosExpressions(block.querySelector(".desmos-source")?.textContent ?? "")) {
          const slider = expression.latex && /^[a-zA-Z_0-9]+\s*=\s*[0-9]/.test(expression.latex);
          if (lock === "expressions" && !slider) expression.secret = true;
          if (lock === "sliders" && !slider) expression.secret = true;
          if (lock === "sliders" && slider) expression.readonly = true;
          if (lock === "all") expression.secret = true;
          calculator.setExpression(expression);
        }
        block.dataset.rendered = "true";
        block.querySelector(".diagram-status")?.remove();
      } catch {
        block.dataset.rendered = "error";
        showStatus(block, "This Desmos graph could not be initialized.");
      }
    }
  } catch (error) {
    const message = error.message === "Desmos API key is not configured"
      ? "Set DESMOS_API_KEY in .env.local to use Desmos graphs."
      : "Desmos could not be reached. Check the network connection.";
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

export async function enhanceMarkdown(root) {
  if (!root) return;
  prepareCallouts(root);
  await Promise.all([
    renderMermaid(root),
    renderTikz(root),
    renderDesmos(root, ".desmos-block", "GraphingCalculator"),
    renderDesmos(root, ".desmos3d-block", "Calculator3D"),
  ]);
}
