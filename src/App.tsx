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
import { caricaAssociazioniAllenamentiDaDb } from './services/allenamentiDb';

type CapitoloHelp = 'copertina' | '1' | '2' | '3' | '4';

const CAPITOLI_HELP: { id: CapitoloHelp; etichetta: string }[] = [
  { id: 'copertina', etichetta: 'Intestazione' },
  { id: '1', etichetta: '1. Calendario' },
  { id: '2', etichetta: '2. Palestre / Allenamenti' },
  { id: '3', etichetta: '3. Magazzino' },
  { id: '4', etichetta: '4. Pulsanti per Servizio' },
];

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
  const [modaleHelpAperta, setModaleHelpAperta] = useState<boolean>(false);
  const [capitoloHelpAttivo, setCapitoloHelpAttivo] = useState<CapitoloHelp>('copertina');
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
    let righe: Record<string, unknown>[];
    try {
      righe = await caricaAssociazioniAllenamentiDaDb();
    } catch (error) {
      setErroreMessaggio(
        error instanceof Error
          ? error.message
          : `Errore caricamento associazioni allenamenti: ${String(error)}`
      );
      return;
    }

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
          validitaDa:
            estraiCampoTesto(riga, ['validitaDa', 'validita_da']) || undefined,
          validitaA:
            estraiCampoTesto(riga, ['validitaA', 'validita_a']) || undefined,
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

  function apriModaleHelp() {
    setCapitoloHelpAttivo('copertina');
    setModaleHelpAperta(true);
  }

  const calendarioAttivo = sezioneAttiva === 'calendario';
  const allenamentiAttivo = sezioneAttiva === 'allenamenti';
  const magazzinoAttivo = sezioneAttiva === 'magazzino';

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-slate-100 text-slate-900">
      <div className="w-full max-w-full px-2 pt-3 pb-5 sm:px-3 [&_table]:w-full [&_table]:table-auto [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-[11px] [&_th]:leading-tight [&_td]:px-1.5 [&_td]:py-1 [&_td]:text-[11px] [&_td]:leading-tight [&_td]:break-words">
        <header className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              Gestione Sportiva Bollate Volley Academy 2026/27
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {calendarioAttivo && (
              <>
                <button
                  type="button"
                  onClick={apriModaleHelp}
                  className="rounded border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-xs hover:bg-slate-100"
                >
                  Help
                </button>

                <button
                  type="button"
                  onClick={() => setMostraPartiteDisputate((prev) => !prev)}
                  className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold shadow-xs ${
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
                  className="rounded border border-amber-700 bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-700"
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
                  className="rounded border border-blue-700 bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-blue-700"
                >
                  Palestre &amp; Spazi
                </button>

                <button
                  type="button"
                  onClick={() => setTriggerPopupAssocia((prev) => prev + 1)}
                  className="rounded border border-violet-700 bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-violet-700"
                >
                  Associa Squadra a Ora
                </button>
              </>
            )}

            {magazzinoAttivo && (
              <button
                type="button"
                onClick={() => setTriggerSyncMagazzino((prev) => prev + 1)}
                className="rounded border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-xs hover:bg-slate-100"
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
                className="inline-flex items-center gap-1 rounded border border-emerald-700 bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-emerald-700"
              >
                <span>Aggiunte/Modifiche</span>
                <span aria-hidden="true" className="text-[9px]">
                  ▼
                </span>
              </button>

              {menuAggiunteAperto && (
                <div
                  role="menu"
                  className="absolute right-0 z-40 mt-1 w-48 rounded border border-slate-300 bg-white py-1 text-[11px] shadow-lg"
                >
                  {VOCI_AGGIUNTE.map((voce) => (
                    <button
                      key={voce.tipo}
                      type="button"
                      role="menuitem"
                      onClick={() => apriModaleAggiunta(voce.tipo)}
                      className="flex w-full items-center px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950"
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
          className="relative flex flex-wrap items-end gap-1 rounded-t-lg border-b border-slate-400 bg-slate-200/90 px-2 pt-2"
        >
          <button
            type="button"
            role="tab"
            id="tabCalendario"
            aria-selected={calendarioAttivo}
            onClick={() => setSezioneAttiva('calendario')}
            className={`group relative flex items-center gap-1.5 rounded-t-lg border-t border-l border-r px-3.5 py-1.5 text-[11px] transition-colors ${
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
            className={`group relative flex items-center gap-1.5 rounded-t-lg border-t border-l border-r px-3.5 py-1.5 text-[11px] transition-colors ${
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
            className={`group relative flex items-center gap-1.5 rounded-t-lg border-t border-l border-r px-3.5 py-1.5 text-[11px] transition-colors ${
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

        <div className="w-full max-w-full rounded-b-lg border-b border-l border-r border-slate-400 bg-slate-100/70 p-2 sm:p-3">
          {erroreMessaggio && (
            <div className="mb-3 rounded border border-red-400 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
              {erroreMessaggio}
            </div>
          )}

          {avvisoSuccesso && (
            <div className="mb-3 rounded border border-emerald-400 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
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

      {modaleHelpAperta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloModaleHelp"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-slate-300 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div>
                <p className="text-xs font-bold tracking-wide text-[#1E3A5F]">
                  GESTIONE SPORTIVA BOLLATE VOLLEY ACADEMY
                </p>
                <h2
                  id="titoloModaleHelp"
                  className="text-sm font-semibold text-slate-700"
                >
                  Guida Completa alle Funzionalità per l&apos;Utente
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setModaleHelpAperta(false)}
                className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            <nav
              aria-label="Capitoli della guida"
              className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5"
            >
              {CAPITOLI_HELP.map((cap) => {
                const attivo = capitoloHelpAttivo === cap.id;
                return (
                  <button
                    key={cap.id}
                    type="button"
                    onClick={() => setCapitoloHelpAttivo(cap.id)}
                    className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      attivo
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cap.etichetta}
                  </button>
                );
              })}
            </nav>

            <div className="flex-1 overflow-y-auto p-5 text-xs leading-relaxed text-slate-800">
              {capitoloHelpAttivo === 'copertina' && (
                <section className="flex min-h-[320px] flex-col justify-center rounded bg-[#1E3A5F] p-8 text-white">
                  <h3 className="text-2xl font-bold tracking-tight">
                    GESTIONE SPORTIVA BOLLATE VOLLEY ACADEMY
                  </h3>
                  <p className="mt-3 text-sm font-semibold text-slate-200">
                    Guida Completa alle Funzionalità per l&apos;Utente
                  </p>
                  <p className="mt-5 max-w-2xl text-xs leading-relaxed text-slate-100">
                    Questa guida raccoglie in modo semplice e chiaro tutto ciò che
                    puoi fare con il gestionale, suddiviso nei tre servizi
                    principali: Calendario, Palestre / Allenamenti e Magazzino,
                    insieme all&apos;elenco completo dei pulsanti e delle loro
                    funzionalità.
                  </p>
                  <p className="mt-6 text-xs text-slate-300">
                    Servizi inclusi: Calendario · Palestre / Allenamenti ·
                    Magazzino
                  </p>
                </section>
              )}

              {capitoloHelpAttivo === '1' && (
                <section className="space-y-3">
                  <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                    <span className="mr-1.5 text-[#0F766E]">1.</span>
                    Servizio Calendario
                  </h3>
                  <p className="text-slate-700">
                    Permette di organizzare tutte le partite della stagione,
                    assegnare lo staff, individuare eventuali sovrapposizioni o
                    conflitti e stampare il riepilogo settimanale.
                  </p>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>
                      <strong>
                        Inserimento, modifica ed eliminazione delle partite:
                      </strong>{' '}
                      puoi gestire numero gara, evento, squadra, avversario, data
                      (con selettore rapido a calendario e calcolo automatico del
                      giorno della settimana), orario, campo (Casa, Trasferta,
                      N/A), palestra (con visualizzazione immediata di indirizzo,
                      comune e provincia), ruoli dello staff e note.
                    </li>
                    <li>
                      <strong>Compilazione automatica dello staff:</strong> quando
                      scegli una squadra, vengono compilati in automatico i
                      nominativi associati ai ruoli Allenatore, 2° Allenatore,
                      Dirigente, Refertista, DAE e Addetto Arbitro, lasciandoti
                      la libertà di modificare i campi e inserire
                      l&apos;Arbitro.
                    </li>
                    <li>
                      <strong>Controllo conflitti e sovrapposizioni:</strong> il
                      sistema ti avvisa in caso di criticità durante il
                      salvataggio o la verifica del calendario:
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                        <li>
                          <strong>Stessa squadra nello stesso giorno:</strong> se
                          una squadra ha più partite nella stessa data.
                        </li>
                        <li>
                          <strong>Stessa palestra nello stesso orario:</strong> se
                          due partite sono previste nello stesso impianto alla
                          stessa ora.
                        </li>
                        <li>
                          <strong>Sovrapposizioni dello staff:</strong> se una
                          stessa persona risulta impegnata nello stesso giorno e
                          nello stesso orario su due partite, sia con lo stesso
                          ruolo sia con ruoli diversi (ad esempio Dirigente in
                          una gara e Refertista in un&apos;altra contemporanea).
                        </li>
                        <li>
                          <strong>Coincidenza con gli allenamenti:</strong> se
                          l&apos;orario della gara coincide con un allenamento
                          della stessa squadra o con l&apos;occupazione della
                          palestra.
                        </li>
                      </ul>
                    </li>
                    <li>
                      <strong>Stato variazione gara (Var):</strong> un
                      interruttore rapido permette di segnalare le partite in
                      variazione e metterle in evidenza.
                    </li>
                    <li>
                      <strong>Dettaglio rapido su ogni partita:</strong> puoi
                      consultare in un attimo indirizzo della palestra, staff
                      assegnato e note della gara.
                    </li>
                    <li>
                      <strong>Filtri e partite disputate:</strong> puoi filtrare
                      le gare per numero, periodo (mese, settimana da lunedì a
                      domenica, giorno), giorno della settimana, evento,
                      avversario, palestra, squadra, campo o sole partite in
                      conflitto, oltre a scegliere se mostrare o nascondere le
                      partite già disputate.
                    </li>
                    <li>
                      <strong>
                        Stampa settimanale e segnalazione delle sovrapposizioni:
                      </strong>{' '}
                      quando filtri per settimana, puoi stampare il prospetto
                      settimanale con:
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                        <li>
                          <strong>Evidenziazione in rosso:</strong> il
                          nominativo dello staff in sovrapposizione nello stesso
                          giorno e orario viene evidenziato con sfondo rosso.
                        </li>
                        <li>
                          <strong>Riga finale di controllo per colonna:</strong>{' '}
                          in fondo a ciascuna colonna dello staff (da Allenatore
                          ad Arbitro) compare una riga di riepilogo in verde o
                          rosso a seconda della presenza di sovrapposizioni.
                        </li>
                        <li>
                          <strong>Pulsante Stampa:</strong> si colora di rosso
                          solo quando hai selezionato una settimana e in quella
                          settimana sono presenti sovrapposizioni dello staff.
                        </li>
                      </ul>
                    </li>
                    <li>
                      <strong>Gestione archivi e anagrafiche:</strong> puoi
                      aggiungere e aggiornare facilmente Squadre, Eventi,
                      Avversari, Staff e Palestre.
                    </li>
                  </ul>
                </section>
              )}

              {capitoloHelpAttivo === '2' && (
                <section className="space-y-3">
                  <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                    <span className="mr-1.5 text-[#0F766E]">2.</span>
                    Servizio Palestre / Allenamenti
                  </h3>
                  <p className="text-slate-700">
                    Consente di pianificare l&apos;utilizzo degli impianti
                    sportivi e la distribuzione delle squadre nei vari giorni,
                    fasce orarie e settimane della stagione, appoggiandosi allo
                    storico della programmazione, alla propagazione temporale,
                    alle matrici settimanali e al tabellone annuale
                    (settembre–giugno).
                  </p>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>
                      <strong>Gestione spazi, fasce orarie e campi:</strong> puoi
                      organizzare giorni e fasce orarie su ciascuna palestra,
                      distinguendo impianti a campo unico o doppio campo (con
                      Campo 1 e Campo 2 affiancati al 50% / 50% della
                      larghezza) e associando le squadre con colori univoci,
                      orario di inizio, durata (da 1h a 3h con passi da 30
                      minuti) e note, con controllo di sforamento rispetto
                      all&apos;orario assegnato alla palestra e risoluzione
                      guidata delle sovrapposizioni.
                    </li>
                    <li>
                      <strong>Validità degli spazi e delle associazioni:</strong>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                        <li>
                          <strong>Spazio palestra:</strong> la disponibilità
                          vale per tutta la stagione sportiva
                          (settembre–giugno). Ogni fascia palestra viene
                          registrata una sola volta e riutilizzata dalle
                          matrici.
                        </li>
                        <li>
                          <strong>Associazione squadra-spazio:</strong> nel
                          popup <em>Associa team agli spazi</em> puoi limitarla
                          alla settimana scelta oppure mantenerla da quella
                          settimana fino a fine giugno. La validità settimanale
                          è memorizzata nell&apos;associazione, non creando
                          copie dello spazio.
                        </li>
                        <li>
                          <strong>Pulizia associazioni:</strong> il pulsante{' '}
                          <em>Pulisci tutte le associazioni</em> elimina, dopo
                          conferma, tutte le associazioni dal database senza
                          cancellare gli spazi palestra o le matrici salvate.
                        </li>
                        <li>
                          <strong>Accorpa spazi identici:</strong> ricollega le
                          associazioni al record mantenuto e rimuove le righe
                          duplicate solo quando coincidono palestra, giorno,
                          orario, doppio campo e note.
                        </li>
                        <li>
                          <strong>Storico programmazione:</strong> registra ogni
                          operazione (Inserimento, Modifica, Doppio campo,
                          Eliminazione) con ambito, palestra, giorno, orario e
                          data/ora, permettendoti di consultarlo nel popup{' '}
                          <em>Palestre &amp; Spazi</em> o svuotarne la vista
                          locale.
                        </li>
                      </ul>
                    </li>
                    <li>
                      <strong>
                        Matrici delle settimane (creazione, salvataggio,
                        applicazione, svuotamento e cancellazione):
                      </strong>{' '}
                      le matrici sono modelli settimanali riutilizzabili che
                      registrano gli allenamenti (palestra, giorno, fascia/slot,
                      campo, squadra, colore e note):
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                        <li>
                          <strong>Salvare e applicare:</strong>{' '}
                          <em>Salva sett. in matrice</em> acquisisce gli
                          allenamenti della settimana visibile in griglia nella
                          matrice selezionata (aggiornando il contatore);{' '}
                          <em>Applica matrice</em> inserisce le voci della
                          matrice selezionata nella settimana attualmente
                          visualizzata in griglia (creando gli spazi mancanti
                          come regole su singola settimana e rispettando
                          l&apos;eventuale svuotamento preventivo se spuntato).
                          <em>Applica a tutto l&apos;anno sportivo</em> sostituisce
                          invece le associazioni visibili da settembre a giugno
                          con la matrice selezionata.
                        </li>
                        <li>
                          <strong>Creazione:</strong> dal pannello{' '}
                          <em>Duplica / Matrici</em> puoi creare nuove matrici
                          personalizzate (es. per periodi di torneo o
                          festività), che diventano subito selezionabili nella
                          barra e nel tabellone stagionale.
                        </li>
                        <li>
                          <strong>
                            Regola su Settimana standard vs matrici
                            personalizzate:
                          </strong>{' '}
                          la matrice <em>Settimana standard</em> è sempre
                          presente e <strong>incancellabile</strong> — può
                          essere solo <strong>svuotata</strong> tramite{' '}
                          <em>Svuota standard</em> / <em>Svuota</em>. Le
                          matrici personalizzate invece possono essere{' '}
                          <strong>cancellate</strong>; se elimini la matrice
                          attualmente selezionata o assegnata a delle settimane,
                          il sistema torna automaticamente a{' '}
                          <em>Settimana standard</em>.
                        </li>
                      </ul>
                    </li>
                    <li>
                      <strong>
                        Duplicazione tra settimane e cancellazione della
                        settimana:
                      </strong>{' '}
                      nel pannello <em>Duplica / Matrici</em> puoi copiare gli
                      allenamenti da una <em>Settimana origine</em> a una{' '}
                      <em>Settimana destinazione</em> (diversa
                      dall&apos;origine), spuntando{' '}
                      <em>Svuota prima la settimana di destinazione</em> se vuoi
                      ripulire la destinazione prima di copiare; al termine la
                      vista si posiziona sulla settimana di destinazione. Con{' '}
                      <em>Cancella settimana</em>, invece, elimini gli
                      allenamenti della settimana attualmente visualizzata in
                      griglia e gli eventuali spazi espliciti creati per quella
                      specifica settimana.
                    </li>
                    <li>
                      <strong>
                        Tabellone annuale / stagionale (Settembre–Giugno):
                      </strong>{' '}
                      aprendo <em>Tabellone Set–Giu</em> compare la mappa
                      completa della stagione da settembre a giugno divisa per
                      mesi e settimane (lunedì–domenica). Ogni riquadro
                      settimanale mostra il badge della matrice attiva (rilevata
                      automaticamente per periodi come Natale o Pasqua oppure
                      assegnata manualmente), il numero di allenamenti della
                      settimana e un menu a tendina per assegnare o cambiare la
                      matrice di quella settimana; cliccando sul riquadro apri
                      direttamente quella settimana nella griglia principale.
                    </li>
                    <li>
                      <strong>Incrocio con le partite casalinghe:</strong> le
                      gare casalinghe (sempre a campo unico) vengono mostrate
                      nella griglia per il periodo selezionato in modo da
                      evitare sovrapposizioni con gli allenamenti.
                    </li>
                  </ul>
                </section>
              )}

              {capitoloHelpAttivo === '3' && (
                <section className="space-y-3">
                  <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                    <span className="mr-1.5 text-[#0F766E]">3.</span>
                    Servizio Magazzino
                  </h3>
                  <p className="text-slate-700">
                    Permette di tenere sotto controllo l&apos;abbigliamento e il
                    materiale sportivo, seguendo ogni movimento dalla ricezione
                    alla consegna.
                  </p>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>
                      <strong>Articoli e taglie:</strong> gestisce Felpe, Borse,
                      Zaini, Magliette da gara, Magliette pregara, Polo, T-shirt
                      e Calzoncini, con le taglie S, M, L, XL, XXL e Unica
                      (senza richiesta di taglia per Borse e Zaini).
                    </li>
                    <li>
                      <strong>Movimenti di magazzino:</strong> puoi registrare
                      nuovi arrivi (carichi), assegnazioni in attesa di consegna
                      e consegne effettuate (distribuzioni).
                    </li>
                    <li>
                      <strong>Situazione giacenze sempre aggiornata:</strong> il
                      sistema calcola in automatico il totale presente in
                      magazzino, quanto è assegnato in attesa di consegna, la
                      disponibilità ancora libera e il totale già distribuito.
                    </li>
                  </ul>
                </section>
              )}

              {capitoloHelpAttivo === '4' && (
                <section className="space-y-4">
                  <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                    <span className="mr-1.5 text-[#0F766E]">4.</span>
                    Elenco dei Pulsanti e Loro Funzionalità per Servizio
                  </h3>
                  <p className="text-slate-700">
                    Di seguito trovi l&apos;elenco dei principali pulsanti
                    presenti nell&apos;applicazione e la relativa funzione,
                    suddivisi in base ai servizi.
                  </p>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-[#1E3A5F]">
                      4.1 Pulsanti Generali e di Navigazione
                    </h4>
                    <ul className="list-disc space-y-1.5 pl-5">
                      <li>
                        <strong>Help:</strong> apre questa guida completa con
                        l&apos;elenco delle funzionalità e dei pulsanti dei tre
                        servizi.
                      </li>
                      <li>
                        <strong>Partite Disputate:</strong> attiva o disattiva la
                        visualizzazione delle partite già disputate nel
                        calendario.
                      </li>
                      <li>
                        <strong>Chiudi / OK:</strong> chiude la finestra modale
                        aperta (come questa guida o i popup di dettaglio).
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-[#1E3A5F]">
                      4.2 Pulsanti del Servizio Calendario
                    </h4>
                    <ul className="list-disc space-y-1.5 pl-5">
                      <li>
                        <strong>Nuova Partita / Aggiungi / Salva:</strong>{' '}
                        inserisce una nuova gara nel calendario o salva le
                        modifiche apportate a una partita esistente.
                      </li>
                      <li>
                        <strong>Modifica:</strong> apre i dati di una gara per
                        aggiornarne data, ora, campo, palestra, squadra,
                        avversario, staff o note.
                      </li>
                      <li>
                        <strong>Elimina:</strong> rimuove una partita dal
                        calendario.
                      </li>
                      <li>
                        <strong>Controllo Calendario / Verifica Conflitti:</strong>{' '}
                        esegue la verifica delle partite per individuare
                        sovrapposizioni dello staff, doppie gare della stessa
                        squadra nello stesso giorno, stessa palestra nello
                        stesso orario o coincidenze con gli allenamenti.
                      </li>
                      <li>
                        <strong>Var (On / Off):</strong> attiva o disattiva lo
                        stato di variazione della gara, evidenziando la riga per
                        una lettura immediata.
                      </li>
                      <li>
                        <strong>Indirizzo / Staff / Note:</strong> aprono il
                        riquadro rapido con indirizzo, comune e provincia della
                        palestra, elenco completo dello staff assegnato o note
                        della partita.
                      </li>
                      <li>
                        <strong>Azzera Filtri / Ripristina:</strong> riporta i
                        filtri di ricerca e periodo alla visualizzazione
                        predefinita.
                      </li>
                      <li>
                        <strong>Stampa:</strong> genera il prospetto
                        settimanale stampabile (quando il filtro è impostato
                        sulla settimana); diventa rosso solo se la settimana è
                        definita e presenta sovrapposizioni dello staff.
                      </li>
                      <li>
                        <strong>
                          Pulsanti di gestione archivi (Squadre, Eventi,
                          Avversari, Staff, Palestre):
                        </strong>{' '}
                        aprono la gestione rapida delle rispettive anagrafiche
                        per aggiungere o modificare voci.
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-[#1E3A5F]">
                      4.3 Pulsanti del Servizio Palestre / Allenamenti
                    </h4>
                    <ul className="list-disc space-y-1.5 pl-5">
                      <li>
                        <strong>Palestre &amp; Spazi:</strong> apre la finestra
                        per aggiungere, modificare o eliminare spazi palestra,
                        la cui disponibilità vale per tutta la stagione
                        (settembre–giugno), gestire il doppio campo e consultare
                        lo storico di programmazione.
                      </li>
                      <li>
                        <strong>Tabellone Set–Giu:</strong> apre il tabellone
                        annuale/stagionale da settembre a giugno per controllare
                        il numero di allenamenti per settimana, assegnare o
                        cambiare la matrice di ciascuna settimana e aprire
                        direttamente la settimana scelta in griglia.
                      </li>
                      <li>
                        <strong>Selettore MATRICE:</strong> seleziona la matrice
                        attiva (mostrando il numero di allenamenti salvati),
                        tra <em>Settimana standard</em> e le matrici
                        personalizzate.
                      </li>
                      <li>
                        <strong>Salva sett. in matrice:</strong> salva gli
                        allenamenti della settimana attualmente visibile in
                        griglia dentro la matrice selezionata.
                      </li>
                      <li>
                        <strong>Applica matrice:</strong> applica gli
                        allenamenti salvati nella matrice selezionata alla
                        settimana attiva in griglia (rispettando
                        l&apos;eventuale spunta per svuotare prima la
                        destinazione).
                      </li>
                      <li>
                        <strong>Applica a tutto l&apos;anno sportivo:</strong>{' '}
                        sostituisce, dopo conferma, gli allenamenti di tutte le
                        settimane da settembre a giugno con la matrice
                        selezionata.
                      </li>
                      <li>
                        <strong>Pulisci tutte le associazioni:</strong> nel
                        popup <em>Associa team agli spazi</em> elimina tutte le
                        associazioni squadra-spazio dal database, mantenendo
                        gli spazi palestra e le matrici.
                      </li>
                      <li>
                        <strong>Svuota standard / Cancella matrice:</strong>{' '}
                        svuota la matrice <em>Settimana standard</em> (che non
                        può essere cancellata) oppure cancella definitivamente
                        una matrice personalizzata selezionata.
                      </li>
                      <li>
                        <strong>Duplica / Matrici:</strong> apre o chiude il
                        pannello per duplicare gli allenamenti tra settimane,
                        creare nuove matrici (<strong>+ Crea matrice</strong>) e
                        gestire l&apos;elenco delle matrici salvate (
                        <em>Salva</em>, <em>Applica</em>, <em>Svuota</em> /{' '}
                        <em>Cancella</em>).
                      </li>
                      <li>
                        <strong>Duplica settimana:</strong> copia gli
                        allenamenti dalla <em>Settimana origine</em> alla{' '}
                        <em>Settimana destinazione</em>, con opzione per svuotare
                        prima la destinazione.
                      </li>
                      <li>
                        <strong>Cancella settimana:</strong> elimina gli
                        allenamenti della settimana visualizzata; gli spazi
                        palestra annuali restano invariati.
                      </li>
                      <li>
                        <strong>
                          Associa Squadra a Ora / Modifica / Rimuovi:
                        </strong>{' '}
                        associa o modifica un allenamento (settimana, spazio,
                        ora inizio, durata, campo, squadra, colore e note) o lo
                        rimuove, con controllo e risoluzione rapida delle
                        sovrapposizioni.
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-[#1E3A5F]">
                      4.4 Pulsanti del Servizio Magazzino
                    </h4>
                    <ul className="list-disc space-y-1.5 pl-5">
                      <li>
                        <strong>Carico / Nuovo Carico:</strong> registra
                        l&apos;ingresso di nuovi articoli in magazzino per
                        tipologia e taglia (o senza taglia per borse e zaini).
                      </li>
                      <li>
                        <strong>Assegna / In Attesa:</strong> registra
                        l&apos;assegnazione di un capo o materiale in attesa di
                        consegna.
                      </li>
                      <li>
                        <strong>Distribuisci / Consegna:</strong> conferma la
                        consegna effettiva dell&apos;articolo, aggiornando il
                        totale distribuito e le giacenze.
                      </li>
                      <li>
                        <strong>Modifica / Elimina Movimento:</strong> corregge o
                        annulla una registrazione di carico, assegnazione o
                        distribuzione.
                      </li>
                    </ul>
                  </div>
                </section>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
              <span className="text-[11px] text-slate-500">
                Calendario · Palestre e Allenamenti · Magazzino
              </span>
              <button
                type="button"
                onClick={() => setModaleHelpAperta(false)}
                className="rounded border border-slate-800 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}