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

const broken = parseStatement(`Extrato da conta
Data,Documento,Histórico,Valor,Saldo
11/12/2026,00;66,Pix recebido Maria,8,00,"1.234,56"
09/12/2026,26;-652,Supermercado Extra,-189,90,"1.000,00"`);
if (!broken.ok || broken.rows.length !== 2) throw new Error(`broken ${JSON.stringify(broken)}`);
if (broken.rows[0].description !== "Pix recebido Maria" || broken.rows[0].amountCents !== 800 || broken.rows[0].kind !== "income") {
  throw new Error(`pix row ${JSON.stringify(broken.rows[0])}`);
}
if (broken.rows[1].description !== "Supermercado Extra" || broken.rows[1].category !== "Alimentação" || broken.rows[1].amountCents !== 18990) {
  throw new Error(`market row ${JSON.stringify(broken.rows[1])}`);
}

const balance = parseStatement(`11/12/2026;Uber viagem;-32,50;5000,00`);
if (!balance.ok || balance.rows[0].description !== "Uber viagem" || balance.rows[0].amountCents !== 3250 || balance.rows[0].kind !== "expense") {
  throw new Error(`balance ${JSON.stringify(balance)}`);
}

const typed = parseStatement(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261211<TRNAMT>42.10<FITID>x<MEMO>00;66<NAME>Supermercado Extra</STMTTRN>`);
if (!typed.ok || typed.rows[0].kind !== "expense" || typed.rows[0].description !== "Supermercado Extra" || typed.rows[0].amountCents !== 4210) {
  throw new Error(`typed ${JSON.stringify(typed)}`);
}
console.log("statement ok");
