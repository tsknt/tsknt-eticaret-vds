export type RichBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] };

/** Parses the simple text format used by CMS pages and blog posts: "## " headings, "- " / "1. " lists, blank-line paragraphs. */
export function parseRichText(input: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { blocks.push({ kind: "paragraph", text: para.join("\n") }); para = []; } };
  for (const raw of input.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const h = /^#{1,3}\s+(.*)$/.exec(line);
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    if (h) { flush(); blocks.push({ kind: "heading", text: h[1] ?? "" }); continue; }
    if (ul || ol) {
      flush();
      const ordered = !!ol;
      const text = (ul?.[1] ?? ol?.[1]) ?? "";
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(text);
      else blocks.push({ kind: "list", ordered, items: [text] });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}
