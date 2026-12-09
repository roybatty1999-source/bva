import asyncio
from fipav_sync.config import caricaConfigurazione
from fipav_sync.connectors.html_table import HtmlTabellaFipavConnector


async def eseguiSincronizzazione() -> None:
    config = caricaConfigurazione()
    gironiAttivi = [g for g in config.gironi if g.attivo]

    print(
        f"Stagione {config.stagione}: trovati {len(config.gironi)} gironi, "
        f"{len(gironiAttivi)} attivi."
    )

    for girone in gironiAttivi:
        connettore = HtmlTabellaFipavConnector(
            codiceStagione=config.stagione,
            codiceComitato=girone.codiceComitato,
            livello=girone.livello,
        )
        print(
            f"Pronto per girone {girone.codiceGirone} ({girone.livello.value} / "
            f"{girone.codiceComitato}): calendario={girone.urlCalendario}, "
            f"classifica={girone.urlClassifica}"
        )
        _ = connettore


if __name__ == "__main__":
    asyncio.run(eseguiSincronizzazione())
