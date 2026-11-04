# Diário de aprendizado — sistema de login

Laboratório onde o Lucas escreve **à mão**, com o Claude como mentor, o mínimo
necessário para um sistema de login funcionar. Fica **fora** do código do app
(`src/`): nada aqui vai para o ar nem interfere nos testes ou no deploy.

## Combinado

- **Quem digita o código é o Lucas.** O Claude explica o conceito, mostra o
  trecho e o porquê de cada linha, e revisa o que foi escrito. Não escreve os
  arquivos por ele.
- **Do fundamento, linha por linha.** Nada é "mágica": cada nome de pasta,
  palavra e símbolo tem um porquê. O Claude dá uma pista e uma **pergunta para
  pesquisar**; o Lucas pesquisa e responde com as próprias palavras; o Claude
  corrige ou completa.
- **Pensando no recrutador.** Cada conceito termina com o Lucas escrevendo como
  explicaria aquilo numa entrevista (seção "Como eu explicaria", abaixo).
- Uma etapa por vez: só avança quando a anterior roda e foi entendida.
- **O Claude anota no diário durante a sessão** (perguntas novas, conceitos,
  registro). O Lucas recarrega o arquivo no VS Code antes de editar, para o
  Ctrl+S não ser recusado.
- Sem instalar nada: tudo usa o que já vem no Node 24 (`node:sqlite`,
  `node:crypto`, `node:http`). Para rodar: `node src/arquivo.ts`, sempre de
  dentro da pasta `aprendendo-login`.
- O SQLite usado aqui é o **mesmo motor do D1** da Cloudflare, então o SQL
  aprendido vale para o projeto real.

## O mapa: as 4 peças de qualquer login

Analogia: a **portaria de um prédio**.

| Peça | Na portaria | No código |
|---|---|---|
| 1. Cadastro | O morador é registrado na lista | Linha na tabela `usuarios` |
| 2. Senha cifrada | O porteiro guarda a "impressão digital" da senha, não a senha | `hash` com PBKDF2 + sal |
| 3. Conferência | Na chegada, o porteiro compara a digital | Cifrar o que foi digitado e comparar |
| 4. Sessão | Ele entrega um **crachá** para não pedir senha a cada porta | Token guardado em cookie |

## Estrutura planejada (criada pelo Lucas, etapa por etapa)

```
aprendendo-login/
├── DIARIO.md        ← este arquivo
├── .gitignore       ← ignora dados/ (conferido com git check-ignore em 22/10)
├── tsconfig.json    ← regras do revisor TypeScript só do laboratório (Node, não site)
├── ola.ts           ← etapa 0
├── dados/           ← onde o banco (login.db) é criado
└── src/
    ├── banco.ts     ← etapa 1: abre o banco e cria as tabelas
    ├── senha.ts     ← etapa 2: cifrar e conferir senha
    ├── usuarios.ts  ← etapas 3 e 4: cadastrar e entrar
    ├── sessao.ts    ← etapa 5: crachá (criar, conferir, apagar)
    └── servidor.ts  ← etapa 6: o site com as rotas
```

## Trilha

- [x] **Etapa 0 — Rodar TypeScript no Node.** `ola.ts` imprime "ola mundo!".
- [ ] **Etapa 1 — Banco.** Abrir o SQLite e criar a tabela `usuarios`.
      _Em andamento: preparação pronta (`src/`, `dados/`, `.gitignore`,
      `tsconfig.json`); linha 1 do `banco.ts` (`import`) escrita e rodando._
- [ ] **Etapa 2 — Senha.** Cifrar com PBKDF2 + sal; conferir sem revelar.
- [ ] **Etapa 3 — Cadastro.** `cadastrar(email, senha)` grava no banco.
- [ ] **Etapa 4 — Login.** `entrar(email, senha)` confere; erro sempre genérico.
- [ ] **Etapa 5 — Sessão.** Gerar o crachá, guardar, conferir e encerrar.
- [ ] **Etapa 6 — Servidor.** Rotas `/cadastro`, `/entrar`, `/eu`, `/sair` com cookie.
- [ ] **Etapa 7 (extra) — Bloqueio por tentativas** e comparação com o app real
      (`src/lib/db/login.ts`, `password.ts`, `session.ts`).

## Perguntas em aberto (para pesquisar)

| # | Pergunta | Resposta do Lucas | Conferido |
|---|---|---|---|
| 1 | De onde vem o nome `src`? O que costuma ficar **fora** dela? |src vem de sorce que é onde fica o código fonte do projeto, tudo que não é código compilado fica fora dessa pasta. Imagino que como estou escrevendo um projeto de login vou escrever a lógica do projeto nessa pasta | ⚠️ Quase: o compilado é que fica **fora** (ver revisão de 21/10) |
| 2 | Por que separar `dados/` do código? O banco deve ir para o GitHub? |dados são informações dinâmicas e o código informações estáticas, misturar causaria problemas em atualizações da aplicação. O banco não vai para o github por questões de privacidade e tamanho e deve entrar no .gitignore| ✅ Certo (21/10) |
| 3 | O que é um módulo e por que dividir o código em vários arquivos? |módulo são arquivos de texto basicamente. Ele serve para organizar a lógica do código, ou seja, o que é lógica de negócio eu deixo em um arquivo, como eu me conecto com o banco de dados em outro, calculos em outro etc e eu posso importar ou módulos entre si. Essa divisão é importante para escalabilidade, manutenção e organização do código | ⚠️ Faltou o que define um módulo: escopo próprio + export (21/10) |
| 4 | Qual a diferença entre `import { X }` e `import X`? |import {x} faz a importação de uma exportação específica e precisa ser exatamente nomeada, e import x faz a importação da exportação padrão definida no arquivo de origem | ✅ Certo (21/10) |
| 5 | Por que `node:sqlite` tem o `node:` na frente? |para garantir que a importação do arquivo sqlite seja exatamente de dentro do módulo interno do node, boa legibilidade e anunciar ao sistema que aquele arquivo foi feito pra rodar dentro do ecosistema/ambiente do node | ⚠️ Faltou o motivo principal: não confundir com pacote do npm (21/10) |
| 6 | O que significa o "Sync" em `DatabaseSync`? (síncrono × assíncrono) |significa que toda oepração e consulta feita no banco de dados são feitos de forma sincronizada e pausa toda a execução do node até que tenha uma resposta da requisição. assincrono ou Async por sua vez é o contrário, qualquer operação no banco de dados não impede que outras aplicações rodadno no node continue rodando e tbm não afetaria outros usuários, pois no sincrono a cada requisição ao banco o servidor congelaria para todos | ✅ Certo, com um ajuste de termo (21/10) |
| 7 | SQLite × Postgres: qual a diferença de um banco "arquivo" para um banco "servidor"? |SQlite é um arquivo.db dentro da minha base de código que eu crio e acesso e mantenho de maneira simples, o PostgreSQL é um sistema gerenciador de banco de dados que pode rodar na minha máquina ou em servidores, não é um arquivo e sim um servidor que recebe requisições via API | ⚠️ Conversa por rede, não "API"; e o .db fica fora do código (21/10) |
| 8 | Por que guardar senha em texto é perigoso mesmo que só eu acesse o banco? |pois não é apenas o banco que é exposto a internet e sim a aplicação completa e o risco de qualquer vulnerabilidade na aplicação é um risco ao banco, o correto é utilizar de algoritmos que somam um hash a senha para ser validado sem ngm alem do cliente saber a senha real | ⚠️ Faltou reuso de senha; hash não "soma" nada (21/10) |
| 9 | **Desafio:** no app real o PIN do corretor fica **em texto** no banco, de propósito. Isso contradiz a resposta 8? O que torna o PIN diferente? (pista: `CLAUDE.md`, "Como entrar na plataforma") |A diferença é que nesse app não existe conteúdo sensível por isso a forma de acesso é menos rígida, a aplicação utiliza um pin de 4 digitos com hate limit de 3 tentativas por usuario que impede de fazer milhares de requisições e a aplicação cair. Por ser um número específico é muito difícil dessa senha ser uma senha compartilhada com outras plataformas | ✅ Reuso certo; ajustes: "rate limit", por endereço (não por usuário), protege contra força bruta (21/10) |
| 10 | Por que o nome `.gitignore` começa com ponto? (pista: pesquisar *dotfile* / "arquivo oculto" no Linux) |Os arquivos dotfile (que começam com .) servem para ocultar e guardar configurações personalizadas de determinado ambiente | ✅ Certo; oculto ≠ secreto (o .gitignore vai pro GitHub) (21/10) |
| 11 | Por que o Git não mostra uma pasta **vazia** no `git status`? (pista: "git empty directory") |O Git não rastreia pastas, ele rastreia apenas o conteúdo dos arquivos e o caminho até eles (path). Caso seja necessário manter a pasta vazia no rastreio, utilizamos uma pasta chamada .gitkeep.  | ✅ Certo; ajuste: `.gitkeep` é um **arquivo** vazio, e é convenção da comunidade, não recurso do Git (22/10) |
| 12 | Caminho **relativo** × **absoluto**: qual a diferença? O que `.` e `..` querem dizer num caminho? |Caminho absoluto Especifica a localização exata e completa de um arquivo ou diretório a partir da raiz do sistema de arquivos. Caminho relativo Especifica a localização de um arquivo ou diretório em relação à pasta atual onde seu código/terminal está situado. .	A pasta atual (onde você está agora) - ..	A pasta pai (sobe um nível na hierarquia de diretórios).	cd .. (volta para a pasta anterior)| ✅ Certo; detalhe: `..` é a pasta **pai** (de cima), não necessariamente a "anterior" onde você estava (22/10) |
| 13 | O `banco.ts` só com o `import` roda sem fazer nada. O que esse teste provou? (pista: testar `"node:sqlitee"` e comparar as mensagens) |o teste "node src/banco.ts" testa se a árvore de dependência está correta, sem executar o código | ⚠️ O código **é** executado (o `import` roda); só não há nada depois dele. Provou que o módulo existe e o Node consegue carregá-lo. Teste do `sqlitee` feito: `ERR_UNKNOWN_BUILTIN_MODULE` (erro, para) × `ExperimentalWarning` (aviso, segue) ✅ (22/10) |
| 14 | O Node 24 roda `.ts` "apagando os tipos" (*type stripping*). O que isso quer dizer, e por que o Node não avisa quando o tipo está errado, só o VS Code? |Quando rodamos um arquivo .ts o node não compila o código ele apenas faz uma leitura rápida para transformar o código em .JS, ou seja, ele remove tipos para executar o código diretamente sem precisar de ferramentas externas. O Node.js ignora erros de tipagem porque o motor de execução do Node é um interpretador JavaScript, não um compilador TypeScript. E essa decisão de design leva em consideração desempenho, divisão de responsabilidades e incopatibilidade em tempo de execução. | ✅ No geral; ajustes: não gera arquivo `.js` (troca os tipos por espaços, na memória); o motivo central é que conferir tipos exige o compilador TypeScript inteiro, que é lento, e os tipos não existem em tempo de execução (22/10) |
| 15 | O que é o `strict` do TypeScript, e por que quase todo projeto profissional liga? | Strict é uma configuração do Typescript que lifa um conjunto de regras rigorosas de checagem de tipos, e isso beneficia diretamente a migração de códigos java script antigos e força a escrever um código mais seguro e explicito | ⚠️ Definição certa; mas o `strict` **dificulta** migrar JS antigo (migrações costumam começar com ele desligado). O ganho é pegar bugs antes de rodar, principalmente o `undefined` esquecido (22/10) |

| 16 | **Armadilha:** `"dados/login.db"` é relativo **a quê**: à pasta do `banco.ts` ou à pasta onde o terminal está? (testar rodando da raiz: `node aprendendo-login/src/banco.ts`) |A pasta onde está o banco | ❌ É relativo à pasta do **terminal** (o *diretório de trabalho*, `process.cwd()`), não à do arquivo. Rodado da raiz, quebra na linha 2: a raiz não tem `dados/` (22/10) |
| 17 | Qual a diferença entre `const` e `let`? O que a palavra `new` faz? |const cria uma constante cuja referencia não pode ser reatribuida, let cria uma variável que pode ter seu valor reatribuído depois, new cria e inicia um novo objeto baseado em uma classe/construtor existente | ✅ Certo, inclusive o detalhe de "referência" (22/10) |

## Como eu explicaria (para um recrutador)-

2 - Dados são informações dinâmicas que mudam sozinhas, e o código muda com decisões minhas, a separação é importante para que, por exemplo, em atualizações da aplicação os dados não se perderem ou se corromperem. Por isso o banco fica fora do git e cada ambiente tem os seus dados.

6 - síncrono é a forma como o meu código recebe uma informação, nesse caso, o código recebe, espera e retorna algo sem executar nenhuma outra tarefa simultânea. Assíncrono também é uma forma de receber uma informação, porém nesse caso, meu código recebe, mas consegue atender outras requisições enquanto espera o retorno da primeira.

8 - Manter a senha em texto é um erro por que as pessoas repetem senha, e um possível acesso as senhas do banco seria um acesso a varios outros sistemas. o correto é utilizar um algoritmo que usa um hash para transformar a senha em um valor e validar isso dentro do servidor sem ngm além do cliente saber a senha real

_Revisão de 21/10: as três frases (2, 6 e 8) estão ✅. Na 6, retoque opcional:
"o síncrono espera **parado**, sem fazer mais nada" deixa o contraste mais nítido._

## Conceitos aprendidos

_(glossário que cresce a cada etapa, nas palavras do Lucas quando possível)_

- **Módulo:** arquivo com escopo próprio; só sai dele o que for `export`ado.
- **Síncrono × assíncrono:** o que o código faz *enquanto espera*. Síncrono
  fica parado; assíncrono atende outras coisas e volta quando o resultado chega
  (o garçom que não fica plantado na cozinha).
- **Concorrente × paralelo:** o Node é concorrente (um trabalhador que alterna
  aproveitando as esperas), não paralelo (vários trabalhando no mesmo instante).
- **Hash:** transforma a senha num valor de mão única. **Sal:** o que se soma à
  senha antes do hash (etapa 2).
- **Força bruta:** testar todas as combinações. **Rate limit:** limitar as
  tentativas para impedir isso (no app real, 3 erros por endereço de origem).
- **Dotfile:** arquivo que começa com ponto; fica oculto na listagem, mas não é
  secreto (o `.gitignore` vai para o GitHub).
- **`git check-ignore -v <caminho>`:** pergunta ao Git se o caminho é ignorado
  e por qual regra (arquivo:linha:regra). Sem resposta = não ignorado.
- **Caminho relativo:** depende da pasta onde o terminal está. Olhar o prompt
  antes de rodar (o `check-ignore` da raiz deu uma resposta enganosa).
- **Aviso × erro:** aviso (*warning*) deixa o programa seguir; erro (*error*)
  para tudo. A cor engana, leia a palavra. O `ExperimentalWarning` do SQLite é
  só aviso.
- **Os dois fiscais:** o **Node** executa (terminal); o **TypeScript** revisa
  sem executar (aba Problemas do VS Code). Um pode reclamar e o outro não.
- **`tsconfig.json`:** as regras do revisor. O da raiz é do site (navegador,
  só tipos do Vite); o laboratório tem o próprio, com `"types": ["node"]`.
  `noEmit` = só revisa, não gera `.js` (sem ele, o `tsc` espalhou `.js` pela
  pasta, já apagados).
- **Arquivo não salvo:** o Git e o Node só enxergam o que está no disco. A
  bolinha ● na aba do VS Code = não salvo.
- **Type stripping:** o Node apaga os tipos e roda o que sobra, sem conferir
  nada. Quem confere é o TypeScript, antes. Tipos não existem em execução.
- **`strict`:** liga as checagens rigorosas; a mais valiosa obriga a tratar o
  caso `undefined` (ex.: "usuário não encontrado" no login).
- **`.gitkeep`:** arquivo vazio, por convenção, para o Git guardar uma pasta
  que de outro jeito estaria vazia.

## Registro das sessões

### 2026-10-19
- Criado o laboratório e este diário. Etapa 0 concluída (`ola.ts` roda no
  Node 24.14).
- Próximo: etapa 1 (banco).
- Lucas pediu um método mais "do fundamento": linha por linha, com perguntas
  para pesquisar e foco em saber explicar a um recrutador. Etapa 1 recomeçou
  nesse formato, pela estrutura de pastas e pela linha 1 (`import`).

### 2026-10-21
- Lucas respondeu as perguntas 1 a 8; Claude revisou (coluna "Conferido").
  Pontos que mais precisaram de ajuste: síncrono × assíncrono (estava misturado
  com arquivo × servidor) e o motivo do `node:` (não confundir com pacote npm).
- Desafio novo (9): por que o PIN do app real pode ficar em texto. Lucas chegou
  no reuso de senha; completamos com rate limit por endereço e força bruta.
- Pergunta 10 (dotfile) respondida.
- Escritas as frases de recrutador das perguntas 2, 6 e 8.
- Aprendizado de ferramenta: se o Claude altera o diário enquanto ele está
  aberto no VS Code, o Ctrl+S é recusado. Combinado: o Claude só anota no fim
  da sessão (ou quando pedido), e o Lucas recarrega o arquivo antes de editar.
- ~~Próximo: criar `src/`, `dados/` e `.gitignore`; depois linha 1 do
  `banco.ts`.~~ Feito em 22/10.

### 2026-10-22
- Lucas criou `src/`, `dados/` e o `.gitignore`. Aprendeu a conferir com
  `git check-ignore -v`; rodado da raiz deu resposta enganosa (caminho
  relativo), de dentro da pasta deu `aprendendo-login/.gitignore:1` ✅.
- Linha 1 do `banco.ts` (`import { DatabaseSync } from "node:sqlite"`) roda;
  o `ExperimentalWarning` assustou, mas é aviso, não erro.
- A aba Problemas acusou "não encontro `node:sqlite`": o revisor estava sem os
  tipos do Node. Lucas criou o `tsconfig.json` do laboratório (partiu de uma
  sugestão do completador, revisada linha a linha; tirou `outDir`, que brigava
  com `noEmit`). A aba limpou.
- Combinado novo: **o Claude anota no diário durante a sessão**, à medida que
  surgem perguntas (pedido do Lucas). Antes de editar o diário, recarregar.
- Perguntas novas: 11 a 15. Lucas respondeu; revisadas (11, 12 e 14 ✅;
  13 e 15 com ajuste). Teste do `"node:sqlitee"` feito: deu o erro esperado.
- Linha 2 do `banco.ts` apresentada: `const banco = new DatabaseSync("dados/login.db");`.
  Perguntas 16 (relativo a quê?) e 17 (`const`/`let`/`new`).
- Linha 2 rodou: `dados/login.db` criado (0 bytes, ainda sem tabela) e o
  `git status --ignored` mostra `!! dados/` (ignorada) ✅. Resposta 17 ✅;
  16 ❌ (relativo ao terminal, não ao arquivo).
- ~~Voltar o import para `"node:sqlite"`, rodar a linha 2, responder 16 e
  17.~~ Feito.
- **Próximo (continuar daqui):**
  1. Lucas escreve em "Como eu explicaria" as frases da 14, 15 e 16
     (pendentes, opcionais mas recomendadas).
  2. Linha 3 do `banco.ts`: criar a tabela `usuarios` com `CREATE TABLE`,
     mostrada **por partes** (cada coluna com seu porquê: `id`, `email`
     único, `hash` e `sal` da senha, data de criação).
  3. Fica para depois: caminho relativo ao **arquivo** (`import.meta.url`) em
     vez do diretório de trabalho; por enquanto, rodar sempre de dentro de
     `aprendendo-login`.
