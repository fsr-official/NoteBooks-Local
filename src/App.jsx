import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { enhanceMarkdown } from "./lib/markdown/enhance.js";
import { renderMarkdown } from "./lib/markdown/renderer.js";

function buildTree(paths) {
  const root = { folders: new Map(), files: [] };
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

function EmptyShelf() {
  return (
    <section className="empty-shelf" aria-labelledby="empty-title">
      <div className="shelf-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h1 id="empty-title">Your notes start here.</h1>
      <p>This shelf is empty. Add a Markdown file to the local <code>docs/</code> folder to begin.</p>
      <p className="empty-instruction">Use <code>.md</code> or <code>.markdown</code>, keep folders as you like, then restart the reader.</p>
    </section>
  );
}

export default function App() {
  const [files, setFiles] = useState([]);
  const [indexReady, setIndexReady] = useState(false);
  const [indexError, setIndexError] = useState("");
  const [activePath, setActivePath] = useState(readPathFromLocation);
  const [markdown, setMarkdown] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const articleRef = useRef(null);
  const tree = useMemo(() => buildTree(files), [files]);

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
        setFiles(indexedFiles);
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
        {indexError ? (
          <p className="navigation-message" role="status">{indexError}</p>
        ) : !files.length && indexReady ? (
          <p className="navigation-message">Markdown files in <code>docs/</code> will appear here.</p>
        ) : (
          <nav className="folder-navigation">
            <FolderTree tree={tree} activePath={activePath} onSelect={selectDocument} />
          </nav>
        )}
        <p className="sidebar-foot">A private shelf on this machine</p>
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
          <EmptyShelf />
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
      </main>
    </div>
  );
}
