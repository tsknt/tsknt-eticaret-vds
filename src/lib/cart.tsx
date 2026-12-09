import { createContext, type Context, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { addLine, applyCheckoutUpsellPriceGuard, cartCount, cartSubtotal, lineKey, setQty as setLineQty, type CartLine } from "./cart-math";

type Ctx = {
  lines: CartLine[]; count: number; subtotal: number;
  add: (l: CartLine) => void; setQty: (variantId: string, q: number) => void; remove: (variantId: string) => void; clear: () => void;
  drawerOpen: boolean; setDrawerOpen: (o: boolean) => void;
  favorites: string[]; toggleFavorite: (productId: string) => void;
  ready: boolean;
};
// Kept on globalThis so hot reloads of this file reuse the same context the mounted provider uses.
const g = globalThis as { __cartCtx?: Context<Ctx | null> };
const CartContext = (g.__cartCtx ??= createContext<Ctx | null>(null));

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ready, setReady] = useState(false);

  // SSR-safe: render empty cart initially, hydrate from localStorage after mount
  useEffect(() => {
    try {
      setLines(JSON.parse(localStorage.getItem("cart") || "[]"));
      setFavorites(JSON.parse(localStorage.getItem("favorites") || "[]"));
    } catch { /* ignore corrupt storage */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) localStorage.setItem("cart", JSON.stringify(lines)); }, [lines, ready]);
  useEffect(() => { if (ready) localStorage.setItem("favorites", JSON.stringify(favorites)); }, [favorites, ready]);
  // Checkout upsell lines lose their special price as soon as the qualifying cart
  // drops below the offer's minimum total (and get it back once it rises again).
  useEffect(() => {
    if (!ready) return;
    setLines((ls) => applyCheckoutUpsellPriceGuard(ls));
  }, [lines, ready]);

  const add = useCallback((l: CartLine) => { setLines((ls) => addLine(ls, l)); setDrawerOpen(true); }, []);
  const setQty = useCallback((id: string, q: number) =>
    setLines((ls) => ls.map((l) => (lineKey(l) === id ? setLineQty(l, q) : l))), []);
  const remove = useCallback((id: string) => setLines((ls) => ls.filter((l) => lineKey(l) !== id)), []);
  const clear = useCallback(() => setLines([]), []);
  const [userId, setUserId] = useState<string | null>(null);
  // Signed-in users keep favorites in the database so they follow them across devices.
  useEffect(() => {
    const sync = async (uid: string | null) => {
      setUserId(uid);
      if (!uid) return;
      const local: string[] = JSON.parse(localStorage.getItem("favorites") || "[]");
      if (local.length) await supabase.from("wishlists").upsert(local.map((product_id) => ({ user_id: uid, product_id })), { onConflict: "user_id,product_id", ignoreDuplicates: true });
      const { data } = await supabase.from("wishlists").select("product_id");
      if (data) setFavorites(data.map((r) => r.product_id));
    };
    supabase.auth.getSession().then(({ data }) => sync(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN") sync(session?.user.id ?? null);
      if (event === "SIGNED_OUT") { setUserId(null); setFavorites([]); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  const toggleFavorite = useCallback((id: string) => {
    setFavorites((f) => {
      const has = f.includes(id);
      if (userId) {
        const q = has ? supabase.from("wishlists").delete().eq("product_id", id) : supabase.from("wishlists").insert({ user_id: userId, product_id: id });
        q.then(({ error }) => { if (error) console.error("wishlist", error.message); });
      }
      return has ? f.filter((x) => x !== id) : [...f, id];
    });
  }, [userId]);

  const value = useMemo(() => ({
    lines: ready ? lines : [],
    count: ready ? cartCount(lines) : 0,
    subtotal: ready ? cartSubtotal(lines) : 0,
    add, setQty, remove, clear,
    drawerOpen, setDrawerOpen,
    favorites: ready ? favorites : [],
    toggleFavorite,
    ready,
  }), [ready, lines, add, setQty, remove, clear, drawerOpen, favorites, toggleFavorite]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const c = useContext(CartContext);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}
