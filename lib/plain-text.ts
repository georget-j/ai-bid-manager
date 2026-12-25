/** AI text without its formatting marks, for places that show it as it is. */
export function withoutMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^(\s*)[-*]\s+/gm, "$1• ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\(https?:[^)\s]+\)/g, "$1");
}
