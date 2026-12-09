// config/env.js
// Validación de variables de entorno críticas al arranque.
//
// Semántica de modos:
// - Local/dev (default: `pnpm dev`, tests, CLI): NO se exige Supabase.
//   Sin credenciales se avisa y la app corre en modo invitado. Nada de
//   process.exit: un `pnpm dev` en una máquina nueva debe arrancar.
// - Cloud/producción (NODE_ENV=production, HALTEST_MODE=cloud|staging, o
//   DATABASE_URL presente — lo que fijan render.yaml y docker-compose.yml):
//   fail-fast.
//   Sin SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY no se arranca, para no
//   servir auth silenciosamente degradado como "invitado".
// - AUTH_ENABLED=false (explícito en apps/backend/.env): invitado siempre,
//   igual que HALTEST_MODE=local / HAL_CLI_MODE=true.
//
// Todo se lee de process.env dentro de cada función (nunca capturado al
// importar el módulo): en ESM los imports se evalúan antes de que
// dotenv.config() cargue el .env, así que una constante a nivel de módulo
// nunca vería AUTH_ENABLED=false definido solo en el archivo .env.

// Cloud/prod: único modo donde faltan secretos hacen process.exit(1).
// DATABASE_URL presente también cuenta como desplegado: es la misma
// señal que database/index.js usa para elegir PostgreSQL, y cubre el
// caso de un servicio creado a mano en Render sin NODE_ENV/HALTEST_MODE
// (si no, auth quedaría en bypass guest permanente en producción).
export const isStrictEnv = () =>
    process.env.NODE_ENV === 'production' ||
    process.env.HALTEST_MODE === 'cloud' ||
    process.env.HALTEST_MODE === 'staging' ||
    Boolean(process.env.DATABASE_URL);

// Local/CLI/invitado explícito, o simplemente "no es modo estricto":
// en cualquiera de estos casos el acceso invitado está permitido.
export const isGuestAllowed = () =>
    process.env.AUTH_ENABLED === 'false' ||
    process.env.HALTEST_MODE === 'local' ||
    process.env.HAL_CLI_MODE === 'true' ||
    !isStrictEnv();

/**
 * Validate critical environment variables.
 * Reads process.env dynamically on each call so tests (y dotenv) pueden
 * fijar variables antes de invocarla.
 * Returns { valid: boolean, missing: string[] }.
 * In strict (cloud/production) mode, exits the process when required
 * variables are absent.
 */
export const validateCriticalEnv = () => {
    const isProduction = process.env.NODE_ENV === 'production';
    const strict = isStrictEnv();
    const authDisabled = process.env.AUTH_ENABLED === 'false';

    const missing = [];

    // --- Cloud / production: Supabase credentials are mandatory for real auth ---
    if (strict && !authDisabled) {
        if (!process.env.SUPABASE_URL) missing.push('SUPABASE_URL');
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    }

    // --- Production: master encryption key for KeyVault must be persisted ---
    if (isProduction && !process.env.HALTEST_MASTER_ENCRYPTION_KEY) {
        missing.push('HALTEST_MASTER_ENCRYPTION_KEY');
    }

    if (missing.length > 0) {
        const msg = `[ENV] Missing critical environment variables: ${missing.join(', ')}`;
        console.error(msg);
        if (strict) {
            console.error('[ENV] Refusing to start in production/cloud without required secrets.');
            process.exit(1);
        }
        console.warn(
            '[ENV] Running in dev/local mode with missing variables (guest mode applies).',
        );
        return { valid: false, missing };
    }
    console.log('[ENV] Critical environment variables validated.');
    return { valid: true, missing: [] };
};
