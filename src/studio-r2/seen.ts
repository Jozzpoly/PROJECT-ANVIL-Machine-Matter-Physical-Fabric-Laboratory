// Jaskinia can lay its panel of sliders over the right side of this picture, and says how many pixels lie under it.
// The middle of the world, the islands and the hint then keep to the part that is seen. Without such a word nothing moves.
let covered = 0;

export function listenForCover(): void {
  if (window.parent === window) return;
  window.addEventListener("message", (event: MessageEvent<{ jaskinia?: unknown; type?: unknown; prawo?: unknown } | null>) => {
    const word = event.data;
    if (event.source !== window.parent || word?.jaskinia !== 1 || word.type !== "zakryte") return;
    covered = typeof word.prawo === "number" && word.prawo > 0 ? word.prawo : 0;
    document.documentElement.style.setProperty("--r2-covered", `${covered}px`);
  });
}

/** How much of a picture this wide the Owner sees. */
export function seenWidth(width: number): number {
  return Math.max(1, width - covered);
}
