import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { adminDb } from './config/supabase.js';
import { api } from './routes/api.js';
import { errorHandler } from './middlewares/errors.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: env.WEB_ORIGIN, methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/v1', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }), api);
app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(errorHandler);
app.listen(env.PORT, '0.0.0.0', () => console.log(`API listening on port ${env.PORT}`));

// Expire abandoned simulated transactions. No inventory reservation exists to release.
const paymentExpiryTimer = setInterval(() => {
  void (async () => {
    try {
      const { error } = await adminDb.rpc('expire_simulated_payments', { p_limit: 100 });
      if (error) console.error('Simulated payment expiry sweep failed', { code: error.code });
    } catch {
      console.error('Simulated payment expiry sweep failed');
    }
  })();
}, 60_000);
paymentExpiryTimer.unref();
