import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import type {
  TipoCampoGara,
  ModalitaFiltroPeriodo,
  SezionePrincipale,
  TipoAggiuntaEntita,
  ArticoloMagazzino,
  TagliaMagazzino,
  TipoMovimentoMagazzino,
  MovimentoMagazzino,
  DettaglioGiacenzaCella,
  OpzioneEntita,
  PalestraDettaglio,
  PartitaRecord,
  SegnalazioneGara,
  EsitoControlloCalendario,
  PayloadPartitaDb,
  BozzaValidazione,
  InfoPopupPalestra,
  InfoPopupStaff,
  InfoPopupNote,
  AssegnazioneSpazioPalestra,
  SlotOrarioAssegnato,
  AssociazioneAllenamentoTeam,
  ColonnaPalestraGruppo,
  SottocolonnaCampo,
  CampoRicercabileProps,
} from '../types/gestionale';
import {
  UUID_REGEX,
  normalizzaUuidNullable,
  GIORNI_SETTIMANA,
  GIORNI_ALLENAMENTO_ORDINATI,
  ARTICOLI_MAGAZZINO,
  TAGLIE_MAGAZZINO,
  articoloSenzaTaglia,
  normalizzaTagliaPerArticolo,
  formattaTagliaVisuale,
  movimentoAssegnazioneInAttesa,
  calcolaStatoGiacenzeMagazzino,
  calcolaStatoConEsclusione,
  PALETTE_COLORI_SQUADRE,
  VOCI_AGGIUNTE,
  CHIAVE_STORAGE_COLORI,
  CHIAVE_STORAGE_ASSOCIAZIONI,
  CHIAVE_STORAGE_MAGAZZINO,
  TABELLA_MAGAZZINO_DB,
  normalizzaColorePalette,
  costruisciMappaColoriUnivoci,
  normalizzaTesto,
  normalizzaGiornoSettimana,
  estraiBooleano,
  normalizzaCampoGara,
  formattaMascheraData,
  normalizzaDataGgMmAaaa,
  dataGgMmAaaaValida,
  dataGgMmAaaaInIso,
  ottieniDataOggiIso,
  ottieniDataOggiGgMmAaaa,
  formattaDataLocaleIso,
  calcolaIntervalloSettimanaIso,
  calcolaGiornoSettimana,
  formattaMascheraOrario,
  formattaOrario,
  orarioHhMmValido,
  orarioInMinuti,
  minutiInOrario,
  estraiSlotOrariSpazio,
  calcolaFineSlotDefault,
  orarioRientraInFascia,
  formattaIndirizzoPalestra,
  badgeCampoClasse,
  estraiValoreSingoloCampo,
  rilevaColonnaSingola,
  estraiCampoTesto,
  stessaSquadraConfronto,
  stessaPalestraConfronto,
  estraiAssegnazioniStaff,
  trovaConflittiStaffGiorno,
  trovaConflittiConAllenamenti,
  analizzaConflittiElenco,
  descriviGaraBreve,
  escapeHtmlStampa,
  apriStampaSettimanale,
  CampoRicercabile,
} from '../utils/gestionaleUtils';

export interface CalendarioSectionProps {
  listaSquadre: OpzioneEntita[];
  listaPalestre: PalestraDettaglio[];
  assegnazioniPalestre: AssegnazioneSpazioPalestra[];
  associazioniAllenamenti: AssociazioneAllenamentoTeam[];
  mostraPartiteDisputate: boolean;
  triggerControllo: number;
  modaleAggiuntaAperta: TipoAggiuntaEntita | null;
  onChiudiModaleAggiunta: () => void;
  onRicaricaSquadre: () => Promise<void>;
  onRicaricaPalestre: () => Promise<void>;
  onErrore: (msg: string) => void;
  onSuccesso: (msg: string) => void;
  onCambiaSezione?: (sezione: SezionePrincipale) => void;
}

export default function CalendarioSection({
  listaSquadre,
  listaPalestre,
  assegnazioniPalestre,
  associazioniAllenamenti,
  mostraPartiteDisputate,
  triggerControllo,
  modaleAggiuntaAperta,
  onChiudiModaleAggiunta,
  onRicaricaSquadre,
  onRicaricaPalestre,
  onErrore,
  onSuccesso,
  onCambiaSezione,
}: CalendarioSectionProps) {
  const [colonnaEventoDb, setColonnaEventoDb] = useState<string>('evento');
  const [colonnaAvversarioDb, setColonnaAvversarioDb] = useState<string>('avversario');
  const [colonnaStaffDb, setColonnaStaffDb] = useState<string>('nome');
  const [partite, setPartite] = useState<PartitaRecord[]>([]);
  const [caricamento, setCaricamento] = useState<boolean>(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState<boolean>(false);
  const [listaStaff, setListaStaff] = useState<string[]>([]);
  const [listaAvversari, setListaAvversari] = useState<string[]>([]);
  const [listaEventi, setListaEventi] = useState<string[]>([]);
  const [erroreModaleAggiunta, setErroreModaleAggiunta] = useState<string>('');
  const [popupPalestra, setPopupPalestra] = useState<InfoPopupPalestra | null>(null);
  const [popupStaff, setPopupStaff] = useState<InfoPopupStaff | null>(null);
  const [popupNote, setPopupNote] = useState<InfoPopupNote | null>(null);
  const [esitoControllo, setEsitoControllo] = useState<EsitoControlloCalendario | null>(
    null
  );
  const [mostraSoloConflitti, setMostraSoloConflitti] = useState<boolean>(false);
  const [bozzaValidazione, setBozzaValidazione] = useState<BozzaValidazione | null>(null);
  const [nuovaSquadraNome, setNuovaSquadraNome] = useState<string>('');
  const [nuovaSquadraAllenatore, setNuovaSquadraAllenatore] = useState<string>('');
  const [aggiuntaSquadraInCorso, setAggiuntaSquadraInCorso] = useState<boolean>(false);
  const [nuovoEventoValore, setNuovoEventoValore] = useState<string>('');
  const [aggiuntaEventoInCorso, setAggiuntaEventoInCorso] = useState<boolean>(false);
  const [nuovoAvversarioValore, setNuovoAvversarioValore] = useState<string>('');
  const [aggiuntaAvversarioInCorso, setAggiuntaAvversarioInCorso] =
    useState<boolean>(false);
  const [nuovoStaffValore, setNuovoStaffValore] = useState<string>('');
  const [aggiuntaStaffInCorso, setAggiuntaStaffInCorso] = useState<boolean>(false);
  const [nuovaPalestraNome, setNuovaPalestraNome] = useState<string>('');
  const [nuovaPalestraIndirizzo, setNuovaPalestraIndirizzo] = useState<string>('');
  const [nuovaPalestraComune, setNuovaPalestraComune] = useState<string>('');
  const [nuovaPalestraProvincia, setNuovaPalestraProvincia] = useState<string>('');
  const [aggiuntaPalestraInCorso, setAggiuntaPalestraInCorso] = useState<boolean>(false);
  const [idInModifica, setIdInModifica] = useState<string | null>(null);
  const [numeroPartita, setNumeroPartita] = useState<string>('');
  const [eventoSelezionato, setEventoSelezionato] = useState<string>('');
  const [teamIdSelezionato, setTeamIdSelezionato] = useState<string>('');
  const [testoRicercaSquadra, setTestoRicercaSquadra] = useState<string>('');
  const [avversarioSelezionato, setAvversarioSelezionato] = useState<string>('');
  const [dataPartita, setDataPartita] = useState<string>('');
  const [giornoPartita, setGiornoPartita] = useState<string>('');
  const [orarioPartita, setOrarioPartita] = useState<string>('');
  const [casaTrasferta, setCasaTrasferta] = useState<TipoCampoGara>('N/A');
  const [palestraIdSelezionata, setPalestraIdSelezionata] = useState<string>('');
  const [testoRicercaPalestra, setTestoRicercaPalestra] = useState<string>('');
  const [allenatoreValore, setAllenatoreValore] = useState<string>('');
  const [dirigenteValore, setDirigenteValore] = useState<string>('');
  const [refertistaValore, setRefertistaValore] = useState<string>('');
  const [daeValore, setDaeValore] = useState<string>('');
  const [addettoArbitroValore, setAddettoArbitroValore] = useState<string>('');
  const [arbitroValore, setArbitroValore] = useState<string>('');
  const [noteValore, setNoteValore] = useState<string>('');
  const inputCalendarioNascostoRef = useRef<HTMLInputElement | null>(null);
  const [filtroNumero, setFiltroNumero] = useState<string>('');
  const [modalitaPeriodo, setModalitaPeriodo] = useState<ModalitaFiltroPeriodo>('mese');
  const [filtroMese, setFiltroMese] = useState<string>('');
  const [filtroSettimana, setFiltroSettimana] = useState<string>('');
  const [filtroDataGiorno, setFiltroDataGiorno] = useState<string>('');
  const [filtroGiorno, setFiltroGiorno] = useState<string>('tutti');
  const [filtroEvento, setFiltroEvento] = useState<string>('tutti');
  const [filtroAvversario, setFiltroAvversario] = useState<string>('tutti');
  const [filtroPalestra, setFiltroPalestra] = useState<string>('tutte');
  const [filtroSquadra, setFiltroSquadra] = useState<string>('tutte');
  const [filtroCampo, setFiltroCampo] = useState<string>('tutti');

  async function caricaEventi() {
    const { data, error } = await supabase.from('evento').select('*');

    if (error) {
      onErrore(`Errore caricamento eventi: ${error.message}`);
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    setColonnaEventoDb(
      rilevaColonnaSingola(righe, ['nome', 'name', 'evento', 'codice', 'id'])
    );

    const valoriUnici = new Map<string, string>();
    righe.forEach((riga) => {
      const valore = estraiValoreSingoloCampo(riga);
      if (valore !== '') {
        valoriUnici.set(normalizzaTesto(valore), valore);
      }
    });

    setListaEventi(
      Array.from(valoriUnici.values()).sort((a, b) => a.localeCompare(b, 'it'))
    );
  }

  async function caricaAvversari() {
    const { data, error } = await supabase.from('avversari').select('*');

    if (error) {
      onErrore(`Errore caricamento avversari: ${error.message}`);
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    setColonnaAvversarioDb(
      rilevaColonnaSingola(righe, ['nome', 'name', 'avversario', 'codice', 'id'])
    );

    const valoriUnici = new Map<string, string>();
    righe.forEach((riga) => {
      const valore = estraiValoreSingoloCampo(riga);
      if (valore !== '') {
        valoriUnici.set(normalizzaTesto(valore), valore);
      }
    });

    setListaAvversari(
      Array.from(valoriUnici.values()).sort((a, b) => a.localeCompare(b, 'it'))
    );
  }

  async function caricaStaff() {
    const { data, error } = await supabase.from('staff').select('*');

    if (error) {
      onErrore(`Errore caricamento staff: ${error.message}`);
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    setColonnaStaffDb(
      rilevaColonnaSingola(righe, ['nome', 'name', 'nominativo', 'staff', 'id'])
    );

    const valoriUnici = new Map<string, string>();
    righe.forEach((riga) => {
      const valore = estraiValoreSingoloCampo(riga);
      if (valore !== '') {
        valoriUnici.set(normalizzaTesto(valore), valore);
      }
    });

    setListaStaff(
      Array.from(valoriUnici.values()).sort((a, b) => a.localeCompare(b, 'it'))
    );
  }

  async function caricaPartite() {
    setCaricamento(true);
    onErrore('');

    const { data, error } = await supabase.from('partite').select('*');

    if (error) {
      onErrore(`Errore caricamento partite: ${error.message}`);
      setCaricamento(false);
      return;
    }

    const righePartite = (data ?? []) as Record<string, unknown>[];

    const righeMappate: PartitaRecord[] = righePartite.map((riga, idx) => {
      const dataFormattata = normalizzaDataGgMmAaaa(riga.data);
      const orarioFormattato = formattaOrario(
        estraiCampoTesto(riga, ['orario', 'ora'])
      );
      const giornoSalvato = estraiCampoTesto(riga, ['giorno']);
      const teamIdValore = normalizzaUuidNullable(
        estraiCampoTesto(riga, ['team_id', 'teamId'])
      );
      const palestraIdValore = normalizzaUuidNullable(
        estraiCampoTesto(riga, ['palestra_id', 'palestraId'])
      );

      return {
        id: riga.id ? String(riga.id) : `partita-${idx}`,
        numero: estraiCampoTesto(riga, ['numero']),
        evento: estraiCampoTesto(riga, ['evento']),
        teamId: teamIdValore,
        squadra: estraiCampoTesto(riga, ['squadra']),
        avversario: estraiCampoTesto(riga, ['avversario']),
        data: dataFormattata,
        giorno: giornoSalvato || calcolaGiornoSettimana(dataFormattata),
        orario: orarioFormattato,
        casa: normalizzaCampoGara(riga.casa),
        palestraId: palestraIdValore,
        palestra: estraiCampoTesto(riga, ['palestra']),
        allenatore: estraiCampoTesto(riga, ['allenatore']),
        dirigente: estraiCampoTesto(riga, ['dirigente']),
        refertista: estraiCampoTesto(riga, ['refertista']),
        dae: estraiCampoTesto(riga, ['dae']),
        addettoArbitro: estraiCampoTesto(riga, ['addetto_arbitro', 'addettoArbitro']),
        arbitro: estraiCampoTesto(riga, ['arbitro']),
        note: estraiCampoTesto(riga, ['note']),
        variazione: estraiBooleano(riga.variazione),
      };
    });

    righeMappate.sort((a, b) => {
      const chiaveA = `${dataGgMmAaaaInIso(a.data)} ${formattaOrario(a.orario)}`;
      const chiaveB = `${dataGgMmAaaaInIso(b.data)} ${formattaOrario(b.orario)}`;
      return chiaveA.localeCompare(chiaveB);
    });

    setPartite(righeMappate);
    setCaricamento(false);
  }

  useEffect(() => {
    void caricaEventi();
    void caricaAvversari();
    void caricaStaff();
    void caricaPartite();
  }, []);

  useEffect(() => {
    if (triggerControllo > 0) {
      eseguiControlloCalendario();
    }
  }, [triggerControllo]);

  useEffect(() => {
    if (modaleAggiuntaAperta) {
      setErroreModaleAggiunta('');
      onErrore('');
      onSuccesso('');
    }
  }, [modaleAggiuntaAperta]);

  function apriModaleAggiunta(tipo: TipoAggiuntaEntita) {
    setErroreModaleAggiunta('');
    onErrore('');
    onSuccesso('');
  }

  function chiudiModaleAggiunta() {
    setErroreModaleAggiunta('');
    onChiudiModaleAggiunta();
  }

  const opzioniEventiRicerca = useMemo<OpzioneEntita[]>(() => {
    return listaEventi.map((nomeEvento) => ({
      id: nomeEvento,
      name: nomeEvento,
    }));
  }, [listaEventi]);

  const opzioniAvversariRicerca = useMemo<OpzioneEntita[]>(() => {
    return listaAvversari.map((nomeAvversario) => ({
      id: nomeAvversario,
      name: nomeAvversario,
    }));
  }, [listaAvversari]);

  const opzioniStaffRicerca = useMemo<OpzioneEntita[]>(() => {
    const mappa = new Map<string, string>();
    listaStaff.forEach((persona) => {
      if (persona.trim() !== '') {
        mappa.set(normalizzaTesto(persona), persona.trim());
      }
    });
    listaSquadre.forEach((sq) => {
      if (sq.allenatore && sq.allenatore.trim() !== '') {
        const chiave = normalizzaTesto(sq.allenatore);
        if (!mappa.has(chiave)) {
          mappa.set(chiave, sq.allenatore.trim());
        }
      }
    });
    partite.forEach((p) => {
      [
        p.allenatore,
        p.dirigente,
        p.refertista,
        p.dae,
        p.addettoArbitro,
        p.arbitro,
      ].forEach((valoreCampo) => {
        if (valoreCampo && valoreCampo.trim() !== '') {
          const chiave = normalizzaTesto(valoreCampo);
          if (!mappa.has(chiave)) {
            mappa.set(chiave, valoreCampo.trim());
          }
        }
      });
    });
    return Array.from(mappa.values())
      .sort((a, b) => a.localeCompare(b, 'it'))
      .map((persona) => ({
        id
