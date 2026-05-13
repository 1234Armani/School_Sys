import { useEffect } from "react";
import "../pages/styles.css";

export default function Toast({ msg, type = "success", onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2800);
    return () => clearTimeout(t);
  }, [onDone]);

  const isError = type === "error";
  return (
    <div
      className="toast"
      style={isError ? {
        background: "#7f1d1d",
        borderLeft: "4px solid #ef4444",
      } : {}}
    >
      {isError ? "✗" : "✓"} {msg}
    </div>
  );
}
