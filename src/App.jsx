import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { enhanceMarkdown } from "./lib/markdown/enhance.js";
import { renderMonolithicNote } from "./lib/monolithic-notes/render.js";
import {
  findSectionForTarget,
  moveSectionBodiesToPane,
  organizeMonolithicNote,
  restoreMonolithicStructure,
  returnSectionBodies,
} from "./lib/monolithic-notes/structure.js";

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

function collectOutline(article) {
  return [...article.querySelectorAll("h2[id], h3[id]")]
    .filter((heading) => !heading.closest(".monolithic-glossary") && !["section-i", "outline"].includes(heading.id))
    .map((heading) => {
      const label = heading.cloneNode(true);
      label.querySelectorAll(".heading-rating").forEach((rating) => rating.remove());
      label.querySelectorAll("a").forEach((link) => link.replaceWith(...link.childNodes));
      return {
        id: heading.id,
        level: heading.tagName === "H3" ? 3 : 2,
        rating: Number(heading.dataset.rating) || null,
        title: label.textContent.trim(),
        html: label.innerHTML,
      };
    });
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

function summaryPaneMarkup(section) {
  if (!section?.summaries?.length) {
    return '<p class="empty-summary" role="status">No summaries are available for this section.</p>';
  }
  return section.summaries.map((summary, index) => {
    const suffix = `-pane-${index}`;
    const html = summary.html
      .replace(/\bid="([^"]+)"/gu, (_match, id) => `id="${id}${suffix}"`)
      .replace(/\baria-describedby="([^"]+)"/gu, (_match, ids) =>
        `aria-describedby="${ids.split(/\s+/u).map((id) => `${id}${suffix}`).join(" ")}"`);
    const body = summary.text.trim()
      ? `<div>${html}</div>`
      : '<p class="empty-summary" role="status">This summary is empty.</p>';
    return `<section class="summary-pane-item" data-for="${escapeHtml(summary.headingId)}"><a class="summary-pane-heading" href="#${encodeURIComponent(summary.headingId)}">${escapeHtml(summary.heading)}</a>${body}</section>`;
  }).join("");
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
  const [filesPanelOpen, setFilesPanelOpen] = useState(false);
  const [outlineItems, setOutlineItems] = useState([]);
  const [activeHeadingId, setActiveHeadingId] = useState("");
  const [studyView, setStudyView] = useState("learn");
  const [studySections, setStudySections] = useState([]);
  const [activeSectionId, setActiveSectionId] = useState("");
  const [paneSectionId, setPaneSectionId] = useState("");
  const [printMode, setPrintMode] = useState(false);
  const [createMode, setCreateMode] = useState("");
  const [createParent, setCreateParent] = useState("");
  const [createName, setCreateName] = useState("");
  const [createContent, setCreateContent] = useState("");
  const [createError, setCreateError] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createNotice, setCreateNotice] = useState("");
  const articleRef = useRef(null);
  const sectionPaneRef = useRef(null);
  const paneContentRef = useRef(null);
  const scrollSyncRef = useRef({ origin: "", timeout: 0 });
  const outlineNavigationRef = useRef(null);
  const outlineItemRefs = useRef(new Map());
  const studySectionsRef = useRef([]);
  const createDialogRef = useRef(null);
  const tree = useMemo(() => buildTree(files, folders), [files, folders]);

  const markScrollSync = useCallback((origin) => {
    const sync = scrollSyncRef.current;
    window.clearTimeout(sync.timeout);
    sync.origin = origin;
    sync.timeout = window.setTimeout(() => {
      sync.origin = "";
      sync.timeout = 0;
    }, 600);
  }, []);

  const clearScrollSync = useCallback(() => {
    const sync = scrollSyncRef.current;
    window.clearTimeout(sync.timeout);
    sync.origin = "";
    sync.timeout = 0;
  }, []);

  const selectDocument = useCallback((path, replace = false) => {
    const url = new URL(window.location.href);
    if (path) url.searchParams.set("file", path);
    else url.searchParams.delete("file");
    url.hash = "";
    window.history[replace ? "replaceState" : "pushState"]({}, "", url);
    setActivePath(path);
    setMenuOpen(false);
    setFilesPanelOpen(false);
    window.scrollTo({ top: 0 });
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
    const onPopState = () => {
      setActivePath(readPathFromLocation());
      setMenuOpen(false);
      setFilesPanelOpen(false);
    };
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

  const renderedNote = useMemo(
    () => activePath && markdown ? renderMonolithicNote(markdown, activePath, files) : null,
    [activePath, markdown, files],
  );
  const rendered = renderedNote?.html ?? "";
  const sections = renderedNote?.sections ?? [];
  const summaryCoverage = renderedNote?.summaryCoverage;
  const paneSections = studySections;
  const paneIndex = paneSections.findIndex(({ id }) => id === paneSectionId);

  const changeStudyView = useCallback((nextView) => {
    setStudyView(nextView);
    setPaneSectionId(activeSectionId);
  }, [activeSectionId]);

  useEffect(() => {
    setOutlineItems(articleRef.current ? collectOutline(articleRef.current) : []);
  }, [rendered]);

  useLayoutEffect(() => {
    const article = articleRef.current;
    if (!article || !renderedNote) {
      setStudySections([]);
      setActiveSectionId("");
      setPaneSectionId("");
      return undefined;
    }

    const records = organizeMonolithicNote(
      article,
      renderedNote.sections,
      renderedNote.summaries,
      renderedNote.excludedHeadingIds,
    );
    studySectionsRef.current = records;
    setStudySections(records);
    let hashId = window.location.hash.slice(1);
    try {
      hashId = decodeURIComponent(hashId);
    } catch {
      hashId = window.location.hash.slice(1);
    }
    const initial = findSectionForTarget(records, hashId) ?? records[0] ?? null;
    setActiveSectionId(initial?.id ?? "");
    setPaneSectionId(initial?.id ?? "");

    return () => {
      restoreMonolithicStructure(article, records);
      if (paneContentRef.current) paneContentRef.current.replaceChildren();
      studySectionsRef.current = [];
    };
  }, [renderedNote]);

  useEffect(() => {
    const article = articleRef.current;
    if (!article) return undefined;
    const headings = [...article.querySelectorAll("h2[id], h3[id]")]
      .filter((heading) => !heading.closest(".monolithic-glossary") && !["section-i", "outline"].includes(heading.id));
    if (!headings.length) {
      setActiveHeadingId("");
      return undefined;
    }

    let frame = 0;
    const updateActiveHeading = () => {
      frame = 0;
      const threshold = Math.min(150, window.innerHeight * 0.3);
      const visibleHeadings = headings.filter((heading) => heading.getClientRects().length > 0);
      let current = visibleHeadings[0] ?? headings[0];
      for (const heading of visibleHeadings) {
        if (heading.getBoundingClientRect().top > threshold) break;
        current = heading;
      }
      setActiveHeadingId((currentId) => currentId === current.id ? currentId : current.id);
      if (!printMode && scrollSyncRef.current.origin !== "pane") {
        markScrollSync("notes");
      }

      const visibleSections = studySectionsRef.current.filter((section) => section.element.getClientRects().length > 0);
      let currentSection = visibleSections[0];
      for (const section of visibleSections) {
        if (section.headingNode.getBoundingClientRect().top > threshold) break;
        currentSection = section;
      }
      if (currentSection) {
        setActiveSectionId((currentId) => currentId === currentSection.id ? currentId : currentSection.id);
        setPaneSectionId((currentId) => currentId === currentSection.id ? currentId : currentSection.id);
      }
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateActiveHeading);
    };

    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.cancelAnimationFrame(frame);
    };
  }, [rendered, studySections, studyView, printMode, markScrollSync]);

  useEffect(() => {
    const navigation = outlineNavigationRef.current;
    const item = outlineItemRefs.current.get(activeHeadingId);
    if (!navigation || !item) return;

    const navBounds = navigation.getBoundingClientRect();
    const itemBounds = item.getBoundingClientRect();
    const padding = 8;
    let scrollTop = navigation.scrollTop;
    if (itemBounds.top < navBounds.top + padding) {
      scrollTop += itemBounds.top - navBounds.top - padding;
    } else if (itemBounds.bottom > navBounds.bottom - padding) {
      scrollTop += itemBounds.bottom - navBounds.bottom + padding;
    } else {
      return;
    }

    navigation.scrollTo({
      top: scrollTop,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [activeHeadingId]);

  useEffect(() => {
    if (rendered && articleRef.current) {
      const flags = renderedNote?.parsed.mode === "v2" ? renderedNote.parsed.flags : null;
      void enhanceMarkdown(articleRef.current, flags);
    }
  }, [rendered, renderedNote, studySections]);

  useLayoutEffect(() => {
    const pane = paneContentRef.current;
    if (!pane) return undefined;
    for (const section of studySections) returnSectionBodies(section);
    pane.replaceChildren();

    const selected = studySections.find(({ id }) => id === paneSectionId);
    if (!selected) {
      pane.innerHTML = '<p class="empty-summary" role="status">Select a section to begin.</p>';
      return undefined;
    }

    const showBody = !printMode && studyView === "skim";
    if (showBody) {
      moveSectionBodiesToPane(selected, pane);
      const flags = renderedNote?.parsed.mode === "v2" ? renderedNote.parsed.flags : null;
      void enhanceMarkdown(pane, flags);
    } else {
      pane.innerHTML = summaryPaneMarkup(selected);
      const flags = renderedNote?.parsed.mode === "v2" ? renderedNote.parsed.flags : null;
      void enhanceMarkdown(pane, flags);
    }
    if (!printMode) markScrollSync("notes");
    pane.scrollTop = 0;
    return undefined;
  }, [studySections, paneSectionId, studyView, renderedNote, printMode, markScrollSync]);

  useLayoutEffect(() => {
    if (printMode || !activeHeadingId) return;
    const pane = paneContentRef.current;
    if (!pane || pane.scrollHeight <= pane.clientHeight) return;
    const item = studyView === "learn"
      ? [...pane.querySelectorAll(".summary-pane-item[data-for]")]
        .find((candidate) => candidate.dataset.for === activeHeadingId)
      : [...pane.querySelectorAll("[data-study-heading-id]")]
        .find((candidate) => candidate.dataset.studyHeadingId === activeHeadingId);
    if (!item) return;

    const paneBounds = pane.getBoundingClientRect();
    const itemBounds = item.getBoundingClientRect();
    if (Math.abs(itemBounds.top - paneBounds.top - 10) <= 16) return;
    markScrollSync("notes");
    pane.scrollTo({
      top: pane.scrollTop + itemBounds.top - paneBounds.top - 10,
      behavior: "auto",
    });
  }, [activeHeadingId, paneSectionId, studyView, printMode, markScrollSync]);

  useEffect(() => {
    const pane = paneContentRef.current;
    const article = articleRef.current;
    if (!pane || printMode) return undefined;

    let frame = 0;
    const updateFromPane = () => {
      frame = 0;
      if (scrollSyncRef.current.origin === "notes") return;
      const items = studyView === "learn"
        ? [...pane.querySelectorAll(".summary-pane-item[data-for]")]
        : [...pane.querySelectorAll("[data-study-heading-id]")];
      if (!items.length || pane.scrollHeight <= pane.clientHeight) return;

      const threshold = pane.getBoundingClientRect().top + 40;
      let current = items[0];
      for (const item of items) {
        if (item.getBoundingClientRect().top > threshold) break;
        current = item;
      }
      const headingId = studyView === "learn"
        ? current.dataset.for
        : current.dataset.studyHeadingId;
      const heading = document.getElementById(headingId);
      if (!heading?.getClientRects().length) return;
      const section = findSectionForTarget(studySectionsRef.current, heading);
      if (!section) return;

      markScrollSync("pane");
      setActiveHeadingId((currentId) => currentId === heading.id ? currentId : heading.id);
      setActiveSectionId((currentId) => currentId === section.id ? currentId : section.id);
      setPaneSectionId((currentId) => currentId === section.id ? currentId : section.id);
      heading.scrollIntoView({ block: "start", behavior: "auto" });
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateFromPane);
    };
    const onUserScroll = () => clearScrollSync();

    pane.addEventListener("scroll", scheduleUpdate, { passive: true });
    pane.addEventListener("wheel", onUserScroll, { passive: true });
    pane.addEventListener("touchstart", onUserScroll, { passive: true });
    pane.addEventListener("pointerdown", onUserScroll);
    article?.addEventListener("wheel", onUserScroll, { passive: true });
    article?.addEventListener("touchstart", onUserScroll, { passive: true });
    article?.addEventListener("pointerdown", onUserScroll);
    return () => {
      pane.removeEventListener("scroll", scheduleUpdate);
      pane.removeEventListener("wheel", onUserScroll);
      pane.removeEventListener("touchstart", onUserScroll);
      pane.removeEventListener("pointerdown", onUserScroll);
      article?.removeEventListener("wheel", onUserScroll);
      article?.removeEventListener("touchstart", onUserScroll);
      article?.removeEventListener("pointerdown", onUserScroll);
      window.cancelAnimationFrame(frame);
    };
  }, [studySections, studyView, printMode, markScrollSync, clearScrollSync]);

  useEffect(() => {
    const article = articleRef.current;
    if (!article || !studySections.length) return undefined;

    const revealTarget = (id) => {
      let decoded = id;
      try {
        decoded = decodeURIComponent(id);
      } catch {
        decoded = id;
      }
      const target = document.getElementById(decoded);
      const section = findSectionForTarget(studySections, target ?? decoded);
      if (!section) return;
      if (target && ["H2", "H3"].includes(target.tagName)) setActiveHeadingId(target.id);
      setActiveSectionId(section.id);
      setPaneSectionId(section.id);
      requestAnimationFrame(() => {
        (target?.getClientRects().length ? target : section.headingNode)
          .scrollIntoView({ block: "start", behavior: "auto" });
      });
    };

    const onHashChange = () => {
      const id = window.location.hash.slice(1);
      if (id) revealTarget(id);
    };
    window.addEventListener("hashchange", onHashChange);
    if (window.location.hash) onHashChange();
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [studySections]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setFilesPanelOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  useEffect(() => {
    const beforePrint = () => {
      for (const section of studySectionsRef.current) {
        section.element.hidden = false;
        returnSectionBodies(section);
        for (const body of [
          ...section.introBodies.map((intro) => intro.body),
          ...section.topicRecords.map((topic) => topic.body),
        ]) body.removeAttribute("hidden");
      }
      setPrintMode(true);
    };
    const afterPrint = () => setPrintMode(false);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);

  function followMarkdownLink(event) {
    const anchor = event.target.closest("a[href]");
    if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const href = anchor.getAttribute("href") ?? "";
    if (href.startsWith("#")) {
      const targetId = decodeURIComponent(href.slice(1));
      const section = findSectionForTarget(studySectionsRef.current, targetId);
      if (section) {
        if (outlineItems.some((item) => item.id === targetId)) setActiveHeadingId(targetId);
        setActiveSectionId(section.id);
        setPaneSectionId(section.id);
      }
      return;
    }
    if (!href.startsWith("/?file=")) return;
    const url = new URL(anchor.href);
    const target = url.searchParams.get("file");
    if (!target || !files.includes(target)) return;
    event.preventDefault();
    window.history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setActivePath(target);
    setMenuOpen(false);
    setFilesPanelOpen(false);
    if (url.hash) requestAnimationFrame(() => document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView());
    else window.scrollTo({ top: 0 });
  }

  function followOutlineTarget(id) {
    let targetId = id;
    try {
      targetId = decodeURIComponent(id);
    } catch {
      targetId = id;
    }
    const target = document.getElementById(targetId);
    const section = findSectionForTarget(studySectionsRef.current, target ?? targetId);
    if (!section) return;
    setActiveHeadingId(targetId);
    setActiveSectionId(section.id);
    setPaneSectionId(section.id);
    setMenuOpen(false);
  }

  function stepPane(direction) {
    const next = paneSections[paneIndex + direction];
    if (!next) return;
    setActiveHeadingId(next.id);
    setActiveSectionId(next.id);
    setPaneSectionId(next.id);
    document.getElementById(next.id)?.scrollIntoView({ block: "start", behavior: "auto" });
  }

  function startCreate(mode) {
    setCreateMode(mode);
    setMenuOpen(false);
    setFilesPanelOpen(false);
    setCreateParent(activePath ? parentFolder(activePath) : "");
    setCreateName("");
    setCreateContent("");
    setCreateError("");
    setCreateNotice("");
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
          aria-controls="note-outline"
          onClick={() => {
            setFilesPanelOpen(false);
            setMenuOpen((open) => !open);
          }}
        >
          <span className="menu-glyph" aria-hidden="true"><i /><i /><i /></span>
          <span>Outline</span>
        </button>
        <a className="mobile-brand" href="/" onClick={(event) => { event.preventDefault(); selectDocument(""); }}>
          NoteBooks <span>Local</span>
        </a>
        <button
          type="button"
          className="mobile-files-button"
          aria-expanded={filesPanelOpen}
          aria-controls="files-panel"
          onClick={() => {
            setMenuOpen(false);
            setFilesPanelOpen((open) => !open);
          }}
        >
          Files <span>{files.length}</span>
        </button>
      </header>

      {menuOpen && <button className="outline-scrim" type="button" aria-label="Close outline" onClick={() => setMenuOpen(false)} />}
      <aside id="note-outline" className={`outline-sidebar${menuOpen ? " is-open" : ""}`} aria-label="Note outline">
        <a className="brand-lockup" href="/" onClick={(event) => { event.preventDefault(); selectDocument(""); }}>
          <span className="brand-glyph" aria-hidden="true"><i /><i /><i /></span>
          <span className="brand-name">NoteBooks <span>Local</span></span>
        </a>
        <div className="outline-panel-heading">
          <h2>Outline</h2>
          <span>{outlineItems.length}</span>
        </div>
        {outlineItems.length > 0 ? (
          <nav ref={outlineNavigationRef} className="outline-navigation" aria-label="Sections in the current note">
            <ol>
              {outlineItems.map((item) => (
                <li
                  className={`outline-level-${item.level}${item.rating ? ` outline-rating-${item.rating}` : ""}${item.id === activeHeadingId ? " is-current" : ""}`}
                  key={item.id}
                  ref={(node) => {
                    if (node) outlineItemRefs.current.set(item.id, node);
                    else outlineItemRefs.current.delete(item.id);
                  }}
                >
                  <a
                    href={`#${encodeURIComponent(item.id)}`}
                    aria-current={item.id === activeHeadingId ? "location" : undefined}
                    aria-label={item.rating ? `${item.title}; relative rating ${item.rating} out of 3` : item.title}
                    onClick={() => followOutlineTarget(item.id)}
                  >
                    <span dangerouslySetInnerHTML={{ __html: item.html }} />
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : (
          <p className="outline-empty">{activePath ? "This note has no section headings." : "Open Files to choose a note."}</p>
        )}
        <p className="sidebar-foot">{activePath ? displayName(activePath) : "Your note sections will appear here."}</p>
      </aside>

      <main className="reader-main" onClick={followMarkdownLink}>
        <div className="reader-topline">
          <button type="button" className="topline-back" onClick={() => selectDocument("")}>The shelf</button>
          <span className="crumb-separator" aria-hidden="true">/</span>
          <span className="current-location">{activePath ? activePath : "Local Markdown reader"}</span>
          <button
            type="button"
            className="files-panel-toggle"
            aria-expanded={filesPanelOpen}
            aria-controls="files-panel"
            onClick={() => {
              setMenuOpen(false);
              setFilesPanelOpen((open) => !open);
            }}
          >
            Files <span>{files.length}</span>
          </button>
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
          <div
            className={`reading-column${sections.length ? " has-summaries" : ""}`}
            data-study-view={printMode ? "learn" : studyView}
          >
            <div className="note-file-path">{activePath}</div>
            {renderedNote?.parsed.mode === "v2" && renderedNote.parsed.warnings.length > 0 && (
              <aside className="monolithic-warnings" role="status" aria-label="Monolithic note warnings">
                <strong>Monolithic note warnings</strong>
                <ul>
                  {renderedNote.parsed.warnings.map((warning, index) => (
                    <li key={`${warning.line}-${warning.code}-${index}`}>Line {warning.line}: {warning.message}</li>
                  ))}
                </ul>
              </aside>
            )}
            {sections.length > 0 && (
              <section className="study-controls" aria-label="Study views">
                <div className="study-view-switcher" role="group" aria-label="Choose a study view">
                  {["learn", "skim"].map((view) => (
                    <button
                      type="button"
                      key={view}
                      aria-pressed={studyView === view}
                      className={studyView === view ? "is-active" : ""}
                      onClick={() => changeStudyView(view)}
                    >
                      {view === "skim" ? "Revise" : "Learn"}
                    </button>
                  ))}
                </div>
                <p className="summary-coverage" role="status">
                  Summary coverage: {(summaryCoverage?.totalSections ?? 0) - (summaryCoverage?.sectionsWithoutSummaries.length ?? 0)} of {summaryCoverage?.totalSections ?? 0} sections.
                  {(summaryCoverage?.sectionsWithoutSummaries.length ?? 0) > 0
                    ? ` ${summaryCoverage.sectionsWithoutSummaries.length} section${summaryCoverage.sectionsWithoutSummaries.length === 1 ? "" : "s"} need a summary.`
                    : ""}
                </p>
              </section>
            )}
            <article
              ref={articleRef}
              className="markdown-body"
              aria-label={displayName(activePath)}
              dangerouslySetInnerHTML={{ __html: rendered }}
            />
            {sections.length > 0 && (
              <aside
                ref={sectionPaneRef}
                className="study-pane"
                aria-label="Section study pane"
              >
                <nav className="study-pane-nav" aria-label="Browse sections in the pane">
                  <button
                    type="button"
                    onClick={() => stepPane(-1)}
                    disabled={paneIndex <= 0}
                  >
                    Previous
                  </button>
                  <span>{paneIndex < 0 ? 0 : paneIndex + 1} / {paneSections.length}</span>
                  <button
                    type="button"
                    onClick={() => stepPane(1)}
                    disabled={paneIndex < 0 || paneIndex >= paneSections.length - 1}
                  >
                    Next
                  </button>
                </nav>
                <div ref={paneContentRef} className="study-pane-content" aria-live="polite" />
              </aside>
            )}
          </div>
        )}
        {createNotice && <p className="create-notice" role="status">{createNotice}</p>}
      </main>
      {filesPanelOpen && <button className="files-panel-scrim" type="button" aria-label="Close Files panel" onClick={() => setFilesPanelOpen(false)} />}
      <aside
        id="files-panel"
        className={`files-sidebar${filesPanelOpen ? " is-open" : ""}`}
        aria-label="Files"
        aria-hidden={!filesPanelOpen}
        inert={!filesPanelOpen}
      >
        <div className="files-panel-heading">
          <h2>Files</h2>
          <button type="button" aria-label="Close Files panel" onClick={() => setFilesPanelOpen(false)}>Close</button>
        </div>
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
          <nav id="folder-navigation" className="folder-navigation" aria-label="Markdown files">
            <FolderTree tree={tree} activePath={activePath} onSelect={selectDocument} />
          </nav>
        )}
        <p className="sidebar-foot">Anyone on this LAN can create folders and notes.</p>
      </aside>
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
