import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '.env') });

import express from 'express';
import cors from 'cors';
import fs from 'fs';
import { createServer } from 'http';
import { storageCleanupService } from './services/StorageCleanupService.js';
import { browserService } from './services/browser.service.js';
import { doctorService } from './services/DoctorService.js';
import { STORAGE_DIR, PUBLIC_DIR } from './config/paths.js';
import { migrateStorageIfNecessary } from './config/migrateStorage.js';
import { validateCriticalEnv } from './config/env.js';

// Migrate legacy storage data before touching DB
migrateStorageIfNecessary();

import { init as initSocket } from './socket.js';
import { yjsServer } from './services/collaboration/YjsServer.js';

// Express Modules and Middlewares
import { apiLimiter, helmetMiddleware } from './middlewares/security.js';
import { developmentLogger, productionLogger, createRequestLogger } from './middlewares/logger.js';
import errorHandler from './middlewares/errorHandler.js';
import i18n, { middleware as i18nMiddleware } from './config/i18n.js';
import { authenticated } from './middlewares/auth.middleware.js';
import cookieParser from 'cookie-parser';

// Swagger Documentation
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './swagger/swaggerConfig.js';

// Route Modules
import apiRouter from './routes/api.router.js';
import mockRouter from './routes/mock.router.js';
import projectRouter from './routes/project.router.js';
import aiRouter from './routes/ai.routes.js';
import keysRouter from './routes/keys.routes.js';
import historyRouter from './routes/history.router.js';
import storageRouter from './routes/storage.router.js';
import safetyGateRouter from './routes/safetyGate.router.js';

// Database
import { initDb } from './database/init.js';
import { bootstrapBuiltinPlugins } from './core/pluginBootstrap.js';
import { pluginManager } from './core/PluginManager.js';

const app = express();
const server = createServer(app);
const PORT = process.env.PORT || 2001;

initSocket(server);

// Initialize Yjs collaboration server (runs on /collab/:flowId via HTTP upgrade)
if (process.env.COLLAB_ENABLED !== 'false') {
    yjsServer.init(server, {
        storagePath: path.join(STORAGE_DIR, 'yjs-docs'),
    });
}

// --- 1. SECURITY & CONFIG MIDDLEWARES ---
app.set('trust proxy', 1);
app.use(helmetMiddleware);
app.use(cookieParser());
app.use(i18nMiddleware.handle(i18n));

const getAllowedOrigins = () => {
    const envOrigins = process.env.ALLOWED_ORIGINS;
    if (envOrigins) {
        return envOrigins.split(',');
    }
    return [
        'http://localhost:3000',
        'http://localhost:5173',
        'http://localhost:2001',
        'https://haltest.com',
        'https://hal-test-backend.onrender.com',
    ];
};

const isOriginAllowed = (origin) => {
    if (!origin) return true;
    const origins = getAllowedOrigins();
    if (origins.some((allowed) => origin === allowed.trim())) return true;
    return isLocalOrPrivateOrigin(origin);
};

/**
 * Validates if the origin is a local host, local domain, or private LAN IP address.
 */
const isLocalOrPrivateOrigin = (origin) => {
    if (!origin) return true;

    // In production, never blindly accept private/LAN origins (DNS rebinding / LAN attack surface).
    if (process.env.NODE_ENV === 'production') return false;

    // Check localhost, 127.0.0.1, ::1
    if (origin.includes('localhost') || origin.includes('127.0.0.1') || origin.includes('::1')) {
        return true;
    }

    // Regex for private network IPs:
    // 10.x.x.x, 192.168.x.x, 172.16.x.x to 172.31.x.x
    const privateIpRegex =
        /^https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?$/;
    if (privateIpRegex.test(origin)) {
        return true;
    }

    // Regex for mDNS local domains (e.g. mymac.local)
    const localDomainRegex = /^https?:\/\/[a-zA-Z0-9-]+\.local(?::\d+)?$/;
    if (localDomainRegex.test(origin)) {
        return true;
    }

    return false;
};

// --- STATIC STORAGE (served before the global CORS guard) ---
// Traces/videos stored here must be fetchable by the hosted Playwright trace
// viewer (https://trace.playwright.dev), so storage gets its own CORS policy
// instead of the strict API one. Add more viewers via TRACE_VIEWER_ORIGINS.
const traceViewerOrigins = (process.env.TRACE_VIEWER_ORIGINS || 'https://trace.playwright.dev')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const storageCors = (req, res, next) => {
    const origin = req.headers.origin;
    const allowed = !origin || isOriginAllowed(origin) || traceViewerOrigins.includes(origin);

    // A hosted HTTPS viewer (trace.playwright.dev) fetching a local resource is
    // subject to Chrome's Private Network Access rules: this header must be
    // present on the preflight response or the browser blocks the request.
    if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }

    if (req.method === 'OPTIONS') {
        if (allowed && origin) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
            res.setHeader(
                'Access-Control-Allow-Headers',
                req.headers['access-control-request-headers'] || '*',
            );
            res.setHeader('Access-Control-Max-Age', '86400');
        }
        res.setHeader('Vary', 'Origin');
        return res.status(204).end();
    }

    if (allowed && origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }
    // Always allow embedding the resource cross-origin (needed by the viewer).
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
};

const staticOptions = {
    setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
};
app.use('/storage', storageCors, express.static(STORAGE_DIR, staticOptions));
app.use('/api/storage', storageCors, express.static(STORAGE_DIR, staticOptions));

// --- BUNDLED PLAYWRIGHT TRACE VIEWER (same-origin) ---
// Serving the viewer that ships with playwright-core from our own origin lets it
// load traces via ?trace=<url> without any cross-origin / Private Network Access
// / permission prompts (viewer origin === trace origin).
const require = createRequire(import.meta.url);
let bundledTraceViewerDir = null;
try {
    const playwrightPkg = require.resolve('playwright/package.json');
    const candidate = path.join(
        path.dirname(playwrightPkg),
        '..',
        'playwright-core',
        'lib',
        'vite',
        'traceViewer',
    );
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
        bundledTraceViewerDir = candidate;
    }
} catch {
    // Playwright not installed — the hosted viewer stays as the only option.
}

if (bundledTraceViewerDir) {
    const viewerHeaders = (res) => {
        // Override helmet defaults so the viewer can render and be embedded by
        // the (cross-origin) frontend.
        res.removeHeader('X-Frame-Options');
        res.setHeader(
            'Content-Security-Policy',
            "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors *",
        );
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Vary', 'Origin');
    };
    app.use(
        '/trace-viewer',
        (req, res, next) => {
            viewerHeaders(res);
            next();
        },
        express.static(bundledTraceViewerDir, {
            setHeaders: viewerHeaders,
            extensions: ['html'],
        }),
    );
    console.log(`[TraceViewer] Serving bundled viewer from ${bundledTraceViewerDir}`);
}

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin) return callback(null, true);

            if (isOriginAllowed(origin)) {
                callback(null, true);
            } else {
                console.warn(`[CORS Blocked] Origin: ${origin}`);
                callback(new Error('Not allowed by CORS'));
            }
        },
        methods: ['GET', 'POST', 'PUT', 'DELETE'],
    }),
);

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate Limiter
app.use('/api', apiLimiter);

// Request Logger (Structured)
app.use(createRequestLogger);

// --- 3. SWAGGER DOCUMENTATION ---
app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
        explorer: true,
        customSiteTitle: 'HaltTest API Documentation',
    }),
);

// --- 4. LOGGERS ---
if (process.env.NODE_ENV === 'production') {
    app.use(productionLogger());
} else {
    app.use(developmentLogger());
}

// --- 5. ROUTE MOUNTING ---

// Load release metadata at startup
let releaseMetadata = null;
try {
    const metadataPath = path.join(PUBLIC_DIR, 'RELEASE_METADATA.json');
    if (fs.existsSync(metadataPath)) {
        releaseMetadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
    }
} catch (e) {
    console.warn('[INIT] Could not load release metadata:', e.message);
}

// Public Status Route
app.get('/api/status', (req, res) => {
    const collabEnabled = process.env.COLLAB_ENABLED !== 'false';
    const version = releaseMetadata?.version || '1.0.0-NO-MCP';
    const git = releaseMetadata?.git || {};
    const buildId = releaseMetadata?.buildId || 'unknown';

    res.json({
        status: 'ok',
        message: 'HaltTest API is up and running 🚀',
        version,
        git: {
            commit: git.commit,
            shortCommit: git.shortCommit,
            branch: git.branch,
            tag: git.tag,
            isDirty: git.isDirty,
            commitDate: git.commitDate,
        },
        buildId,
        mode: process.env.HALTEST_MODE || 'cloud',
        auth_enabled: process.env.AUTH_ENABLED !== 'false',
        collaboration_enabled: collabEnabled,
        collaboration_stats: collabEnabled ? yjsServer.getStats() : null,
        timestamp: new Date().toISOString(),
        releaseTimestamp: releaseMetadata?.timestamp,
    });
});

// Public Browser/OS Compatibility Doctor (detects missing or incompatible Playwright/browsers)
app.get('/api/doctor', (req, res) => {
    const report = doctorService.check();
    res.status(200).json(report);
});

// Prometheus Metrics Endpoint
import { metricsCollector } from './services/metrics.js';
app.get('/metrics', (req, res) => {
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metricsCollector.formatPrometheus());
});

// Health Check Endpoint (more detailed)
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: {
            heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB',
            heapTotal: Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + ' MB',
            rss: Math.round(process.memoryUsage().rss / 1024 / 1024) + ' MB',
        },
        version: releaseMetadata?.version || 'unknown',
        commit: releaseMetadata?.git?.shortCommit || 'unknown',
    });
});

// Protected API Routes
// Apply Auth to all subsequent /api routes
app.use('/api', authenticated);

// Mount routers
app.use('/api', apiRouter);
app.use('/api', mockRouter);
app.use('/api/history', historyRouter);
app.use('/api', projectRouter);
app.use('/api/ai', aiRouter);
app.use('/api/keys', keysRouter);
app.use('/api/storage', storageRouter);
app.use('/api/safety-gate', safetyGateRouter);

// --- STATIC FILES SERVING (Production) ---

// 1. Serve Frontend App - PUBLIC
app.use(
    '/app',
    express.static(path.join(PUBLIC_DIR, 'app'), {
        index: false,
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
                res.setHeader('Pragma', 'no-cache');
                res.setHeader('Expires', '0');
            }
        },
    }),
);
// NOTE: no explicit GET /app -> /app/ redirect route here. express.static
// above already 301s the bare directory request, and Express routing is
// non-strict by default, so app.get('/app') also matched '/app/' and
// redirected it to itself forever (ERR_TOO_MANY_REDIRECTS), shadowing the
// SPA fallback below.

// Use a regex for the app SPA fallback - PUBLIC
app.get(/\/app($|\/.*)/, (req, res, next) => {
    if (req.path.startsWith('/app/api')) return next();

    // Skip if it looks like a static asset file (to avoid serving index.html as CSS/JS)
    const assetExtensions = [
        '.js',
        '.css',
        '.png',
        '.jpg',
        '.jpeg',
        '.gif',
        '.svg',
        '.ico',
        '.woff',
        '.woff2',
    ];
    if (assetExtensions.some((ext) => req.path.toLowerCase().endsWith(ext))) {
        return next();
    }

    const indexPath = path.join(PUBLIC_DIR, 'app', 'index.html');

    if (!fs.existsSync(indexPath)) {
        console.error(`[SPA App Error] index.html not found at: ${indexPath}`);
        return res.status(404).json({
            status: 'error',
            message: `Frontend application entry point not found. Expected at: ${indexPath}`,
            hint: 'Ensure that the frontend is correctly built and included in the public/app directory.',
        });
    }

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.sendFile(indexPath, (err) => {
        if (err) {
            console.error(
                `[SPA App Error] Failed to send index.html from ${indexPath}: ${err.message}`,
            );
            next(err);
        }
    });
});

// 2. Serve Landing Page (public)
app.get('/', express.static(path.join(PUBLIC_DIR, 'web')), (req, res, next) => {
    res.sendFile(path.join(PUBLIC_DIR, 'web', 'index.html'), (err) => {
        if (err) next();
    });
});

// /blog/** and /docs/** serve the landing build
app.use('/blog', express.static(path.join(PUBLIC_DIR, 'web')));
app.use('/docs', express.static(path.join(PUBLIC_DIR, 'web')));

// Landing page static assets (unprotected)
app.use(express.static(path.join(PUBLIC_DIR, 'web')));

// Catch-all for SPA/Web (unprotected routes) - Regex for Express 5 compatibility
app.get(/^((?!\/(api|storage|app|blog|docs)).)*$/, (req, res, next) => {
    // Skip if it looks like a static asset file (to avoid serving index.html as CSS/JS)
    const assetExtensions = [
        '.js',
        '.css',
        '.png',
        '.jpg',
        '.jpeg',
        '.gif',
        '.svg',
        '.ico',
        '.woff',
        '.woff2',
        '.webm',
    ];
    if (assetExtensions.some((ext) => req.path.toLowerCase().endsWith(ext))) {
        return res.status(404).end();
    }

    res.sendFile(path.join(PUBLIC_DIR, 'web', 'index.html'), (err) => {
        if (err) next();
    });
});

// Insert routes before error handling
// --- 6. ERROR HANDLING ---
app.use((req, res) => {
    const t = typeof req.t === 'function' ? req.t : (key) => key;
    res.status(404).json({
        status: 'error',
        message: t('common.route_not_found', { method: req.method, path: req.path }),
    });
});
app.use(errorHandler);

import { abortAllPools } from './services/WorkerPool.js';
import { getIO } from './socket.js';
import { executionLock } from './services/collaboration/ExecutionLock.js';

// --- 7. SERVER START ---
let serverInstance;
const startServer = async () => {
    await initDb();

    // Register built-in plugin handlers into NodeRegistry
    await bootstrapBuiltinPlugins();

    // Discover and load third-party plugins from storage/plugins/
    try {
        await pluginManager.loadAllPlugins();
    } catch (error) {
        console.error(`[PluginManager] Failed to load third-party plugins: ${error.message}`);
    }

    // Load any active execution locks persisted before the last restart
    await executionLock.loadFromDB();

    if (!fs.existsSync(STORAGE_DIR)) {
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
        console.log(`[INIT] Created storage directory: ${STORAGE_DIR}`);
    }

    await storageCleanupService.run();
    await doctorService.runStartupCheck();
    if (process.env.NODE_ENV !== 'test') {
        serverInstance = server.listen(PORT, '0.0.0.0', () => {
            const baseUrl = `http://localhost:${PORT}`;
            console.log(`\n🚀 =================================================`);
            console.log(`   HaltTest Server is Up & Running!`);
            console.log(`   =================================================`);
            console.log(`   🌍 Landing Page:  ${baseUrl}/`);
            console.log(`   🖥️  Application:   ${baseUrl}/app/ (Frontend production build)`);
            console.log(`   -------------------------------------------------`);
            console.log(`   🚧 Dev App:       http://localhost:5173/ (Hot Reload)`);
            console.log(`   🚧 Dev Landing:   http://localhost:3000/ (Hot Reload)`);
            console.log(`   -------------------------------------------------`);
            console.log(`   📚 API Docs:      ${baseUrl}/api/docs`);
            console.log(`   🛠️  Environment:   ${process.env.NODE_ENV || 'development'}`);
            console.log(`   -------------------------------------------------`);
            console.log(`   🐱 GitHub Repo:   https://github.com/andresguc1/hal-test`);
            console.log(`   ❤️  Thanks for supporting the project!`);
            console.log(`   =================================================\n`);
        });
    }
};

// --- GRACEFUL SHUTDOWN ---
let shuttingDown = false;
const gracefulShutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[INIT] 🛑 Received termination signal. Starting graceful shutdown...');

    // 1. Terminate any running Worker Pools (CPU Leak fix)
    try {
        abortAllPools();
    } catch (e) {
        console.error('[INIT] Error aborting pools:', e);
    }

    // 2. Disconnect all sockets so Express can close
    try {
        const io = getIO();
        if (io) io.close();
    } catch (e) {
        // socket not initialized
    }

    // 2.5 Drain every browser session (Fase 4): reap dead processes, close
    // registered sessions and clear run/context registries so no orphaned
    // browser processes survive a restart.
    try {
        console.log('[INIT] Draining browser sessions...');
        await browserService.drain();
    } catch (e) {
        console.error('[INIT] Error draining browser sessions:', e);
    }

    // 3. Shutdown collaboration server
    try {
        await executionLock.releaseAll();
        await yjsServer.destroy();
    } catch (e) {
        console.error('[INIT] Error shutting down collaboration:', e);
    }

    // 3. Close the Express Server
    if (serverInstance) {
        serverInstance.close(() => {
            console.log('[INIT] ❌ Express server closed.');
            process.exit(0);
        });
    } else {
        process.exit(0);
    }

    // Force exit after 3 seconds if not closed gracefully
    setTimeout(() => {
        console.error('[INIT] ⚠️ Forced shutdown due to timeout');
        process.exit(1);
    }, 3000);
};

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('SIGUSR2', gracefulShutdown); // Nodemon restart signal

process.on('unhandledRejection', (reason, promise) => {
    console.error('[FATAL] Unhandled Rejection at:', promise, 'reason:', reason);
    gracefulShutdown().catch(() => process.exit(1));
});

process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught Exception:', err);
    gracefulShutdown().catch(() => process.exit(1));
});

// Validate critical environment before starting the server
validateCriticalEnv();

// Manual reload for schema update
startServer();

export default app;
// Trigger reload for schema update
