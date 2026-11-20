/**
 * Mapper for the `extract_text` node.
 *
 * Runtime contract (see plugins/core-data/handlers/extract_text.js):
 *   1. resolve the selector with buildPlaywrightLocator
 *   2. wait for the single element to be visible
 *   3. read locator.innerText() and trim it
 *   4. store it in variableManager under `variableName`
 *
 * Generated code mirrors those four steps. Selector translation is delegated
 * to core/locatorCode.js so a `getByRole(...)` selector is never emitted as
 * `page.locator(...)`.
 */

import { buildLocatorCode } from '../core/locatorCode.js';
import { escapeForDoubleQuotes } from '../core/escapeUtils.js';

const RESERVED = {
    javascript: new Set([
        'await',
        'break',
        'case',
        'catch',
        'class',
        'const',
        'continue',
        'debugger',
        'default',
        'delete',
        'do',
        'else',
        'enum',
        'export',
        'extends',
        'false',
        'finally',
        'for',
        'function',
        'if',
        'import',
        'in',
        'instanceof',
        'let',
        'new',
        'null',
        'return',
        'static',
        'super',
        'switch',
        'this',
        'throw',
        'true',
        'try',
        'typeof',
        'var',
        'void',
        'while',
        'with',
        'yield',
    ]),
    python: new Set([
        'False',
        'None',
        'True',
        'and',
        'as',
        'assert',
        'async',
        'await',
        'break',
        'class',
        'continue',
        'def',
        'del',
        'elif',
        'else',
        'except',
        'finally',
        'for',
        'from',
        'global',
        'if',
        'import',
        'in',
        'is',
        'lambda',
        'nonlocal',
        'not',
        'or',
        'pass',
        'raise',
        'return',
        'try',
        'while',
        'with',
        'yield',
    ]),
    java: new Set([
        'abstract',
        'assert',
        'boolean',
        'break',
        'byte',
        'case',
        'catch',
        'char',
        'class',
        'const',
        'continue',
        'default',
        'do',
        'double',
        'else',
        'enum',
        'extends',
        'final',
        'finally',
        'float',
        'for',
        'if',
        'implements',
        'import',
        'instanceof',
        'int',
        'interface',
        'long',
        'native',
        'new',
        'package',
        'private',
        'protected',
        'public',
        'return',
        'short',
        'static',
        'strictfp',
        'super',
        'switch',
        'synchronized',
        'this',
        'throw',
        'throws',
        'transient',
        'try',
        'void',
        'volatile',
        'while',
    ]),
    csharp: new Set([
        'abstract',
        'as',
        'base',
        'bool',
        'break',
        'byte',
        'case',
        'catch',
        'char',
        'checked',
        'class',
        'const',
        'continue',
        'decimal',
        'default',
        'delegate',
        'do',
        'double',
        'else',
        'enum',
        'event',
        'explicit',
        'extern',
        'false',
        'finally',
        'fixed',
        'float',
        'for',
        'foreach',
        'goto',
        'if',
        'implicit',
        'in',
        'int',
        'interface',
        'internal',
        'is',
        'lock',
        'long',
        'namespace',
        'new',
        'null',
        'object',
        'operator',
        'out',
        'override',
        'params',
        'private',
        'protected',
        'public',
        'readonly',
        'ref',
        'return',
        'sbyte',
        'sealed',
        'short',
        'sizeof',
        'stackalloc',
        'static',
        'string',
        'struct',
        'switch',
        'this',
        'throw',
        'true',
        'try',
        'typeof',
        'uint',
        'ulong',
        'unchecked',
        'unsafe',
        'ushort',
        'using',
        'virtual',
        'void',
        'volatile',
        'while',
    ]),
};

/**
 * Turns a user-provided variable name into a valid identifier for `lang`.
 * Names are already validated by the UI, but code generation must never emit
 * invalid code because a flow was imported or hand-edited.
 */
export function sanitizeIdentifier(name, lang) {
    const normalizedLang = String(lang || 'javascript').toLowerCase();
    let identifier = String(name ?? '')
        .trim()
        .replace(/[^A-Za-z0-9_$]/g, '_');

    if (!identifier) identifier = 'extractedText';
    if (/^[0-9]/.test(identifier)) identifier = `_${identifier}`;

    if (RESERVED[normalizedLang]?.has(identifier)) {
        identifier = `${identifier}_`;
    }

    return identifier;
}

function numericTimeout(value) {
    const timeout = Number(value);
    return Number.isFinite(timeout) && timeout > 0 ? timeout : 0;
}

function emptyGuardCode(identifier, selector, lang) {
    const message = `Extract Text: selector "${selector}" returned empty visible text.`;
    switch (lang) {
        case 'javascript':
        case 'typescript':
            return `if (!${identifier}) throw new Error(${JSON.stringify(message)});`;
        case 'python':
            return `if not ${identifier}: raise AssertionError(${JSON.stringify(message)})`;
        case 'java':
            return `if (${identifier}.isEmpty()) throw new AssertionError(${JSON.stringify(message)});`;
        case 'csharp':
            return `if (string.IsNullOrEmpty(${identifier})) throw new Exception(${JSON.stringify(message)});`;
        default:
            return '';
    }
}

function jsExtract(identifier, locator, timeout, ifEmpty, selector) {
    const locatorVar = `${identifier}Locator`;
    const waitOptions = timeout
        ? `{ state: 'visible', timeout: ${timeout} }`
        : `{ state: 'visible' }`;
    const lines = [
        `const ${locatorVar} = ${locator};`,
        `await ${locatorVar}.waitFor(${waitOptions});`,
        `const ${identifier} = (await ${locatorVar}.innerText()).trim();`,
    ];
    if (ifEmpty === 'fail') lines.push(emptyGuardCode(identifier, selector, 'javascript'));
    return lines.join('\n');
}

function pythonExtract(identifier, locator, timeout, ifEmpty, selector) {
    const locatorVar = `${identifier}_locator`;
    const waitOptions = timeout ? `state="visible", timeout=${timeout}` : `state="visible"`;
    const lines = [
        `${locatorVar} = ${locator}`,
        `await ${locatorVar}.wait_for(${waitOptions})`,
        `${identifier} = (await ${locatorVar}.inner_text()).strip()`,
    ];
    if (ifEmpty === 'fail') lines.push(emptyGuardCode(identifier, selector, 'python'));
    return lines.join('\n');
}

function javaExtract(identifier, locator, timeout, ifEmpty, selector) {
    const locatorVar = `${identifier}Locator`;
    const options = timeout
        ? `new Locator.WaitForOptions().setState(WaitForState.VISIBLE).setTimeout(${timeout})`
        : `new Locator.WaitForOptions().setState(WaitForState.VISIBLE)`;
    const lines = [
        `Locator ${locatorVar} = ${locator};`,
        `${locatorVar}.waitFor(${options});`,
        `String ${identifier} = ${locatorVar}.innerText().trim();`,
    ];
    if (ifEmpty === 'fail') lines.push(emptyGuardCode(identifier, selector, 'java'));
    return lines.join('\n');
}

function csharpExtract(identifier, locator, timeout, ifEmpty, selector) {
    const locatorVar = `${identifier}Locator`;
    const options = timeout
        ? `new() { State = WaitForState.Visible, Timeout = ${timeout} }`
        : `new() { State = WaitForState.Visible }`;
    const lines = [
        `var ${locatorVar} = ${locator};`,
        `await ${locatorVar}.WaitForAsync(${options});`,
        `var ${identifier} = (await ${locatorVar}.InnerTextAsync()).Trim();`,
    ];
    if (ifEmpty === 'fail') lines.push(emptyGuardCode(identifier, selector, 'csharp'));
    return lines.join('\n');
}

function cypressExtract(identifier, locator, ifEmpty, selector) {
    const guard =
        ifEmpty === 'fail'
            ? `\n    if (!${identifier}) throw new Error(${JSON.stringify(
                  `Extract Text: selector "${selector}" returned empty visible text.`,
              )});`
            : '';
    return (
        `${locator}.invoke('text').then((text) => {\n` +
        `    const ${identifier} = text.trim();${guard}\n` +
        `});`
    );
}

function seleniumExtract(identifier, locator, ifEmpty, selector, lang) {
    let assignment;
    let guard = '';

    switch (lang) {
        case 'python':
            assignment = `${identifier} = ${locator}.text.strip()`;
            if (ifEmpty === 'fail')
                guard = `\nif not ${identifier}: raise AssertionError(${JSON.stringify(
                    `Extract Text: selector "${selector}" returned empty visible text.`,
                )})`;
            break;
        case 'java':
            assignment = `String ${identifier} = ${locator}.getText().trim();`;
            if (ifEmpty === 'fail') guard = `\n${emptyGuardCode(identifier, selector, 'java')}`;
            break;
        case 'csharp':
            assignment = `var ${identifier} = ${locator}.Text.Trim();`;
            if (ifEmpty === 'fail') guard = `\n${emptyGuardCode(identifier, selector, 'csharp')}`;
            break;
        default:
            assignment = `const ${identifier} = ${locator}.getText().trim();`;
            break;
    }

    return `${assignment}${guard}`;
}

function unsupportedComment(selector, lang, framework) {
    const commentChar = String(lang).toLowerCase() === 'python' ? '#' : '//';
    const shown = escapeForDoubleQuotes(String(selector ?? ''));
    return (
        `${commentChar} extract_text: selector "${shown}" is a Playwright semantic locator ` +
        `and cannot be translated faithfully to ${framework}. Re-pick the element with a CSS selector.`
    );
}

export const ExtractionMapper = {
    type: ['extract_text'],

    getCode: (params, lang, _index, framework = 'playwright') => {
        const normalizedLang = String(lang || 'javascript').toLowerCase();
        const normalizedFramework = String(framework || 'playwright').toLowerCase();
        const selector = params.selector || '';
        const variableName = params.variableName || 'extractedText';
        const ifEmpty = params.ifEmpty === 'fail' ? 'fail' : 'ok';
        const timeout = numericTimeout(params.timeout);
        const identifier = sanitizeIdentifier(variableName, normalizedLang);

        if (!selector) {
            const commentChar = normalizedLang === 'python' ? '#' : '//';
            return `${commentChar} extract_text: no selector configured for "${variableName}"`;
        }

        const locator = buildLocatorCode(selector, normalizedLang, normalizedFramework);

        if (!locator) {
            return unsupportedComment(selector, normalizedLang, normalizedFramework);
        }

        if (normalizedFramework === 'cypress') {
            return cypressExtract(identifier, locator, ifEmpty, selector);
        }

        if (normalizedFramework === 'selenium') {
            return seleniumExtract(identifier, locator, ifEmpty, selector, normalizedLang);
        }

        switch (normalizedLang) {
            case 'javascript':
            case 'typescript':
                return jsExtract(identifier, locator, timeout, ifEmpty, selector);
            case 'python':
                return pythonExtract(identifier, locator, timeout, ifEmpty, selector);
            case 'java':
                return javaExtract(identifier, locator, timeout, ifEmpty, selector);
            case 'csharp':
                return csharpExtract(identifier, locator, timeout, ifEmpty, selector);
            default:
                return unsupportedComment(selector, normalizedLang, normalizedFramework);
        }
    },
};
