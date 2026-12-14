export function splitSql(sql: string): string[] {
  return sql
    .split(';')
    .map((part) => part.trim())
    .filter((part) => {
      const lines = part
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('--'));
      return lines.length > 0;
    });
}
