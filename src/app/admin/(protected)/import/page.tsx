import Link from "next/link";
import { connection } from "next/server";
import { LocalTime } from "@/components/CopyText";
import { UploadFormsButton } from "@/components/UploadFormsButton";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { listWindows, resolveWindow } from "@/lib/catalog";
import { extractionConfigured } from "@/lib/form-extract";
import { listImports } from "@/lib/form-import";
import { Flash, NoWindow, tableClass, WindowSwitcher } from "../../shared";

export default async function ImportPage(props: PageProps<"/admin/import">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  if (!win) return <NoWindow />;
  const imports = await listImports(win.id);
  const ready = extractionConfigured();

  return (
    <div className="max-w-4xl space-y-5">
      <Flash message={sp.msg} />
      <PageHeader
        title="Import paper forms"
        description="Scan the filled-in paper order forms into one PDF and upload it. Claude reads each dancer's name and the sizes circled, matches them to the roster and catalog, and shows you everything to check before it's added to anyone's order."
        actions={<WindowSwitcher windows={windows} current={win} path="/admin/import" />}
      />

      <Card className="p-5">
        {!ready && (
          <div className="mb-4">
            <Notice tone="danger">Form reading isn&apos;t set up yet: add an ANTHROPIC_API_KEY to the environment.</Notice>
          </div>
        )}
        <form action="/admin/import/upload" method="post" encType="multipart/form-data" className="space-y-4">
          <input type="hidden" name="window_id" value={win.id} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium">PDF of order forms (up to 4 MB)</span>
            <input type="file" name="file" accept="application/pdf,.pdf" required className="block text-sm" />
          </label>
          <UploadFormsButton disabled={!ready} />
          <p className="text-xs text-muted">
            The PDF is sent to Anthropic&apos;s Claude API to be read and isn&apos;t stored here; only what Claude read is kept for review.
            Larger stacks: scan in black and white, or split into several PDFs.
          </p>
        </form>
      </Card>

      <section>
        <h2 className="mb-2 text-base font-semibold">Uploads</h2>
        <Card className="overflow-x-auto">
          <table className={tableClass}>
            <thead><tr><th>Uploaded</th><th>File</th><th>Forms</th><th>Status</th></tr></thead>
            <tbody>
              {imports.length === 0 && <tr><td colSpan={4} className="text-muted">Nothing uploaded yet.</td></tr>}
              {imports.map((i) => (
                <tr key={i.id}>
                  <td className="text-muted"><LocalTime iso={i.created_at.toISOString()} /></td>
                  <td><Link href={`/admin/import/${i.id}`} className="font-medium text-brand">{i.filename}</Link></td>
                  <td className="tabular-nums">
                    {i.forms.length}
                    {i.imported_count + i.dismissed_count > 0 && <span className="text-xs text-muted"> · {i.imported_count} imported{i.dismissed_count ? `, ${i.dismissed_count} removed` : ""}</span>}
                  </td>
                  <td>
                    {i.status === "review" && <Badge tone="warn">{i.forms.length - i.imported_count - i.dismissed_count} to review</Badge>}
                    {i.status === "imported" && <Badge tone="ok">Imported</Badge>}
                    {i.status === "discarded" && <Badge>Discarded</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
