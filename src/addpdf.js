// PDF 하나를 문제집으로 저장. 모의고사면 시험을 알아보고 표시(exam)를 붙인다
import { pdfjs, opts as pdfOpts } from "./pdf.js";
import * as db from "./db.js";
import { recognize, title, byExamId } from "./exams.js";

export async function addPdf(f, slot) {
  const data = new Uint8Array(await f.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: data.slice(), ...pdfOpts }).promise;
  try {
    let exam = null;
    try { exam = recognize((await (await doc.getPage(1)).getTextContent()).items.map(i => i.str).join(" ")); } catch (e) {}
    // 자리를 골라 넣었으면 문제/해설 구분은 고른 자리를 따르고, 시험이 다르면 PDF에 적힌 시험을 따른다
    if (slot) exam = exam ? { id: exam.id, part: slot.part } : slot;
    const id = db.uid();
    const name = exam ? title(byExamId(exam.id)) + (exam.part === "a" ? " 해설" : "") : f.name.replace(/\.pdf$/i, "");
    const book = { id, name, size: f.size, pages: doc.numPages, added: Date.now(), lastPage: 1, ...(exam ? { exam } : {}) };
    await db.put("files", { id, blob: new Blob([data], { type: "application/pdf" }) });
    await db.put("books", book);
    return book;
  } finally { doc.destroy(); }
}
