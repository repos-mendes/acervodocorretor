import { useMemo } from "react";
import { StatusDot } from "@/components/acervo/LeadStatus";
import { formatDateTime } from "@/lib/format";
import { STATUS_NOVO, VALOR_NOVO, corDoStatus, porcento, resumirLeads, resumirPorCorretor } from "@/lib/leads";
import { cn } from "@/lib/utils";
import { BarChart3 } from "lucide-react";
import type { LeadRow, LeadStatusRow } from "@/lib/db/types";

/**
 * Painel da campanha (só admin): números gerais e por corretor.
 * Tudo é calculado a partir dos leads que a tela já carregou — não há
 * consulta extra ao banco.
 */
export function PainelDaCampanha({ leads, statuses, nomes }: {
  leads: LeadRow[];
  statuses: LeadStatusRow[];
  nomes: Map<string, string>;
}) {
  const geral = useMemo(() => resumirLeads(leads, statuses), [leads, statuses]);
  const corretores = useMemo(() => resumirPorCorretor(leads, statuses), [leads, statuses]);

  // "Novo" primeiro, depois os status na ordem do funil.
  const colunas = useMemo(
    () => [
      { chave: VALOR_NOVO, nome: STATUS_NOVO.name, cor: STATUS_NOVO.color as string },
      ...statuses.map((s) => ({ chave: s.id, nome: s.name, cor: s.color })),
    ],
    [statuses],
  );

  if (!leads.length) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
        <BarChart3 className="h-8 w-8 text-muted-foreground/40" />
        <p className="mt-2 text-sm text-muted-foreground">O painel aparece quando a campanha tiver leads.</p>
      </div>
    );
  }

  const novos = geral.porStatus.get(VALOR_NOVO) ?? 0;

  return (
    <div className="space-y-6">
      {/* Números gerais */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Leads na campanha" valor={geral.total} detalhe={`${corretores.length} ${corretores.length === 1 ? "corretor" : "corretores"}`} />
        <Numero
          rotulo="Trabalhados"
          valor={geral.trabalhados}
          detalhe={`${porcento(geral.trabalhados, geral.total)}% já saíram de "Novo"`}
          progresso={porcento(geral.trabalhados, geral.total)}
        />
        <Numero rotulo='Ainda em "Novo"' valor={novos} detalhe={`${porcento(novos, geral.total)}% sem nenhum status`} />
        <Numero
          rotulo="Com nota"
          valor={geral.comNota}
          detalhe={geral.ultimaMudanca ? `Última mudança: ${formatDateTime(geral.ultimaMudanca)}` : "Nenhuma mudança ainda"}
        />
      </div>

      {/* Por status */}
      <section className="rounded-xl border p-5">
        <h2 className="font-display text-base font-semibold">Por status</h2>
        <p className="text-xs text-muted-foreground">Quantos leads estão em cada etapa, somando todos os corretores.</p>
        <div className="mt-4 space-y-2.5">
          {colunas.map((c) => {
            const n = geral.porStatus.get(c.chave) ?? 0;
            const pct = porcento(n, geral.total);
            return (
              <div key={c.chave} className="grid grid-cols-[minmax(0,11rem)_1fr_5.5rem] items-center gap-3 text-sm" title={`${c.nome}: ${n} (${pct}%)`}>
                <span className="flex min-w-0 items-center gap-2">
                  <StatusDot color={c.cor} />
                  <span className="truncate">{c.nome}</span>
                </span>
                <div className="h-2 overflow-hidden rounded-full bg-secondary">
                  {n > 0 && (
                    <div
                      className={cn("h-full rounded-full", corDoStatus(c.cor).bolinha)}
                      style={{ width: `${Math.max(pct, 1)}%` }}
                    />
                  )}
                </div>
                <span className="text-right tabular-nums">
                  <span className="font-medium">{n}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">{pct}%</span>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Por corretor */}
      <section className="rounded-xl border">
        <div className="p-5 pb-3">
          <h2 className="font-display text-base font-semibold">Por corretor</h2>
          <p className="text-xs text-muted-foreground">
            "Trabalhados" são os leads que já saíram de "Novo". "Última mudança" é a última vez que um lead dele
            mudou de status, ganhou nota ou foi transferido.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-y bg-secondary/50 text-xs">
              <tr className="text-left">
                <th className="px-4 py-2.5 font-medium">Corretor</th>
                <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                {colunas.map((c) => (
                  <th key={c.chave} className="px-3 py-2.5 text-right font-medium" title={c.nome}>
                    <span className="inline-flex max-w-[7.5rem] items-center gap-1.5">
                      <StatusDot color={c.cor} />
                      <span className="truncate">{c.nome}</span>
                    </span>
                  </th>
                ))}
                <th className="px-3 py-2.5 font-medium">Trabalhados</th>
                <th className="px-3 py-2.5 text-right font-medium">Com nota</th>
                <th className="px-4 py-2.5 font-medium">Última mudança</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {corretores.map((r) => (
                <tr key={r.brokerId}>
                  <td className="px-4 py-2.5 font-medium">{nomes.get(r.brokerId) ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums">{r.total}</td>
                  {colunas.map((c) => (
                    <Contagem key={c.chave} n={r.porStatus.get(c.chave) ?? 0} />
                  ))}
                  <td className="px-3 py-2.5">
                    <Trabalhados feitos={r.trabalhados} total={r.total} />
                  </td>
                  <Contagem n={r.comNota} />
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                    {r.ultimaMudanca ? formatDateTime(r.ultimaMudanca) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            {corretores.length > 1 && (
              <tfoot className="border-t bg-secondary/30 font-medium">
                <tr>
                  <td className="px-4 py-2.5">Total</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{geral.total}</td>
                  {colunas.map((c) => (
                    <Contagem key={c.chave} n={geral.porStatus.get(c.chave) ?? 0} />
                  ))}
                  <td className="px-3 py-2.5">
                    <Trabalhados feitos={geral.trabalhados} total={geral.total} />
                  </td>
                  <Contagem n={geral.comNota} />
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs font-normal text-muted-foreground">
                    {geral.ultimaMudanca ? formatDateTime(geral.ultimaMudanca) : "—"}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}

function Numero({ rotulo, valor, detalhe, progresso }: {
  rotulo: string;
  valor: number;
  detalhe: string;
  progresso?: number;
}) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{valor}</p>
      {progresso !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary" style={{ width: `${progresso}%` }} />
        </div>
      )}
      <p className="mt-1.5 text-xs text-muted-foreground">{detalhe}</p>
    </div>
  );
}

/** Número de uma célula; zero fica apagado para os números de verdade saltarem. */
function Contagem({ n }: { n: number }) {
  return (
    <td className={cn("px-3 py-2.5 text-right tabular-nums", n === 0 && "text-muted-foreground/50")}>{n}</td>
  );
}

function Trabalhados({ feitos, total }: { feitos: number; total: number }) {
  const pct = porcento(feitos, total);
  return (
    <div className="flex items-center gap-2" title={`${feitos} de ${total} (${pct}%)`}>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{pct}%</span>
    </div>
  );
}
