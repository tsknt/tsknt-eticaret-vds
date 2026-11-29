import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import {
  DEFAULT_EMAIL_TEMPLATES,
  EMAIL_TEMPLATE_KEYS,
  EMAIL_TEMPLATE_LABELS,
  EMAIL_TEMPLATE_VARIABLES,
  joinEmailHtml,
  renderEmailTemplate,
  sampleTemplateValues,
  splitEmailHtml,
  type EmailTemplateKey,
  type EmailTemplateRecord,
  type EmailTemplates,
} from "@/lib/email-templates";
import {
  getEmailTemplatesAdmin,
  saveEmailTemplateAdmin,
  sendTestTemplateEmailAdmin,
} from "@/lib/email.functions";

type EditorMode = "visual" | "html" | "preview";

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function EmailTemplatesPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "email-templates"],
    queryFn: () => getEmailTemplatesAdmin(),
  });
  const [templates, setTemplates] = useState<EmailTemplates>(() => ({ ...DEFAULT_EMAIL_TEMPLATES }));
  const [activeKey, setActiveKey] = useState<EmailTemplateKey>("order_confirmed");
  const [mode, setMode] = useState<EditorMode>("html");
  const [testTo, setTestTo] = useState("");

  useEffect(() => {
    if (data) setTemplates(data);
  }, [data]);

  const current: EmailTemplateRecord = templates[activeKey];
  const { head, body } = useMemo(() => splitEmailHtml(current.html), [current.html]);
  const preview = useMemo(
    () => renderEmailTemplate(current, sampleTemplateValues()),
    [current],
  );

  const update = (patch: Partial<EmailTemplateRecord>) =>
    setTemplates((s) => ({ ...s, [activeKey]: { ...s[activeKey], ...patch } }));

  const insertVariable = (key: string) => {
    update({ html: joinEmailHtml(head, `${body}{{${key}}}`) });
    toast.success(`{{${key}}} eklendi`);
  };

  const save = useMutation({
    mutationFn: () => saveEmailTemplateAdmin({ data: { key: activeKey, ...current } }),
    onSuccess: async () => {
      toast.success("E-posta şablonu kaydedildi");
      await qc.invalidateQueries({ queryKey: ["admin", "email-templates"] });
    },
    onError: (error: unknown) => toast.error(message(error, "Şablon kaydedilemedi")),
  });

  const test = useMutation({
    mutationFn: async () => {
      if (!testTo.trim()) throw new Error("Test e-posta adresi girin");
      const result = await sendTestTemplateEmailAdmin({
        data: { key: activeKey, to: testTo.trim() },
      });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => toast.success("Test e-postası gönderildi; log tablosundan sonucu kontrol edebilirsiniz."),
    onError: (error: unknown) => toast.error(message(error, "Test e-postası gönderilemedi")),
  });

  const reset = () => {
    update({ ...DEFAULT_EMAIL_TEMPLATES[activeKey] });
    toast.info("Varsayılan içerik yüklendi. Kaydetmeyi unutmayın.");
  };

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">E-Posta Şablonları</p>
            <p className="text-xs text-muted-foreground">
              Sipariş yaşam döngüsü e-postalarının konusunu ve içeriğini düzenleyin.
            </p>
          </div>
          {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        <Tabs value={activeKey} onValueChange={(value) => setActiveKey(value as EmailTemplateKey)}>
          <TabsList className="flex-wrap">
            {EMAIL_TEMPLATE_KEYS.map((key) => (
              <TabsTrigger key={key} value={key}>
                {EMAIL_TEMPLATE_LABELS[key]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-md border p-3">
            <span>
              <span className="block text-sm font-medium">Bildirim Aktif</span>
              <span className="block text-xs text-muted-foreground">
                Kapalıysa bu aşamada müşteriye e-posta gönderilmez.
              </span>
            </span>
            <Switch checked={current.enabled} onCheckedChange={(enabled) => update({ enabled })} />
          </label>
          <div className="space-y-2">
            <Label htmlFor={`email-subject-${activeKey}`}>E-Posta Konusu</Label>
            <Input
              id={`email-subject-${activeKey}`}
              value={current.subject}
              onChange={(event) => update({ subject: event.target.value })}
              placeholder="Siparişiniz alındı — #{{order_number}}"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Kullanılabilir Değişkenler</p>
          <div className="flex flex-wrap gap-2">
            {EMAIL_TEMPLATE_VARIABLES.map((variable) => (
              <button
                type="button"
                key={variable.key}
                title={`${variable.label} — içeriğe ekle`}
                onClick={() => insertVariable(variable.key)}
                className="rounded-full border bg-muted/40 px-2.5 py-1 font-mono text-xs transition-colors hover:bg-muted"
              >
                {`{{${variable.key}}}`}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Bir değişkene tıklayarak içeriğin sonuna ekleyebilirsiniz.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">İçerik</p>
          <Tabs value={mode} onValueChange={(value) => setMode(value as EditorMode)}>
            <TabsList>
              <TabsTrigger value="visual">Görsel Editör</TabsTrigger>
              <TabsTrigger value="html">HTML Kodu</TabsTrigger>
              <TabsTrigger value="preview">Canlı Önizleme</TabsTrigger>
            </TabsList>
            <TabsContent value="visual">
              <RichTextEditor
                id={`email-template-${activeKey}`}
                value={body}
                onChange={(html) => update({ html: joinEmailHtml(head, html) })}
                placeholder="E-posta içeriğini düzenleyin…"
                minHeight={300}
              />
            </TabsContent>
            <TabsContent value="html">
              <Textarea
                aria-label="E-posta HTML kodu"
                value={current.html}
                onChange={(event) => update({ html: event.target.value })}
                className="min-h-[320px] font-mono text-xs"
                spellCheck={false}
              />
            </TabsContent>
            <TabsContent value="preview">
              <div className="rounded-md border bg-muted/20 p-3">
                <p className="mb-2 text-xs text-muted-foreground">
                  Önizleme örnek sipariş verileriyle gösterilir.
                </p>
                <iframe
                  title="E-posta önizleme"
                  srcDoc={preview.html}
                  sandbox=""
                  className="h-[460px] w-full rounded-md border bg-white"
                />
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button type="button" onClick={() => save.mutate()} disabled={save.isPending || isLoading}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Kaydet
          </Button>
          <Button type="button" variant="outline" onClick={reset}>
            <RotateCcw className="mr-2 h-4 w-4" /> Varsayılana Sıfırla
          </Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Input
              type="email"
              aria-label="Test e-posta adresi"
              placeholder="test@ornek.com"
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              className="w-56"
            />
            <Button type="button" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
              {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Bu Şablonla Test Maili Gönder
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
