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
      <legend className="title">무대 고르기</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {VENUE_CATALOG.map((venue) => (
          <label
            key={venue.id}
            className="choice has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-accent max-sm:flex max-sm:items-center"
          >
            <input
              type="radio"
              name="venue"
              value={venue.id}
              checked={value === venue.id}
              onChange={() => onChange(venue.id)}
              className="sr-only"
            />
            <span className="block aspect-video bg-fill max-sm:w-28 max-sm:shrink-0">
              {previews[venue.id] ? (
                <img
                  src={previews[venue.id]}
                  alt=""
                  className="animate-rise h-full w-full object-cover"
                />
              ) : null}
            </span>
            <span className="block px-4 py-3">
              <span className="block text-[0.9375rem] font-semibold">{venue.name}</span>
              <span className="hint block">{venue.subtitle}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
