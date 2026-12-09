import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Provide dummy values if missing to prevent createClient from throwing a hard crash during startup
export const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : createClient(
        "https://placeholder-project.supabase.co",
        "placeholder-key",
      );

if (!supabaseUrl || !supabaseAnonKey) {
  console.log("[AUTH] Supabase not configured; running in guest mode.");
}

// supabase-js hydrates the persisted session asynchronously on first load:
// a getSession() issued in the first instants can resolve null even when a
// valid session exists in storage. Callers that need a token immediately
// (API calls fired by mount effects racing AuthProvider) must await this
// readiness signal instead of trusting that first null.
let sessionReadyPromise = null;
export const waitForSessionReady = () => {
  if (!sessionReadyPromise) {
    sessionReadyPromise = new Promise((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        subscription.unsubscribe();
        resolve();
      };
      const { data: subscription } = supabase.auth.onAuthStateChange(
        (event) => {
          if (event === "INITIAL_SESSION") settle();
        },
      );
      // If a session is already readable, no need to wait for the event.
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data.session) settle();
        })
        .catch(() => {});
      setTimeout(settle, 3000);
    });
  }
  return sessionReadyPromise;
};
