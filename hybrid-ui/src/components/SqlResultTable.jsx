export default function SqlResultTable({ rows }) {
  if (!rows || rows.length === 0) return null;

  const columns = Object.keys(rows[0]);

  return (
    <div style={{ marginTop: "20px" }}>
      <h3 style={{ color: "#000", marginBottom: "10px" }}>SQL Result</h3>

      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          background: "#fff",
          borderRadius: "10px",
          overflow: "hidden",
          color: "#000",
          fontSize: "15px",
        }}
      >
        <thead style={{ background: "#f2f2f2" }}>
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                style={{
                  padding: "10px",
                  borderBottom: "1px solid #ddd",
                  textAlign: "left",
                  fontWeight: "600",
                  color: "#000",
                }}
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ borderBottom: "1px solid #eee" }}>
              {columns.map((col) => (
                <td
                  key={col}
                  style={{
                    padding: "10px",
                    color: "#000",
                    borderBottom: "1px solid #f5f5f5",
                  }}
                >
                  {String(row[col])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
