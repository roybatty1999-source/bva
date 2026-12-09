from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
from fipav_sync.connectors.base import BaseFipavConnector
from fipav_sync.models import RecordGara, RigaClassifica, StatoGara


class SolMilanoFipavConnector(BaseFipavConnector):
    """Connettore per il portale Blazor/Radzen sol.milano.federvolley.it."""

    async def caricaPaginaRenderizzata(self, url: str) -> str:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            pagina = await browser.new_page()
            try:
                await pagina.goto(
                    url,
                    wait_until="networkidle",
                    timeout=int(self.timeoutSecondi * 1000),
                )
                await pagina.wait_for_selector(
                    "table.rz-grid-table, table", timeout=10000
                )

                erroreVisibile = await pagina.locator("#blazor-error-ui").is_visible()
                if erroreVisibile:
                    raise RuntimeError(f"Errore applicativo Blazor rilevato su {url}")

                return await pagina.content()
            finally:
                await browser.close()

    def estraiRisultatoDaCelle(
        self, celle: list[object]
    ) -> tuple[StatoGara, int | None, int | None]:
        blocchiSet = celle[3].select("div.rid-08")
        setNumerici: list[int] = [
            int(b.get_text(strip=True))
            for b in blocchiSet
            if b.get_text(strip=True).isdigit()
        ]

        if len(setNumerici) < 2:
            return StatoGara.PROGRAMMATA, None, None

        setCasa: int = setNumerici[0]
        setOspiti: int = setNumerici[1]

        stato: StatoGara = StatoGara.DISPUTATA
        if len(celle) > 4:
            bloccoParziali = celle[4].select_one("div.rid-08[title]")
            if bloccoParziali is not None:
                titoloStato: str = str(bloccoParziali.get("title", "")).strip().lower()
                if "omologata" in titoloStato:
                    stato = StatoGara.OMOLOGATA

        return stato, setCasa, setOspiti

    async def fetchCalendarioERisultati(
        self, codiceGirone: str, url: str
    ) -> list[RecordGara]:
        html: str = await self.caricaPaginaRenderizzata(url)
        sopa = BeautifulSoup(html, "html.parser")
        gare: list[RecordGara] = []

        for rigaHtml in sopa.select("table tr"):
            celle = rigaHtml.find_all("td", recursive=False)
            if len(celle) < 4:
                continue

            blocchiGara = celle[0].select("div.rid-08")
            numeroGara: str = (
                blocchiGara[0].get_text(strip=True)
                if blocchiGara
                else celle[0].get_text(strip=True)
            )
            if not numeroGara.isdigit():
                continue

            squadreBlocchi = celle[2].select("div.rid-08")
            if len(squadreBlocchi) < 2:
                continue

            squadraCasa: str = squadreBlocchi[0].get_text(strip=True)
            squadraOspiti: str = squadreBlocchi[1].get_text(strip=True)

            stato, setCasa, setOspiti = self.estraiRisultatoDaCelle(celle)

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
        html: str = await self.caricaPaginaRenderizzata(url)
        sopa = BeautifulSoup(html, "html.parser")
        righe: list[RigaClassifica] = []
        _ = sopa
        return righe
