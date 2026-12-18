/** Saves a card image as rockary-<score>.jpg; opens it in a new tab if the download is blocked. */
export async function downloadCard(cardUrl: string, overall: number): Promise<void> {
  try {
    const blob = await (await fetch(cardUrl)).blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rockary-${overall.toFixed(1)}.jpg`;
    link.click();
    URL.revokeObjectURL(url);
  } catch {
    window.open(cardUrl, "_blank", "noopener");
  }
}
