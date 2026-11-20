import { describe, it, expect } from "vitest";
import { getDeclaredVariableName } from "./useAvailableVariables";

/**
 * `useAvailableVariables` discovers the variables a node declares so they show
 * up in downstream autocomplete. That contract lives in a pure helper because
 * the hook itself needs a React renderer the project does not ship tests for.
 */
describe("getDeclaredVariableName", () => {
  it("returns variableName for extract_text nodes", () => {
    expect(
      getDeclaredVariableName({
        type: "extract_text",
        data: {
          configuration: { selector: "h1", variableName: "productName" },
        },
      }),
    ).toBe("productName");
  });

  it("prefers variableName over the legacy saveToVariable key", () => {
    expect(
      getDeclaredVariableName({
        type: "click",
        data: {
          configuration: { variableName: "modern", saveToVariable: "legacy" },
        },
      }),
    ).toBe("modern");
  });

  it("falls back to saveToVariable for existing flows", () => {
    expect(
      getDeclaredVariableName({
        type: "click",
        data: { configuration: { saveToVariable: "legacy" } },
      }),
    ).toBe("legacy");
  });

  it("uses name for variable nodes", () => {
    expect(
      getDeclaredVariableName({
        type: "variable",
        data: { configuration: { name: "counter", value: 1 } },
      }),
    ).toBe("counter");
  });

  it("falls back to data.name for legacy variable nodes", () => {
    expect(
      getDeclaredVariableName({
        type: "variable",
        data: { name: "legacyCounter" },
      }),
    ).toBe("legacyCounter");
  });

  it("ignores outputVariable, which is not a declared variable", () => {
    // `extract` writes its dataset under outputVariable, but discovery has
    // never advertised it; extract_text must not regress that contract.
    expect(
      getDeclaredVariableName({
        type: "extract",
        data: { configuration: { outputVariable: "products" } },
      }),
    ).toBeUndefined();
  });

  it("returns undefined when the node declares nothing", () => {
    expect(
      getDeclaredVariableName({ type: "click", data: {} }),
    ).toBeUndefined();
    expect(getDeclaredVariableName(undefined)).toBeUndefined();
  });
});
