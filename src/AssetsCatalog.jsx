import React, { useMemo, useState } from 'react';
import { Search, Layers3 } from 'lucide-react';

const ASSETS = [
  { name: 'Bitcoin', symbol: 'BTC', category: 'Criptomoedas' },
  { name: 'Litecoin', symbol: 'LTC', category: 'Criptomoedas' },
  { name: 'Cardano', symbol: 'ADA', category: 'Criptomoedas' },
  { name: 'BNB', symbol: 'BNB', category: 'Criptomoedas' },
  { name: 'XRP', symbol: 'XRP', category: 'Criptomoedas' },
  { name: 'Ethereum', symbol: 'ETH', category: 'Criptomoedas' },
  { name: 'Solana', symbol: 'SOL', category: 'Criptomoedas' },
  { name: 'Avalanche', symbol: 'AVAX', category: 'Criptomoedas' },
  { name: 'Dogecoin', symbol: 'DOGE', category: 'Criptomoedas' },
  { name: 'Chainlink', symbol: 'LINK', category: 'Criptomoedas' },
  { name: 'Stellar', symbol: 'XLM', category: 'Criptomoedas' },
  { name: 'Bitcoin / USD', symbol: 'BTC/USD', category: 'Criptomoedas' },

  { name: 'EUR/USD', symbol: 'EUR/USD', category: 'Forex' },
  { name: 'EUR/GBP', symbol: 'EUR/GBP', category: 'Forex' },
  { name: 'AUD/JPY', symbol: 'AUD/JPY', category: 'Forex' },
  { name: 'GBP/USD', symbol: 'GBP/USD', category: 'Forex' },
  { name: 'AUD/CAD', symbol: 'AUD/CAD', category: 'Forex' },
  { name: 'USD/CAD', symbol: 'USD/CAD', category: 'Forex' },
  { name: 'NZD/USD', symbol: 'NZD/USD', category: 'Forex' },
  { name: 'USD/JPY', symbol: 'USD/JPY', category: 'Forex' },
  { name: 'CAD/JPY', symbol: 'CAD/JPY', category: 'Forex' },
  { name: 'CHF/JPY', symbol: 'CHF/JPY', category: 'Forex' },
  { name: 'EUR/JPY', symbol: 'EUR/JPY', category: 'Forex' },
  { name: 'AUD/CHF', symbol: 'AUD/CHF', category: 'Forex' },
  { name: 'EUR/NZD', symbol: 'EUR/NZD', category: 'Forex' },
  { name: 'EUR/AUD', symbol: 'EUR/AUD', category: 'Forex' },
  { name: 'GBP/CHF', symbol: 'GBP/CHF', category: 'Forex' },
  { name: 'GBP/AUD', symbol: 'GBP/AUD', category: 'Forex' },
  { name: 'USD/AUD', symbol: 'USD/AUD', category: 'Forex' },
  { name: 'GBP/JPY', symbol: 'GBP/JPY', category: 'Forex' },
  { name: 'USD/CHF', symbol: 'USD/CHF', category: 'Forex' },
  { name: 'AUD/NZD', symbol: 'AUD/NZD', category: 'Forex' },
  { name: 'NZD/CHF', symbol: 'NZD/CHF', category: 'Forex' },
  { name: 'GBP/CAD', symbol: 'GBP/CAD', category: 'Forex' },
  { name: 'GBP/NZD', symbol: 'GBP/NZD', category: 'Forex' },
  { name: 'NZD/CAD', symbol: 'NZD/CAD', category: 'Forex' },
  { name: 'EUR/CHF', symbol: 'EUR/CHF', category: 'Forex' },
  { name: 'EUR/CAD', symbol: 'EUR/CAD', category: 'Forex' },
  { name: 'NZD/JPY', symbol: 'NZD/JPY', category: 'Forex' },

  { name: 'Apple', symbol: 'AAPL', category: 'Ações' },
  { name: 'Netflix', symbol: 'NFLX', category: 'Ações' },
  { name: 'Meta', symbol: 'META', category: 'Ações' },
  { name: 'Tesla', symbol: 'TSLA', category: 'Ações' },
  { name: 'Microsoft', symbol: 'MSFT', category: 'Ações' },
  { name: 'McDonalds', symbol: 'MCD', category: 'Ações' },
  { name: 'Amazon', symbol: 'AMZN', category: 'Ações' },
  { name: 'PayPal', symbol: 'PYPL', category: 'Ações' },
  { name: 'Starbucks', symbol: 'SBUX', category: 'Ações' },
  { name: 'NVIDIA', symbol: 'NVDA', category: 'Ações' },
  { name: 'Disney', symbol: 'DIS', category: 'Ações' },
  { name: 'JPMorgan', symbol: 'JPM', category: 'Ações' },
  { name: 'Bank of America', symbol: 'BAC', category: 'Ações' },
  { name: 'Citigroup', symbol: 'C', category: 'Ações' },
  { name: 'Wells Fargo', symbol: 'WFC', category: 'Ações' },
  { name: 'Goldman Sachs', symbol: 'GS', category: 'Ações' },
  { name: 'Morgan Stanley', symbol: 'MS', category: 'Ações' },
  { name: 'Intel', symbol: 'INTC', category: 'Ações' },
  { name: 'Visa', symbol: 'V', category: 'Ações' },
  { name: 'IBM', symbol: 'IBM', category: 'Ações' },
  { name: 'Ford', symbol: 'F', category: 'Ações' },
  { name: 'Coca-Cola', symbol: 'KO', category: 'Ações' },
  { name: 'Nike', symbol: 'NKE', category: 'Ações' },
  { name: 'Mastercard', symbol: 'MA', category: 'Ações' },
  { name: 'Spotify', symbol: 'SPOT', category: 'Ações' },

  { name: 'Ouro', symbol: 'XAU', category: 'Commodities' },
  { name: 'Prata', symbol: 'XAG', category: 'Commodities' },
  { name: 'Cobre', symbol: 'HG', category: 'Commodities' },
  { name: 'Petróleo', symbol: 'OIL', category: 'Commodities' }
];

const CATEGORIES = ['Todos', 'Criptomoedas', 'Forex', 'Ações', 'Commodities'];

export default function AssetsCatalog({ onSelect }) {
  const [category, setCategory] = useState('Todos');
  const [search, setSearch] = useState('');
  const visible = useMemo(() => ASSETS.filter(asset =>
    (category === 'Todos' || asset.category === category) &&
    (!search || (asset.name + ' ' + asset.symbol).toLowerCase().includes(search.toLowerCase()))
  ), [category, search]);
  const counts = useMemo(() => CATEGORIES.slice(1).map(name => ({
    name, count: ASSETS.filter(asset => asset.category === name).length
  })), []);

  return <section className="panel assetsCatalog">
    <div className="panelHead">
      <div><small className="eyebrow">UNIVERSO HEZILEX · IMPORTADO DOS PRINTS</small><h2><Layers3 size={17}/> Catálogo multimercado</h2></div>
      <span className="pill wait">{ASSETS.length} ATIVOS</span>
    </div>
    <p className="catalogNote">Lista inicial dos ativos visíveis nas imagens. Toque em ANALISAR para consultar candles externos de Forex, cripto ou ações dos EUA (requer fonte configurada no servidor). Isso não é preço da Hezilex; commodities seguem sem fonte integrada.</p>
    <div className="catalogCounts">
      {counts.map(item => <div key={item.name}><b>{item.count}</b><small>{item.name}</small></div>)}
    </div>
    <div className="scannerTools">
      <div className="searchBox"><Search size={15}/><input aria-label="Buscar ativo do catálogo" placeholder="Buscar ativo (ex.: EUR/USD, Tesla)" value={search} onChange={event => setSearch(event.target.value)} /></div>
    </div>
    <div className="filterButtons catalogFilters">
      {CATEGORIES.map(item => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}
    </div>
    <div className="assetCatalogList">
      {visible.map(item => <div className="assetCatalogRow" key={item.category + item.symbol}>
        <span><b>{item.name}</b><small>{item.symbol} · {item.category}</small></span>
        <button className="catalogSelect" disabled={item.category === 'Commodities'} onClick={() => onSelect?.(item)}>{item.category === 'Commodities' ? 'FONTE PENDENTE' : 'ANALISAR'}</button>
      </div>)}
      {visible.length === 0 && <p className="empty">Nenhum ativo encontrado nesse filtro.</p>}
    </div>
    <p className="methodNote">Importante: o scanner e o gráfico atuais continuam usando candles Spot/USDT da OKX. Para Forex, ações, commodities e ativos OTC, o STARK precisa de uma fonte de cotações compatível com o instrumento e o horário da Hezilex. Até essa integração ser validada, esses ativos ficam no catálogo, sem gerar sinais falsos.</p>
  </section>;
}
