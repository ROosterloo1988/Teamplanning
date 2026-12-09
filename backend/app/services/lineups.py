from sqlalchemy.orm import Session

from app.models.lineup import Lineup


def reset_lineup(db: Session, match_id: int) -> None:
    """Verwijdert een eventuele (gepubliceerde) opstelling voor deze wedstrijd.

    Nodig zodra de datum van een wedstrijd echt verandert (of weer onbekend
    wordt): een opstelling voor de oude datum zegt niets over wie er op de
    nieuwe datum kan — die moet de captain opnieuw samenstellen, anders
    blijft de oude selectie staan alsof die nog geldig is.
    """
    lineup = db.query(Lineup).filter(Lineup.match_id == match_id).first()
    if lineup:
        db.delete(lineup)
