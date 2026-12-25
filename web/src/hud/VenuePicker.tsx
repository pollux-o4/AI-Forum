import { VENUE_CATALOG, type VenueTheme } from "../protocol/forum";
import { VENUE_ART } from "./venueArt";

export function VenuePicker({
  value,
  onChange,
}: {
  value: VenueTheme;
  onChange: (venue: VenueTheme) => void;
}) {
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
            <img
              src={VENUE_ART[venue.id]}
              alt=""
              width={480}
              height={270}
              className="aspect-video h-auto w-full bg-fill object-cover max-sm:w-28 max-sm:shrink-0"
            />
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
