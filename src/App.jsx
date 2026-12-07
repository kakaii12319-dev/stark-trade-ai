import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  Activity, BrainCircuit, ShieldCheck, Wallet, History, ScanLine,
  TrendingUp, TrendingDown, Radio, RefreshCw, AlertTriangle, Bell,
  BellOff, CheckCircle2, Clock3, CandlestickChart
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
    result[i] = values[i] * alpha + current * (1 - alpha);
    current = result[i];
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
    signal: 'AGUARDANDO DADOS', direction: 'wait', score: 0, rsi: null,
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
  const body = Math.abs(last.close - last.open);
  const range = Math.max(last.high - last.low, Number.EPSILON);
  const bodyRatio = body / range;
  const bullishCandle = last.close > last.open && bodyRatio >= 0.45;
  const bearishCandle = last.close < last.open && bodyRatio >= 0.45;
  const bullishEngulfing = last.close > last.open && previous.close < previous.open &&
    last.open <= previous.close && last.close >= previous.open;
  const bearishEngulfing = last.close < last.open && previous.close > previous.open &&
    last.open >= previous.close && last.close <= previous.open;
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
  const score = bullish ? 100 : bearish ? 100 : Math.round(
    Math.max(checks.filter(c => c.up).length, checks.filter(c => c.down).length) / checks.length * 100
  );
  const pattern = bullishEngulfing ? 'Engolfo comprador' :
    bearishEngulfing ? 'Engolfo vendedor' :
    bullishBreakout ? 'Rompimento da máxima anterior' :
    bearishBreakout ? 'Rompimento da mínima anterior' : 'Sem confirmação';
  let reason = 'Sem confirmação completa. Aguarde o fechamento de novos candles; não force uma entrada.';
  if (!notSideways) reason = 'Mercado possivelmente lateral: as médias estão próximas. O STARK prefere aguardar.';
  else if (bullish) reason = 'Tendência de alta, MACD ganhando força, RSI em faixa moderada e candle comprador confirmado no fechamento.';
  else if (bearish) reason = 'Tendência de baixa, MACD ganhando força vendedora, RSI em faixa moderada e candle vendedor confirmado no fechamento.';
  else if ((trendUp || trendDown) && !(bullPattern || bearPattern)) reason = 'Há direção nas médias, mas ainda falta confirmação do candle. Aguarde o próximo fechamento.';
  else if ((rsi > 68 || rsi < 32)) reason = 'RSI em região esticada. Evite perseguir o movimento; espere uma nova configuração.';
  return {
    signal: bullish ? 'COMPRA POTENCIAL' : bearish ? 'VENDA POTENCIAL' : 'AGUARDAR',
    direction: bullish ? 'up' : bearish ? 'down' : 'wait',
    score, rsi, fast, slow, macd, histogram, pattern, reason, checks,
    candleTime: last.time
  };
}

export default function App() {
  const [capital, setCapital] = useState(50);
  const [stake, setStake] = useState(1);
  const [trades, setTrades] = useState([]);
  const [asset, setAsset] = useState('LTC');
  const [interval, setInterval] = useState('1m');
  const [candles, setCandles] = useState([]);
  const [closedCandles, setClosedCandles] = useState([]);
  const [connection, setConnection] = useState('connecting');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [feedError, setFeedError] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertMessage, setAlertMessage] = useState('Alertas desativados');
  const lastAlertRef = useRef(null);

  useEffect(() => {
    let active = true;
    let socket;
    let reconnectTimer;
    const symbol = SYMBOLS[asset].toLowerCase();

    async function loadHistory() {
      try {
        setConnection('connecting');
        setFeedError('');
        const response = await fetch(\`https://data-api.binance.vision/api/v3/klines?symbol=\${SYMBOLS[asset]}&interval=\${interval}&limit=120\`);
        if (!response.ok) throw new Error(\`Fonte respondeu HTTP \${response.status}\`);
        const rows = await response.json();
        if (!active) return;
        const parsed = rows.map(row => ({
          time: row[0], label: shortTime(row[0]), open: Number(row[1]),
          high: Number(row[2]), low: Number(row[3]), close: Number(row[4]),
          volume: Number(row[5]), closed: Number(row[6]) < Date.now()
        }));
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
        socket = new WebSocket(\`wss://data-stream.binance.vision/ws/\${symbol}@kline_\${interval}\`);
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
              volume: Number(k.v), closed: Boolean(k.x)
            };
            setCandles(previous => {
              const next = [...previous];
              const index = next.findIndex(item => item.time === candle.time);
              if (index >= 0) next[index] = candle;
              else next.push(candle);
              return next.slice(-120);
            });
            if (candle.closed) {
              setClosedCandles(previous => {
                const next = [...previous];
                const index = next.findIndex(item => item.time === candle.time);
                if (index >= 0) next[index] = candle;
                else next.push(candle);
                return next.slice(-120);
              });
            }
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
  const analysis = useMemo(() => analyze(closedCandles), [closedCandles]);
  const chartData = candles.map(c => ({ t: c.label, price: c.close }));
  const riskPercent = capital > 0 ? (stake / capital) * 100 : 0;
  const live = connection === 'live';
  const currentPrice = candles.length ? candles[candles.length - 1].close : null;

  useEffect(() => {
    if (!alertsEnabled || analysis.direction === 'wait' || !analysis.candleTime) return;
    const key = \`\${asset}-\${interval}-\${analysis.candleTime}-\${analysis.direction}\`;
    if (lastAlertRef.current === key) return;
    lastAlertRef.current = key;
    const message = \`\${asset}/USDT · \${analysis.signal} · candle fechado\`;
    setAlertMessage(message);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('STARK TRADE AI', { body: message });
    }
  }, [alertsEnabled, analysis, asset, interval]);

  async function toggleAlerts() {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      setAlertMessage('Alertas desativados');
      return;
    }
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    setAlertsEnabled(true);
    const permission = 'Notification' in window ? Notification.permission : 'unsupported';
    setAlertMessage(permission === 'granted' ? 'Notificações permitidas' : 'Alertas ativos dentro do painel');
  }

  function addTrade(result) {
    const pnlValue = result === 'win' ? stake * 0.8 : -stake;
    setTrades(previous => [{
      id: \`\${Date.now()}-\${Math.random()}\`, result, pnl: pnlValue,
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
        <div className={\`status \${live ? 'connected' : 'disconnected'}\`}><i /> {live ? 'DADOS AO VIVO' : connection === 'connecting' || connection === 'reconnecting' ? 'CONECTANDO' : 'SEM CONEXÃO'}</div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">INTELIGÊNCIA DE MERCADO</p>
          <h1>Seu capital.<br /><em>Sua estratégia.</em></h1>
          <p className="sub">Análise técnica com confirmação por candle fechado.</p>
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
          <div><small className="eyebrow">COTAÇÃO PÚBLICA · BINANCE</small><h2>{asset}/USDT <span className="muted">{currentPrice == null ? '· carregando' : \`· $\${money(currentPrice)}\`}</span></h2></div>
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
        <p className="disclaimer">Dados públicos da Binance Spot. Podem divergir da cotação e do gráfico da Hezilex. O candle em formação aparece no gráfico, mas não entra na confirmação do sinal.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>CONFIRMAÇÃO TÉCNICA AUTOMÁTICA</small></div><span className={\`pill \${analysis.direction}\`}>{analysis.direction === 'up' ? 'ALTA' : analysis.direction === 'down' ? 'BAIXA' : 'AGUARDAR'}</span></div>
        <div className={\`analysis signalBox \${analysis.direction}\`}>
          <div className="signal">{analysis.signal}</div>
          <p>{analysis.reason}</p>
          <div className="score"><span>Critérios alinhados (não é probabilidade)</span><b>{analysis.score}%</b></div>
          <div className="scoreBar"><i style={{ width: \`\${analysis.score}%\` }} /></div>
        </div>
        <div className="checks">
          <span><ScanLine /> EMA 9 / EMA 21 <b>{analysis.fast && analysis.slow ? (analysis.fast > analysis.slow ? 'ALTA' : 'BAIXA') : '—'}</b></span>
          <span><Activity /> RSI (14) <b>{analysis.rsi == null ? '—' : analysis.rsi.toFixed(1)}</b></span>
          <span><TrendingUp /> MACD (12, 26, 9) <b>{analysis.histogram == null ? '—' : analysis.histogram > 0 ? 'POSITIVO' : 'NEGATIVO'}</b></span>
          <span><CandlestickChart /> Candle fechado <b>{analysis.pattern}</b></span>
        </div>
        <div className="confirmationList">
          <b>CONFIRMAÇÕES</b>
          {analysis.checks.map(item => <div key={item.label}><span>{item.label}</span><strong className={item.up ? 'green' : item.down ? 'red' : ''}>{item.up ? 'ALTA' : item.down ? 'BAIXA' : 'PENDENTE'}</strong></div>)}
        </div>
        <div className="alertControls">
          <div><Bell size={18}/><span><b>Alertas de sinal</b><small>{alertMessage}</small></span></div>
          <button className={alertsEnabled ? 'alertOn' : 'alertOff'} onClick={toggleAlerts}>{alertsEnabled ? <Bell size={15}/> : <BellOff size={15}/>} {alertsEnabled ? 'Desativar' : 'Ativar alertas'}</button>
        </div>
        <p className="methodNote">O STARK só analisa candles encerrados. O sinal exige tendência, MACD, RSI, candle de confirmação e filtro contra lateralização. É uma regra experimental, não validada como estratégia lucrativa. Alertas não executam operações.</p>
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
