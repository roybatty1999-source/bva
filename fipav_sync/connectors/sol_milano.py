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
                await pagina.goto(
                    url,
                    wait_until="domcontentloaded",
                    timeout=int(self.timeoutSecondi * 1000),
                )
                await pagina.wait_for_selector(
                    "table.rz-grid-table, table", timeout=5000
                )

                if etichettaTab:
                    tabLocator = pagina.get_by_role("tab", name=etichettaTab)
                    if await tabLocator.count() > 0:
                        await tabLocator.first.click()
                        await pagina.wait_for_timeout(800)
                    else:
                        testoLocator = pagina.locator(
                            "button, a, div, span", has_text=etichettaTab
                        )
                        if await testoLocator.count() > 0:
                            await testoLocator.first.click()
                            await pagina.wait_for_timeout(800)

                erroreVisibile = await pagina.locator("#blazor-error-ui").is_visible()
                if erroreVisibile:
                    raise RuntimeError(f"Errore applicativo Blazor rilevato su {url}")
                    
                # In caricaPaginaRenderizzata, dopo il click eventuale sulla tab:
                print("DEBUG URL:", pagina.url, "| TITOLO:", await pagina.title())
                print("DEBUG TR count:", await pagina.locator("table tr").count())
                print("DEBUG RZ-DATA-ROW count:", await pagina.locator("table tr.rz-data-row").count())

                html_corrente = await pagina.content()
                sopa_debug = BeautifulSoup(html_corrente, "html.parser")
                for idx, tr in enumerate(sopa_debug.select("table tr")[:8]):
                    celle = tr.find_all(["td", "th"])
                    testi = [c.get_text(" ", strip=True) for c in celle]
                    print(
                        f"ROW {idx} class={tr.get('class')} n_celle={len(celle)} testi={testi}",
                        flush=True,
                    )
                for t_idx, tbl in enumerate(sopa_debug.select("table")):
                    prime_righe = [
                        [c.get_text(" ", strip=True) for c in r.find_all(["td", "th"])]
                        for r in tbl.select("tr")[:3]
                    ]
                    print(f"TABLE {t_idx} class={tbl.get('class')} rows={len(tbl.select('tr'))} sample={prime_righe}", flush=True)    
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
        self, codiceGirone: str, url: str, etichettaTab: str | None = "Classifica"
    ) -> list[RigaClassifica]:
        html: str = await self.caricaPaginaRenderizzata(url, etichettaTab=etichettaTab)
        sopa = BeautifulSoup(html, "html.parser")
        righe: list[RigaClassifica] = []
        posizioneCorrente: int = 0

        for rigaHtml in sopa.select("table tr.rz-data-row"):
            celle = rigaHtml.find_all("td", recursive=False)
            if len(celle) < 7:
                continue

            bloccoSquadra = celle[0].select_one("div.rid-09")
            nomeSquadra: str = (
                bloccoSquadra.get_text(strip=True)
                if bloccoSquadra is not None
                else celle[0].get_text(strip=True)
            )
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
