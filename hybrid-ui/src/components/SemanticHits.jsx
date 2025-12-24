export default function SemanticHits({ hits }) {
  return (
    <table border="1" cellPadding="8" style={{ marginTop: "20px" }}>
      <thead>
        <tr>
          <th>ID</th>
          <th>Type</th>
          <th>Score</th>
        </tr>
      </thead>

      <tbody>
        {hits.map((h) => (
          <tr key={h.id}>
            <td>{h.ref_id}</td>
            <td>{h.type}</td>
            <td>{h.score.toFixed(4)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
