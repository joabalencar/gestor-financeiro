import { copyFileSync } from "node:fs";
copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdf.worker-5.4.624.mjs");
