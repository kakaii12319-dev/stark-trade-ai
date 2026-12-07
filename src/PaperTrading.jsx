import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Play, Pause, ShieldCheck, Clock3 } from 'lucide-react';

const KEY = 'stark-paper-engine-v1';
const START_CAPITAL = 50;
const POSITION_SIZE = 10;
const STOP_PCT = 1.2;
const TARGET_PCT = 2;
const MAX_OPEN_TRADES = 2;
const MAX_EXPOSURE = 20;
const MAX_DAILY_LOSS = 1;
const COOLDOWN_MS = 15 * 60 * 1000;
const MAX_SIGNAL_AGE_MS = 2 * 60 * 1000;
const money = value => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};
const localDayStart = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

export default function PaperTrading({ scanResults }) {
  const initial = useRef(read());
  const [enabled, setEnabled] = useState(initial.current.enabled ?? true);
  const [openTrades, setOpenTrades] = useState(initial.current.openTrades || []);
  const [history, setHistory] = useState(initial.current.history || []);
  const [lastSignals, setLastSignals] = useState(initial.current.lastSignals || []);
  const [updatedAt, setUpdatedAt] = useState(null);

  const dailyRealized = useMemo(() => {
    const start = localDayStart();
    return history
      .filter(trade => Number(trade.closedAt || 0) >= start)
      .reduce((sum, trade) => sum + Number(trade.pnl || 0), 0);
  }, [history]);
  const dailyLimitReached = dailyRealized <= -MAX_DAILY_LOSS;
  const overPositionLimit = openTrades.length > MAX_OPEN_TRADES;
  const exposure = useMemo(() => openTrades.reduce((sum, trade) => sum + Number(trade.notional || 0), 0), [openTrades]);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({
      enabled, openTrades, history: history.slice(0, 200), lastSignals: lastSignals.slice(-500)
    }));
  }, [enabled, openTrades, history, lastSignals]);

  useEffect(() => {
    if (enabled && overPositionLimit) setEnabled(false);
  }, [enabled, overPositionLimit]);

  useEffect(() => {
    if (!enabled) return;
    const items = Object.values(scanResults || {});
    if (!items.length) return;
    let nextOpen = [...openTrades];
    let nextHistory = [...history];
    const seen = new Set(lastSignals);
    let changed = false;
    const now = Date.now();
    const todayStart = localDayStart();

    // Atualiza posições e encerra somente quando o preço observado toca stop ou alvo.
    for (const item of items) {
      if (!item || item.error || !item.symbol || !item.scannedAt || now - Number(item.scannedAt) > MAX_SIGNAL_AGE_MS) continue;
      if (!Number.isFinite(Number(item.lastPrice)) || Number(item.lastPrice) <= 0) continue;
      const price = Number(item.lastPrice);
      nextOpen = nextOpen.map(trade => {
        if (trade.symbol !== item.symbol) return trade;
        const move = trade.direction === 'up'
          ? (price - trade.entryPrice) / trade.entryPrice
          : (trade.entryPrice - price) / trade.entryPrice;
        const pnl = trade.notional * move;
        const hitStop = move <= -(STOP_PCT / 100);
        const hitTarget = move >= TARGET_PCT / 100;
        if (!hitStop && !hitTarget) return { ...trade, lastPrice: price, unrealized: pnl };
        changed = true;
        nextHistory.unshift({
          ...trade, exitPrice: price, pnl,
          result: hitTarget ? 'TAKE PROFIT' : 'STOP LOSS',
          closedAt: now
        });
        return null;
      }).filter(Boolean);
    }

    const realizedToday = nextHistory
      .filter(trade => Number(trade.closedAt || 0) >= todayStart)
      .reduce((sum, trade) => sum + Number(trade.pnl || 0), 0);
    const lossLimitReached = realizedToday <= -MAX_DAILY_LOSS;

    // Novas entradas exigem sinal completo, dados recentes, limite de exposição e cooldown.
    if (!lossLimitReached) {
      for (const item of items) {
        if (!item || item.error || !item.symbol || !item.analysis) continue;
        if (!Number.isFinite(Number(item.lastPrice)) || Number(item.lastPrice) <= 0) continue;
        if (!item.scannedAt || now - Number(item.scannedAt) > MAX_SIGNAL_AGE_MS) continue;

        const analysis = item.analysis;
        if (!['up', 'down'].includes(analysis.direction) || analysis.score !== 100 || !analysis.candleTime) continue;

        const signalKey = item.symbol + '-' + analysis.candleTime + '-' + analysis.direction;
        if (seen.has(signalKey)) continue;
        seen.add(signalKey);

        if (nextOpen.some(trade => trade.symbol === item.symbol)) continue;
        const recentClose = nextHistory.find(trade =>
          trade.symbol === item.symbol && Number(trade.closedAt || 0) > now - COOLDOWN_MS
        );
        if (recentClose) continue;
        if (nextOpen.length >= MAX_OPEN_TRADES) continue;
        const currentExposure = nextOpen.reduce((sum, trade) => sum + Number(trade.notional || 0), 0);
        if (currentExposure + POSITION_SIZE > MAX_EXPOSURE) continue;
        if (currentExposure + POSITION_SIZE > START_CAPITAL) continue;

        const entryPrice = Number(analysis.entryPrice || item.lastPrice);
        if (!Number.isFinite(entryPrice) || entryPrice <= 0) continue;
        nextOpen.unshift({
          id: signalKey, symbol: item.symbol, direction: analysis.direction,
          entryPrice, lastPrice: Number(item.lastPrice),
          notional: POSITION_SIZE, unrealized: 0,
          openedAt: now, stopPct: STOP_PCT, targetPct: TARGET_PCT,
          signalScore: analysis.score
        });
        changed = true;
      }
    }

    if (changed) {
      setOpenTrades(nextOpen);
      setHistory(nextHistory.slice(0, 200));
      setUpdatedAt(now);
    }
    setLastSignals([...seen].slice(-500));
  }, [scanResults, enabled]);

  const realized = useMemo(() => history.reduce((sum, trade) => sum + Number(trade.pnl || 0), 0), [history]);
  const floating = useMemo(() => openTrades.reduce((sum, trade) => sum + Number(trade.unrealized || 0), 0), [openTrades]);
  const equity = START_CAPITAL + realized + floating;
  const wins = history.filter(trade => Number(trade.pnl || 0) > 0).length;
  const riskBlocked = enabled && dailyLimitReached;
  const losses = history.filter(trade => Number(trade.pnl || 0) < 0).length;
  const winRate = history.length ? (wins / history.length) * 100 : 0;
  const grossProfit = history.reduce((sum, trade) => sum + Math.max(0, Number(trade.pnl || 0)), 0);
  const grossLoss = history.reduce((sum, trade) => sum + Math.min(0, Number(trade.pnl || 0)), 0);
  const dailyLossUsed = Math.min(100, Math.max(0, (-dailyRealized / MAX_DAILY_LOSS) * 100));
  const coinRanking = useMemo(() => {
    const totals = new Map();
    for (const trade of history) {
      const current = totals.get(trade.symbol) || { symbol: trade.symbol, pnl: 0, trades: 0, wins: 0 };
      current.pnl += Number(trade.pnl || 0);
      current.trades += 1;
      if (Number(trade.pnl || 0) > 0) current.wins += 1;
      totals.set(trade.symbol, current);
    }
    return [...totals.values()].sort((a, b) => b.pnl - a.pnl).slice(0, 5);
  }, [history]);

  const closeTradeManually = (trade) => {
    const exitPrice = Number(trade.lastPrice || trade.entryPrice);
    const move = trade.direction === 'up'
      ? (exitPrice - Number(trade.entryPrice)) / Number(trade.entryPrice)
      : (Number(trade.entryPrice) - exitPrice) / Number(trade.entryPrice);
    const pnl = Number(trade.notional || 0) * move;
    const closedAt = Date.now();
    setOpenTrades(current => current.filter(item => item.id !== trade.id));
    setHistory(current => [{
      ...trade, exitPrice, pnl, result: 'ENCERRAMENTO MANUAL', closedAt
    }, ...current].slice(0, 200));
    setUpdatedAt(closedAt);
  };

  return <section className="panel paperPanel">
    <div className="panelHead">
      <div><small className="eyebrow">EXECUÇÃO VIRTUAL · DADOS OKX</small><h2><Bot size={18}/> STARK PAPER TRADING</h2></div>
      <span className={'pill ' + (riskBlocked ? 'wait' : enabled ? 'up' : 'wait')}>
        {riskBlocked ? 'LIMITE DIÁRIO' : enabled ? 'AUTOMÁTICO' : 'PAUSADO'}
      </span>
    </div>
    <p className="paperIntro">O motor simula posições LONG e SHORT a partir de sinais confirmados pelo scanner. Nenhuma ordem é enviada à corretora.</p>
    <div className="paperStats">
      <div><small>CAPITAL INICIAL</small><b>R$ {money(START_CAPITAL)}</b></div>
      <div><small>PATRIMÔNIO SIMULADO</small><b className={equity >= START_CAPITAL ? 'green' : 'red'}>R$ {money(equity)}</b></div>
      <div><small>RESULTADO REALIZADO</small><b className={realized >= 0 ? 'green' : 'red'}>{realized >= 0 ? '+' : ''}R$ {money(realized)}</b></div>
      <div><small>OPERAÇÕES ENCERRADAS</small><b>{history.length} · {wins} ganhos</b></div>
    </div>
    <div className="paperPerformance">
      <div><small>TAXA DE ACERTO</small><b>{winRate.toFixed(0)}%</b></div>
      <div><small>GANHOS BRUTOS</small><b className="green">R$ {money(grossProfit)}</b></div>
      <div><small>PERDAS BRUTAS</small><b className="red">R$ {money(Math.abs(grossLoss))}</b></div>
      <div><small>RESULTADO FLUTUANTE</small><b className={floating >= 0 ? 'green' : 'red'}>{floating >= 0 ? '+' : ''}R$ {money(floating)}</b></div>
    </div>
    <div className="paperRisk">
      <div><b>CONTROLE DE RISCO DIÁRIO</b><span>R$ {money(Math.max(0, -dailyRealized))} / R$ {money(MAX_DAILY_LOSS)}</span></div>
      <div className="paperRiskTrack"><i style={{ width: dailyLossUsed + '%' }}/></div>
      <small>{dailyLimitReached ? 'Limite diário atingido · novas entradas bloqueadas' : 'Perda realizada hoje · posições continuam sendo monitoradas'}</small>
      <div className="paperRiskMeta"><span>Exposição atual: R$ {money(exposure)}</span><span>Disponível: R$ {money(Math.max(0, START_CAPITAL - exposure))}</span></div>
    </div>
    <div className="paperRules">
      <span>Posição: R$ {money(POSITION_SIZE)}</span>
      <span>Stop: {STOP_PCT}%</span>
      <span>Alvo: {TARGET_PCT}%</span>
      <span>Máx. {MAX_OPEN_TRADES} simultâneas</span>
      <span>Limite diário: -R$ {money(MAX_DAILY_LOSS)}</span>
    </div>
    {overPositionLimit && <p className="riskWarning">Limite de posições excedido por operações antigas salvas neste navegador. O automático foi pausado para impedir novas entradas. Revise e encerre manualmente as posições excedentes antes de reiniciar.</p>}
    {riskBlocked && <p className="riskWarning">Limite de perda diária atingido. Novas entradas estão bloqueadas até o próximo dia; posições abertas continuam sendo monitoradas.</p>}
    <button
      className={enabled ? 'paperPause' : 'paperStart'}
      disabled={!enabled && (overPositionLimit || dailyLimitReached)}
      onClick={() => {
        if (!enabled && (overPositionLimit || dailyLimitReached)) return;
        setEnabled(value => !value);
      }}
    >
      {enabled ? <><Pause size={15}/> Pausar operações automáticas</> : <><Play size={15}/> Iniciar operações automáticas</>}
    </button>
    <div className="paperSubhead"><b><ShieldCheck size={15}/> POSIÇÕES ABERTAS ({openTrades.length}/{MAX_OPEN_TRADES})</b><span>{updatedAt ? 'Atualizado ' + new Date(updatedAt).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit',second:'2-digit'}) : 'Aguardando scanner'}</span></div>
    {openTrades.length === 0 ? <p className="empty">Nenhuma posição aberta. O STARK aguardará sinal completo, dados recentes e espaço nos limites de risco.</p> : openTrades.map(trade => <div className="paperTrade" key={trade.id}>
      <div><b>{trade.symbol}</b><small>{trade.direction === 'up' ? 'LONG · COMPRA' : 'SHORT · VENDA'} · R$ {money(trade.notional)}</small></div>
      <div>
        <b className={(trade.unrealized || 0) >= 0 ? 'green' : 'red'}>{(trade.unrealized || 0) >= 0 ? '+' : ''}R$ {money(trade.unrealized)}</b>
        <small>Entrada {money(trade.entryPrice)}</small>
        <button className="paperClose" onClick={() => closeTradeManually(trade)}>Encerrar</button>
      </div>
    </div>)}
    <div className="paperSubhead"><b>DESEMPENHO POR MOEDA</b><span>{coinRanking.length} moedas</span></div>
    {coinRanking.length === 0 ? <p className="empty">O ranking aparecerá após os primeiros encerramentos.</p> : coinRanking.map(item => <div className="paperRank" key={item.symbol}>
      <b>{item.symbol}</b><span>{item.trades} ops · {item.wins} ganhos</span>
      <strong className={item.pnl >= 0 ? 'green' : 'red'}>{item.pnl >= 0 ? '+' : ''}R$ {money(item.pnl)}</strong>
    </div>)}
    <div className="paperSubhead"><b><Clock3 size={15}/> HISTÓRICO AUTOMÁTICO</b><span>{history.length} registros · {losses} perdas</span></div>
    {history.length === 0 ? <p className="empty">As operações encerradas por stop ou alvo aparecerão aqui.</p> : history.slice(0, 12).map(trade => <div className="paperTrade" key={trade.id}>
      <div><b>{trade.symbol}</b><small>{trade.direction === 'up' ? 'LONG' : 'SHORT'} · {trade.result} · Saída {money(trade.exitPrice || trade.lastPrice || trade.entryPrice)} · {new Date(trade.closedAt).toLocaleString('pt-BR')}</small></div>
      <b className={trade.pnl >= 0 ? 'green' : 'red'}>{trade.pnl >= 0 ? '+' : ''}R$ {money(trade.pnl)}</b>
    </div>)}
    <p className="methodNote">Filtros de entrada: 100% dos critérios técnicos, sinal recente, no máximo 2 posições e cooldown de 15 minutos por moeda após fechamento. Limite de perda realizado por dia: R$ 1,00. Stop de 1,2% e alvo de 2%. O preço é observado em lotes, então o fechamento é aproximado e não inclui taxas, spread ou slippage. Simulação educativa, sem garantia de resultado.</p>
  </section>;
}
