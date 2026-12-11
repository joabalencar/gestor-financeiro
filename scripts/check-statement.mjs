import { register } from "node:module";

register("./ts-resolve.mjs", import.meta.url);

const { parseStatement } = await import("../src/lib/statement.ts");

const ofx = `OFXHEADER:100
<OFX>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>5200.00<FITID>sal-1<MEMO>Salario Mensal</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261211<TRNAMT>-189.90<FITID>mer-1<NAME>Supermercado Extra</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261212<TRNAMT>-45,80<FITID>ene-1<MEMO>Enel conta de luz</STMTTRN>
</OFX>`;

const csv = `Data;Descrição;Débito;Crédito
02/12/2026;Uber viagem;32,50;
03/12/2026;PIX recebido;;1.500,00
04/12/2026;Saldo do dia;0;`;

const ofxRows = parseStatement(ofx);
const csvRows = parseStatement(csv);
if (!ofxRows.ok || ofxRows.rows.length !== 3) throw new Error(`ofx ${JSON.stringify(ofxRows)}`);
if (ofxRows.rows[0].kind !== "income" || ofxRows.rows[0].category !== "Salário" || ofxRows.rows[0].amountCents !== 520000) {
  throw new Error(`salary ${JSON.stringify(ofxRows.rows[0])}`);
}
if (ofxRows.rows[1].kind !== "expense" || ofxRows.rows[1].category !== "Alimentação" || ofxRows.rows[1].amountCents !== 18990) {
  throw new Error(`market ${JSON.stringify(ofxRows.rows[1])}`);
}
if (ofxRows.rows[2].category !== "Contas Fixas" || ofxRows.rows[2].amountCents !== 4580) {
  throw new Error(`power ${JSON.stringify(ofxRows.rows[2])}`);
}
const again = parseStatement(ofx);
if (!again.ok || again.rows[0].fingerprint !== ofxRows.rows[0].fingerprint) throw new Error("fingerprint drifted");
if (!csvRows.ok || csvRows.rows.length !== 2) throw new Error(`csv ${JSON.stringify(csvRows)}`);
if (csvRows.rows[0].kind !== "expense" || csvRows.rows[0].category !== "Transporte" || csvRows.rows[0].amountCents !== 3250) {
  throw new Error(`uber ${JSON.stringify(csvRows.rows[0])}`);
}
if (csvRows.rows[1].kind !== "income" || csvRows.rows[1].amountCents !== 150000) {
  throw new Error(`pix ${JSON.stringify(csvRows.rows[1])}`);
}
console.log("statement ok");
