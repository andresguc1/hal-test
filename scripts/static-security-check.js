// scripts/static-security-check.js
// Escanea el backend en busca de antipatrones de seguridad prohibidos.
// Sale con código 1 si encuentra violaciones (para bloquear en CI/pre-commit).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.resolve(__dirname, '..', 'apps/backend');
const EXCLUDE_DIRS = [
    'node_modules',
    '.turbo',
    'dist',
    'build',
    'coverage',
    'test-results',
    'playwright-report',
    '__tests__',
    'test',
    'tests',
    'config',
    'public',
    'database',
    'core',
];
const EXCLUDE_FILE_SUFFIXES = ['.test.js', '.spec.js'];

// scope: 'all'   -> se aplica a todos los archivos .js del backend
// scope: 'routes-controllers' -> solo archivos bajo routes/ o controllers/
const FORBIDDEN_PATTERNS = [
    {
        name: 'Synchronous fs calls in route/controller (blocks event loop)',
        scope: 'routes-controllers',
        regex: /fs\.(readFileSync|writeFileSync|unlinkSync|mkdirSync|existsSync)\s*\(/g,
        exclude: ['app.js', 'project.router.js', 'import.router.js'],
    },
    {
        name: 'Unsafe new Function() outside approved sandbox modules',
        scope: 'all',
        regex: /new\s+Function\s*\(/g,
        exclude: ['ExpressionEngine.js', 'InteractionStrategy.js', 'DomProtectionEngine.js'],
    },
    {
        name: 'Unbounded while(true) loop (CPU/DB DoS risk)',
        scope: 'all',
        regex: /while\s*\(\s*true\s*\)/g,
        exclude: [],
    },
    {
        name: 'VITE_* variable used in backend (leaks frontend config to server)',
        scope: 'all',
        regex: /process\.env\.VITE_/g,
        exclude: [],
    },
    {
        name: 'Insecure CORS origin prefix matching (startsWith)',
        scope: 'all',
        regex: /origin\s*\.\s*startsWith\s*\(/g,
        exclude: [],
    },
    {
        name: 'eval() call outside approved modules',
        scope: 'all',
        // No matchea page.$eval / #eval de Playwright (requiere 'eval' al inicio o tras espacio/()
        regex: /(?:^|[^\w$.\$])eval\s*\(/g,
        exclude: ['SelectorHealer.js', 'DomProtectionEngine.js'],
    },
    {
        name: 'Hardcoded secret assignment in source (secret in repo)',
        scope: 'all',
        regex: /\b[A-Z][A-Z0-9_]*(SECRET|SERVICE_ROLE_KEY|API_KEY)\s*=\s*['"][^'"]{8,}['"]/g,
        exclude: ['.env-example'],
    },
    {
        name: 'Hardcoded guest tokens bypassing auth',
        scope: 'all',
        regex: /'local-guest-token'|'local-dev-token'/g,
        exclude: [],
    },
];

let violations = 0;

function isRoutesOrControllers(file) {
    return file.includes(path.sep + 'routes' + path.sep) || file.includes(path.sep + 'controllers' + path.sep);
}

function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!EXCLUDE_DIRS.includes(entry.name)) walk(full);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            if (EXCLUDE_FILE_SUFFIXES.some((s) => entry.name.endsWith(s))) continue;
            checkFile(full);
        }
    }
}

function checkFile(file) {
    const basename = path.basename(file);
    let content;
    try {
        content = fs.readFileSync(file, 'utf8');
    } catch {
        return;
    }

    const lines = content.split('\n');
    const isRC = isRoutesOrControllers(file);
    for (const { name, scope, regex, exclude } of FORBIDDEN_PATTERNS) {
        if (exclude.includes(basename)) continue;
        if (scope === 'routes-controllers' && !isRC) continue;
        // matchAll con regex global: no hay riesgo de bucle infinito.
        for (const match of content.matchAll(regex)) {
            const lineNo = content.slice(0, match.index).split('\n').length;
            console.warn(
                `[SEC-CHECK] ${name}\n  ${file}:${lineNo}\n  ${lines[lineNo - 1]?.trim()}`,
            );
            violations++;
        }
    }
}

walk(ROOT);

if (violations > 0) {
    console.error(`\n[SEC-CHECK] ${violations} security violation(s) found.`);
    process.exit(1);
} else {
    console.log('[SEC-CHECK] No security violations found.');
    process.exit(0);
}
