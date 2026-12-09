from bs4 import BeautifulSoup
import httpx
from fipav_sync.connectors.base import BaseFipavConnector
from fipav_sync.models import RecordGara, RigaClassifica, StatoGara


class HtmlTabellaFipavConnector(BaseFipavConnector):
    """Connettore generico per tabelle HTML standard."""

    async def scaricaHtml(self, url: str) -> str:
        intestazioni: dict[str, str] = {
            "User-Agent": "SocietaVolleySync/1.0"
        }
        async with httpx.AsyncClient(
            timeout=self.timeoutSecondi, headers=intestazioni
        ) as client:
            risposta = await client.get(url)
            risposta.raise_for_status()
            return risposta.text

    async def fetchCalendarioERisultati(
        self, codiceGirone: str, url: str
    ) -> list[RecordGara]:
        html: str = await self.scaricaHtml(url)
        sopa = BeautifulSoup(html, "html.parser")
        gare: list[RecordGara] = []

        for rigaHtml in sopa.select("table.calendario tbody tr"):
            celle = [td.get_text(strip=True) for td in rigaHtml.find_all("td")]
            if len(celle) < 4:
                continue

            numeroGara: str = celle[0]
            squadraCasa: str = celle[1]
            squadraOspiti: str = celle[2]
            risultatoTesto: str = celle[3]

            stato: StatoGara = StatoGara.PROGRAMMATA
            setCasa: int | None = None
            setOspiti: int | None = None

            if "-" in risultatoTesto:
                parti = risultatoTesto.split("-", maxsplit=1)
                setCasa = int(parti[0].strip())
                setOspiti = int(parti[1].strip())
                stato = StatoGara.OMOLOGATA

            gare.append(
                RecordGara(
                    codiceStagione=self.codiceStagione,
                    livello=self.livello,
                    codiceComitato=self.codiceComitato,
                    codiceGirone=codiceGirone,
                    numeroGara=numeroGara,
                    squadraCasaRaw=squadraCasa,
                    squadraOspitiRaw=squadraOspiti,
                    stato=stato,
                    setCasa=setCasa,
                    setOspiti=setOspiti,
                )
            )

        return gare

    async def fetchClassifica(
        self, codiceGirone: str, url: str
    ) -> list[RigaClassifica]:
        html: str = await self.scaricaHtml(url)
        sopa = BeautifulSoup(html, "html.parser")
        righe: list[RigaClassifica] = []

        for rigaHtml in sopa.select("table.classifica tbody tr"):
            celle = [td.get_text(strip=True) for td in rigaHtml.find_all("td")]
            if len(celle) < 8:
                continue

            righe.append(
                RigaClassifica(
                    codiceStagione=self.codiceStagione,
                    livello=self.livello,
                    codiceComitato=self.codiceComitato,
                    codiceGirone=codiceGirone,
                    posizione=int(celle[0]),
                    nomeSquadraRaw=celle[1],
                    punti=int(celle[2]),
                    giocate=int(celle[3]),
                    vinte=int(celle[4]),
                    perse=int(celle[5]),
                    setVinti=int(celle[6]),
                    setPersi=int(celle[7]),
                )
            )

        return righe
