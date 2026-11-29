import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { settingsQuery } from "@/lib/store-data";
import { normalizeHomepage } from "@/lib/homepage";
import { normalizeHomepageSections, type HomepageSection } from "@/lib/homepage-sections";
import { HomepageSectionBuilder } from "./HomepageSectionBuilder";
import { Button } from "@/components/ui/button";

export function HomepageSectionsPanel() {
  const qc = useQueryClient();
  const { data: settings, isLoading } = useQuery(settingsQuery);
  const [sections, setSections] = useState<HomepageSection[]>([]);
  useEffect(() => {
    if (settings) setSections(normalizeHomepageSections(settings.homepage_sections, normalizeHomepage(settings.homepage_config)));
  }, [settings]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("update_homepage_sections", { _sections: sections as unknown as Json });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ana sayfa bölümleri yayınlandı");
      qc.invalidateQueries({ queryKey: ["store"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <div className="mt-5">
      <div className="mb-4 flex justify-end">
        <Button onClick={() => save.mutate()} disabled={isLoading || save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" />} Bölümleri Kaydet ve Yayınla
        </Button>
      </div>
      <HomepageSectionBuilder sections={sections} onChange={setSections} />
    </div>
  );
}
