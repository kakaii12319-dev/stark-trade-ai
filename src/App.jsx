import React, { useMemo, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  Activity, BrainCircuit, ShieldCheck, Wallet, History,
  ScanLine, TrendingUp, TrendingDown
} from 'lucide-react';

const seed = [34.62,34.59,34.64,34.57,34.54,34.58,34.51,34.49,34.53,34.46,34.43,34.47,34.40,34.38,34.42,34.35,34.32,34.36,34.30,34.28]
  .map((price, i) => ({ t: `-${20-i}m`, price }));

const money = value => Number(value).toFixed(2).replace('.', ',');

export default function App() {
  const [capital, setCapital] = useState(50);
  const [stake, setStake] = useState(1);
  const [trades, setTrades] = useState([]);
  const [asset, setAsset] = useState('LTC');
  const [notice, setNotice] = useState('Aguardando dados de mercado conectados');

  const pnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
  const wins = trades.filter(trade => trade.pnl > 0).length;
  const data = useMemo(() => seed.map(point => ({ ...point })), []);
  const riskPercent = capital > 0 ? (stake / capital) * 100 : 0;

  function addTrade(result) {
    const pnlValue = result === 'win' ? stake * 0.8 : -stake;
    setTrades(previous => [{
      id: `${Date.now()}-${Math.random()}`,
      result,
      pnl: pnlValue,
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    }, ...previous]);
    setNotice('Resultado registrado no simulador');
  }

  return (
    <main>
      <header>
        <div className="brand">
          <div className="logo">S</div>
          <div><b>STARK <span>TRADE AI</span></b><small>CENTRAL DE ANÁLISE</small></div>
        </div>
        <div className="status"><i /> MODO SIMULAÇÃO</div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">INTELIGÊNCIA DE MERCADO</p>
          <h1>Seu capital.<br /><em>Sua estratégia.</em></h1>
          <p className="sub">Análise técnica e gerenciamento em um só lugar.</p>
        </div>
        <div className="heroIcon"><BrainCircuit size={48} /><small>STARK AI</small></div>
      </section>

      <section className="stats">
        <article><Wallet /><small>CAPITAL INICIAL</small><strong>R$ {money(capital)}</strong></article>
        <article><Activity /><small>RESULTADO SIMULADO</small><strong className={pnl >= 0 ? 'green' : 'red'}>{pnl >= 0 ? '+' : ''}R$ {money(pnl)}</strong></article>
        <article><History /><small>OPERAÇÕES</small><strong>{trades.length}</strong></article>
        <article><ShieldCheck /><small>TAXA DE ACERTO</small><strong>{trades.length ? Math.round(wins / trades.length * 100) : 0}%</strong></article>
      </section>

      <section className="panel chartPanel">
        <div className="panelHead">
          <div><small className="eyebrow">MERCADO DE REFERÊNCIA</small><h2>{asset}/USD <span className="muted">· demonstração</span></h2></div>
          <select value={asset} onChange={event => setAsset(event.target.value)}>
            <option>LTC</option><option>BTC</option><option>ETH</option>
          </select>
        </div>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#36d399" stopOpacity=".25" />
                <stop offset="100%" stopColor="#36d399" stopOpacity="0" />
              </linearGradient></defs>
              <CartesianGrid stroke="#1b2638" vertical={false} />
              <XAxis dataKey="t" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={['dataMin - .05', 'dataMax + .05']} orientation="right" tick={{ fill: '#74839b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#101a2a', border: '1px solid #26354a', borderRadius: 10 }} />
              <Area type="monotone" dataKey="price" stroke="#36d399" strokeWidth={2} fill="url(#fill)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="disclaimer">Gráfico ilustrativo. Não representa cotação ao vivo da Hezilex nem deve orientar entradas reais.</p>
      </section>

      <section className="panel ai">
        <div className="aiTitle"><BrainCircuit /><div><h2>STARK AI ANALYST</h2><small>LEITURA DE MERCADO</small></div><span className="pill">DEMO</span></div>
        <div className="analysis">
          <div className="signal">AGUARDANDO DADOS REAIS</div>
          <p>{notice}. A análise automática só será ativada quando houver uma fonte de cotações autorizada e compatível.</p>
        </div>
        <div className="checks">
          <span><ScanLine /> Tendência <b>—</b></span>
          <span><Activity /> RSI / MACD <b>—</b></span>
          <span><ShieldCheck /> Confirmação <b>—</b></span>
        </div>
      </section>

      <section className="panel controls">
        <div className="panelHead"><div><small className="eyebrow">GESTÃO DE RISCO</small><h2>Simulador de operações</h2></div><span className="pill">SEM DINHEIRO REAL</span></div>
        <label>Capital inicial (R$)
          <input type="number" min="0" step="1" value={capital} onChange={event => setCapital(Math.max(0, Number(event.target.value)))} />
        </label>
        <label>Valor por operação (R$)
          <input type="number" min=".01" step=".5" value={stake} onChange={event => setStake(Math.max(.01, Number(event.target.value)))} />
          <small className="risk">R$ {money(stake)} equivale a {riskPercent.toFixed(1).replace('.', ',')}% do capital inicial.</small>
        </label>
        {riskPercent >= 5 && <p className="riskWarning">Atenção: esse valor representa uma parcela elevada do capital. Este painel é apenas um simulador.</p>}
        <div className="actions">
          <button className="win" onClick={() => addTrade('win')}>Registrar ganho simulado</button>
          <button className="loss" onClick={() => addTrade('loss')}>Registrar perda simulada</button>
        </div>
      </section>

      <section className="panel">
        <div className="panelHead"><h2>Histórico</h2><button className="clear" onClick={() => setTrades([])}>Limpar</button></div>
        {trades.length === 0 ? <p className="empty">Nenhuma operação registrada.</p> : trades.map(trade => (
          <div className="trade" key={trade.id}>
            <span className={trade.pnl > 0 ? 'green' : 'red'}>{trade.result === 'win' ? 'Ganho' : 'Perda'} · {trade.time}</span>
            <b className={trade.pnl > 0 ? 'green' : 'red'}>{trade.pnl > 0 ? '+' : ''}R$ {money(trade.pnl)}</b>
          </div>
        ))}
      </section>
      <footer>STARK TRADE AI · VERSÃO INICIAL · SIMULAÇÃO</footer>
    </main>
  );
}