// src/hybrid/sqlParameterizer.js

export function parameterizeSQL(sql) {
  let values = [];
  let index = 1;

  return {
    sql: sql.replace(/'([^']*)'/g, (match, inner) => {
      // 1️⃣ Skip enum casts → 'ACTIVE'::"ProgramStatus"
      if (match.includes("::")) return match;

      // 2️⃣ Skip INTERVAL literals → INTERVAL '1 year'
      const before = sql.slice(0, sql.indexOf(match));
      if (before.trim().endsWith("INTERVAL")) return match;

      // 3️⃣ Skip date/time keywords like NOW()
      if (inner.toLowerCase() === "now()") return match;

      // 4️⃣ Safe value
      values.push(inner);
      return `$${index++}`;
    }),
    values,
  };
}
