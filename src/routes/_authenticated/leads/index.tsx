import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db/client";
import { useSession } from "@/lib/session";
import { Skeleton } from "@/components/ui/skeleton";
import { Megaphone, ChevronRight, Users } from "lucide-react";
import type { LeadCampaignRow, LeadRow } from "@/lib/db/types";

export const Route = createFileRoute("/_authenticated/leads/")({
  component: BrokerCampaignsPage,
});

type Resumo = LeadCampaignRow & { total: number; novos: number };

function BrokerCampaignsPage() {
  const { data: session } = useSession();
  const userId = session?.userId;

  const { data: campanhas, isLoading } = useQuery({
    queryKey: ["broker-lead-campaigns", userId],
    enabled: !!userId,
    queryFn: async (): Promise<Resumo[]> => {
      const [{ data: camps }, { data: leads }] = await Promise.all([
        db.from("lead_campaigns").select("*").eq("is_active", true).order("created_at", { ascending: false }),
        // O servidor já limita o corretor aos próprios leads; o filtro abaixo
        // vale para o admin, que enxergaria os leads de todo mundo.
        db.from("leads").select("campaign_id, status_id").eq("broker_id", userId!),
      ]);
      const porCampanha = new Map<string, { total: number; novos: number }>();
      for (const l of (leads ?? []) as Pick<LeadRow, "campaign_id" | "status_id">[]) {
        const c = porCampanha.get(l.campaign_id) ?? { total: 0, novos: 0 };
        c.total++;
        if (!l.status_id) c.novos++;
        porCampanha.set(l.campaign_id, c);
      }
      return ((camps ?? []) as LeadCampaignRow[])
        .filter((c) => porCampanha.has(c.id))
        .map((c) => ({ ...c, ...porCampanha.get(c.id)! }));
    },
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Campanhas de leads</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Escolha uma campanha para ver seus leads e atualizar o andamento de cada um.
        </p>
      </div>

      {isLoading || !userId ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : !campanhas?.length ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
          <Megaphone className="h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 font-medium">Nenhuma campanha por enquanto</p>
          <p className="text-sm text-muted-foreground">
            Quando a administração enviar leads para você, as campanhas aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {campanhas.map((c) => (
            <Link
              key={c.id}
              to="/leads/$id"
              params={{ id: c.id }}
              className="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-all hover:border-accent/40 hover:shadow-md"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent">
                <Megaphone className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-base font-semibold">{c.name}</h2>
                {c.description && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">{c.description}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" /> {c.total} {c.total === 1 ? "lead" : "leads"}
                  </span>
                  {c.novos > 0 && (
                    <span className="rounded-full bg-accent/10 px-2 py-0.5 font-medium text-accent">
                      {c.novos} {c.novos === 1 ? "novo" : "novos"}
                    </span>
                  )}
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
