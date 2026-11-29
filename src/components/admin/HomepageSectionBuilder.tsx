import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { categoriesQuery } from "@/lib/store-data";
import {
  createHomepageSection,
  HOMEPAGE_SECTION_LABELS,
  HOMEPAGE_SECTION_TYPES,
  moveHomepageSection,
  type HomepageSection,
  type HomepageSectionType,
} from "@/lib/homepage-sections";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";

const BANNER_TYPES = new Set<HomepageSectionType>([
  "hero_slider",
  "category_grid",
  "dual_banner",
  "wide_banner",
  "brand_strip",
  "deal_of_day",
]);
const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `section-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function HomepageSectionBuilder({
  sections,
  onChange,
}: {
  sections: HomepageSection[];
  onChange: (sections: HomepageSection[]) => void;
}) {
  const { data: categories = [] } = useQuery(categoriesQuery);
  const [newType, setNewType] = useState<HomepageSectionType>("product_carousel");
  const update = (id: string, patch: Partial<HomepageSection>) =>
    onChange(sections.map((section) => (section.id === id ? { ...section, ...patch } : section)));
  const duplicate = (section: HomepageSection, index: number) => {
    const copy = {
      ...section,
      id: newId(),
      title: section.title ? `${section.title} (Kopya)` : "",
    };
    onChange([...sections.slice(0, index + 1), copy, ...sections.slice(index + 1)]);
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl space-y-1">
            <h2 className="text-lg font-semibold">Ana Sayfa Bölüm Sıralayıcı</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Blokları yukarı-aşağı taşıyın, aynı türden birden fazla ekleyin ve her bloğun
              içeriğini bağımsız belirleyin. Banner görsellerini{" "}
              <Link
                to="/admin/vitrin"
                className="font-medium text-foreground underline underline-offset-4"
              >
                Vitrin Yönetimi
              </Link>{" "}
              sayfasından düzenleyebilirsiniz.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-52 space-y-2">
              <Label>Eklenecek bölüm</Label>
              <Select
                value={newType}
                onValueChange={(value) => setNewType(value as HomepageSectionType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOMEPAGE_SECTION_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {HOMEPAGE_SECTION_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={() => onChange([...sections, createHomepageSection(newType, newId())])}
            >
              <Plus /> Bölüm Ekle
            </Button>
          </div>
        </CardContent>
      </Card>

      {sections.length === 0 && (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Ana sayfada bölüm yok. Yukarıdan yeni bir bölüm ekleyin.
        </Card>
      )}
      <div className="space-y-3">
        {sections.map((section, index) => (
          <Card key={section.id} data-section-id={section.id}>
            <CardContent className="p-5">
              <div className="flex flex-wrap items-center gap-3 border-b pb-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-sm font-semibold">
                  {index + 1}
                </span>
                <div className="min-w-40 flex-1">
                  <p className="font-semibold">{HOMEPAGE_SECTION_LABELS[section.type]}</p>
                  <p className="text-xs text-muted-foreground">
                    {section.title || "Başlık belirlenmedi"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`${index + 1}. bölümü yukarı taşı`}
                    disabled={index === 0}
                    onClick={() => onChange(moveHomepageSection(sections, section.id, -1))}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`${index + 1}. bölümü aşağı taşı`}
                    disabled={index === sections.length - 1}
                    onClick={() => onChange(moveHomepageSection(sections, section.id, 1))}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${index + 1}. bölümü çoğalt`}
                    onClick={() => duplicate(section, index)}
                  >
                    <Copy />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${index + 1}. bölümü sil`}
                    onClick={() => onChange(sections.filter((entry) => entry.id !== section.id))}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-2">
                  <Label htmlFor={`section-title-${section.id}`}>Bölüm Başlığı</Label>
                  <Input
                    id={`section-title-${section.id}`}
                    value={section.title}
                    onChange={(event) => update(section.id, { title: event.target.value })}
                    placeholder="İsteğe bağlı"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`section-subtitle-${section.id}`}>Alt Başlık</Label>
                  <Input
                    id={`section-subtitle-${section.id}`}
                    value={section.subtitle}
                    onChange={(event) => update(section.id, { subtitle: event.target.value })}
                    placeholder="İsteğe bağlı"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Hedef Kategori</Label>
                  <Select
                    value={section.categoryId ?? "all"}
                    onValueChange={(value) =>
                      update(section.id, { categoryId: value === "all" ? null : value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tüm kategoriler</SelectItem>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.parent_id ? "— " : ""}
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`section-count-${section.id}`}>Ürün Sayısı</Label>
                  <Input
                    id={`section-count-${section.id}`}
                    type="number"
                    min={1}
                    max={24}
                    value={section.productCount}
                    onChange={(event) =>
                      update(section.id, {
                        productCount: Math.min(24, Math.max(1, Number(event.target.value) || 1)),
                      })
                    }
                  />
                </div>
                {BANNER_TYPES.has(section.type) && (
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor={`section-banner-${section.id}`}>Banner Grubu</Label>
                    <Input
                      id={`section-banner-${section.id}`}
                      value={section.bannerSection}
                      onChange={(event) =>
                        update(section.id, { bannerSection: event.target.value })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Vitrin Yönetimi'ndeki kayıtların section değeriyle eşleşir.
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
