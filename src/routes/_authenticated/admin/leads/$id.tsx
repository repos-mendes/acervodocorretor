import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { db } from "@/lib/db/client";
import { importarLeadsFn } from "@/lib/db/leads-fn";
import { LIMITE_POR_IMPORTACAO } from "@/lib/db/leads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { LeadStatusSelect, StatusFilterChips } from "@/components/acervo/LeadStatus";
import { ErroDePlanilha, extrairLeads, lerPlanilha, somenteDigitos, type LeituraDeLeads } from "@/lib/planilha";
import { chaveDoStatus, formatarTelefone } from "@/lib/leads";
import { formatDate } from "@/lib/format";
import { ArrowLeft, Upload, Trash2, Search, FileSpreadsheet, Loader2, Download, AlertTriangle, Users } from "lucide-react";
import { toast } from "sonner";
import type { LeadCampaignRow, LeadRow, LeadStatusRow, ProfileRow } from "@/lib/db/types";

export const Route = createFileRoute("/_authenticated/admin/leads/$id")({
  loader: async ({ params }) => {
    const { data } = await db.from("lead_campaigns").select("*").eq("id", params.id).maybeSingle();
    if (!data) throw notFound();
    return { campanha: data as LeadCampaignRow };
  },
  component: AdminCampaignPage,
});

const POR_PAGINA = 100;
/** Lista vazia fixa: um `[]` novo a cada render refaria os cálculos à toa. */
const SEM_STATUS: LeadStatusRow[] = [];
const TODOS = "__todos__";

type Corretor = Pick<ProfileRow, "id" | "full_name" | "status">;

function useCorretores() {
  return useQuery({
    queryKey: ["admin-brokers"],
    queryFn: async (): Promise<Corretor[]> => {
      const [{ data: perfis }, { data: papeis }] = await Promise.all([
        db.from("profiles").select("id, full_name, status").order("full_name"),
        db.from("user_roles").select("user_id, role").eq("role", "corretor"),
      ]);
      const ids = new Set((papeis ?? []).map((r: { user_id: string }) => r.user_id));
      return ((perfis ?? []) as Corretor[]).filter((p) => ids.has(p.id));
    },
  });
}

function AdminCampaignPage() {
  const { campanha } = Route.useLoaderData();
  const qc = useQueryClient();
  const [importOpen, setImportOpen] = useState(false);
  const [corretor, setCorretor] = useState<string>(TODOS);
  const [filtro, setFiltro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  const chave = ["admin-leads", campanha.id];
  const { data: corretores } = useCorretores();
  const { data: statuses } = useQuery({
    queryKey: ["lead-statuses"],
    queryFn: async () => ((await db.from("lead_statuses").select("*").order("sort_order")).data ?? []) as LeadStatusRow[],
  });
  const { data: leads, isLoading } = useQuery({
    queryKey: chave,
    queryFn: async () =>
      ((await db.from("leads").select("*").eq("campaign_id", campanha.id).order("created_at")).data ?? []) as LeadRow[],
  });

  const lista = statuses ?? SEM_STATUS;
  const nomes = useMemo(() => new Map((corretores ?? []).map((c) => [c.id, c.full_name || "Sem nome"])), [corretores]);

  // Quantos leads cada corretor tem nesta campanha (para o seletor).
  const porCorretor = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of leads ?? []) m.set(l.broker_id, (m.get(l.broker_id) ?? 0) + 1);
    return m;
  }, [leads]);

  const { visiveis, contagem, doCorretor } = useMemo(() => {
    const doCorretor = (leads ?? []).filter((l) => corretor === TODOS || l.broker_id === corretor);
    const contagem = new Map<string, number>();
    for (const l of doCorretor) {
      const k = chaveDoStatus(l.status_id, lista);
      contagem.set(k, (contagem.get(k) ?? 0) + 1);
    }
    const termo = busca.trim().toLowerCase();
    const digitos = somenteDigitos(termo);
    const visiveis = doCorretor.filter((l) => {
      if (filtro && chaveDoStatus(l.status_id, lista) !== filtro) return false;
      if (!termo) return true;
      return (
        l.name.toLowerCase().includes(termo) ||
        (l.email ?? "").includes(termo) ||
        (!!digitos && (l.phone ?? "").includes(digitos))
      );
    });
    return { visiveis, contagem, doCorretor };
  }, [leads, lista, corretor, filtro, busca]);

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: chave });
    qc.invalidateQueries({ queryKey: ["admin-lead-campaigns"] });
    qc.invalidateQueries({ queryKey: ["admin-lead-statuses"] });
  };

  async function mudarStatus(lead: LeadRow, statusId: string | null) {
    const anterior = qc.getQueryData<LeadRow[]>(chave);
    qc.setQueryData<LeadRow[]>(chave, (old) =>
      (old ?? []).map((l) => (l.id === lead.id ? { ...l, status_id: statusId } : l)),
    );
    const { error } = await db.from("leads").update({ status_id: statusId }).eq("id", lead.id);
    if (error) {
      qc.setQueryData(chave, anterior);
      return toast.error(error.message);
    }
    qc.invalidateQueries({ queryKey: ["admin-lead-statuses"] });
  }

  async function removerLead(lead: LeadRow) {
    if (!confirm(`Excluir o lead "${lead.name}"?`)) return;
    const { error } = await db.from("leads").delete().eq("id", lead.id);
    if (error) return toast.error(error.message);
    toast.success("Lead excluído.");
    atualizar();
  }

  async function removerDoCorretor() {
    if (corretor === TODOS) return;
    const n = porCorretor.get(corretor) ?? 0;
    const nome = nomes.get(corretor) ?? "este corretor";
    if (
      !confirm(
        `Excluir os ${n} leads de ${nome} nesta campanha?\n\n` +
          `Os status que ${nome} marcou também serão perdidos. Isso não pode ser desfeito.`,
      )
    ) return;
    const { error } = await db.from("leads").delete().eq("campaign_id", campanha.id).eq("broker_id", corretor);
    if (error) return toast.error(error.message);
    toast.success(`Leads de ${nome} excluídos.`);
    setCorretor(TODOS);
    atualizar();
  }

  // Corretores que aparecem no filtro: os que têm leads aqui.
  const corretoresComLeads = (corretores ?? []).filter((c) => porCorretor.has(c.id));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link to="/admin/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Campanhas
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-3xl font-semibold">{campanha.name}</h1>
              {!campanha.is_active && <Badge variant="secondary">inativa</Badge>}
            </div>
            {campanha.description && <p className="mt-1 text-sm text-muted-foreground">{campanha.description}</p>}
          </div>
          <Button onClick={() => setImportOpen(true)}>
            <Upload className="mr-2 h-4 w-4" /> Importar planilha
          </Button>
        </div>
      </div>

      {!isLoading && !leads?.length ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
          <FileSpreadsheet className="h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 font-medium">Nenhum lead nesta campanha</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Clique em "Importar planilha", escolha o corretor e envie o arquivo com os leads dele.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Select value={corretor} onValueChange={(v) => { setCorretor(v); setMostrar(POR_PAGINA); }}>
              <SelectTrigger className="w-[260px] max-w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos os corretores ({leads?.length ?? 0})</SelectItem>
                {corretoresComLeads.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.full_name || "Sem nome"} ({porCorretor.get(c.id)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {corretor !== TODOS && (
              <Button variant="ghost" size="sm" className="text-destructive" onClick={removerDoCorretor}>
                <Trash2 className="mr-2 h-4 w-4" /> Excluir leads deste corretor
              </Button>
            )}
          </div>

          {statuses && (
            <StatusFilterChips
              statuses={lista}
              counts={contagem}
              total={doCorretor.length}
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

          {visiveis.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
              <Users className="h-8 w-8 text-muted-foreground/40" />
              <p className="mt-2 text-sm text-muted-foreground">Nenhum lead com esse filtro.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-secondary/50">
                  <tr className="text-left">
                    <th className="px-4 py-3 font-medium">Nome</th>
                    <th className="px-4 py-3 font-medium">Telefone</th>
                    <th className="px-4 py-3 font-medium">E-mail</th>
                    <th className="px-4 py-3 font-medium">Corretor</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Atualizado</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visiveis.slice(0, mostrar).map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-medium">{l.name}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatarTelefone(l.phone) || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{l.email || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{nomes.get(l.broker_id) ?? "—"}</td>
                      <td className="px-4 py-3">
                        <LeadStatusSelect value={l.status_id} statuses={lista} onChange={(s) => mudarStatus(l, s)} className="w-[200px]" />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{formatDate(l.updated_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removerLead(l)} aria-label="Excluir lead">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {visiveis.length > mostrar && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setMostrar((n) => n + POR_PAGINA)}>
                Mostrar mais ({visiveis.length - mostrar} restantes)
              </Button>
            </div>
          )}
        </>
      )}

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        campanha={campanha}
        corretores={corretores ?? []}
        onImported={atualizar}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Importação
// ---------------------------------------------------------------------------

function baixarModelo() {
  // ";" e BOM: é o formato que o Excel em português abre certinho, com acento.
  const csv = String.fromCharCode(0xfeff) + "Nome;Telefone;E-mail\nMaria da Silva;(77) 99999-1234;maria@email.com\nJoão Souza;77988887777;\n";
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo-leads.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function ImportDialog({ open, onOpenChange, campanha, corretores, onImported }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  campanha: LeadCampaignRow;
  corretores: Corretor[];
  onImported: () => void;
}) {
  const [brokerId, setBrokerId] = useState("");
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [leitura, setLeitura] = useState<LeituraDeLeads | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function limpar() {
    setBrokerId(""); setArquivo(null); setLeitura(null); setErro(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function escolherArquivo(file: File | undefined) {
    setLeitura(null); setErro(null); setArquivo(file?.name ?? null);
    if (!file) return;
    setLendo(true);
    try {
      const tabela = await lerPlanilha(file.name, await file.arrayBuffer());
      const resultado = extrairLeads(tabela);
      if (!resultado.leads.length) setErro("Nenhum lead válido na planilha (todas as linhas foram ignoradas).");
      else if (resultado.leads.length > LIMITE_POR_IMPORTACAO) {
        setErro(`A planilha tem ${resultado.leads.length} leads; o máximo por vez é ${LIMITE_POR_IMPORTACAO}. Divida em partes.`);
      }
      setLeitura(resultado);
    } catch (e) {
      setErro(e instanceof ErroDePlanilha ? e.message : "Não consegui ler esta planilha.");
      if (!(e instanceof ErroDePlanilha)) console.error(e);
    } finally {
      setLendo(false);
    }
  }

  async function importar() {
    if (!brokerId) return toast.error("Escolha o corretor que vai receber estes leads.");
    if (!leitura?.leads.length || erro) return;
    setEnviando(true);
    try {
      const r = await importarLeadsFn({ data: { campaignId: campanha.id, brokerId, leads: leitura.leads } });
      if (!r.ok) return toast.error(r.erro);
      const nome = corretores.find((c) => c.id === brokerId)?.full_name ?? "o corretor";
      toast.success(
        `${r.inseridos} ${r.inseridos === 1 ? "lead importado" : "leads importados"} para ${nome}.` +
          (r.jaExistiam ? ` ${r.jaExistiam} já estavam na campanha e foram pulados.` : ""),
      );
      limpar();
      onImported();
      onOpenChange(false);
    } catch (e) {
      console.error(e);
      toast.error("Sem conexão com o servidor. Verifique a internet e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const ativos = corretores.filter((c) => c.status === "ativo");
  const pronto = !!brokerId && !!leitura?.leads.length && !erro;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) limpar(); onOpenChange(v); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Importar leads</DialogTitle>
          <DialogDescription>
            Campanha <strong>{campanha.name}</strong>. Uma planilha por corretor: todos os leads do arquivo vão
            para o corretor escolhido.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label>1. Corretor</Label>
            <Select value={brokerId} onValueChange={setBrokerId}>
              <SelectTrigger><SelectValue placeholder="Escolha o corretor" /></SelectTrigger>
              <SelectContent>
                {ativos.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.full_name || "Sem nome"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!ativos.length && (
              <p className="text-xs text-muted-foreground">Nenhum corretor ativo. Cadastre em Usuários.</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>2. Planilha (.xlsx ou .csv)</Label>
              <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={baixarModelo}>
                <Download className="mr-1 h-3 w-3" /> Baixar modelo
              </Button>
            </div>
            <Input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => escolherArquivo(e.target.files?.[0])}
            />
            <p className="text-xs text-muted-foreground">
              A primeira linha precisa ter os títulos <strong>Nome</strong>, <strong>Telefone</strong> e, se
              houver, <strong>E-mail</strong>. Linhas sem telefone nem e-mail são ignoradas. Leads que já estão
              com este corretor nesta campanha não são duplicados.
            </p>
          </div>

          {lendo && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Lendo {arquivo}...
            </p>
          )}

          {erro && (
            <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{erro}</span>
            </div>
          )}

          {leitura && leitura.leads.length > 0 && (
            <div className="space-y-3">
              <Label>3. Confira</Label>
              <p className="text-sm">
                <strong>{leitura.leads.length}</strong> {leitura.leads.length === 1 ? "lead pronto" : "leads prontos"}{" "}
                para importar
                {leitura.ignorados.length > 0 && (
                  <>, <strong>{leitura.ignorados.length}</strong> {leitura.ignorados.length === 1 ? "linha ignorada" : "linhas ignoradas"}</>
                )}
                .
              </p>
              <p className="text-xs text-muted-foreground">
                Colunas usadas: nome = {leitura.colunas.nome ? `"${leitura.colunas.nome}"` : "não encontrada (ficará \"Sem nome\")"}
                {" · "}telefone = {leitura.colunas.telefone ? `"${leitura.colunas.telefone}"` : "não encontrada"}
                {" · "}e-mail = {leitura.colunas.email ? `"${leitura.colunas.email}"` : "não encontrada"}
              </p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-secondary/50">
                    <tr className="text-left">
                      <th className="px-3 py-2 font-medium">Nome</th>
                      <th className="px-3 py-2 font-medium">Telefone</th>
                      <th className="px-3 py-2 font-medium">E-mail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {leitura.leads.slice(0, 5).map((l, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{l.name}</td>
                        <td className="whitespace-nowrap px-3 py-2">{formatarTelefone(l.phone) || "—"}</td>
                        <td className="px-3 py-2">{l.email || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {leitura.leads.length > 5 && (
                <p className="text-xs text-muted-foreground">... e mais {leitura.leads.length - 5}.</p>
              )}
              {leitura.ignorados.length > 0 && (
                <details className="rounded-lg border p-3 text-xs">
                  <summary className="cursor-pointer font-medium">Ver linhas ignoradas</summary>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {leitura.ignorados.slice(0, 50).map((ig) => (
                      <li key={ig.linha}>Linha {ig.linha}: {ig.motivo}</li>
                    ))}
                    {leitura.ignorados.length > 50 && <li>... e mais {leitura.ignorados.length - 50}.</li>}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { limpar(); onOpenChange(false); }}>Cancelar</Button>
          <Button onClick={importar} disabled={!pronto || enviando}>
            {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {leitura?.leads.length ? `Importar ${leitura.leads.length} leads` : "Importar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
