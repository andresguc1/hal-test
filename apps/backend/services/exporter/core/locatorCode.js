/**
 * Selector → locator expression for code generation.
 *
 * The runtime resolves SmartPicker selectors with `buildPlaywrightLocator`
 * (CSS, XPath, bare `getBy*` calls and `page.*` chains). Generated code must
 * describe the same locator instead of blindly wrapping the string in
 * `page.locator(...)`, which is invalid for `getByRole(...)` and friends.
 *
 * This module is intentionally side-effect free and framework-aware:
 *   - Playwright: full semantic support for JS/TS, Python, Java and C#.
 *   - Cypress / Selenium: only CSS/XPath can be expressed faithfully; a
 *     semantic selector returns `null` so the caller can emit an explicit
 *     "not translatable" comment instead of broken code.
 */

import { escapeForTemplateLiteral, escapeForDoubleQuotes } from './escapeUtils.js';

const GET_BY_METHODS = [
    'getByRole',
    'getByText',
    'getByLabel',
    'getByPlaceholder',
    'getByTestId',
    'getByAltText',
    'getByTitle',
];

const OPTION_KEYS = new Set([
    'name',
    'exact',
    'level',
    'checked',
    'expanded',
    'pressed',
    'selected',
    'disabled',
    'includeHidden',
]);

/** Splits a `page.a(...).b(...)` chain on top-level dots only. */
function splitChain(selector) {
    const parts = [];
    let current = '';
    let depth = 0;
    let quote = null;

    for (let i = 0; i < selector.length; i++) {
        const char = selector[i];

        if (quote) {
            current += char;
            if (char === '\\' && i + 1 < selector.length) {
                current += selector[++i];
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }

        if (char === "'" || char === '"') {
            quote = char;
            current += char;
            continue;
        }

        if (char === '(' || char === '{' || char === '[') depth++;
        if (char === ')' || char === '}' || char === ']') depth--;

        if (char === '.' && depth === 0) {
            parts.push(current);
            current = '';
            continue;
        }

        current += char;
    }

    if (current) parts.push(current);
    return parts;
}

function isXPath(value) {
    const trimmed = value.trim();
    return (
        trimmed.startsWith('//') ||
        trimmed.startsWith('../') ||
        trimmed.startsWith('./') ||
        trimmed.startsWith('(//')
    );
}

function cssOrXPath(value) {
    return isXPath(value) ? { kind: 'xpath', value: value.trim() } : { kind: 'css', value };
}

/** Parses the first argument: a quoted string or a /regex/flags literal. */
function parseFirstArg(argsText) {
    const text = argsText.trim();
    if (!text) return { firstArg: null, rest: '' };

    const quote = text[0];
    if (quote === "'" || quote === '"') {
        let value = '';
        let i = 1;
        for (; i < text.length; i++) {
            const char = text[i];
            if (char === '\\' && i + 1 < text.length) {
                value += text[i + 1];
                i++;
            } else if (char === quote) {
                break;
            } else {
                value += char;
            }
        }
        return { firstArg: { type: 'string', value }, rest: text.slice(i + 1) };
    }

    if (text.startsWith('/')) {
        const end = text.lastIndexOf('/');
        if (end > 0) {
            return {
                firstArg: {
                    type: 'regex',
                    pattern: text.slice(1, end),
                    flags: text.slice(end + 1).trim(),
                },
                rest: '',
            };
        }
    }

    // Positional expression (e.g. a role constant). Keep the raw text.
    const comma = text.indexOf(',');
    const value = comma === -1 ? text : text.slice(0, comma);
    return {
        firstArg: { type: 'raw', value: value.trim() },
        rest: comma === -1 ? '' : text.slice(comma),
    };
}

function parseOptions(rest) {
    const text = rest.trim().replace(/^,/, '').trim();
    if (!text.startsWith('{')) return {};

    const body = text.slice(1, text.lastIndexOf('}'));
    const options = {};
    let current = '';
    let quote = null;
    const entries = [];

    for (let i = 0; i < body.length; i++) {
        const char = body[i];
        if (quote) {
            current += char;
            if (char === '\\' && i + 1 < body.length) {
                current += body[++i];
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }
        if (char === "'" || char === '"') {
            quote = char;
            current += char;
            continue;
        }
        if (char === ',') {
            entries.push(current);
            current = '';
            continue;
        }
        current += char;
    }
    if (current.trim()) entries.push(current);

    for (const entry of entries) {
        const colon = entry.indexOf(':');
        if (colon === -1) continue;
        const key = entry.slice(0, colon).trim();
        const raw = entry.slice(colon + 1).trim();
        if (!OPTION_KEYS.has(key)) continue;

        if (raw === 'true' || raw === 'false') {
            options[key] = raw === 'true';
        } else if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
            options[key] = Number(raw);
        } else {
            const parsed = parseFirstArg(raw);
            if (parsed.firstArg?.type === 'string') {
                options[key] = parsed.firstArg.value;
            } else if (parsed.firstArg?.type === 'regex') {
                options[key] = parsed.firstArg;
            }
        }
    }

    return options;
}

function parseCall(call) {
    const text = call.trim();
    const match = text.match(/^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/);
    if (!match) return null;

    const method = match[1];
    if (method !== 'locator' && !GET_BY_METHODS.includes(method)) return null;

    const { firstArg, rest } = parseFirstArg(match[2]);
    return { method, firstArg, options: parseOptions(rest) };
}

/**
 * Parses a selector into `{ base, steps }`.
 * `base` is `{ kind: 'css'|'xpath', value }` or null when the locator starts
 * with a `getBy*` call. `steps` are parsed calls in order.
 */
export function parseSelector(selector) {
    if (typeof selector !== 'string') return null;
    const trimmed = selector.trim();
    if (!trimmed) return null;

    const startsWithCall =
        trimmed.startsWith('page.') ||
        /^getBy[A-Za-z]+\s*\(/.test(trimmed) ||
        /^locator\s*\(/.test(trimmed);

    if (!startsWithCall) {
        return { base: cssOrXPath(trimmed), steps: [] };
    }

    const parts = splitChain(trimmed);
    const calls = (parts[0] === 'page' ? parts.slice(1) : parts).map(parseCall).filter(Boolean);

    if (calls.length === 0) {
        return { base: cssOrXPath(trimmed), steps: [] };
    }

    if (calls[0].method === 'locator') {
        return {
            base: cssOrXPath(calls[0].firstArg?.value ?? ''),
            steps: calls.slice(1),
        };
    }

    return { base: null, steps: calls };
}

// ── Playwright code emitters ────────────────────────────────────────────────

const JS_STRING = (value) => `\`${escapeForTemplateLiteral(value)}\``;
const DQ_STRING = (value) => `"${escapeForDoubleQuotes(value)}"`;

function jsArg(arg) {
    if (!arg) return 'null';
    if (arg.type === 'regex') return `new RegExp(${JS_STRING(arg.pattern)}, '${arg.flags}')`;
    if (arg.type === 'raw') return arg.value;
    return JS_STRING(arg.value);
}

function jsOptions(options) {
    const keys = Object.keys(options);
    if (keys.length === 0) return '';
    const body = keys
        .map((key) => {
            const value = options[key];
            if (value && typeof value === 'object' && value.type === 'regex') {
                return `${key}: new RegExp(${JS_STRING(value.pattern)}, '${value.flags}')`;
            }
            if (typeof value === 'boolean') return `${key}: ${value}`;
            if (typeof value === 'number') return `${key}: ${value}`;
            return `${key}: ${JS_STRING(value)}`;
        })
        .join(', ');
    return `, { ${body} }`;
}

function jsStep(step) {
    return `.${step.method}(${jsArg(step.firstArg)}${jsOptions(step.options)})`;
}

function buildPlaywrightJs(parsed) {
    const base = parsed.base ? `page.locator(${JS_STRING(parsed.base.value)})` : 'page';
    return parsed.steps.reduce((expr, step) => expr + jsStep(step), base);
}

function pythonArg(arg) {
    if (!arg) return 'None';
    if (arg.type === 'raw') return arg.value;
    // Python Playwright accepts strings for these APIs. Regex literals are
    // uncommon in SmartPicker output; using the pattern as a string keeps the
    // generated code runnable without requiring an `import re`.
    return DQ_STRING(arg.type === 'regex' ? arg.pattern : arg.value);
}

function pythonOptions(step) {
    const keys = Object.keys(step.options);
    if (keys.length === 0) return '';

    if (step.method === 'getByText' && keys.includes('exact')) {
        return `, exact=${step.options.exact ? 'True' : 'False'}`;
    }

    return keys
        .map((key) => {
            const snake = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
            const value = step.options[key];
            if (typeof value === 'boolean') return `, ${snake}=${value ? 'True' : 'False'}`;
            if (typeof value === 'number') return `, ${snake}=${value}`;
            return `, ${snake}=${DQ_STRING(value?.pattern ?? value)}`;
        })
        .join('');
}

function pythonStep(step) {
    const method = step.method.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    return `.${method}(${pythonArg(step.firstArg)}${pythonOptions(step)})`;
}

function buildPlaywrightPython(parsed) {
    const base = parsed.base ? `page.locator(${DQ_STRING(parsed.base.value)})` : 'page';
    return parsed.steps.reduce((expr, step) => expr + pythonStep(step), base);
}

function javaRoleConstant(role) {
    return String(role)
        .replace(/[^A-Za-z0-9]+/g, '_')
        .toUpperCase();
}

function javaArg(step) {
    const arg = step.firstArg;
    if (!arg) return 'null';
    if (step.method === 'getByRole') {
        if (arg.type === 'raw') return arg.value;
        return `AriaRole.${javaRoleConstant(arg.value)}`;
    }
    if (arg.type === 'raw') return arg.value;
    return DQ_STRING(arg.type === 'regex' ? arg.pattern : arg.value);
}

function javaOptions(step, receiverType) {
    const keys = Object.keys(step.options);
    if (keys.length === 0) return '';
    const optionsClass = `${receiverType}.${step.method}Options`;
    const setters = keys
        .map((key) => {
            const value = step.options[key];
            const setter = `set${key.charAt(0).toUpperCase()}${key.slice(1)}`;
            if (typeof value === 'boolean') return `.${setter}(${value})`;
            if (typeof value === 'number') return `.${setter}(${value})`;
            return `.${setter}(${DQ_STRING(value?.pattern ?? value)})`;
        })
        .join('');
    return `, new ${optionsClass}()${setters}`;
}

function javaStep(step, receiverType) {
    return `.${step.method}(${javaArg(step)}${javaOptions(step, receiverType)})`;
}

function buildPlaywrightJava(parsed) {
    let expression = parsed.base ? `page.locator(${DQ_STRING(parsed.base.value)})` : 'page';
    let receiverType = parsed.base ? 'Locator' : 'Page';
    for (const step of parsed.steps) {
        expression += javaStep(step, receiverType);
        receiverType = 'Locator';
    }
    return expression;
}

function csharpRoleConstant(role) {
    const cleaned = String(role).replace(/[^A-Za-z0-9]+/g, ' ');
    return cleaned
        .split(' ')
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join('');
}

function csharpArg(step) {
    const arg = step.firstArg;
    if (!arg) return 'null';
    if (step.method === 'getByRole') {
        if (arg.type === 'raw') return arg.value;
        return `AriaRole.${csharpRoleConstant(arg.value)}`;
    }
    if (arg.type === 'raw') return arg.value;
    return DQ_STRING(arg.type === 'regex' ? arg.pattern : arg.value);
}

function csharpOptions(step) {
    const keys = Object.keys(step.options);
    if (keys.length === 0) return '';
    const body = keys
        .map((key) => {
            const property = key.charAt(0).toUpperCase() + key.slice(1);
            const value = step.options[key];
            if (typeof value === 'boolean') return `${property} = ${value ? 'true' : 'false'}`;
            if (typeof value === 'number') return `${property} = ${value}`;
            return `${property} = ${DQ_STRING(value?.pattern ?? value)}`;
        })
        .join(', ');
    return `, new() { ${body} }`;
}

function csharpStep(step) {
    const method = `Get${step.method.slice(3)}`;
    return `.${method}(${csharpArg(step)}${csharpOptions(step)})`;
}

function buildPlaywrightCsharp(parsed) {
    const base = parsed.base ? `page.Locator(${DQ_STRING(parsed.base.value)})` : 'page';
    return parsed.steps.reduce((expr, step) => expr + csharpStep(step), base);
}

// ── Non-Playwright fallbacks ────────────────────────────────────────────────

function buildCypress(parsed) {
    if (parsed.steps.length > 0) return null;
    if (!parsed.base) return null;
    const value = DQ_STRING(parsed.base.value);
    return parsed.base.kind === 'xpath' ? `cy.xpath(${value})` : `cy.get(${value})`;
}

function buildSelenium(parsed, lang) {
    if (parsed.steps.length > 0) return null;
    if (!parsed.base) return null;

    const value = DQ_STRING(parsed.base.value);
    const locator =
        parsed.base.kind === 'xpath' ? `By.xpath(${value})` : `By.cssSelector(${value})`;

    switch (lang.toLowerCase()) {
        case 'python':
            return `driver.find_element(${locator})`;
        case 'java':
            return `driver.findElement(${locator})`;
        case 'csharp':
            return `driver.FindElement(${locator})`;
        case 'javascript':
        case 'typescript':
            return `driver.findElement(${locator})`;
        default:
            return null;
    }
}

/**
 * Builds a locator expression for the target language/framework.
 *
 * @param {string} selector - SmartPicker selector string.
 * @param {string} lang - javascript | typescript | python | java | csharp.
 * @param {string} [framework] - playwright (default) | cypress | selenium.
 * @returns {string|null} Locator expression, or null when the selector cannot
 *   be represented faithfully in that framework.
 */
export function buildLocatorCode(selector, lang, framework = 'playwright') {
    const parsed = parseSelector(selector);
    if (!parsed) return null;

    const normalizedLang = String(lang || 'javascript').toLowerCase();
    const normalizedFramework = String(framework || 'playwright').toLowerCase();

    if (normalizedFramework === 'cypress') return buildCypress(parsed);
    if (normalizedFramework === 'selenium') return buildSelenium(parsed, normalizedLang);

    switch (normalizedLang) {
        case 'javascript':
        case 'typescript':
            return buildPlaywrightJs(parsed);
        case 'python':
            return buildPlaywrightPython(parsed);
        case 'java':
            return buildPlaywrightJava(parsed);
        case 'csharp':
            return buildPlaywrightCsharp(parsed);
        default:
            return null;
    }
}

export default buildLocatorCode;
