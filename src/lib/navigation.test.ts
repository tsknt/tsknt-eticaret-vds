import { describe, expect, it } from "vitest";
import {
  availableMenuParents,
  buildNavigationTree,
  flattenNavigationTree,
  type NavigationMenu,
} from "./navigation";

const item = (id: string, parent_id: string | null = null, sort_order = 0): NavigationMenu => ({
  id,
  parent_id,
  sort_order,
  title: id,
  url: "/shop",
  menu_location: "header",
  image_url: null,
  badge_text: null,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
});

describe("dynamic navigation", () => {
  it("builds and flattens three levels in sort order", () => {
    const tree = buildNavigationTree([
      item("third", "second"),
      item("root-b"),
      item("second", "root-a"),
      item("root-a", null, 1),
      item("orphan", "missing"),
    ]);
    expect(tree.map((node) => node.id)).toEqual(["root-b", "root-a"]);
    expect(flattenNavigationTree(tree).map(({ node, depth }) => [node.id, depth])).toEqual([
      ["root-b", 0],
      ["root-a", 0],
      ["second", 1],
      ["third", 2],
    ]);
  });

  it("does not offer third-level items, the item itself or descendants as a parent", () => {
    const items = [item("root"), item("child", "root"), item("grandchild", "child"), item("other")];
    expect(availableMenuParents(items, "header", "root").map((entry) => entry.id)).toEqual([
      "other",
    ]);
    expect(availableMenuParents(items, "header").map((entry) => entry.id)).toEqual([
      "root",
      "child",
      "other",
    ]);
  });
});
