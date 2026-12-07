import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const PORT = process.env.PORT || 10000;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BINANCE_HOSTS = [
  'https://data-api.binance.vision/api/v3',
  'https://api.binance.com/api/v3',
  'https://api1.binance.com/api/v3'
];

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'stark-trade-api' }));

app.get('/api/binance/*', async (req, res) => {
  const route = '/' + (req.params[0] || '');
  if (!['/exchangeInfo', '/ticker/24hr', '/klines'].includes(route)) {
    return res.status(404).json({ error: 'Rota de mercado não permitida.' });
  }
  try {
    const query = new URLSearchParams(req.query).toString();
    let lastError;
    for (const host of BINANCE_HOSTS) {
      try {
        const upstream = await fetch(host + route + (query ? '?' + query : ''), {
          headers: { 'Accept': 'application/json', 'User-Agent': 'STARK-TRADE-AI/1.0' },
          signal: AbortSignal.timeout(12000)
        });
        const body = await upstream.text();
        if (!upstream.ok) {
          lastError = 'Binance HTTP ' + upstream.status + ': ' + body.slice(0, 180);
          continue;
        }
        res.set('Cache-Control', route === '/exchangeInfo' ? 'public, max-age=300' : 'public, max-age=2');
        res.type('application/json').send(body);
        return;
      } catch (error) {
        lastError = error?.message || 'Falha de conexão com a fonte';
      }
    }
    res.status(502).json({ error: 'Servidor não conseguiu consultar a Binance.', detail: lastError });
  } catch (error) {
    res.status(500).json({ error: 'Falha no proxy de mercado.', detail: error?.message });
  }
});

app.use(express.static(path.join(ROOT, 'dist')));
app.get('*', (_req, res) => res.sendFile(path.join(ROOT, 'dist', 'index.html')));
app.listen(PORT, '0.0.0.0', () => console.log('STARK TRADE AI online na porta ' + PORT));
