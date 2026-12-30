window.__ModuleLoader__.load({
  id: "dsh-notify",
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;

    const STORAGE_KEY = "dsh-notify:settings";
    const DEFAULTS = Object.freeze({
      enabled: true,
      sound: true,
      desktop: true,
      backgroundOnly: false,
      desktopWhenFocused: false,
    });

    const CSS = '.dshn-stack{position:fixed;top:16px;right:16px;z-index:100000;display:flex;flex-direction:column;gap:8px;width:min(380px,calc(100vw - 32px));pointer-events:none}.dshn-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:10px;padding:12px 12px 12px 13px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-overlay,#242424);color:var(--dsw-alias-label-primary,#f5f5f5);box-shadow:0 10px 28px rgba(0,0,0,.32);font:12px/1.45 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;animation:dshn-in .16s ease-out;outline:none}.dshn-toast:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-label-primary,#f5f5f5),0 10px 28px rgba(0,0,0,.32)}.dshn-toast[data-kind="action"]{border-left:3px solid #e3a008}.dshn-toast[data-kind="done"]{border-left:3px solid #2f9e44}.dshn-icon{flex:none;display:grid;place-items:center;width:22px;height:22px;margin-top:1px;border-radius:999px;font-size:13px;font-weight:700;line-height:1}.dshn-toast[data-kind="action"] .dshn-icon{background:rgba(227,160,8,.18);color:#f0b429}.dshn-toast[data-kind="done"] .dshn-icon{background:rgba(47,158,68,.18);color:#51cf66}.dshn-content{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}.dshn-title{font-weight:650;letter-spacing:.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dshn-body{opacity:.82;overflow-wrap:anywhere}.dshn-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}.dshn-action,.dshn-close{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));background:transparent;color:inherit;border-radius:7px;font:inherit;cursor:pointer}.dshn-action{padding:4px 8px;font-size:11px}.dshn-action:hover{background:rgba(128,128,128,.14)}.dshn-close{flex:none;display:grid;place-items:center;width:22px;height:22px;padding:0;font-size:15px;line-height:1;opacity:.65}.dshn-close:hover{opacity:1;background:rgba(128,128,128,.14)}@keyframes dshn-in{from{opacity:0;transform:translateY(-4px) scale(.99)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.dshn-toast{animation:none}}';

    const SEQUENCES = Object.freeze({
      done: Object.freeze([
        Object.freeze({ at: 0, frequency: 660, duration: 0.12, gain: 0.16 }),
        Object.freeze({ at: 0.14, frequency: 880, duration: 0.18, gain: 0.16 }),
      ]),
      action: Object.freeze([
        Object.freeze({ at: 0, frequency: 740, duration: 0.1, gain: 0.2 }),
        Object.freeze({ at: 0.13, frequency: 988, duration: 0.1, gain: 0.2 }),
        Object.freeze({ at: 0.26, frequency: 740, duration: 0.16, gain: 0.2 }),
      ]),
    });

    function normalizeSettings(raw) {
      const settings = { ...DEFAULTS };
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return settings;
      for (const key of Object.keys(DEFAULTS)) {
        if (typeof raw[key] === "boolean") settings[key] = raw[key];
      }
      return settings;
    }

    function oneLine(value, limit) {
      if (typeof value !== "string") return "";
      const text = value.replace(/\s+/g, " ").trim();
      if (text.length <= limit) return text;
      return text.slice(0, Math.max(0, limit - 1)).trimEnd() + "…";
    }

    function actionLabel(pending) {
      if (pending?.kind === "approval") return "Approval required";
      if (pending?.kind === "plan-review") return "Plan review needed";
      if (pending?.kind === "question") return "Your input is needed";
      return "Action needed";
    }

    function formatActionBody(pending) {
      if (pending === null || typeof pending !== "object") return "The agent is waiting for you.";
      if (pending.kind === "approval") {
        const tool = oneLine(pending.toolName, 60);
        const reason = oneLine(pending.reason, 120);
        const detail = reason || (tool ? 'Tool "' + tool + '" is waiting for your decision.' : "A tool is waiting for your decision.");
        return actionLabel(pending) + " — " + detail;
      }
      if (pending.kind === "question" || pending.kind === "plan-review") {
        const first = Array.isArray(pending.questions) ? pending.questions[0] : undefined;
        const text = oneLine(first?.question || first?.header, 150);
        if (pending.kind === "plan-review") return "Plan review needed — " + (text || "Review the proposed plan to continue.");
        return "Your input is needed — " + (text || "The agent is waiting for your answer.");
      }
      return "Action needed — the agent is waiting for your input.";
    }

    function formatEvent(kind, sessionId, summary, pending) {
      const name = oneLine(summary?.displayTitle || summary?.title, 70) || String(sessionId);
      return {
        kind,
        sessionId,
        title: "DSH · " + name,
        body: kind === "done" ? "Response complete." : formatActionBody(pending),
        pendingKind: pending?.kind,
      };
    }

    function statusSignature(status) {
      const pending = status?.pendingInteraction;
      const key = pending === null || pending === undefined ? null : String(pending.key ?? "pending");
      return {
        running: status?.running === true ? true : status?.running === false ? false : undefined,
        pendingKey: key === null ? null : String(pending.kind ?? "") + ":" + key,
      };
    }

    function diffStatus(previous, status) {
      const events = [];
      const next = statusSignature(status);
      if (next.pendingKey !== null && next.pendingKey !== previous.pendingKey) events.push("action");
      if (next.pendingKey === null && next.running === false && (previous.running === true || previous.pendingKey !== null)) {
        events.push("done");
      }
      return events;
    }

    function isSubagentSummary(summary) {
      return summary !== null && summary !== undefined && (summary.origin === "subagent" || summary.parentId !== null && summary.parentId !== undefined);
    }

    function apply(ctx) {
      let settings = normalizeSettings(readStoredSettings());
      let states = new Map();
      let audioContext = null;
      let stack = null;
      let style = null;
      let disposed = false;
      let desktopPromptShown = false;
      const toastTimers = new Set();
      const notifications = new Set();
      const recent = new Map();

      function readStoredSettings() {
        try {
          const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      }

      function persistSettings() {
        try {
          globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch {
          // Private browsing or a storage policy may refuse persistence.
        }
      }

      function logError(message, error) {
        try {
          console.warn("[dsh-notify] " + message, error);
        } catch {
          // Console access itself can be unavailable in exotic embeddings.
        }
      }

      function ensureStyle() {
        if (style !== null && style.isConnected) return style;
        style = document.querySelector('style[data-dsh-notify]');
        if (style !== null) return style;
        style = document.createElement("style");
        style.dataset.dshNotify = "";
        style.textContent = CSS;
        (document.head || document.documentElement).append(style);
        return style;
      }

      function ensureStack() {
        if (stack !== null && stack.isConnected) return stack;
        ensureStyle();
        stack = document.createElement("div");
        stack.className = "dshn-stack";
        stack.setAttribute("aria-live", "polite");
        stack.setAttribute("aria-relevant", "additions text");
        (document.body || document.documentElement).append(stack);
        return stack;
      }

      function clearToasts() {
        for (const timer of toastTimers) clearTimeout(timer);
        toastTimers.clear();
        if (stack !== null) stack.replaceChildren();
      }

      function focusSession(sessionId) {
        try {
          window.focus();
        } catch {
          // Some browsers refuse focus without a user gesture.
        }
        try {
          ctx.uiWorkspace.openSession(sessionId);
        } catch (error) {
          logError("could not open the notified session", error);
        }
      }

      function requestDesktopPermission() {
        if (typeof Notification === "undefined") return Promise.resolve("unsupported");
        try {
          return new Promise((resolve) => {
            let settled = false;
            const settle = (permission) => {
              if (settled) return;
              settled = true;
              resolve(permission);
            };
            const result = Notification.requestPermission(settle);
            if (result !== null && typeof result?.then === "function") {
              result.then(settle, () => settle(Notification.permission));
            }
          });
        } catch {
          return Promise.resolve("denied");
        }
      }

      function faviconUrl() {
        try {
          const link = document.querySelector('link[rel~="icon"]') || document.querySelector('link[rel="shortcut icon"]');
          return link?.href || undefined;
        } catch {
          return undefined;
        }
      }

      function showDesktop(event) {
        try {
          if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
          const options = {
            body: event.body,
            tag: "dsh-notify:" + event.kind + ":" + String(event.sessionId),
            silent: true,
            requireInteraction: event.kind === "action",
          };
          const icon = faviconUrl();
          if (icon !== undefined) options.icon = icon;
          const notification = new Notification(event.title, options);
          notifications.add(notification);
          let closed = false;
          const close = () => {
            if (closed) return;
            closed = true;
            notifications.delete(notification);
            try {
              notification.close();
            } catch {
              // Already closed by the platform.
            }
          };
          notification.onclose = close;
          notification.onerror = close;
          notification.onclick = () => {
            close();
            focusSession(event.sessionId);
          };
          if (event.kind !== "action") setTimeout(close, 12000);
        } catch (error) {
          logError("desktop notification failed", error);
        }
      }

      function showToast(event) {
        try {
          const root = ensureStack();
          const card = document.createElement("article");
          card.className = "dshn-toast";
          card.dataset.kind = event.kind;
          card.setAttribute("role", event.kind === "action" ? "alert" : "status");
          card.tabIndex = 0;
          card.title = "Open this conversation";

          const icon = document.createElement("span");
          icon.className = "dshn-icon";
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = event.kind === "action" ? "!" : "✓";

          const content = document.createElement("div");
          content.className = "dshn-content";
          const title = document.createElement("div");
          title.className = "dshn-title";
          title.textContent = event.title;
          const body = document.createElement("div");
          body.className = "dshn-body";
          body.textContent = event.body;
          content.append(title, body);

          const close = document.createElement("button");
          close.type = "button";
          close.className = "dshn-close";
          close.setAttribute("aria-label", "Dismiss notification");
          close.textContent = "×";

          let timer;
          const dismiss = () => {
            if (timer !== undefined) {
              clearTimeout(timer);
              toastTimers.delete(timer);
              timer = undefined;
            }
            card.remove();
          };

          if (typeof Notification !== "undefined" && Notification.permission === "default" && settings.desktop && !desktopPromptShown) {
            desktopPromptShown = true;
            const actions = document.createElement("div");
            actions.className = "dshn-actions";
            const enable = document.createElement("button");
            enable.type = "button";
            enable.className = "dshn-action";
            enable.textContent = "Enable desktop alerts";
            enable.addEventListener("click", (clickEvent) => {
              clickEvent.stopPropagation();
              enable.disabled = true;
              enable.textContent = "Requesting…";
              requestDesktopPermission().then((permission) => {
                enable.textContent = permission === "granted" ? "Enabled" : permission === "denied" ? "Blocked" : "Not enabled";
              });
            });
            actions.append(enable);
            content.append(actions);
          }

          close.addEventListener("click", (clickEvent) => {
            clickEvent.stopPropagation();
            dismiss();
          });
          card.addEventListener("click", () => {
            dismiss();
            focusSession(event.sessionId);
          });
          card.addEventListener("keydown", (keyEvent) => {
            if (keyEvent.key !== "Enter" && keyEvent.key !== " ") return;
            if (keyEvent.target !== card) return;
            keyEvent.preventDefault();
            dismiss();
            focusSession(event.sessionId);
          });

          card.append(icon, content, close);
          root.append(card);
          while (root.childElementCount > 3) root.firstElementChild.remove();

          const timeout = event.kind === "action" ? 15000 : 9000;
          timer = setTimeout(dismiss, timeout);
          toastTimers.add(timer);
        } catch (error) {
          logError("toast failed", error);
        }
      }

      function ensureAudioContext() {
        if (audioContext !== null && audioContext.state !== "closed") return audioContext;
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (typeof AudioCtor !== "function") return null;
        try {
          audioContext = new AudioCtor();
          return audioContext;
        } catch {
          audioContext = null;
          return null;
        }
      }

      function scheduleNote(context, note, base) {
        const start = base + note.at;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(note.frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.gain, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + note.duration + 0.02);
        oscillator.onended = () => {
          try {
            oscillator.disconnect();
            gain.disconnect();
          } catch {
            // Disconnection is best-effort after playback.
          }
        };
      }

      function playSound(kind) {
        if (!settings.sound || disposed) return;
        const context = ensureAudioContext();
        if (context === null || context.state === "closed") return;
        const sequence = SEQUENCES[kind] || SEQUENCES.done;
        const schedule = () => {
          if (disposed || context.state !== "running") return;
          const base = context.currentTime + 0.03;
          for (const note of sequence) scheduleNote(context, note, base);
        };
        if (context.state === "suspended") {
          context.resume().then(schedule).catch(() => {});
        } else if (context.state === "running") {
          schedule();
        }
      }

      function primeAudio() {
        const context = ensureAudioContext();
        if (context === null) return;
        if (context.state === "running") {
          removeUnlockListeners();
          return;
        }
        context.resume().then(() => {
          if (context.state === "running") removeUnlockListeners();
        }).catch(() => {});
      }

      function removeUnlockListeners() {
        document.removeEventListener("pointerdown", primeAudio, true);
        document.removeEventListener("keydown", primeAudio, true);
      }

      function isPageActive() {
        try {
          return document.visibilityState === "visible" && document.hasFocus();
        } catch {
          return document.visibilityState === "visible";
        }
      }

      function emit(kind, sessionId, pending) {
        if (disposed || !settings.enabled) return;
        if (settings.backgroundOnly && isPageActive()) return;
        const now = Date.now();
        const dedupeKey = kind + ":" + String(sessionId) + ":" + (pending?.key ?? "");
        const last = recent.get(dedupeKey);
        if (last !== undefined && now - last < 1000) return;
        recent.set(dedupeKey, now);
        for (const [key, at] of recent) {
          if (now - at > 15000) recent.delete(key);
        }
        const summary = ctx.sessions.list.getSnapshot().byId[sessionId];
        const event = formatEvent(kind, sessionId, summary, pending);
        showToast(event);
        playSound(kind);
        if (settings.desktop && (!isPageActive() || settings.desktopWhenFocused)) showDesktop(event);
      }

      function recordStatus(snapshot) {
        if (!(snapshot instanceof Map)) return;
        const list = ctx.sessions.list.getSnapshot();
        const present = new Set();
        for (const [sessionId, status] of snapshot) {
          present.add(sessionId);
          const summary = list.byId[sessionId];
          const previous = states.get(sessionId);
          const next = statusSignature(status);
          if (previous !== undefined && !isSubagentSummary(summary)) {
            for (const kind of diffStatus(previous, status)) emit(kind, sessionId, status.pendingInteraction);
          }
          states.set(sessionId, next);
        }
        for (const sessionId of states.keys()) {
          if (!present.has(sessionId)) states.delete(sessionId);
        }
      }

      function configure(patch) {
        if (patch !== null && typeof patch === "object" && !Array.isArray(patch)) {
          settings = normalizeSettings({ ...settings, ...patch });
        }
        persistSettings();
        if (!settings.enabled) clearToasts();
        return { ...settings };
      }

      function test(kind, sessionId) {
        const effectiveKind = kind === "action" ? "action" : "done";
        const list = ctx.sessions.list.getSnapshot();
        const target = sessionId || list.ids[0] || "dsh-notify-test";
        const summary = list.byId[target];
        const pending = effectiveKind === "action"
          ? { kind: "question", sessionId: target, key: "test:" + String(Date.now()), questions: [{ question: "This is a test notification from dsh-notify." }] }
          : undefined;
        const event = formatEvent(effectiveKind, target, summary, pending);
        showToast(event);
        playSound(effectiveKind);
        if (settings.desktop && (!isPageActive() || settings.desktopWhenFocused)) showDesktop(event);
        return event;
      }

      const api = {
        get settings() {
          return { ...settings };
        },
        configure,
        test,
        requestDesktopPermission,
      };

      ctx.effect(() => {
        const unsubscribe = ctx.uiSession.sessionStatus.subscribe(() => {
          try {
            recordStatus(ctx.uiSession.sessionStatus.getSnapshot());
          } catch (error) {
            logError("status handling failed", error);
          }
        });
        document.addEventListener("pointerdown", primeAudio, true);
        document.addEventListener("keydown", primeAudio, true);
        document.documentElement.dataset.dshNotify = "ready";
        window.__dshNotify = api;
        try {
          recordStatus(ctx.uiSession.sessionStatus.getSnapshot());
        } catch (error) {
          logError("initial status read failed", error);
        }
        return () => {
          disposed = true;
          try {
            unsubscribe();
          } catch {
            // The source may already be gone.
          }
          removeUnlockListeners();
          clearToasts();
          for (const notification of [...notifications]) {
            try {
              notification.close();
            } catch {
              // Already closed by the platform.
            }
          }
          notifications.clear();
          if (stack !== null) {
            stack.remove();
            stack = null;
          }
          if (style !== null) {
            style.remove();
            style = null;
          }
          if (audioContext !== null && audioContext.state !== "closed") {
            try {
              audioContext.close();
            } catch {
              // Closing an audio context is best-effort.
            }
          }
          audioContext = null;
          states = new Map();
          recent.clear();
          delete document.documentElement.dataset.dshNotify;
          if (window.__dshNotify === api) delete window.__dshNotify;
        };
      }, "dsh-notify: completion and action alerts");
    }

    const inject = ["uiSession", "uiSession:sessionStatus", "sessions", "uiWorkspace"];
    module.exports = {
      apply,
      inject,
      __test: {
        normalizeSettings,
        actionLabel,
        formatActionBody,
        formatEvent,
        statusSignature,
        diffStatus,
        isSubagentSummary,
        oneLine,
      },
    };
    return module.exports;
  },
});
