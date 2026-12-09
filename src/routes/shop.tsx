import {
  shopCanonicalPath,
  shopSeoDescription,
  shopSeoTitle,
  storeNameFromMatches,
  storeSeoHead,
} from "@/lib/store-head";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { formatTRY } from "@/lib/format";
import { StoreLayout } from "@/components/store/StoreLayout";
import { ProductCard } from "@/components/store/ProductCard";
import { categoriesQuery, productsQuery, specFiltersQuery, uniqueColors, uniqueSizes, useStoreSettings, type StoreProduct, type StoreCategory as StoreCategoryType } from "@/lib/store-data";
import { filterStoreProducts, isProductInStock, matchesProductTag, type AvailabilityFilter, type ProductTagFilter } from "@/lib/shop-filters";
import { buildSpecFacets, normalizeSpecSelection } from "@/lib/spec-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { normalizeHomepage } from "@/lib/homepage";

type StoreCategory = StoreCategoryType & { children?: StoreCategory[] };

type ShopSearch = {
  category?: string | undefined;
  color?: string | undefined;
  size?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  availability?: AvailabilityFilter | undefined;
  brand?: string | undefined;
  gender?: string | undefined;
  metal?: string | undefined;
  tag?: ProductTagFilter | undefined;
  spec?: Record<string, string> | undefined;
  sort?: "new" | "price-asc" | "price-desc" | undefined;
};

const SHOP_HERO_IMAGE = "https://hongotheme.myshopify.com/cdn/shop/collections/demo-jewellery-img-04.jpg?v=1661409953";

export const Route = createFileRoute("/shop")({
  validateSearch: (s: Record<string, unknown>): ShopSearch => ({
    category: typeof s["category"] === "string" ? s["category"] : undefined,
    color: typeof s["color"] === "string" ? s["color"] : undefined,
    size: typeof s["size"] === "string" ? s["size"] : undefined,
    min: Number(s["min"]) > 0 ? Number(s["min"]) : undefined,
    max: Number(s["max"]) > 0 ? Number(s["max"]) : undefined,
    availability: s["availability"] === "in" || s["availability"] === "out" ? s["availability"] : undefined,
    brand: typeof s["brand"] === "string" && s["brand"].trim() ? s["brand"] : undefined,
    gender: typeof s["gender"] === "string" && s["gender"].trim() ? s["gender"] : undefined,
    metal: typeof s["metal"] === "string" && s["metal"].trim() ? s["metal"] : undefined,
    tag: typeof s["tag"] === "string" && s["tag"].trim() ? s["tag"] : undefined,
    spec: normalizeSpecSelection(s["spec"]),
    sort: s["sort"] === "price-asc" || s["sort"] === "price-desc" ? s["sort"] : undefined,
  }),
  loaderDeps: ({ search }) => ({ category: search.category }),
  loader: async ({ context, deps }) => {
    try {
      const categories = await context.queryClient.ensureQueryData(categoriesQuery);
      const category = deps.category
        ? (categories.find((item) => item.slug === deps.category) ?? null)
        : null;
      return { categoryName: category?.name ?? null, categoryFound: !deps.category || !!category };
    } catch {
      return { categoryName: null, categoryFound: true };
    }
  },
  head: ({ matches, match, loaderData }) => {
    const storeName = storeNameFromMatches(matches);
    const search = match.search;
    const categoryName = loaderData?.categoryName ?? null;
    return storeSeoHead({
      storeName,
      title: shopSeoTitle(categoryName, search),
      description: shopSeoDescription(categoryName, search),
      path: shopCanonicalPath(search),
      image: SHOP_HERO_IMAGE,
      noIndex: loaderData?.categoryFound === false,
    });
  },
  component: ShopPage,
});

function buildStoreCategoryTree(allCats: StoreCategory[]): StoreCategory[] {
  const map = new Map<string, StoreCategory>();
  allCats.forEach((c) => map.set(c.id, { ...c, children: [] }));
  const roots: StoreCategory[] = [];
  allCats.forEach((c) => {
    const node = map.get(c.id)!;
    if (c.parent_id && map.has(c.parent_id)) {
      map.get(c.parent_id)!.children!.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function CategoryAccordionItem({
  category,
  activeSlug,
  expandedCats,
  onSelect,
  onToggleExpand,
  depth = 0,
}: {
  category: StoreCategory;
  activeSlug: string | undefined;
  expandedCats: Set<string>;
  onSelect: (slug: string) => void;
  onToggleExpand: (id: string, e: React.MouseEvent) => void;
  depth?: number;
}) {
  const hasChildren = category.children && category.children.length > 0;
  const isExpanded = expandedCats.has(category.id);
  const isSelected = activeSlug === category.slug;

  return (
    <li className="space-y-1">
      <div className={cn("flex items-center justify-between", depth > 0 && "border-l border-border/60 pl-3 ml-2")}>
        <button
          type="button"
          onClick={() => onSelect(category.slug)}
          className={cn(
            "text-left transition hover:text-foreground flex-1 py-1 text-[15px]",
            isSelected ? "font-semibold text-foreground underline underline-offset-4" : "text-muted-foreground"
          )}
        >
          {category.name}
        </button>
        {hasChildren && (
          <button
            type="button"
            onClick={(e) => onToggleExpand(category.id, e)}
            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
            aria-label={isExpanded ? "Daralt" : "Genişlet"}
          >
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        )}
      </div>
      {hasChildren && isExpanded && (
        <ul className="space-y-1 pt-1">
          {category.children!.map((child) => (
            <CategoryAccordionItem
              key={child.id}
              category={child}
              activeSlug={activeSlug}
              expandedCats={expandedCats}
              onSelect={onSelect}
              onToggleExpand={onToggleExpand}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function ShopPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/shop" });
  const { data: products = [], isLoading } = useQuery(productsQuery);
  const { data: cats = [] } = useQuery(categoriesQuery);
  const { data: specFilters = [] } = useQuery(specFiltersQuery);
  const { data: settings } = useStoreSettings();
  const homepage = useMemo(() => normalizeHomepage(settings?.homepage_config), [settings]);

  const set = (patch: Partial<ShopSearch>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const categoryTree = useMemo(() => buildStoreCategoryTree(cats), [cats]);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!search.category) return;
    const active = cats.find((c) => c.slug === search.category);
    if (!active) return;
    const ancestors = new Set<string>();
    let curr = active;
    while (curr.parent_id) {
      ancestors.add(curr.parent_id);
      const parent = cats.find((c) => c.id === curr.parent_id);
      if (!parent) break;
      curr = parent;
    }
    setExpandedCats((prev) => {
      const next = new Set(prev);
      ancestors.forEach((id) => next.add(id));
      return next;
    });
  }, [search.category, cats]);

  const toggleCategoryExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeCat = cats.find((c) => c.slug === search.category);
  const catIds = useMemo(() => {
    if (!activeCat) return null;
    const recursiveSubIds = (parentId: string): string[] => {
      const subs = cats.filter((c) => c.parent_id === parentId);
      return [parentId, ...subs.flatMap((s) => recursiveSubIds(s.id))];
    };
    return new Set(recursiveSubIds(activeCat.id));
  }, [activeCat, cats]);

  // Contextual pool based on active category (used for facet counts)
  const pool = useMemo(() => {
    if (!catIds) return products;
    return products.filter((p) => !!p.category_id && catIds.has(p.category_id));
  }, [products, catIds]);

  // Auto-reset invalid filter selections when category changes
  useEffect(() => {
    const patch: Partial<ShopSearch> = {};
    if (search.brand && !pool.some((p) => p.brand === search.brand)) patch.brand = undefined;
    if (search.gender && !pool.some((p) => p.gender === search.gender)) patch.gender = undefined;
    if (search.metal && !pool.some((p) => p.metal === search.metal)) patch.metal = undefined;
    if (search.color && !pool.some((p) => uniqueColors(p).some((c) => c.name === search.color))) patch.color = undefined;
    if (search.size && !pool.some((p) => uniqueSizes(p).includes(search.size!))) patch.size = undefined;
    if (search.tag && !pool.some((p) => matchesProductTag(p, search.tag!))) patch.tag = undefined;
    if (search.availability) {
      const count = pool.filter((p) => (search.availability === "in" ? isProductInStock(p) : !isProductInStock(p))).length;
      if (count === 0) patch.availability = undefined;
    }
    if (Object.keys(patch).length > 0) {
      set(patch);
    }
  }, [pool, search]);

  // Price range for slider: use ALL products (not just pool) so max reflects global max
  const [priceMin, priceMax] = useMemo(() => {
    const source = products.length > 0 ? products : pool;
    if (source.length === 0) return [0, 1000];
    const prices = source.map((p) => p.base_price);
    const min = Math.floor(Math.min(...prices));
    const max = Math.ceil(Math.max(...prices));
    return [min, Math.max(min + 1, max)];
  }, [products, pool]);

  const priceCeil = priceMax;

  const allColors = useMemo(() => {
    const m = new Map<string, { hex: string; count: number }>();
    pool.forEach((p) => uniqueColors(p).forEach((c) => {
      const cur = m.get(c.name) ?? { hex: c.hex, count: 0 };
      cur.count++;
      m.set(c.name, cur);
    }));
    return [...m].filter(([_, v]) => v.count > 0);
  }, [pool]);

  const allSizes = useMemo(() => {
    const counts = new Map<string, number>();
    pool.forEach((p) => uniqueSizes(p).forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1)));
    return [...counts.entries()].filter(([_, count]) => count > 0).map(([name]) => name).sort((a, b) => a.localeCompare(b, "tr"));
  }, [pool]);

  const sortedValuesWithCounts = (field: "brand" | "gender" | "metal") => {
    const counts = new Map<string, number>();
    pool.forEach((p) => {
      const val = p[field];
      if (val?.trim()) counts.set(val, (counts.get(val) ?? 0) + 1);
    });
    return [...counts.entries()].filter(([_, count]) => count > 0).sort((a, b) => a[0].localeCompare(b[0], "tr"));
  };

  const allBrands = useMemo(() => sortedValuesWithCounts("brand"), [pool]);
  const allGenders = useMemo(() => sortedValuesWithCounts("gender"), [pool]);
  const allMetals = useMemo(() => sortedValuesWithCounts("metal"), [pool]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    pool.forEach((p) => (p.tags ?? []).forEach((t) => {
      if (t?.trim()) counts.set(t, (counts.get(t) ?? 0) + 1);
    }));
    return [...counts.entries()].filter(([_, count]) => count > 0).sort((a, b) => a[0].localeCompare(b[0], "tr"));
  }, [pool]);

  const specGroups = useMemo(() => {
    const facets = buildSpecFacets(pool, specFilters);
    return facets.map((g) => ({
      ...g,
      options: g.options.filter((o) => o.count > 0),
    })).filter((g) => g.options.length > 0);
  }, [pool, specFilters]);

  const toggleSpec = (key: string, value: string) => {
    const next = { ...(search.spec ?? {}) };
    if (next[key] === value) delete next[key];
    else next[key] = value;
    set({ spec: Object.keys(next).length ? next : undefined });
  };

  const list = useMemo(() => {
    const r = filterStoreProducts(products, {
      categoryIds: catIds,
      color: search.color,
      size: search.size,
      min: search.min,
      max: search.max,
      availability: search.availability,
      brand: search.brand,
      gender: search.gender,
      metal: search.metal,
      spec: search.spec,
      tag: search.tag,
    });
    if (search.sort === "price-asc") r.sort((a, b) => a.base_price - b.base_price);
    else if (search.sort === "price-desc") r.sort((a, b) => b.base_price - a.base_price);
    return r;
  }, [products, catIds, search]);

  const hasFilters = !!(search.category || search.color || search.size || search.min || search.max || search.availability || search.brand || search.gender || search.metal || search.tag || (search.spec && Object.keys(search.spec).length > 0));
  
  const [range, setRange] = useState<[number, number]>([search.min ?? priceMin, search.max ?? priceCeil]);
  useEffect(() => { setRange([search.min ?? priceMin, search.max ?? priceCeil]); }, [search.min, search.max, priceMin, priceCeil]);

  const [cols, setCols] = useState(3);
  const [open, setOpen] = useState(false);
  const inCat = (p: StoreProduct) => !catIds || (!!p.category_id && catIds.has(p.category_id));
  const countColor = (n: string) => pool.filter((p) => p.variants.some((v) => v.attributes["Renk"] === n || v.color_name === n)).length;
  const countSize = (n: string) => pool.filter((p) => p.variants.some((v) => Object.values(v.attributes).includes(n) || v.size === n)).length;
  const inStockCount = pool.filter((p) => isProductInStock(p)).length;
  const outOfStockCount = pool.filter((p) => !isProductInStock(p)).length;
  const countTag = (tag: ProductTagFilter) => pool.filter((p) => matchesProductTag(p, tag)).length;
  const countField = (field: "brand" | "gender" | "metal", value: string) => pool.filter((p) => p[field] === value).length;
  const popularProducts = useMemo(() => pool.sort((a, b) => Number(b.is_featured) - Number(a.is_featured)).slice(0, 8), [pool]);
  const pad = (n: number) => `(${String(n).padStart(2, "0")})`;
  const gridCls = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-3 xl:grid-cols-4", 5: "md:grid-cols-3 xl:grid-cols-5" }[cols];

  const defaultAccordionValues = useMemo(() => {
    const vals = ["collection", "price"];
    if (allBrands.length > 0) vals.push("brand");
    if (search.brand) vals.push("brand");
    if (search.availability && (inStockCount > 0 || outOfStockCount > 0)) vals.push("availability");
    if (allGenders.length > 0 && search.gender) vals.push("gender");
    if (allMetals.length > 0 && search.metal) vals.push("metal");
    if (allColors.length > 0 && search.color) vals.push("color");
    if (allSizes.length > 0 && search.size) vals.push("size");
    if (search.tag) vals.push("tag");
    specGroups.forEach((g) => {
      if (search.spec?.[g.key]) vals.push(`spec-${g.key}`);
    });
    return [...new Set(vals)];
  }, [search, allBrands, allGenders, allMetals, allColors, allSizes, specGroups, inStockCount, outOfStockCount]);

  const filters = (
    <Accordion type="multiple" defaultValue={defaultAccordionValues} className="w-full">
      <AccordionItem value="collection">
        <AccordionTrigger className="text-[17px] font-medium py-3">Koleksiyon</AccordionTrigger>
        <AccordionContent>
          <ul className="space-y-2 text-[15px] pt-1">
            <li>
              <button
                type="button"
                onClick={() => set({ category: undefined })}
                className={cn(
                  "text-left transition hover:text-foreground py-1",
                  !search.category ? "font-semibold text-foreground underline underline-offset-4" : "text-muted-foreground"
                )}
              >
                Tüm ürünler
              </button>
            </li>
            {categoryTree.map((category) => (
              <CategoryAccordionItem
                key={category.id}
                category={category}
                activeSlug={search.category}
                expandedCats={expandedCats}
                onSelect={(slug) => set({ category: slug })}
                onToggleExpand={toggleCategoryExpand}
              />
            ))}
          </ul>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="price">
        <AccordionTrigger className="text-[17px] font-medium py-3">Fiyat</AccordionTrigger>
        <AccordionContent className="pt-2">
          <Slider min={priceMin} max={priceCeil} step={10} value={range} onValueChange={(v) => setRange([v[0] ?? priceMin, v[1] ?? priceCeil])}
            onValueCommit={(v) => set({ min: (v[0] ?? priceMin) <= priceMin ? undefined : v[0], max: (v[1] ?? priceCeil) >= priceCeil ? undefined : v[1] })} className="px-1.5" />
          <p className="mt-4 text-[15px] text-muted-foreground">Fiyat: <span className="text-foreground">{formatTRY(range[0])} – {formatTRY(range[1])}</span></p>
        </AccordionContent>
      </AccordionItem>

      {allBrands.length > 0 && (
        <AccordionItem value="brand">
          <AccordionTrigger className="text-[17px] font-medium py-3">Marka</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={allBrands}
              renderItem={([val, cnt]) => (
                <li key={val}>
                  <RadioFacet label={val} count={cnt} selected={search.brand === val} onClick={() => set({ brand: search.brand === val ? undefined : val })} />
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      )}

      {(inStockCount > 0 || outOfStockCount > 0) && (
        <AccordionItem value="availability">
          <AccordionTrigger className="text-[17px] font-medium py-3">Stok durumu</AccordionTrigger>
          <AccordionContent>
            <ul className="space-y-2.5 pt-1">
              {inStockCount > 0 && <AvailabilityRow label="Stokta var" value="in" selected={search.availability} count={inStockCount} onSelect={(value) => set({ availability: search.availability === value ? undefined : value })} />}
              {outOfStockCount > 0 && <AvailabilityRow label="Stokta yok" value="out" selected={search.availability} count={outOfStockCount} onSelect={(value) => set({ availability: search.availability === value ? undefined : value })} />}
            </ul>
          </AccordionContent>
        </AccordionItem>
      )}

      {allGenders.length > 0 && (
        <AccordionItem value="gender">
          <AccordionTrigger className="text-[17px] font-medium py-3">Hedef Kitle</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={allGenders}
              renderItem={([val, cnt]) => (
                <li key={val}>
                  <RadioFacet label={val} count={cnt} selected={search.gender === val} onClick={() => set({ gender: search.gender === val ? undefined : val })} />
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      )}

      {allMetals.length > 0 && (
        <AccordionItem value="metal">
          <AccordionTrigger className="text-[17px] font-medium py-3">Metal / Malzeme</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={allMetals}
              renderItem={([val, cnt]) => (
                <li key={val}>
                  <RadioFacet label={val} count={cnt} selected={search.metal === val} onClick={() => set({ metal: search.metal === val ? undefined : val })} />
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      )}

      {specGroups.map((group) => (
        <AccordionItem key={group.key} value={`spec-${group.key}`}>
          <AccordionTrigger className="text-[17px] font-medium py-3">{group.label}</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={group.options}
              renderItem={(option) => (
                <li key={option.value}>
                  <RadioFacet label={option.value} count={option.count} selected={search.spec?.[group.key] === option.value} onClick={() => toggleSpec(group.key, option.value)} />
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      ))}

      {allColors.length > 0 && (
        <AccordionItem value="color">
          <AccordionTrigger className="text-[17px] font-medium py-3">Renk</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={allColors}
              renderItem={([name, { hex, count }]) => (
                <li key={name}>
                  <button type="button" aria-pressed={search.color === name} onClick={() => set({ color: search.color === name ? undefined : name })} className="group flex w-full items-center gap-3 text-[15px] py-1">
                    <span className={cn("h-[18px] w-[18px] shrink-0 rounded-full border p-0.5", search.color === name ? "border-foreground" : "border-border")}><span className="block h-full w-full rounded-full" style={{ backgroundColor: hex }} /></span>
                    <span className={cn("min-w-0 flex-1 text-left group-hover:text-foreground", search.color === name ? "text-foreground" : "text-muted-foreground")}>{name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{pad(count)}</span>
                  </button>
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      )}

      {allSizes.length > 0 && (
        <AccordionItem value="size">
          <AccordionTrigger className="text-[17px] font-medium py-3">Seçenek</AccordionTrigger>
          <AccordionContent>
            <CompactList
              items={allSizes}
              renderItem={(name) => (
                <li key={name}>
                  <RadioFacet label={name} count={countSize(name)} selected={search.size === name} onClick={() => set({ size: search.size === name ? undefined : name })} />
                </li>
              )}
            />
          </AccordionContent>
        </AccordionItem>
      )}

      {(allTags.length > 0 || countTag("sale") > 0 || countTag("featured") > 0) && (
        <AccordionItem value="tag">
          <AccordionTrigger className="text-[17px] font-medium py-3">Etiket</AccordionTrigger>
          <AccordionContent className="pt-2">
            <div className="flex flex-wrap gap-2">
              {countTag("sale") > 0 && <TagButton label="İndirimli" count={countTag("sale")} selected={search.tag === "sale"} onClick={() => set({ tag: search.tag === "sale" ? undefined : "sale" })} />}
              {countTag("featured") > 0 && <TagButton label="Öne çıkan" count={countTag("featured")} selected={search.tag === "featured"} onClick={() => set({ tag: search.tag === "featured" ? undefined : "featured" })} />}
              {allTags.map(([tag, cnt]) => cnt > 0 && <TagButton key={tag} label={tag} count={cnt} selected={search.tag === tag} onClick={() => set({ tag: search.tag === tag ? undefined : tag })} />)}
            </div>
          </AccordionContent>
        </AccordionItem>
      )}

      {hasFilters && (
        <div className="py-6"><button onClick={() => navigate({ search: { sort: search.sort }, replace: true })} className="flex items-center gap-1 text-sm underline underline-offset-4"><X className="h-3 w-3" /> Filtreleri temizle</button></div>
      )}
      <PopularProducts products={popularProducts} resetKey={activeCat?.id ?? "all"} />
    </Accordion>
  );

  return (
    <StoreLayout>
      <section className={cn("relative overflow-hidden", homepage.shop_banner_image_url ? "bg-stone" : "bg-stone/50 border-b")}>
        {homepage.shop_banner_image_url && (
          <>
            <img src={homepage.shop_banner_image_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-background/35" />
          </>
        )}
        <div className="container-store relative flex min-h-[260px] flex-col items-center justify-center gap-4 py-14 text-center md:min-h-[300px] md:flex-row md:gap-10 md:text-left">
          <h1 className="text-5xl font-medium tracking-[-0.035em] md:text-6xl">{activeCat?.name ?? homepage.shop_banner_title}</h1>
          <span className="hidden h-14 w-px bg-foreground/20 md:block" />
          <p className="max-w-64 leading-7 text-muted-foreground">{activeCat ? `${activeCat.name} koleksiyonundaki en yeni trend ürünleri keşfedin.` : homepage.shop_banner_subtitle}</p>
        </div>
      </section>
      <div className="container-store grid gap-10 pt-12 lg:grid-cols-[265px_minmax(0,1fr)] lg:gap-16">
        <aside className="hidden min-w-0 lg:block">{filters}</aside>
        <div className="min-w-0">
          <div className="mb-8 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:flex sm:flex-wrap sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild><button className="flex shrink-0 items-center gap-2 border px-3 py-2 text-sm lg:hidden"><SlidersHorizontal className="h-4 w-4" /> Filtrele</button></SheetTrigger>
                <SheetContent side="left" className="w-[320px] overflow-y-auto"><SheetHeader><SheetTitle>Filtrele</SheetTitle></SheetHeader><div className="px-4">{filters}</div></SheetContent>
              </Sheet>
              <p className="truncate text-sm text-muted-foreground">
                {isLoading ? "Ürünler yükleniyor…" : `${list.length} ürün gösteriliyor`}
              </p>
              <div className="hidden gap-2 md:flex">
                {[2, 3, 4, 5].map((n) => (
                  <button key={n} aria-label={`${n} sütun`} aria-pressed={cols === n} onClick={() => setCols(n)} className={cn("flex h-8 w-8 items-center justify-center gap-[2px] border", cols === n ? "border-foreground/40 bg-stone" : "hover:border-foreground/40", n > 3 && "hidden xl:flex")}>
                    {Array.from({ length: n }).map((_, k) => <span key={k} className="h-3 w-[2px] bg-foreground" />)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-sm">
              <span className="hidden text-muted-foreground sm:inline">Sırala:</span>
              <Select value={search.sort ?? "new"} onValueChange={(v) => v && set({ sort: v === "new" ? undefined : (v as ShopSearch["sort"]) })}>
                <SelectTrigger className="h-auto w-auto gap-1 border-0 px-1 shadow-none focus:ring-0"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">En Yeniler</SelectItem>
                  <SelectItem value="price-asc">Fiyat: Artan</SelectItem>
                  <SelectItem value="price-desc">Fiyat: Azalan</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className={cn("grid grid-cols-2 gap-x-6 gap-y-10", gridCls)}>
            {isLoading && Array.from({ length: 8 }).map((_, k) => <div key={k} className="aspect-[3/4] animate-pulse bg-stone" />)}
            {list.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
          {!isLoading && list.length === 0 && <p className="py-20 text-center text-muted-foreground">Bu filtrelere uygun ürün bulunamadı.</p>}
        </div>
      </div>
    </StoreLayout>
  );
}

function FilterBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="py-7"><h3 className="mb-5 text-[17px] font-medium">{title}</h3>{children}</div>;
}

function CompactList({ items, renderItem, limit = 6 }: { items: any[]; renderItem: (item: any, idx: number) => React.ReactNode; limit?: number }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? items : items.slice(0, limit);
  return (
    <div className="space-y-2.5 pt-1">
      <ul className="space-y-2.5">
        {visible.map((item, idx) => renderItem(item, idx))}
      </ul>
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="text-xs font-medium text-primary hover:underline pt-1 block"
        >
          {showAll ? "Daha az göster" : `+ ${items.length - limit} daha fazla göster`}
        </button>
      )}
    </div>
  );
}

function RadioFacet({ label, count, selected, onClick, disabled = false }: { label: string; count: number; selected: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onClick} className="group flex w-full items-center gap-3 text-[15px] disabled:cursor-not-allowed disabled:opacity-40 py-1">
    <span className={cn("grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border", selected ? "border-foreground" : "border-border")}>{selected && <span className="h-2 w-2 rounded-full bg-foreground" />}</span>
    <span className={cn("min-w-0 flex-1 text-left group-hover:text-foreground", selected ? "text-foreground" : "text-muted-foreground")}>{label}</span>
    <span className="shrink-0 text-xs text-muted-foreground">({String(count).padStart(2, "0")})</span>
  </button>;
}

function AvailabilityRow({ label, value, selected, count, onSelect }: { label: string; value: AvailabilityFilter; selected: AvailabilityFilter | undefined; count: number; onSelect: (value: AvailabilityFilter) => void }) {
  return <RadioFacet label={label} count={count} selected={selected === value} disabled={count === 0 && selected !== value} onClick={() => onSelect(value)} />;
}

function TagButton({ label, count, selected, onClick }: { label: string; count: number; selected: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} disabled={count === 0 && !selected} onClick={onClick} className={cn("border px-3 py-1.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-40", selected ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:border-foreground hover:text-foreground")}>{label} <span className="ml-1 opacity-70">({String(count).padStart(2, "0")})</span></button>;
}

function PopularProducts({ products, resetKey }: { products: StoreProduct[]; resetKey: string }) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [resetKey]);
  if (!products.length) return null;
  const active = products[index % products.length]!;
  const discounted = active.compare_at_price !== null && active.compare_at_price > active.base_price;
  const go = (direction: number) => setIndex((current) => (current + direction + products.length) % products.length);
  return <section aria-label="Popüler ürünler" className="py-7">
    <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <h3 className="truncate text-[17px] font-medium">Popüler ürün</h3>
      <div className="flex shrink-0 items-center gap-3">
        <button type="button" aria-label="Önceki popüler ürün" disabled={products.length < 2} onClick={() => go(-1)} className="transition hover:text-muted-foreground disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
        <button type="button" aria-label="Sonraki popüler ürün" disabled={products.length < 2} onClick={() => go(1)} className="transition hover:text-muted-foreground disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
      </div>
    </div>
    <div className="relative aspect-square overflow-hidden bg-[#F7F7F7]">
      <Link to="/product/$slug" params={{ slug: active.slug }} aria-label={active.title} className="block h-full w-full p-4">
        {active.images[0] && <img key={active.id} src={active.images[0]} alt={active.title} loading="lazy" className="h-full w-full object-contain" />}
      </Link>
      {discounted && <span className="absolute left-4 top-4 bg-sale px-2 py-1 text-[10px] font-semibold uppercase text-sale-foreground">İndirim</span>}
    </div>
    <div className="pt-4 text-center">
      <Link to="/product/$slug" params={{ slug: active.slug }} className="line-clamp-2 text-[15px] font-medium leading-6 hover:text-muted-foreground">{active.title}</Link>
      <p className="mt-1 text-[15px]">{formatTRY(active.base_price)} {discounted && <span className="ml-2 text-sm text-muted-foreground line-through">{formatTRY(active.compare_at_price!)}</span>}</p>
    </div>
  </section>;
}
