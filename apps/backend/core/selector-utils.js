// core/selector-utils.js - Selector & Locator Utilities
// Extracted from action.controller.js for reuse across plugins
// ==========================================================
/* global document */

import SelectorRanker from './decisions/SelectorRanker.js';

function extractQuotedValue(str, prefixLength) {
    const content = str.slice(prefixLength, -1);
    return content.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"');
}

function extractOptionsAfterFirstArg(content, endIndex) {
    let after = content.slice(endIndex + 1).trim();
    if (after.startsWith(',')) {
        after = after.slice(1).trim();
    }
    let options = {};
    if (after.startsWith('{')) {
        options = parseOptionsObject(after.slice(1, -1));
    }
    return options;
}

function splitLocatorChain(selector) {
    const trimmed = selector.trim();
    if (!trimmed.startsWith('page.')) return null;

    const parts = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = null;

    for (let i = 0; i < trimmed.length; i++) {
        const char = trimmed[i];

        if (inQuotes) {
            current += char;
            if (char === quoteChar && (i === 0 || trimmed[i - 1] !== '\\')) {
                inQuotes = false;
            }
        } else if (char === "'" || char === '"') {
            inQuotes = true;
            quoteChar = char;
            current += char;
        } else if (char === '.') {
            parts.push(current);
            current = '';
        } else {
            current += char;
        }
    }

    if (current) parts.push(current);
    return parts.length > 1 ? parts : null;
}

const SAFE_TARGET_OPTION_KEYS = [
    'name',
    'exact',
    'level',
    'checked',
    'expanded',
    'pressed',
    'selected',
    'disabled',
    'includeHidden',
];

function parseOptionsObject(content) {
    const options = {};
    let i = 0;
    while (i < content.length) {
        if (content[i] === '}' || content[i] === ',') {
            i++;
            continue;
        }
        let key = '';
        while (
            i < content.length &&
            content[i] !== ':' &&
            content[i] !== '}' &&
            content[i] !== ','
        ) {
            key += content[i++];
        }
        key = key.trim();
        if (i >= content.length || content[i] !== ':') break;
        i++;
        while (i < content.length && content[i] === ' ') i++;
        let value = '';
        if (content[i] === "'" || content[i] === '"') {
            const quote = content[i++];
            while (i < content.length && content[i] !== quote) {
                if (content[i] === '\\' && i + 1 < content.length) {
                    value += content[i + 1];
                    i += 2;
                } else {
                    value += content[i++];
                }
            }
            i++;
        } else if (content[i] === 't' && content.startsWith('true', i)) {
            value = true;
            i += 4;
        } else if (content[i] === 'f' && content.startsWith('false', i)) {
            value = false;
            i += 5;
        } else {
            while (i < content.length && content[i] !== ',' && content[i] !== '}') {
                value += content[i++];
            }
            value = value.trim();
            if (!isNaN(value) && value !== '') value = Number(value);
        }
        if (key && SAFE_TARGET_OPTION_KEYS.includes(key)) {
            options[key] = value;
        }
        i++;
    }
    return options;
}

// ---------------------------------------------------------------------------
// Frame-aware element targeting
// ---------------------------------------------------------------------------
// A target may carry `frameChain`: an ordered list of iframe host selectors
// resolved from the page root before the element locator is evaluated. Frame
// scope lives on the target itself — never in a global/session registry — so
// replay and concurrent runs stay deterministic. Both `page.frameLocator(…)`
// strings (as emitted by the importer) and explicit `frameChain` arrays are
// accepted and resolve to the same Playwright-native `FrameLocator` chain.

const FRAME_LOCATOR_CALL_RE = /^frameLocator\s*\((.*)\)$/i;

function unquoteValue(raw) {
    const value = String(raw ?? '').trim();
    if (
        value.length >= 2 &&
        ((value[0] === "'" && value.at(-1) === "'") || (value[0] === '"' && value.at(-1) === '"'))
    ) {
        return value.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
    return value;
}

function quoteValue(value) {
    return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function normalizeFrameChain(frameChain) {
    if (!frameChain) return [];
    let raw = frameChain;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
            try {
                raw = JSON.parse(trimmed);
            } catch {
                raw = [trimmed];
            }
        } else {
            raw = [trimmed];
        }
    }
    if (!Array.isArray(raw)) return [];
    return raw
        .map((entry) => {
            if (typeof entry !== 'string') return '';
            let value = entry.trim().replace(/^page\./, '');
            const match = value.match(FRAME_LOCATOR_CALL_RE);
            return match ? unquoteValue(match[1]) : value;
        })
        .filter(Boolean);
}

function hasEmbeddedFrameChain(selector) {
    return /^(?:page\.)?frameLocator\s*\(/i.test(String(selector || '').trim());
}

function resolveFrameRoot(page, frameChain) {
    let root = page;
    for (const host of normalizeFrameChain(frameChain)) {
        root = root.frameLocator(host);
    }
    return root;
}

function buildFrameChainExpression(frameChain) {
    const chain = normalizeFrameChain(frameChain);
    if (!chain.length) return 'page';
    return `page${chain.map((host) => `.frameLocator(${quoteValue(host)})`).join('')}`;
}

/**
 * Bridge for legacy helpers that accept a `page` but only use document-scoped
 * primitives (`locator`, `getBy*`, `evaluate`, `waitForTimeout`). It presents a
 * frame root with the same surface so those helpers work inside an iframe
 * without each one needing its own frame parameter.
 */
function createFrameScopedPage(page, frameChain) {
    const chain = normalizeFrameChain(frameChain);
    if (!chain.length) return page;

    const root = resolveFrameRoot(page, chain);
    const scoped = {
        isClosed: () => page.isClosed(),
        waitForTimeout: (ms) => page.waitForTimeout(ms),
        evaluate: (fn, arg) => root.locator('html').evaluate(fn, arg),
        locator: (selector, options) => root.locator(selector, options),
        mouse: page.mouse,
        keyboard: page.keyboard,
        frameRoot: root,
    };
    for (const method of [
        'getByRole',
        'getByText',
        'getByLabel',
        'getByTestId',
        'getByPlaceholder',
        'getByAltText',
        'getByTitle',
    ]) {
        scoped[method] = (...args) => root[method](...args);
    }
    return scoped;
}

// Like splitLocatorChain, but tolerates a bare `frameLocator(…)` root and
// returns only the call parts (no artificial `page` entry).
function splitLocatorChainCalls(selector) {
    const trimmed = String(selector || '').trim();
    const chain = trimmed.startsWith('page.') ? trimmed.slice(5) : trimmed;
    const parts = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = null;

    for (let i = 0; i < chain.length; i++) {
        const char = chain[i];
        if (inQuotes) {
            current += char;
            if (char === quoteChar && (i === 0 || chain[i - 1] !== '\\')) inQuotes = false;
        } else if (char === "'" || char === '"') {
            inQuotes = true;
            quoteChar = char;
            current += char;
        } else if (char === '.') {
            if (current) parts.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    if (current) parts.push(current);
    return parts;
}

function buildChainedLocator(page, selector) {
    const parts = splitLocatorChainCalls(selector);
    if (!parts.length) return page.locator(selector);

    // Page, FrameLocator and Locator all expose getBy* / locator(); Locator
    // additionally exposes frameLocator(), filter(), nth(), first() and last().
    let current = page;

    for (const call of parts) {
        const method = call.split('(')[0].trim();
        const arg = () => unquoteValue(call.slice(method.length + 1, -1));

        switch (method) {
            case 'frameLocator':
                current = current.frameLocator(arg());
                break;
            case 'getByTestId':
                current = current.getByTestId(arg());
                break;
            case 'getByPlaceholder':
                current = current.getByPlaceholder(arg());
                break;
            case 'getByLabel':
                current = current.getByLabel(arg());
                break;
            case 'getByAltText':
                current = current.getByAltText(arg());
                break;
            case 'getByTitle':
                current = current.getByTitle(arg());
                break;
            case 'getByText': {
                const content = call.slice(method.length + 1, -1);
                const firstQuote = content[0];
                if (firstQuote === "'" || firstQuote === '"') {
                    let text = '';
                    let j = 1;
                    while (j < content.length) {
                        if (content[j] === '\\' && j + 1 < content.length) {
                            text += content[j + 1];
                            j += 2;
                        } else if (content[j] === firstQuote) {
                            break;
                        } else {
                            text += content[j];
                            j++;
                        }
                    }
                    const options = extractOptionsAfterFirstArg(content, j);
                    current = Object.keys(options).length
                        ? current.getByText(text, options)
                        : current.getByText(text);
                }
                break;
            }
            case 'getByRole': {
                const content = call.slice(method.length + 1, -1);
                const firstQuote = content[0];
                if (firstQuote === "'" || firstQuote === '"') {
                    let role = '';
                    let j = 1;
                    while (j < content.length) {
                        if (content[j] === '\\' && j + 1 < content.length) {
                            role += content[j + 1];
                            j += 2;
                        } else if (content[j] === firstQuote) {
                            break;
                        } else {
                            role += content[j];
                            j++;
                        }
                    }
                    const options = extractOptionsAfterFirstArg(content, j);
                    current = Object.keys(options).length
                        ? current.getByRole(role, options)
                        : current.getByRole(role);
                }
                break;
            }
            case 'locator':
                current = current.locator(arg());
                break;
            case 'filter': {
                const content = call.slice(method.length + 1, -1).trim();
                let filterOptions = {};
                if (content.startsWith('{')) {
                    filterOptions = parseOptionsObject(content.slice(1, -1));
                    const mapped = {};
                    if (filterOptions.hasText) mapped.hasText = filterOptions.hasText;
                    if (filterOptions.has) mapped.has = filterOptions.has;
                    if (filterOptions.hasNot) mapped.hasNot = filterOptions.hasNot;
                    filterOptions = Object.keys(mapped).length ? mapped : { hasText: content };
                } else {
                    filterOptions = { hasText: content };
                }
                current = current.filter(filterOptions);
                break;
            }
            case 'nth':
                current = current.nth(parseInt(call.slice(method.length + 1, -1).trim(), 10));
                break;
            case 'first':
                current = current.first();
                break;
            case 'last':
                current = current.last();
                break;
            default:
                return current.locator(selector);
        }
    }

    return current;
}

function buildLocatorFromRoot(root, trimmed) {
    if (trimmed.startsWith('page.')) {
        return buildChainedLocator(root, trimmed);
    }

    if (/^getByTestId\(/i.test(trimmed)) {
        return root.getByTestId(extractQuotedValue(trimmed, 12));
    }

    if (/^getByPlaceholder\(/i.test(trimmed)) {
        return root.getByPlaceholder(extractQuotedValue(trimmed, 17));
    }

    if (/^getByLabel\(/i.test(trimmed)) {
        return root.getByLabel(extractQuotedValue(trimmed, 11));
    }

    if (/^getByAltText\(/i.test(trimmed)) {
        return root.getByAltText(extractQuotedValue(trimmed, 13));
    }

    if (/^getByTitle\(/i.test(trimmed)) {
        return root.getByTitle(extractQuotedValue(trimmed, 11));
    }

    if (/^getByText\(/i.test(trimmed)) {
        const content = trimmed.slice(10, -1);
        const firstQuote = content[0];
        if (firstQuote === "'" || firstQuote === '"') {
            let text = '';
            let j = 1;
            while (j < content.length) {
                if (content[j] === '\\' && j + 1 < content.length) {
                    text += content[j + 1];
                    j += 2;
                } else if (content[j] === firstQuote) {
                    break;
                } else {
                    text += content[j];
                    j++;
                }
            }
            const options = extractOptionsAfterFirstArg(content, j);
            return Object.keys(options).length > 0
                ? root.getByText(text, options)
                : root.getByText(text);
        }
        return root.getByText(extractQuotedValue(trimmed, 10));
    }

    if (/^getByRole\(/i.test(trimmed)) {
        const content = trimmed.slice(10, -1);
        const firstQuote = content[0];
        if (firstQuote === "'" || firstQuote === '"') {
            let role = '';
            let i = 1;
            while (i < content.length) {
                if (content[i] === '\\' && i + 1 < content.length) {
                    role += content[i + 1];
                    i += 2;
                } else if (content[i] === firstQuote) {
                    break;
                } else {
                    role += content[i];
                    i++;
                }
            }

            const options = extractOptionsAfterFirstArg(content, i);
            return Object.keys(options).length > 0
                ? root.getByRole(role, options)
                : root.getByRole(role);
        }
        throw new Error(
            `Invalid getByRole format: "${trimmed}". Use getByRole('button', { name: 'Submit' })`,
        );
    }

    if (/^\/\//.test(trimmed) || /^\.\.\//.test(trimmed) || /^\(?\/\//.test(trimmed)) {
        return root.locator(`xpath=${trimmed}`);
    }

    return root.locator(trimmed);
}

function buildPlaywrightLocator(page, selector, frameChain) {
    if (!selector || typeof selector !== 'string') return page.locator(selector);

    const trimmed = selector.trim();

    // Imported/recorded locators may already embed frameLocator(…) in the
    // string. Normalize them into a chain rooted at `page` so runtime and
    // importer share one resolution path.
    if (hasEmbeddedFrameChain(trimmed)) {
        return buildChainedLocator(page, trimmed.startsWith('page.') ? trimmed : `page.${trimmed}`);
    }

    return buildLocatorFromRoot(resolveFrameRoot(page, frameChain), trimmed);
}

// Matches a getBy* locator call, whether bare (`getByText('x')`), namespaced
// (`page.getByRole('button')`) or chained (`page.locator('#x').getByText('y')`).
const PLAYWRIGHT_LOCATOR_RE =
    /(?:^|\.)\s*(?:frameLocator|getBy(?:Role|Text|Label|TestId|Placeholder|AltText|Title))\s*\(/i;

function isPlaywrightLocator(selector) {
    return typeof selector === 'string' && PLAYWRIGHT_LOCATOR_RE.test(selector.trim());
}

function convertPlaywrightLocator(selector) {
    if (!selector || typeof selector !== 'string') return selector;

    const trimmed = selector.trim();

    if (
        /^getByTestId\(/i.test(trimmed) ||
        /^getByPlaceholder\(/i.test(trimmed) ||
        /^getByLabel\(/i.test(trimmed) ||
        /^getByAltText\(/i.test(trimmed) ||
        /^getByTitle\(/i.test(trimmed) ||
        /^getByText\(/i.test(trimmed) ||
        /^getByRole\(/i.test(trimmed)
    ) {
        return selector;
    }

    return selector;
}

async function normalizeSelectorForDotId(page, selector, frameChain) {
    if (!selector || typeof selector !== 'string') return selector;

    const converted = convertPlaywrightLocator(selector);

    if (!converted.startsWith('#') || !converted.includes('.')) return converted;

    const root = resolveFrameRoot(page, frameChain);
    const idValue = converted.slice(1);
    const attributeSelector = `[id="${idValue.replace(/"/g, '\\"')}"]`;
    let originalCount = 0;
    try {
        originalCount = await root.locator(converted).count();
    } catch (err) {
        originalCount = 0;
    }

    if (originalCount > 0) return converted;

    let fallbackCount = 0;
    try {
        fallbackCount = await root.locator(attributeSelector).count();
    } catch (err) {
        fallbackCount = 0;
    }

    if (fallbackCount > 0) {
        console.warn(`[SelectorUtils] Selector fallback from ${converted} to ${attributeSelector}`);
        return attributeSelector;
    }

    return converted;
}

const PICKER_CANDIDATE_ORDER = [
    'playwrightTestId',
    'playwrightRole',
    'playwrightLabel',
    'playwrightPlaceholder',
    'playwrightAltText',
    'playwrightTitle',
    'playwrightText',
    'testId',
    'id',
    'name',
    'aria',
    'text',
    'cssPath',
    'xpath',
];

function deduplicateCandidates(primary, candidates) {
    const seen = new Set();
    const ordered = [];
    if (primary && typeof primary === 'string' && primary.trim()) {
        ordered.push(primary.trim());
        seen.add(primary.trim());
    }
    if (candidates && typeof candidates === 'object') {
        for (const key of PICKER_CANDIDATE_ORDER) {
            const val = candidates[key];
            if (val && typeof val === 'string' && val.trim() && !seen.has(val.trim())) {
                ordered.push(val.trim());
                seen.add(val.trim());
            }
        }
    }
    return ordered;
}

function isValidSelectorString(sel) {
    return typeof sel === 'string' && sel.trim().length > 0;
}

async function probeAttached(page, selector, probeTimeoutMs, signal, frameChain) {
    try {
        const locator = buildPlaywrightLocator(page, selector, frameChain);
        await locator.waitFor({ state: 'attached', timeout: probeTimeoutMs, signal });
        return { locator, error: null };
    } catch (err) {
        // Check if aborted
        if (signal && signal.aborted) {
            return { locator: null, error: 'Aborted', aborted: true };
        }
        const msg = err && err.message ? err.message : String(err);
        if (msg.includes('aborted') || msg.includes('AbortError') || err.name === 'AbortError') {
            return { locator: null, error: 'Aborted', aborted: true };
        }
        // waitFor throws a strict-mode violation when the selector resolves to
        // several elements. Distinguish that "attached but ambiguous" case from
        // a genuinely missing element by counting matches.
        try {
            const locator = buildPlaywrightLocator(page, selector, frameChain);
            const matches = await locator.count();
            if (matches > 1) return { locator, error: null, ambiguous: true };
        } catch {
            // fall through to not-attached
        }
        return { locator: null, error: msg };
    }
}

// Returns how many elements a locator currently matches. Falls back to 1 on
// transient errors so a resolved-but-unknowable count is treated as usable.
async function countMatches(locator) {
    try {
        return await locator.count();
    } catch {
        return 1;
    }
}

const AMBIGUOUS_GETBYTEXT = /^getByText\(\s*(['"])((?:[^\\]|\\.)*)\1\s*\)\s*;?$/;
// Captura tanto el rol como el name de un getByRole('rol', { name: 'nombre' })
const AMBIGUOUS_GETBYROLE =
    /^getByRole\(\s*['"]([^'"]+)['"]\s*,\s*\{\s*[^}]*name\s*:\s*['"]([^'"]+)['"]/i;

// If a persisted getByText or getByRole selector matches several elements
// (substring match for text, substring match for role name),
// retry it with Playwright's { exact: true } option which the element picker
// confirms as unique before storing it.
async function disambiguateSelector(page, selector, frameChain) {
    const trimmed = (selector || '').trim();
    const root = resolveFrameRoot(page, frameChain);

    // Strategy 1: Handle getByText with exact:true
    const textMatch = trimmed.match(AMBIGUOUS_GETBYTEXT);
    if (textMatch) {
        const text = textMatch[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
        try {
            const exactLocator = root.getByText(text, { exact: true });
            const exactCount = await exactLocator.count();
            if (exactCount === 1) {
                const escaped = String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                return {
                    locator: exactLocator,
                    selector: `getByText('${escaped}', { exact: true })`,
                };
            }

            const softLocator = root.getByText(text);
            const softCount = await softLocator.count();
            if (softCount === 1) {
                return {
                    locator: softLocator,
                    selector: `getByText('${text}')`,
                };
            }
        } catch {
            // getByText probe failed — fall through to the next strategy
        }
    }

    // Strategy 2: Handle getByRole with exact:true
    const roleMatch = trimmed.match(AMBIGUOUS_GETBYROLE);
    if (roleMatch) {
        const actualRole = roleMatch[1];
        const roleName = roleMatch[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
        try {
            // Try with exact: true using the actual role and name from the selector
            const roleExactLocator = root.getByRole(actualRole, { name: roleName, exact: true });
            const roleExactCount = await roleExactLocator.count();
            if (roleExactCount === 1) {
                return {
                    locator: roleExactLocator,
                    selector: `getByRole('${actualRole}', { name: '${roleName}', exact: true })`,
                };
            }

            // Try without exact using the actual role and name from the selector
            const roleLocator = root.getByRole(actualRole, { name: roleName });
            const roleCount = await roleLocator.count();
            if (roleCount === 1) {
                return {
                    locator: roleLocator,
                    selector: `getByRole('${actualRole}', { name: '${roleName}' })`,
                };
            }
        } catch {
            // getByRole probe failed — fall through
        }
    }

    return null;
}

/**
 * Intenta encontrar un data-testid o id único entre los elementos que
 * coinciden con el locator actual. Si lo encuentra, devuelve un selector
 * CSS determinista ([data-testid="..."] o #id) que resuelve a un único
 * elemento. Esto se aplica ANTES de las estrategias de { exact: true } para
 * priorizar atributos estables sobre coincidencia de texto.
 */
async function findUniqueAttributeSelector(page, locator, frameChain) {
    try {
        const count = await locator.count();
        if (count === 0 || count > 20) return null;

        const root = resolveFrameRoot(page, frameChain);
        const handles = await locator.all();
        for (const handle of handles) {
            // data-testid tiene prioridad sobre id
            const testId = await handle.getAttribute('data-testid');
            if (testId) {
                const testIdCount = await root.locator(`[data-testid="${testId}"]`).count();
                if (testIdCount === 1) {
                    return `[data-testid="${testId}"]`;
                }
            }

            const id = await handle.getAttribute('id');
            if (id) {
                const idCount = await root.locator(`#${id}`).count();
                if (idCount === 1) {
                    return `#${id}`;
                }
            }
        }
    } catch {
        // Attribute inspection failed — no deterministic candidate
    }
    return null;
}

async function resolveTarget({ page, target, scope, timeout = 30000, signal, frameChain }) {
    const effectiveFrameChain = normalizeFrameChain(frameChain ?? target?.frameChain);
    // Resolve lazily: most paths build the frame root inside buildPlaywrightLocator
    // already, and creating a second FrameLocator per resolution is wasteful.
    const getRoot = () =>
        effectiveFrameChain.length ? resolveFrameRoot(page, effectiveFrameChain) : page;

    if (scope === 'page') {
        return {
            locator: getRoot().locator('body'),
            usedSelector: 'body',
            selectorType: 'page',
            resolution: 'page',
            candidatesTried: [],
            errors: [],
            frameChain: effectiveFrameChain,
        };
    }

    const primary = target?.selector;
    const candidates = target?.candidates;
    const selectorType = target?.selectorType || 'unknown';

    if (!isValidSelectorString(primary)) {
        return {
            locator: null,
            usedSelector: null,
            selectorType,
            resolution: 'none',
            candidatesTried: [],
            errors: ['No valid primary selector provided'],
            frameChain: effectiveFrameChain,
        };
    }

    const orderedCandidates = deduplicateCandidates(primary, candidates);

    if (orderedCandidates.length <= 1) {
        const normalized = await normalizeSelectorForDotId(page, primary, effectiveFrameChain);
        const locator = buildPlaywrightLocator(page, normalized, effectiveFrameChain);
        const matches = await countMatches(locator);
        if (matches > 1) {
            // Paso 1: intentar encontrar data-testid o id único en los elementos coincidentes
            const uniqueAttr = await findUniqueAttributeSelector(
                page,
                locator,
                effectiveFrameChain,
            );
            if (uniqueAttr) {
                const uniqueLocator = buildPlaywrightLocator(page, uniqueAttr, effectiveFrameChain);
                const uniqueMatches = await countMatches(uniqueLocator);
                if (uniqueMatches === 1) {
                    return {
                        locator: uniqueLocator,
                        usedSelector: uniqueAttr,
                        selectorType: 'deterministic',
                        resolution: 'primary',
                        candidatesTried: [{ selector: uniqueAttr, status: 'attached' }],
                        errors: [],
                        frameChain: effectiveFrameChain,
                    };
                }
            }

            // Paso 2: probar { exact: true } en getByText / getByRole
            const exact = await disambiguateSelector(page, primary, effectiveFrameChain);
            if (exact) {
                return {
                    locator: exact.locator,
                    usedSelector: exact.selector,
                    selectorType: 'text',
                    resolution: 'primary',
                    candidatesTried: [{ selector: exact.selector, status: 'attached' }],
                    errors: [],
                    frameChain: effectiveFrameChain,
                };
            }
        }
        return {
            locator,
            usedSelector: primary,
            selectorType,
            resolution: 'primary',
            candidatesTried: [{ selector: primary, status: 'used' }],
            errors: [],
            frameChain: effectiveFrameChain,
        };
    }

    const probeMs = Math.min(1500, timeout || 30000);
    const candidatesTried = [];
    const errors = [];
    let aborted = false;

    for (const candidate of orderedCandidates) {
        const probe = await probeAttached(page, candidate, probeMs, signal, effectiveFrameChain);
        if (probe.locator) {
            const matches = probe.ambiguous === true ? 2 : await countMatches(probe.locator);
            if (matches > 1) {
                // Playwright strict mode: a locator resolving to several
                // elements cannot drive a single-element action. Skip it and
                // keep looking for the next unambiguous candidate.
                candidatesTried.push({
                    selector: candidate,
                    status: 'ambiguous',
                    count: matches,
                });
                continue;
            }
            candidatesTried.push({ selector: candidate, status: 'attached' });
            return {
                locator: probe.locator,
                usedSelector: candidate,
                selectorType:
                    PICKER_CANDIDATE_ORDER.find((k) => candidates?.[k] === candidate) || 'fallback',
                resolution: candidate === primary ? 'primary' : 'fallback',
                candidatesTried,
                errors,
                frameChain: effectiveFrameChain,
            };
        }
        candidatesTried.push({ selector: candidate, status: 'not-attached', error: probe.error });
        if (probe.error) errors.push(`${candidate}: ${probe.error}`);
        if (probe.aborted) aborted = true;
    }

    const normalized = await normalizeSelectorForDotId(page, primary, effectiveFrameChain);
    let locator = buildPlaywrightLocator(page, normalized, effectiveFrameChain);
    let usedSelector = primary;
    let effectiveSelectorType = selectorType;
    const matches = await countMatches(locator);

    if (matches > 1) {
        let resolved = false;

        // Paso 1: intentar encontrar data-testid o id único en los elementos coincidentes
        const uniqueAttr = await findUniqueAttributeSelector(page, locator, effectiveFrameChain);
        if (uniqueAttr) {
            const uniqueLocator = buildPlaywrightLocator(page, uniqueAttr, effectiveFrameChain);
            if ((await countMatches(uniqueLocator)) === 1) {
                locator = uniqueLocator;
                usedSelector = uniqueAttr;
                effectiveSelectorType = 'deterministic';
                candidatesTried.push({
                    selector: usedSelector,
                    status: 'deterministic-fallback',
                });
                resolved = true;
            }
        }

        // Paso 2: probar { exact: true } en getByText / getByRole
        if (!resolved) {
            const exact = await disambiguateSelector(page, primary, effectiveFrameChain);
            if (exact) {
                locator = exact.locator;
                usedSelector = exact.selector;
                effectiveSelectorType = 'text';
                candidatesTried.push({ selector: usedSelector, status: 'attached' });
                resolved = true;
            }
        }

        // Paso 3: fallback determinista por ranking del DOM (scope del frame)
        if (!resolved) {
            const dom = effectiveFrameChain.length
                ? await getRoot()
                      .locator('html')
                      .evaluate((el) => el.outerHTML)
                : await page.evaluate(() => document.documentElement.outerHTML);
            const ranked = SelectorRanker.rankCandidates({
                domSnippet: dom,
                originalSelector: primary,
            });
            const best = ranked[0];
            if (best && best.confidence > 0 && !best.ambiguity) {
                const candidateLocator = buildPlaywrightLocator(
                    page,
                    best.selector,
                    effectiveFrameChain,
                );
                if ((await countMatches(candidateLocator)) === 1) {
                    locator = candidateLocator;
                    usedSelector = best.selector;
                    effectiveSelectorType = 'deterministic';
                    candidatesTried.push({
                        selector: usedSelector,
                        status: 'deterministic-fallback',
                    });
                }
            }
        }
    }

    candidatesTried.push({ selector: usedSelector, status: 'used-as-last-resort' });
    return {
        locator,
        usedSelector,
        selectorType: effectiveSelectorType,
        resolution: matches > 1 && usedSelector === primary ? 'none-ambiguous' : 'none',
        candidatesTried,
        errors,
        aborted,
        frameChain: effectiveFrameChain,
    };
}

const SELECTOR_FIELDS_BY_ACTION = {
    click: ['selector'],
    type_text: ['selector'],
    fill_form: ['formSelector', 'submitSelector'],
    find_element: ['selector'],
    wait_visible: ['selector'],
    select_option: ['selector', 'containerSelector'],
    hover: ['selector'],
    mouse_move: ['selector'],
    scroll: ['selector'],
    drag_drop: ['sourceSelector', 'targetSelector'],
    upload_file: ['selector'],
    take_screenshot: ['selector'],
    extract_text: ['selector'],
    get_set_content: ['selector'],
    wait_for_element: ['selector'],
    save_dom: ['selector'],
};

function resolveSelectors(opts, actionName) {
    const fields = SELECTOR_FIELDS_BY_ACTION[actionName] || [];
    const resolved = { ...opts };

    // Frame scope is a property of the target, not of the session. Normalize
    // it here so every handler receives the same canonical string[] shape.
    if (resolved.frameChain !== undefined || resolved.target?.frameChain !== undefined) {
        resolved.frameChain = normalizeFrameChain(
            resolved.frameChain ?? resolved.target?.frameChain,
        );
    }
    if (resolved.target && typeof resolved.target === 'object') {
        resolved.target = {
            ...resolved.target,
            frameChain: normalizeFrameChain(resolved.target.frameChain ?? resolved.frameChain),
        };
    }

    if (fields.length === 0) return resolved;

    for (const field of fields) {
        if (resolved[field]) {
            resolved[field] = convertPlaywrightLocator(resolved[field]);
        }
    }

    if (actionName === 'fill_form' && resolved.fields && Array.isArray(resolved.fields)) {
        resolved.fields = resolved.fields.map((field) => ({
            ...field,
            selector: convertPlaywrightLocator(field.selector),
        }));
    }

    return resolved;
}

export {
    extractQuotedValue,
    splitLocatorChain,
    splitLocatorChainCalls,
    buildChainedLocator,
    buildPlaywrightLocator,
    buildLocatorFromRoot,
    convertPlaywrightLocator,
    isPlaywrightLocator,
    normalizeFrameChain,
    resolveFrameRoot,
    buildFrameChainExpression,
    createFrameScopedPage,
    hasEmbeddedFrameChain,
    normalizeSelectorForDotId,
    SELECTOR_FIELDS_BY_ACTION,
    resolveSelectors,
    PICKER_CANDIDATE_ORDER,
    resolveTarget,
};
