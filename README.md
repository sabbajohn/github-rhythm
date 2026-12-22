# GitRhythm

Uma retrospectiva visual de commits públicos no GitHub. Informe um usuário, escolha o ano e o fuso, e explore calendário diário, mapa de dia/horário, picos, sequências e um cartão PNG. Sem conta, sem banco de dados e sem dependências de execução.

### Três faixas para explorar
1. **Pulso:** gire o mapa 3D com o mouse, o toque ou os botões. A altura das 168 colunas representa a contagem por dia da semana e hora em escala logarítmica. Selecione uma coluna para ler o número exato, use as setas com o mapa em foco ou troque para a grade 2D.
2. **Calendário:** veja os dias ativos, sequências e o mês em que você mais registrou commits.
3. **Assinatura:** compare as 24 horas e descubra seu perfil de registros. O botão **Baixar cartão PNG** exporta o resumo localmente.

A abertura e as transições respeitam a preferência de movimento reduzido. O mapa usa projeção ortográfica de geometria 3D em Canvas, sem WebGL, bibliotecas externas ou animação contínua.

### Cards de perfil e selos
Abra **Cards para README**, escolha **Perfil sonoro** ou **Coleção de selos**, baixe o SVG e coloque-o **na mesma pasta do README.md** no repositório do seu perfil. Cole o Markdown fornecido. O SVG funciona no GitHub sem JavaScript, fonte remota ou serviço de imagem. O cartão é uma fotografia: para renovar, substitua o SVG conservando o nome. O cartão PNG continua disponível.

Os seis selos usam contagens observadas: primeiro commit, 2 e 10 dias distintos, 3 meses, 4 trimestres e 12 meses. Cada selo mostra a regra e o progresso, sem exigir noites, fins de semana ou uma jornada contínua. **Acompanhar neste navegador** guarda somente os seis contadores limitados por selo para aquele usuário, ano e fuso. Na próxima consulta completa compara a amostra com a anterior. Uma consulta parcial não substitui a referência; o modo de exemplo não grava referências. Não há telemetria, conta nem monitoramento em segundo plano. **Esquecer acompanhamento** apaga a referência. O índice público pode mudar entre consultas; não inferimos a data original da conquista.

Para regenerar o SVG no seu próprio computador (Node 20+), com a CLI deste repositório:
```sh
node scripts/readme-card.mjs octocat 2025 America/Sao_Paulo ritmo
node scripts/readme-card.mjs octocat 2025 UTC selos ../meu-perfil/gitrhythm-selos-2025.svg
```
Use `--demo` em vez do usuário para um exemplo sem rede. A CLI consulta apenas os dados públicos sem token e mantém o arquivo anterior se a consulta falhar ou for parcial. Ela não faz commit, push nem instala workflows.

### Exemplo do cartão compartilhável

![Cartão GitRhythm de demonstração, dados sintéticos](docs/preview-card.png)

## Rodar localmente

Requer Node.js 20+.

```sh
npm test
npm start
# http://127.0.0.1:4173
```

O servidor usa por padrão a API pública sem autenticação. Para ampliar o orçamento de buscas no servidor, defina opcionalmente **`GITHUB_TOKEN` somente no ambiente do servidor**, com uma credencial de leitura que não tenha acesso a repositórios privados. Nunca use prefixos de env público, query strings, armazenamento do browser ou arquivos versionados para o segredo. Mesmo com token, o aplicativo força `is:public` e descarta resultados sem indicação explícita de repositório público. `HOST` e `PORT` podem ser configurados. Para expor um servidor à rede, aplique TLS e limitação de requisições no proxy (o protótipo limita concorrência, paginação e usa cache em memória).

## GitHub Pages e hospedagem estática

Versão pública: [Abrir GitRhythm](https://gitrhythm.sabbajohn.com/).

Publique apenas `public/` como raiz do site. Em qualquer hospedagem estática, inclusive GitHub Pages com domínio personalizado, o navegador consulta diretamente a API pública do GitHub, **sem token**. O servidor Node sinaliza seu próprio modo automaticamente; para selecionar explicitamente o modo estático, adicione `?mode=static`. Os caminhos de assets são relativos e aceitam subpastas. Não é preciso publicar/chamar o servidor Node para este modo. O GitHub aplica limites de busca por origem/IP: aguarde novas cotas caso necessário, reduza o recorte de ano ou use o servidor opcional. O exemplo sintético não faz chamadas externas. O host deve servir `.js` com MIME JavaScript; não use `file://`.

## O que a retrospectiva mede

- Busca commits **públicos indexados na branch padrão**, atribuídos ao login. Não é a contagem do calendário nativo do GitHub e não inclui todos os commits, outras branches, repositórios privados, PRs, issues, revisões ou autores sem correspondência.
- Pela **data de autoria**, converte para o fuso escolhido e filtra o ano local. Remove SHAs repetidos sem retornar SHAs, nomes de repositórios, e-mails, mensagens, URLs de commits ou organizações.
- Picos indicam maior contagem observada. Empates exibem a primeira categoria em ordem cronológica. Dias ativos têm um ou mais commits; a sequência conta dias consecutivos; primeiro/último são medianas dos dias ativos.
- O "modo" descreve a faixa de horário mais representada na amostra. Requer 20 commits e 5 dias ativos; sem uma faixa com pelo menos 40%, aparece "Ritmo variado". Faixas: manhã 05–11h, tarde 12–17h, noite 18–23h, madrugada 00–04h. Não mede cronotipo, horas trabalhadas, desempenho ou produtividade; não é ranking.
- A consulta divide recortes que passam de 1.000 resultados ou são sinalizados como incompletos, respeita limites, serializa cada coleta e identifica resultados parciais. Um dia que exceder o teto, inconsistência de índice, interrupção ou orçamento de requisições pode truncar o resultado. "Coleta parcial" também aparece no cartão. Mesmo sem alertas, o escopo continua sendo o do índice público.
- O servidor mantém até 32 consultas em memória por tempo curto. Não grava perfis; o modo estático envia o login consultado ao próprio GitHub. O cartão é produzido localmente e compartilhado apenas se a pessoa escolher. Ele inclui o login informado e números agregados, sem repositórios ou empregadores.
- "Ver exemplo" usa dados sintéticos; eles são marcados no dashboard e no PNG.

## Arquitetura

- `public/github.js`: consulta compartilhada, tratamento de página incompleta, rate limit, data local e escopo público.
- `public/stage.js`: câmera, projeção 3D, seleção e controles do mapa.
- `public/stats.js`: métricas puras e dados sintéticos.
- `public/index.html`, `public/style.css`, `public/app.js`: retrospectiva e exportação PNG.
- `server.mjs`: HTTP opcional, assets allowlist, cache, validação e limite de concorrência.
- `test/gitrhythm.test.mjs`: validações, API simulada e entrada HTTP.

Fontes: [GitHub — Searching commits](https://docs.github.com/en/search-github/searching-on-github/searching-commits) e [GitHub — REST Search](https://docs.github.com/en/rest/search/search).

Projeto independente, sem afiliação com GitHub.

Para publicar via Actions, copie `deploy/pages.workflow.example.yml` para `.github/workflows/pages.yml`, configure **Settings → Pages → Source → GitHub Actions** e acione o workflow manualmente. O arquivo de exemplo não publica nada sozinho.

## Calendário do perfil ≠ commits com horário
O calendário oficial do perfil GitHub agrega contribuições de tipos distintos, potencialmente incluindo atividade anônima de repositórios privados **se a pessoa habilitou essa exibição no GitHub**. Não é uma indexação de repositórios privados. A contagem de contribuições restritas, quando visível para o observador, não deve ser somada novamente ao total. Um zero de restritas não prova que não houve trabalho privado. As datas do calendário são as fornecidas pelo GitHub para o período consultado (delimitado em UTC); o fuso do mapa de autoria não desloca esses dias. Para commits com horário, estatísticas, selos e cartões, a fonte continua sendo apenas a busca pública. Não somamos os dois conjuntos nem inferimos horários privados.

O servidor Node oferece a rota opcional `GET /api/profile-calendar?login=USUARIO&year=ANO`. O JSON contém apenas total, contagem restrita e contagens por data; nenhum repositório, mensagem, SHA ou identidade do leitor. Configure **apenas no servidor** `GITRHYTHM_PROFILE_TOKEN`: use uma credencial dedicada de leitura pública, de uma conta observadora sem acesso a repositórios privados. Não use a conta do titular, um token da organização, ou o token de CI. Não solicitamos tokens a visitantes. O servidor falha fechado se detectar leitor com acesso privado, escopos abrangentes, dados inválidos ou consulta ao próprio observador. A API requer disponibilidade e cota do GitHub. Em uma implantação pública aplique limites por IP no proxy.

No Pages sem backend, o app explica a cobertura limitada e oferece o link direto do perfil. Para conectar um servidor escolhido por quem hospeda: defina no HTML o `content` da meta `gitrhythm-profile-api` como a **URL HTTPS completa** da rota, e no servidor `GITRHYTHM_FRONTEND_ORIGIN` como a origem exata do frontend (sem caminho, barra final ou curinga). Nunca inclua credencial na URL ou na meta. A falha de qualquer fonte não invalida a outra.

Referências: [regras das contribuições no perfil](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference) e [ContributionsCollection no GraphQL](https://docs.github.com/en/graphql/reference/objects#contributionscollection).

A consulta oficial bem-sucedida também permite baixar os SVGs **calendário** e **temporadas**. São outras capas: usam as contribuições do perfil, não exibem horários nem nomes de repositórios. Para gerá-las sem publicar nada automaticamente, configure o leitor público dedicado no seu servidor e rode:
```sh
node scripts/profile-card.mjs octocat 2025 calendario ./gitrhythm-perfil-calendario-2025.svg
node scripts/profile-card.mjs octocat 2025 temporadas ./gitrhythm-perfil-temporadas-2025.svg
```
Se já obteve diretamente da sua API um JSON oficial verificado, passe seu caminho como último argumento (após o destino SVG). A CLI valida usuário, ano, datas e soma dos dias; não substitui arquivos se a validação falhar. Validar o formato não autentica a proveniência de um JSON recebido de terceiros.

## Serviço Node no Coolify / Nginx Proxy Manager
O Dockerfile usa Node oficial, executa como usuário não-root, sem instalação de pacotes ou persistência. Use o build **Dockerfile**, porta interna **4173**, e o hostname do serviço na rede privada do proxy já usado; TLS é terminado pelo Nginx Proxy Manager. Não publique a porta do Node na internet e não envie tokens como argumentos de build. O check interno `/healthz` verifica o processo sem gastar cotas nem testar credenciais externas. As variáveis documentadas em `.env.example` são de **runtime**. Nas páginas servidas pelo próprio Node não é necessário preencher as metas de API; a origem da aplicação deve ser configurada exatamente para permitir o POST de Last.fm. Não registre corpos dessas requisições nem URLs upstream. Para outro frontend estático, configure a origem autorizada e as metas com URLs HTTPS completas. O app básico, o demo, as estatísticas públicas e o estúdio de cartões funcionam sem chaves. Consulte [a documentação da trilha sonora](docs/soundtrack-integration.md) para limites, consentimento e modo de comparação por dia.

Sem o token opcional, o Node consulta o **calendário público anônimo** que o próprio GitHub exibe. A leitura do HTML é menos estável que a API GraphQL: exigimos cabeçalho do ano, todos os dias, rótulos de contagem associados às datas e soma exata. Se o GitHub mudar o formato, exibimos indisponibilidade, não um zero. Neste modo o total público pode incluir contribuições de repositórios privados que a pessoa optou por mostrar, mas a parcela privada **não é discriminada**. O recurso não pede acesso a repositórios privados nem tenta contornar as preferências de visibilidade.

## Ramo experimental: horários em repositórios explicitamente escolhidos
**O padrão continua anônimo e público.** O modo local facultativo não registra contas, não busca repositórios no computador e não conhece credenciais. É uma análise separada; não é somada a contribuições de outros tipos nem incluída nos cartões públicos.

No checkout deste projeto, execute:
```sh
node scripts/local-export.mjs --year 2026 --zone America/Sao_Paulo \
  --repo /caminho/clone-a --repo /caminho/clone-b --author-email seu@email \
  --out resumo.json
```
- Em clones locais, conta os commits de **HEAD e seus ancestrais** cujo e-mail de autoria coincide com um dos `--author-email` fornecidos. Não varre arquivos nem outras branches; clones rasos e limite de 100 mil commits por clone geram aviso de cobertura parcial. O Git local não faz acesso de rede pelo exportador.
- Em alternativa, `--gh-repo dono/repo` (repetível) usa **o seu gh já autenticado**, somente para os repositórios escolhidos no GitHub.com. Consulta o ID do próprio usuário e os metadados de commits a ele atribuídos na **branch padrão**, com teto de 20 páginas de 100 commits por repositório. Requer acesso prévio, não extrai tokens, não solicita privilégios e não modifica os repositórios. A autenticação do gh pode ter permissões maiores que as usadas pelo script; a variante local do Git não requer acesso de conta algum.
- Os modos podem ser combinados, inclusive para forks: o exportador elimina SHAs repetidos antes de contar. Datas usam o fuso local selecionado. Nenhuma contagem representa horas trabalhadas.
- Abra **Analisar um resumo dos meus repositórios selecionados**, escolha `resumo.json` e veja o mapa e a tabela. O arquivo possui apenas ano, fuso, indicativo parcial, contagem por dia e matriz dia da semana × hora. Dados individuais, usuários, nomes de repositórios, SHAs e conteúdo não são gravados. O navegador valida estrutura e totais sem enviar o arquivo, guarda-o apenas na página e descarta os dados ao fechar o painel. Mesmo agregados podem revelar seu padrão pessoal: não publique o arquivo sem decidir fazê-lo.

O GitHub App online para quem preferir conceder acesso de leitura está **em projeto**, não implementado ou instalado. Veja o [plano de consentimento, autorização, retenção e testes](docs/private-analysis-design.md).

### Intervalos exatos (sem login)

Use **Período → Intervalo exato** para consultar entre duas datas inclusivas desde 2008, até hoje (UTC), em recortes de até cinco anos. O **pulso por hora** usa horários de autoria de commits públicos indexados, convertidos para o fuso selecionado. Janela UTC com folga, corte civil final e deduplicação por SHA evitam perder ou duplicar commits à meia-noite. A busca divide janelas quando o GitHub trunca; limites de páginas/requisições e interrupções ficam explícitos. O calendário visual é separado por ano. Os selos e SVGs de README continuam anuais; o PNG pode retratar um intervalo.

Separadamente, o **calendário oficial do perfil** é lido em fatias anuais e filtrado pelas datas que o GitHub publica (não são horários locais de commits). Uma lacuna ou fatia indisponível impede apresentar um total incompleto como completo. Inclui tipos de contribuição além de commits e pode incluir contribuições privadas anônimas que o titular tornou visíveis. Não inferimos seus horários. Na edição estática, o calendário oficial depende da API configurada. O Last.fm opcional usa o mesmo recorte com folga e filtro local; exceder a cobertura da paginação é sinalizado. A importação privada opcional permanece separada e anual.

### Conquistas oficiais do GitHub

A edição Node consulta a [aba pública de conquistas](https://docs.github.com/en/account-and-profile/reference/profile-reference#earning-achievements) sem login nem token. Mostra somente os nomes e multiplicadores (ex.: x2) publicados pelo GitHub. Não visita os detalhes, eventos ou repositórios. Os badges são do perfil atual, sem filtro de data. O SVG para README é um retrato exportado, não um contador ao vivo. **Marcos do GitRhythm** são métricas locais separadas.

O HTML público não é uma API estável. Uma seção ausente/oculta, uma lista pública explicitamente vazia e uma falha de leitura têm mensagens distintas. Nunca inferimos badges ausentes, progressão, datas ou critérios. A versão estática oferece um link para a aba oficial, sem proxy externo. No Node, a consulta tem cache em memória de 60 segundos e limite de requisições.
