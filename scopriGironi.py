name: FIPAV Discovery Gironi

on:
  workflow_dispatch: {}

concurrency:
  group: fipav-discover-${{ github.ref }}
  cancel-in-progress: true

jobs:
  discover:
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
          key: playwright-chromium-${{ runner.os }}-${{ hashFiles('requirements.txt') }}

      - name: Installa browser Playwright
        run: |
          if [ "${{ steps.cachePlaywright.outputs.cache-hit }}" != "true" ]; then
            python -m playwright install chromium --with-deps
          else
            python -m playwright install-deps chromium
          fi

      - name: Esegui scoperta gironi FIPAV
        run: python scopriGironi.py

      - name: Carica risultato scoperta
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: gironi-scoperti
          path: gironiScoperti.json
          if-no-files-found: warn
