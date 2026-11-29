import type { LucideIcon } from "lucide-react";

export function AdminPageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

export function ComingSoon({ title, description, icon: Icon }: { title: string; description: string; icon: LucideIcon }) {
  return (
    <div>
      <AdminPageHeader title={title} description={description} />
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card py-20 text-center">
        <div className="mb-4 rounded-full bg-accent p-4 text-accent-foreground">
          <Icon className="h-6 w-6" />
        </div>
        <p className="font-medium">Bu bölüm bir sonraki adımda hazırlanacak</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">Veritabanı hazır; yönetim ekranı yakında eklenecek.</p>
      </div>
    </div>
  );
}
