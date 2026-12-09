import asyncio
import json
from pathlib import Path
from fipav_sync.connectors.sol_milano import SolMilanoFipavConnector
from fipav_sync.esportaJson import esportaGironeJson
from fipav_sync.idempotenza import calcolaHashClassifica, calcolaHashGara
from fipav_sync.models import LivelloCompetizione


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
    percorsoConfig = Path("config/gironi.json")
    datiConfig: dict[str, object] = json.loads(percorsoConfig.read_text(encoding="utf-8"))
    gironi: list[dict[str, object]] = list(datiConfig.get("gironi", []))

    for girone in gironi:
        await eseguiSincronizzazioneGirone(datiConfig, girone)


if __name__ == "__main__":
    asyncio.run(main())
```[cite: 8, 9, 10]

---

### 2. `.github/workflows/fipav-sync.yml`

```yaml
name: FIPAV Data Sync

on:
  push:
    branches:
      - fipav-ingestion
  workflow_dispatch: {}
  schedule:
    - cron: "0 8,18 * * *"

concurrency:
  group: fipav-sync-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: write

jobs:
  sync:
    runs-on: ubuntu-latest
    env:
      PYTHONPATH: .
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          ref: fipav-ingestion

      - name: Setup Python
        uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: "pip"

      - name: Installa dipendenze Python
        run: |
          python -m pip install --upgrade pip
          pip install -r requirements.txt

      - name: Cache browser Playwright
        id: cachePlaywright
        uses: actions/cache@v4
        with:
          path: ~/.cache/ms-playwright
          key: playwright-shell-${{ runner.os }}-${{ hashFiles('requirements.txt') }}

      - name: Installa browser Playwright
        run: |
          if [ "${{ steps.cachePlaywright.outputs.cache-hit }}" != "true" ]; then
            python -m playwright install chromium --only-shell
          fi

      - name: Esegui sincronizzazione FIPAV
        run: python -m fipav_sync.main

      - name: Pubblica JSON aggiornato su fipav-ingestion
        id: pubblicaJson
        run: |
          if ! compgen -G "public/data/*.json" > /dev/null; then
            echo "Nessun file JSON trovato in public/data/"
            exit 1
          fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -f public/data/
          if ! git diff --staged --quiet; then
            git commit -m "chore(fipav): aggiorna dati JSON gironi"
            git push origin HEAD:fipav-ingestion
            echo "aggiornato=true" >> "$GITHUB_OUTPUT"
          else
            echo "aggiornato=false" >> "$GITHUB_OUTPUT"
          fi

      - name: Avvia deploy preview su Vercel
        if: steps.pubblicaJson.outputs.aggiornato == 'true' && env.VERCEL_DEPLOY_HOOK != ''
        env:
          VERCEL_DEPLOY_HOOK: ${{ secrets.VERCEL_DEPLOY_HOOK }}
        run: curl -s -X POST "$VERCEL_DEPLOY_HOOK"
```[cite: 7, 8, 9]
