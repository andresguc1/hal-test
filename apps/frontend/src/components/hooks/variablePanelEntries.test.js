import { describe, it, expect } from "vitest";
import {
  DECLARED_VALUE_PLACEHOLDER,
  deriveFlowVariableEntries,
} from "./variablePanelEntries";

/**
 * The Variable panel derives Flow-scope entries from the canvas. These tests
 * pin the two kinds of entries it must expose:
 *  - `variable` nodes (editable, own the value)
 *  - nodes that declare a variable name (read-only, produced at runtime)
 */
describe("deriveFlowVariableEntries", () => {
  it("keeps variable nodes with their stored value", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "var-1",
        type: "variable",
        data: {
          type: "variable",
          configuration: { name: "counter", value: 3, scope: "flow" },
        },
      },
    ]);

    expect(entries).toEqual([
      {
        key: "counter",
        value: 3,
        nodeId: "var-1",
        source: "node",
        declared: false,
      },
    ]);
  });

  it("exposes extract_text variables as read-only declarations", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "extract-1",
        type: "extract_text",
        data: {
          type: "extract_text",
          configuration: { selector: "h1", variableName: "productName" },
        },
      },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      key: "productName",
      nodeId: "extract-1",
      source: "declared",
      declared: true,
    });
    expect(entries[0].value).toBe(DECLARED_VALUE_PLACEHOLDER);
  });

  it("exposes legacy saveToVariable producers too", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "click-1",
        type: "click",
        data: {
          type: "click",
          configuration: { selector: "#buy", saveToVariable: "checkoutUrl" },
        },
      },
    ]);

    expect(entries.map((entry) => entry.key)).toEqual(["checkoutUrl"]);
    expect(entries[0].declared).toBe(true);
  });

  it("does not invent a variable for extract's outputVariable", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "extract-legacy",
        type: "extract",
        data: {
          type: "extract",
          configuration: { selector: ".card", outputVariable: "products" },
        },
      },
    ]);

    expect(entries).toEqual([]);
  });

  it("ignores nodes where variableName is an input expression (switch)", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "switch-1",
        type: "switch",
        data: {
          type: "switch",
          configuration: { variableName: "{{Username.value}}", cases: [] },
        },
      },
    ]);

    expect(entries).toEqual([]);
  });

  it("skips variable nodes declared in the global scope", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "var-global",
        type: "variable",
        data: {
          type: "variable",
          configuration: { name: "apiKey", value: "x", scope: "global" },
        },
      },
    ]);

    expect(entries).toEqual([]);
  });

  it("prefers a variable node over an action node with the same name", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "extract-1",
        type: "extract_text",
        data: {
          type: "extract_text",
          configuration: { selector: "h1", variableName: "productName" },
        },
      },
      {
        id: "var-1",
        type: "variable",
        data: {
          type: "variable",
          configuration: { name: "productName", value: "Seed" },
        },
      },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      key: "productName",
      source: "node",
      value: "Seed",
    });
  });

  it("deduplicates repeated declarations and ignores blank names", () => {
    const entries = deriveFlowVariableEntries([
      {
        id: "a",
        type: "extract_text",
        data: { configuration: { variableName: "productName" } },
      },
      {
        id: "b",
        type: "extract_text",
        data: { configuration: { variableName: "productName" } },
      },
      {
        id: "c",
        type: "extract_text",
        data: { configuration: { variableName: "   " } },
      },
    ]);

    expect(entries.map((entry) => entry.key)).toEqual(["productName"]);
    expect(entries[0].nodeId).toBe("a");
  });

  it("returns an empty list for missing or invalid input", () => {
    expect(deriveFlowVariableEntries()).toEqual([]);
    expect(deriveFlowVariableEntries(null)).toEqual([]);
    expect(deriveFlowVariableEntries([null, {}])).toEqual([]);
  });
});
