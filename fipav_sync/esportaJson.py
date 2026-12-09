from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any


def normalizzaIntero(valore: Any) -> int | None:
    if valore is None or valore == "":
        return None
    try:
        return int(str(valore).strip())
    except (ValueError, TypeError):
        return None


def isSquadraFocus(nomeSquadra: Any, squadraFocus: str) -> bool:
    if not nomeSquadra or not squadraFocus:
        return False
    return squadraFocus.strip().lower() in str(nomeSquadra).strip().lower()


def formattaGare(gareEstratte: list[dict[str, Any]], squadraFocus: str) -> list[dict[str, Any]]:
    gareFormattate: list[dict[str, Any]] = []
    for record in gareEstratte:
        squadraCasa = str(
            record.get("squadraCasa")
            or record.get("squadraCasaRaw")
            or record.get("casa")
            or ""
        ).strip()
        squadraOspiti = str(
            record.get("squadraOspiti")
            or record.get("squadraOspitiRaw")
            or record.get("ospiti")
            or ""
        ).strip()
        numeroGara = str(
            record.get("numeroGara")
            or record.get("gara")
            or record.get("numero")
            or ""
        ).strip()
        statoGara = str(record.get("stato") or "programmata").strip().lower()
        setCasa = normalizzaIntero(record.get("setCasa"))
        setOspiti = normalizzaIntero(record.get("setOspiti"))

        coinvolgeFocus = isSquadraFocus(squadraCasa, squadraFocus) or isSquadraFocus(
            squadraOspiti, squadraFocus
        )

        gareFormattate.append(
            {
                "numeroGara": numeroGara,
                "squadraCasa": squadraCasa,
                "squadraOspiti": squadraOspiti,
                "stato": statoGara,
                "setCasa": setCasa,
                "setOspiti": setOspiti,
                "coinvolgeFocus": coinvolgeFocus,
            }
        )
    return gareFormattate


def formattaClassifica(
    righeEstratte: list[dict[str, Any]], squadraFocus: str
) -> list[dict[str, Any]]:
    classificaFormattata: list[dict[str, Any]] = []
    for indice, riga in enumerate(righeEstratte, start=1):
        nomeSquadra = str(
            riga.get("squadra")
            or riga.get("nomeSquadra")
            or riga.get("team")
            or ""
        ).strip()
        posizione = normalizzaIntero(riga.get("posizione")) or indice
        punti = normalizzaIntero(riga.get("punti")) or 0
        giocate = normalizzaIntero(riga.get("giocate")) or 0
        vinte = normalizzaIntero(riga.get("vinte")) or 0
        perse = normalizzaIntero(riga.get("perse")) or 0
        setVinti = normalizzaIntero(riga.get("setVinti")) or 0
        setPersi = normalizzaIntero(riga.get("setPersi")) or 0

        classificaFormattata.append(
            {
                "posizione": posizione,
                "squadra": nomeSquadra,
                "punti": punti,
                "giocate": giocate,
                "vinte": vinte,
                "perse": perse,
                "setVinti": setVinti,
                "setPersi": setPersi,
                "isFocus": isSquadraFocus(nomeSquadra, squadraFocus),
            }
        )

    classificaFormattata.sort(key=lambda item: item["posizione"])
    return classificaFormattata


def esportaGironeJson(
    gareEstratte: list[dict[str, Any]],
    righeClassifica: list[dict[str, Any]],
    percorsoOutput: str | Path = "public/data/fipav_1001224-A.json",
    codiceGirone: str = "1001224-A",
    codiceStagione: str = "2026/27",
    livello: str = "Territoriale",
    codiceComitato: str = "MI",
    tabGirone: str = "A",
    squadraFocus: str = "BOLLATE VOLLEY ACADEMY",
) -> Path:
    garePulite = formattaGare(gareEstratte, squadraFocus)
    classificaPulita = formattaClassifica(righeClassifica, squadraFocus)

    payload = {
        "aggiornatoIl": datetime.now(timezone.utc).isoformat(),
        "girone": {
            "codiceStagione": codiceStagione,
            "livello": livello,
            "codiceComitato": codiceComitato,
            "codiceGirone": codiceGirone,
            "tabGirone": tabGirone,
            "totaleGare": len(garePulite),
            "totaleRigheClassifica": len(classificaPulita),
        },
        "squadraFocus": squadraFocus,
        "gare": garePulite,
        "classifica": classificaPulita,
    }

    destinazione = Path(percorsoOutput)
    destinazione.parent.mkdir(parents=True, exist_ok=True)
    destinazione.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return destinazione
