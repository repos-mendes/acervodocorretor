import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { db } from "@/lib/db/client";
import { useSession } from "@/lib/session";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LeadStatusSelect, StatusFilterChips } from "@/components/acervo/LeadStatus";
import { LeadNoteInput } from "@/components/acervo/LeadNote";
import { chaveDoStatus, formatarTelefone, linkDoWhatsApp } from "@/lib/leads";
import { somenteDigitos } from "@/lib/planilha";
import { ArrowLeft, Search, MessageCircle, Mail, Users } from "lucide-react";
import { toast } from "sonner";
import type { LeadCampaignRow, LeadRow, LeadStatusRow } from "@/lib/db/types";

export const Route = createFileRoute("/_authenticated/leads/$id")({
  loader: async ({ params }) => {
    // O servidor só devolve a campanha se ela estiver ativa e tiver leads
    // deste corretor; qualquer outra coisa vira "página não encontrada".
    const { data } = await db.from("lead_campaigns").select("*").eq("id", params.id).maybeSingle();
    if (!data) throw notFound();
    return { campanha: data as LeadCampaignRow };
  },
  component: BrokerLeadsPage,
});

const POR_PAGINA = 100;
/** Lista vazia fixa: um `[]` novo a cada render refaria os cálculos à toa. */
const SEM_STATUS: LeadStatusRow[] = [];

function BrokerLeadsPage() {
  const { campanha } = Route.useLoaderData();
  const { data: session } = useSession();
  const userId = session?.userId;
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<string | null>(null);
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  const chave = ["broker-leads", campanha.id, userId];

  const { data: statuses } = useQuery({
    queryKey: ["lead-statuses"],
    queryFn: async () => ((await db.from("lead_statuses").select("*").order("sort_order")).data ?? []) as LeadStatusRow[],
  });

  const { data: leads, isLoading } = useQuery({
    queryKey: chave,
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await db
        .from("leads")
        .select("*")
        .eq("campaign_id", campanha.id)
        .eq("broker_id", userId!)
        .order("created_at");
      return (data ?? []) as LeadRow[];
    },
  });

  const lista = statuses ?? SEM_STATUS;

  const { visiveis, contagem } = useMemo(() => {
    const contagem = new Map<string, number>();
    for (const l of leads ?? []) {
      const k = chaveDoStatus(l.status_id, lista);
      contagem.set(k, (contagem.get(k) ?? 0) + 1);
    }
    const termo = busca.trim().toLowerCase();
    const digitos = somenteDigitos(termo);
    const visiveis = (leads ?? []).filter((l) => {
      if (filtro && chaveDoStatus(l.status_id, lista) !== filtro) return false;
      if (!termo) return true;
      return (
        l.name.toLowerCase().includes(termo) ||
        (l.email ?? "").includes(termo) ||
        (!!digitos && (l.phone ?? "").includes(digitos))
      );
    });
    return { visiveis, contagem };
  }, [leads, lista, busca, filtro]);

  async function mudarStatus(lead: LeadRow, statusId: string | null) {
    // Atualiza a tela na hora e desfaz se o servidor recusar.
    const anterior = qc.getQueryData<LeadRow[]>(chave);
    qc.setQueryData<LeadRow[]>(chave, (old) =>
      (old ?? []).map((l) => (l.id === lead.id ? { ...l, status_id: statusId } : l)),
    );
    const { error } = await db.from("leads").update({ status_id: statusId }).eq("id", lead.id);
    if (error) {
      qc.setQueryData(chave, anterior);
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["broker-lead-campaigns"] });
  }

  async function salvarNota(lead: LeadRow, notes: string | null) {
    const anterior = qc.getQueryData<LeadRow[]>(chave);
    qc.setQueryData<LeadRow[]>(chave, (old) =>
      (old ?? []).map((l) => (l.id === lead.id ? { ...l, notes } : l)),
    );
    const { error } = await db.from("leads").update({ notes }).eq("id", lead.id);
    if (error) {
      qc.setQueryData(chave, anterior);
      toast.error(error.message);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link to="/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Campanhas
        </Link>
        <h1 className="font-display text-3xl font-semibold tracking-tight">{campanha.name}</h1>
        {campanha.description && <p className="mt-1 text-sm text-muted-foreground">{campanha.description}</p>}
      </div>

      {statuses && leads && (
        <StatusFilterChips
          statuses={lista}
          counts={contagem}
          total={leads.length}
          selected={filtro}
          onSelect={(k) => { setFiltro(k); setMostrar(POR_PAGINA); }}
        />
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Buscar por nome, telefone ou e-mail..."
          value={busca}
          onChange={(e) => { setBusca(e.target.value); setMostrar(POR_PAGINA); }}
          className="pl-9"
        />
      </div>

      {isLoading || !userId ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
        </div>
      ) : visiveis.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
          <Users className="h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 font-medium">Nenhum lead encontrado</p>
          <p className="text-sm text-muted-foreground">
            {busca || filtro ? "Tente outra busca ou outro filtro." : "Esta campanha ainda não tem leads para você."}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-secondary/50">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium">Telefone</th>
                  <th className="px-4 py-3 font-medium">E-mail</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Notas</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visiveis.slice(0, mostrar).map((l) => (
                  <LeadLinha
                    key={l.id}
                    lead={l}
                    statuses={lista}
                    onStatus={(s) => mudarStatus(l, s)}
                    onNota={(n) => salvarNota(l, n)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {visiveis.length > mostrar && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setMostrar((n) => n + POR_PAGINA)}>
                Mostrar mais ({visiveis.length - mostrar} restantes)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LeadLinha({ lead, statuses, onStatus, onNota }: {
  lead: LeadRow;
  statuses: LeadStatusRow[];
  onStatus: (statusId: string | null) => void;
  onNota: (nota: string | null) => void;
}) {
  const whatsapp = linkDoWhatsApp(lead.phone);
  return (
    <tr>
      <td className="px-4 py-3 font-medium">{lead.name}</td>
      <td className="px-4 py-3">
        {lead.phone ? (
          <div className="flex items-center gap-2">
            <a href={`tel:+${lead.phone.length <= 11 ? "55" : ""}${lead.phone}`} className="whitespace-nowrap hover:underline">
              {formatarTelefone(lead.phone)}
            </a>
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-emerald-600 hover:bg-emerald-500/10"
                aria-label={`Abrir WhatsApp de ${lead.name}`}
                title="Abrir no WhatsApp"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        {lead.email ? (
          <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:underline">
            <Mail className="h-3.5 w-3.5 shrink-0" /> {lead.email}
          </a>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <LeadStatusSelect value={lead.status_id} statuses={statuses} onChange={onStatus} />
      </td>
      <td className="px-4 py-3">
        <LeadNoteInput value={lead.notes} onSave={onNota} />
      </td>
    </tr>
  );
}
