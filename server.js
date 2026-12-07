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

const twelveCache = new Map();
let twelveMinuteStartedAt = 0;
let twelveMinuteRequests = 0;
const TWELVE_SYMBOLS = new Map([
  ...['BTC','LTC','ADA','BNB','XRP','ETH','SOL','AVAX','DOGE','LINK','XLM'].map(s => [s, s + '/USD']),
  ['BTC/USD', 'BTC/USD'],
  ...['EUR/USD','EUR/GBP','AUD/JPY','GBP/USD','AUD/CAD','USD/CAD','NZD/USD','USD/JPY','CAD/JPY','CHF/JPY','EUR/JPY','AUD/CHF','EUR/NZD','EUR/AUD','GBP/CHF','GBP/AUD','USD/AUD','GBP/JPY','USD/CHF','AUD/NZD','NZD/CHF','GBP/CAD','GBP/NZD','NZD/CAD','EUR/CHF','EUR/CAD','NZD/JPY'].map(s => [s, s]),
  ...[['Apple','AAPL'],['Netflix','NFLX'],['Meta','META'],['Tesla','TSLA'],['Microsoft','MSFT'],['McDonalds','MCD'],['Amazon','AMZN'],['PayPal','PYPL'],['Starbucks','SBUX'],['NVIDIA','NVDA'],['Disney','DIS'],['JPMorgan','JPM'],['Bank of America','BAC'],['Citigroup','C'],['Wells Fargo','WFC'],['Goldman Sachs','GS'],['Morgan Stanley','MS'],['Intel','INTC'],['Visa','V'],['IBM','IBM'],['Ford','F'],['Coca-Cola','KO'],['Nike','NKE'],['Mastercard','MA'],['Spotify','SPOT']].map(([name,symbol]) => [symbol, symbol])
]);
const twelveIntervals = new Map([['1m','1min'],['5m','5min'],['15m','15min']]);

app.get('/api/providers/twelvedata/status', (_req, res) => {
  res.json({
    configured: Boolean(process.env.TWELVEDATA_API_KEY),
    internalDisplayEnabled: process.env.TWELVEDATA_INTERNAL_DISPLAY_LICENSE === 'true',
    provider: 'Twelve Data',
    supportedMarkets: ['forex','crypto','US equities'],
    commodities: 'not included in the documented Basic free plan',
    mode: 'one selected symbol per request; no full-universe live scan'
  });
});

app.get('/api/providers/twelvedata/candles', async (req, res) => {
  const apiKey = process.env.TWELVEDATA_API_KEY;
  if (process.env.TWELVEDATA_INTERNAL_DISPLAY_LICENSE !== 'true') return res.status(403).json({ error: 'Exibição de cotações Twelve Data desativada. O plano Basic gratuito permite uso interno não exibido; habilite somente com uma licença pessoal que permita exibição interna.' });
  if (!apiKey) return res.status(503).json({ error: 'Fonte multimercado ainda não configurada. Adicione TWELVEDATA_API_KEY nas variáveis privadas do Render.' });
  const requested = String(req.query.symbol || '').trim().toUpperCase();
  const symbol = TWELVE_SYMBOLS.get(requested);
  const interval = twelveIntervals.get(String(req.query.interval || '1m'));
  if (!symbol || !interval) return res.status(400).json({ error: 'Ativo ou período não permitido para esta integração.' });
  const cacheKey = requested + ':' + interval;
  const cached = twelveCache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < 45000) {
    res.set('Cache-Control', 'private, max-age=30').json({ ...cached.payload, cached: true });
    return;
  }
  const now = Date.now();
  if (now - twelveMinuteStartedAt >= 60000) {
    twelveMinuteStartedAt = now;
    twelveMinuteRequests = 0;
  }
  if (twelveMinuteRequests >= 7) {
    return res.status(429).json({ error: 'Limite de segurança do STARK: aguarde o próximo minuto antes de consultar outro ativo.' });
  }
  twelveMinuteRequests += 1;
  try {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.search = new URLSearchParams({
      symbol,
      interval,
      outputsize: '100',
      timezone: 'UTC',
      apikey: apiKey
    }).toString();
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'STARK-TRADE-AI/1.2' },
      signal: AbortSignal.timeout(15000)
    });
    const body = await response.json();
    if (!response.ok || body.status === 'error' || !Array.isArray(body.values)) {
      const message = body.message || body.code || 'A fonte não retornou candles para este ativo.';
      return res.status(response.status === 429 ? 429 : 502).json({ error: String(message).slice(0, 240), provider: 'Twelve Data' });
    }
    const rows = body.values.slice().reverse().map(c => {
      const time = Date.parse(String(c.datetime).replace(' ', 'T') + (String(c.datetime).endsWith('Z') ? '' : 'Z'));
      return [time, c.open, c.high, c.low, c.close, c.volume || 0, time + (interval === '1min' ? 59999 : interval === '5min' ? 299999 : 899999)];
    }).filter(row => Number.isFinite(row[0]) && row.slice(1,6).every(value => Number.isFinite(Number(value))));
    if (rows.length < 2) return res.status(502).json({ error: 'A fonte retornou candles insuficientes para análise.', provider: 'Twelve Data' });
    const payload = {
      symbol: requested,
      providerSymbol: symbol,
      provider: 'Twelve Data',
      interval,
      timezone: 'UTC',
      values: rows,
      fetchedAt: Date.now(),
      cached: false,
      notice: 'Cotação de mercado externo; não é cotação oficial nem execução da Hezilex.'
    };
    twelveCache.set(cacheKey, { savedAt: Date.now(), payload });
    res.set('Cache-Control', 'private, max-age=30').json(payload);
  } catch (_error) {
    res.status(502).json({ error: 'Não foi possível consultar Twelve Data neste momento.', provider: 'Twelve Data' });
  }
});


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
