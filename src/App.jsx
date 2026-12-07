import React, { useEffect, useMemo, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  Activity, BrainCircuit, ShieldCheck, Wallet, History,
  ScanLine, TrendingUp, TrendingDown, Radio, RefreshCw, AlertTriangle
} from 'lucide-react';

const SYMBOLS = { LTC: 'LTCUSDT', BTC: 'BTCUSDT', ETH: 'ETHUSDT' };
const INTERVALS = ['1m', '5m', '15m'];

const money = value => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const shortTime = value => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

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
    if (change > 0) gains += change; else losses -= change;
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
  const closes = candles.map(c => c.close);
  if (closes.length < 35) return { signal: 'AGUARDANDO DADOS', direction: 'wait', score: 0, rsi: null, fast: null, slow: null, macd: null, macdSignal: null, reason: 'Aguardando candles suficientes para calcular os indicadores.' };
  const fast = ema(closes, 9);
  const slow = ema(closes, 21);
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const macdLine = closes.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
  const validMacd = macdLine.filter(v => v != null);
  const macdSignalSeries = ema(validMacd, 9);
  const macd = validMacd[validMacd.length - 1];
  const macdSignal = macdSignalSeries[macdSignalSeries.length - 1];
  const lastFast = fast[fast.length - 1];
  const lastSlow = slow[slow.length - 1];
  const rsi = calculateRSI(closes);
  const bullish = lastFast > lastSlow && macd > macdSignal && rsi >= 50 && rsi < 68;
  const bearish = lastFast < lastSlow && macd < macdSignal && rsi <= 50 && rsi > 32;
  const score = bullish
    ? Math.round([lastFast > lastSlow, macd > macdSignal, rsi >= 50 && rsi < 68].filter(Boolean).length / 3 * 100)
    : bearish
      ? Math.round([lastFast < lastSlow, macd < macdSignal, rsi <= 50 && rsi > 32].filter(Boolean).length / 3 * 100)
      : Math.round([lastFast !== lastSlow, macd !== macdSignal, rsi > 30 && rsi < 70].filter(Boolean).length / 3 * 100);

  if (bullish) return { signal: 'COMPRA POTENCIAL', direction: 'up', score, rsi, fast: lastFast, slow: lastSlow, macd, macdSignal, reason: 'Média rápida acima da lenta, MACD positivo em relação à linha de sinal e RSI em faixa de força compradora.' };
  if (bearish) return { signal: 'VENDA POTENCIAL', direction: 'down', score, rsi, fast: lastFast, slow: lastSlow, macd, macdSignal, reason: 'Média rápida abaixo da lenta, MACD abaixo da linha de sinal e RSI em faixa de força vendedora.' };
  return { signal: 'AGUARDAR', direction: 'wait', score, rsi, fast: lastFast, slow: lastSlow, macd, macdSignal, reason: 'Os indicadores não apresentam alinhamento suficiente. Evite forçar uma entrada.' };
}

export default function App() {
  const [capital, setCapital] = useState(50);
  const [stake, setStake] = useState(1);
  const [trades, setTrades] = useState([]);
  const [asset, setAsset] = useState('LTC');
  const [interval, setInterval] = useState('1m');
  const [candles, setCandles] = useState([]);
  const [connection, setConnection] = useState('connecting');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [feedError, setFeedError] = useState('');

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    const symbol = SYMBOLS[asset].toLowerCase();

    async function loadHistory() {
      try {
        setConnection('connecting');
        setFeedError('');
        const response = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${SYMBOLS[asset]}&interval=${interval}&limit=100`);
        if (!response.ok) throw new Error(`Fonte respondeu HTTP ${response.status}`);
        const rows = await response.json();
        if (!active) return;
        setCandles(rows.map(row => ({
          time: row[0], label: shortTime(row[0]), open: Number(row[1]),
          high: Number(row[2]), low: Number(row[3]), close: Number(row[4]),
          volume: Number(row[5])
        })));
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
        socket = new WebSocket(`wss://data-stream.binance.vision/ws/${symbol}@kline_${interval}`);
        socket.onopen = () => { if (active) { setConnection('live'); setFeedError(''); } };
        socket.onmessage = event => {
          if (!active) return;
          try {
            const payload = JSON.parse(event.data);
            const k = payload.k;
            if (!k) return;
            const candle = {
              time: k.t, label: shortTime(k.t), open: Number(k.o),
              high: Number(k.h), low: Number(k.l), close: Number(k.c),
              volume: Number(k.v)
            };
            setCandles(previous => {
              const next = [...previous];
              const index = next.findIndex(item => item.time === candle.time);
              if (index >= 0) next[index] = candle;
              else next.push(candle);
              return next.slice(-100);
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
    return () => {
      active = false;
      clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [asset, interval]);

  const pnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
  const wins = trades.filter(trade => trade.pnl > 0).length;
  const analysis = useMemo(() => analyze(candles), [candles]);
  const chartData = candles.map(c => ({ t: c.label, price: c.close }));
  const riskPercent = capital > 0 ? (stake / capital) * 100 : 0;
  const live = connection === 'live';
  const currentPrice = candles.length ? candles[candles.length - 1].close : null;

  function addTrade(result) {
    const pnlValue = result === 'win' ? stake * 0.8 : -stake;
    setTrades(previous => [{
      id: `${Date.now()}-${Math.random()}`, result, pnl: pnlValue,
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    }, ...previous]);
  }

  return (
    <main>
      <header>
        <div className="brand">
          <div className="logo">S</div>
          <div><b>STARK <span>TRADE AI</span></b><small>CENTRAL DE ANÁLISE</small></div>
        </div>
        <div className={`status ${live ? 'connected' : 'disconnected'}`}><i /> {live ? 'DADOS AO VIVO' : connection === 'connecting' || connection === 'reconnecting' ? 'CONECTANDO' : 'SEM CONEXÃO'}</div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">INTELIGÊNCIA DE MERCADO</p>
          <h1>Seu capital.<br /><em>Sua estratégia.</em></h1>
          <p className="sub">Análise técnica automática com dados públicos de mercado.</p>
        </div>
        <div className="heroIcon"><BrainCircuit size={48} /><small>STARK AI</small></div>
      </section>

      <section className="stats">
        <article><Wallet /><small>CAPITAL INICIAL</small><strong>R$ {money(capital)}</strong></article>
        <article><Activity /><small>RESULTADO SIMULADO</small><strong className={pnl >= 0 ? 'green' : 'red'}>{pnl >= 0 ? '+' : ''}R$ {money(pnl)}</strong></article>
        <article><History /><small>OPERAÇÕES SIMULADAS</small><strong>{trades.length}</strong></article>
        <article><ShieldCheck /><small>TAXA DE ACERTO</small><strong>{trades.length ? Math.round(wins / trades.length * 100) : 0}%</strong></article>
      </section>

      <section className="panel chartPanel">
        <div className="panelHead">
          <div><small className="eyebrow">COTAÇÃO PÚBLICA · BINANCE</small><h2>{asset}/USDT <span className="muted">{currentPrice == null ? '· carregando' : `· $${money(currentPrice)}`}</span></h2></div>
          <div className="marketSelectors">
            <select aria-label="Ativo" value={asset} onChange={event => setAsset(event.target.value)}>
              <option value="LTC">LTC</option><option value="BTC">BTC</option><option value="ETH">ETH</option>
            </select>
            <select aria-label="Período" value={interval} onChange={event => setInterval(event.target.value)}>
              {INTERVALS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
        </div>
        <div className="feedLine"><span className={live ? 'feedDot on' : 'feedDot'} />{live ? 'Fluxo conectado' : connection === 'error' ? 'Falha ao conectar' : 'Estabelecendo conexão'}{lastUpdate && <span>Atualizado {shortTime(lastUpdate)}</span>}</div>
        <div className="chart">
          {chartData.length > 1 ? <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#36d399" stopOpacity=".25" /><stop offset="100%" stopColor="#36d399" stopOpacity="0" /></linearGradient></defs>
              <CartesianGrid stroke="#1b2638" vertical={false} />
              <XAxis dataKey="t" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={35} />
              <YAxis domain={['auto', 'auto']} orientation="right" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} width={55} />
              <Tooltip contentStyle={{ background: '#101a2a', border: '1px solid #26354a', borderRadius: 10 }} />
              <Area type="monotone" dataKey="price" stroke="#36d399" strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer> : <div className="chartLoading"><RefreshCw size={18}/> Buscando candles públicos...</div>}
        </div>
        {feedError && <p className="feedError"><AlertTriangle size={14}/>{feedError}</p>}
        <p className="disclaimer">Dados públicos da Binance Spot. Podem divergir da cotação e do gráfico da Hezilex. Não são sinais garantidos nem recomendação de operação.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>ANÁLISE TÉCNICA AUTOMÁTICA</small></div><span className={`pill ${analysis.direction}`}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'NEUTRO'}</span></div>
        <div className={`analysis signalBox ${analysis.direction}`}>
          <div className="signal">{analysis.signal}</div>
          <p>{analysis.reason}</p>
          <div className="score"><span>Alinhamento dos indicadores</span><b>{analysis.score}%</b></div>
          <div className="scoreBar"><i style={{ width: `${analysis.score}%` }} /></div>
        </div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.macd == null ? '—' : analysis.macd > analysis.macdSignal ? 'POSITIVO' : 'NEGATIVO'}</b></span>
        </div>
        <p className="methodNote">O percentual indica apenas quantos critérios desta regra simples estão alinhados. Não é probabilidade de acerto e não foi validado como estratégia lucrativa.</p>
      </section>

      <section className="panel controls">
        <div className="panelHead"><div><small className="eyebrow">GESTÃO DE RISCO</small><h2>Simulador de operações</h2></div><span className="pill">SEM DINHEIRO REAL</span></div>
        <label>Capital inicial (R$)<input type="number" min="0" step="1" value={capital} onChange={event => setCapital(Math.max(0, Number(event.target.value)))} /></label>
        <label>Valor por operação simulada (R$)<input type="number" min=".01" step=".5" value={stake} onChange={event => setStake(Math.max(.01, Number(event.target.value)))} /><small className="risk">R$ {money(stake)} equivale a {riskPercent.toFixed(1).replace('.', ',')}% do capital inicial.</small></label>
        {riskPercent >= 5 && <p className="riskWarning">Atenção: esse valor representa uma parcela elevada do capital. Este painel é apenas um simulador.</p>}
        <div className="actions"><button className="win" onClick={() => addTrade('win')}>Registrar ganho simulado</button><button className="loss" onClick={() => addTrade('loss')}>Registrar perda simulada</button></div>
      </section>

      <section className="panel">
        <div className="panelHead"><h2>Histórico de simulação</h2><button className="clear" onClick={() => setTrades([])}>Limpar</button></div>
        {trades.length === 0 ? <p className="empty">Nenhuma operação simulada registrada.</p> : trades.map(trade => <div className="trade" key={trade.id}><span className={trade.pnl > 0 ? 'green' : 'red'}>{trade.result === 'win' ? 'Ganho' : 'Perda'} · {trade.time}</span><b className={trade.pnl > 0 ? 'green' : 'red'}>{trade.pnl > 0 ? '+' : ''}R$ {money(trade.pnl)}</b></div>)}
      </section>
      <footer>STARK TRADE AI · MÓDULO DE ANÁLISE · SEM EXECUÇÃO DE ORDENS</footer>
    </main>
  );
}