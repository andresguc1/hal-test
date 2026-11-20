import { describe, it, expect } from 'vitest';

import { NodeMapperRegistry } from '../services/exporter/core/GeneratorRegistry.js';
import { ExtractionMapper } from '../services/exporter/nodes/ExtractionMapper.js';
import { PlaywrightGenerator } from '../services/exporter/generators/PlaywrightGenerator.js';

const LANGS = ['javascript', 'typescript', 'python', 'java', 'csharp'];

const step = (configuration) => ({
    id: 'node-extract-text',
    type: 'extract_text',
    data: { label: 'Extract Product Title', configuration },
});

const baseConfig = {
    selector: 'h1.product-title',
    variableName: 'productName',
};

describe('extract_text codegen — registration', () => {
    it('registers the mapper in the shared registry', () => {
        expect(NodeMapperRegistry.getRegisteredTypes()).toContain('extract_text');
        expect(NodeMapperRegistry.getMapper('extract_text')).toBe(ExtractionMapper);
    });
});

describe('extract_text codegen — Playwright locators', () => {
    it('emits real extraction code for every supported language', () => {
        for (const lang of LANGS) {
            const code = ExtractionMapper.getCode(baseConfig, lang, 0, 'playwright');
            expect(code, lang).toBeTruthy();
            expect(code, lang).not.toMatch(/not implemented|no implementada/i);
            expect(code, lang).toMatch(/waitFor|wait_for/i);
            expect(code, lang).toMatch(/innerText|inner_text|InnerTextAsync/);
            expect(code, lang).toMatch(/trim|strip|Trim/);
            expect(code, lang).toContain('productName');
        }
    });

    it('does not wrap a getByRole selector in page.locator', () => {
        const config = {
            selector: "getByRole('heading', { name: 'MacBook Pro' })",
            variableName: 'productName',
        };

        const js = ExtractionMapper.getCode(config, 'javascript', 0, 'playwright');
        expect(js).toContain('page.getByRole(');
        expect(js).not.toContain('page.locator(`getByRole');

        const py = ExtractionMapper.getCode(config, 'python', 0, 'playwright');
        expect(py).toContain('page.get_by_role(');
        expect(py).not.toContain('page.locator("getByRole');

        const java = ExtractionMapper.getCode(config, 'java', 0, 'playwright');
        expect(java).toContain('page.getByRole(AriaRole.HEADING');
        expect(java).not.toContain('page.locator("getByRole');

        const cs = ExtractionMapper.getCode(config, 'csharp', 0, 'playwright');
        expect(cs).toContain('page.GetByRole(AriaRole.Heading');
        expect(cs).not.toContain('page.Locator("getByRole');
    });

    it('supports bare getByText and chained page.locator(...).getByText(...)', () => {
        const bare = ExtractionMapper.getCode(
            { selector: "getByText('Add to cart')", variableName: 'label' },
            'javascript',
            0,
            'playwright',
        );
        expect(bare).toContain('page.getByText(');

        const chained = ExtractionMapper.getCode(
            { selector: "page.locator('#main').getByText('Details')", variableName: 'details' },
            'javascript',
            0,
            'playwright',
        );
        expect(chained).toContain('page.locator(`#main`).getByText(');
    });

    it('keeps XPath selectors as locators', () => {
        const js = ExtractionMapper.getCode(
            { selector: "//h1[@class='title']", variableName: 'title' },
            'javascript',
            0,
            'playwright',
        );
        expect(js).toContain("page.locator(`//h1[@class='title']`)");
    });

    it('honours the timeout and the ifEmpty guard', () => {
        const js = ExtractionMapper.getCode(
            {
                selector: '#title',
                variableName: 'title',
                timeout: 5000,
                ifEmpty: 'fail',
            },
            'javascript',
            0,
            'playwright',
        );
        expect(js).toContain('timeout: 5000');
        expect(js).toContain('if (!title) throw new Error(');

        const py = ExtractionMapper.getCode(
            {
                selector: '#title',
                variableName: 'title',
                timeout: 5000,
                ifEmpty: 'fail',
            },
            'python',
            0,
            'playwright',
        );
        expect(py).toContain('timeout=5000');
        expect(py).toContain('if not title: raise AssertionError(');
    });

    it('sanitizes variable names that are not valid identifiers', () => {
        const js = ExtractionMapper.getCode(
            { selector: 'h1', variableName: 'product-name' },
            'javascript',
            0,
            'playwright',
        );
        expect(js).toContain('const product_name =');

        const cs = ExtractionMapper.getCode(
            { selector: 'h1', variableName: '2price' },
            'csharp',
            0,
            'playwright',
        );
        expect(cs).toContain('var _2price =');
    });
});

describe('extract_text codegen — non-Playwright frameworks', () => {
    it('emits cy.get for CSS selectors in Cypress', () => {
        const code = ExtractionMapper.getCode(baseConfig, 'javascript', 0, 'cypress');
        expect(code).toContain('cy.get("h1.product-title")');
        expect(code).toContain(".invoke('text')");
        expect(code).toContain('.trim()');
    });

    it('refuses to translate a semantic selector to Cypress', () => {
        const code = ExtractionMapper.getCode(
            { selector: "getByRole('heading', { name: 'Title' })", variableName: 'title' },
            'javascript',
            0,
            'cypress',
        );
        expect(code).toContain('cannot be translated faithfully');
        expect(code).not.toContain('cy.get(');
    });

    it('emits driver.find_element for CSS selectors in Selenium', () => {
        const py = ExtractionMapper.getCode(baseConfig, 'python', 0, 'selenium');
        expect(py).toContain('driver.find_element(By.cssSelector("h1.product-title"))');
        expect(py).toContain('.text.strip()');

        const java = ExtractionMapper.getCode(baseConfig, 'java', 0, 'selenium');
        expect(java).toContain('driver.findElement(By.cssSelector("h1.product-title"))');
        expect(java).toContain('.getText().trim()');
    });

    it('refuses to translate a semantic selector to Selenium', () => {
        const code = ExtractionMapper.getCode(
            { selector: "getByText('Title')", variableName: 'title' },
            'java',
            0,
            'selenium',
        );
        expect(code).toContain('cannot be translated faithfully');
        expect(code).not.toContain('findElement');
    });
});

describe('extract_text codegen — generator integration', () => {
    it('emits extraction code instead of a not-implemented placeholder', () => {
        const config = {
            selector: "getByRole('heading', { name: 'Product' })",
            variableName: 'productName',
            timeout: 4000,
        };

        for (const lang of LANGS) {
            const generator = new PlaywrightGenerator(lang, 'en');
            const code = generator.generateNodeCode(step(config), 0, 0);
            expect(code, lang).toContain('productName');
            expect(code, lang).not.toMatch(/not implemented|no implementada/i);
        }
    });
});
