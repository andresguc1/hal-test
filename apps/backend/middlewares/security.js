// middlewares/security.js

import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

// -------------------------------------------------------------
// 1. HELMET: Configuración de Cabeceras de Seguridad
// -------------------------------------------------------------
// El frontend se conecta directo a Supabase (auth/rest/realtime) desde el
// navegador, así que su origen exacto tiene que estar en connect-src. Se
// deriva de SUPABASE_URL (backend; obligatoria en cloud estricto) en vez
// de reabrir el comodín https: que la auditoría cerró. Nunca se lee
// VITE_SUPABASE_URL acá: las VITE_* son del build del frontend y el
// chequeo estático prohíbe consultarlas en el servidor. Sin SUPABASE_URL,
// connect-src queda solo con 'self'/ws/wss/blob (local/dev).
export const supabaseConnectOrigins = (() => {
    try {
        return process.env.SUPABASE_URL ? [new URL(process.env.SUPABASE_URL).origin] : [];
    } catch {
        return [];
    }
})();
/**
 * Middleware de Helmet para configurar cabeceras HTTP de seguridad.
 * Ayuda a prevenir ataques como XSS, inyección de scripts, y clics secuestrados.
 * * NOTA: La Content Security Policy (CSP) es compleja. Para Hal-Test, la mantenemos
 * en una configuración base, pero podría necesitar ajustes.
 */
export const helmetMiddleware = helmet({
    // Deshabilitar el encabezado 'X-Powered-By'
    hidePoweredBy: true,

    // Configuración básica de CSP para permitir recursos de origen propio y Playwright
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            // Sin 'unsafe-inline': el único script inline permitido es el de
            // inicialización de tema de apps/frontend/index.html, por hash.
            // Si ese script cambia, hay que recalcular el hash (sha256 del
            // contenido exacto entre <script> y </script>) o el navegador lo
            // bloqueará en producción.
            scriptSrc: ["'self'", "'sha256-STwv9e9FGFUmc8IIS/itydxBgGZtekm1Ke4FtDXeRvI='"],
            styleSrc: [
                "'self'",
                "'unsafe-inline'",
                'https://rsms.me',
                'https://fonts.googleapis.com',
            ],
            fontSrc: ["'self'", 'https://rsms.me', 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
            // Conectar a Playwright o a otros servicios. Sin comodines http://https:// abiertos;
            // solo el origen exacto de Supabase (arriba) además de 'self'/ws/wss/blob.
            connectSrc: ["'self'", 'ws:', 'wss:', 'blob:', ...supabaseConnectOrigins],
            mediaSrc: ["'self'", 'blob:', 'http:', 'https:'],
        },
    },
    // Required to allow cross-origin asset loading (like videos from backend to frontend)
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Deshabilitamos HSTS para evitar redirigir a HTTPS localmente
    hsts: false,
});
// -------------------------------------------------------------
// 2. RATE LIMITING: Limitación de Solicitudes
// -------------------------------------------------------------
/**
 * Middleware de Rate Limiting (Limitación de Tasa) para prevenir ataques de fuerza bruta
 * y de denegación de servicio (DoS) por uso excesivo.
 * * Se configura para 100 solicitudes por ventana de 15 minutos por IP.
 */
export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 2000, // Relaxed limit for dev (was 100)
    standardHeaders: true, // Incluye cabeceras `RateLimit-*`
    legacyHeaders: false, // Deshabilita cabeceras `X-RateLimit-*`
    message: async (req, res) => {
        // Mensaje de respuesta cuando se excede el límite
        res.status(429).json({
            success: false,
            error: 'Demasiadas solicitudes desde esta IP, por favor intente de nuevo después de 15 minutos.',
        });
    },
});

// -------------------------------------------------------------
// EXPORTACIONES CONDICIONALES
// -------------------------------------------------------------

// Si Hal-Test tuviera una ruta de ejecución pesada (ej: /api/run-test)
export const heavyTaskLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 60 minutos
    max: 10, // Solo 10 ejecuciones por hora
    message: async (req, res) => {
        res.status(429).json({
            success: false,
            error: 'Límite de ejecución de pruebas excedido. Espere una hora.',
        });
    },
});
