import { useState } from "react";
import "./styles.css";
import API_BASE from "../config";

export default function ResetPassword({ token, onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const handleReset = async () => {
    setError("");
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/teachers/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: password }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccess(true);
      } else {
        setError(data.detail || "Failed to reset password. The link may have expired.");
      }
    } catch {
      setError("Unable to connect to the server. Please try again.");
    }
    setLoading(false);
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-card-top">
          <div className="login-seal">A</div>
          <div className="login-title">Reset Password</div>
          <div className="login-sub">Accra Academy Portal</div>
        </div>
        <div className="login-body">
          <div className="login-section-label">Set New Password</div>

          {success ? (
            <>
              <div style={{
                background: "rgba(45,106,79,0.08)",
                border: "1px solid rgba(45,106,79,0.3)",
                color: "#2d6a4f",
                borderRadius: 8,
                padding: "10px 14px",
                fontSize: 13,
                marginBottom: 16,
              }}>
                Password reset successfully! You can now sign in with your new password.
              </div>
              <button className="btn-primary" onClick={onDone}>
                Go to Sign In
              </button>
            </>
          ) : (
            <>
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
                <label className="field-label">New Password</label>
                <input
                  className="field-input"
                  type="password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label">Confirm Password</label>
                <input
                  className="field-input"
                  type="password"
                  placeholder="••••••••"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleReset()}
                />
              </div>

              <button className="btn-primary" onClick={handleReset} disabled={loading}>
                {loading ? "Resetting…" : "Reset Password"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
