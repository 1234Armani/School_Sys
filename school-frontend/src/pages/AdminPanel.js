import { useState, useEffect, useCallback, useRef } from "react";
import API_BASE from "../config";

const STORAGE_KEY = "admin_subjects_cache";

function authHeaders(token) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function parseError(err) {
  if (!err) return "Something went wrong";
  if (typeof err.detail === "string") return err.detail;
  if (Array.isArray(err.detail)) return err.detail.map((e) => e.msg).join(", ");
  return "Something went wrong";
}

// ── Shared hooks ──────────────────────────────────────────────────────────────
function useSubjects(token) {
  const [subjects, setSubjects] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
  });
  const reload = useCallback(async () => {
    try {
      const res  = await fetch(`${API_BASE}/subjects`);
      const data = await res.json();
      const names = Array.isArray(data) ? data.map((s) => s.name) : [];
      setSubjects(names);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(names));
    } catch {}
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { subjects, reload };
}

function useClasses() {
  const [classes, setClasses] = useState([]);
  const reload = useCallback(async () => {
    try {
      const res  = await fetch(`${API_BASE}/classes`);
      const data = await res.json();
      setClasses(Array.isArray(data) ? data.map((c) => c.name) : []);
    } catch {}
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { classes, reload };
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ toasts }) {
  return (
    <div style={{ position: "fixed", bottom: 16, right: 16, left: 16, zIndex: 9999, display: "flex", flexDirection: "column", gap: 10, maxWidth: 360, marginLeft: "auto" }}>
      {toasts.map((t) => (
        <div key={t.id} style={{
          background: t.type === "error" ? "#2d0a0a" : "#0a1f14",
          color: t.type === "error" ? "#ff6b6b" : "#4ade80",
          border: `1px solid ${t.type === "error" ? "#7f1d1d" : "#166534"}`,
          padding: "12px 20px", borderRadius: 8, fontSize: 13,
          fontFamily: "'DM Mono', monospace", letterSpacing: "0.02em",
          boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
        }}>
          {t.type === "error" ? "✗ " : "✓ "}{t.msg}
        </div>
      ))}
    </div>
  );
}

// ── Modal ─────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children, wide }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)",
      zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
    }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{
        background: "#0f1117", border: "1px solid #1e2130", borderRadius: 14,
        width: "100%", maxWidth: wide ? 680 : 520, maxHeight: "90vh", overflowY: "auto",
        boxShadow: "0 24px 80px rgba(0,0,0,0.8)",
      }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "20px 24px 16px", borderBottom: "1px solid #1e2130",
        }}>
          <span style={{ fontFamily: "'Syne', sans-serif", fontSize: 16, fontWeight: 700, color: "#e8eaf0" }}>{title}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#6b7280", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: 4 }}>×</button>
        </div>
        <div style={{ padding: 24 }}>{children}</div>
      </div>
    </div>
  );
}

// ── Field / Input / Select / Btn ──────────────────────────────────────────────
function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: "block", fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</label>
      {children}
    </div>
  );
}

const inputBase = {
  width: "100%", background: "#080b12", border: "1px solid #1e2130", borderRadius: 7,
  color: "#e8eaf0", padding: "10px 13px", fontSize: 13, fontFamily: "'DM Mono', monospace",
  outline: "none", boxSizing: "border-box",
};

function Input({ ...props }) {
  return (
    <input {...props} style={{ ...inputBase, ...props.style }}
      onFocus={(e) => { e.target.style.borderColor = "#3b5bdb"; }}
      onBlur={(e)  => { e.target.style.borderColor = "#1e2130"; }}
    />
  );
}

function Select({ children, ...props }) {
  return (
    <select {...props} style={{ ...inputBase, cursor: "pointer", ...props.style }}
      onFocus={(e) => { e.target.style.borderColor = "#3b5bdb"; }}
      onBlur={(e)  => { e.target.style.borderColor = "#1e2130"; }}
    >
      {children}
    </select>
  );
}

function Btn({ children, variant = "primary", ...props }) {
  const base = {
    border: "none", borderRadius: 7, cursor: "pointer", fontFamily: "'DM Mono', monospace",
    fontSize: 12, fontWeight: 600, letterSpacing: "0.05em", padding: "10px 18px",
    transition: "all 0.15s", display: "inline-flex", alignItems: "center", gap: 6,
  };
  const variants = {
    primary: { background: "#3b5bdb", color: "#fff" },
    danger:  { background: "#7f1d1d", color: "#fca5a5", border: "1px solid #991b1b" },
    ghost:   { background: "#1e2130", color: "#9ca3af", border: "1px solid #2a2f45" },
    success: { background: "#14532d", color: "#86efac", border: "1px solid #166534" },
    warning: { background: "#451a03", color: "#fbbf24", border: "1px solid #92400e" },
  };
  return <button {...props} style={{ ...base, ...variants[variant], ...props.style, opacity: props.disabled ? 0.5 : 1 }}>{children}</button>;
}

// ── Shared primitives ─────────────────────────────────────────────────────────
function PageHeader({ title, sub, children }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, gap: 12, flexWrap: "wrap" }}>
      <div>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 22, fontWeight: 800, color: "#e8eaf0", letterSpacing: "-0.02em" }}>{title}</h1>
        {sub && <p style={{ fontSize: 12, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginTop: 4 }}>{sub}</p>}
      </div>
      {children && <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{children}</div>}
    </div>
  );
}

function DataTable({ headers, children }) {
  return (
    <div className="ap-table-wrap" style={{ border: "1px solid #1e2130", borderRadius: 10, overflow: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 480 }}>
        <thead>
          <tr style={{ background: "#0a0d16" }}>
            {headers.map((h) => (
              <th key={h} style={{
                padding: "10px 16px", textAlign: "left", fontSize: 10,
                fontFamily: "'DM Mono', monospace", color: "#6b7280",
                textTransform: "uppercase", letterSpacing: "0.08em",
                borderBottom: "1px solid #1e2130",
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, mono }) {
  return (
    <td style={{
      padding: "12px 16px", fontSize: 13,
      fontFamily: mono ? "'DM Mono', monospace" : "inherit",
      color: "#d1d5db", verticalAlign: "middle",
    }}>{children}</td>
  );
}

function EmptyState({ icon, text }) {
  return (
    <div style={{ textAlign: "center", padding: "60px 0", color: "#4b5563" }}>
      <div style={{ fontSize: 32, marginBottom: 12 }}>{icon}</div>
      <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 13 }}>{text}</div>
    </div>
  );
}

function Spinner() {
  return (
    <div style={{ textAlign: "center", padding: 40, color: "#6b7280", fontFamily: "'DM Mono', monospace", fontSize: 12 }}>
      Loading…
    </div>
  );
}

function Pagination({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16, justifyContent: "flex-end" }}>
      <Btn variant="ghost" style={{ padding: "6px 12px" }} disabled={page <= 1} onClick={() => onChange(page - 1)}>← Prev</Btn>
      <span style={{ fontSize: 12, fontFamily: "'DM Mono', monospace", color: "#6b7280" }}>
        {page} / {pages}
      </span>
      <Btn variant="ghost" style={{ padding: "6px 12px" }} disabled={page >= pages} onClick={() => onChange(page + 1)}>Next →</Btn>
    </div>
  );
}

// ── Nav tabs ──────────────────────────────────────────────────────────────────
const TABS = [
  { id: "teachers",  label: "Teachers",  icon: "◈" },
  { id: "students",  label: "Students",  icon: "◉" },
  { id: "subjects",  label: "Subjects",  icon: "◇" },
  { id: "classes",   label: "Classes",   icon: "⊟" },
  { id: "analytics", label: "Analytics", icon: "◎" },
  { id: "reports",   label: "Reports",   icon: "◫" },
  { id: "settings",  label: "Settings",  icon: "❋" },
];

// ─────────────────────────────────────────────────────────────────────────────
export default function AdminPanel() {
  const [tab, setTab]           = useState("teachers");
  const [token]                 = useState(() => localStorage.getItem("token") || "");
  const [toasts, setToasts]     = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { subjects, reload: reloadSubjects } = useSubjects(token);
  const { classes,  reload: reloadClasses  } = useClasses();

  const toast = useCallback((msg, type = "success") => {
    const id = Date.now();
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const selectTab = (id) => { setTab(id); setSidebarOpen(false); };
  const currentTab = TABS.find((t) => t.id === tab);

  return (
    <div style={{ minHeight: "100vh", background: "#080b12", color: "#e8eaf0" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=DM+Mono:wght@400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: #080b12; }
        ::-webkit-scrollbar-thumb { background: #1e2130; border-radius: 3px; }
        @keyframes slideIn { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes fadeUp  { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        .row-hover:hover { background: #0d1020 !important; }
        .tab-btn { transition: all 0.15s; }
        .tab-btn:hover { color: #c7d0ff !important; }
        .ap-sidebar {
          position: fixed; left: 0; top: 0; bottom: 0; width: 220px;
          background: #0a0d16; border-right: 1px solid #1e2130;
          display: flex; flex-direction: column; padding: 28px 0;
          z-index: 200; transition: transform 0.25s ease;
        }
        .ap-main { margin-left: 220px; padding: 36px 40px; animation: fadeUp 0.3s ease; }
        .ap-topbar { display: none; }
        .ap-backdrop { display: none; }
        .ap-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        @media (max-width: 768px) {
          .ap-sidebar { transform: translateX(-100%); top: 52px; }
          .ap-sidebar.open { transform: translateX(0); box-shadow: 4px 0 24px rgba(0,0,0,0.6); }
          .ap-main { margin-left: 0; padding: 20px 16px 60px; }
          .ap-topbar {
            display: flex; align-items: center; justify-content: space-between;
            position: sticky; top: 0; z-index: 100;
            background: #0a0d16; border-bottom: 1px solid #1e2130;
            padding: 0 16px; height: 52px;
          }
          .ap-backdrop {
            display: block; position: fixed; inset: 0; top: 52px;
            background: rgba(0,0,0,0.6); z-index: 150;
          }
        }
      `}</style>

      {/* Mobile top bar */}
      <div className="ap-topbar">
        <button onClick={() => setSidebarOpen((o) => !o)} style={{ background: "none", border: "1px solid #1e2130", color: "#9ca3af", borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontFamily: "'DM Mono', monospace", fontSize: 16, lineHeight: 1 }}>☰</button>
        <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 15, color: "#e8eaf0" }}>
          {currentTab?.icon} {currentTab?.label}
        </span>
        <button onClick={() => { localStorage.removeItem("token"); window.location.reload(); }} style={{ background: "none", border: "1px solid #1e2130", color: "#6b7280", borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontFamily: "'DM Mono', monospace", fontSize: 11 }}>Out</button>
      </div>

      {/* Backdrop */}
      {sidebarOpen && <div className="ap-backdrop" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <div className={`ap-sidebar${sidebarOpen ? " open" : ""}`}>
        <div style={{ padding: "0 24px 28px" }}>
          <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 18, color: "#e8eaf0", letterSpacing: "-0.02em" }}>
            Admin<span style={{ color: "#3b5bdb" }}>·</span>Panel
          </div>
          <div style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#4b5563", marginTop: 4 }}>Accra Academy</div>
        </div>
        <nav style={{ flex: 1 }}>
          {TABS.map((t) => (
            <button key={t.id} className="tab-btn" onClick={() => selectTab(t.id)} style={{
              display: "flex", alignItems: "center", gap: 12, width: "100%",
              padding: "11px 24px", background: tab === t.id ? "#131729" : "none",
              border: "none", borderLeft: `2px solid ${tab === t.id ? "#3b5bdb" : "transparent"}`,
              color: tab === t.id ? "#c7d0ff" : "#6b7280",
              fontFamily: "'DM Mono', monospace", fontSize: 13, cursor: "pointer", textAlign: "left",
            }}>
              <span style={{ fontSize: 14 }}>{t.icon}</span>{t.label}
            </button>
          ))}
        </nav>
        <div style={{ padding: "0 24px" }}>
          <button onClick={() => { localStorage.removeItem("token"); window.location.reload(); }} style={{
            width: "100%", background: "#0f1117", border: "1px solid #1e2130",
            color: "#6b7280", borderRadius: 7, padding: "9px 14px",
            fontFamily: "'DM Mono', monospace", fontSize: 12, cursor: "pointer",
          }}>Sign out</button>
        </div>
      </div>

      {/* Main */}
      <div className="ap-main">
        {tab === "teachers"  && <TeachersTab  token={token} toast={toast} subjects={subjects} classes={classes} adminId={localStorage.getItem("teacher_id")} />}
        {tab === "students"  && <StudentsTab  token={token} toast={toast} classes={classes} />}
        {tab === "subjects"  && <SubjectsTab  token={token} toast={toast} subjects={subjects} onReload={reloadSubjects} />}
        {tab === "classes"   && <ClassesTab   token={token} toast={toast} classes={classes}  onReload={reloadClasses}  />}
        {tab === "analytics" && <AnalyticsTab token={token} toast={toast} />}
        {tab === "reports"   && <ReportsTab   token={token} toast={toast} classes={classes} />}
        {tab === "settings"  && <SettingsTab  token={token} toast={toast} />}
      </div>
      <Toast toasts={toasts} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TEACHERS TAB
// ─────────────────────────────────────────────────────────────────────────────
function TeachersTab({ token, toast, subjects, classes, adminId }) {
  const [teachers,       setTeachers]       = useState([]);
  const [loading,        setLoading]        = useState(true);
  const [showAdd,        setShowAdd]        = useState(false);
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [resetTeacher,   setResetTeacher]   = useState(null);
  const [newPassword,    setNewPassword]    = useState("");
  const [form, setForm] = useState({ teacher_id: "", name: "", email: "", password: "", assignments: [] });
  const [submitting, setSubmitting] = useState(false);
  const [deleting,   setDeleting]   = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const res  = await fetch(`${API_BASE}/teachers?page=${p}&limit=50`, { headers: authHeaders(token) });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setTeachers(Array.isArray(data.data) ? data.data : []);
      setPages(data.pages || 1);
      setTotal(data.total || 0);
      setPage(p);
    } catch (e) { toast(e.message, "error"); }
    setLoading(false);
  }, [token, toast]);

  useEffect(() => { load(); }, [load]);

  const addTeacher = async () => {
    if (!form.teacher_id || !form.name || !form.email || !form.password) {
      toast("All fields are required", "error"); return;
    }
    setSubmitting(true);
    try {
      const res  = await fetch(`${API_BASE}/teachers/add`, {
        method: "POST", headers: authHeaders(token), body: JSON.stringify({ ...form }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`Teacher ${form.name} added`);
      setForm({ teacher_id: "", name: "", email: "", password: "", assignments: [] });
      setShowAdd(false);
      load();
    } catch (e) { toast(e.message, "error"); }
    setSubmitting(false);
  };

  const saveAssignments = async (teacher_id, assignments) => {
    try {
      const res = await fetch(`${API_BASE}/teachers/${teacher_id}/assignments`, {
        method: "PATCH", headers: authHeaders(token), body: JSON.stringify({ assignments }),
      });
      if (!res.ok) throw new Error("Failed to update assignments");
      toast("Assignments updated");
      setTeachers((list) => list.map((t) => t.teacher_id === teacher_id ? { ...t, assignments } : t));
      setEditingTeacher(null);
    } catch (e) { toast(e.message, "error"); }
  };

  const deleteTeacher = async (teacher_id, name) => {
    setDeleting(teacher_id);
    try {
      const res = await fetch(`${API_BASE}/teachers/${teacher_id}`, { method: "DELETE", headers: authHeaders(token) });
      if (!res.ok) throw new Error("Delete failed");
      toast(`${name} removed`);
      load(page);
    } catch (e) { toast(e.message, "error"); }
    setDeleting(null);
  };

  const handleResetPassword = async () => {
    if (!newPassword || newPassword.length < 6) { toast("Password must be at least 6 characters", "error"); return; }
    try {
      const res = await fetch(`${API_BASE}/teachers/${resetTeacher.teacher_id}/reset-password`, {
        method: "POST", headers: authHeaders(token), body: JSON.stringify({ new_password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`Password reset for ${resetTeacher.name}`);
      setResetTeacher(null);
      setNewPassword("");
    } catch (e) { toast(e.message, "error"); }
  };

  return (
    <div>
      <PageHeader title="Teachers" sub={`${total} staff accounts`}>
        <Btn onClick={() => setShowAdd(true)}>+ Add Teacher</Btn>
      </PageHeader>

      {loading ? <Spinner /> : teachers.length > 0 ? (
        <>
          <DataTable headers={["ID", "Name", "Email", "Assignments", ""]}>
            {teachers.map((t) => (
              <tr key={t.teacher_id} className="row-hover" style={{ borderBottom: "1px solid #1e2130" }}>
                <Td mono>{t.teacher_id}</Td>
                <Td>{t.name}</Td>
                <Td>{t.email}</Td>
                <Td>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {(t.assignments || []).length === 0
                      ? <span style={{ color: "#4b5563", fontFamily: "'DM Mono', monospace", fontSize: 11 }}>No assignments</span>
                      : (t.assignments || []).map((a, i) => (
                        <span key={i} style={{ background: "#131729", border: "1px solid #2a2f45", borderRadius: 4, padding: "2px 8px", fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#c7d0ff", whiteSpace: "nowrap" }}>
                          {a.class || a.class_name} · {a.subject}
                        </span>
                      ))
                    }
                  </div>
                </Td>
                <Td>
                  {t.teacher_id !== adminId && (
                    <div style={{ display: "flex", gap: 6 }}>
                      <Btn variant="warning" style={{ padding: "5px 10px", fontSize: 11 }} onClick={() => setEditingTeacher(t)}>Edit</Btn>
                      <Btn variant="ghost"   style={{ padding: "5px 10px", fontSize: 11 }} onClick={() => { setResetTeacher(t); setNewPassword(""); }}>Reset PW</Btn>
                      <Btn variant="danger"  style={{ padding: "5px 10px", fontSize: 11 }} disabled={deleting === t.teacher_id} onClick={() => deleteTeacher(t.teacher_id, t.name)}>
                        {deleting === t.teacher_id ? "…" : "Remove"}
                      </Btn>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={page} pages={pages} onChange={(p) => load(p)} />
        </>
      ) : (
        <EmptyState icon="◈" text="No teachers found" />
      )}

      {showAdd && (
        <Modal title="Add Teacher" onClose={() => setShowAdd(false)}>
          <Field label="Teacher ID"><Input placeholder="TCH-2024-001" value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} /></Field>
          <Field label="Full Name"><Input placeholder="Kwame Mensah"  value={form.name}       onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" placeholder="k.mensah@school.edu.gh" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><Input type="password" placeholder="••••••••" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <AssignmentsBuilder assignments={form.assignments} subjects={subjects} classes={classes} onChange={(a) => setForm({ ...form, assignments: a })} />
          <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
            <Btn onClick={addTeacher} disabled={submitting} style={{ flex: 1 }}>{submitting ? "Adding…" : "Add Teacher"}</Btn>
            <Btn variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Btn>
          </div>
        </Modal>
      )}

      {editingTeacher && (
        <EditAssignmentsModal teacher={editingTeacher} subjects={subjects} classes={classes}
          onSave={(a) => saveAssignments(editingTeacher.teacher_id, a)}
          onClose={() => setEditingTeacher(null)} />
      )}

      {resetTeacher && (
        <Modal title={`Reset Password — ${resetTeacher.name}`} onClose={() => setResetTeacher(null)}>
          <Field label="New Password">
            <Input type="password" placeholder="Min. 6 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
            <Btn onClick={handleResetPassword} style={{ flex: 1 }}>Set Password</Btn>
            <Btn variant="ghost" onClick={() => setResetTeacher(null)}>Cancel</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EditAssignmentsModal({ teacher, subjects, classes, onSave, onClose }) {
  const [assignments, setAssignments] = useState(
    (teacher.assignments || []).map((a) => ({ class: a.class || a.class_name || "", subject: a.subject || "" }))
  );
  const [saving, setSaving] = useState(false);
  const save = async () => { setSaving(true); await onSave(assignments); setSaving(false); };
  return (
    <Modal title={`Edit Assignments — ${teacher.name}`} onClose={onClose} wide>
      <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, color: "#6b7280", marginBottom: 20 }}>Add or remove class/subject pairs for this teacher.</p>
      <AssignmentsBuilder assignments={assignments} subjects={subjects} classes={classes} onChange={setAssignments} />
      <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
        <Btn onClick={save} disabled={saving} style={{ flex: 1 }}>{saving ? "Saving…" : "Save Assignments"}</Btn>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  );
}

function AssignmentsBuilder({ assignments, subjects, classes, onChange }) {
  const [cls,  setCls]  = useState("");
  const [subj, setSubj] = useState("");

  const add = () => {
    if (!cls.trim() || !subj) return;
    if (assignments.some((a) => (a.class || a.class_name) === cls && a.subject === subj)) return;
    onChange([...assignments, { class: cls, subject: subj }]);
    setCls(""); setSubj("");
  };
  const remove = (i) => onChange(assignments.filter((_, idx) => idx !== i));

  return (
    <Field label="Class Assignments">
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <Select value={cls} onChange={(e) => setCls(e.target.value)} style={{ flex: 1 }}>
          <option value="">— Select class —</option>
          {classes.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select value={subj} onChange={(e) => setSubj(e.target.value)} style={{ flex: 1 }}>
          <option value="">— Select subject —</option>
          {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Btn variant="ghost" onClick={add} style={{ whiteSpace: "nowrap" }}>+ Add</Btn>
      </div>
      {assignments.length === 0 && <p style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#4b5563" }}>No assignments yet.</p>}
      {assignments.map((a, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#080b12", border: "1px solid #1e2130", borderRadius: 6, padding: "8px 12px", marginBottom: 6, fontSize: 12, fontFamily: "'DM Mono', monospace" }}>
          <span style={{ color: "#c7d0ff" }}>{a.class || a.class_name}</span>
          <span style={{ color: "#6b7280", margin: "0 10px" }}>→</span>
          <span style={{ color: "#86efac", flex: 1 }}>{a.subject}</span>
          <button onClick={() => remove(i)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 16, padding: "0 4px" }}>×</button>
        </div>
      ))}
    </Field>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STUDENTS TAB
// ─────────────────────────────────────────────────────────────────────────────
function StudentsTab({ token, toast, classes }) {
  const [students,   setStudents]   = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [showAdd,    setShowAdd]    = useState(false);
  const [search,     setSearch]     = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleting,   setDeleting]   = useState(null);
  const [importing,  setImporting]  = useState(false);
  const [page,  setPage]  = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [form, setForm] = useState({ name: "", student_class: "", parent_email: "", parent_phone: "" });
  const csvRef = useRef();

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const res  = await fetch(`${API_BASE}/students?page=${p}&limit=50`, { headers: authHeaders(token) });
      const data = await res.json();
      setStudents(Array.isArray(data.data) ? data.data : []);
      setPages(data.pages || 1);
      setTotal(data.total || 0);
      setPage(p);
    } catch { toast("Failed to load students", "error"); }
    setLoading(false);
  }, [token, toast]);

  useEffect(() => { load(); }, [load]);

  const addStudent = async () => {
    if (!form.name || !form.student_class) { toast("Name and class are required", "error"); return; }
    setSubmitting(true);
    try {
      const res  = await fetch(`${API_BASE}/students/add`, { method: "POST", headers: authHeaders(token), body: JSON.stringify(form) });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`${form.name} added`);
      setForm({ name: "", student_class: "", parent_email: "", parent_phone: "" });
      setShowAdd(false);
      load();
    } catch (e) { toast(e.message, "error"); }
    setSubmitting(false);
  };

  const deleteStudent = async (id, name) => {
    setDeleting(id);
    try {
      const res = await fetch(`${API_BASE}/students/${id}`, { method: "DELETE", headers: authHeaders(token) });
      if (!res.ok) throw new Error("Delete failed");
      toast(`${name} removed`);
      load(page);
    } catch (e) { toast(e.message, "error"); }
    setDeleting(null);
  };

  const handleCSVImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res  = await fetch(`${API_BASE}/students/import-csv`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`${data.added} students imported`);
      if (data.errors?.length) toast(`${data.errors.length} rows skipped`, "error");
      load();
    } catch (e) { toast(e.message, "error"); }
    setImporting(false);
    e.target.value = "";
  };

  const filtered = students.filter((s) =>
    s.name?.toLowerCase().includes(search.toLowerCase()) ||
    s.student_class?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <PageHeader title="Students" sub={`${total} total enrolled`}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#1e2130", border: "1px solid #2a2f45", color: "#9ca3af", borderRadius: 7, padding: "10px 18px", fontSize: 12, fontFamily: "'DM Mono', monospace", cursor: "pointer", fontWeight: 600, letterSpacing: "0.05em" }}>
          {importing ? "Importing…" : "↑ Import CSV"}
          <input ref={csvRef} type="file" accept=".csv" style={{ display: "none" }} onChange={handleCSVImport} disabled={importing} />
        </label>
        <Btn onClick={() => setShowAdd(true)}>+ Add Student</Btn>
      </PageHeader>

      <div style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#4b5563", marginBottom: 10 }}>
        CSV format: <span style={{ color: "#6b7280" }}>name, student_class, parent_email, parent_phone</span>
      </div>

      <Input placeholder="Search by name or class…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320, marginBottom: 20 }} />

      {loading ? <Spinner /> : (
        <>
          <DataTable headers={["Name", "Class", "Parent Email", "Parent Phone", ""]}>
            {filtered.map((s) => (
              <tr key={s._id} className="row-hover" style={{ borderBottom: "1px solid #1e2130" }}>
                <Td>{s.name}</Td>
                <Td mono>{s.student_class}</Td>
                <Td>{s.parent_email || "—"}</Td>
                <Td mono>{s.parent_phone || "—"}</Td>
                <Td>
                  <Btn variant="danger" style={{ padding: "5px 12px", fontSize: 11 }} disabled={deleting === s._id} onClick={() => deleteStudent(s._id, s.name)}>
                    {deleting === s._id ? "…" : "Remove"}
                  </Btn>
                </Td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={page} pages={pages} onChange={(p) => load(p)} />
        </>
      )}

      {!loading && filtered.length === 0 && <EmptyState icon="◉" text="No students found" />}

      {showAdd && (
        <Modal title="Add Student" onClose={() => setShowAdd(false)}>
          <Field label="Full Name"><Input placeholder="Ama Boateng" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Class">
            <Select value={form.student_class} onChange={(e) => setForm({ ...form, student_class: e.target.value })}>
              <option value="">— Select class —</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Parent Email"><Input type="email" placeholder="parent@example.com" value={form.parent_email} onChange={(e) => setForm({ ...form, parent_email: e.target.value })} /></Field>
          <Field label="Parent Phone"><Input placeholder="+233 20 000 0000" value={form.parent_phone} onChange={(e) => setForm({ ...form, parent_phone: e.target.value })} /></Field>
          <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
            <Btn onClick={addStudent} disabled={submitting} style={{ flex: 1 }}>{submitting ? "Adding…" : "Add Student"}</Btn>
            <Btn variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SUBJECTS TAB
// ─────────────────────────────────────────────────────────────────────────────
function SubjectsTab({ token, toast, subjects, onReload }) {
  const [newSubject, setNewSubject] = useState("");
  const [allResults, setAllResults] = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res  = await fetch(`${API_BASE}/results/all`, { headers: authHeaders(token) });
        const data = await res.json();
        setAllResults(Array.isArray(data) ? data : []);
      } catch {}
      setLoading(false);
    })();
  }, [token]);

  const addSubject = async () => {
    const name = newSubject.trim();
    if (!name) return;
    setSaving(true);
    try {
      const res  = await fetch(`${API_BASE}/subjects/add`, { method: "POST", headers: authHeaders(token), body: JSON.stringify({ name }) });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`${name} added`);
      setNewSubject("");
      onReload();
    } catch (e) { toast(e.message, "error"); }
    setSaving(false);
  };

  const removeSubject = async (name) => {
    try {
      const res = await fetch(`${API_BASE}/subjects/${encodeURIComponent(name)}`, { method: "DELETE", headers: authHeaders(token) });
      if (!res.ok) throw new Error("Delete failed");
      toast(`${name} removed`);
      onReload();
    } catch (e) { toast(e.message, "error"); }
  };

  const counts = allResults.reduce((acc, r) => { acc[r.subject] = (acc[r.subject] || 0) + 1; return acc; }, {});
  const recordedOnly = [...new Set(allResults.map((r) => r.subject))].filter((s) => !subjects.includes(s));
  const allNames = [...subjects, ...recordedOnly];

  return (
    <div>
      <PageHeader title="Subjects" sub="Appear in report cards and assignment dropdowns" />
      <div style={{ display: "flex", gap: 10, marginBottom: 28, maxWidth: 420 }}>
        <Input placeholder="New subject name…" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSubject()} />
        <Btn onClick={addSubject} disabled={saving}>{saving ? "…" : "Add"}</Btn>
      </div>
      {loading ? <Spinner /> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {allNames.map((s) => {
            const isConfigured = subjects.includes(s);
            const count = counts[s] || 0;
            return (
              <div key={s} style={{ background: "#0a0d16", border: `1px solid ${isConfigured ? "#1e2130" : "#2a1a00"}`, borderRadius: 10, padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 14, color: "#e8eaf0" }}>{s}</div>
                  <div style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginTop: 3 }}>
                    {count} result record{count !== 1 ? "s" : ""}
                    {!isConfigured && <span style={{ color: "#f59e0b", marginLeft: 8 }}>· recorded only</span>}
                  </div>
                </div>
                {isConfigured && (
                  <button onClick={() => removeSubject(s)} style={{ background: "#1a0808", border: "1px solid #7f1d1d", color: "#ef4444", borderRadius: 6, padding: "5px 10px", fontSize: 11, cursor: "pointer", fontFamily: "'DM Mono', monospace" }}>Remove</button>
                )}
              </div>
            );
          })}
          {allNames.length === 0 && <div style={{ gridColumn: "1/-1" }}><EmptyState icon="◇" text="No subjects yet." /></div>}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CLASSES TAB
// ─────────────────────────────────────────────────────────────────────────────
function ClassesTab({ token, toast, classes, onReload }) {
  const [newClass, setNewClass] = useState("");
  const [saving,   setSaving]   = useState(false);

  const addClass = async () => {
    const name = newClass.trim();
    if (!name) return;
    setSaving(true);
    try {
      const res  = await fetch(`${API_BASE}/classes/add`, { method: "POST", headers: authHeaders(token), body: JSON.stringify({ name }) });
      const data = await res.json();
      if (!res.ok) throw new Error(parseError(data));
      toast(`${name} added`);
      setNewClass("");
      onReload();
    } catch (e) { toast(e.message, "error"); }
    setSaving(false);
  };

  const removeClass = async (name) => {
    try {
      const res = await fetch(`${API_BASE}/classes/${encodeURIComponent(name)}`, { method: "DELETE", headers: authHeaders(token) });
      if (!res.ok) throw new Error("Delete failed");
      toast(`${name} removed`);
      onReload();
    } catch (e) { toast(e.message, "error"); }
  };

  return (
    <div>
      <PageHeader title="Classes" sub="Classes appear in student enrolment and teacher assignment dropdowns" />
      <div style={{ display: "flex", gap: 10, marginBottom: 28, maxWidth: 420 }}>
        <Input placeholder="e.g. JHS 1" value={newClass} onChange={(e) => setNewClass(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addClass()} />
        <Btn onClick={addClass} disabled={saving}>{saving ? "…" : "Add"}</Btn>
      </div>
      {classes.length === 0 ? <EmptyState icon="⊟" text="No classes yet. Add your first class above." /> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
          {classes.map((c) => (
            <div key={c} style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 10, padding: "16px 18px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 14, color: "#e8eaf0" }}>{c}</span>
              <button onClick={() => removeClass(c)} style={{ background: "#1a0808", border: "1px solid #7f1d1d", color: "#ef4444", borderRadius: 6, padding: "5px 10px", fontSize: 11, cursor: "pointer", fontFamily: "'DM Mono', monospace" }}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ANALYTICS TAB
// ─────────────────────────────────────────────────────────────────────────────
const GRADE_CLR = { A: "#4ade80", B: "#60a5fa", C: "#fbbf24", D: "#c084fc", F: "#f87171" };

function AnalyticsTab({ token, toast }) {
  const [term,    setTerm]    = useState("Term 1");
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (t) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/analytics/overview?term=${encodeURIComponent(t)}`, { headers: authHeaders(token) });
      if (!res.ok) throw new Error("Failed");
      setData(await res.json());
    } catch (e) { toast(e.message, "error"); }
    setLoading(false);
  }, [token, toast]);

  useEffect(() => { load(term); }, [load, term]);

  return (
    <div>
      <PageHeader title="Analytics" sub="Class and subject performance overview">
        <Select value={term} onChange={(e) => { setTerm(e.target.value); }} style={{ width: "auto" }}>
          <option>Term 1</option><option>Term 2</option><option>Term 3</option>
        </Select>
      </PageHeader>

      {loading && <Spinner />}

      {!loading && data && (
        <>
          {/* Overview KPIs */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 32 }}>
            {[
              { label: "Total Results",  value: data.total_results },
              { label: "Overall Average", value: `${data.overall_avg}%` },
              { label: "Classes with Data", value: data.classes.length },
            ].map((k) => (
              <div key={k.label} style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 10, padding: "20px 24px" }}>
                <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 28, color: "#c7d0ff" }}>{k.value}</div>
                <div style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginTop: 4 }}>{k.label}</div>
              </div>
            ))}
          </div>

          {data.classes.length === 0 && <EmptyState icon="◎" text="No results recorded for this term yet." />}

          {/* Per-class cards */}
          {data.classes.map((cls) => (
            <div key={cls.class} style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 12, marginBottom: 16, overflow: "hidden" }}>
              <div style={{ padding: "14px 20px", borderBottom: "1px solid #1e2130", display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 16, color: "#e8eaf0" }}>{cls.class}</span>
                <span style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#6b7280" }}>{cls.subjects.length} subject{cls.subjects.length !== 1 ? "s" : ""}</span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#080b12" }}>
                      {["Subject", "Avg %", "Pass Rate", "Students", "Grade Dist"].map((h) => (
                        <th key={h} style={{ padding: "8px 16px", textAlign: "left", fontSize: 10, fontFamily: "'DM Mono', monospace", color: "#4b5563", textTransform: "uppercase", letterSpacing: "0.08em", borderBottom: "1px solid #1e2130" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cls.subjects.map((s) => (
                      <tr key={s.subject} className="row-hover" style={{ borderBottom: "1px solid #131729" }}>
                        <td style={{ padding: "10px 16px", fontSize: 13, color: "#d1d5db" }}>{s.subject}</td>
                        <td style={{ padding: "10px 16px", fontSize: 13, fontFamily: "'DM Mono', monospace", color: s.avg >= 50 ? "#4ade80" : "#f87171", fontWeight: 600 }}>{s.avg}%</td>
                        <td style={{ padding: "10px 16px", fontSize: 13, fontFamily: "'DM Mono', monospace", color: s.pass_rate >= 50 ? "#86efac" : "#fca5a5" }}>{s.pass_rate}%</td>
                        <td style={{ padding: "10px 16px", fontSize: 13, fontFamily: "'DM Mono', monospace", color: "#6b7280" }}>{s.count}</td>
                        <td style={{ padding: "10px 16px" }}>
                          <div style={{ display: "flex", gap: 4 }}>
                            {Object.entries(s.grade_dist).map(([g, n]) => n > 0 && (
                              <span key={g} style={{ fontSize: 10, fontFamily: "'DM Mono', monospace", color: GRADE_CLR[g] || "#9ca3af", background: `${GRADE_CLR[g] || "#9ca3af"}1a`, border: `1px solid ${GRADE_CLR[g] || "#9ca3af"}33`, borderRadius: 4, padding: "2px 6px" }}>
                                {g}:{n}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// REPORTS TAB
// ─────────────────────────────────────────────────────────────────────────────
function ReportsTab({ token, toast, classes }) {
  const [students,      setStudents]      = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [term,          setTerm]          = useState("Term 1");
  const [search,        setSearch]        = useState("");
  const [previews,      setPreviews]      = useState({});
  const [downloading,   setDownloading]   = useState({});
  const [loadingPreview,setLoadingPreview]= useState({});
  const [page,  setPage]  = useState(1);
  const [pages, setPages] = useState(1);
  const [notifyClass,   setNotifyClass]   = useState("");
  const [notifying,     setNotifying]     = useState(false);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const res  = await fetch(`${API_BASE}/students?page=${p}&limit=50`, { headers: authHeaders(token) });
      const data = await res.json();
      setStudents(Array.isArray(data.data) ? data.data : []);
      setPages(data.pages || 1);
      setPage(p);
    } catch { toast("Failed to load students", "error"); }
    setLoading(false);
  }, [token, toast]);

  useEffect(() => { load(); }, [load]);

  const fetchPreview = async (studentId) => {
    const key = `${studentId}_${term}`;
    if (previews[key]) { setPreviews((p) => { const n = { ...p }; delete n[key]; return n; }); return; }
    setLoadingPreview((p) => ({ ...p, [key]: true }));
    try {
      const res  = await fetch(`${API_BASE}/results/report/${studentId}/${encodeURIComponent(term)}`, { headers: authHeaders(token) });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setPreviews((p) => ({ ...p, [key]: data }));
    } catch (e) { toast(e.message, "error"); }
    setLoadingPreview((p) => ({ ...p, [key]: false }));
  };

  const downloadPDF = async (studentId, studentName) => {
    const key = `${studentId}_${term}`;
    setDownloading((d) => ({ ...d, [key]: true }));
    try {
      const res  = await fetch(`${API_BASE}/results/report/${studentId}/${encodeURIComponent(term)}/pdf`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("PDF generation failed");
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = `${studentName.replace(/\s+/g, "_")}_${term.replace(/\s+/g, "_")}_report.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast(`Downloaded report for ${studentName}`);
    } catch (e) { toast(e.message, "error"); }
    setDownloading((d) => ({ ...d, [key]: false }));
  };

  const downloadAll = async () => {
    toast(`Downloading ${filtered.length} reports…`);
    for (const s of filtered) {
      await downloadPDF(s._id, s.name);
      await new Promise((r) => setTimeout(r, 400));
    }
  };

  const notifyParents = async () => {
    setNotifying(true);
    try {
      const body = { term };
      if (notifyClass) body.class_name = notifyClass;
      const res  = await fetch(`${API_BASE}/results/notify-parents`, {
        method: "POST", headers: authHeaders(token), body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to send notifications");
      toast(data.message);
    } catch (e) { toast(e.message, "error"); }
    setNotifying(false);
  };

  const filtered = students.filter((s) =>
    s.name?.toLowerCase().includes(search.toLowerCase()) ||
    s.student_class?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <PageHeader title="Reports" sub="Preview and download student report cards">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Select value={term} onChange={(e) => { setTerm(e.target.value); setPreviews({}); }} style={{ width: "auto" }}>
            <option>Term 1</option><option>Term 2</option><option>Term 3</option>
          </Select>
          {filtered.length > 0 && <Btn variant="success" onClick={downloadAll}>⬇ All ({filtered.length})</Btn>}
        </div>
      </PageHeader>

      {/* Notify Parents card */}
      <div style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 12, padding: "20px 24px", marginBottom: 24 }}>
        <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 15, color: "#e8eaf0", marginBottom: 4 }}>Notify Parents</div>
        <p style={{ fontSize: 12, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginBottom: 16 }}>
          Send result email notifications to parents for the selected term. Optionally filter by class.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Select value={notifyClass} onChange={(e) => setNotifyClass(e.target.value)} style={{ width: "auto", minWidth: 160 }}>
            <option value="">All classes</option>
            {(classes || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Btn variant="success" onClick={notifyParents} disabled={notifying}>
            {notifying ? "Sending…" : "✉ Notify Parents"}
          </Btn>
        </div>
      </div>

      <Input placeholder="Search students…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320, marginBottom: 20 }} />

      {loading ? <Spinner /> : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filtered.map((s) => {
              const key        = `${s._id}_${term}`;
              const preview    = previews[key];
              const isLoadingP = loadingPreview[key];
              const isDL       = downloading[key];
              return (
                <div key={s._id} style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 10, overflow: "hidden" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#131729", border: "1px solid #2a2f45", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 14, color: "#818cf8" }}>
                        {s.name?.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, fontFamily: "'Syne', sans-serif", color: "#e8eaf0" }}>{s.name}</div>
                        <div style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#6b7280" }}>{s.student_class} · {s._id?.slice(-8)}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {preview && (
                        <span style={{ fontSize: 11, fontFamily: "'DM Mono', monospace", color: preview.average >= 50 ? "#4ade80" : "#f87171", background: preview.average >= 50 ? "rgba(74,222,128,0.1)" : "rgba(248,113,113,0.1)", border: `1px solid ${preview.average >= 50 ? "#166534" : "#7f1d1d"}`, padding: "3px 10px", borderRadius: 20 }}>
                          avg {preview.average}%
                        </span>
                      )}
                      <Btn variant="ghost"   style={{ padding: "6px 13px", fontSize: 11 }} onClick={() => fetchPreview(s._id)} disabled={isLoadingP}>{isLoadingP ? "Loading…" : preview ? "Hide" : "Preview"}</Btn>
                      <Btn variant="success" style={{ padding: "6px 13px", fontSize: 11 }} onClick={() => downloadPDF(s._id, s.name)} disabled={isDL}>{isDL ? "…" : "⬇ PDF"}</Btn>
                    </div>
                  </div>
                  {preview && (
                    <div style={{ borderTop: "1px solid #1e2130", padding: "14px 20px", background: "#080b12" }}>
                      <div style={{ display: "flex", gap: 20, marginBottom: 12, flexWrap: "wrap" }}>
                        {[{ label: "Total", value: preview.total }, { label: "Average", value: `${preview.average}%` }, { label: "Subjects", value: preview.results?.length }, { label: "Term", value: preview.term }].map((kpi) => (
                          <div key={kpi.label} style={{ textAlign: "center", minWidth: 70 }}>
                            <div style={{ fontSize: 18, fontFamily: "'Syne', sans-serif", fontWeight: 800, color: "#c7d0ff" }}>{kpi.value}</div>
                            <div style={{ fontSize: 10, fontFamily: "'DM Mono', monospace", color: "#6b7280" }}>{kpi.label}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {preview.results?.map((r) => (
                          <div key={r.subject} style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 6, padding: "6px 12px", fontSize: 11, fontFamily: "'DM Mono', monospace" }}>
                            <span style={{ color: "#9ca3af" }}>{r.subject}</span>
                            <span style={{ color: "#c7d0ff", marginLeft: 8, fontWeight: 600 }}>{r.score ?? "—"}</span>
                            <span style={{ marginLeft: 6, color: GRADE_CLR[r.grade] || "#9ca3af" }}>{r.grade}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={(p) => load(p)} />
        </>
      )}
      {!loading && filtered.length === 0 && <EmptyState icon="◫" text="No students found" />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SETTINGS TAB
// ─────────────────────────────────────────────────────────────────────────────
function SettingsTab({ token, toast }) {
  const [scale,         setScale]         = useState([]);
  const [loadingScale,  setLoadingScale]  = useState(true);
  const [savingScale,   setSavingScale]   = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoExists,    setLogoExists]    = useState(false);
  const logoRef = useRef();

  useEffect(() => {
    fetch(`${API_BASE}/grading-scale`)
      .then((r) => r.json())
      .then((d) => { if (d.scale) setScale(d.scale); })
      .finally(() => setLoadingScale(false));

    fetch(`${API_BASE}/settings/logo`)
      .then((r) => setLogoExists(r.ok))
      .catch(() => setLogoExists(false));
  }, []);

  const saveScale = async () => {
    for (const entry of scale) {
      if (entry.min_score < 0 || entry.min_score > 100) { toast("Min scores must be between 0–100", "error"); return; }
    }
    setSavingScale(true);
    try {
      const res = await fetch(`${API_BASE}/grading-scale`, {
        method: "PUT", headers: authHeaders(token), body: JSON.stringify({ scale }),
      });
      if (!res.ok) throw new Error("Failed to save");
      toast("Grading scale updated");
    } catch (e) { toast(e.message, "error"); }
    setSavingScale(false);
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/settings/logo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      toast("Logo uploaded — PDF reports will use it immediately");
      setLogoExists(true);
    } catch (e) { toast(e.message, "error"); }
    setUploadingLogo(false);
    e.target.value = "";
  };

  const updateThreshold = (i, val) => {
    const n = parseInt(val, 10);
    if (isNaN(n)) return;
    setScale((prev) => prev.map((entry, idx) => idx === i ? { ...entry, min_score: n } : entry));
  };

  const updateRemark = (i, val) => {
    setScale((prev) => prev.map((entry, idx) => idx === i ? { ...entry, remark: val } : entry));
  };

  return (
    <div>
      <PageHeader title="Settings" sub="School logo and grading scale configuration" />

      {/* Logo upload */}
      <section style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 12, padding: "24px 28px", marginBottom: 28 }}>
        <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 16, color: "#e8eaf0", marginBottom: 6 }}>School Logo</div>
        <p style={{ fontSize: 12, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginBottom: 16 }}>
          PNG or JPG — appears in the PDF report card header. {logoExists ? "✓ Logo currently set." : "No logo uploaded yet."}
        </p>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#1e2130", border: "1px solid #2a2f45", color: "#9ca3af", borderRadius: 7, padding: "10px 18px", fontSize: 12, fontFamily: "'DM Mono', monospace", cursor: "pointer", fontWeight: 600, letterSpacing: "0.05em" }}>
          {uploadingLogo ? "Uploading…" : logoExists ? "Replace Logo" : "↑ Upload Logo"}
          <input ref={logoRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleLogoUpload} disabled={uploadingLogo} />
        </label>
      </section>

      {/* Grading scale */}
      <section style={{ background: "#0a0d16", border: "1px solid #1e2130", borderRadius: 12, padding: "24px 28px" }}>
        <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 16, color: "#e8eaf0", marginBottom: 6 }}>Grading Scale</div>
        <p style={{ fontSize: 12, fontFamily: "'DM Mono', monospace", color: "#6b7280", marginBottom: 20 }}>
          Set the minimum score for each grade. Changes apply to all new report cards.
        </p>

        {loadingScale ? <Spinner /> : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "80px 1fr 1fr", gap: "8px 12px", alignItems: "center", marginBottom: 8 }}>
              {["Grade", "Min Score (0–100)", "Remark"].map((h) => (
                <div key={h} style={{ fontSize: 10, fontFamily: "'DM Mono', monospace", color: "#4b5563", textTransform: "uppercase", letterSpacing: "0.08em" }}>{h}</div>
              ))}
            </div>
            {scale.map((entry, i) => (
              <div key={entry.grade} style={{ display: "grid", gridTemplateColumns: "80px 1fr 1fr", gap: "8px 12px", alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 18, color: GRADE_CLR[entry.grade] || "#e8eaf0" }}>{entry.grade}</span>
                <Input
                  type="number" min={0} max={100}
                  value={entry.min_score}
                  onChange={(e) => updateThreshold(i, e.target.value)}
                />
                <Input
                  value={entry.remark}
                  onChange={(e) => updateRemark(i, e.target.value)}
                />
              </div>
            ))}
            <div style={{ marginTop: 16 }}>
              <Btn onClick={saveScale} disabled={savingScale}>{savingScale ? "Saving…" : "Save Scale"}</Btn>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
