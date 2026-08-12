export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string;
}

/** Serializes rows to CSV (CRLF line endings, RFC 4180 quoting), given explicit column definitions. */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const lines = [columns.map((column) => escapeField(column.header)).join(',')];

  for (const row of rows) {
    lines.push(columns.map((column) => escapeField(column.value(row))).join(','));
  }

  return lines.join('\r\n') + '\r\n';
}

function escapeField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
