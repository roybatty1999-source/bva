import asyncio
import getpass
import json
import os
import re
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

urlBase = "https://www.sol.milano.federvolley.it/"
urlLoginSocieta = "https://www.sol.milano.federvolley.it/societa"
urlMenuIscrizioni = "https://www.sol.milano.federvolley.it/menuiscrizioni"
fileUscita = "config/gironiScoperti.json"


def caricaFileEnvSeEsiste(percorsoEnv: str = ".env") -> None:
    envPath = Path(percorsoEnv)
    if not envPath.exists():
        return
    for riga in envPath.read_text(encoding="utf-8").splitlines():
        testo = riga.strip()
        if not testo or testo.startswith("#") or "=" not in testo:
            continue
        chiave, valore = testo.split("=", 1)
        chiavePulita = chiave.strip()
        valorePulito = valore.strip().strip('"').strip("'")
        if chiavePulita and chiavePulita not in os.environ:
            os.environ[chiavePulita] = valorePulito


def chiediCredenziali() -> tuple[str, str]:
    caricaFileEnvSeEsiste()
    utente = os.environ.get("FIPAV_USER", "").strip()
    password = os.environ.get("FIPAV_PASS", "").strip()

    if not utente:
        utente = input("Inserisci utente/codice società FIPAV: ").strip()
    if not password:
        password = getpass.getpass("Inserisci password FIPAV: ").strip()

    return utente, password


def estraiGenere(testo: str) -> str:
    upper = (testo or "").upper()
    if re.search(r"\bMASCHILE\b", upper) or re.search(r"(?:/|\b)M(?:/|\b|$)", upper):
        return "M"
    if re.search(r"\bFEMMINILE\b", upper) or re.search(r"(?:/|\b)F(?:/|\b|$)", upper):
        return "F"
    return ""


def normalizzaSigla(etichetta: str) -> str:
    testo = (etichetta or "").upper().strip()
    if not testo:
        return ""

    if re.search(r"\b4X4\b", testo):
        return "4X4"
    if re.search(r"\b4V4\b", testo):
        return "4V4"

    testo = re.sub(r"/(?!([MF])\b).*", "", testo)
    if " " in testo:
        primaParte = testo.split(" ", 1)[0].strip()
        if primaParte:
            testo = primaParte

    testo = testo.replace("/", "").replace("-", "").strip()
    testo = re.sub(r"^U(\d+[FM])$", r"\1", testo)
    return testo


def estraiSiglaDaRigaCampionato(testoRiga: str) -> str:
    parti = [p.strip() for p in re.split(r"\s{2,}|\t|\s+", (testoRiga or "").strip()) if p.strip()]
    for p in parti:
        pUpper = p.upper()
        if re.fullmatch(r"(?:[1-3][A-Z]{1,2}|[12]\d[FM]|4[VX]4|CR[FM]|CT[FM]|U\d+[FM])", pUpper):
            return pUpper
    return ""


def sigleCompatibili(siglaIscrizione: str, siglaCampionato: str, contestoRiga: str = "") -> bool:
    a = normalizzaSigla(siglaIscrizione)
    b = normalizzaSigla(siglaCampionato)
    if not a or not b:
        return False

    if a == b:
        genIscr = estraiGenere(siglaIscrizione)
        genCamp = estraiGenere(siglaCampionato) or estraiGenere(contestoRiga)
        if genIscr and genCamp and genIscr != genCamp:
            return False
        return True

    return False


async def eseguiLoginSocieta(pagina, utente: str, password: str) -> None:
    print(f"Apro pagina login {urlLoginSocieta}...")
    await pagina.goto(urlLoginSocieta, wait_until="domcontentloaded", timeout=60000)

    pwVisibile = None
    for _ in range(15):
        for frame in pagina.frames:
            campiPw = frame.locator("input[type='password']")
            if await campiPw.count() > 0:
                candidato = campiPw.first
                if await candidato.is_visible():
                    pwVisibile = candidato
                    break
        if pwVisibile is not None:
            break
        await pagina.wait_for_timeout(1000)

    if pwVisibile is None:
        urlAttuale = pagina.url
        anteprimaTesto = re.sub(r"\s+", " ", await pagina.inner_text("body")).strip()[:220]
        print(f"Nessun input[type='password'] visibile su {urlAttuale}. Testo: {anteprimaTesto}")
        return

    campoUtente = pagina.locator(
        "input[type='text'], input[type='email'], input:not([type='password']):not([type='hidden'])"
    ).first
    if await campoUtente.count() > 0 and await campoUtente.is_visible():
        await campoUtente.click(timeout=3000)
        await campoUtente.fill(utente)

    await pwVisibile.click(timeout=3000)
    await pwVisibile.fill(password)

    btnAccedi = pagina.locator(
        "button[type='submit'], button:has-text('Accedi'), button:has-text('Login'), button:has-text('Entra'), input[type='submit']"
    ).first
    if await btnAccedi.count() > 0:
        await btnAccedi.click(timeout=5000)
        await pagina.wait_for_timeout(3500)


async def estraiCoppieTabellaVisibile(pagina) -> list[dict]:
    return await pagina.evaluate("""
        () => {
            const risultati = [];
            for (const tbl of document.querySelectorAll('table')) {
                const rows = Array.from(tbl.querySelectorAll('tr'));
                if (!rows.length) continue;

                const headerCells = Array.from(rows[0].querySelectorAll('th, td')).map(c =>
                    (c.innerText || '').replace(/\\s+/g, ' ').trim().toLowerCase()
                );
                let idxCamp = headerCells.findIndex(h => h === 'campionato' || h.includes('campionato'));
                let idxSquadra = headerCells.findIndex(h => h.includes('denominazione squadra'));
                if (idxSquadra === -1) {
                    idxSquadra = headerCells.findIndex(h => h.includes('squadra'));
                }

                for (const tr of rows) {
                    const cells = Array.from(tr.querySelectorAll('td')).map(td =>
                        (td.innerText || '').replace(/\\s+/g, ' ').trim()
                    );
                    if (cells.length < 3) continue;

                    const campVal = (idxCamp >= 0 && idxCamp < cells.length) ? cells[idxCamp] : cells[1];
                    const sqVal = (idxSquadra >= 0 && idxSquadra < cells.length) ? cells[idxSquadra] : cells[cells.length - 1];

                    if (!campVal || !sqVal) continue;
                    if (campVal.toLowerCase() === 'campionato' || sqVal.toLowerCase().includes('denominazione squadra')) continue;

                    risultati.push({
                        campionatoIscrizione: campVal.toUpperCase(),
                        squadra: sqVal.toUpperCase()
                    });
                }
            }
            return risultati;
        }
    """)


async def caricaCoppieDaIscrizioni(pagina, utente: str, password: str) -> list[dict]:
    await eseguiLoginSocieta(pagina, utente, password)

    print(f"Apro {urlMenuIscrizioni}...")
    await pagina.goto(urlMenuIscrizioni, wait_until="networkidle", timeout=60000)
    await pagina.wait_for_timeout(2000)

    menuSerie = pagina.locator("a, button, span, div, li").filter(
        has_text=re.compile(r"^\s*Serie/Categoria\s*$", re.IGNORECASE)
    ).first
    if await menuSerie.count() == 0:
        menuSerie = pagina.get_by_text("Serie/Categoria", exact=False).first

    if await menuSerie.count() > 0:
        try:
            await menuSerie.scroll_into_view_if_needed(timeout=4000)
            await menuSerie.click(timeout=5000)
        except Exception:
            await menuSerie.click(force=True, timeout=5000)
        await pagina.wait_for_timeout(1000)

    candidatiApprovate = pagina.locator("a, button, li, div, span").filter(
        has_text=re.compile(r"^\s*Approvate\s*$", re.IGNORECASE)
    )
    totApprovate = await candidatiApprovate.count()
    voceApprovate = None
    for i in range(totApprovate):
        loc = candidatiApprovate.nth(i)
        if await loc.is_visible():
            voceApprovate = loc
            break

    if voceApprovate is not None:
        try:
            await voceApprovate.click(timeout=5000)
        except Exception:
            box = await voceApprovate.bounding_box()
            if box:
                await pagina.mouse.click(
                    box["x"] + box["width"] / 2,
                    box["y"] + box["height"] / 2,
                )
            else:
                await voceApprovate.click(force=True, timeout=5000)

    for _ in range(18):
        stato = await pagina.evaluate("""
            () => {
                const trCount = document.querySelectorAll('table tr').length;
                const tdCount = document.querySelectorAll('table tr td').length;
                return { trCount, tdCount };
            }
        """)
        if stato["trCount"] > 1 and stato["tdCount"] > 0:
            await pagina.wait_for_timeout(1500)
            break
        await pagina.wait_for_timeout(1000)

    coppieRaccolte: list[dict] = []
    viste: set[str] = set()

    def aggiungiCoppie(nuove: list[dict]) -> None:
        for c in nuove:
            campIscr = (c.get("campionatoIscrizione") or "").strip().upper()
            sqNome = (c.get("squadra") or "").strip().upper()
            if not campIscr or not sqNome:
                continue
            chiave = f"{campIscr}||{sqNome}"
            if chiave not in viste:
                viste.add(chiave)
                coppieRaccolte.append({"campionatoIscrizione": campIscr, "squadra": sqNome})

    aggiungiCoppie(await estraiCoppieTabellaVisibile(pagina))

    pagineApprovate = await pagina.evaluate("""
        () => {
            const out = [];
            for (const el of document.querySelectorAll('a, button')) {
                const t = (el.innerText || '').trim();
                if (/^\\d{1,2}$/.test(t) && !out.includes(t) && el.offsetParent !== null) {
                    out.push(t);
                }
            }
            return out;
        }
    """)
    for numPag in pagineApprovate:
        if numPag == "1":
            continue
        btnPag = pagina.locator("a, button").filter(
            has_text=re.compile(rf"^{re.escape(numPag)}$")
        ).first
        if await btnPag.count() > 0 and await btnPag.is_visible():
            await btnPag.click(timeout=4000)
            await pagina.wait_for_timeout(1200)
            aggiungiCoppie(await estraiCoppieTabellaVisibile(pagina))

    return coppieRaccolte


def squadreAttesePerRiga(testoRiga: str, coppieIscrizione: list[dict]) -> list[str]:
    siglaRiga = estraiSiglaDaRigaCampionato(testoRiga)
    squadreMirate: list[str] = []

    for coppia in coppieIscrizione:
        campIscr = coppia["campionatoIscrizione"]
        sqNome = coppia["squadra"]
        if siglaRiga and sigleCompatibili(campIscr, siglaRiga, testoRiga) and sqNome not in squadreMirate:
            squadreMirate.append(sqNome)

    if not siglaRiga and not squadreMirate:
        for coppia in coppieIscrizione:
            sqNome = coppia["squadra"]
            if sqNome not in squadreMirate:
                squadreMirate.append(sqNome)

    return squadreMirate


def normalizzaSpaziTesto(testo: str) -> str:
    return re.sub(r"\s+", " ", (testo or "")).upper().strip()


async def estraiMatchConGironeDaTabelle(pagina, squadreTarget: list[str]) -> list[dict]:
    targetsNorm = [
        {"originale": sq, "norm": normalizzaSpaziTesto(sq)}
        for sq in squadreTarget
        if normalizzaSpaziTesto(sq)
    ]
    if not targetsNorm:
        return []

    return await pagina.evaluate(
        """
        (targets) => {
            const normSpazi = (s) => (s || '').replace(/\\s+/g, ' ').trim().toUpperCase();
            const risultati = [];
            const viste = new Set();

            for (const tbl of document.querySelectorAll('table')) {
                const rows = Array.from(tbl.querySelectorAll('tr'));
                if (!rows.length) continue;

                let idxGir = -1;
                let idxSquadra = -1;

                for (const r of rows) {
                    const headers = Array.from(r.querySelectorAll('th'));
                    if (headers.length) {
                        const hTexts = headers.map(h => normSpazi(h.innerText || h.textContent || ''));
                        const foundGir = hTexts.findIndex(t => t === 'GIR.' || t === 'GIR' || t.startsWith('GIR'));
                        const foundSq = hTexts.findIndex(t => t.includes('SQUADRA'));
                        if (foundGir >= 0) idxGir = foundGir;
                        if (foundSq >= 0) idxSquadra = foundSq;
                    }
                }

                for (const tr of rows) {
                    const cells = Array.from(tr.querySelectorAll('td')).map(td =>
                        normSpazi(td.innerText || td.textContent || '')
                    );
                    if (!cells.length) continue;

                    const rigaTesto = cells.join(' ');
                    for (const t of targets) {
                        if (!t.norm || !rigaTesto.includes(t.norm)) continue;

                        let gironeVal = '';
                        if (idxGir >= 0 && idxGir < cells.length) {
                            gironeVal = cells[idxGir];
                        } else if (idxSquadra > 0 && idxSquadra - 1 < cells.length) {
                            gironeVal = cells[idxSquadra - 1];
                        }

                        if (!gironeVal) {
                            gironeVal = cells.find(c => /^[A-Z0-9]{1,3}$/.test(c)) || 'DA_VERIFICARE';
                        }

                        const chiave = `${t.originale}||${gironeVal}`;
                        if (!viste.has(chiave)) {
                            viste.add(chiave);
                            risultati.push({
                                squadra: t.originale,
                                girone: gironeVal
                            });
                        }
                    }
                }
            }
            return risultati;
        }
        """,
        targetsNorm,
    )


def trovaSquadreMatch(testoPagina: str, squadreTarget: list[str]) -> list[str]:
    testoNorm = normalizzaSpaziTesto(testoPagina)
    trovate: list[str] = []
    for nome in squadreTarget:
        nomeNorm = normalizzaSpaziTesto(nome)
        if nomeNorm and nomeNorm in testoNorm and nome not in trovate:
            trovate.append(nome)
    return trovate


def estraiIdCampionato(url: str) -> str | None:
    percorso = urlparse(url).path
    matchPath = re.search(r"/calendarioris/(\d+)", percorso, re.IGNORECASE)
    if matchPath:
        return matchPath.group(1)
    matchNum = re.search(r"(\d{5,8})", percorso)
    if matchNum:
        return matchNum.group(1)
    return None


def estraiGironi(testo: str) -> list[str]:
    trovati: list[str] = []
    for m in re.finditer(
        r"\b(?:gir\.?|girone|gironi)\s*[:\-]?\s*([A-Z0-9]{1,4})\b",
        testo,
        re.IGNORECASE,
    ):
        sigla = m.group(1).upper()
        if sigla not in trovati:
            trovati.append(sigla)
    return trovati


async def rilevaGirone(pagina) -> str:
    valoriControlli = await pagina.evaluate("""
        () => {
            const lista = [];
            for (const s of document.querySelectorAll('select')) {
                const opt = s.selectedOptions && s.selectedOptions[0];
                const txt = ((opt && (opt.innerText || opt.textContent)) || s.value || '').trim();
                if (txt) lista.push(txt);
            }
            for (const el of document.querySelectorAll('.rz-dropdown-label, [role="tab"], .active')) {
                const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
                if (txt && txt.length <= 50) lista.push(txt);
            }
            return lista;
        }
    """)
    gironiCtrl = estraiGironi(" | ".join(str(v) for v in valoriControlli))
    if gironiCtrl:
        return ", ".join(gironiCtrl)

    testoBody = await pagina.inner_text("body")
    gironiBody = estraiGironi(testoBody)
    if gironiBody:
        return ", ".join(gironiBody)

    return "DA_VERIFICARE"


async def raggiungiLista(pagina, forzaRicarica: bool = False) -> bool:
    if "/campionatiris" in pagina.url and not forzaRicarica:
        return True

    await pagina.goto(urlBase, wait_until="domcontentloaded", timeout=60000)
    await pagina.wait_for_timeout(2000)

    btnVolley = pagina.locator("button:has-text('sports_volleyball')").first
    if await btnVolley.count() > 0:
        await btnVolley.click(timeout=5000)
    else:
        await pagina.get_by_text("Campionati", exact=False).last.click(timeout=5000)

    try:
        await pagina.wait_for_function(
            "() => window.location.pathname.includes('campionatiris') || window.location.pathname.includes('calendarioris') || window.location.pathname.includes('risultatemain')",
            timeout=12000,
        )
    except Exception:
        pass
    await pagina.wait_for_timeout(1500)

    if "/campionatiris" not in pagina.url:
        for sel in [
            "a[href*='campionatiris']",
            "a:has-text('Calendari & c.')",
            "a:has-text('Calendari')",
            "button:has-text('Visualizza')",
            "a:has-text('Visualizza')",
        ]:
            loc = pagina.locator(sel).first
            try:
                if await loc.count() > 0 and await loc.is_visible():
                    await loc.click(timeout=4000)
                    await pagina.wait_for_timeout(1800)
                    if "/campionatiris" in pagina.url:
                        break
            except Exception:
                continue

    return "/campionatiris" in pagina.url


async def vaiPaginaElenco(pagina, numPag: str, forzaRicarica: bool = False) -> None:
    if "/campionatiris" not in pagina.url or forzaRicarica:
        await raggiungiLista(pagina, forzaRicarica=True)
    if numPag != "1":
        btnPag = pagina.locator("a, button").filter(
            has_text=re.compile(rf"^{re.escape(numPag)}$")
        ).first
        if await btnPag.count() > 0 and await btnPag.is_visible():
            await btnPag.click(timeout=4000)
            await pagina.wait_for_timeout(1500)


async def leggiRigheElenco(pagina) -> list[str]:
    return await pagina.evaluate("""
        () => {
            const out = [];
            for (const tr of document.querySelectorAll('tbody tr')) {
                if (tr.querySelector('th, .rz-cell-filter, input')) continue;
                const tdCount = tr.querySelectorAll('td').length;
                if (tdCount < 2) continue;
                const txt = (tr.innerText || '').replace(/\\s+/g, ' ').trim();
                if (!txt) continue;
                out.push(txt);
            }
            return out;
        }
    """)


def righeCampionatoReali(pagina):
    return pagina.locator("tbody tr").filter(
        has_not=pagina.locator("th, .rz-cell-filter, input")
    )


async def apriRiga(pagina, riga) -> None:
    urlPrima = pagina.url
    await riga.scroll_into_view_if_needed(timeout=4000)
    await pagina.evaluate("() => window.scrollBy(0, -140)")
    await pagina.wait_for_timeout(300)

    for tentativo in range(3):
        try:
            if tentativo == 0:
                await riga.click(timeout=4000)
            elif tentativo == 1:
                box = await riga.bounding_box()
                if box:
                    await pagina.mouse.click(
                        box["x"] + box["width"] * 0.4,
                        box["y"] + box["height"] * 0.5,
                    )
                else:
                    await riga.click(force=True, timeout=4000)
            else:
                await riga.evaluate("(el) => { el.click(); el.dispatchEvent(new MouseEvent('click', {bubbles: true})); }")
        except Exception:
            try:
                await riga.click(force=True, timeout=4000)
            except Exception:
                pass

        for _ in range(12):
            await pagina.wait_for_timeout(500)
            testoAttuale = normalizzaSpaziTesto(await pagina.inner_text("body"))
            if pagina.url != urlPrima and (
                "/calendarioris/" in pagina.url or "/risultatemain" in pagina.url
            ):
                return
            if "GIR." in testoAttuale and "SQUADRA" in testoAttuale:
                return

    raise RuntimeError("Timeout apertura riga campionato")


def salvaVoce(
    archivio: dict[str, dict],
    idCamp: str,
    descCamp: str,
    sezione: str,
    girone: str,
    squadre: list[str],
    urlCamp: str,
    dettagliSquadre: list[dict] | None = None,
) -> None:
    chiave = f"{idCamp}_{descCamp}"
    if chiave not in archivio:
        archivio[chiave] = {
            "campionatoId": idCamp,
            "campionato": descCamp,
            "sezioni": [sezione],
            "girone": girone,
            "squadreTrovate": list(squadre),
            "dettaglioSquadre": list(dettagliSquadre or []),
            "url": urlCamp,
        }
        return

    voce = archivio[chiave]
    if sezione not in voce["sezioni"]:
        voce["sezioni"].append(sezione)
    for sq in squadre:
        if sq not in voce["squadreTrovate"]:
            voce["squadreTrovate"].append(sq)

    dettagliEsistenti = voce.setdefault("dettaglioSquadre", [])
    for det in (dettagliSquadre or []):
        if det not in dettagliEsistenti:
            dettagliEsistenti.append(det)

    gironiRaccolti: list[str] = []
    if voce.get("girone") and voce["girone"] != "DA_VERIFICARE":
        for g in str(voce["girone"]).split(","):
            gPulito = g.strip()
            if gPulito and gPulito not in gironiRaccolti:
                gironiRaccolti.append(gPulito)
    if girone and girone != "DA_VERIFICARE":
        for g in str(girone).split(","):
            gPulito = g.strip()
            if gPulito and gPulito not in gironiRaccolti:
                gironiRaccolti.append(gPulito)
    for det in dettagliEsistenti:
        gDet = (det.get("girone") or "").strip()
        if gDet and gDet != "DA_VERIFICARE" and gDet not in gironiRaccolti:
            gironiRaccolti.append(gDet)

    if gironiRaccolti:
        voce["girone"] = ", ".join(gironiRaccolti)


async def ispezionaCampionato(
    pagina, descCamp: str, squadreTarget: list[str], archivio: dict[str, dict]
) -> list[dict]:
    idCamp = estraiIdCampionato(pagina.url) or "SCONOSCIUTO"

    for _ in range(12):
        testoTemp = normalizzaSpaziTesto(await pagina.inner_text("body"))
        if len(testoTemp) > 120 and "GIR." in testoTemp:
            break
        await pagina.wait_for_timeout(500)

    linkSquadre = pagina.locator("a:has-text('Squadre'), button:has-text('Squadre')").first
    try:
        if await linkSquadre.count() > 0 and await linkSquadre.is_visible():
            await linkSquadre.click(timeout=4000)
            await pagina.wait_for_timeout(1200)
    except Exception:
        pass

    await pagina.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
    await pagina.wait_for_timeout(500)
    await pagina.evaluate("() => window.scrollTo(0, 0)")
    await pagina.wait_for_timeout(400)

    matchTabelle = await estraiMatchConGironeDaTabelle(pagina, squadreTarget)
    if matchTabelle:
        squadreTab = [m["squadra"] for m in matchTabelle]
        gironiTab: list[str] = []
        for m in matchTabelle:
            g = (m.get("girone") or "").strip()
            if g and g != "DA_VERIFICARE" and g not in gironiTab:
                gironiTab.append(g)
        gironeSintesi = ", ".join(gironiTab) if gironiTab else await rilevaGirone(pagina)
        salvaVoce(
            archivio,
            idCamp,
            descCamp,
            "SQUADRE",
            gironeSintesi,
            squadreTab,
            pagina.url,
            dettagliSquadre=matchTabelle,
        )
    else:
        testoBase = await pagina.inner_text("body")
        squadreBase = trovaSquadreMatch(testoBase, squadreTarget)
        gironeBase = await rilevaGirone(pagina)
        if squadreBase:
            salvaVoce(
                archivio,
                idCamp,
                descCamp,
                "PAGINA_CAMPIONATO",
                gironeBase,
                squadreBase,
                pagina.url,
            )

    chiave = f"{idCamp}_{descCamp}"
    if chiave not in archivio:
        return []
    return [archivio[chiave]]


async def main() -> None:
    utente, password = chiediCredenziali()

    archivio: dict[str, dict] = {}
    viste: set[str] = set()

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        contexto = await browser.new_context(locale="it-IT")
        pagina = await contexto.new_page()

        coppieIscrizione = await caricaCoppieDaIscrizioni(pagina, utente, password)
        print(f"Coppie caricate: {len(coppieIscrizione)}")

        if not coppieIscrizione:
            print("Nessuna coppia (campionato, squadra) trovata su /menuiscrizioni.")
            await browser.close()
            return

        inLista = await raggiungiLista(pagina, forzaRicarica=True)
        if inLista:
            etichettePagine = await pagina.evaluate("""
                () => {
                    const out = [];
                    for (const a of document.querySelectorAll('a, button')) {
                        const t = (a.innerText || '').trim();
                        if (/^\\d{1,2}$/.test(t) && !out.includes(t)) {
                            out.push(t);
                        }
                    }
                    return out.length ? out : ['1'];
                }
            """)

            for numPag in etichettePagine:
                await vaiPaginaElenco(pagina, numPag, forzaRicarica=False)
                righe = await leggiRigheElenco(pagina)

                for idx, descCamp in enumerate(righe):
                    if not descCamp or descCamp in viste:
                        continue
                    viste.add(descCamp)

                    squadreTarget = squadreAttesePerRiga(descCamp, coppieIscrizione)
                    if not squadreTarget:
                        continue

                    await vaiPaginaElenco(pagina, numPag, forzaRicarica=False)

                    righeCorrenti = righeCampionatoReali(pagina)
                    if idx >= await righeCorrenti.count():
                        break

                    riga = righeCorrenti.nth(idx)
                    try:
                        await apriRiga(pagina, riga)
                        await pagina.wait_for_timeout(1200)
                    except Exception as err:
                        print(f"Errore apertura riga '{descCamp[:45]}': {err}")
                        continue

                    trovati = await ispezionaCampionato(pagina, descCamp, squadreTarget, archivio)
                    for voce in trovati:
                        dettagliStr = ", ".join(
                            f"{d['squadra']} [gir. {d['girone']}]"
                            for d in (voce.get("dettaglioSquadre") or [])
                        ) or ", ".join(voce["squadreTrovate"])
                        print(
                            f"Trovato {voce['campionatoId']} (gir. {voce['girone']}): {dettagliStr}"
                        )

        await browser.close()

    percorsoOut = Path(fileUscita)
    percorsoOut.parent.mkdir(parents=True, exist_ok=True)
    risultatiFinali = list(archivio.values())
    percorsoOut.write_text(
        json.dumps(risultatiFinali, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Salvati {len(risultatiFinali)} risultati in {percorsoOut}.")


if __name__ == "__main__":
    asyncio.run(main())
