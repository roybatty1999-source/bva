import asyncio
import json
from pathlib import Path
from fipav_sync.connectors.sol_milano import SolMilanoFipavConnector
from fipav_sync.esportaJson import esportaGironeJson
from fipav_sync.idempotenza import calcolaHashClassifica, calcolaHashGara
from fipav_sync.models import LivelloCompetizione

percorsoGironiScoperti = Path("config/gironiScoperti.json")
percorsoConfigFallback = Path("config/gironi.json")
percorsoIndiceGironi = Path("public/data/indiceGironi.json")


def costruisciConnettore(
    datiConfig: dict[str, object], livelloTesto: str
) -> SolMilanoFipavConnector:
    stagione: str = str(datiConfig.get("stagione", "2026/2027"))
    comitato: str = str(datiConfig.get("comitato", "MI"))
    livello: LivelloCompetizione = LivelloCompetizione[livelloTesto.upper()]
    return SolMilanoFipavConnector(
        codiceStagione=stagione,
        livello=livello,
        codiceComitato=comitato,
    )


def estraiTabGirone(codiceGirone: str) -> str:
    if "-" in codiceGirone:
        suffisso: str = codiceGirone.rsplit("-", maxsplit=1)[-1].strip()
        if suffisso:
            return suffisso
    return "A"


def determinaSquadraFocus(
    datiConfig: dict[str, object], girone: dict[str, object], codiceGirone: str
) -> str:
    squadraGirone: object = girone.get("squadraFocus")
    if squadraGirone:
        return str(squadraGirone).strip()

    squadreMonitorate: list[object] = list(girone.get("squadreMonitorate", []))
    if squadreMonitorate:
        return str(squadreMonitorate[0]).strip()

    if estraiTabGirone(codiceGirone).upper() == "A":
        squadraConfig: object = datiConfig.get("squadraFocus")
        if squadraConfig:
            return str(squadraConfig).strip()
        return "BOLLATE VOLLEY ACADEMY"

    return ""


def espandiGironiDaScoperti(
    vociScoperte: list[dict[str, object]],
    datiBase: dict[str, object],
) -> list[dict[str, object]]:
    gironiEspansi: list[dict[str, object]] = []
    chiaviViste: set[str] = set()
    squadraFocusDefault = str(datiBase.get("squadraFocus") or "BOLLATE VOLLEY ACADEMY").strip()

    for voce in vociScoperte:
        campId = str(voce.get("campionatoId") or "").strip()
        urlCamp = str(voce.get("url") or "").strip()
        nomeCampionato = str(voce.get("campionato") or "").strip()
        if not campId or not urlCamp:
            continue

        dettagli = list(voce.get("dettaglioSquadre") or [])
        mappaGironeSquadre: dict[str, list[str]] = {}

        for det in dettagli:
            if isinstance(det, dict):
                sq = str(det.get("squadra") or "").strip()
                gir = str(det.get("girone") or "").strip().upper()
                if gir and gir != "DA_VERIFICARE":
                    mappaGironeSquadre.setdefault(gir, [])
                    if sq and sq not in mappaGironeSquadre[gir]:
                        mappaGironeSquadre[gir].append(sq)

        if not mappaGironeSquadre:
            girGrezz = str(voce.get("girone") or "").strip()
            gironiLista = [
                g.strip().upper()
                for g in girGrezz.split(",")
                if g.strip() and g.strip().upper() != "DA_VERIFICARE"
            ]
            squadreFallback = [
                str(s).strip()
                for s in (voce.get("squadreTrovate") or [])
                if str(s).strip()
            ]
            for gir in gironiLista or ["A"]:
                mappaGironeSquadre[gir] = list(squadreFallback)

        for gir, squadre in mappaGironeSquadre.items():
            codiceGirone = f"{campId}-{gir}"
            if codiceGirone in chiaviViste:
                continue
            chiaviViste.add(codiceGirone)

            focusGirone = squadraFocusDefault
            if squadre and focusGirone.upper() not in {s.upper() for s in squadre}:
                focusGirone = squadre[0]

            gironiEspansi.append(
                {
                    "codice": codiceGirone,
                    "campionato": nomeCampionato or codiceGirone,
                    "nome": f"{nomeCampionato or codiceGirone} - Girone {gir}",
                    "livello": str(datiBase.get("livello") or "TERRITORIALE"),
                    "connettore": "sol_milano",
                    "url": urlCamp,
                    "etichettaTabClassifica": f"Classifica Gir. {gir}",
                    "squadraFocus": focusGirone,
                    "squadreMonitorate": squadre,
                }
            )

    return gironiEspansi


def scriviIndiceGironi(
    gironiSincronizzati: list[dict[str, object]],
    percorsoIndice: Path = percorsoIndiceGironi,
) -> None:
    vociIndice: list[dict[str, object]] = []
    for girone in gironiSincronizzati:
        codiceGirone = str(girone.get("codice") or "").strip()
        if not codiceGirone:
            continue
        fileRelativo = f"fipav_{codiceGirone}.json"
        if not Path(f"public/data/{fileRelativo}").exists():
            continue
        vociIndice.append(
            {
                "codiceGirone": codiceGirone,
                "campionato": str(girone.get("campionato") or girone.get("nome") or codiceGirone),
                "nome": str(girone.get("nome") or codiceGirone),
                "file": fileRelativo,
                "squadraFocus": str(girone.get("squadraFocus") or ""),
                "squadreMonitorate": list(girone.get("squadreMonitorate") or []),
            }
        )

    percorsoIndice.parent.mkdir(parents=True, exist_ok=True)
    percorsoIndice.write_text(
        json.dumps(vociIndice, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Aggiornato indice gironi in {percorsoIndice} ({len(vociIndice)} voci)")


async def eseguiSincronizzazioneGirone(
    datiConfig: dict[str, object], girone: dict[str, object]
) -> None:
    codiceGirone: str = str(girone["codice"])
    url: str = str(girone["url"])
    livelloTesto: str = str(girone.get("livello", "TERRITORIALE"))
    etichettaTab: str | None = (
        str(girone["etichettaTabClassifica"])
        if girone.get("etichettaTabClassifica")
        else "Classifica"
    )
    squadreMonitorate: set[str] = {
        str(nome).strip().upper()
        for nome in girone.get("squadreMonitorate", [])
    }

    connettore = costruisciConnettore(datiConfig, livelloTesto)

    gare = await connettore.fetchCalendarioERisultati(codiceGirone, url)
    classifica = await connettore.fetchClassifica(
        codiceGirone, url, etichettaTab=etichettaTab
    )

    print(f"Girone {codiceGirone}: {len(gare)} gare, {len(classifica)} righe classifica")

    for gara in gare:
        hashGara: str = calcolaHashGara(gara)
        coinvolgeSquadra: bool = (
            not squadreMonitorate
            or gara.squadraCasaRaw.strip().upper() in squadreMonitorate
            or gara.squadraOspitiRaw.strip().upper() in squadreMonitorate
        )
        if coinvolgeSquadra:
            print(
                f"  [GARA {gara.numeroGara}] {gara.squadraCasaRaw} vs {gara.squadraOspitiRaw} "
                f"| stato={gara.stato.value} | set={gara.setCasa}-{gara.setOspiti} | hash={hashGara[:12]}"
            )

    for riga in classifica:
        hashRiga: str = calcolaHashClassifica(riga)
        if not squadreMonitorate or riga.nomeSquadraRaw.strip().upper() in squadreMonitorate:
            print(
                f"  [CLASSIFICA #{riga.posizione}] {riga.nomeSquadraRaw} "
                f"| pt={riga.punti} g={riga.giocate} v={riga.vinte} p={riga.perse} | hash={hashRiga[:12]}"
            )

    squadraFocus: str = determinaSquadraFocus(datiConfig, girone, codiceGirone)
    tabGirone: str = estraiTabGirone(codiceGirone)
    percorsoJson: Path = Path(f"public/data/fipav_{codiceGirone}.json")

    fileSalvato: Path = esportaGironeJson(
        gareEstratte=gare,
        righeClassifica=classifica,
        percorsoOutput=percorsoJson,
        codiceGirone=codiceGirone,
        codiceStagione=str(connettore.codiceStagione),
        livello=str(connettore.livello.value if hasattr(connettore.livello, "value") else connettore.livello),
        codiceComitato=str(connettore.codiceComitato),
        tabGirone=tabGirone,
        squadraFocus=squadraFocus,
    )
    print(f"Esportato JSON girone {codiceGirone} in {fileSalvato}")


async def main() -> None:
    datiBase: dict[str, object] = {
        "stagione": "2026/2027",
        "comitato": "MI",
        "livello": "TERRITORIALE",
    }
    if percorsoConfigFallback.exists():
        datiConfigLetti = json.loads(percorsoConfigFallback.read_text(encoding="utf-8"))
        if isinstance(datiConfigLetti, dict):
            datiBase.update(datiConfigLetti)

    if percorsoGironiScoperti.exists():
        vociScoperte = json.loads(percorsoGironiScoperti.read_text(encoding="utf-8"))
        gironi: list[dict[str, object]] = espandiGironiDaScoperti(
            list(vociScoperte or []), datiBase
        )
    else:
        gironi = list(datiBase.get("gironi", []))

    gironiCompletati: list[dict[str, object]] = []
    for girone in gironi:
        try:
            await eseguiSincronizzazioneGirone(datiBase, girone)
            gironiCompletati.append(girone)
        except Exception as exc:
            codice = str(girone.get("codice") or "SCONOSCIUTO")
            print(f"Errore sincronizzazione girone {codice}: {exc}")

    scriviIndiceGironi(gironiCompletati)


if __name__ == "__main__":
    asyncio.run(main())
