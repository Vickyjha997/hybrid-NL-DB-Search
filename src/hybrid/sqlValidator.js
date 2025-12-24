export function validateSafeSQL(sql) {
  const cleaned = sql.trim().toLowerCase();

  // Only allow SELECT
  if (!cleaned.startsWith("select"))
    throw new Error("❌ Only SELECT statements allowed.");

  // Disallow dangerous keywords
  const forbidden = [
    "delete ",
    "update ",
    "insert ",
    "drop ",
    "alter ",
    "truncate ",
    "create ",
    "grant ",
    "revoke ",
    ";",   // prevent stacked queries
  ];

  for (const word of forbidden) {
    if (cleaned.includes(word))
      throw new Error(`❌ Unsafe SQL: contains keyword "${word}"`);
  }

  return true;
}
