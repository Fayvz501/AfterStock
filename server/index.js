require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { initSchema, query, withTransaction } = require('./db');
const { seedDatabase } = require('./seed');

const app = express();
const PORT = Number(process.env.PORT || 10000);
const JWT_SECRET = process.env.JWT_SECRET || 'after-stock-local-dev-secret';
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireAdmin(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';

  if (!token) {
    return res.status(401).json({ error: 'Требуется вход в админку.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== 'admin') {
      return res.status(403).json({ error: 'Недостаточно прав.' });
    }
    req.user = payload;
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
  }
}

function rubles(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function buildProducts(rows) {
  const products = new Map();

  for (const row of rows) {
    if (!products.has(row.product_id)) {
      products.set(row.product_id, {
        id: row.product_id,
        slug: row.slug,
        name: row.name,
        category: row.category,
        description: row.description,
        price: rubles(row.price),
        material: row.material,
        fit: row.fit,
        image: row.image,
        images: row.images || [],
        isActive: row.is_active,
        skus: [],
        stock: { available: 0, reserved: 0, sold: 0 }
      });
    }

    const product = products.get(row.product_id);
    if (row.sku_id) {
      const available = Number(row.available || 0);
      const reserved = Number(row.reserved || 0);
      const sold = Number(row.sold || 0);
      product.skus.push({
        id: row.sku_id,
        size: row.size,
        color: row.color,
        skuCode: row.sku_code,
        lowStockThreshold: Number(row.low_stock_threshold || 0),
        reorderLeadDays: Number(row.reorder_lead_days || 0),
        stock: { available, reserved, sold }
      });
      product.stock.available += available;
      product.stock.reserved += reserved;
      product.stock.sold += sold;
    }
  }

  return Array.from(products.values()).map((product) => ({
    ...product,
    inStock: product.stock.available > 0,
    skus: product.skus.sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
  }));
}

function sizeRank(size) {
  const order = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5 };
  return order[size] ?? 99;
}

async function fetchProducts({ activeOnly = true, slug = null } = {}) {
  const conditions = [];
  const params = [];

  if (activeOnly) {
    conditions.push('p.is_active = true');
  }
  if (slug) {
    params.push(slug);
    conditions.push(`p.slug = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await query(
    `SELECT
       p.id AS product_id,
       p.slug,
       p.name,
       p.category,
       p.description,
       p.price,
       p.material,
       p.fit,
       p.image,
       p.images,
       p.is_active,
       s.id AS sku_id,
       s.size,
       s.color,
       s.sku_code,
       s.low_stock_threshold,
       s.reorder_lead_days,
       COUNT(i.id) FILTER (WHERE i.status = 'in_stock')::int AS available,
       COUNT(i.id) FILTER (WHERE i.status = 'reserved')::int AS reserved,
       COUNT(i.id) FILTER (WHERE i.status = 'sold')::int AS sold
     FROM products p
     LEFT JOIN skus s ON s.product_id = p.id
     LEFT JOIN inventory_units i ON i.sku_id = s.id
     ${where}
     GROUP BY p.id, s.id
     ORDER BY p.created_at ASC, p.id ASC, s.id ASC`,
    params
  );

  return buildProducts(result.rows);
}

function makeOrderNumber() {
  const date = new Date();
  const stamp = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AS-${stamp}-${suffix}`;
}

function makeQrCode(skuCode) {
  const suffix = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `AS-${skuCode}-${suffix}`;
}

function normalizeQrCode(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return '';

  try {
    const url = new URL(value);
    const parts = url.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    return decodeURIComponent(last || value).trim();
  } catch (_) {
    return value;
  }
}

async function updateOrderStatusAfterScan(client, orderId) {
  if (!orderId) return null;

  const pending = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM inventory_units
     WHERE order_id = $1 AND status = 'reserved'`,
    [orderId]
  );

  const status = pending.rows[0].count === 0 ? 'shipped' : 'packing';
  const shippedAt = status === 'shipped' ? ', shipped_at = NOW()' : '';

  const order = await client.query(
    `UPDATE orders SET status = $1 ${shippedAt} WHERE id = $2 RETURNING *`,
    [status, orderId]
  );

  return order.rows[0] || null;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'after-stock-web' });
});

app.get('/api/products', asyncRoute(async (_req, res) => {
  const products = await fetchProducts({ activeOnly: true });
  res.json({ products });
}));

app.get('/api/products/:slug', asyncRoute(async (req, res) => {
  const products = await fetchProducts({ activeOnly: true, slug: req.params.slug });
  const product = products[0];
  if (!product) return res.status(404).json({ error: 'Товар не найден.' });
  return res.json({ product });
}));

app.post('/api/checkout', asyncRoute(async (req, res) => {
  const { customer, items, delivery = {} } = req.body || {};

  if (!customer || !customer.name || !customer.phone) {
    return res.status(400).json({ error: 'Укажите имя и телефон.' });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Корзина пустая.' });
  }

  const cleanItems = items.map((item) => ({
    skuId: Number(item.skuId),
    quantity: Math.max(1, Number(item.quantity || 1))
  })).filter((item) => Number.isInteger(item.skuId) && item.skuId > 0 && item.quantity > 0);

  if (cleanItems.length === 0) {
    return res.status(400).json({ error: 'Не удалось прочитать товары в корзине.' });
  }

  const order = await withTransaction(async (client) => {
    const customerResult = await client.query(
      `INSERT INTO customers (name, phone, email)
       VALUES ($1,$2,$3)
       RETURNING *`,
      [String(customer.name).trim(), String(customer.phone).trim(), String(customer.email || '').trim()]
    );

    const orderNumber = makeOrderNumber();
    const orderResult = await client.query(
      `INSERT INTO orders (order_number, customer_id, status, city, address, comment)
       VALUES ($1,$2,'new',$3,$4,$5)
       RETURNING *`,
      [
        orderNumber,
        customerResult.rows[0].id,
        String(delivery.city || '').trim(),
        String(delivery.address || '').trim(),
        String(delivery.comment || '').trim()
      ]
    );

    const orderId = orderResult.rows[0].id;
    let total = 0;

    for (const item of cleanItems) {
      const skuResult = await client.query(
        `SELECT s.id, s.size, s.color, p.id AS product_id, p.name, p.price
         FROM skus s
         JOIN products p ON p.id = s.product_id
         WHERE s.id = $1 AND p.is_active = true`,
        [item.skuId]
      );

      const sku = skuResult.rows[0];
      if (!sku) {
        const error = new Error('Один из выбранных размеров недоступен.');
        error.status = 400;
        throw error;
      }

      const units = await client.query(
        `SELECT id
         FROM inventory_units
         WHERE sku_id = $1 AND status = 'in_stock'
         ORDER BY created_at ASC
         LIMIT $2
         FOR UPDATE`,
        [item.skuId, item.quantity]
      );

      if (units.rows.length < item.quantity) {
        const error = new Error(`Недостаточно товара: ${sku.name}, размер ${sku.size}.`);
        error.status = 400;
        throw error;
      }

      await client.query(
        `INSERT INTO order_items (order_id, product_id, sku_id, quantity, unit_price)
         VALUES ($1,$2,$3,$4,$5)`,
        [orderId, sku.product_id, item.skuId, item.quantity, sku.price]
      );

      const unitIds = units.rows.map((unit) => unit.id);
      await client.query(
        `UPDATE inventory_units
         SET status = 'reserved', order_id = $1, reserved_at = NOW()
         WHERE id = ANY($2::int[])`,
        [orderId, unitIds]
      );

      await client.query(
        `INSERT INTO stock_movements (sku_id, order_id, type, quantity, note)
         VALUES ($1,$2,'reserve',$3,$4)`,
        [item.skuId, orderId, -item.quantity, `Заказ ${orderNumber}`]
      );

      total += item.quantity * Number(sku.price);
    }

    const updatedOrder = await client.query(
      `UPDATE orders SET total = $1 WHERE id = $2 RETURNING *`,
      [total, orderId]
    );

    return updatedOrder.rows[0];
  });

  res.status(201).json({ order });
}));

app.post('/api/admin/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Введите email и пароль.' });
  }

  const result = await query('SELECT * FROM users WHERE email = $1 LIMIT 1', [email]);
  const user = result.rows[0];
  if (!user) {
    return res.status(401).json({ error: 'Неверный email или пароль.' });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return res.status(401).json({ error: 'Неверный email или пароль.' });
  }

  res.json({
    token: createToken(user),
    user: { id: user.id, email: user.email, role: user.role }
  });
}));

app.get('/api/admin/me', requireAdmin, asyncRoute(async (req, res) => {
  res.json({ user: req.user });
}));

app.get('/api/admin/summary', requireAdmin, asyncRoute(async (_req, res) => {
  const [productsResult, ordersResult, stockResult, revenueResult] = await Promise.all([
    query('SELECT COUNT(*)::int AS count FROM products WHERE is_active = true'),
    query(`SELECT status, COUNT(*)::int AS count FROM orders GROUP BY status`),
    query(`SELECT status, COUNT(*)::int AS count FROM inventory_units GROUP BY status`),
    query(`SELECT COALESCE(SUM(total), 0)::int AS total FROM orders WHERE status IN ('packing','shipped','new')`)
  ]);

  const orders = Object.fromEntries(ordersResult.rows.map((row) => [row.status, Number(row.count)]));
  const stock = Object.fromEntries(stockResult.rows.map((row) => [row.status, Number(row.count)]));

  res.json({
    products: productsResult.rows[0].count,
    orders: {
      new: orders.new || 0,
      packing: orders.packing || 0,
      shipped: orders.shipped || 0
    },
    stock: {
      available: stock.in_stock || 0,
      reserved: stock.reserved || 0,
      sold: stock.sold || 0
    },
    revenue: revenueResult.rows[0].total
  });
}));

app.get('/api/admin/products', requireAdmin, asyncRoute(async (_req, res) => {
  const products = await fetchProducts({ activeOnly: false });
  res.json({ products });
}));

app.get('/api/admin/orders', requireAdmin, asyncRoute(async (_req, res) => {
  const result = await query(
    `SELECT
       o.*,
       c.name AS customer_name,
       c.phone AS customer_phone,
       c.email AS customer_email,
       COALESCE(
         json_agg(
           json_build_object(
             'id', oi.id,
             'productName', p.name,
             'productSlug', p.slug,
             'skuId', s.id,
             'size', s.size,
             'color', s.color,
             'skuCode', s.sku_code,
             'quantity', oi.quantity,
             'unitPrice', oi.unit_price
           ) ORDER BY oi.id
         ) FILTER (WHERE oi.id IS NOT NULL), '[]'
       ) AS items
     FROM orders o
     LEFT JOIN customers c ON c.id = o.customer_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     LEFT JOIN products p ON p.id = oi.product_id
     LEFT JOIN skus s ON s.id = oi.sku_id
     GROUP BY o.id, c.id
     ORDER BY o.created_at DESC
     LIMIT 100`
  );

  res.json({ orders: result.rows });
}));

app.post('/api/admin/orders/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const allowed = new Set(['new', 'packing', 'shipped', 'cancelled']);

  if (!allowed.has(status)) {
    return res.status(400).json({ error: 'Недопустимый статус заказа.' });
  }

  const result = await query(
    `UPDATE orders
     SET status = $1, shipped_at = CASE WHEN $1 = 'shipped' THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END
     WHERE id = $2
     RETURNING *`,
    [status, id]
  );

  const order = result.rows[0];
  if (!order) return res.status(404).json({ error: 'Заказ не найден.' });
  return res.json({ order });
}));

app.post('/api/admin/inventory/receive', requireAdmin, asyncRoute(async (req, res) => {
  const skuId = Number(req.body?.skuId);
  const quantity = Number(req.body?.quantity);
  const note = String(req.body?.note || 'manual receive').trim();

  if (!Number.isInteger(skuId) || skuId <= 0) {
    return res.status(400).json({ error: 'Выберите SKU.' });
  }
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 500) {
    return res.status(400).json({ error: 'Количество должно быть от 1 до 500.' });
  }

  const units = await withTransaction(async (client) => {
    const skuResult = await client.query('SELECT id, sku_code FROM skus WHERE id = $1', [skuId]);
    const sku = skuResult.rows[0];
    if (!sku) {
      const error = new Error('SKU не найден.');
      error.status = 404;
      throw error;
    }

    const created = [];
    for (let index = 0; index < quantity; index += 1) {
      const qrCode = makeQrCode(sku.sku_code);
      const unitResult = await client.query(
        `INSERT INTO inventory_units (sku_id, qr_code, status, received_note)
         VALUES ($1,$2,'in_stock',$3)
         RETURNING *`,
        [skuId, qrCode, note]
      );
      const unit = unitResult.rows[0];
      await client.query(
        `INSERT INTO stock_movements (sku_id, unit_id, type, quantity, note)
         VALUES ($1,$2,'receive',1,$3)`,
        [skuId, unit.id, note]
      );
      created.push(unit);
    }
    return created;
  });

  res.status(201).json({ units });
}));

app.get('/api/admin/inventory/unit/:qrCode', requireAdmin, asyncRoute(async (req, res) => {
  const qrCode = normalizeQrCode(req.params.qrCode);
  const result = await query(
    `SELECT
       i.*,
       s.size,
       s.color,
       s.sku_code,
       p.name AS product_name,
       p.slug AS product_slug,
       p.image AS product_image,
       o.order_number
     FROM inventory_units i
     JOIN skus s ON s.id = i.sku_id
     JOIN products p ON p.id = s.product_id
     LEFT JOIN orders o ON o.id = i.order_id
     WHERE i.qr_code = $1`,
    [qrCode]
  );

  const unit = result.rows[0];
  if (!unit) return res.status(404).json({ error: 'QR-код не найден.' });
  return res.json({ unit });
}));

app.get('/api/admin/inventory/qr/:qrCode', requireAdmin, asyncRoute(async (req, res) => {
  const qrCode = normalizeQrCode(req.params.qrCode);
  const payload = `${PUBLIC_BASE_URL.replace(/\/$/, '')}/admin/scan/${encodeURIComponent(qrCode)}`;
  const svg = await QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220
  });
  res.type('application/json').json({ qrCode, payload, svg });
}));

app.post('/api/admin/inventory/scan', requireAdmin, asyncRoute(async (req, res) => {
  const qrCode = normalizeQrCode(req.body?.qrCode);
  if (!qrCode) {
    return res.status(400).json({ error: 'QR-код пустой.' });
  }

  const result = await withTransaction(async (client) => {
    const unitResult = await client.query(
      `SELECT
         i.*,
         s.size,
         s.color,
         s.sku_code,
         p.name AS product_name,
         p.image AS product_image,
         o.order_number
       FROM inventory_units i
       JOIN skus s ON s.id = i.sku_id
       JOIN products p ON p.id = s.product_id
       LEFT JOIN orders o ON o.id = i.order_id
       WHERE i.qr_code = $1
       FOR UPDATE OF i`,
      [qrCode]
    );

    const unit = unitResult.rows[0];
    if (!unit) {
      const error = new Error('QR-код не найден в базе.');
      error.status = 404;
      throw error;
    }

    if (unit.status === 'sold') {
      return { unit, action: 'already_sold', order: null };
    }

    const updatedUnitResult = await client.query(
      `UPDATE inventory_units
       SET status = 'sold', sold_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [unit.id]
    );

    await client.query(
      `INSERT INTO stock_movements (sku_id, unit_id, order_id, type, quantity, note)
       VALUES ($1,$2,$3,'ship',-1,$4)`,
      [unit.sku_id, unit.id, unit.order_id, unit.order_number ? `Отгрузка заказа ${unit.order_number}` : 'Списание по скану']
    );

    const order = await updateOrderStatusAfterScan(client, unit.order_id);
    return {
      unit: { ...unit, ...updatedUnitResult.rows[0] },
      action: 'sold',
      order
    };
  });

  res.json(result);
}));

app.get('/api/admin/forecast', requireAdmin, asyncRoute(async (_req, res) => {
  const result = await query(
    `SELECT
       s.id AS sku_id,
       s.size,
       s.color,
       s.sku_code,
       s.low_stock_threshold,
       s.reorder_lead_days,
       p.name AS product_name,
       p.slug AS product_slug,
       p.image AS product_image,
       COALESCE(stock.available, 0)::int AS available,
       COALESCE(stock.reserved, 0)::int AS reserved,
       COALESCE(stock.sold, 0)::int AS sold_total,
       COALESCE(sales.sold_30, 0)::int AS sold_30
     FROM skus s
     JOIN products p ON p.id = s.product_id
     LEFT JOIN (
       SELECT
         sku_id,
         COUNT(*) FILTER (WHERE status = 'in_stock') AS available,
         COUNT(*) FILTER (WHERE status = 'reserved') AS reserved,
         COUNT(*) FILTER (WHERE status = 'sold') AS sold
       FROM inventory_units
       GROUP BY sku_id
     ) stock ON stock.sku_id = s.id
     LEFT JOIN (
       SELECT oi.sku_id, SUM(oi.quantity) AS sold_30
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.created_at >= NOW() - INTERVAL '30 days'
         AND o.status <> 'cancelled'
       GROUP BY oi.sku_id
     ) sales ON sales.sku_id = s.id
     ORDER BY p.name ASC, s.id ASC`
  );

  const forecast = result.rows.map((row) => {
    const sold30 = Number(row.sold_30 || 0);
    const velocity = sold30 / 30;
    const available = Number(row.available || 0);
    const daysLeft = velocity > 0 ? Math.round((available / velocity) * 10) / 10 : null;
    const threshold = Number(row.low_stock_threshold || 0);
    const leadDays = Number(row.reorder_lead_days || 0);
    const needsRestock = available <= threshold || (daysLeft !== null && daysLeft <= leadDays);
    const recommendedQty = needsRestock
      ? Math.max(threshold * 2, Math.ceil((leadDays + 14) * Math.max(velocity, 0.2)) - available)
      : 0;

    return {
      skuId: row.sku_id,
      productName: row.product_name,
      productSlug: row.product_slug,
      productImage: row.product_image,
      size: row.size,
      color: row.color,
      skuCode: row.sku_code,
      available,
      reserved: Number(row.reserved || 0),
      soldTotal: Number(row.sold_total || 0),
      sold30,
      velocityPerDay: Math.round(velocity * 100) / 100,
      daysLeft,
      lowStockThreshold: threshold,
      reorderLeadDays: leadDays,
      needsRestock,
      recommendedQty
    };
  });

  res.json({ forecast });
}));

app.get('/api/admin/movements', requireAdmin, asyncRoute(async (_req, res) => {
  const result = await query(
    `SELECT
       m.*,
       s.sku_code,
       s.size,
       s.color,
       p.name AS product_name,
       i.qr_code,
       o.order_number
     FROM stock_movements m
     JOIN skus s ON s.id = m.sku_id
     JOIN products p ON p.id = s.product_id
     LEFT JOIN inventory_units i ON i.id = m.unit_id
     LEFT JOIN orders o ON o.id = m.order_id
     ORDER BY m.created_at DESC
     LIMIT 120`
  );

  res.json({ movements: result.rows });
}));

const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath, { maxAge: '1h' }));

app.get(/.*/, (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) {
    console.error(error);
  }
  res.status(status).json({ error: error.message || 'Серверная ошибка.' });
});

async function start() {
  await initSchema();
  await seedDatabase();
  app.listen(PORT, () => {
    console.log(`After Stock web is running on ${PUBLIC_BASE_URL}`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
