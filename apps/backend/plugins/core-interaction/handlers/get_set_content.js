import { executePlaywrightAction } from '../../../core/ActionExecutor.js';
import { buildPlaywrightLocator } from '../../../core/selector-utils.js';
import { normalizeTimeout, playTimeout } from '../../../core/timeout-utils.js';

const getSetContent = (req, res) =>
    executePlaywrightAction(req, res, 'get_set_content', async (page, opts) => {
        const {
            selector,
            action = 'get',
            contentType = 'text',
            attribute,
            value,
            clearBeforeSet = true,
        } = opts;
        const timeout = normalizeTimeout(req.body._timeoutResolution?.effectiveMs ?? opts.timeout);

        if (!selector) throw new Error(req.t('errors.selector_required'));

        const runOptions = playTimeout(timeout);
        const locator = buildPlaywrightLocator(page, selector, opts.frameChain);
        await locator.waitFor({ state: 'attached', ...runOptions });
        if ((await locator.count()) === 0) {
            throw new Error(req.t('errors.element_not_found', { selector }));
        }

        let result;
        if (action === 'get') {
            if (contentType === 'text') {
                result = await locator.innerText(runOptions);
            } else if (contentType === 'html') {
                result = await locator.innerHTML(runOptions);
            } else if (contentType === 'value') {
                result = await locator.inputValue(runOptions);
            } else if (contentType === 'attribute' && attribute) {
                result = await locator.getAttribute(attribute, runOptions);
            } else {
                throw new Error(req.t('errors.invalid_content_type', { contentType }));
            }
        } else if (action === 'set') {
            if (value === undefined) {
                throw new Error(req.t('errors.value_required_for_set'));
            }

            if (contentType === 'text') {
                await locator.fill('', runOptions);
                await locator.type(value, runOptions);
            } else if (contentType === 'html') {
                await locator.evaluate((el, val) => (el.innerHTML = val), value);
            } else if (contentType === 'value') {
                if (clearBeforeSet) {
                    await locator.fill('', runOptions);
                }
                await locator.type(value, runOptions);
            } else if (contentType === 'attribute' && attribute) {
                await locator.evaluate((el, { attr, val }) => el.setAttribute(attr, val), {
                    attr: attribute,
                    val: value,
                });
            } else {
                throw new Error(req.t('errors.invalid_content_type', { contentType }));
            }
            result = value;
        } else {
            throw new Error(req.t('errors.invalid_action', { action }));
        }

        return {
            message: req.t(`actions.get_set_content.${action}.success`),
            data: {
                selector,
                action,
                contentType,
                attribute,
                value: result,
            },
            traceDetails: {
                selector,
                action,
                contentType,
                attribute,
                valueLength: typeof result === 'string' ? result.length : undefined,
            },
        };
    });

export default getSetContent;
