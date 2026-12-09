from enum import Enum
from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator


class LivelloFipav(str, Enum):
    NAZIONALE = "nazionale"
    REGIONALE = "regionale"
    PROVINCIALE = "provinciale"
    TERRITORIALE = "provinciale"


class StatoGara(str, Enum):
    PROGRAMMATA = "programmata"
    DISPUTATA = "disputata"
    OMOLOGATA = "omologata"
    RINVIATA = "rinviata"


class ConfigurazioneGirone(BaseModel):
    codiceGirone: str = Field(min_length=1)
    livello: LivelloFipav
    codiceComitato: str = Field(min_length=1)
    urlCalendario: HttpUrl
    urlClassifica: HttpUrl
    attivo: bool = True


class RigaClassifica(BaseModel):
    codiceStagione: str = Field(min_length=4)
    livello: LivelloFipav
    codiceComitato: str = Field(min_length=1)
    codiceGirone: str = Field(min_length=1)
    posizione: int = Field(ge=1)
    nomeSquadraRaw: str = Field(min_length=2)
    punti: int = Field(ge=0)
    giocate: int = Field(ge=0)
    vinte: int = Field(ge=0)
    perse: int = Field(ge=0)
    setVinti: int = Field(ge=0)
    setPersi: int = Field(ge=0)

    @field_validator("nomeSquadraRaw")
    @classmethod
    def pulisciNomeSquadra(cls, valore: str) -> str:
        pulito: str = " ".join(valore.split()).strip()
        if not pulito:
            raise ValueError("Nome squadra vuoto")
        return pulito

    @model_validator(mode="after")
    def validaPartite(self) -> "RigaClassifica":
        if self.vinte + self.perse > self.giocate:
            raise ValueError("Somma vinte + perse superiore alle gare giocate")
        return self


class RecordGara(BaseModel):
    codiceStagione: str = Field(min_length=4)
    livello: LivelloFipav
    codiceComitato: str = Field(min_length=1)
    codiceGirone: str = Field(min_length=1)
    numeroGara: str = Field(min_length=1)
    squadraCasaRaw: str = Field(min_length=2)
    squadraOspitiRaw: str = Field(min_length=2)
    stato: StatoGara = StatoGara.PROGRAMMATA
    setCasa: int | None = Field(default=None, ge=0, le=3)
    setOspiti: int | None = Field(default=None, ge=0, le=3)

    @field_validator("squadraCasaRaw", "squadraOspitiRaw")
    @classmethod
    def pulisciNome(cls, valore: str) -> str:
        pulito: str = " ".join(valore.split()).strip()
        if not pulito:
            raise ValueError("Nome squadra vuoto")
        return pulito

    @model_validator(mode="after")
    def validaEsito(self) -> "RecordGara":
        if self.stato in (StatoGara.DISPUTATA, StatoGara.OMOLOGATA):
            if self.setCasa is None or self.setOspiti is None:
                raise ValueError("Gara disputata o omologata senza conteggio set")
            if max(self.setCasa, self.setOspiti) != 3:
                raise ValueError("La squadra vincente totalizza 3 set")
            if self.setCasa == self.setOspiti:
                raise ValueError("I set vinti non possono coincidere")
        return self
LivelloCompetizione = LivelloFipav        
