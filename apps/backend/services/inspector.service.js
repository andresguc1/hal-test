import { emitElementPicked, emitElementSanitized } from '../socket.js';
/* global window, document, Element, Node, CSS */
import ollamaService from './OllamaService.js';
import { isPlaywrightLocator } from '../core/selector-utils.js';

/**
 * The client-side code injected into the browser.
 * This runs in the context of the Web Page, NOT Node.js.
 */
const injectInspectorUI = ({ frameChain = [], frameId = 'main' } = {}) => {
    const HIGHLIGHT_ID = 'haltest-inspector-highlight';

    // The same script is injected into every frame. `frameChain` is computed by
    // the Node side from Playwright's frame tree (the parent can see a
    // cross-origin <iframe> element even when its document is inaccessible),
    // so frame JS never has to derive its own cross-origin path.
    function framePrefix(chain) {
        if (!Array.isArray(chain) || !chain.length) return 'page';
        return `page${chain
            .map((host) => `.frameLocator('${escapeSelectorValue(host)}')`)
            .join('')}`;
    }

    function quoteExpression(value) {
        return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    }

    // Qualify a frame-local locator with its frame chain. Candidates stay
    // frame-relative inside generateSelector() and are qualified only here,
    // right before emission, so uniqueness checks remain scoped to the frame.
    function qualifySelector(selector, chain) {
        if (!Array.isArray(chain) || !chain.length) return selector;
        const value = String(selector || '')
            .trim()
            .replace(/^page\./, '');
        const prefix = framePrefix(chain);
        if (
            /^getBy/i.test(value) ||
            /^locator\(/.test(value) ||
            /^\/\//.test(value) ||
            /^\.\.\//.test(value) ||
            /^\(?\/\//.test(value)
        ) {
            return `${prefix}.${value}`;
        }
        return `${prefix}.locator(${quoteExpression(value)})`;
    }

    const IMPLICIT_ROLE_MAP = {
        BUTTON: 'button',
        A: 'link',
        INPUT: 'textbox',
        SELECT: 'combobox',
        TEXTAREA: 'textbox',
        H1: 'heading',
        H2: 'heading',
        H3: 'heading',
        NAV: 'navigation',
        MAIN: 'main',
        HEADER: 'banner',
        FOOTER: 'contentinfo',
    };

    if (window.__haltestInspectorActive) {
        console.log('[Inspector] Inspector already active, resetting...');
    }

    window.__haltestInspectorActive = true;

    window.__haltestInspectorCleanup = function () {
        const oldEl = document.getElementById(HIGHLIGHT_ID);
        if (oldEl) oldEl.remove();
        window.__haltestInspectorActive = false;
    };

    window.__haltestInspectorCleanup();

    let highlightEl = document.createElement('div');
    highlightEl.id = HIGHLIGHT_ID;
    Object.assign(highlightEl.style, {
        position: 'fixed',
        pointerEvents: 'none',
        background: 'rgba(64, 150, 255, 0.2)',
        border: '2px solid #4096ff',
        zIndex: '2147483647',
        transition: 'all 0.1s ease',
        display: 'none',
        borderRadius: '4px',
        boxSizing: 'border-box',
    });
    document.body.appendChild(highlightEl);

    function isDynamicId(id) {
        if (!id) return false;
        return /([0-9]{3,})/.test(id) || /([a-f0-9]{8}-[a-f0-9]{4})/.test(id);
    }

    function escapeSelectorValue(value) {
        if (value == null) return '';
        return String(value).replace(/'/g, "\\'");
    }

    function escapeXPathValue(value) {
        if (value == null) return '';
        const escaped = String(value).replace(/'/g, "\\'").replace(/"/g, '&quot;');
        if (escaped.includes("'")) {
            return `concat('${escaped.replace(/'/g, "', \"'\", '")}')`;
        }
        return escaped;
    }

    function generateSelector(el) {
        const candidates = {};

        const testIdAttrs = ['data-testid', 'data-test-id', 'data-test', 'data-cy'];
        for (const attr of testIdAttrs) {
            if (el.hasAttribute(attr)) {
                const testIdValue = el.getAttribute(attr);
                candidates.testId = `[${attr}="${testIdValue}"]`;
                if (attr === 'data-testid' || attr === 'data-test-id') {
                    candidates.playwrightTestId = `getByTestId('${escapeSelectorValue(testIdValue)}')`;
                }
                break;
            }
        }

        if (el.id && !isDynamicId(el.id)) {
            candidates.id = `#${window.CSS.escape(el.id)}`;
        }

        const ariaLabel = el.getAttribute('aria-label');
        const accessibleName = getAccessibleName(el);

        // Implicit role mapping - expanded to cover more elements
        const implicitRoleMap = {
            BUTTON: 'button',
            A: 'link',
            INPUT: 'textbox',
            SELECT: 'combobox',
            TEXTAREA: 'textbox',
            H1: 'heading',
            H2: 'heading',
            H3: 'heading',
            H4: 'heading',
            H5: 'heading',
            H6: 'heading',
            NAV: 'navigation',
            MAIN: 'main',
            HEADER: 'banner',
            FOOTER: 'contentinfo',
            FORM: 'form',
            IMG: 'img',
            LI: 'listitem',
            UL: 'list',
            OL: 'list',
            TABLE: 'table',
            TH: 'columnheader',
            TD: 'cell',
            TR: 'row',
            DL: 'list',
            DT: 'term',
            DD: 'definition',
            ARTICLE: 'article',
            SECTION: 'region',
            ASIDE: 'complementary',
            DIALOG: 'dialog',
            FIELDSET: 'group',
            LEGEND: 'legend',
            LABEL: 'label',
            OPTION: 'option',
            OPTGROUP: 'group',
            HR: 'separator',
            METER: 'meter',
            PROGRESS: 'progressbar',
            OUTPUT: 'status',
            MENU: 'menu',
            MENUITEM: 'menuitem',
        };

        // Generate getByRole if we have an accessible name (aria-label, innerText, etc.)
        const explicitRole = el.getAttribute('role');
        const role = explicitRole || implicitRoleMap[el.tagName] || el.tagName.toLowerCase();

        // Use aria-label if available, otherwise use accessible name from innerText/label
        const roleName = ariaLabel || accessibleName;
        if (roleName) {
            if (ariaLabel) {
                candidates.aria = `[aria-label="${ariaLabel}"]`;
            }
            candidates.playwrightRole = `getByRole('${role}', { name: '${escapeSelectorValue(roleName)}' })`;
        } else if (explicitRole) {
            // Has explicit role but no accessible name
            candidates.playwrightRole = `getByRole('${explicitRole}')`;
        }

        if (el.tagName === 'INPUT' && el.getAttribute('name')) {
            candidates.name = `input[name="${el.getAttribute('name')}"]`;
        }

        const placeholder = el.getAttribute('placeholder');
        if (placeholder && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
            candidates.playwrightPlaceholder = `getByPlaceholder('${escapeSelectorValue(placeholder)}')`;
        }

        // Generate getByLabel for any element with an associated label
        let labelText = null;
        const elId = el.getAttribute('id');
        if (elId) {
            try {
                const label = document.querySelector(`label[for="${window.CSS.escape(elId)}"]`);
                if (label) {
                    labelText = label.innerText.trim();
                }
            } catch (e) {
                // ignore selector errors
            }
        }
        if (!labelText) {
            const parentLabel = el.closest?.('label');
            if (parentLabel) {
                labelText = parentLabel.innerText
                    .trim()
                    .replace(el.value || el.innerText || '', '')
                    .trim();
            }
        }
        if (labelText) {
            candidates.playwrightLabel = `getByLabel('${escapeSelectorValue(labelText)}')`;
        }

        if (el.tagName === 'IMG' && el.hasAttribute('alt')) {
            const altText = el.getAttribute('alt');
            if (altText) {
                candidates.playwrightAltText = `getByAltText('${escapeSelectorValue(altText)}')`;
            }
        }

        const title = el.getAttribute('title');
        if (title && !candidates.playwrightLabel && !candidates.playwrightRole) {
            candidates.playwrightTitle = `getByTitle('${escapeSelectorValue(title)}')`;
        }

        // Generate getByText for elements with unique text content
        const text = el.innerText.trim();
        if (text && text.length < 60 && !text.includes('\n')) {
            // For any element with text content, generate XPath text and getByText
            candidates.text = `//${el.tagName.toLowerCase()}[contains(text(), ${escapeXPathValue(text)})]`;

            // Generate getByText for all elements with text content
            candidates.playwrightText = `getByText('${escapeSelectorValue(text)}')`;

            // Also generate getByRole for elements that have implicit roles but no aria-label
            if (!candidates.playwrightRole && implicitRoleMap[el.tagName]) {
                candidates.playwrightRole = `getByRole('${implicitRoleMap[el.tagName]}', { name: '${escapeSelectorValue(text)}' })`;
            }
        }

        candidates.cssPath = getCssPath(el);

        candidates.xpath = getXPath(el);

        if (candidates.playwrightTestId) {
            return {
                best: candidates.playwrightTestId,
                type: 'playwrightTestId',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };
        }
        if (candidates.playwrightRole) {
            const role = candidates.playwrightRole.match(/getByRole\('([^']+)'/)?.[1];
            const name = candidates.playwrightRole.match(/name:\s*['"]([^'"]+)['"]/)?.[1];
            const matchCount = countRoleMatches(role, name);
            if (matchCount > 1) {
                const contextChain = findStableContextChain(el);
                if (contextChain.length > 0) {
                    const resolved = countRoleMatchesInChain(role, name, contextChain);
                    if (resolved <= 1) {
                        candidates.playwrightRole = wrapWithContextChain(
                            candidates.playwrightRole.replace('page.', ''),
                            contextChain,
                        );
                        candidates.ambiguous = true;
                        candidates.context = contextChain[0];
                        candidates.contextChain = contextChain;
                        return {
                            best: candidates.playwrightRole,
                            type: 'playwrightRole',
                            all: candidates,
                            matchCount: resolved,
                            ambiguous: false,
                        };
                    } else {
                        const cardinality = getCardinalitySelector(
                            el,
                            candidates.playwrightRole,
                            (child) => matchesRoleAndName(child, role, name),
                        );
                        if (cardinality) {
                            candidates.playwrightRole = wrapWithContextChain(
                                cardinality,
                                contextChain,
                            );
                            candidates.ambiguous = true;
                            candidates.context = contextChain[0];
                            candidates.contextChain = contextChain;
                            candidates.cardinality = true;
                            return {
                                best: candidates.playwrightRole,
                                type: 'playwrightRole',
                                all: candidates,
                                matchCount: resolved,
                                ambiguous: false,
                            };
                        } else {
                            candidates.ambiguous = true;
                            return {
                                best: candidates.playwrightRole,
                                type: 'playwrightRole',
                                all: candidates,
                                matchCount,
                                ambiguous: true,
                            };
                        }
                    }
                } else {
                    const cardinality = getCardinalitySelector(
                        el,
                        candidates.playwrightRole,
                        (child) => matchesRoleAndName(child, role, name),
                    );
                    if (cardinality) {
                        candidates.playwrightRole = cardinality;
                        candidates.ambiguous = true;
                        candidates.cardinality = true;
                        return {
                            best: candidates.playwrightRole,
                            type: 'playwrightRole',
                            all: candidates,
                            matchCount: 1,
                            ambiguous: false,
                        };
                    } else {
                        candidates.ambiguous = true;
                        return {
                            best: candidates.playwrightRole,
                            type: 'playwrightRole',
                            all: candidates,
                            matchCount,
                            ambiguous: true,
                        };
                    }
                }
            }
            return {
                best: candidates.playwrightRole,
                type: 'playwrightRole',
                all: candidates,
                matchCount,
                ambiguous: false,
            };
        }
        if (candidates.playwrightLabel) {
            const labelValue = candidates.playwrightLabel.match(
                /getByLabel\(['"]([^'"]+)['"]\)/,
            )?.[1];
            const matchCount = countLabelMatches(labelValue);
            let resolved = matchCount;
            if (matchCount > 1) {
                const contextChain = findStableContextChain(el);
                if (contextChain.length > 0) {
                    candidates.playwrightLabel = wrapWithContextChain(
                        candidates.playwrightLabel.replace('page.', ''),
                        contextChain,
                    );
                    candidates.context = contextChain[0];
                    candidates.contextChain = contextChain;
                    resolved = 1;
                } else {
                    const cardinality = getCardinalitySelector(
                        el,
                        candidates.playwrightLabel,
                        (child) => matchesLabel(child, labelValue),
                    );
                    if (cardinality) {
                        candidates.playwrightLabel = cardinality;
                        candidates.cardinality = true;
                        resolved = 1;
                    } else {
                        candidates.ambiguous = true;
                    }
                }
            }
            return {
                best: candidates.playwrightLabel,
                type: 'playwrightLabel',
                all: candidates,
                matchCount: resolved,
                ambiguous: resolved > 1,
            };
        }
        if (candidates.playwrightPlaceholder) {
            const placeholderValue = candidates.playwrightPlaceholder.match(
                /getByPlaceholder\(['"]([^'"]+)['"]\)/,
            )?.[1];
            const matchCount = countPlaceholderMatches(placeholderValue);
            if (matchCount > 1) {
                candidates.playwrightPlaceholder = candidates.playwrightPlaceholder.replace(
                    'page.',
                    '',
                );
                candidates.ambiguous = true;
            }
            return {
                best: candidates.playwrightPlaceholder,
                type: 'playwrightPlaceholder',
                all: candidates,
                matchCount,
                ambiguous: matchCount > 1,
            };
        }
        if (candidates.playwrightAltText) {
            const altValue = candidates.playwrightAltText.match(
                /getByAltText\(['"]([^'"]+)['"]\)/,
            )?.[1];
            const matchCount = countAltTextMatches(altValue);
            if (matchCount > 1) {
                candidates.playwrightAltText = candidates.playwrightAltText.replace('page.', '');
                candidates.ambiguous = true;
            }
            return {
                best: candidates.playwrightAltText,
                type: 'playwrightAltText',
                all: candidates,
                matchCount,
                ambiguous: matchCount > 1,
            };
        }
        if (candidates.playwrightTitle) {
            const titleValue = candidates.playwrightTitle.match(
                /getByTitle\(['"]([^'"]+)['"]\)/,
            )?.[1];
            const matchCount = countTitleMatches(titleValue);
            if (matchCount > 1) {
                candidates.playwrightTitle = candidates.playwrightTitle.replace('page.', '');
                candidates.ambiguous = true;
            }
            return {
                best: candidates.playwrightTitle,
                type: 'playwrightTitle',
                all: candidates,
                matchCount,
                ambiguous: matchCount > 1,
            };
        }
        if (candidates.playwrightText) {
            const textValue = candidates.playwrightText.match(/getByText\(['"]([^'"]+)['"]\)/)?.[1];
            const substringCount = countSubstringTextMatches(textValue);
            if (substringCount > 1) {
                candidates.ambiguous = true;
                // getByText matches substrings, so `Close` can also match an
                // "If closed, it will not appear…" node. Prefer the exact text
                // variant when it is unique; otherwise fall back to the precise
                // CSS path instead of emitting a strict-mode-violating locator.
                const exactCount = countTextMatches(textValue);
                if (exactCount === 1) {
                    candidates.playwrightText = `getByText('${escapeSelectorValue(
                        textValue,
                    )}', { exact: true })`;
                    return {
                        best: candidates.playwrightText,
                        type: 'playwrightText',
                        all: candidates,
                        matchCount: 1,
                        ambiguous: false,
                    };
                } else {
                    candidates.playwrightText = candidates.playwrightText.replace('page.', '');
                    return {
                        best: candidates.cssPath,
                        type: 'cssPath',
                        all: candidates,
                        matchCount: 1,
                        ambiguous: false,
                    };
                }
            }
            return {
                best: candidates.playwrightText,
                type: 'playwrightText',
                all: candidates,
                matchCount: substringCount,
                ambiguous: substringCount > 1,
            };
        }
        if (candidates.testId)
            return {
                best: candidates.testId,
                type: 'testId',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };
        if (candidates.id)
            return {
                best: candidates.id,
                type: 'id',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };
        if (candidates.name)
            return {
                best: candidates.name,
                type: 'name',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };
        if (candidates.aria)
            return {
                best: candidates.aria,
                type: 'aria',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };
        if (candidates.text)
            return {
                best: candidates.text,
                type: 'text',
                all: candidates,
                matchCount: 1,
                ambiguous: false,
            };

        return {
            best: candidates.cssPath,
            type: 'cssPath',
            all: candidates,
            matchCount: 1,
            ambiguous: false,
        };
    }
    function getCssPath(el) {
        if (!(el instanceof Element)) return '';
        const path = [];
        while (el.nodeType === Node.ELEMENT_NODE) {
            let selector = el.nodeName.toLowerCase();
            if (el.id && !isDynamicId(el.id)) {
                selector += '#' + window.CSS.escape(el.id);
                path.unshift(selector);
                break;
            } else {
                let sib = el,
                    nth = 1;
                while ((sib = sib.previousElementSibling)) {
                    if (sib.nodeName.toLowerCase() == selector) nth++;
                }
                if (nth != 1) selector += ':nth-of-type(' + nth + ')';
            }
            path.unshift(selector);
            el = el.parentNode;
        }
        return path.join(' > ');
    }

    function getXPath(el) {
        if (!(el instanceof Element)) return '';
        const paths = [];
        while (el && el.nodeType === Node.ELEMENT_NODE) {
            let selector = el.nodeName.toLowerCase();
            if (el.id && !isDynamicId(el.id)) {
                selector += `[@id="${el.id}"]`;
                paths.unshift(selector);
                break;
            } else {
                let sib = el;
                let nth = 1;
                while ((sib = sib.previousElementSibling)) {
                    if (sib.nodeName.toLowerCase() == el.nodeName.toLowerCase()) nth++;
                }
                if (nth != 1) selector += `[${nth}]`;
            }
            paths.unshift(selector);
            el = el.parentNode;
        }
        return '//' + paths.join('/');
    }

    function getAccessibleName(el) {
        if (!(el instanceof Element)) return '';
        const ariaLabel = el.getAttribute('aria-label');
        if (ariaLabel) return ariaLabel.trim();

        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
            const parts = labelledBy.split(/\s+/);
            const text = parts
                .map((id) => {
                    const node = document.getElementById(id);
                    return node ? node.innerText.trim() : '';
                })
                .filter(Boolean)
                .join(' ');
            if (text) return text;
        }

        const role =
            el.getAttribute('role') || IMPLICIT_ROLE_MAP[el.tagName] || el.tagName.toLowerCase();
        if (
            [
                'button',
                'link',
                'textbox',
                'combobox',
                'checkbox',
                'radio',
                'heading',
                'listitem',
                'menuitem',
            ].includes(role)
        ) {
            const text = el.innerText.trim();
            if (text) return text;
        }

        const placeholder = el.getAttribute('placeholder');
        if (placeholder && (role === 'textbox' || role === 'combobox')) {
            return placeholder;
        }

        const title = el.getAttribute('title');
        if (title) return title;

        return '';
    }

    function isElementVisible(el) {
        if (!(el instanceof Element)) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = window.getComputedStyle(el);
        return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
    }

    function countRoleMatches(role, name) {
        if (!role || !name) return 0;
        const lowerName = name.toLowerCase();
        const elements = document.querySelectorAll('*');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            const elRole =
                el.getAttribute('role') ||
                IMPLICIT_ROLE_MAP[el.tagName] ||
                el.tagName.toLowerCase();
            if (elRole !== role) continue;
            const accessibleName = getAccessibleName(el);
            if (accessibleName.toLowerCase() === lowerName) {
                count++;
            }
        }
        return count;
    }

    function countRoleMatchesInChain(role, name, contextChain) {
        if (!role || !name || !contextChain || contextChain.length === 0)
            return countRoleMatches(role, name);

        const outerCtx = contextChain[0];
        let scope;
        if (outerCtx.name) {
            scope =
                document.querySelector(
                    `[role="${outerCtx.role}"][aria-label="${CSS.escape(outerCtx.name)}"]`,
                ) || document.querySelector(outerCtx.role);
        } else {
            scope = document.querySelector(`[role="${outerCtx.role}"]`);
        }
        if (!scope) return countRoleMatches(role, name);

        const lowerName = name.toLowerCase();
        const elements = scope.querySelectorAll('*');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            const elRole =
                el.getAttribute('role') ||
                IMPLICIT_ROLE_MAP[el.tagName] ||
                el.tagName.toLowerCase();
            if (elRole !== role) continue;
            const accessibleName = getAccessibleName(el);
            if (accessibleName.toLowerCase() === lowerName) {
                count++;
            }
        }
        return count;
    }

    function countTextMatches(text) {
        if (!text) return 0;
        const elements = document.querySelectorAll('*');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            if (el.children.length === 0) {
                const nodeText = el.innerText.trim();
                if (nodeText === text) {
                    count++;
                }
            }
        }
        return count;
    }

    // Emulates Playwright's getByText matching (case-insensitive, normalized
    // whitespace, substring) so the picker can detect selectors that will trip
    // strict mode at execution time. Only leaf text nodes are considered, which
    // mirrors the deepest-element matching Playwright performs.
    function countSubstringTextMatches(text) {
        if (!text) return 0;
        const needle = text.trim().replace(/\s+/g, ' ').toLowerCase();
        if (!needle) return 0;
        const elements = document.querySelectorAll('*');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            if (el.children.length === 0) {
                const nodeText = (el.innerText || '').trim().replace(/\s+/g, ' ').toLowerCase();
                if (nodeText && nodeText.includes(needle)) {
                    count++;
                }
            }
        }
        return count;
    }

    function countPlaceholderMatches(placeholder) {
        if (!placeholder) return 0;
        const elements = document.querySelectorAll('input, textarea, select');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            if (el.getAttribute('placeholder') === placeholder) {
                count++;
            }
        }
        return count;
    }

    function countLabelMatches(label) {
        if (!label) return 0;
        const lowerLabel = label.toLowerCase();
        const elements = document.querySelectorAll('input, select, textarea');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            const elId = el.getAttribute('id');
            if (elId) {
                try {
                    const labelEl = document.querySelector(
                        `label[for="${window.CSS.escape(elId)}"]`,
                    );
                    if (labelEl && labelEl.innerText.trim().toLowerCase() === lowerLabel) {
                        count++;
                        continue;
                    }
                } catch (e) {
                    // ignore
                }
            }
            const parentLabel = el.closest?.('label');
            if (parentLabel) {
                const labelText = parentLabel.innerText
                    .trim()
                    .replace(el.value || el.innerText || '', '')
                    .trim();
                if (labelText.toLowerCase() === lowerLabel) {
                    count++;
                }
            }
        }
        return count;
    }

    function countAltTextMatches(altText) {
        if (!altText) return 0;
        const elements = document.querySelectorAll('img[alt]');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            if (el.getAttribute('alt') === altText) {
                count++;
            }
        }
        return count;
    }

    function countTitleMatches(title) {
        if (!title) return 0;
        const elements = document.querySelectorAll('[title]');
        let count = 0;
        for (const el of elements) {
            if (!isElementVisible(el)) continue;
            if (el.getAttribute('title') === title) {
                count++;
            }
        }
        return count;
    }

    function findStableContextChain(el) {
        if (!el) return [];
        const contextRoles = [
            'dialog',
            'form',
            'fieldset',
            'navigation',
            'main',
            'header',
            'footer',
            'section',
            'aside',
            'article',
            'table',
            'list',
        ];
        const chain = [];
        let current = el.parentElement;
        while (current && current !== document.body && chain.length < 3) {
            const role =
                current.getAttribute('role') ||
                IMPLICIT_ROLE_MAP[current.tagName] ||
                current.tagName.toLowerCase();
            if (contextRoles.includes(role)) {
                const contextName = getAccessibleName(current);
                chain.push({ role, name: contextName || null });
            }
            current = current.parentElement;
        }
        return chain;
    }

    function wrapWithContextChain(locator, contextChain) {
        if (!contextChain || contextChain.length === 0) return locator;
        let result = 'page';
        for (const ctx of contextChain) {
            if (ctx.name) {
                result += `.getByRole('${ctx.role}', { name: '${escapeSelectorValue(ctx.name)}' })`;
            } else {
                result += `.locator('[role="${ctx.role}"]')`;
            }
        }
        result += `.${locator}`;
        return result;
    }

    function getCardinalitySelector(el, baseSelector, matchFn) {
        const parent = el.parentElement;
        if (!parent) return null;

        const siblings = Array.from(parent.children).filter((child) => {
            try {
                return matchFn(child);
            } catch {
                return false;
            }
        });

        if (siblings.length <= 1) return null;

        const index = siblings.indexOf(el);
        if (index === -1) return null;

        const tag = el.tagName.toLowerCase();
        return `page.locator('${tag}').nth(${index})`;
    }

    function matchesRoleAndName(el, role, name) {
        if (!role || !name) return false;
        const elRole =
            el.getAttribute('role') || IMPLICIT_ROLE_MAP[el.tagName] || el.tagName.toLowerCase();
        if (elRole !== role) return false;
        const accessibleName = getAccessibleName(el);
        return accessibleName.toLowerCase() === name.toLowerCase();
    }

    function matchesLabel(el, label) {
        if (!label) return false;
        const lowerLabel = label.toLowerCase();
        const elId = el.getAttribute('id');
        if (elId) {
            try {
                const labelEl = document.querySelector(`label[for="${window.CSS.escape(elId)}"]`);
                if (labelEl && labelEl.innerText.trim().toLowerCase() === lowerLabel) {
                    return true;
                }
            } catch {
                /* label lookup failed — fall through */
            }
        }
        const parentLabel = el.closest?.('label');
        if (parentLabel) {
            const labelText = parentLabel.innerText
                .trim()
                .replace(el.value || el.innerText || '', '')
                .trim();
            if (labelText.toLowerCase() === lowerLabel) return true;
        }
        return false;
    }

    function onMouseOver(e) {
        const el = e.target;
        if (el.id === HIGHLIGHT_ID) return;

        const rect = el.getBoundingClientRect();
        Object.assign(highlightEl.style, {
            display: 'block',
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
        });
    }

    function onClick(e) {
        console.log('[HaltestInspector] Element clicked:', e.target);
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const el = e.target;
        const result = generateSelector(el);
        console.log('[HaltestInspector] Selection result:', result);

        const qualifiedCandidates = {};
        for (const [key, value] of Object.entries(result.all || {})) {
            qualifiedCandidates[key] =
                typeof value === 'string' ? qualifySelector(value, frameChain) : value;
        }
        const qualifiedBest = qualifySelector(result.best, frameChain);

        const pickId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

        const semanticContext = {
            tagName: el.tagName.toLowerCase(),
            role: el.getAttribute('role') || null,
            ariaLabel: el.getAttribute('aria-label') || null,
            ariaDescribedby: el.getAttribute('aria-describedby') || null,
            text: el.innerText ? el.innerText.trim().substring(0, 150) : null,
            type: el.getAttribute('type') || null,
            name: el.getAttribute('name') || null,
            placeholder: el.getAttribute('placeholder') || null,
            href: el.getAttribute('href') || null,
            parentTag: el.parentElement ? el.parentElement.tagName.toLowerCase() : null,
            parentRole: el.parentElement ? el.parentElement.getAttribute('role') : null,
            parentText:
                el.parentElement && el.parentElement.innerText
                    ? el.parentElement.innerText.trim().substring(0, 100)
                    : null,
            siblingCount: el.parentElement ? el.parentElement.children.length : 0,
            siblingIndex: el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : -1,
        };

        cleanup();

        if (window.onElementSelected) {
            console.log('[HaltestInspector] Sending to backend via window.onElementSelected...');
            window.onElementSelected({
                pickId,
                selector: qualifiedBest,
                selectorType: result.type,
                candidates: qualifiedCandidates,
                strategy: result.type,
                frameChain: Array.isArray(frameChain) ? frameChain : [],
                frameId,
                htmlContext: el.innerText ? el.innerText.trim().substring(0, 400) : null,
                semanticContext,
                ambiguous: result.ambiguous || false,
                locatorContext: result.context || null,
                contextChain: result.contextChain || null,
                cardinality: result.cardinality || false,
                timestamp: new Date().toISOString(),
            });
        } else {
            console.error('[HaltestInspector] CRITICAL: window.onElementSelected not found!');
        }
    }

    function cleanup() {
        document.removeEventListener('mouseover', onMouseOver, true);
        document.removeEventListener('click', onClick, true);

        if (highlightEl) highlightEl.remove();

        window.__haltestInspectorActive = false;
    }

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('click', onClick, true);

    window.__haltestInspectorCleanup = cleanup;
};

// Walks the DOM of a parent frame and describes every host <iframe>, including
// hosts inside open shadow roots. Playwright CSS pierces open shadow roots, so
// `#host iframe` is a valid frameLocator target for the shadow case.
function collectHostIframesScript() {
    const result = [];
    const escapeAttr = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

    const hostSelector = (el) => {
        if (el.id) return `#${CSS.escape(el.id)}`;
        const name = el.getAttribute('name');
        if (name) return `iframe[name="${escapeAttr(name)}"]`;
        const title = el.getAttribute('title');
        if (title) return `iframe[title="${escapeAttr(title)}"]`;
        const src = el.getAttribute('src');
        if (src) return `iframe[src*="${escapeAttr(src.split('?')[0])}"]`;
        return 'iframe';
    };

    const visit = (root, prefix) => {
        Array.from(root.querySelectorAll('iframe, frame')).forEach((el, index) => {
            result.push({
                selector: `${prefix}${hostSelector(el)}`.trim(),
                name: el.getAttribute('name') || '',
                src: el.getAttribute('src') || '',
                srcdoc: el.getAttribute('srcdoc') || '',
                title: el.getAttribute('title') || '',
                index,
            });
        });
        Array.from(root.querySelectorAll('*')).forEach((host) => {
            if (host.shadowRoot) {
                const hostPrefix = `${prefix}${
                    host.id ? `#${CSS.escape(host.id)}` : host.tagName.toLowerCase()
                } `;
                visit(host.shadowRoot, hostPrefix);
            }
        });
    };

    visit(document, '');
    return result;
}

function absoluteUrl(src, baseUrl) {
    try {
        return new URL(src, baseUrl).href;
    } catch {
        return src;
    }
}

function matchHostIframe(hosts, frame, parentUrl) {
    const name = frame.name();
    const url = frame.url();
    let match = name ? hosts.find((h) => h.name === name) : null;

    if (!match && url && url !== 'about:blank' && url !== 'about:srcdoc') {
        const exact = hosts.find((h) => h.src && absoluteUrl(h.src, parentUrl) === url);
        match =
            exact ||
            hosts.find((h) => {
                if (!h.src) return false;
                const base = absoluteUrl(h.src, parentUrl).split('?')[0];
                return base && url.startsWith(base);
            });
    }
    if (!match && url === 'about:srcdoc') match = hosts.find((h) => h.srcdoc);
    if (!match) match = hosts.find((h) => h.selector.includes('iframe'));
    return match || { selector: 'iframe' };
}

async function collectFrameTargets(page) {
    const targets = [{ frame: page.mainFrame(), frameChain: [] }];

    const walk = async (parentFrame, parentChain) => {
        const children = parentFrame.childFrames();
        if (!children.length) return;
        const hosts = await parentFrame.evaluate(collectHostIframesScript).catch(() => []);
        const parentUrl = parentFrame.url();
        for (const child of children) {
            const host = matchHostIframe(hosts, child, parentUrl);
            const frameChain = [...parentChain, host.selector];
            targets.push({ frame: child, frameChain });
            await walk(child, frameChain);
        }
    };

    await walk(page.mainFrame(), []);
    return targets;
}

async function injectIntoAllFrames(page) {
    if (!page.__halIsPicking) return;
    const targets = await collectFrameTargets(page);
    for (const { frame, frameChain } of targets) {
        try {
            await frame.evaluate(injectInspectorUI, {
                frameChain,
                frameId: frameChain.length ? frameChain.join(' > ') : 'main',
            });
        } catch (err) {
            console.warn('[Inspector] Frame injection failed:', frameChain, err.message);
        }
    }
}

export async function startInspector(page) {
    if (!page || page.isClosed()) {
        throw new Error('No active page found to inspect.');
    }

    console.log('[Inspector] Starting inspection mode on page...');

    try {
        console.log('[Inspector] Exposing onElementSelected function...');
        await page.exposeFunction('onElementSelected', async (data) => {
            console.log(
                '[Inspector] 🎯 Element selected callback triggered with data:',
                JSON.stringify(data, null, 2),
            );

            const pickId = data.pickId || `${Date.now()}-${Math.random()}`;

            emitElementPicked({ ...data, pickId });

            (async () => {
                try {
                    // The picker already produces the best deterministic Playwright
                    // locator (getBy*). The AI may only ever UPGRADE a raw CSS/XPath
                    // pick to a Playwright locator — never DOWNGRADE a getBy* locator
                    // back to CSS. This keeps the smart picker deterministic and
                    // Playwright-first regardless of model output.
                    const originalIsPlaywright = isPlaywrightLocator(data.selector);

                    // If we already have a Playwright locator, only use AI if it can
                    // significantly improve it (e.g. the locator is ambiguous).
                    const shouldSanitize =
                        !originalIsPlaywright || (data.ambiguous && originalIsPlaywright);

                    let sanitized = null;
                    if (shouldSanitize) {
                        sanitized = await ollamaService.sanitizeSelector(
                            data.selector,
                            data.htmlContext,
                            data.selectorType,
                        );
                    }

                    const sanitizedIsPlaywright =
                        sanitized && isPlaywrightLocator(sanitized.sanitizedSelector);

                    // Only emit sanitized if the AI produced a genuine Playwright
                    // locator with high confidence. A CSS/XPath/fallback result is
                    // never allowed to replace the deterministic picker output.
                    if (sanitized && sanitized.confidence > 0.75 && sanitizedIsPlaywright) {
                        console.log(
                            `[Inspector] ✨ AI Optimized Selector — emitting element_sanitized: ${sanitized.sanitizedSelector} (confidence: ${sanitized.confidence})`,
                        );
                        emitElementSanitized({
                            pickId,
                            selector: sanitized.sanitizedSelector,
                            originalSelector: data.selector,
                            aiOptimized: true,
                            confidence: sanitized.confidence,
                            reasoning: sanitized.reasoning,
                        });
                    } else {
                        console.log(
                            '[Inspector] AI result not a Playwright locator or confidence too low, keeping deterministic pick.',
                        );
                    }
                } catch (aiError) {
                    console.warn('[Inspector] AI Sanitization failed:', aiError.message);
                }
            })();
        });
        console.log('[Inspector] ✅ onElementSelected function exposed successfully.');
    } catch (error) {
        const msg = error.message || '';
        const isAlreadyExposed =
            msg.includes('already has been exposed') ||
            msg.includes('change the binding') ||
            msg.includes('already has been registered') ||
            msg.includes('already been registered') ||
            msg.includes('already registered');

        if (!isAlreadyExposed) {
            console.error('[Inspector] Failed to expose function:', error);
            throw error;
        }
    }

    if (!page.__halInspectorListenerAdded) {
        page.__halInspectorListenerAdded = true;
        const reinject = async (reason) => {
            if (!page.__halIsPicking) return;
            console.log(`[Inspector] ${reason}. Re-injecting inspector UI...`);
            await injectIntoAllFrames(page);
        };
        page.on('domcontentloaded', () => reinject('Navigation detected'));
        page.on('framenavigated', () => reinject('Frame navigation detected'));
    }

    page.__halIsPicking = true;
    await injectIntoAllFrames(page);
}

export async function stopInspector(page) {
    if (!page || page.isClosed()) return;

    page.__halIsPicking = false;

    for (const frame of page.frames()) {
        try {
            await frame.evaluate(() => {
                if (window.__haltestInspectorCleanup) {
                    window.__haltestInspectorCleanup();
                }
            });
        } catch (error) {
            console.warn('[Inspector] Error stopping inspector in frame:', error.message);
        }
    }
    console.log('[Inspector] Stopped inspection mode.');
}
