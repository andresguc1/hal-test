import { supabase } from '../services/supabaseClient.js';
import { User } from '../database/init.js';
import { isGuestAllowed } from '../config/env.js';

/**
 * Authentication middleware.
 *
 * Guest access is granted in local/dev mode (the default for `pnpm dev`),
 * CLI mode (HAL_CLI_MODE=true / HALTEST_MODE=local), or when auth is
 * explicitly disabled (AUTH_ENABLED=false). In strict cloud/production
 * mode (see config/env.js: isStrictEnv) a valid Supabase JWT is required
 * and there is no guest fallback. VITE_* variables are never consulted
 * here: they belong to the frontend build only.
 *
 * Mode is evaluated per-request via isGuestAllowed(): capturing it in
 * module-level constants would miss values loaded from .env by dotenv,
 * which runs after this module is imported.
 */

/**
 * Middleware to verify Supabase JWT token from Authorization header
 */
export const authenticated = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

    // Local / CLI / dev mode: guest access, no Supabase required.
    if (isGuestAllowed()) {
        req.user = { id: 'guest-user', email: 'guest@haltest.dev', role: 'guest' };
        return next();
    }

    // Cloud / production mode: Supabase credentials are mandatory.
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return res.status(503).json({
            success: false,
            error: 'Authentication service not configured',
        });
    }

    // No token provided → deny (no guest fallback in strict cloud/prod mode).
    if (!token) {
        return res.status(401).json({
            success: false,
            error: 'Authorization token required',
        });
    }

    try {
        const {
            data: { user },
            error,
        } = await supabase.auth.getUser(token);

        if (error || !user) {
            return res.status(401).json({ success: false, error: 'Invalid or expired token' });
        }

        // Ensure user is mirrored in local SQLite database
        await User.findOrCreate({
            where: { id: user.id },
            defaults: {
                email: user.email,
                name: user.user_metadata?.full_name || user.email.split('@')[0],
                role: 'user',
            },
        });

        // Attach user to request object
        req.user = user;
        next();
    } catch (err) {
        console.error('[AUTH] Auth Middleware Error:', err.message);
        return res.status(503).json({
            success: false,
            error: 'Authentication service unavailable',
        });
    }
};
