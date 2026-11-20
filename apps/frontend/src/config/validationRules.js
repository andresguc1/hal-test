// apps/frontend/src/config/validationRules.js

import {
  canConfigureTimeout,
  timeoutFieldDefinition,
  timeoutCapableNodeTypes,
  getTimeoutCapability,
} from "./timeoutCapabilities.js";

/**
 * Unified NODE_INPUTS schema.
 * Defines available input fields for each node type and their validation rules.
 * This is the SOURCE OF TRUTH for both the Configuration Panel and the Execution Validator, with one
 * exception: the `timeout` field is declared in timeoutCapabilities.js and injected below, because
 * whether a node type can be given a timeout at all is a question about runtime capability rather
 * than about the shape of a form.
 */
export const NODE_INPUTS = {
  // --- BROWSER MANAGEMENT ---
  launch_browser: [
    {
      key: "browserType",
      label: "🌐 Browser Type",
      type: "select",
      options: [
        { label: "Chromium", value: "chromium" },
        { label: "Firefox", value: "firefox" },
        { label: "WebKit", value: "webkit" },
      ],
      defaultValue: "chromium",
      required: true,
    },
    {
      key: "headless",
      label: "Headless Mode",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "devicePreset",
      label: "📱 Device Template",
      type: "select",
      options: [
        { label: "🖥️ Desktop (1280x720)", value: "Desktop" },
        { label: "📱 iPhone SE", value: "iPhone SE" },
        { label: "📱 iPhone XR", value: "iPhone XR" },
        { label: "📱 iPhone 12 Pro", value: "iPhone 12 Pro" },
        { label: "📱 iPhone 14 Pro Max", value: "iPhone 14 Pro Max" },
        { label: "🤖 Pixel 7", value: "Pixel 7" },
        { label: "📱 Samsung Galaxy S22", value: "Samsung Galaxy S22" },
        {
          label: "📱 Samsung Galaxy S20 Ultra",
          value: "Samsung Galaxy S20 Ultra",
        },
        { label: "📱 iPad Mini", value: "iPad Mini" },
        { label: "📱 iPad Air", value: "iPad Air" },
        { label: "🖥️ iPad Pro", value: "iPad Pro" },
        { label: "🖥️ Tablet", value: "Tablet" },
        { label: "🖥️ Custom", value: "Custom" },
      ],
    },
    { key: "slowMo", label: "Slow Mo (ms)", type: "number", placeholder: "50" },
    {
      key: "httpCredentialsUsername",
      label: "🔐 HTTP Username",
      type: "text",
      placeholder: "admin",
      description: "Username for HTTP authentication (Basic or Digest)",
    },
    {
      key: "httpCredentialsPassword",
      label: "🔐 HTTP Password",
      type: "text",
      placeholder: "••••••••",
      description: "Password for HTTP authentication",
    },
    {
      key: "httpCredentialsOrigin",
      label: "Auth Origin (optional)",
      type: "text",
      placeholder: "https://example.com",
      description:
        "Restrict credentials to this origin (scheme://host:port). Supports Basic and Digest authentication — the browser handles the challenge-response automatically.",
    },
  ],
  open_url: [
    {
      key: "url",
      label: "URL",
      type: "text",
      placeholder: "https://example.com",
      required: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  close_browser: [
    {
      key: "reason",
      label: "Reason (Optional)",
      type: "text",
      placeholder: "Finished execution",
    },
  ],
  manage_tabs: [
    {
      key: "action",
      label: "Action",
      type: "select",
      options: [
        { label: "New Tab", value: "new" },
        { label: "Switch Tab", value: "switch" },
        { label: "Close Tab", value: "close" },
        { label: "List Tabs", value: "list" },
      ],
      required: true,
    },
    {
      key: "url",
      label: "URL (for New Tab)",
      type: "text",
      placeholder: "https://...",
      isVisible: (config) => config.action === "new",
    },
    {
      key: "tabIndex",
      label: "Tab Index (for Switch)",
      type: "number",
      placeholder: "0",
    },
  ],
  resize_viewport: [
    {
      key: "width",
      label: "Width",
      type: "number",
      placeholder: "1280",
      required: true,
    },
    {
      key: "height",
      label: "Height",
      type: "number",
      placeholder: "720",
      required: true,
    },
  ],
  reload_page: [],
  go_back: [],
  go_forward: [],

  // --- USER SIMULATION ---
  click: [
    {
      key: "selector",
      label: "Target Element to Click",
      type: "selector",
      placeholder: "e.g. button.submit or //button[text()='Login']",
      required: true,
    },
    {
      key: "clickType",
      label: "Click Type",
      type: "select",
      options: [
        { label: "Left Click", value: "left" },
        { label: "Right Click", value: "right" },
        { label: "Double Click", value: "double" },
        { label: "Middle Click", value: "middle" },
      ],
      defaultValue: "left",
    },
    {
      key: "contextMenuItem",
      label: "Context Menu Option (Right-Click)",
      type: "text",
      placeholder:
        "e.g. Delete or page.getByRole('menuitem', { name: 'Delete' })",
    },
    {
      key: "clickOutside",
      label: "Verify close by clicking outside (Right-Click)",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  browser_dialog: [
    {
      key: "action",
      label: "Dialog Action",
      type: "select",
      options: [
        { label: "Accept (OK)", value: "accept" },
        { label: "Dismiss (Cancel)", value: "dismiss" },
      ],
      defaultValue: "accept",
    },
    {
      key: "expectText",
      label: "Expected Message",
      type: "text",
      placeholder:
        "e.g. You selected: internet (leave empty to skip assertion)",
    },
    {
      key: "matchType",
      label: "Match Type",
      type: "select",
      options: [
        { label: "Contains", value: "contains" },
        { label: "Exact", value: "exact" },
        { label: "Regex", value: "regex" },
      ],
      defaultValue: "contains",
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  type_text: [
    {
      key: "selector",
      label: "Target Input Field",
      type: "selector",
      placeholder: "e.g. #username or input[name='user']",
      required: true,
    },
    {
      key: "text",
      label: "Text to Type / Value",
      type: "text",
      placeholder: "e.g. standard_user or {{variables.user}}",
      required: true,
    },
    { key: "delay", label: "Delay (ms)", type: "number", placeholder: "0" },
    {
      key: "clearFirst",
      label: "Clear field before typing?",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  select_option: [
    {
      key: "containerSelector",
      label: "Container or Dropdown Selector",
      type: "selector",
      placeholder: "#payment-options, select#country, [role=listbox]",
      required: true,
    },
    {
      key: "selectedOptions",
      label: "Options",
      type: "select_option_picker",
    },
    {
      key: "expandMenu",
      label: "Expand menu before selecting",
      type: "boolean",
      defaultValue: false,
      hint: "Only for custom dropdowns/comboboxes. Native <select> elements are handled automatically by Playwright.",
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  set_checkbox: [
    {
      key: "selector",
      label: "Checkbox Locator",
      type: "selector",
      placeholder:
        "getByRole('checkbox', { name: 'Accept' }), #accept-terms, input[type=checkbox]",
      required: true,
      isVisible: (c) => !c.multiple,
    },
    {
      key: "action",
      label: "Target State",
      type: "select",
      options: [
        { value: "check", label: "✔ Check (set checked)" },
        { value: "uncheck", label: "✖ Uncheck (set unchecked)" },
        { value: "toggle", label: "🔄 Toggle (invert)" },
      ],
      optgroups: [
        { label: "Basic", values: ["check", "uncheck"] },
        { label: "Advanced", values: ["toggle"] },
      ],
      defaultValue: "check",
      isVisible: (c) => !c.multiple,
    },
    {
      key: "multiple",
      label: "🟦 Select multiple checkboxes",
      type: "boolean",
      defaultValue: false,
      hint: "Check several checkboxes in a single step.",
      advanced: true,
    },
    {
      key: "fields",
      label: "Checkboxes",
      type: "checkbox_list",
      isVisible: (c) => !!c.multiple,
      advanced: true,
    },
    {
      key: "verifyState",
      label: "🔎 Verify checkbox state after the action (toBeChecked)",
      type: "checkbox",
      defaultValue: true,
      advanced: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  set_radio: [
    {
      key: "selector",
      label: "Radio Selector",
      type: "selector",
      placeholder: "input[name=plan][value=pro], [role=radio]",
      required: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  pick_list_option: [
    {
      key: "selector",
      label: "Dropdown / Menu Trigger Selector",
      type: "selector",
      placeholder: "#lang-dropdown, [role=combobox]",
      required: true,
    },
    {
      key: "mode",
      label: "How do you pick the option",
      type: "select",
      options: [
        { value: "text", label: "🔤 By visible text" },
        { value: "index", label: "🔢 By position" },
      ],
      defaultValue: "text",
    },
    {
      key: "optionText",
      label: "Option Text",
      type: "text",
      placeholder: "Ex: Español",
      isVisible: (c) => c.mode !== "index",
    },
    {
      key: "optionIndex",
      label: "Option Index",
      type: "number",
      placeholder: "0 = first option",
      isVisible: (c) => c.mode === "index",
    },
    {
      key: "menuSelector",
      label: "Options Panel / Menu Container (optional)",
      type: "selector",
      placeholder:
        "Optional: open overlay panel, e.g. [role=listbox], .menu-open",
      hint: "Use when the options render outside the trigger (portal/overlay or virtualized list).",
    },
    {
      key: "expandMenu",
      label: "Expand menu before selecting",
      type: "boolean",
      defaultValue: true,
      hint: "Click the trigger to open the menu before picking the option.",
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  fill_form: [
    {
      key: "formSelector",
      label: "Form Selector or Container",
      type: "selector",
      placeholder: "e.g. form#login or #checkout-form",
      required: true,
    },
    {
      key: "fields",
      label: "Form Fields",
      type: "form_fill_fields",
      required: true,
    },
    {
      key: "clearBeforeType",
      label: "Clear fields before typing?",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "submitAfterFill",
      label: "Submit form after filling?",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "submitSelector",
      label: "Submit Button Selector",
      type: "selector",
      placeholder: "e.g. button[type='submit']",
      isVisible: (config) => config.submitAfterFill,
    },
    {
      key: "waitForNavigation",
      label: "Wait for navigation after submit",
      type: "checkbox",
      defaultValue: true,
      isVisible: (config) =>
        config.submitAfterFill ||
        (typeof config.submitSelector === "string" &&
          config.submitSelector.trim().length > 0),
    },
    {
      key: "waitUntil",
      label: "Wait until",
      type: "select",
      options: [
        { label: "Network Idle (recommended for AJAX & traditional)", value: "networkidle" },
        { label: "Load (full page load)", value: "load" },
        { label: "DOMContentLoaded", value: "domcontentloaded" },
        { label: "Commit (navigation committed)", value: "commit" },
      ],
      defaultValue: "networkidle",
      isVisible: (config) =>
        config.waitForNavigation &&
        (config.submitAfterFill ||
          (typeof config.submitSelector === "string" &&
            config.submitSelector.trim().length > 0)),
    },
    {
      key: "waitForResponseUrl",
      label: "Wait for response URL pattern",
      type: "text",
      placeholder: "e.g. /api/transfer or *transfer*",
      isVisible: (config) =>
        config.waitForNavigation &&
        (config.submitAfterFill ||
          (typeof config.submitSelector === "string" &&
            config.submitSelector.trim().length > 0)),
    },
    {
      key: "waitForResponseStatus",
      label: "Expected response status",
      type: "number",
      placeholder: "e.g. 200",
      isVisible: (config) =>
        config.waitForNavigation &&
        (config.submitAfterFill ||
          (typeof config.submitSelector === "string" &&
            config.submitSelector.trim().length > 0)) &&
        config.waitForResponseUrl &&
        config.waitForResponseUrl.trim().length > 0,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],

  scroll: [
    {
      key: "selector",
      label: "Container Selector (Optional)",
      type: "selector",
      placeholder: "body or .scrollable-div",
    },
    {
      key: "scrollToEnd",
      label: "Scroll to Bottom (Infinite)",
      type: "checkbox",
    },
    {
      key: "direction",
      label: "Direction",
      type: "select",
      options: [
        { label: "Down", value: "down" },
        { label: "Up", value: "up" },
        { label: "Right", value: "right" },
        { label: "Left", value: "left" },
      ],
      required: true,
      isVisible: (config) => !config.scrollToEnd,
    },
    {
      key: "amount",
      label: "Pixels Amount",
      type: "number",
      placeholder: "500",
      isVisible: (config) => !config.scrollToEnd,
    },
    {
      key: "maxScrolls",
      label: "Max Scroll Attempts",
      type: "number",
      placeholder: "50",
      isVisible: (config) => config.scrollToEnd === true,
    },
    {
      key: "behavior",
      label: "Behavior",
      type: "select",
      options: [
        { label: "Smooth", value: "smooth" },
        { label: "Instant (Auto)", value: "auto" },
      ],
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
  ],
  drag_drop: [
    {
      key: "sourceSelector",
      label: "Source (Drag)",
      type: "selector",
      placeholder: "#item-1",
      required: true,
    },
    {
      key: "targetSelector",
      label: "Target (Drop)",
      type: "selector",
      placeholder: "#bin",
      required: true,
    },
    {
      key: "steps",
      label: "Animation Steps",
      type: "number",
      placeholder: "12",
      defaultValue: 12,
    },
    {
      key: "visualAnimation",
      label: "Visual Animation (smooth drag)",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
  ],
  hover: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: ".menu-item",
      required: true,
    },
  ],
  mouse_move: [
    {
      key: "targetMode",
      label: "Where should the pointer go?",
      type: "select",
      options: [
        { label: "Viewport point (X / Y)", value: "viewport_absolute" },
        { label: "Centre of an element", value: "element_center" },
        { label: "A point on an element", value: "element_offset" },
        {
          label: "Away from an element (leave it)",
          value: "away_from_element",
        },
        {
          label: "Outside viewport (exit intent)",
          value: "outside_viewport",
        },
      ],
      defaultValue: "viewport_absolute",
      required: true,
      description:
        "Drives the real input pipeline, so :hover styles, mouseleave handlers and elementFromPoint all see it. Coordinates are viewport-relative and do not change when the page scrolls.",
    },
    {
      key: "x",
      label: "X (pixels from left of viewport)",
      type: "number",
      placeholder: "1200",
      isVisible: (config) => config.targetMode === "viewport_absolute",
      description:
        "Measured from the left edge of the visible area, not the top of the document. On a 1280px-wide browser, 1279 is the far right.",
    },
    {
      key: "y",
      label: "Y (pixels from top of viewport)",
      type: "number",
      placeholder: "340",
      isVisible: (config) => config.targetMode === "viewport_absolute",
      description:
        "Measured from the top of the visible area. If the page is scrolled down, this is still smaller than the document position.",
    },
    {
      key: "selector",
      label: "Target Element",
      type: "selector",
      placeholder: "#panel or .menu-item",
      required: true,
      isVisible: (config) =>
        config.targetMode === "element_center" ||
        config.targetMode === "element_offset" ||
        config.targetMode === "away_from_element",
    },
    {
      key: "offsetX",
      label: "Offset X (from element's left edge)",
      type: "number",
      placeholder: "0",
      isVisible: (config) => config.targetMode === "element_offset",
    },
    {
      key: "offsetY",
      label: "Offset Y (from element's top edge)",
      type: "number",
      placeholder: "0",
      isVisible: (config) => config.targetMode === "element_offset",
    },
    {
      key: "exitDirection",
      label: "Leave through which edge?",
      type: "select",
      options: [
        { label: "Automatic (first side with room)", value: "any" },
        { label: "Up", value: "up" },
        { label: "Down", value: "down" },
        { label: "Left", value: "left" },
        { label: "Right", value: "right" },
      ],
      defaultValue: "any",
      isVisible: (config) => config.targetMode === "away_from_element",
      description:
        "The pointer is moved into the element first, then out past this edge — that second move is what makes the page fire mouseleave. Automatic picks the first edge with room, preferring up.",
    },
    {
      key: "outsideDirection",
      label: "Direction",
      type: "select",
      options: [
        { label: "Automatic (Top)", value: "any" },
        { label: "Top", value: "up" },
        { label: "Bottom", value: "down" },
        { label: "Left", value: "left" },
        { label: "Right", value: "right" },
      ],
      defaultValue: "any",
      isVisible: (config) => config.targetMode === "outside_viewport",
      description:
        "Which side of the viewport to exit through. Automatic picks Top (the most common exit-intent pattern).",
    },
    {
      key: "outsideDistance",
      label: "Distance from viewport (px)",
      type: "number",
      placeholder: "10",
      isVisible: (config) => config.targetMode === "outside_viewport",
      description:
        "How many pixels outside the viewport edge the pointer should land. Larger values are more reliably detected as 'left the viewport' by the browser.",
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "steps",
      // Each step is a real round-trip costing ~16ms, so this number is also a
      // duration in seconds. Say so, or users pick 500 and wait 8 seconds.
      label: "Travel steps (1 = instant jump)",
      type: "number",
      placeholder: "12",
      advanced: true,
      description:
        "How many mousemove events to emit along the path. 12 takes about 0.2s, 100 about 1.7s. Capped at 200 because the cost is per step. Use 1 if the pointer should simply appear at the destination.",
    },
    {
      key: "settleMs",
      label: "Wait after arriving (ms)",
      type: "number",
      placeholder: "0",
      advanced: true,
      description:
        "Pause after the pointer lands, before the step is reported. Use a few hundred ms to let a hover transition or animation finish.",
    },
    {
      key: "verifyTarget",
      label: "Report what element is at the destination",
      type: "checkbox",
      defaultValue: false,
      advanced: true,
      description:
        "Adds the element found at those coordinates to the step result. Useful for confirming a move landed where you expected.",
    },
    {
      key: "force",
      label: "Force hover (skip actionability checks)",
      type: "checkbox",
      defaultValue: false,
      advanced: true,
    },
  ],

  // --- DOM / CODE ---
  find_element: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: ".element",
      required: true,
    },
  ],
  assert_page_text: [
    {
      key: "textToFind",
      label: "Text to Find",
      type: "text",
      placeholder: "e.g. Welcome to Dashboard",
      required: true,
    },
    {
      key: "matchType",
      label: "Match Type",
      type: "select",
      options: [
        { label: "Contains", value: "contains" },
        { label: "Exact Match", value: "exact" },
        { label: "Regex", value: "regex" },
      ],
      defaultValue: "contains",
    },
    {
      key: "caseSensitive",
      label: "Case Sensitive",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  assert: [
    {
      key: "target.selector",
      label: "Element to check",
      type: "selector",
      placeholder: "Click Pick or enter a CSS selector",
      required: true,
      description:
        "The element you want to verify. Use Pick to select it visually, or type a CSS selector.",
    },
    {
      key: "target.scope",
      label: "Scope",
      type: "select",
      options: [
        { label: "Single Element", value: "element" },
        { label: "Collection (Multiple)", value: "collection" },
        { label: "Page (URL/Title)", value: "page" },
      ],
      defaultValue: "element",
      description:
        "Whether to check a single element, multiple elements, or the page itself.",
    },
    {
      key: "target.candidates",
      label: "Candidates",
      type: "json",
      required: false,
      isVisible: () => false,
      description:
        "Internal: picker candidate alternatives for fallback resolution.",
    },
    {
      key: "target.selectorType",
      label: "Selector Type",
      type: "string",
      required: false,
      isVisible: () => false,
      description:
        "Internal: type of the primary selector (e.g., playwright_role, playwright_test_id).",
    },
    {
      key: "assertions",
      label: "What to verify",
      type: "assertionList",
      required: true,
      description:
        "Add one or more checks to run against the selected element.",
    },
    {
      key: "softFail",
      label: "Continue test on failure",
      type: "checkbox",
      defaultValue: false,
      description:
        "If enabled, a failed check is recorded but the flow keeps running (soft fail).",
    },
  ],
  get_set_content: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: ".element",
      required: true,
    },
    {
      key: "action",
      label: "Action",
      type: "select",
      options: [
        { label: "Get Text", value: "getText" },
        { label: "Set Text", value: "setText" },
        { label: "Get HTML", value: "getHTML" },
      ],
      required: true,
    },
    {
      key: "value",
      label: "Value (for Set)",
      type: "text",
      isVisible: (config) => config.action === "setText",
    },
  ],
  execute_js: [
    {
      key: "script",
      label: "JavaScript Script",
      type: "textarea",
      placeholder: "return document.title;",
      required: true,
    },
  ],
  wait_for_element: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: ".element",
      required: true,
    },
    {
      key: "condition",
      label: "Condition",
      type: "select",
      options: [
        { label: "Visible", value: "visible" },
        { label: "Hidden", value: "hidden" },
        { label: "Attached (Exist)", value: "attached" },
        { label: "Detached (Removed)", value: "detached" },
      ],
      required: true,
    },
    {
      key: "takeScreenshot",
      label: "📸 Take Screenshot",
      type: "checkbox",
      defaultValue: true,
    },
  ],

  // --- DIAGNOSTICS ---
  take_screenshot: [
    { key: "fullPage", label: "Full Page", type: "checkbox" },
    {
      key: "path",
      label: "Filename (Optional)",
      type: "text",
      placeholder: "screenshot.png",
    },
  ],
  save_dom: [
    {
      key: "selector",
      label: "Selector (Optional)",
      type: "selector",
      placeholder: "body",
    },
    {
      key: "path",
      label: "File Path",
      type: "text",
      placeholder: "page.html",
    },
    {
      key: "variableName",
      label: "Variable Name",
      type: "text",
      placeholder: "domContent",
    },
  ],
  log_errors: [
    {
      key: "enable",
      label: "Enable Console Logging",
      type: "checkbox",
      defaultValue: true,
    },
  ],
  listen_events: [
    {
      key: "eventType",
      label: "Event Type",
      type: "select",
      options: [
        { label: "Click", value: "click" },
        { label: "Input / Typed", value: "input" },
        { label: "Network Request", value: "request" },
        { label: "Network Response", value: "response" },
        { label: "Console Message", value: "console" },
      ],
      required: true,
    },
  ],
  wait_for_request: [
    {
      key: "url",
      label: "URL Pattern",
      type: "text",
      placeholder: "**/api/v1/login",
      required: true,
    },
  ],
  wait_for_response: [
    {
      key: "url",
      label: "URL Pattern",
      type: "text",
      placeholder: "**/api/v1/data",
      required: true,
    },
    {
      key: "status",
      label: "Status (Optional)",
      type: "number",
      placeholder: "200",
    },
  ],

  // --- LOGIC & FLOW ---
  variable: [
    { key: "name", label: "Variable Name", type: "text", required: true },
    { key: "value", label: "Initial Value", type: "text" },
  ],
  conditional: [
    {
      key: "branches",
      label: "Control Logic",
      type: "conditional_branches",
      required: true,
    },
    {
      key: "debugMode",
      label: "Enable detailed trace logs",
      type: "checkbox",
      defaultValue: false,
    },
  ],
  switch: [
    {
      key: "variableName",
      label: "Value or Variable to Evaluate",
      type: "text",
      placeholder: "e.g. {{Username.value}} or 'success'",
      required: true,
    },
    {
      key: "comparisonType",
      label: "Comparison Type",
      type: "select",
      options: [
        { label: "Equals (exact match)", value: "equals" },
        { label: "Contains (substring)", value: "contains" },
        { label: "Starts With", value: "startsWith" },
        { label: "Ends With", value: "endsWith" },
        { label: "Regex (pattern)", value: "regex" },
      ],
      defaultValue: "equals",
    },
    {
      key: "cases",
      label: "Switch Cases",
      type: "switch_cases",
      required: true,
    },
  ],
  loop: [
    {
      key: "loopType",
      label: "Loop Type",
      type: "select",
      options: [
        { label: "For (Count / Expression)", value: "for" },
        { label: "While (Condition)", value: "while" },
        { label: "ForEach (Collection)", value: "for_each" },
      ],
      required: true,
      defaultValue: "for",
    },
    {
      key: "source",
      label: "Source Collection",
      type: "text",
      placeholder: "e.g. {{myArray}} or [1, 2, 3]",
      required: true,
      isVisible: (config) => config.loopType === "for_each",
    },
    {
      key: "iterations",
      label: "Iterations / Expression",
      type: "text",
      placeholder: "e.g. 10 or {{variables.maxRetries}}",
      required: true,
      isVisible: (config) =>
        (!config.loopType ||
          config.loopType === "for" ||
          config.mode === "count" ||
          config.type === "fixed") &&
        config.loopType !== "for_each",
    },
    {
      key: "condition",
      label: "While Condition (JS Expression)",
      type: "text",
      placeholder: "e.g. {{loop.index}} < {{variables.max}}",
      required: true,
      isVisible: (config) =>
        (config.loopType === "while" ||
          config.mode === "while" ||
          config.type === "while") &&
        config.loopType !== "for_each",
    },
    {
      key: "executionMode",
      label: "Execution Mode",
      type: "select",
      options: (config) =>
        config.loopType === "for_each"
          ? [
              { label: "🔄 Sequential (Safe)", value: "sequential" },
              { label: "⚡ Parallel", value: "parallel" },
              { label: "🎲 Random", value: "random" },
              { label: "🎯 Single Item", value: "single" },
            ]
          : [
              { label: "Sequential", value: "sequential" },
              { label: "Parallel (Concurrent)", value: "parallel" },
            ],
      required: true,
      defaultValue: "sequential",
    },
    {
      key: "concurrencyLimit",
      label: "Concurrency Limit",
      type: "number",
      placeholder: "5",
      defaultValue: 5,
      isVisible: (config) =>
        config.loopType !== "for_each" && config.executionMode === "parallel",
    },
    {
      key: "maxConcurrency",
      label: "Max Concurrency",
      type: "number",
      placeholder: "3",
      defaultValue: 3,
      isVisible: (config) =>
        config.loopType === "for_each" && config.executionMode === "parallel",
    },
    {
      key: "itemAlias",
      label: "Item Variable Name",
      type: "text",
      placeholder: "item",
      defaultValue: "item",
      isVisible: (config) => config.loopType === "for_each",
    },
    {
      key: "indexAlias",
      label: "Index Variable Name",
      type: "text",
      placeholder: "index",
      defaultValue: "index",
      isVisible: (config) => config.loopType === "for_each",
    },
    {
      key: "delayBetweenIterations",
      label: "Delay Between Iterations (ms)",
      type: "number",
      placeholder: "0",
      defaultValue: 0,
      isVisible: (config) => config.loopType === "for_each",
    },
    {
      key: "randomMode",
      label: "Random Mode",
      type: "select",
      options: [
        { label: "Shuffle Array", value: "shuffle" },
        { label: "Pick One Random Item", value: "pick_one" },
      ],
      defaultValue: "shuffle",
      isVisible: (config) =>
        config.loopType === "for_each" && config.executionMode === "random",
    },
    {
      key: "singleIndex",
      label: "Single Item Index / JS Expression",
      type: "text",
      placeholder: "e.g. 0 or {{myIndex}}",
      isVisible: (config) =>
        config.loopType === "for_each" && config.executionMode === "single",
    },
    {
      key: "singleMatch",
      label: "Single Match Condition (JS code)",
      type: "textarea",
      placeholder: "e.g. return item.status === 'active';",
      isVisible: (config) =>
        config.loopType === "for_each" && config.executionMode === "single",
    },
    {
      key: "executionTimeout",
      label: "Execution Timeout per Item (ms)",
      type: "number",
      placeholder: "e.g. 30000",
      defaultValue: 0,
      isVisible: (config) => config.loopType === "for_each",
    },
    {
      key: "breakOnError",
      label: "Break on Error",
      type: "boolean",
      defaultValue: true,
    },
    {
      key: "collectResults",
      label: "Collect Results",
      type: "boolean",
      defaultValue: true,
    },
    {
      key: "maxIterations",
      label: "Safety Limit (Max Iterations)",
      type: "number",
      placeholder: "1000",
      defaultValue: 1000,
    },
    {
      key: "flowId",
      label: "Sub-flujo Vinculado",
      type: "subflow_select",
    },
  ],
  for_each: [
    {
      key: "source",
      label: "Source Collection",
      type: "text",
      placeholder: "e.g. {{myArray}} or [1, 2, 3]",
      required: true,
    },
    {
      key: "executionMode",
      label: "Execution Mode",
      type: "select",
      options: [
        { label: "\ud83d\udd04 Sequential (Safe)", value: "sequential" },
        { label: "\u26a1 Parallel", value: "parallel" },
        { label: "\ud83c\udfb2 Random", value: "random" },
        { label: "\ud83c\udfaf Single Item", value: "single" },
      ],
      required: true,
      defaultValue: "sequential",
    },
    {
      key: "maxConcurrency",
      label: "Max Concurrency",
      type: "number",
      placeholder: "3",
      defaultValue: 3,
      isVisible: (config) => config.executionMode === "parallel",
    },
    {
      key: "itemAlias",
      label: "Item Variable Name",
      type: "text",
      placeholder: "item",
      defaultValue: "item",
    },
    {
      key: "indexAlias",
      label: "Index Variable Name",
      type: "text",
      placeholder: "index",
      defaultValue: "index",
    },
    {
      key: "randomMode",
      label: "Random Strategy",
      type: "select",
      options: [
        { label: "Pick One Random", value: "single" },
        { label: "Shuffle All", value: "shuffle" },
      ],
      defaultValue: "shuffle",
      isVisible: (config) => config.executionMode === "random",
    },
    {
      key: "singleIndex",
      label: "Item Index",
      type: "number",
      placeholder: "0",
      isVisible: (config) => config.executionMode === "single",
    },
    {
      key: "singleMatch",
      label: "Match Expression (JS)",
      type: "text",
      placeholder: "item.id === 'target'",
      isVisible: (config) =>
        config.executionMode === "single" &&
        !config.singleIndex &&
        config.singleIndex !== 0,
    },
    {
      key: "stopOnError",
      label: "Stop on Error",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "collectResults",
      label: "Collect Results",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "delayBetweenIterations",
      label: "Delay Between Items (ms)",
      type: "number",
      placeholder: "0",
      defaultValue: 0,
      isVisible: (config) => config.executionMode === "sequential",
    },
    {
      key: "maxItems",
      label: "Safety Limit (Max Items)",
      type: "number",
      placeholder: "1000",
      defaultValue: 1000,
    },
    {
      key: "flowId",
      label: "Sub-flujo Vinculado",
      type: "subflow_select",
    },
  ],
  component: [
    {
      key: "flowId",
      label: "Sub-flujo a Ejecutar",
      type: "subflow_select",
      required: true,
    },
  ],
  pause: [
    {
      key: "duration",
      label: "Duration (ms)",
      type: "number",
      placeholder: "2000",
      required: true,
    },
  ],
  backend_js: [
    {
      key: "script",
      label: "Node.js Script (Backend)",
      type: "textarea",
      placeholder: "// Runs on server\nreturn { success: true };",
      required: true,
    },
  ],
  fail_flow: [
    {
      key: "message",
      label: "Error Message",
      type: "text",
      placeholder: "Flow stopped intentionally",
    },
  ],
  wait_conditional: [
    {
      key: "branches",
      label: "Wait Condition",
      type: "conditional_branches",
      required: true,
    },
  ],
  input: [
    { key: "name", label: "Parameter Name", type: "text", required: true },
    { key: "value", label: "Default Value", type: "text" },
  ],
  output: [
    {
      key: "path",
      label: "Exit Path Name",
      type: "text",
      defaultValue: "success",
    },
  ],
  transform: [
    {
      key: "expression",
      label: "JS Expression",
      type: "text",
      placeholder: "data.items.filter(i => i.price > 10)",
      required: true,
    },
  ],
  flow_control: [
    {
      key: "action",
      label: "Action",
      type: "select",
      options: [
        { label: "Break Loop", value: "break" },
        { label: "Continue Loop", value: "continue" },
        { label: "Return from Subflow", value: "return" },
      ],
      required: true,
    },
  ],

  // --- AI / INTELLIGENCE ---
  call_llm: [
    {
      key: "prompt",
      label: "Prompt / Instruction",
      type: "textarea",
      placeholder:
        "Ask AI anything (e.g., 'Extract the total price of the items')",
      required: true,
    },
    {
      key: "injectBrowserContext",
      label: "📸 Inject Live DOM Context (HTML)",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "variableName",
      label: "Save Response to Variable",
      type: "text",
      placeholder: "llmResult",
      defaultValue: "llmResult",
      required: true,
    },
    {
      key: "temperature",
      label: "Temperature (Creativity)",
      type: "number",
      placeholder: "0.7",
      defaultValue: 0.7,
    },
    {
      key: "maxTokens",
      label: "Max Tokens Limit",
      type: "number",
      placeholder: "1000",
      defaultValue: 1000,
    },
  ],
  generate_data: [
    {
      key: "description",
      label: "Data / Structure Description",
      type: "textarea",
      placeholder: "e.g. Generate a list of 5 random valid email addresses",
      required: true,
    },
    {
      key: "expectedFormat",
      label: "Expected Output Format",
      type: "select",
      options: [
        { label: "JSON Object/Array", value: "json" },
        { label: "CSV Format", value: "csv" },
        { label: "Plain Text", value: "text" },
      ],
      defaultValue: "json",
      required: true,
    },
    {
      key: "count",
      label: "Element Count",
      type: "number",
      placeholder: "1",
      defaultValue: 1,
    },
    {
      key: "injectBrowserContext",
      label: "📸 Inject Live DOM Context (HTML)",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "variableName",
      label: "Save Data to Variable",
      type: "text",
      placeholder: "generatedData",
      defaultValue: "generatedData",
      required: true,
    },
    {
      key: "maxTokens",
      label: "Max Tokens Limit",
      type: "number",
      placeholder: "2048",
      defaultValue: 2048,
    },
    {
      key: "temperature",
      label: "Temperature (Creativity / Randomness)",
      type: "number",
      placeholder: "0.7",
      defaultValue: 0.7,
    },
  ],
  validate_semantic: [
    {
      key: "sourceTextVariable",
      label: "Source Text (Variable Path)",
      type: "text",
      placeholder: "e.g. {{llmResult}} or a raw string",
      required: true,
    },
    {
      key: "validationPrompt",
      label: "Validation Criteria / Rules",
      type: "textarea",
      placeholder:
        "Describe what to validate (e.g., 'Is the text written in Spanish and polite?')",
      required: true,
    },
    {
      key: "expectedAnswer",
      label: "Expected Success Answer (e.g. 'Yes' / 'Approved')",
      type: "text",
      placeholder: "APPROVED",
      required: true,
    },
    {
      key: "variableName",
      label: "Save Result to Variable",
      type: "text",
      placeholder: "semanticValid",
      defaultValue: "semanticValid",
      required: true,
    },
  ],
  extract_dom_context: [
    {
      key: "selector",
      label: "DOM Selector Focus (Optional)",
      type: "selector",
      placeholder: "e.g. #inventory_container (Leave blank for full page)",
    },
    {
      key: "extractionType",
      label: "Extraction Format Type",
      type: "select",
      options: [
        { label: "Clean Plain Text", value: "text" },
        { label: "Full RAW HTML", value: "html" },
        { label: "Markdown Structured Text", value: "markdown" },
      ],
      defaultValue: "text",
      required: true,
    },
    {
      key: "variableName",
      label: "Save Context to Variable",
      type: "text",
      placeholder: "domContext",
      defaultValue: "domContext",
      required: true,
    },
  ],
  chain_of_thought: [
    {
      key: "instruction",
      label: "Reasoning Instruction / Question",
      type: "textarea",
      placeholder:
        "Describe the complex reasoning puzzle or multi-step logic task...",
      required: true,
    },
    {
      key: "thoughtVariable",
      label: "Save Thought Process to Variable",
      type: "text",
      placeholder: "aiThought",
      defaultValue: "aiThought",
      required: true,
    },
    {
      key: "answerVariable",
      label: "Save Final Answer to Variable",
      type: "text",
      placeholder: "aiAnswer",
      defaultValue: "aiAnswer",
      required: true,
    },
    {
      key: "temperature",
      label: "Temperature (Creativity)",
      type: "number",
      placeholder: "0.7",
      defaultValue: 0.7,
    },
  ],

  // --- COLLABORATION NODES ---
  sticky_note: [
    {
      key: "text",
      label: "Note Content",
      type: "textarea",
      placeholder: "Write your note here...",
    },
  ],
  discussion: [],

  // --- SECURITY CHECKPOINTS ---
  audit_policy: [
    {
      key: "checkCSP",
      label: "🛡️ Validate Content-Security-Policy (CSP)",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "checkHeaders",
      label: "🛡️ Validate HTTP Security Headers",
      type: "checkbox",
      defaultValue: true,
    },
  ],
  sensitive_data_monitor: [
    {
      key: "checkInputs",
      label: "🛡️ Audit Unsanitized Form Fields (XSS)",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "checkRequests",
      label: "🛡️ Monitor Sensitive Transmissions (Plain Text)",
      type: "checkbox",
      defaultValue: true,
    },
  ],

  // --- DATA EXTRACTION ---
  extract: [
    {
      key: "selector",
      label: "Item Selector",
      type: "selector",
      placeholder: "e.g. li.product, tr.row",
      required: true,
      description: "Matches one or more elements. Each match becomes a record.",
    },
    {
      key: "repeated",
      label: "Extract from every match (repeated)",
      type: "checkbox",
      defaultValue: true,
    },
    {
      key: "fields",
      label: "Fields to Extract",
      type: "extract_fields",
    },
    {
      key: "outputVariable",
      label: "Output Variable",
      type: "text",
      placeholder: "extractedData",
      defaultValue: "extractedData",
    },
    {
      key: "accumulateInto",
      label: "Accumulate Into Variable",
      type: "text",
      placeholder: "e.g. paginatedData",
      description:
        "Append records to an existing dataset (e.g. across pagination loops).",
    },
    {
      key: "dedupeKey",
      label: "De-duplicate By Key",
      type: "text",
      placeholder: "e.g. productId (first occurrence wins)",
    },
    {
      key: "ifEmpty",
      label: "If No Match",
      type: "select",
      options: [
        { label: "Continue (empty dataset)", value: "ok" },
        { label: "Fail the step", value: "fail" },
      ],
      defaultValue: "ok",
    },
    {
      key: "timeoutMs",
      label: "Timeout (ms)",
      type: "number",
      placeholder: "30000",
    },
  ],
  extract_text: [
    {
      key: "selector",
      label: "Element Selector",
      type: "selector",
      placeholder:
        "e.g. h1.product-title or getByRole('heading', { name: 'Product' })",
      required: true,
      description:
        "Element whose visible text will be extracted. Use Pick to capture a CSS, XPath or Playwright semantic selector.",
    },
    {
      key: "variableName",
      label: "Save Text to Variable",
      type: "text",
      placeholder: "productName",
      defaultValue: "extractedText",
      required: true,
      description:
        "Downstream nodes can reference this value with {{variableName}} or ${variableName}.",
    },
    {
      key: "ifEmpty",
      label: "If Text Is Empty",
      type: "select",
      options: [
        { label: "Continue (store an empty string)", value: "ok" },
        { label: "Fail the step", value: "fail" },
      ],
      defaultValue: "ok",
    },
  ],
  save_dataset: [
    {
      key: "source",
      label: "Dataset Variable",
      type: "text",
      placeholder: "e.g. extractedData",
      required: true,
      description:
        "Variable produced by an Extract node (or accumulated records).",
    },
    {
      key: "format",
      label: "Format",
      type: "select",
      options: [
        { label: "JSON", value: "json" },
        { label: "CSV", value: "csv" },
        { label: "NDJSON", value: "ndjson" },
      ],
      defaultValue: "json",
    },
    {
      key: "csvDelimiter",
      label: "CSV Delimiter",
      type: "select",
      options: [
        { label: "Comma (,)", value: "," },
        { label: "Semicolon (;)", value: ";" },
        { label: "Tab", value: "\t" },
        { label: "Pipe (|)", value: "|" },
      ],
      defaultValue: ",",
    },
    {
      key: "filename",
      label: "File Name",
      type: "text",
      placeholder: "e.g. products.csv (optional)",
    },
    {
      key: "pretty",
      label: "Pretty print JSON",
      type: "checkbox",
      defaultValue: false,
    },
    {
      key: "outputVariable",
      label: "Output Variable",
      type: "text",
      placeholder: "e.g. saveInfo",
      description:
        "Optional variable that receives the artifact info (path, bytes, downloadUrl).",
    },
  ],

    handle_downloads: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: "getByRole('link', { name: 'Download' }), #download-btn",
      required: true,
      description:
        "Elemento que dispara la descarga al hacer click.",
    },
    {
      key: "action",
      label: "Download Action",
      type: "select",
      options: [
        { label: "💾 Save File", value: "save" },
        { label: "✅ Validate & Delete (CI/CD)", value: "validateAndDelete" },
        { label: "⏳ Wait Only", value: "wait" },
      ],
      defaultValue: "save",
      required: true,
      description:
        "Save conserva el archivo. Validate & Delete verifica tamaño/nombre y elimina. Wait solo espera el evento.",
    },
    {
      key: "path",
      label: "Save Path",
      type: "text",
      placeholder: "~/Downloads (default)",
      isVisible: (c) => c.action === "save",
      required: false,
      description:
        "Ruta destino. Si está vacío usa ~/Downloads por defecto. " +
        "Se recomienda especificar una ruta absoluta o relativa cuando la acción sea 'Save File'.",
    },
    {
      key: "expectedFileName",
      label: "Expected Filename",
      type: "text",
      placeholder: "report_sales.pdf",
      isVisible: (c) => c.action === "validateAndDelete",
      description:
        "Nombre exacto del archivo esperado. Se valida contra suggestedFilename().",
    },
    {
      key: "minSizeKB",
      label: "Min Size (KB)",
      type: "number",
      placeholder: "1",
      isVisible: (c) => c.action === "validateAndDelete",
      description:
        "Tamaño mínimo en KB. Falla si el archivo es más pequeño.",
    },
    {
      key: "maxSizeKB",
      label: "Max Size (KB)",
      type: "number",
      placeholder: "10240",
      isVisible: (c) => c.action === "validateAndDelete",
      description:
        "Tamaño máximo en KB. Falla si el archivo es más grande.",
    },
    {
      key: "continueOnError",
      label: "🛡️ Continue on failure (Soft Fail)",
      type: "checkbox",
      defaultValue: false,
      advanced: true,
    },
  ],
  // --- DEFAULT FALLBACK ---
  default: [
    {
      key: "selector",
      label: "Selector",
      type: "selector",
      placeholder: "Enter selector...",
      required: true, // We want all selectors to be required by default in the validator
    },
  ],
};

/**
 * Injects the `timeout` field into every node type the capability registry
 * says can honour one.
 *
 * Generating the definition rather than declaring it per type is the point: the
 * 15 types that used to spell it out inline each did it slightly differently —
 * three different placeholder texts, one of them hidden behind "advanced" —
 * while the ~40 types whose operations could just as well be bounded had no
 * declaration at all and lost the value on save. One generator means a type
 * cannot drift into advertising a timeout nothing applies, and cannot be left
 * out of the one that does apply.
 *
 * A node type with no NODE_INPUTS entry at all is materialised here. It used to
 * fall through to `default`, which whitelists `selector` and nothing else, so
 * such a node lost every other value it held.
 */
for (const nodeType of timeoutCapableNodeTypes()) {
  const definition = timeoutFieldDefinition(nodeType);
  if (!definition) continue;

  // A type that already had an entry keeps its own fields in their own order.
  // A type with no entry used to resolve to `default` for both rendering and
  // validation, so it is seeded from `default` here rather than starting empty
  // — otherwise the required-selector check these types relied on would
  // quietly disappear just by giving them a timeout.
  if (!Array.isArray(NODE_INPUTS[nodeType])) {
    NODE_INPUTS[nodeType] = NODE_INPUTS.default.map((input) => ({ ...input }));
  }
  NODE_INPUTS[nodeType].push(definition);
}

/**
 * Keys that are always preserved across every node type when a configuration
 * is cleaned before persisting. Node-specific fields are added from
 * NODE_INPUTS and the dynamic `definedInputs` list.
 */
export const BASE_ALLOWED_CONFIG_KEYS = [
  "customLabel",
  "label",
  "description",
  "technicalName",
  "headless",
  "browserType",
  "continueOnFailure",
  "continueOnError",
  "takeScreenshot",
  "url",
  "flowId",
  // Legacy select_option keys preserved so existing flows are not stripped
  "selector",
  "selectionValue",
  "selectionCriteria",
  // New select_option keys
  "containerSelector",
  "selectedOptions",
  "expandMenu",
  "detectedOptions",
  "staticHtml",
  // Data extraction nodes
  "repeated",
  "fields",
  "outputVariable",
  "accumulateInto",
  "dedupeKey",
  "ifEmpty",
  "timeoutMs",
  "source",
  "format",
  "filename",
  "pretty",
  "csvDelimiter",
];

/**
 * Filters a node configuration down to the fields that belong to the node
 * type, so stale/dynamic keys do not leak into persisted flows.
 *
 * Nested schema keys use dot-notation (e.g. "target.selector") while the form
 * stores them as a top-level object (config.target), so the parent root of
 * every nested key is whitelisted as well — otherwise the whole object would
 * be stripped on save.
 *
 * @param {object} config - Raw form values.
 * @param {string} nodeType - Node type key (e.g. "assert").
 * @param {Array<{key: string}>} [definedInputs] - Dynamic inputs (loop/component params).
 * @returns {object} Cleaned configuration.
 */
export const cleanNodeConfiguration = (
  config,
  nodeType,
  definedInputs = [],
) => {
  if (!config) return {};

  const allowedKeys = new Set(BASE_ALLOWED_CONFIG_KEYS);

  // `timeout` is additionally governed by the capability registry, so a value
  // on a node type whose schema does not list the field is not stripped on
  // save. Before this, it survived only for the 15 types that declared it
  // inline, and was dropped from type_text, hover, select_option,
  // take_screenshot and every other type with no declaration.
  if (canConfigureTimeout(nodeType)) {
    allowedKeys.add("timeout");
  }

  const inputs = NODE_INPUTS[nodeType] || NODE_INPUTS.default || [];
  inputs.forEach((input) => {
    if (input && input.key) allowedKeys.add(input.key);
  });

  (definedInputs || []).forEach((input) => {
    if (input && input.key) allowedKeys.add(input.key);
  });

  // Whitelist the parent object of every nested (dotted) key.
  [...allowedKeys]
    .filter((key) => key.includes("."))
    .forEach((key) => allowedKeys.add(key.split(".")[0]));

  const cleaned = {};
  for (const [key, val] of Object.entries(config)) {
    if (allowedKeys.has(key)) {
      cleaned[key] = val;
    }
  }

  if (
    cleaned.continueOnFailure !== undefined &&
    cleaned.continueOnError === undefined
  ) {
    cleaned.continueOnError = cleaned.continueOnFailure;
  }

  return cleaned;
};

/**
 * Validates a node configuration based on the rules defined above.
 */
export const validateNodeConfig = (nodeType, config = {}) => {
  // The assert node is fully validated by the bespoke block below, which
  // understands its nested `target.*` object. The generic loop further down
  // looks rules up by literal key (e.g. `config["target.selector"]`), which
  // never matches the nested object and made every configured assert node fail
  // with a bogus "Element to check". So the assert node skips that loop (its
  // timeout capability is still enforced afterwards).
  const rules =
    nodeType === "assert" ? [] : NODE_INPUTS[nodeType] || NODE_INPUTS.default;

  // Special validation for assert node
  if (nodeType === "assert") {
    const scope = config.target?.scope ?? config["target.scope"] ?? "element";
    const selector = config.target?.selector ?? config["target.selector"];
    if (scope !== "page" && !selector) {
      return {
        isValid: false,
        missingField: "Element to check",
        fieldKey: "target.selector",
      };
    }
    if (
      !config.assertions ||
      !Array.isArray(config.assertions) ||
      config.assertions.length === 0
    ) {
      return {
        isValid: false,
        missingField: "At least one check",
        fieldKey: "assertions",
      };
    }
    // Operators that don't require an expected value
    const operatorsNoValue = [
      "empty",
      "not_empty",
      "exists",
      "not_exists",
      "visible",
      "hidden",
      "enabled",
      "disabled",
      "checked",
      "unchecked",
      "selected",
      "not_selected",
      "focused",
      "not_focused",
      "readonly",
      "not_readonly",
      "required",
      "not_required",
    ];
    // Validate each assertion has required fields
    for (const assertion of config.assertions) {
      if (!assertion.type) {
        return {
          isValid: false,
          missingField: "Assertion Type",
          fieldKey: "assertions[].type",
        };
      }
      if (
        assertion.operator &&
        !operatorsNoValue.includes(assertion.operator)
      ) {
        if (
          assertion.expected === undefined ||
          assertion.expected === null ||
          assertion.expected === ""
        ) {
          return {
            isValid: false,
            missingField: "Expected Value",
            fieldKey: "assertions[].expected",
          };
        }
      }
      if (assertion.type === "attribute" && !assertion.attribute) {
        return {
          isValid: false,
          missingField: "Attribute Name",
          fieldKey: "assertions[].attribute",
        };
      }
      if (assertion.type === "css_property" && !assertion.cssProperty) {
        return {
          isValid: false,
          missingField: "CSS Property",
          fieldKey: "assertions[].cssProperty",
        };
      }
    }
  }

  for (const rule of rules) {
    if (rule.required) {
      if (typeof rule.isVisible === "function" && !rule.isVisible(config)) {
        continue;
      }
      const value = config[rule.key];
      if (value === null || value === undefined || value === "") {
        if (rule.defaultValue !== undefined) {
          continue;
        }
        return { isValid: false, missingField: rule.label, fieldKey: rule.key };
      }
    }
  }

  // Validate timeout range if the node type declares a timeout capability.
  // This uses the registry to enforce min/max/step, so the validation stays
  // in sync with the declared capability rather than hardcoding limits.
  const capability = getTimeoutCapability(nodeType);
  if (capability && config.timeout !== undefined && config.timeout !== "") {
    const value = Number(config.timeout);
    if (!Number.isNaN(value)) {
      if (capability.min !== null && value < capability.min) {
        return {
          isValid: false,
          missingField: `${capability.labelKey || "Timeout"} must be at least ${capability.min}`,
          fieldKey: "timeout",
        };
      }
      if (capability.max !== null && value > capability.max) {
        return {
          isValid: false,
          missingField: `${capability.labelKey || "Timeout"} must be at most ${capability.max}`,
          fieldKey: "timeout",
        };
      }
    }
  }

  return { isValid: true };
};

/**
 * Truncates a string to a maximum length.
 */
export const truncate = (str, n) => {
  if (!str) return "";
  return str.length > n ? str.substr(0, n - 1) + "..." : str;
};

/**
 * Generates a human-readable label for a node based on its configuration.
 */
const ASSERTION_LABELS = {
  text: {
    equals: "Text equals",
    contains: "Text contains",
    not_equals: "Text not equal to",
    not_contains: "Text not contains",
    empty: "Text is empty",
    not_empty: "Text is not empty",
    regex: "Text matches",
    not_regex: "Text not matches",
  },
  visibility: { visible: "Is visible", hidden: "Is hidden" },
  existence: { exists: "Exists", not_exists: "Does not exist" },
  count: {
    equals: "Count equals",
    not_equals: "Count not equal",
    greater_than: "Count greater than",
    less_than: "Count less than",
    greater_or_equal: "Count >= ",
    less_or_equal: "Count <= ",
    between: "Count between",
  },
  attribute: {
    equals: "Attr equals",
    contains: "Attr contains",
    not_equals: "Attr not equal",
    not_contains: "Attr not contains",
    empty: "Attr is empty",
    not_empty: "Attr is not empty",
    regex: "Attr matches",
    not_regex: "Attr not matches",
  },
  value: {
    equals: "Value equals",
    contains: "Value contains",
    not_equals: "Value not equal",
    not_contains: "Value not contains",
    empty: "Value is empty",
    not_empty: "Value is not empty",
    regex: "Value matches",
    not_regex: "Value not matches",
  },
  state: {
    enabled: "Is enabled",
    disabled: "Is disabled",
    checked: "Is checked",
    unchecked: "Is unchecked",
    focused: "Is focused",
    not_focused: "Is not focused",
    readonly: "Is readonly",
    not_readonly: "Is not readonly",
    required: "Is required",
    not_required: "Is not required",
    selected: "Is selected",
    not_selected: "Is not selected",
  },
  css_property: {
    equals: "CSS equals",
    contains: "CSS contains",
    not_equals: "CSS not equal",
    not_contains: "CSS not contains",
    regex: "CSS matches",
    not_regex: "CSS not matches",
  },
  page: {
    url_equals: "URL equals",
    url_contains: "URL contains",
    url_not_equals: "URL not equal",
    url_not_contains: "URL not contains",
    title_equals: "Title equals",
    title_contains: "Title contains",
    title_not_equals: "Title not equal",
    title_not_contains: "Title not contains",
  },
};

function formatAssertionLabel(assertion) {
  if (!assertion) return "Unknown";
  const type = assertion.type || "unknown";
  const operator = assertion.operator || "";
  const expected = assertion.expected;
  const base = ASSERTION_LABELS[type]?.[operator] || `${type}:${operator}`;
  if (
    [
      "empty",
      "not_empty",
      "exists",
      "not_exists",
      "visible",
      "hidden",
      "enabled",
      "disabled",
      "checked",
      "unchecked",
      "focused",
      "not_focused",
      "readonly",
      "not_readonly",
      "required",
      "not_required",
      "selected",
      "not_selected",
    ].includes(operator)
  ) {
    return base;
  }
  if (expected === undefined || expected === null || expected === "")
    return base;
  const val = truncate(String(expected), 12);
  return `${base} «${val}»`;
}

export const getSmartLabel = (nodeType, config = {}) => {
  if (!config) return null;

  switch (nodeType) {
    case "open_url":
      return config.url
        ? `Open: ${truncate(config.url.replace(/^https?:\/\//, ""), 20)}`
        : null;
    case "click":
      return config.selector ? `Click: ${truncate(config.selector, 20)}` : null;
    case "type_text":
      return config.selector
        ? `Type in: ${truncate(config.selector, 15)}`
        : null;
    case "select_option":
      return config.selector
        ? `Select in: ${truncate(config.selector, 15)}`
        : null;
    case "set_checkbox": {
      if (config.multiple) {
        const count = Array.isArray(config.fields) ? config.fields.length : 0;
        return count > 0 ? `Set ${count} checkboxes` : "Set checkboxes";
      }
      const action =
        config.action === "uncheck"
          ? "Uncheck"
          : config.action === "toggle"
            ? "Toggle"
            : "Check";
      return config.selector
        ? `${action}: ${truncate(config.selector, 15)}`
        : null;
    }
    case "set_radio":
      return config.selector
        ? `Select radio: ${truncate(config.selector, 15)}`
        : null;
    case "pick_list_option": {
      const which =
        config.mode === "index"
          ? config.optionIndex != null
            ? `#${config.optionIndex}`
            : "option"
          : config.optionText || "option";
      return config.selector
        ? `Pick ${truncate(which, 12)} from ${truncate(config.selector, 12)}`
        : null;
    }
    case "hover":
      return config.selector ? `Hover: ${truncate(config.selector, 20)}` : null;
    case "wait_for_element":
      return config.selector ? `Wait: ${truncate(config.selector, 20)}` : null;
    case "execute_js":
      return "Execute JS";
    case "pause":
      return `Pause: ${config.duration}ms`;
    case "component":
      return config.label || "Sub-flow";
    case "loop":
      return "Loop";
    case "for_each":
      return config.source
        ? `ForEach: ${truncate(String(config.source), 20)}`
        : "ForEach";
    case "call_llm":
      return config.prompt
        ? `Ask AI: ${truncate(config.prompt, 15)}`
        : "Ask AI";
    case "generate_data":
      return config.description
        ? `Gen: ${truncate(config.description, 15)}`
        : "Generate Data";
    case "validate_semantic":
      return "Semantic Validation";
    case "extract_dom_context":
      return "Extract Context";
    case "extract": {
      const fieldCount = Array.isArray(config.fields)
        ? config.fields.length
        : 0;
      const base = config.selector
        ? `Extract: ${truncate(config.selector, 16)}`
        : "Extract";
      return fieldCount > 0
        ? `${base} (${fieldCount} field${fieldCount > 1 ? "s" : ""})`
        : base;
    }
    case "save_dataset": {
      const fmt = config.format || "json";
      return config.source
        ? `Save ${truncate(String(config.source), 14)} as ${fmt.toUpperCase()}`
        : `Save Dataset (${fmt.toUpperCase()})`;
    }
    case "chain_of_thought":
      return "Reasoning (CoT)";
    case "assert_page_text":
      return config.textToFind
        ? `Assert Text: ${truncate(config.textToFind, 15)}`
        : "Assert Page Text";
    case "assert": {
      if (config.assertions && config.assertions.length > 0) {
        const first = config.assertions[0];
        const label = formatAssertionLabel(first);
        return config.assertions.length > 1
          ? `${label} +${config.assertions.length - 1}`
          : label;
      }
      return "Assert";
    }
    default:
      return null;
  }
};
