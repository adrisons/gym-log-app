/**
 * FR-001: the session's date-time, fixed at creation, user-editable. Reads
 * as a line of text under the title (ADR-0034); a native
 * `<input type="datetime-local">` lies over it, so tapping the text opens
 * the platform's own picker. A date still to come is said, not refused (spec
 * 019 FR-002): it is easy to pick by mistake.
 */
import { formatSessionDateTime } from '@/presentation/design/format-date';
import { isInFuture } from '@/application/date-range';
import './logging.css';

/** A year of five digits couldn't be stored or compared (ADR-0047). */
const LATEST = '9999-12-31T23:59';

function isoToLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `datetime-local`'s value has no timezone — parsed as local time (ECMA-262). */
function localInputValueToIso(value: string): string {
  return new Date(value).toISOString();
}

export interface SessionDateTimeFieldProps {
  value: string;
  onChange: (iso: string) => void;
}

export function SessionDateTimeField({
  value,
  onChange,
}: SessionDateTimeFieldProps) {
  return (
    <>
      <label className="session-date-label">
        <span className="detail marked" aria-hidden="true">
          {formatSessionDateTime(value)}
        </span>
        <input
          type="datetime-local"
          className="session-date-label__input"
          aria-label="Session date & time"
          max={LATEST}
          value={isoToLocalInputValue(value)}
          onClick={(event) => {
            // A desktop browser only opens the picker from its own glyph,
            // which is invisible here.
            try {
              event.currentTarget.showPicker?.();
            } catch {
              // Refused (e.g. inside a cross-origin frame): typing still works.
            }
          }}
          onChange={(event) => {
            if (event.target.value) {
              onChange(localInputValueToIso(event.target.value));
            }
          }}
        />
      </label>
      {/* Always there, so assistive technology announces what appears in it. */}
      <div role="status">
        {isInFuture(value) && (
          <p>This date is in the future. Insights won’t count it until then.</p>
        )}
      </div>
    </>
  );
}
