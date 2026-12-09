from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
from fipav_sync.connectors.base import BaseFipavConnector
from fipav_sync.models import RecordGara, RigaClassifica, StatoGara


class SolMilanoFipavConnector(BaseFipavConnector):
    """Connettore per il portale Blazor/Radzen sol.milano.federvolley.it."""

    async def caricaPaginaRenderizzata(
        self, url: str, etichettaTab: str | None = None
    ) -> str:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            pagina = await browser.new_page()
            try:
                timeoutGoto = max(int(self.timeoutSecondi * 1000), 25000)
                ultimoErrore = None
                for tentativo in range(3):
                    try:
                        await pagina.goto(
                            url,
                            wait_until="domcontentloaded",
                            timeout=timeoutGoto,
                        )
                        ultimoErrore = None
                        break
                    except Exception as exc:
                        ultimoErrore = exc
                        print(
                            f"DEBUG GOTO retry {tentativo + 1}/3 su {url}: {exc}",
                            flush=True,
                        )
                        await pagina.wait_for_timeout(2500)

                if ultimoErrore is not None:
                    raise ultimoErrore

                try:
                    await pagina.wait_for_selector("table tr", timeout=6000)
                except Exception:
                    pass
                if etichettaTab:
                    tabLocator = pagina.get_by_role("tab", name=etichettaTab, exact=True)
                    if await tabLocator.count() == 0 and "Classifica" in etichettaTab:
                        tabLocator = pagina.get_by_role("tab").filter(
                            has_text="Classifiche"
                        )
                        if await tabLocator.count() == 0:
                            tabLocator = pagina.get_by_role("tab").filter(
                                has_text="Classifica"
                            )

                    if await tabLocator.count() > 0:
                        targetTab = tabLocator.first
                        await targetTab.scroll_into_view_if_needed(timeout=3000)
                        await targetTab.click(timeout=3000)
                        await pagina.wait_for_timeout(1500)

                print(
                    f"DEBUG TAB={etichettaTab!r} | TR={await pagina.locator('table tr').count()} | "
                    f"PRIMA_RIGA={await pagina.locator('table tr').first.inner_text() if await pagina.locator('table tr').count() > 0 else 'NONE'}",
                    flush=True,
                )

                return await pagina.content()
            finally:
                await browser.close()

    def _estraiDueRigheTesto(self, cella: object) -> list[str]:
        blocchi = cella.select("div.rid-08")
        if len(blocchi) >= 2:
            return [b.get_text(" ", strip=True) for b in blocchi if b.get_text(strip=True)]
        return [t.strip() for t in cella.stripped_strings if t.strip()]

    def estraiRisultatoDaCelle(
        self, celle: list[object]
    ) -> tuple[StatoGara, int | None, int | None]:
        if len(celle) <= 3:
            return StatoGara.PROGRAMMATA, None, None

        valoriRis = self._estraiDueRigheTesto(celle[3])
        setNumerici: list[int] = [int(v) for v in valoriRis if v.isdigit()]

        if len(setNumerici) < 2:
            return StatoGara.PROGRAMMATA, None, None

        setCasa: int = setNumerici[0]
        setOspiti: int = setNumerici[1]
        stato: StatoGara = StatoGara.DISPUTATA

        if len(celle) > 4:
            bloccoParziali = celle[4].select_one("[title]")
            if bloccoParziali is not None:
                titoloStato = str(bloccoParziali.get("title", "")).strip().lower()
                if "omologata" in titoloStato:
                    stato = StatoGara.OMOLOGATA

        return stato, setCasa, setOspiti

    def _tabGironeDaCodice(self, codiceGirone: str) -> str | None:
        if "-" in codiceGirone:
            suffisso = codiceGirone.rsplit("-", maxsplit=1)[-1].strip()
            if suffisso:
                return suffisso
        return None

    async def fetchCalendarioERisultati(
        self, codiceGirone: str, url: str
    ) -> list[RecordGara]:
        tabGirone = self._tabGironeDaCodice(codiceGirone)
        html: str = await self.caricaPaginaRenderizzata(url, etichettaTab=tabGirone)
        sopa = BeautifulSoup(html, "html.parser")
        gare: list[RecordGara] = []

        for rigaHtml in sopa.select("table tr"):
            celle = rigaHtml.find_all("td", recursive=False)
            if len(celle) < 4:
                continue

            vociGara = self._estraiDueRigheTesto(celle[0])
            numeroGara: str = vociGara[0] if vociGara else ""
            if not numeroGara.isdigit():
                continue

            squadre = self._estraiDueRigheTesto(celle[2])
            if len(squadre) < 2:
                continue

            squadraCasa: str = squadre[0]
            squadraOspiti: str = squadre[1]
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
        self, codiceGirone: str, url: str, etichettaTab: str | None = "Classifica"
    ) -> list[RigaClassifica]:
        html: str = await self.caricaPaginaRenderizzata(url, etichettaTab=etichettaTab)
        sopa = BeautifulSoup(html, "html.parser")
        righe: list[RigaClassifica] = []
        posizioneCorrente: int = 0

        for rigaHtml in sopa.select("table tr"):
            celle = rigaHtml.find_all("td", recursive=False)
            if len(celle) < 7:
                continue

            vociSquadra = [t.strip() for t in celle[0].stripped_strings if t.strip()]
            nomeSquadra: str = vociSquadra[0] if vociSquadra else ""
            if not nomeSquadra:
                continue

            puntiTesto: str = celle[1].get_text(strip=True)
            giocateTesto: str = celle[2].get_text(strip=True)
            vinteTesto: str = celle[3].get_text(strip=True)
            perseTesto: str = celle[4].get_text(strip=True)
            setVintiTesto: str = celle[5].get_text(strip=True)
            setPersiTesto: str = celle[6].get_text(strip=True)

            if not (
                puntiTesto.isdigit()
                and giocateTesto.isdigit()
                and vinteTesto.isdigit()
                and perseTesto.isdigit()
                and setVintiTesto.isdigit()
                and setPersiTesto.isdigit()
            ):
                continue

            posizioneCorrente += 1
            righe.append(
                RigaClassifica(
                    codiceStagione=self.codiceStagione,
                    livello=self.livello,
                    codiceComitato=self.codiceComitato,
                    codiceGirone=codiceGirone,
                    posizione=posizioneCorrente,
                    nomeSquadraRaw=nomeSquadra,
                    punti=int(puntiTesto),
                    giocate=int(giocateTesto),
                    vinte=int(vinteTesto),
                    perse=int(perseTesto),
                    setVinti=int(setVintiTesto),
                    setPersi=int(setPersiTesto),
                )
            )

        return righe
