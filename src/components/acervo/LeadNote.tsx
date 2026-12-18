import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Mesmo teto do banco (CHECK em migrations/0005_lead_notes.sql). */
export const NOTA_MAX = 500;

/**
 * Campo de nota curta de um lead, editado direto na linha da tabela.
 * Salva ao sair do campo ou apertar Enter; Esc desfaz o que foi digitado.
 */
export function LeadNoteInput({ value, onSave, className }: {
  value: string | null;
  onSave: (nota: string | null) => void;
  className?: string;
}) {
  const [rascunho, setRascunho] = useState(value ?? "");

  // Se a nota mudar por fora (ex.: o servidor recusou e a tela voltou atrás).
  useEffect(() => setRascunho(value ?? ""), [value]);

  function salvar() {
    const nota = rascunho.trim() || null;
    if (nota !== (value ?? null)) onSave(nota);
    else setRascunho(value ?? "");
  }

  return (
    <Input
      value={rascunho}
      maxLength={NOTA_MAX}
      placeholder="Adicionar nota..."
      title={rascunho || undefined}
      aria-label="Nota sobre o lead"
      onChange={(e) => setRascunho(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setRascunho(value ?? "");
          // Sai do campo sem salvar: o valor já voltou ao original.
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      className={cn("h-8 min-w-[180px] text-sm", className)}
    />
  );
}
