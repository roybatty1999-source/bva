from datetime import datetime, timezone
import json
from pathlib import Path
import re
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


def _normalizzaNomeConfronto(nome: str) -> str:
    return re.sub(r"\s+", " ", nome.strip().upper())


def _estraiSquadreDaGare(gareEstratte: list[Any]) -> list[str]:
    squadre: list[str] = []
    viste: set[str] = set()

    for record in gareEstratte:
        for campo in (
            ("squadraCasaRaw", "squadraCasa", "casa"),
            ("squadraOspitiRaw", "squadraOspiti", "ospiti"),
        ):
            nomeGrezz = ""
            for nomeCampo in campo:
                valore = leggiValore(record, nomeCampo)
                if valore:
                    nomeGrezz = str(valore).strip()
                    break
            if not nomeGrezz:
                continue
            chiave = _normalizzaNomeConfronto(nomeGrezz)
            if chiave not in viste:
                viste.add(chiave)
                squadre.append(nomeGrezz)

    return squadre


def _squadraCorrispondeAGirone(nomeSquadra: str, squadreGirone: list[str]) -> bool:
    if not squadreGirone:
        return True

    candidato = _normalizzaNomeConfronto(nomeSquadra)
    if not candidato:
        return False

    if candidato in {_normalizzaNomeConfronto(s) for s in squadreGirone}:
        return True

    if "..." in candidato:
        prefisso, suffisso = candidato.split("...", maxsplit=1)
        prefisso = prefisso.strip()
        suffisso = suffisso.strip()
        for squadra in squadreGirone:
            norm = _normalizzaNomeConfronto(squadra)
            if norm.startswith(prefisso) and norm.endswith(suffisso):
                return True

    for squadra in squadreGirone:
        norm = _normalizzaNomeConfronto(squadra)
        if "..." in norm:
            prefisso, suffisso = norm.split("...", maxsplit=1)
            prefisso = prefisso.strip()
            suffisso = suffisso.strip()
            if candidato.startswith(prefisso) and candidato.endswith(suffisso):
                return True

    return False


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
    righeEstratte: list[Any],
    squadraFocus: str,
    squadreGirone: list[str] | None = None,
) -> list[dict[str, Any]]:
    classificaFormattata: list[dict[str, Any]] = []
    elencoSquadre = squadreGirone or []

    for indice, riga in enumerate(righeEstratte, start=1):
        nomeSquadra = str(
            leggiValore(riga, "nomeSquadraRaw")
            or leggiValore(riga, "squadra")
            or leggiValore(riga, "nomeSquadra")
            or leggiValore(riga, "team")
            or ""
        ).strip()

        if elencoSquadre and not _squadraCorrispondeAGirone(nomeSquadra, elencoSquadre):
            # Se il confronto stretto non trova corrispondenza ma il nome non è vuoto,
            # lo manteniamo comunque per non perdere righe valide della classifica.
            if not nomeSquadra:
                continue

        posizioneOriginale = normalizzaIntero(leggiValore(riga, "posizione")) or indice
        punti = normalizzaIntero(leggiValore(riga, "punti")) or 0
        giocate = normalizzaIntero(leggiValore(riga, "giocate")) or 0
        vinte = normalizzaIntero(leggiValore(riga, "vinte")) or 0
        perse = normalizzaIntero(leggiValore(riga, "perse")) or 0
        setVinti = normalizzaIntero(leggiValore(riga, "setVinti")) or 0
        setPersi = normalizzaIntero(leggiValore(riga, "setPersi")) or 0

        classificaFormattata.append(
            {
                "posizione": posizioneOriginale,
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
    for nuovaPosizione, item in enumerate(classificaFormattata, start=1):
        item["posizione"] = nuovaPosizione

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
    nomeCampionato: str = "",
) -> Path:
    garePulite = formattaGare(gareEstratte, squadraFocus)
    squadreDelGirone = _estraiSquadreDaGare(gareEstratte)
    classificaPulita = formattaClassifica(
        righeClassifica,
        squadraFocus,
        squadreGirone=squadreDelGirone,
    )

    etichettaCampionato = (nomeCampionato or "").strip() or codiceGirone

    payload = {
        "aggiornatoIl": datetime.now(timezone.utc).isoformat(),
        "campionato": etichettaCampionato,
        "girone": {
            "codiceStagione": codiceStagione,
            "livello": livello,
            "codiceComitato": codiceComitato,
            "codiceGirone": codiceGirone,
            "campionato": etichettaCampionato,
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
