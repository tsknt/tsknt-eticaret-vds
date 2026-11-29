import { DOMParser } from "@xmldom/xmldom";

/** Minimal element tree shared by the browser import screen and the server-side supplier sync. */
export type XmlNode = {
  tag: string;
  attrs: { name: string; value: string }[];
  children: XmlNode[];
  /** Trimmed direct text (for leaf elements this is the value). */
  text: string;
};

/** Parses XML text into an element tree. Throws on malformed input (no console noise). */
export function parseXmlTree(text: string): XmlNode {
  const errors: string[] = [];
  const parser = new DOMParser({
    onError: (level, message) => {
      if (level !== "warning") errors.push(message);
    },
  });
  const doc = parser.parseFromString(text.replace(/^\uFEFF/, ""), "text/xml");
  if (errors.length || !doc.documentElement) throw new Error("XML dosyası okunamadı (geçersiz biçim)");
  return toNode(doc.documentElement);
}

type DomElement = {
  tagName: string;
  childNodes: { length: number; item(i: number): DomChild | null };
  attributes: { length: number; item(i: number): { name: string; value: string } | null };
};
type DomChild = { nodeType: number; nodeValue: string | null } & Partial<DomElement>;

function toNode(el: DomElement): XmlNode {
  const children: XmlNode[] = [];
  let text = "";
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes.item(i);
    if (!n) continue;
    if (n.nodeType === 1 && n.tagName) children.push(toNode(n as DomElement));
    else if (n.nodeType === 3 || n.nodeType === 4) text += n.nodeValue ?? "";
  }
  const attrs: { name: string; value: string }[] = [];
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes.item(i);
    if (a) attrs.push({ name: a.name, value: a.value });
  }
  return { tag: el.tagName, attrs, children, text: text.trim() };
}
