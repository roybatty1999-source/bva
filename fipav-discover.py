import asyncio
import json
import re
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright

URLBASE = "https://www.sol.milano.federvolley.it/"
NOMISOCIETA = [
    "BOLLATE VOLLEY ACADEMY",
    "NEW TEAMVOLLEYBOLLATE"
]
FILEUSCITA = "gironiScoperti.json"


def contieneSquadraSocieta(testoPagina: str) -> list[str]:
    testoMaiuscolo = testoPagina.upper()
    trovate = []
    for nome in NOMISOCIETA:
        if nome in testoMaiuscolo:
            trovate.append(nome)
    return trovate


def estraiIdCampionatoDaUrl(url: str) -> str | None:
    parsed = urlparse(url)
    parametri = parse_qs(parsed.query)
    for chiave in ["campionato", "idCampionato", "id", "c"]:
        if chiave in parametri and parametri[chiave]:
            return parametri[chiave][0]
    match = re.search(r"(\d{6,8})", url)
    if match:
        return match.group(1)
    return None


async def raccogliLinkCampionati(page) -> list[dict]:
    await page.goto(URLBASE, wait_until="networkidle", timeout=60000)
    await page.wait_for_timeout(1500)

    linkTrovati = await page.evaluate("""
        () => {
            const risultati = [];
            const anchors = Array.from(document.querySelectorAll('a[href]'));
            for (const a of anchors) {
                const href = a.href || '';
                const testo = (a.innerText || a.textContent || '').trim();
                if (href && (href.includes('campionat') || href.includes('gare') || href.includes('classific') || /\\d{6,8}/.test(href))) {
                    risultati.push({ url: href, testo: testo });
                }
            }
            return risultati;
        }
    """)

    campionatiUnici = {}
    for item in linkTrovati:
        url = item["url"]
        idCamp = estraiIdCampionatoDaUrl(url)
        if idCamp and idCamp not in campionatiUnici:
            campionatiUnici[idCamp] = {
                "campionatoId": idCamp,
                "url": url,
                "titolo": item["testo"]
            }

    return list(campionatiUnici.values())


async def analizzaCampionato(page, camp: dict) -> list[dict]:
    risultatiCamp = []
    url = camp["url"]
    idCamp = camp["campionatoId"]

    try:
        await page.goto(url, wait_until="networkidle", timeout=45000)
        await page.wait_for_timeout(1000)
    except Exception as errore:
        print(f"Errore apertura {url}: {errore}")
        return risultatiCamp

    opzioniGironi = await page.evaluate("""
        () => {
            const opzioni = [];
            const selects = Array.from(document.querySelectorAll('select'));
            for (const sel of selects) {
                const idONome = (sel.id + ' ' + sel.name).toLowerCase();
                if (idONome.includes('giron') || sel.options.length > 0) {
                    for (const opt of Array.from(sel.options)) {
                        const val = (opt.value || '').trim();
                        const txt = (opt.text || '').trim();
                        if (val && txt && txt.length <= 25) {
                            opzioni.push({ selectId: sel.id, selectName: sel.name, value: val, label: txt });
                        }
                    }
                }
            }
            return opzioni;
        }
    """)

    if not opzioniGironi:
        testo = await page.inner_text("body")
        squadre = contieneSquadraSocieta(testo)
        if squadre:
            risultatiCamp.append({
                "campionatoId": idCamp,
                "titolo": camp["titolo"],
                "girone": "UNICO",
                "squadreTrovate": squadre,
                "url": url
            })
        return risultatiCamp

    gironiCandidati = []
    for opt in opzioniGironi:
        label = opt["label"]
        if re.match(r"^(Girone\s+)?[A-Z0-9]{1,3}$", label, re.IGNORECASE):
            gironiCandidati.append(opt)

    if not gironiCandidati:
        testo = await page.inner_text("body")
        squadre = contieneSquadraSocieta(testo)
        if squadre:
            risultatiCamp.append({
                "campionatoId": idCamp,
                "titolo": camp["titolo"],
                "girone": "DA_VERIFICARE",
                "squadreTrovate": squadre,
                "url": url
            })
        return risultatiCamp

    for gir in gironiCandidati:
        try:
            selettore = f"#{gir['selectId']}" if gir["selectId"] else f"select[name='{gir['selectName']}']"
            await page.select_option(selettore, value=gir["value"])
            await page.wait_for_timeout(1200)
            testo = await page.inner_text("body")
            squadre = contieneSquadraSocieta(testo)
            if squadre:
                lettera = re.sub(r"^Girone\s+", "", gir["label"], flags=re.IGNORECASE).strip()
                risultatiCamp.append({
                    "campionatoId": idCamp,
                    "titolo": camp["titolo"],
                    "girone": lettera,
                    "squadreTrovate": squadre,
                    "url": page.url
                })
        except Exception as errore:
            print(f"Errore selezione girone {gir['label']} su {idCamp}: {errore}")

    return risultatiCamp


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(locale="it-IT")
        page = await context.new_page()

        print("Ricerca campionati su sol.milano.federvolley.it...")
        campionati = await raccogliLinkCampionati(page)
        print(f"Trovati {len(campionati)} campionati candidati.")

        tuttiIRisultati = []
        for idx, camp in enumerate(campionati, start=1):
            print(f"[{idx}/{len(campionati)}] Controllo {camp['campionatoId']} - {camp['titolo']}...")
            trovati = await analizzaCampionato(page, camp)
            for item in trovati:
                print(f"  -> TROVATO: {item['campionatoId']} girone {item['girone']} ({', '.join(item['squadreTrovate'])})")
                tuttiIRisultati.append(item)

        await browser.close()

        with open(FILEUSCITA, "w", encoding="utf-8") as f:
            json.dump(tuttiIRisultati, f, indent=2, ensure_ascii=False)

        print(f"\nCompletato. Salvati {len(tuttiIRisultati)} risultati in {FILEUSCITA}.")


if __name__ == "__main__":
    asyncio.run(main())
