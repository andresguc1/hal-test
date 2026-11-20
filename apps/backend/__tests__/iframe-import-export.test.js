import { describe, it, expect } from 'vitest';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import { PlaywrightMapper } from '../services/importer/playwright/PlaywrightMapper.js';
import { NodeMapperRegistry } from '../services/exporter/core/GeneratorRegistry.js';

function mapPlaywright(code) {
    const ast = parse(code, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
    const traverseFn = typeof traverse === 'function' ? traverse : traverse.default || traverse;
    let body = null;
    traverseFn(ast, {
        CallExpression(path) {
            const { node } = path;
            if (node.callee.type === 'Identifier' && node.callee.name === 'test') {
                const testBody = node.arguments[1];
                if (
                    testBody &&
                    (testBody.type === 'ArrowFunctionExpression' ||
                        testBody.type === 'FunctionExpression')
                ) {
                    body = testBody.body;
                    path.stop();
                }
            }
        },
    });
    return new PlaywrightMapper().map(body);
}

const codeFor = (nodeType, params, language = 'javascript') =>
    NodeMapperRegistry.getMapper(nodeType).getCode(
        { actionType: nodeType, ...params },
        language,
        undefined,
        'playwright',
    );

describe('iframe import/export codegen', () => {
    describe('Playwright importer', () => {
        it('extracts a single frameLocator into frameChain', () => {
            const actions = mapPlaywright(`
                import { test } from '@playwright/test';
                test('t', async ({ page }) => {
                    await page.frameLocator('#frame').getByRole('button', { name: 'Go' }).click();
                });
            `);

            expect(actions).toEqual([
                {
                    action: 'click',
                    selector: "getByRole('button', { name: 'Go' })",
                    frameChain: ['#frame'],
                },
            ]);
        });

        it('preserves nested frameLocator order', () => {
            const actions = mapPlaywright(`
                import { test } from '@playwright/test';
                test('t', async ({ page }) => {
                    await page.frameLocator('#outer').frameLocator('#inner').getByTestId('ok').click();
                });
            `);

            expect(actions[0].frameChain).toEqual(['#outer', '#inner']);
            expect(actions[0].selector).toBe("getByTestId('ok')");
        });

        it('does not add frameChain for plain page locators', () => {
            const actions = mapPlaywright(`
                import { test } from '@playwright/test';
                test('t', async ({ page }) => {
                    await page.getByRole('button').click();
                });
            `);

            expect(actions).toEqual([{ action: 'click', selector: "getByRole('button')" }]);
            expect(actions[0]).not.toHaveProperty('frameChain');
        });
    });

    describe('Playwright exporter', () => {
        it('generates a frame-scoped click for CSS targets', () => {
            expect(
                codeFor('click', { selector: '#btn', frameChain: ['#frame'] }, 'typescript'),
            ).toBe("await page.frameLocator('#frame').locator('#btn').click();");
        });

        it('normalizes page.getBy* when a frameChain is present', () => {
            expect(
                codeFor('click', {
                    selector: "page.getByRole('button', { name: 'Go' })",
                    frameChain: ['#outer', '#inner'],
                }),
            ).toBe(
                "await page.frameLocator('#outer').frameLocator('#inner').getByRole('button', { name: 'Go' }).click();",
            );
        });

        it('keeps generated code unchanged without a frameChain', () => {
            expect(codeFor('click', { selector: '#btn' })).toBe('await page.click(`#btn`);');
        });

        it('emits frame-scoped fill for type_text', () => {
            expect(
                codeFor('type_text', {
                    selector: "getByLabel('Email')",
                    text: 'a@b.com',
                    frameChain: ['#frame'],
                }),
            ).toBe("await page.frameLocator('#frame').getByLabel('Email').fill(`a@b.com`);");
        });
    });
});
