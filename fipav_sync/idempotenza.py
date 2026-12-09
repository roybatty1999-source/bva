from __future__ import annotations

import hashlib
import json
from typing import Any


def _sha256_canonico(payload: Any) -> str:
    normalizzato = json.dumps(
        payload,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(normalizzato.encode("utf-8")).hexdigest()


def calcolaHashClassifica(righe_classifica: Any) -> str:
    """Calcola l'hash SHA-256 deterministico per i dati di classifica."""
    return _sha256_canonico({"tipo": "classifica", "dati": righe_classifica})


def calcolaHashGara(dati_gara: Any) -> str:
    """Calcola l'hash SHA-256 deterministico per i dati di una gara."""
    return _sha256_canonico({"tipo": "gara", "dati": dati_gara})
