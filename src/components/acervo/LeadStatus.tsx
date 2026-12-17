import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadStatusRow } from "@/lib/db/types";
import { STATUS_NOVO, VALOR_NOVO, corDoStatus } from "@/lib/leads";
import { cn } from "@/lib/utils";

export function StatusDot({ color, className }: { color: string | null | undefined; className?: string }) {
  return <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", corDoStatus(color).bolinha, className)} />;
}

/** Seletor de status de um lead. "Novo" (sem status) é sempre a primeira opção. */
export function LeadStatusSelect({
  value,
  statuses,
  onChange,
  disabled,
  className,
}: {
  value: string | null;
  statuses: LeadStatusRow[];
  onChange: (statusId: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const atual = statuses.find((s) => s.id === value);
  return (
    <Select
      value={atual ? atual.id : VALOR_NOVO}
      onValueChange={(v) => onChange(v === VALOR_NOVO ? null : v)}
      disabled={disabled}
    >
      <SelectTrigger
        className={cn("h-8 w-[220px] max-w-full text-xs", corDoStatus(atual?.color).selo, className)}
        aria-label="Status do lead"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={VALOR_NOVO}>
          <span className="flex items-center gap-2">
            <StatusDot color={STATUS_NOVO.color} /> {STATUS_NOVO.name}
          </span>
        </SelectItem>
        {statuses.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            <span className="flex items-center gap-2">
              <StatusDot color={s.color} /> {s.name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Contagem por status, que também funciona como filtro: clicar num status
 * mostra só os leads dele; clicar de novo volta para "Todos".
 */
export function StatusFilterChips({
  statuses,
  counts,
  total,
  selected,
  onSelect,
}: {
  statuses: LeadStatusRow[];
  counts: Map<string, number>;
  total: number;
  selected: string | null;
  onSelect: (statusKey: string | null) => void;
}) {
  const chips = [
    { key: null, name: "Todos", color: null as string | null, n: total },
    { key: VALOR_NOVO, name: STATUS_NOVO.name, color: STATUS_NOVO.color as string, n: counts.get(VALOR_NOVO) ?? 0 },
    ...statuses.map((s) => ({ key: s.id, name: s.name, color: s.color as string | null, n: counts.get(s.id) ?? 0 })),
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((c) => {
        const ativo = selected === c.key;
        return (
          <button
            key={c.key ?? "todos"}
            type="button"
            onClick={() => onSelect(ativo ? null : c.key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors",
              ativo ? "border-accent bg-accent/10 text-foreground" : "bg-card text-muted-foreground hover:border-accent/40",
            )}
          >
            {c.color && <StatusDot color={c.color} />}
            {c.name}
            <span className="font-semibold text-foreground">{c.n}</span>
          </button>
        );
      })}
    </div>
  );
}
