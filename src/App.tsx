import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import type {
  AssegnazioneSpazioPalestra,
  AssociazioneAllenamentoTeam,
  OpzioneEntita,
  PalestraDettaglio,
  PartitaRecord,
  SezionePrincipale,
  TipoAggiuntaEntita,
} from './types/gestionale';
import {
  GIORNI_ALLENAMENTO_ORDINATI,
  PALETTE_COLORI_SQUADRE,
  VOCI_AGGIUNTE,
  estraiBooleano,
  estraiCampoTesto,
  formattaOrario,
  normalizzaColorePalette,
  normalizzaGiornoSettimana,
} from './utils/gestionaleUtils';
import CalendarioSection from './services/CalendarioSection';
import AllenamentiSection from './services/AllenamentiSection';
import MagazzinoSection from './services/MagazzinoSection';

function pulisciEtichettaVoce(etichetta: string): string {
  return etichetta.replace(/^(nuov[ao]|nuov[ie])\s+/i, '').trim();
}

export default function App() {
  const [sezioneAttiva, setSezioneAttiva] = useState<SezionePrincipale>('calendario');

  const [listaSquadre, setListaSquadre] = useState<OpzioneEntita[]>([]);
  const [listaPalestre, setListaPalestre] = useState<PalestraDettaglio[]>([]);
  const [partiteCampionato, setPartiteCampionato] = useState<PartitaRecord[]>([]);

  const [assegnazioniPalestre, setAssegnazioniPalestre] = useState<
    AssegnazioneSpazioPalestra[]
  >([]);
  const [associazioniAllenamenti, setAssociazioniAllenamenti] = useState<
    AssociazioneAllenamentoTeam[]
  >([]);
  const [caricamentoAllenamenti, setCaricamentoAllenamenti] = useState<boolean>(false);

  const [erroreMessaggio, setErroreMessaggio] = useState<string>('');
  const [avvisoSuccesso, setAvvisoSuccesso] = useState<string>('');

  const [menuAggiunteAperto, setMenuAggiunteAperto] = useState<boolean>(false);
  const [modaleAggiuntaAperta, setModaleAggiuntaAperta] =
    useState<TipoAggiuntaEntita | null>(null);
  const contenitoreMenuAggiunteRef = useRef<HTMLDivElement | null>(null);

  const [mostraPartiteDisputate, setMostraPartiteDisputate] = useState<boolean>(false);
  const [triggerControlloCalendario, setTriggerControlloCalendario] = useState<number>(0);
  const [triggerPopupSpazi, setTriggerPopupSpazi] = useState<number>(0);
  const [triggerPopupAssocia, setTriggerPopupAssocia] = useState<number>(0);
  const [triggerSyncMagazzino, setTriggerSyncMagazzino] = useState<number>(0);

  useEffect(() => {
    function gestisciClickEsternoMenu(eventoMouse: MouseEvent) {
      if (
        contenitoreMenuAggiunteRef.current &&
        !contenitoreMenuAggiunteRef.current.contains(eventoMouse.target as Node)
      ) {
        setMenuAggiunteAperto(false);
      }
    }
    document.addEventListener('mousedown', gestisciClickEsternoMenu);
    return () => {
      document.removeEventListener('mousedown', gestisciClickEsternoMenu);
    };
  }, []);

  async function caricaSquadre() {
    const { data, error } = await supabase
      .from('teams')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      setErroreMessaggio(`Errore caricamento squadre: ${error.message}`);
      return;
    }

    const righeSquadre = (data ?? []) as Record<string, unknown>[];
    const squadreCaricate: OpzioneEntita[] = righeSquadre.map((riga, idx) => ({
      id: String(riga.id ?? `team-${idx}`),
      name: String(riga.name ?? ''),
      allenatore: estraiCampoTesto(riga, ['allenatore']),
      secondoAllenatore: estraiCampoTesto(riga, [
        'secondo_allenatore',
        'secondoAllenatore',
      ]),
      dirigente: estraiCampoTesto(riga, ['dirigente']),
      refertista: estraiCampoTesto(riga, ['refertista']),
      dae: estraiCampoTesto(riga, ['dae']),
      addettoArbitro: estraiCampoTesto(riga, ['addetto_arbitro', 'addettoArbitro']),
    }));

    setListaSquadre(squadreCaricate);
  }

  async function caricaPalestre() {
    const { data, error } = await supabase
      .from('palestre')
      .select('id, name, indirizzo, comune, provincia')
      .order('name', { ascending: true });

    if (error) {
      setErroreMessaggio(`Errore caricamento palestre: ${error.message}`);
      return;
    }

    const righePalestre: PalestraDettaglio[] = (data ?? []).map((riga) => ({
      id: String(riga.id),
      name: String(riga.name ?? ''),
      indirizzo: riga.indirizzo ? String(riga.indirizzo) : '',
      comune: riga.comune ? String(riga.comune) : '',
      provincia: riga.provincia ? String(riga.provincia) : '',
    }));

    setListaPalestre(righePalestre);
  }

  async function caricaAssegnazioniPalestreBollate() {
    setCaricamentoAllenamenti(true);
    const { data, error } = await supabase.from('Palestre_bollate').select('*');
    setCaricamentoAllenamenti(false);

    if (error) {
      setErroreMessaggio(`Errore caricamento Palestre_bollate: ${error.message}`);
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    const mappate: AssegnazioneSpazioPalestra[] = righe
      .map((riga, idx) => {
        const palestraNome = estraiCampoTesto(riga, [
          'palestra',
          'nome_palestra',
          'name',
          'impianto',
        ]);
        const giorno = normalizzaGiornoSettimana(
          estraiCampoTesto(riga, ['giorno', 'day', 'giorno_settimana'])
        );
        const oraInizio = formattaOrario(
          estraiCampoTesto(riga, [
            'oraInizio',
            'ora_inizio',
            'inizio',
            'orario_inizio',
            'dalle',
          ])
        );
        const oraFine = formattaOrario(
          estraiCampoTesto(riga, [
            'oraFine',
            'ora_fine',
            'fine',
            'orario_fine',
            'alle',
          ])
        );
        const doppioCampo = estraiBooleano(
          riga.doppioCampo ?? riga.doppio_campo ?? riga.due_campi ?? false
        );
        const noteSpazio = estraiCampoTesto(riga, ['note', 'descrizione']);

        return {
          id: String(riga.id ?? `spazio-${idx}`),
          palestraNome,
          giorno,
          oraInizio,
          oraFine,
          doppioCampo,
          note: noteSpazio,
        };
      })
      .filter((item) => item.palestraNome !== '' && item.giorno !== '')
      .sort((a, b) => {
        const idxGiornoA = GIORNI_ALLENAMENTO_ORDINATI.indexOf(a.giorno);
        const idxGiornoB = GIORNI_ALLENAMENTO_ORDINATI.indexOf(b.giorno);
        if (idxGiornoA !== idxGiornoB) return idxGiornoA - idxGiornoB;
        const cmpPalestra = a.palestraNome.localeCompare(b.palestraNome, 'it');
        if (cmpPalestra !== 0) return cmpPalestra;
        return a.oraInizio.localeCompare(b.oraInizio);
      });

    setAssegnazioniPalestre(mappate);
  }

  async function caricaAssociazioniAllenamentiDb() {
    const { data, error } = await supabase.from('allenamenti_teams').select('*');
    if (error) return;

    const righe = (data ?? []) as Record<string, unknown>[];
    const mappate: AssociazioneAllenamentoTeam[] = righe
      .map((riga, idx) => {
        const campoVal: 1 | 2 = Number(riga.campo ?? 1) === 2 ? 2 : 1;
        const oraInizioEsatta = formattaOrario(
          estraiCampoTesto(riga, ['ora_inizio', 'oraSlot', 'ora', 'orario'])
        );
        const oraFineEsatta = formattaOrario(
          estraiCampoTesto(riga, ['ora_fine', 'oraFineSlot', 'fine'])
        );
        const rawColore = estraiCampoTesto(riga, ['colorePastello', 'colore', 'color']);
        const coloreValido =
          normalizzaColorePalette(rawColore) ??
          PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex;

        return {
          id: String(riga.id ?? `assoc-db-${idx}`),
          assegnazioneId: String(riga.assegnazione_id ?? riga.assegnazioneId ?? ''),
          oraSlot: oraInizioEsatta,
          oraFineSlot: oraFineEsatta || undefined,
          campo: campoVal,
          teamId: String(riga.team_id ?? riga.teamId ?? ''),
          teamNome: estraiCampoTesto(riga, ['team_nome', 'teamNome', 'squadra', 'team']),
          coloreTeam: coloreValido,
          noteAllenamento: estraiCampoTesto(riga, ['note']),
        };
      })
      .filter((item) => item.assegnazioneId !== '' && item.teamNome !== '');

    setAssociazioniAllenamenti(mappate);
  }

  useEffect(() => {
    void caricaSquadre();
    void caricaPalestre();
    void caricaAssegnazioniPalestreBollate();
    void caricaAssociazioniAllenamentiDb();
  }, []);

  function apriModaleAggiunta(tipo: TipoAggiuntaEntita) {
    setMenuAggiunteAperto(false);
    setSezioneAttiva('calendario');
    setModaleAggiuntaAperta(tipo);
  }

  const calendarioAttivo = sezioneAttiva === 'calendario';
  const allenamentiAttivo = sezioneAttiva === 'allenamenti';
  const magazzinoAttivo = sezioneAttiva === 'magazzino';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="mx-auto max-w-[1440px] px-4 pt-6 pb-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Gestione Sportiva Bollate Volley Academy 2026/27
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {calendarioAttivo && (
              <>
                <button
                  type="button"
                  onClick={() => setMostraPartiteDisputate((prev) => !prev)}
                  className={`rounded border px-4 py-2 text-xs font-semibold shadow-xs ${
                    mostraPartiteDisputate
                      ? 'border-blue-700 bg-blue-600 text-white hover:bg-blue-700'
                      : 'border-slate-400 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {mostraPartiteDisputate
                    ? 'Solo partite a venire'
                    : 'Partite disputate'}
                </button>

                <button
                  type="button"
                  onClick={() => setTriggerControlloCalendario((prev) => prev + 1)}
                  className="rounded border border-amber-700 bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700"
                >
                  Controlla calendario
                </button>
              </>
            )}

            {allenamentiAttivo && (
              <>
                <button
                  type="button"
                  onClick={() => setTriggerPopupSpazi((prev) => prev + 1)}
                  className="rounded border border-blue-700 bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
                >
                  Palestre &amp; Spazi (Palestre_bollate)
                </button>

                <button
                  type="button"
                  onClick={() => setTriggerPopupAssocia((prev) => prev + 1)}
                  className="rounded border border-violet-700 bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-violet-700"
                >
                  Associa Squadra a Ora
                </button>
              </>
            )}

            {magazzinoAttivo && (
              <button
                type="button"
                onClick={() => setTriggerSyncMagazzino((prev) => prev + 1)}
                className="rounded border border-slate-400 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-100"
              >
                Aggiorna da DB
              </button>
            )}

            <div ref={contenitoreMenuAggiunteRef} className="relative">
              <button
                type="button"
                aria-expanded={menuAggiunteAperto}
                aria-haspopup="menu"
                onClick={() => setMenuAggiunteAperto((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded border border-emerald-700 bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
              >
                <span>Aggiunte/Modifiche</span>
                <span aria-hidden="true" className="text-[10px]">
                  ▼
                </span>
              </button>

              {menuAggiunteAperto && (
                <div
                  role="menu"
                  className="absolute right-0 z-40 mt-1 w-52 rounded border border-slate-300 bg-white py-1 text-xs shadow-lg"
                >
                  {VOCI_AGGIUNTE.map((voce) => (
                    <button
                      key={voce.tipo}
                      type="button"
                      role="menuitem"
                      onClick={() => apriModaleAggiunta(voce.tipo)}
                      className="flex w-full items-center px-3 py-2 text-left font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950"
                    >
                      {pulisciEtichettaVoce(voce.etichetta)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        <nav
          aria-label="Sezioni principali"
          role="tablist"
          className="relative flex items-end gap-1.5 overflow-x-auto rounded-t-lg border-b border-slate-400 bg-slate-200/90 px-3 pt-2.5"
        >
          <button
            type="button"
            role="tab"
            id="tabCalendario"
            aria-selected={calendarioAttivo}
            onClick={() => setSezioneAttiva('calendario')}
            className={`group relative flex items-center gap-2 rounded-t-lg border-t border-l border-r px-5 py-2 text-xs transition-colors ${
              calendarioAttivo
                ? 'z-10 -mb-px border-slate-400 bg-white font-bold text-slate-900 shadow-[0_-2px_6px_rgba(15,23,42,0.06)]'
                : 'border-slate-300/90 bg-slate-100/80 font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                calendarioAttivo ? 'bg-blue-600' : 'bg-slate-400'
              }`}
            />
            <span>Calendario</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tabAllenamenti"
            aria-selected={allenamentiAttivo}
            onClick={() => setSezioneAttiva('allenamenti')}
            className={`group relative flex items-center gap-2 rounded-t-lg border-t border-l border-r px-5 py-2 text-xs transition-colors ${
              allenamentiAttivo
                ? 'z-10 -mb-px border-slate-400 bg-white font-bold text-slate-900 shadow-[0_-2px_6px_rgba(15,23,42,0.06)]'
                : 'border-slate-300/90 bg-slate-100/80 font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                allenamentiAttivo ? 'bg-emerald-600' : 'bg-slate-400'
              }`}
            />
            <span>Allenamenti</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tabMagazzino"
            aria-selected={magazzinoAttivo}
            onClick={() => setSezioneAttiva('magazzino')}
            className={`group relative flex items-center gap-2 rounded-t-lg border-t border-l border-r px-5 py-2 text-xs transition-colors ${
              magazzinoAttivo
                ? 'z-10 -mb-px border-slate-400 bg-white font-bold text-slate-900 shadow-[0_-2px_6px_rgba(15,23,42,0.06)]'
                : 'border-slate-300/90 bg-slate-100/80 font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                magazzinoAttivo ? 'bg-amber-600' : 'bg-slate-400'
              }`}
            />
            <span>Magazzino</span>
          </button>
        </nav>

        <div className="rounded-b-lg border-b border-l border-r border-slate-400 bg-slate-100/70 p-4 sm:p-5">
          {erroreMessaggio && (
            <div className="mb-5 rounded border border-red-400 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-900">
              {erroreMessaggio}
            </div>
          )}

          {avvisoSuccesso && (
            <div className="mb-5 rounded border border-emerald-400 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
              {avvisoSuccesso}
            </div>
          )}

          {calendarioAttivo && (
            <CalendarioSection
              listaSquadre={listaSquadre}
              listaPalestre={listaPalestre}
              assegnazioniPalestre={assegnazioniPalestre}
              associazioniAllenamenti={associazioniAllenamenti}
              mostraPartiteDisputate={mostraPartiteDisputate}
              triggerControllo={triggerControlloCalendario}
              modaleAggiuntaAperta={modaleAggiuntaAperta}
              onChiudiModaleAggiunta={() => setModaleAggiuntaAperta(null)}
              onRicaricaSquadre={caricaSquadre}
              onRicaricaPalestre={caricaPalestre}
              onErrore={setErroreMessaggio}
              onSuccesso={setAvvisoSuccesso}
              onCambiaSezione={setSezioneAttiva}
              onPartiteCaricate={setPartiteCampionato}
            />
          )}

          {allenamentiAttivo && (
            <AllenamentiSection
              listaSquadre={listaSquadre}
              listaPalestre={listaPalestre}
              assegnazioniPalestre={assegnazioniPalestre}
              setAssegnazioniPalestre={setAssegnazioniPalestre}
              associazioniAllenamenti={associazioniAllenamenti}
              setAssociazioniAllenamenti={setAssociazioniAllenamenti}
              partiteCampionato={partiteCampionato}
              caricamentoAllenamenti={caricamentoAllenamenti}
              triggerPopupSpazi={triggerPopupSpazi}
              triggerPopupAssocia={triggerPopupAssocia}
              onErrore={setErroreMessaggio}
              onSuccesso={setAvvisoSuccesso}
            />
          )}

          {magazzinoAttivo && (
            <MagazzinoSection
              listaSquadre={listaSquadre}
              triggerSyncDb={triggerSyncMagazzino}
              onSuccesso={setAvvisoSuccesso}
            />
          )}
        </div>
      </div>
    </div>
  );
}