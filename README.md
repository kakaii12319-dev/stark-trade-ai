# STARK TRADE AI

Painel web responsivo para análise técnica demonstrativa, scanner multimoedas e simulação educativa.

## Publicação no Render
Tipo: Web Service
- Runtime: Node
- Build Command: `yarn install && yarn build` (ou `npm install && npm run build`)
- Start Command: `npm start`

## Scanner multimoedas
- Descobre automaticamente os pares Spot USDT ativos publicados pela OKX.
- Exclui stablecoins como ativo-base e tokens alavancados (UP/DOWN/BULL/BEAR e variantes 2x/3x).
- Ordena a lista por volume de negociação de 24 horas e percorre todos os pares em lotes para reduzir a pressão sobre a API pública.
- Permite filtrar compra potencial, venda potencial, aguardar e pesquisar por símbolo.
- O usuário pode selecionar qualquer par encontrado para abrir o gráfico individual.
- Períodos: 1m, 5m e 15m.

## Indicadores e histórico
- EMA 9, EMA 21, RSI 14 e MACD 12/26/9.
- Leitura heurística: COMPRA POTENCIAL, VENDA POTENCIAL ou AGUARDAR.
- O histórico local registra sinais confirmados e avalia a direção do candle seguinte (teste direcional de 1 candle).
- Histórico e simulações são armazenados no navegador do dispositivo.
- Alertas podem usar notificações do navegador quando o sistema e as permissões do dispositivo permitem.

## Fonte de dados e limitações
- Os dados são da OKX Spot em USDT, não da Hezilex. Preços, candles, disponibilidade de ativos e horários podem divergir.
- "Todas as moedas" significa todos os pares elegíveis Spot/USDT retornados pela API pública da OKX no momento da consulta; não significa todas as criptomoedas existentes nem todos os ativos listados na Hezilex.
- A varredura ocorre em lotes; portanto, nem todos os pares são atualizados ao mesmo instante. O tempo de um ciclo depende do número de pares e da resposta da API.
- O teste de 1 candle não reproduz payout, spread, atraso, regras ou execução da Hezilex e não representa resultado financeiro real.
- A leitura técnica é experimental, não validada como estratégia lucrativa e não é probabilidade de acerto.
- A aplicação não lê outra aba ou a tela do iPhone e não se conecta à conta Hezilex.
- Não há execução automática de ordens, login de corretora, nem solicitação de senhas, cookies ou chaves.
- Use primeiro em demonstração; não arrisque dinheiro com base apenas nos sinais.

Fonte pública: https://github.com/binance/binance-spot-api-docs
