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
                        await pagina.wait_for_timeout(2500)

                if ultimoErrore is not None:
                    raise ultimoErrore

                try:
                    await pagina.wait_for_selector("table tr", timeout=7000)
                except Exception:
                    pass

                if etichettaTab:
                    tabLocator = pagina.get_by_role("tab", name=etichettaTab, exact=True)
                    if await tabLocator.count() == 0 and "Classifica" in etichettaTab:
                        selettoriCandidati = (
                            '[role="tab"], .rz-tabview-nav li, .rz-tabview-nav a, '
                            '.rz-tabview-nav button, button, a'
                        )
                        tabLocator = pagina.locator(selettoriCandidati).filter(
                            has_text="Classifiche"
                        )
                        if await tabLocator.count() == 0:
                            tabLocator = pagina.locator(selettoriCandidati).filter(
                                has_text="Classifica"
                            )

                    if await tabLocator.count() > 0:
                        targetTab = tabLocator.first
                        try:
                            await targetTab.scroll_into_view_if_needed(timeout=3000)
                            await targetTab.click(timeout=3000)
                        except Exception:
                            try:
                                await targetTab.click(force=True, timeout=3000)
                            except Exception:
                                pass
                        await pagina.wait_for_timeout(1800)

                erroreVisibile = await pagina.locator("#blazor-error-ui").is_visible()
                if erroreVisibile:
                    raise RuntimeError(f"Errore applicativo Blazor rilevato su {url}")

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

            try:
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
            except Exception as exc:
                print(
                    f"Salto gara {numeroGara} nel girone {codiceGirone} ({squadraCasa} vs {squadraOspiti}): {exc}"
                )

        return gare

    def _estraiIntero(self, testo: str) -> int | None:
        pulito = "".join(ch for ch in (testo or "") if ch.isdigit())
        return int(pulito) if pulito else None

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

            # Caso 1: formato classico con squadra in celle[0] e 6 colonne numeriche in celle[1..6]
            vociSquadra = [t.strip() for t in celle[0].stripped_strings if t.strip()]
            nomeSquadra: str = vociSquadra[0] if vociSquadra else ""
            numeriClassici = [self._estraiIntero(celle[i].get_text(" ", strip=True)) for i in range(1, 7)]

            if nomeSquadra and not nomeSquadra.isdigit() and all(n is not None for n in numeriClassici):
                puntiVal, giocateVal, vinteVal, perseVal, svVal, spVal = numeriClassici  # type: ignore[misc]
            else:
                # Caso 2: eventuale colonna iniziale numerica seguita dal nome squadra e da almeno 6 numeri
                testi = [" ".join(c.get_text(" ", strip=True).split()) for c in celle]
                idxSquadra = -1
                for i, txt in enumerate(testi):
                    if txt and not txt.replace(".", "").isdigit() and len(txt) >= 2:
                        idxSquadra = i
                        break
                if idxSquadra == -1:
                    continue
                nomeSquadra = testi[idxSquadra]
                valoriDopo = [
                    n for n in (self._estraiIntero(t) for t in testi[idxSquadra + 1 :]) if n is not None
                ]
                if len(valoriDopo) < 6:
                    continue
                puntiVal, giocateVal, vinteVal, perseVal, svVal, spVal = valoriDopo[:6]

            posizioneCorrente += 1
            try:
                righe.append(
                    RigaClassifica(
                        codiceStagione=self.codiceStagione,
                        livello=self.livello,
                        codiceComitato=self.codiceComitato,
                        codiceGirone=codiceGirone,
                        posizione=posizioneCorrente,
                        nomeSquadraRaw=nomeSquadra,
                        punti=puntiVal,
                        giocate=giocateVal,
                        vinte=vinteVal,
                        perse=perseVal,
                        setVinti=svVal,
                        setPersi=spVal,
                    )
                )
            except Exception:
                continue

        if not righe:
            totTabelle = len(sopa.select("table"))
            totRighe = len(sopa.select("table tr"))
            primeRighe = [
                " | ".join(c.get_text(" ", strip=True) for c in tr.find_all("td", recursive=False)[:5])
                for tr in sopa.select("table tr")[:3]
            ]
            print(
                f"[DIAG CLASSIFICA {codiceGirone}] tabelle={totTabelle}, tr={totRighe}, primeRighe={primeRighe}"
            )

        return righe
