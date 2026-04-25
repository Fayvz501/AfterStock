import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Html5Qrcode } from 'html5-qrcode';
import { api, formatDate, getToken, money, setToken } from './api';
import './styles.css';

const CART_KEY = 'after_stock_cart';

function readCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch (_) {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function useRoute() {
  const [route, setRoute] = useState(window.location.pathname);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (path) => {
    window.history.pushState({}, '', path);
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return [route, navigate];
}

function App() {
  const [route, navigate] = useRoute();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cart, setCart] = useState(readCart());

  useEffect(() => {
    api('/api/products')
      .then((data) => setProducts(data.products || []))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => saveCart(cart), [cart]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const addToCart = (product, sku) => {
    setCart((current) => {
      const index = current.findIndex((item) => item.skuId === sku.id);
      if (index >= 0) {
        return current.map((item, i) => i === index ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [
        ...current,
        {
          skuId: sku.id,
          productId: product.id,
          slug: product.slug,
          productName: product.name,
          image: product.image,
          price: product.price,
          size: sku.size,
          color: sku.color,
          quantity: 1
        }
      ];
    });
  };

  const updateCart = (skuId, quantity) => {
    setCart((current) => current
      .map((item) => item.skuId === skuId ? { ...item, quantity: Math.max(1, quantity) } : item)
      .filter((item) => item.quantity > 0));
  };

  const removeFromCart = (skuId) => {
    setCart((current) => current.filter((item) => item.skuId !== skuId));
  };

  const clearCart = () => setCart([]);

  let page;
  if (route.startsWith('/product/')) {
    const slug = route.split('/product/')[1];
    page = <ProductPage slug={slug} products={products} addToCart={addToCart} navigate={navigate} />;
  } else if (route === '/cart') {
    page = <CartPage cart={cart} updateCart={updateCart} removeFromCart={removeFromCart} clearCart={clearCart} navigate={navigate} />;
  } else if (route.startsWith('/admin')) {
    page = <AdminApp route={route} />;
  } else {
    page = <StoreHome products={products} loading={loading} addToCart={addToCart} navigate={navigate} />;
  }

  return (
    <>
      <Header navigate={navigate} cartCount={cartCount} isAdmin={route.startsWith('/admin')} />
      {page}
      <Footer navigate={navigate} />
    </>
  );
}

function Header({ navigate, cartCount, isAdmin }) {
  return (
    <header className="site-header">
      <button className="brand-mark" onClick={() => navigate('/')} aria-label="After Stock home">
        <span>After Stock</span>
        <small>system. stock. style.</small>
      </button>
      <nav className="header-nav">
        <button onClick={() => navigate('/')}>Каталог</button>
        <button onClick={() => navigate('/admin')}>Склад</button>
        {!isAdmin && <button className="cart-button" onClick={() => navigate('/cart')}>Корзина <span>{cartCount}</span></button>}
      </nav>
    </header>
  );
}

function Footer({ navigate }) {
  return (
    <footer className="footer">
      <div>
        <strong>After Stock</strong>
        <p>Цифровая витрина и учёт товарных остатков в одной системе.</p>
      </div>
      <button onClick={() => navigate('/admin')}>Войти в админку</button>
    </footer>
  );
}

function StoreHome({ products, loading, navigate }) {
  const categories = useMemo(() => Array.from(new Set(products.map((product) => product.category))), [products]);
  const [activeCategory, setActiveCategory] = useState('Все');
  const filtered = activeCategory === 'Все' ? products : products.filter((product) => product.category === activeCategory);

  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">limited drop infrastructure</p>
          <h1>Одежда After Stock с живым складом</h1>
          <p>Каталог связан с учётом остатков. Размеры исчезают из продажи сразу после резерва, а каждая единица товара получает свой QR-код.</p>
          <div className="hero-actions">
            <button className="primary" onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}>Смотреть каталог</button>
            <button className="secondary" onClick={() => navigate('/admin')}>Управление складом</button>
          </div>
        </div>
        <div className="hero-media">
          <img src="/assets/brand/after-stock-logo.jpg" alt="After Stock" />
        </div>
      </section>

      <section className="section-head" id="catalog">
        <div>
          <p className="eyebrow">catalog</p>
          <h2>Товары</h2>
        </div>
        <div className="chips">
          {['Все', ...categories].map((category) => (
            <button key={category} className={activeCategory === category ? 'active' : ''} onClick={() => setActiveCategory(category)}>{category}</button>
          ))}
        </div>
      </section>

      {loading ? <div className="loading">Загрузка каталога</div> : (
        <section className="product-grid">
          {filtered.map((product) => <ProductCard key={product.id} product={product} navigate={navigate} />)}
        </section>
      )}
    </main>
  );
}

function ProductCard({ product, navigate }) {
  return (
    <article className="product-card" onClick={() => navigate(`/product/${product.slug}`)}>
      <div className="product-image-wrap">
        <img src={product.image} alt={product.name} loading="lazy" />
        {!product.inStock && <span className="sold-out">Нет в наличии</span>}
      </div>
      <div className="product-card-body">
        <p>{product.category}</p>
        <h3>{product.name}</h3>
        <div className="product-meta">
          <span>{money(product.price)}</span>
          <span>{product.stock.available > 0 ? `${product.stock.available} шт.` : 'sold out'}</span>
        </div>
      </div>
    </article>
  );
}

function ProductPage({ slug, products, addToCart, navigate }) {
  const [product, setProduct] = useState(() => products.find((item) => item.slug === slug));
  const [selectedSku, setSelectedSku] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const localProduct = products.find((item) => item.slug === slug);
    if (localProduct) setProduct(localProduct);
    else api(`/api/products/${slug}`).then((data) => setProduct(data.product)).catch(() => setProduct(null));
  }, [slug, products]);

  useEffect(() => {
    if (product && !selectedSku) {
      const firstAvailable = product.skus.find((sku) => sku.stock.available > 0);
      setSelectedSku(firstAvailable || product.skus[0] || null);
    }
  }, [product, selectedSku]);

  if (product === undefined) return <main className="page-shell"><div className="loading">Загрузка товара</div></main>;
  if (product === null) return <main className="page-shell"><div className="empty">Товар не найден.</div></main>;

  const gallery = product.images?.length ? product.images : [product.image];

  const handleAdd = () => {
    if (!selectedSku || selectedSku.stock.available <= 0) return;
    addToCart(product, selectedSku);
    setNotice('Товар добавлен в корзину.');
  };

  return (
    <main className="product-page page-shell">
      <button className="ghost-link" onClick={() => navigate('/')}>Вернуться в каталог</button>
      <section className="product-detail">
        <div className="gallery">
          {gallery.map((image) => <img key={image} src={image} alt={product.name} />)}
        </div>
        <div className="product-info-panel">
          <p className="eyebrow">{product.category}</p>
          <h1>{product.name}</h1>
          <p className="product-description">{product.description}</p>
          <div className="detail-lines">
            <div><span>Цена</span><strong>{money(product.price)}</strong></div>
            <div><span>Материал</span><strong>{product.material}</strong></div>
            <div><span>Посадка</span><strong>{product.fit}</strong></div>
          </div>
          <div className="size-block">
            <span>Размер</span>
            <div className="size-grid">
              {product.skus.map((sku) => (
                <button
                  key={sku.id}
                  className={selectedSku?.id === sku.id ? 'selected' : ''}
                  disabled={sku.stock.available <= 0}
                  onClick={() => setSelectedSku(sku)}
                >
                  {sku.size}
                  <small>{sku.stock.available > 0 ? `${sku.stock.available} шт.` : 'нет'}</small>
                </button>
              ))}
            </div>
          </div>
          <button className="primary wide" disabled={!selectedSku || selectedSku.stock.available <= 0} onClick={handleAdd}>
            {selectedSku?.stock.available > 0 ? 'Добавить в корзину' : 'Нет в наличии'}
          </button>
          {notice && <p className="notice">{notice}</p>}
        </div>
      </section>
    </main>
  );
}

function CartPage({ cart, updateCart, removeFromCart, clearCart, navigate }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', city: '', address: '', comment: '' });
  const [status, setStatus] = useState({ loading: false, error: '', order: null });
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const submit = async (event) => {
    event.preventDefault();
    setStatus({ loading: true, error: '', order: null });
    try {
      const data = await api('/api/checkout', {
        method: 'POST',
        body: {
          customer: { name: form.name, phone: form.phone, email: form.email },
          delivery: { city: form.city, address: form.address, comment: form.comment },
          items: cart.map((item) => ({ skuId: item.skuId, quantity: item.quantity }))
        }
      });
      clearCart();
      setStatus({ loading: false, error: '', order: data.order });
    } catch (error) {
      setStatus({ loading: false, error: error.message, order: null });
    }
  };

  if (status.order) {
    return (
      <main className="page-shell narrow">
        <div className="success-card">
          <p className="eyebrow">order created</p>
          <h1>Заказ принят</h1>
          <p>Номер заказа: <strong>{status.order.order_number}</strong></p>
          <p>Товары зарезервированы на складе. В админке они уже недоступны для повторной продажи.</p>
          <button className="primary" onClick={() => navigate('/')}>Вернуться в каталог</button>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell cart-page">
      <section>
        <p className="eyebrow">cart</p>
        <h1>Корзина</h1>
        {cart.length === 0 ? <div className="empty">Корзина пустая.</div> : (
          <div className="cart-list">
            {cart.map((item) => (
              <article key={item.skuId} className="cart-item">
                <img src={item.image} alt={item.productName} />
                <div>
                  <h3>{item.productName}</h3>
                  <p>Размер {item.size}, {item.color}</p>
                  <strong>{money(item.price)}</strong>
                </div>
                <div className="quantity-box">
                  <button onClick={() => item.quantity <= 1 ? removeFromCart(item.skuId) : updateCart(item.skuId, item.quantity - 1)}>-</button>
                  <span>{item.quantity}</span>
                  <button onClick={() => updateCart(item.skuId, item.quantity + 1)}>+</button>
                </div>
                <button className="text-danger" onClick={() => removeFromCart(item.skuId)}>Удалить</button>
              </article>
            ))}
          </div>
        )}
      </section>

      <aside className="checkout-panel">
        <h2>Оформление</h2>
        <div className="total-line"><span>Итого</span><strong>{money(total)}</strong></div>
        <form onSubmit={submit} className="form-grid">
          <input required placeholder="Имя" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <input required placeholder="Телефон" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          <input placeholder="Email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <input placeholder="Город" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
          <textarea placeholder="Адрес и комментарий" value={form.address || form.comment} onChange={(event) => setForm({ ...form, address: event.target.value })} />
          <button className="primary wide" disabled={cart.length === 0 || status.loading}>{status.loading ? 'Создаём заказ' : 'Подтвердить заказ'}</button>
          {status.error && <p className="error-text">{status.error}</p>}
        </form>
      </aside>
    </main>
  );
}

function AdminApp({ route }) {
  const [token, setLocalToken] = useState(getToken());
  const initialScanCode = route.startsWith('/admin/scan/') ? decodeURIComponent(route.split('/admin/scan/')[1] || '') : '';
  const [tab, setTab] = useState(initialScanCode ? 'scanner' : 'overview');

  useEffect(() => {
    if (initialScanCode) setTab('scanner');
  }, [initialScanCode]);

  if (!token) {
    return <AdminLogin onLogin={(newToken) => { setToken(newToken); setLocalToken(newToken); }} />;
  }

  return <AdminDashboard tab={tab} setTab={setTab} initialScanCode={initialScanCode} onLogout={() => { setToken(''); setLocalToken(''); }} />;
}

function AdminLogin({ onLogin }) {
  const [email, setEmail] = useState('owner@afterstock.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await api('/api/admin/auth/login', { method: 'POST', body: { email, password } });
      onLogin(data.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="page-shell narrow">
      <form className="login-card" onSubmit={submit}>
        <p className="eyebrow">admin</p>
        <h1>Вход в склад</h1>
        <p>Админка закрыта. Используй данные, указанные в Render Environment.</p>
        <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email" />
        <input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Пароль" />
        <button className="primary wide" disabled={loading}>{loading ? 'Проверка' : 'Войти'}</button>
        {error && <p className="error-text">{error}</p>}
      </form>
    </main>
  );
}

function AdminDashboard({ tab, setTab, initialScanCode, onLogout }) {
  const [summary, setSummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [forecast, setForecast] = useState([]);
  const [movements, setMovements] = useState([]);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = () => setRefreshKey((value) => value + 1);

  useEffect(() => {
    Promise.all([
      api('/api/admin/summary'),
      api('/api/admin/products'),
      api('/api/admin/orders'),
      api('/api/admin/forecast'),
      api('/api/admin/movements')
    ])
      .then(([summaryData, productsData, ordersData, forecastData, movementData]) => {
        setSummary(summaryData);
        setProducts(productsData.products || []);
        setOrders(ordersData.orders || []);
        setForecast(forecastData.forecast || []);
        setMovements(movementData.movements || []);
        setError('');
      })
      .catch((err) => setError(err.message));
  }, [refreshKey]);

  const tabs = [
    ['overview', 'Обзор'],
    ['inventory', 'Склад'],
    ['scanner', 'Сканер'],
    ['orders', 'Заказы'],
    ['forecast', 'Прогноз']
  ];

  return (
    <main className="admin-shell">
      <section className="admin-top">
        <div>
          <p className="eyebrow">control room</p>
          <h1>Умный склад</h1>
        </div>
        <button className="secondary" onClick={onLogout}>Выйти</button>
      </section>

      <div className="admin-tabs">
        {tabs.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {error && <p className="error-text panel-error">{error}</p>}

      {tab === 'overview' && <Overview summary={summary} movements={movements} />}
      {tab === 'inventory' && <Inventory products={products} refresh={refresh} />}
      {tab === 'scanner' && <Scanner refresh={refresh} initialCode={initialScanCode} />}
      {tab === 'orders' && <Orders orders={orders} refresh={refresh} />}
      {tab === 'forecast' && <Forecast forecast={forecast} />}
    </main>
  );
}

function Overview({ summary, movements }) {
  if (!summary) return <div className="loading">Загрузка данных</div>;

  return (
    <section className="admin-grid">
      <Metric title="Товаров" value={summary.products} />
      <Metric title="На складе" value={summary.stock.available} />
      <Metric title="В резерве" value={summary.stock.reserved} />
      <Metric title="Выручка по заказам" value={money(summary.revenue)} />
      <div className="panel wide-panel">
        <h2>Последние движения</h2>
        <div className="movement-list">
          {movements.slice(0, 10).map((movement) => (
            <div key={movement.id}>
              <span>{formatDate(movement.created_at)}</span>
              <strong>{movement.product_name}</strong>
              <p>{movement.type} · {movement.quantity} · {movement.sku_code}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Metric({ title, value }) {
  return (
    <div className="metric-card">
      <span>{title}</span>
      <strong>{value}</strong>
    </div>
  );
}

function allSkuRows(products) {
  return products.flatMap((product) => product.skus.map((sku) => ({ product, sku })));
}

function Inventory({ products, refresh }) {
  const rows = allSkuRows(products);
  const [skuId, setSkuId] = useState('');
  const [quantity, setQuantity] = useState(5);
  const [note, setNote] = useState('Новая партия');
  const [created, setCreated] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!skuId && rows[0]) setSkuId(String(rows[0].sku.id));
  }, [rows, skuId]);

  const receive = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setCreated([]);
    try {
      const data = await api('/api/admin/inventory/receive', {
        method: 'POST',
        body: { skuId: Number(skuId), quantity: Number(quantity), note }
      });

      const withQr = await Promise.all((data.units || []).map(async (unit) => {
        const qr = await api(`/api/admin/inventory/qr/${encodeURIComponent(unit.qr_code)}`);
        return { ...unit, svg: qr.svg };
      }));
      setCreated(withQr);
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="inventory-layout">
      <div className="panel">
        <h2>Приёмка партии</h2>
        <form className="form-grid" onSubmit={receive}>
          <select value={skuId} onChange={(event) => setSkuId(event.target.value)}>
            {rows.map(({ product, sku }) => (
              <option key={sku.id} value={sku.id}>{product.name} · {sku.size} · {sku.color}</option>
            ))}
          </select>
          <input type="number" min="1" max="500" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Заметка" />
          <button className="primary wide" disabled={loading}>{loading ? 'Создаём QR' : 'Принять партию'}</button>
          {error && <p className="error-text">{error}</p>}
        </form>
      </div>

      <div className="panel inventory-table-panel">
        <h2>Остатки</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Товар</th>
                <th>SKU</th>
                <th>Размер</th>
                <th>Доступно</th>
                <th>Резерв</th>
                <th>Продано</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ product, sku }) => (
                <tr key={sku.id}>
                  <td>{product.name}</td>
                  <td>{sku.skuCode}</td>
                  <td>{sku.size}</td>
                  <td>{sku.stock.available}</td>
                  <td>{sku.stock.reserved}</td>
                  <td>{sku.stock.sold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {created.length > 0 && (
        <div className="panel wide-panel">
          <div className="panel-head-row">
            <h2>Новые QR-коды</h2>
            <button className="secondary" onClick={() => window.print()}>Печать</button>
          </div>
          <div className="qr-grid printable">
            {created.map((unit) => (
              <div className="qr-card" key={unit.id}>
                <div dangerouslySetInnerHTML={{ __html: unit.svg }} />
                <strong>{unit.qr_code}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Scanner({ refresh, initialCode = '' }) {
  const [manualCode, setManualCode] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef(null);
  const autoScannedRef = useRef('');

  const handleScan = async (code) => {
    setError('');
    try {
      const data = await api('/api/admin/inventory/scan', { method: 'POST', body: { qrCode: code } });
      setResult(data);
      refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  const startScanner = async () => {
    setError('');
    try {
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        async (decodedText) => {
          await stopScanner();
          await handleScan(decodedText);
        }
      );
    } catch (err) {
      setScanning(false);
      setError('Камера недоступна. Введи QR-код вручную.');
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        await scannerRef.current.clear();
      } catch (_) {
        // ignore camera stop errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    if (initialCode && autoScannedRef.current !== initialCode) {
      autoScannedRef.current = initialCode;
      setManualCode(initialCode);
      handleScan(initialCode);
    }
  }, [initialCode]);

  useEffect(() => () => { stopScanner(); }, []);

  return (
    <section className="scanner-layout">
      <div className="panel scanner-panel">
        <h2>Сканер QR</h2>
        <p>Сканирование списывает единицу товара и, если она была зарезервирована под заказ, обновляет статус заказа.</p>
        <div id="qr-reader" className="qr-reader" />
        <div className="scanner-actions">
          {!scanning ? <button className="primary" onClick={startScanner}>Включить камеру</button> : <button className="secondary" onClick={stopScanner}>Остановить</button>}
        </div>
        <form className="manual-scan" onSubmit={(event) => { event.preventDefault(); handleScan(manualCode); }}>
          <input value={manualCode} onChange={(event) => setManualCode(event.target.value)} placeholder="Ввести QR-код вручную" />
          <button className="secondary">Списать</button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </div>

      <div className="panel">
        <h2>Результат</h2>
        {!result ? <p className="muted">Пока ничего не сканировали.</p> : (
          <div className="scan-result">
            <p><span>Действие</span><strong>{result.action === 'sold' ? 'Списано' : 'Уже было списано'}</strong></p>
            <p><span>QR</span><strong>{result.unit.qr_code}</strong></p>
            <p><span>Товар</span><strong>{result.unit.product_name}</strong></p>
            <p><span>SKU</span><strong>{result.unit.sku_code}</strong></p>
            {result.order && <p><span>Заказ</span><strong>{result.order.order_number} · {result.order.status}</strong></p>}
          </div>
        )}
      </div>
    </section>
  );
}

function Orders({ orders, refresh }) {
  const [error, setError] = useState('');

  const changeStatus = async (id, status) => {
    setError('');
    try {
      await api(`/api/admin/orders/${id}/status`, { method: 'POST', body: { status } });
      refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="orders-list">
      {error && <p className="error-text">{error}</p>}
      {orders.map((order) => (
        <article key={order.id} className="order-card">
          <div className="order-head">
            <div>
              <p className="eyebrow">{formatDate(order.created_at)}</p>
              <h2>{order.order_number}</h2>
              <p>{order.customer_name} · {order.customer_phone}</p>
            </div>
            <div className="order-status">
              <span>{order.status}</span>
              <strong>{money(order.total)}</strong>
            </div>
          </div>
          <div className="order-items">
            {order.items.map((item) => (
              <div key={item.id}>{item.productName} · {item.size} · {item.quantity} шт. · {money(item.unitPrice)}</div>
            ))}
          </div>
          <div className="order-actions">
            <button onClick={() => changeStatus(order.id, 'packing')}>В сборке</button>
            <button onClick={() => changeStatus(order.id, 'shipped')}>Отгружен</button>
            <button onClick={() => changeStatus(order.id, 'cancelled')}>Отменить</button>
          </div>
        </article>
      ))}
    </section>
  );
}

function Forecast({ forecast }) {
  const urgent = forecast.filter((item) => item.needsRestock);

  return (
    <section className="forecast-layout">
      <div className="panel wide-panel">
        <h2>Рекомендации</h2>
        {urgent.length === 0 ? <p className="muted">Критичных SKU нет. Система продолжит считать динамику по заказам.</p> : (
          <div className="forecast-cards">
            {urgent.map((item) => <ForecastCard key={item.skuId} item={item} />)}
          </div>
        )}
      </div>
      <div className="panel wide-panel">
        <h2>Все SKU</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Товар</th>
                <th>Остаток</th>
                <th>Продаж за 30 дней</th>
                <th>Дней до нуля</th>
                <th>Рекомендация</th>
              </tr>
            </thead>
            <tbody>
              {forecast.map((item) => (
                <tr key={item.skuId}>
                  <td>{item.skuCode}</td>
                  <td>{item.productName}, {item.size}</td>
                  <td>{item.available}</td>
                  <td>{item.sold30}</td>
                  <td>{item.daysLeft === null ? 'нет данных' : item.daysLeft}</td>
                  <td>{item.needsRestock ? `пополнить ${item.recommendedQty} шт.` : 'норма'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function ForecastCard({ item }) {
  return (
    <article className="forecast-card">
      <img src={item.productImage} alt={item.productName} />
      <div>
        <p>{item.skuCode}</p>
        <h3>{item.productName}</h3>
        <span>Размер {item.size}, {item.color}</span>
        <strong>{item.daysLeft === null ? 'Нет продаж за 30 дней' : `Осталось около ${item.daysLeft} дней`}</strong>
        <small>Рекомендуемая партия: {item.recommendedQty} шт.</small>
      </div>
    </article>
  );
}

createRoot(document.getElementById('root')).render(<App />);
