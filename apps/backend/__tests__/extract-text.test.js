import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// The handler is exercised through the real executePlaywrightAction so the
// response shape, status codes and step logging match production. Only the
// browser, persistence and observability seams are replaced.
// ---------------------------------------------------------------------------

vi.mock('../socket.js', () => ({
    emitExecutionStatus: vi.fn(),
    emitLog: vi.fn(),
    emitScreenshotReady: vi.fn(),
    emitVariableChange: vi.fn(),
    emitEdgeStatus: vi.fn(),
    emitFlowFinished: vi.fn(),
    emitAutoHealingUpdate: vi.fn(),
}));

vi.mock('../config/i18n.js', () => ({
    default: { t: (key) => key },
}));

const { STORAGE_RUNS_DIR } = vi.hoisted(() => ({
    STORAGE_RUNS_DIR: `/tmp/haltest-extract-text-${Date.now()}`,
}));
vi.mock('../config/paths.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, STORAGE_RUNS_DIR };
});

vi.mock('../database/init.js', () => ({
    Flow: { findByPk: vi.fn().mockResolvedValue(null) },
    Node: { findOne: vi.fn().mockResolvedValue(null) },
    HealingLog: { create: vi.fn().mockResolvedValue(null) },
}));

vi.mock('../services/ExecutionLogger.js', () => ({
    executionLogger: {
        logStep: vi.fn().mockResolvedValue(true),
        startRun: vi.fn().mockResolvedValue('run'),
        endRun: vi.fn().mockResolvedValue(true),
    },
}));

vi.mock('../services/browser.service.js', () => ({
    browserService: {
        delete: vi.fn(),
        get: vi.fn(),
        keys: () => [],
        launchBrowser: vi.fn(),
    },
}));

vi.mock('../services/ExperienceVaultService.js', () => ({
    default: { saveMemory: vi.fn().mockResolvedValue(false) },
}));

vi.mock('../services/vector-cache/index.js', () => ({
    vectorCacheService: { search: vi.fn(), store: vi.fn() },
    vectorCacheConfig: { enabled: false },
}));

vi.mock('../services/AuditService.js', () => ({
    auditService: { log: vi.fn().mockResolvedValue(null) },
}));

vi.mock('../services/trace.service.js', () => ({
    traceService: { add: vi.fn() },
}));

// Fake page injected through the browser-utils seam.
const { browserFixtures } = vi.hoisted(() => ({ browserFixtures: { page: null } }));

vi.mock('../core/browser-utils.js', () => ({
    validateBrowser: (_req, browserId) => ({
        error: null,
        browserId: browserId || 'test-browser',
        entry: { browser: {} },
    }),
    getActivePage: async () => ({
        page: browserFixtures.page,
        browserId: 'test-browser',
        context: {},
    }),
    getOrCreateContext: vi.fn().mockResolvedValue({ pages: () => [] }),
    isCIEnvironment: () => false,
    startTraceChunk: vi.fn().mockResolvedValue(undefined),
    stopTraceChunk: vi.fn().mockResolvedValue(undefined),
}));

const { default: extractTextAction } =
    await import('../plugins/core-data/handlers/extract_text.js');
const { executionLogger } = await import('../services/ExecutionLogger.js');
const { variableManager } = await import('../services/VariableManager.js');

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/**
 * Builds a Playwright-like page. Every locator method returns the same
 * chainable locator so `page.locator('#x').getByText('y')` works too.
 */
function createPage({ text = '', waitError = null, innerTextError = null } = {}) {
    const locator = {
        waitFor: vi.fn(async () => {
            if (waitError) throw waitError;
        }),
        innerText: vi.fn(async () => {
            if (innerTextError) throw innerTextError;
            return text;
        }),
        evaluate: vi.fn(async () => undefined),
    };
    locator.locator = vi.fn(() => locator);
    locator.getByRole = vi.fn(() => locator);
    locator.getByText = vi.fn(() => locator);
    locator.getByLabel = vi.fn(() => locator);
    locator.first = vi.fn(() => locator);
    locator.nth = vi.fn(() => locator);
    locator.filter = vi.fn(() => locator);

    return {
        locator: vi.fn(() => locator),
        getByRole: vi.fn(() => locator),
        getByText: vi.fn(() => locator),
        getByLabel: vi.fn(() => locator),
        isClosed: () => false,
        evaluate: vi.fn(async () => null),
        screenshot: vi.fn(async () => undefined),
        url: () => 'http://example.test',
        _securityAlerts: [],
        __locator: locator,
    };
}

function createMockReqRes(body = {}) {
    const req = {
        body,
        t: (key, fallback) => fallback ?? key,
        headers: {},
        params: {},
    };
    let responseData = null;
    let responseStatus = 200;
    const res = {
        statusCode: 200,
        status: (code) => {
            responseStatus = code;
            res.statusCode = code;
            return res;
        },
        json: (data) => {
            responseData = data;
            return res;
        },
        getResponse: () => ({ status: responseStatus, data: responseData }),
    };
    return { req, res };
}

async function runNode(body, { page = createPage() } = {}) {
    browserFixtures.page = page;
    const { req, res } = createMockReqRes(body);
    await extractTextAction(req, res);
    return { page, req, ...res.getResponse() };
}

const baseBody = (overrides = {}) => ({
    runId: 'run-1',
    nodeId: 'node-extract-text',
    browserId: 'b1',
    selector: 'h1.product-title',
    variableName: 'productName',
    ...overrides,
});

beforeEach(() => {
    browserFixtures.page = null;
    variableManager.clearAll();
    variableManager.initRun('run-1');
    variableManager.initRun('run-2');
    vi.clearAllMocks();
}, 60000);

// ---------------------------------------------------------------------------
// Functionality
// ---------------------------------------------------------------------------

describe('extract_text — functionality', () => {
    it('extracts the visible text of a CSS selector and stores it', async () => {
        const page = createPage({ text: '  MacBook Pro 16-inch \n' });
        const { status, data } = await runNode(baseBody(), { page });

        expect(status).toBe(200);
        expect(data.success).toBe(true);
        expect(data.data).toMatchObject({
            value: 'MacBook Pro 16-inch',
            variableName: 'productName',
            selector: 'h1.product-title',
            length: 19,
            empty: false,
            ifEmpty: 'ok',
        });

        // The locator is resolved through buildPlaywrightLocator, not raw
        // page.locator, so the CSS selector reaches Playwright unchanged.
        expect(page.locator).toHaveBeenCalledWith('h1.product-title');
        expect(page.__locator.waitFor).toHaveBeenCalledWith({ state: 'visible' });
        expect(page.__locator.innerText).toHaveBeenCalled();
        expect(variableManager.get('productName', 'run-1')).toBe('MacBook Pro 16-inch');
    });

    it('resolves a SmartPicker getByRole selector with semantic APIs', async () => {
        const page = createPage({ text: 'MacBook Pro' });
        const selector = "getByRole('heading', { name: 'MacBook Pro' })";
        const { status, data } = await runNode(baseBody({ selector }), { page });

        expect(status).toBe(200);
        expect(data.success).toBe(true);
        // buildPlaywrightLocator must not wrap a semantic locator in
        // page.locator(), which Playwright would reject as invalid CSS.
        expect(page.locator).not.toHaveBeenCalled();
        expect(page.getByRole).toHaveBeenCalledWith('heading', { name: 'MacBook Pro' });
        expect(variableManager.get('productName', 'run-1')).toBe('MacBook Pro');
    });

    it('resolves a bare getByText selector', async () => {
        const page = createPage({ text: 'Add to cart' });
        const selector = "getByText('Add to cart')";
        const { status, data } = await runNode(baseBody({ selector }), { page });

        expect(status).toBe(200);
        expect(data.success).toBe(true);
        expect(page.getByText).toHaveBeenCalledWith('Add to cart');
        expect(page.locator).not.toHaveBeenCalled();
    });

    it('resolves a chained page.locator(...).getByText(...) selector', async () => {
        const page = createPage({ text: 'Details' });
        const selector = "page.locator('#main').getByText('Details')";
        const { status, data } = await runNode(baseBody({ selector }), { page });

        expect(status).toBe(200);
        expect(data.success).toBe(true);
        expect(page.locator).toHaveBeenCalledWith('#main');
        expect(page.__locator.getByText).toHaveBeenCalledWith('Details');
        expect(variableManager.get('productName', 'run-1')).toBe('Details');
    });

    it('makes the extracted value available to downstream nodes', async () => {
        await runNode(baseBody(), { page: createPage({ text: 'Stored value' }) });

        expect(variableManager.resolve('{{productName}}', 'run-1')).toBe('Stored value');
        expect(variableManager.resolve('${productName}', 'run-1')).toBe('Stored value');
    });

    it('logs the extracted value as the step output', async () => {
        await runNode(baseBody(), { page: createPage({ text: 'Logged text' }) });

        expect(executionLogger.logStep).toHaveBeenCalledTimes(1);
        const [runId, node, result] = executionLogger.logStep.mock.calls[0];
        expect(runId).toBe('run-1');
        expect(node).toMatchObject({ id: 'node-extract-text', type: 'extract_text' });
        expect(result.status).toBe('success');
        expect(result.output).toMatchObject({
            value: 'Logged text',
            variableName: 'productName',
            length: 11,
            empty: false,
        });
    });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe('extract_text — edge cases', () => {
    it('trims leading/trailing whitespace and internal newlines are preserved', async () => {
        const page = createPage({ text: '\n  First line\nSecond line  \n' });
        const { status, data } = await runNode(baseBody(), { page });

        expect(status).toBe(200);
        expect(data.data.value).toBe('First line\nSecond line');
        expect(variableManager.get('productName', 'run-1')).toBe('First line\nSecond line');
    });

    it('stores an empty string when the text is empty and ifEmpty=ok', async () => {
        const page = createPage({ text: '   \n  ' });
        const { status, data } = await runNode(baseBody({ ifEmpty: 'ok' }), { page });

        expect(status).toBe(200);
        expect(data.success).toBe(true);
        expect(data.data.empty).toBe(true);
        expect(data.data.value).toBe('');
        expect(variableManager.get('productName', 'run-1')).toBe('');
    });

    it('fails the step when the text is empty and ifEmpty=fail', async () => {
        const page = createPage({ text: '   ' });
        const { status, data } = await runNode(baseBody({ ifEmpty: 'fail' }), { page });

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/empty/i);
        expect(variableManager.get('productName', 'run-1')).toBeUndefined();
    });

    it('rejects a missing selector', async () => {
        const { status, data } = await runNode(baseBody({ selector: '' }));

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/selector/i);
    });

    it('rejects a missing variable name', async () => {
        const { status, data } = await runNode(baseBody({ variableName: '' }));

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/variable/i);
    });

    it('reports a timeout with the configured budget and selector', async () => {
        const page = createPage({
            waitError: new Error('Timeout 5000ms exceeded.'),
        });
        const { status, data } = await runNode(baseBody({ selector: '#slow', timeout: 5000 }), {
            page,
        });

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toContain('#slow');
        expect(data.message).toContain('5000ms');
        expect(page.__locator.waitFor).toHaveBeenCalledWith({
            state: 'visible',
            timeout: 5000,
        });
    });

    it('reports a missing element as a not-found error', async () => {
        const page = createPage({
            waitError: new Error(
                "locator.waitFor: Error: waiting for locator('#missing') to be visible",
            ),
        });
        const { status, data } = await runNode(baseBody({ selector: '#missing' }), { page });

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/not found or not visible/i);
        expect(data.message).toContain('#missing');
    });

    it('reports a Playwright strict-mode violation instead of picking one', async () => {
        const page = createPage({
            waitError: new Error("strict mode violation: locator('.item') resolved to 3 elements"),
        });
        const { status, data } = await runNode(baseBody({ selector: '.item' }), { page });

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/multiple elements matched/i);
        // No arbitrary .first()/.nth() fallback is attempted.
        expect(page.__locator.first).not.toHaveBeenCalled();
        expect(page.__locator.nth).not.toHaveBeenCalled();
    });

    it('reports an invalid semantic selector', async () => {
        const { status, data } = await runNode(baseBody({ selector: 'getByRole(123)' }));

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/invalid selector/i);
    });

    it('reports an invalid CSS selector from the browser', async () => {
        const page = createPage();
        page.locator.mockImplementation((selector) => {
            if (selector === '>>>bad') {
                throw new Error('Unexpected token ">" while parsing css selector');
            }
            return page.__locator;
        });

        const { status, data } = await runNode(baseBody({ selector: '>>>bad' }), { page });

        expect(status).toBe(400);
        expect(data.success).toBe(false);
        expect(data.message).toMatch(/invalid selector/i);
    });

    it('reports a storage failure without losing the extracted text', async () => {
        const setSpy = vi.spyOn(variableManager, 'set').mockImplementationOnce(() => {
            throw new Error('scope unavailable');
        });

        try {
            const { status, data } = await runNode(baseBody(), {
                page: createPage({ text: 'Kept text' }),
            });

            expect(status).toBe(500);
            expect(data.success).toBe(false);
            expect(data.message).toMatch(/failed to store/i);
            expect(data.message).toContain('productName');
        } finally {
            setSpy.mockRestore();
        }
    });

    it('keeps the same variable name isolated between runs', async () => {
        await runNode(baseBody({ runId: 'run-1' }), {
            page: createPage({ text: 'Run one' }),
        });
        await runNode(baseBody({ runId: 'run-2' }), {
            page: createPage({ text: 'Run two' }),
        });

        expect(variableManager.get('productName', 'run-1')).toBe('Run one');
        expect(variableManager.get('productName', 'run-2')).toBe('Run two');
    });
});

// ---------------------------------------------------------------------------
// Contract / schema
// ---------------------------------------------------------------------------

describe('extract_text — request schema', () => {
    const validate = async (body) => {
        const { default: schema } = await import('../schemas/extract_text/body.js');
        return schema.validate(body, { abortEarly: false, stripUnknown: true });
    };

    it('requires selector and variableName', async () => {
        const { error } = await validate({});
        expect(error).toBeDefined();
        const fields = error.details.map((d) => d.path.join('.'));
        expect(fields).toContain('selector');
        expect(fields).toContain('variableName');
    });

    it('defaults ifEmpty to ok and accepts a timeout', async () => {
        const { error, value } = await validate({
            selector: 'h1',
            variableName: 'title',
            timeout: 2500,
        });
        expect(error).toBeUndefined();
        expect(value.ifEmpty).toBe('ok');
        expect(value.timeout).toBe(2500);
    });

    it('rejects an unknown ifEmpty value', async () => {
        const { error } = await validate({
            selector: 'h1',
            variableName: 'title',
            ifEmpty: 'maybe',
        });
        expect(error).toBeDefined();
    });
});
