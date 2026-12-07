import type { Tables } from "@/integrations/supabase/types";

export type NavigationMenu = Tables<"navigation_menus"> & {
  menu_type?: string | null;
};
export type NavigationNode = NavigationMenu & { children: NavigationNode[] };

/** Builds the three-level menu tree and keeps orphaned records out of public navigation. */
export function buildNavigationTree(items: NavigationMenu[]): NavigationNode[] {
  const sorted = [...items].sort(
    (a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "tr"),
  );
  const nodes = new Map<string, NavigationNode>(
    sorted.map((item) => [item.id, { ...item, children: [] }]),
  );
  const roots: NavigationNode[] = [];
  for (const item of sorted) {
    const node = nodes.get(item.id);
    if (!node) continue;
    const parent = item.parent_id ? nodes.get(item.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else if (!item.parent_id) roots.push(node);
  }
  return roots;
}

export function flattenNavigationTree(
  nodes: NavigationNode[],
  depth = 0,
): { node: NavigationNode; depth: number }[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...flattenNavigationTree(node.children, depth + 1),
  ]);
}

export function navigationDepth(item: NavigationMenu, items: NavigationMenu[]): number {
  const byId = new Map(items.map((entry) => [entry.id, entry]));
  let depth = 1;
  let parentId = item.parent_id;
  const visited = new Set<string>([item.id]);
  while (parentId && depth <= 3) {
    if (visited.has(parentId)) return 4;
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    depth += 1;
    parentId = parent.parent_id;
  }
  return depth;
}

/** Parent options exclude the edited item and all its descendants to prevent cycles. */
export function availableMenuParents(
  items: NavigationMenu[],
  location: "header" | "footer",
  editingId?: string,
): NavigationMenu[] {
  const descendants = new Set<string>(editingId ? [editingId] : []);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (item.parent_id && descendants.has(item.parent_id) && !descendants.has(item.id)) {
        descendants.add(item.id);
        changed = true;
      }
    }
  }
  return items.filter(
    (item) =>
      item.menu_location === location &&
      !descendants.has(item.id) &&
      navigationDepth(item, items) < 3,
  );
}
