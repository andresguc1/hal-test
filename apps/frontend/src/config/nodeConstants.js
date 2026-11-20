import {
  Globe,
  MousePointer,
  Clock,
  Bug,
  Code,
  Camera,
  Cable,
  Cookie,
  CheckSquare,
  Folder,
  Terminal,
  Settings2,
  Box,
  Brain,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
  Repeat2,
  StickyNote,
  MessageSquare,
  Shield,
  ShieldCheck,
  Database,
  Table2,
  FileOutput,
} from "lucide-react";
import { resolveIcon } from "./iconMap";

// --- GLOBAL ALL-IN-ONE CONFIGURATION ---

// 1. COLORS & CATEGORIES
export const NODE_CATEGORIES = {
  security_audit: {
    icon: Shield,
    color: "red",
    label: "Security Audit",
    nodes: ["audit_policy", "sensitive_data_monitor"],
  },
  browser_management: {
    icon: Globe,
    color: "blue", // Browser = Blue (#3b82f6)
    label: "Browser",
    nodes: [
      "launch_browser",
      "open_url",
      "close_browser",
      "manage_tabs",
      "resize_viewport",
      "browser_dialog",
      "go_back",
      "go_forward",
      "wait_navigation",
      "reload_page",
    ],
  },
  dom_manipulation: {
    icon: Code,
    color: "cyan", // DOM = Cyan
    label: "DOM / Code",
    nodes: [
      "find_element",
      "get_set_content",
      "execute_js",
      "wait_for_element",
      "wait_visible",
      "assert_page_text",
      "assert",
    ],
  },
  user_simulation: {
    icon: MousePointer,
    color: "pink", // User = Pink
    label: "User Actions",
    nodes: [
      "click",
      "type_text",
      "fill_form",
      "select_option",
      "set_checkbox",
      "set_radio",
      "pick_list_option",
      "scroll",
      "drag_drop",
      "hover",
      "mouse_move",
    ],
  },
  diagnostics: {
    icon: Camera,
    color: "rose", // Diagnostics = Rose (#f43f5e)
    label: "Diagnostics",
    nodes: ["take_screenshot", "save_dom", "log_errors", "listen_events"],
  },
  llm_ai: {
    icon: Brain,
    color: "violet", // AI = Violet
    label: "AI / Intelligence",
    nodes: [
      "call_llm",
      "generate_data",
      "validate_semantic",
      "extract_dom_context",
      "chain_of_thought",
      "smart_selector",
    ],
  },
  network_control: {
    icon: Cable,
    color: "emerald", // Network = Emerald (#10b981)
    label: "Network",
    nodes: [
      "configure_route",
      "wait_network_match",
      "set_network_conditions",
      "clear_all_mocks",
      "wait_network",
      "wait_for_request",
      "wait_for_response",
      "intercept_request",
      "mock_response",
      "block_resource",
      "modify_headers",
      "manage_cookies",
    ],
  },
  test_execution: {
    icon: Cookie,
    color: "orange",
    label: "Context",
    nodes: [
      "manage_session",
      "persist_session",
      "create_context",
      "cleanup_state",
      "close_context",
    ],
  },
  file_data: {
    icon: Folder,
    color: "yellow", // Files = Yellow (High visibility)
    label: "Files & Data",
    nodes: ["read_file", "write_file", "upload_file", "download_file", "handle_downloads"],
  },
  data_extraction: {
    icon: Table2,
    color: "amber",
    label: "Data Extraction",
    nodes: ["extract", "extract_text", "save_dataset"],
  },
  database_ops: {
    icon: Database,
    color: "teal",
    label: "Databases",
    nodes: ["db_connect", "db_query", "db_assert_record"],
  },
  execution_interface: {
    icon: Terminal,
    color: "slate",
    label: "CLI / System",
    nodes: ["run_tests", "cli_params", "return_code", "integrate_ci"],
  },
  flow_control: {
    icon: Settings2,
    color: "purple", // Logic = Purple (Distinct from Error/Red)
    label: "Logic Engine",
    nodes: [
      "variable",
      "conditional",
      "switch",
      "loop",
      "for_each",
      "backend_js",
      "wait_conditional",
      "pause",
      "fail_flow",
      "branch",
      "flow_control",
      "transform",
    ],
  },
  composition: {
    icon: Box,
    color: "gray", // Components = Gray/Neutral
    label: "Components",
    nodes: ["component", "input", "output"],
  },
  collaboration: {
    icon: MessageSquare,
    color: "amber",
    label: "UI Annotation",
    nodes: ["sticky_note", "discussion"],
  },
};

// 2. HELPER: MAP NODE TYPE -> CATEGORY INFO
export const NODE_TYPE_MAP = Object.entries(NODE_CATEGORIES).reduce(
  (acc, [catKey, catData]) => {
    catData.nodes.forEach((nodeType) => {
      // Define specific overrides
      const overrides = {};
      if (nodeType === "close_browser") overrides.terminal = true;
      if (nodeType === "extract_dom_context") overrides.icon = Search;
      if (nodeType === "chain_of_thought") overrides.icon = Sparkles;
      if (nodeType === "smart_selector") overrides.icon = Zap;
      if (nodeType === "backend_js") overrides.icon = Code;
      if (nodeType === "for_each") overrides.icon = Repeat2;
      if (nodeType === "fail_flow") overrides.icon = Bug;
      if (nodeType === "input") overrides.icon = RefreshCw;
      if (nodeType === "output") overrides.icon = CheckSquare;
      if (nodeType === "sticky_note") overrides.icon = StickyNote;
      if (nodeType === "discussion") overrides.icon = MessageSquare;
      if (nodeType === "save_dataset") overrides.icon = FileOutput;

      acc[nodeType] = {
        category: catKey,
        color: catData.color,
        icon: catData.icon,
        i18nKey: `nodes.labels.${nodeType}`,
        label: nodeType
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" "),
        ...overrides,
      };
    });
    return acc;
  },
  {},
);

// 3. NODE OUTPUT SCHEMAS (Static fallback for UX)
// Defines the expected output contract for each node type.
// Used as a design-time preview when no execution data exists.
export const NODE_OUTPUTS = {
  // --- Browser Management ---
  launch_browser: {
    browserId: "string",
    status: "string",
    success: "boolean",
  },
  open_url: {
    url: "string",
    browserId: "string",
    status: "string",
    success: "boolean",
    message: "string",
    durationMs: "number",
  },
  close_browser: {
    success: "boolean",
    message: "string",
  },
  manage_tabs: {
    success: "boolean",
    tabs: "array",
    activeIndex: "number",
    message: "string",
  },
  resize_viewport: {
    success: "boolean",
    width: "number",
    height: "number",
  },
  browser_dialog: {
    success: "boolean",
    dialog: "object",
    action: "string",
    matched: "boolean",
  },
  go_back: {
    success: "boolean",
    url: "string",
  },
  go_forward: {
    success: "boolean",
    url: "string",
  },
  reload_page: {
    success: "boolean",
  },

  // --- User Simulation ---
  click: {
    success: "boolean",
    selector: "string",
    message: "string",
  },
  type_text: {
    success: "boolean",
    text: "string",
    selector: "string",
    message: "string",
  },
  select_option: {
    success: "boolean",
    value: "string",
    selector: "string",
    selectedOptions: "array",
  },
  set_checkbox: {
    success: "boolean",
    selector: "string",
    action: "string",
    checked: "boolean",
    selected: "boolean",
  },
  set_radio: {
    success: "boolean",
    selector: "string",
    checked: "boolean",
    selected: "boolean",
  },
  pick_list_option: {
    success: "boolean",
    selector: "string",
    selected: "string",
    menuOpened: "boolean",
  },

  scroll: {
    success: "boolean",
    direction: "string",
    amount: "number",
    message: "string",
  },
  drag_drop: {
    success: "boolean",
    sourceSelector: "string",
    targetSelector: "string",
    message: "string",
  },
  hover: {
    success: "boolean",
    selector: "string",
    message: "string",
  },
  upload_file: {
    success: "boolean",
    files: "string",
    message: "string",
  },

  // --- DOM / Code ---
  find_element: {
    found: "boolean",
    visible: "boolean",
    count: "number",
    selector: "string",
    selectorType: "string",
    state: "string",
    success: "boolean",
  },
  get_set_content: {
    success: "boolean",
    content: "string",
    type: "string",
  },
  execute_js: {
    success: "boolean",
    result: "any",
    message: "string",
  },
  assert_page_text: {
    success: "boolean",
    matched: "boolean",
    textToFind: "string",
  },
  assert: {
    success: "boolean",
    passed: "number",
    failed: "number",
    total: "number",
    softFailed: "boolean",
    assertions: "array",
  },

  // --- Waits ---
  wait_for_element: {
    success: "boolean",
    found: "boolean",
    selector: "string",
  },
  wait_visible: {
    success: "boolean",
    selector: "string",
  },
  wait_navigation: {
    success: "boolean",
    url: "string",
  },
  wait_network: {
    success: "boolean",
    idleTime: "number",
  },
  wait_conditional: {
    success: "boolean",
    result: "boolean",
  },
  pause: {
    success: "boolean",
    duration: "number",
  },

  // --- Diagnostics ---
  take_screenshot: {
    success: "boolean",
    path: "string",
    url: "string",
  },
  save_dom: {
    success: "boolean",
    path: "string",
    content: "string",
  },
  log_errors: {
    success: "boolean",
    errors: "array",
  },
  listen_events: {
    success: "boolean",
    events: "array",
  },

  // --- Network ---
  configure_route: {
    success: "boolean",
    message: "string",
  },
  wait_network_match: {
    success: "boolean",
    url: "string",
    status: "number",
    body: "any",
  },
  set_network_conditions: {
    success: "boolean",
    profile: "string",
  },

  // --- Session ---
  manage_session: {
    success: "boolean",
    message: "string",
  },
  persist_session: {
    success: "boolean",
    path: "string",
  },

  // --- AI / LLM ---
  call_llm: {
    success: "boolean",
    result: "string",
    usage: "object",
  },
  generate_data: {
    success: "boolean",
    data: "any",
  },
  extract_dom_context: {
    success: "boolean",
    context: "string",
  },
  validate_semantic: {
    success: "boolean",
    result: "boolean",
    reasoning: "string",
  },
  chain_of_thought: {
    success: "boolean",
    thought: "string",
    answer: "string",
  },
  smart_selector: {
    success: "boolean",
    selector: "string",
    confidence: "number",
  },

  // --- Flow Control ---
  variable: {
    success: "boolean",
    name: "string",
    value: "any",
  },
  conditional: {
    success: "boolean",
    path: "string",
    evaluated: "boolean",
  },
  switch: {
    success: "boolean",
    matchedCase: "string",
    value: "any",
  },
  loop: {
    success: "boolean",
    iterations: "number",
    lastResult: "any",
  },
  for_each: {
    success: "boolean",
    totalIterations: "number",
    totalItems: "number",
    executionMode: "string",
    results: "array",
  },
  branch: {
    success: "boolean",
    path: "string",
  },
  flow_control: {
    success: "boolean",
    action: "string",
  },
  transform: {
    success: "boolean",
    result: "any",
  },

  // --- Files & Data ---
  read_file: {
    success: "boolean",
    data: "any",
    rowCount: "number",
  },
  write_file: {
    success: "boolean",
    path: "string",
  },
  download_file: {
    success: "boolean",
    fileName: "string",
    fileSize: "number",
  },
  extract: {
    success: "boolean",
    records: "array",
    count: "number",
    batchCount: "number",
    added: "number",
    duplicatesSkipped: "number",
    total: "number",
    selector: "string",
    variableName: "string",
    accumulateInto: "string",
    dedupeKey: "string",
  },
  save_dataset: {
    success: "boolean",
    path: "string",
    fileName: "string",
    format: "string",
    records: "number",
    bytes: "number",
    downloadUrl: "string",
  },
  extract_text: {
    success: "boolean",
    value: "string",
    variableName: "string",
    selector: "string",
    length: "number",
    empty: "boolean",
  },

  // --- Composition ---
  component: {
    success: "boolean",
    data: "object",
  },

  // --- Testing ---
  run_tests: {
    success: "boolean",
    passed: "number",
    failed: "number",
    total: "number",
  },
  // --- Security Checkpoints ---
  audit_policy: {
    success: "boolean",
    message: "string",
    data: "object",
  },
  sensitive_data_monitor: {
    success: "boolean",
    message: "string",
    data: "object",
  },
};

// 4. STYLE DEFINITIONS (SOLID THEME)
// Strict strict synchronization.
// Nodes are SOLID colored blocks. Text is WHITE.
// Selected nodes get a WHITE border and colored glow.
export const CATEGORY_STYLES = {
  cyan: {
    card: "bg-cyan-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium group-hover:text-cyan-200",
    node: {
      base: "bg-cyan-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(6,182,212,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-cyan-500",
      shadow: "shadow-2xl shadow-cyan-500/20",
      header: "bg-cyan-600 text-white",
      headerBorder: "border-cyan-500/50",
      headerGradient: "from-cyan-600/60 via-cyan-600/20 to-transparent",
      categoryText: "text-cyan-500 dark:text-cyan-400",
      buttonGradient: "from-cyan-600 to-cyan-500",
    },
  },
  blue: {
    card: "bg-blue-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-blue-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(59,130,246,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-blue-500",
      shadow: "shadow-2xl shadow-blue-500/20",
      header: "bg-blue-600 text-white",
      headerBorder: "border-blue-500/50",
      headerGradient: "from-blue-600/60 via-blue-600/20 to-transparent",
      categoryText: "text-blue-500 dark:text-blue-400",
      buttonGradient: "from-blue-600 to-blue-500",
    },
  },
  indigo: {
    card: "bg-indigo-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-indigo-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(99,102,241,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-indigo-500",
      shadow: "shadow-2xl shadow-indigo-500/20",
      header: "bg-indigo-600 text-white",
      headerBorder: "border-indigo-500/50",
      headerGradient: "from-indigo-600/60 via-indigo-600/20 to-transparent",
      categoryText: "text-indigo-500 dark:text-indigo-400",
      buttonGradient: "bg-indigo-600 hover:bg-indigo-500",
    },
  },
  violet: {
    card: "bg-violet-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-violet-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(139,92,246,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-violet-500",
      shadow: "shadow-2xl shadow-violet-500/20",
      header: "bg-violet-600 text-white",
      headerBorder: "border-violet-500/50",
      headerGradient: "from-violet-600/60 via-violet-600/20 to-transparent",
      categoryText: "text-violet-500 dark:text-violet-400",
      buttonGradient: "bg-violet-600 hover:bg-violet-500",
    },
  },
  purple: {
    card: "bg-purple-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-purple-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(168,85,247,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-purple-500",
      shadow: "shadow-2xl shadow-purple-500/20",
      header: "bg-purple-600 text-white",
      headerBorder: "border-purple-500/50",
      headerGradient: "from-purple-600/60 via-purple-600/20 to-transparent",
      categoryText: "text-purple-500 dark:text-purple-400",
      buttonGradient: "bg-purple-600 hover:bg-purple-500",
    },
  },
  fuchsia: {
    card: "bg-fuchsia-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-fuchsia-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(232,121,249,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-fuchsia-500",
      shadow: "shadow-2xl shadow-fuchsia-500/20",
      header: "bg-fuchsia-600 text-white",
      headerBorder: "border-fuchsia-500/50",
      headerGradient: "from-fuchsia-600/60 via-fuchsia-600/20 to-transparent",
      categoryText: "text-fuchsia-500 dark:text-fuchsia-400",
      buttonGradient: "from-fuchsia-600 to-fuchsia-500 shadow-fuchsia-500/20",
    },
  },
  pink: {
    card: "bg-pink-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-pink-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(236,72,153,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-pink-500",
      shadow: "shadow-2xl shadow-pink-500/20",
      header: "bg-pink-600 text-white",
      headerBorder: "border-pink-500/50",
      headerGradient: "from-pink-600/60 via-pink-600/20 to-transparent",
      categoryText: "text-pink-500 dark:text-pink-400",
      buttonGradient: "from-pink-600 to-pink-500",
    },
  },
  amber: {
    card: "bg-amber-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-amber-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(245,158,11,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-amber-500",
      shadow: "shadow-2xl shadow-amber-500/20",
      header: "bg-amber-600 text-white",
      headerBorder: "border-amber-500/50",
      headerGradient: "from-amber-600/60 via-amber-600/20 to-transparent",
      categoryText: "text-amber-500 dark:text-amber-400",
      buttonGradient: "from-amber-600 to-amber-500",
    },
  },
  emerald: {
    card: "bg-emerald-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-emerald-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(16,185,129,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-emerald-500",
      shadow: "shadow-2xl shadow-emerald-500/20",
      header: "bg-emerald-600 text-white",
      headerBorder: "border-emerald-500/50",
      headerGradient: "from-emerald-600/60 via-emerald-600/20 to-transparent",
      categoryText: "text-emerald-500 dark:text-emerald-400",
      buttonGradient: "from-emerald-600 to-emerald-500",
    },
  },
  rose: {
    card: "bg-rose-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-rose-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(244,63,94,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-rose-500",
      shadow: "shadow-2xl shadow-rose-500/20",
      header: "bg-rose-600 text-white",
      headerBorder: "border-rose-500/50",
      headerGradient: "from-rose-600/60 via-rose-600/20 to-transparent",
      categoryText: "text-rose-500 dark:text-rose-400",
      buttonGradient: "from-rose-600 to-rose-500",
    },
  },
  red: {
    card: "bg-red-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-red-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(239,68,68,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-red-500",
      shadow: "shadow-2xl shadow-red-500/20",
      header: "bg-red-600 text-white",
      headerBorder: "border-red-500/50",
      headerGradient: "from-red-600/60 via-red-600/20 to-transparent",
      categoryText: "text-red-500 dark:text-red-400",
      buttonGradient: "from-red-600 to-red-500 shadow-red-500/20",
    },
  },
  orange: {
    card: "bg-orange-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-orange-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(249,115,22,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-orange-500",
      shadow: "shadow-2xl shadow-orange-500/20",
      header: "bg-orange-600 text-white",
      headerBorder: "border-orange-500/50",
      headerGradient: "from-orange-600/60 via-orange-600/20 to-transparent",
      categoryText: "text-orange-500 dark:text-orange-400",
      buttonGradient: "from-orange-600 to-orange-500 shadow-orange-500/20",
    },
  },
  lime: {
    card: "bg-lime-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-lime-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(132,204,22,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-lime-500",
      shadow: "shadow-2xl shadow-lime-500/20",
      header: "bg-lime-600 text-white",
      headerBorder: "border-lime-500/50",
      headerGradient: "from-lime-600/60 via-lime-600/20 to-transparent",
      categoryText: "text-lime-500 dark:text-lime-400",
      buttonGradient: "from-lime-600 to-lime-500 shadow-lime-500/20",
    },
  },
  yellow: {
    card: "bg-yellow-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-yellow-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(234,179,8,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-yellow-500",
      shadow: "shadow-2xl shadow-yellow-500/20",
      header: "bg-yellow-600 text-white",
      headerBorder: "border-yellow-500/50",
      headerGradient: "from-yellow-600/60 via-yellow-600/20 to-transparent",
      categoryText: "text-yellow-500 dark:text-yellow-400",
      buttonGradient: "from-yellow-600 to-yellow-500 shadow-yellow-500/20",
    },
  },
  sky: {
    card: "bg-sky-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-sky-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(14,165,233,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-sky-500",
      shadow: "shadow-2xl shadow-sky-500/20",
      header: "bg-sky-600 text-white",
      headerBorder: "border-sky-500/50",
      headerGradient: "from-sky-600/60 via-sky-600/20 to-transparent",
      categoryText: "text-sky-500 dark:text-sky-400",
      buttonGradient: "from-sky-600 to-sky-500 shadow-sky-500/20",
    },
  },
  slate: {
    card: "bg-slate-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-slate-600 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(100,116,139,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-slate-500",
      shadow: "shadow-2xl shadow-slate-500/20",
      header: "bg-slate-600 text-white",
      headerBorder: "border-slate-500/50",
      headerGradient: "from-slate-600/60 via-slate-600/20 to-transparent",
      categoryText: "text-slate-500 dark:text-slate-400",
      buttonGradient: "from-slate-600 to-slate-500 shadow-slate-500/20",
    },
  },
  green: {
    card: "bg-green-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-green-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(34,197,94,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-green-500",
      shadow: "shadow-2xl shadow-green-500/20",
      header: "bg-green-600 text-white",
      headerBorder: "border-green-500/50",
      headerGradient: "from-green-600/60 via-green-600/20 to-transparent",
      categoryText: "text-green-500 dark:text-green-400",
      buttonGradient: "from-green-600 to-green-500 shadow-green-500/20",
    },
  },
  teal: {
    card: "bg-teal-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-teal-500 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(20,184,166,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-teal-500",
      shadow: "shadow-2xl shadow-teal-500/20",
      header: "bg-teal-600 text-white",
      headerBorder: "border-teal-500/50",
      headerGradient: "from-teal-600/60 via-teal-600/20 to-transparent",
      categoryText: "text-teal-500 dark:text-teal-400",
      buttonGradient: "from-teal-600 to-teal-500 shadow-teal-500/20",
    },
  },
  gray: {
    card: "bg-gray-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-gray-600 border border-white/20 shadow-md ring-2 ring-white/10",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(107,114,128,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-gray-500",
      shadow: "shadow-2xl shadow-gray-500/20",
      header: "bg-gray-600 text-white",
      headerBorder: "border-gray-500/50",
      headerGradient: "from-gray-600/60 via-gray-600/20 to-transparent",
      categoryText: "text-gray-500 dark:text-gray-400",
      buttonGradient: "from-gray-600 to-gray-500 shadow-gray-500/20",
    },
  },
  // Fallback
  default: {
    card: "bg-slate-500 text-white hover:brightness-110 border-none shadow-sm",
    icon: "text-white",
    text: "text-white font-medium",
    node: {
      base: "bg-slate-600 border border-white/20 shadow-md",
      selected:
        "!border-[3px] !border-white shadow-[0_0_25px_rgba(100,116,139,0.8)] scale-105",
      glow: "",
    },
    panel: {
      border: "border-slate-500",
      shadow: "shadow-2xl shadow-slate-500/20",
      header: "bg-slate-600 text-white",
      headerBorder: "border-slate-500/50",
      headerGradient: "from-slate-600/60 via-slate-600/20 to-transparent",
      categoryText: "text-slate-500 dark:text-slate-400",
      buttonGradient: "from-slate-600 to-slate-500 shadow-slate-500/20",
    },
  },
};

// Static map for scanning shimmer — Tailwind cannot detect dynamic `via-${colorKey}-200`
const SHIMMER_COLORS = {
  cyan: "via-cyan-200",
  blue: "via-blue-200",
  indigo: "via-indigo-200",
  violet: "via-violet-200",
  purple: "via-purple-200",
  fuchsia: "via-fuchsia-200",
  pink: "via-pink-200",
  amber: "via-amber-200",
  emerald: "via-emerald-200",
  green: "via-green-200",
  teal: "via-teal-200",
  rose: "via-rose-200",
  red: "via-red-200",
  orange: "via-orange-200",
  lime: "via-lime-200",
  yellow: "via-yellow-200",
  sky: "via-sky-200",
  slate: "via-slate-200",
  gray: "via-gray-200",
};
export const getShimmerColor = (colorKey) =>
  SHIMMER_COLORS[colorKey] || "via-slate-200";

// Centralized hex color map — single source of truth for components that need hex values
// (MiniMap, flowStyles, etc.). All values MUST match CATEGORY_STYLES keys.
export const CATEGORY_HEX = {
  cyan: "#06b6d4",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  purple: "#a855f7",
  fuchsia: "#d946ef",
  pink: "#ec4899",
  amber: "#f59e0b",
  emerald: "#10b981",
  green: "#22c55e",
  teal: "#14b8a6",
  rose: "#f43f5e",
  red: "#ef4444",
  orange: "#f97316",
  lime: "#84cc16",
  yellow: "#eab308",
  sky: "#0ea5e9",
  slate: "#64748b",
  gray: "#6b7280",
};

// Centralized Tailwind text-*{-400} class map
export const CATEGORY_TEXT_CLASS = Object.fromEntries(
  Object.keys(CATEGORY_HEX).map((k) => [k, `text-${k}-400`]),
);

// Centralized Tailwind hover:text-*{-400} class map
export const CATEGORY_HOVER_CLASS = Object.fromEntries(
  Object.keys(CATEGORY_HEX).map((k) => [k, `hover:text-${k}-400`]),
);

// Centralized Tailwind group-hover:text-*{-400} class map
export const CATEGORY_GROUP_HOVER_CLASS = Object.fromEntries(
  Object.keys(CATEGORY_HEX).map((k) => [k, `group-hover:text-${k}-400`]),
);

export const getColorHex = (colorKey) =>
  CATEGORY_HEX[colorKey] || CATEGORY_HEX.slate;
export const getColorTextClass = (colorKey) =>
  CATEGORY_TEXT_CLASS[colorKey] || CATEGORY_TEXT_CLASS.slate;
export const getColorHoverClass = (colorKey) =>
  CATEGORY_HOVER_CLASS[colorKey] || CATEGORY_HOVER_CLASS.slate;
export const getColorGroupHoverClass = (colorKey) =>
  CATEGORY_GROUP_HOVER_CLASS[colorKey] || CATEGORY_GROUP_HOVER_CLASS.slate;

export const getTheme = (colorKey) =>
  CATEGORY_STYLES[colorKey] || CATEGORY_STYLES.slate;
export const getNodeConfig = (nodeType) =>
  NODE_TYPE_MAP[nodeType] || {
    category: "default",
    color: "slate",
    icon: Box,
    label: nodeType,
  };

// Dynamic update: merges API definitions into NODE_TYPE_MAP in-place
// and adds any new node types to existing NODE_CATEGORIES.
// NODE_CATEGORIES itself is NOT replaced — its labels, icons, colors
// and i18n keys are curated by the frontend and must be preserved.
const BACKEND_TO_FRONTEND_CATEGORY = {
  browser_management: "browser_management",
  user_interaction: "user_simulation",
  navigation: "browser_management",
  capture: "diagnostics",
  network: "network_control",
  ai_llm: "llm_ai",
  flow_logic: "flow_control",
  security: "security_audit",
  assertion: "dom_manipulation",
  session: "test_execution",
  data: "file_data",
  testing: "execution_interface",
  wait_timing: "dom_manipulation",
};
export const updateNodeDefinitions = (_categoriesData, definitionsData) => {
  // Build a reverse lookup: nodeType → frontend category key from NODE_CATEGORIES
  // This preserves the frontend's curated category assignments (e.g., find_element
  // stays in dom_manipulation/cyan instead of being remapped to user_simulation/pink
  // by the backend's user_interaction category).
  const frontendNodeLookup = {};
  for (const [catKey, catData] of Object.entries(NODE_CATEGORIES)) {
    for (const nodeType of catData.nodes) {
      frontendNodeLookup[nodeType] = catKey;
    }
  }

  // 1. Update NODE_TYPE_MAP from API definitions (the main value)
  // Keep existing entries; only overwrite if the new definition has a label.
  // This prevents erasing hand-curated mappings when re-fetching definitions.
  for (const [nodeType, def] of Object.entries(definitionsData)) {
    // Skip if already present with a label (idempotent guard)
    if (NODE_TYPE_MAP[nodeType] && NODE_TYPE_MAP[nodeType].label) continue;

    // Prefer the frontend's category if the node is already listed in NODE_CATEGORIES.
    // Only fall back to the backend category mapping for new/unknown node types.
    const frontendCat =
      frontendNodeLookup[nodeType] ||
      BACKEND_TO_FRONTEND_CATEGORY[def.category] ||
      def.category;
    const category = NODE_CATEGORIES[frontendCat];
    NODE_TYPE_MAP[nodeType] = {
      category: frontendCat,
      color: category?.color || def.color || "slate",
      icon: resolveIcon(def.icon) || category?.icon || Box,
      i18nKey: `nodes.labels.${nodeType}`,
      label:
        def.label ||
        nodeType
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" "),
    };
  }

  // 2. Ensure every registered node type appears in a NODE_CATEGORIES entry
  //    (handles third-party plugins that add new node types)
  // Idempotent guard: track which node types have already been added to categories
  // in this call, so we don't push duplicates if the function is re-invoked.
  const newlyAddedToCategories = new Set();
  const allKnownNodes = new Set();
  for (const cat of Object.values(NODE_CATEGORIES)) {
    for (const n of cat.nodes) allKnownNodes.add(n);
  }
  for (const [nodeType, def] of Object.entries(definitionsData)) {
    if (allKnownNodes.has(nodeType) && !newlyAddedToCategories.has(nodeType)) continue;

    const frontendCat =
      frontendNodeLookup[nodeType] ||
      BACKEND_TO_FRONTEND_CATEGORY[def.category] || def.category;
    if (!NODE_CATEGORIES[frontendCat]) {
      NODE_CATEGORIES[frontendCat] = {
        icon: Box,
        color: def.color || "slate",
        label: frontendCat,
        nodes: [],
      };
    }
    // Only push if not already in this category's nodes array
    if (!NODE_CATEGORIES[frontendCat].nodes.includes(nodeType)) {
      NODE_CATEGORIES[frontendCat].nodes.push(nodeType);
      newlyAddedToCategories.add(nodeType);
    }
    allKnownNodes.add(nodeType);
  }

  console.log(
    `[nodeConstants] Updated: ${Object.keys(NODE_CATEGORIES).length} categories, ${Object.keys(NODE_TYPE_MAP).length} node types`,
  );
};
