import { useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Plus } from "lucide-react";

/** Mesmo teto do banco (CHECK em migrations/0005_lead_notes.sql). */
export const NOTA_MAX = 500;

/** O "papel" do post-it: amarelo claro, letra pequena, sombra leve. */
const PAPEL =
  "bg-yellow-100 text-yellow-950 shadow-sm ring-1 ring-yellow-300/60 " +
  "dark:bg-yellow-200/90 dark:text-yellow-950";

/**
 * Nota curta de um lead, no estilo post-it.
 *
 * Na tabela aparece como um bilhetinho amarelo (ou "+ Nota", se vazio).
 * Clicar abre o bilhete para escrever. Salva ao fechar (clicar fora ou em
 * "Pronto", ou Ctrl+Enter); Esc fecha sem salvar.
 */
export function LeadNoteInput({ value, onSave, className }: {
  value: string | null;
  onSave: (nota: string | null) => void;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState(value ?? "");
  // Esc fecha o bilhete sem salvar; qualquer outra forma de fechar salva.
  const descartar = useRef(false);

  function abrirOuFechar(abrir: boolean) {
    if (abrir) {
      setRascunho(value ?? "");
      descartar.current = false;
    } else if (!descartar.current) {
      const nota = rascunho.trim() || null;
      if (nota !== (value ?? null)) onSave(nota);
    }
    setAberto(abrir);
  }

  return (
    <Popover open={aberto} onOpenChange={abrirOuFechar}>
      <PopoverTrigger asChild>
        {value ? (
          <button
            type="button"
            title={value}
            aria-label="Editar nota do lead"
            className={cn(
              PAPEL,
              "block w-full max-w-[220px] -rotate-1 rounded-sm px-2 py-1.5 text-left text-[11px] leading-snug",
              "transition hover:rotate-0 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500",
              className,
            )}
          >
            <span className="line-clamp-2 whitespace-pre-line break-words">{value}</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label="Adicionar nota ao lead"
            className={cn(
              "inline-flex items-center gap-1 rounded-sm border border-dashed border-muted-foreground/30 px-2 py-1",
              "text-[11px] text-muted-foreground transition hover:border-yellow-400 hover:bg-yellow-50 hover:text-yellow-900",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500",
              className,
            )}
          >
            <Plus className="h-3 w-3" /> Nota
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(PAPEL, "w-64 rounded-sm border-0 p-3")}
        onEscapeKeyDown={() => (descartar.current = true)}
      >
        <textarea
          autoFocus
          value={rascunho}
          maxLength={NOTA_MAX}
          rows={5}
          placeholder="Anote algo sobre este lead..."
          aria-label="Nota sobre o lead"
          onChange={(e) => setRascunho(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) abrirOuFechar(false);
          }}
          className="w-full resize-none bg-transparent text-xs leading-relaxed text-yellow-950 placeholder:text-yellow-900/50 focus:outline-none"
        />
        <div className="mt-1 flex items-center justify-between text-[10px] text-yellow-900/70">
          <span>{rascunho.length}/{NOTA_MAX}</span>
          <button
            type="button"
            onClick={() => abrirOuFechar(false)}
            className="rounded-sm px-2 py-0.5 font-medium text-yellow-950 hover:bg-yellow-300/50"
          >
            Pronto
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
