import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

/**
 * Regression: GET /app/ used to 302-redirect to itself forever
 * (ERR_TOO_MANY_REDIRECTS in production). Cause: app.get('/app') matched
 * '/app/' too (Express non-strict routing) and unconditionally redirected
 * to '/app/', shadowing the SPA fallback. express.static already handles
 * the bare /app -> /app/ directory redirect.
 */
describe('app static routes', () => {
    it('GET /app/ serves the SPA instead of redirecting to itself', async () => {
        const res = await request(app).get('/app/');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<html');
    });

    it('GET /app does not loop (redirects at most once, to /app/)', async () => {
        const res = await request(app).get('/app');
        // Either serve-static's 301 to /app/ or a direct 200 are fine;
        // what must never happen is a redirect back to /app or /app/ -> /app/.
        if (res.status >= 300 && res.status < 400) {
            expect(res.headers.location).toBe('/app/');
        } else {
            expect(res.status).toBe(200);
        }
    });

    it('GET /app/<deep-link> falls back to the SPA index', async () => {
        const res = await request(app).get('/app/editor');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<html');
    });

    it('GET / still serves the landing page', async () => {
        const res = await request(app).get('/');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<html');
    });
});
