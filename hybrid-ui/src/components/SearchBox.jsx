import { useState } from "react";

export default function SearchBox({ onAsk, disabled = false }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleAsk() {
    if (!question.trim() || disabled) return;
    setLoading(true);
    await onAsk(question);   // <-- CALLING onAsk
    setQuestion(""); // Clear input after asking
    setLoading(false);
  }

  function handleKeyPress(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAsk();
    }
  }

  return (
    <div style={{ marginBottom: "25px", display: "flex", gap: "12px" }}>
      <input
        type="text"
        placeholder="Ask your question... (Press Enter to submit)"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyPress={handleKeyPress}
        disabled={loading || disabled}
        style={{
          flex: 1,
          padding: "16px 20px",
          fontSize: "18px",
          borderRadius: "10px",
          border: "2px solid #ddd",
          outline: "none",
          opacity: (loading || disabled) ? 0.6 : 1,
          transition: "border-color 0.2s",
        }}
        onFocus={(e) => e.target.style.borderColor = "#1976d2"}
        onBlur={(e) => e.target.style.borderColor = "#ddd"}
      />

      <button
        onClick={handleAsk}
        disabled={loading || disabled}
        style={{
          padding: "16px 28px",
          background: "#1976d2",
          color: "white",
          border: "none",
          borderRadius: "10px",
          cursor: loading || disabled ? "not-allowed" : "pointer",
          fontSize: "18px",
          fontWeight: "500",
          transition: "background-color 0.2s",
          opacity: (loading || disabled) ? 0.6 : 1,
        }}
        onMouseEnter={(e) => {
          if (!loading && !disabled) e.target.style.background = "#1565c0";
        }}
        onMouseLeave={(e) => {
          if (!loading && !disabled) e.target.style.background = "#1976d2";
        }}
      >
        {loading ? "Searching..." : "Ask"}
      </button>
    </div>
  );
}
