import { useState } from "react";
import "./styles.css";
import API_BASE from "../config";

export default function Login({ onLogin, onStudentPortal }) {
  const [teacherId, setTeacherId] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotError, setForgotError] = useState("");

  const handleLogin = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/teachers/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacher_id: teacherId, password }),
      });
      const data = await res.json();
      if (data.access_token) {
        localStorage.setItem("token", data.access_token);
        localStorage.setItem("teacher_id", teacherId);
        onLogin();
      } else {
        setError(data.detail || "Invalid credentials. Please try again.");
      }
    } catch {
      setError("Unable to connect to the server. Please try again.");
    }
    setLoading(false);
  };

  const handleForgotPassword = async () => {
    setForgotError("");
    setForgotMsg("");
    if (!forgotEmail.trim()) {
      setForgotError("Please enter your email address.");
      return;
    }
    setForgotLoading(true);
    try {
      const res = await fetch(`${API_BASE}/teachers/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setForgotMsg(data.message);
      } else {
        setForgotError(data.detail || "Something went wrong. Please try again.");
        setForgotLoading(false);
        return;
      }
    } catch {
      setForgotError("Unable to connect to the server. Please try again.");
    }
    setForgotLoading(false);
  };

  if (showForgot) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="login-card-top">
            <div className="login-seal">A</div>
            <div className="login-title">Forgot Password</div>
            <div className="login-sub">Accra Academy Portal</div>
          </div>
          <div className="login-body">
            <div className="login-section-label">Password Reset</div>

            {forgotMsg ? (
              <div style={{
                background: "rgba(45,106,79,0.08)",
                border: "1px solid rgba(45,106,79,0.3)",
                color: "#2d6a4f",
                borderRadius: 8,
                padding: "10px 14px",
                fontSize: 13,
                marginBottom: 16,
              }}>
                {forgotMsg}
              </div>
            ) : (
              <>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>
                  Enter your registered email address and we'll send you a link to reset your password.
                </p>

                {forgotError && (
                  <div style={{
                    background: "rgba(155,35,53,0.08)",
                    border: "1px solid rgba(155,35,53,0.3)",
                    color: "#9b2335",
                    borderRadius: 8,
                    padding: "10px 14px",
                    fontSize: 13,
                    marginBottom: 16,
                  }}>
                    {forgotError}
                  </div>
                )}

                <div className="field-group">
                  <label className="field-label">Email Address</label>
                  <input
                    className="field-input"
                    type="email"
                    placeholder="your@email.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleForgotPassword()}
                  />
                </div>

                <button className="btn-primary" onClick={handleForgotPassword} disabled={forgotLoading}>
                  {forgotLoading ? "Sending…" : "Send Reset Link"}
                </button>
              </>
            )}

            <div style={{ textAlign: "center", marginTop: 20 }}>
              <button
                onClick={() => { setShowForgot(false); setForgotMsg(""); setForgotError(""); setForgotEmail(""); }}
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  fontSize: 13, color: "var(--gold)", textDecoration: "underline",
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                ← Back to Sign In
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-card-top">
          <div className="login-seal">A</div>
          <div className="login-title">Welcome Back</div>
          <div className="login-sub">Accra Academy Portal</div>
        </div>
        <div className="login-body">
          <div className="login-section-label">Staff Login</div>

          {error && (
            <div style={{
              background: "rgba(155,35,53,0.08)",
              border: "1px solid rgba(155,35,53,0.3)",
              color: "#9b2335",
              borderRadius: 8,
              padding: "10px 14px",
              fontSize: 13,
              marginBottom: 16,
            }}>
              {error}
            </div>
          )}

          <div className="field-group">
            <label className="field-label">Teacher ID</label>
            <input
              className="field-input"
              placeholder="e.g. TCH-2024-001"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label">Password</label>
            <input
              className="field-input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLogin()}
            />
          </div>

          <div style={{ textAlign: "right", marginBottom: 12 }}>
            <button
              onClick={() => setShowForgot(true)}
              style={{
                background: "none", border: "none", cursor: "pointer",
                fontSize: 12, color: "var(--muted)", textDecoration: "underline",
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              Forgot password?
            </button>
          </div>

          <button className="btn-primary" onClick={handleLogin} disabled={loading}>
            {loading ? "Signing in…" : "Sign In"}
          </button>

          <div style={{ textAlign: "center", marginTop: 20 }}>
            <button
              onClick={onStudentPortal}
              style={{
                background: "none", border: "none", cursor: "pointer",
                fontSize: 13, color: "var(--gold)", textDecoration: "underline",
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              View Student Results →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
