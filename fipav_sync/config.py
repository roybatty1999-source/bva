import json
from pathlib import Path
from pydantic import BaseModel, Field
from fipav_sync.models import ConfigurazioneGirone


class ConfigurazioneSync(BaseModel):
    stagione: str = Field(min_length=4)
    gironi: list[ConfigurazioneGirone] = Field(default_factory=list)


def caricaConfigurazione(percorsoFile: str = "config/gironi.json") -> ConfigurazioneSync:
    percorso = Path(percorsoFile)
    contenuto = json.loads(percorso.read_text(encoding="utf-8"))
    return ConfigurazioneSync.model_validate(contenuto)
