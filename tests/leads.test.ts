// TESTE DOS LEADS: leitura da planilha e importação no banco.
//
// A planilha é a parte mais imprevisível da feature: cada pessoa salva de um
// jeito (Excel, Google Planilhas, CSV com ";" ou ","; com acento em UTF-8 ou
// em ANSI). Os casos abaixo são os que costumam aparecer de verdade.
//
// Rodar:  npm run test   (ou só esta:  node tests/run.mjs leads)

import JSZip from "jszip";
import { ErroDePlanilha, extrairLeads, lerCsv, lerPlanilha, lerXlsx } from "@/lib/planilha";
import { importarLeads, LIMITE_POR_IMPORTACAO, transferirLeads } from "@/lib/db/leads";
import { formatarTelefone, linkDoWhatsApp, porcento, resumirLeads, resumirPorCorretor, VALOR_NOVO } from "@/lib/leads";
import type { Session } from "@/lib/db/session";
import { executeQuery, type QueryRequest } from "@/lib/db/query";
import { checa, criarBanco, encerrar, titulo } from "./apoio";

const bytes = (texto: string) => new TextEncoder().encode(texto).buffer as ArrayBuffer;

titulo("CSV");
const csvPonto = lerCsv(String.fromCharCode(0xfeff) + 'Nome;Telefone;E-mail\r\n"Silva; Maria";(77) 99999-1234;MARIA@X.COM\r\n');
checa("separador ; do Excel em portugues", csvPonto[1]?.[0] === "Silva; Maria", JSON.stringify(csvPonto[1]));
checa("BOM no inicio nao atrapalha o titulo", csvPonto[0]?.[0] === "Nome", JSON.stringify(csvPonto[0]?.[0]));

const csvVirgula = lerCsv('name,phone\n"Joao ""JJ"" Souza",77988887777\n');
checa("separador , e aspas escapadas", csvVirgula[1]?.[0] === 'Joao "JJ" Souza', JSON.stringify(csvVirgula[1]));

// "João" em windows-1252: o "ã" é o byte 0xE3, que sozinho não é UTF-8 válido.
const ansi = new Uint8Array([...new TextEncoder().encode("Nome;Telefone\nJo"), 0xe3, ...new TextEncoder().encode("o;77911112222\n")]);
const tabelaAnsi = await lerPlanilha("leads.csv", ansi.buffer as ArrayBuffer);
checa("CSV salvo em ANSI mantem o acento", tabelaAnsi[1]?.[0] === "João", JSON.stringify(tabelaAnsi[1]));

titulo("XLSX");
async function montarXlsx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
  );
  zip.file(
    "xl/sharedStrings.xml",
    '<?xml version="1.0"?><sst><si><t>Nome do cliente</t></si><si><t>Celular</t></si>' +
      '<si><r><t>E-</t></r><r><t>mail</t></r></si><si><t>Ana &amp; Cia</t></si></sst>',
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    '<?xml version="1.0"?><worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
      // telefone gravado como NÚMERO, em notação científica
      '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>5.577999991234E+12</v></c></row>' +
      // linha 3 vazia (pulada pelo Excel), linha 4 com texto embutido e célula C sem B
      '<row r="4"><c r="A4" t="inlineStr"><is><t>Bia</t></is></c><c r="C4" t="str"><v>bia@x.com</v></c></row>' +
      "</sheetData></worksheet>",
  );
  return zip.generateAsync({ type: "arraybuffer" });
}
const tabelaXlsx = await lerXlsx(await montarXlsx());
checa("titulos vem dos textos compartilhados", tabelaXlsx[0]?.join("|") === "Nome do cliente|Celular|E-mail", tabelaXlsx[0]?.join("|"));
checa("entidade &amp; vira &", tabelaXlsx[1]?.[0] === "Ana & Cia", tabelaXlsx[1]?.[0]);
checa("telefone em notacao cientifica volta inteiro", tabelaXlsx[1]?.[1] === "5577999991234", tabelaXlsx[1]?.[1]);
checa("linha pulada fica vazia e a ordem e mantida", tabelaXlsx[3]?.[0] === "Bia" && tabelaXlsx[2]?.length === 0);
checa("celula na coluna certa mesmo com buraco", tabelaXlsx[3]?.[2] === "bia@x.com", JSON.stringify(tabelaXlsx[3]));

let erroXls = "";
try {
  await lerPlanilha("antiga.xls", bytes("x"));
} catch (e) {
  erroXls = e instanceof ErroDePlanilha ? e.message : "outro erro";
}
checa(".xls antigo e recusado com explicacao", erroXls.includes(".xlsx"), erroXls);

titulo("PLANILHA -> LEADS");
const leitura = extrairLeads([
  ["Relatorio de leads - dezembro"], // linha solta antes dos titulos
  ["Nome", "WhatsApp", "Email", "Origem"],
  ["  Maria   da Silva ", "(77) 99999-1234", " MARIA@X.COM ", "Instagram"],
  ["", "077 98888-0000", "", ""],
  ["Sem contato", "", "", ""],
  ["Email ruim", "", "nao-e-email", ""],
  ["Maria de novo", "77 99999 1234", "", ""],
  ["", "", "", ""],
  ["So email", "", "so@email.com", ""],
]);
checa("acha os titulos mesmo fora da 1a linha", leitura.colunas.telefone === "WhatsApp", JSON.stringify(leitura.colunas));
checa("3 leads validos", leitura.leads.length === 3, JSON.stringify(leitura.leads));
checa("nome limpo e e-mail em minusculas", leitura.leads[0]?.name === "Maria da Silva" && leitura.leads[0]?.email === "maria@x.com");
checa("telefone so com digitos e sem zero na frente", leitura.leads[1]?.phone === "77988880000", String(leitura.leads[1]?.phone));
checa("lead sem nome vira 'Sem nome'", leitura.leads[1]?.name === "Sem nome");
checa("lead so com e-mail e aceito", leitura.leads[2]?.email === "so@email.com" && leitura.leads[2]?.phone === null);
checa(
  "ignorados: sem contato, e-mail invalido e repetido (linha em branco nem conta)",
  leitura.ignorados.map((i) => i.linha).join(",") === "5,6,7",
  JSON.stringify(leitura.ignorados),
);

let erroTitulo = "";
try {
  extrairLeads([["a", "b"], ["1", "2"]]);
} catch (e) {
  erroTitulo = e instanceof ErroDePlanilha ? e.message : "outro erro";
}
checa("planilha sem titulos reconhecidos da erro claro", erroTitulo.includes('"Telefone"'), erroTitulo);

titulo("TELEFONE");
checa("formata celular", formatarTelefone("77999991234") === "(77) 99999-1234");
checa("formata com DDI 55", formatarTelefone("5577999991234") === "(77) 99999-1234");
checa("formata fixo", formatarTelefone("7733334444") === "(77) 3333-4444");
checa("WhatsApp sem DDI ganha 55", linkDoWhatsApp("77999991234") === "https://wa.me/5577999991234");
checa("WhatsApp com DDI fica como esta", linkDoWhatsApp("5577999991234") === "https://wa.me/5577999991234");

titulo("IMPORTACAO NO BANCO");
const { sqlite, DB } = criarBanco();
sqlite.exec(`
  INSERT INTO profiles (id, full_name, pin) VALUES ('u-ana','Ana','0001'), ('u-lucas','Lucas',NULL), ('u-bia','Bia','0002');
  INSERT INTO user_roles (id, user_id, role) VALUES ('r1','u-ana','corretor'), ('r2','u-lucas','admin'), ('r3','u-bia','corretor');
  INSERT INTO lead_campaigns (id, name) VALUES ('camp', 'Feirao');
`);
const admin: Session = { userId: "u-lucas", role: "admin" };
const ana: Session = { userId: "u-ana", role: "corretor" };
const conta = (sql: string) => Number(Object.values(sqlite.prepare(sql).get() as object)[0]);

const pelaAna = await importarLeads(DB, ana, {
  campaignId: "camp",
  brokerId: "u-ana",
  leads: [{ name: "X", phone: "77911112222", email: null }],
});
checa("corretor NAO importa leads", !pelaAna.ok && conta("SELECT count(*) FROM leads") === 0);

const paraAdmin = await importarLeads(DB, admin, {
  campaignId: "camp",
  brokerId: "u-lucas",
  leads: [{ name: "X", phone: "77911112222", email: null }],
});
checa("lead so vai para quem e corretor", !paraAdmin.ok, JSON.stringify(paraAdmin));

const semCampanha = await importarLeads(DB, admin, {
  campaignId: "nao-existe",
  brokerId: "u-ana",
  leads: [{ name: "X", phone: "77911112222", email: null }],
});
checa("campanha inexistente e recusada", !semCampanha.ok);

// 1.200 leads: passa de um lote (500), para conferir a divisão.
const muitos = Array.from({ length: 1200 }, (_, i) => ({
  name: `Lead ${i + 1}`,
  phone: `7790000${String(i).padStart(4, "0")}`,
  email: null,
}));
const primeira = await importarLeads(DB, admin, { campaignId: "camp", brokerId: "u-ana", leads: muitos });
checa("1.200 leads importados", primeira.ok && primeira.inseridos === 1200, JSON.stringify(primeira));
checa("todos no banco, sem status (Novo)", conta("SELECT count(*) FROM leads WHERE status_id IS NULL AND broker_id='u-ana'") === 1200);
const ordem = sqlite.prepare("SELECT name FROM leads ORDER BY created_at LIMIT 3").all() as { name: string }[];
checa("ordem da planilha preservada", ordem.map((o) => o.name).join(",") === "Lead 1,Lead 2,Lead 3", JSON.stringify(ordem));

sqlite.exec("UPDATE leads SET status_id = 'st-em-negociacao' WHERE name = 'Lead 1'");
const repetida = await importarLeads(DB, admin, {
  campaignId: "camp",
  brokerId: "u-ana",
  leads: [...muitos.slice(0, 10), { name: "Novo de verdade", phone: "77955554444", email: null }],
});
checa(
  "subir a mesma planilha de novo nao duplica",
  repetida.ok && repetida.inseridos === 1 && repetida.jaExistiam === 10,
  JSON.stringify(repetida),
);
checa(
  "e nao apaga o status que o corretor ja marcou",
  conta("SELECT count(*) FROM leads WHERE name='Lead 1' AND status_id='st-em-negociacao'") === 1,
);

titulo("HISTORICO DE IMPORTACOES");
const historico = sqlite.prepare("SELECT * FROM lead_imports ORDER BY created_at").all() as Record<string, unknown>[];
checa("cada importacao feita vira um registro (as recusadas nao)", historico.length === 2, String(historico.length));
checa(
  "o registro guarda corretor, quem importou e as contagens",
  historico[1]?.broker_id === "u-ana" &&
    historico[1]?.broker_name === "Ana" &&
    historico[1]?.created_by === "u-lucas" &&
    historico[1]?.total_rows === 11 &&
    historico[1]?.inserted === 1 &&
    historico[1]?.skipped_existing === 10,
  JSON.stringify(historico[1]),
);
checa(
  "cada lead aponta para a importacao de onde veio",
  conta(`SELECT count(*) FROM leads WHERE import_id = '${primeira.ok ? primeira.importId : ""}'`) === 1200 &&
    conta(`SELECT count(*) FROM leads WHERE import_id = '${repetida.ok ? repetida.importId : ""}'`) === 1,
);

const comArquivo = await importarLeads(DB, admin, {
  campaignId: "camp",
  brokerId: "u-ana",
  leads: [{ name: "Do arquivo", phone: "77966665555", email: null }],
  fileName: "feirao-dezembro.xlsx",
  ignoradas: 3,
});
const regArquivo = sqlite
  .prepare("SELECT file_name, ignored_rows FROM lead_imports WHERE id = ?")
  .get(comArquivo.ok ? comArquivo.importId : "") as Record<string, unknown> | undefined;
checa(
  "guarda o nome do arquivo e as linhas ignoradas na leitura",
  regArquivo?.file_name === "feirao-dezembro.xlsx" && regArquivo?.ignored_rows === 3,
  JSON.stringify(regArquivo),
);

// "Desfazer" na tela: o admin apaga pelo motor comum os leads daquela importação.
await executeQuery(
  {
    table: "leads",
    op: "delete",
    filters: [{ col: "import_id", opr: "eq", val: comArquivo.ok ? comArquivo.importId : "" }],
    orders: [],
    limit: null,
    single: null,
    count: false,
    head: false,
    embeds: [],
    payload: null,
  } satisfies QueryRequest,
  admin,
  DB,
);
checa(
  "desfazer apaga so os leads daquela planilha",
  conta("SELECT count(*) FROM leads WHERE name = 'Do arquivo'") === 0 && conta("SELECT count(*) FROM leads") === 1201,
);

const grande = await importarLeads(DB, admin, {
  campaignId: "camp",
  brokerId: "u-ana",
  leads: Array.from({ length: LIMITE_POR_IMPORTACAO + 1 }, (_, i) => ({ name: "x", phone: String(i), email: null })),
});
checa("acima do limite e recusado", !grande.ok, JSON.stringify(grande));

titulo("TRANSFERENCIA ENTRE CORRETORES");
const daAna = () => conta("SELECT count(*) FROM leads WHERE campaign_id='camp' AND broker_id='u-ana'");
const daBia = () => conta("SELECT count(*) FROM leads WHERE campaign_id='camp' AND broker_id='u-bia'");
const idDe = (nome: string) => (sqlite.prepare("SELECT id FROM leads WHERE name = ?").get(nome) as { id: string }).id;
const antesAna = daAna();

const pelaAnaT = await transferirLeads(DB, ana, { campaignId: "camp", fromBrokerId: "u-ana", toBrokerId: "u-bia" });
checa("corretor NAO transfere leads", !pelaAnaT.ok && daBia() === 0);
const paraSiMesma = await transferirLeads(DB, admin, { campaignId: "camp", fromBrokerId: "u-ana", toBrokerId: "u-ana" });
checa("transferir para o mesmo corretor e recusado", !paraSiMesma.ok);
const paraAdminT = await transferirLeads(DB, admin, { campaignId: "camp", fromBrokerId: "u-ana", toBrokerId: "u-lucas" });
checa("lead so vai para quem e corretor (transferencia)", !paraAdminT.ok && daAna() === antesAna);

const doisLeads = await transferirLeads(DB, admin, {
  campaignId: "camp",
  fromBrokerId: "u-ana",
  toBrokerId: "u-bia",
  leadIds: [idDe("Lead 1"), idDe("Lead 2")],
});
checa(
  "transfere so os leads escolhidos",
  doisLeads.ok && doisLeads.transferidos === 2 && daBia() === 2 && daAna() === antesAna - 2,
  JSON.stringify(doisLeads),
);
checa(
  "o status marcado vai junto (por padrao)",
  conta("SELECT count(*) FROM leads WHERE name='Lead 1' AND broker_id='u-bia' AND status_id='st-em-negociacao'") === 1,
);

const deOutro = await transferirLeads(DB, admin, {
  campaignId: "camp",
  fromBrokerId: "u-ana",
  toBrokerId: "u-bia",
  leadIds: [idDe("Lead 1")],
});
checa("lead que nao e do corretor de origem nao se mexe", !deOutro.ok && daBia() === 2, JSON.stringify(deOutro));

// Bia ja tem o contato do "Lead 3" (caiu para ela por outra planilha).
sqlite.exec(`
  INSERT INTO leads (id, campaign_id, broker_id, name, phone) VALUES ('ja-da-bia','camp','u-bia','Mesmo do Lead 3','77900000002');
  UPDATE leads SET status_id = 'st-contato-feito' WHERE name = 'Lead 5';
`);
const todos = await transferirLeads(DB, admin, {
  campaignId: "camp",
  fromBrokerId: "u-ana",
  toBrokerId: "u-bia",
  voltarParaNovo: true,
});
checa(
  "transfere todos, menos o contato que o destino ja tinha",
  todos.ok && todos.transferidos === antesAna - 3 && todos.jaTinha === 1 && daAna() === 1,
  JSON.stringify(todos),
);
checa("quem ficou com a origem e o repetido", conta("SELECT count(*) FROM leads WHERE broker_id='u-ana' AND name='Lead 3'") === 1);
checa("'voltar para Novo' limpa o status", conta("SELECT count(*) FROM leads WHERE name='Lead 5' AND status_id IS NULL") === 1);
checa(
  "o historico continua sabendo de qual planilha o lead veio",
  conta(`SELECT count(*) FROM leads WHERE broker_id='u-bia' AND import_id = '${primeira.ok ? primeira.importId : ""}'`) === 1199,
);

// Um lead só (botão na linha da tabela).
const umDeVolta = await transferirLeads(DB, admin, {
  campaignId: "camp",
  fromBrokerId: "u-bia",
  toBrokerId: "u-ana",
  leadIds: [idDe("Lead 1")],
});
checa(
  "transfere um lead unico",
  umDeVolta.ok && umDeVolta.transferidos === 1 &&
    conta("SELECT count(*) FROM leads WHERE name='Lead 1' AND broker_id='u-ana'") === 1,
  JSON.stringify(umDeVolta),
);
const unicoRepetido = await transferirLeads(DB, admin, {
  campaignId: "camp",
  fromBrokerId: "u-ana",
  toBrokerId: "u-bia",
  leadIds: [idDe("Lead 3")],
});
checa(
  "lead unico que o destino ja tem fica com a origem",
  unicoRepetido.ok && unicoRepetido.transferidos === 0 && unicoRepetido.jaTinha === 1 &&
    conta("SELECT count(*) FROM leads WHERE name='Lead 3' AND broker_id='u-ana'") === 1,
  JSON.stringify(unicoRepetido),
);

titulo("Painel da campanha (contas)");
{
  const st = [{ id: "st-a", name: "A", color: "blue", sort_order: 1, created_at: "" }];
  const t0 = "2026-12-01T10:00:00.000Z";
  const lead = (broker_id: string, status_id: string | null, notes: string | null, updated_at = t0) =>
    ({ broker_id, status_id, notes, created_at: t0, updated_at });
  const leadsPainel = [
    lead("ana", "st-a", "ligar"),
    lead("ana", null, null, "2026-12-05T09:00:00.000Z"),
    lead("ana", "st-apagado", null), // status que nao existe mais conta como Novo
    lead("bia", "st-a", null, "2026-12-03T09:00:00.000Z"),
  ];
  const g = resumirLeads(leadsPainel, st);
  checa("total geral", g.total === 4, String(g.total));
  checa("trabalhados = fora de Novo", g.trabalhados === 2, String(g.trabalhados));
  checa("Novo inclui status apagado", g.porStatus.get(VALOR_NOVO) === 2, String(g.porStatus.get(VALOR_NOVO)));
  checa("com nota", g.comNota === 1, String(g.comNota));
  checa("ultima mudanca e a mais recente", g.ultimaMudanca === "2026-12-05T09:00:00.000Z", String(g.ultimaMudanca));
  const pc = resumirPorCorretor(leadsPainel, st);
  checa("um resumo por corretor, maior primeiro", pc.map((r) => `${r.brokerId}:${r.total}`).join() === "ana:3,bia:1", pc.map((r) => r.brokerId).join());
  checa("lead nunca mexido nao conta como mudanca", resumirLeads([lead("x", null, null)], st).ultimaMudanca === null);
  checa("porcento sem divisao por zero", porcento(3, 0) === 0 && porcento(1, 3) === 33);
}

encerrar();
