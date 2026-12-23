# Trilha sonora: Last.fm

O módulo usa exclusivamente o histórico público informado pelo usuário. Não há importação manual, login OAuth, associação persistente de contas, armazenamento de histórico, nem publicação desse histórico nos cards. Limpar ou trocar o resultado descarta o painel; listas no DOM usam apenas textContent. O Last.fm recebe o nome consultado; informe isso na política de privacidade. Não habilite monitoramento do corpo da requisição nem logs de URLs upstream, que por contrato do Last.fm contêm a chave do aplicativo.

## Configuração e arquitetura da integração

1. Configure o segredo `LASTFM_API_KEY` apenas no ambiente do servidor, nunca no Git ou no HTML. Confirme os [termos da API do Last.fm](https://www.last.fm/api/tos) antes de publicar. A integração identifica o Last.fm como fonte e não baixa capa ou mídia.
2. Importe `createSoundtrackHandler` de `./lib/lastfm.mjs` no servidor. Crie uma instância na inicialização (não por requisição), passando em `allowedOrigins` as origens **exatas** do frontend, incluindo a origem do próprio servidor se ele hospedar a página. Encaminhe `POST` e preflight `OPTIONS` da rota `/api/soundtrack`. Corpo JSON: `{login,year}`. A consulta usa POST para não colocar o username em URLs e access logs; desabilite logs do corpo. Não confie em `Host` ou `X-Forwarded-*` para preencher CORS.
3. Sirva `public/soundtrack.js` e `public/soundtrack.css` na allowlist estática e inclua o stylesheet. Insira um container separado após o resultado e importe `mountSoundtrack`. Exemplo:
   ```js
   const unmount = mountSoundtrack(host, {
     apiURL: '/api/soundtrack', year: data.year, zone: data.zone,
     commits: data.records, partial: data.partial, enabled: data.source !== 'demo',
   });
   ```
   Chame `unmount()` antes de substituir o resultado ou iniciar uma nova consulta GitHub. Não passe os dados musicais para funções de compartilhamento nem analytics.
4. GitHub Pages precisa de API Node HTTPS separada: endpoint absoluto fornecido por configuração confiável (por exemplo, meta própria), origin do Pages allowlisted no backend e, se houver CSP no site, host da API em `connect-src`. Sem serviço público configurado, passe `apiURL:null` ou não monte o painel. Não exponha chave no Pages. Em produção adicione limite no proxy; CORS limita integrações de navegador, não impede chamadas diretas com Origin forjada. Limites globais em memória são por processo e não registram IPs.
5. Rode `node --test test/lastfm.test.mjs`. Os testes HTTP sobem um servidor local e usam somente respostas sintéticas; não exigem chave nem acessam o Last.fm.

## Interpretação e limites

- Fonte: [user.getRecentTracks](https://www.last.fm/api/show/user.getRecentTracks), até 200 registros por página; resposta pode incluir “tocando agora”, que não conta. Usa intervalo UTC estendido em 24h de cada lado para preservar virada de ano, e UI recorta por fuso escolhido. Datas fora do contrato, sem artista/faixa ou sem data válida são ignoradas. Eventos idênticos retornados como scrobbles distintos são preservados.
- O backend busca até 30 páginas por consulta, no máximo duas consultas simultâneas, oito novos pedidos/minuto e 80 requisições/minuto no processo. Usa janela de 25s por consulta e até 7s por chamada. Limite, instabilidade de totais, contagem divergente ou falha depois de obter dados retornam parcial; perfil indisponível/não público não é histórico vazio. Sem armazenamento/cache de histórico.
- Caso todos os commits válidos no ano incluam `authoredAt` UTC ISO-8601 com segundos (e opcionalmente milissegundos), o cruzamento conta cada scrobble uma vez em ±30 min de pelo menos um commit. O coletor público fornece `authoredAt` normalizado diretamente da data de autoria pública do GitHub, sem identidade de repositório. Para registros agregados legados sem instante UTC, o cruzamento usa somente **mesmo dia no fuso**. Não reconstrua UTC a partir dos minutos locais por conta de ambiguidades de horário de verão.
- O timestamp é o início da faixa informado ao Last.fm no scrobble; não comprova início ou fim reais da escuta nem duração. A métrica de escutas na madrugada usa o horário local do scrobble; o recorte cruzado de commits da madrugada usa o horário local do commit (00h–04h59) e a janela de ±30 min, incluindo faixas da noite anterior quando dentro do intervalo escolhido. Esse recorte não é exibido no modo de datas sem horas exatas. Scrobbles não medem tempo de trabalho. Sem commits públicos com data, o ranking musical continua visível, sem comparação.
- As amostras de cobertura vêm apenas do perfil público e do índice público de commits disponível. O módulo não sabe se os perfis pertencem à mesma pessoa.
