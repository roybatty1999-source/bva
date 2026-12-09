from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
from fipav_sync.connectors.base import BaseFipavConnector
from fipav_sync.models import RecordGara, RigaClassifica


class SolMilanoFipavConnector(BaseFipavConnector):
    """Connettore per il portale Blazor/Radzen sol.milano.federvolley.it."""

    async def caricaPaginaRenderizzata(self, url: str) -> str:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            pagina = await browser.new_page()
            try:
                await pagina.goto(url, wait_until="networkidle", timeout=int(self.timeoutSecondi * 1000))
                # Attende che la tabella dati Radzen compaia nel DOM
                await pagina.wait_for_selector("table.rz-grid-table, table", timeout=10000)

                erroreVisibile = await pagina.locator("#blazor-error-ui").is_visible()
                if erroreVisibile:
                    raise RuntimeError(f"Errore applicativo Blazor rilevato su {url}")

                return await pagina.content()
            finally:
                await browser.close()

    async def fetchCalendarioERisultati(
        self, codiceGirone: str, url: str
    ) -> list[RecordGara]:
        html: str = await self.caricaPaginaRenderizzata(url)
        sopa = BeautifulSoup(html, "html.parser")
        gare: list[RecordGara] = []
        # Qui inseriremo il mapping colonne appena vediamo una riga renderizzata
        _ = sopa
        return gare

    async def fetchClassifica(
        self, codiceGirone: str, url: str
    ) -> list[RigaClassifica]:
        html: str = await self.caricaPaginaRenderizzata(url)
        sopa = BeautifulSoup(html, "html.parser")
        righe: list[RigaClassifica] = []
        # Qui inseriremo il mapping colonne appena vediamo una riga renderizzata
        _ = sopa
        return righe
