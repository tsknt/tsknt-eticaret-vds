import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, MailOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageHeader } from "@/components/admin/ComingSoon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/admin/mesajlar")({ component: MessagesAdmin });

function MessagesAdmin() {
  const { adminRoles } = Route.useRouteContext();
  const canManage = adminRoles.includes("admin");
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-messages"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-messages"] }); qc.invalidateQueries({ queryKey: ["admin-unread-messages"] }); };
  const mark = useMutation({
    mutationFn: async ({ id, is_read }: { id: string; is_read: boolean }) => { const { error } = await supabase.from("contact_messages").update({ is_read }).eq("id", id); if (error) throw error; },
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("contact_messages").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Mesaj silindi"); refresh(); },
  });
  const unread = data.filter((m) => !m.is_read).length;
  return (
    <div className="max-w-4xl">
      <AdminPageHeader title="Gelen Mesajlar" description={`İletişim formundan gelen mesajlar · ${unread} okunmamış${canManage ? "" : " · Salt okunur"}`} />
      {isLoading && <p className="text-sm text-muted-foreground">Yükleniyor…</p>}
      {!isLoading && !data.length && <p className="text-sm text-muted-foreground">Henüz mesaj yok.</p>}
      <div className="space-y-3">
        {data.map((m) => (
          <Card key={m.id} className={`p-4 ${m.is_read ? "opacity-75" : "border-primary"}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-48 flex-1">
                <p className="font-medium">{m.name} {!m.is_read && <Badge className="ml-2">Yeni</Badge>}</p>
                <p className="text-xs text-muted-foreground"><a className="underline" href={`mailto:${m.email}`}>{m.email}</a>{m.phone && ` · ${m.phone}`} · {new Date(m.created_at).toLocaleString("tr-TR")}</p>
                {m.subject && <p className="mt-2 text-sm font-semibold">{m.subject}</p>}
                <p className="mt-1 whitespace-pre-line text-sm">{m.message}</p>
              </div>
              {canManage && <>
                <Button size="sm" variant="outline" onClick={() => mark.mutate({ id: m.id, is_read: !m.is_read })}>{m.is_read ? <><Mail /> Okunmadı yap</> : <><MailOpen /> Okundu</>}</Button>
                <Button size="icon" variant="ghost" aria-label="Sil" onClick={() => confirm("Mesaj silinsin mi?") && del.mutate(m.id)}><Trash2 /></Button>
              </>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
