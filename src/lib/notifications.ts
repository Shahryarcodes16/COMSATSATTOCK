export interface NotificationSettings {
  enabled: boolean;
  leadMinutes: 5 | 10 | 15;
  sound: boolean;
  source: "pinned" | "custom";
  inAppAlerts: boolean;
}

export interface InAppToastPayload {
  id: string;
  title: string;
  body: string;
  kind?: "reminder" | "info" | "warning";
}

const STORAGE_KEY = "cui_class_notifications_v1";

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  leadMinutes: 10,
  sound: true,
  source: "pinned",
  inAppAlerts: true,
};

export function dispatchInAppToast(payload: Omit<InAppToastPayload, "id">): void {
  if (typeof window === "undefined") return;
  const full: InAppToastPayload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...payload,
  };
  window.dispatchEvent(new CustomEvent("cui:in-app-toast", { detail: full }));
}

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (!isNotificationSupported()) return "unsupported";
  return Notification.permission;
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

/**
 * Register and wait for the notification service worker (/sw.js)
 * Required for Android Chrome & iOS PWA notifications
 */
export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        // Wait for ready
        await navigator.serviceWorker.ready;
        return reg;
      } catch (err) {
        console.warn("ServiceWorker registration error:", err);
        return null;
      }
    })();
  }
  return swRegistrationPromise;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isNotificationSupported()) return "denied";
  try {
    if ("serviceWorker" in navigator) {
      registerNotificationServiceWorker().catch(() => {});
    }
    const result = await Notification.requestPermission();
    if (result === "granted" && "serviceWorker" in navigator) {
      await registerNotificationServiceWorker();
    }
    return result;
  } catch (err) {
    console.error("Failed to request notification permission:", err);
    return "denied";
  }
}

export function getStoredNotificationSettings(): NotificationSettings {
  if (typeof window === "undefined") return DEFAULT_NOTIFICATION_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_SETTINGS;
    return { ...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

export function saveNotificationSettings(settings: NotificationSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("Failed to save notification settings:", err);
  }
}

/**
 * Play a gentle, pleasant 2-tone notification chime using Web Audio API
 */
export function playNotificationChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Tone 1: E5 (659.25 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0, now);
    gain1.gain.linearRampToValueAtTime(0.18, now + 0.04);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Tone 2: A5 (880 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0, now + 0.12);
    gain2.gain.linearRampToValueAtTime(0.22, now + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.6);
  } catch (e) {
    console.warn("Unable to play audio notification chime", e);
  }
}

/**
 * Display a system notification on mobile and desktop
 */
export async function sendSystemNotification(
  title: string,
  options: NotificationOptions & { playChime?: boolean } = {},
): Promise<boolean> {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== "granted") return false;

  const { playChime = true, ...notifOpts } = options;

  if (playChime) {
    playNotificationChime();
  }

  // Trigger hardware vibration on mobile phones
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([200, 100, 200]);
    } catch {
      // Ignored if device policy suppresses vibration
    }
  }

  const notificationOptions: NotificationOptions = {
    icon: "/pwa-192x192.png",
    badge: "/crest.png",
    // @ts-expect-error vibrate & renotify are standard in web notification options
    vibrate: [200, 100, 200],
    renotify: true,
    timestamp: Date.now(),
    ...notifOpts,
  };

  const swNotificationOptions: NotificationOptions = {
    ...notificationOptions,
    // @ts-expect-error actions is supported on ServiceWorker showNotification (Android Chrome)
    actions: [
      { action: "open", title: "View Schedule" },
      { action: "dismiss", title: "Dismiss" },
    ],
  };

  try {
    // 1. Service Worker path (MANDATORY on Android mobile browsers where new Notification() throws)
    if ("serviceWorker" in navigator) {
      let reg: ServiceWorkerRegistration | null = null;
      try {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((r) => setTimeout(() => r(null), 1200)),
        ]);
      } catch {
        reg = null;
      }

      if (!reg) {
        reg = await registerNotificationServiceWorker();
      }

      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, swNotificationOptions);
        return true;
      }
    }

    // 2. Desktop fallback (Window context new Notification)
    new Notification(title, notificationOptions);
    return true;
  } catch (e) {
    console.warn("Initial notification dispatch failed, attempting SW recovery:", e);
    // On Android, new Notification throws TypeError: Illegal constructor. Recover via SW:
    try {
      if ("serviceWorker" in navigator) {
        const reg = await registerNotificationServiceWorker();
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, swNotificationOptions);
          return true;
        }
      }
    } catch (retryErr) {
      console.error("ServiceWorker notification retry failed:", retryErr);
    }
    return false;
  }
}

function getCampusDateKey(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Check whether a specific class slot has already been notified today
 */
export function hasNotifiedToday(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const todayStr = getCampusDateKey();
    const sentKey = `cui_notif_${todayStr}_${key}`;
    return sessionStorage.getItem(sentKey) === "1" || localStorage.getItem(sentKey) === "1";
  } catch {
    return false;
  }
}

/**
 * Mark a class slot as notified today
 */
export function markNotifiedToday(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const todayStr = getCampusDateKey();
    const sentKey = `cui_notif_${todayStr}_${key}`;
    sessionStorage.setItem(sentKey, "1");
    localStorage.setItem(sentKey, "1");
  } catch {
    // Ignore storage errors
  }
}

// Automatically register service worker on boot in browser environments
if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  if (document.readyState === "complete") {
    registerNotificationServiceWorker().catch(() => {});
  } else {
    window.addEventListener("load", () => {
      registerNotificationServiceWorker().catch(() => {});
    });
  }
}
