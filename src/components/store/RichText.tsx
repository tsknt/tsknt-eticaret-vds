import { sanitizeHtml, looksLikeHtml } from "@/lib/html";
import { parseRichText } from "@/lib/rich-text";

/**
 * CMS sayfa / blog gövdesi gösterimi. RichTextEditor'dan gelen HTML içerik
 * sanitize edilerek olduğu gibi render edilir; eski düz metin kayıtlar
 * ("## ", "- ", "1. " biçimi) parse edilerek aynı tipografiyle gösterilir.
 */
export function RichText({ content }: { content: string }) {
  if (looksLikeHtml(content)) {
    return (
      <div
        className="rich-text text-base leading-7 text-foreground/85"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }}
      />
    );
  }
  return (
    <div className="space-y-4 text-base leading-7 text-foreground/85">
      {parseRichText(content).map((b, i) =>
        b.kind === "heading" ? <h2 key={i} className="pt-4 text-xl font-semibold text-foreground">{b.text}</h2>
          : b.kind === "list" ? (b.ordered
            ? <ol key={i} className="list-decimal space-y-1 pl-6">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ol>
            : <ul key={i} className="list-disc space-y-1 pl-6">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>)
            : <p key={i} className="whitespace-pre-line">{b.text}</p>,
      )}
    </div>
  );
}
