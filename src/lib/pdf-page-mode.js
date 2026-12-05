export function resolvePdfPageMode(preferred, viewportWidth) {
  return preferred === "single" || viewportWidth <= 760 ? "single" : "dual";
}
