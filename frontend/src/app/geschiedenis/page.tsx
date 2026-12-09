"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { LineupOut, MatchOut, SeasonOut } from "@/lib/types";
import { Nav } from "@/components/Nav";
import { DartConnectLink, formatMatchDate, LocatieLink } from "@/components/StatusBadge";
import { usePollingRefresh } from "@/lib/usePollingRefresh";

export default function GeschiedenisPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [matches, setMatches] = useState<MatchOut[]>([]);
  const [seasons, setSeasons] = useState<SeasonOut[]>([]);
  const [seasonFilter, setSeasonFilter] = useState("");
  const [fetching, setFetching] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [lineups, setLineups] = useState<Record<number, LineupOut>>({});

  const loadMatches = useCallback(async (seasonId: string) => {
    const query = seasonId ? `?season_id=${seasonId}` : "";
    const data = await api.get<MatchOut[]>(`/matches${query}`);
    const today = new Date().toISOString().slice(0, 10);
    // Een wedstrijd met een nog onbekende datum hoort hier nooit tussen,
    // ook niet als de laatst bekende (en inmiddels achterhaalde) datum
    // intussen in het verleden ligt — die wedstrijd is immers nog niet
    // gespeeld, enkel de nieuwe datum is nog niet bekend.
    const past = data
      .filter((m) => m.datum < today && !m.datum_onbekend)
      .sort((a, b) => b.datum.localeCompare(a.datum));
    setMatches(past);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    api
      .get<SeasonOut[]>("/seasons")
      .then(async (seasonsData) => {
        setSeasons(seasonsData);
        const active = seasonsData.find((s) => s.actief);
        const initial = active ? String(active.id) : "";
        setSeasonFilter(initial);
        await loadMatches(initial);
      })
      .finally(() => setFetching(false));
  }, [user, loading, router, loadMatches]);

  usePollingRefresh(
    useCallback(() => {
      loadMatches(seasonFilter).catch(() => {});
    }, [loadMatches, seasonFilter]),
    60_000
  );

  async function handleFilterChange(value: string) {
    setSeasonFilter(value);
    await loadMatches(value);
  }

  async function toggleExpand(matchId: number) {
    if (expanded === matchId) {
      setExpanded(null);
      return;
    }
    setExpanded(matchId);
    if (!lineups[matchId]) {
      const lineup = await api.get<LineupOut>(`/lineups/match/${matchId}`);
      setLineups((prev) => ({ ...prev, [matchId]: lineup }));
    }
  }

  if (loading || fetching) return <div className="py-10 text-center text-gray-400">Laden...</div>;

  return (
    <div>
      <Nav />
      <div className="mb-2 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Wedstrijdhistorie</h1>
        <select
          value={seasonFilter}
          onChange={(e) => handleFilterChange(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        >
          <option value="">Alle seizoenen</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.naam}
            </option>
          ))}
        </select>
      </div>
      <p className="mb-2 text-gray-500">Afgelopen wedstrijden met de gepubliceerde opstelling.</p>
      {(() => {
        const filteredSeason = seasons.find((s) => String(s.id) === seasonFilter);
        return filteredSeason?.stand_url ? (
          <a
            href={filteredSeason.stand_url}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-6 inline-block text-sm text-brand hover:underline"
          >
            📊 Bekijk de competitiestand en alle uitslagen ↗
          </a>
        ) : (
          <div className="mb-6" />
        );
      })()}

      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
        {matches.map((match) => {
          const lineup = lineups[match.id];
          return (
            <li key={match.id}>
              <div className="flex items-center gap-2 px-4 py-3 hover:bg-gray-50">
                <button
                  onClick={() => toggleExpand(match.id)}
                  className="flex flex-1 flex-col gap-1 text-left"
                >
                  <span className="text-sm text-gray-500 capitalize">{formatMatchDate(match.datum)}</span>
                  <span className="font-medium">
                    {match.thuisteam} - {match.uitteam}
                  </span>
                </button>
                {match.uitslag &&
                  (match.uitslag_url ? (
                    <a
                      href={match.uitslag_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-sm font-semibold text-brand hover:underline"
                    >
                      {match.uitslag}
                    </a>
                  ) : (
                    <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-sm font-semibold">
                      {match.uitslag}
                    </span>
                  ))}
              </div>
              {expanded === match.id && (
                <div className="space-y-2 border-t border-gray-100 bg-gray-50 px-4 py-3 text-sm">
                  {match.locatie && <LocatieLink locatie={match.locatie} />}
                  {match.dartconnect_url && (
                    <div>
                      <DartConnectLink url={match.dartconnect_url} completed={match.dartconnect_completed} />
                    </div>
                  )}
                  {!lineup && <p className="text-gray-400">Laden...</p>}
                  {lineup && lineup.published && lineup.player_naam.length > 0 && (
                    <p>
                      <span className="text-gray-500">Opgesteld: </span>
                      {lineup.player_naam.join(", ")}
                    </p>
                  )}
                  {lineup && (!lineup.published || lineup.player_naam.length === 0) && (
                    <p className="text-gray-400">Geen opstelling gepubliceerd.</p>
                  )}
                  {user && (user.rol === "CAPTAIN" || user.rol === "BEHEER") && (
                    <Link href={`/captain/${match.id}`} className="inline-block text-brand hover:underline">
                      Opstelling aanpassen →
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {matches.length === 0 && (
          <li className="px-4 py-6 text-center text-gray-400">Geen afgelopen wedstrijden</li>
        )}
      </ul>
    </div>
  );
}
