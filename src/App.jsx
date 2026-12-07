import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  Activity, BrainCircuit, ShieldCheck, Wallet, History, ScanLine,
  TrendingUp, Radio, RefreshCw, AlertTriangle, Bell, BellOff,
  CandlestickChart, Search, Radar, ChevronRight
} from 'lucide-react';

const API = 'https://data-api.binance.vision/api/v3';
const WS = 'wss://data-stream.binance.vision/ws/';
const INTERVALS = ['1m', '5m', '15m'];
const STABLE_BASES = new Set(['USDT','USDC','BUSD','TUSD','FDUSD','DAI','USDP','USDE','UST','EUR','TRY','BRL','GBP','AUD','BIDR','IDRT','NGN','RUB','UAH','ZAR']);
const LEVERAGED_SUFFIXES = ['UP','DOWN','BULL','BEAR','2L','2S','3L','3S'];
const money = value => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const shortTime = value => new Date(value).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const brazilDateTime = value => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const intervalMs = value => ({ '1m': 60000, '5m': 300000, '15m': 900000 }[value] || 60000);
const countdown = (target, now) => { const left = Math.max(0, target - now); return String(Math.floor(left / 60000)).padStart(2, '0') + ':' + String(Math.floor((left % 60000) / 1000)).padStart(2, '0'); };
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
  const spreadPct = Math.abs(fast - slow) / last.close * 100;
  const notSideways = spreadPct >= 0.035;
  const trendUp = fast > slow && slow > previousSlow;
  const trendDown = fast < slow && slow < previousSlow;
  const macdUp = histogram > 0 && histogram > previousHistogram;
  const macdDown = histogram < 0 && histogram < previousHistogram;
  const rsiUp = rsi >= 52 && rsi <= 68;
  const rsiDown = rsi >= 32 && rsi <= 48;
  const bullish = notSideways && trendUp && macdUp && rsiUp && bullPattern;
  const bearish = notSideways && trendDown && macdDown && rsiDown && bearPattern;
  const checks = [
    { label: 'Tendência EMA 9/21', up: trendUp, down: trendDown },
    { label: 'Força do MACD', up: macdUp, down: macdDown },
    { label: 'RSI em faixa adequada', up: rsiUp, down: rsiDown },
    { label: 'Candle de confirmação', up: bullPattern, down: bearPattern },
    { label: 'Mercado sem lateralização', up: notSideways, down: notSideways }
  ];
  const score = bullish || bearish ? 100 : Math.round(Math.max(checks.filter(c => c.up).length, checks.filter(c => c.down).length) / checks.length * 100);
  const pattern = bullishEngulfing ? 'Engolfo comprador' : bearishEngulfing ? 'Engolfo vendedor' : bullishBreakout ? 'Rompimento da máxima anterior' : bearishBreakout ? 'Rompimento da mínima anterior' : 'Sem confirmação';
  let reason = 'Sem confirmação completa. Aguarde o fechamento de novos candles; não force uma entrada.';
  if (!notSideways) reason = 'Mercado possivelmente lateral: as médias estão próximas. O STARK prefere aguardar.';
  else if (bullish) reason = 'Tendência de alta, MACD ganhando força, RSI em faixa moderada e candle comprador confirmado no fechamento.';
  else if (bearish) reason = 'Tendência de baixa, MACD ganhando força vendedora, RSI em faixa moderada e candle vendedor confirmado no fechamento.';
  return {
    signal: bullish ? 'COMPRA POTENCIAL' : bearish ? 'VENDA POTENCIAL' : 'AGUARDAR',
    direction: bullish ? 'up' : bearish ? 'down' : 'wait',
    score, rsi, fast, slow, macd, histogram, pattern, reason, checks,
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
    if (item.symbol !== symbol || !['PENDENTE', 'CONFIRMADA'].includes(item.status)) return item;
    const index = indexByTime.get(item.candleTime);
    if (index == null || !closed[index + 1]) return item.validUntil && Date.now() > item.validUntil ? { ...item, status: 'CANCELADA', cancelledAt: Date.now(), cancelReason: 'A janela de entrada terminou sem confirmação de execução.' } : item;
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
  const [clockNow, setClockNow] = useState(Date.now());
  const alertedSignalsRef = useRef(new Set());

  useEffect(() => { localStorage.setItem('stark-signal-history', JSON.stringify(signalHistory.slice(0, 500))); }, [signalHistory]);
  useEffect(() => { const timer = setInterval(() => setClockNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { const timer = setInterval(() => { const now = Date.now(); setSignalHistory(previous => { let changed = false; const next = previous.map(item => { if (['PENDENTE', 'CONFIRMADA'].includes(item.status) && item.validUntil && now > item.validUntil) { changed = true; return { ...item, status: 'CANCELADA', cancelledAt: now, cancelReason: 'A janela de entrada terminou. O sinal não deve ser usado atrasado.' }; } return item; }); return changed ? next : previous; }); }, 1000); return () => clearInterval(timer); }, []);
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
          fetch(API + '/exchangeInfo'),
          fetch(API + '/ticker/24hr')
        ]);
        if (!exchangeResponse.ok || !tickerResponse.ok) throw new Error('A Binance não respondeu à lista de mercados.');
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
          const response = await fetch(API + '/klines?symbol=' + symbol + '&interval=' + interval + '&limit=80');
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
          const id = item.symbol + '-' + interval + '-' + a.candleTime + '-' + a.direction;
          if (next.some(entry => entry.id === id)) return;
          const createdAt = Date.now();
          const validUntil = a.candleTime + intervalMs(interval) * 2;
          const stillValid = createdAt <= validUntil;
          next = [{
            id, symbol: item.symbol, interval, direction: a.direction,
            signal: a.signal, score: a.score, candleTime: a.candleTime,
            entryPrice: a.entryPrice, createdAt, validUntil,
            status: stillValid ? 'CONFIRMADA' : 'CANCELADA',
            ...(stillValid ? {} : { cancelledAt: createdAt, cancelReason: 'O scanner encontrou o sinal depois do fim da janela.' })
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
  }, [interval]);

  const selectedSymbol = asset + 'USDT';
  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    async function loadHistory() {
      try {
        setConnection('connecting');
        setFeedError('');
        const response = await fetch(API + '/klines?symbol=' + selectedSymbol + '&interval=' + interval + '&limit=120');
        if (!response.ok) throw new Error('Fonte respondeu HTTP ' + response.status);
        const rows = await response.json();
        if (!active) return;
        const parsed = parseCandles(rows);
        setCandles(parsed);
        setClosedCandles(parsed.filter(c => c.closed));
        setLastUpdate(new Date());
        connect();
      } catch (error) {
        if (!active) return;
        setConnection('error');
        setFeedError(error.message || 'Não foi possível obter os dados públicos.');
      }
    }
    function connect() {
      if (!active) return;
      try {
        socket = new WebSocket(WS + selectedSymbol.toLowerCase() + '@kline_' + interval);
        socket.onopen = () => { if (active) { setConnection('live'); setFeedError(''); } };
        socket.onmessage = event => {
          if (!active) return;
          try {
            const payload = JSON.parse(event.data);
            const k = payload.k;
            if (!k) return;
            const candle = {
              time: k.t, label: shortTime(k.t), open: Number(k.o), high: Number(k.h),
              low: Number(k.l), close: Number(k.c), volume: Number(k.v), closed: Boolean(k.x)
            };
            setCandles(previous => {
              const next = [...previous];
              const index = next.findIndex(item => item.time === candle.time);
              if (index >= 0) next[index] = candle; else next.push(candle);
              return next.slice(-120);
            });
            if (candle.closed) setClosedCandles(previous => {
              const next = [...previous];
              const index = next.findIndex(item => item.time === candle.time);
              if (index >= 0) next[index] = candle; else next.push(candle);
              return next.slice(-120);
            });
            setLastUpdate(new Date());
          } catch {}
        };
        socket.onerror = () => { if (active) setConnection('error'); };
        socket.onclose = () => {
          if (!active) return;
          setConnection('reconnecting');
          reconnectTimer = setTimeout(connect, 3500);
        };
      } catch {
        setConnection('error');
        reconnectTimer = setTimeout(connect, 5000);
      }
    }
    loadHistory();
    return () => { active = false; clearTimeout(reconnectTimer); if (socket) socket.close(); };
  }, [selectedSymbol, interval]);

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
  const filteredResults = useMemo(() => Object.values(scanResults)
    .filter(item => !search || item.symbol.toLowerCase().includes(search.toLowerCase()))
    .filter(item => scannerFilter === 'ALL' || (scannerFilter === 'UP' && item.analysis.direction === 'up') || (scannerFilter === 'DOWN' && item.analysis.direction === 'down') || (scannerFilter === 'WAIT' && item.analysis.direction === 'wait'))
    .sort((a, b) => {
      const rank = x => x.analysis.direction === 'up' || x.analysis.direction === 'down' ? 1 : 0;
      return rank(b) - rank(a) || (b.analysis.score || 0) - (a.analysis.score || 0) || (b.quoteVolume || 0) - (a.quoteVolume || 0);
    }), [scanResults, search, scannerFilter]);
  const visibleResults = filteredResults.slice(0, 35);
  const topOpportunities = Object.values(scanResults)
    .filter(item => item.analysis && item.analysis.direction !== 'wait' && item.analysis.score >= 80)
    .sort((x, y) => (y.analysis.score || 0) - (x.analysis.score || 0) || (y.quoteVolume || 0) - (x.quoteVolume || 0))
    .slice(0, 10);
  const pendingSignals = signalHistory.filter(x => ['PENDENTE', 'CONFIRMADA'].includes(x.status) && (!x.validUntil || x.validUntil > clockNow)).length;
  const activeEntrySignals = signalHistory.filter(x => ['PENDENTE', 'CONFIRMADA'].includes(x.status) && (!x.validUntil || x.validUntil > clockNow)).slice(0, 5);
  const cancelledSignals = signalHistory.filter(x => x.status === 'CANCELADA').slice(0, 3);
  const signalAccuracy = historyDone ? Math.round(historyWins / historyDone * 100) : 0;
  const buyResults = Object.values(scanResults).filter(x => x.analysis && x.analysis.direction === 'up').length;
  const sellResults = Object.values(scanResults).filter(x => x.analysis && x.analysis.direction === 'down').length;

  useEffect(() => {
    if (!alertsEnabled) return;
    const candidates = Object.values(scanResults).filter(item =>
      item.analysis && item.analysis.direction !== 'wait' && item.analysis.candleTime &&
      Date.now() - item.scannedAt < 6000
    );
    candidates.forEach(item => {
      const key = item.symbol + '-' + interval + '-' + item.analysis.candleTime + '-' + item.analysis.direction;
      if (alertedSignalsRef.current.has(key)) return;
      alertedSignalsRef.current.add(key);
      const message = item.symbol + ' · ' + item.analysis.signal + ' · candle fechado';
      setAlertMessage(message);
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('STARK TRADE AI', { body: message });
      }
    });
  }, [alertsEnabled, scanResults, interval]);

  async function toggleAlerts() {
    if (alertsEnabled) { setAlertsEnabled(false); setAlertMessage('Alertas desativados'); return; }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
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
        <div><p className="eyebrow">INTELIGÊNCIA DE MERCADO</p><h1>Todas as moedas.<br /><em>Uma central.</em></h1><p className="sub">Varredura automática dos pares Spot USDT disponíveis na Binance.</p></div>
        <div className="heroIcon"><BrainCircuit size={48} /><small>STARK AI</small></div>
      </section>

      <section className="stats">
        <article><Wallet /><small>CAPITAL SIMULADO</small><strong>R$ {money(capital)}</strong></article>
        <article><Activity /><small>RESULTADO SIMULADO</small><strong className={pnl >= 0 ? 'green' : 'red'}>{pnl >= 0 ? '+' : ''}R$ {money(pnl)}</strong></article>
        <article><Radar /><small>MOEDAS MONITORADAS</small><strong>{universe.length || '—'}</strong></article>
        <article><ShieldCheck /><small>ACERTO DO TESTE 1 CANDLE</small><strong>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</strong></article>
      </section>

      <section className="panel entryBoard">
        <div className="panelHead"><div><small className="eyebrow">HORÁRIO DE BRASÍLIA · BUSCA 24 HORAS</small><h2>Central de entradas</h2></div><span className="pill">{new Date(clockNow).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span></div>
        <p className="entryIntro">O scanner procura sinais durante todo o dia e toda a noite. Uma entrada só aparece como confirmada quando os critérios técnicos são atendidos em candle fechado. O sinal é informativo e não envia ordens.</p>
        {activeEntrySignals.length === 0 ? <div className="entryEmpty"><b>AGUARDAR · SEM ENTRADA CONFIRMADA</b><span>Nenhuma moeda está dentro de uma janela técnica válida neste instante. Não entre atrasado em um sinal antigo.</span></div> : activeEntrySignals.map(item => <div className={'entrySignal ' + (item.direction === 'up' ? 'up' : 'down')} key={item.id}>
          <div className="entrySignalTop"><b>ENTRADA CONFIRMADA</b><span>{item.direction === 'up' ? '▲ COMPRA' : '▼ VENDA'}</span></div>
          <strong className="entryCoin">{item.symbol}</strong>
          <div className="entryDetails"><span>Confirmada às <b>{brazilDateTime(item.createdAt)}</b></span><span>Preço de referência <b>{money(item.entryPrice)}</b></span><span>Período <b>{item.interval}</b></span><span>Critérios alinhados <b>{item.score}%</b></span></div>
          <div className="entryValidity"><span>Janela restante</span><b>{countdown(item.validUntil || item.createdAt + intervalMs(item.interval), clockNow)}</b></div>
          <small>Se a janela zerar, o sinal deixa de valer. A cotação é da Binance Spot e pode diferir da Hezilex.</small>
        </div>)}
        {cancelledSignals.length > 0 && <div className="cancelledBox"><b>ÚLTIMAS ENTRADAS CANCELADAS</b>{cancelledSignals.map(item => <div key={item.id}><span>{item.symbol} · {item.direction === 'up' ? 'COMPRA' : 'VENDA'}</span><strong>ENTRADA CANCELADA</strong><small>{item.cancelReason || 'Janela de validade encerrada.'} · {brazilDateTime(item.cancelledAt || item.createdAt)}</small></div>)}</div>}
      </section>

      <section className="panel chartPanel">
        <div className="panelHead">
          <div><small className="eyebrow">COTAÇÃO PÚBLICA · BINANCE</small><h2>{selectedSymbol} <span className="muted">{currentPrice == null ? '· carregando' : '· $' + money(currentPrice)}</span></h2></div>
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
        <p className="disclaimer">Dados públicos da Binance Spot. A cotação pode divergir da Hezilex. Este gráfico não é uma integração com a plataforma de operações.</p>
      </section>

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
        <div className="opportunityPanel">
          <div className="opportunityHeading">
            <div><small className="eyebrow">SINAIS CONFIRMADOS PELOS CRITÉRIOS</small><b>TOP 10 OPORTUNIDADES</b></div>
            <span className="pill">{topOpportunities.length}/10</span>
          </div>
          <div className="opportunityCounts"><span className="green">▲ {buyResults} compras</span><span className="red">▼ {sellResults} vendas</span></div>
          {topOpportunities.length === 0 ? <p className="empty">Nenhuma oportunidade com confirmação suficiente neste ciclo. O STARK prefere aguardar a forçar um sinal.</p> :
            topOpportunities.map((item, index) => <button className="opportunityRow" key={item.symbol} onClick={() => setAsset(item.baseAsset)}>
              <b className="opportunityRank">{index + 1}</b>
              <span><strong>{item.baseAsset}</strong><small>{item.symbol} · {item.analysis.score}% critérios</small></span>
              <span className={item.analysis.direction === 'up' ? 'green' : 'red'}>{item.analysis.direction === 'up' ? 'COMPRA' : 'VENDA'}<small>{item.lastPrice ? ' <p className="empty">Aguardando a primeira varredura. O STARK percorre os pares em lotes para respeitar os limites públicos da Binance.</p> :
            visibleResults.map(item => <button className="scanRow" key={item.symbol} onClick={() => setAsset(item.baseAsset)}>
              <span className="coinName"><b>{item.baseAsset}</b><small>{item.symbol}</small></span>
              <span className="coinPrice">{item.lastPrice ? '$' + money(item.lastPrice) : '—'}<small>{item.changePct >= 0 ? '+' : ''}{Number(item.changePct || 0).toFixed(2)}% 24h</small></span>
              <span className={'scanSignal ' + (item.analysis.direction === 'up' ? 'green' : item.analysis.direction === 'down' ? 'red' : '')}>{item.analysis.signal || 'AGUARDAR'}<small>{item.analysis.score || 0}% critérios</small></span>
              <ChevronRight size={14}/>
            </button>)}
        </div>
        <p className="methodNote">O radar descobre pares Spot em USDT com negociação ativa, exclui stablecoins e tokens alavancados e percorre a lista em lotes. A atualização de cada moeda pode levar mais de um minuto conforme o tamanho da lista. Não inclui todas as moedas existentes no mundo nem pares exclusivos da Hezilex.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>ANÁLISE DO GRÁFICO SELECIONADO</small></div><span className={'pill ' + analysis.direction}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'AGUARDAR'}</span></div>
        <div className={'analysis signalBox ' + analysis.direction}><div className="signal">{analysis.signal}</div><p>{analysis.reason}</p><div className="score"><span>Critérios alinhados (não é probabilidade)</span><b>{analysis.score}%</b></div><div className="scoreBar"><i style={{width: analysis.score + '%'}} /></div></div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.histogram == null ? '—' : analysis.histogram > 0 ? 'POSITIVO' : 'NEGATIVO'}</b></span>
          <span><CandlestickChart /> Candle fechado <b>{analysis.pattern}</b></span>
        </div>
        <div className="confirmationList"><b>CONFIRMAÇÕES</b>{analysis.checks.map(item => <div key={item.label}><span>{item.label}</span><strong className={item.up ? 'green' : item.down ? 'red' : ''}>{item.up ? 'ALTA' : item.down ? 'BAIXA' : 'PENDENTE'}</strong></div>)}</div>
        <div className="alertControls"><div><Bell size={18}/><span><b>Alertas de sinal do scanner</b><small>{alertMessage}</small></span></div><button className={alertsEnabled ? 'alertOn' : 'alertOff'} onClick={toggleAlerts}>{alertsEnabled ? <Bell size={15}/> : <BellOff size={15}/>} {alertsEnabled ? 'Desativar' : 'Ativar alertas'}</button></div>
        <p className="methodNote">Os sinais usam candles encerrados e exigem confirmação conjunta de tendência, MACD, RSI, candle e filtro lateral. São regras experimentais, não validadas como estratégia lucrativa. Alertas não executam operações.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">TESTE HISTÓRICO</small><h2>Resultados dos sinais · 1 candle</h2></div><span className="pill">{historyDone} avaliados</span></div>
        <div className="historyStats"><div><small>ACERTOS</small><b className="green">{historyWins}</b></div><div><small>ERROS</small><b className="red">{historyLosses}</b></div><div><small>ATIVAS</small><b>{pendingSignals}</b></div><div><small>TAXA DIRECIONAL</small><b>{signalAccuracy}%</b></div></div>
        <p className="historyCaption">Compras: {buyResults} · Vendas: {sellResults} · Sinais aguardando avaliação: {pendingSignals}</p>
        {signalHistory.length === 0 ? <p className="empty">Nenhum sinal confirmado ainda. O histórico será preenchido automaticamente quando os critérios forem atendidos.</p> :
          signalHistory.slice(0, 30).map(item => <div className="trade signalTrade" key={item.id}><span><b>{item.symbol}</b><small>{item.signal} · {shortTime(item.candleTime)}</small></span><span className={item.status === 'ACERTO' ? 'green' : item.status === 'ERRO' || item.status === 'CANCELADA' ? 'red' : 'green'}>{item.status === 'CONFIRMADA' || item.status === 'PENDENTE' ? 'ENTRADA CONFIRMADA' : item.status === 'CANCELADA' ? 'ENTRADA CANCELADA' : item.status}</span></div>)}
        <button className="clear historyClear" onClick={() => { if (window.confirm('Apagar todo o histórico local de sinais?')) setSignalHistory([]); }}>Apagar histórico</button>
        <p className="methodNote">A avaliação compara o fechamento do candle seguinte com o preço do sinal. É apenas um teste direcional de 1 candle; não reproduz payout, spread, atraso, regras ou execução da Hezilex e não representa resultado financeiro real.</p>
      </section>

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
 + money(item.lastPrice) : '—'}</small></span>
              <ChevronRight size={14}/>
            </button>)}
          <p className="methodNote">Ranking técnico dos sinais encontrados na última varredura. Não é previsão, probabilidade de lucro nem recomendação de entrada.</p>
        </div>
        <div className="scanList">
          {visibleResults.length === 0 ? <p className="empty">Aguardando a primeira varredura. O STARK percorre os pares em lotes para respeitar os limites públicos da Binance.</p> :
            visibleResults.map(item => <button className="scanRow" key={item.symbol} onClick={() => setAsset(item.baseAsset)}>
              <span className="coinName"><b>{item.baseAsset}</b><small>{item.symbol}</small></span>
              <span className="coinPrice">{item.lastPrice ? '$' + money(item.lastPrice) : '—'}<small>{item.changePct >= 0 ? '+' : ''}{Number(item.changePct || 0).toFixed(2)}% 24h</small></span>
              <span className={'scanSignal ' + (item.analysis.direction === 'up' ? 'green' : item.analysis.direction === 'down' ? 'red' : '')}>{item.analysis.signal || 'AGUARDAR'}<small>{item.analysis.score || 0}% critérios</small></span>
              <ChevronRight size={14}/>
            </button>)}
        </div>
        <p className="methodNote">O radar descobre pares Spot em USDT com negociação ativa, exclui stablecoins e tokens alavancados e percorre a lista em lotes. A atualização de cada moeda pode levar mais de um minuto conforme o tamanho da lista. Não inclui todas as moedas existentes no mundo nem pares exclusivos da Hezilex.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>ANÁLISE DO GRÁFICO SELECIONADO</small></div><span className={'pill ' + analysis.direction}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'AGUARDAR'}</span></div>
        <div className={'analysis signalBox ' + analysis.direction}><div className="signal">{analysis.signal}</div><p>{analysis.reason}</p><div className="score"><span>Critérios alinhados (não é probabilidade)</span><b>{analysis.score}%</b></div><div className="scoreBar"><i style={{width: analysis.score + '%'}} /></div></div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.histogram == null ? '—' : analysis.histogram > 0 ? 'POSITIVO' : 'NEGATIVO'}</b></span>
          <span><CandlestickChart /> Candle fechado <b>{analysis.pattern}</b></span>
        </div>
        <div className="confirmationList"><b>CONFIRMAÇÕES</b>{analysis.checks.map(item => <div key={item.label}><span>{item.label}</span><strong className={item.up ? 'green' : item.down ? 'red' : ''}>{item.up ? 'ALTA' : item.down ? 'BAIXA' : 'PENDENTE'}</strong></div>)}</div>
        <div className="alertControls"><div><Bell size={18}/><span><b>Alertas de sinal do scanner</b><small>{alertMessage}</small></span></div><button className={alertsEnabled ? 'alertOn' : 'alertOff'} onClick={toggleAlerts}>{alertsEnabled ? <Bell size={15}/> : <BellOff size={15}/>} {alertsEnabled ? 'Desativar' : 'Ativar alertas'}</button></div>
        <p className="methodNote">Os sinais usam candles encerrados e exigem confirmação conjunta de tendência, MACD, RSI, candle e filtro lateral. São regras experimentais, não validadas como estratégia lucrativa. Alertas não executam operações.</p>
      </section>

      <section className="panel">
        <div className="panelHead"><div><small className="eyebrow">TESTE HISTÓRICO</small><h2>Resultados dos sinais · 1 candle</h2></div><span className="pill">{historyDone} avaliados</span></div>
        <div className="historyStats"><div><small>ACERTOS</small><b className="green">{historyWins}</b></div><div><small>ERROS</small><b className="red">{historyLosses}</b></div><div><small>PENDENTES</small><b>{signalHistory.filter(x => x.status === 'PENDENTE').length}</b></div><div><small>TAXA</small><b>{historyDone ? Math.round(historyWins / historyDone * 100) : 0}%</b></div></div>
        {signalHistory.length === 0 ? <p className="empty">Nenhum sinal confirmado ainda. O histórico será preenchido automaticamente quando os critérios forem atendidos.</p> :
          signalHistory.slice(0, 30).map(item => <div className="trade signalTrade" key={item.id}><span><b>{item.symbol}</b><small>{item.signal} · {shortTime(item.candleTime)}</small></span><span className={item.status === 'ACERTO' ? 'green' : item.status === 'ERRO' ? 'red' : ''}>{item.status}</span></div>)}
        <button className="clear historyClear" onClick={() => { if (window.confirm('Apagar todo o histórico local de sinais?')) setSignalHistory([]); }}>Apagar histórico</button>
        <p className="methodNote">A avaliação compara o fechamento do candle seguinte com o preço do sinal. É apenas um teste direcional de 1 candle; não reproduz payout, spread, atraso, regras ou execução da Hezilex e não representa resultado financeiro real.</p>
      </section>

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
