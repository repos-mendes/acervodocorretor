// Leitura da planilha de leads que o administrador sobe.
//
// Aceita .xlsx (Excel atual) e .csv. Roda no navegador, ANTES de enviar: o
// admin vê uma prévia do que foi entendido e só então confirma.
//
// Por que não usamos uma biblioteca de planilhas: o .xlsx é só um .zip com
// arquivos XML dentro, e o projeto já tem o `jszip`. Ler a primeira aba e o
// texto das células é pouco código — e evita somar ao site uma biblioteca de
// centenas de KB só para isso.
//
// O que NÃO é aceito: .xls (o formato do Excel antigo, binário). A mensagem
// de erro ensina a salvar como .xlsx ou .csv.

import JSZip from "jszip";

/** A planilha crua: linhas de células, tudo como texto. */
export type Tabela = string[][];

export type LeadDaPlanilha = { name: string; phone: string | null; email: string | null };

export type Ignorado = { linha: number; motivo: string };

export type LeituraDeLeads = {
  leads: LeadDaPlanilha[];
  ignorados: Ignorado[];
  /** Os títulos de coluna reconhecidos, para a prévia mostrar o que foi usado. */
  colunas: { nome: string | null; telefone: string | null; email: string | null };
};

export class ErroDePlanilha extends Error {}

// ---------------------------------------------------------------------------
// Arquivo -> tabela
// ---------------------------------------------------------------------------

export async function lerPlanilha(nomeDoArquivo: string, conteudo: ArrayBuffer): Promise<Tabela> {
  const extensao = nomeDoArquivo.toLowerCase().split(".").pop() ?? "";
  if (extensao === "xlsx") return lerXlsx(conteudo);
  if (extensao === "csv" || extensao === "txt") return lerCsv(decodificarTexto(conteudo));
  if (extensao === "xls") {
    throw new ErroDePlanilha(
      'O formato .xls (Excel antigo) não é aceito. No Excel, use "Arquivo > Salvar como" ' +
        'e escolha "Pasta de Trabalho do Excel (.xlsx)" ou "CSV".',
    );
  }
  throw new ErroDePlanilha("Envie uma planilha .xlsx (Excel) ou .csv.");
}

/**
 * O Excel no Brasil costuma salvar CSV em "ANSI" (windows-1252), não em UTF-8.
 * Tentamos UTF-8 primeiro; se os bytes não fizerem sentido, lemos como ANSI —
 * senão "João" viraria "Jo?o" (com um losango no lugar do "ã").
 */
function decodificarTexto(conteudo: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(conteudo);
  } catch {
    return new TextDecoder("windows-1252").decode(conteudo);
  }
}

/** CSV com aspas, quebras de linha dentro de aspas, e separador ; , ou TAB. */
/** Marca invisível que o Excel põe no início de CSV em UTF-8. */
const BOM = String.fromCharCode(0xfeff);

export function lerCsv(texto: string): Tabela {
  const limpo = texto.startsWith(BOM) ? texto.slice(1) : texto;
  const primeiraLinha = limpo.split(/\r?\n/, 1)[0] ?? "";
  // O Excel em português separa por ponto e vírgula; outros programas, por vírgula.
  const candidatos = [";", ",", "\t"];
  const separador = candidatos.reduce((melhor, c) =>
    primeiraLinha.split(c).length > primeiraLinha.split(melhor).length ? c : melhor,
  );

  const linhas: Tabela = [];
  let linha: string[] = [];
  let celula = "";
  let entreAspas = false;

  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo[i];
    if (entreAspas) {
      if (ch === '"') {
        if (limpo[i + 1] === '"') {
          celula += '"'; // "" dentro de aspas é uma aspa literal
          i++;
        } else {
          entreAspas = false;
        }
      } else {
        celula += ch;
      }
    } else if (ch === '"') {
      entreAspas = true;
    } else if (ch === separador) {
      linha.push(celula);
      celula = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && limpo[i + 1] === "\n") i++;
      linha.push(celula);
      linhas.push(linha);
      linha = [];
      celula = "";
    } else {
      celula += ch;
    }
  }
  if (celula !== "" || linha.length) {
    linha.push(celula);
    linhas.push(linha);
  }
  return linhas;
}

const ENTIDADES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function desescapar(xml: string): string {
  return xml.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (inteiro, codigo: string) => {
    if (codigo[0] === "#") {
      const n =
        codigo[1] === "x" || codigo[1] === "X"
          ? parseInt(codigo.slice(2), 16)
          : parseInt(codigo.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    return ENTIDADES[codigo] ?? inteiro;
  });
}

/** Alguns programas escrevem <x:row> em vez de <row>. Tiramos o prefixo. */
const semPrefixo = (xml: string) => xml.replace(/<(\/?)[A-Za-z]\w*:/g, "<$1");

/** Junta todos os <t>…</t> de um trecho (o texto pode vir picado em partes). */
function textos(trecho: string): string {
  const semFonetica = trecho.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of semFonetica.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += desescapar(m[1]);
  return out;
}

/** "B" -> 1, "AA" -> 26 */
function indiceDaColuna(ref: string): number {
  const letras = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "A";
  let n = 0;
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Número grande gravado pelo Excel em notação científica (5.577E+12) volta a
 * ser o número inteiro — é o caso típico de telefone digitado como número.
 */
function numeroComoTexto(valor: string): string {
  if (/^-?\d+(\.\d+)?E[+-]?\d+$/i.test(valor)) {
    const n = Number(valor);
    if (Number.isFinite(n) && Number.isInteger(n)) return BigInt(n).toString();
  }
  return valor;
}

export async function lerXlsx(conteudo: ArrayBuffer): Promise<Tabela> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(conteudo);
  } catch {
    throw new ErroDePlanilha("Não consegui abrir o arquivo. Ele é mesmo uma planilha .xlsx?");
  }

  const ler = async (caminho: string) => {
    const arquivo = zip.file(caminho);
    return arquivo ? semPrefixo(await arquivo.async("string")) : null;
  };

  // Qual é a primeira aba? O workbook lista as abas; o .rels diz o arquivo.
  const workbook = await ler("xl/workbook.xml");
  if (!workbook) throw new ErroDePlanilha("O arquivo não parece ser uma planilha do Excel.");
  const relId = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  let caminhoDaAba = "xl/worksheets/sheet1.xml";
  if (relId) {
    const rels = (await ler("xl/_rels/workbook.xml.rels")) ?? "";
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (m[0].includes(`Id="${relId}"`)) {
        const alvo = m[0].match(/Target="([^"]+)"/)?.[1];
        if (alvo) caminhoDaAba = alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`;
      }
    }
  }

  const aba = await ler(caminhoDaAba);
  if (!aba) throw new ErroDePlanilha("Não encontrei a primeira aba da planilha.");

  // Textos repetidos ficam numa lista à parte; a célula guarda só o número dele.
  const compartilhados: string[] = [];
  const shared = await ler("xl/sharedStrings.xml");
  if (shared) {
    for (const m of shared.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) {
      compartilhados.push(m[1] ? textos(m[1]) : "");
    }
  }

  const tabela: Tabela = [];
  let proximaLinha = 0;
  for (const linha of aba.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(linha[1].match(/\br="(\d+)"/)?.[1] ?? proximaLinha + 1);
    proximaLinha = numero;
    const celulas: string[] = [];
    let proximaColuna = 0;
    for (const c of (linha[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const corpo = c[2] ?? "";
      const ref = attrs.match(/\br="([A-Z]+)\d*"/i)?.[1];
      const col = ref ? indiceDaColuna(ref) : proximaColuna;
      proximaColuna = col + 1;

      const tipo = attrs.match(/\bt="(\w+)"/)?.[1];
      const v = corpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
      let valor = "";
      if (tipo === "s") valor = compartilhados[Number(v)] ?? "";
      else if (tipo === "inlineStr") valor = textos(corpo);
      else if (tipo === "b") valor = v === "1" ? "VERDADEIRO" : "FALSO";
      else if (v != null) valor = tipo === "str" ? desescapar(v) : numeroComoTexto(desescapar(v));

      while (celulas.length < col) celulas.push("");
      celulas[col] = valor;
    }
    while (tabela.length < numero - 1) tabela.push([]); // linhas vazias puladas
    tabela.push(celulas);
  }
  return tabela;
}

// ---------------------------------------------------------------------------
// Tabela -> leads
// ---------------------------------------------------------------------------

/** "E-mail do Cliente" -> "emaildocliente" */
const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function tipoDaColuna(titulo: string): "nome" | "telefone" | "email" | null {
  const t = normalizar(titulo);
  if (!t) return null;
  if (t.includes("email") || t === "mail") return "email";
  if (
    t.startsWith("tel") ||
    t.includes("fone") ||
    t.includes("celular") ||
    t.includes("whats") ||
    t.includes("phone") ||
    t.startsWith("numero") ||
    t === "cel" ||
    t === "contato"
  ) {
    return "telefone";
  }
  if (t.startsWith("nome") || t === "name" || t === "cliente" || t === "lead") return "nome";
  return null;
}

export const somenteDigitos = (texto: string) => texto.replace(/\D/g, "");

/** Telefone guardado só com dígitos e sem zeros à esquerda ("077..." -> "77..."). */
export function limparTelefone(texto: string): string {
  return somenteDigitos(texto).replace(/^0+/, "");
}

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Acha a linha de títulos (entre as 10 primeiras) e transforma o resto em
 * leads. Linhas sem telefone nem e-mail são ignoradas — o corretor não teria
 * como entrar em contato — e aparecem na prévia com o motivo.
 */
export function extrairLeads(tabela: Tabela): LeituraDeLeads {
  let linhaDoTitulo = -1;
  const posicao: { nome: number; telefone: number; email: number } = {
    nome: -1,
    telefone: -1,
    email: -1,
  };

  for (let i = 0; i < Math.min(tabela.length, 10) && linhaDoTitulo < 0; i++) {
    const encontrados = { nome: -1, telefone: -1, email: -1 };
    tabela[i].forEach((titulo, col) => {
      const tipo = tipoDaColuna(titulo ?? "");
      if (tipo && encontrados[tipo] < 0) encontrados[tipo] = col;
    });
    if (encontrados.telefone >= 0 || encontrados.email >= 0) {
      linhaDoTitulo = i;
      Object.assign(posicao, encontrados);
    }
  }

  if (linhaDoTitulo < 0) {
    throw new ErroDePlanilha(
      'Não encontrei os títulos das colunas. A primeira linha da planilha precisa ter ' +
        'colunas chamadas "Nome", "Telefone" e, se houver, "E-mail".',
    );
  }

  const titulo = tabela[linhaDoTitulo];
  const leads: LeadDaPlanilha[] = [];
  const ignorados: Ignorado[] = [];
  const vistos = new Set<string>();
  const celula = (linha: string[], col: number) => (col >= 0 ? (linha[col] ?? "").trim() : "");

  for (let i = linhaDoTitulo + 1; i < tabela.length; i++) {
    const linha = tabela[i] ?? [];
    const numero = i + 1; // como o Excel mostra
    if (linha.every((c) => !c?.trim())) continue; // linha em branco: nem conta

    const name = celula(linha, posicao.nome).replace(/\s+/g, " ").slice(0, 200);
    const telefone = limparTelefone(celula(linha, posicao.telefone)).slice(0, 20);
    const emailCru = celula(linha, posicao.email).toLowerCase();
    const email = EMAIL_VALIDO.test(emailCru) ? emailCru.slice(0, 200) : "";

    if (!telefone && !email) {
      ignorados.push({
        linha: numero,
        motivo: emailCru ? `e-mail inválido (${emailCru}) e sem telefone` : "sem telefone nem e-mail",
      });
      continue;
    }

    const chave = telefone || email;
    if (vistos.has(chave)) {
      ignorados.push({ linha: numero, motivo: "repetido nesta planilha" });
      continue;
    }
    vistos.add(chave);

    leads.push({ name: name || "Sem nome", phone: telefone || null, email: email || null });
  }

  return {
    leads,
    ignorados,
    colunas: {
      nome: posicao.nome >= 0 ? (titulo[posicao.nome] ?? null) : null,
      telefone: posicao.telefone >= 0 ? (titulo[posicao.telefone] ?? null) : null,
      email: posicao.email >= 0 ? (titulo[posicao.email] ?? null) : null,
    },
  };
}
