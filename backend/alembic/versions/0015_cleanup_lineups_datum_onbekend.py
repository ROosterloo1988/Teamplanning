"""opstellingen opruimen voor wedstrijden met een (weer) onbekende datum

Tot deze release werd een opstelling niet verwijderd als een wedstrijd
opnieuw naar "n.n.b." werd gezet of een echte datumwijziging kreeg (zie
reset_lineup() in app/services/lineups.py, nu ook aangeroepen naast de
al bestaande reset_availability()) — zo'n opstelling bleef dan ten
onrechte als "Opgesteld" zichtbaar, terwijl hij op de oude (achterhaalde)
datum sloeg. Deze migratie ruimt de bestaande, van vóór die fix daterende
gevallen op.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-12

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0015"
down_revision: Union[str, None] = "0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        DELETE FROM lineup_players
        WHERE lineup_id IN (
            SELECT lineups.id FROM lineups
            JOIN matches ON matches.id = lineups.match_id
            WHERE matches.datum_onbekend = true
        )
        """
    )
    op.execute(
        """
        DELETE FROM lineups
        USING matches
        WHERE lineups.match_id = matches.id AND matches.datum_onbekend = true
        """
    )


def downgrade() -> None:
    # Niet omkeerbaar: de verwijderde opstellingen zijn niet bewaard.
    pass
