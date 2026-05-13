import { useState } from "react";
import API_BASE from "../config";

function gradeColor(score) {
  if (score >= 80) return { text: "#2d6a4f", bar: "#2d6a4f", bg: "rgba(45,106,79,0.1)" };
  if (score >= 65) return { text: "#1e6091", bar: "#1e6091", bg: "rgba(30,96,145,0.1)" };
  if (score >= 50) return { text: "#9b6a00", bar: "#c9a84c", bg: "rgba(201,168,76,0.1)" };
  if (score >= 40) return { text: "#6b21a8", bar: "#a855f7", bg: "rgba(168,85,247,0.1)" };
  return { text: "#9b2335", bar: "#9b2335", bg: "rgba(155,35,53,0.1)" };
}

function gradeLetter(score) {
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 50) return "C";
  if (score >= 40) return "D";
  return "F";
}

export default function StudentPortal({ onBack }) {
  const [id, setId] = useState("");
  const [term, setTerm] = useState("Term 1");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const fetchReport = async () => {
    if (!id.trim()) return;
    setLoading(true);
    setNotFound(false);
    setReport(null);
    try {
      const res = await fetch(
        `${API_BASE}/results/report/${id.trim()}/${encodeURIComponent(term)}`
      );
      const data = await res.json();
      if (res.ok && data.name) setReport(data);
      else setNotFound(true);
    } catch {
      setNotFound(true);
    }
    setLoading(false);
  };

  const downloadPDF = async () => {
    setDownloading(true);
    try {
      const res = await fetch(
        `${API_BASE}/results/report/${id.trim()}/${encodeURIComponent(term)}/pdf`
      );
      if (!res.ok) throw new Error("Failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${report.name.replace(/\s+/g, "_")}_${term.replace(/\s+/g, "_")}_Report.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {}
    setDownloading(false);
  };

  const subjectsFilled = report?.results?.filter((r) => r.score > 0) ?? [];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;1,9..144,300&family=DM+Sans:wght@300;400;500&display=swap');
        .sp-root { min-height:100vh; background:#f5f0e8; font-family:'DM Sans',sans-serif; }
        .sp-topbar {
          background:#1a1612; padding:0 20px; height:56px;
          display:flex; align-items:center; justify-content:space-between;
          border-bottom:2px solid #8b5e3c; position:sticky; top:0; z-index:100;
        }
        .sp-topbar-title { font-family:'Fraunces',serif; font-size:16px; color:#f5f0e8; font-weight:300; }
        .sp-topbar-title em { font-style:italic; color:#c9a84c; }
        .sp-back-btn {
          background:none; border:1px solid rgba(255,255,255,0.2); color:rgba(255,255,255,0.7);
          padding:6px 14px; border-radius:7px; cursor:pointer; font-size:12px;
          font-family:'DM Sans',sans-serif; transition:all 0.15s; white-space:nowrap; flex-shrink:0;
        }
        .sp-back-btn:hover { background:rgba(255,255,255,0.1); color:#fff; }
        .sp-body { max-width:760px; margin:0 auto; padding:28px 16px 80px; }
        .sp-search-card {
          background:#fff; border:1.5px solid #d4cfc4; border-radius:14px;
          padding:22px 20px 20px; margin-bottom:24px;
        }
        .sp-search-label {
          font-size:11px; font-weight:500; color:#9e9689;
          text-transform:uppercase; letter-spacing:0.08em; margin-bottom:14px;
        }
        .sp-search-row { display:flex; gap:10px; flex-wrap:wrap; }
        .sp-id-input {
          flex:1; min-width:140px; background:#faf7f2; border:1.5px solid #ddd8cc;
          border-radius:8px; padding:11px 14px; font-family:'DM Sans',sans-serif;
          font-size:14px; color:#1a1612; outline:none; transition:border-color 0.15s;
        }
        .sp-id-input:focus { border-color:#8b5e3c; background:#fff; }
        .sp-term-select {
          background:#faf7f2; border:1.5px solid #ddd8cc; border-radius:8px;
          padding:11px 14px; font-family:'DM Sans',sans-serif; font-size:14px;
          color:#1a1612; cursor:pointer; outline:none; transition:border-color 0.15s;
        }
        .sp-term-select:focus { border-color:#8b5e3c; }
        .sp-search-btn {
          padding:11px 24px; background:#1a1612; color:#f5f0e8; border:none;
          border-radius:8px; font-family:'DM Sans',sans-serif; font-size:14px;
          font-weight:500; cursor:pointer; white-space:nowrap; transition:all 0.15s;
          width:100%;
        }
        .sp-search-btn:hover { background:#2d2620; }
        .sp-search-btn:disabled { opacity:0.45; cursor:not-allowed; }
        .sp-report-card { background:#fff; border:1.5px solid #d4cfc4; border-radius:14px; overflow:hidden; }
        .sp-report-head {
          background:linear-gradient(135deg,#1a1612 0%,#2d2620 100%);
          padding:20px 20px; border-bottom:2px solid #8b5e3c;
          display:flex; align-items:center; gap:14px; flex-wrap:wrap;
        }
        .sp-avatar {
          width:48px; height:48px; border-radius:50%;
          background:linear-gradient(135deg,#c9a84c,#e8c96b);
          display:flex; align-items:center; justify-content:center;
          font-family:'Fraunces',serif; font-size:20px; color:#1a1612; flex-shrink:0;
        }
        .sp-student-name { font-family:'Fraunces',serif; font-size:18px; color:#f5f0e8; font-weight:300; }
        .sp-report-meta { font-size:11px; color:#c9a84c; margin-top:3px; letter-spacing:0.06em; }
        .sp-avg-block { margin-left:auto; text-align:center; flex-shrink:0; }
        .sp-avg-value { font-family:'Fraunces',serif; font-size:32px; color:#c9a84c; line-height:1; }
        .sp-avg-label { font-size:10px; color:rgba(255,255,255,0.5); text-transform:uppercase; letter-spacing:0.08em; margin-top:2px; }
        .sp-results-list { padding:4px 0; }
        .sp-result-row {
          display:flex; align-items:center; padding:12px 20px; gap:10px;
          border-bottom:1px solid #ede8dc; transition:background 0.1s;
        }
        .sp-result-row:last-child { border-bottom:none; }
        .sp-result-row:hover { background:#faf7f2; }
        .sp-subject { flex:1; font-size:14px; font-weight:500; color:#1a1612; min-width:0; }
        .sp-bar-wrap { width:80px; height:5px; background:#e8e3d8; border-radius:3px; overflow:hidden; flex-shrink:0; }
        .sp-bar { height:100%; border-radius:3px; transition:width 0.6s ease; }
        .sp-score { font-family:'Fraunces',serif; font-size:18px; min-width:36px; text-align:right; flex-shrink:0; }
        .sp-grade-badge {
          display:inline-flex; align-items:center; justify-content:center;
          width:30px; height:30px; border-radius:7px; font-family:'Fraunces',serif;
          font-size:14px; font-weight:600; flex-shrink:0;
        }
        .sp-report-footer {
          padding:14px 20px; background:#f5f0e8; border-top:1.5px solid #d4cfc4;
          display:flex; justify-content:flex-end;
        }
        .sp-pdf-btn {
          display:inline-flex; align-items:center; gap:7px;
          padding:10px 22px; background:#8b5e3c; color:#fff; border:none;
          border-radius:8px; font-family:'DM Sans',sans-serif; font-size:13px;
          font-weight:500; cursor:pointer; transition:all 0.15s;
        }
        .sp-pdf-btn:hover { background:#7a5234; transform:translateY(-1px); }
        .sp-pdf-btn:disabled { opacity:0.45; cursor:not-allowed; transform:none; }
        .sp-empty { text-align:center; padding:48px 16px; color:#b0aa9e; }
        .sp-empty-icon { font-family:'Fraunces',serif; font-size:40px; font-style:italic; color:#d4cfc4; margin-bottom:10px; }
        .sp-empty-text { font-size:14px; }

        @media (max-width:600px) {
          .sp-topbar-title .sp-title-full { display:none; }
          .sp-topbar-title .sp-title-short { display:inline; }
          .sp-bar-wrap { display:none; }
          .sp-result-row { padding:11px 14px; }
          .sp-report-head { padding:16px 14px; }
          .sp-avg-block { margin-left:0; }
          .sp-search-btn { width:100%; }
          .sp-report-footer { padding:12px 14px; }
          .sp-pdf-btn { width:100%; justify-content:center; }
        }
        @media (min-width:601px) {
          .sp-topbar { padding:0 32px; height:60px; }
          .sp-topbar-title { font-size:18px; }
          .sp-body { padding:40px 24px 80px; }
          .sp-search-card { padding:28px 28px 24px; }
          .sp-search-btn { width:auto; }
          .sp-title-short { display:none; }
        }
      `}</style>

      <div className="sp-root">
        <div className="sp-topbar">
          <div className="sp-topbar-title">
            <span className="sp-title-full">Accra Academy &nbsp;·&nbsp; <em>Student Results</em></span>
            <span className="sp-title-short"><em>Student Results</em></span>
          </div>
          <button className="sp-back-btn" onClick={onBack}>← Staff Login</button>
        </div>

        <div className="sp-body">
          <div className="sp-search-card">
            <div className="sp-search-label">Look up your results</div>
            <div className="sp-search-row">
              <input
                className="sp-id-input"
                placeholder="Enter Student ID"
                value={id}
                onChange={(e) => setId(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchReport()}
              />
              <select
                className="sp-term-select"
                value={term}
                onChange={(e) => { setTerm(e.target.value); setReport(null); setNotFound(false); }}
              >
                <option>Term 1</option>
                <option>Term 2</option>
                <option>Term 3</option>
              </select>
              <button className="sp-search-btn" onClick={fetchReport} disabled={loading}>
                {loading ? "Loading…" : "View Report"}
              </button>
            </div>
          </div>

          {notFound && (
            <div className="sp-empty">
              <div className="sp-empty-icon">∅</div>
              <div className="sp-empty-text">No results found for this Student ID and term.</div>
            </div>
          )}

          {report && (
            <div className="sp-report-card">
              <div className="sp-report-head">
                <div className="sp-avatar">{report.name?.charAt(0)}</div>
                <div>
                  <div className="sp-student-name">{report.name}</div>
                  <div className="sp-report-meta">
                    {report.class} &nbsp;·&nbsp; {report.term} &nbsp;·&nbsp; {subjectsFilled.length} subject{subjectsFilled.length !== 1 ? "s" : ""}
                  </div>
                </div>
                <div className="sp-avg-block">
                  <div className="sp-avg-value">{report.average}</div>
                  <div className="sp-avg-label">Average %</div>
                </div>
              </div>

              <div className="sp-results-list">
                {report.results?.map((r, i) => {
                  const c = gradeColor(r.score);
                  const hasScore = r.score > 0 || r.grade !== "-";
                  return (
                    <div className="sp-result-row" key={i}>
                      <div className="sp-subject">{r.subject}</div>
                      <div className="sp-bar-wrap">
                        <div className="sp-bar" style={{ width: `${r.score}%`, background: c.bar }} />
                      </div>
                      <div className="sp-score" style={{ color: hasScore ? c.text : "#d4cfc4" }}>
                        {hasScore ? r.score : "—"}
                      </div>
                      <div
                        className="sp-grade-badge"
                        style={hasScore ? { background: c.bg, color: c.text } : { background: "#f0ebe0", color: "#b0aa9e" }}
                      >
                        {hasScore ? gradeLetter(r.score) : "·"}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="sp-report-footer">
                <button className="sp-pdf-btn" onClick={downloadPDF} disabled={downloading}>
                  {downloading ? "Generating…" : "⬇ Download PDF"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
