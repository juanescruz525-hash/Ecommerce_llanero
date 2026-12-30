import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  PAYMENT_SIMULATOR_TEST_MODE: z.enum(['true', 'false']).default('false'),
  PAYMENT_SIMULATOR_DEFAULT_RESULT: z.enum(['approved','rejected','cancelled','expired','pending']).default('approved'),
});
export const env = schema.parse(process.env);
