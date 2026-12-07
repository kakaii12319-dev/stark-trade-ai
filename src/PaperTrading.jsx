import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Play, Pause, ShieldCheck, TrendingUp, TrendingDown, Clock3 } from 'lucide-react';

const KEY = 'stark-paper-engine-v1';
const START_CAPITAL = 50;
const POSITION_SIZE = 10;
const STOP_PCT = 1.2;
const TARGET_PCT = 2;
const money = value => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};

export default function PaperTrading({ scanResults }) {
  const initial = useRef(read());
  const [enabled, setEnabled] = useState(initial.current.enabled ?? true);
  const [openTrades, setOpenTrades] = useState(initial.current.openTrades || []);
  const [history, setHistory] = useState(initial.current.history || []);
  const [lastSignals, setLastSignals] = useState(initial.current.lastSignals || []);
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ enabled, openTrades, history: history.slice(0, 200), lastSignals: lastSignals.slice(-500) }));
  }, [enabled, openTrades, history, lastSignals]);

  useEffect(() => {
    if (!enabled) return;
    const items = Object.values(scanResults || {});
    if (!items.length) return;
    let nextOpen = [...openTrades];
    let nextHistory = [...history];
    const seen = new Set(lastSignals);
    let changed = false;
    for (const item of items) {
      if (!item || item.error || !item.symbol || !Number.isFinite(Number(item.lastPrice)) || Number(item.lastPrice) <= 0) continue;
      const price = Number(item.lastPrice);
      const stillOpen = nextOpen.filter(t => t.symbol === item.symbol);
      nextOpen = nextOpen.map(t => {
        if (t.symbol !== item.symbol) return t;
        const move = t.direction === 'up' ? (price - t.entryPrice) / t.entryPrice : (t.entryPrice - price) / t.entryPrice;
        const pnl = t.notional * move;
        const hitStop = move <= -(STOP_PCT / 100);
        const hitTarget = move >= TARGET_PCT / 100;
        if (!hitStop && !hitTarget) return { ...t, lastPrice: price, unrealized: pnl };
        changed = true;
        const exitPrice = price;
        nextHistory.unshift({ ...t, exitPrice, pnl, result: hitTarget ? 'TAKE PROFIT' : 'STOP LOSS', closedAt: Date.now() });
        return null;
      }).filter(Boolean);
      if (item.analysis?.direction === 'wait' || !item.analysis?.candleTime) continue;
      const signalKey = item.symbol + '-' + item.analysis.candleTime + '-' + item.analysis.direction;
      if (seen.has(signalKey)) continue;
      seen.add(signalKey);
      const hasPosition = nextOpen.some(t => t.symbol === item.symbol);
      if (!hasPosition && nextOpen.length < 3 && nextOpen.reduce((sum, t) => sum + t.notional, 0) + POSITION_SIZE <= START_CAPITAL) {
        const direction = item.analysis.direction;
        nextOpen.unshift({
          id: signalKey, symbol: item.symbol, direction,
          entryPrice: Number(item.analysis.entryPrice || price),
          lastPrice: price, notional: POSITION_SIZE, unrealized: 0,
          openedAt: Date.now(), stopPct: STOP_PCT, targetPct: TARGET_PCT
        });
        changed = true;
      }
    }
    if (changed) {
      setOpenTrades(nextOpen);
      setHistory(nextHistory.slice(0, 200));
      setUpdatedAt(Date.now());
    }
    setLastSignals([...seen].slice(-500));
  }, [scanResults, enabled]);

  const realized = useMemo(() => history.reduce((sum, trade) => sum + Number(trade.pnl || 0), 0), [history]);
  const floating = useMemo(() => openTrades.reduce((sum, trade) => sum + Number(trade.unrealized || 0), 0), [openTrades]);
  const equity = START_CAPITAL + realized + floating;
  const wins = history.filter(t => t.pnl > 0).length;

  return <section className="panel paperPanel">
    <div className="panelHead">
      <div><small className="eyebrow">EXECUÇÃO VIRTUAL · DADOS OKX</small><h2><Bot size={18}/> STARK PAPER TRADING</h2></div>
      <span className={'pill ' + (enabled ? 'up' : 'wait')}>{enabled ? 'AUTOMÁTICO' : 'PAUSADO'}</span>
    </div>
    <p className="paperIntro">O motor simula posições LONG e SHORT a partir de sinais confirmados pelo scanner. Nenhuma ordem é enviada à corretora.</p>
    <div className="paperStats">
      <div><small>CAPITAL INICIAL</small><b>R$ {money(START_CAPITAL)}</b></div>
      <div><small>PATRIMÔNIO SIMULADO</small><b className={equity >= START_CAPITAL ? 'green' : 'red'}>R$ {money(equity)}</b></div>
      <div><small>RESULTADO REALIZADO</small><b className={realized >= 0 ? 'green' : 'red'}>{realized >= 0 ? '+' : ''}R$ {money(realized)}</b></div>
      <div><small>OPERAÇÕES ENCERRADAS</small><b>{history.length} · {wins} ganhos</b></div>
    </div>
    <div className="paperRules"><span>Posição: R$ {money(POSITION_SIZE)}</span><span>Stop: {STOP_PCT}%</span><span>Alvo: {TARGET_PCT}%</span><span>Máx. 3 simultâneas</span></div>
    <button className={enabled ? 'paperPause' : 'paperStart'} onClick={() => setEnabled(value => !value)}>
      {enabled ? <><Pause size={15}/> Pausar operações automáticas</> : <><Play size={15}/> Iniciar operações automáticas</>}
    </button>
    <div className="paperSubhead"><b><ShieldCheck size={15}/> POSIÇÕES ABERTAS ({openTrades.length}/3)</b><span>{updatedAt ? 'Atualizado ' + new Date(updatedAt).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit',second:'2-digit'}) : 'Aguardando scanner'}</span></div>
    {openTrades.length === 0 ? <p className="empty">Nenhuma posição aberta. O STARK aguardará um sinal confirmado do scanner.</p> : openTrades.map(t => <div className="paperTrade" key={t.id}>
      <div><b>{t.symbol}</b><small>{t.direction === 'up' ? 'LONG · COMPRA' : 'SHORT · VENDA'} · R$ {money(t.notional)}</small></div>
      <div><b className={(t.unrealized || 0) >= 0 ? 'green' : 'red'}>{(t.unrealized || 0) >= 0 ? '+' : ''}R$ {money(t.unrealized)}</b><small>Entrada {money(t.entryPrice)}</small></div>
    </div>)}
    <div className="paperSubhead"><b><Clock3 size={15}/> HISTÓRICO AUTOMÁTICO</b><span>{history.length} registros</span></div>
    {history.length === 0 ? <p className="empty">As operações encerradas por stop ou alvo aparecerão aqui.</p> : history.slice(0, 12).map(t => <div className="paperTrade" key={t.id}>
      <div><b>{t.symbol}</b><small>{t.direction === 'up' ? 'LONG' : 'SHORT'} · {t.result} · {new Date(t.closedAt).toLocaleString('pt-BR')}</small></div>
      <b className={t.pnl >= 0 ? 'green' : 'red'}>{t.pnl >= 0 ? '+' : ''}R$ {money(t.pnl)}</b>
    </div>)}
    <p className="methodNote">Simulação simplificada: posições virtuais de R$ 10, stop de 1,2% e alvo de 2%. O scanner atualiza os preços em lotes; portanto, o fechamento é aproximado e pode não capturar o preço exato em que stop/alvo foi tocado. Não inclui taxas, spread ou slippage. Histórico salvo neste navegador e dispositivo.</p>
  </section>;
}
