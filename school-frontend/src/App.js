import { useState, useEffect } from "react";
import Login from "./pages/Login";
import TeacherDashboard from "./pages/TeacherDashboard";
import AdminPanel from "./pages/AdminPanel";
import StudentPortal from "./pages/StudentPortal";
import ResetPassword from "./pages/ResetPassword";
import "./pages/styles.css";
import API_BASE from "./config";

const ADMIN_ID = "TCH-ADMIN-001";

function Header({ onLogout, isAdminUser, teacherName }) {
  return (
    <header className="header">
      <div className="header-brand">
        <div className="header-crest">A</div>
        <div>
          <div className="header-name">Accra Academy</div>
          <div className="header-sub">Academic Management System</div>
        </div>
      </div>
      <div className="header-right">
        <div className="header-badge">{isAdminUser ? "Admin" : "Teacher"}</div>
        {teacherName && (
          <span style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
            {teacherName}
          </span>
        )}
        <button className="logout-btn" onClick={onLogout}>Sign Out</button>
      </div>
    </header>
  );
}

function getResetToken() {
  return new URLSearchParams(window.location.search).get("reset_token") || "";
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [teacherName, setTeacherName] = useState("");
  const [showStudentPortal, setShowStudentPortal] = useState(false);
  const [resetToken, setResetToken] = useState(getResetToken);

  const isAdminUser = localStorage.getItem("teacher_id") === ADMIN_ID;

  useEffect(() => {
    if (loggedIn) {
      fetch(`${API_BASE}/teachers/me`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
        .then((r) => r.json())
        .then((d) => { if (d.name) setTeacherName(d.name); })
        .catch(() => {});
    }
  }, [loggedIn]);

  const handleLogin = () => {
    const justAdmin = localStorage.getItem("teacher_id") === ADMIN_ID;
    setIsAdmin(justAdmin);
    setLoggedIn(true);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("teacher_id");
    setLoggedIn(false);
    setIsAdmin(false);
    setTeacherName("");
  };

  if (resetToken) {
    return (
      <ResetPassword
        token={resetToken}
        onDone={() => {
          window.history.replaceState({}, "", window.location.pathname);
          setResetToken("");
        }}
      />
    );
  }

  if (showStudentPortal) {
    return <StudentPortal onBack={() => setShowStudentPortal(false)} />;
  }

  return (
    <div className="shell">
      {loggedIn && (
        <Header
          onLogout={handleLogout}
          isAdminUser={isAdminUser}
          teacherName={teacherName}
        />
      )}
      {!loggedIn ? (
        <Login
          onLogin={handleLogin}
          onStudentPortal={() => setShowStudentPortal(true)}
        />
      ) : isAdmin ? (
        <AdminPanel />
      ) : (
        <TeacherDashboard />
      )}
    </div>
  );
}
