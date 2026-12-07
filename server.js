import express from 'express';
import { createHmac } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const PORT = process.env.PORT || 10000;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OKX = 'https://www.okx.com/api/v5';
const intervalMs = { '1m': 60000, '5m': 300000, '15m': 900000 };

async function okx(pathname, params = {}) {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(OKX + pathname + (query ? '?' + query : ''), {
    headers: { Accept: 'application/json', 'User-Agent': 'STARK-TRADE-AI/1.1' },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json();
  if (!response.ok || body.code !== '0') {
    throw new Error('OKX HTTP ' + response.status + ': ' + (body.msg || JSON.stringify(body).slice(0, 180)));
  }
  return body.data || [];
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'stark-trade-api', marketSource: 'OKX public market data' }));

app.get('/api/binance-testnet/connection', async (_req, res) => {
  const apiKey = process.env.BINANCE_API_KEY;
  const secretKey = process.env.BINANCE_SECRET_KEY;
  if (!apiKey || !secretKey) {
    return res.status(503).json({ connected: false, error: 'Configure BINANCE_API_KEY e BINANCE_SECRET_KEY no ambiente privado do Render.' });
  }
  try {
    const params = new URLSearchParams({
      recvWindow: '5000',
      timestamp: String(Date.now())
    });
    const signature = createHmac('sha256', secretKey).update(params.toString()).digest('hex');
    const response = await fetch('https://testnet.binance.vision/api/v3/account?' + params.toString() + '&signature=' + signature, {
      headers: { 'X-MBX-APIKEY': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json();
    if (!response.ok) {
      return res.status(502).json({
        connected: false,
        error: body?.msg || 'A Binance Testnet recusou a autenticação.',
        code: body?.code ?? null
      });
    }
    return res.json({
      connected: true,
      environment: 'BINANCE SPOT TESTNET',
      accountType: body.accountType || 'SPOT',
      canTrade: Boolean(body.canTrade),
      canWithdraw: Boolean(body.canWithdraw),
      message: 'Autenticação validada. Nenhuma ordem foi enviada.'
    });
  } catch (_error) {
    return res.status(502).json({ connected: false, error: 'Não foi possível alcançar a Binance Spot Testnet. Tente novamente.' });
  }
});


app.get('/api/market/*', async (req, res) => {
  const route = '/' + (req.params[0] || '');
  try {
    if (route === '/exchangeInfo') {
      const data = await okx('/public/instruments', { instType: 'SPOT' });
      const symbols = data.filter(x => x.state === 'live').map(x => ({
        symbol: String(x.instId).replace('-', ''),
        baseAsset: x.baseCcy,
        quoteAsset: x.quoteCcy,
        status: 'TRADING',
        isSpotTradingAllowed: true
      }));
      res.set('Cache-Control', 'public, max-age=300').json({ symbols });
      return;
    }
    if (route === '/ticker/24hr') {
      const data = await okx('/market/tickers', { instType: 'SPOT' });
      const tickers = data.map(x => {
        const open = Number(x.open24h || 0);
        const last = Number(x.last || 0);
        return {
          symbol: String(x.instId).replace('-', ''),
          lastPrice: x.last,
          quoteVolume: x.volCcy24h,
          priceChangePercent: open > 0 ? ((last - open) / open) * 100 : 0
        };
      });
      res.set('Cache-Control', 'public, max-age=2').json(tickers);
      return;
    }
    if (route === '/klines') {
      const symbol = String(req.query.symbol || '').toUpperCase();
      const bar = String(req.query.interval || '1m');
      const limit = Math.min(300, Math.max(1, Number(req.query.limit || 120)));
      if (!/^[A-Z0-9]+USDT$/.test(symbol) || !intervalMs[bar]) {
        return res.status(400).json({ error: 'Par ou intervalo inválido.' });
      }
      const instId = symbol.slice(0, -4) + '-USDT';
      const data = await okx('/market/candles', { instId, bar, limit: String(limit) });
      const duration = intervalMs[bar];
      const rows = data.map(c => {
        const time = Number(c[0]);
        return [time, c[1], c[2], c[3], c[4], c[5], time + duration - 1];
      }).reverse();
      res.set('Cache-Control', 'public, max-age=2').json(rows);
      return;
    }
    return res.status(404).json({ error: 'Rota de mercado não permitida.' });
  } catch (error) {
    res.status(502).json({ error: 'Não foi possível consultar os dados públicos da OKX.', detail: error?.message || 'Falha de conexão com a fonte.' });
  }
});

app.use(express.static(path.join(ROOT, 'dist')));
app.get('*', (_req, res) => res.sendFile(path.join(ROOT, 'dist', 'index.html')));
app.listen(PORT, '0.0.0.0', () => console.log('STARK TRADE AI online na porta ' + PORT));
