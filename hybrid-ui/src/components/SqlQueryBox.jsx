export default function SqlQueryBox({ sql }) {
  if (!sql) return null;

  return (
    <div
      style={{
        marginTop: "25px",
        background: "#ffffff",
        border: "2px solid #ddd",
        borderRadius: "12px",
        padding: "22px",
        color: "#000",
      }}
    >
      <h3 style={{ marginTop: 0, marginBottom: "15px", color: "#1976d2", fontSize: "20px", fontWeight: "600" }}>
        💾 SQL Query Used
      </h3>

      <pre
        style={{
          background: "#f7f7f7",
          padding: "18px",
          borderRadius: "10px",
          overflowX: "auto",
          margin: 0,
          whiteSpace: "pre-wrap",
          fontSize: "15px",
          color: "#000",
          lineHeight: "1.7",
          fontFamily: "monospace",
        }}
      >
        {sql}
      </pre>
    </div>
  );
}
