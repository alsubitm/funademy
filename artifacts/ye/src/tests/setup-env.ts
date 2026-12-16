/**
 * Runs in each test worker BEFORE any test file is imported, so that
 * `@/lib/db` instantiates its PrismaClient against the isolated test DB.
 */
import { testDbUrl } from './test-db';

// testDbUrl() fails closed unless the resolved URL targets the ye_test DB.
process.env.DATABASE_URL = testDbUrl();
process.env.PAYMENT_SANDBOX = '1';
// Isolated tests must not inherit deployment mode; production cases opt in explicitly.
Object.assign(process.env, { NODE_ENV: 'test' });
delete process.env.REPLIT_DEPLOYMENT;
process.env.REPLIT_ENVIRONMENT = 'development';

// Provider secrets must NEVER reach test workers: with the live-by-presence
// pattern (payments, SMS) a present key makes library code call the REAL
// provider. Suites that exercise provider paths re-set a fake key per test
// via vi.stubEnv and mock fetch (see sms-authentica.test.ts).
// (Incident 2026-08-12: family-account tests delivered real SMS to random
// phone numbers once AUTHENTICA_API_KEY was added to the workspace.)
// NELC_LRS_* stay untouched: sending is gated by outboxActive()/NELC_LIVE,
// and the opt-in live spec reads the real staging creds deliberately.
// OTP SMS spend caps (src/lib/otp.ts) live in shared rate windows that persist
// across runs in ye_test, and route handlers called without X-Forwarded-For
// share the 'unknown' IP bucket. Raise them for the suite; otp-abuse-caps
// stubs the real defaults/small values and resets its own windows.
process.env.OTP_DAILY_CAP = '1000000';
process.env.OTP_IP_HOURLY_CAP = '1000000';
process.env.OTP_IP_DAILY_CAP = '1000000';
delete process.env.TRUSTED_PROXY_HOPS;
delete process.env.TABBY_SECRET_KEY;
delete process.env.TABBY_PUBLIC_KEY;
delete process.env.TABBY_MERCHANT_CODE;
delete process.env.TRUSTED_PROXY_IPS;
delete process.env.AUTHENTICA_API_KEY;
delete process.env.MOYASAR_SECRET_KEY;
delete process.env.TAMARA_API_TOKEN;
delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
delete process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
