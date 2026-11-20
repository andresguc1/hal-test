import { browserService } from '../services/browser.service.js';
import { startInspector, stopInspector } from '../services/inspector.service.js';
import {
    hasEmbeddedFrameChain,
    resolveFrameRoot,
    splitLocatorChainCalls,
} from '../core/selector-utils.js';

/* global document */

export const startInspectorAction = async (req, res) => {
    try {
        const { browserId, url } = req.body;

        // 1. Get Browser
        const entry = browserService.get(browserId);
        if (!entry) {
            const msg = req.t
                ? req.t('errors.browser_not_found', { id: browserId || 'latest' })
                : `Browser not found (${browserId || 'latest'})`;

            console.warn('[Inspector] No active browser found to start inspector.');

            return res.status(404).json({
                success: false,
                message: msg,
            });
        }

        const browser = entry.browser || entry;

        // Zombie Check: Is the browser actually alive?
        if (!browser || (typeof browser.isConnected === 'function' && !browser.isConnected())) {
            console.warn(
                `[Inspector] Browser ${browserId} is dead/disconnected. Purging from registry.`,
            );
            browserService.delete(browserId);
            return res.status(404).json({
                success: false,
                code: 'BROWSER_DISCONNECTED',
                message: 'The requested browser session has expired or was closed.',
            });
        }

        // 2. Get Active Page (Search all contexts)
        const contexts = browser.contexts();

        let page = null;
        if (contexts.length > 0) {
            for (const ctx of contexts) {
                const pages = ctx.pages();
                if (pages.length > 0) {
                    page = pages[pages.length - 1];
                    break;
                }
            }
        }

        if (!page) {
            console.log('[Inspector] No pages found. Creating a new page.');
            try {
                const context = contexts.length > 0 ? contexts[0] : await browser.newContext();
                page = await context.newPage();

                if (url) {
                    console.log(`[Inspector] Navigating to requested URL: ${url}`);
                    await page
                        .goto(url, { waitUntil: 'load' })
                        .catch((e) => console.warn('Failed to goto url:', e.message));
                }
            } catch (err) {
                return res.status(500).json({
                    success: false,
                    message: `Failed to create a new page: ${err.message}`,
                });
            }
        }

        // 3. Start Inspector
        await startInspector(page);

        return res.status(200).json({
            success: true,
            message: 'Inspector started',
        });
    } catch (error) {
        console.error('[InspectorController] Critical Error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to start inspector',
            error: error.message || String(error),
        });
    }
};

export const getActiveSessionsAction = async (req, res) => {
    try {
        const ids = Array.from(browserService.keys());
        const details = browserService.listSessions();
        return res.status(200).json({
            success: true,
            sessions: ids,
            details,
        });
    } catch (error) {
        console.error('[Inspector Controller] Error fetching sessions:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal Server Error',
        });
    }
};

/**
 * Fase 6 — manually trigger orphan reaping: drops dead registered sessions and
 * kills sealed (--hal-session=) browser processes whose handle was lost.
 */
export const reapSessionsAction = async (req, res) => {
    try {
        const reaped = await browserService.reapOrphans();
        const killed = await browserService.killOrphans();
        return res.status(200).json({
            success: true,
            reaped,
            killed,
        });
    } catch (error) {
        console.error('[Inspector Controller] Error reaping sessions:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal Server Error',
        });
    }
};

export const stopInspectorAction = async (req, res) => {
    try {
        const { browserId } = req.body;

        const entry = browserService.get(browserId);
        if (!entry) {
            // If browser is gone, inspector is gone.
            return res.status(200).json({ success: true, message: 'Browser not active' });
        }

        const browser = entry.browser || entry;
        const contexts = browser.contexts();
        if (contexts.length === 0) return res.status(200).json({ success: true });

        const pages = contexts[0].pages();
        if (pages.length === 0) return res.status(200).json({ success: true });

        const page = pages[pages.length - 1];

        await stopInspector(page);

        return res.status(200).json({
            success: true,
            message: 'Inspector stopped',
        });
    } catch (error) {
        console.error('[InspectorController] Stop Error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to stop inspector',
            error: error.message || String(error),
        });
    }
};

// SmartPicker emits frame-qualified selectors, e.g.
// `page.frameLocator('#a').locator('.btn')`. Split the frame part from the
// element part so the DOM probe can run inside the target frame.
function splitEmbeddedFrameChain(selector) {
    if (!hasEmbeddedFrameChain(selector)) return { frameChain: [], elementSelector: selector };

    const frameChain = [];
    const elementParts = [];
    for (const part of splitLocatorChainCalls(selector)) {
        const match = part.match(/^frameLocator\s*\((.*)\)$/i);
        if (match) {
            const raw = match[1].trim();
            frameChain.push(
                raw.length >= 2 &&
                    ((raw[0] === "'" && raw.at(-1) === "'") ||
                        (raw[0] === '"' && raw.at(-1) === '"'))
                    ? raw.slice(1, -1)
                    : raw,
            );
        } else {
            elementParts.push(part);
        }
    }
    return { frameChain, elementSelector: elementParts.join('.') };
}

export const countSelectorMatchesAction = async (req, res) => {
    try {
        const { browserId, selector } = req.body;

        if (!selector) {
            return res.status(400).json({
                success: false,
                message: 'Selector is required',
            });
        }

        const entry = browserService.get(browserId);
        if (!entry) {
            return res.status(404).json({
                success: false,
                message: 'Browser not found',
            });
        }

        const browser = entry.browser || entry;
        const contexts = browser.contexts();
        let page = null;

        for (const ctx of contexts) {
            const pages = ctx.pages();
            if (pages.length > 0) {
                page = pages[pages.length - 1];
                break;
            }
        }

        if (!page || page.isClosed()) {
            return res.status(404).json({
                success: false,
                message: 'No active page',
            });
        }

        // Explicit `frameChain` from the client wins; otherwise derive it from
        // the embedded `frameLocator(...)` chain in the selector itself.
        const embedded = splitEmbeddedFrameChain(selector);
        const frameChain = embedded.frameChain.length
            ? embedded.frameChain
            : Array.isArray(req.body.frameChain)
              ? req.body.frameChain
              : [];
        const elementSelector = embedded.frameChain.length ? embedded.elementSelector : selector;
        const frameRoot = resolveFrameRoot(page, frameChain);

        const result = await frameRoot.locator('html').evaluate((sel) => {
            try {
                const isPlaywrightLocator =
                    /^(?:page\.)?(?:frameLocator\s*\([^)]*\)\.)?(getByTestId|getByLabel|getByRole|getByText|getByPlaceholder|getByAltText|getByTitle)\s*\(/i.test(
                        sel,
                    );

                if (isPlaywrightLocator) {
                    return { count: -1, isPlaywrightLocator: true };
                }

                const elements = document.querySelectorAll(sel);
                const matches = Array.from(elements).map((el) => {
                    const rect = el.getBoundingClientRect();
                    return {
                        tag: el.tagName.toLowerCase(),
                        text: el.textContent?.trim().substring(0, 50) || '',
                        id: el.id || '',
                        ariaLabel: el.getAttribute('aria-label') || '',
                        visible: rect.width > 0 && rect.height > 0,
                    };
                });
                return { count: matches.length, matches, isPlaywrightLocator: false };
            } catch (e) {
                return { count: -1, error: e.message };
            }
        }, elementSelector);

        return res.status(200).json({
            success: true,
            data: {
                selector,
                frameChain,
                matchCount: result.count,
                matches: result.matches || [],
                isPlaywrightLocator: result.isPlaywrightLocator || false,
                warning:
                    result.count > 1
                        ? `${result.count} elements match this selector. Use context or positional index to disambiguate.`
                        : null,
            },
        });
    } catch (error) {
        console.error('[InspectorController] Count Matches Error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to count matches',
            error: error.message || String(error),
        });
    }
};

/**
 * NEW: Remote Browser Bridge (Phase 3)
 * Launches a new browser and starts the inspector on a page.
 */
export const launchRemoteAction = async (req, res) => {
    try {
        const { url = 'https://www.google.com' } = req.body;

        // Check if there is an existing active browser session first to reuse it!
        const existingEntry = browserService.getLatest();
        if (existingEntry) {
            const browser = existingEntry.browser || existingEntry;
            if (browser && (typeof browser.isConnected !== 'function' || browser.isConnected())) {
                const browserId = Array.from(browserService.keys()).pop();
                console.log(`[Inspector] Reusing existing active browser session: ${browserId}`);

                // Try to find or create a page
                const contexts = browser.contexts();
                let page = null;
                if (contexts.length > 0) {
                    for (const ctx of contexts) {
                        const pages = ctx.pages();
                        if (pages.length > 0) {
                            page = pages[pages.length - 1];
                            break;
                        }
                    }
                }

                if (!page) {
                    const context = contexts.length > 0 ? contexts[0] : await browser.newContext();
                    page = await context.newPage();
                }

                // If URL was provided and the page is currently empty, navigate it
                if (url && (page.url() === 'about:blank' || page.url() === '')) {
                    console.log(`[Inspector] Navigating reused session page to: ${url}`);
                    await page
                        .goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
                        .catch((e) => {
                            console.warn(
                                '[Inspector] Navigation error during session reuse:',
                                e.message,
                            );
                        });
                }

                await startInspector(page);

                return res.status(200).json({
                    success: true,
                    browserId,
                    message: 'Reused active browser session and started inspector',
                });
            }
        }

        console.log(`[Inspector] Launching remote browser for URL: ${url}`);

        // 1. Launch Browser (Headful chromium for visibility on the desktop/vnc)
        const { browserId, browser } = await browserService.launchBrowser({
            headless: false,
            browserType: 'chromium',
        });

        // 2. Create Page
        const context = await browser.newContext();
        const page = await context.newPage();

        // 3. Navigate
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

        // 4. Start Inspector
        await startInspector(page);

        return res.status(200).json({
            success: true,
            browserId,
            message: 'Remote browser launched and inspector active',
        });
    } catch (error) {
        console.error('[InspectorController] Remote Launch Error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to launch remote inspector',
            error: error.message,
        });
    }
};
