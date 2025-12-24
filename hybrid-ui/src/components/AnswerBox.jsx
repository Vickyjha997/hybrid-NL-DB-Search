export default function AnswerBox({ answer }) {
  if (!answer) return null;

  // Clean markdown formatting
  const cleanText = answer
    .replace(/\*\*/g, "")        // remove bold markers
    .replace(/\*/g, "")          // remove bullets
    .replace(/•/g, "")           // remove bullet symbol
    .replace(/\n\s*\n/g, "\n")   // remove extra empty lines
    .trim();

  return (
    <div
      style={{
        background: "white",
        border: "2px solid #ddd",
        padding: "25px",
        borderRadius: "12px",
        marginTop: "25px",
        lineHeight: "1.8",
        color: "#000",
        whiteSpace: "pre-line",
      }}
    >
      <h3 style={{ marginTop: 0, marginBottom: "15px", color: "#1976d2", fontSize: "22px", fontWeight: "600" }}>✅ Answer</h3>
      <p style={{ color: "#333", fontSize: "16px" }}>{cleanText}</p>
    </div>
  );
}
