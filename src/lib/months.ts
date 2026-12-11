const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: string): boolean {
  return MONTH_RE.test(value);
}

export function currentMonthKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(now);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthIndex - 1 + delta, 1));
  const nextYear = date.getUTCFullYear();
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${nextYear}-${nextMonth}`;
}

export function formatMonthLabel(month: string): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthIndex - 1, 15));
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function monthBounds(month: string): { start: string; end: string; yearStart: string; yearEnd: string } {
  const [year, monthIndex] = month.split("-").map(Number);
  const endMonth = monthIndex === 12 ? 1 : monthIndex + 1;
  const endYear = monthIndex === 12 ? year + 1 : year;
  return {
    start: `${month}-01`,
    end: `${endYear}-${String(endMonth).padStart(2, "0")}-01`,
    yearStart: `${year}-01-01`,
    yearEnd: `${year + 1}-01-01`,
  };
}

export function monthsBetween(start: string, end: string): string[] {
  const months: string[] = [];
  let cursor = start;
  while (cursor <= end && months.length < 240) {
    months.push(cursor);
    cursor = shiftMonth(cursor, 1);
  }
  return months;
}

export function shortMonth(month: string): string {
  const index = Number(month.slice(5, 7)) - 1;
  return ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"][index] ?? "";
}
