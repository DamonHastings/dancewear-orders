import { addFamilyAction } from "@/app/admin/actions";
import { buttonClass, Field, inputClass } from "./ui";

/**
 * Add a family by hand: optional name, parent emails, and up to four dancers
 * (more can be added on the family page). With a window, the family's order
 * can be started straight away.
 */
export function AddFamilyForm({ back, windowId, startOrder = false }: { back: string; windowId?: string; startOrder?: boolean }) {
  const cell = `${inputClass} h-9`;
  return (
    <form action={addFamilyAction} className="space-y-4">
      <input type="hidden" name="back" value={back} />
      {windowId && <input type="hidden" name="window_id" value={windowId} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Family name (optional)" hint={'Shown as "<last name> family" when blank.'}>
          <input name="name" className={inputClass} />
        </Field>
        <Field label="Parent emails (optional)" hint="Separate several with commas. Without one, the family can't sign in yet.">
          <input name="emails" className={inputClass} placeholder="parent@example.com" />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Dancers</legend>
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input name={`first_name_${i}`} required={i === 0} placeholder="First name" aria-label={`Dancer ${i + 1} first name`} className={cell} />
              <input name={`nickname_${i}`} placeholder="Nickname" aria-label={`Dancer ${i + 1} nickname`} className={cell} />
              <input name={`last_name_${i}`} placeholder="Last name" aria-label={`Dancer ${i + 1} last name`} className={cell} />
              <input name={`team_${i}`} placeholder="Team" aria-label={`Dancer ${i + 1} team`} className={cell} />
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Leave extra rows blank. You can add more dancers on the family page.</p>
      </fieldset>
      {windowId && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="start_order" value="1" defaultChecked={startOrder} className="size-4 accent-brand" />
          Start their order now
        </label>
      )}
      <button className={buttonClass()}>Add family</button>
    </form>
  );
}
