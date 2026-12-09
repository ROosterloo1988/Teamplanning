import { AvailabilityStatus } from "@/lib/types";

const LABELS: Record<AvailabilityStatus, string> = {
  AVAILABLE: "🟢 Kan",
  UNAVAILABLE: "🔴 Kan niet",
  IF_NEEDED: "🟡 Indien nodig",
  NO_RESPONSE: "⚪ Geen antwoord",
};

const DOTS: Record<AvailabilityStatus, string> = {
  AVAILABLE: "🟢",
  UNAVAILABLE: "🔴",
  IF_NEEDED: "🟡",
  NO_RESPONSE: "⚪",
};

export function StatusBadge({ status }: { status: AvailabilityStatus }) {
  return <span>{LABELS[status]}</span>;
}

// Alleen het kleurenbolletje, geen tekst — voor compacte lijsten waar de
// volledige status-tekst niet op één regel past.
export function StatusDot({ status }: { status: AvailabilityStatus }) {
  return <span title={LABELS[status]}>{DOTS[status]}</span>;
}

export function statusLabel(value: string | null): string {
  if (!value) return "—";
  return (LABELS as Record<string, string>)[value] ?? value;
}

export function daysUntil(datum: string): number {
  const target = new Date(datum + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatMatchDate(datum: string): string {
  const date = new Date(datum + "T00:00:00");
  return date.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
}

export function formatMatchDateShort(datum: string): string {
  const date = new Date(datum + "T00:00:00");
  return date.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
}

// Een wedstrijd die eerder wel een datum had, kan door Teambeheer weer op
// "n.n.b." gezet zijn (uitgesteld) — de datum-kolom blijft dan op de laatst
// bekende (en dus achterhaalde) waarde staan, zie backend. Die achterhaalde
// datum hoort nergens als dé datum getoond te worden: deze twee functies
// geven in plaats daarvan "datum nog niet bekend" terug.
export function formatMatchDateOrUnknown(datum: string, datumOnbekend: boolean): string {
  return datumOnbekend ? "Datum nog niet bekend" : formatMatchDate(datum);
}

export function formatMatchDateShortOrUnknown(datum: string, datumOnbekend: boolean): string {
  return datumOnbekend ? "n.n.b." : formatMatchDateShort(datum);
}

// Toelichting bij een datum die (nog) niet bekend is — `datum` is de laatst
// bekende, nu achterhaalde waarde, puur ter context (bv. "was 10 december").
export function DatumOnbekendBadge({ datum }: { datum?: string } = {}) {
  return (
    <span
      className="text-amber-600"
      title="Teambeheer heeft deze wedstrijd uitgesteld; de nieuwe datum is nog niet bekend"
    >
      ⚠️ nieuwe datum nog niet bekend
      {datum && <span className="text-gray-400"> (was {formatMatchDate(datum)})</span>}
    </span>
  );
}

// Link naar DartConnect (live tijdens de wedstrijd, erna de recap — zelfde
// URL, alleen het label verandert). `completed` komt rechtstreeks van
// DartConnect's eigen status, niet van onze `uitslag` — Teambeheer kan al
// een (tussen)stand doorgeven terwijl de wedstrijd op DartConnect nog
// gewoon live loopt.
export function DartConnectLink({ url, completed }: { url: string | null; completed: boolean }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      {completed ? "📺 Bekijk recap" : "📺 Live volgen"}
    </a>
  );
}

export function mapsUrl(locatie: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locatie)}`;
}

// Locatie als tikbare Google Maps-link — werkt met een volledig adres of
// alleen een zaalnaam, zodat je er meteen mee kunt navigeren.
export function LocatieLink({ locatie }: { locatie: string | null }) {
  if (!locatie) return null;
  return (
    <a
      href={mapsUrl(locatie)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      📍 {locatie}
    </a>
  );
}
