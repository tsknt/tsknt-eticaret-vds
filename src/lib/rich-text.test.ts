import { describe, expect, it } from "vitest";
import { parseRichText } from "./rich-text";

describe("parseRichText", () => {
  it("splits headings, paragraphs and lists", () => {
    const b = parseRichText("## Başlık\nSatır bir\nsatır iki\n\n- a\n- b\n1. x\n2. y");
    expect(b).toEqual([
      { kind: "heading", text: "Başlık" },
      { kind: "paragraph", text: "Satır bir\nsatır iki" },
      { kind: "list", ordered: false, items: ["a", "b"] },
      { kind: "list", ordered: true, items: ["x", "y"] },
    ]);
  });
  it("treats html as plain text", () => {
    expect(parseRichText("<script>x</script>")).toEqual([{ kind: "paragraph", text: "<script>x</script>" }]);
  });
});
