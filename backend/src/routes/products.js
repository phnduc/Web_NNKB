import express from 'express';
import { db } from '../db.js';
import { CATEGORY_ORDER } from '../seedData.js';
import { normalizeVietnamese } from '../services/coffeeAi.js';

const router = express.Router();

router.get('/', (req, res) => {
  const all = db.prepare('SELECT * FROM Products ORDER BY Id').all();
  const category = String(req.query.category || '').trim();
  const search = String(req.query.search || '').trim();

  const categoryCounts = {};
  for (const cat of CATEGORY_ORDER) {
    categoryCounts[cat] = all.filter((p) => p.Category === cat).length;
  }

  let filtered = all;
  if (category) {
    filtered = filtered.filter((p) => p.Category.toLowerCase() === category.toLowerCase());
  }
  if (search) {
    const normQ = normalizeVietnamese(search);
    filtered = filtered.filter(
      (p) =>
        normalizeVietnamese(p.Name).includes(normQ) ||
        normalizeVietnamese(p.Category).includes(normQ) ||
        normalizeVietnamese(p.Description).includes(normQ)
    );
  }

  res.json({
    categories: CATEGORY_ORDER,
    categoryCounts,
    totalAll: all.length,
    products: filtered.map((p) => ({
      id: p.Id,
      name: p.Name,
      category: p.Category,
      description: p.Description,
      price: p.Price,
      imageUrl: p.ImageUrl
    }))
  });
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ success: false, message: 'ID sản phẩm không hợp lệ.' });
  }
  const p = db.prepare('SELECT * FROM Products WHERE Id = ?').get(id);
  if (!p) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm.' });
  }
  const related = db
    .prepare('SELECT * FROM Products WHERE Category = ? AND Id != ? ORDER BY Id LIMIT 4')
    .all(p.Category, p.Id);

  return res.json({
    product: {
      id: p.Id,
      name: p.Name,
      category: p.Category,
      description: p.Description,
      price: p.Price,
      imageUrl: p.ImageUrl
    },
    related: related.map((r) => ({
      id: r.Id,
      name: r.Name,
      category: r.Category,
      description: r.Description,
      price: r.Price,
      imageUrl: r.ImageUrl
    }))
  });
});

export default router;
