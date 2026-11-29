import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { enhanceMarkdown } from "./lib/markdown/enhance.js";
import { renderMarkdown } from "./lib/markdown/renderer.js";

function buildTree(paths, folderPaths) {
  const root = { folders: new Map(), files: [] };
  for (const folderPath of folderPaths) {
    let node = root;
    for (const folder of folderPath.split("/")) {
      if (!node.folders.has(folder)) node.folders.set(folder, { folders: new Map(), files: [] });
      node = node.folders.get(folder);
    }
  }
  for (const path of paths) {
    const parts = path.split("/");
    let node = root;
    for (const folder of parts.slice(0, -1)) {
      if (!node.folders.has(folder)) node.folders.set(folder, { folders: new Map(), files: [] });
      node = node.folders.get(folder);
    }
    node.files.push(path);
  }
  return root;
}

function displayName(path) {
  return path.split("/").at(-1).replace(/\.(?:md|markdown)$/i, "");
}

function parentFolder(path) {
  const separator = path.lastIndexOf("/");
  return separator === -1 ? "" : path.slice(0, separator);
}

function encodedPath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function readPathFromLocation() {
  return new URLSearchParams(window.location.search).get("file") ?? "";
}

function FolderTree({ tree, activePath, onSelect, depth = 0 }) {
  return (
    <ul className="folder-list" style={{ "--depth": depth }}>
      {[...tree.folders.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => (
        <li key={name}>
          <details open={depth === 0}>
            <summary>{name}</summary>
            <FolderTree tree={child} activePath={activePath} onSelect={onSelect} depth={depth + 1} />
          </details>
        </li>
      ))}
      {[...tree.files].sort((a, b) => a.localeCompare(b)).map((path) => (
        <li key={path}>
          <a
            href={`/?file=${encodeURIComponent(path)}`}
            aria-current={path === activePath ? "page" : undefined}
            onClick={(event) => {
              event.preventDefault();
              onSelect(path);
            }}
          >
            {displayName(path)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function EmptyShelf({ hasFolders }) {
  return (
    <section className="empty-shelf" aria-labelledby="empty-title">
      <div className="shelf-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h1 id="empty-title">{hasFolders ? "Folders are ready." : "Your notes start here."}</h1>
      <p>{hasFolders ? "Create a Markdown note inside a folder to start reading." : "This shelf is empty. Create a folder or a Markdown note to begin."}</p>
      <p className="empty-instruction">New notes are saved directly inside <code>docs/</code> and appear here immediately.</p>
    </section>
  );
}

export default function App() {
  const [files, setFiles] = useState([]);
  const [folders, setFolders] = useState([]);
  const [indexReady, setIndexReady] = useState(false);
  const [indexError, setIndexError] = useState("");
  const [activePath, setActivePath] = useState(readPathFromLocation);
  const [markdown, setMarkdown] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [createMode, setCreateMode] = useState("");
  const [createParent, setCreateParent] = useState("");
  const [createName, setCreateName] = useState("");
  const [createContent, setCreateContent] = useState("");
  const [createError, setCreateError] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createNotice, setCreateNotice] = useState("");
  const articleRef = useRef(null);
  const createDialogRef = useRef(null);
  const tree = useMemo(() => buildTree(files, folders), [files, folders]);

  const selectDocument = useCallback((path, replace = false) => {
    const url = new URL(window.location.href);
    if (path) url.searchParams.set("file", path);
    else url.searchParams.delete("file");
    url.hash = "";
    window.history[replace ? "replaceState" : "pushState"]({}, "", url);
    setActivePath(path);
    setMenuOpen(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/files.json", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("The Markdown index could not be read.");
        return response.json();
      })
      .then((manifest) => {
        if (cancelled) return;
        const indexedFiles = Array.isArray(manifest.files) ? manifest.files : [];
        const indexedFolders = Array.isArray(manifest.folders) ? manifest.folders : [];
        setFiles(indexedFiles);
        setFolders(indexedFolders);
        if (activePath && !indexedFiles.includes(activePath)) {
          selectDocument(indexedFiles[0] ?? "", true);
        } else if (!activePath && indexedFiles.length) {
          selectDocument(indexedFiles[0], true);
        }
        setIndexReady(true);
      })
      .catch((error) => {
        if (!cancelled) {
          setIndexError(error.message);
          setIndexReady(true);
        }
      });
    return () => { cancelled = true; };
  }, [selectDocument]);

  useEffect(() => {
    const dialog = createDialogRef.current;
    if (!dialog) return;
    if (createMode && !dialog.open) dialog.showModal();
    else if (!createMode && dialog.open) dialog.close();
  }, [createMode]);

  useEffect(() => {
    const onPopState = () => setActivePath(readPathFromLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!activePath) {
      setMarkdown("");
      setDocumentError("");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setDocumentError("");
    fetch(`/content/${encodedPath(activePath)}`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`Could not open “${activePath}”.`);
        return response.text();
      })
      .then((source) => {
        if (!cancelled) {
          setMarkdown(source);
          setLoading(false);
          document.title = `${displayName(activePath)} — NoteBooks Local`;
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setDocumentError(error.message);
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [activePath]);

  const rendered = useMemo(
    () => activePath && markdown ? renderMarkdown(markdown, activePath, files) : "",
    [activePath, markdown, files],
  );

  useEffect(() => {
    if (rendered && articleRef.current) void enhanceMarkdown(articleRef.current);
  }, [rendered]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  function followMarkdownLink(event) {
    const anchor = event.target.closest("a[href^='/?file=']");
    if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(anchor.href);
    const target = url.searchParams.get("file");
    if (!target || !files.includes(target)) return;
    event.preventDefault();
    window.history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setActivePath(target);
    setMenuOpen(false);
    if (url.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView());
    else window.scrollTo({ top: 0 });
  }

  function startCreate(mode) {
    setCreateMode(mode);
    setCreateParent(activePath ? parentFolder(activePath) : "");
    setCreateName("");
    setCreateContent("");
    setCreateError("");
    setCreateNotice("");
    setMenuOpen(false);
  }

  async function submitCreate(event) {
    event.preventDefault();
    if (createBusy) return;
    setCreateBusy(true);
    setCreateError("");
    const isFolder = createMode === "folder";
    try {
      const response = await fetch(`/api/docs/${isFolder ? "folders" : "notes"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isFolder
          ? { parent: createParent, name: createName }
          : { folder: createParent, name: createName, content: createContent }),
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("Folder and note creation requires the Vite development server. Start it with pnpm dev or pnpm dev:lan.");
      }
      if (!response.ok) throw new Error(result.error || "Could not create this item.");
      if (!Array.isArray(result.files) || !Array.isArray(result.folders) || typeof result.createdPath !== "string") {
        throw new Error("The local write service returned an invalid response.");
      }
      setFiles(result.files);
      setFolders(result.folders);
      setCreateMode("");
      setCreateNotice(isFolder ? `Created folder “${result.createdPath}”.` : `Created “${result.createdPath}”.`);
      if (!isFolder) selectDocument(result.createdPath);
    } catch (error) {
      setCreateError(error.message);
    } finally {
      setCreateBusy(false);
    }
  }

  return (
    <div className="reader-shell">
      <header className="mobile-header">
        <button
          type="button"
          className="menu-button"
          aria-expanded={menuOpen}
          aria-controls="folder-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="menu-glyph" aria-hidden="true"><i /><i /><i /></span>
          <span>Contents</span>
        </button>
        <a className="mobile-brand" href="/" onClick={(event) => { event.preventDefault(); selectDocument(""); }}>
          NoteBooks <span>Local</span>
        </a>
      </header>

      {menuOpen && <button className="navigation-scrim" type="button" aria-label="Close contents" onClick={() => setMenuOpen(false)} />}
      <aside id="folder-navigation" className={`folder-sidebar${menuOpen ? " is-open" : ""}`} aria-label="Markdown navigation">
        <a className="brand-lockup" href="/" onClick={(event) => { event.preventDefault(); selectDocument(""); }}>
          <span className="brand-glyph" aria-hidden="true"><i /><i /><i /></span>
          <span className="brand-name">NoteBooks <span>Local</span></span>
        </a>
        <div className="shelf-heading">
          <h2>Study shelf</h2>
          <span>{files.length}</span>
        </div>
        <div className="authoring-actions" aria-label="Create content">
          <button type="button" onClick={() => startCreate("folder")}>New folder</button>
          <button type="button" onClick={() => startCreate("note")}>New note</button>
        </div>
        {indexError ? (
          <p className="navigation-message" role="status">{indexError}</p>
        ) : !files.length && !folders.length && indexReady ? (
          <p className="navigation-message">Markdown files in <code>docs/</code> will appear here.</p>
        ) : (
          <nav className="folder-navigation">
            <FolderTree tree={tree} activePath={activePath} onSelect={selectDocument} />
          </nav>
        )}
        <p className="sidebar-foot">Anyone on this LAN can create folders and notes.</p>
      </aside>

      <main className="reader-main" onClick={followMarkdownLink}>
        <div className="reader-topline">
          <button type="button" className="topline-back" onClick={() => selectDocument("")}>The shelf</button>
          <span className="crumb-separator" aria-hidden="true">/</span>
          <span className="current-location">{activePath ? activePath : "Local Markdown reader"}</span>
        </div>

        {!indexReady ? (
          <section className="reader-message" role="status">Opening the shelf…</section>
        ) : indexError ? (
          <section className="reader-message reader-error" role="alert">The Markdown index is unavailable. Restart the dev server or rebuild the reader.</section>
        ) : !files.length ? (
          <EmptyShelf hasFolders={folders.length > 0} />
        ) : documentError ? (
          <section className="reader-message reader-error" role="alert">{documentError}</section>
        ) : loading ? (
          <section className="reader-message" role="status">Opening note…</section>
        ) : (
          <div className="reading-column">
            <div className="note-file-path">{activePath}</div>
            <article
              ref={articleRef}
              className="markdown-body"
              aria-label={displayName(activePath)}
              dangerouslySetInnerHTML={{ __html: rendered }}
            />
          </div>
        )}
        {createNotice && <p className="create-notice" role="status">{createNotice}</p>}
      </main>
      <dialog
        ref={createDialogRef}
        className="authoring-dialog"
        aria-labelledby="authoring-title"
        onCancel={() => setCreateMode("")}
        onClose={() => {
          setCreateMode("");
          setCreateError("");
        }}
      >
        <form className="authoring-form" onSubmit={submitCreate}>
          <h2 id="authoring-title">{createMode === "folder" ? "Create a folder" : "Create a Markdown note"}</h2>
          <label>
            Save inside
            <select value={createParent} onChange={(event) => setCreateParent(event.target.value)}>
              <option value="">The shelf root</option>
              {folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
            </select>
          </label>
          <label>
            {createMode === "folder" ? "Folder name" : "Note name"}
            <input
              autoFocus
              required
              maxLength={200}
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              placeholder={createMode === "folder" ? "e.g. Mathematics" : "e.g. Complex numbers"}
            />
          </label>
          {createMode === "note" && (
            <label>
              Markdown content
              <textarea
                maxLength={200000}
                rows={9}
                value={createContent}
                onChange={(event) => setCreateContent(event.target.value)}
                placeholder={"# Your note\n\nWrite Markdown here…"}
              />
              <span className="field-hint">Saved with a .md extension. Existing notes are never overwritten.</span>
            </label>
          )}
          {createError && <p className="authoring-error" role="alert">{createError}</p>}
          <div className="authoring-form-actions">
            <button type="button" className="authoring-cancel" onClick={() => setCreateMode("")}>Cancel</button>
            <button type="submit" className="authoring-submit" disabled={createBusy}>
              {createBusy ? "Creating…" : createMode === "folder" ? "Create folder" : "Create note"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
