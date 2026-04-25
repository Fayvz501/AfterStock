const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { query } = require('./db');

const products = [
  {
    slug: 'utility-zip-hoodie-black',
    code: 'UTH-BLK',
    name: 'Utility Zip Hoodie Black',
    category: 'Худи',
    description: 'Чёрное худи на молнии с техничной графикой, плотной посадкой и функциональными деталями After Stock.',
    price: 12990,
    material: 'плотный хлопковый футер, металл, сетка',
    fit: 'oversize',
    color: 'Black',
    image: '/assets/products/photo_1_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_1_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 2, M: 4, L: 4, XL: 2 }
  },
  {
    slug: 'active-cargo-pants-black',
    code: 'ACP-BLK',
    name: 'Active Cargo Pants Black',
    category: 'Брюки',
    description: 'Чёрные cargo pants с асимметричной графикой, сетчатыми карманами и QR-маркировкой партии.',
    price: 11990,
    material: 'технический хлопок, нейлон, фурнитура',
    fit: 'relaxed',
    color: 'Black',
    image: '/assets/products/photo_2_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_2_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 2, M: 3, L: 3, XL: 1 }
  },
  {
    slug: 'autumn-alpha-cargo-pants-olive',
    code: 'AAC-OLV',
    name: 'Autumn Alpha Cargo Pants Olive',
    category: 'Брюки',
    description: 'Оливковые cargo pants с топографическим паттерном, усиленными коленями и контрастными акцентами.',
    price: 12490,
    material: 'ripstop, хлопок, усиленные панели',
    fit: 'relaxed',
    color: 'Olive',
    image: '/assets/products/photo_3_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_3_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 1, M: 3, L: 2, XL: 1 }
  },
  {
    slug: 'survey-team-overshirt-olive',
    code: 'STO-OLV',
    name: 'Survey Team Overshirt Olive',
    category: 'Верхняя одежда',
    description: 'Плотная оверсорочка в полевом стиле с графикой AS Labs и архивной утилитарной эстетикой.',
    price: 14990,
    material: 'washed cotton twill',
    fit: 'straight',
    color: 'Olive',
    image: '/assets/products/photo_4_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_4_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 2, M: 2, L: 2, XL: 1 }
  },
  {
    slug: 'topographic-field-parka-olive',
    code: 'TFP-OLV',
    name: 'Topographic Field Parka Olive',
    category: 'Верхняя одежда',
    description: 'Техническая парка с несколькими карманами, капюшоном и лазерной топографической графикой.',
    price: 18990,
    material: 'ripstop с водоотталкивающей обработкой',
    fit: 'oversize',
    color: 'Olive',
    image: '/assets/products/photo_5_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_5_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 1, M: 2, L: 2, XL: 1 }
  },
  {
    slug: 'system-code-longsleeve-charcoal',
    code: 'SCL-CHR',
    name: 'System Code Longsleeve Charcoal',
    category: 'Лонгсливы',
    description: 'Графичный лонгслив цвета charcoal с крупной фронтальной печатью и мягкой винтажной фактурой.',
    price: 7990,
    material: 'washed cotton jersey',
    fit: 'regular',
    color: 'Charcoal',
    image: '/assets/products/photo_6_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_6_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 3, M: 5, L: 4, XL: 2 }
  },
  {
    slug: 'urban-archive-crewneck-charcoal',
    code: 'UAC-CHR',
    name: 'Urban Archive Crewneck Charcoal',
    category: 'Свитшоты',
    description: 'Свободный свитшот с университетской графикой After Stock и спокойным архивным настроением.',
    price: 9990,
    material: 'хлопковый футер',
    fit: 'oversize',
    color: 'Charcoal',
    image: '/assets/products/photo_7_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_7_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 3, M: 4, L: 4, XL: 2 }
  },
  {
    slug: 'cyber-angel-denim-hoodie-blue',
    code: 'CAD-BLU',
    name: 'Cyber Angel Denim Hoodie Blue',
    category: 'Худи',
    description: 'Деним-худи с крыльями, прозрачными PVC-деталями, металлической фурнитурой и QR-маркировкой.',
    price: 16990,
    material: 'denim, mesh, transparent PVC, metal details',
    fit: 'relaxed',
    color: 'Blue',
    image: '/assets/products/photo_8_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_8_2026-04-25_18-19-27.jpg', '/assets/products/photo_2026-04-25_17-43-20.jpg'],
    initialStock: { S: 1, M: 2, L: 2, XL: 1 }
  },
  {
    slug: 'cyber-angel-denim-pants-blue',
    code: 'CAP-BLU',
    name: 'Cyber Angel Denim Pants Blue',
    category: 'Брюки',
    description: 'Деним-брюки с асимметричным окрашиванием, карманами, крестами и техничными бирками.',
    price: 13990,
    material: 'denim, mesh, metal details',
    fit: 'straight',
    color: 'Blue',
    image: '/assets/products/photo_9_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_9_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 1, M: 2, L: 2, XL: 1 }
  },
  {
    slug: 'system-net-oversized-tee-sand',
    code: 'SNT-SND',
    name: 'System Net Oversized Tee Sand',
    category: 'Футболки',
    description: 'Светлая oversized футболка с деним-патчем, сеточной графикой и чистым техническим силуэтом.',
    price: 6990,
    material: 'cotton jersey, denim patch, transparent tape',
    fit: 'oversize',
    color: 'Sand',
    image: '/assets/products/photo_10_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_10_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 4, M: 6, L: 5, XL: 2 }
  },
  {
    slug: 'wing-system-oversized-tee-white',
    code: 'WST-WHT',
    name: 'Wing System Oversized Tee White',
    category: 'Футболки',
    description: 'Белая oversized футболка с крыльями на спине, прозрачными вставками и спокойной фронтальной деталью.',
    price: 7490,
    material: 'cotton jersey, mesh pocket, transparent PVC',
    fit: 'oversize',
    color: 'White',
    image: '/assets/products/photo_11_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_11_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 3, M: 5, L: 4, XL: 2 }
  },
  {
    slug: 'metal-cross-sweatshirt-denim',
    code: 'MCS-DNM',
    name: 'Metal Cross Sweatshirt Denim',
    category: 'Свитшоты',
    description: 'Акцентный свитшот из деним-фактурного материала с металлическим крестом и distressed-элементами.',
    price: 13990,
    material: 'washed cotton, denim texture, metal hardware',
    fit: 'relaxed',
    color: 'Denim',
    image: '/assets/products/photo_12_2026-04-25_18-19-27.jpg',
    images: ['/assets/products/photo_12_2026-04-25_18-19-27.jpg'],
    initialStock: { S: 1, M: 2, L: 2, XL: 1 }
  }
];

function makeQrCode(skuCode) {
  const shortId = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `AS-${skuCode}-${shortId}`;
}

async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL || 'owner@afterstock.local';
  const password = process.env.ADMIN_PASSWORD || 'afterstock-admin';
  const passwordHash = await bcrypt.hash(password, 12);

  await query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
    [email, passwordHash]
  );
}

async function ensureProducts() {
  for (const product of products) {
    const productResult = await query(
      `INSERT INTO products (slug, name, category, description, price, material, fit, image, images, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         price = EXCLUDED.price,
         material = EXCLUDED.material,
         fit = EXCLUDED.fit,
         image = EXCLUDED.image,
         images = EXCLUDED.images,
         is_active = true
       RETURNING id`,
      [
        product.slug,
        product.name,
        product.category,
        product.description,
        product.price,
        product.material,
        product.fit,
        product.image,
        product.images
      ]
    );

    const productId = productResult.rows[0].id;

    for (const [size, quantity] of Object.entries(product.initialStock)) {
      const skuCode = `AS-${product.code}-${size}`.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
      const skuResult = await query(
        `INSERT INTO skus (product_id, size, color, sku_code, low_stock_threshold, reorder_lead_days)
         VALUES ($1,$2,$3,$4,3,14)
         ON CONFLICT (sku_code) DO UPDATE SET
           product_id = EXCLUDED.product_id,
           size = EXCLUDED.size,
           color = EXCLUDED.color
         RETURNING id`,
        [productId, size, product.color, skuCode]
      );

      const skuId = skuResult.rows[0].id;
      const existingUnits = await query('SELECT COUNT(*)::int AS count FROM inventory_units WHERE sku_id = $1', [skuId]);
      if (existingUnits.rows[0].count === 0) {
        for (let index = 0; index < quantity; index += 1) {
          const qrCode = makeQrCode(skuCode);
          const unitResult = await query(
            `INSERT INTO inventory_units (sku_id, qr_code, status, received_note)
             VALUES ($1,$2,'in_stock','initial seed')
             RETURNING id`,
            [skuId, qrCode]
          );
          await query(
            `INSERT INTO stock_movements (sku_id, unit_id, type, quantity, note)
             VALUES ($1,$2,'receive',1,'initial seed')`,
            [skuId, unitResult.rows[0].id]
          );
        }
      }
    }
  }
}

async function seedDatabase() {
  await ensureAdmin();
  await ensureProducts();
}

module.exports = {
  seedDatabase,
  products
};
