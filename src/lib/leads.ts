// Apoio às telas de leads: cores dos status, telefone e links de contato.

import type { LeadRow, LeadStatusRow } from "@/lib/db/types";

// O banco guarda só o NOME da cor; as classes ficam aqui, escritas por
// inteiro, porque o Tailwind só gera as classes que encontra no código.
export const CORES_DE_STATUS = {
  slate: {
    rotulo: "Cinza",
    bolinha: "bg-slate-400",
    selo: "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  },
  blue: {
    rotulo: "Azul",
    bolinha: "bg-blue-500",
    selo: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300",
  },
  violet: {
    rotulo: "Roxo",
    bolinha: "bg-violet-500",
    selo: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-300",
  },
  amber: {
    rotulo: "Amarelo",
    bolinha: "bg-amber-500",
    selo: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  },
  orange: {
    rotulo: "Laranja",
    bolinha: "bg-orange-500",
    selo: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-300",
  },
  emerald: {
    rotulo: "Verde",
    bolinha: "bg-emerald-500",
    selo: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  },
  rose: {
    rotulo: "Vermelho",
    bolinha: "bg-rose-500",
    selo: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300",
  },
} as const;

export type CorDeStatus = keyof typeof CORES_DE_STATUS;

export function corDoStatus(cor: string | null | undefined) {
  return CORES_DE_STATUS[(cor ?? "slate") as CorDeStatus] ?? CORES_DE_STATUS.slate;
}

/** Lead sem status: acabou de chegar, ninguém mexeu ainda. */
export const STATUS_NOVO = { id: "novo", name: "Novo", color: "slate" } as const;

/** Valor usado no <Select> para "sem status", já que ele não aceita "" nem null. */
export const VALOR_NOVO = "__novo__";

/** Chave de contagem/filtro de um lead: o id do status, ou VALOR_NOVO. */
export const chaveDoStatus = (statusId: string | null, statuses: LeadStatusRow[]) =>
  statusId && statuses.some((s) => s.id === statusId) ? statusId : VALOR_NOVO;

export function nomeDoStatus(statusId: string | null, status: LeadStatusRow[]): string {
  if (!statusId) return STATUS_NOVO.name;
  return status.find((s) => s.id === statusId)?.name ?? STATUS_NOVO.name;
}

/**
 * Telefone guardado só com dígitos -> como se lê no Brasil.
 * "5577999991234" e "77999991234" viram "(77) 99999-1234".
 */
export function formatarTelefone(digitos: string | null): string {
  if (!digitos) return "";
  let d = digitos;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return digitos; // formato que não reconhecemos: mostra como veio
}

/** Link que abre a conversa no WhatsApp. Sem DDI, assume Brasil (55). */
export function linkDoWhatsApp(digitos: string | null): string | null {
  if (!digitos) return null;
  if (digitos.length === 10 || digitos.length === 11) return `https://wa.me/55${digitos}`;
  if (digitos.length >= 12) return `https://wa.me/${digitos}`;
  return null;
}

// ---------------------------------------------------------------------------
// Painel da campanha (admin): os números gerais e por corretor.

type LeadParaResumo = Pick<LeadRow, "broker_id" | "status_id" | "notes" | "created_at" | "updated_at">;

export type ResumoDeLeads = {
  total: number;
  /** Quantos em cada status; a chave é a de `chaveDoStatus` (VALOR_NOVO = "Novo"). */
  porStatus: Map<string, number>;
  /** Leads que já saíram de "Novo". */
  trabalhados: number;
  comNota: number;
  /**
   * A última vez que algum lead mudou depois de chegar (status, nota ou
   * transferência). `null` se ninguém mexeu em nada ainda.
   */
  ultimaMudanca: string | null;
};

export function resumirLeads(leads: LeadParaResumo[], statuses: LeadStatusRow[]): ResumoDeLeads {
  const porStatus = new Map<string, number>();
  let trabalhados = 0;
  let comNota = 0;
  let ultimaMudanca: string | null = null;
  for (const l of leads) {
    const k = chaveDoStatus(l.status_id, statuses);
    porStatus.set(k, (porStatus.get(k) ?? 0) + 1);
    if (k !== VALOR_NOVO) trabalhados++;
    if (l.notes) comNota++;
    // Datas ISO comparam certo como texto.
    if (l.updated_at > l.created_at && (!ultimaMudanca || l.updated_at > ultimaMudanca)) {
      ultimaMudanca = l.updated_at;
    }
  }
  return { total: leads.length, porStatus, trabalhados, comNota, ultimaMudanca };
}

/** Um resumo por corretor, do que tem mais leads para o que tem menos. */
export function resumirPorCorretor(leads: LeadParaResumo[], statuses: LeadStatusRow[]) {
  const grupos = new Map<string, LeadParaResumo[]>();
  for (const l of leads) {
    const g = grupos.get(l.broker_id);
    if (g) g.push(l);
    else grupos.set(l.broker_id, [l]);
  }
  return [...grupos]
    .map(([brokerId, doCorretor]) => ({ brokerId, ...resumirLeads(doCorretor, statuses) }))
    .sort((a, b) => b.total - a.total);
}

/** Parte do todo, em % inteiro (0 quando não há todo). */
export const porcento = (parte: number, todo: number) => (todo ? Math.round((parte / todo) * 100) : 0);
