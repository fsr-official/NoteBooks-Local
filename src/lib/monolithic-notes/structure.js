function headingLevel(element) {
  return Number(element.tagName.slice(1));
}

function makePaneHeading(element) {
  const clone = element.cloneNode(true);
  clone.removeAttribute("id");
  clone.dataset.studyHeadingId = element.id;
  return clone;
}

function makeSummary(document, summary, className = "inline-summary") {
  const wrapper = document.createElement("div");
  wrapper.className = className;
  wrapper.dataset.summaryFor = summary.headingId;
  wrapper.dataset.generatedSummary = "true";
  wrapper.innerHTML = summary.text.trim()
    ? summary.html
    : '<p class="empty-summary" role="status">This summary is empty.</p>';
  return wrapper;
}

function wrapNodes(parent, nodes, className) {
  if (!nodes.length) return null;
  const wrapper = parent.ownerDocument.createElement("div");
  wrapper.className = className;
  parent.insertBefore(wrapper, nodes[0]);
  for (const node of nodes) wrapper.append(node);
  return wrapper;
}

export function organizeMonolithicNote(article, sections, summaries, excludedHeadingIds = []) {
  if (!article || !sections.length) return [];

  const document = article.ownerDocument;
  const summariesByHeading = new Map();
  for (const summary of summaries) {
    const items = summariesByHeading.get(summary.headingId) ?? [];
    items.push(summary);
    summariesByHeading.set(summary.headingId, items);
  }

  for (const id of excludedHeadingIds) {
    const heading = article.querySelector(`#${CSS.escape(id)}`);
    heading?.classList.add("is-cnotes-heading");
  }

  const starts = sections.map((section) => ({
    section,
    heading: article.querySelector(`#${CSS.escape(section.id)}`),
  })).filter(({ heading }) => heading)
    .sort((left, right) => {
      const position = left.heading.compareDocumentPosition(right.heading);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
  const headingOrder = new Map(
    [...article.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((heading, index) => [heading, index]),
  );
  const excludedHeadings = excludedHeadingIds.map((id) => article.querySelector(`#${CSS.escape(id)}`))
    .filter(Boolean);

  const records = [];
  for (let index = 0; index < starts.length; index += 1) {
    const { section, heading } = starts[index];
    const nextSectionHeading = starts[index + 1]?.heading ?? null;
    const appendixHeading = excludedHeadings.find((candidate) =>
      headingOrder.get(candidate) > headingOrder.get(heading)
      && headingLevel(candidate) <= headingLevel(heading));
    const boundary = nextSectionHeading && appendixHeading
      ? headingOrder.get(nextSectionHeading) < headingOrder.get(appendixHeading) ? nextSectionHeading : appendixHeading
      : nextSectionHeading ?? appendixHeading;
    const sectionElement = document.createElement("section");
    sectionElement.className = "study-section";
    sectionElement.dataset.sectionId = section.id;
    sectionElement.dataset.rating = section.rating ?? "";
    article.insertBefore(sectionElement, heading);
    let node = heading;
    while (node && node !== boundary) {
      const next = node.nextSibling;
      sectionElement.append(node);
      node = next;
    }

    const ownerSummaries = summariesByHeading.get(section.id) ?? [];
    let summaryAnchor = heading;
    for (const summary of ownerSummaries) {
      const summaryNode = makeSummary(document, summary, "inline-summary section-inline-summary");
      summaryAnchor.after(summaryNode);
      summaryAnchor = summaryNode;
    }

    const content = document.createElement("div");
    content.className = "study-section-content";
    summaryAnchor.after(content);
    for (let sibling = content.nextSibling; sibling;) {
      const next = sibling.nextSibling;
      content.append(sibling);
      sibling = next;
    }
    sectionElement.append(content);

    const topicData = new Map(section.topics.map((topic) => [topic.id, topic]));
    const topicRecords = [];
    const introBodies = [];
    const bodyBlocks = [];
    let introNodes = [];
    let child = content.firstChild;
    while (child) {
      if (child.nodeType !== Node.ELEMENT_NODE || !/^H3$/u.test(child.tagName)) {
        introNodes.push(child);
        child = child.nextSibling;
        continue;
      }

      const topicHeading = child;
      const topic = topicData.get(topicHeading.id) ?? {
        id: topicHeading.id,
        title: topicHeading.textContent.trim(),
        rating: Number(topicHeading.dataset.rating) || null,
      };
      const topicElement = document.createElement("section");
      topicElement.className = "study-topic";
      topicElement.dataset.topicId = topic.id;
      topicElement.dataset.rating = topic.rating ?? "";
      content.insertBefore(topicElement, topicHeading);
      if (introNodes.length) {
        const introBody = wrapNodes(content, introNodes, "study-intro-body");
        const placeholder = document.createComment(`intro:${section.id}:${introBodies.length}`);
        introBody.replaceWith(placeholder);
        const intro = { body: introBody, placeholder };
        introBodies.push(intro);
        bodyBlocks.push({ type: "intro", intro });
      }
      introNodes = [];
      topicElement.append(topicHeading);
      for (const summary of summariesByHeading.get(topic.id) ?? []) {
        topicElement.append(makeSummary(document, summary));
      }

      const topicBody = document.createElement("div");
      topicBody.className = "study-topic-body";
      topicElement.append(topicBody);
      let following = topicElement.nextSibling;
      while (following) {
        if (following.nodeType === Node.ELEMENT_NODE && /^H3$/u.test(following.tagName)) break;
        const next = following.nextSibling;
        topicBody.append(following);
        following = next;
      }
      const placeholder = document.createComment(`body:${topic.id}`);
      topicBody.replaceWith(placeholder);
      topicRecords.push({
        ...topic,
        headingNode: topicHeading,
        element: topicElement,
        body: topicBody,
        placeholder,
      });
      bodyBlocks.push({ type: "topic", topic: topicRecords.at(-1) });
      child = following;
    }

    if (introNodes.length) {
      const introBody = wrapNodes(content, introNodes, "study-intro-body");
      const placeholder = document.createComment(`intro:${section.id}:${introBodies.length}`);
      introBody.replaceWith(placeholder);
      const intro = { body: introBody, placeholder };
      introBodies.push(intro);
      bodyBlocks.push({ type: "intro", intro });
    }
    records.push({
      ...section,
      element: sectionElement,
      headingNode: heading,
      introBodies,
      topicRecords,
      bodyBlocks,
      summaries: section.summaries ?? [],
    });
  }
  return records;
}

export function returnSectionBodies(record) {
  for (const intro of record.introBodies) {
    if (intro.placeholder.parentNode) intro.placeholder.replaceWith(intro.body);
  }
  for (const topic of record.topicRecords) {
    if (topic.placeholder.parentNode) topic.placeholder.replaceWith(topic.body);
  }
}

export function restoreMonolithicStructure(article, records) {
  for (const record of records) returnSectionBodies(record);
  article.querySelectorAll("[data-generated-summary]").forEach((summary) => summary.remove());
  article.querySelectorAll(".is-cnotes-heading").forEach((heading) => heading.classList.remove("is-cnotes-heading"));
  for (const record of records) {
    for (const topic of record.topicRecords) {
      topic.body.replaceWith(...topic.body.childNodes);
      topic.element.replaceWith(...topic.element.childNodes);
    }
    for (const intro of record.introBodies) {
      if (intro.body.parentNode) intro.body.replaceWith(...intro.body.childNodes);
    }
    const content = record.element.querySelector(":scope > .study-section-content");
    if (content) {
      content.replaceWith(...content.childNodes);
    }
    record.element.replaceWith(...record.element.childNodes);
  }
}

export function moveSectionBodiesToPane(record, pane) {
  pane.replaceChildren();
  pane.append(makePaneHeading(record.headingNode));
  for (const block of record.bodyBlocks) {
    if (block.type === "intro") {
      const intro = block.intro;
      if (intro.body.parentNode && intro.body.parentNode !== pane) {
        intro.body.parentNode.replaceChild(intro.placeholder, intro.body);
      }
      pane.append(intro.body);
      continue;
    }
    const topic = block.topic;
    pane.append(makePaneHeading(topic.headingNode));
    if (topic.body.parentNode && topic.body.parentNode !== pane) {
      topic.body.parentNode.replaceChild(topic.placeholder, topic.body);
    }
    pane.append(topic.body);
  }
}

export function findSectionForTarget(records, target) {
  if (!target) return null;
  const element = typeof target === "string" ? document.getElementById(target) : target;
  if (!element) return null;
  const owner = element.closest(".study-section");
  return records.find((record) =>
    record.element === owner
    || record.headingNode === element
    || record.topicRecords.some((topic) =>
      topic.headingNode === element || topic.body.contains(element))
    || record.introBodies.some((intro) => intro.body.contains(element))) ?? null;
}
