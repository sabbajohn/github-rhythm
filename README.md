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
