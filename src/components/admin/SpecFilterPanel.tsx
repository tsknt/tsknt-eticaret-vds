import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { detectSpecKeys } from "@/lib/spec-filters";

type SpecSourceProduct = { is_active: boolean; specifications: unknown };

export function SpecFilterPanel({ products }: { products: SpecSourceProduct[] }) {
  const qc = useQueryClient();
  const detected = useMemo(
    () => detectSpecKeys(products.filter((product) => product.is_active)),
    [products],
  );
  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["admin-spec-filters"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_spec_filters")
        .select("spec_key,label,is_visible");
      if (error) throw error;
      return data;
    },
  });
  const byKey = useMemo(
    () => new Map(settings.map((setting) => [setting.spec_key, setting])),
    [settings],
  );
  const toggle = useMutation({
    mutationFn: async ({
      key,
      label,
      isVisible,
    }: {
      key: string;
      label: string;
      isVisible: boolean;
    }) => {
      const { error } = await supabase
        .from("product_spec_filters")
        .upsert({ spec_key: key, label, is_visible: isVisible }, { onConflict: "spec_key" });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-spec-filters"] });
      qc.invalidateQueries({ queryKey: ["store", "spec-filters"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SlidersHorizontal className="h-4 w-4" /> Vitrin Özellik Filtreleri
        </CardTitle>
        <CardDescription>
          Aktif ürünlerin teknik özelliklerinden otomatik algılanır. Kapalı gruplar /shop filtre
          panelinde gösterilmez.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
        {!isLoading && detected.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Aktif ürünlerde henüz teknik özellik yok. Ürün formundaki "Teknik Özellikler" alanından
            ekleyebilirsiniz.
          </p>
        )}
        {detected.length > 0 && (
          <ul className="grid max-h-64 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {detected.map((spec) => {
              const setting = byKey.get(spec.key);
              return (
                <li
                  key={spec.key}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{setting?.label ?? spec.key}</p>
                    <p className="text-xs text-muted-foreground">
                      {spec.productCount} ürün · {spec.valueCount} değer
                    </p>
                  </div>
                  <Switch
                    checked={setting?.is_visible ?? true}
                    aria-label={`${spec.key} filtresini vitrinde göster`}
                    disabled={toggle.isPending}
                    onCheckedChange={(checked) =>
                      toggle.mutate({
                        key: spec.key,
                        label: setting?.label ?? spec.key,
                        isVisible: checked,
                      })
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
