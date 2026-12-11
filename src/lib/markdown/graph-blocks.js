/**
 * Support for calculator graph blocks rendered inside NoteBooks notes.
 *
 * The block keeps the note's original DSL source as the source of truth and
 * stores the live Graph Spec separately, so a reader can adjust a graph and
 * carry the change into the standalone calculator without rewriting the note.
 */

const STORAGE_PREFIX = "notebooks-local:graph-spec:v1:";

export const GRAPH_THEMES = ["paper", "night", "monochrome"];

/** Returns the storage backend when the browser allows local storage. */
export function safeStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Stable short hash used to tell two graphs in one note apart. */
export function hashSource(source) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/** Builds the key that stores the live state of one graph block. */
export function graphSpecStorageKey(notePath, mode, source) {
  return `${STORAGE_PREFIX}${notePath || "note"}:${mode}:${hashSource(source)}`;
}

/** Minimal shape check for a Graph Spec before it reaches the calculator. */
export function isGraphSpecLike(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (value.version !== 1) return false;
  if (value.mode !== "expressions" && value.mode !== "dsl") return false;
  if (!Array.isArray(value.expressions)) return false;
  if (!value.figure || typeof value.figure !== "object") return false;
  if (value.mode === "dsl" && !value.dsl) return false;
  return true;
}

/** Reads a stored Graph Spec, ignoring entries that no longer validate. */
export function readStoredGraphSpec(storage, key) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isGraphSpecLike(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Stores a Graph Spec, reporting whether the write succeeded. */
export function writeStoredGraphSpec(storage, key, spec) {
  try {
    if (!storage || !isGraphSpecLike(spec)) return false;
    storage.setItem(key, JSON.stringify(spec));
    return true;
  } catch {
    return false;
  }
}

/** Removes a stored Graph Spec. */
export function removeStoredGraphSpec(storage, key) {
  try {
    storage?.removeItem(key);
  } catch {
    // A blocked storage backend simply keeps no state.
  }
}

/** Reads the figure theme requested by the fence options. */
export function graphThemeFor(block) {
  const theme = block?.dataset?.graphTheme;
  return GRAPH_THEMES.includes(theme) ? theme : "night";
}

function downloadJson(payload, fileName) {
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Adds the actions that let a reader move a graph between NoteBooks and the
 * standalone calculator: save the live Graph Spec, load a Graph Spec that was
 * edited elsewhere, or reset the graph back to the note's source.
 */
export function attachGraphActions(block, controller, options) {
  const { initialSpec, storage, storageKey } = options;
  const actions = document.createElement("div");
  actions.className = "native-graph-actions";
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-label", "Graph actions");

  const status = document.createElement("span");
  status.className = "native-graph-action-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.hidden = true;
  fileInput.setAttribute("aria-label", "Choose a graph specification");

  const save = document.createElement("button");
  save.type = "button";
  save.dataset.graphAction = "save";
  save.textContent = "Save spec";
  save.setAttribute("aria-label", "Save the graph specification");

  const load = document.createElement("button");
  load.type = "button";
  load.dataset.graphAction = "load";
  load.textContent = "Load spec";
  load.setAttribute("aria-label", "Load a graph specification into this graph");

  const reset = document.createElement("button");
  reset.type = "button";
  reset.dataset.graphAction = "reset";
  reset.textContent = "Reset";
  reset.setAttribute("aria-label", "Reset the graph to the note's source");

  save.addEventListener("click", () => {
    try {
      const spec = controller.getGraphSpec();
      downloadJson(`${JSON.stringify(spec, null, 2)}\n`, "graph-spec.json");
      status.textContent = "Graph specification saved.";
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "The graph specification could not be saved.";
    }
  });

  load.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!isGraphSpecLike(parsed)) {
        throw new Error("That file is not a valid graph specification.");
      }
      controller.applyGraphSpec(parsed);
      writeStoredGraphSpec(storage, storageKey, controller.getGraphSpec());
      status.textContent = "Graph specification loaded.";
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "The graph specification could not be loaded.";
    }
  });

  reset.addEventListener("click", () => {
    try {
      removeStoredGraphSpec(storage, storageKey);
      controller.applyGraphSpec(initialSpec);
      status.textContent = "Graph reset to the note's source.";
    } catch (error) {
      status.textContent = error instanceof Error
        ? error.message
        : "The graph could not be reset.";
    }
  });

  actions.append(save, load, reset, fileInput, status);
  block.append(actions);
  return actions;
}
