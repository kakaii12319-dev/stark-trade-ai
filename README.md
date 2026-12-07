# STARK TRADE AI

Painel web responsivo para análise técnica demonstrativa e simulação educativa.

## Publicação no Render
Tipo: Static Site
- Build Command: `yarn install && yarn build` (ou `npm install && npm run build`)
- Publish Directory: `dist`

## Módulo de mercado
A aplicação carrega candles Spot públicos da Binance por REST e acompanha o candle atual via WebSocket:
- Ativos: LTC/USDT, BTC/USDT e ETH/USDT
- Períodos: 1m, 5m e 15m
- Indicadores: EMA 9, EMA 21, RSI 14 e MACD 12/26/9
- Leitura heurística: COMPRA POTENCIAL, VENDA POTENCIAL ou AGUARDAR

Fonte de dados pública documentada pela Binance: https://github.com/binance/binance-spot-api-docs

## Limitações importantes
- A cotação é da Binance Spot em USDT, não da Hezilex. Os preços e candles podem divergir.
- A leitura é uma regra técnica simples, não uma estratégia validada, não é probabilidade de acerto e não garante resultados.
- A aplicação não lê outra aba ou a tela do iPhone e não se conecta à conta Hezilex.
- Não há execução de ordens, login de corretora, nem solicitação de senhas, cookies ou chaves.
- Use primeiro em demonstração. O painel não oferece recomendação financeira.
