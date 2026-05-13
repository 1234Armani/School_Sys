import { useState, useEffect, useCallback } from "react";
import Toast from "../components/Toast";
import API_BASE from "../config";

const DEFAULT_SCALE = [
  { grade: "A", min_score: 80 },
  { grade: "B", min_score: 65 },
  { grade: "C", min_score: 50 },
  { grade: "D", min_score: 40 },
  { grade: "F", min_score: 0  },
];

const GRADE_COLORS = {
  A: { text: "#4ade80", bg: "rgba(74,222,128,0.08)",   border: "rgba(74,222,128,0.25)" },
  B: { text: "#60a5fa", bg: "rgba(96,165,250,0.08)",   border: "rgba(96,165,250,0.25)" },
  C: { text: "#fbbf24", bg: "rgba(251,191,36,0.08)",   border: "rgba(251,191,36,0.25)" },
  D: { text: "#c084fc", bg: "rgba(192,132,252,0.08)",  border: "rgba(192,132,252,0.25)" },
  F: { text: "#f87171", bg: "rgba(248,113,113,0.08)",  border: "rgba(248,113,113,0.25)" },
};

function resolveGrade(score, scale) {
  const sorted = [...(scale || DEFAULT_SCALE)].sort((a, b) => b.min_score - a.min_score);
  for (const entry of sorted) {
    if (score >= entry.min_score) return entry.grade;
  }
  return "F";
}

function gradeColor(grade) {
  return GRADE_COLORS[grade] || GRADE_COLORS.F;
}

function roundHalfUp(n) {
  return Math.floor(n + 0.5);
}

const draftKey = (term, assignment) =>
  `draft_${term}_${assignment?.class || assignment?.class_name}_${assignment?.subject}`;

export default function TeacherDashboard() {
  const [assignments, setAssignments] = useState([]);
  const [selected, setSelected]       = useState(null);
  const [students, setStudents]       = useState([]);
  const [term, setTerm]               = useState("Term 1");
  const [loading, setLoading]         = useState(false);
  const [submitting, setSubmitting]   = useState(false);
  const [toast, setToast]             = useState(null);
  const [toastType, setToastType]     = useState("success");
  const [submitDone, setSubmitDone]   = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [scale, setScale]             = useState(DEFAULT_SCALE);
  const [showPwModal, setShowPwModal] = useState(false);
  const [pwForm, setPwForm]           = useState({ current: "", next: "", confirm: "" });
  const [pwError, setPwError]         = useState("");
  const [pwLoading, setPwLoading]     = useState(false);

  const token = localStorage.getItem("token");

  const showToast = useCallback((msg, type = "success") => {
    setToastType(type);
    setToast(msg);
  }, []);

  // Fetch grading scale once
  useEffect(() => {
    fetch(`${API_BASE}/grading-scale`)
      .then((r) => r.json())
      .then((d) => { if (d.scale?.length) setScale(d.scale); })
      .catch(() => {});
  }, []);

  const fetchAssignments = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/teachers/assignments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAssignments(data.assignments || []);
    } catch { showToast("Could not load assignments. Please refresh.", "error"); }
  }, [token, showToast]);

  useEffect(() => { fetchAssignments(); }, [fetchAssignments]);

  const fetchStudents = async (assignment) => {
    setLoading(true);
    setSelected(assignment);
    setStudents([]);
    setSubmitDone(false);
    setDraftRestored(false);
    try {
      const res = await fetch(
        `${API_BASE}/teachers/students/template?term=${encodeURIComponent(term)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error();
      const data = await res.json();
      const assignmentClass = assignment.class || assignment.class_name;
      const found = data.data?.find(
        (d) => d.class === assignmentClass && d.subject === assignment.subject
      );
      const fetched = (found?.students || []).map((s) => ({
        ...s,
        class_name: assignmentClass,
        subject:    assignment.subject,
        assessment: s.assessment ?? "",
        exam:       s.exam       ?? "",
      }));

      // Restore draft if available
      const key = draftKey(term, assignment);
      const raw = localStorage.getItem(key);
      if (raw) {
        try {
          const draft = JSON.parse(raw);
          const merged = fetched.map((s) => {
            const d = draft.find((x) => x.student_code === s.student_code);
            return d ? { ...s, assessment: d.assessment, exam: d.exam } : s;
          });
          setStudents(merged);
          setDraftRestored(true);
          setLoading(false);
          return;
        } catch {}
      }
      setStudents(fetched);
    } catch { showToast("Could not load students. Please try again.", "error"); }
    setLoading(false);
  };

  const handleChange = (i, field, value) => {
    const num = Number(value);
    if (value !== "" && field === "assessment" && num > 30) {
      showToast("Assessment cannot exceed 30", "error"); return;
    }
    if (value !== "" && field === "exam" && num > 100) {
      showToast("Exam cannot exceed 100", "error"); return;
    }
    if (value !== "" && num < 0) {
      showToast("Score cannot be negative", "error"); return;
    }
    const updated = [...students];
    updated[i][field] = value;
    setStudents(updated);
    // Auto-save draft
    if (selected) {
      localStorage.setItem(draftKey(term, selected), JSON.stringify(updated));
    }
  };

  const handleKeyDown = (e, rowIndex, field) => {
    if (e.key !== "Enter" && !(e.key === "Tab" && !e.shiftKey)) return;
    e.preventDefault();
    const nextField = field === "assessment" ? "exam" : "assessment";
    const nextRow   = field === "assessment" ? rowIndex : rowIndex + 1;
    document.querySelector(`[data-row="${nextRow}"][data-field="${nextField}"]`)?.focus();
  };

  const submit = async () => {
    if (!selected || students.length === 0) return;
    for (const s of students) {
      if (s.assessment !== "" && Number(s.assessment) > 30)
        return showToast(`Assessment for ${s.name} exceeds 30`, "error");
      if (s.exam !== "" && Number(s.exam) > 100)
        return showToast(`Exam for ${s.name} exceeds 100`, "error");
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/results/bulk-add`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          term,
          className: selected.class || selected.class_name,
          scores: students.map((s) => ({
            student_code: s.student_code,
            subject:      s.subject,
            assessment:   Number(s.assessment) || 0,
            exam:         Number(s.exam)       || 0,
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        const detail = err.detail;
        const message = Array.isArray(detail)
          ? detail.map((e) => e.msg).join(", ")
          : typeof detail === "string" ? detail : "Submission failed";
        throw new Error(message);
      }
      setSubmitDone(true);
      localStorage.removeItem(draftKey(term, selected));
      setDraftRestored(false);
      showToast("Scores submitted successfully", "success");
    } catch (err) {
      showToast(err.message || "Submission failed. Please try again.", "error");
    }
    setSubmitting(false);
  };

  const handleChangePassword = async () => {
    setPwError("");
    if (pwForm.next !== pwForm.confirm) {
      setPwError("New passwords do not match."); return;
    }
    if (pwForm.next.length < 6) {
      setPwError("New password must be at least 6 characters."); return;
    }
    setPwLoading(true);
    try {
      const res = await fetch(`${API_BASE}/teachers/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ current_password: pwForm.current, new_password: pwForm.next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed");
      setShowPwModal(false);
      setPwForm({ current: "", next: "", confirm: "" });
      showToast("Password changed successfully");
    } catch (err) {
      setPwError(err.message);
    }
    setPwLoading(false);
  };

  // Import scores from CSV (client-side parse → populate table)
  const handleCSVImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const lines = ev.target.result.split("\n").map((l) => l.trim()).filter(Boolean);
      const updated = [...students];
      let matched = 0;
      lines.slice(1).forEach((line) => {
        const [nameRaw, assessmentRaw, examRaw] = line.split(",");
        const name = (nameRaw || "").trim().toLowerCase();
        const idx  = updated.findIndex((s) => s.name?.toLowerCase() === name);
        if (idx === -1) return;
        const a = parseFloat(assessmentRaw);
        const x = parseFloat(examRaw);
        if (!isNaN(a) && a >= 0 && a <= 30)  updated[idx].assessment = String(a);
        if (!isNaN(x) && x >= 0 && x <= 100) updated[idx].exam       = String(x);
        matched++;
      });
      setStudents(updated);
      if (selected) localStorage.setItem(draftKey(term, selected), JSON.stringify(updated));
      showToast(`Imported ${matched} rows from CSV`);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const filled   = students.filter((s) => s.assessment !== "" && s.exam !== "").length;
  const progress = students.length > 0 ? (filled / students.length) * 100 : 0;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,600;1,9..144,300&family=DM+Sans:wght@300;400;500&display=swap');

        .td-root { min-height:100vh; background:#f5f0e8; font-family:'DM Sans',sans-serif; }
        .td-shell { max-width:1000px; margin:0 auto; padding:40px 32px 80px; }

        .td-head {
          display:flex; align-items:flex-end; justify-content:space-between;
          margin-bottom:36px; padding-bottom:24px; border-bottom:1.5px solid #d4cfc4;
          gap:12px;
        }
        .td-title { font-family:'Fraunces',serif; font-size:42px; font-weight:300; color:#1a1612; line-height:1; letter-spacing:-0.02em; }
        .td-title span { font-style:italic; color:#8b5e3c; }
        .td-meta { font-size:12px; color:#9e9689; letter-spacing:0.06em; text-transform:uppercase; text-align:right; }
        .td-meta-actions { display:flex; flex-direction:column; align-items:flex-end; gap:6px; flex-shrink:0; }
        .td-pw-link { background:none; border:none; font-size:11px; color:#8b5e3c; cursor:pointer; text-decoration:underline; font-family:'DM Sans',sans-serif; padding:0; }

        .td-controls { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:28px; }
        .td-term-label { font-size:11px; font-weight:500; color:#9e9689; text-transform:uppercase; letter-spacing:0.08em; }
        .td-term-select { background:#fff; border:1.5px solid #d4cfc4; border-radius:8px; color:#1a1612; padding:8px 14px; font-family:'DM Sans',sans-serif; font-size:13px; cursor:pointer; outline:none; transition:border-color 0.15s; }
        .td-term-select:focus { border-color:#8b5e3c; }
        .td-divider { width:1px; height:24px; background:#d4cfc4; }

        .td-pills-wrap { display:flex; gap:8px; flex-wrap:wrap; }
        .td-pill { display:inline-flex; align-items:center; gap:6px; padding:7px 16px; border-radius:100px; border:1.5px solid #d4cfc4; background:#fff; font-size:12px; font-weight:500; color:#5c5650; cursor:pointer; transition:all 0.15s; white-space:nowrap; }
        .td-pill:hover { border-color:#8b5e3c; color:#8b5e3c; }
        .td-pill.active { background:#1a1612; border-color:#1a1612; color:#f5f0e8; }
        .td-pill-dot { width:6px; height:6px; border-radius:50%; background:currentColor; opacity:0.6; }

        .td-context { display:flex; align-items:center; justify-content:space-between; background:#fff; border:1.5px solid #d4cfc4; border-radius:12px; padding:16px 22px; margin-bottom:20px; gap:12px; flex-wrap:wrap; }
        .td-context-title { font-family:'Fraunces',serif; font-size:18px; font-weight:300; color:#1a1612; }
        .td-context-title em { font-style:italic; color:#8b5e3c; }
        .td-context-right { display:flex; align-items:center; gap:16px; }
        .td-progress-wrap { display:flex; align-items:center; gap:10px; }
        .td-progress-bar { width:120px; height:4px; background:#e8e3d8; border-radius:2px; overflow:hidden; }
        .td-progress-fill { height:100%; background:#8b5e3c; border-radius:2px; transition:width 0.3s ease; }
        .td-progress-text { font-size:11px; color:#9e9689; font-variant-numeric:tabular-nums; white-space:nowrap; }

        .td-draft-banner { background:#fef9ec; border:1px solid #f0d060; border-radius:8px; padding:8px 14px; font-size:12px; color:#7a5f00; margin-bottom:14px; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }

        .td-table-wrap { border:1.5px solid #d4cfc4; border-radius:14px; overflow:auto; background:#fff; margin-bottom:24px; -webkit-overflow-scrolling:touch; }
        .td-table { width:100%; border-collapse:collapse; min-width:480px; }
        .td-table thead tr { background:#f0ebe0; }
        .td-table th { padding:12px 18px; text-align:left; font-size:10px; font-weight:500; color:#9e9689; text-transform:uppercase; letter-spacing:0.1em; border-bottom:1.5px solid #d4cfc4; }
        .td-table th.right { text-align:right; }
        .td-table th.center { text-align:center; }
        .td-table tbody tr { border-bottom:1px solid #ede8dc; transition:background 0.1s; }
        .td-table tbody tr:last-child { border-bottom:none; }
        .td-table tbody tr:hover { background:#faf7f2; }
        .td-table td { padding:13px 18px; font-size:13px; color:#3a3530; vertical-align:middle; }
        .td-table td.center { text-align:center; }
        .td-table td.right { text-align:right; }

        .td-num { font-size:11px; color:#b0aa9e; font-variant-numeric:tabular-nums; width:32px; }
        .td-name { font-size:14px; font-weight:400; color:#1a1612; }
        .td-name-initial { display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; border-radius:50%; background:#f0ebe0; font-family:'Fraunces',serif; font-size:13px; font-weight:600; color:#8b5e3c; margin-right:10px; flex-shrink:0; }
        .td-name-cell { display:flex; align-items:center; }

        .td-score-input { width:72px; background:#faf7f2; border:1.5px solid #ddd8cc; border-radius:7px; padding:7px 8px; font-family:'DM Sans',sans-serif; font-size:13px; color:#1a1612; text-align:center; outline:none; transition:border-color 0.15s,background 0.15s; font-variant-numeric:tabular-nums; -moz-appearance:textfield; }
        .td-score-input::-webkit-outer-spin-button, .td-score-input::-webkit-inner-spin-button { -webkit-appearance:none; margin:0; }
        .td-score-input:focus { border-color:#8b5e3c; background:#fff; }

        .td-grade { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:8px; font-family:'Fraunces',serif; font-size:16px; font-weight:600; border:1.5px solid; }
        .td-total { font-variant-numeric:tabular-nums; font-size:15px; font-weight:500; }

        .td-footer { display:flex; align-items:center; justify-content:flex-end; gap:14px; flex-wrap:wrap; }
        .td-csv-label { display:inline-flex; align-items:center; gap:6px; padding:10px 18px; border:1.5px solid #d4cfc4; border-radius:9px; font-size:12px; color:#5c5650; cursor:pointer; background:#fff; transition:all 0.15s; font-family:'DM Sans',sans-serif; }
        .td-csv-label:hover { border-color:#8b5e3c; color:#8b5e3c; }
        .td-submit-btn { display:inline-flex; align-items:center; gap:8px; padding:13px 32px; background:#1a1612; color:#f5f0e8; border:none; border-radius:10px; font-family:'DM Sans',sans-serif; font-size:14px; font-weight:500; cursor:pointer; transition:all 0.15s; letter-spacing:0.01em; }
        .td-submit-btn:hover { background:#2d2620; transform:translateY(-1px); }
        .td-submit-btn:disabled { opacity:0.45; cursor:not-allowed; transform:none; }
        .td-submit-btn.done { background:#2d6a4f; }

        .td-empty { text-align:center; padding:64px 0; color:#b0aa9e; }
        .td-empty-icon { font-family:'Fraunces',serif; font-size:48px; font-style:italic; color:#d4cfc4; margin-bottom:12px; }
        .td-empty-text { font-size:14px; letter-spacing:0.02em; }
        .td-loading { display:flex; align-items:center; gap:10px; padding:40px; color:#9e9689; font-size:13px; }
        .td-spinner { width:18px; height:18px; border:2px solid #d4cfc4; border-top-color:#8b5e3c; border-radius:50%; animation:spin 0.7s linear infinite; }
        @keyframes spin { to { transform:rotate(360deg); } }

        /* ── Confirm modal ── */
        .td-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.45); backdrop-filter:blur(3px); z-index:500; display:flex; align-items:center; justify-content:center; padding:16px; }
        .td-modal { background:#fff; border-radius:16px; width:100%; max-width:440px; padding:28px; box-shadow:0 24px 64px rgba(0,0,0,0.18); }
        .td-modal-title { font-family:'Fraunces',serif; font-size:22px; font-weight:300; color:#1a1612; margin-bottom:8px; }
        .td-modal-sub { font-size:13px; color:#9e9689; line-height:1.5; margin-bottom:24px; }
        .td-modal-stat { font-size:13px; color:#3a3530; background:#f5f0e8; border-radius:8px; padding:10px 14px; margin-bottom:20px; }
        .td-modal-stat strong { color:#1a1612; }
        .td-modal-actions { display:flex; gap:10px; }
        .td-modal-confirm { flex:1; padding:12px; background:#1a1612; color:#f5f0e8; border:none; border-radius:9px; font-family:'DM Sans',sans-serif; font-size:14px; font-weight:500; cursor:pointer; transition:background 0.15s; }
        .td-modal-confirm:hover { background:#2d2620; }
        .td-modal-cancel { padding:12px 20px; background:#fff; color:#5c5650; border:1.5px solid #d4cfc4; border-radius:9px; font-family:'DM Sans',sans-serif; font-size:14px; cursor:pointer; transition:all 0.15s; }
        .td-modal-cancel:hover { border-color:#8b5e3c; color:#8b5e3c; }

        /* ── Password modal ── */
        .td-pw-field { margin-bottom:14px; }
        .td-pw-label { display:block; font-size:11px; font-weight:500; color:#9e9689; text-transform:uppercase; letter-spacing:0.08em; margin-bottom:6px; }
        .td-pw-input { width:100%; background:#faf7f2; border:1.5px solid #ddd8cc; border-radius:7px; padding:9px 12px; font-family:'DM Sans',sans-serif; font-size:13px; color:#1a1612; outline:none; transition:border-color 0.15s; box-sizing:border-box; }
        .td-pw-input:focus { border-color:#8b5e3c; background:#fff; }
        .td-pw-error { font-size:12px; color:#9b2335; background:rgba(155,35,53,0.07); border-radius:6px; padding:8px 12px; margin-bottom:14px; }

        /* ── Mobile ── */
        @media (max-width:600px) {
          .td-shell { padding:20px 16px 60px; }
          .td-title { font-size:28px; }
          .td-head { align-items:flex-start; flex-direction:column; gap:8px; margin-bottom:24px; padding-bottom:16px; }
          .td-meta-actions { align-items:flex-start; }
          .td-meta { text-align:left; }
          .td-divider { display:none; }
          .td-controls { gap:8px; }
          .td-progress-bar { width:80px; }
          .td-context { padding:12px 16px; }
          .td-context-title { font-size:15px; }
          .td-footer { flex-direction:column; align-items:stretch; }
          .td-csv-label { justify-content:center; }
          .td-submit-btn { justify-content:center; width:100%; padding:14px; }
          .td-modal { padding:20px; }
          .td-modal-title { font-size:18px; }
          .td-table th, .td-table td { padding:10px 12px; }
          .td-score-input { width:60px; }
        }
      `}</style>

      <div className="td-root">
        <div className="td-shell">
          {toast && <Toast msg={toast} type={toastType} onDone={() => setToast(null)} />}

          {/* Header */}
          <div className="td-head">
            <div className="td-title">Score <span>Entry</span></div>
            <div className="td-meta-actions">
              <div className="td-meta">
                {selected
                  ? <>{selected.class || selected.class_name} &nbsp;·&nbsp; {selected.subject}</>
                  : "Select a class to begin"
                }
              </div>
              <button className="td-pw-link" onClick={() => setShowPwModal(true)}>
                Change Password
              </button>
            </div>
          </div>

          {/* Controls */}
          <div className="td-controls">
            <span className="td-term-label">Term</span>
            <select
              className="td-term-select"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                if (selected) fetchStudents(selected);
              }}
            >
              <option>Term 1</option>
              <option>Term 2</option>
              <option>Term 3</option>
            </select>

            <div className="td-divider" />

            {assignments.map((a, i) => {
              const isActive =
                (selected?.class || selected?.class_name) === (a.class || a.class_name) &&
                selected?.subject === a.subject;
              return (
                <button
                  key={i}
                  className={`td-pill${isActive ? " active" : ""}`}
                  onClick={() => fetchStudents(a)}
                >
                  <span className="td-pill-dot" />
                  {a.class || a.class_name} · {a.subject}
                </button>
              );
            })}
          </div>

          {/* Context bar */}
          {selected && students.length > 0 && (
            <div className="td-context">
              <div className="td-context-title">
                <em>{selected.class || selected.class_name}</em> &nbsp;—&nbsp; {selected.subject}
              </div>
              <div className="td-context-right">
                <div className="td-progress-wrap">
                  <div className="td-progress-bar">
                    <div className="td-progress-fill" style={{ width: `${progress}%` }} />
                  </div>
                  <span className="td-progress-text">{filled}/{students.length} filled ({Math.round(progress)}%)</span>
                </div>
              </div>
            </div>
          )}

          {/* Draft restored banner */}
          {draftRestored && (
            <div className="td-draft-banner">
              ⚡ Draft restored — your unsaved scores have been recovered.
              <button
                onClick={() => {
                  localStorage.removeItem(draftKey(term, selected));
                  fetchStudents(selected);
                }}
                style={{ marginLeft: "auto", background: "none", border: "none", fontSize: 11, color: "#7a5f00", cursor: "pointer", textDecoration: "underline" }}
              >
                Discard
              </button>
            </div>
          )}

          {loading && (
            <div className="td-loading">
              <div className="td-spinner" />
              Loading students…
            </div>
          )}

          {!loading && !selected && (
            <div className="td-empty">
              <div className="td-empty-icon">↑</div>
              <div className="td-empty-text">Choose a class and subject above to start entering scores</div>
            </div>
          )}

          {!loading && selected && students.length === 0 && (
            <div className="td-empty">
              <div className="td-empty-icon">∅</div>
              <div className="td-empty-text">No students found for this class</div>
            </div>
          )}

          {/* Table */}
          {!loading && selected && students.length > 0 && (
            <>
              <div className="td-table-wrap">
                <table className="td-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>#</th>
                      <th>Student</th>
                      <th className="center">Assessment <span style={{ fontWeight: 400, opacity: 0.6 }}>/30</span></th>
                      <th className="center">Exam <span style={{ fontWeight: 400, opacity: 0.6 }}>/100</span></th>
                      <th className="center">Total</th>
                      <th className="center">Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s, i) => {
                      const assessment = Number(s.assessment) || 0;
                      const exam       = Number(s.exam)       || 0;
                      const exam70     = (exam / 100) * 70;
                      const total      = roundHalfUp(assessment + exam70);
                      const letter     = resolveGrade(total, scale);
                      const c          = gradeColor(letter);
                      const hasBoth    = s.assessment !== "" && s.exam !== "";

                      return (
                        <tr key={i}>
                          <td className="td-num">{i + 1}</td>
                          <td>
                            <div className="td-name-cell">
                              <div className="td-name-initial">{s.name?.charAt(0)}</div>
                              <span className="td-name">{s.name}</span>
                            </div>
                          </td>
                          <td className="center">
                            <input
                              className="td-score-input"
                              type="number"
                              min={0} max={30}
                              placeholder="—"
                              value={s.assessment}
                              data-row={i}
                              data-field="assessment"
                              onChange={(e) => handleChange(i, "assessment", e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, i, "assessment")}
                            />
                          </td>
                          <td className="center">
                            <input
                              className="td-score-input"
                              type="number"
                              min={0} max={100}
                              placeholder="—"
                              value={s.exam}
                              data-row={i}
                              data-field="exam"
                              onChange={(e) => handleChange(i, "exam", e.target.value)}
                              onKeyDown={(e) => handleKeyDown(e, i, "exam")}
                            />
                          </td>
                          <td className="center">
                            {hasBoth
                              ? <span className="td-total" style={{ color: c.text }}>{total}</span>
                              : <span style={{ color: "#d4cfc4" }}>—</span>
                            }
                          </td>
                          <td className="center">
                            {hasBoth
                              ? <span className="td-grade" style={{ color: c.text, background: c.bg, borderColor: c.border }}>{letter}</span>
                              : <span style={{ color: "#d4cfc4", fontSize: 18 }}>·</span>
                            }
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="td-footer">
                <span style={{ fontSize: 12, color: "#9e9689", flex: 1 }}>
                  {filled === students.length
                    ? "All scores entered — ready to submit"
                    : `${students.length - filled} student${students.length - filled !== 1 ? "s" : ""} remaining`
                  }
                </span>

                {/* CSV import */}
                <label className="td-csv-label">
                  ↑ Import CSV
                  <input type="file" accept=".csv" style={{ display: "none" }} onChange={handleCSVImport} />
                </label>

                <button
                  className={`td-submit-btn${submitDone ? " done" : ""}`}
                  onClick={() => setShowConfirm(true)}
                  disabled={submitting || students.length === 0 || submitDone}
                >
                  {submitting
                    ? <><div className="td-spinner" style={{ borderTopColor: "#f5f0e8", width: 14, height: 14 }} /> Submitting…</>
                    : submitDone ? "✓ Submitted" : "Submit Scores"
                  }
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Confirm submission modal */}
      {showConfirm && (
        <div className="td-overlay" onClick={() => setShowConfirm(false)}>
          <div className="td-modal" onClick={(e) => e.stopPropagation()}>
            <div className="td-modal-title">Confirm Submission</div>
            <div className="td-modal-sub">
              You are about to submit scores for review. This action can be corrected by re-submitting.
            </div>
            <div className="td-modal-stat">
              <strong>{selected?.class || selected?.class_name}</strong> · {selected?.subject} · {term}
              <br />
              <strong>{filled}</strong> of <strong>{students.length}</strong> scores filled
              {filled < students.length && (
                <span style={{ color: "#8b5e3c" }}> — {students.length - filled} blank (will submit as 0)</span>
              )}
            </div>
            <div className="td-modal-actions">
              <button className="td-modal-cancel" onClick={() => setShowConfirm(false)}>Cancel</button>
              <button className="td-modal-confirm" onClick={() => { setShowConfirm(false); submit(); }}>
                Confirm & Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change password modal */}
      {showPwModal && (
        <div className="td-overlay" onClick={() => setShowPwModal(false)}>
          <div className="td-modal" onClick={(e) => e.stopPropagation()}>
            <div className="td-modal-title">Change Password</div>
            <div className="td-modal-sub" style={{ marginBottom: 20 }}>
              Enter your current password and choose a new one.
            </div>
            {pwError && <div className="td-pw-error">{pwError}</div>}
            {["current", "next", "confirm"].map((key) => (
              <div className="td-pw-field" key={key}>
                <label className="td-pw-label">
                  {key === "current" ? "Current Password" : key === "next" ? "New Password" : "Confirm New Password"}
                </label>
                <input
                  className="td-pw-input"
                  type="password"
                  placeholder="••••••••"
                  value={pwForm[key]}
                  onChange={(e) => setPwForm({ ...pwForm, [key]: e.target.value })}
                />
              </div>
            ))}
            <div className="td-modal-actions" style={{ marginTop: 8 }}>
              <button className="td-modal-cancel" onClick={() => { setShowPwModal(false); setPwError(""); setPwForm({ current: "", next: "", confirm: "" }); }}>
                Cancel
              </button>
              <button className="td-modal-confirm" onClick={handleChangePassword} disabled={pwLoading}>
                {pwLoading ? "Saving…" : "Change Password"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
