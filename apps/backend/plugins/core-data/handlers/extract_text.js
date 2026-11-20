// plugins/core-data/handlers/extract_text.js
// ==========================================================
// `extract_text` node: extracts the visible text of a single
// element picked with SmartPicker and stores it in a run-scoped
// variable.
//
// Config contract (from node.data.configuration):
//   selector     {string}  SmartPicker selector (required). CSS,
//                          XPath or Playwright getBy* calls.
//   variableName {string}  Variable that receives the text (required).
//   ifEmpty      {'ok'|'fail'} Behaviour when the visible text is
//                          empty (default 'ok').
//   timeout      {number}  Optional wait budget in milliseconds.
//
// Runtime:
//   executePlaywrightAction → buildPlaywrightLocator → wait visible
//   → locator.innerText() → trim() → variableManager.set(name, value, runId)
//
// Scope: one element, visible text only. Multi-element extraction is
// the `extract` node's responsibility; this handler deliberately does
// not call allInnerTexts() nor fall back to textContent().
// ==========================================================

import { executePlaywrightAction } from '../../../core/ActionExecutor.js';
import { buildPlaywrightLocator } from '../../../core/selector-utils.js';
import { normalizeTimeout, playTimeout } from '../../../core/timeout-utils.js';
import { variableManager } from '../../../services/VariableManager.js';
import { emitLog } from '../../../socket.js';

const MAX_SELECTOR_IN_MESSAGE = 200;

/**
 * Builds an Error that carries the node context (selector + nodeId) and the
 * HTTP status the execution layer should report. Keeping the context on the
 * error means the generic ActionExecutor catch still returns a HalTest-shaped
 * failure without this handler duplicating that response.
 */
function nodeError(message, { selector, nodeId, status = 400, cause } = {}) {
    const error = new Error(message);
    error.status = status;
    error.nodeId = nodeId;
    error.selector = selector;
    if (cause) error.cause = cause;
    return error;
}

function shortSelector(selector) {
    if (typeof selector !== 'string') return '';
    return selector.length > MAX_SELECTOR_IN_MESSAGE
        ? `${selector.slice(0, MAX_SELECTOR_IN_MESSAGE)}…`
        : selector;
}

/**
 * Translates a Playwright locator failure into an actionable HalTest error.
 * Playwright's raw messages are accurate but do not tell the user which node
 * configuration produced them, so every branch names the selector and, when
 * known, the timeout.
 */
function describeLocatorFailure(error, { selector, timeout, nodeId }) {
    const message = error?.message || String(error);
    const shown = shortSelector(selector);

    if (/strict mode violation/i.test(message)) {
        return nodeError(
            `Multiple elements matched selector "${shown}". ` +
                'Extract Text expects exactly one element: re-pick the target or make the selector more specific.',
            { selector, nodeId, status: 400, cause: error },
        );
    }

    if (/timeout/i.test(message) || /waiting for locator/i.test(message)) {
        const budget = timeout > 0 ? ` within ${timeout}ms` : '';
        return nodeError(`Element not found or not visible for selector "${shown}"${budget}.`, {
            selector,
            nodeId,
            status: 400,
            cause: error,
        });
    }

    if (
        /Unexpected token/i.test(message) ||
        /is not a valid selector/i.test(message) ||
        /parsing css selector/i.test(message) ||
        /Unknown engine/i.test(message) ||
        /Invalid getByRole format/i.test(message)
    ) {
        return nodeError(`Invalid selector "${shown}": ${message}`, {
            selector,
            nodeId,
            status: 400,
            cause: error,
        });
    }

    return nodeError(`Could not extract text from selector "${shown}": ${message}`, {
        selector,
        nodeId,
        status: 400,
        cause: error,
    });
}

const extractText = (req, res) =>
    executePlaywrightAction(req, res, 'extract_text', async (page, opts) => {
        const nodeId = req.body?.nodeId;
        const selector = typeof opts.selector === 'string' ? opts.selector.trim() : '';
        const variableName = typeof opts.variableName === 'string' ? opts.variableName.trim() : '';
        const ifEmpty = opts.ifEmpty === 'fail' ? 'fail' : 'ok';
        const timeout = normalizeTimeout(req.body?._timeoutResolution?.effectiveMs ?? opts.timeout);

        if (!selector) {
            throw nodeError(
                req.t(
                    'actions.extract_text.error_no_selector',
                    'Selector is required for Extract Text.',
                ),
                { selector, nodeId, status: 400 },
            );
        }

        if (!variableName) {
            throw nodeError(
                req.t(
                    'actions.extract_text.error_no_variable',
                    'Variable Name is required for Extract Text.',
                ),
                { selector, nodeId, status: 400 },
            );
        }

        let locator;
        try {
            locator = buildPlaywrightLocator(page, selector, opts.frameChain);
        } catch (error) {
            throw describeLocatorFailure(error, { selector, timeout, nodeId, req });
        }

        // innerText() reflects rendered text, but it does not guarantee that the
        // element is visible (it returns '' for hidden nodes). The node's
        // contract is visible text, so visibility is an explicit precondition.
        try {
            await locator.waitFor({ state: 'visible', ...playTimeout(timeout) });
        } catch (error) {
            throw describeLocatorFailure(error, { selector, timeout, nodeId, req });
        }

        let rawText;
        try {
            rawText = await locator.innerText(playTimeout(timeout));
        } catch (error) {
            throw describeLocatorFailure(error, { selector, timeout, nodeId, req });
        }

        const value = (rawText ?? '').trim();
        const empty = value.length === 0;

        if (empty && ifEmpty === 'fail') {
            throw nodeError(
                `Element "${shortSelector(selector)}" matched but its visible text is empty ` +
                    '(ifEmpty = "fail").',
                { selector, nodeId, status: 400 },
            );
        }

        try {
            variableManager.set(variableName, value, req.body?.runId);
        } catch (storageError) {
            throw nodeError(
                `Failed to store extracted text in variable "${variableName}": ${storageError.message}`,
                { selector, nodeId, status: 500, cause: storageError },
            );
        }

        emitLog({
            message: empty
                ? `Extract Text: selector "${shortSelector(selector)}" produced an empty value → variable "${variableName}"`
                : `Extract Text: ${value.length} chars → variable "${variableName}"`,
            type: empty ? 'warning' : 'success',
            nodeId,
        });

        return {
            message: empty
                ? `No visible text found; variable "${variableName}" set to an empty string.`
                : `Extracted ${value.length} characters into "${variableName}".`,
            data: {
                value,
                variableName,
                selector,
                length: value.length,
                empty,
                ifEmpty,
                timeout: timeout > 0 ? timeout : null,
            },
            traceDetails: {
                selector,
                variableName,
                length: value.length,
                empty,
            },
        };
    });

export default extractText;
