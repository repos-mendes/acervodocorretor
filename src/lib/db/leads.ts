// Importação de leads de uma planilha, do lado do servidor.
//
// Por que não usar o `db.from("leads").insert([...])` das telas: ele grava uma
// linha por vez, e cada linha é uma consulta ao D1. O plano gratuito limita
// quantas consultas uma requisição pode fazer, e uma planilha de 1.000 leads
// estouraria esse limite. Aqui mandamos a lista inteira como UM texto JSON e o
// próprio SQLite a desmonta (json_each) — 1.000 leads viram 1 ou 2 consultas.
//
// Assim como query.ts, este arquivo não depende do framework (o banco entra
// como parâmetro) para poder ser testado contra um SQLite comum.

import type { D1Database } from "./bindings";
import type { Session } from "./session";

/** Acima disso, a tela pede para dividir a planilha. */
export const LIMITE_POR_IMPORTACAO = 5000;

/** Leads gravados por consulta. Mantém cada consulta bem abaixo do limite de tamanho do D1. */
const POR_LOTE = 500;

export type LeadNovo = { name: string; phone: string | null; email: string | null };

export type PedidoDeImportacao = {
  campaignId: string;
  brokerId: string;
  leads: LeadNovo[];
  /** Nome do arquivo, só para o histórico. */
  fileName?: string;
  /** Linhas que a leitura da planilha já descartou no navegador, só para o histórico. */
  ignoradas?: number;
};

export type ResultadoImportacao =
  | { ok: true; inseridos: number; jaExistiam: number; importId: string }
  | { ok: false; erro: string };

const texto = (valor: unknown, max: number): string =>
  typeof valor === "string" ? valor.trim().slice(0, max) : "";

export async function importarLeads(
  db: D1Database,
  session: Session,
  pedido: PedidoDeImportacao,
): Promise<ResultadoImportacao> {
  // A tela de importação só aparece para o admin, mas quem garante é aqui.
  if (session.role !== "admin") {
    return { ok: false, erro: "Só o administrador pode importar leads." };
  }

  const lista = Array.isArray(pedido?.leads) ? pedido.leads : [];
  if (!lista.length) return { ok: false, erro: "A planilha não tem nenhum lead válido." };
  if (lista.length > LIMITE_POR_IMPORTACAO) {
    return {
      ok: false,
      erro: `São ${lista.length} leads; o máximo por vez é ${LIMITE_POR_IMPORTACAO}. Divida a planilha.`,
    };
  }

  const campanha = await db
    .prepare("SELECT id FROM lead_campaigns WHERE id = ?")
    .bind(texto(pedido.campaignId, 100))
    .first();
  if (!campanha) return { ok: false, erro: "Campanha não encontrada." };

  const corretor = await db
    .prepare(
      "SELECT p.id, p.full_name FROM profiles p JOIN user_roles r ON r.user_id = p.id " +
        "WHERE p.id = ? AND r.role = 'corretor'",
    )
    .bind(texto(pedido.brokerId, 100))
    .first<{ id: string; full_name: string | null }>();
  if (!corretor) return { ok: false, erro: "Corretor não encontrado." };

  // Subir a mesma planilha de novo (ou uma versão com linhas a mais) não deve
  // duplicar quem já está lá. O lead é reconhecido pelo telefone ou, se não
  // houver, pelo e-mail — dentro da mesma campanha e do mesmo corretor.
  const { results: existentes } = await db
    .prepare("SELECT phone, email FROM leads WHERE campaign_id = ? AND broker_id = ?")
    .bind(campanha.id, corretor.id)
    .all<{ phone: string | null; email: string | null }>();
  const conhecidos = new Set(existentes.map((l) => l.phone || l.email).filter(Boolean));

  // O instante da importação + 1 milissegundo por linha: assim, ordenar por
  // data de criação mantém a ordem em que os leads estavam na planilha.
  const inicio = Date.now();
  const novos: Array<LeadNovo & { id: string; created_at: string }> = [];
  let jaExistiam = 0;

  for (const bruto of lista) {
    const phone = texto(bruto?.phone, 20).replace(/\D/g, "") || null;
    const email = texto(bruto?.email, 200).toLowerCase() || null;
    if (!phone && !email) continue;
    const chave = (phone || email) as string;
    if (conhecidos.has(chave)) {
      jaExistiam++;
      continue;
    }
    conhecidos.add(chave);
    novos.push({
      id: crypto.randomUUID(),
      name: texto(bruto?.name, 200) || "Sem nome",
      phone,
      email,
      created_at: new Date(inicio + novos.length).toISOString(),
    });
  }

  // O registro do histórico entra ANTES dos leads, porque cada lead aponta
  // para ele (import_id). Fica registrado mesmo se nada entrou (planilha
  // repetida): o admin vê que tentou e por que não mudou nada.
  const agora = new Date(inicio).toISOString();
  const importId = crypto.randomUUID();
  const ignoradas = Number.isFinite(pedido.ignoradas) ? Math.max(0, Math.trunc(pedido.ignoradas as number)) : 0;
  await db
    .prepare(
      "INSERT INTO lead_imports (id, campaign_id, broker_id, broker_name, file_name, total_rows, " +
        "inserted, skipped_existing, ignored_rows, created_by, created_at) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      importId,
      campanha.id,
      corretor.id,
      corretor.full_name,
      texto(pedido.fileName, 200) || null,
      lista.length,
      novos.length,
      jaExistiam,
      ignoradas,
      session.userId,
      agora,
    )
    .run();

  for (let i = 0; i < novos.length; i += POR_LOTE) {
    const lote = novos.slice(i, i + POR_LOTE);
    await db
      .prepare(
        "INSERT INTO leads (id, campaign_id, broker_id, name, phone, email, status_id, import_id, created_at, updated_at) " +
          "SELECT json_extract(value, '$.id'), ?, ?, json_extract(value, '$.name'), " +
          "json_extract(value, '$.phone'), json_extract(value, '$.email'), NULL, ?, " +
          "json_extract(value, '$.created_at'), ? " +
          "FROM json_each(?)",
      )
      .bind(campanha.id, corretor.id, importId, agora, JSON.stringify(lote))
      .run();
  }

  return { ok: true, inseridos: novos.length, jaExistiam, importId };
}

// ---------------------------------------------------------------------------
// Transferência de leads entre corretores
// ---------------------------------------------------------------------------

export type PedidoDeTransferencia = {
  campaignId: string;
  fromBrokerId: string;
  toBrokerId: string;
  /** Só estes leads (o que o filtro da tela mostra). Sem a lista: todos do corretor na campanha. */
  leadIds?: string[];
  /** Devolver o status para "Novo", para o novo corretor começar do zero. */
  voltarParaNovo?: boolean;
};

export type ResultadoTransferencia =
  | { ok: true; transferidos: number; jaTinha: number }
  | { ok: false; erro: string };

const IDS_POR_LOTE = 500;

export async function transferirLeads(
  db: D1Database,
  session: Session,
  pedido: PedidoDeTransferencia,
): Promise<ResultadoTransferencia> {
  if (session.role !== "admin") {
    return { ok: false, erro: "Só o administrador pode transferir leads." };
  }

  const campaignId = texto(pedido?.campaignId, 100);
  const de = texto(pedido?.fromBrokerId, 100);
  const para = texto(pedido?.toBrokerId, 100);
  if (!de || !para) return { ok: false, erro: "Escolha os dois corretores." };
  if (de === para) return { ok: false, erro: "O corretor de destino precisa ser outro." };

  const campanha = await db.prepare("SELECT id FROM lead_campaigns WHERE id = ?").bind(campaignId).first();
  if (!campanha) return { ok: false, erro: "Campanha não encontrada." };

  const destino = await db
    .prepare(
      "SELECT p.id FROM profiles p JOIN user_roles r ON r.user_id = p.id " +
        "WHERE p.id = ? AND r.role = 'corretor'",
    )
    .bind(para)
    .first();
  if (!destino) return { ok: false, erro: "Corretor de destino não encontrado." };

  // `null` = todos os leads do corretor de origem nesta campanha.
  let lotes: (string[] | null)[] = [null];
  if (Array.isArray(pedido.leadIds)) {
    const ids = [...new Set(pedido.leadIds.filter((i): i is string => typeof i === "string" && !!i))];
    if (!ids.length) return { ok: false, erro: "Nenhum lead selecionado." };
    lotes = [];
    for (let i = 0; i < ids.length; i += IDS_POR_LOTE) lotes.push(ids.slice(i, i + IDS_POR_LOTE));
  }

  const condicaoBase = "campaign_id = ? AND broker_id = ?";
  const contar = async (lote: string[] | null) => {
    const r = await db
      .prepare(
        `SELECT count(*) AS n FROM leads WHERE ${condicaoBase}` +
          (lote ? " AND id IN (SELECT value FROM json_each(?))" : ""),
      )
      .bind(...[campaignId, de, ...(lote ? [JSON.stringify(lote)] : [])])
      .first<{ n: number }>();
    return Number(r?.n ?? 0);
  };

  // O mesmo cliente não pode ficar duas vezes com o corretor de destino. Quem
  // ele já tem (mesmo telefone, ou mesmo e-mail sem telefone — a regra da
  // importação) fica com o corretor de origem.
  const agora = new Date().toISOString();
  let pedidos = 0;
  let transferidos = 0;
  for (const lote of lotes) {
    pedidos += await contar(lote);
    const r = await db
      .prepare(
        "UPDATE leads SET broker_id = ?, updated_at = ?, " +
          "status_id = CASE WHEN ? = 1 THEN NULL ELSE status_id END " +
          `WHERE ${condicaoBase}` +
          (lote ? " AND id IN (SELECT value FROM json_each(?))" : "") +
          " AND NOT EXISTS (SELECT 1 FROM leads d WHERE d.campaign_id = leads.campaign_id " +
          "AND d.broker_id = ? AND COALESCE(d.phone, d.email) = COALESCE(leads.phone, leads.email))",
      )
      .bind(
        ...[
          para,
          agora,
          pedido.voltarParaNovo ? 1 : 0,
          campaignId,
          de,
          ...(lote ? [JSON.stringify(lote)] : []),
          para,
        ],
      )
      .run();
    transferidos += Number(r.meta?.changes ?? 0);
  }

  if (!pedidos) return { ok: false, erro: "Nenhum lead deste corretor encontrado nesta campanha." };
  return { ok: true, transferidos, jaTinha: pedidos - transferidos };
}
