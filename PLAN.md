# Monolithic Notes: Learn and Revise Views

## Goal
One NOTES file per chapter that works for both learning (full depth) and revision (fast skimming). CNOTES is dropped.

## Source format
The summary pane is owned by level-1 sections (`# SECTION 1 — ...`). Their lower sections all appear in that one summary. Each teaching heading can have a hidden rating, a summary and a body. `<S!` and `S>` sit on their own lines.

```markdown
## 1.2 The Scalar Product ⭐⭐⭐

<S!
$\vec A\cdot\vec B = AB\cos\theta$, and the result is a **scalar**.
- Zero when $\vec A\perp\vec B$ (for non-zero vectors)
- Negative when $\theta>90^\circ$
S>

Full explanation, derivation, diagrams and solved examples...
```

### Summary rules
- About 2–4 lines or bullets: result, conditions, common trap.
- Readable without the body.
- Not a copy of the opening sentence.
- A section's pane collects every `<S!` block under it, in order, each labelled with its heading.
- A build check lists level-1 sections with no summary.
- Write maths in LaTeX.

## Rating
The stars are hidden from the reader. They are stored as `data-rating` and colour the outline.

## Views
One page with a single position in it. The centre is what you work on; the right pane holds the other depth of the same section.

| View | Centre | Right pane | Pane swaps when |
|---|---|---|---|
| Learn | Full notes | Summary of the current section | Scrolling either column follows the matching heading in the other |
| Revise | Headings and summaries | Full notes for the selected section | Scrolling either column follows the matching heading in the other |

- Switching between Learn and Revise keeps the same section.
- The outline keeps its rating colours and click-to-jump in every view.

The outline, main reading column, and right pane follow the same active
heading in either view. Scrolling the pane to another summary or note heading
moves the main column and outline to that heading; main-column scrolling also
brings its matching pane content into view. Programmatic movement must not feed
back into the opposite pane; direct user scrolling takes control again.
Outline labels preserve KaTeX rendering from note headings.

## Right pane
Static on screen, scrolls inside itself, swaps content by section. It is not stuck to any spot in the notes.

```css
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 40%; height: 100dvh; }
.main, .pane { overflow-y: auto; min-height: 0; }
.pane { overscroll-behavior: contain; }
```
The outline sits outside `.layout`.

Current section in Learn view (`state` as above, `showInPane` is below):

```js
const main = document.querySelector('.main');
const headings = [...main.querySelectorAll('h1[id]')].filter(h => /^section\b/i.test(h.textContent.trim()));
let current, queued = false;

function sync() {
  queued = false;
  const line = main.getBoundingClientRect().top + main.clientHeight * 0.25;
  const h = headings.findLast(h => h.getBoundingClientRect().top <= line) ?? headings[0];
  if (h && h.id !== current) showInPane(current = h.id);
}

main.addEventListener('scroll', () => {
  if (state.view !== 'learn' || queued) return;
  queued = true;
  requestAnimationFrame(sync);
});
sync();
```

- Add space after the last section (`.main::after { content: ''; display: block; height: 75dvh; }`), or a short final section never reaches the line.
- Reset the pane to the top on each swap, unless a start point applies (see "Where a view starts").
- No summary: say so or leave it blank, never keep the previous one.
- Render each summary once and reuse it.
- Outline clicks update the pane too.
- On narrow screens, drop the second column and show content inline.

### Prev and next inside the pane
The buttons browse sections in both the pane and main column, keeping the
outline and active heading in sync. In Learn, scrolling the main column keeps
the pane following the active section. In Revise, the pane shows full notes for
the selected section and tracks the active heading.

```html
<aside class="pane">
  <nav><button id="prev">Prev</button> <button id="next">Next</button></nav>
  <div id="pane-body"></div>
</aside>
```

```js
const pane = document.querySelector('.pane');
const body = document.querySelector('#pane-body');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');
let shown;

const allowed = () =>
  headings;

function showInPane(id) {
  const list = allowed();
  const i = list.findIndex(h => h.id === id);
  shown = i < 0 ? undefined : id;
  body.replaceChildren(...(i < 0 ? [] : [sectionContent(id)])); // app code: cached element per view
  pane.scrollTop = 0;
  prev.disabled = i <= 0;
  next.disabled = i < 0 || i === list.length - 1;
}

function step(d) {
  const list = allowed();
  const h = list[list.findIndex(h => h.id === shown) + d];
  if (h) showInPane(h.id);
}
prev.onclick = () => step(-1);
next.onclick = () => step(1);
```
Load order: define the prev/next code before the first `sync()` call, since `sync` calls `showInPane`.

Keep the buttons visible with `.pane nav { position: sticky; top: 0; background: inherit; }`.

## Rendering

### Summary blocks
```js
function summaryPlugin(md) {
  const line = (s, n) => s.src.slice(s.bMarks[n] + s.tShift[n], s.eMarks[n]).trim();

  md.block.ruler.before('fence', 'summary', (state, start, end, silent) => {
    if (line(state, start) !== '<S!') return false;
    let close = start + 1;
    while (close < end && line(state, close) !== 'S>') close++;
    if (close === end) return false; // unclosed: leave as text
    if (silent) return true;

    state.push('summary_open', 'aside', 1).attrSet('class', 'summary');
    const oldMax = state.lineMax;
    state.lineMax = close;
    state.md.block.tokenize(state, start + 1, close);
    state.lineMax = oldMax;
    state.push('summary_close', 'aside', -1);
    state.line = close + 1;
    return true;
  }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
}
```
A line reading `S>` inside a code block within a summary will close it early.

### Hidden rating
```js
function ratingPlugin(md) {
  md.core.ruler.after('inline', 'rating', state => {
    state.tokens.forEach((t, i) => {
      if (t.type !== 'heading_open') return;
      const inline = state.tokens[i + 1];
      const stars = inline.content.match(/\s*(⭐+)\s*$/u);
      if (!stars) return;

      t.attrSet('data-rating', [...stars[1]].length);
      inline.content = inline.content.slice(0, stars.index);
      const last = inline.children.at(-1);
      if (last?.type === 'text') last.content = last.content.replace(/\s*⭐+\s*$/u, '');
    });
  });
}
```
Run this before any plugin that builds heading IDs or the outline. Put the stars at the very end of the heading, outside bold or other formatting, or they are not picked up.

### Performance
- Parse once and switch views without re-rendering.
- Run MathJax, TikZJax and Mermaid only for visible blocks near the viewport.
- Keep the reader on the same heading when switching views.

## Agreed fixes
1. **Links into closed content:** on load and `hashchange`, open the target, update the pane (its level-1 section), then scroll.
3. **Summary ownership:** level-1 sections, with prev and next in the pane.
4. **Layout jumps:** reserve space for diagrams, or wait before showing until rendering is complete (for the part needed, to keep it fast).
5. **Stale summaries:** for editing inside the project. Store a hash of each body and warn when it changes but the summary does not.
6. **Printing:** print CSS removes fixed heights and puts summaries inline.

## Where a view starts
- Learn follows the section at the current scroll position; Revise keeps its full-notes pane on that section.
- The pane is not pinned.

## Build order
1. Learn view with the current section's summaries in the right pane
2. Revise view with normal summary notes in the centre and full notes in the right pane

Try it on Section 1 of Work, Energy and Power before converting other chapters.
