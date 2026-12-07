# STARK TRADE AI

Painel web mobile-first para gerenciamento e simulação de operações.

## Estado atual
- Interface responsiva para iPhone.
- Dashboard de capital, resultado simulado, taxa de acerto e histórico.
- Simulador manual de ganhos e perdas.
- Área preparada para um futuro módulo de análise técnica.

## Limitações importantes
O gráfico desta versão é ilustrativo, não é cotação ao vivo. Não existe integração com a Hezilex, captura de outra aba do Safari, leitura automática de candles nem execução de ordens. Para ativar análise real será necessária uma fonte de dados de mercado autorizada e compatível, com validação de diferenças de preço e permissões da plataforma. Não insira senhas, cookies, chaves privadas ou dados de acesso da Hezilex.

Use esta versão somente em simulação. Verifique de forma independente a situação regulatória da plataforma e as condições de depósito e saque antes de considerar qualquer operação real.

## Rodar localmente
```bash
npm install
npm run dev
```

## Publicar no Render
Crie um **Static Site** apontando para este repositório:
- Build Command: `npm install && npm run build`
- Publish Directory: `dist`

## Próximos módulos
1. Backend seguro para dados de mercado licenciados.
2. Indicadores técnicos calculados sobre candles reais.
3. Alertas explicáveis e registro de desempenho.
4. Testes históricos e modo paper trading.