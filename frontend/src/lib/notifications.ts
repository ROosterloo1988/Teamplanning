/** Bestemming voor "tik op deze melding" — captain/beheer hebben een eigen
 * wedstrijd-detailpagina, voor een speler bestaat die niet: daar tonen we de
 * wedstrijd uitgeklapt in de eigen lijst op /speler (zie app/speler/page.tsx). */
export function matchDestination(matchId: number, role: string | undefined): string {
  if (role === "CAPTAIN" || role === "BEHEER") {
    return `/captain/${matchId}`;
  }
  return `/speler?match=${matchId}`;
}
