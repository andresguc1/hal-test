import { getDeclaredVariableName } from "@/hooks/useAvailableVariables";

/**
 * Placeholder shown for a variable that is declared by a node but whose value
 * only exists while the flow is running.
 */
export const DECLARED_VALUE_PLACEHOLDER = "(computed at runtime)";

/**
 * Node types that use `configuration.variableName` as an *input* expression
 * rather than an output slot. Without this guard the panel would advertise
 * switch's `{{Foo.value}}` expression as a flow variable.
 */
const VARIABLE_NAME_IS_INPUT = new Set(["switch"]);

/**
 * Derives the Flow-scope variables shown in the Variable panel.
 *
 * Two kinds of entries exist:
 *  - `source: "node"` — a `variable` node declares a value on the canvas.
 *    These are editable/removable because the panel owns that node.
 *  - `source: "declared"` — an action node (extract_text, click with
 *    saveToVariable, …) will write the variable when it executes. The value
 *    does not exist while designing the flow, so the entry is read-only.
 *
 * A `variable` node wins when both kinds declare the same name, because that
 * node is the authoritative source of the value.
 *
 * @param {Array<{id: string, type?: string, data?: object}>} nodes
 * @returns {Array<{key: string, value: *, nodeId: string, source: "node"|"declared", declared: boolean}>}
 */
export function deriveFlowVariableEntries(nodes = []) {
  const entries = [];
  const seen = new Set();
  const list = Array.isArray(nodes) ? nodes : [];

  const add = (entry) => {
    if (!entry.key || seen.has(entry.key)) return;
    seen.add(entry.key);
    entries.push(entry);
  };

  // 1. Explicit variable nodes keep their stored value and stay editable.
  list.forEach((node) => {
    const nodeType = node?.data?.type || node?.type;
    const config = node?.data?.configuration;
    if (nodeType !== "variable" || !config) return;

    const scope = config.scope || "flow";
    if (scope === "flow" && config.name) {
      add({
        key: config.name,
        value: config.value ?? "",
        nodeId: node.id,
        source: "node",
        declared: false,
      });
    }
  });

  // 2. Any other node that declares a variable name will produce the value at
  //    runtime. `getDeclaredVariableName` is the same contract used by the
  //    downstream autocomplete, so the panel cannot drift from it.
  list.forEach((node) => {
    const nodeType = node?.data?.type || node?.type;
    if (nodeType === "variable" || VARIABLE_NAME_IS_INPUT.has(nodeType)) return;

    const declaredName = getDeclaredVariableName(node);
    if (typeof declaredName !== "string" || !declaredName.trim()) return;

    add({
      key: declaredName.trim(),
      value: DECLARED_VALUE_PLACEHOLDER,
      nodeId: node?.id,
      source: "declared",
      declared: true,
    });
  });

  return entries;
}
