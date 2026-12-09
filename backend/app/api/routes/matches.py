from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_beheer, require_captain
from app.core.config import settings
from app.db.session import get_db
from app.models.availability import Availability
from app.models.match import Match
from app.models.player import Player
from app.models.season import Season
from app.models.enums import AvailabilityStatus, MatchStatus
from app.schemas.match import MatchCreate, MatchOut, MatchUpdate
from app.schemas.reminder import MatchReminderOut
from app.services.availability import reset_availability
from app.services.matches import MatchMergeError, merge_matches
from app.services.notifications import notify_all_players

router = APIRouter(prefix="/matches", tags=["matches"])


@router.get(
    "/reminders", response_model=list[MatchReminderOut], dependencies=[Depends(require_captain)]
)
def match_reminders(days: int | None = None, db: Session = Depends(get_db)):
    """Wedstrijden binnen N dagen met spelers die nog niet gereageerd hebben (ontwerp sectie 11)."""
    window = days if days is not None else settings.REMINDER_DAYS_BEFORE
    today = date.today()
    matches = (
        db.query(Match)
        .filter(
            Match.datum >= today,
            Match.datum <= today + timedelta(days=window),
            Match.status == MatchStatus.GEPLAND,
            # Een wedstrijd met een nog onbekende datum heeft de
            # beschikbaarheid net gereset (zie sync_team_fixtures) — spelers
            # kunnen daar nog niets zinnigs op reageren, dus geen herinnering
            # tot er weer een echte datum is.
            Match.datum_onbekend.is_(False),
        )
        .order_by(Match.datum)
        .all()
    )

    reminders: list[MatchReminderOut] = []
    for match in matches:
        counts = (
            db.query(Availability.status, func.count())
            .filter(Availability.match_id == match.id)
            .group_by(Availability.status)
            .all()
        )
        total = sum(count for _, count in counts)
        missing = next((count for s, count in counts if s == AvailabilityStatus.NO_RESPONSE), 0)
        if missing > 0:
            reminders.append(MatchReminderOut(match=match, total=total, missing=missing))
    return reminders


@router.get("", response_model=list[MatchOut])
def list_matches(
    upcoming_only: bool = False,
    season_id: int | None = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    query = db.query(Match)
    if upcoming_only:
        # Een wedstrijd met een nog onbekende datum (uitgesteld, nieuwe datum
        # nog niet bekend) hoort hier altijd bij, hoe oud de laatst bekende
        # (en inmiddels achterhaalde) datum ook is — anders verdwijnt zo'n
        # wedstrijd stilletjes uit ieders lijst zodra die oude datum voorbij is.
        query = query.filter(or_(Match.datum >= date.today(), Match.datum_onbekend.is_(True)))
    if season_id is not None:
        query = query.filter(Match.season_id == season_id)
    # Een wedstrijd met een nog onbekende datum heeft als datum-waarde de
    # achterhaalde, laatst bekende datum staan (zie hierboven) — die mag
    # niet meetellen als "eerstvolgende wedstrijd" alsof het een echte,
    # naderende datum is. Dus eerst alle wedstrijden met een echte datum op
    # volgorde, en pas daarna (ongeacht hun oude datum) de onbekende.
    return query.order_by(Match.datum_onbekend, Match.datum).all()


@router.get("/{match_id}", response_model=MatchOut)
def get_match(match_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wedstrijd niet gevonden")
    return match


@router.put("/{match_id}", response_model=MatchOut, dependencies=[Depends(require_beheer)])
def update_match(match_id: int, payload: MatchUpdate, db: Session = Depends(get_db)):
    match = db.get(Match, match_id)
    if not match:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wedstrijd niet gevonden")

    changes = payload.model_dump(exclude_unset=True)
    old_datum = match.datum
    for field, value in changes.items():
        setattr(match, field, value)

    # Beheer vult hier een echte datum in, dus die is dan per definitie weer
    # bekend — tenzij het formulier zelf al expliciet datum_onbekend meestuurt.
    if "datum" in changes and "datum_onbekend" not in changes:
        match.datum_onbekend = False

    # Een echte datumwijziging maakt eerder gegeven beschikbaarheid
    # onbetrouwbaar — "ja" voor donderdag zegt niets over de nieuwe datum.
    if "datum" in changes and match.datum != old_datum:
        reset_availability(db, match.id)

    db.commit()
    db.refresh(match)
    return match


@router.post(
    "/{keep_id}/merge/{duplicate_id}", response_model=MatchOut, dependencies=[Depends(require_beheer)]
)
def merge_duplicate_match(keep_id: int, duplicate_id: int, db: Session = Depends(get_db)):
    """Voegt `duplicate_id` samen in `keep_id` en verwijdert de dubbele
    wedstrijd — bv. na een sync die een handmatig ingevulde wedstrijd niet
    herkende en 'm per ongeluk een tweede keer aanmaakte."""
    keep = db.get(Match, keep_id)
    if not keep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wedstrijd niet gevonden")
    duplicate = db.get(Match, duplicate_id)
    if not duplicate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dubbele wedstrijd niet gevonden"
        )
    try:
        return merge_matches(db, keep, duplicate)
    except MatchMergeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("", response_model=MatchOut, dependencies=[Depends(require_beheer)])
def create_match(payload: MatchCreate, db: Session = Depends(get_db)):
    data = payload.model_dump()
    if data.get("season_id") is None:
        active_season = db.query(Season).filter(Season.actief.is_(True)).first()
        if active_season:
            data["season_id"] = active_season.id

    match = Match(**data)
    db.add(match)
    db.flush()

    # Maak meteen "geen antwoord"-beschikbaarheid aan voor alle actieve spelers.
    for player in db.query(Player).all():
        db.add(
            Availability(
                match_id=match.id,
                player_id=player.id,
                status=AvailabilityStatus.NO_RESPONSE,
            )
        )

    notify_all_players(
        db,
        type_="new_match",
        title=f"Nieuwe wedstrijd: {match.thuisteam} - {match.uitteam}",
        body=f"{match.datum.strftime('%d-%m-%Y')}" + (f" · 📍 {match.locatie}" if match.locatie else ""),
        match_id=match.id,
    )

    db.commit()
    db.refresh(match)
    return match
