import { executePlaywrightAction } from '../../../core/ActionExecutor.js';
import {
    buildPlaywrightLocator,
    createFrameScopedPage,
    normalizeSelectorForDotId,
} from '../../../core/selector-utils.js';
import { normalizeTimeout, playTimeout } from '../../../core/timeout-utils.js';
import { detectOptions } from '../../../services/OptionDetector.js';
import { writeOptions } from '../../../services/OptionWriter.js';

const normalizeComparable = (v) =>
    String(v ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

async function readNativeSelectState(locator) {
    return locator.evaluate((el) => {
        const selectedOption = el.options?.[el.selectedIndex] || el.querySelector('option:checked');
        return {
            tagName: el.tagName,
            inputValue: typeof el.value === 'string' ? el.value : null,
            selectedIndex: typeof el.selectedIndex === 'number' ? el.selectedIndex : null,
            selectedLabel: selectedOption
                ? (selectedOption.textContent || '').replace(/\s+/g, ' ').trim()
                : null,
            selectedOptionValue: selectedOption
                ? (selectedOption.getAttribute('value') ?? selectedOption.value ?? null)
                : null,
            options: Array.from(el.options || []).map((o, i) => ({
                index: i,
                label: (o.textContent || '').replace(/\s+/g, ' ').trim(),
                value: o.value,
                rawValueAttr: o.getAttribute('value'),
                selected: o.selected,
                disabled: o.disabled,
            })),
        };
    });
}

function verifyNativeSelection(state, criteria, expected) {
    if (!state) return { ok: false, reason: 'No select state available' };
    const exp = String(expected ?? '');
    if (criteria === 'index') {
        const idx = parseInt(exp, 10);
        return {
            ok: state.selectedIndex === idx,
            reason: `Expected selectedIndex ${idx}, got ${state.selectedIndex}`,
        };
    }
    if (criteria === 'value') {
        const ok =
            normalizeComparable(state.inputValue) === normalizeComparable(exp) ||
            normalizeComparable(state.selectedOptionValue) === normalizeComparable(exp);
        return {
            ok,
            reason: `Expected value "${exp}", got inputValue="${state.inputValue}" selectedOptionValue="${state.selectedOptionValue}"`,
        };
    }
    // label (default)
    const ok =
        normalizeComparable(state.selectedLabel) === normalizeComparable(exp) ||
        // Some UIs pass the visible text as "value" fallback in configs/imports
        normalizeComparable(state.inputValue) === normalizeComparable(exp);
    return {
        ok,
        reason: `Expected label "${exp}", got selectedLabel="${state.selectedLabel}" (inputValue="${state.inputValue}")`,
    };
}

async function executeLegacyNativeSelect(page, req, opts, timeout) {
    const { selector, selectionCriteria, selectionValue } = opts;

    if (!selector) throw new Error(req.t('errors.selector_required'));

    // Accept importer-style `value`/`label` keys as well as the canonical
    // `selectionCriteria`/`selectionValue` fields.
    let criteria = selectionCriteria || 'label';
    let valueToSelect = selectionValue;
    if (valueToSelect === undefined || valueToSelect === null || valueToSelect === '') {
        if (opts.value !== undefined && opts.value !== null && opts.value !== '') {
            criteria = 'value';
            valueToSelect = opts.value;
        } else if (opts.label !== undefined && opts.label !== null && opts.label !== '') {
            criteria = 'label';
            valueToSelect = opts.label;
        }
    }

    if (valueToSelect === '' || valueToSelect === null || valueToSelect === undefined) {
        throw new Error(req.t('errors.select_option_value_required'));
    }

    const targetSelector = await normalizeSelectorForDotId(page, selector, opts.frameChain);
    const runOptions = playTimeout(timeout);

    let valuesToSelect = {};
    if (criteria === 'value') {
        valuesToSelect = { value: String(valueToSelect) };
    } else if (criteria === 'label') {
        valuesToSelect = { label: String(valueToSelect) };
    } else if (criteria === 'index') {
        const idx = parseInt(valueToSelect, 10);
        if (Number.isNaN(idx))
            throw new Error(req.t('errors.invalid_selection_criteria', { criteria }));
        valuesToSelect = { index: idx };
    } else {
        throw new Error(req.t('errors.invalid_selection_criteria', { criteria }));
    }

    let resolvedTarget = targetSelector;
    let resolvedTargetType = 'original_selector';
    let isNativeSelect = false;
    let selectLocator = null;

    try {
        const locator = buildPlaywrightLocator(page, targetSelector, opts.frameChain);
        await locator.waitFor({ state: 'attached', ...playTimeout(timeout) });
        const tagName = await locator.evaluate((el) => el.tagName);

        if (tagName === 'OPTION') {
            selectLocator = locator.locator('xpath=ancestor::select').first();
            const count = await selectLocator.count();
            if (count > 0) {
                resolvedTarget = selectLocator;
                resolvedTargetType = 'parent_select';
                isNativeSelect = true;
            }
        } else if (tagName === 'SELECT') {
            selectLocator = locator;
            isNativeSelect = true;
        }
    } catch (err) {
        console.warn('[WARN] Failed to inspect element in select_option:', err.message);
    }

    if (!isNativeSelect) {
        throw new Error(req.t('errors.select_option_not_native', { selector: targetSelector }));
    }

    const finalLocator =
        typeof resolvedTarget === 'string'
            ? buildPlaywrightLocator(page, resolvedTarget, opts.frameChain)
            : resolvedTarget;

    let selectedResult;
    try {
        if (resolvedTargetType === 'parent_select' && typeof resolvedTarget !== 'string') {
            selectedResult = await resolvedTarget.selectOption(valuesToSelect, runOptions);
        } else {
            selectedResult = await finalLocator.selectOption(valuesToSelect, runOptions);
        }
    } catch (err) {
        let diagnostics = null;
        try {
            diagnostics = await readNativeSelectState(finalLocator);
        } catch (_) {
            diagnostics = null;
        }
        const available = diagnostics?.options?.map((o) => ({
            index: o.index,
            label: o.label,
            value: o.value,
            selected: o.selected,
            disabled: o.disabled,
        }));
        const detail = available
            ? ` Available options: ${JSON.stringify(available.slice(0, 50))}`
            : '';
        throw new Error(`Failed to select option on native <select>: ${err.message}.${detail}`);
    }

    // Post-selection verification (critical for label-without-explicit-value cases)
    let finalState = null;
    try {
        finalState = await readNativeSelectState(finalLocator);
    } catch (_) {
        finalState = null;
    }
    const verification = verifyNativeSelection(finalState, criteria, valueToSelect);
    if (!verification.ok) {
        const available = finalState?.options?.map((o) => ({
            index: o.index,
            label: o.label,
            value: o.value,
            selected: o.selected,
            disabled: o.disabled,
        }));
        const detail = available
            ? ` Available options: ${JSON.stringify(available.slice(0, 50))}`
            : '';
        throw new Error(
            `Select action did not result in expected selection (${verification.reason}).${detail}`,
        );
    }

    return {
        message: req.t('actions.select_option.success'),
        data: {
            selected: selectedResult,
            verified: true,
            finalState: finalState
                ? {
                      inputValue: finalState.inputValue,
                      selectedIndex: finalState.selectedIndex,
                      selectedLabel: finalState.selectedLabel,
                      selectedOptionValue: finalState.selectedOptionValue,
                  }
                : null,
        },
        traceDetails: {
            selector: targetSelector,
            selectionCriteria: criteria,
            selectionValue: valueToSelect,
            timeout,
            resolvedTarget: resolvedTargetType,
            isNativeSelect,
            verification,
        },
    };
}

async function executeContainerSelect(page, req, opts, timeout) {
    const containerSelector = await normalizeSelectorForDotId(
        page,
        opts.containerSelector,
        opts.frameChain,
    );
    // Legacy helpers take a `page`; give them a frame-scoped surface when the
    // target lives inside an iframe so detection and strategies stay shared.
    const scopedPage = createFrameScopedPage(page, opts.frameChain);
    const selectedOptions = Array.isArray(opts.selectedOptions) ? opts.selectedOptions : [];
    let detectedOptions = Array.isArray(opts.detectedOptions) ? opts.detectedOptions : [];

    if (!containerSelector) {
        throw new Error(req.t('errors.selector_required'));
    }
    if (selectedOptions.length === 0) {
        throw new Error('selectedOptions is required for container-based select_option');
    }

    // Fallback to live detection if picker metadata is missing/stale-unusable.
    if (!detectedOptions.length) {
        const detection = await detectOptions(scopedPage, containerSelector, { timeout });
        detectedOptions = detection?.options || [];
    }

    const result = await writeOptions(scopedPage, {
        containerSelector,
        selectedOptions,
        options: detectedOptions,
        timeout,
        verify: true,
        menuOpen: false,
    });

    // If any verification failed, surface as an execution error with evidence.
    const failures = (result.evidence || []).filter((e) => e && e.result === 'FAIL');
    if (failures.length > 0) {
        throw new Error(
            `select_option verification failed for ${failures.length} option(s): ${JSON.stringify(failures.slice(0, 10))}`,
        );
    }

    return {
        message: req.t('actions.select_option.success'),
        data: {
            ...result,
            containerSelector,
        },
        traceDetails: {
            containerSelector,
            timeout,
            selectedOptionsCount: selectedOptions.length,
            detectedOptionsCount: detectedOptions.length,
            actionCount: result.actionCount,
            groupType: detectedOptions[0]?.groupType || opts.groupType || null,
        },
    };
}

const selectOption = (req, res) =>
    executePlaywrightAction(req, res, 'select_option', async (page, opts) => {
        const timeout = normalizeTimeout(req.body._timeoutResolution?.effectiveMs ?? opts.timeout);

        // Prefer container-based execution when containerSelector is provided.
        if (opts.containerSelector && String(opts.containerSelector).trim() !== '') {
            return executeContainerSelect(page, req, opts, timeout);
        }

        // Legacy native <select> path.
        return executeLegacyNativeSelect(page, req, opts, timeout);
    });

export default selectOption;
