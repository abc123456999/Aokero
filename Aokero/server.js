// server.js
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import xss from "xss-clean";
import mongoSanitize from "express-mongo-sanitize";
import dotenv from "dotenv";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import Joi from "joi";

dotenv.config();

const app = express();

// 安全 header
app.use(helmet({
  crossOriginResourcePolicy: false,
}));

// CORS 白名單
const allowedOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:5500",
  "http://localhost:5173",
  "http://localhost:8080",
  "https://你的正式網域"
];
app.use(cors({
  origin: function (origin, cb) {
    if (!origin) return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error("Not allowed by CORS"));
  },
  credentials: true
}));

// 防 XSS
app.use(xss());

// 防特殊key
app.use(mongoSanitize());

// JSON limit
app.use(express.json({ limit: "200kb" }));

// 全域限流
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 800,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api", apiLimiter);

// 登入特別限流
const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { message: "Too many login attempts, please try again later." }
});

const JWT_SECRET = process.env.JWT_SECRET || "CHANGE_THIS_TO_A_LONG_RANDOM_STRING_32+CHARS";
let db;

// 初始化 DB
(async () => {
  db = await open({
    filename: "./db.sqlite",
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      first_name TEXT,
      last_name TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      order_count INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL,
      category TEXT,
      image_url TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      qty INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, product_id)
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      percent REAL NOT NULL,
      min_amount REAL DEFAULT 0,
      applies_to TEXT NOT NULL DEFAULT 'all',
      once_per_user INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      total REAL NOT NULL,
      discount_percent REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      final_total REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      shipping_method TEXT,
      shipping_address TEXT,
      contact_name TEXT,
      contact_phone TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      price REAL NOT NULL
    );
  `);

  // 預設 admin
  const admin = await db.get("SELECT * FROM users WHERE email = ?", "admin@shop.local");
  if (!admin) {
    const hash = await bcrypt.hash("admin123", 10);
    await db.run(
      "INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES (?,?,?,?,?)",
      "admin@shop.local",
      hash,
      "Shop",
      "Admin",
      "admin"
    );
    console.log("Default admin: admin@shop.local / admin123");
  }

  // 預設折扣
  const d = await db.get("SELECT * FROM discounts WHERE name = '滿300打9折'");
  if (!d) {
    await db.run(`
      INSERT INTO discounts (name, type, percent, min_amount, applies_to)
      VALUES ('滿300打9折', 'threshold', 0.1, 300, 'all')
    `);
  }
})();

// middleware 驗證
function authRequired(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ message: "No token" });
  const token = auth.split(" ")[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid token" });
  }
}
function adminRequired(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin only" });
  }
  console.log("ADMIN:", req.user.email, "→", req.method, req.originalUrl, "@", new Date().toISOString());
  next();
}

// ===== AUTH =====
const registerSchema = Joi.object({
  email: Joi.string().email().max(120).required(),
  password: Joi.string().min(6).max(64).required(),
  first_name: Joi.string().max(50).allow("", null),
  last_name: Joi.string().max(50).allow("", null),
  verify_code: Joi.string().max(10).allow("", null),
  expected_code: Joi.string().max(10).allow("", null),
});

app.post("/api/auth/register", async (req, res) => {
  const { error, value } = registerSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  const { email, password, first_name, last_name, verify_code, expected_code } = value;
  if (expected_code && verify_code && expected_code !== verify_code) {
    return res.status(400).json({ message: "驗證碼錯誤" });
  }
  const exists = await db.get("SELECT id FROM users WHERE email = ?", email);
  if (exists) return res.status(400).json({ message: "這個 email 已經註冊過" });

  const hash = await bcrypt.hash(password, 10);
  await db.run(
    "INSERT INTO users (email, password_hash, first_name, last_name) VALUES (?,?,?,?)",
    email, hash, first_name || "", last_name || ""
  );
  res.json({ message: "registered" });
});

app.post("/api/auth/login", loginLimiter, async (req, res) => {
  const loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
  });
  const { error, value } = loginSchema.validate(req.body);
  if (error) return res.status(400).json({ message: "格式不正確" });

  const { email, password } = value;
  const user = await db.get("SELECT * FROM users WHERE email = ?", email);
  if (!user) return res.status(400).json({ message: "帳號或密碼錯誤" });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(400).json({ message: "帳號或密碼錯誤" });

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      order_count: user.order_count
    }
  });
});

app.get("/api/me", authRequired, async (req, res) => {
  const me = await db.get("SELECT id,email,role,first_name,last_name,order_count FROM users WHERE id = ?", req.user.id);
  res.json(me);
});

// ===== PRODUCTS =====
app.get("/api/products", async (req, res) => {
  const rows = await db.all("SELECT * FROM products WHERE is_active = 1 ORDER BY created_at DESC");
  res.json(rows);
});

const productSchema = Joi.object({
  name: Joi.string().max(160).required(),
  description: Joi.string().allow("", null),
  price: Joi.number().min(0).required(),
  category: Joi.string().max(80).allow("", null),
  image_url: Joi.string().max(500).allow("", null),
  is_active: Joi.number().valid(0,1).default(1),
});

app.post("/api/products", authRequired, adminRequired, async (req, res) => {
  const { error, value } = productSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });
  const { name, description, price, category, image_url, is_active } = value;
  const r = await db.run(
    "INSERT INTO products (name, description, price, category, image_url, is_active) VALUES (?,?,?,?,?,?)",
    name, description || "", price, category || "", image_url || "", is_active
  );
  res.json({ id: r.lastID });
});

app.put("/api/products/:id", authRequired, adminRequired, async (req, res) => {
  const id = req.params.id;
  const old = await db.get("SELECT * FROM products WHERE id = ?", id);
  if (!old) return res.status(404).json({ message: "not found" });

  const { error, value } = productSchema.validate(req.body, { allowUnknown: true });
  if (error) return res.status(400).json({ message: error.details[0].message });

  await db.run(`
    UPDATE products SET
      name = ?,
      description = ?,
      price = ?,
      category = ?,
      image_url = ?,
      is_active = ?
    WHERE id = ?
  `,
    value.name ?? old.name,
    value.description ?? old.description,
    value.price ?? old.price,
    value.category ?? old.category,
    value.image_url ?? old.image_url,
    typeof value.is_active === "number" ? value.is_active : old.is_active,
    id
  );
  res.json({ message: "updated" });
});

// ===== DISCOUNTS =====
const discountSchema = Joi.object({
  name: Joi.string().max(120).required(),
  type: Joi.string().valid("threshold", "first_order").required(),
  percent: Joi.number().min(0).max(1).required(),
  min_amount: Joi.number().min(0).default(0),
  applies_to: Joi.string().valid("all", "member", "guest").default("all"),
  once_per_user: Joi.number().valid(0,1).default(0),
  active: Joi.number().valid(0,1).default(1),
});

app.get("/api/discounts", authRequired, adminRequired, async (req, res) => {
  const rows = await db.all("SELECT * FROM discounts ORDER BY created_at DESC");
  res.json(rows);
});

app.post("/api/discounts", authRequired, adminRequired, async (req, res) => {
  const { error, value } = discountSchema.validate(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });
  if (value.percent <= 0 || value.percent >= 1) {
    return res.status(400).json({ message: "折扣必須在 0~1 之間，如 0.1 = 九折" });
  }
  const r = await db.run(`
    INSERT INTO discounts (name, type, percent, min_amount, applies_to, once_per_user, active)
    VALUES (?,?,?,?,?,?,?)
  `, value.name, value.type, value.percent, value.min_amount, value.applies_to, value.once_per_user, value.active);
  res.json({ id: r.lastID });
});

app.put("/api/discounts/:id", authRequired, adminRequired, async (req, res) => {
  const id = req.params.id;
  const old = await db.get("SELECT * FROM discounts WHERE id = ?", id);
  if (!old) return res.status(404).json({ message: "not found" });
  const { error, value } = discountSchema.validate(req.body, { allowUnknown: true });
  if (error) return res.status(400).json({ message: error.details[0].message });
  await db.run(`
    UPDATE discounts SET
      name = ?,
      type = ?,
      percent = ?,
      min_amount = ?,
      applies_to = ?,
      once_per_user = ?,
      active = ?
    WHERE id = ?
  `,
    value.name ?? old.name,
    value.type ?? old.type,
    value.percent ?? old.percent,
    value.min_amount ?? old.min_amount,
    value.applies_to ?? old.applies_to,
    typeof value.once_per_user === "number" ? value.once_per_user : old.once_per_user,
    typeof value.active === "number" ? value.active : old.active,
    id
  );
  res.json({ message: "updated" });
});

app.delete("/api/discounts/:id", authRequired, adminRequired, async (req, res) => {
  const id = req.params.id;
  await db.run("DELETE FROM discounts WHERE id = ?", id);
  res.json({ message: "deleted" });
});

// 算最佳折扣
async function calculateBestDiscount({ user, amount, isGuest }) {
  const rules = await db.all("SELECT * FROM discounts WHERE active = 1");
  let best = { percent: 0, rule: null };

  for (const r of rules) {
    if (r.applies_to === "member" && isGuest) continue;
    if (r.applies_to === "guest" && !isGuest) continue;

    if (r.type === "threshold") {
      if (amount >= r.min_amount) {
        if (r.percent > best.percent) best = { percent: r.percent, rule: r };
      }
    } else if (r.type === "first_order") {
      if (!isGuest && user && user.order_count === 0) {
        if (r.percent > best.percent) best = { percent: r.percent, rule: r };
      }
    }
  }
  return best;
}

// ===== CART =====
app.get("/api/cart", authRequired, async (req, res) => {
  const rows = await db.all(`
    SELECT c.product_id, c.qty, p.name, p.price, p.image_url, p.category
    FROM cart_items c
    JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ?
  `, req.user.id);
  res.json(rows);
});

app.post("/api/cart/add", authRequired, async (req, res) => {
  const { product_id, qty = 1 } = req.body;
  const exist = await db.get("SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?", req.user.id, product_id);
  if (exist) {
    await db.run("UPDATE cart_items SET qty = qty + ? WHERE id = ?", qty, exist.id);
  } else {
    await db.run("INSERT INTO cart_items (user_id, product_id, qty) VALUES (?,?,?)", req.user.id, product_id, qty);
  }
  res.json({ message: "added" });
});

app.put("/api/cart/item/:pid", authRequired, async (req, res) => {
  const pid = req.params.pid;
  const { qty } = req.body;
  if (qty <= 0) {
    await db.run("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?", req.user.id, pid);
  } else {
    await db.run("UPDATE cart_items SET qty = ? WHERE user_id = ? AND product_id = ?", qty, req.user.id, pid);
  }
  res.json({ message: "updated" });
});

app.delete("/api/cart/item/:pid", authRequired, async (req, res) => {
  const pid = req.params.pid;
  await db.run("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?", req.user.id, pid);
  res.json({ message: "deleted" });
});

app.post("/api/cart/merge", authRequired, async (req, res) => {
  const { items = [] } = req.body;
  for (const it of items) {
    const e = await db.get("SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?", req.user.id, it.product_id);
    if (e) {
      await db.run("UPDATE cart_items SET qty = qty + ? WHERE id = ?", it.qty, e.id);
    } else {
      await db.run("INSERT INTO cart_items (user_id, product_id, qty) VALUES (?,?,?)", req.user.id, it.product_id, it.qty);
    }
  }
  res.json({ message: "merged" });
});

// ===== CHECKOUT 會員 =====
app.post("/api/orders/checkout", authRequired, async (req, res) => {
  const { shipping_method, shipping_address, contact_name, contact_phone } = req.body;
  const cart = await db.all(`
    SELECT c.product_id, c.qty, p.price
    FROM cart_items c
    JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ?
  `, req.user.id);
  if (cart.length === 0) return res.status(400).json({ message: "購物車是空的" });

  const user = await db.get("SELECT * FROM users WHERE id = ?", req.user.id);
  const amount = cart.reduce((s, item) => s + item.qty * item.price, 0);

  const best = await calculateBestDiscount({ user, amount, isGuest: false });
  const discountAmount = amount * best.percent;
  const finalTotal = amount - discountAmount;

  const r = await db.run(`
    INSERT INTO orders (user_id, total, discount_percent, discount_amount, final_total,
      shipping_method, shipping_address, contact_name, contact_phone, status)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `,
    req.user.id,
    amount,
    best.percent,
    discountAmount,
    finalTotal,
    shipping_method || "",
    shipping_address || "",
    contact_name || "",
    contact_phone || "",
    "pending"
  );
  const orderId = r.lastID;

  for (const item of cart) {
    await db.run(`
      INSERT INTO order_items (order_id, product_id, qty, price)
      VALUES (?,?,?,?)
    `, orderId, item.product_id, item.qty, item.price);
  }

  await db.run("DELETE FROM cart_items WHERE user_id = ?", req.user.id);
  await db.run("UPDATE users SET order_count = order_count + 1 WHERE id = ?", req.user.id);

  res.json({
    order_id: orderId,
    amount,
    discount_percent: best.percent,
    discount_amount: discountAmount,
    final_total: finalTotal,
    pay_url: `/payment.html?order_id=${orderId}&amount=${finalTotal}`
  });
});

// ===== CHECKOUT 訪客 =====
app.post("/api/orders/checkout-guest", async (req, res) => {
  const { items = [], shipping_method, shipping_address, contact_name, contact_phone } = req.body;
  if (!items.length) return res.status(400).json({ message: "購物車是空的" });

  let amount = 0;
  for (const it of items) {
    const p = await db.get("SELECT price FROM products WHERE id = ?", it.product_id);
    if (!p) continue;
    amount += p.price * it.qty;
  }

  const best = await calculateBestDiscount({ user: null, amount, isGuest: true });
  const discountAmount = amount * best.percent;
  const finalTotal = amount - discountAmount;

  const r = await db.run(`
    INSERT INTO orders (user_id, total, discount_percent, discount_amount, final_total,
      shipping_method, shipping_address, contact_name, contact_phone, status)
    VALUES (NULL,?,?,?,?,?,?,?,?,?)
  `,
    amount, best.percent, discountAmount, finalTotal,
    shipping_method || "", shipping_address || "", contact_name || "", contact_phone || "", "pending"
  );
  const orderId = r.lastID;

  for (const it of items) {
    const p = await db.get("SELECT price FROM products WHERE id = ?", it.product_id);
    if (!p) continue;
    await db.run(`
      INSERT INTO order_items (order_id, product_id, qty, price)
      VALUES (?,?,?,?)
    `, orderId, it.product_id, it.qty, p.price);
  }

  res.json({
    order_id: orderId,
    amount,
    discount_percent: best.percent,
    discount_amount: discountAmount,
    final_total: finalTotal,
    pay_url: `/payment.html?order_id=${orderId}&amount=${finalTotal}`
  });
});

// ===== ORDERS ADMIN =====
app.get("/api/orders", authRequired, adminRequired, async (req, res) => {
  const rows = await db.all("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200");
  res.json(rows);
});

app.get("/api/orders/:id", authRequired, adminRequired, async (req, res) => {
  const id = req.params.id;
  const o = await db.get("SELECT * FROM orders WHERE id = ?", id);
  const items = await db.all("SELECT * FROM order_items WHERE order_id = ?", id);
  res.json({ order: o, items });
});

// 啟動
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("server on http://localhost:" + PORT);
});
