import express from 'express';
import { aiRateLimiter } from '../security/rateLimit.js';
import { askCoffeeAi } from '../services/coffeeAi.js';

export default function createAiRouter(io) {
  const router = express.Router();

  router.post('/ask', aiRateLimiter, async (req, res) => {
    const message = String(req.body?.message || '');
    const result = await askCoffeeAi(message, req, io);
    return res.json(result);
  });

  return router;
}
