import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { db } from "@/lib/db/client";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { StatusDot } from "@/components/acervo/LeadStatus";
import { CORES_DE_STATUS, type CorDeStatus } from "@/lib/leads";
import { formatDate } from "@/lib/format";
import { Plus, Edit, Trash2, Megaphone, ChevronRight, Users } from "lucide-react";
import { toast } from "sonner";
import type { LeadCampaignRow, LeadRow, LeadStatusRow } from "@/lib/db/types";

export const Route = createFileRoute("/_authenticated/admin/leads/")({
  component: AdminLeadsPage,
});

function AdminLeadsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Leads</h1>
        <p className="text-sm text-muted-foreground">
          Crie campanhas, envie a planilha de leads de cada corretor e defina os status da negociação.
        </p>
      </div>
      <Tabs defaultValue="campanhas">
        <TabsList>
          <TabsTrigger value="campanhas">Campanhas</TabsTrigger>
          <TabsTrigger value="status">Status</TabsTrigger>
        </TabsList>
        <TabsContent value="campanhas" className="mt-4">
          <CampaignsTab />
        </TabsContent>
        <TabsContent value="status" className="mt-4">
          <StatusesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Campanhas
// ---------------------------------------------------------------------------

type CampanhaComResumo = LeadCampaignRow & { leads: number; corretores: number };

function CampaignsTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<LeadCampaignRow | null>(null);
  const [open, setOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-lead-campaigns"],
    queryFn: async (): Promise<CampanhaComResumo[]> => {
      const [{ data: camps }, { data: leads }] = await Promise.all([
        db.from("lead_campaigns").select("*").order("created_at", { ascending: false }),
        db.from("leads").select("campaign_id, broker_id"),
      ]);
      const resumo = new Map<string, { leads: number; corretores: Set<string> }>();
      for (const l of (leads ?? []) as Pick<LeadRow, "campaign_id" | "broker_id">[]) {
        const r = resumo.get(l.campaign_id) ?? { leads: 0, corretores: new Set<string>() };
        r.leads++;
        r.corretores.add(l.broker_id);
        resumo.set(l.campaign_id, r);
      }
      return ((camps ?? []) as LeadCampaignRow[]).map((c) => ({
        ...c,
        leads: resumo.get(c.id)?.leads ?? 0,
        corretores: resumo.get(c.id)?.corretores.size ?? 0,
      }));
    },
  });

  async function remove(c: CampanhaComResumo) {
    const aviso = c.leads
      ? `Excluir a campanha "${c.name}"?\n\nOs ${c.leads} leads dela também serão apagados, ` +
        `inclusive o status que os corretores marcaram. Isso não pode ser desfeito.\n\n` +
        `Se quiser só esconder dos corretores, use "Desativar".`
      : `Excluir a campanha "${c.name}"?`;
    if (!confirm(aviso)) return;
    const { error } = await db.from("lead_campaigns").delete().eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("Campanha excluída.");
    qc.invalidateQueries({ queryKey: ["admin-lead-campaigns"] });
  }

  async function toggle(c: CampanhaComResumo) {
    const { error } = await db.from("lead_campaigns").update({ is_active: !c.is_active }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success(c.is_active ? "Campanha desativada: os corretores não a veem mais." : "Campanha ativada.");
    qc.invalidateQueries({ queryKey: ["admin-lead-campaigns"] });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Nova campanha
        </Button>
      </div>

      {!isLoading && !data?.length ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
          <Megaphone className="h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 font-medium">Nenhuma campanha ainda</p>
          <p className="text-sm text-muted-foreground">Crie a primeira e depois envie as planilhas de leads.</p>
        </div>
      ) : (
        <div className="rounded-xl border">
          <ul className="divide-y">
            {(data ?? []).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
                <Link
                  to="/admin/leads/$id"
                  params={{ id: c.id }}
                  className="group flex min-w-0 flex-1 items-center gap-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
                    <Megaphone className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium group-hover:underline">{c.name}</span>
                      {!c.is_active && <Badge variant="secondary">inativa</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <Users className="mr-1 inline h-3 w-3" />
                      {c.leads} {c.leads === 1 ? "lead" : "leads"} · {c.corretores}{" "}
                      {c.corretores === 1 ? "corretor" : "corretores"} · criada em {formatDate(c.created_at)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => toggle(c)}>
                    {c.is_active ? "Desativar" : "Ativar"}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => { setEditing(c); setOpen(true); }} aria-label="Editar">
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => remove(c)} aria-label="Excluir">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <CampaignDialog
        open={open}
        onOpenChange={setOpen}
        editing={editing}
        onSaved={() => qc.invalidateQueries({ queryKey: ["admin-lead-campaigns"] })}
      />
    </div>
  );
}

function CampaignDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; editing: LeadCampaignRow | null; onSaved: () => void;
}) {
  const { data: session } = useSession();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const key = `${editing?.id ?? "new"}-${open}`;
  const [prev, setPrev] = useState(key);
  if (prev !== key) {
    setPrev(key);
    setName(editing?.name ?? "");
    setDescription(editing?.description ?? "");
    setIsActive(editing?.is_active ?? true);
  }

  async function save() {
    if (!name.trim()) return toast.error("Dê um nome à campanha.");
    const payload = { name: name.trim(), description: description.trim() || null, is_active: isActive };
    const res = editing
      ? await db.from("lead_campaigns").update(payload).eq("id", editing.id)
      : await db.from("lead_campaigns").insert({ ...payload, created_by: session?.userId ?? null });
    if (res.error) return toast.error(res.error.message);
    toast.success(editing ? "Campanha salva." : "Campanha criada. Agora abra-a para enviar as planilhas.");
    onSaved();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display">{editing ? "Editar" : "Nova"} campanha</DialogTitle>
          <DialogDescription>O corretor vê o nome e a descrição na tela de campanhas.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Feirão de dezembro" />
          </div>
          <div className="space-y-2">
            <Label>Descrição (opcional)</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="De onde vieram os leads, o que oferecer, prazo..."
            />
          </div>
          <div className="flex items-center gap-3">
            <Switch checked={isActive} onCheckedChange={setIsActive} />
            <Label>Ativa (visível para os corretores)</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

function StatusesTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<LeadStatusRow | null>(null);
  const [open, setOpen] = useState(false);

  const { data } = useQuery({
    queryKey: ["admin-lead-statuses"],
    queryFn: async () => {
      const [{ data: statuses }, { data: leads }] = await Promise.all([
        db.from("lead_statuses").select("*").order("sort_order"),
        db.from("leads").select("status_id"),
      ]);
      const uso = new Map<string, number>();
      for (const l of (leads ?? []) as Pick<LeadRow, "status_id">[]) {
        if (l.status_id) uso.set(l.status_id, (uso.get(l.status_id) ?? 0) + 1);
      }
      return ((statuses ?? []) as LeadStatusRow[]).map((s) => ({ ...s, emUso: uso.get(s.id) ?? 0 }));
    },
  });

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["admin-lead-statuses"] });
    qc.invalidateQueries({ queryKey: ["lead-statuses"] });
  };

  async function remove(s: LeadStatusRow & { emUso: number }) {
    const aviso = s.emUso
      ? `Excluir o status "${s.name}"?\n\n${s.emUso} ${s.emUso === 1 ? "lead está" : "leads estão"} ` +
        `nele e ${s.emUso === 1 ? "voltará" : "voltarão"} para "Novo". Os leads não são apagados.`
      : `Excluir o status "${s.name}"?`;
    if (!confirm(aviso)) return;
    const { error } = await db.from("lead_statuses").delete().eq("id", s.id);
    if (error) return toast.error(error.message);
    toast.success("Status excluído.");
    atualizar();
  }

  const proximaOrdem = Math.max(0, ...(data ?? []).map((s) => s.sort_order)) + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Todo lead começa como <strong>Novo</strong>. Os status abaixo aparecem para o corretor nesta ordem.
        </p>
        <Button onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Novo status
        </Button>
      </div>

      <div className="rounded-xl border">
        <ul className="divide-y">
          <li className="flex items-center gap-3 p-3 text-muted-foreground">
            <StatusDot color="slate" className="mx-3" />
            <span className="flex-1">Novo <span className="text-xs">(fixo: lead que ninguém mexeu ainda)</span></span>
          </li>
          {(data ?? []).map((s) => (
            <li key={s.id} className="flex items-center gap-3 p-3">
              <StatusDot color={s.color} className="mx-3 h-3 w-3" />
              <div className="min-w-0 flex-1">
                <span className="font-medium">{s.name}</span>
                <p className="text-xs text-muted-foreground">
                  {s.emUso} {s.emUso === 1 ? "lead" : "leads"} · ordem {s.sort_order}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setEditing(s); setOpen(true); }} aria-label="Editar">
                <Edit className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => remove(s)} aria-label="Excluir">
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <StatusDialog open={open} onOpenChange={setOpen} editing={editing} nextOrder={proximaOrdem} onSaved={atualizar} />
    </div>
  );
}

function StatusDialog({ open, onOpenChange, editing, nextOrder, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; editing: LeadStatusRow | null; nextOrder: number; onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("blue");
  const [sortOrder, setSortOrder] = useState(0);
  const key = `${editing?.id ?? "new"}-${open}`;
  const [prev, setPrev] = useState(key);
  if (prev !== key) {
    setPrev(key);
    setName(editing?.name ?? "");
    setColor(editing?.color ?? "blue");
    setSortOrder(editing?.sort_order ?? nextOrder);
  }

  async function save() {
    if (!name.trim()) return toast.error("Dê um nome ao status.");
    if (name.trim().toLowerCase() === "novo") {
      return toast.error('"Novo" já existe: é o status de todo lead que acabou de chegar.');
    }
    const payload = { name: name.trim(), color, sort_order: sortOrder };
    const res = editing
      ? await db.from("lead_statuses").update(payload).eq("id", editing.id)
      : await db.from("lead_statuses").insert(payload);
    if (res.error) return toast.error(res.error.message);
    toast.success("Status salvo.");
    onSaved();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display">{editing ? "Editar" : "Novo"} status</DialogTitle>
          {editing && (
            <DialogDescription>Renomear muda o status em todos os leads que já estão nele.</DialogDescription>
          )}
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Visita agendada" />
          </div>
          <div className="space-y-2">
            <Label>Cor</Label>
            <Select value={color} onValueChange={setColor}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(CORES_DE_STATUS) as CorDeStatus[]).map((c) => (
                  <SelectItem key={c} value={c}>
                    <span className="flex items-center gap-2">
                      <StatusDot color={c} /> {CORES_DE_STATUS[c].rotulo}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Ordem</Label>
            <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
            <p className="text-xs text-muted-foreground">Números menores aparecem primeiro.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
