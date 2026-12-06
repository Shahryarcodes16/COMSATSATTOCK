import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Briefcase,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DoorOpen,
  GraduationCap,
  Mail,
  Megaphone,
  Pin,
  Printer,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Table,
  Users,
  Zap,
  Flame,
  FlaskConical,
  Landmark,
  School,
  X,
  XCircle,
  Radio,
} from "lucide-react";
import { FacultyDirectory } from "@/components/timetable/faculty-directory";
import { FacultyOfficeHours } from "@/components/timetable/teacher-office-hours";
import { NotificationBellButton } from "@/components/timetable/notification-modal";
import { FreeRoomsRadar } from "@/components/timetable/room-radar";
import { RoomUtilizationHeatmap } from "@/components/timetable/room-heatmap";
import { ExportScheduleImage } from "@/components/timetable/schedule-image-modal";
import { LiveSyncModal } from "@/components/timetable/live-sync-modal";
import { DayRadar } from "@/components/timetable/day-radar";
import { getFacultyEmail } from "@/lib/faculty";
import { getActiveFacultySession, type FacultySession } from "@/lib/faculty-auth";
import { isDatesheetActive } from "@/lib/datesheet";
import { batchesMatch, isClassCancelled, getClassCancellations, removeClassCancellation } from "@/lib/campus-pulse";
import { getActiveArrangedMakeupClasses } from "@/lib/makeup-classes";
import { getActiveStudentSession } from "@/lib/student";
import {
  computeScheduleOverlap,
  computeTwoTeachersScheduleOverlap,
  type SlotComparisonResult,
  type FreeRoomInfo,
} from "@/lib/schedule-matcher";
import { DayPicker, DaySlotBar, Segment } from "@/components/timetable/chrome";
import { ClassList } from "@/components/timetable/class-list";
import { useDesk } from "@/components/timetable/context";
import { WeekGrid } from "@/components/timetable/week-grid";
import { CopySchedule } from "@/components/timetable/copy-schedule";
import { NextClassPanel } from "@/components/timetable/next-class";
import {
  ROOM_GROUPS,
  WEEK_CELLS,
  at,
  batches,
  batchesInProgram,
  batchLoad,
  clockFace,
  DAYS,
  DAY_SHORT,
  SLOTS,
  rangeLabel,
  forBatch,
  forRoom,
  forSubject,
  forTeacher,
  groupBySlot,
  isFree,
  mutualFree,
  programs,
  roomGroup,
  rooms,
  searchCatalog,
  subjects,
  summarize,
  teachers,
  teachingLoad,
  teachingHours,
  type RoomGroup,
} from "@/lib/schedule";

function Meter({ value }: { value: number }) {
  return (
    <div className="meter" aria-hidden>
      <span style={{ width: `${Math.round((value / WEEK_CELLS) * 100)}%` }} />
    </div>
  );
}

function initials(name: string) {
  return name
    .replace(/\b(Prof|Dr|Mr|Ms)\.?\s*/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
}

export function TodayView() {
  const {
    now,
    clock,
    ready,
    day,
    setDay,
    slot,
    pinnedBatch,
    pinBatch,
    batchId,
    setBatchId,
    pinnedTeachers,
    open,
    setView,
    makeupRevision,
  } = useDesk();

  const [facultySession, setFacultySession] = useState<FacultySession | null>(
    () => getActiveFacultySession(),
  );

  useEffect(() => {
    const handleUpdate = () => setFacultySession(getActiveFacultySession());
    window.addEventListener("cui:faculty-session-update", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("cui:faculty-session-update", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const [cancellations, setCancellations] = useState(() => getClassCancellations());
  const [makeups, setMakeups] = useState(() => getActiveArrangedMakeupClasses(now || new Date()));

  useEffect(() => {
    const handleCancelUpdate = () => setCancellations(getClassCancellations());
    const handleMakeupUpdate = () => setMakeups(getActiveArrangedMakeupClasses(new Date()));
    const handleStorage = () => {
      setCancellations(getClassCancellations());
      setMakeups(getActiveArrangedMakeupClasses(new Date()));
    };
    window.addEventListener("cui:class-cancellations-updated", handleCancelUpdate);
    window.addEventListener("cui:makeup-classes-updated", handleMakeupUpdate);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("cui:class-cancellations-updated", handleCancelUpdate);
      window.removeEventListener("cui:makeup-classes-updated", handleMakeupUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const teacherId = facultySession?.profile?.teacherId ?? null;
  const teacherClasses = useMemo(() => {
    if (teacherId === null) return [];
    return forTeacher(teacherId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherId, makeupRevision, makeups]);

  const teacherTodayClasses = useMemo(() => {
    return teacherClasses
      .filter((c) => c.day === day)
      .sort((a, b) => a.slot - b.slot);
  }, [teacherClasses, day]);

  const cell = at(day, slot);
  // Exclude cancelled classes from busy rooms & faculty so cancelled slots show as free
  const uncancelledCell = cell.filter(
    (entry) => !isClassCancelled(day, slot, entry.teacher, entry.batch, entry.room),
  );
  const busyRooms = new Set(uncancelledCell.map((entry) => entry.room).filter((id) => id >= 0));
  const busyTeachers = new Set(uncancelledCell.map((entry) => entry.teacher).filter((id) => id >= 0));
  const mine = pinnedBatch === null ? [] : forBatch(pinnedBatch);
  const currentLecture = ready && clock.dayIndex === day && clock.liveSlot === slot;
  const availabilityWindow = `${DAYS[day]} · ${SLOTS[slot].label}`;

  const pinnedBatchName = pinnedBatch !== null ? (batches[pinnedBatch] || "") : "";
  const todayBatchCancellations = useMemo(() => {
    if (pinnedBatch === null) return [];
    return cancellations.filter(
      (c) =>
        c.status === "active" &&
        c.day === day &&
        (c.batch === pinnedBatch || batchesMatch(c.batchName, pinnedBatchName)),
    );
  }, [cancellations, day, pinnedBatch, pinnedBatchName]);

  const todayBatchMakeups = useMemo(() => {
    if (pinnedBatch === null) return [];
    return makeups.filter(
      (m) =>
        m.day === day &&
        (m.batch === pinnedBatch || batchesMatch(batches[m.batch] || "", pinnedBatchName)),
    );
  }, [makeups, day, pinnedBatch, pinnedBatchName]);

  // For faculty accounts: Today view ONLY displays their lectures and nothing else
  if (teacherId !== null) {
    const teacherName =
      facultySession?.profile?.timetableName ||
      facultySession?.profile?.fullName ||
      (teacherId !== null ? teachers[teacherId] : "");
    const department = facultySession?.profile?.department || "Academic Faculty";

    return (
      <div className="page today-page faculty-today-focused stack">
        {/* Focused Header */}
        <div className="page-heading">
          <div>
            <p className="eyebrow">Faculty Teaching Portal · Attock Campus</p>
            <h1 className="page-title">
              {day === clock.dayIndex ? "Today's Lectures" : `${DAYS[day]}'s Lectures`}
            </h1>
            <p className="quiet">
              {teacherName} · {department}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="term-badge">
              {DAYS[day]} · {day === clock.dayIndex ? "Today" : DAY_SHORT[day]}
            </span>
            <button
              type="button"
              className="btn sm tap"
              onClick={() => setView("faculty-desk")}
              title="Open full weekly teaching desk"
            >
              <Table size={14} />
              <span>Full Week Grid</span>
            </button>
          </div>
        </div>

        {/* Day Selector Navigation Pills */}
        <div className="faculty-day-selector-bar">
          <span className="selector-title">
            <Calendar size={15} />
            <span>Select Day:</span>
          </span>
          <div className="faculty-day-pills">
            {DAYS.map((dayName, idx) => {
              const count = teacherClasses.filter((c) => c.day === idx).length;
              const isToday = clock.dayIndex === idx;
              const isSelected = day === idx;
              return (
                <button
                  key={dayName}
                  type="button"
                  className={`day-pill ${isSelected ? "selected" : ""} ${isToday ? "today-highlight" : ""}`}
                  onClick={() => setDay(idx)}
                >
                  <span className="day-name">{isToday ? "Today" : DAY_SHORT[idx]}</span>
                  <span className="day-count">({count})</span>
                  {isToday && <span className="today-dot" title="Today" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Day Status Summary */}
        <div className="faculty-day-summary-card">
          <div>
            <h3>
              {day === clock.dayIndex ? "Today's Teaching Schedule" : `${DAYS[day]}'s Schedule`}
            </h3>
            <p className="quiet">
              {teacherTodayClasses.length === 0
                ? `No lectures scheduled for ${DAYS[day]}. Enjoy your preparation time!`
                : `${teacherTodayClasses.length} lecture${teacherTodayClasses.length === 1 ? "" : "s"} scheduled for ${DAYS[day]}.`}
            </p>
          </div>
          {day === clock.dayIndex && clock.liveSlot !== null && (
            <div className="live-status-chip">
              <span className="live-pulse-dot" />
              <span>Slot {clock.liveSlot + 1} ({SLOTS[clock.liveSlot].start} - {SLOTS[clock.liveSlot].end})</span>
            </div>
          )}
        </div>

        {/* Lectures List */}
        {teacherTodayClasses.length === 0 ? (
          <div className="empty-state stack">
            <CalendarDays size={36} aria-hidden color="var(--c-accent)" />
            <h3>Free Day — No Lectures Scheduled</h3>
            <p className="quiet">
              You have no scheduled lectures on {DAYS[day]}.
            </p>
            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap", marginTop: "0.5rem" }}>
              <button
                type="button"
                className="btn tap"
                onClick={() => setView("faculty-desk")}
              >
                <Table size={15} />
                <span>View Weekly Grid</span>
              </button>
              <button
                type="button"
                className="btn solid tap"
                onClick={() => setView("makeup-class")}
              >
                <Sparkles size={15} />
                <span>Arrange Makeup Class</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="faculty-today-cards-grid">
            {teacherTodayClasses.map((c, idx) => {
              const slotInfo = SLOTS[c.slot];
              const isLive = clock.dayIndex === day && clock.liveSlot === c.slot;
              const isCancelled = isClassCancelled(c.day, c.slot, c.teacher, c.batch, c.room);
              const matchingCancel = isCancelled
                ? cancellations.find(
                    (cancel) =>
                      cancel.day === c.day &&
                      cancel.slot === c.slot &&
                      cancel.teacher === c.teacher &&
                      cancel.batch === c.batch,
                  )
                : null;

              return (
                <div
                  key={`faculty-lecture-${idx}`}
                  className={`faculty-lecture-card ${isLive && !isCancelled ? "live-card" : ""} ${isCancelled ? "cancelled-card" : ""}`}
                  style={
                    isCancelled
                      ? { borderLeft: "4px solid #e11d48", opacity: 0.88 }
                      : isLive
                        ? { borderLeft: "4px solid #10b981" }
                        : undefined
                  }
                >
                  <div className="lecture-card-head">
                    <span className="slot-badge">
                      Slot {c.slot + 1} · {slotInfo?.start} – {slotInfo?.end}
                    </span>
                    {isCancelled ? (
                      <span className="live-pill" style={{ background: "#e11d48", color: "#fff" }}>
                        CANCELLED
                      </span>
                    ) : isLive ? (
                      <span className="live-pill">
                        <span className="live-pulse-dot" /> LIVE NOW
                      </span>
                    ) : c.isMakeup ? (
                      <span className="live-pill" style={{ background: "var(--c-accent)", color: "#fff" }}>
                        MAKE-UP
                      </span>
                    ) : (
                      <span className="room-pill">
                        <DoorOpen size={12} />
                        <span>{rooms[c.room]}</span>
                      </span>
                    )}
                  </div>

                  <h3
                    className="lecture-subject"
                    style={{ textDecoration: isCancelled ? "line-through" : undefined }}
                  >
                    {subjects[c.subject]}
                  </h3>

                  <div className="lecture-meta">
                    <button
                      type="button"
                      className="chip sm tap"
                      onClick={() => open({ type: "batch", id: c.batch })}
                      title="View batch schedule"
                    >
                      <Users size={12} />
                      <span>{batches[c.batch]}</span>
                    </button>
                    <button
                      type="button"
                      className="chip sm tap"
                      onClick={() => open({ type: "room", id: c.room })}
                      title="View room schedule"
                    >
                      <DoorOpen size={12} />
                      <span>{rooms[c.room]}</span>
                    </button>
                  </div>

                  {matchingCancel && (
                    <div style={{ marginTop: "0.5rem", padding: "0.45rem 0.65rem", background: "rgba(225, 29, 72, 0.08)", borderRadius: "var(--r-sm)", border: "1px solid rgba(225, 29, 72, 0.2)" }}>
                      <p className="fine" style={{ color: "#e11d48", margin: 0, fontWeight: 600 }}>
                        Cancellation notice sent to students: &ldquo;{matchingCancel.reason}&rdquo;
                      </p>
                    </div>
                  )}

                  <div className="lecture-card-actions" style={{ marginTop: "1rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    {isCancelled ? (
                      <button
                        type="button"
                        className="btn secondary sm tap"
                        onClick={() => {
                          if (matchingCancel) {
                            removeClassCancellation(matchingCancel.id);
                            setCancellations(getClassCancellations());
                          }
                        }}
                      >
                        <RefreshCw size={13} />
                        <span>Undo / Restore Lecture</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn secondary sm tap"
                        style={{ color: "#e11d48", borderColor: "rgba(225, 29, 72, 0.3)" }}
                        onClick={() => setView("cancel-class")}
                      >
                        <XCircle size={13} />
                        <span>Cancel Class</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn secondary sm tap"
                      onClick={() => setView("makeup-class")}
                    >
                      <Sparkles size={13} />
                      <span>Arrange Makeup</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page today-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">COMSATS University Islamabad · Attock Campus</p>
          <h1 className="page-title">Campus overview</h1>
          <p className="quiet">Daily timetable, room availability, and campus alerts.</p>
        </div>
        <span className="term-badge">Timetable · 5 Oct 2026</span>
      </div>

      {isDatesheetActive(now) && (
        <section className="datesheet-today-banner" aria-label="HEC Competency Test Schedule Notice">
          <div className="datesheet-today-banner-content">
            <h3>HEC Competency Test</h3>
            <p>
              <b>CS-7</b> (Tue) · <b>AI-7</b> (Wed) · <b>SE-7</b> (Thu)
            </p>
          </div>
          <button
            type="button"
            className="btn solid tap datesheet-today-banner-btn"
            onClick={() => setView("datesheet")}
          >
            <span>Schedule</span>
            <ArrowUpRight size={15} aria-hidden />
          </button>
        </section>
      )}

      <section className="campus-overview">
        <div className="overview-copy">
          <span className="campus-badge">
            <GraduationCap size={16} aria-hidden />
            Attock campus timetable
          </span>
          <h2>
            Today&apos;s campus schedule
          </h2>
          <p>Check your next lecture, inspect free rooms and labs, or browse batch and faculty timetables.</p>
          <div className="overview-actions">
            <button type="button" className="btn solid tap" onClick={() => setView("rooms")}>
              <Zap size={16} aria-hidden />
              Free rooms right now
            </button>
            <button type="button" className="btn" onClick={() => setView("batches")}>
              <CalendarDays size={16} aria-hidden />
              Explore schedules
            </button>
            <button type="button" className="overview-link" onClick={() => setView("find")}>
              Find on campus <ArrowUpRight size={16} aria-hidden />
            </button>
          </div>
        </div>
        <div className="overview-clock">
          <p className="kicker">
            <i className={clock.phase === "live" ? "pip live" : "pip"} aria-hidden />
            Islamabad time
          </p>
          <p className="display">{clock.phase === "loading" ? "–:–" : clockFace(now)}</p>
          <span className="clock-zone">PKT · UTC+5</span>
          <p className="clock-state">{clock.headline}</p>
          <span className="clock-detail">{clock.detail}</span>
        </div>
      </section>
      <section className="overview-availability" aria-label="Campus availability">
        <div className="availability-heading">
          <div>
            <p className="eyebrow">Choose a day & lecture</p>
            <h2>Find your window</h2>
          </div>
          <span className="fine">Free means no class is listed in the published timetable.</span>
        </div>
        <DaySlotBar />
        <div className="availability-context" aria-live="polite" aria-atomic="true">
          <span className="availability-mode">
            <Clock size={14} aria-hidden />
            {currentLecture ? "Current lecture" : "Selected timetable slot"}
          </span>
          <p>
            Counts below are for <strong>{availabilityWindow}</strong>, {rangeLabel(slot)} PKT.
          </p>
        </div>
        <div className="stats">
          <button type="button" className="stat tap" onClick={() => setView("batches")}>
            <span className="stat-icon">
              <Users size={20} aria-hidden />
            </span>
            <div>
              <b>{ready ? cell.length : "—"}</b>
              <span>Batch listings</span>
              <small className="stat-window">{availabilityWindow} · {rangeLabel(slot)}</small>
            </div>
            <ArrowUpRight size={18} aria-hidden />
          </button>
          <button type="button" className="stat tap" onClick={() => setView("rooms")}>
            <span className="stat-icon">
              <DoorOpen size={20} aria-hidden />
            </span>
            <div>
              <b>{ready ? rooms.length - busyRooms.size : "—"}</b>
              <span>Rooms free</span>
              <small className="stat-window">{availabilityWindow} · {rangeLabel(slot)}</small>
            </div>
            <ArrowUpRight size={18} aria-hidden />
          </button>
          <button type="button" className="stat tap" onClick={() => setView("faculty")}>
            <span className="stat-icon">
              <GraduationCap size={20} aria-hidden />
            </span>
            <div>
              <b>{ready ? teachers.length - busyTeachers.size : "—"}</b>
              <span>Faculty free</span>
              <small className="stat-window">{availabilityWindow} · {rangeLabel(slot)}</small>
            </div>
            <ArrowUpRight size={18} aria-hidden />
          </button>
        </div>
      </section>
      <div className="today-layout">
        {teacherId !== null && (
          <section className="panel faculty-today-banner-panel stack">
            <div className="panel-head">
              <div>
                <p className="eyebrow">Faculty Workspace</p>
                <h2>My Teaching Today</h2>
              </div>
              <button
                type="button"
                className="btn solid tap"
                onClick={() => setView("faculty-desk")}
              >
                <span>Teaching Desk</span>
                <ArrowUpRight size={15} aria-hidden />
              </button>
            </div>

            <div className="faculty-today-quick-summary">
              <div className="faculty-quick-info">
                <strong>{facultySession?.profile?.timetableName || facultySession?.profile?.fullName}</strong>
                <span>{facultySession?.profile?.department}</span>
              </div>
              <span className="faculty-today-count-badge">
                {teacherTodayClasses.length} lecture{teacherTodayClasses.length === 1 ? "" : "s"} on {DAYS[day]}
              </span>
            </div>

            {teacherTodayClasses.length === 0 ? (
              <p className="quiet" style={{ margin: "0.5rem 0" }}>
                No lectures scheduled for {DAYS[day]}. Have a productive day!
              </p>
            ) : (
              <div className="faculty-today-quick-list">
                {teacherTodayClasses.map((c, idx) => {
                  const slotInfo = SLOTS[c.slot];
                  const isLive = currentLecture && clock.liveSlot === c.slot;
                  const cancellation = isClassCancelled(c.day, c.slot, c.teacher, c.batch, c.room);
                  return (
                    <div
                      key={`teacher-today-${idx}`}
                      className={`faculty-quick-class-item ${isLive && !cancellation ? "live" : ""}`}
                      style={
                        cancellation
                          ? {
                              borderColor: "rgba(225, 29, 72, 0.4)",
                              background: "color-mix(in srgb, #e11d48 8%, var(--c-paper))",
                            }
                          : undefined
                      }
                    >
                      <div className="quick-class-time">
                        <b style={{ textDecoration: cancellation ? "line-through" : undefined }}>
                          {slotInfo.label}
                        </b>
                        <span style={{ textDecoration: cancellation ? "line-through" : undefined }}>
                          {slotInfo.start} - {slotInfo.end}
                        </span>
                        {cancellation ? (
                          <span className="flag cancelled-pill">Cancelled</span>
                        ) : c.isMakeup ? (
                          <span className="flag" style={{ background: "var(--c-accent)", color: "var(--c-on-accent)" }}>
                            Make-up
                          </span>
                        ) : isLive ? (
                          <span className="flag now">Live Now</span>
                        ) : null}
                      </div>
                      <div className="quick-class-body">
                        <strong style={{ textDecoration: cancellation ? "line-through" : undefined }}>
                          {subjects[c.subject]}
                        </strong>
                        {cancellation && (
                          <span className="fine" style={{ color: "#e11d48", fontWeight: 600 }}>
                            Cancelled ({rooms[c.room]} freed)
                          </span>
                        )}
                        <div className="quick-class-meta">
                          <button
                            type="button"
                            className="chip sm tap"
                            onClick={() => open({ type: "batch", id: c.batch })}
                          >
                            <Users size={11} />
                            <span>{batches[c.batch]}</span>
                          </button>
                          <button
                            type="button"
                            className="chip sm tap"
                            onClick={() => open({ type: "room", id: c.room })}
                          >
                            <DoorOpen size={11} />
                            <span>{rooms[c.room]}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
        <section className="panel my-batch-panel">
          <div className="panel-head my-batch-panel-head">
            <div>
              <p className="eyebrow">Your schedule</p>
              <h2>My batch</h2>
            </div>
            <div className="my-batch-header-actions">
              <NotificationBellButton showLabel={true} />
              {pinnedBatch !== null ? (
                <button type="button" className="btn tap change-batch-btn" onClick={() => pinBatch(null)}>
                  Change batch
                </button>
              ) : null}
            </div>
          </div>
          {!ready ? (
            <p className="quiet">Opening your timetable…</p>
          ) : pinnedBatch === null ? (
            <div className="empty-state stack">
              <Users size={28} aria-hidden />
              <h3>Make this timetable yours</h3>
              <p className="quiet">
                Choose your batch to see your classes here every time you visit.
              </p>
              <label className="stack">
                <span className="field-label">Your batch</span>
                <select
                  className="select"
                  value={batchId}
                  onChange={(event) => setBatchId(Number(event.target.value))}
                >
                  {programs.map((program) => (
                    <optgroup key={program} label={program}>
                      {batchesInProgram(program).map((id) => (
                        <option key={id} value={id}>
                          {batches[id]}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <button type="button" className="btn solid tap" onClick={() => pinBatch(batchId)}>
                <Pin size={16} aria-hidden />
                Save my batch
              </button>
            </div>
          ) : (
            <div className="stack">
              <p className="batch-heading">
                {batches[pinnedBatch]} <span>{DAYS[day]}</span>
              </p>

              {todayBatchCancellations.length > 0 && (
                <div className="batch-today-cancellations-card">
                  <div className="cancellations-card-badge">
                    <AlertTriangle size={15} />
                    <span>
                      {todayBatchCancellations.length} Lecture{todayBatchCancellations.length > 1 ? "s" : ""} Cancelled Today for {pinnedBatchName}
                    </span>
                  </div>
                  <div className="cancellations-list">
                    {todayBatchCancellations.map((c) => (
                      <div key={c.id} className="cancellation-quick-item">
                        <div className="quick-item-main">
                          <strong>{c.subjectName}</strong>
                          <span>with {c.teacherName} · Slot: {SLOTS[c.slot]?.label || c.slot}</span>
                        </div>
                        {c.reason && <p className="quick-item-reason">"{c.reason}"</p>}
                        <span className="quick-item-freed">
                          <CheckCircle2 size={12} aria-hidden style={{ verticalAlign: "-2px", marginRight: 3 }} />
                          Room {c.roomName} is free
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn sm tap"
                    style={{ marginTop: "0.35rem", alignSelf: "flex-start" }}
                    onClick={() => setView("notices")}
                  >
                    <Megaphone size={13} aria-hidden />
                    <span>Open Teacher Messages Screen</span>
                  </button>
                </div>
              )}

              {todayBatchMakeups.length > 0 && (
                <div
                  className="batch-today-makeups-card"
                  style={{
                    background: "color-mix(in srgb, var(--c-accent) 9%, var(--c-paper))",
                    border: "1px solid color-mix(in srgb, var(--c-accent) 40%, transparent)",
                    borderRadius: "var(--r-md)",
                    padding: "0.75rem 0.9rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.45rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.82rem", fontWeight: 700, color: "var(--c-accent)" }}>
                    <span>
                      <Sparkles size={14} aria-hidden style={{ verticalAlign: "-2px", marginRight: 4 }} />
                      {todayBatchMakeups.length} Make-up Class{todayBatchMakeups.length > 1 ? "es" : ""} Scheduled for {pinnedBatchName}
                    </span>
                  </div>
                  <div className="cancellations-list">
                    {todayBatchMakeups.map((m) => (
                      <div key={m.id} className="cancellation-quick-item" style={{ borderColor: "color-mix(in srgb, var(--c-accent) 25%, transparent)" }}>
                        <div className="quick-item-main">
                          <strong>{subjects[m.subject] || "Make-up Class"}</strong>
                          <span>with {teachers[m.teacher] || "Instructor"} · {SLOTS[m.slot]?.label || m.slot}</span>
                        </div>
                        {m.note && <p className="quick-item-reason">&ldquo;{m.note}&rdquo;</p>}
                        <span className="quick-item-freed">
                          <Pin size={12} aria-hidden style={{ verticalAlign: "-2px", marginRight: 3 }} />
                          Venue: {rooms[m.room] || "Campus"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginBottom: "0.75rem" }}>
                <DayRadar
                  schedule={mine}
                  initialDay={day}
                  onOpenClass={(entry) => open({ type: "room", id: entry.room })}
                />
              </div>

              <ClassList list={mine} day={day} who="batch" />
              <button
                type="button"
                className="btn solid tap"
                onClick={() => {
                  setBatchId(pinnedBatch);
                  setView("batches");
                }}
              >
                Open the full week <ArrowUpRight size={16} aria-hidden />
              </button>
            </div>
          )}
        </section>
        <div className="today-side stack">
          <NextClassPanel />
          <section className="panel">
            <div className="panel-head">
              <h2>Saved faculty</h2>
              <button type="button" className="btn tap" onClick={() => setView("faculty")}>
                Faculty
              </button>
            </div>
            {pinnedTeachers.length === 0 ? (
              <p className="quiet">
                Save a faculty member from their schedule to see their availability here.
              </p>
            ) : (
              <div className="stack">
                {pinnedTeachers.map((id) => {
                  const hits = groupBySlot(forTeacher(id), day, slot).filter(
                    (entry) => !isClassCancelled(entry.day, entry.slot, entry.teacher, entry.batch, entry.room),
                  );
                  return (
                    <button
                      key={id}
                      type="button"
                      className="watch tap"
                      onClick={() => open({ type: "teacher", id })}
                    >
                      <span>
                        <b>{teachers[id]}</b>
                        <span className="sub">
                          {hits.length === 0 ? "Free this lecture" : summarize(hits)}
                        </span>
                      </span>
                      <Clock size={16} aria-hidden />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
      <p className="fine">
        Only rooms and teachers on the published sheet are listed. Make-up classes are not included,
        so confirm before you go.
      </p>
    </div>
  );
}

export function RoomsView() {
  const { day, slot, setDay, setSlot, open, makeupRevision } = useDesk();
  const [viewMode, setViewMode] = useState<"radar" | "heatmap" | "browser">("radar");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"free" | "busy">("free");
  const [group, setGroup] = useState<"All" | RoomGroup>("All");
  const [span, setSpan] = useState<1 | 2>(1);
  const effectiveSpan: 1 | 2 = slot === 4 ? 1 : span;

  const [cancellations, setCancellations] = useState(() => getClassCancellations());
  const [makeupRev, setMakeupRev] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setCancellations(getClassCancellations());
    const handleMakeup = () => setMakeupRev((r) => r + 1);
    window.addEventListener("cui:class-cancellations-updated", handleUpdate);
    window.addEventListener("cui:makeup-classes-updated", handleMakeup);
    window.addEventListener("storage", handleUpdate);
    window.addEventListener("storage", handleMakeup);
    return () => {
      window.removeEventListener("cui:class-cancellations-updated", handleUpdate);
      window.removeEventListener("cui:makeup-classes-updated", handleMakeup);
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("storage", handleMakeup);
    };
  }, []);

  const occupied = useMemo(() => {
    const map = new Map<number, ReturnType<typeof at>>();
    for (const entry of [...at(day, slot), ...(effectiveSpan === 2 ? at(day, slot + 1) : [])]) {
      if (entry.room < 0) continue;
      // If cancelled, do not mark room as occupied
      if (isClassCancelled(entry.day, entry.slot, entry.teacher, entry.batch, entry.room)) {
        continue;
      }
      const list = map.get(entry.room);
      if (list) list.push(entry);
      else map.set(entry.room, [entry]);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, slot, effectiveSpan, cancellations, makeupRevision, makeupRev]);

  const needle = query.trim().toLowerCase();
  const matched = rooms
    .map((label, id) => ({ id, label }))
    .filter((room) => (group === "All" ? true : roomGroup(room.label) === group))
    .filter((room) => room.label.toLowerCase().includes(needle));

  const getUncancelledRoomClasses = (roomId: number) => {
    return forRoom(roomId).filter(
      (entry) =>
        !cancellations.some(
          (c) =>
            c.status === "active" &&
            c.day === entry.day &&
            c.slot === entry.slot &&
            c.room === roomId,
        ),
    );
  };

  const free = matched.filter((room) =>
    isFree(getUncancelledRoomClasses(room.id), day, slot, effectiveSpan),
  );
  const busy = matched.filter(
    (room) => !isFree(getUncancelledRoomClasses(room.id), day, slot, effectiveSpan),
  );

  return (
    <div className="page rooms-page">
      <div className="panel-head">
        <div>
          <p className="eyebrow">Find your space</p>
          <h1 className="page-title">Rooms</h1>
          <p className="quiet">Find an available room for study, group work, or lectures.</p>
        </div>
      </div>

      <div className="faculty-view-tabs tabs-3" role="tablist" aria-label="Rooms view mode">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === "radar"}
          className={viewMode === "radar" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setViewMode("radar")}
        >
          <Zap size={16} aria-hidden />
          <span className="tab-label-full">Live Free Rooms Radar</span>
          <span className="tab-label-short">Radar</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === "heatmap"}
          className={viewMode === "heatmap" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setViewMode("heatmap")}
        >
          <Flame size={16} aria-hidden />
          <span className="tab-label-full">Utilization Heatmap</span>
          <span className="tab-label-short">Heatmap</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === "browser"}
          className={viewMode === "browser" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setViewMode("browser")}
        >
          <Clock size={16} aria-hidden />
          <span className="tab-label-full">All Rooms Schedule Browser</span>
          <span className="tab-label-short">All Rooms</span>
        </button>
      </div>

      {viewMode === "radar" ? (
        <FreeRoomsRadar
          onSelectSlot={(d, s) => {
            setDay(d);
            setSlot(s);
            setViewMode("browser");
          }}
        />
      ) : viewMode === "heatmap" ? (
        <RoomUtilizationHeatmap />
      ) : (
        <>
          <DaySlotBar />
          {day === 2 && slot === 1 ? (
            <p className="note">
              Wednesday 10:00–11:30 is the activity slot. A few regular classes are still on the sheet,
              so free counts follow those listings.
            </p>
          ) : null}
          <label className="search">
            <Search size={18} aria-hidden />
            <input
              type="search"
              value={query}
              aria-label="Search rooms"
              placeholder="Search a room"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="chips room-type-filters" role="group" aria-label="Room type">
            {(["All", ...ROOM_GROUPS] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={group === item}
                className={group === item ? "chip on" : "chip"}
                onClick={() => setGroup(item)}
              >
                {item === "Lecture halls"
                  ? "Halls"
                  : item === "Lecture theatres"
                    ? "Theatres"
                    : item === "Classrooms"
                      ? "Classrooms"
                      : item === "Labs"
                        ? "Labs"
                        : "All"}
              </button>
            ))}
          </div>
          <Segment
            label="How long the room should be free"
            value={effectiveSpan === 2 ? "2" : "1"}
            onChange={(value) => setSpan(value === "2" ? 2 : 1)}
            options={[
              { value: "1", label: "This lecture" },
              { value: "2", label: "And the next", disabled: slot === 4 },
            ]}
          />
          <Segment
            label="Free or busy"
            value={mode}
            onChange={(value) => setMode(value === "busy" ? "busy" : "free")}
            options={[
              { value: "free", label: `Free ${free.length}` },
              { value: "busy", label: `Busy ${busy.length}` },
            ]}
          />
          {mode === "free" ? (
            free.length === 0 ? (
              <p className="quiet">No open room matches this filter.</p>
            ) : (
              ROOM_GROUPS.map((name) => {
                const list = free.filter((room) => roomGroup(room.label) === name);
                if (list.length === 0) return null;
                return (
                  <section key={name}>
                    <h2 className="group-label">
                      {name}
                      <span>{list.length}</span>
                    </h2>
                    <div className="tile-grid">
                      {list.map((room) => {
                        const isFreedByCancel = cancellations.some(
                          (c) => c.status === "active" && c.day === day && c.slot === slot && c.room === room.id,
                        );
                        return (
                          <button
                            key={room.id}
                            type="button"
                            className="tile tap"
                            onClick={() => open({ type: "room", id: room.id })}
                          >
                            <span className="room-icon">
                              <DoorOpen size={19} aria-hidden />
                            </span>
                            <span className="room-copy">
                              <b>{room.label}</b>
                              {isFreedByCancel ? (
                                <span className="room-freed-tag">
                                  <CheckCircle2 size={12} aria-hidden style={{ verticalAlign: "-2px", marginRight: 3 }} />
                                  Freed by Cancellation
                                </span>
                              ) : (
                                <span>
                                  Available this {effectiveSpan === 2 ? "and next lecture" : "lecture"}
                                </span>
                              )}
                            </span>
                            <ArrowUpRight size={16} className="card-arrow" aria-hidden />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )
          ) : busy.length === 0 ? (
            <p className="quiet">No busy room matches this filter.</p>
          ) : (
            <div className="stack">
              {busy.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  className="busy-row tap"
                  onClick={() => open({ type: "room", id: room.id })}
                >
                  <b>{room.label}</b>
                  <span>{summarize(occupied.get(room.id) ?? [])}</span>
                </button>
              ))}
            </div>
          )}
          <p className="fine">Availability follows the selected timetable slot. Confirm room access before you go.</p>
        </>
      )}
    </div>
  );
}

export function FacultyView() {
  const { day, slot, open, pinnedTeachers, makeupRevision } = useDesk();
  const [activeTab, setActiveTab] = useState<"directory" | "office-hours" | "schedule">("directory");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"free" | "busy">("free");
  const [sort, setSort] = useState<"az" | "light">("az");
  const [savedOnly, setSavedOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(18);
  const [cancelRevision, setCancelRevision] = useState(0);
  const [makeupRev, setMakeupRev] = useState(0);
  useEffect(() => {
    setVisibleCount(18);
  }, [query, mode, sort, savedOnly, day, slot]);
  useEffect(() => {
    const handleCancelUpdate = () => setCancelRevision((r) => r + 1);
    const handleMakeupUpdate = () => setMakeupRev((r) => r + 1);
    const handleStorage = () => {
      setCancelRevision((r) => r + 1);
      setMakeupRev((r) => r + 1);
    };
    window.addEventListener("cui:class-cancellations-updated", handleCancelUpdate);
    window.addEventListener("cui:makeup-classes-updated", handleMakeupUpdate);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("cui:class-cancellations-updated", handleCancelUpdate);
      window.removeEventListener("cui:makeup-classes-updated", handleMakeupUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);
  const needle = query.trim().toLowerCase();

  const occupied = useMemo(() => {
    const map = new Map<number, ReturnType<typeof at>>();
    for (const entry of at(day, slot)) {
      if (entry.teacher < 0) continue;
      if (isClassCancelled(entry.day, entry.slot, entry.teacher, entry.batch, entry.room)) {
        continue;
      }
      const list = map.get(entry.teacher);
      if (list) list.push(entry);
      else map.set(entry.teacher, [entry]);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, slot, cancelRevision, makeupRevision, makeupRev]);

  const order = (left: number, right: number) => {
    if (sort === "light") {
      const diff = teachingLoad(left) - teachingLoad(right);
      if (diff !== 0) return diff;
    }
    return teachers[left].localeCompare(teachers[right]);
  };

  const matched = teachers
    .map((label, id) => ({ id, label }))
    .filter((person) => !savedOnly || pinnedTeachers.includes(person.id))
    .filter((person) => {
      const email = getFacultyEmail(person.id, person.label);
      return (
        person.label.toLowerCase().includes(needle) ||
        (email && email.toLowerCase().includes(needle))
      );
    })
    .sort((a, b) => order(a.id, b.id));
  const free = matched.filter((person) => {
    const uncancelled = forTeacher(person.id).filter(
      (entry) => !isClassCancelled(entry.day, entry.slot, entry.teacher, entry.batch, entry.room),
    );
    return isFree(uncancelled, day, slot, 1);
  });
  const busy = matched.filter((person) => occupied.has(person.id));

  return (
    <div className="page faculty-page">
      <div className="panel-head">
        <div>
          <p className="eyebrow">Connect on campus</p>
          <h1 className="page-title">Faculty</h1>
          <p className="quiet">
            {activeTab === "directory"
              ? "Find faculty contact emails, departments, and offices."
              : activeTab === "office-hours"
              ? "Find free consultation slots and request office meetings with faculty."
              : "Explore teaching schedules and free lectures."}
          </p>
        </div>
      </div>

      <div className="faculty-view-tabs tabs-3" role="tablist" aria-label="Faculty view mode">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "directory"}
          className={activeTab === "directory" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setActiveTab("directory")}
        >
          <Mail size={16} aria-hidden />
          <span className="tab-label-full">Faculty Directory & Emails</span>
          <span className="tab-label-short">Directory</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "office-hours"}
          className={activeTab === "office-hours" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setActiveTab("office-hours")}
        >
          <Briefcase size={16} aria-hidden />
          <span className="tab-label-full">Office Hours & Consultation</span>
          <span className="tab-label-short">Office Hours</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "schedule"}
          className={activeTab === "schedule" ? "tab-btn tab-btn-active tap" : "tab-btn tap"}
          onClick={() => setActiveTab("schedule")}
        >
          <Clock size={16} aria-hidden />
          <span className="tab-label-full">Slot Availability</span>
          <span className="tab-label-short">Availability</span>
        </button>
      </div>

      {activeTab === "directory" ? (
        <FacultyDirectory />
      ) : activeTab === "office-hours" ? (
        <FacultyOfficeHours />
      ) : (
        <>
          <DaySlotBar />
          <label className="search">
            <Search size={18} aria-hidden />
            <input
              type="search"
              value={query}
              aria-label="Search faculty"
              placeholder="Search faculty by name or email"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="faculty-toolbar">
            <Segment
              label="Sort"
              value={sort}
              onChange={(value) => setSort(value === "light" ? "light" : "az")}
              options={[
                { value: "az", label: "A to Z" },
                { value: "light", label: "Lightest week" },
              ]}
            />
            <Segment
              label="Free or busy"
              value={mode}
              onChange={(value) => setMode(value === "busy" ? "busy" : "free")}
              options={[
                { value: "free", label: `Free ${free.length}` },
                { value: "busy", label: `Busy ${busy.length}` },
              ]}
            />
          </div>
          <div className="faculty-results-head">
            <p className="fine" role="status">
              Showing {Math.min(visibleCount, mode === "free" ? free.length : busy.length)} of {mode === "free" ? free.length : busy.length} faculty · {DAYS[day]}, {SLOTS[slot].label}
            </p>
            <button type="button" className={savedOnly ? "btn solid tap" : "btn tap"} aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>
              <Pin size={14} aria-hidden /> Saved only
            </button>
          </div>
          {mode === "free" ? (
            free.length === 0 ? (
              <p className="quiet">{savedOnly ? "No saved faculty match this slot and search. Save a teacher from their schedule, or turn off Saved only." : "No free faculty member matches this search."}</p>
            ) : (
              <div className="people">
                {free.slice(0, visibleCount).map((person) => {
                  const email = getFacultyEmail(person.id, person.label);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      className="person tap"
                      onClick={() => open({ type: "teacher", id: person.id })}
                    >
                      <span className="avatar" aria-hidden>
                        {initials(person.label)}
                      </span>
                      <span className="person-copy">
                        <b>{person.label}</b>
                        {email ? (
                          <span className="faculty-card-email-preview">{email}</span>
                        ) : null}
                        <span>
                          {teachingHours(person.id)} teaching hours / week
                          {pinnedTeachers.includes(person.id) ? " · Saved" : ""}
                        </span>
                      </span>
                      <span className="availability-tag">Free</span>
                    </button>
                  );
                })}
              </div>
            )
          ) : busy.length === 0 ? (
            <p className="quiet">Nobody matching this search is teaching right then.</p>
          ) : (
            <div className="stack">
              {busy.slice(0, visibleCount).map((person) => {
                const email = getFacultyEmail(person.id, person.label);
                return (
                  <button
                    key={person.id}
                    type="button"
                    className="busy-row tap"
                    onClick={() => open({ type: "teacher", id: person.id })}
                  >
                    <b>{person.label}</b>
                    {email ? (
                      <span className="fine quiet" style={{ display: "block" }}>{email}</span>
                    ) : null}
                    <span>{summarize(occupied.get(person.id) ?? [])}</span>
                  </button>
                );
              })}
            </div>
          )}
          {visibleCount < (mode === "free" ? free.length : busy.length) ? (
            <button type="button" className="btn tap faculty-show-more" onClick={() => setVisibleCount((count) => count + 18)}>
              Show more faculty ({(mode === "free" ? free.length : busy.length) - visibleCount} remaining)
            </button>
          ) : null}
          <p className="fine">Free means no scheduled class in this slot; contact the teacher to confirm availability.</p>
        </>
      )}
    </div>
  );
}

export function BatchesView() {
  const { batchId, setBatchId, day, setDay, clock, pinBatch, pinnedBatch, goBack } = useDesk();
  const [program, setProgram] = useState("All");
  const [isLiveSyncOpen, setIsLiveSyncOpen] = useState(false);
  const ids = batchesInProgram(program);
  const list = forBatch(batchId);

  useEffect(() => {
    const next = batchesInProgram(program);
    if (!next.includes(batchId)) setProgram("All");
  }, [program, batchId, setBatchId]);

  return (
    <div className="page batches-page">
      <div className="view-header-row mobile-only-flex">
        <button
          type="button"
          className="btn tap view-back-btn"
          onClick={() => goBack("today")}
          aria-label="Back to Timetable"
        >
          <ArrowLeft size={16} aria-hidden />
          <span>Back to Timetable</span>
        </button>
      </div>
      <p className="print-batch-title">{batches[batchId]} · Timetable from 5 October 2026</p>
      <div className="panel-head">
        <div>
          <p className="eyebrow">Plan your week</p>
          <h1 className="page-title">Batch schedules</h1>
          <p className="quiet">Your classes, from Monday to Friday.</p>
        </div>
        <button
          type="button"
          className="btn tap"
          aria-pressed={pinnedBatch === batchId}
          onClick={() => pinBatch(pinnedBatch === batchId ? null : batchId)}
        >
          <Pin size={16} aria-hidden />
          {pinnedBatch === batchId ? "Pinned" : "Pin"}
        </button>
      </div>
      <section className="batch-controls panel" aria-label="Choose your batch and day">
        <div className="chips" aria-label="Programme">
          {["All", ...programs].map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={program === item}
              className={program === item ? "chip on" : "chip"}
              onClick={() => {
                setProgram(item);
                const next = batchesInProgram(item);
                if (!next.includes(batchId) && next[0] !== undefined) setBatchId(next[0]);
              }}
            >
              {item.replace("BS(", "").replace(")", "")}
            </button>
          ))}
        </div>
        <div className="batch-selection">
          <label className="batch-picker stack">
            <span className="field-label">Batch</span>
            <select
              className="select"
              aria-label="Choose batch"
              value={ids.includes(batchId) ? batchId : (ids[0] ?? batchId)}
              onChange={(event) => setBatchId(Number(event.target.value))}
            >
              {(program === "All" ? programs : [program]).map((name) => (
                <optgroup key={name} label={name}>
                  {batchesInProgram(name).map((id) => (
                    <option key={id} value={id}>
                      {batches[id]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="batch-load stack">
            <p className="quiet">
              {batchLoad(batchId)} / {WEEK_CELLS} lecture slots scheduled
            </p>
            <Meter value={batchLoad(batchId)} />
          </div>
        </div>
        <DayPicker />
      </section>
      <WeekGrid
        list={list}
        onDayChange={setDay}
        focusDay={day}
        liveDay={clock.dayIndex}
        liveSlot={clock.liveSlot}
        caption={(entry) =>
          [
            entry.teacher >= 0 ? teachers[entry.teacher] : "",
            entry.room >= 0 ? rooms[entry.room] : "",
          ]
            .filter(Boolean)
            .join(" · ")
        }
      />
      <section className="daily-summary stack">
        <h2 className="section-title">
          {DAYS[day]} · {batches[batchId]}
        </h2>
        <ClassList list={list} day={day} who="batch" />
      </section>
      <div className="row-actions noprint">
        <ExportScheduleImage title={batches[batchId]} list={list} />
        <CopySchedule key={batchId} title={batches[batchId]} list={list} />
        <button
          type="button"
          className="btn tap"
          onClick={() => setIsLiveSyncOpen(true)}
          title="Subscribe to this batch schedule via Live WebCal"
          style={{ borderColor: "var(--c-emerald, #10b981)", color: "var(--c-emerald, #10b981)", fontWeight: 600 }}
        >
          <Radio size={16} aria-hidden className="animate-pulse" />
          <span>LiveSync Feed</span>
        </button>
        <button type="button" className="btn tap" onClick={() => window.print()}>
          <Printer size={16} aria-hidden />
          Print
        </button>
      </div>

      <LiveSyncModal
        isOpen={isLiveSyncOpen}
        onClose={() => setIsLiveSyncOpen(false)}
        initialBatch={batches[batchId]}
      />
    </div>
  );
}

function HitGroup({
  title,
  hits,
  onOpen,
}: {
  title: string;
  hits: { id: number; label: string }[];
  onOpen: (id: number) => void;
}) {
  if (hits.length === 0) return null;
  return (
    <section className="stack">
      <h2 className="group-label">
        {title}
        <span>{hits.length} matches</span>
      </h2>
      {hits.map((hit) => {
        const email = title === "Faculty" ? getFacultyEmail(hit.id, hit.label) : null;
        return (
          <button
            key={`${title}-${hit.id}`}
            type="button"
            className="hit tap"
            onClick={() => onOpen(hit.id)}
          >
            <div className="hit-text">
              <span>{hit.label}</span>
              {email ? <small className="hit-email-subtitle">{email}</small> : null}
            </div>
            {title === "Subjects" ? <small>{forSubject(hit.id).length} offerings</small> : null}
          </button>
        );
      })}
    </section>
  );
}

export function FindView() {
  const { open, setView, setBatchId, pinnedBatch, day, slot, goBack, makeupRevision } = useDesk();
  const [query, setQuery] = useState("");
  const [meet, setMeet] = useState<"teachers" | "batch">("batch");
  const [left, setLeft] = useState<string>(() => {
    if (pinnedBatch !== null) return String(pinnedBatch);
    const student = getActiveStudentSession();
    if (student?.profile?.defaultBatch) {
      const idx = batches.indexOf(student.profile.defaultBatch);
      if (idx >= 0) return String(idx);
    }
    return "";
  });
  const [right, setRight] = useState("");
  const [matcherViewMode, setMatcherViewMode] = useState<"matrix" | "cards">("matrix");
  const [filterOnlyFree, setFilterOnlyFree] = useState(false);
  const [selectedSlotDetails, setSelectedSlotDetails] = useState<SlotComparisonResult | null>(null);
  const [roomCategoryFilter, setRoomCategoryFilter] = useState<"all" | "labs" | "lts" | "crs">("all");
  const [copiedSlotNotice, setCopiedSlotNotice] = useState(false);
  const [cancelRevision, setCancelRevision] = useState(0);
  const hits = searchCatalog(query);

  useEffect(() => {
    const handleUpdate = () => setCancelRevision((r) => r + 1);
    window.addEventListener("cui:class-cancellations-updated", handleUpdate);
    window.addEventListener("cui:makeup-classes-updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("cui:class-cancellations-updated", handleUpdate);
      window.removeEventListener("cui:makeup-classes-updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const leftId = left === "" ? -1 : Number(left);
  const rightId = right === "" ? -1 : Number(right);
  const ready = leftId >= 0 && rightId >= 0 && (meet === "batch" || leftId !== rightId);

  const comparison = useMemo(() => {
    if (!ready) return null;
    if (meet === "batch") {
      // rightId is teacher, leftId is batch
      return computeScheduleOverlap(rightId, leftId);
    } else {
      // leftId is teacher1, rightId is teacher2
      return computeTwoTeachersScheduleOverlap(leftId, rightId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, meet, leftId, rightId, makeupRevision, cancelRevision]);

  const allMutualFreeSlots = useMemo(() => {
    if (!comparison) return [];
    const list: SlotComparisonResult[] = [];
    for (let d = 0; d < 5; d++) {
      for (let s = 0; s < 5; s++) {
        const item = comparison.matrix[d][s];
        if (item.isBothFree) {
          list.push(item);
        }
      }
    }
    return list;
  }, [comparison]);

  const leftName = meet === "batch" ? (batches[leftId] || "Batch") : (teachers[leftId] || "Teacher 1");
  const rightName = teachers[rightId] || "Teacher 2";

  const generateStudentNoticeText = (
    slotItem: SlotComparisonResult,
    party1Name: string,
    party2Name: string,
  ) => {
    const dayName = DAYS[slotItem.day];
    const slotInfo = SLOTS[slotItem.slot];

    const freeLabs = slotItem.freeRooms.filter((r) => r.group === "Labs").map((r) => r.name);
    const freeLTs = slotItem.freeRooms.filter((r) => r.group === "Lecture theatres").map((r) => r.name);
    const freeCRs = slotItem.freeRooms.filter((r) => r.group === "Classrooms" || r.group === "Lecture halls").map((r) => r.name);

    let text = `📢 *CUI Attock Mutual Free Slot & Vacant Venues*\n\n`;
    if (meet === "batch") {
      text += `• *Class/Batch:* ${party1Name}\n• *Instructor:* ${party2Name}\n`;
    } else {
      text += `• *Faculty 1:* ${party1Name}\n• *Faculty 2:* ${party2Name}\n`;
    }
    text += `• *Day & Time:* ${dayName}, ${slotInfo.start} - ${slotInfo.end} (${slotInfo.label})\n`;
    text += `• *Total Unoccupied Venues:* ${slotItem.freeRooms.length} rooms free\n`;

    if (freeLabs.length > 0) {
      text += `  🧪 *Free Labs (${freeLabs.length}):* ${freeLabs.slice(0, 6).join(", ")}${freeLabs.length > 6 ? "..." : ""}\n`;
    }
    if (freeLTs.length > 0) {
      text += `  🏛️ *Free Lecture Theatres (${freeLTs.length}):* ${freeLTs.join(", ")}\n`;
    }
    if (freeCRs.length > 0) {
      text += `  🏫 *Free Classrooms (${freeCRs.length}):* ${freeCRs.slice(0, 6).join(", ")}${freeCRs.length > 6 ? "..." : ""}\n`;
    }
    text += `\nShared via FORTIS Timetable App (COMSATS University Islamabad, Attock Campus)`;
    return text;
  };

  const handleCopyNotice = (slotItem: SlotComparisonResult) => {
    const text = generateStudentNoticeText(slotItem, leftName, rightName);
    navigator.clipboard.writeText(text);
    setCopiedSlotNotice(true);
    setTimeout(() => setCopiedSlotNotice(false), 2500);
  };

  return (
    <div className="page search-page">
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
          aria-label="Close Search"
          title="Close search and return to timetable"
        >
          <X size={18} aria-hidden />
        </button>
      </div>

      <div className="panel-head">
        <div>
          <p className="eyebrow">Everything on the timetable</p>
          <h1 className="page-title">Search & meet</h1>
          <p className="quiet">Find a class, free consultation slot, or vacant classrooms & labs.</p>
        </div>
      </div>
      <label className="search">
        <Search size={18} aria-hidden />
        <input
          type="search"
          value={query}
          aria-label="Search subjects, faculty, rooms, or batches"
          placeholder="Subject, teacher, room, or batch"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {query.trim() ? (
        <div className="stack">
          <HitGroup
            title="Batches"
            hits={hits.batches}
            onOpen={(id) => {
              setBatchId(id);
              setView("batches");
            }}
          />
          <HitGroup
            title="Faculty"
            hits={hits.teachers}
            onOpen={(id) => open({ type: "teacher", id })}
          />
          <HitGroup title="Rooms" hits={hits.rooms} onOpen={(id) => open({ type: "room", id })} />
          <HitGroup
            title="Subjects"
            hits={hits.subjects}
            onOpen={(id) => open({ type: "subject", id })}
          />
          {hits.batches.length + hits.teachers.length + hits.rooms.length + hits.subjects.length ===
          0 ? (
            <p className="quiet">Nothing on the sheet matches that.</p>
          ) : null}
        </div>
      ) : (
        <section className="panel stack">
          <h2>When are they both free?</h2>
          <p className="quiet">
            Pick a batch and teacher (or two teachers) to discover mutual free slots and real-time vacant classrooms, computer labs, and lecture theatres.
          </p>
          <Segment
            label="Who to compare"
            value={meet}
            onChange={(value) => {
              const nextMeet = value === "batch" ? "batch" : "teachers";
              setMeet(nextMeet);
              if (nextMeet === "batch") {
                if (pinnedBatch !== null) setLeft(String(pinnedBatch));
                else {
                  const student = getActiveStudentSession();
                  if (student?.profile?.defaultBatch) {
                    const idx = batches.indexOf(student.profile.defaultBatch);
                    setLeft(idx >= 0 ? String(idx) : "");
                  } else {
                    setLeft("");
                  }
                }
              } else {
                setLeft("");
              }
              setRight("");
              setSelectedSlotDetails(null);
            }}
            options={[
              { value: "batch", label: "Batch and teacher" },
              { value: "teachers", label: "Two teachers" },
            ]}
          />
          <label className="stack">
            <span className="quiet">{meet === "batch" ? "Batch" : "First teacher"}</span>
            <select
              className="select"
              value={left}
              onChange={(event) => {
                setLeft(event.target.value);
                setSelectedSlotDetails(null);
              }}
            >
              <option value="">Choose</option>
              {meet === "batch"
                ? batches.map((label, id) => (
                    <option key={label} value={id}>
                      {label}
                    </option>
                  ))
                : teachers.map((label, id) => (
                    <option key={label} value={id}>
                      {label}
                    </option>
                  ))}
            </select>
          </label>
          <label className="stack">
            <span className="quiet">{meet === "batch" ? "Teacher" : "Second teacher"}</span>
            <select
              className="select"
              value={right}
              onChange={(event) => {
                setRight(event.target.value);
                setSelectedSlotDetails(null);
              }}
            >
              <option value="">Choose</option>
              {teachers.map((label, id) => (
                <option key={label} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {ready && comparison && (
            <div className="matcher-results-block stack" style={{ gap: "1.25rem", marginTop: "1rem" }}>
              {/* Overlap Summary Pill */}
              <div className="matcher-summary-pill">
                <CheckCircle2 size={18} color="#10b981" />
                <span>
                  Matching <strong>{leftName}</strong> with <strong>{rightName}</strong>:{" "}
                  <strong>{comparison.bothFreeSlotsCount} Mutual Free Slots</strong> found with unoccupied classrooms, labs, and theatres available!
                </span>
              </div>

              {/* Filter only free & view mode switcher */}
              <div className="matcher-layout-switcher">
                <div className="switcher-tabs">
                  <button
                    type="button"
                    className={`switcher-tab ${matcherViewMode === "matrix" ? "active" : ""}`}
                    onClick={() => setMatcherViewMode("matrix")}
                  >
                    <Table size={14} />
                    <span>5x5 Matrix Grid</span>
                  </button>
                  <button
                    type="button"
                    className={`switcher-tab ${matcherViewMode === "cards" ? "active" : ""}`}
                    onClick={() => setMatcherViewMode("cards")}
                  >
                    <Sparkles size={14} />
                    <span>Quick Free Slots ({allMutualFreeSlots.length})</span>
                  </button>
                </div>

                <label className="filter-free-label" style={{ marginLeft: "auto" }}>
                  <input
                    type="checkbox"
                    checked={filterOnlyFree}
                    onChange={(e) => setFilterOnlyFree(e.target.checked)}
                  />
                  <span>Only show mutual free slots</span>
                </label>
              </div>

              {/* MODE A: 5x5 Matrix Grid */}
              {matcherViewMode === "matrix" && (
                <div className="matcher-matrix-scroll-wrapper">
                  <div className="matcher-matrix-grid">
                    <div className="matrix-header-cell time-corner">Day / Time</div>
                    {SLOTS.map((s) => (
                      <div key={s.label} className="matrix-header-cell slot-col">
                        <strong>{s.label}</strong>
                        <span className="slot-hours">{s.start} - {s.end}</span>
                      </div>
                    ))}

                    {DAYS.map((dayName, dayIdx) => (
                      <div key={dayName} className="matrix-row-group">
                        <div className="matrix-day-cell">
                          <span className="day-name-full">{dayName}</span>
                          <span className="day-name-short">{DAY_SHORT[dayIdx]}</span>
                        </div>

                        {comparison.matrix[dayIdx].map((cell) => {
                          const isBothFree = cell.isBothFree;
                          const isSelected =
                            selectedSlotDetails?.day === cell.day &&
                            selectedSlotDetails?.slot === cell.slot;

                          if (filterOnlyFree && !isBothFree) {
                            return (
                              <div key={cell.slot} className="matrix-cell muted-slot">
                                <span className="fine quiet">Occupied</span>
                              </div>
                            );
                          }

                          return (
                            <button
                              key={cell.slot}
                              type="button"
                              onClick={() => {
                                setSelectedSlotDetails(cell);
                                setRoomCategoryFilter("all");
                              }}
                              className={`matrix-cell ${isBothFree ? "free-match" : "busy-slot"} ${isSelected ? "selected" : ""}`}
                            >
                              {isBothFree ? (
                                <div className="cell-free-content">
                                  <span className="match-tag">
                                    <CheckCircle2 size={12} />
                                    BOTH FREE
                                  </span>
                                  <div className="free-rooms-pill">
                                    <DoorOpen size={11} />
                                    <span>{cell.freeRooms.length} Rooms Free</span>
                                  </div>
                                  {cell.freeLabsCount > 0 && (
                                    <span className="labs-available-pill">
                                      <FlaskConical size={11} aria-hidden /> {cell.freeLabsCount} Labs Free
                                    </span>
                                  )}
                                  {cell.freeLTsCount > 0 && (
                                    <span className="lts-count-chip" style={{ fontSize: "0.68rem", padding: "0.1rem 0.4rem" }}>
                                      <Landmark size={11} aria-hidden /> {cell.freeLTsCount} LTs Free
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="cell-busy-content">
                                  <span className="busy-tag">
                                    <XCircle size={11} />
                                    BUSY
                                  </span>
                                  {!cell.isTeacherFree && cell.teacherEntry && (
                                    <div className="busy-reason teacher">
                                      <strong>{meet === "batch" ? "Teacher:" : "Teacher 1:"}</strong> {cell.teacherEntry.batch} ({cell.teacherEntry.room})
                                    </div>
                                  )}
                                  {!cell.isBatchFree && cell.batchEntry && (
                                    <div className="busy-reason batch">
                                      <strong>{meet === "batch" ? "Batch:" : "Teacher 2:"}</strong> {cell.batchEntry.subject} ({cell.batchEntry.room})
                                    </div>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* MODE B: Quick Free Slots Cards */}
              {matcherViewMode === "cards" && (
                <div className="quick-free-slots-list">
                  {allMutualFreeSlots.length === 0 ? (
                    <div className="empty-state stack">
                      <XCircle size={32} aria-hidden />
                      <h3>No Mutual Free Slots Found</h3>
                      <p className="quiet">
                        Every scheduled slot throughout the week is occupied by either {leftName} or {rightName}.
                      </p>
                    </div>
                  ) : (
                    <div className="free-slots-cards-grid">
                      {allMutualFreeSlots.map((slotItem) => {
                        const dayName = DAYS[slotItem.day];
                        const slotInfo = SLOTS[slotItem.slot];
                        const isSelected =
                          selectedSlotDetails?.day === slotItem.day &&
                          selectedSlotDetails?.slot === slotItem.slot;

                        return (
                          <div
                            key={`${slotItem.day}-${slotItem.slot}`}
                            className={`free-slot-card ${isSelected ? "selected" : ""}`}
                          >
                            <div className="slot-card-top">
                              <span className="slot-card-day">{dayName}</span>
                              <span className="slot-card-time">
                                {slotInfo.label} ({slotInfo.start} - {slotInfo.end})
                              </span>
                            </div>

                            <div className="slot-card-venues-info">
                              <span className="venues-count-chip">
                                <DoorOpen size={13} />
                                <strong>{slotItem.freeRooms.length}</strong> Rooms Vacant
                              </span>
                              {slotItem.freeLabsCount > 0 && (
                                <span className="labs-count-chip">
                                  <FlaskConical size={13} aria-hidden /> <strong>{slotItem.freeLabsCount}</strong> Labs Free
                                </span>
                              )}
                              {slotItem.freeLTsCount > 0 && (
                                <span className="lts-count-chip">
                                  <Landmark size={13} aria-hidden /> <strong>{slotItem.freeLTsCount}</strong> LTs Free
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              className="btn solid sm tap select-slot-btn"
                              onClick={() => {
                                setSelectedSlotDetails(slotItem);
                                setRoomCategoryFilter("all");
                              }}
                            >
                              <Sparkles size={13} />
                              <span>{isSelected ? "Inspecting Vacant Venues" : "View Free Venues"}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Selected Free Slot Venue Discovery Drawer (Read-Only) */}
              {selectedSlotDetails && (
                <div className="slot-discovery-drawer">
                  <div className="discovery-header">
                    <div className="discovery-title">
                      <Sparkles size={22} color="#10b981" />
                      <div>
                        <h3>
                          {DAYS[selectedSlotDetails.day]} • {SLOTS[selectedSlotDetails.slot].label} (
                          {SLOTS[selectedSlotDetails.slot].start} - {SLOTS[selectedSlotDetails.slot].end})
                        </h3>
                        <p>
                          {selectedSlotDetails.isBothFree
                            ? `🎉 Both ${leftName} and ${rightName} are free! Explore available classrooms, computer labs, and lecture theatres below.`
                            : `One or both parties are occupied in this slot.`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="close-drawer-btn"
                      onClick={() => setSelectedSlotDetails(null)}
                    >
                      ✕ Close
                    </button>
                  </div>

                  {selectedSlotDetails.isBothFree && (
                    <div className="discovery-content stack">
                      {/* Category Filter Pills */}
                      <div className="room-category-counters">
                        <button
                          type="button"
                          className={`counter-filter-btn ${roomCategoryFilter === "all" ? "active" : ""}`}
                          onClick={() => setRoomCategoryFilter("all")}
                        >
                          All Venues ({selectedSlotDetails.freeRooms.length})
                        </button>
                        <button
                          type="button"
                          className={`counter-filter-btn labs ${roomCategoryFilter === "labs" ? "active" : ""}`}
                          onClick={() => setRoomCategoryFilter("labs")}
                        >
                          <FlaskConical size={13} aria-hidden /> Labs ({selectedSlotDetails.freeLabsCount})
                        </button>
                        <button
                          type="button"
                          className={`counter-filter-btn lts ${roomCategoryFilter === "lts" ? "active" : ""}`}
                          onClick={() => setRoomCategoryFilter("lts")}
                        >
                          <Landmark size={13} aria-hidden /> LTs ({selectedSlotDetails.freeLTsCount})
                        </button>
                        <button
                          type="button"
                          className={`counter-filter-btn crs ${roomCategoryFilter === "crs" ? "active" : ""}`}
                          onClick={() => setRoomCategoryFilter("crs")}
                        >
                          <School size={13} aria-hidden /> Classrooms ({selectedSlotDetails.freeCRsCount})
                        </button>
                      </div>

                      {/* List of Available Free Venues (Read-Only) */}
                      <div className="free-venues-grid">
                        {selectedSlotDetails.freeRooms
                          .filter((r) => {
                            if (roomCategoryFilter === "labs") return r.group === "Labs";
                            if (roomCategoryFilter === "lts") return r.group === "Lecture theatres";
                            if (roomCategoryFilter === "crs")
                              return r.group === "Classrooms" || r.group === "Lecture halls";
                            return true;
                          })
                          .map((r) => {
                            const cardType =
                              r.group === "Labs" ? "lab" : r.group === "Lecture theatres" ? "lt" : "room";
                            return (
                              <div key={r.id} className={`venue-card ${cardType}`}>
                                <div className="venue-info">
                                  <span className="venue-group-tag">
                                    {r.group === "Labs" ? <FlaskConical size={11} aria-hidden /> : r.group === "Lecture theatres" ? <Landmark size={11} aria-hidden /> : <School size={11} aria-hidden />}
                                    {r.group}
                                  </span>
                                  <span className="venue-name">{r.name}</span>
                                </div>

                                <div className="venue-actions-row">
                                  <button
                                    type="button"
                                    className="btn sm tap view-room-sched-btn"
                                    onClick={() => open({ type: "room", id: r.id })}
                                    title={`View ${r.name} schedule`}
                                  >
                                    <DoorOpen size={13} />
                                    <span>View Timetable</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>

                      {/* Student Sharing & Notice Action Row */}
                      <div className="venue-actions-row" style={{ marginTop: "0.85rem", paddingTop: "0.85rem", borderTop: "1px dashed var(--c-line)" }}>
                        <button
                          type="button"
                          className="btn tap copy-venue-btn"
                          onClick={() => handleCopyNotice(selectedSlotDetails)}
                          title="Copy mutual free slot and vacant venues text"
                        >
                          {copiedSlotNotice ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                          <span>{copiedSlotNotice ? "Copied Details to Clipboard!" : "Copy Free Slot & Venues for WhatsApp / CR"}</span>
                        </button>

                        <a
                          href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                            generateStudentNoticeText(selectedSlotDetails, leftName, rightName)
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="whatsapp-share-pill"
                          title="Share this mutual free slot on WhatsApp"
                        >
                          <Share2 size={13} />
                          <span>Share on WhatsApp</span>
                        </a>
                      </div>

                      {/* Read-Only Notice - Enforcing No Booking For Students */}
                      <div className="student-readonly-notice">
                        <ShieldCheck size={18} color="var(--c-accent)" />
                        <span>
                          <strong>Live Campus Vacancy (Read-Only):</strong> Free classrooms, labs, and lecture theatres are displayed live. Room reservations and makeup class scheduling can only be initiated by authorized faculty members.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
