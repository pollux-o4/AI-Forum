import { useEffect, useState } from "react";
import { VENUE_CATALOG, type VenueTheme } from "../protocol/forum";

export function VenuePicker({
  value,
  renderPreview,
  onChange,
}: {
  value: VenueTheme;
  renderPreview: (venue: VenueTheme) => Promise<string>;
  onChange: (venue: VenueTheme) => void;
}) {
  const [previews, setPreviews] = useState<Partial<Record<VenueTheme, string>>>({});
  useEffect(() => {
    let cancelled = false;
    for (const { id } of VENUE_CATALOG) {
      void renderPreview(id).then((url) => {
        if (!cancelled) setPreviews((prev) => ({ ...prev, [id]: url }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [renderPreview]);

  return (
    <fieldset>
      <legend className="panel-title">무대 고르기</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {VENUE_CATALOG.map((venue) => (
          <label
            key={venue.id}
            className="cursor-pointer overflow-hidden rounded-xl border border-slate-700 bg-slate-900 has-checked:border-amber-400 has-checked:ring-2 has-checked:ring-amber-400/60 has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="venue"
              value={venue.id}
              checked={value === venue.id}
              onChange={() => onChange(venue.id)}
              className="sr-only"
            />
            <span className="block aspect-video bg-slate-800">
              {previews[venue.id] ? (
                <img src={previews[venue.id]} alt="" className="h-full w-full" />
              ) : null}
            </span>
            <span className="block px-3 py-2">
              <span className="block text-sm font-semibold text-white">{venue.name}</span>
              <span className="hint block">{venue.subtitle}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
