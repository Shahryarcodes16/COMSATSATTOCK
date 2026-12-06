import { useEffect, useState, useCallback } from "react";
import {
  Bell,
  BellRing,
  BellOff,
  Calendar,
  Check,
  Clock,
  Download,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Smartphone,
  AlertTriangle,
} from "lucide-react";
import {
  dispatchInAppToast,
  getNotificationPermission,
  getStoredNotificationSettings,
  isNotificationSupported,
  playNotificationChime,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  saveNotificationSettings,
  sendSystemNotification,
  type InAppToastPayload,
  type NotificationSettings,
  hasNotifiedToday,
  markNotifiedToday,
} from "@/lib/notifications";
import { useDesk } from "@/components/timetable/context";
import { SLOTS, batches, forBatch, forTeacher, rooms, subjects, teachers, getCampusMinutes, timeLabel, type ClassEntry } from "@/lib/schedule";
import { loadCustomSchedule, downloadIcsFile } from "@/lib/my-schedule";
import { getActivePushSubscription, subscribeToWebPush, sendServerTestPush } from "@/lib/push-client";
import { getActiveFacultySession } from "@/lib/faculty-auth";
import { getActiveStudentSession } from "@/lib/student";
import { isClassCancelled, matchesStudentMakeupContext } from "@/lib/campus-pulse";
import { getActiveArrangedMakeupClasses, toClassEntry } from "@/lib/makeup-classes";

/**
 * Resolves the active student batch index from pinnedBatch or student profile defaultBatch.
 */
function resolveStudentBatchId(pinnedBatch: number | null): number | null {
  if (pinnedBatch !== null && pinnedBatch >= 0 && pinnedBatch < batches.length) {
    return pinnedBatch;
  }
  const def = getActiveStudentSession()?.profile?.defaultBatch;
  if (!def) return null;
  if (typeof def === "number") return def >= 0 && def < batches.length ? def : null;
  const exact = batches.indexOf(String(def));
  if (exact >= 0) return exact;
  const parsed = parseInt(String(def), 10);
  return !isNaN(parsed) && parsed >= 0 && parsed < batches.length ? parsed : null;
}

/**
 * In-app toast overlay for live class reminders & test alerts
 */
export function InAppNotificationToastHost() {
  const [toasts, setToasts] = useState<InAppToastPayload[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<InAppToastPayload>).detail;
      if (!detail) return;
      setToasts((prev) => [...prev.slice(-2), detail]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== detail.id));
      }, 8000);
    };
    window.addEventListener("cui:in-app-toast", handler);
    return () => window.removeEventListener("cui:in-app-toast", handler);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fortis-toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`fortis-toast-card ${t.kind || "reminder"}`}>
          <div className="fortis-toast-icon">
            <BellRing size={17} aria-hidden />
          </div>
          <div className="fortis-toast-body">
            <strong>{t.title}</strong>
            <p>{t.body}</p>
          </div>
          <button
            type="button"
            className="fortis-toast-close"
            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            aria-label="Dismiss notification"
          >
            <X size={14} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Background hook that checks the schedule every 30s and triggers class alerts
 */
export function useClassNotificationScheduler() {
  const { pinnedBatch } = useDesk();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isNotificationSupported()) {
      registerNotificationServiceWorker().catch(() => {});
    }

    const resolvedBatchId = resolveStudentBatchId(pinnedBatch);

    // Ensure Web Push subscription is current with active batch on boot
    const initialSettings = getStoredNotificationSettings();
    if (initialSettings.enabled && isNotificationSupported() && Notification.permission === "granted") {
      const faculty = getActiveFacultySession();
      if (faculty?.profile?.teacherId !== null && faculty?.profile?.teacherId !== undefined) {
        subscribeToWebPush({
          userType: "faculty",
          teacherId: faculty.profile.teacherId,
          leadMinutes: faculty.profile.notificationLeadMins || initialSettings.leadMinutes || 10,
        }).catch(() => {});
      } else {
        const customSched = initialSettings.source === "custom" ? loadCustomSchedule() : null;
        subscribeToWebPush({
          userType: "student",
          batchId: resolvedBatchId,
          customSchedule: customSched,
          leadMinutes: initialSettings.leadMinutes,
        }).catch(() => {});
      }
    }

    const checkAlarms = () => {
      const liveNow = new Date();
      const { dayIndex, minutes: currentCampusMinutes } = getCampusMinutes(liveNow);
      if (dayIndex === null || dayIndex < 0 || dayIndex > 4) return; // Weekend or off-campus

      const settings = getStoredNotificationSettings();
      const canSystemNotify = isNotificationSupported() && Notification.permission === "granted" && settings.enabled;
      const canInAppNotify = settings.inAppAlerts !== false && (settings.enabled || canSystemNotify);

      // 1. Check Faculty Notifications if logged in as a faculty member
      const faculty = getActiveFacultySession();
      if (faculty?.profile?.teacherId !== null && faculty?.profile?.teacherId !== undefined) {
        const leadMins = faculty.profile.notificationLeadMins || 10;
        const facultyClasses = forTeacher(faculty.profile.teacherId).filter(
          (e) => e.day === dayIndex,
        );

        for (const cls of facultyClasses) {
          if (isClassCancelled(dayIndex, cls.slot, cls.teacher, cls.batch, cls.room)) continue;
          const slotDef = SLOTS[cls.slot];
          if (!slotDef) continue;

          const alertMinutes = slotDef.from - leadMins;
          const key = `faculty_${faculty.profile.teacherId}_${cls.batch}_${cls.slot}_${cls.subject}`;

          if (
            currentCampusMinutes >= alertMinutes &&
            currentCampusMinutes < alertMinutes + 3 &&
            !hasNotifiedToday(key)
          ) {
            const subName = cls.isHecTest && cls.hecTitle ? cls.hecTitle : (subjects[cls.subject] || "Lecture");
            const roomName = cls.room >= 0 ? rooms[cls.room] : "Campus";
            const batchName = cls.batch >= 0 ? batches[cls.batch] : "Class";

            markNotifiedToday(key);

            const title = `Next Class in ${leadMins} mins: ${subName}`;
            const body = `${roomName} · ${batchName} (${slotDef.start} – ${slotDef.end})`;

            if (canSystemNotify) {
              sendSystemNotification(title, {
                body,
                playChime: settings.sound,
                tag: key,
              });
            } else if (settings.sound) {
              playNotificationChime();
            }
            if (settings.inAppAlerts !== false) {
              dispatchInAppToast({ title, body, kind: "reminder" });
            }
          }
        }
      }

      // 2. Student & Custom Schedule Notifications
      if (!canSystemNotify && !canInAppNotify) return;

      let todayClasses: ClassEntry[] = [];
      const activeBatchId = resolveStudentBatchId(pinnedBatch);

      if (settings.source === "custom") {
        const customItems = loadCustomSchedule();
        const studentBatch = getActiveStudentSession()?.profile?.defaultBatch || null;
        const makeupExtras = getActiveArrangedMakeupClasses(liveNow)
          .filter(
            (m) =>
              m.day === dayIndex &&
              matchesStudentMakeupContext(m, {
                studentBatch,
                pinnedBatch: activeBatchId,
                customSchedule: customItems,
              }),
          )
          .map(toClassEntry);
        todayClasses = [...customItems.filter((item) => item.day === dayIndex), ...makeupExtras];
      } else if (activeBatchId !== null) {
        const baseClasses = forBatch(activeBatchId).filter((e) => e.day === dayIndex);
        const makeupExtras = getActiveArrangedMakeupClasses(liveNow)
          .filter((m) => m.day === dayIndex && m.batch === activeBatchId)
          .map(toClassEntry);
        todayClasses = [...baseClasses, ...makeupExtras];
      }

      for (const cls of todayClasses) {
        if (isClassCancelled(dayIndex, cls.slot, cls.teacher, cls.batch, cls.room)) continue;
        const slotDef = SLOTS[cls.slot];
        if (!slotDef) continue;

        const alertMinutes = slotDef.from - settings.leadMinutes;
        const key = `${settings.source}_${cls.isMakeup ? "makeup_" : ""}${cls.batch}_${cls.slot}_${cls.subject}`;

        // Trigger if we are in the alert window: [alertMinutes, alertMinutes + 3]
        if (
          currentCampusMinutes >= alertMinutes &&
          currentCampusMinutes < alertMinutes + 3 &&
          !hasNotifiedToday(key)
        ) {
          const subName = cls.isHecTest && cls.hecTitle ? cls.hecTitle : (subjects[cls.subject] || "Lecture");
          const roomName = cls.room >= 0 ? rooms[cls.room] : "Campus";
          const teacherName = cls.teacher >= 0 ? teachers[cls.teacher] : "";

          markNotifiedToday(key);

          const title = `Class in ${settings.leadMinutes} mins: ${subName}`;
          const body = `${roomName}${teacherName ? ` · ${teacherName}` : ""} (${slotDef.start} – ${slotDef.end})`;

          if (canSystemNotify) {
            sendSystemNotification(title, {
              body,
              playChime: settings.sound,
              tag: key,
            });
          } else if (settings.sound) {
            playNotificationChime();
          }
          if (canInAppNotify) {
            dispatchInAppToast({ title, body, kind: "reminder" });
          }
        }
      }
    };

    // Run immediately, every 30s, and whenever the user unlocks or returns to the Android app
    checkAlarms();
    const interval = setInterval(checkAlarms, 30_000);

    const handleWakeup = () => {
      if (document.visibilityState === "visible") {
        checkAlarms();
      }
    };
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "FORTIS_PUSH_SUBSCRIPTION_CHANGED") {
        const s = getStoredNotificationSettings();
        if (s.enabled && isNotificationSupported() && Notification.permission === "granted") {
          const fac = getActiveFacultySession();
          if (fac?.profile?.teacherId !== null && fac?.profile?.teacherId !== undefined) {
            subscribeToWebPush({
              userType: "faculty",
              teacherId: fac.profile.teacherId,
              leadMinutes: fac.profile.notificationLeadMins || s.leadMinutes || 10,
            }).catch(() => {});
          } else {
            const customSched = s.source === "custom" ? loadCustomSchedule() : null;
            subscribeToWebPush({
              userType: "student",
              batchId: resolvedBatchId,
              customSchedule: customSched,
              leadMinutes: s.leadMinutes,
            }).catch(() => {});
          }
        }
      }
    };

    document.addEventListener("visibilitychange", handleWakeup);
    window.addEventListener("focus", checkAlarms);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleWakeup);
      window.removeEventListener("focus", checkAlarms);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [pinnedBatch]);
}

/**
 * Topbar or Page Bell Button to trigger the Notification settings modal
 */
export function NotificationBellButton({
  className = "",
  showLabel = false,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const s = getStoredNotificationSettings();
    setEnabled(s.enabled && getNotificationPermission() === "granted");
  }, [modalOpen]);

  return (
    <>
      <button
        type="button"
        className={
          showLabel
            ? `notif-bell-pill btn tap ${enabled ? "notif-active-bell" : ""} ${className}`
            : `icon-btn tap ${enabled ? "notif-active-bell" : ""} ${className}`
        }
        aria-label="Class Reminder Notifications"
        title={enabled ? "Class reminders are active" : "Enable class reminders"}
        onClick={() => setModalOpen(true)}
      >
        {enabled ? (
          <BellRing size={16} strokeWidth={2} aria-hidden />
        ) : (
          <Bell size={16} strokeWidth={1.8} aria-hidden />
        )}
        {showLabel ? <span className="notif-bell-label">Reminders</span> : null}
        {enabled ? <span className="notif-badge-dot" aria-hidden /> : null}
      </button>

      {modalOpen ? <NotificationSettingsModal onClose={() => setModalOpen(false)} /> : null}
    </>
  );
}

/**
 * Modern modal dialog for configuring notification settings
 */
export function NotificationSettingsModal({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<NotificationSettings>(() =>
    getStoredNotificationSettings(),
  );
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    getNotificationPermission(),
  );
  const [pushReady, setPushReady] = useState<boolean | null>(null);
  const [testSent, setTestSent] = useState(false);
  const [calendarSynced, setCalendarSynced] = useState(false);
  const { pinnedBatch } = useDesk();
  const activeBatchId = resolveStudentBatchId(pinnedBatch);

  useEffect(() => {
    let mounted = true;
    getActivePushSubscription()
      .then((sub) => {
        if (mounted) setPushReady(Boolean(sub));
      })
      .catch(() => {
        if (mounted) setPushReady(false);
      });
    return () => {
      mounted = false;
    };
  }, [settings.enabled, permission]);

  const syncWebPush = useCallback(
    async (leadMins: number, source: "pinned" | "custom") => {
      const faculty = getActiveFacultySession();
      if (faculty?.profile?.teacherId !== null && faculty?.profile?.teacherId !== undefined) {
        const res = await subscribeToWebPush({
          userType: "faculty",
          teacherId: faculty.profile.teacherId,
          leadMinutes: leadMins,
        });
        setPushReady(res.success);
        return;
      }
      const customSched = source === "custom" ? loadCustomSchedule() : null;
      const res = await subscribeToWebPush({
        userType: "student",
        batchId: activeBatchId,
        customSchedule: customSched,
        leadMinutes: leadMins,
      });
      setPushReady(res.success);
    },
    [activeBatchId],
  );

  // Compute today's upcoming reminders preview
  const upcomingAlerts = (() => {
    const liveNow = new Date();
    const { dayIndex, minutes } = getCampusMinutes(liveNow);
    if (dayIndex === null || dayIndex < 0 || dayIndex > 4) return [];
    const faculty = getActiveFacultySession();
    let list: ClassEntry[] = [];
    if (faculty?.profile?.teacherId !== null && faculty?.profile?.teacherId !== undefined) {
      list = forTeacher(faculty.profile.teacherId).filter((e) => e.day === dayIndex);
    } else if (settings.source === "custom") {
      list = loadCustomSchedule().filter((e) => e.day === dayIndex);
    } else if (activeBatchId !== null) {
      list = forBatch(activeBatchId).filter((e) => e.day === dayIndex);
    }
    return list
      .filter((cls) => !isClassCancelled(dayIndex, cls.slot, cls.teacher, cls.batch, cls.room))
      .map((cls) => {
        const slotDef = SLOTS[cls.slot];
        if (!slotDef) return null;
        const alertAt = slotDef.from - settings.leadMinutes;
        return {
          cls,
          slotDef,
          alertAt,
          isPast: minutes >= slotDef.from,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item) && !item.isPast)
      .sort((a, b) => a.alertAt - b.alertAt)
      .slice(0, 4);
  })();

  const handleExportBatchCalendar = () => {
    let classesToExport: ClassEntry[] = [];
    let calTitle = "CUI Attock Schedule";

    if (settings.source === "custom") {
      classesToExport = loadCustomSchedule();
      calTitle = "My Custom Schedule";
    } else if (activeBatchId !== null) {
      classesToExport = forBatch(activeBatchId);
      calTitle = `${batches[activeBatchId]} Timetable`;
    }

    if (classesToExport.length === 0) {
      dispatchInAppToast({
        title: "No Batch Selected",
        body: "Select or save your batch first to export calendar alarms.",
        kind: "warning",
      });
      return;
    }

    downloadIcsFile(
      classesToExport,
      `${calTitle.toLowerCase().replace(/[^a-z0-9]/g, "-")}-alarms.ics`,
    );
    setCalendarSynced(true);
    setTimeout(() => setCalendarSynced(false), 3500);
  };

  const handleToggleEnable = async () => {
    if (!settings.enabled) {
      let perm = permission;
      if (perm !== "granted") {
        perm = await requestNotificationPermission();
        setPermission(perm);
      }
      if (perm === "granted") {
        const next = { ...settings, enabled: true };
        setSettings(next);
        saveNotificationSettings(next);
        await registerNotificationServiceWorker();
        syncWebPush(next.leadMinutes, next.source).catch(() => {});

        await sendSystemNotification("Class Reminders Activated", {
          body: `You will receive alerts ${next.leadMinutes} mins before each lecture starts.`,
          playChime: next.sound,
        });
        if (next.inAppAlerts !== false) {
          dispatchInAppToast({
            title: "Class Reminders Activated",
            body: `Alerts set for ${next.leadMinutes} mins before each class.`,
            kind: "reminder",
          });
        }
      } else {
        dispatchInAppToast({
          title: "Browser Permission Blocked",
          body: "In-app banner reminders remain active while you use FORTIS.",
          kind: "warning",
        });
      }
    } else {
      const next = { ...settings, enabled: false };
      setSettings(next);
      saveNotificationSettings(next);
    }
  };

  const handleLeadChange = (mins: 5 | 10 | 15) => {
    const next = { ...settings, leadMinutes: mins };
    setSettings(next);
    saveNotificationSettings(next);
    if (next.enabled && permission === "granted") {
      syncWebPush(mins, next.source).catch(() => {});
    }
  };

  const handleSoundToggle = () => {
    const next = { ...settings, sound: !settings.sound };
    setSettings(next);
    saveNotificationSettings(next);
  };

  const handleInAppToggle = () => {
    const next = { ...settings, inAppAlerts: !settings.inAppAlerts };
    setSettings(next);
    saveNotificationSettings(next);
  };

  const handleSourceChange = (src: "pinned" | "custom") => {
    const next = { ...settings, source: src };
    setSettings(next);
    saveNotificationSettings(next);
    if (next.enabled && permission === "granted") {
      syncWebPush(settings.leadMinutes, src).catch(() => {});
    }
  };

  const handleSendTest = async () => {
    let perm = permission;
    if (perm !== "granted" && isNotificationSupported()) {
      perm = await requestNotificationPermission();
      setPermission(perm);
    }

    const testTitle = "FORTIS: Class Reminder Active";
    const testBody = `Testing ${settings.leadMinutes}m class reminder. Next lecture in CS C.Lab 2.`;

    if (settings.inAppAlerts !== false) {
      dispatchInAppToast({ title: testTitle, body: testBody, kind: "reminder" });
    }

    if (perm === "granted") {
      await registerNotificationServiceWorker();
      syncWebPush(settings.leadMinutes, settings.source).catch(() => {});
      await sendSystemNotification(testTitle, {
        body: testBody,
        playChime: settings.sound,
      });
      sendServerTestPush().catch((err) => console.warn("Server test push err:", err));
    } else if (settings.sound) {
      playNotificationChime();
    }

    setTestSent(true);
    setTimeout(() => setTestSent(false), 3000);
  };

  return (
    <div className="notif-modal-backdrop" onClick={onClose}>
      <div
        className="notif-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notif-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notif-modal-head">
          <div className="notif-modal-title-group">
            <span className="notif-modal-icon">
              <BellRing size={22} aria-hidden />
            </span>
            <div>
              <h2 id="notif-modal-title" className="section-title">
                Class Reminders
              </h2>
              <p className="quiet fine">Never miss a lecture or sprint across campus</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn tap"
            onClick={onClose}
            aria-label="Close reminder settings"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <div className="notif-modal-body stack">
          {/* Main Enable Card */}
          <div className={`notif-card-main ${settings.enabled && permission === "granted" ? "active" : ""}`}>
            <div className="notif-card-info">
              <div className="notif-card-title-row">
                <b>Class Reminders</b>
                {settings.enabled && permission === "granted" ? (
                  <span className="notif-status-badge active">
                    {pushReady ? "Push Active" : "Active"}
                  </span>
                ) : (
                  <span className="notif-status-badge inactive">Off</span>
                )}
              </div>
              <p className="quiet fine">
                Receive an alert {settings.leadMinutes} minutes before each lecture starts.
              </p>
            </div>
            <button
              type="button"
              className={`notif-toggle-btn ${settings.enabled && permission === "granted" ? "on" : "off"}`}
              onClick={handleToggleEnable}
              aria-label={settings.enabled ? "Disable reminders" : "Enable reminders"}
            >
              <span className="notif-toggle-knob" />
            </button>
          </div>

          {permission === "denied" && (
            <div className="notif-warning-banner" role="alert">
              <AlertTriangle size={16} aria-hidden />
              <span>
                <strong>Browser Notifications Blocked:</strong> Allow notifications in your browser site settings for lock-screen alerts. In-app banners still work while FORTIS is open.
              </span>
            </div>
          )}

          {typeof navigator !== "undefined" &&
            /iPad|iPhone|iPod/.test(navigator.userAgent) &&
            typeof window !== "undefined" &&
            !window.matchMedia("(display-mode: standalone)").matches && (
              <div
                className="notif-warning-banner"
                style={{
                  background: "var(--c-brass-soft)",
                  borderColor: "var(--c-line)",
                  color: "var(--c-ink)",
                }}
              >
                <Smartphone size={16} aria-hidden />
                <span>
                  <strong>iPhone Setup:</strong> Tap <strong>Share</strong> → <strong>&ldquo;Add to Home Screen&rdquo;</strong> to enable lock-screen alerts on iOS.
                </span>
              </div>
            )}

          {typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent) && (
            <div
              className="notif-warning-banner"
              style={{
                background: "var(--c-brass-soft)",
                borderColor: "var(--c-line)",
                color: "var(--c-ink)",
              }}
            >
              <Smartphone size={16} aria-hidden />
              <span>
                <strong>Android Alerts:</strong> Install FORTIS to your Home Screen and keep Chrome Notifications &amp; Background Data enabled for reliable lock-screen reminders.
              </span>
            </div>
          )}

          {/* Lead time setting */}
          <div className="notif-setting-section">
            <span className="field-label">
              <Clock size={15} aria-hidden />
              Reminder Timing
            </span>
            <div className="notif-lead-grid">
              {([5, 10, 15] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`notif-lead-pill ${settings.leadMinutes === mins ? "active" : ""}`}
                  onClick={() => handleLeadChange(mins)}
                >
                  <span className="notif-lead-num">{mins}</span>
                  <span className="notif-lead-label">minutes before</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sound toggle */}
          <div className="notif-setting-row">
            <div className="notif-row-label">
              <span className="field-label">
                {settings.sound ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />}
                Sound Chime
              </span>
              <p className="quiet fine">Play a gentle chime with alerts</p>
            </div>
            <button
              type="button"
              className={`btn tap ${settings.sound ? "solid" : ""}`}
              onClick={handleSoundToggle}
            >
              {settings.sound ? "Sound On" : "Muted"}
            </button>
          </div>

          {/* In-App Banner toggle */}
          <div className="notif-setting-row">
            <div className="notif-row-label">
              <span className="field-label">
                <Bell size={15} aria-hidden />
                In-App Alert Banner
              </span>
              <p className="quiet fine">Show a live toast card inside FORTIS before class</p>
            </div>
            <button
              type="button"
              className={`btn tap ${settings.inAppAlerts !== false ? "solid" : ""}`}
              onClick={handleInAppToggle}
            >
              {settings.inAppAlerts !== false ? "On" : "Off"}
            </button>
          </div>

          {/* Schedule Source Selection */}
          <div className="notif-setting-section">
            <span className="field-label">Tracked Schedule</span>
            <div className="notif-source-grid">
              <button
                type="button"
                className={`notif-source-card ${settings.source === "pinned" ? "active" : ""}`}
                onClick={() => handleSourceChange("pinned")}
              >
                <b>My Saved Batch</b>
                <span className="quiet fine">
                  {activeBatchId !== null ? batches[activeBatchId] : "Select your batch in Today tab"}
                </span>
              </button>
              <button
                type="button"
                className={`notif-source-card ${settings.source === "custom" ? "active" : ""}`}
                onClick={() => handleSourceChange("custom")}
              >
                <b>My Schedule (Custom)</b>
                <span className="quiet fine">Custom chosen courses & repeaters</span>
              </button>
            </div>
          </div>

          {/* Upcoming Alerts Today */}
          <div className="notif-upcoming-card">
            <div className="notif-upcoming-head">
              <span className="field-label">Today&apos;s Scheduled Reminders</span>
              <span className="fine quiet">
                {upcomingAlerts.length} remaining
              </span>
            </div>
            {upcomingAlerts.length === 0 ? (
              <p className="fine quiet" style={{ margin: 0 }}>
                No upcoming classes left for today.
              </p>
            ) : (
              <div className="notif-upcoming-list">
                {upcomingAlerts.map(({ cls, slotDef, alertAt }) => {
                  const title =
                    cls.isHecTest && cls.hecTitle
                      ? cls.hecTitle
                      : subjects[cls.subject] || "Lecture";
                  const room = cls.room >= 0 ? rooms[cls.room] : "TBA";
                  return (
                    <div
                      key={`${cls.batch}-${cls.slot}-${cls.subject}`}
                      className="notif-upcoming-item"
                    >
                      <span className="notif-upcoming-time">{timeLabel(alertAt)}</span>
                      <div className="notif-upcoming-meta">
                        <b>{title}</b>
                        <span className="fine quiet">
                          {room} · Starts {slotDef.start}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Guaranteed Lock-Screen Alarms When App is Closed */}
          <div className="notif-closed-app-card stack">
            <div className="notif-closed-head">
              <span className="notif-closed-icon">
                <Calendar size={18} aria-hidden />
              </span>
              <div>
                <b>Guaranteed Alarms When App is Closed</b>
                <p className="fine quiet">
                  Add full weekly timetable with automatic {settings.leadMinutes}m reminder alarms directly to your phone's Google or Apple Calendar.
                </p>
              </div>
            </div>
            <button
              type="button"
              className={`btn tap notif-cal-sync-btn ${calendarSynced ? "copied" : ""}`}
              onClick={handleExportBatchCalendar}
            >
              {calendarSynced ? <Check size={16} aria-hidden /> : <Download size={16} aria-hidden />}
              <span>
                {calendarSynced
                  ? "Calendar File Downloaded! Tap to Open"
                  : "Add to Phone Calendar (Alarms Included)"}
              </span>
            </button>
          </div>

          {/* Mobile tip */}
          <div className="notif-mobile-tip">
            <Smartphone size={16} aria-hidden />
            <div>
              <b>Background Alerts &amp; Closed App Support</b>
              <p className="fine quiet">
                <b>1. Web Push Active:</b> Receives instant alerts for class cancellations &amp; make-ups even when this browser app is closed.
                <br />
                <b>2. Phone Calendar Sync:</b> Guarantees sound &amp; vibration lock-screen alarms for every lecture even if phone is offline or restarted.
              </p>
            </div>
          </div>

          {/* Test Alert Button */}
          <div className="notif-modal-actions">
            <button
              type="button"
              className={`btn solid tap notif-test-btn ${testSent ? "copied" : ""}`}
              onClick={handleSendTest}
            >
              {testSent ? <Check size={16} aria-hidden /> : <Sparkles size={16} aria-hidden />}
              <span>{testSent ? "Test Alert Sent!" : "Send Test Notification"}</span>
            </button>
            <button type="button" className="btn tap" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
