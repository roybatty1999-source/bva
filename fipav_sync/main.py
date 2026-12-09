import asyncio
from fipav_sync.models import LivelloFipav, RecordGara, StatoGara


async def eseguiProva() -> None:
    # Dati di esempio per verificare che il pacchetto e Pydantic girino su GitHub Actions
    gareEsempio: list[RecordGara] = [
        RecordGara(
            codiceStagione="2026-2027",
            livello=LivelloFipav.PROVINCIALE,
            codiceComitato="MI",
            codiceGirone="GIRONE_A",
            numeroGara="101",
            squadraCasaRaw="Squadra Casa Test",
            squadraOspitiRaw="Squadra Ospiti Test",
            stato=StatoGara.OMOLOGATA,
            setCasa=3,
            setOspiti=0,
        )
    ]
    print(f"Validate {len(gareEsempio)} gare di prova:", gareEsempio[0].model_dump())


if __name__ == "__main__":
    asyncio.run(eseguiProva())
