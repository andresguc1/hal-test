import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { expressionEngine } from '../services/ExpressionEngine.js';
import { validateCriticalEnv, isGuestAllowed, isStrictEnv } from '../config/env.js';

// --- ExpressionEngine: longitud máxima de expresión ---
describe('ExpressionEngine length cap', () => {
    it('rejects expressions longer than 4000 characters in non-strict mode', () => {
        const longExpr = 'a'.repeat(4001);
        const result = expressionEngine.evaluate(longExpr, () => undefined);
        // Non-strict mode should fall back to template resolution, not throw
        expect(typeof result).toBe('string');
    });

    it('throws in strict mode when expression too long', () => {
        // '1 + 1'.repeat(1001) = 4004 chars > 4000 cap
        const longExpr = '1 + 1'.repeat(1001);
        expect(() => expressionEngine.evaluate(longExpr, () => undefined, {}, true)).toThrow(
            'Expression too long',
        );
    });

    it('evaluates short expressions normally', () => {
        const result = expressionEngine.evaluate('1 + 1', () => undefined);
        expect(result).toBe(2);
    });
});

// --- validateCriticalEnv: fail-fast on missing critical vars ---
describe('validateCriticalEnv', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
        // Restaurar variables individuales en lugar de reasignar process.env
        // (reasignar process.env no establece variables de entorno reales en Node)
        for (const key of Object.keys(process.env)) {
            if (!(key in originalEnv)) delete process.env[key];
        }
        for (const [key, value] of Object.entries(originalEnv)) {
            process.env[key] = value;
        }
    });

    afterEach(() => {
        for (const key of Object.keys(process.env)) {
            if (!(key in originalEnv)) delete process.env[key];
        }
        for (const [key, value] of Object.entries(originalEnv)) {
            process.env[key] = value;
        }
    });

    it('reports missing SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY in cloud mode', () => {
        process.env.NODE_ENV = 'production';
        process.env.HALTEST_MODE = 'cloud';
        process.env.AUTH_ENABLED = 'true';
        delete process.env.SUPABASE_URL;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;

        const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
            throw new Error('process.exit called');
        });

        expect(() => validateCriticalEnv()).toThrow('process.exit called');
        expect(exitSpy).toHaveBeenCalledWith(1);
        exitSpy.mockRestore();
    });

    it('passes when critical vars are present in production', () => {
        process.env.NODE_ENV = 'production';
        process.env.HALTEST_MODE = 'cloud';
        process.env.AUTH_ENABLED = 'true';
        process.env.SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
        process.env.HALTEST_MASTER_ENCRYPTION_KEY =
            '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

        const result = validateCriticalEnv();
        expect(result.valid).toBe(true);
    });

    it('does not exit in default dev mode without Supabase vars (pnpm dev)', () => {
        delete process.env.NODE_ENV;
        delete process.env.HALTEST_MODE;
        delete process.env.HAL_CLI_MODE;
        delete process.env.AUTH_ENABLED;
        delete process.env.DATABASE_URL;
        delete process.env.SUPABASE_URL;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;

        const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
            throw new Error('process.exit called');
        });

        const result = validateCriticalEnv();
        // En modo dev las variables de Supabase no son obligatorias:
        // no hay "missing" y, sobre todo, no hay process.exit.
        expect(result.valid).toBe(true);
        expect(result.missing).toEqual([]);
        expect(exitSpy).not.toHaveBeenCalled();
        exitSpy.mockRestore();
    });

    it('treats DATABASE_URL as strict cloud even without NODE_ENV/HALTEST_MODE', () => {
        // Servicio creado a mano en Render sin NODE_ENV/HALTEST_MODE: sin
        // esta señal, isGuestAllowed() dejaba pasar a todos como guest y
        // el JWT nunca se verificaba, también con credenciales válidas en
        // el navegador (login aparente que no autentica contra la API).
        delete process.env.NODE_ENV;
        delete process.env.HALTEST_MODE;
        delete process.env.HAL_CLI_MODE;
        delete process.env.AUTH_ENABLED;
        process.env.DATABASE_URL = 'postgres://user:pass@host/db';

        expect(isStrictEnv()).toBe(true);
        expect(isGuestAllowed()).toBe(false);

        delete process.env.DATABASE_URL;
        expect(isStrictEnv()).toBe(false);
        expect(isGuestAllowed()).toBe(true);
    });

    it('respects AUTH_ENABLED=false set after import (dynamic env read)', () => {
        // ESM imports are evaluated before dotenv.config() in app.js, so a
        // module-level capture of AUTH_ENABLED would never see the value
        // from apps/backend/.env. validateCriticalEnv must read it live.
        process.env.NODE_ENV = 'production';
        process.env.HALTEST_MODE = 'cloud';
        process.env.AUTH_ENABLED = 'false';
        delete process.env.SUPABASE_URL;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
        process.env.HALTEST_MASTER_ENCRYPTION_KEY =
            '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

        const result = validateCriticalEnv();
        expect(result.valid).toBe(true);
        expect(result.missing).not.toContain('SUPABASE_URL');
    });
});

// --- CSP connect-src: el origen de Supabase tiene que estar permitido ---
// Sin esto, el navegador bloquea login/refresh contra *.supabase.co en
// producción ("Refused to connect because it violates CSP") y no hay
// autenticación cloud posible. El origen se deriva del env al importar.
describe('CSP supabase connect origin', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
        for (const key of Object.keys(process.env)) {
            if (!(key in originalEnv)) delete process.env[key];
        }
        for (const [key, value] of Object.entries(originalEnv)) {
            process.env[key] = value;
        }
        vi.resetModules();
    });

    it('includes the exact SUPABASE_URL origin when configured', async () => {
        process.env.SUPABASE_URL = 'https://example.supabase.co/';
        delete process.env.VITE_SUPABASE_URL;
        vi.resetModules();
        const { supabaseConnectOrigins } = await import('../middlewares/security.js');
        expect(supabaseConnectOrigins).toEqual(['https://example.supabase.co']);
    });

    it('falls back to VITE_SUPABASE_URL and dedupes', async () => {
        delete process.env.SUPABASE_URL;
        process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
        vi.resetModules();
        const { supabaseConnectOrigins } = await import('../middlewares/security.js');
        expect(supabaseConnectOrigins).toEqual(['https://example.supabase.co']);
    });

    it('is empty (no wildcard) when Supabase is not configured', async () => {
        delete process.env.SUPABASE_URL;
        delete process.env.VITE_SUPABASE_URL;
        vi.resetModules();
        const { supabaseConnectOrigins } = await import('../middlewares/security.js');
        expect(supabaseConnectOrigins).toEqual([]);
    });
});
