"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, ApiError } from "@/lib/api";
import { usePollingRefresh } from "@/lib/usePollingRefresh";
import { AvailabilityOut, AvailabilityStatus, LineupOut, MatchOut } from "@/lib/types";
import { Nav } from "@/components/Nav";
import {
  daysUntil,
  DartConnectLink,
  DatumOnbekendBadge,
  formatMatchDate,
  formatMatchDateOrUnknown,
  formatMatchDateShortOrUnknown,
  LocatieLink,
  StatusDot,
} from "@/components/StatusBadge";

// Zie functioneel ontwerp v1 sectie 11: herinnering vanaf N dagen voor de wedstrijd.
const REMINDER_DAYS_BEFORE = 3;

interface Row {
  match: MatchOut;
  availability: AvailabilityOut | null;
}

export default function SpelerPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-gray-400">🎯 Laden...</div>}>
      <SpelerPageInner />
    </Suspense>
  );
}

function SpelerPageInner() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState<Row[]>([]);
  const [lineups, setLineups] = useState<Map<number, LineupOut>>(new Map());
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<number | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setFetching(true);
    setError(null);
    try {
      const [matches, availabilities] = await Promise.all([
        api.get<MatchOut[]>("/matches?upcoming_only=true"),
        api.get<AvailabilityOut[]>("/availability/me"),
      ]);
      const byMatch = new Map(availabilities.map((a) => [a.match_id, a]));
      const combined = matches
        .map((match) => ({ match, availability: byMatch.get(match.id) ?? null }))
        .sort((a, b) => {
          // Een wedstrijd met een nog onbekende datum staat op de
          // achterhaalde, laatst bekende datum — die mag "rows[0]" (de
          // eerstvolgende wedstrijd hieronder) niet claimen vóór een
          // wedstrijd met een echte, naderende datum.
          if (a.match.datum_onbekend !== b.match.datum_onbekend) {
            return a.match.datum_onbekend ? 1 : -1;
          }
          return a.match.datum.localeCompare(b.match.datum);
        });
      setRows(combined);

      // Een captain kan de opstelling al voor meerdere wedstrijden vooruit
      // publiceren, dus niet alleen voor de eerstvolgende wedstrijd ophalen.
      const lineupResults = await Promise.all(
        combined.map(({ match }) =>
          api.get<LineupOut>(`/lineups/match/${match.id}`).catch(() => null)
        )
      );
      const publishedLineups = new Map<number, LineupOut>();
      lineupResults.forEach((result) => {
        if (result && result.published) publishedLineups.set(result.match_id, result);
      });
      setLineups(publishedLineups);
    } catch (err) {
      // Een stille achtergrondverversing die mislukt (bv. kortstondig geen
      // verbinding) mag de al geladen pagina niet vervangen door een
      // foutmelding — dat is alleen zinvol bij het allereerste laden.
      if (!silent) setError(err instanceof ApiError ? err.message : "Laden van gegevens mislukt");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    load();
  }, [user, loading, router, load]);

  usePollingRefresh(useCallback(() => load(true), [load]), 60_000);

  // Vanuit een melding (bv. "opstelling bekend") komt de gebruiker hier met
  // ?match=<id> — die wedstrijd meteen uitklappen en in beeld scrollen, in
  // plaats van 'm zelf te laten opzoeken in de lijst.
  useEffect(() => {
    if (fetching) return;
    const matchParam = searchParams.get("match");
    if (!matchParam) return;
    const matchId = Number(matchParam);
    if (!rows.some((row) => row.match.id === matchId)) return;

    setExpandedMatchId(matchId);
    document.getElementById(`match-${matchId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    router.replace("/speler");
  }, [fetching, rows, searchParams, router]);

  async function setStatus(matchId: number, status: AvailabilityStatus) {
    setBusy(true);
    try {
      const updated = await api.put<AvailabilityOut>(`/availability/${matchId}`, { status });
      setRows((prev) =>
        prev.map((row) => (row.match.id === matchId ? { ...row, availability: updated } : row))
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading || fetching) {
    return <div className="py-10 text-center text-gray-400">🎯 Laden...</div>;
  }

  if (error) {
    return (
      <div>
        <Nav />
        <p className="py-10 text-center text-gray-500">{error}</p>
      </div>
    );
  }

  const next = rows[0];
  const upcoming = rows;
  const nextLineup = next ? lineups.get(next.match.id) ?? null : null;
  const showReminder =
    !!next &&
    !next.match.datum_onbekend &&
    (next.availability?.status ?? "NO_RESPONSE") === "NO_RESPONSE" &&
    daysUntil(next.match.datum) <= REMINDER_DAYS_BEFORE &&
    daysUntil(next.match.datum) >= 0;

  return (
    <div>
      <Nav />
      <h1 className="mb-1 text-2xl font-bold">🎯 De Gouv</h1>
      <p className="mb-6 text-gray-500">Welkom {user?.naam}</p>

      {!next && <p className="text-gray-500">Geen aankomende wedstrijden gepland.</p>}

      {showReminder && (
        <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          🎯 Je hebt je beschikbaarheid voor{" "}
          <span className="font-medium">{formatMatchDate(next.match.datum)}</span> nog niet ingevuld.
        </div>
      )}

      {next && (
        <div className="mb-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-gray-500">
            Eerstvolgende wedstrijd
          </h2>
          <p className="mb-3 text-lg font-semibold capitalize">
            {formatMatchDateOrUnknown(next.match.datum, next.match.datum_onbekend)}
          </p>
          {next.match.datum_onbekend && (
            <p className="mb-2 text-sm">
              <DatumOnbekendBadge datum={next.match.datum} />
            </p>
          )}
          <p className="text-xl font-bold">{next.match.thuisteam}</p>
          <p className="text-gray-400">tegen</p>
          <p className="text-xl font-bold">{next.match.uitteam}</p>
          {next.match.locatie && (
            <p className="mt-2">
              <LocatieLink locatie={next.match.locatie} />
            </p>
          )}
          {next.match.dartconnect_url && (
            <p className="mt-1">
              <DartConnectLink url={next.match.dartconnect_url} completed={next.match.dartconnect_completed} />
            </p>
          )}

          {nextLineup && (
            <div className="mt-4 rounded-lg bg-green-50 p-3 text-sm">
              <p className="mb-1 font-medium text-green-800">🎯 Opstelling bekend</p>
              <p className="text-green-700">{nextLineup.player_naam.join(", ")}</p>
            </div>
          )}

          <h3 className="mb-3 mt-6 font-medium">Kun je spelen?</h3>
          <AvailabilityButtons
            status={next.availability?.status}
            disabled={busy}
            onChoose={(status) => setStatus(next.match.id, status)}
          />
        </div>
      )}

      <h3 className="mb-3 font-medium">Mijn komende wedstrijden</h3>
      <p className="mb-2 text-sm text-gray-500">Tik op een wedstrijd om je beschikbaarheid alvast in te vullen.</p>
      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
        {upcoming.map(({ match, availability }) => {
          const matchLineup = lineups.get(match.id);
          return (
          <li key={match.id} id={`match-${match.id}`}>
            <button
              onClick={() => setExpandedMatchId((id) => (id === match.id ? null : match.id))}
              className="grid w-full grid-cols-[4.5rem_1fr_auto] items-center gap-2 px-4 py-3 text-left text-sm hover:bg-gray-50"
            >
              <span className="whitespace-nowrap text-gray-500">
                {formatMatchDateShortOrUnknown(match.datum, match.datum_onbekend)}
                {match.datum_onbekend && (
                  <span title={`Nieuwe datum nog niet bekend (was ${formatMatchDate(match.datum)})`}> ⚠️</span>
                )}
              </span>
              <span className="min-w-0 truncate">
                {match.thuisteam} - {match.uitteam}
                {matchLineup && (
                  <span className="ml-1.5" title="Opstelling al bekend">
                    🎯
                  </span>
                )}
              </span>
              <StatusDot status={availability?.status ?? "NO_RESPONSE"} />
            </button>
            {expandedMatchId === match.id && (
              <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                {matchLineup && (
                  <p className="mb-3 text-sm">
                    <span className="font-medium text-green-800">🎯 Opstelling: </span>
                    <span className="text-green-700">{matchLineup.player_naam.join(", ")}</span>
                  </p>
                )}
                <AvailabilityButtons
                  status={availability?.status}
                  disabled={busy}
                  onChoose={(status) => setStatus(match.id, status)}
                />
              </div>
            )}
          </li>
          );
        })}
      </ul>
    </div>
  );
}

function AvailabilityButtons({
  status,
  disabled,
  onChoose,
}: {
  status: AvailabilityStatus | undefined;
  disabled?: boolean;
  onChoose: (status: AvailabilityStatus) => void;
}) {
  return (
    <div className="space-y-2">
      <StatusChoiceButton
        label="🟢 Ja, ik kan"
        active={status === "AVAILABLE"}
        disabled={disabled}
        onClick={() => onChoose("AVAILABLE")}
        color="green"
      />
      <StatusChoiceButton
        label="🔴 Nee, ik kan niet"
        active={status === "UNAVAILABLE"}
        disabled={disabled}
        onClick={() => onChoose("UNAVAILABLE")}
        color="red"
      />
      <StatusChoiceButton
        label="🟡 Alleen als het nodig is"
        active={status === "IF_NEEDED"}
        disabled={disabled}
        onClick={() => onChoose("IF_NEEDED")}
        color="yellow"
      />
    </div>
  );
}

function StatusChoiceButton({
  label,
  active,
  disabled,
  onClick,
  color,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  color: "green" | "red" | "yellow";
}) {
  const colorClasses = {
    green: active ? "bg-green-600 text-white border-green-600" : "border-green-300 text-green-700",
    red: active ? "bg-red-600 text-white border-red-600" : "border-red-300 text-red-700",
    yellow: active ? "bg-yellow-500 text-white border-yellow-500" : "border-yellow-300 text-yellow-700",
  }[color];

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full rounded-lg border-2 px-4 py-3 text-left font-semibold transition disabled:opacity-50 ${colorClasses}`}
    >
      {label}
    </button>
  );
}
