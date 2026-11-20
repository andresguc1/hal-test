import { useState, useCallback, useRef } from "react";
import { useToast } from "./useToast";
import { useTranslation } from "react-i18next";
import { api } from "../utils/api";
import { NODE_STATES } from "../components/hooks/flowStyles";
import { usePickerReplay } from "./usePickerReplay";
import {
  pickBestSelector,
  isPlaywrightLocator,
} from "../utils/selectorPriority";

export const useElementPicker = ({
  selectedAction,
  updateNodeState,
  _updateNodeConfiguration,
  activeBrowserId,
  setActiveBrowserId,
  nodes,
  edges,
  setNodes,
}) => {
  const toast = useToast();
  const { t } = useTranslation();
  const [pickingField, setPickingField] = useState("selector");
  const lastPickIdRef = useRef(null);
  const activePickSession = useRef(null);

  const { executeToNode, isReplaying, replayProgress } = usePickerReplay({
    nodes,
    edges,
    activeBrowserId,
    setActiveBrowserId,
    updateNodeState,
  });

  const setNestedValue = useCallback((obj, path, value) => {
    const keys = path.split(".");
    const lastKey = keys.pop();
    const newObj = JSON.parse(JSON.stringify(obj || {}));
    let current = newObj;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (!current[key]) current[key] = isNaN(Number(keys[i + 1])) ? {} : [];
      current = current[key];
    }
    current[lastKey] = value;
    return newObj;
  }, []);

  const handleCancelPicking = useCallback(async () => {
    const targetNodeId =
      activePickSession.current?.nodeId || selectedAction?.nodeId;
    if (targetNodeId) {
      updateNodeState(targetNodeId, NODE_STATES.DEFAULT, {
        pickingField: null,
      });
    }

    setPickingField("selector");
    lastPickIdRef.current = null;
    activePickSession.current = null;

    try {
      await api.post("/inspector/stop", { browserId: activeBrowserId || null });
    } catch (e) {
      console.warn("[useElementPicker] Failed to stop backend inspector:", e);
    }
  }, [selectedAction, updateNodeState, activeBrowserId]);

  const handleStartPicking = useCallback(
    async (fieldKey = "selector") => {
      if (selectedAction?.data?.state === NODE_STATES.PICKING) {
        console.log(
          "[useElementPicker] Already picking, stopping current session...",
        );
        await handleCancelPicking();
        return;
      }

      if (!selectedAction) return;

      console.log("[useElementPicker] Starting picker for field:", fieldKey);
      setPickingField(fieldKey);

      activePickSession.current = {
        nodeId: selectedAction.nodeId,
        field: fieldKey,
        pickId: null,
      };

      updateNodeState(selectedAction.nodeId, NODE_STATES.PICKING, {
        pickingField: fieldKey,
      });

      const isRemote = window.location.hostname !== "localhost";

      let inspectorBrowserId = activeBrowserId;
      if (!inspectorBrowserId) {
        try {
          const sessionRes = await api.get("/inspector/sessions");
          if (sessionRes.success && sessionRes.sessions?.length > 0) {
            inspectorBrowserId = sessionRes.sessions[0];
            console.log(
              "[useElementPicker] Auto-detected active backend browser session:",
              inspectorBrowserId,
            );
            if (setActiveBrowserId) {
              setActiveBrowserId(inspectorBrowserId);
            }
          }
        } catch (sessionErr) {
          console.warn(
            "[useElementPicker] Failed to fetch active sessions from backend:",
            sessionErr,
          );
        }
      }

      let needsLaunch = isRemote || !inspectorBrowserId;

      const getStartingUrl = () => {
        const openUrlNode = nodes.find(
          (n) => n.type === "open_url" || n.data?.type === "open_url",
        );
        return (
          openUrlNode?.data?.configuration?.url || "https://www.google.com"
        );
      };

      try {
        if (!needsLaunch) {
          console.log(
            "[useElementPicker] Starting local inspector on browserId:",
            inspectorBrowserId,
          );
          try {
            const data = await api.post("/inspector/start", {
              browserId: inspectorBrowserId,
              url: getStartingUrl(),
            });
            if (!data.success) {
              if (
                data.code === "BROWSER_DISCONNECTED" ||
                data.message?.includes("dead") ||
                data.message?.includes("not found") ||
                data.message?.includes("No active browser")
              ) {
                inspectorBrowserId = null;
                needsLaunch = true;
              } else {
                throw new Error(data.message);
              }
            }
          } catch (err) {
            const errCode = err?.response?.data?.code;
            const errMsg = err?.response?.data?.message || err.message || "";
            const errStatus = err?.response?.status;

            if (
              errCode === "BROWSER_DISCONNECTED" ||
              errStatus === 404 ||
              errMsg.includes("dead") ||
              errMsg.includes("not found") ||
              errMsg.includes("No active browser") ||
              errMsg.includes("404")
            ) {
              inspectorBrowserId = null;
              needsLaunch = true;
            } else {
              throw err;
            }
          }
        }

        if (!inspectorBrowserId) {
          console.log(
            "[useElementPicker] Replaying previous steps to reach target node...",
          );

          const toastId = toast.loading(
            t(
              "common.picker_replay",
              "Preparing page... replaying previous steps",
            ),
          );

          let replayResult;
          try {
            replayResult = await executeToNode(selectedAction.nodeId);
          } finally {
            toast.dismiss(toastId);
          }

          if (replayResult.error) {
            const err = replayResult.error;
            toast.error(
              t(
                "common.picker_replay_failed",
                "Could not reach target node: failed at step {{step}} — {{label}}",
              )
                .replace("{{step}}", err.failedAtStep)
                .replace("{{label}}", err.nodeLabel) ||
                `Failed at: ${err.nodeLabel} — ${err.message}`,
            );

            if (replayResult.browserId) {
              inspectorBrowserId = replayResult.browserId;
            } else {
              updateNodeState(selectedAction.nodeId, NODE_STATES.DEFAULT);
              activePickSession.current = null;
              return;
            }
          } else if (replayResult.browserId) {
            inspectorBrowserId = replayResult.browserId;
          } else if (!replayResult.skipped) {
            console.warn(
              "[useElementPicker] Replay completed but no browserId returned",
            );
          }
        }

        if (inspectorBrowserId) {
          const data = await api.post("/inspector/start", {
            browserId: inspectorBrowserId,
            url: getStartingUrl(),
          });
          if (!data.success) throw new Error(data.message);

          toast.info(
            t("common.inspector_started", "Pick an element on the page..."),
          );
        } else {
          const res = await api.post("/inspector/launch-remote", {
            url: getStartingUrl(),
          });
          if (!res.success) throw new Error(res.message);

          toast.info(
            t("common.inspector_started", "Pick an element on the page..."),
          );
        }
      } catch (error) {
        console.error("[useElementPicker] Picker Start Error:", error);
        toast.error(error.message || "Failed to start inspector");
        if (selectedAction)
          updateNodeState(selectedAction.nodeId, NODE_STATES.DEFAULT);
        activePickSession.current = null;
      }
    },
    [
      selectedAction,
      updateNodeState,
      toast,
      t,
      activeBrowserId,
      setActiveBrowserId,
      nodes,
      handleCancelPicking,
      executeToNode,
    ],
  );

  const handleElementPicked = useCallback(
    async (data) => {
      console.log("[useElementPicker] Element Picked Event Received:", data);

      const pickId = data.pickId;
      if (!pickId) {
        console.warn(
          "[useElementPicker] Missing pickId on element_picked event",
        );
        return;
      }

      if (!activePickSession.current) {
        console.warn(
          "[useElementPicker] No active pick session for element_picked",
        );
        return;
      }

      activePickSession.current.pickId = pickId;
      const targetNodeId = activePickSession.current.nodeId;
      const targetField = activePickSession.current.field;

      lastPickIdRef.current = pickId;

      try {
        const result = pickBestSelector(data);
        const finalSelector = result.selector;

        if (
          !finalSelector ||
          typeof finalSelector !== "string" ||
          finalSelector.trim() === ""
        ) {
          toast.error(t("common.selector_empty"));
          updateNodeState(targetNodeId, NODE_STATES.DEFAULT, {
            pickingField: null,
          });
          activePickSession.current = null;
          setPickingField("selector");
          return;
        }

        const trimmedSelector = finalSelector.trim();
        const frameChain = Array.isArray(data.frameChain)
          ? data.frameChain
          : [];

        // The backend flags a pick as ambiguous either on the result or on the
        // candidates map (e.g. a non-unique getByText that it replaced with a
        // safe CSS fallback). Treat both as ambiguous so we skip the redundant
        // uniqueness check and still warn the user.
        const wasAmbiguous =
          data.ambiguous === true || data.candidates?.ambiguous === true;

        let matchWarning = null;
        if (
          !wasAmbiguous &&
          activeBrowserId &&
          !trimmedSelector.startsWith("getBy")
        ) {
          try {
            const matchResult = await api.post("/inspector/count-matches", {
              browserId: activeBrowserId,
              selector: trimmedSelector,
            });
            if (matchResult.data?.warning) {
              matchWarning = matchResult.data.warning;
            }
          } catch (matchErr) {
            console.warn(
              "[useElementPicker] Failed to validate selector uniqueness:",
              matchErr,
            );
          }
        }

        setNodes((currNodes) => {
          return currNodes.map((node) => {
            if (node.id !== targetNodeId) return node;

            const currentConfig = node.data?.configuration || {};
            const targetParentPath = targetField.includes(".")
              ? targetField.substring(0, targetField.lastIndexOf("."))
              : "";

            let updatedConfig = setNestedValue(
              currentConfig,
              targetField,
              trimmedSelector,
            );
            updatedConfig = setNestedValue(
              updatedConfig,
              targetParentPath
                ? `${targetParentPath}.frameChain`
                : "frameChain",
              frameChain,
            );

            if (
              targetParentPath &&
              data.candidates &&
              Object.keys(data.candidates).length > 0
            ) {
              const validCandidates = {};
              for (const [key, value] of Object.entries(data.candidates)) {
                if (typeof value === "string" && value.trim()) {
                  validCandidates[key] = value.trim();
                }
              }
              if (Object.keys(validCandidates).length > 0) {
                updatedConfig = setNestedValue(
                  updatedConfig,
                  `${targetParentPath}.candidates`,
                  validCandidates,
                );
              }
            }

            if (targetParentPath && (data.selectorType || data.strategy)) {
              updatedConfig = setNestedValue(
                updatedConfig,
                `${targetParentPath}.selectorType`,
                data.selectorType || data.strategy || "unknown",
              );
            }

            return {
              ...node,
              data: {
                ...node.data,
                state: NODE_STATES.DEFAULT,
                configuration: updatedConfig,
                selectorMeta: {
                  candidates: data.candidates || {},
                  selectorType: data.selectorType || data.strategy || "unknown",
                  semanticContext: data.semanticContext || null,
                  aiOptimized: data.aiOptimized || false,
                  capturedAt: data.timestamp || new Date().toISOString(),
                  originalSelector: trimmedSelector,
                  ambiguous: data.ambiguous || false,
                  cardinality: data.cardinality || false,
                  contextChain: data.contextChain || null,
                  frameChain,
                },
              },
            };
          });
        });

        toast.success(t("common.selector_captured"));

        if (matchWarning) {
          toast.warning(t("common.selector_ambiguous_warning", matchWarning));
        } else if (wasAmbiguous) {
          toast.warning(
            t(
              "common.selector_ambiguous_pick",
              "⚠ Multiple elements match this selector. Consider using context or a unique attribute.",
            ),
          );
        }
      } catch (err) {
        console.error(
          "[useElementPicker] Error processing picked element:",
          err,
        );
        toast.error("Error processing selection");
      } finally {
        await handleCancelPicking();
      }
    },
    [updateNodeState, handleCancelPicking, setNodes, setNestedValue, t, toast],
  );

  const handleElementSanitized = useCallback(
    async (data) => {
      console.log("[useElementPicker] Element Sanitized Event Received:", data);

      const pickId = data.pickId;
      if (
        !pickId ||
        !activePickSession.current ||
        pickId !== activePickSession.current.pickId
      ) {
        console.warn(
          "[useElementPicker] Stale or mismatched sanitized event, ignoring.",
          { expected: activePickSession.current?.pickId, received: pickId },
        );
        return;
      }

      const targetNodeId = activePickSession.current.nodeId;
      const targetField = activePickSession.current.field;

      const sanitizedSelector = data.selector;
      if (!sanitizedSelector) return;

      // The smart picker is Playwright-first and deterministic: an AI
      // "optimized" selector may only ever UPGRADE a raw CSS/XPath pick to a
      // Playwright locator, never downgrade or swap it for another CSS/XPath
      // result. The deterministic in-page picker already chose the best raw
      // selector, so a non-Playwright AI result is simply ignored.
      if (!isPlaywrightLocator(sanitizedSelector)) {
        console.log(
          "[useElementPicker] Ignoring non-Playwright AI selector; keeping deterministic pick.",
          { sanitizedSelector },
        );
        return;
      }

      try {
        setNodes((currNodes) => {
          return currNodes.map((node) => {
            if (node.id !== targetNodeId) return node;

            const currentConfig = node.data?.configuration || {};
            const currentSelector = currentConfig[targetField];
            const meta = node.data?.selectorMeta || {};
            const originalSelector = meta.originalSelector;
            const frameChain =
              Array.isArray(data.frameChain) && data.frameChain.length > 0
                ? data.frameChain
                : Array.isArray(meta.frameChain)
                  ? meta.frameChain
                  : [];

            if (
              originalSelector !== undefined &&
              currentSelector !== originalSelector
            ) {
              console.log(
                "[useElementPicker] Manual edit detected on selector, preserving user modification.",
              );
              toast.info(
                t(
                  "common.selector_ai_skipped",
                  "AI optimization skipped: selector was manually edited",
                ),
              );
              return node;
            }

            const updatedConfig = setNestedValue(
              currentConfig,
              targetField,
              sanitizedSelector,
            );

            const targetParentPath = targetField.includes(".")
              ? targetField.substring(0, targetField.lastIndexOf("."))
              : "";

            let finalConfig = setNestedValue(
              updatedConfig,
              targetParentPath
                ? `${targetParentPath}.frameChain`
                : "frameChain",
              frameChain,
            );
            if (
              targetParentPath &&
              data.candidates &&
              Object.keys(data.candidates).length > 0
            ) {
              const validCandidates = {};
              for (const [key, value] of Object.entries(data.candidates)) {
                if (typeof value === "string" && value.trim()) {
                  validCandidates[key] = value.trim();
                }
              }
              if (Object.keys(validCandidates).length > 0) {
                finalConfig = setNestedValue(
                  finalConfig,
                  `${targetParentPath}.candidates`,
                  validCandidates,
                );
              }
            }

            if (targetParentPath && (data.selectorType || data.strategy)) {
              finalConfig = setNestedValue(
                finalConfig,
                `${targetParentPath}.selectorType`,
                data.selectorType || data.strategy || "unknown",
              );
            }

            const updatedMeta = {
              ...meta,
              aiOptimized: true,
              confidence: data.confidence,
              reasoning: data.reasoning,
              originalSelector: meta.originalSelector || data.originalSelector,
              sanitizedSelector,
              frameChain,
            };

            return {
              ...node,
              data: {
                ...node.data,
                configuration: finalConfig,
                selectorMeta: updatedMeta,
              },
            };
          });
        });

        toast.success(
          t("common.selector_ai_optimized", "Selector optimized by AI") +
            ` (${Math.round((data.confidence || 0) * 100)}% confidence)`,
        );
      } catch (err) {
        console.error(
          "[useElementPicker] Error applying sanitized selector:",
          err,
        );
      }
    },
    [setNodes, setNestedValue, toast, t],
  );

  return {
    pickingField,
    handleStartPicking,
    handleCancelPicking,
    handleElementPicked,
    handleElementSanitized,
    isReplaying,
    replayProgress,
  };
};
