import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import type { Item } from "./catalog";
import { OTHER_ITEM, type ExtractedForm } from "./form-match";

// Reads scanned paper order forms with Claude. The PDF goes in as a document
// block; the answer comes back as JSON matching a schema built from this
// window's catalog, so item names line up with what we can import.

export const FORM_MODEL = "claude-opus-5-5";
/** Vercel rejects request bodies over 4.5 MB, so uploads stay under this. */
export const MAX_PDF_BYTES = 4 * 1024 * 1024;

export class ExtractError extends Error {}

export function extractionConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function schemaFor(items: Item[]) {
  const names = [...new Set(items.map((i) => i.name))];
  const Line = z.object({
    item: z.enum([OTHER_ITEM, ...names] as [string, ...string[]]).describe(`The catalog item this line is, or "${OTHER_ITEM}" if it matches none.`),
    item_as_written: z.string().describe("The item as it appears on the form."),
    size_group: z.enum(["youth", "adult", "unknown"]).describe("Which size row the mark is in."),
    size: z.string().nullable().describe("The size label exactly as printed next to the mark, or null if no size is marked."),
    color: z.string().nullable(),
    qty: z.number().int().describe("How many of this size. 1 unless a number is written."),
    printed_name: z.string().nullable().describe("Name to print on the item, if one is written."),
    embroidery_text: z.string().nullable().describe("Embroidery text, if any is written."),
    unclear: z.boolean().describe("True when the mark or writing is hard to read and you had to guess."),
    note: z.string().nullable().describe("What was unclear, or anything else the studio should know about this line."),
  });
  const Form = z.object({
    pages: z.array(z.number().int()).describe("1-based PDF page numbers this dancer's form is on."),
    dancer_first_name: z.string(),
    dancer_last_name: z.string(),
    parent_name: z.string().nullable(),
    parent_email: z.string().nullable(),
    team: z.string().nullable(),
    lines: z.array(Line).describe("One entry per item and size marked. Two sizes of one item are two entries."),
    notes: z.string().nullable().describe("Anything about this form the studio should check: unreadable name, crossed-out choices, a message from the parent."),
  });
  return z.object({
    forms: z.array(Form).describe("One entry per dancer, in page order, across every form in the PDF. Leave out blank forms."),
    document_notes: z.string().nullable().describe("Pages that aren't order forms, or problems with the scan."),
  });
}

function catalogText(items: Item[]): string {
  return items
    .map((i) => {
      const youth = i.sizes.filter((s) => s.size_group === "youth").map((s) => s.label);
      const adult = i.sizes.filter((s) => s.size_group === "adult").map((s) => s.label);
      return [
        `- ${i.name}${i.style_code ? ` (style ${i.style_code})` : ""}`,
        youth.length ? `youth sizes: ${youth.join(", ")}` : "",
        adult.length ? `adult sizes: ${adult.join(", ")}` : "",
        i.colors.length ? `colors: ${i.colors.join(", ")}` : "",
        i.printed_name ? "can have a printed name" : "",
        i.embroidery ? "can be embroidered" : "",
      ]
        .filter(Boolean)
        .join("; ");
    })
    .join("\n");
}

const SYSTEM = `You transcribe a dance studio's paper dancewear order forms so the studio can import them into its ordering system.

Each form is filled in by hand for one dancer: the dancer's name, often a parent's name and email, and a list of studio items where the parent circles or checks every size they want. One PDF usually holds many forms from many different families, one after another; a form may span more than one page.

Return one entry per dancer. Work out where each dancer's form starts and ends from the names and headers, and list the pages it is on. If one form names two or more dancers (siblings), split it into one entry per dancer, giving each dancer only the items marked for them and repeating the parent details on each; if you can't tell which items are whose, put them all on the first dancer and say so in that form's notes. If the same dancer appears on two forms, return both entries.

Report only what is written. A staff member reviews everything before it is imported, so when a mark, name or email is hard to read, give your best reading, set unclear to true, and say what was hard in the note rather than leaving it out. Copy emails character by character. Treat crossed-out choices as not ordered and mention them in the form's notes.`;

export async function extractForms(pdf: Buffer, items: Item[]): Promise<{ forms: ExtractedForm[]; documentNotes: string | null; model: string; inputTokens: number; outputTokens: number }> {
  if (!extractionConfigured()) throw new ExtractError("Form reading isn't set up: add ANTHROPIC_API_KEY.");
  if (items.length === 0) throw new ExtractError("This order window has no items to match against.");
  const client = new Anthropic();

  let message;
  try {
    // Streaming keeps long readings (many pages) from hitting HTTP timeouts.
    const stream = client.beta.messages.stream({
      model: FORM_MODEL,
      max_tokens: 64000,
      // If a safety classifier declines, retry on the default fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(schemaFor(items)) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") } },
            {
              type: "text",
              text: `These are the items on this season's form, with their size runs. Use these exact names and size labels where the form matches them:\n\n${catalogText(items)}\n\nTranscribe every dancer's form in the PDF.`,
            },
          ],
        },
      ],
    });
    message = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) throw new ExtractError(`Claude couldn't read that file: ${e.message}`);
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractError("The ANTHROPIC_API_KEY was rejected.");
    if (e instanceof Anthropic.RateLimitError) throw new ExtractError("Claude is busy (rate limited). Try again in a minute.");
    if (e instanceof Anthropic.APIError) throw new ExtractError(`Claude returned an error (${e.status}). Try again.`);
    throw e;
  }

  if (message.stop_reason === "refusal") throw new ExtractError("Claude declined to read this file.");
  if (message.stop_reason === "max_tokens") throw new ExtractError("That PDF has too many forms to read at once. Split it into smaller files.");
  const parsed = message.parsed_output;
  if (!parsed) throw new ExtractError("Claude's answer couldn't be read. Try again.");

  return {
    forms: parsed.forms,
    documentNotes: parsed.document_notes,
    model: message.model,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}
