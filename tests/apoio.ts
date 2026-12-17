// Apoio dos testes: um banco SQLite de verdade, com a mesma interface do D1.
//
// O D1 da Cloudflare é SQLite por baixo, então rodar as consultas reais contra
// o node:sqlite testa o SQL de fato — não uma imitação dele.

import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import type { D1Database } from "@/lib/db/bindings";

/** Todas as migrations da pasta, na ordem do número (0001, 0002, ...). */
export function listarMigrations(pasta = "migrations"): string[] {
  return readdirSync(pasta)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export function criarBanco(migrations = "migrations"): {
  sqlite: DatabaseSync;
  DB: D1Database;
} {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const arquivo of listarMigrations(migrations)) {
    sqlite.exec(readFileSync(`${migrations}/${arquivo}`, "utf8"));
  }

  const DB = {
    prepare(sql: string) {
      let params: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          params = values.map((v) => (v === undefined ? null : v));
          return stmt;
        },
        async all() {
          return {
            results: sqlite.prepare(sql).all(...(params as never[])),
            success: true,
            meta: {},
          };
        },
        async first() {
          return sqlite.prepare(sql).get(...(params as never[])) ?? null;
        },
        async run() {
          const r = sqlite.prepare(sql).run(...(params as never[]));
          return { results: [], success: true, meta: { changes: Number(r.changes) } };
        },
      };
      return stmt;
    },
    // Como o D1: executa os comandos em ordem e devolve um resultado por comando.
    async batch(stmts: Array<{ run(): Promise<unknown> }>) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  } as unknown as D1Database;

  return { sqlite, DB };
}

// ---------------------------------------------------------------------------
// Contagem de acertos e erros
// ---------------------------------------------------------------------------

let falhas = 0;

export function checa(rotulo: string, condicao: boolean, detalhe = "") {
  console.log(`${condicao ? "ok  " : "FALHA"} ${rotulo}${detalhe ? ` -> ${detalhe}` : ""}`);
  if (!condicao) falhas++;
}

export function titulo(texto: string) {
  console.log(`\n=== ${texto} ===`);
}

export function encerrar() {
  console.log(`\n${falhas === 0 ? "TODOS OS TESTES PASSARAM" : `${falhas} FALHA(S)`}`);
  process.exit(falhas === 0 ? 0 : 1);
}
