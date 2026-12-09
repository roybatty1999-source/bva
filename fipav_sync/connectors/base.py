from abc import ABC, abstractmethod
from fipav_sync.models import LivelloFipav, RecordGara, RigaClassifica


class BaseFipavConnector(ABC):
    def __init__(
        self,
        codiceStagione: str,
        codiceComitato: str,
        livello: LivelloFipav,
        timeoutSecondi: float = 15.0,
    ) -> None:
        self.codiceStagione = codiceStagione
        self.codiceComitato = codiceComitato
        self.livello = livello
        self.timeoutSecondi = timeoutSecondi

    @abstractmethod
    async def fetchCalendarioERisultati(
        self, codiceGirone: str, url: str
    ) -> list[RecordGara]:
        """Recupera e valida le gare di un girone."""

    @abstractmethod
    async def fetchClassifica(
        self, codiceGirone: str, url: str
    ) -> list[RigaClassifica]:
        """Recupera e valida la classifica di un girone."""
