// Ponte entre a tela de importação de leads e src/lib/db/leads.ts.
// Como server.ts e auth.ts: aqui só o que depende da requisição.

import { createServerFn } from "@tanstack/react-start";

import { getDb } from "./bindings";
import {
  importarLeads,
  transferirLeads,
  type PedidoDeImportacao,
  type PedidoDeTransferencia,
  type ResultadoImportacao,
  type ResultadoTransferencia,
} from "./leads";
import { readSession } from "./session";

export const importarLeadsFn = createServerFn({ method: "POST" })
  .validator((data: PedidoDeImportacao) => data)
  .handler(async ({ data }): Promise<ResultadoImportacao> => {
    const session = await readSession();
    if (!session) return { ok: false, erro: "Sessão expirada. Entre novamente." };
    try {
      return await importarLeads(getDb(), session, data);
    } catch (e) {
      console.error("[leads] falha na importação", e);
      return { ok: false, erro: "Não foi possível importar os leads. Tente de novo." };
    }
  });

export const transferirLeadsFn = createServerFn({ method: "POST" })
  .validator((data: PedidoDeTransferencia) => data)
  .handler(async ({ data }): Promise<ResultadoTransferencia> => {
    const session = await readSession();
    if (!session) return { ok: false, erro: "Sessão expirada. Entre novamente." };
    try {
      return await transferirLeads(getDb(), session, data);
    } catch (e) {
      console.error("[leads] falha na transferência", e);
      return { ok: false, erro: "Não foi possível transferir os leads. Tente de novo." };
    }
  });
