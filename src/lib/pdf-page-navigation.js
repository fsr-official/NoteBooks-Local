export function alignPdfPage(page, pageCount, mode) {
  const boundedPage = Math.min(pageCount, Math.max(1, Math.trunc(page)));
  return mode === "dual" ? Math.floor((boundedPage - 1) / 2) * 2 + 1 : boundedPage;
}

export function getLastPdfSpreadStart(pageCount, mode) {
  return mode === "dual" && pageCount % 2 === 0 ? Math.max(1, pageCount - 1) : pageCount;
}
