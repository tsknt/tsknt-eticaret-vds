import { createFileRoute } from "@tanstack/react-router";

// External cron/automation entry point: POST with "Authorization: Bearer $LOVABLE_CRON_SECRET".
// Body: { "supplierId": "uuid" } for one supplier, or empty/{} to sync every active supplier.
export const Route = createFileRoute("/api/public/supplier-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        let body: { supplierId?: unknown } = {};
        try {
          body = (await request.json()) as { supplierId?: unknown };
        } catch {
          // empty body = sync all active suppliers
        }
        const supplierId = typeof body.supplierId === "string" ? body.supplierId : undefined;
        if (supplierId && !/^[0-9a-f-]{36}$/i.test(supplierId)) {
          return Response.json({ ok: false, error: "Geçersiz supplierId" }, { status: 400 });
        }

        try {
          const { syncAllActiveSuppliers, syncSupplierById } =
            await import("@/lib/xml-sync.server");
          if (supplierId) {
            const result = await syncSupplierById(supplierId);
            return Response.json({ ok: true, result });
          }
          const runs = await syncAllActiveSuppliers();
          return Response.json({ ok: runs.every((run) => run.ok), runs });
        } catch (error) {
          return Response.json(
            {
              ok: false,
              error: error instanceof Error ? error.message : "Senkronizasyon başarısız",
            },
            { status: 500 },
          );
        }
      },
    },
  },
});
