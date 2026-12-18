# Acervo do Corretor

Plataforma interna para corretores acessarem materiais comerciais dos empreendimentos da construtora. Interface em pt-BR com dois perfis: **Corretor** e **Administrador**.

**Stack:** TanStack Start (React 19 + Vite) · Tailwind v4 · shadcn/ui · **tudo na Cloudflare**: Workers (site) + D1 (banco) + R2 (arquivos).

---

## Estado atual (atualizado em 2026-12-17)

O app está **no ar** no Cloudflare Workers, com **CI/CD automático**: todo envio
(push) para a branch `main` no GitHub roda os testes, atualiza o banco e
republica o site sozinho.

- **Repositório:** https://github.com/repos-mendes/acervodocorretor
  (voltou a ser **privado** em 28/07 — a API do GitHub responde 404 sem token,
  então quem quiser ver o resultado do CI precisa abrir a aba "Actions")
- **Hospedagem:** Cloudflare Workers (Worker `acervo-do-corretor`)
- **Link público:** https://acervo-do-corretor.leadrouter.workers.dev
- **CI/CD:** GitHub Actions — `.github/workflows/deploy.yml`.
  Segredos no GitHub: `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`.

### Feito em 17/12/2026: leads por campanha (no ar)

Três publicações no mesmo dia, todas com o CI verde (testes → build → D1 →
deploy) e o site respondendo:

| Commit | O que entrou |
|---|---|
| `2b7c4f0` | Leads por campanha: campanhas, status, importação de planilha por corretor, tela do corretor (migration `0003`) |
| `91520ce` | Histórico de importações com "Desfazer" + transferir leads entre corretores (migration `0004`) |
| `9d7dc72` | Transferir um lead único pela linha da tabela |

Detalhes de funcionamento em "Leads por campanha", mais abaixo.

**Validado em uso real (18/12/2026):** o Lucas confirmou que os leads estão
rodando no ar e os corretores já estão usando, sem problemas.

### Infraestrutura (provisionada em 28/07)

| Recurso | Nome | Observação |
|---|---|---|
| Banco | D1 `acervo` | id no `wrangler.jsonc`; migrations aplicadas |
| Arquivos | R2 `acervo-arquivos` | privado; o R2 precisou ser habilitado no painel |
| Segredo | `SESSION_SECRET` | no Worker; o `.dev.vars` local tem um **diferente** |

Conferido no ar: as páginas carregam, o portão de arquivos devolve 401 sem
login, e caminhos maliciosos são recusados com 400.

### Quem já está cadastrado (conferido no banco de produção em 28/07, fim do dia)

- **1 administrador**, ativo. A tela de "Primeiro acesso" **não aparece mais**.
- **3 corretores**, ativos e com PIN.
- 7 empreendimentos, 12 scripts, 5 categorias de arquivo (vindos do seed).

Para conferir isso de novo sem abrir o site (funciona na máquina do Lucas):

```bash
node node_modules/wrangler/bin/wrangler.js d1 execute acervo --remote \
  --config wrangler.jsonc --json \
  --command "select r.role, count(*) from user_roles r group by r.role"
```

Use `node node_modules/wrangler/bin/wrangler.js`, **não** `npx wrangler` — o
atalho do `npx` é bloqueado pela política de grupo desta máquina.

### O que ainda falta: só conteúdo, nada de código

Os 7 empreendimentos estão **publicados mas vazios**. Conferido no banco em
28/07: nenhum tem capa, descrição longa, endereço ou galeria; todos seguem como
"lançamento"; e há **0 arquivos** no sistema inteiro. Na prática, um corretor
que entrar hoje vê 7 cards sem foto e sem nada para baixar.

Tudo isso é trabalho de painel — subir arquivo e preencher campo — com os
materiais reais da construtora. SQL não sobe arquivo.

1. **Capas, galerias e materiais** de cada empreendimento.
2. **Situação comercial** de cada um (hoje todos como "lançamento"), endereço e
   descrição longa.

Estratégia combinada com o Lucas: fazer **um empreendimento primeiro**
(capa + descrição + 2 ou 3 materiais), conferir na tela do corretor se ficou
como ele imaginou, e só então repetir nos outros seis.

### Próximo passo de código: sistema de login com banco em D1 (definido em 2026-10-16)

O Lucas definiu como próximo passo **fazer um sistema de login, com o banco em
D1**. Isso reabre a decisão registrada em "Como entrar na plataforma" (PIN de 4
dígitos, sem sistema de autenticação).

Antes de codar, alinhar com o Lucas o que muda em relação ao que já existe:

- O app **já usa D1** (banco `acervo`), e as tabelas `profiles`, `user_roles` e
  `login_attempts` já guardam usuários, papéis e bloqueio por tentativas. O
  novo login deve partir desse schema, com migration nova, não de um banco
  separado.
- Confirmar como o **corretor** passa a entrar (e-mail/usuário e senha no lugar
  do PIN? convite? recuperação de senha?) e o que acontece com os PINs dos
  corretores já cadastrados.
- Manter o que já funciona: senha cifrada com PBKDF2 (teto de 100.000
  repetições no runtime), sessão em cookie assinado, regras em `access.ts` e os
  testes de `tests/login.test.ts` e `tests/acesso.test.ts`, que precisam ser
  atualizados junto.

### Laboratório de aprendizado: `aprendendo-login/` (desde 2026-10-19)

Antes de mexer no login real, o Lucas está **escrevendo à mão** um login
mínimo para aprender os conceitos, com o Claude como **mentor**. O progresso,
o plano das etapas e o glossário ficam em
[`aprendendo-login/DIARIO.md`](aprendendo-login/DIARIO.md) — **leia antes de
continuar a mentoria** e atualize o registro ao fim de cada sessão.

- **Quem digita é o Lucas.** O Claude explica, mostra trechos e revisa; não
  cria os arquivos do laboratório por ele.
- **Método:** do fundamento, linha por linha, com perguntas para o Lucas
  pesquisar e responder com as próprias palavras, mirando saber explicar cada
  conceito a um recrutador. Não despejar a etapa inteira de uma vez.
- É código à parte: fica fora de `src/`, do `tsconfig`, dos testes e do deploy.
  Usa só o que vem no Node 24 (`node:sqlite`, `node:crypto`, `node:http`).

---

## Rodando localmente

```bash
npm install
npm run dev:cloudflare    # http://localhost:8787
```

**Use `dev:cloudflare`, não `dev`.** O `npm run dev` (vite puro) não enxerga o
banco nem os arquivos — eles só existem dentro da Cloudflare. O
`dev:cloudflare` monta o site e sobe o `wrangler dev`, que **simula D1 e R2 na
sua máquina**, offline e sem custo, com dados separados dos de produção.

Para criar o banco local na primeira vez:

```bash
npx wrangler d1 migrations apply acervo --local
```

### 🚧 Problema conhecido na máquina do Lucas (28/07)

O `wrangler dev` **não sobe** neste Windows: o runtime da Cloudflare (workerd)
morre com "access violation" antes de abrir a porta. A própria mensagem aponta a
causa provável — **Microsoft Visual C++ Redistributable desatualizado**:
https://learn.microsoft.com/pt-br/cpp/windows/latest-supported-vc-redist

O que **funciona** nessa máquina: `npm install`, `npm run test`,
`npm run build:cloudflare` e o `npx wrangler` para comandos que não sobem
servidor (`d1 create`, `d1 migrations apply --remote`, `r2 bucket create`,
`secret put`). O CI no GitHub (Linux) não é afetado por nada disso.

**Enquanto não resolver:** testar publicando (o push na `main` republica em ~2
min) ou pedir à TI a atualização do redistributable.

> Nota histórica: o `CLAUDE.md` antigo dizia que "a política de grupo bloqueia
> `npm run`". Isso era impreciso — o que a política bloqueava era o executável
> `cross-env`, usado só para definir uma variável de ambiente no build. Ele foi
> **removido** em 28/07 (o preset agora está no `vite.config.ts`), então os
> comandos do projeto rodam normalmente. Esse bloqueio e o do workerd são
> problemas diferentes.

---

## Como entrar na plataforma

**Não existe sistema de autenticação, e isso é uma decisão, não uma pendência.**

> Em 2026-10-16 isso passou a ser o próximo passo: ver "Próximo passo de código"
> em "Estado atual". O que está descrito abaixo é o funcionamento de hoje.

| Perfil | Como entra |
|---|---|
| **Corretor** | PIN de 4 números. O padrão são os 4 últimos dígitos do telefone, mas o admin pode escolher outro no cadastro. |
| **Administrador** | E-mail e senha, pelo link "Sou administrador" na tela de login. |

- **Bloqueio após 3 erros**, por 15 minutos, contado **por endereço de origem**
  (o PIN vem sem nome de usuário, então não há como contar por pessoa). É o que
  impede um programa de varrer as 10.000 combinações. Constantes em
  `src/lib/db/login.ts`.
- O PIN fica **em texto** no banco de propósito: é um pedaço do telefone que o
  admin já conhece, e guardá-lo cifrado só impediria o admin de reenviá-lo a
  quem esqueceu. Quem protege o acesso é o bloqueio acima.
- A **senha do admin é diferente**: vai cifrada (PBKDF2) e nunca sai do
  servidor. **Não há recuperação por e-mail** — se perder, só mexendo no banco.

---

## Como os dados funcionam

### Banco: Cloudflare D1 (SQLite)

O schema vive em `migrations/`, aplicado com `wrangler d1 migrations apply`:

| Arquivo | Conteúdo |
|---|---|
| `0001_init.sql` | As 9 tabelas, com as regras do banco (PIN único, papéis válidos, etc.) |
| `0002_seed.sql` | As 5 categorias de arquivo, os 7 empreendimentos e os 12 scripts |
| `0003_leads.sql` | Campanhas, leads e status da negociação (com os 5 status iniciais) |
| `0004_lead_imports.sql` | Histórico de importações de planilha e `leads.import_id` |
| `0005_lead_notes.sql` | `leads.notes`: nota curta do corretor (até 500 caracteres) |

Os testes aplicam **todas** as migrations da pasta, em ordem — uma migration
nova entra nos testes sozinha.

Diferenças do Postgres que valem lembrar ao escrever SQL aqui: **sem ENUM**
(virou `TEXT` + `CHECK`), **sem array** (JSON em `TEXT`), **sem booleano**
(0/1). A conversão para o que as telas esperam acontece em
`src/lib/db/schema.ts`.

### Arquivos: Cloudflare R2

Bucket **privado**: nenhum arquivo tem endereço público. Tudo passa por
`/arquivos/<pasta>/<caminho>`, atendido por `src/lib/db/arquivos.ts`, que
confere a sessão antes de entregar. As pastas são `covers`, `galleries`,
`materials` e `avatars`.

Foi o R2 que resolveu o problema de custo: **download não é cobrado**, e o
piloto (10 corretores, ~800 MB) cabe folgado na camada gratuita de 10 GB.

### Como as telas falam com o banco

```
tela  →  src/lib/db/client.ts   (db.from("x").select("*").eq(...))
      →  src/lib/db/server.ts   (ponte com o framework)
      →  src/lib/db/query.ts    (monta o SQL, aplica as regras)
      →  D1
```

A interface `db.from(...)` foi mantida da versão anterior de propósito, para que
a migração não exigisse reescrever as 19 telas.

| Arquivo | Papel |
|---|---|
| `access.ts` | **Quem pode ver e escrever o quê.** Leia antes de mexer |
| `query.ts` | Motor: pedido → SQL. Não depende do framework (por isso é testável) |
| `server.ts` / `auth.ts` | Ponte com o TanStack Start (sessão, requisição, erros) |
| `client.ts` | O que as telas importam |
| `login.ts` / `password.ts` | Conferência de PIN e senha, bloqueio por tentativas |
| `session.ts` | O "crachá" assinado de quem está logado (cookie) |
| `arquivos.ts` | O portão do R2 |
| `leads.ts` / `leads-fn.ts` | Importação da planilha de leads (só admin, em lote) |
| `schema.ts` | Lista de tabelas/colunas + conversões |
| `bindings.ts` | Acesso ao D1 e ao R2 |

---

### Leads por campanha (feito em 2026-12-17)

O admin cria **campanhas** (Administração › Leads), sobe **uma planilha por
corretor** em cada campanha e mantém a lista de **status** da negociação. O
corretor abre "Campanhas de leads" no menu, escolhe a campanha e vê os
próprios leads (nome, telefone com botão de WhatsApp, e-mail) mudando o status
de cada um.

- **Regras** (`access.ts`): o corretor só vê os próprios leads, só de campanha
  ativa, e só altera `status_id` e `notes`. Não cria, não apaga, não vê campanha em que
  não tem lead. Para isso foi criada a regra `whereUser` (condição fixa em
  que cada `?` recebe o id de quem está logado).
- **Planilha** (`src/lib/planilha.ts`): `.xlsx` e `.csv` (com `;` ou `,`, em
  UTF-8 ou ANSI), lida **no navegador** com o `jszip` que já existia, com
  prévia antes de gravar. `.xls` antigo é recusado com instrução.
- **Importação** (`src/lib/db/leads.ts`): grava em lotes via `json_each`
  (1.000 leads = 2 consultas, por causa do limite de consultas do D1 gratuito)
  e não duplica quem já está com aquele corretor na campanha (mesmo telefone,
  ou mesmo e-mail se não houver telefone).
- **Histórico de importações** (aba dentro da campanha, só admin): cada
  planilha vira um registro em `lead_imports` (data, arquivo, corretor,
  importados / já existiam / ignorados, quem importou). Cada lead guarda o
  `import_id`, o que permite **desfazer** uma planilha subida por engano —
  apaga só os leads dela que ainda estão na lista (perdendo os status que o
  corretor marcou; a tela avisa quantos) e marca o registro com `undone_at`.
  Leads importados antes de 17/12/2026 ficam sem `import_id`. Desfazer só
  mexe nos leads que ainda estão com o corretor daquela importação.
- **Transferir leads** (admin, com um corretor selecionado no filtro):
  `transferirLeads` em `leads.ts`. Move todos os leads do corretor na
  campanha, só os do filtro atual, ou um lead só (botão na linha da
  tabela, sem precisar filtrar o corretor); opcionalmente volta o status para
  "Novo". Contato que o destino já tem (mesma regra de duplicado da
  importação) fica com a origem. Um `UPDATE` por lote de 500 ids.
- **Notas** (18/12/2026): coluna "Notas" nas duas telas (no admin, no lugar
  de "Atualizado"), em estilo **post-it** (`components/acervo/LeadNote.tsx`):
  bilhete amarelo de letra pequena na linha (ou "+ Nota"); clicar abre o
  bilhete para escrever. Salva ao fechar (clicar fora, "Pronto" ou
  Ctrl+Enter); Esc fecha sem salvar. Até 500 caracteres (o banco recusa mais). A nota acompanha o lead
  numa transferência.
- **Painel** (18/12/2026, aba ao lado do "Histórico de importações", só
  admin): `components/acervo/LeadDashboard.tsx`. Números gerais (leads,
  trabalhados = fora de "Novo", ainda em "Novo", com nota), barras por status
  e tabela por corretor (cada status, % trabalhados, notas, última mudança).
  Calculado no navegador a partir dos leads que a tela já carrega
  (`resumirLeads` / `resumirPorCorretor` em `src/lib/leads.ts`, testadas em
  `tests/leads.test.ts`) — nenhuma consulta nova ao D1. "Última mudança" vem
  do `updated_at` e conta também transferência feita pelo admin.
- Lead sem status = **"Novo"**. Apagar um status devolve os leads para "Novo";
  apagar a campanha apaga os leads dela (a tela avisa).

## ⚠️ Segurança: leia antes de mexer em `access.ts`

No Supabase as regras de quem-vê-o-quê moravam **dentro do banco** (RLS): mesmo
um erro no app não deixava um corretor ver o que não devia. **O D1 não tem esse
recurso.** As regras passaram a ser código nosso, em `src/lib/db/access.ts`.
Afrouxar uma linha ali afrouxa o app inteiro.

Por isso existe `tests/acesso.test.ts`, que roda o motor real contra um SQLite
real e confere cada porta. **Se você mudar `access.ts` e um teste falhar, o
teste provavelmente está certo.**

---

## Testes

```bash
npm run test
```

Cinco suítes, ~200 verificações, sem precisar de servidor nem de internet
(usam `node:sqlite` e um R2 de mentira):

| Suíte | O que garante |
|---|---|
| `tests/schema.test.ts` | As migrations aplicam, o seed não duplica, as regras do banco pegam |
| `tests/acesso.test.ts` | O corretor não vê rascunho, não lê o colega, não escreve o que não deve |
| `tests/login.test.ts` | PIN, bloqueio em 3 erros, senha do admin cifrada |
| `tests/arquivos.test.ts` | O portão do R2: sessão, permissões, caminhos maliciosos |
| `tests/leads.test.ts` | Leitura de .xlsx/.csv, importação em lote, sem duplicar |

O CI roda tudo antes de publicar: teste vermelho não vira deploy.

**O que os testes NÃO cobrem:** o app rodando de verdade. Eles usam bancos de
mentira, então a primeira execução real ainda pode esbarrar em coisas como o
cookie de sessão viajando ou o upload de um PDF grande. Clique no app inteiro
antes de confiar — e veja o problema conhecido do `wrangler dev` acima.

O que **já foi conferido de verdade** (28/07): o build para a Cloudflare passa, e
os bindings `DB` (D1) e `FILES` (R2) chegam na configuração que o Nitro gera em
`.output/server/wrangler.json` — era o principal risco técnico da migração.

---

## Deploy

Automático a cada push na `main`. Manual:

```bash
npx wrangler login    # primeira vez
npm run deploy
```

O `wrangler.jsonc` aponta o Worker, o banco D1 (`DB`) e o bucket R2 (`FILES`).
O `database_id` é público — pode ficar no GitHub. O `SESSION_SECRET`, não.

### Gerenciador de pacotes: npm (padronizado)

O projeto usa **npm** em todos os lugares (local e CI). O único lockfile é
`package-lock.json`, e o CI depende dele via `npm ci`. **Não** adicionar
`bun.lock`, `bunfig.toml` ou `yarn.lock` — misturar gerenciadores faz os locks
desencontrarem (versões diferentes no PC e no servidor).

> ⚠️ **Nota para o Claude (assistente):** se em algum momento o **bun** passar a
> ser tecnicamente melhor para este caso (ex.: tempo de build/instalação virar
> gargalo real, ou surgir necessidade da proteção de supply-chain
> `minimumReleaseAge`), **avise o Lucas** — ele quer ser consultado antes de
> qualquer migração. Trocar exige alinhar CI + docs + lockfile juntos.

---

## Histórico das decisões de backend

Vale registrar para ninguém reabrir discussão encerrada:

- **Supabase (27/07)** — escolhido porque o código de autenticação dele já
  estava pronto no projeto.
- **Revertido (28/07)** — o Lucas definiu que o login seria um **PIN de 4
  dígitos, sem sistema de autenticação**. Isso derrubou o único motivo do
  Supabase: sem o login dele, o RLS não servia e o PIN teria que ser escrito de
  qualquer forma. Ficariam dois fornecedores e a cota de 5 GB de download/mês.
- **Cloudflare D1 + R2 (28/07, atual)** — uma conta só, custo zero, download
  ilimitado. Todo o código do Supabase foi removido nesta data.
- **Google Drive** — descartado antes disso. Vídeo como link externo continua
  **adiado**: não implementar sem pedido.
