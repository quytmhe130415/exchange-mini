import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { 
  TrendingUp, 
  User, 
  Wallet, 
  History, 
  Activity, 
  ArrowRightLeft, 
  AlertTriangle,
  CheckCircle,
  Clock,
  RefreshCw
} from 'lucide-react';

interface PriceInfo {
  symbol: string;
  price: number;
  currency: string;
  updatedAt: string;
}

interface Holding {
  symbol: string;
  quantity: number;
  currentPrice: number;
  totalValue: number;
}

interface Portfolio {
  userId: string;
  cash: number;
  holdings: Holding[];
  totalValue: number;
}

interface Order {
  orderId: string;
  userId: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  totalValue: number;
  status: string;
  rejectReason: string;
  createdAt: string;
}

interface AuditLog {
  id: string;
  eventId: string;
  eventType: string;
  payload: any;
  createdAt: string;
}

const USERS = [
  { userId: 'user-001', name: 'Alice (Rich)', cash: 100000.0 },
  { userId: 'user-002', name: 'Bob (Medium)', cash: 50000.0 },
  { userId: 'user-003', name: 'Charlie (Low)', cash: 10000.0 },
];

export default function App() {
  const [currentUser, setCurrentUser] = useState(USERS[0]);
  const [prices, setPrices] = useState<PriceInfo[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  
  // Form state
  const [selectedSymbol, setSelectedSymbol] = useState('BTC');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [quantity, setQuantity] = useState<number>(0.1);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Price change blink trackers
  const [priceDirections, setPriceDirections] = useState<Map<string, 'up' | 'down' | null>>(new Map());

  const socketRef = useRef<Socket | null>(null);

  // 1. Kết nối HTTP & WebSockets
  useEffect(() => {
    // REST fetch ban đầu
    fetchPrices();
    fetchPortfolio(currentUser.userId);
    fetchAuditLogs(currentUser.userId);
    fetchOrders(currentUser.userId);

    // Kết nối WebSocket tới API Gateway (:3000)
    const socket = io('http://localhost:3000');
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('Connected to Gateway WebSockets');
      // Subscribe real-time prices
      socket.emit('subscribe-prices');
      // Subscribe user order updates
      socket.emit('subscribe-user', { userId: currentUser.userId });
    });

    // Nhận cập nhật giá real-time
    socket.on('prices-update', (newPrices: PriceInfo[]) => {
      setPrices((prev) => {
        const directions = new Map<string, 'up' | 'down' | null>();
        newPrices.forEach((p) => {
          const prevPrice = prev.find((x) => x.symbol === p.symbol)?.price;
          if (prevPrice) {
            if (p.price > prevPrice) directions.set(p.symbol, 'up');
            else if (p.price < prevPrice) directions.set(p.symbol, 'down');
          }
        });
        setPriceDirections(directions);
        return newPrices;
      });
    });

    // Nhận cập nhật order status real-time (SAGA updates)
    socket.on('order-update', (orderUpdate: any) => {
      console.log('Received real-time order update:', orderUpdate);
      
      // Update list orders
      setOrders((prev) => {
        const index = prev.findIndex((o) => o.orderId === orderUpdate.orderId);
        if (index > -1) {
          const updated = [...prev];
          updated[index] = { ...updated[index], ...orderUpdate };
          return updated;
        } else {
          return [orderUpdate, ...prev];
        }
      });

      // Reload portfolio & audit log vì tiền/coin đã thay đổi
      fetchPortfolio(currentUser.userId);
      fetchAuditLogs(currentUser.userId);

      // Show temporary popup message
      if (orderUpdate.eventType === 'ORDER_EXECUTED') {
        showMsg(`Order ${orderUpdate.orderId.substring(0,8)} FILLED: ${orderUpdate.side} ${orderUpdate.quantity} ${orderUpdate.symbol} @ $${orderUpdate.price}`, 'success');
      } else if (orderUpdate.eventType === 'ORDER_REJECTED') {
        showMsg(`Order ${orderUpdate.orderId.substring(0,8)} REJECTED: ${orderUpdate.rejectReason}`, 'error');
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [currentUser]);

  const showMsg = (text: string, type: 'success' | 'error') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 5000);
  };

  const fetchPrices = async () => {
    try {
      const resp = await fetch('http://localhost:3000/api/v1/market/prices');
      const data = await resp.json();
      setPrices(data);
    } catch (err) {
      console.error('Failed to fetch prices', err);
    }
  };

  const fetchPortfolio = async (userId: string) => {
    try {
      const resp = await fetch(`http://localhost:3000/api/v1/portfolio/${userId}`);
      if (resp.ok) {
        const data = await resp.json();
        setPortfolio(data);
      }
    } catch (err) {
      console.error('Failed to fetch portfolio', err);
    }
  };

  const fetchAuditLogs = async (userId: string) => {
    try {
      const resp = await fetch(`http://localhost:3003/api/v1/events?userId=${userId}`);
      if (resp.ok) {
        const data = await resp.json();
        setAuditLogs(data);
      }
    } catch (err) {
      console.error('Failed to fetch audit logs', err);
    }
  };

  const fetchOrders = async (userId: string) => {
    try {
      const resp = await fetch(`http://localhost:3000/api/v1/orders/user/${userId}`);
      if (resp.ok) {
        const data = await resp.json();
        setOrders(data);
      }
    } catch (err) {
      console.error('Failed to fetch orders history', err);
    }
  };

  // 2. Xử lý đặt lệnh
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quantity <= 0) return;

    setPlacingOrder(true);
    try {
      const resp = await fetch('http://localhost:3000/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.userId,
          symbol: selectedSymbol,
          side,
          quantity,
        }),
      });

      const orderResult = await resp.json();
      
      if (resp.ok) {
        // Thêm order dạng PENDING vào list local
        setOrders((prev) => [orderResult, ...prev]);
        showMsg(`Order placed successfully: status PENDING. Saga is matching...`, 'success');
      } else {
        showMsg(orderResult.message || 'Failed to place order', 'error');
      }
    } catch (err) {
      showMsg('Failed to connect to API Gateway', 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  // Tính ước lượng giá
  const currentSelectedPrice = prices.find(p => p.symbol === selectedSymbol)?.price || 0;
  const estimatedTotal = currentSelectedPrice * quantity;

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '24px' }}>
      {/* HEADER */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ background: 'linear-gradient(135deg, #10b981 0%, #3b82f6 100%)', padding: '10px', borderRadius: '12px', boxShadow: '0 0 15px rgba(16,185,129,0.3)' }}>
            <TrendingUp size={28} color="#ffffff" />
          </div>
          <div>
            <h1 className="title-font" style={{ fontSize: '24px', fontWeight: 800, margin: 0, letterSpacing: '-0.5px', background: 'linear-gradient(to right, #ffffff, #94a3b8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              TCX MINI
            </h1>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Saga & Outbox Spot Trading System</span>
          </div>
        </div>

        {/* SELECT USER (MOCK AUTH) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', background: 'rgba(255,255,255,0.03)', padding: '6px 16px', borderRadius: '30px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <User size={16} color="#64748b" />
            <span style={{ fontSize: '13px', color: '#94a3b8' }}>Trading Client:</span>
          </div>
          <select 
            value={currentUser.userId}
            onChange={(e) => {
              const u = USERS.find(x => x.userId === e.target.value)!;
              setCurrentUser(u);
              setOrders([]); // Clear local old orders
              fetchOrders(u.userId);
            }}
            style={{ backgroundColor: 'transparent', color: '#f8fafc', border: 'none', fontWeight: 600, fontSize: '14px', cursor: 'pointer', outline: 'none' }}
          >
            {USERS.map((u) => (
              <option key={u.userId} value={u.userId} style={{ backgroundColor: '#111827', color: '#f8fafc' }}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* GLOBAL POPUP NOTIFICATION */}
      {message && (
        <div style={{
          position: 'fixed',
          top: '24px',
          right: '24px',
          zIndex: 100,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '16px 24px',
          borderRadius: '12px',
          border: '1px solid',
          borderColor: message.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
          background: message.type === 'success' ? 'rgba(6, 78, 59, 0.95)' : 'rgba(127, 29, 29, 0.95)',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(8px)',
          transition: 'all 0.3s ease'
        }}>
          {message.type === 'success' ? <CheckCircle size={20} color="#10b981" /> : <AlertTriangle size={20} color="#ef4444" />}
          <span style={{ fontSize: '14px', fontWeight: 500 }}>{message.text}</span>
        </div>
      )}

      {/* DASHBOARD GRID */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: '24px' }}>
        
        {/* LEFT COLUMN: PRICES (4 Cols) */}
        <section className="glass-card" style={{ gridColumn: 'span 4', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrendingUp size={18} color="#3b82f6" />
              <h2 className="title-font" style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Market Prices</h2>
            </div>
            <span style={{ fontSize: '11px', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '6px', height: '6px', backgroundColor: '#10b981', borderRadius: '50%' }}></span> Real-time
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {prices.map((p) => {
              const dir = priceDirections.get(p.symbol);
              const blinkClass = dir === 'up' ? 'blink-green' : dir === 'down' ? 'blink-red' : '';
              return (
                <div key={p.symbol} className={blinkClass} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderRadius: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)', transition: 'background-color 0.5s ease' }}>
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '16px', color: '#f8fafc' }}>{p.symbol}</span>
                    <span style={{ fontSize: '11px', color: '#64748b', marginLeft: '6px' }}>/USD</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ 
                      fontWeight: 700, 
                      fontSize: '16px', 
                      color: dir === 'up' ? '#10b981' : dir === 'down' ? '#ef4444' : '#f8fafc',
                      transition: 'color 0.2s ease'
                    }}>
                      ${p.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                    <span style={{ fontSize: '10px', color: '#64748b' }}>Just updated</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* CENTER COLUMN: TRADING FORM & PORTFOLIO (5 Cols) */}
        <div style={{ gridColumn: 'span 5', display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* PORTFOLIO VIEW */}
          <section className="glass-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Wallet size={18} color="#3b82f6" />
              <h2 className="title-font" style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>My Portfolio</h2>
            </div>

            {portfolio ? (
              <div>
                {/* NET WORTH SUMMARY */}
                <div style={{ background: 'linear-gradient(135deg, rgba(59,130,246,0.1) 0%, rgba(16,185,129,0.05) 100%)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(59,130,246,0.2)', marginBottom: '16px' }}>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>Estimated Balance (Net Worth)</span>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#f8fafc', marginTop: '4px' }}>
                    ${portfolio.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ display: 'flex', gap: '16px', marginTop: '12px', fontSize: '13px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
                    <div>
                      <span style={{ color: '#64748b' }}>Cash: </span>
                      <span style={{ fontWeight: 600, color: '#10b981' }}>${portfolio.cash.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div>
                      <span style={{ color: '#64748b' }}>Assets Value: </span>
                      <span style={{ fontWeight: 600, color: '#3b82f6' }}>${(portfolio.totalValue - portfolio.cash).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                {/* HOLDINGS */}
                <h3 style={{ fontSize: '12px', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>Holdings</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
                  {portfolio.holdings.length === 0 ? (
                    <div style={{ fontSize: '13px', color: '#64748b', textAlign: 'center', padding: '16px' }}>No holdings yet. Buy some coins to start!</div>
                  ) : (
                    portfolio.holdings.map((h) => (
                      <div key={h.symbol} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '8px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.02)' }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '14px' }}>{h.symbol}</div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>Qty: {h.quantity}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 600, fontSize: '14px' }}>${h.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>@ ${h.currentPrice.toLocaleString()}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '24px' }}>
                <Clock className="pulse-pending" size={24} color="#64748b" />
              </div>
            )}
          </section>

          {/* PLACE ORDER FORM */}
          <section className="glass-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <ArrowRightLeft size={18} color="#3b82f6" />
              <h2 className="title-font" style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Place Market Order</h2>
            </div>

            <form onSubmit={handlePlaceOrder} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* BUY / SELL TOGGLE */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSide('BUY')}
                  style={{
                    padding: '8px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    cursor: 'pointer',
                    backgroundColor: side === 'BUY' ? '#10b981' : 'transparent',
                    color: side === 'BUY' ? '#ffffff' : '#94a3b8',
                    transition: 'all 0.2s ease',
                  }}
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => setSide('SELL')}
                  style={{
                    padding: '8px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    cursor: 'pointer',
                    backgroundColor: side === 'SELL' ? '#ef4444' : 'transparent',
                    color: side === 'SELL' ? '#ffffff' : '#94a3b8',
                    transition: 'all 0.2s ease',
                  }}
                >
                  SELL
                </button>
              </div>

              {/* SELECT ASSET */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '12px', color: '#64748b' }}>Select Asset</label>
                <select
                  value={selectedSymbol}
                  onChange={(e) => setSelectedSymbol(e.target.value)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(0,0,0,0.2)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: '#f8fafc',
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {prices.map((p) => (
                    <option key={p.symbol} value={p.symbol} style={{ backgroundColor: '#111827' }}>
                      {p.symbol} (Market price: ${p.price.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              {/* QUANTITY INPUT */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '12px', color: '#64748b' }}>Quantity</label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    value={quantity}
                    onChange={(e) => setQuantity(parseFloat(e.target.value) || 0)}
                    style={{
                      flex: 1,
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(0,0,0,0.2)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      color: '#f8fafc',
                      outline: 'none',
                    }}
                  />
                  <span style={{ fontWeight: 600, color: '#94a3b8' }}>{selectedSymbol}</span>
                </div>
              </div>

              {/* ESTIMATED BOX */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.03)', fontSize: '13px' }}>
                <span style={{ color: '#64748b' }}>Estimated Total:</span>
                <span style={{ fontWeight: 700, color: '#f8fafc' }}>
                  ${estimatedTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              {/* SUBMIT BUTTON */}
              <button
                type="submit"
                disabled={placingOrder || quantity <= 0}
                style={{
                  padding: '12px',
                  borderRadius: '8px',
                  border: 'none',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '15px',
                  cursor: 'pointer',
                  backgroundColor: side === 'BUY' ? '#10b981' : '#ef4444',
                  boxShadow: side === 'BUY' ? '0 0 15px rgba(16,185,129,0.2)' : '0 0 15px rgba(239,68,68,0.2)',
                  transition: 'all 0.2s ease',
                  opacity: placingOrder ? 0.7 : 1,
                }}
              >
                {placingOrder ? 'Processing...' : `Place ${side} Order`}
              </button>
            </form>
          </section>

        </div>

        {/* RIGHT COLUMN: ORDERS HISTORY (3 Cols) */}
        <section className="glass-card" style={{ gridColumn: 'span 3', padding: '20px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <History size={18} color="#3b82f6" />
            <h2 className="title-font" style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Order History</h2>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '520px' }}>
            {orders.length === 0 ? (
              <div style={{ fontSize: '13px', color: '#64748b', textAlign: 'center', padding: '24px' }}>No orders in this session yet.</div>
            ) : (
              orders.map((o) => (
                <div key={o.orderId} style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 12px', borderRadius: '8px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>ID: {o.orderId.substring(0, 8)}...</span>
                    
                    {/* STATUS TAG */}
                    {o.status === 'PENDING' && (
                      <span className="pulse-pending" style={{ fontSize: '10px', background: 'rgba(245,158,11,0.1)', color: '#f59e0b', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>PENDING</span>
                    )}
                    {o.status === 'FILLED' && (
                      <span style={{ fontSize: '10px', background: 'rgba(16,185,129,0.1)', color: '#10b981', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>FILLED</span>
                    )}
                    {o.status === 'REJECTED' && (
                      <span style={{ fontSize: '10px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>REJECTED</span>
                    )}
                  </div>
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600 }}>
                    <span style={{ color: o.side === 'BUY' ? '#10b981' : '#ef4444' }}>{o.side} {o.quantity} {o.symbol}</span>
                    <span>${o.totalValue ? o.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 }) : 'Estimating...'}</span>
                  </div>

                  {o.price ? (
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Match Price: ${o.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                  ) : null}

                  {o.rejectReason && (
                    <div style={{ fontSize: '11px', color: '#ef4444', fontStyle: 'italic' }}>Reason: {o.rejectReason}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* BOTTOM SECTION: AUDIT LOGS VIEWER (Full 12 Cols) */}
        <section className="glass-card" style={{ gridColumn: 'span 12', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={18} color="#10b981" />
              <h2 className="title-font" style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Kafka Event Bus (Audit Service Log)</h2>
            </div>
            <button 
              onClick={() => fetchAuditLogs(currentUser.userId)}
              style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', fontSize: '11px', color: '#94a3b8' }}
            >
              <RefreshCw size={12} /> Refresh Logs
            </button>
          </div>

          <div style={{ background: '#070a0f', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.03)', padding: '12px', maxHeight: '240px', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
              <thead>
                <tr style={{ color: '#64748b', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <th style={{ padding: '8px' }}>Time</th>
                  <th style={{ padding: '8px' }}>Event ID</th>
                  <th style={{ padding: '8px' }}>Event Type</th>
                  <th style={{ padding: '8px' }}>Payload</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: '16px', color: '#64748b', textAlign: 'center' }}>No Kafka events recorded yet. Place an order to trigger.</td>
                  </tr>
                ) : (
                  auditLogs.map((log) => {
                    let typeColor = '#f59e0b';
                    if (log.eventType === 'ORDER_EXECUTED') typeColor = '#10b981';
                    if (log.eventType === 'ORDER_REJECTED') typeColor = '#ef4444';

                    return (
                      <tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                        <td style={{ padding: '8px', color: '#64748b', whiteSpace: 'nowrap' }}>{new Date(log.createdAt).toLocaleTimeString()}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace', color: '#94a3b8' }}>{log.eventId}</td>
                        <td style={{ padding: '8px', fontWeight: 700, color: typeColor }}>{log.eventType}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace', color: '#94a3b8', maxWidth: '400px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {JSON.stringify(log.payload)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

      </div>
    </div>
  );
}
