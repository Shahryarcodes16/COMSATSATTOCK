import { useState, useMemo } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useDesk } from "@/components/timetable/context";
import {
  HEC_SCHEDULE,
  getHecSessionTimeInfo,
  isDatesheetActive,
  downloadHecIcsFile,
} from "@/lib/datesheet";

export function DatesheetView() {
  const { now, goBack } = useDesk();

  // HEC Schedule Filters
  const [hecBatchFilter, setHecBatchFilter] = useState<"all" | "CS-7" | "AI-7" | "SE-7">("all");
  const [hecSearch, setHecSearch] = useState<string>("");

  const handleDownloadHecIcs = () => {
    downloadHecIcsFile("cui-hec-competency-schedule.ics");
  };

  // Filter HEC Sessions
  const displayedHecSessions = useMemo(() => {
    const needle = hecSearch.trim().toLowerCase();
    return HEC_SCHEDULE.sessions.filter((session) => {
      if (hecBatchFilter !== "all" && session.targetBatch !== hecBatchFilter) return false;
      if (needle) {
        const matchBatch = session.targetBatch.toLowerCase().includes(needle);
        const matchFull = (session.batchFull || "").toLowerCase().includes(needle);
        const matchAliases = (session.batchAliases || []).some((a) => a.toLowerCase().includes(needle));
        const matchDate = session.date.includes(needle);
        const matchDay = session.day.toLowerCase().includes(needle);
        const matchTitle = session.title.toLowerCase().includes(needle);
        const matchInst = session.instructor.toLowerCase().includes(needle);
        const matchVenue = session.venue.toLowerCase().includes(needle);
        const matchDesc = session.description.toLowerCase().includes(needle);
        if (
          !matchBatch &&
          !matchFull &&
          !matchAliases &&
          !matchDate &&
          !matchDay &&
          !matchTitle &&
          !matchInst &&
          !matchVenue &&
          !matchDesc
        ) {
          return false;
        }
      }
      return true;
    });
  }, [hecBatchFilter, hecSearch]);

  const active = isDatesheetActive(now || new Date());

  if (!active) {
    return (
      <div className="page datesheet-page stack">
        <div className="empty-state stack">
          <CheckCircle2 size={36} color="#16a34a" aria-hidden />
          <h2>Schedule Concluded</h2>
          <p className="quiet">
            HEC Competency Tests have concluded. Regular semester classes are now in progress.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page datesheet-page stack">
      {/* Top Back & Cross Action Bar */}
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
          aria-label="Close Date Sheet"
          title="Close Date Sheet and return to timetable"
        >
          <X size={18} aria-hidden />
        </button>
      </div>

      <div className="hec-view-container stack">
        {/* Header Banner */}
        <div className="datesheet-hero hec-hero">
          <div className="datesheet-hero-head">
            <h1 className="page-title">HEC Competency Test</h1>
            <p className="quiet">
              Weekly mock examinations to prepare undergraduate students for the HEC Competency Test.
            </p>
          </div>

          {/* Weekly Structure Overview */}
          <div className="hec-weekly-schedule-grid">
            <div className="hec-schedule-rule-card test-rule batch-cs7">
              <div className="hec-rule-header">
                <span className="hec-type-pill test">📝 Test · CS-7</span>
                <span className="hec-rule-day">Every Tuesday</span>
              </div>
              <div className="hec-rule-time">
                <Clock size={15} aria-hidden />
                <b>10:00 AM – 11:30 AM</b>
              </div>
              <div className="hec-rule-venue">
                <MapPin size={14} aria-hidden />
                <span>Venue: <b>Lab 2 &amp; Lab 4</b></span>
              </div>
              <div className="hec-rule-teacher">
                <UserCheck size={14} aria-hidden />
                <span>Invigilators: <b>Dr Fahad &amp; Mr. Waseem</b></span>
              </div>
            </div>

            <div className="hec-schedule-rule-card test-rule batch-ai7">
              <div className="hec-rule-header">
                <span className="hec-type-pill test">📝 Test · AI-7</span>
                <span className="hec-rule-day">Every Wednesday</span>
              </div>
              <div className="hec-rule-time">
                <Clock size={15} aria-hidden />
                <b>11:30 AM – 1:15 PM</b>
              </div>
              <div className="hec-rule-venue">
                <MapPin size={14} aria-hidden />
                <span>Venue: <b>Lab 3</b></span>
              </div>
              <div className="hec-rule-teacher">
                <UserCheck size={14} aria-hidden />
                <span>Instructor: <b>Mr. Umar Zia</b></span>
              </div>
            </div>

            <div className="hec-schedule-rule-card test-rule batch-se7">
              <div className="hec-rule-header">
                <span className="hec-type-pill test">📝 Test · SE-7</span>
                <span className="hec-rule-day">Every Thursday</span>
              </div>
              <div className="hec-rule-time">
                <Clock size={15} aria-hidden />
                <b>11:30 AM – 1:15 PM</b>
              </div>
              <div className="hec-rule-venue">
                <MapPin size={14} aria-hidden />
                <span>Venue: <b>Lab 3</b></span>
              </div>
              <div className="hec-rule-teacher">
                <UserCheck size={14} aria-hidden />
                <span>Instructors: <b>Ms Noor / Ms Munazza</b></span>
              </div>
            </div>
          </div>
        </div>

        {/* Filters and Search Bar */}
        <div className="panel hec-controls-card">
          <div className="hec-filter-row">
            <div className="hec-select-group">
              <label htmlFor="hec-batch-select" className="hec-filter-label">
                Filter by Batch
              </label>
              <select
                id="hec-batch-select"
                className="hec-batch-select"
                value={hecBatchFilter}
                onChange={(e) => setHecBatchFilter(e.target.value as "all" | "CS-7" | "AI-7" | "SE-7")}
              >
                <option value="all">All Batches (CS-7, SE-7, AI-7)</option>
                <option value="CS-7">CS-7 · Tuesdays (Labs 2 &amp; 4)</option>
                <option value="SE-7">SE-7 · Thursdays (Lab 3)</option>
                <option value="AI-7">AI-7 · Wednesdays (Lab 3)</option>
              </select>
            </div>

            <label className="search hec-search-box">
              <Search size={17} aria-hidden />
              <input
                type="search"
                placeholder="Search date, week, or supervisor..."
                value={hecSearch}
                onChange={(e) => setHecSearch(e.target.value)}
                aria-label="Search HEC Competency Test sessions"
              />
              {hecSearch && (
                <button
                  type="button"
                  className="icon-btn xs"
                  onClick={() => setHecSearch("")}
                  aria-label="Clear Search"
                >
                  <X size={14} />
                </button>
              )}
            </label>

            <button
              type="button"
              className="btn tap hec-export-btn"
              onClick={handleDownloadHecIcs}
              title="Download official iCalendar (.ics) for HEC tests"
            >
              <Download size={15} aria-hidden />
              <span>Export Calendar</span>
            </button>
          </div>
        </div>

        {/* Sessions Count Subheader */}
        <div className="datesheet-summary-strip">
          <div className="datesheet-summary-stat">
            <Users size={16} aria-hidden />
            <span>
              Showing <b>{displayedHecSessions.length}</b> scheduled test session{displayedHecSessions.length === 1 ? "" : "s"}
            </span>
          </div>
          <span className="hec-time-range-tag">24 Nov 2026 – 21 Jan 2027</span>
        </div>

        {/* HEC Session Cards Grid */}
        <div className="datesheet-cards-grid">
          {displayedHecSessions.length === 0 ? (
            <div className="empty-state stack" style={{ gridColumn: "1 / -1", padding: "3rem 1rem" }}>
              <Calendar size={36} color="#64748b" aria-hidden />
              <h3>No Sessions Found</h3>
              <p className="quiet">No competency test sessions match the current batch filter or search term.</p>
              <button
                type="button"
                className="btn tap"
                onClick={() => {
                  setHecBatchFilter("all");
                  setHecSearch("");
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            displayedHecSessions.map((session) => {
              const timeInfo = getHecSessionTimeInfo(session, now || new Date());
              return (
                <div
                  key={session.id}
                  className={`datesheet-card hec-session-card ${timeInfo.status === "completed" ? "completed" : ""} ${
                    timeInfo.status === "today" ? "today-paper" : ""
                  } ${timeInfo.status === "in_progress" ? "live-paper" : ""}`}
                >
                  <div className="datesheet-card-top">
                    <div className="datesheet-date-badge">
                      <span className="datesheet-day">{session.day}</span>
                      <span className="datesheet-date">{session.date}</span>
                    </div>

                    <div className="datesheet-status-pill-wrap">
                      <span
                        className={`datesheet-status-pill ${
                          timeInfo.status === "today"
                            ? "today"
                            : timeInfo.status === "in_progress"
                              ? "live"
                              : timeInfo.status === "completed"
                                ? "done"
                                : "upcoming"
                        }`}
                      >
                        {timeInfo.badgeLabel}
                      </span>
                    </div>
                  </div>

                  <div className="datesheet-course-info">
                    <span className="fine quiet" style={{ fontWeight: 600 }}>
                      {session.week} · {session.time} · <b>{session.batchFull}</b>
                    </span>
                    <h3 className="datesheet-course-title" style={{ marginTop: 2, marginBottom: 4 }}>
                      {session.title}
                    </h3>
                    <p className="fine quiet" style={{ margin: 0 }}>
                      {session.description}
                    </p>
                  </div>

                  <div className="datesheet-room-strip" style={{ marginTop: "auto" }}>
                    <div className="datesheet-room-badge" title="Lab Venue">
                      <MapPin size={14} aria-hidden />
                      <span>Venue: <b>{session.venue}</b></span>
                    </div>

                    <div className="datesheet-instructor-badge" title="Supervising Faculty">
                      <UserCheck size={14} aria-hidden />
                      <span>Faculty: <b>{session.instructor}</b></span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
