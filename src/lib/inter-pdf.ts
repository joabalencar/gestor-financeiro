import { validDate } from "./months";
const months =
  "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro".split(" ");
export async function interPdf(data: ArrayBuffer) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof window !== "undefined") pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker-5.4.624.mjs";
  const task = pdf.getDocument({ data: new Uint8Array(data), isEvalSupported: false, stopAtErrors: true });
  task.onPassword = () => {
    void task.destroy();
  };
  try {
    const doc = await task.promise;
    if (doc.numPages > 100) throw Error("Divida o PDF em períodos menores.");
    const lines: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const groups = new Map<number, { x: number; s: string }[]>();
      for (const item of (await page.getTextContent()).items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5]);
        const g = groups.get(y) ?? [];
        g.push({ x: item.transform[4], s: item.str.trim() });
        groups.set(y, g);
      }
      for (const [, items] of [...groups].sort((a, b) => b[0] - a[0]))
        lines.push(
          items
            .sort((a, b) => a.x - b.x)
            .map((e) => e.s)
            .join(" ")
            .replace(/\s+/g, " "),
        );
      page.cleanup();
    }
    return parseInterLines(lines);
  } finally {
    await task.destroy();
  }
}
export function parseInterLines(lines: string[]) {
  const invalid = "Não foi possível conferir todas as linhas deste PDF do Inter. Use o OFX ou CSV.";
  if (!lines.some((l) => /Banco Inter/i.test(l))) throw Error(invalid);
  let date = "",
    previous: number | undefined,
    opening = 0,
    closing: number | undefined;
  const csv = ["Data;Descrição;Valor"];
  const cents = (s: string) => Number(s.replace(/[^\d-]/g, ""));
  for (const l of lines) {
    const header = l.match(/^(\d{1,2}) de (\S+) de (\d{4}) Saldo do dia:\s*(-?R\$\s*[\d.]+,\d{2})/i);
    if (header) {
      if (date && previous !== closing) throw Error(invalid);
      date =
        header[3] +
        "-" +
        String(months.indexOf(header[2].toLowerCase()) + 1).padStart(2, "0") +
        "-" +
        header[1].padStart(2, "0");
      if (!validDate(date)) throw Error(invalid);
      closing = cents(header[4]);
      continue;
    }
    if (!date || !l.includes("R$")) continue;
    const m = l.match(/^(.+?)\s+(-?R\$\s*[\d.]+,\d\d)\s+(-?R\$\s*[\d.]+,\d\d)$/);
    if (!m) throw Error(invalid);
    const value = cents(m[2]),
      balance = cents(m[3]);
    if (previous === undefined) opening = balance - value;
    if (!value || Math.abs(value) > 100000000000 || (previous !== undefined && previous + value !== balance))
      throw Error(invalid);
    previous = balance;
    csv.push(date + ';"' + m[1].replaceAll('"', '""') + '";' + (value / 100).toFixed(2));
  }
  if (previous === undefined || previous !== closing) throw Error(invalid);
  return { text: csv.join("\n"), opening, closing: previous, count: csv.length - 1 };
}
