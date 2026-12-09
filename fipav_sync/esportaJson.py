from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any


def leggiValore(elemento: Any, nomeCampo: str, predefinito: Any = None) -> Any:
    if isinstance(elemento, dict):
        return elemento.get(nomeCampo, predefinito)
    return getattr(elemento, nomeCampo, predefinito)


def normalizzaIntero(valore: Any) -> int | None:
    if valore is None or valore == "":
        return None
    try:
        return int(str(valore).strip())
    except (ValueError, TypeError):
        return None


def normalizzaStato(valoreStato: Any) -> str:
    if valoreStato is None:
        return "programmata"
    grezzo = getattr(valoreStato, "value", valoreStato)
    testo = str(grezzo).strip().lower()
    return testo or "programmata"


def isSquadraFocus(nomeSquadra: Any, squadraFocus: str) -> bool:
    if not nomeSquadra or not squadraFocus:
        return False
    return squadraFocus.strip().lower() in str(nomeSquadra).strip().lower()


def formattaGare(gareEstratte: list[Any], squadraFocus: str) -> list[dict[str, Any]]:
    gareFormattate: list[dict[str, Any]] = []
    for record in gareEstratte:
        squadraCasa = str(
            leggiValore(record, "squadraCasaRaw")
            or leggiValore(record, "squadraCasa")
            or leggiValore(record, "casa")
            or ""
        ).strip()
        squadraOspiti = str(
            leggiValore(record, "squadraOspitiRaw")
            or leggiValore(record, "squadraOspiti")
            or leggiValore(record, "ospiti")
            or ""
        ).strip()
        numeroGara = str(
            leggiValore(record, "numeroGara")
            or leggiValore(record, "gara")
            or leggiValore(record, "numero")
            or ""
        ).strip()
        statoGara = normalizzaStato(leggiValore(record, "stato"))
        setCasa = normalizzaIntero(leggiValore(record, "setCasa"))
        setOspiti = normalizzaIntero(leggiValore(record, "setOspiti"))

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
    righeEstratte: list[Any], squadraFocus: str
) -> list[dict[str, Any]]:
    classificaFormattata: list[dict[str, Any]] = []
    for indice, riga in enumerate(righeEstratte, start=1):
        nomeSquadra = str(
            leggiValore(riga, "nomeSquadraRaw")
            or leggiValore(riga, "squadra")
            or leggiValore(riga, "nomeSquadra")
            or leggiValore(riga, "team")
            or ""
        ).strip()
        posizione = normalizzaIntero(leggiValore(riga, "posizione")) or indice
        punti = normalizzaIntero(leggiValore(riga, "punti")) or 0
        giocate = normalizzaIntero(leggiValore(riga, "giocate")) or 0
        vinte = normalizzaIntero(leggiValore(riga, "vinte")) or 0
        perse = normalizzaIntero(leggiValore(riga, "perse")) or 0
        setVinti = normalizzaIntero(leggiValore(riga, "setVinti")) or 0
        setPersi = normalizzaIntero(leggiValore(riga, "setPersi")) or 0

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
    gareEstratte: list[Any],
    righeClassifica: list[Any],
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
