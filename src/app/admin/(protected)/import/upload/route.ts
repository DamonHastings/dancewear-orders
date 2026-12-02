import { isAdmin } from "@/lib/auth";
import { getWindow } from "@/lib/catalog";
import { ExtractError, extractForms, MAX_PDF_BYTES } from "@/lib/form-extract";
import { createImport } from "@/lib/form-import";
import { listItems } from "@/lib/catalog";

// Reading a stack of forms can take a minute or two.
export const maxDuration = 300;

const back = (req: Request, path: string, msg?: string) =>
  Response.redirect(new URL(msg ? `${path}${path.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}` : path, req.url), 303);

/** Upload a PDF of paper order forms; Claude reads it and we store the result for review. */
export async function POST(req: Request) {
  if (!(await isAdmin())) return back(req, "/admin/login");
  const form = await req.formData();
  const windowId = String(form.get("window_id") ?? "");
  const file = form.get("file");
  const win = await getWindow(windowId);
  if (!win) return back(req, "/admin/import", "Couldn't import: pick an order window.");
  const page = `/admin/import?w=${win.id}`;
  if (!(file instanceof File) || file.size === 0) return back(req, page, "Couldn't import: choose a PDF first.");
  if (file.size > MAX_PDF_BYTES) return back(req, page, "Couldn't import: that PDF is over 4 MB. Split it into smaller files, or scan in black and white.");

  const pdf = Buffer.from(await file.arrayBuffer());
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return back(req, page, "Couldn't import: that file isn't a PDF.");

  try {
    const result = await extractForms(pdf, await listItems(win.id, { activeOnly: false }));
    const id = await createImport({
      window_id: win.id,
      filename: file.name.slice(0, 200) || "forms.pdf",
      forms: result.forms,
      document_notes: result.documentNotes,
      model: result.model,
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
    });
    return back(req, `/admin/import/${id}`);
  } catch (e) {
    if (e instanceof ExtractError) return back(req, page, `Couldn't import: ${e.message}`);
    console.error("form import failed", e);
    return back(req, page, "Couldn't import: something went wrong reading the forms. Try again.");
  }
}
