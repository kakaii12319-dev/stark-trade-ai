import React, { useEffect, useMemo, useRef, useState } from 'react';
import PaperTrading from './PaperTrading.jsx';
import AssetsCatalog from './AssetsCatalog.jsx';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  Activity, BrainCircuit, ShieldCheck, Wallet, History, ScanLine,
  TrendingUp, Radio, RefreshCw, AlertTriangle, Bell, BellOff,
  CandlestickChart, Search, Radar, ChevronRight
} from 'lucide-react';

const OKX = 'https://www.okx.com/api/v5';
async function marketFetch(path) {
  let url;
  if (path === '/exchangeInfo') {
    url = OKX + '/public/instruments?instType=SPOT';
  } else if (path === '/ticker/24hr') {
    url = OKX + '/market/tickers?instType=SPOT';
  } else if (path.startsWith('/klines?')) {
    const params = new URLSearchParams(path.slice(path.indexOf('?') + 1));
    const symbol = params.get('symbol') || 'BTCUSDT';
    const instId = symbol.endsWith('USDT') ? symbol.slice(0, -4) + '-USDT' : symbol;
    const requestedInterval = params.get('interval') || '1m';
    const interval = ['1m', '5m', '15m'].includes(requestedInterval) ? requestedInterval : '1m';
    const requestedLimit = Number(params.get('limit') || 100);
    const limit = String(Math.min(100, Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 100)));
    // Envia explicitamente um intervalo aceito pela API e limita a consulta a 100 candles.
    url = OKX + '/market/candles?instId=' + encodeURIComponent(instId) + '&bar=' + encodeURIComponent(interval) + '&limit=' + encodeURIComponent(limit);
  } else {
    throw new Error('Consulta de mercado não reconhecida.');
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('OKX HTTP ' + response.status);
  const payload = await response.json();
  if (payload.code !== '0') throw new Error(payload.msg || ('OKX código ' + payload.code));
  if (path === '/exchangeInfo') {
    const symbols = (payload.data || []).map(item => ({
      symbol: item.instId.replace('-', ''),
      status: item.state === 'live' ? 'TRADING' : item.state.toUpperCase(),
      quoteAsset: item.quoteCcy,
      baseAsset: item.baseCcy,
      isSpotTradingAllowed: true
    }));
    return { ok: true, json: async () => ({ symbols }) };
  }
  if (path === '/ticker/24hr') {
    const tickers = (payload.data || []).map(item => {
      const open = Number(item.open24h || 0);
      const last = Number(item.last || 0);
      return {
        symbol: item.instId.replace('-', ''),
        quoteVolume: Number(item.volCcy24h || 0),
        lastPrice: last,
        priceChangePercent: open ? ((last - open) / open) * 100 : 0
      };
    });
    return { ok: true, json: async () => tickers };
  }
  const rows = (payload.data || []).slice().reverse().map(item => {
    const duration = intervalMilliseconds(paramsInterval(path));
    return [Number(item[0]), item[1], item[2], item[3], item[4], item[5], Number(item[0]) + duration - 1];
  });
  return { ok: true, json: async () => rows };
}
function paramsInterval(path) {
  return new URLSearchParams(path.slice(path.indexOf('?') + 1)).get('interval') || '1m';
}
function intervalMilliseconds(interval) {
  return interval === '5m' ? 300000 : interval === '15m' ? 900000 : 60000;
}
const INTERVALS = ['1m', '5m', '15m'];
const MIN_TESTS_FOR_ALERT = 10;
const SCANNER_INTERVAL = '5m';
const SCANNER_INTERVAL_MS = 5 * 60 * 1000;
const STABLE_BASES = new Set(['USDT','USDC','BUSD','TUSD','FDUSD','DAI','USDP','USDE','UST','EUR','TRY','BRL','GBP','AUD','BIDR','IDRT','NGN','RUB','UAH','ZAR']);
const LEVERAGED_SUFFIXES = ['UP','DOWN','BULL','BEAR','2L','2S','3L','3S'];
const money = value => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const shortTime = value => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const safeRead = (key, fallback) => {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch { return fallback; }
};

function ema(values, period) {
  if (values.length < period) return [];
  const alpha = 2 / (period + 1);
  const result = Array(values.length).fill(null);
  let current = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period - 1] = current;
  for (let i = period; i < values.length; i++) {
    current = values[i] * alpha + current * (1 - alpha);
    result[i] = current;
  }
  return result;
}

function calculateRSI(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  let avgGain = gains / period, avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (avgLoss === 0) return 100;
  return 100 - (100 / (1 + avgGain / avgLoss));
}

function analyze(candles) {
  const empty = {
    signal: 'AGUARDAR DADOS', direction: 'wait', score: 0, rsi: null,
    fast: null, slow: null, macd: null, histogram: null, pattern: '—',
    reason: 'Aguardando candles fechados suficientes para validar a leitura.',
    checks: [], candleTime: null
  };
  if (candles.length < 50) return empty;
  const closes = candles.map(c => c.close);
  const fastSeries = ema(closes, 9);
  const slowSeries = ema(closes, 21);
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const macdLine = closes.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
  const validMacd = macdLine.filter(v => v != null);
  const signalSeries = ema(validMacd, 9);
  const macd = validMacd[validMacd.length - 1];
  const macdSignal = signalSeries[signalSeries.length - 1];
  const previousMacd = validMacd[validMacd.length - 2];
  const previousSignal = signalSeries[signalSeries.length - 2];
  const histogram = macd - macdSignal;
  const previousHistogram = previousMacd - previousSignal;
  const fast = fastSeries[fastSeries.length - 1];
  const slow = slowSeries[slowSeries.length - 1];
  const previousSlow = slowSeries[slowSeries.length - 2];
  const rsi = calculateRSI(closes);
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const bodyRatio = Math.abs(last.close - last.open) / Math.max(last.high - last.low, Number.EPSILON);
  const bullishCandle = last.close > last.open && bodyRatio >= 0.45;
  const bearishCandle = last.close < last.open && bodyRatio >= 0.45;
  const bullishEngulfing = last.close > last.open && previous.close < previous.open && last.open <= previous.close && last.close >= previous.open;
  const bearishEngulfing = last.close < last.open && previous.close > previous.open && last.open >= previous.close && last.close <= previous.open;
  const bullishBreakout = last.close > previous.high;
  const bearishBreakout = last.close < previous.low;
  const bullPattern = bullishEngulfing || (bullishCandle && bullishBreakout);
  const bearPattern = bearishEngulfing || (bearishCandle && bearishBreakout);
  const priorVolumes = candles.slice(-21, -1).map(c => Number(c.volume || 0)).filter(v => Number.isFinite(v) && v > 0);
  const averageVolume = priorVolumes.length ? priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length : 0;
  const currentVolume = Number(last.volume || 0);
  const volumeRatio = averageVolume > 0 ? currentVolume / averageVolume : 0;
  const volumeConfirmed = priorVolumes.length >= 15 && volumeRatio >= 1.1;
  const spreadPct = Math.abs(fast - slow) / last.close * 100;
  const notSideways = spreadPct >= 0.035;
  const trendUp = fast > slow && slow > previousSlow;
  const trendDown = fast < slow && slow < previousSlow;
  const macdUp = histogram > 0 && histogram > previousHistogram;
  const macdDown = histogram < 0 && histogram < previousHistogram;
  const rsiUp = rsi >= 52 && rsi <= 68;
  const rsiDown = rsi >= 32 && rsi <= 48;
  const bullish = notSideways && trendUp && macdUp && rsiUp && bullPattern && volumeConfirmed;
  const bearish = notSideways && trendDown && macdDown && rsiDown && bearPattern && volumeConfirmed;
  const checks = [
    { label: 'Tendência EMA 9/21', up: trendUp, down: trendDown },
    { label: 'Força do MACD', up: macdUp, down: macdDown },
    { label: 'RSI em faixa adequada', up: rsiUp, down: rsiDown },
    { label: 'Candle de confirmação', up: bullPattern, down: bearPattern },
    { label: 'Mercado sem lateralização', up: notSideways, down: notSideways },
    { label: 'Volume acima da média (1,1x)', up: volumeConfirmed, down: volumeConfirmed }
  ];
  const score = bullish || bearish ? 100 : Math.round(Math.max(checks.filter(c => c.up).length, checks.filter(c => c.down).length) / checks.length * 100);
  const pattern = bullishEngulfing ? 'Engolfo comprador' : bearishEngulfing ? 'Engolfo vendedor' : bullishBreakout ? 'Rompimento da máxima anterior' : bearishBreakout ? 'Rompimento da mínima anterior' : 'Sem confirmação';
  let reason = 'Sem confirmação completa. Aguarde o fechamento de novos candles; não force uma entrada.';
  if (!notSideways) reason = 'Mercado possivelmente lateral: as médias estão próximas. O STARK prefere aguardar.';
  else if (!volumeConfirmed) reason = 'Volume insuficiente: o candle atual não superou em pelo menos 10% a média dos 20 candles anteriores. Aguarde confirmação.';
  else if (bullish) reason = 'Tendência de alta, MACD ganhando força, RSI em faixa moderada, candle comprador e volume confirmado no fechamento.';
  else if (bearish) reason = 'Tendência de baixa, MACD ganhando força vendedora, RSI em faixa moderada, candle vendedor e volume confirmado no fechamento.';
  return {
    signal: bullish ? 'COMPRA POTENCIAL' : bearish ? 'VENDA POTENCIAL' : 'AGUARDAR',
    direction: bullish ? 'up' : bearish ? 'down' : 'wait',
    score, rsi, fast, slow, macd, histogram, pattern, reason, checks,
    volumeRatio, volumeConfirmed,
    candleTime: last.time, entryPrice: last.close
  };
}

function parseCandles(rows) {
  return rows.map(row => ({
    time: Number(row[0]), label: shortTime(Number(row[0])),
    open: Number(row[1]), high: Number(row[2]), low: Number(row[3]),
    close: Number(row[4]), volume: Number(row[5]),
    closed: Number(row[6]) < Date.now()
  }));
}

function evaluatePending(history, candles, symbol) {
  const closed = candles.filter(c => c.closed);
  if (closed.length < 2) return history;
  const indexByTime = new Map(closed.map((c, i) => [c.time, i]));
  let changed = false;
  const next = history.map(item => {
    if (item.symbol !== symbol || item.status !== 'PENDENTE') return item;
    const index = indexByTime.get(item.candleTime);
    if (index == null || !closed[index + 1]) return item;
    const nextClose = closed[index + 1].close;
    const delta = nextClose - item.entryPrice;
    const won = item.direction === 'up' ? delta > 0 : delta < 0;
    const tied = delta === 0;
    changed = true;
    return { ...item, status: tied ? 'EMPATE' : won ? 'ACERTO' : 'ERRO', exitPrice: nextClose, evaluatedAt: Date.now() };
  });
  return changed ? next : history;
}

export default function App() {
  const [capital, setCapital] = useState(50);
  const [stake, setStake] = useState(1);
  const [trades, setTrades] = useState(() => safeRead('stark-sim-trades', []));
  const [asset, setAsset] = useState('BTC');
  const [externalAsset, setExternalAsset] = useState(null);
  const [interval, setInterval] = useState('1m');
  const [universe, setUniverse] = useState([]);
  const [scanResults, setScanResults] = useState({});
  const [scanStatus, setScanStatus] = useState('Carregando lista de moedas...');
  const [scanProgress, setScanProgress] = useState(0);
  const [scanCycle, setScanCycle] = useState(0);
  const [scannerFilter, setScannerFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [candles, setCandles] = useState([]);
  const [closedCandles, setClosedCandles] = useState([]);
  const [connection, setConnection] = useState('connecting');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [feedError, setFeedError] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertMessage, setAlertMessage] = useState('Alertas desativados');
  const [signalHistory, setSignalHistory] = useState(() => safeRead('stark-signal-history', []));
  const alertedSignalsRef = useRef(new Set());
  const audioContextRef = useRef(null);
  const [clockNow, setClockNow] = useState(Date.now());

  useEffect(() => { localStorage.setItem('stark-signal-history', JSON.stringify(signalHistory.slice(0, 500))); }, [signalHistory]);
  useEffect(() => { const timer = setInterval(() => setClockNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { const timer = setInterval(() => { const now = Date.now(); setSignalHistory(previous => { let changed = false; const next = previous.map(item => { if (item.status === 'PENDENTE' && item.validUntil && now >= item.validUntil) { changed = true; return { ...item, status: 'CANCELADA', cancelledAt: now, cancelReason: 'Janela de entrada encerrada; sinal expirado.' }; } return item; }); return changed ? next : previous; }); }, 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { localStorage.setItem('stark-sim-trades', JSON.stringify(trades)); }, [trades]);

  useEffect(() => {
    let active = true;
    let timer = null;
    const BATCH_SIZE = 18;
    const DELAY = 2200;
    let cursor = 0;
    let symbols = [];
    const known = new Map();

    async function loadUniverse() {
      try {
        setScanStatus('Descobrindo todos os pares Spot em USDT...');
        const [exchangeResponse, tickerResponse] = await Promise.all([
          marketFetch('/exchangeInfo'),
          marketFetch('/ticker/24hr')
        ]);
        if (!exchangeResponse.ok || !tickerResponse.ok) throw new Error('A OKX não respondeu à lista de mercados.');
        const exchangeData = await exchangeResponse.json();
        const tickerData = await tickerResponse.json();
        const tickers = new Map(tickerData.map(t => [t.symbol, t]));
        const excluded = symbol => LEVERAGED_SUFFIXES.some(suffix => symbol.endsWith(suffix + 'USDT'));
        const assets = exchangeData.symbols
          .filter(s => s.status === 'TRADING' && s.quoteAsset === 'USDT' && s.isSpotTradingAllowed !== false &&
            !STABLE_BASES.has(s.baseAsset) && !excluded(s.symbol))
          .map(s => {
            const ticker = tickers.get(s.symbol) || {};
            return {
              symbol: s.symbol, baseAsset: s.baseAsset,
              quoteVolume: Number(ticker.quoteVolume || 0),
              lastPrice: Number(ticker.lastPrice || 0),
              changePct: Number(ticker.priceChangePercent || 0)
            };
          })
          .sort((a, b) => b.quoteVolume - a.quoteVolume);
        if (!active) return;
        symbols = assets.map(a => a.symbol);
        assets.forEach(a => known.set(a.symbol, a));
        setUniverse(assets);
        setScanStatus('Varredura automática iniciada.');
        if (!symbols.length) throw new Error('Nenhum par Spot USDT elegível foi encontrado.');
        scanBatch();
      } catch (error) {
        if (active) setScanStatus('Falha ao carregar moedas: ' + (error.message || 'erro desconhecido'));
      }
    }

    async function scanBatch() {
      if (!active || !symbols.length) return;
      const batch = symbols.slice(cursor, cursor + BATCH_SIZE);
      const results = await Promise.all(batch.map(async symbol => {
        try {
          const response = await marketFetch('/klines?symbol=' + symbol + '&interval=' + SCANNER_INTERVAL + '&limit=80');
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const rows = await response.json();
          const parsed = parseCandles(rows);
          const closed = parsed.filter(c => c.closed);
          const result = analyze(closed);
          const meta = known.get(symbol) || {};
          return { symbol, baseAsset: meta.baseAsset || symbol.replace('USDT',''), quoteVolume: meta.quoteVolume || 0, lastPrice: parsed.length ? parsed[parsed.length - 1].close : meta.lastPrice, changePct: meta.changePct || 0, analysis: result, scannedAt: Date.now(), candles: parsed };
        } catch (error) {
          return { symbol, error: error.message, scannedAt: Date.now(), analysis: { direction: 'wait', signal: 'SEM DADOS', score: 0 } };
        }
      }));
      if (!active) return;
      setScanResults(previous => {
        const next = { ...previous };
        results.forEach(item => { const { candles, ...display } = item; next[item.symbol] = display; });
        return next;
      });
      setSignalHistory(previous => {
        let next = evaluatePending(previous, [], '');
        results.forEach(item => {
          if (item.error || !item.candles) return;
          next = evaluatePending(next, item.candles, item.symbol);
          const a = item.analysis;
          if (a.direction === 'wait' || !a.candleTime) return;
          const id = item.symbol + '-' + SCANNER_INTERVAL + '-' + a.candleTime + '-' + a.direction;
          if (next.some(entry => entry.id === id)) return;
          const createdAt = Date.now();
          // Never schedule an entry window in the past: use the next Brazil-market 5m boundary.
          const scheduledFor = (Math.floor(createdAt / SCANNER_INTERVAL_MS) + 1) * SCANNER_INTERVAL_MS;
          next = [{
            id, symbol: item.symbol, interval: SCANNER_INTERVAL, direction: a.direction,
            signal: a.signal, score: a.score, candleTime: a.candleTime,
            entryPrice: a.entryPrice, createdAt, scheduledFor,
            validUntil: scheduledFor + SCANNER_INTERVAL_MS + 60000, status: 'PENDENTE'
          }, ...next].slice(0, 500);
        });
        return next;
      });
      cursor += batch.length;
      if (cursor >= symbols.length) {
        cursor = 0;
        setScanCycle(value => value + 1);
        setScanStatus('Varredura completa · iniciando novo ciclo.');
      } else {
        setScanStatus('Analisando moedas ' + Math.min(cursor, symbols.length) + ' de ' + symbols.length + '…');
      }
      setScanProgress(Math.min(100, Math.round(cursor / symbols.length * 100)));
      timer = setTimeout(scanBatch, DELAY);
    }

    loadUniverse();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, []);

  const selectedSymbol = externalAsset ? externalAsset.symbol : asset + 'USDT';
  useEffect(() => {
    let active = true;
    let timer;
    async function loadHistory() {
      try {
        let rows;
        if (externalAsset) {
          const response = await fetch('/api/providers/twelvedata/candles?symbol=' + encodeURIComponent(externalAsset.symbol) + '&interval=' + encodeURIComponent(interval));
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.error || 'Fonte multimercado indisponível.');
          rows = payload.values;
        } else {
          const response = await marketFetch('/klines?symbol=' + selectedSymbol + '&interval=' + interval + '&limit=120');
          if (!response.ok) throw new Error('Falha HTTP ' + response.status);
          rows = await response.json();
        }
        if (!active) return;
        const parsed = parseCandles(rows);
        setCandles(parsed);
        setClosedCandles(parsed.filter(c => c.closed));
        setLastUpdate(new Date());
        setConnection('live');
        setFeedError('');
      } catch (error) {
        if (!active) return;
        setConnection('error');
        setFeedError(error.message || 'Não foi possível obter os dados públicos.');
      } finally {
        if (active) timer = setTimeout(loadHistory, externalAsset ? 60000 : 5000);
      }
    }
    loadHistory();
    return () => { active = false; clearTimeout(timer); };
  }, [selectedSymbol, interval, externalAsset]);

  const pnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
  const wins = trades.filter(trade => trade.pnl > 0).length;
  const analysis = useMemo(() => analyze(closedCandles), [closedCandles]);
  const chartData = candles.map(c => ({ t: c.label, price: c.close }));
  const riskPercent = capital > 0 ? (stake / capital) * 100 : 0;
  const live = connection === 'live';
  const currentPrice = candles.length ? candles[candles.length - 1].close : null;
  const historyWins = signalHistory.filter(x => x.status === 'ACERTO').length;
  const historyLosses = signalHistory.filter(x => x.status === 'ERRO').length;
  const historyDone = historyWins + historyLosses;
  const perCoinStats = useMemo(() => {
    const stats = {};
    signalHistory.forEach(item => {
      if (item.status !== 'ACERTO' && item.status !== 'ERRO') return;
      if (!stats[item.symbol]) stats[item.symbol] = { done: 0, wins: 0, losses: 0 };
      stats[item.symbol].done += 1;
      if (item.status === 'ACERTO') stats[item.symbol].wins += 1;
      else stats[item.symbol].losses += 1;
    });
    return stats;
  }, [signalHistory]);
  const rankedCoins = useMemo(() => Object.entries(perCoinStats)
    .filter(([, stats]) => stats.done >= MIN_TESTS_FOR_ALERT)
    .map(([symbol, stats]) => ({ symbol, ...stats, rate: stats.done ? stats.wins / stats.done * 100 : 0 }))
    .sort((a, b) => b.rate - a.rate || b.done - a.done)
    .slice(0, 10), [perCoinStats]);

  const filteredResults = useMemo(() => Object.values(scanResults)
    .filter(item => !search || item.symbol.toLowerCase().includes(search.toLowerCase()))
    .filter(item => scannerFilter === 'ALL' || (scannerFilter === 'UP' && item.analysis.direction === 'up') || (scannerFilter === 'DOWN' && item.analysis.direction === 'down') || (scannerFilter === 'WAIT' && item.analysis.direction === 'wait'))
    .sort((a, b) => {
      const rank = x => x.analysis.direction === 'up' || x.analysis.direction === 'down' ? 1 : 0;
      return rank(b) - rank(a) || (b.analysis.score || 0) - (a.analysis.score || 0) || (b.quoteVolume || 0) - (a.quoteVolume || 0);
    }), [scanResults, search, scannerFilter]);
  const visibleResults = filteredResults.slice(0, 35);
  const priorityOpportunities = useMemo(() => Object.values(scanResults)
    .filter(item => !item.error && item.analysis && item.analysis.direction !== 'wait' && (perCoinStats[item.symbol]?.done || 0) >= MIN_TESTS_FOR_ALERT)
    .sort((a, b) => (b.analysis.score || 0) - (a.analysis.score || 0) || (b.quoteVolume || 0) - (a.quoteVolume || 0))
    .slice(0, 5), [scanResults, perCoinStats]);

  useEffect(() => {
    if (!alertsEnabled) return;
    const candidates = Object.values(scanResults).filter(item =>
      item.analysis && item.analysis.direction !== 'wait' && item.analysis.candleTime &&
      Date.now() - item.scannedAt < 6000 &&
      (perCoinStats[item.symbol]?.done || 0) >= MIN_TESTS_FOR_ALERT
    );
    candidates.forEach(item => {
      const key = item.symbol + '-' + SCANNER_INTERVAL + '-' + item.analysis.candleTime + '-' + item.analysis.direction;
      if (alertedSignalsRef.current.has(key)) return;
      alertedSignalsRef.current.add(key);
      const message = item.symbol + ' · ' + item.analysis.signal + ' · candle fechado';
      setAlertMessage(message);
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') new Notification('STARK TRADE AI', { body: message });
      try { const audio = audioContextRef.current; if (audio && audio.state === 'running') { const oscillator = audio.createOscillator(); const gain = audio.createGain(); oscillator.type = 'sine'; oscillator.frequency.value = 880; gain.gain.setValueAtTime(0.0001, audio.currentTime); gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.03); gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.28); oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + 0.3); } } catch {}
    });
  }, [alertsEnabled, scanResults, perCoinStats]);

  async function toggleAlerts() {
    if (alertsEnabled) { setAlertsEnabled(false); setAlertMessage('Alertas desativados'); return; }
    if (typeof window !== 'undefined') {
      try { const AudioCtor = window.AudioContext || window.webkitAudioContext; if (AudioCtor && !audioContextRef.current) audioContextRef.current = new AudioCtor(); if (audioContextRef.current && audioContextRef.current.state === 'suspended') await audioContextRef.current.resume(); } catch {}
      if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
    }
    setAlertsEnabled(true);
    const permission = typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
    setAlertMessage(permission === 'granted' ? 'Notificações permitidas' : 'Alertas ativos dentro do painel');
  }

  function addTrade(result) {
    const pnlValue = result === 'win' ? stake * 0.8 : -stake;
    setTrades(previous => [{ id: Date.now() + '-' + Math.random(), result, pnl: pnlValue, time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }, ...previous]);
  }

  return (
    <main>
      <header>
        <div className="brand"><div className="logo">S</div><div><b>STARK <span>TRADE AI</span></b><small>CENTRAL DE ANÁLISE MULTIMOEDAS</small></div></div>
        <div className={'status ' + (live ? 'connected' : 'disconnected')}><i /> {live ? 'DADOS AO VIVO' : connection === 'connecting' || connection === 'reconnecting' ? 'CONECTANDO' : 'SEM CONEXÃO'}</div>
      </header>

      <section className="hero">
        <div><p className="eyebrow">INTELIGÊNCIA DE MERCADO</p><h1>Todas as moedas.<br /><em>Uma central.</em></h1><p className="sub">Varredura automática dos pares Spot USDT disponíveis na OKX.</p></div>
        <div className="heroIcon"><BrainCircuit size={48} /><small>STARK AI</small></div>
      </section>

      <section className="stats">
        <article><Wallet /><small>CAPITAL SIMULADO</small><strong>R$ {money(capital)}</strong></article>
        <article><Activity /><small>RESULTADO SIMULADO</small><strong className={pnl >= 0 ? 'green' : 'red'}>{pnl >= 0 ? '+' : ''}R$ {money(pnl)}</strong></article>
        <article><Radar /><small>MOEDAS MONITORADAS</small><strong>{universe.length || '—'}</strong></article>
        <article><ShieldCheck /><small>ACERTO DO TESTE 1 CANDLE</small><strong>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</strong></article>
      </section>

      <section className="panel chartPanel">
        <div className="panelHead">
          <div><small className="eyebrow">{externalAsset ? 'FONTE EXTERNA · TWELVE DATA' : 'COTAÇÃO PÚBLICA · OKX'}</small><h2>{externalAsset ? externalAsset.name : selectedSymbol} <span className="muted">{currentPrice == null ? '· carregando' : '· ' + (externalAsset ? money(currentPrice) : '</div>
          <div className="marketSelectors">
            <select aria-label="Moeda do gráfico" value={externalAsset ? externalAsset.symbol : asset} onChange={event => { setExternalAsset(null); setAsset(event.target.value); }}>
              {externalAsset && <option value={externalAsset.symbol}>{externalAsset.name} · externo</option>}
              {(universe.length ? universe : [{baseAsset:'BTC'},{baseAsset:'ETH'},{baseAsset:'LTC'}]).map(item => <option key={item.baseAsset} value={item.baseAsset}>{item.baseAsset}</option>)}
            </select>
            <select aria-label="Período" value={interval} onChange={event => setInterval(event.target.value)}>{INTERVALS.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </div>
        </div>
        <div className="feedLine"><span className={live ? 'feedDot on' : 'feedDot'} />{live ? 'Fluxo conectado' : connection === 'error' ? 'Falha ao conectar' : 'Estabelecendo conexão'}{lastUpdate && <span>Atualizado {shortTime(lastUpdate)}</span>}</div>
        <div className="chart">
          {chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}>
            <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#36d399" stopOpacity=".25" /><stop offset="100%" stopColor="#36d399" stopOpacity="0" /></linearGradient></defs>
            <CartesianGrid stroke="#1b2638" vertical={false} /><XAxis dataKey="t" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={35} /><YAxis domain={['auto', 'auto']} orientation="right" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} width={55} /><Tooltip contentStyle={{ background: '#101a2a', border: '1px solid #26354a', borderRadius: 10 }} /><Area type="monotone" dataKey="price" stroke="#36d399" strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
          </AreaChart></ResponsiveContainer> : <div className="chartLoading"><RefreshCw size={18}/> Buscando candles públicos...</div>}
        </div>
        {feedError && <p className="feedError"><AlertTriangle size={14}/>{feedError}</p>}
        <p className="disclaimer">{externalAsset ? 'Dados externos da Twelve Data. A cotação pode divergir da Hezilex, inclusive em ativos OTC. Não é uma integração com a plataforma de operações.' : 'Dados públicos da OKX Spot. A cotação pode divergir da Hezilex. Este gráfico não é uma integração com a plataforma de operações.'}</p>
      </section>

      <AssetsCatalog onSelect={item => { setExternalAsset(item); setInterval('1m'); document.querySelector('.chartPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />

      <section className="panel scanner">
        <div className="panelHead"><div><small className="eyebrow">RADAR DE MERCADO</small><h2><Radar size={17} /> Scanner automático de moedas</h2></div><span className="pill">{universe.length ? universe.length + ' PARES' : 'INICIANDO'}</span></div>
        <p className="scanStatus"><span className="feedDot on" /> {scanStatus}</p>
        <div className="scoreBar scanProgress"><i style={{width: scanProgress + '%'}} /></div>
        <div className="scanMeta"><span>Ciclo {scanCycle + 1} · {Object.keys(scanResults).length} analisados</span><span>Intervalo {interval}</span></div>
        <div className="scannerTools">
          <div className="searchBox"><Search size={15}/><input aria-label="Buscar moeda" placeholder="Buscar moeda (ex.: SOL, XRP)" value={search} onChange={event => setSearch(event.target.value)} /></div>
          <div className="filterButtons">
            <button className={scannerFilter === 'ALL' ? 'selected' : ''} onClick={() => setScannerFilter('ALL')}>Todas</button>
            <button className={scannerFilter === 'UP' ? 'selected' : ''} onClick={() => setScannerFilter('UP')}>Compra</button>
            <button className={scannerFilter === 'DOWN' ? 'selected' : ''} onClick={() => setScannerFilter('DOWN')}>Venda</button>
            <button className={scannerFilter === 'WAIT' ? 'selected' : ''} onClick={() => setScannerFilter('WAIT')}>Aguardar</button>
          </div>
        </div>
        <div className="scanList">
          {visibleResults.length === 0 ? <p className="empty">Aguardando a primeira varredura. O STARK percorre os pares em lotes para respeitar os limites públicos da OKX.</p> :
            visibleResults.map(item => <button className="scanRow" key={item.symbol} onClick={() => { setExternalAsset(null); setAsset(item.baseAsset); }}>
              <span className="coinName"><b>{item.baseAsset}</b><small>{item.symbol}</small></span>
              <span className="coinPrice">{item.lastPrice ? '$' + money(item.lastPrice) : '—'}<small>{item.changePct >= 0 ? '+' : ''}{Number(item.changePct || 0).toFixed(2)}% 24h</small></span>
              <span className={'scanSignal ' + (item.analysis.direction === 'up' ? 'green' : item.analysis.direction === 'down' ? 'red' : '')}>{item.error ? 'ERRO DE DADOS' : (item.analysis.signal || 'AGUARDAR')}<small>{item.error ? item.error.slice(0, 48) : (item.analysis.score || 0) + '% critérios · ' + (perCoinStats[item.symbol]?.done || 0) + ' testes' + ((perCoinStats[item.symbol]?.done || 0) ? ' · ' + Math.round(perCoinStats[item.symbol].wins / perCoinStats[item.symbol].done * 100) + '% acerto' : ' · sem histórico')}</small></span>
              <ChevronRight size={14}/>
            </button>)}
        </div>
        {priorityOpportunities.length > 0 && <div className="opportunityPanel"><div className="opportunityHeading"><div><small className="eyebrow">MONITORAMENTO PRIORITÁRIO</small><b>Moedas com sinal potencial</b></div><span className="pill">{priorityOpportunities.length} EM FOCO</span></div>{priorityOpportunities.map(item => <div className="opportunityRow" key={item.symbol}><span className="opportunityRank">•</span><span><strong>{item.symbol}</strong><small>{item.analysis.direction === 'up' ? 'COMPRA potencial' : 'VENDA potencial'} · {perCoinStats[item.symbol]?.done || 0} testes históricos</small></span><span className={item.analysis.direction === 'up' ? 'green' : 'red'}>{item.analysis.score}%<small>critérios</small></span></div>)}</div>}
        <p className="methodNote">O radar analisa sinais em candles fechados de 5 minutos, independentemente do período escolhido no gráfico. A janela exibida é uma previsão de horário para reavaliação, não uma ordem nem confirmação automática de entrada. O radar descobre pares Spot em USDT com negociação ativa, exclui stablecoins e tokens alavancados e percorre a lista em lotes. A atualização de cada moeda pode levar mais de um minuto conforme o tamanho da lista. Não inclui todas as moedas existentes no mundo nem pares exclusivos da Hezilex.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>ANÁLISE DO GRÁFICO SELECIONADO</small></div><span className={'pill ' + analysis.direction}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'AGUARDAR'}</span></div>
        <div className={'analysis signalBox ' + analysis.direction}><div className="signal">{analysis.signal}</div><p>{analysis.reason}</p><div className="score"><span>Critérios alinhados (não é probabilidade)</span><b>{analysis.score}%</b></div><div className="scoreBar"><i style={{width: analysis.score + '%'}} /></div></div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.histogram == null ? '—' : analysis.histogram > 0 ? 'POSITIVO' : 'NEGATIVO'}</b></span>
          <span><CandlestickChart /> Candle fechado <b>{analysis.pattern}</b></span>
          <span><Activity /> Volume vs. média <b>{analysis.volumeRatio == null ? '—' : analysis.volumeRatio.toFixed(2) + 'x'}</b></span>
        </div>
        <div className="confirmationList"><b>CONFIRMAÇÕES</b>{analysis.checks.map(item => <div key={item.label}><span>{item.label}</span><strong className={item.up ? 'green' : item.down ? 'red' : ''}>{item.up ? 'ALTA' : item.down ? 'BAIXA' : 'PENDENTE'}</strong></div>)}</div>
        <div className="alertControls"><div><Bell size={18}/><span><b>Alertas de sinal do scanner</b><small>{alertMessage}</small></span></div><button className={alertsEnabled ? 'alertOn' : 'alertOff'} onClick={toggleAlerts}>{alertsEnabled ? <Bell size={15}/> : <BellOff size={15}/>} {alertsEnabled ? 'Desativar' : 'Ativar alertas'}</button></div>
        <p className="methodNote">Os sinais usam candles encerrados e exigem tendência, MACD, RSI, candle, filtro lateral e volume atual pelo menos 10% acima da média dos 20 candles anteriores (com amostra mínima de 15). Sem volume suficiente, o sinal fica em AGUARDAR. São regras experimentais, não validadas como estratégia lucrativa. Alertas não executam operações.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">DESEMPENHO POR MOEDA</small><h2>Ranking de consistência</h2></div><span className="pill">MÍN. {MIN_TESTS_FOR_ALERT} TESTES</span></div>
        <p className="historyCaption">Ordenado pela taxa histórica de acerto em sinais avaliados. Empates não entram no cálculo. O ranking só inclui moedas com pelo menos {MIN_TESTS_FOR_ALERT} avaliações.</p>
        <div className="historyStats">
          <div><small>SINAIS AVALIADOS</small><b>{historyDone}</b></div>
          <div><small>ACERTOS</small><b className="green">{historyWins}</b></div>
          <div><small>ERROS</small><b className="red">{historyLosses}</b></div>
          <div><small>TAXA GERAL</small><b>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</b></div>
        </div>
        {rankedCoins.length === 0 ? <p className="empty">Ainda não há moedas com {MIN_TESTS_FOR_ALERT} sinais avaliados. O ranking aparecerá automaticamente quando houver amostra suficiente.</p> :
          rankedCoins.map((item, index) => <div className="opportunityRow" key={item.symbol}>
            <span className="opportunityRank">{index + 1}</span>
            <span><strong>{item.symbol}</strong><small>{item.wins} acertos · {item.losses} erros · {item.done} avaliados</small></span>
            <span className={item.rate >= 50 ? 'green' : 'red'}>{Math.round(item.rate)}%<small>histórico</small></span>
          </div>)}
        <p className="methodNote">Resultados calculados no próprio dispositivo a partir do histórico salvo neste navegador. Não são resultados auditados, não incluem custos de execução e não garantem desempenho futuro. Limpar os dados do navegador pode apagar o histórico.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">TESTE HISTÓRICO</small><h2>Resultados dos sinais · 1 candle</h2></div><span className="pill">{historyDone} avaliados</span></div>
        <div className="historyStats"><div><small>ACERTOS</small><b className="green">{historyWins}</b></div><div><small>ERROS</small><b className="red">{historyLosses}</b></div><div><small>PENDENTES</small><b>{signalHistory.filter(x => x.status === 'PENDENTE').length}</b></div><div><small>TAXA</small><b>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</b></div></div>
        {signalHistory.length === 0 ? <p className="empty">Nenhum sinal confirmado ainda. O histórico será preenchido automaticamente quando os critérios forem atendidos.</p> :
          signalHistory.slice(0, 30).map(item => { const secondsLeft = item.status === 'PENDENTE' && item.validUntil ? Math.max(0, Math.ceil((item.validUntil - clockNow) / 1000)) : 0; return <div className="trade signalTrade" key={item.id}><span><b>{item.symbol}</b><small>CANDLE {shortTime(item.candleTime)} · DETECTADO {shortTime(item.createdAt)}</small></span><span className={item.status === 'ACERTO' ? 'green' : item.status === 'ERRO' || item.status === 'CANCELADA' ? 'red' : 'green'}>{item.status === 'PENDENTE' ? <>{'AGUARDAR CONFIRMAÇÃO'}<small>{item.scheduledFor ? 'JANELA ' + shortTime(item.scheduledFor) + '–' + shortTime(item.validUntil) : 'AGUARDANDO NOVO CICLO'} · {secondsLeft > 0 ? 'EXPIRA EM ' + Math.floor(secondsLeft / 60) + ':' + String(secondsLeft % 60).padStart(2, '0') : 'EXPIRANDO…'}</small></> : item.status === 'CANCELADA' ? 'ENTRADA CANCELADA' : item.status}</span></div>; })}
        <button className="clear historyClear" onClick={() => { if (window.confirm('Apagar todo o histórico local de sinais?')) setSignalHistory([]); }}>Apagar histórico</button>
        <p className="methodNote">A janela exibida é o próximo limite de 5 minutos após a detecção, nunca um horário passado. 'Aguardar confirmação' não é ordem de entrada: o scanner precisa revalidar os critérios com dados atualizados. ACERTO/ERRO no histórico é apenas um teste direcional do candle seguinte; não comprova entrada executável, não reproduz payout, spread, atraso ou regras da Hezilex e não representa resultado financeiro real. Os alertas ficam bloqueados para cada moeda até ela acumular pelo menos {MIN_TESTS_FOR_ALERT} sinais avaliados (acertos ou erros). A taxa por moeda é histórica e não prevê o próximo resultado.</p>
      </section>

      <PaperTrading scanResults={scanResults} />

      <section className="panel controls">
        <div className="panelHead"><div><small className="eyebrow">GESTÃO DE RISCO</small><h2>Simulador de operações</h2></div><span className="pill">SEM DINHEIRO REAL</span></div>
        <label>Capital inicial (R$)<input type="number" min="0" step="1" value={capital} onChange={event => setCapital(Math.max(0, Number(event.target.value)))} /></label>
        <label>Valor por operação simulada (R$)<input type="number" min=".01" step=".5" value={stake} onChange={event => setStake(Math.max(.01, Number(event.target.value)))} /><small className="risk">R$ {money(stake)} equivale a {riskPercent.toFixed(1).replace('.', ',')}% do capital inicial.</small></label>
        {riskPercent >= 5 && <p className="riskWarning">Atenção: esse valor representa uma parcela elevada do capital. Este painel é apenas um simulador.</p>}
        <div className="actions"><button className="win" onClick={() => addTrade('win')}>Registrar ganho simulado</button><button className="loss" onClick={() => addTrade('loss')}>Registrar perda simulada</button></div>
      </section>

      <section className="panel">
        <div className="panelHead"><h2>Histórico manual de simulação</h2><button className="clear" onClick={() => setTrades([])}>Limpar</button></div>
        {trades.length === 0 ? <p className="empty">Nenhuma operação simulada registrada.</p> : trades.map(trade => <div className="trade" key={trade.id}><span className={trade.pnl > 0 ? 'green' : 'red'}>{trade.result === 'win' ? 'Ganho' : 'Perda'} · {trade.time}</span><b className={trade.pnl > 0 ? 'green' : 'red'}>{trade.pnl > 0 ? '+' : ''}R$ {money(trade.pnl)}</b></div>)}
      </section>
      <footer>STARK TRADE AI · SCANNER MULTIMOEDAS · SEM EXECUÇÃO DE ORDENS</footer>
    </main>
  );
}
 + money(currentPrice))}</span></h2></div>
          <div className="marketSelectors">
            <select aria-label="Moeda do gráfico" value={asset} onChange={event => setAsset(event.target.value)}>
              {(universe.length ? universe : [{baseAsset:'BTC'},{baseAsset:'ETH'},{baseAsset:'LTC'}]).map(item => <option key={item.baseAsset} value={item.baseAsset}>{item.baseAsset}</option>)}
            </select>
            <select aria-label="Período" value={interval} onChange={event => setInterval(event.target.value)}>{INTERVALS.map(value => <option key={value} value={value}>{value}</option>)}</select>
          </div>
        </div>
        <div className="feedLine"><span className={live ? 'feedDot on' : 'feedDot'} />{live ? 'Fluxo conectado' : connection === 'error' ? 'Falha ao conectar' : 'Estabelecendo conexão'}{lastUpdate && <span>Atualizado {shortTime(lastUpdate)}</span>}</div>
        <div className="chart">
          {chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}>
            <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#36d399" stopOpacity=".25" /><stop offset="100%" stopColor="#36d399" stopOpacity="0" /></linearGradient></defs>
            <CartesianGrid stroke="#1b2638" vertical={false} /><XAxis dataKey="t" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={35} /><YAxis domain={['auto', 'auto']} orientation="right" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} width={55} /><Tooltip contentStyle={{ background: '#101a2a', border: '1px solid #26354a', borderRadius: 10 }} /><Area type="monotone" dataKey="price" stroke="#36d399" strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
          </AreaChart></ResponsiveContainer> : <div className="chartLoading"><RefreshCw size={18}/> Buscando candles públicos...</div>}
        </div>
        {feedError && <p className="feedError"><AlertTriangle size={14}/>{feedError}</p>}
        <p className="disclaimer">Dados públicos da OKX Spot. A cotação pode divergir da Hezilex. Este gráfico não é uma integração com a plataforma de operações.</p>
      </section>

      <AssetsCatalog />

      <section className="panel scanner">
        <div className="panelHead"><div><small className="eyebrow">RADAR DE MERCADO</small><h2><Radar size={17} /> Scanner automático de moedas</h2></div><span className="pill">{universe.length ? universe.length + ' PARES' : 'INICIANDO'}</span></div>
        <p className="scanStatus"><span className="feedDot on" /> {scanStatus}</p>
        <div className="scoreBar scanProgress"><i style={{width: scanProgress + '%'}} /></div>
        <div className="scanMeta"><span>Ciclo {scanCycle + 1} · {Object.keys(scanResults).length} analisados</span><span>Intervalo {interval}</span></div>
        <div className="scannerTools">
          <div className="searchBox"><Search size={15}/><input aria-label="Buscar moeda" placeholder="Buscar moeda (ex.: SOL, XRP)" value={search} onChange={event => setSearch(event.target.value)} /></div>
          <div className="filterButtons">
            <button className={scannerFilter === 'ALL' ? 'selected' : ''} onClick={() => setScannerFilter('ALL')}>Todas</button>
            <button className={scannerFilter === 'UP' ? 'selected' : ''} onClick={() => setScannerFilter('UP')}>Compra</button>
            <button className={scannerFilter === 'DOWN' ? 'selected' : ''} onClick={() => setScannerFilter('DOWN')}>Venda</button>
            <button className={scannerFilter === 'WAIT' ? 'selected' : ''} onClick={() => setScannerFilter('WAIT')}>Aguardar</button>
          </div>
        </div>
        <div className="scanList">
          {visibleResults.length === 0 ? <p className="empty">Aguardando a primeira varredura. O STARK percorre os pares em lotes para respeitar os limites públicos da OKX.</p> :
            visibleResults.map(item => <button className="scanRow" key={item.symbol} onClick={() => setAsset(item.baseAsset)}>
              <span className="coinName"><b>{item.baseAsset}</b><small>{item.symbol}</small></span>
              <span className="coinPrice">{item.lastPrice ? '$' + money(item.lastPrice) : '—'}<small>{item.changePct >= 0 ? '+' : ''}{Number(item.changePct || 0).toFixed(2)}% 24h</small></span>
              <span className={'scanSignal ' + (item.analysis.direction === 'up' ? 'green' : item.analysis.direction === 'down' ? 'red' : '')}>{item.error ? 'ERRO DE DADOS' : (item.analysis.signal || 'AGUARDAR')}<small>{item.error ? item.error.slice(0, 48) : (item.analysis.score || 0) + '% critérios · ' + (perCoinStats[item.symbol]?.done || 0) + ' testes' + ((perCoinStats[item.symbol]?.done || 0) ? ' · ' + Math.round(perCoinStats[item.symbol].wins / perCoinStats[item.symbol].done * 100) + '% acerto' : ' · sem histórico')}</small></span>
              <ChevronRight size={14}/>
            </button>)}
        </div>
        {priorityOpportunities.length > 0 && <div className="opportunityPanel"><div className="opportunityHeading"><div><small className="eyebrow">MONITORAMENTO PRIORITÁRIO</small><b>Moedas com sinal potencial</b></div><span className="pill">{priorityOpportunities.length} EM FOCO</span></div>{priorityOpportunities.map(item => <div className="opportunityRow" key={item.symbol}><span className="opportunityRank">•</span><span><strong>{item.symbol}</strong><small>{item.analysis.direction === 'up' ? 'COMPRA potencial' : 'VENDA potencial'} · {perCoinStats[item.symbol]?.done || 0} testes históricos</small></span><span className={item.analysis.direction === 'up' ? 'green' : 'red'}>{item.analysis.score}%<small>critérios</small></span></div>)}</div>}
        <p className="methodNote">O radar analisa sinais em candles fechados de 5 minutos, independentemente do período escolhido no gráfico. A janela exibida é uma previsão de horário para reavaliação, não uma ordem nem confirmação automática de entrada. O radar descobre pares Spot em USDT com negociação ativa, exclui stablecoins e tokens alavancados e percorre a lista em lotes. A atualização de cada moeda pode levar mais de um minuto conforme o tamanho da lista. Não inclui todas as moedas existentes no mundo nem pares exclusivos da Hezilex.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>ANÁLISE DO GRÁFICO SELECIONADO</small></div><span className={'pill ' + analysis.direction}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'AGUARDAR'}</span></div>
        <div className={'analysis signalBox ' + analysis.direction}><div className="signal">{analysis.signal}</div><p>{analysis.reason}</p><div className="score"><span>Critérios alinhados (não é probabilidade)</span><b>{analysis.score}%</b></div><div className="scoreBar"><i style={{width: analysis.score + '%'}} /></div></div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.histogram == null ? '—' : analysis.histogram > 0 ? 'POSITIVO' : 'NEGATIVO'}</b></span>
          <span><CandlestickChart /> Candle fechado <b>{analysis.pattern}</b></span>
          <span><Activity /> Volume vs. média <b>{analysis.volumeRatio == null ? '—' : analysis.volumeRatio.toFixed(2) + 'x'}</b></span>
        </div>
        <div className="confirmationList"><b>CONFIRMAÇÕES</b>{analysis.checks.map(item => <div key={item.label}><span>{item.label}</span><strong className={item.up ? 'green' : item.down ? 'red' : ''}>{item.up ? 'ALTA' : item.down ? 'BAIXA' : 'PENDENTE'}</strong></div>)}</div>
        <div className="alertControls"><div><Bell size={18}/><span><b>Alertas de sinal do scanner</b><small>{alertMessage}</small></span></div><button className={alertsEnabled ? 'alertOn' : 'alertOff'} onClick={toggleAlerts}>{alertsEnabled ? <Bell size={15}/> : <BellOff size={15}/>} {alertsEnabled ? 'Desativar' : 'Ativar alertas'}</button></div>
        <p className="methodNote">Os sinais usam candles encerrados e exigem tendência, MACD, RSI, candle, filtro lateral e volume atual pelo menos 10% acima da média dos 20 candles anteriores (com amostra mínima de 15). Sem volume suficiente, o sinal fica em AGUARDAR. São regras experimentais, não validadas como estratégia lucrativa. Alertas não executam operações.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">DESEMPENHO POR MOEDA</small><h2>Ranking de consistência</h2></div><span className="pill">MÍN. {MIN_TESTS_FOR_ALERT} TESTES</span></div>
        <p className="historyCaption">Ordenado pela taxa histórica de acerto em sinais avaliados. Empates não entram no cálculo. O ranking só inclui moedas com pelo menos {MIN_TESTS_FOR_ALERT} avaliações.</p>
        <div className="historyStats">
          <div><small>SINAIS AVALIADOS</small><b>{historyDone}</b></div>
          <div><small>ACERTOS</small><b className="green">{historyWins}</b></div>
          <div><small>ERROS</small><b className="red">{historyLosses}</b></div>
          <div><small>TAXA GERAL</small><b>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</b></div>
        </div>
        {rankedCoins.length === 0 ? <p className="empty">Ainda não há moedas com {MIN_TESTS_FOR_ALERT} sinais avaliados. O ranking aparecerá automaticamente quando houver amostra suficiente.</p> :
          rankedCoins.map((item, index) => <div className="opportunityRow" key={item.symbol}>
            <span className="opportunityRank">{index + 1}</span>
            <span><strong>{item.symbol}</strong><small>{item.wins} acertos · {item.losses} erros · {item.done} avaliados</small></span>
            <span className={item.rate >= 50 ? 'green' : 'red'}>{Math.round(item.rate)}%<small>histórico</small></span>
          </div>)}
        <p className="methodNote">Resultados calculados no próprio dispositivo a partir do histórico salvo neste navegador. Não são resultados auditados, não incluem custos de execução e não garantem desempenho futuro. Limpar os dados do navegador pode apagar o histórico.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">TESTE HISTÓRICO</small><h2>Resultados dos sinais · 1 candle</h2></div><span className="pill">{historyDone} avaliados</span></div>
        <div className="historyStats"><div><small>ACERTOS</small><b className="green">{historyWins}</b></div><div><small>ERROS</small><b className="red">{historyLosses}</b></div><div><small>PENDENTES</small><b>{signalHistory.filter(x => x.status === 'PENDENTE').length}</b></div><div><small>TAXA</small><b>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</b></div></div>
        {signalHistory.length === 0 ? <p className="empty">Nenhum sinal confirmado ainda. O histórico será preenchido automaticamente quando os critérios forem atendidos.</p> :
          signalHistory.slice(0, 30).map(item => { const secondsLeft = item.status === 'PENDENTE' && item.validUntil ? Math.max(0, Math.ceil((item.validUntil - clockNow) / 1000)) : 0; return <div className="trade signalTrade" key={item.id}><span><b>{item.symbol}</b><small>CANDLE {shortTime(item.candleTime)} · DETECTADO {shortTime(item.createdAt)}</small></span><span className={item.status === 'ACERTO' ? 'green' : item.status === 'ERRO' || item.status === 'CANCELADA' ? 'red' : 'green'}>{item.status === 'PENDENTE' ? <>{'AGUARDAR CONFIRMAÇÃO'}<small>{item.scheduledFor ? 'JANELA ' + shortTime(item.scheduledFor) + '–' + shortTime(item.validUntil) : 'AGUARDANDO NOVO CICLO'} · {secondsLeft > 0 ? 'EXPIRA EM ' + Math.floor(secondsLeft / 60) + ':' + String(secondsLeft % 60).padStart(2, '0') : 'EXPIRANDO…'}</small></> : item.status === 'CANCELADA' ? 'ENTRADA CANCELADA' : item.status}</span></div>; })}
        <button className="clear historyClear" onClick={() => { if (window.confirm('Apagar todo o histórico local de sinais?')) setSignalHistory([]); }}>Apagar histórico</button>
        <p className="methodNote">A janela exibida é o próximo limite de 5 minutos após a detecção, nunca um horário passado. 'Aguardar confirmação' não é ordem de entrada: o scanner precisa revalidar os critérios com dados atualizados. ACERTO/ERRO no histórico é apenas um teste direcional do candle seguinte; não comprova entrada executável, não reproduz payout, spread, atraso ou regras da Hezilex e não representa resultado financeiro real. Os alertas ficam bloqueados para cada moeda até ela acumular pelo menos {MIN_TESTS_FOR_ALERT} sinais avaliados (acertos ou erros). A taxa por moeda é histórica e não prevê o próximo resultado.</p>
      </section>

      <PaperTrading scanResults={scanResults} />

      <section className="panel controls">
        <div className="panelHead"><div><small className="eyebrow">GESTÃO DE RISCO</small><h2>Simulador de operações</h2></div><span className="pill">SEM DINHEIRO REAL</span></div>
        <label>Capital inicial (R$)<input type="number" min="0" step="1" value={capital} onChange={event => setCapital(Math.max(0, Number(event.target.value)))} /></label>
        <label>Valor por operação simulada (R$)<input type="number" min=".01" step=".5" value={stake} onChange={event => setStake(Math.max(.01, Number(event.target.value)))} /><small className="risk">R$ {money(stake)} equivale a {riskPercent.toFixed(1).replace('.', ',')}% do capital inicial.</small></label>
        {riskPercent >= 5 && <p className="riskWarning">Atenção: esse valor representa uma parcela elevada do capital. Este painel é apenas um simulador.</p>}
        <div className="actions"><button className="win" onClick={() => addTrade('win')}>Registrar ganho simulado</button><button className="loss" onClick={() => addTrade('loss')}>Registrar perda simulada</button></div>
      </section>

      <section className="panel">
        <div className="panelHead"><h2>Histórico manual de simulação</h2><button className="clear" onClick={() => setTrades([])}>Limpar</button></div>
        {trades.length === 0 ? <p className="empty">Nenhuma operação simulada registrada.</p> : trades.map(trade => <div className="trade" key={trade.id}><span className={trade.pnl > 0 ? 'green' : 'red'}>{trade.result === 'win' ? 'Ganho' : 'Perda'} · {trade.time}</span><b className={trade.pnl > 0 ? 'green' : 'red'}>{trade.pnl > 0 ? '+' : ''}R$ {money(trade.pnl)}</b></div>)}
      </section>
      <footer>STARK TRADE AI · SCANNER MULTIMOEDAS · SEM EXECUÇÃO DE ORDENS</footer>
    </main>
  );
}
