import { describe, it, expect, vi } from 'vitest';
import {
    buildFrameChainExpression,
    buildPlaywrightLocator,
    createFrameScopedPage,
    hasEmbeddedFrameChain,
    normalizeFrameChain,
    resolveFrameRoot,
    resolveSelectors,
    resolveTarget,
} from '../core/selector-utils.js';

/**
 * Minimal chainable Playwright mock. Every call is recorded so tests can assert
 * the exact root (`page`, `FrameLocator`, or `Locator`) a locator was built on.
 */
function createMockRoot(name, calls) {
    const child = (suffix, label) => createMockRoot(`${name}.${suffix}`, calls, label);
    const record = (method, ...args) => {
        calls.push({ root: name, method, args });
        return child(`${method}(${args.map((a) => JSON.stringify(a)).join(', ')})`, method);
    };
    const root = {
        name,
        isClosed: () => false,
        waitForTimeout: async () => {},
        frameLocator: (sel) => record('frameLocator', sel),
        locator: (sel) => record('locator', sel),
        getByRole: (role, opts) => record('getByRole', role, ...(opts ? [opts] : [])),
        getByText: (text, opts) => record('getByText', text, ...(opts ? [opts] : [])),
        getByTestId: (id) => record('getByTestId', id),
        getByLabel: (label) => record('getByLabel', label),
        getByPlaceholder: (text) => record('getByPlaceholder', text),
        getByAltText: (text) => record('getByAltText', text),
        getByTitle: (text) => record('getByTitle', text),
        filter: (opts) => record('filter', opts),
        nth: (index) => record('nth', index),
        first: () => record('first'),
        last: () => record('last'),
        count: vi.fn(async () => 1),
        waitFor: vi.fn(async () => {}),
        all: vi.fn(async () => []),
        evaluate: vi.fn(async () => ''),
    };
    return root;
}

function createMockPage() {
    const calls = [];
    const page = createMockRoot('page', calls);
    return { page, calls };
}

describe('frame-aware selector utilities', () => {
    describe('normalizeFrameChain', () => {
        it('returns [] for missing, empty, or invalid input', () => {
            expect(normalizeFrameChain()).toEqual([]);
            expect(normalizeFrameChain(null)).toEqual([]);
            expect(normalizeFrameChain('')).toEqual([]);
            expect(normalizeFrameChain({})).toEqual([]);
            expect(normalizeFrameChain([null, '', 42])).toEqual([]);
        });

        it('accepts arrays, JSON strings, and single host strings', () => {
            expect(normalizeFrameChain(['#a', 'iframe[name="x"]'])).toEqual([
                '#a',
                'iframe[name="x"]',
            ]);
            expect(normalizeFrameChain('["#a", "#b"]')).toEqual(['#a', '#b']);
            expect(normalizeFrameChain('#a')).toEqual(['#a']);
        });

        it('unwraps page.frameLocator(...) entries', () => {
            expect(
                normalizeFrameChain(["page.frameLocator('#a')", "frameLocator('iframe')"]),
            ).toEqual(['#a', 'iframe']);
        });
    });

    describe('hasEmbeddedFrameChain / buildFrameChainExpression', () => {
        it('detects bare and page-prefixed frameLocator expressions', () => {
            expect(hasEmbeddedFrameChain("frameLocator('#a').getByRole('button')")).toBe(true);
            expect(hasEmbeddedFrameChain("page.frameLocator('#a').locator('.x')")).toBe(true);
            expect(hasEmbeddedFrameChain("page.getByRole('button')")).toBe(false);
            expect(hasEmbeddedFrameChain('#a')).toBe(false);
        });

        it('builds a canonical page.frameLocator(...) expression', () => {
            expect(buildFrameChainExpression(['#a', "iframe[name='x']"])).toBe(
                "page.frameLocator('#a').frameLocator('iframe[name=\\'x\\']')",
            );
            expect(buildFrameChainExpression([])).toBe('page');
        });
    });

    describe('resolveFrameRoot', () => {
        it('returns the page unchanged for an empty chain', () => {
            const { page, calls } = createMockPage();
            expect(resolveFrameRoot(page, [])).toBe(page);
            expect(calls).toHaveLength(0);
        });

        it('walks nested frameLocator calls from the page root', () => {
            const { page, calls } = createMockPage();
            const root = resolveFrameRoot(page, ['#outer', '#inner']);

            expect(calls.map((c) => [c.root, c.method, ...c.args])).toEqual([
                ['page', 'frameLocator', '#outer'],
                ['page.frameLocator("#outer")', 'frameLocator', '#inner'],
            ]);
            expect(root.name).toBe('page.frameLocator("#outer").frameLocator("#inner")');
        });
    });

    describe('buildPlaywrightLocator', () => {
        it('uses the explicit frameChain as the locator root', () => {
            const { page, calls } = createMockPage();
            buildPlaywrightLocator(page, "getByRole('button', { name: 'Go' })", ['#frame']);

            expect(calls.map((c) => [c.root, c.method, ...c.args])).toEqual([
                ['page', 'frameLocator', '#frame'],
                ['page.frameLocator("#frame")', 'getByRole', 'button', { name: 'Go' }],
            ]);
        });

        it('normalizes embedded frameLocator strings into the same chain', () => {
            const embedded = createMockPage();
            const explicit = createMockPage();

            buildPlaywrightLocator(embedded.page, "page.frameLocator('#a').getByTestId('ok')");
            buildPlaywrightLocator(explicit.page, "getByTestId('ok')", ['#a']);

            expect(embedded.calls.map((c) => [c.root, c.method, ...c.args])).toEqual(
                explicit.calls.map((c) => [c.root, c.method, ...c.args]),
            );
        });

        it('supports bare frameLocator roots and nested chains', () => {
            const { page, calls } = createMockPage();
            buildPlaywrightLocator(
                page,
                "frameLocator('#outer').frameLocator('#inner').locator('.target')",
            );

            expect(calls.map((c) => [c.method, ...c.args])).toEqual([
                ['frameLocator', '#outer'],
                ['frameLocator', '#inner'],
                ['locator', '.target'],
            ]);
        });

        it('keeps existing page-rooted locators unchanged when no chain is present', () => {
            const { page, calls } = createMockPage();
            buildPlaywrightLocator(page, "page.getByRole('button')");
            expect(calls.map((c) => [c.root, c.method])).toEqual([['page', 'getByRole']]);
        });

        it('scopes xpath locators to the frame', () => {
            const { page, calls } = createMockPage();
            buildPlaywrightLocator(page, '//button[@id="go"]', ['#f']);
            expect(calls).toEqual([
                { root: 'page', method: 'frameLocator', args: ['#f'] },
                {
                    root: 'page.frameLocator("#f")',
                    method: 'locator',
                    args: ['xpath=//button[@id="go"]'],
                },
            ]);
        });
    });

    describe('createFrameScopedPage', () => {
        it('returns the page unchanged when there is no frameChain', () => {
            const { page } = createMockPage();
            expect(createFrameScopedPage(page, [])).toBe(page);
        });

        it('exposes document and locator primitives on the frame root', async () => {
            const { page } = createMockPage();
            const scoped = createFrameScopedPage(page, ['#f']);

            expect(scoped.frameRoot.name).toBe('page.frameLocator("#f")');
            scoped.locator('.x');
            scoped.getByLabel('Name');
            await scoped.evaluate(() => 42);
            expect(scoped.isClosed()).toBe(false);
        });
    });

    describe('resolveSelectors', () => {
        it('normalizes frameChain from the target when the action has no selector field', () => {
            const resolved = resolveSelectors(
                { target: { selector: '#x', frameChain: "page.frameLocator('#f')" } },
                'assert',
            );
            expect(resolved.frameChain).toEqual(['#f']);
            expect(resolved.target.frameChain).toEqual(['#f']);
        });

        it('preserves an explicit frameChain alongside selector fields', () => {
            const resolved = resolveSelectors(
                { selector: "page.getByRole('button')", frameChain: ['#f'] },
                'click',
            );
            expect(resolved.frameChain).toEqual(['#f']);
            expect(resolved.selector).toBe("page.getByRole('button')");
        });
    });

    describe('resolveTarget', () => {
        it('resolves a target inside a frame using the target-local frameChain', async () => {
            const { page, calls } = createMockPage();
            const result = await resolveTarget({
                page,
                target: { selector: "getByTestId('submit')", frameChain: ['#f'] },
                scope: 'element',
            });

            expect(result.locator).toBeTruthy();
            expect(result.frameChain).toEqual(['#f']);
            expect(calls.map((c) => [c.root, c.method, ...c.args])).toEqual([
                ['page', 'frameLocator', '#f'],
                ['page.frameLocator("#f")', 'getByTestId', 'submit'],
            ]);
        });

        it('does not leak frame scope between calls', async () => {
            const first = createMockPage();
            const second = createMockPage();

            await resolveTarget({
                page: first.page,
                target: { selector: "getByTestId('a')", frameChain: ['#one'] },
                scope: 'element',
            });
            await resolveTarget({
                page: second.page,
                target: { selector: "getByTestId('b')" },
                scope: 'element',
            });

            expect(first.calls.some((c) => c.method === 'frameLocator')).toBe(true);
            expect(second.calls.some((c) => c.method === 'frameLocator')).toBe(false);
        });
    });
});
