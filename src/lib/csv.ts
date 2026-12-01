/** CSV writer that also neutralises spreadsheet formula injection (cells starting with = + - @). */
export function toCsv(rows: (string | number | boolean | null | undefined | Date)[][]): string {
  return (
    rows
      .map((r) =>
        r
          .map((v) => {
            let s = v instanceof Date ? v.toISOString() : v === null || v === undefined ? "" : String(v);
            if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}
