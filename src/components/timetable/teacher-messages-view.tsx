import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  DoorOpen,
  GraduationCap,
  MapPin,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useDesk } from "@/components/timetable/context";
import {
  getClassCancellations,
  isCancellationCloudPersistent,
  isCancellationForToday,
  matchesStudentCancellationContext,
  matchesStudentMakeupContext,
  removeClassCancellation,
  syncCancellationsFromServer,
  type ClassCancellationRecord,
} from "@/lib/campus-pulse";
import { getActiveStudentSession, type StudentSession } from "@/lib/student";
import { getActiveFacultySession, type FacultySession } from "@/lib/faculty-auth";
import { loadCustomSchedule } from "@/lib/my-schedule";
import {
  getActiveArrangedMakeupClasses,
  isMakeupCloudPersistent,
  isMakeupForToday,
  removeMakeupClass,
  syncMakeupClassesFromServer,
  type MakeupClassRecord,
} from "@/lib/makeup-classes";
import {
  DAYS,
  SLOTS,
  batches,
  rooms,
  subjects,
  teachers,
  type ClassEntry,
} from "@/lib/schedule";
import { CAMPUS_TIME_ZONE } from "@/lib/campus";

type MessageTab = "mine" | "today" | "makeups";

function formatCancelledTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-PK", {
      timeZone: CAMPUS_TIME_ZONE,
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function TeacherMessagesView() {
  const { now, pinnedBatch, batchId, setBatchId, setView, open, goBack } = useDesk();
  const [cancellations, setCancellations] = useState<ClassCancellationRecord[]>(() =>
    getClassCancellations().filter((c) => c.status === "active"),
  );
  const [makeups, setMakeups] = useState<MakeupClassRecord[]>(() =>
    getActiveArrangedMakeupClasses(now || new Date()),
  );
  const [studentSession, setStudentSession] = useState<StudentSession | null>(() =>
    getActiveStudentSession(),
  );
  const [facultySession, setFacultySession] = useState<FacultySession | null>(() =>
    getActiveFacultySession(),
  );
  const [customSchedule, setCustomSchedule] = useState<ClassEntry[]>(() =>
    loadCustomSchedule(),
  );
  const [activeTab, setActiveTab] = useState<MessageTab>("mine");
  const [searchQuery, setSearchQuery] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [cloudPersistent, setCloudPersistent] = useState<boolean | null>(
    () => isCancellationCloudPersistent() ?? isMakeupCloudPersistent(),
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const [updatedCancels] = await Promise.all([
        syncCancellationsFromServer(),
        syncMakeupClassesFromServer(),
      ]);
      setCancellations(updatedCancels.filter((c) => c.status === "active"));
      setCloudPersistent(isCancellationCloudPersistent() ?? isMakeupCloudPersistent());
      setMakeups(getActiveArrangedMakeupClasses(new Date()));
    } finally {
      setTimeout(() => setIsRefreshing(false), 300);
    }
  };

  useEffect(() => {
    Promise.all([syncCancellationsFromServer(), syncMakeupClassesFromServer()]).then(([list]) => {
      if (Array.isArray(list)) {
        setCancellations(list.filter((c) => c.status === "active"));
      }
      setMakeups(getActiveArrangedMakeupClasses(new Date()));
      setCloudPersistent(isCancellationCloudPersistent() ?? isMakeupCloudPersistent());
    });

    const onCancelUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<ClassCancellationRecord[]>;
      const list = customEvent.detail || getClassCancellations();
      setCancellations(list.filter((c) => c.status === "active"));
      setCloudPersistent(isCancellationCloudPersistent() ?? isMakeupCloudPersistent());
    };
    const onMakeupUpdate = () => {
      setMakeups(getActiveArrangedMakeupClasses(new Date()));
      setCloudPersistent(isCancellationCloudPersistent() ?? isMakeupCloudPersistent());
    };
    const onStudentUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<StudentSession | null>;
      setStudentSession(customEvent.detail ?? getActiveStudentSession());
    };
    const onFacultyUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<FacultySession | null>;
      setFacultySession(customEvent.detail ?? getActiveFacultySession());
    };
    const onCustomScheduleUpdate = () => {
      setCustomSchedule(loadCustomSchedule());
    };
    const onStorage = () => {
      setCancellations(getClassCancellations().filter((c) => c.status === "active"));
      setMakeups(getActiveArrangedMakeupClasses(new Date()));
      setStudentSession(getActiveStudentSession());
      setFacultySession(getActiveFacultySession());
      setCustomSchedule(loadCustomSchedule());
    };

    window.addEventListener("cui:class-cancellations-updated", onCancelUpdate);
    window.addEventListener("cui:makeup-classes-updated", onMakeupUpdate);
    window.addEventListener("cui:student-session-update", onStudentUpdate);
    window.addEventListener("cui:faculty-session-update", onFacultyUpdate);
    window.addEventListener("cui:custom-schedule-update", onCustomScheduleUpdate);
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("cui:class-cancellations-updated", onCancelUpdate);
      window.removeEventListener("cui:makeup-classes-updated", onMakeupUpdate);
      window.removeEventListener("cui:student-session-update", onStudentUpdate);
      window.removeEventListener("cui:faculty-session-update", onFacultyUpdate);
      window.removeEventListener("cui:custom-schedule-update", onCustomScheduleUpdate);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const refDate = now || new Date();
  const studentBatch = studentSession?.profile?.defaultBatch || null;
  const pinnedBatchName = pinnedBatch !== null ? batches[pinnedBatch] : null;
  const trackedBatchLabel =
    studentBatch || pinnedBatchName || (customSchedule.length > 0 ? "Custom Schedule" : batches[batchId] || "All Batches");

  const hasSavedStudentContext =
    Boolean(studentBatch) || pinnedBatch !== null || customSchedule.length > 0;

  // Cancellations specifically affecting the student's batch/courses OR sent by logged-in faculty
  const myRelevantCancellations = useMemo(() => {
    const teacherId = facultySession?.profile?.teacherId ?? null;
    const teacherName = (
      facultySession?.profile?.timetableName ||
      facultySession?.profile?.fullName ||
      ""
    )
      .toLowerCase()
      .trim();

    return cancellations.filter((c) => {
      if (
        teacherId !== null &&
        (c.teacher === teacherId ||
          (teacherName !== "" && c.teacherName.toLowerCase().trim() === teacherName))
      ) {
        return true;
      }

      return matchesStudentCancellationContext(c, {
        studentBatch,
        pinnedBatch,
        customSchedule,
        activeBatchId: batchId,
        allowFallbackActiveBatch: !hasSavedStudentContext && teacherId === null,
      });
    });
  }, [
    cancellations,
    facultySession,
    studentBatch,
    pinnedBatch,
    customSchedule,
    batchId,
    hasSavedStudentContext,
  ]);

  const myTodayCancellations = useMemo(
    () => myRelevantCancellations.filter((c) => isCancellationForToday(c, refDate)),
    [myRelevantCancellations, refDate],
  );

  const myOtherCancellations = useMemo(
    () => myRelevantCancellations.filter((c) => !isCancellationForToday(c, refDate)),
    [myRelevantCancellations, refDate],
  );

  const allTodayCancellations = useMemo(() => {
    const list = cancellations.filter((c) => isCancellationForToday(c, refDate));
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.teacherName.toLowerCase().includes(q) ||
        c.subjectName.toLowerCase().includes(q) ||
        c.batchName.toLowerCase().includes(q) ||
        c.roomName.toLowerCase().includes(q) ||
        c.reason.toLowerCase().includes(q),
    );
  }, [cancellations, refDate, searchQuery]);

  const relevantMakeups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return makeups.filter((m) => {
      const bName = (batches[m.batch] || "").toLowerCase();
      const tName = (teachers[m.teacher] || "").toLowerCase();
      const sName = (subjects[m.subject] || "").toLowerCase();
      const rName = (rooms[m.room] || "").toLowerCase();
      if (!q) return true;
      return (
        bName.includes(q) ||
        tName.includes(q) ||
        sName.includes(q) ||
        rName.includes(q) ||
        (m.note || "").toLowerCase().includes(q)
      );
    });
  }, [makeups, searchQuery]);

  // Make-up classes specifically affecting the student's batch/courses OR scheduled by logged-in faculty
  const myRelevantMakeups = useMemo(() => {
    const teacherId = facultySession?.profile?.teacherId ?? null;
    return makeups.filter((m) => {
      if (teacherId !== null && m.teacher === teacherId) {
        return true;
      }
      return matchesStudentMakeupContext(m, {
        studentBatch,
        pinnedBatch,
        customSchedule,
        activeBatchId: batchId,
        allowFallbackActiveBatch: !hasSavedStudentContext && teacherId === null,
      });
    });
  }, [
    makeups,
    facultySession,
    studentBatch,
    pinnedBatch,
    customSchedule,
    batchId,
    hasSavedStudentContext,
  ]);

  const myTodayMakeups = useMemo(
    () => myRelevantMakeups.filter((m) => isMakeupForToday(m, refDate)),
    [myRelevantMakeups, refDate],
  );

  const todayDisplayLabel = useMemo(
    () =>
      refDate.toLocaleDateString("en-GB", {
        timeZone: CAMPUS_TIME_ZONE,
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    [refDate],
  );

  const freedRoomsTodayCount = useMemo(() => {
    const roomSet = new Set(
      allTodayCancellations.map((c) => c.roomName || String(c.room)).filter(Boolean),
    );
    return roomSet.size;
  }, [allTodayCancellations]);

  const renderCancellationCard = (c: ClassCancellationRecord, isTodayItem: boolean) => {
    const slotDef = SLOTS[c.slot];
    const slotTime = slotDef ? `${slotDef.label} (${slotDef.start} – ${slotDef.end})` : `Slot ${c.slot + 1}`;
    const dayLabel = DAYS[c.day] || "Scheduled Day";
    const cancelledTime = formatCancelledTime(c.cancelledAt);
    const isOwnerFaculty =
      facultySession?.profile?.teacherId !== null &&
      facultySession?.profile?.teacherId !== undefined &&
      (facultySession.profile.teacherId === c.teacher ||
        (facultySession.profile.email &&
          facultySession.profile.email.toLowerCase() === c.cancelledByEmail.toLowerCase()));

    return (
      <article key={c.id} className="tm-message-card">
        <div className="tm-card-top">
          <div className="tm-teacher-block">
            <span className="tm-teacher-avatar" aria-hidden>
              <GraduationCap size={18} />
            </span>
            <div>
              <div className="tm-teacher-name-row">
                <strong>{c.teacherName}</strong>
                <span className="tm-status-pill cancelled">
                  {isTodayItem ? "Cancelled Today" : `Cancelled (${dayLabel})`}
                </span>
              </div>
              <span className="tm-meta-line">
                {c.targetDateLabel || dayLabel} · {slotTime}
                {cancelledTime ? ` · Sent at ${cancelledTime}` : ""}
              </span>
            </div>
          </div>
        </div>

        <div className="tm-course-row">
          <span className="tm-course-title">{c.subjectName}</span>
          <span className="tm-batch-chip">
            <Users size={13} aria-hidden />
            {c.batchName}
          </span>
        </div>

        <div className="tm-quote-box">
          <div className="tm-quote-label">
            <MessageSquareText size={14} aria-hidden />
            <span>Message from {c.teacherName}</span>
          </div>
          <p className="tm-quote-text">&ldquo;{c.reason || "Lecture cancelled by instructor."}&rdquo;</p>
        </div>

        <div className="tm-impact-strip">
          <span className="tm-impact-student">
            Students of <strong>{c.batchName}</strong> do not need to attend this slot.
          </span>
          <span className="tm-impact-room" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <DoorOpen size={14} aria-hidden />
            <span>Venue <strong>{c.roomName || "Classroom"}</strong> is free</span>
          </span>
        </div>

        <div className="tm-card-actions">
          {c.batch >= 0 && (
            <button
              type="button"
              className="btn sm tap"
              onClick={() => {
                setBatchId(c.batch);
                setView("batches");
              }}
            >
              <CalendarDays size={14} aria-hidden />
              <span>View Batch Timetable</span>
            </button>
          )}
          {c.room >= 0 && (
            <button
              type="button"
              className="btn sm tap"
              onClick={() => open({ type: "room", id: c.room })}
            >
              <DoorOpen size={14} aria-hidden />
              <span>Inspect {c.roomName}</span>
            </button>
          )}
          {c.teacher >= 0 && (
            <button
              type="button"
              className="btn sm tap"
              onClick={() => open({ type: "teacher", id: c.teacher })}
            >
              <ArrowUpRight size={14} aria-hidden />
              <span>Teacher Schedule</span>
            </button>
          )}
          {isOwnerFaculty && (
            <button
              type="button"
              className="btn sm tap tm-undo-btn"
              onClick={() => removeClassCancellation(c.id)}
            >
              <RotateCcw size={14} aria-hidden />
              <span>Restore / Undo Cancellation</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  const renderMakeupCard = (m: MakeupClassRecord) => {
    const tName = teachers[m.teacher] || "Instructor";
    const bName = batches[m.batch] || `Batch #${m.batch}`;
    const sName = subjects[m.subject] || "Make-up Class";
    const rName = rooms[m.room] || "TBA";
    const slotDef = SLOTS[m.slot];
    const slotLabel = slotDef
      ? `${slotDef.label} (${slotDef.start} – ${slotDef.end})`
      : `Slot ${m.slot + 1}`;
    const isOwnerFaculty =
      facultySession?.profile?.teacherId !== null &&
      facultySession?.profile?.teacherId !== undefined &&
      (facultySession.profile.teacherId === m.teacher ||
        (facultySession.profile.email &&
          m.createdByEmail &&
          facultySession.profile.email.toLowerCase() === m.createdByEmail.toLowerCase()));

    return (
      <article key={m.id} className="tm-message-card makeup">
        <div className="tm-card-top">
          <div className="tm-teacher-block">
            <span className="tm-teacher-avatar makeup" aria-hidden>
              <Sparkles size={18} />
            </span>
            <div>
              <div className="tm-teacher-name-row">
                <strong>{tName}</strong>
                <span className="tm-status-pill makeup">⭐ Make-up Class Arranged</span>
                {isMakeupForToday(m, refDate) && <span className="tm-today-pill">Today</span>}
              </div>
              <span className="tm-meta-line">
                {m.targetDateLabel || DAYS[m.day]} · {slotLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="tm-course-row">
          <span className="tm-course-title">{sName}</span>
          <span className="tm-batch-chip">
            <Users size={13} aria-hidden />
            {bName}
          </span>
        </div>

        {m.note && (
          <div className="tm-quote-box makeup">
            <div className="tm-quote-label">
              <MessageSquareText size={14} aria-hidden />
              <span>Note from {tName}</span>
            </div>
            <p className="tm-quote-text">&ldquo;{m.note}&rdquo;</p>
          </div>
        )}

        <div className="tm-impact-strip">
          <span className="tm-impact-room" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <MapPin size={14} aria-hidden />
            <span>Venue: <strong>{rName}</strong></span>
          </span>
        </div>

        <div className="tm-card-actions">
          <button
            type="button"
            className="btn sm tap"
            onClick={() => {
              setBatchId(m.batch);
              setView("batches");
            }}
          >
            <Users size={14} aria-hidden />
            <span>View Batch Timetable</span>
          </button>
          {m.teacher >= 0 && (
            <button
              type="button"
              className="btn sm tap"
              onClick={() => open({ type: "teacher", id: m.teacher })}
            >
              <ArrowUpRight size={14} aria-hidden />
              <span>Teacher Schedule</span>
            </button>
          )}
          {isOwnerFaculty && (
            <button
              type="button"
              className="btn sm tap tm-undo-btn"
              onClick={() => removeMakeupClass(m.id)}
            >
              <RotateCcw size={14} aria-hidden />
              <span>Cancel / Release Room</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="page teacher-messages-page">
      <div className="view-header-row">
        <button
          type="button"
          className="btn tap view-back-btn"
          onClick={() => goBack("today")}
          aria-label="Back to Timetable"
        >
          <ArrowLeft size={16} aria-hidden />
          <span>Back to Timetable</span>
        </button>
        <button
          type="button"
          className="icon-btn tap view-close-btn"
          onClick={() => goBack("today")}
          aria-label="Close Teacher Messages"
          title="Close messages and return to timetable"
        >
          <X size={18} aria-hidden />
        </button>
      </div>

      <div className="page-heading">
        <div>
          <p className="eyebrow">Faculty Broadcasts &amp; Live Alerts</p>
          <h1 className="page-title">Teacher Messages</h1>
          <p className="quiet">
            Official class cancellation &amp; make-up notices from instructors and live room updates
            for <strong>{todayDisplayLabel}</strong>.
          </p>
        </div>
        <div className="tm-header-actions">
          <button
            type="button"
            className="btn tap"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} className={isRefreshing ? "spin" : undefined} aria-hidden />
            <span>{isRefreshing ? "Syncing..." : "Refresh Messages"}</span>
          </button>
        </div>
      </div>

      {/* Official HEC Competency Test Announcement */}
      <div
        className="campus-global-notice info"
        role="status"
        style={{
          borderRadius: "var(--r-md)",
          background: "color-mix(in srgb, #8b5cf6 14%, var(--c-paper))",
          borderColor: "color-mix(in srgb, #8b5cf6 30%, transparent)",
          color: "var(--c-ink)",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          padding: "0.85rem 1.15rem",
        }}
      >
        <Sparkles size={18} color="#8b5cf6" aria-hidden />
        <div style={{ flex: 1, fontSize: "0.86rem" }}>
          <strong style={{ color: "#7c3aed" }}>HEC Competency Test Schedule (CS-7, AI-7 &amp; SE-7)</strong>
          <p style={{ margin: "2px 0 0 0", color: "var(--c-muted)" }}>
            Weekly Tests: Tuesdays for CS-7 (10:00 – 11:30 AM in Labs 2 &amp; 4), Wednesdays for AI-7 (11:30 AM – 1:15 PM in Lab 3), and Thursdays for SE-7 (11:30 AM – 1:15 PM in Lab 3).
          </p>
        </div>
        <button
          type="button"
          className="btn sm tap"
          onClick={() => setView("datesheet")}
          style={{ whiteSpace: "nowrap" }}
        >
          <span>View Schedule</span>
          <ArrowUpRight size={14} aria-hidden />
        </button>
      </div>

      {cloudPersistent === false && (
        <div
          className="campus-global-notice warning"
          role="status"
          style={{ borderRadius: "var(--r-md)" }}
        >
          <AlertTriangle size={18} aria-hidden />
          <div style={{ fontSize: "0.84rem" }}>
            <strong>Local / Ephemeral Sync Mode:</strong> To broadcast teacher cancellation
            messages automatically across different student phones/devices on Vercel, connect a
            PostgreSQL database (<code>DATABASE_URL</code>, e.g., Neon) in your Vercel Environment
            Variables. Same-browser cancellations are preserved locally.
          </div>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="tm-summary-strip">
        <div className="tm-kpi-card highlight">
          <span className="tm-kpi-label">Your Class Alerts Today</span>
          <strong className="tm-kpi-value">{myTodayCancellations.length + myTodayMakeups.length}</strong>
          <span className="tm-kpi-sub">
            {myTodayCancellations.length} cancelled · {myTodayMakeups.length} make-up ({trackedBatchLabel})
          </span>
        </div>
        <div className="tm-kpi-card">
          <span className="tm-kpi-label">Campus Cancellations Today</span>
          <strong className="tm-kpi-value">{allTodayCancellations.length}</strong>
          <span className="tm-kpi-sub">Across all departments</span>
        </div>
        <div className="tm-kpi-card">
          <span className="tm-kpi-label">Classrooms / Labs Freed</span>
          <strong className="tm-kpi-value">{freedRoomsTodayCount}</strong>
          <span className="tm-kpi-sub">{makeups.length} active make-up{makeups.length === 1 ? "" : "s"} campus-wide</span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="tm-tabs-bar" role="tablist" aria-label="Message categories">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "mine"}
          className={`tab-btn tap ${activeTab === "mine" ? "tab-btn-active" : ""}`}
          onClick={() => setActiveTab("mine")}
        >
          <Megaphone size={15} aria-hidden />
          <span>My Class Messages ({myRelevantCancellations.length + myRelevantMakeups.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "today"}
          className={`tab-btn tap ${activeTab === "today" ? "tab-btn-active" : ""}`}
          onClick={() => setActiveTab("today")}
        >
          <AlertTriangle size={15} aria-hidden />
          <span>All Today&apos;s Cancellations ({allTodayCancellations.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "makeups"}
          className={`tab-btn tap ${activeTab === "makeups" ? "tab-btn-active" : ""}`}
          onClick={() => setActiveTab("makeups")}
        >
          <Sparkles size={15} aria-hidden />
          <span>Make-up Notices ({relevantMakeups.length})</span>
        </button>
      </div>

      {/* Search bar for campus-wide & makeup tabs */}
      {activeTab !== "mine" && (
        <label className="search">
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={searchQuery}
            placeholder="Filter by teacher name, subject, batch, room, or message..."
            aria-label="Filter teacher messages"
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
      )}

      {/* TAB 1: MY CLASS MESSAGES (MAKE-UPS + TODAY CANCELLATIONS FIRST) */}
      {activeTab === "mine" && (
        <div className="stack">
          {myTodayCancellations.length === 0 &&
          myOtherCancellations.length === 0 &&
          myRelevantMakeups.length === 0 ? (
            <section className="panel tm-empty-panel">
              <CheckCircle2 size={34} color="#10b981" aria-hidden />
              <h3>No Teacher Messages for {trackedBatchLabel}</h3>
              <p className="quiet">
                All your scheduled lectures are running normally and no extra make-up lectures are
                posted. New cancellation or make-up notices from instructors appear here automatically.
              </p>
              <div className="tm-empty-actions">
                <button
                  type="button"
                  className="btn solid tap"
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                >
                  <RefreshCw size={14} className={isRefreshing ? "spin" : undefined} aria-hidden />
                  <span>Check for New Messages</span>
                </button>
                {allTodayCancellations.length > 0 && (
                  <button
                    type="button"
                    className="btn tap"
                    onClick={() => setActiveTab("today")}
                  >
                    <span>View {allTodayCancellations.length} Campus Cancellation{allTodayCancellations.length > 1 ? "s" : ""} Today</span>
                  </button>
                )}
              </div>
            </section>
          ) : (
            <>
              {myRelevantMakeups.length > 0 && (
                <section className="stack">
                  <div className="tm-section-heading">
                    <Sparkles size={16} aria-hidden />
                    <h2>Arranged Make-up Classes ({myRelevantMakeups.length})</h2>
                  </div>
                  <div className="tm-cards-list">
                    {myRelevantMakeups.map((m) => renderMakeupCard(m))}
                  </div>
                </section>
              )}

              {myTodayCancellations.length > 0 && (
                <section className="stack">
                  <div className="tm-section-heading">
                    <Clock size={16} aria-hidden />
                    <h2>Today&apos;s Cancelled Classes ({myTodayCancellations.length})</h2>
                  </div>
                  <div className="tm-cards-list">
                    {myTodayCancellations.map((c) => renderCancellationCard(c, true))}
                  </div>
                </section>
              )}

              {myOtherCancellations.length > 0 && (
                <section className="stack">
                  <div className="tm-section-heading">
                    <CalendarDays size={16} aria-hidden />
                    <h2>Active Cancellations for Other Days ({myOtherCancellations.length})</h2>
                  </div>
                  <div className="tm-cards-list">
                    {myOtherCancellations.map((c) => renderCancellationCard(c, false))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: ALL CAMPUS TODAY CANCELLATIONS */}
      {activeTab === "today" && (
        <div className="stack">
          {allTodayCancellations.length === 0 ? (
            <section className="panel tm-empty-panel">
              <CheckCircle2 size={34} color="#10b981" aria-hidden />
              <h3>No Classes Cancelled Today Across Campus</h3>
              <p className="quiet">
                Every lecture scheduled for {todayDisplayLabel} is currently active.
              </p>
            </section>
          ) : (
            <div className="tm-cards-list">
              {allTodayCancellations.map((c) => renderCancellationCard(c, true))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MAKE-UP CLASS NOTICES */}
      {activeTab === "makeups" && (
        <div className="stack">
          {relevantMakeups.length === 0 ? (
            <section className="panel tm-empty-panel">
              <Sparkles size={32} aria-hidden />
              <h3>No Active Make-up Class Notices</h3>
              <p className="quiet">
                When a teacher schedules a make-up or extra class, their message, room, and slot will appear here.
              </p>
            </section>
          ) : (
            <div className="tm-cards-list">
              {relevantMakeups.map((m) => renderMakeupCard(m))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Back Button */}
      <div className="tm-bottom-back-row">
        <button
          type="button"
          className="btn tap view-back-btn"
          onClick={() => goBack("today")}
        >
          <ArrowLeft size={16} aria-hidden />
          <span>Back to Timetable</span>
        </button>
      </div>
    </div>
  );
}
