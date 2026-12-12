import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import type {
  TipoCampoGara,
  ModalitaFiltroPeriodo,
  SezionePrincipale,
  TipoAggiuntaEntita,
  OpzioneEntita,
  PalestraDettaglio,
  PartitaRecord,
  SegnalazioneGara,
  EsitoControlloCalendario,
  BozzaValidazione,
  InfoPopupPalestra,
  InfoPopupStaff,
  InfoPopupNote,
  AssegnazioneSpazioPalestra,
  AssociazioneAllenamentoTeam,
} from '../types/gestionale';
import {
  normalizzaUuidNullable,
  normalizzaTesto,
  estraiBooleano,
  normalizzaCampoGara,
  formattaMascheraData,
  normalizzaDataGgMmAaaa,
  dataGgMmAaaaValida,
  dataGgMmAaaaInIso,
  ottieniDataOggiIso,
  calcolaIntervalloSettimanaIso,
  calcolaGiornoSettimana,
  formattaMascheraOrario,
  formattaOrario,
  orarioHhMmValido,
  formattaIndirizzoPalestra,
  badgeCampoClasse,
  estraiValoreSingoloCampo,
  rilevaColonnaSingola,
  estraiCampoTesto,
  stessaSquadraConfronto,
  stessaPalestraConfronto,
  trovaConflittiStaffGiorno,
  trovaConflittiConAllenamenti,
  analizzaConflittiElenco,
  analizzaSovrapposizioniStaffSettimana,
  descriviGaraBreve,
  apriStampaSettimanale,
  CampoRicercabile,
} from '../utils/gestionaleUtils';

interface RecordTestoDb {
  id: string;
  valore: string;
}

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
  onPartiteCaricate?: (partiteCaricate: PartitaRecord[]) => void;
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
  onPartiteCaricate,
}: CalendarioSectionProps) {
  const [colonnaEventoDb, setColonnaEventoDb] = useState<string>('evento');
  const [colonnaAvversarioDb, setColonnaAvversarioDb] = useState<string>('avversario');
  const [colonnaStaffDb, setColonnaStaffDb] = useState<string>('nome');
  const [partite, setPartite] = useState<PartitaRecord[]>([]);
  const [caricamento, setCaricamento] = useState<boolean>(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState<boolean>(false);
  const [recordStaffDb, setRecordStaffDb] = useState<RecordTestoDb[]>([]);
  const [recordAvversariDb, setRecordAvversariDb] = useState<RecordTestoDb[]>([]);
  const [recordEventiDb, setRecordEventiDb] = useState<RecordTestoDb[]>([]);
  const [erroreModaleAggiunta, setErroreModaleAggiunta] = useState<string>('');
  const [popupPalestra, setPopupPalestra] = useState<InfoPopupPalestra | null>(null);
  const [popupStaff, setPopupStaff] = useState<InfoPopupStaff | null>(null);
  const [popupNote, setPopupNote] = useState<InfoPopupNote | null>(null);
  const [esitoControllo, setEsitoControllo] = useState<EsitoControlloCalendario | null>(
    null
  );
  const [mostraSoloConflitti, setMostraSoloConflitti] = useState<boolean>(false);
  const [bozzaValidazione, setBozzaValidazione] = useState<BozzaValidazione | null>(null);

  const [modalitaSquadra, setModalitaSquadra] = useState<'nuovo' | 'modifica'>('nuovo');
  const [idSquadraModifica, setIdSquadraModifica] = useState<string>('');
  const [nomeSquadraForm, setNomeSquadraForm] = useState<string>('');
  const [allenatoreSquadraForm, setAllenatoreSquadraForm] = useState<string>('');
  const [secondoAllenatoreSquadraForm, setSecondoAllenatoreSquadraForm] =
    useState<string>('');
  const [dirigenteSquadraForm, setDirigenteSquadraForm] = useState<string>('');
  const [refertistaSquadraForm, setRefertistaSquadraForm] = useState<string>('');
  const [daeSquadraForm, setDaeSquadraForm] = useState<string>('');
  const [addettoArbitroSquadraForm, setAddettoArbitroSquadraForm] =
    useState<string>('');
  const [salvataggioSquadraModale, setSalvataggioSquadraModale] =
    useState<boolean>(false);

  const [modalitaEvento, setModalitaEvento] = useState<'nuovo' | 'modifica'>('nuovo');
  const [idEventoModifica, setIdEventoModifica] = useState<string>('');
  const [valoreEventoForm, setValoreEventoForm] = useState<string>('');
  const [salvataggioEventoModale, setSalvataggioEventoModale] =
    useState<boolean>(false);

  const [modalitaAvversario, setModalitaAvversario] = useState<'nuovo' | 'modifica'>(
    'nuovo'
  );
  const [idAvversarioModifica, setIdAvversarioModifica] = useState<string>('');
  const [valoreAvversarioForm, setValoreAvversarioForm] = useState<string>('');
  const [salvataggioAvversarioModale, setSalvataggioAvversarioModale] =
    useState<boolean>(false);

  const [modalitaStaff, setModalitaStaff] = useState<'nuovo' | 'modifica'>('nuovo');
  const [idStaffModifica, setIdStaffModifica] = useState<string>('');
  const [valoreStaffForm, setValoreStaffForm] = useState<string>('');
  const [salvataggioStaffModale, setSalvataggioStaffModale] = useState<boolean>(false);

  const [modalitaPalestra, setModalitaPalestra] = useState<'nuovo' | 'modifica'>(
    'nuovo'
  );
  const [idPalestraModifica, setIdPalestraModifica] = useState<string>('');
  const [nomePalestraForm, setNomePalestraForm] = useState<string>('');
  const [indirizzoPalestraForm, setIndirizzoPalestraForm] = useState<string>('');
  const [comunePalestraForm, setComunePalestraForm] = useState<string>('');
  const [provinciaPalestraForm, setProvinciaPalestraForm] = useState<string>('');
  const [salvataggioPalestraModale, setSalvataggioPalestraModale] =
    useState<boolean>(false);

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
  const [secondoAllenatoreValore, setSecondoAllenatoreValore] = useState<string>('');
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

  function mappaRecordTesto(
    righe: Record<string, unknown>[],
    colonnaRilevata: string,
    prefisso: string
  ): RecordTestoDb[] {
    return righe
      .map((riga, idx) => {
        const valore =
          (colonnaRilevata &&
          riga[colonnaRilevata] !== undefined &&
          riga[colonnaRilevata] !== null
            ? String(riga[colonnaRilevata]).trim()
            : '') || estraiValoreSingoloCampo(riga);
        return {
          id:
            riga.id !== undefined && riga.id !== null
              ? String(riga.id)
              : `${prefisso}-${idx}`,
          valore,
        };
      })
      .filter((item) => item.valore !== '')
      .sort((a, b) => a.valore.localeCompare(b.valore, 'it'));
  }

  async function caricaEventi() {
    const { data, error } = await supabase.from('evento').select('*');
    if (error) {
      onErrore(`Errore caricamento eventi: ${error.message}`);
      return;
    }
    const righe = (data ?? []) as Record<string, unknown>[];
    const col = rilevaColonnaSingola(righe, ['nome', 'name', 'evento', 'codice', 'id']);
    setColonnaEventoDb(col);
    setRecordEventiDb(mappaRecordTesto(righe, col, 'evento'));
  }

  async function caricaAvversari() {
    const { data, error } = await supabase.from('avversari').select('*');
    if (error) {
      onErrore(`Errore caricamento avversari: ${error.message}`);
      return;
    }
    const righe = (data ?? []) as Record<string, unknown>[];
    const col = rilevaColonnaSingola(righe, [
      'nome',
      'name',
      'avversario',
      'codice',
      'id',
    ]);
    setColonnaAvversarioDb(col);
    setRecordAvversariDb(mappaRecordTesto(righe, col, 'avversario'));
  }

  async function caricaStaff() {
    const { data, error } = await supabase.from('staff').select('*');
    if (error) {
      onErrore(`Errore caricamento staff: ${error.message}`);
      return;
    }
    const righe = (data ?? []) as Record<string, unknown>[];
    const col = rilevaColonnaSingola(righe, [
      'nome',
      'name',
      'nominativo',
      'staff',
      'id',
    ]);
    setColonnaStaffDb(col);
    setRecordStaffDb(mappaRecordTesto(righe, col, 'staff'));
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
        secondoAllenatore: estraiCampoTesto(riga, [
          'secondo_allenatore',
          'secondoAllenatore',
        ]),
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
    onPartiteCaricate?.(righeMappate);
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

      setModalitaSquadra('nuovo');
      setIdSquadraModifica('');
      setNomeSquadraForm('');
      setAllenatoreSquadraForm('');
      setSecondoAllenatoreSquadraForm('');
      setDirigenteSquadraForm('');
      setRefertistaSquadraForm('');
      setDaeSquadraForm('');
      setAddettoArbitroSquadraForm('');

      setModalitaEvento('nuovo');
      setIdEventoModifica('');
      setValoreEventoForm('');

      setModalitaAvversario('nuovo');
      setIdAvversarioModifica('');
      setValoreAvversarioForm('');

      setModalitaStaff('nuovo');
      setIdStaffModifica('');
      setValoreStaffForm('');

      setModalitaPalestra('nuovo');
      setIdPalestraModifica('');
      setNomePalestraForm('');
      setIndirizzoPalestraForm('');
      setComunePalestraForm('');
      setProvinciaPalestraForm('');
    }
  }, [modaleAggiuntaAperta]);

  function chiudiModaleAggiunta() {
    setErroreModaleAggiunta('');
    onChiudiModaleAggiunta();
  }

  function selezionaSquadraPerModificaModale(idSq: string) {
    setIdSquadraModifica(idSq);
    const sq = listaSquadre.find((item) => item.id === idSq);
    if (sq) {
      setNomeSquadraForm(sq.name);
      setAllenatoreSquadraForm(sq.allenatore ?? '');
      setSecondoAllenatoreSquadraForm(sq.secondoAllenatore ?? '');
      setDirigenteSquadraForm(sq.dirigente ?? '');
      setRefertistaSquadraForm(sq.refertista ?? '');
      setDaeSquadraForm(sq.dae ?? '');
      setAddettoArbitroSquadraForm(sq.addettoArbitro ?? '');
    } else {
      setNomeSquadraForm('');
      setAllenatoreSquadraForm('');
      setSecondoAllenatoreSquadraForm('');
      setDirigenteSquadraForm('');
      setRefertistaSquadraForm('');
      setDaeSquadraForm('');
      setAddettoArbitroSquadraForm('');
    }
  }

  function selezionaEventoPerModificaModale(idEv: string) {
    setIdEventoModifica(idEv);
    const item = recordEventiDb.find((rec) => rec.id === idEv);
    setValoreEventoForm(item?.valore ?? '');
  }

  function selezionaAvversarioPerModificaModale(idAv: string) {
    setIdAvversarioModifica(idAv);
    const item = recordAvversariDb.find((rec) => rec.id === idAv);
    setValoreAvversarioForm(item?.valore ?? '');
  }

  function selezionaStaffPerModificaModale(idSt: string) {
    setIdStaffModifica(idSt);
    const item = recordStaffDb.find((rec) => rec.id === idSt);
    setValoreStaffForm(item?.valore ?? '');
  }

  function selezionaPalestraPerModificaModale(idPal: string) {
    setIdPalestraModifica(idPal);
    const pal = listaPalestre.find((item) => item.id === idPal);
    if (pal) {
      setNomePalestraForm(pal.name);
      setIndirizzoPalestraForm(pal.indirizzo ?? '');
      setComunePalestraForm(pal.comune ?? '');
      setProvinciaPalestraForm(pal.provincia ?? '');
    } else {
      setNomePalestraForm('');
      setIndirizzoPalestraForm('');
      setComunePalestraForm('');
      setProvinciaPalestraForm('');
    }
  }

  const opzioniEventiRicerca = useMemo<OpzioneEntita[]>(
    () =>
      recordEventiDb.map((item) => ({
        id: item.id,
        name: item.valore,
      })),
    [recordEventiDb]
  );

  const opzioniAvversariRicerca = useMemo<OpzioneEntita[]>(
    () =>
      recordAvversariDb.map((item) => ({
        id: item.id,
        name: item.valore,
      })),
    [recordAvversariDb]
  );

  const opzioniStaffRicerca = useMemo<OpzioneEntita[]>(() => {
    const mappa = new Map<string, string>();
    recordStaffDb.forEach((rec) => {
      if (rec.valore.trim() !== '') {
        mappa.set(normalizzaTesto(rec.valore), rec.valore.trim());
      }
    });
    listaSquadre.forEach((sq) => {
      [
        sq.allenatore,
        sq.secondoAllenatore,
        sq.dirigente,
        sq.refertista,
        sq.dae,
        sq.addettoArbitro,
      ].forEach((campoSq) => {
        if (campoSq && campoSq.trim() !== '') {
          const chiave = normalizzaTesto(campoSq);
          if (!mappa.has(chiave)) {
            mappa.set(chiave, campoSq.trim());
          }
        }
      });
    });
    partite.forEach((p) => {
      [
        p.allenatore,
        p.secondoAllenatore,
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
        id: persona,
        name: persona,
      }));
  }, [recordStaffDb, listaSquadre, partite]);

  const opzioniPalestreRicerca = useMemo<OpzioneEntita[]>(
    () =>
      listaPalestre.map((palestraItem) => ({
        id: palestraItem.id,
        name: palestraItem.name,
      })),
    [listaPalestre]
  );

  function applicaCampiStaffDaSquadra(squadraItem: OpzioneEntita) {
    if (squadraItem.allenatore && squadraItem.allenatore.trim() !== '') {
      setAllenatoreValore(squadraItem.allenatore.trim());
    }
    if (
      squadraItem.secondoAllenatore &&
      squadraItem.secondoAllenatore.trim() !== ''
    ) {
      setSecondoAllenatoreValore(squadraItem.secondoAllenatore.trim());
    }
    if (squadraItem.dirigente && squadraItem.dirigente.trim() !== '') {
      setDirigenteValore(squadraItem.dirigente.trim());
    }
    if (squadraItem.refertista && squadraItem.refertista.trim() !== '') {
      setRefertistaValore(squadraItem.refertista.trim());
    }
    if (squadraItem.dae && squadraItem.dae.trim() !== '') {
      setDaeValore(squadraItem.dae.trim());
    }
    if (squadraItem.addettoArbitro && squadraItem.addettoArbitro.trim() !== '') {
      setAddettoArbitroValore(squadraItem.addettoArbitro.trim());
    }
  }

  function applicaSquadraSelezionata(squadraItem: OpzioneEntita) {
    setTeamIdSelezionato(squadraItem.id);
    setTestoRicercaSquadra(squadraItem.name);
    applicaCampiStaffDaSquadra(squadraItem);
  }

  const palestraCorrente = useMemo(() => {
    if (palestraIdSelezionata) {
      const trovataPerId = listaPalestre.find(
        (item) => item.id === palestraIdSelezionata
      );
      if (trovataPerId) return trovataPerId;
    }
    const nomePulito = normalizzaTesto(testoRicercaPalestra);
    if (nomePulito !== '') {
      return (
        listaPalestre.find((item) => normalizzaTesto(item.name) === nomePulito) ?? null
      );
    }
    return null;
  }, [listaPalestre, palestraIdSelezionata, testoRicercaPalestra]);

  const mappaPalestrePerId = useMemo(() => {
    const mappa = new Map<string, PalestraDettaglio>();
    listaPalestre.forEach((item) => {
      mappa.set(item.id, item);
    });
    return mappa;
  }, [listaPalestre]);

  const mappaPalestrePerNome = useMemo(() => {
    const mappa = new Map<string, PalestraDettaglio>();
    listaPalestre.forEach((item) => {
      if (item.name.trim() !== '') {
        mappa.set(normalizzaTesto(item.name), item);
      }
    });
    return mappa;
  }, [listaPalestre]);

  function trovaDettaglioPalestra(
    palestraId?: string | null,
    nomePalestra?: string
  ): PalestraDettaglio | null {
    if (palestraId && mappaPalestrePerId.has(palestraId)) {
      return mappaPalestrePerId.get(palestraId) ?? null;
    }
    if (nomePalestra && nomePalestra.trim() !== '') {
      return mappaPalestrePerNome.get(normalizzaTesto(nomePalestra)) ?? null;
    }
    return null;
  }

  function apriPopupIndirizzoPalestra(partita: PartitaRecord) {
    const dettaglio = trovaDettaglioPalestra(partita.palestraId, partita.palestra);
    setPopupPalestra({
      nomePalestra: dettaglio?.name || partita.palestra || 'Palestra',
      dettaglio,
    });
  }

  function apriPopupStaff(partita: PartitaRecord) {
    setPopupStaff({
      intestazioneGara: descriviGaraBreve(partita),
      allenatore: partita.allenatore,
      secondoAllenatore: partita.secondoAllenatore,
      dirigente: partita.dirigente,
      refertista: partita.refertista,
      dae: partita.dae,
      addettoArbitro: partita.addettoArbitro,
      arbitro: partita.arbitro,
    });
  }

  function apriPopupNote(partita: PartitaRecord) {
    setPopupNote({
      intestazioneGara: descriviGaraBreve(partita),
      note: partita.note,
    });
  }

  function gestisciCambioDataPartita(valoreInput: string) {
    const maschera = formattaMascheraData(valoreInput);
    setDataPartita(maschera);
    setGiornoPartita(calcolaGiornoSettimana(maschera));
  }

  function gestisciSelezioneDaCalendario(valoreIso: string) {
    if (!valoreIso) return;
    const dataGgMmAaaa = normalizzaDataGgMmAaaa(valoreIso);
    setDataPartita(dataGgMmAaaa);
    setGiornoPartita(calcolaGiornoSettimana(dataGgMmAaaa));
  }

  function apriSelettoreCalendario() {
    const elementoInput = inputCalendarioNascostoRef.current;
    if (!elementoInput) return;
    const inputConPicker = elementoInput as HTMLInputElement & {
      showPicker?: () => void;
    };
    if (typeof inputConPicker.showPicker === 'function') {
      inputConPicker.showPicker();
    } else {
      elementoInput.focus();
      elementoInput.click();
    }
  }

  function gestisciCambioOrarioPartita(valoreInput: string) {
    setOrarioPartita(formattaMascheraOrario(valoreInput));
  }

  const intervalloSettimanaCorrente = useMemo(() => {
    if (!filtroSettimana) return null;
    return calcolaIntervalloSettimanaIso(filtroSettimana);
  }, [filtroSettimana]);

  const opzioniEventiFiltro = useMemo(() => {
    const mappa = new Map<string, string>();
    recordEventiDb.forEach((ev) => {
      if (ev.valore.trim() !== '')
        mappa.set(normalizzaTesto(ev.valore), ev.valore.trim());
    });
    partite.forEach((p) => {
      if (p.evento.trim() !== '') {
        const chiave = normalizzaTesto(p.evento);
        if (!mappa.has(chiave)) mappa.set(chiave, p.evento.trim());
      }
    });
    return Array.from(mappa.values()).sort((a, b) => a.localeCompare(b, 'it'));
  }, [recordEventiDb, partite]);

  const opzioniAvversariFiltro = useMemo(() => {
    const mappa = new Map<string, string>();
    recordAvversariDb.forEach((av) => {
      if (av.valore.trim() !== '')
        mappa.set(normalizzaTesto(av.valore), av.valore.trim());
    });
    partite.forEach((p) => {
      if (p.avversario.trim() !== '') {
        const chiave = normalizzaTesto(p.avversario);
        if (!mappa.has(chiave)) mappa.set(chiave, p.avversario.trim());
      }
    });
    return Array.from(mappa.values()).sort((a, b) => a.localeCompare(b, 'it'));
  }, [recordAvversariDb, partite]);

  const opzioniPalestreFiltro = useMemo(() => {
    const mappaNomi = new Map<string, string>();

    listaPalestre.forEach((item) => {
      if (item.name.trim() !== '') {
        mappaNomi.set(normalizzaTesto(item.name), item.name.trim());
      }
    });

    partite.forEach((item) => {
      if (item.palestra.trim() !== '') {
        const chiave = normalizzaTesto(item.palestra);
        if (!mappaNomi.has(chiave)) {
          mappaNomi.set(chiave, item.palestra.trim());
        }
      }
    });

    return Array.from(mappaNomi.values()).sort((a, b) => a.localeCompare(b, 'it'));
  }, [listaPalestre, partite]);

  const partiteFiltrate = useMemo(() => {
    const dataOggiIso = ottieniDataOggiIso();

    return partite.filter((item) => {
      const dataPartitaIsoItem = dataGgMmAaaaInIso(item.data);

      if (!mostraPartiteDisputate) {
        if (!dataPartitaIsoItem || dataPartitaIsoItem < dataOggiIso) {
          return false;
        }
      }

      if (mostraSoloConflitti && esitoControllo) {
        if (!esitoControllo.partiteCoinvolteIds.has(item.id)) {
          return false;
        }
      }

      if (filtroNumero.trim() !== '') {
        const numeroCercato = normalizzaTesto(filtroNumero);
        if (!normalizzaTesto(item.numero).includes(numeroCercato)) {
          return false;
        }
      }

      if (modalitaPeriodo === 'mese' && filtroMese) {
        if (!dataPartitaIsoItem.startsWith(filtroMese)) {
          return false;
        }
      }

      if (modalitaPeriodo === 'settimana' && intervalloSettimanaCorrente) {
        if (
          !dataPartitaIsoItem ||
          dataPartitaIsoItem < intervalloSettimanaCorrente.lunediIso ||
          dataPartitaIsoItem > intervalloSettimanaCorrente.domenicaIso
        ) {
          return false;
        }
      }

      if (modalitaPeriodo === 'giorno' && filtroDataGiorno) {
        if (dataPartitaIsoItem !== filtroDataGiorno) {
          return false;
        }
      }

      if (
        filtroGiorno !== 'tutti' &&
        normalizzaTesto(item.giorno) !== normalizzaTesto(filtroGiorno)
      ) {
        return false;
      }
      if (
        filtroEvento !== 'tutti' &&
        normalizzaTesto(item.evento) !== normalizzaTesto(filtroEvento)
      ) {
        return false;
      }
      if (
        filtroAvversario !== 'tutti' &&
        normalizzaTesto(item.avversario) !== normalizzaTesto(filtroAvversario)
      ) {
        return false;
      }
      if (
        filtroPalestra !== 'tutte' &&
        normalizzaTesto(item.palestra) !== normalizzaTesto(filtroPalestra)
      ) {
        return false;
      }
      if (filtroSquadra !== 'tutte') {
        const corrispondeId = item.teamId === filtroSquadra;
        const squadraFiltroObj = listaSquadre.find((sq) => sq.id === filtroSquadra);
        const corrispondeNome =
          squadraFiltroObj &&
          normalizzaTesto(item.squadra) === normalizzaTesto(squadraFiltroObj.name);
        if (!corrispondeId && !corrispondeNome) {
          return false;
        }
      }
      if (filtroCampo !== 'tutti' && item.casa !== filtroCampo) {
        return false;
      }
      return true;
    });
  }, [
    partite,
    mostraPartiteDisputate,
    mostraSoloConflitti,
    esitoControllo,
    filtroNumero,
    modalitaPeriodo,
    filtroMese,
    intervalloSettimanaCorrente,
    filtroDataGiorno,
    filtroGiorno,
    filtroEvento,
    filtroAvversario,
    filtroPalestra,
    filtroSquadra,
    filtroCampo,
    listaSquadre,
  ]);

  const rifPartiteFiltrate = useRef<PartitaRecord[]>(partiteFiltrate);
  rifPartiteFiltrate.current = partiteFiltrate;

  function eseguiControlloCalendario() {
    const dataOggiIso = ottieniDataOggiIso();
    const partiteFiltrateDaDisputare = rifPartiteFiltrate.current.filter((gara) => {
      const dataIsoGara = dataGgMmAaaaInIso(gara.data);
      return Boolean(dataIsoGara && dataIsoGara >= dataOggiIso);
    });

    const analisi = analizzaConflittiElenco(
      partiteFiltrateDaDisputare,
      assegnazioniPalestre,
      associazioniAllenamenti,
      listaSquadre
    );
    const oraAttuale = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setEsitoControllo({
      eseguitoIl: oraAttuale,
      totalePartiteAnalizzate: partiteFiltrateDaDisputare.length,
      partiteCoinvolteIds: analisi.partiteCoinvolteIds,
      dettaglioPerPartita: analisi.dettaglioPerPartita,
    });

    if (analisi.partiteCoinvolteIds.size === 0) {
      setMostraSoloConflitti(false);
    }
  }

  async function gestisciSalvaSquadraModale(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    onSuccesso('');

    const nomePulito = nomeSquadraForm.trim();
    if (!nomePulito) {
      setErroreModaleAggiunta('Inserisci il nome della squadra.');
      return;
    }

    const payloadSquadra = {
      name: nomePulito,
      allenatore: allenatoreSquadraForm.trim() || null,
      secondo_allenatore: secondoAllenatoreSquadraForm.trim() || null,
      dirigente: dirigenteSquadraForm.trim() || null,
      refertista: refertistaSquadraForm.trim() || null,
      dae: daeSquadraForm.trim() || null,
      addetto_arbitro: addettoArbitroSquadraForm.trim() || null,
    };

    if (modalitaSquadra === 'modifica') {
      if (!idSquadraModifica) {
        setErroreModaleAggiunta('Seleziona una squadra da modificare.');
        return;
      }
      const duplicatoAltro = listaSquadre.some(
        (item) =>
          item.id !== idSquadraModifica &&
          normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
      );
      if (duplicatoAltro) {
        setErroreModaleAggiunta('Esiste già un’altra squadra con questo nome.');
        return;
      }

      setSalvataggioSquadraModale(true);
      const { error } = await supabase
        .from('teams')
        .update(payloadSquadra)
        .eq('id', idSquadraModifica);
      setSalvataggioSquadraModale(false);

      if (error) {
        setErroreModaleAggiunta(`Errore modifica squadra: ${error.message}`);
        return;
      }

      onChiudiModaleAggiunta();
      onSuccesso('Squadra aggiornata correttamente.');
      await onRicaricaSquadre();
      if (teamIdSelezionato === idSquadraModifica) {
        setTestoRicercaSquadra(nomePulito);
        if (allenatoreSquadraForm.trim())
          setAllenatoreValore(allenatoreSquadraForm.trim());
        if (secondoAllenatoreSquadraForm.trim())
          setSecondoAllenatoreValore(secondoAllenatoreSquadraForm.trim());
        if (dirigenteSquadraForm.trim())
          setDirigenteValore(dirigenteSquadraForm.trim());
        if (refertistaSquadraForm.trim())
          setRefertistaValore(refertistaSquadraForm.trim());
        if (daeSquadraForm.trim()) setDaeValore(daeSquadraForm.trim());
        if (addettoArbitroSquadraForm.trim())
          setAddettoArbitroValore(addettoArbitroSquadraForm.trim());
      }
      return;
    }

    const duplicato = listaSquadre.some(
      (item) => normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questa squadra è già presente nell’elenco.');
      return;
    }

    setSalvataggioSquadraModale(true);
    const { data, error } = await supabase
      .from('teams')
      .insert([payloadSquadra])
      .select('id, name')
      .single();
    setSalvataggioSquadraModale(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta squadra: ${error.message}`);
      return;
    }

    onChiudiModaleAggiunta();
    onSuccesso('Squadra aggiunta correttamente.');
    await onRicaricaSquadre();
    if (data?.id) {
      setTeamIdSelezionato(String(data.id));
      setTestoRicercaSquadra(String(data.name ?? nomePulito));
      if (allenatoreSquadraForm.trim())
        setAllenatoreValore(allenatoreSquadraForm.trim());
      if (secondoAllenatoreSquadraForm.trim())
        setSecondoAllenatoreValore(secondoAllenatoreSquadraForm.trim());
      if (dirigenteSquadraForm.trim()) setDirigenteValore(dirigenteSquadraForm.trim());
      if (refertistaSquadraForm.trim())
        setRefertistaValore(refertistaSquadraForm.trim());
      if (daeSquadraForm.trim()) setDaeValore(daeSquadraForm.trim());
      if (addettoArbitroSquadraForm.trim())
        setAddettoArbitroValore(addettoArbitroSquadraForm.trim());
    }
  }

  async function gestisciSalvaEventoModale(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    onSuccesso('');

    const valorePulito = valoreEventoForm.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il valore dell’evento.');
      return;
    }

    if (modalitaEvento === 'modifica') {
      if (!idEventoModifica) {
        setErroreModaleAggiunta('Seleziona un evento da modificare.');
        return;
      }
      const duplicatoAltro = recordEventiDb.some(
        (item) =>
          item.id !== idEventoModifica &&
          normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
      );
      if (duplicatoAltro) {
        setErroreModaleAggiunta('Esiste già un altro evento con questo nome.');
        return;
      }

      setSalvataggioEventoModale(true);
      const { error } = await supabase
        .from('evento')
        .update({ [colonnaEventoDb]: valorePulito })
        .eq('id', idEventoModifica);
      setSalvataggioEventoModale(false);

      if (error) {
        setErroreModaleAggiunta(`Errore modifica evento: ${error.message}`);
        return;
      }

      onChiudiModaleAggiunta();
      onSuccesso('Evento aggiornato correttamente.');
      await caricaEventi();
      setEventoSelezionato(valorePulito);
      return;
    }

    const duplicato = recordEventiDb.some(
      (item) => normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo evento è già presente nell’elenco.');
      return;
    }

    setSalvataggioEventoModale(true);
    const { error } = await supabase
      .from('evento')
      .insert([{ [colonnaEventoDb]: valorePulito }]);
    setSalvataggioEventoModale(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta evento: ${error.message}`);
      return;
    }

    onChiudiModaleAggiunta();
    onSuccesso('Evento aggiunto correttamente.');
    await caricaEventi();
    setEventoSelezionato(valorePulito);
  }

  async function gestisciSalvaAvversarioModale(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    onSuccesso('');

    const valorePulito = valoreAvversarioForm.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il nome o codice dell’avversario.');
      return;
    }

    if (modalitaAvversario === 'modifica') {
      if (!idAvversarioModifica) {
        setErroreModaleAggiunta('Seleziona un avversario da modificare.');
        return;
      }
      const duplicatoAltro = recordAvversariDb.some(
        (item) =>
          item.id !== idAvversarioModifica &&
          normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
      );
      if (duplicatoAltro) {
        setErroreModaleAggiunta('Esiste già un altro avversario con questo nome.');
        return;
      }

      setSalvataggioAvversarioModale(true);
      const { error } = await supabase
        .from('avversari')
        .update({ [colonnaAvversarioDb]: valorePulito })
        .eq('id', idAvversarioModifica);
      setSalvataggioAvversarioModale(false);

      if (error) {
        setErroreModaleAggiunta(`Errore modifica avversario: ${error.message}`);
        return;
      }

      onChiudiModaleAggiunta();
      onSuccesso('Avversario aggiornato correttamente.');
      await caricaAvversari();
      setAvversarioSelezionato(valorePulito);
      return;
    }

    const duplicato = recordAvversariDb.some(
      (item) => normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo avversario è già presente nell’elenco.');
      return;
    }

    setSalvataggioAvversarioModale(true);
    const { error } = await supabase
      .from('avversari')
      .insert([{ [colonnaAvversarioDb]: valorePulito }]);
    setSalvataggioAvversarioModale(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta avversario: ${error.message}`);
      return;
    }

    onChiudiModaleAggiunta();
    onSuccesso('Avversario aggiunto correttamente.');
    await caricaAvversari();
    setAvversarioSelezionato(valorePulito);
  }

  async function gestisciSalvaStaffModale(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    onSuccesso('');

    const valorePulito = valoreStaffForm.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il nominativo dello staff.');
      return;
    }

    if (modalitaStaff === 'modifica') {
      if (!idStaffModifica) {
        setErroreModaleAggiunta('Seleziona un nominativo da modificare.');
        return;
      }
      const duplicatoAltro = recordStaffDb.some(
        (item) =>
          item.id !== idStaffModifica &&
          normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
      );
      if (duplicatoAltro) {
        setErroreModaleAggiunta('Esiste già un altro nominativo con questo nome.');
        return;
      }

      setSalvataggioStaffModale(true);
      const { error } = await supabase
        .from('staff')
        .update({ [colonnaStaffDb]: valorePulito })
        .eq('id', idStaffModifica);
      setSalvataggioStaffModale(false);

      if (error) {
        setErroreModaleAggiunta(`Errore modifica staff: ${error.message}`);
        return;
      }

      onChiudiModaleAggiunta();
      onSuccesso('Nominativo staff aggiornato correttamente.');
      await caricaStaff();
      return;
    }

    const duplicato = recordStaffDb.some(
      (item) => normalizzaTesto(item.valore) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo nominativo è già presente in staff.');
      return;
    }

    setSalvataggioStaffModale(true);
    const { error } = await supabase
      .from('staff')
      .insert([{ [colonnaStaffDb]: valorePulito }]);
    setSalvataggioStaffModale(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta staff: ${error.message}`);
      return;
    }

    onChiudiModaleAggiunta();
    onSuccesso('Nominativo aggiunto alla tabella staff.');
    await caricaStaff();
  }

  async function gestisciSalvaPalestraModale(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    onSuccesso('');

    const nomePulito = nomePalestraForm.trim();
    const indirizzoPulito = indirizzoPalestraForm.trim();
    const comunePulito = comunePalestraForm.trim();
    const provinciaPulita = provinciaPalestraForm.trim().toUpperCase();

    if (!nomePulito) {
      setErroreModaleAggiunta('Inserisci il nome della palestra.');
      return;
    }

    const payloadPalestra = {
      name: nomePulito,
      indirizzo: indirizzoPulito !== '' ? indirizzoPulito : null,
      comune: comunePulito !== '' ? comunePulito : null,
      provincia: provinciaPulita !== '' ? provinciaPulita : null,
    };

    if (modalitaPalestra === 'modifica') {
      if (!idPalestraModifica) {
        setErroreModaleAggiunta('Seleziona una palestra da modificare.');
        return;
      }
      const duplicatoAltro = listaPalestre.some(
        (item) =>
          item.id !== idPalestraModifica &&
          normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
      );
      if (duplicatoAltro) {
        setErroreModaleAggiunta('Esiste già un’altra palestra con questo nome.');
        return;
      }

      setSalvataggioPalestraModale(true);
      const { error } = await supabase
        .from('palestre')
        .update(payloadPalestra)
        .eq('id', idPalestraModifica);
      setSalvataggioPalestraModale(false);

      if (error) {
        setErroreModaleAggiunta(`Errore modifica palestra: ${error.message}`);
        return;
      }

      onChiudiModaleAggiunta();
      onSuccesso('Palestra aggiornata correttamente.');
      await onRicaricaPalestre();
      if (palestraIdSelezionata === idPalestraModifica) {
        setTestoRicercaPalestra(nomePulito);
      }
      return;
    }

    const duplicato = listaPalestre.some(
      (item) => normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questa palestra è già presente nell’elenco.');
      return;
    }

    setSalvataggioPalestraModale(true);
    const { data, error } = await supabase
      .from('palestre')
      .insert([payloadPalestra])
      .select('id, name')
      .single();
    setSalvataggioPalestraModale(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta palestra: ${error.message}`);
      return;
    }

    onChiudiModaleAggiunta();
    onSuccesso('Palestra aggiunta correttamente.');
    await onRicaricaPalestre();
    if (data?.id) {
      setPalestraIdSelezionata(String(data.id));
      setTestoRicercaPalestra(String(data.name ?? nomePulito));
    }
  }

  function reimpostaForm() {
    setIdInModifica(null);
    setNumeroPartita('');
    setEventoSelezionato('');
    setTeamIdSelezionato('');
    setTestoRicercaSquadra('');
    setAvversarioSelezionato('');
    setDataPartita('');
    setGiornoPartita('');
    setOrarioPartita('');
    setCasaTrasferta('N/A');
    setPalestraIdSelezionata('');
    setTestoRicercaPalestra('');
    setAllenatoreValore('');
    setSecondoAllenatoreValore('');
    setDirigenteValore('');
    setRefertistaValore('');
    setDaeValore('');
    setAddettoArbitroValore('');
    setArbitroValore('');
    setNoteValore('');
    setBozzaValidazione(null);
  }

  function avviaModificaPartita(partita: PartitaRecord) {
    onCambiaSezione?.('calendario');
    onErrore('');
    onSuccesso('');
    setBozzaValidazione(null);
    setIdInModifica(partita.id);

    const matchSquadraPerId = partita.teamId
      ? listaSquadre.find((item) => item.id === partita.teamId)
      : undefined;
    const matchSquadraPerNome = listaSquadre.find(
      (item) => normalizzaTesto(item.name) === normalizzaTesto(partita.squadra)
    );
    const squadraRisolta = matchSquadraPerId ?? matchSquadraPerNome;

    const matchPalestra = trovaDettaglioPalestra(partita.palestraId, partita.palestra);
    const dataFormattata = normalizzaDataGgMmAaaa(partita.data);
    const orarioFormattato = formattaOrario(partita.orario);

    setNumeroPartita(partita.numero);
    setEventoSelezionato(partita.evento);
    setTeamIdSelezionato(squadraRisolta?.id ?? '');
    setTestoRicercaSquadra(squadraRisolta?.name ?? partita.squadra);
    setAvversarioSelezionato(partita.avversario);
    setDataPartita(dataFormattata);
    setGiornoPartita(partita.giorno || calcolaGiornoSettimana(dataFormattata));
    setOrarioPartita(orarioFormattato);
    setCasaTrasferta(partita.casa);
    setPalestraIdSelezionata(matchPalestra?.id ?? '');
    setTestoRicercaPalestra(matchPalestra?.name ?? partita.palestra);
    setAllenatoreValore(partita.allenatore || squadraRisolta?.allenatore || '');
    setSecondoAllenatoreValore(
      partita.secondoAllenatore || squadraRisolta?.secondoAllenatore || ''
    );
    setDirigenteValore(partita.dirigente || squadraRisolta?.dirigente || '');
    setRefertistaValore(partita.refertista || squadraRisolta?.refertista || '');
    setDaeValore(partita.dae || squadraRisolta?.dae || '');
    setAddettoArbitroValore(
      partita.addettoArbitro || squadraRisolta?.addettoArbitro || ''
    );
    setArbitroValore(partita.arbitro);
    setNoteValore(partita.note);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function preparaPopupValidazione(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    onErrore('');
    onSuccesso('');

    const squadraScelta =
      listaSquadre.find((item) => item.id === teamIdSelezionato) ??
      listaSquadre.find(
        (item) => normalizzaTesto(item.name) === normalizzaTesto(testoRicercaSquadra)
      );

    const palestraScelta =
      listaPalestre.find((item) => item.id === palestraIdSelezionata) ??
      listaPalestre.find(
        (item) => normalizzaTesto(item.name) === normalizzaTesto(testoRicercaPalestra)
      );

    const dataPulita = normalizzaDataGgMmAaaa(dataPartita);
    const orarioNuovoPulito = formattaOrario(orarioPartita);

    if (!squadraScelta) {
      onErrore('Seleziona una squadra valida dall’elenco.');
      return;
    }

    if (!palestraScelta) {
      onErrore('Seleziona una palestra valida dall’elenco.');
      return;
    }

    if (!dataGgMmAaaaValida(dataPulita)) {
      onErrore('Inserisci una data valida nel formato gg/mm/aaaa.');
      return;
    }

    if (!orarioHhMmValido(orarioNuovoPulito)) {
      onErrore('Inserisci un orario valido nel formato hh:mm.');
      return;
    }

    const numeroPulito = numeroPartita.trim();
    const eventoPulito = eventoSelezionato.trim();
    const avversarioPulito = avversarioSelezionato.trim();
    const giornoCalcolato = calcolaGiornoSettimana(dataPulita) || giornoPartita.trim();
    const allenatoreEffettivo = (
      allenatoreValore.trim() ||
      squadraScelta.allenatore?.trim() ||
      ''
    ).trim();
    const secondoAllenatoreEffettivo = (
      secondoAllenatoreValore.trim() ||
      squadraScelta.secondoAllenatore?.trim() ||
      ''
    ).trim();
    const dirigenteEffettivo = (
      dirigenteValore.trim() ||
      squadraScelta.dirigente?.trim() ||
      ''
    ).trim();
    const refertistaEffettivo = (
      refertistaValore.trim() ||
      squadraScelta.refertista?.trim() ||
      ''
    ).trim();
    const daeEffettivo = (daeValore.trim() || squadraScelta.dae?.trim() || '').trim();
    const addettoArbitroEffettivo = (
      addettoArbitroValore.trim() ||
      squadraScelta.addettoArbitro?.trim() ||
      ''
    ).trim();
    const arbitroPulito = arbitroValore.trim();
    const notePulito = noteValore.trim();

    const altrePartite = partite.filter((item) => item.id !== idInModifica);
    const partiteDelGiorno = altrePartite
      .filter((item) => normalizzaDataGgMmAaaa(item.data) === dataPulita)
      .sort((a, b) => formattaOrario(a.orario).localeCompare(formattaOrario(b.orario)));

    const segnalazioni: SegnalazioneGara[] = [];

    partiteDelGiorno.forEach((garaEsistente) => {
      const stessaSquadra = stessaSquadraConfronto(
        { teamId: squadraScelta.id, squadra: squadraScelta.name },
        garaEsistente
      );
      const stessaPalestra = stessaPalestraConfronto(
        { palestraId: palestraScelta.id, palestra: palestraScelta.name },
        garaEsistente
      );
      const stessoOrario = formattaOrario(garaEsistente.orario) === orarioNuovoPulito;

      if (stessaSquadra) {
        segnalazioni.push({
          tipo: 'stessaSquadraGiorno',
          titolo: 'Stessa squadra nello stesso giorno',
          dettaglio: `${squadraScelta.name} ha già in programma una gara il ${dataPulita} alle ${formattaOrario(
            garaEsistente.orario
          )} presso ${garaEsistente.palestra}.`,
        });
      }

      if (stessaPalestra && stessoOrario) {
        segnalazioni.push({
          tipo: 'stessaPalestraOrario',
          titolo: 'Stessa palestra nello stesso orario',
          dettaglio: `${palestraScelta.name} è già occupata alle ${orarioNuovoPulito} da ${garaEsistente.squadra}.`,
        });
      }
    });

    const segnalazioniStaff = trovaConflittiStaffGiorno(
      {
        allenatore: allenatoreEffettivo,
        secondoAllenatore: secondoAllenatoreEffettivo,
        dirigente: dirigenteEffettivo,
        refertista: refertistaEffettivo,
        dae: daeEffettivo,
        addettoArbitro: addettoArbitroEffettivo,
        arbitro: arbitroPulito,
      },
      partiteDelGiorno,
      dataPulita,
      orarioNuovoPulito
    );
    segnalazioniStaff.forEach((segStaff) => {
      segnalazioni.push(segStaff);
    });

    const segnalazioniAllenamenti = trovaConflittiConAllenamenti(
      {
        data: dataPulita,
        giorno: giornoCalcolato,
        orario: orarioNuovoPulito,
        casa: casaTrasferta,
        teamId: squadraScelta.id,
        squadra: squadraScelta.name,
        palestraId: palestraScelta.id,
        palestra: palestraScelta.name,
      },
      assegnazioniPalestre,
      associazioniAllenamenti,
      listaSquadre
    );
    segnalazioniAllenamenti.forEach((segAllenamento) => {
      segnalazioni.push(segAllenamento);
    });

    setBozzaValidazione({
      payload: {
        numero: numeroPulito !== '' ? numeroPulito : null,
        evento: eventoPulito !== '' ? eventoPulito : null,
        teamId: normalizzaUuidNullable(squadraScelta.id),
        squadra: squadraScelta.name,
        avversario: avversarioPulito !== '' ? avversarioPulito : null,
        data: dataPulita,
        giorno: giornoCalcolato !== '' ? giornoCalcolato : null,
        orario: orarioNuovoPulito,
        casa: casaTrasferta,
        palestraId: normalizzaUuidNullable(palestraScelta.id),
        palestra: palestraScelta.name,
        allenatore: allenatoreEffettivo !== '' ? allenatoreEffettivo : null,
        secondoAllenatore:
          secondoAllenatoreEffettivo !== '' ? secondoAllenatoreEffettivo : null,
        dirigente: dirigenteEffettivo !== '' ? dirigenteEffettivo : null,
        refertista: refertistaEffettivo !== '' ? refertistaEffettivo : null,
        dae: daeEffettivo !== '' ? daeEffettivo : null,
        addettoArbitro:
          addettoArbitroEffettivo !== '' ? addettoArbitroEffettivo : null,
        arbitro: arbitroPulito !== '' ? arbitroPulito : null,
        note: notePulito !== '' ? notePulito : null,
        variazione: idInModifica
          ? (partite.find((item) => item.id === idInModifica)?.variazione ?? false)
          : false,
      },
      palestraSelezionata: palestraScelta,
      partiteDelGiorno,
      segnalazioni,
    });
  }

  async function confermaESalvaPartita() {
    if (!bozzaValidazione) return;

    setSalvataggioInCorso(true);
    onErrore('');
    onSuccesso('');

    const payloadCorrente = bozzaValidazione.payload;
    const recordDb = {
      numero: payloadCorrente.numero,
      evento: payloadCorrente.evento,
      team_id: normalizzaUuidNullable(payloadCorrente.teamId),
      squadra: payloadCorrente.squadra,
      avversario: payloadCorrente.avversario,
      data: payloadCorrente.data,
      giorno: payloadCorrente.giorno,
      orario: payloadCorrente.orario,
      casa: payloadCorrente.casa,
      palestra_id: normalizzaUuidNullable(payloadCorrente.palestraId),
      palestra: payloadCorrente.palestra,
      allenatore: payloadCorrente.allenatore,
      secondo_allenatore: payloadCorrente.secondoAllenatore ?? null,
      dirigente: payloadCorrente.dirigente,
      refertista: payloadCorrente.refertista,
      dae: payloadCorrente.dae,
      addetto_arbitro: payloadCorrente.addettoArbitro,
      arbitro: payloadCorrente.arbitro,
      note: payloadCorrente.note,
      variazione: payloadCorrente.variazione,
    };

    if (idInModifica) {
      const { error } = await supabase
        .from('partite')
        .update(recordDb)
        .eq('id', idInModifica);

      setSalvataggioInCorso(false);

      if (error) {
        onErrore(`Errore aggiornamento partita: ${error.message}`);
        return;
      }

      onSuccesso('Partita aggiornata correttamente.');
      reimpostaForm();
      await caricaPartite();
      setEsitoControllo(null);
      return;
    }

    const { error } = await supabase.from('partite').insert([recordDb]);
    setSalvataggioInCorso(false);

    if (error) {
      onErrore(`Errore salvataggio partita: ${error.message}`);
      return;
    }

    onSuccesso('Nuova partita salvata correttamente.');
    reimpostaForm();
    await caricaPartite();
    setEsitoControllo(null);
  }

  async function gestisciEliminazionePartita(idPartita: string) {
    onErrore('');
    onSuccesso('');

    const { error } = await supabase.from('partite').delete().eq('id', idPartita);

    if (error) {
      onErrore(`Errore eliminazione partita: ${error.message}`);
      return;
    }

    if (idInModifica === idPartita) {
      reimpostaForm();
    }

    onSuccesso('Partita eliminata.');
    await caricaPartite();
    setEsitoControllo(null);
  }

  async function gestisciToggleVariazione(partita: PartitaRecord) {
    onErrore('');
    onSuccesso('');

    const nuovoStato = !partita.variazione;

    const { error } = await supabase
      .from('partite')
      .update({ variazione: nuovoStato })
      .eq('id', partita.id);

    if (error) {
      onErrore(`Errore aggiornamento variazione: ${error.message}`);
      return;
    }

    setPartite((precedenti) =>
      precedenti.map((item) =>
        item.id === partita.id ? { ...item, variazione: nuovoStato } : item
      )
    );
  }

  const settimanaDefinita = Boolean(filtroSettimana && intervalloSettimanaCorrente);

  const analisiStaffSettimana = useMemo(
    () => analizzaSovrapposizioniStaffSettimana(partiteFiltrate),
    [partiteFiltrate]
  );

  const pulsanteStampaRosso = settimanaDefinita && analisiStaffSettimana.haConflitti;

  const righeRiepilogoAudit = useMemo(() => {
    if (!esitoControllo) return [];
    return partiteFiltrate.filter((gara) =>
      esitoControllo.partiteCoinvolteIds.has(gara.id)
    );
  }, [esitoControllo, partiteFiltrate]);

  const haFiltriAttivi =
    filtroNumero.trim() !== '' ||
    filtroMese !== '' ||
    filtroSettimana !== '' ||
    filtroDataGiorno !== '' ||
    filtroGiorno !== 'tutti' ||
    filtroEvento !== 'tutti' ||
    filtroAvversario !== 'tutti' ||
    filtroPalestra !== 'tutte' ||
    filtroSquadra !== 'tutte' ||
    filtroCampo !== 'tutti' ||
    mostraSoloConflitti;

  return (
    <>
      <>
        {esitoControllo && (
          <section className="mb-5 rounded border border-slate-300 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Esito Controllo Calendario ({esitoControllo.eseguitoIl})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Analizzate{' '}
                  <strong>{esitoControllo.totalePartiteAnalizzate}</strong> partite da
                  giocare (filtro attivo) · Partite con segnalazioni:{' '}
                  <strong>{esitoControllo.partiteCoinvolteIds.size}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {esitoControllo.partiteCoinvolteIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setMostraSoloConflitti((prev) => !prev)}
                    className={`rounded border px-3 py-1 text-xs font-semibold ${
                      mostraSoloConflitti
                        ? 'border-amber-700 bg-amber-100 text-amber-950'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {mostraSoloConflitti
                      ? 'Mostra tutte le partite'
                      : 'Filtra solo partite in conflitto'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEsitoControllo(null);
                    setMostraSoloConflitti(false);
                  }}
                  className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi report
                </button>
              </div>
            </div>

            {righeRiepilogoAudit.length === 0 ? (
              <div className="mt-3 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                Nessuna concomitanza di squadra, sovrapposizione di palestra, doppio
                impegno dello staff o coincidenza con allenamenti rilevata tra le
                partite da giocare filtrate.
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {righeRiepilogoAudit.map((gara) => {
                  const elencoSegnalazioni =
                    esitoControllo.dettaglioPerPartita.get(gara.id) ?? [];
                  return (
                    <div
                      key={gara.id}
                      className="rounded border border-amber-300 bg-amber-50/90 p-2.5 text-xs text-amber-950"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">
                          {gara.numero ? `[N° ${gara.numero}] ` : ''}
                          {gara.evento ? `[${gara.evento}] ` : ''}
                          {gara.giorno ? `${gara.giorno} ` : ''}
                          {gara.data} · {formattaOrario(gara.orario)} — {gara.squadra}
                          {gara.avversario ? ` vs ${gara.avversario}` : ''} (
                          {gara.palestra})
                        </p>
                        <button
                          type="button"
                          onClick={() => avviaModificaPartita(gara)}
                          className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                        >
                          Modifica gara
                        </button>
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-900">
                        {elencoSegnalazioni.map((seg, idx) => (
                          <li key={`${gara.id}-${idx}`}>
                            <strong>{seg.titolo}:</strong> {seg.dettaglio}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="mb-5 rounded border border-slate-300 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
              {idInModifica ? '+ Modifica Partita' : '+ Nuova Partita'}
            </h2>
            {idInModifica && (
              <button
                type="button"
                onClick={reimpostaForm}
                className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Annulla modifica
              </button>
            )}
          </div>

          <form
            onSubmit={preparaPopupValidazione}
            className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
          >
            <div className="md:col-span-1">
              <label
                htmlFor="inputNumeroPartita"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                N°
              </label>
              <input
                id="inputNumeroPartita"
                type="text"
                placeholder="101"
                value={numeroPartita}
                onChange={(evento) => setNumeroPartita(evento.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectEvento"
                etichetta="Evento"
                placeholder="Cerca evento..."
                testoRicerca={eventoSelezionato}
                opzioni={opzioniEventiRicerca}
                onCambioTesto={(nuovoTesto) => setEventoSelezionato(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setEventoSelezionato(opzione.name)}
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectSquadra"
                etichetta="Squadra *"
                placeholder="Cerca squadra..."
                obbligatorio
                testoRicerca={testoRicercaSquadra}
                opzioni={listaSquadre}
                onCambioTesto={(nuovoTesto) => {
                  setTestoRicercaSquadra(nuovoTesto);
                  const corrispondenzaEsatta = listaSquadre.find(
                    (item) =>
                      normalizzaTesto(item.name) === normalizzaTesto(nuovoTesto)
                  );
                  setTeamIdSelezionato(corrispondenzaEsatta?.id ?? '');
                  if (corrispondenzaEsatta) {
                    applicaCampiStaffDaSquadra(corrispondenzaEsatta);
                  }
                }}
                onSelezionaOpzione={(opzione) => {
                  applicaSquadraSelezionata(opzione);
                }}
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectAvversario"
                etichetta="Avversario"
                placeholder="Cerca avversario..."
                testoRicerca={avversarioSelezionato}
                opzioni={opzioniAvversariRicerca}
                onCambioTesto={(nuovoTesto) => setAvversarioSelezionato(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setAvversarioSelezionato(opzione.name)}
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="inputData"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Data (gg/mm/aaaa) *
              </label>
              <div className="relative flex items-center">
                <input
                  id="inputData"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="gg/mm/aaaa"
                  value={dataPartita}
                  onChange={(evento) => gestisciCambioDataPartita(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Apri calendario per selezionare la data"
                  onClick={apriSelettoreCalendario}
                  className="absolute right-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.75 2a.75.75 0 0 1 .75.75V4h7V2.75a.75.75 0 0 1 1.5 0V4h.25A2.75 2.75 0 0 1 18 6.75v8.5A2.75 2.75 0 0 1 15.25 18H4.75A2.75 2.75 0 0 1 2 15.25v-8.5A2.75 2.75 0 0 1 4.75 4H5V2.75A.75.75 0 0 1 5.75 2Zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75Z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
                <input
                  ref={inputCalendarioNascostoRef}
                  type="date"
                  tabIndex={-1}
                  aria-hidden="true"
                  value={dataGgMmAaaaInIso(dataPartita)}
                  onChange={(evento) =>
                    gestisciSelezioneDaCalendario(evento.target.value)
                  }
                  className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
                />
              </div>
            </div>

            <div className="md:col-span-1">
              <label
                htmlFor="inputGiorno"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Giorno
              </label>
              <input
                id="inputGiorno"
                type="text"
                readOnly
                placeholder="—"
                value={giornoPartita}
                className="w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium capitalize text-slate-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-1">
              <label
                htmlFor="inputOrario"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Ora (hh:mm) *
              </label>
              <input
                id="inputOrario"
                type="text"
                inputMode="numeric"
                maxLength={5}
                required
                placeholder="hh:mm"
                value={orarioPartita}
                onChange={(evento) => gestisciCambioOrarioPartita(evento.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-1">
              <label
                htmlFor="selectCasaTrasferta"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Campo *
              </label>
              <select
                id="selectCasaTrasferta"
                value={casaTrasferta}
                onChange={(evento) =>
                  setCasaTrasferta(normalizzaCampoGara(evento.target.value))
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="N/A">N/A</option>
                <option value="Casa">Casa</option>
                <option value="Trasferta">Trasferta</option>
              </select>
            </div>

            <div className="md:col-span-4">
              <CampoRicercabile
                idInput="selectPalestra"
                etichetta="Palestra *"
                placeholder="Cerca palestra..."
                obbligatorio
                testoRicerca={testoRicercaPalestra}
                opzioni={opzioniPalestreRicerca}
                onCambioTesto={(nuovoTesto) => {
                  setTestoRicercaPalestra(nuovoTesto);
                  const corrispondenzaEsatta = listaPalestre.find(
                    (item) =>
                      normalizzaTesto(item.name) === normalizzaTesto(nuovoTesto)
                  );
                  setPalestraIdSelezionata(corrispondenzaEsatta?.id ?? '');
                }}
                onSelezionaOpzione={(opzione) => {
                  setPalestraIdSelezionata(opzione.id);
                  setTestoRicercaPalestra(opzione.name);
                }}
              />
            </div>

            <div className="md:col-span-8">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
                {palestraCorrente ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>
                      <strong>Indirizzo:</strong> {palestraCorrente.indirizzo || '—'}
                    </span>
                    <span>
                      <strong>Comune:</strong> {palestraCorrente.comune || '—'}
                    </span>
                    <span>
                      <strong>Provincia:</strong> {palestraCorrente.provincia || '—'}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-500">
                    Digita e seleziona una palestra per visualizzare indirizzo, comune e
                    provincia.
                  </span>
                )}
              </div>
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectAllenatore"
                etichetta="Allenatore"
                placeholder="Cerca staff..."
                testoRicerca={allenatoreValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setAllenatoreValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setAllenatoreValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectSecondoAllenatore"
                etichetta="Secondo Allenatore"
                placeholder="Cerca staff..."
                testoRicerca={secondoAllenatoreValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setSecondoAllenatoreValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) =>
                  setSecondoAllenatoreValore(opzione.name)
                }
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectDirigente"
                etichetta="Dirigente"
                placeholder="Cerca staff..."
                testoRicerca={dirigenteValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setDirigenteValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setDirigenteValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectRefertista"
                etichetta="Refertista"
                placeholder="Cerca staff..."
                testoRicerca={refertistaValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setRefertistaValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setRefertistaValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-1">
              <CampoRicercabile
                idInput="selectDae"
                etichetta="DAE"
                placeholder="Cerca staff..."
                testoRicerca={daeValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setDaeValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setDaeValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-1">
              <CampoRicercabile
                idInput="selectAddettoArbitro"
                etichetta="Add. Arb."
                placeholder="Cerca staff..."
                testoRicerca={addettoArbitroValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setAddettoArbitroValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setAddettoArbitroValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-2">
              <CampoRicercabile
                idInput="selectArbitro"
                etichetta="Arbitro"
                placeholder="Cerca staff..."
                testoRicerca={arbitroValore}
                opzioni={opzioniStaffRicerca}
                onCambioTesto={(nuovoTesto) => setArbitroValore(nuovoTesto)}
                onSelezionaOpzione={(opzione) => setArbitroValore(opzione.name)}
              />
            </div>

            <div className="md:col-span-12">
              <label
                htmlFor="inputNotePartita"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Note
              </label>
              <input
                id="inputNotePartita"
                type="text"
                placeholder="Annotazioni gara, ritardi, comunicazioni..."
                value={noteValore}
                onChange={(evento) => setNoteValore(evento.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-12">
              <button
                type="submit"
                disabled={salvataggioInCorso}
                className="w-full rounded border border-blue-700 bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:w-auto"
              >
                {salvataggioInCorso
                  ? 'Salvataggio...'
                  : idInModifica
                  ? 'Verifica e Aggiorna'
                  : 'Verifica e Salva'}
              </button>
            </div>
          </form>
        </section>

        <section className="mb-5 flex flex-wrap items-center gap-2.5 rounded border border-slate-300 bg-white px-4 py-3 shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Filtra vista:
          </span>

          <input
            type="text"
            aria-label="Filtra per numero partita"
            placeholder="N° partita..."
            value={filtroNumero}
            onChange={(evento) => setFiltroNumero(evento.target.value)}
            className="w-28 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />

          <div className="inline-flex flex-wrap items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1">
            <select
              aria-label="Tipo filtro periodo"
              value={modalitaPeriodo}
              onChange={(evento) => {
                const nuovaModalita = evento.target.value as ModalitaFiltroPeriodo;
                setModalitaPeriodo(nuovaModalita);
                setFiltroMese('');
                setFiltroSettimana('');
                setFiltroDataGiorno('');
              }}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="mese">Per mese</option>
              <option value="settimana">Per settimana (lun–dom)</option>
              <option value="giorno">Per giorno</option>
            </select>

            {modalitaPeriodo === 'mese' && (
              <input
                type="month"
                aria-label="Filtra per mese"
                value={filtroMese}
                onChange={(evento) => setFiltroMese(evento.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            )}

            {modalitaPeriodo === 'settimana' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="week"
                  aria-label="Filtra per settimana da lunedì a domenica"
                  value={filtroSettimana}
                  onChange={(evento) => setFiltroSettimana(evento.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                {intervalloSettimanaCorrente && (
                  <span className="whitespace-nowrap text-[11px] font-medium text-slate-600">
                    ({intervalloSettimanaCorrente.etichetta})
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    apriStampaSettimanale(
                      partiteFiltrate,
                      intervalloSettimanaCorrente?.etichetta ?? filtroSettimana,
                      analisiStaffSettimana
                    )
                  }
                  title={
                    pulsanteStampaRosso
                      ? 'Attenzione: rilevate sovrapposizioni dello staff nello stesso orario'
                      : 'Stampa partite della settimana'
                  }
                  className={`rounded border px-2.5 py-0.5 text-xs font-semibold text-white ${
                    pulsanteStampaRosso
                      ? 'border-red-700 bg-red-600 hover:bg-red-700'
                      : 'border-indigo-700 bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  Stampa
                </button>
              </div>
            )}

            {modalitaPeriodo === 'giorno' && (
              <input
                type="date"
                aria-label="Filtra per data specifica"
                value={filtroDataGiorno}
                onChange={(evento) => setFiltroDataGiorno(evento.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            )}
          </div>

          <select
            aria-label="Filtra per giorno della settimana"
            value={filtroGiorno}
            onChange={(evento) => setFiltroGiorno(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutti">Tutti i giorni</option>
            <option value="lunedi">lunedi</option>
            <option value="martedi">martedi</option>
            <option value="mercoledi">mercoledi</option>
            <option value="giovedi">giovedi</option>
            <option value="venerdi">venerdi</option>
            <option value="sabato">sabato</option>
            <option value="domenica">domenica</option>
          </select>

          <select
            aria-label="Filtra per evento"
            value={filtroEvento}
            onChange={(evento) => setFiltroEvento(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutti">Tutti gli eventi</option>
            {opzioniEventiFiltro.map((eventoItem) => (
              <option key={eventoItem} value={eventoItem}>
                {eventoItem}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per avversario"
            value={filtroAvversario}
            onChange={(evento) => setFiltroAvversario(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutti">Tutti gli avversari</option>
            {opzioniAvversariFiltro.map((avversarioItem) => (
              <option key={avversarioItem} value={avversarioItem}>
                {avversarioItem}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per palestra"
            value={filtroPalestra}
            onChange={(evento) => setFiltroPalestra(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutte">Tutte le palestre</option>
            {opzioniPalestreFiltro.map((palestraItem) => (
              <option key={palestraItem} value={palestraItem}>
                {palestraItem}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per squadra"
            value={filtroSquadra}
            onChange={(evento) => setFiltroSquadra(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutte">Tutte le squadre</option>
            {listaSquadre.map((squadraItem) => (
              <option key={squadraItem.id} value={squadraItem.id}>
                {squadraItem.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per campo"
            value={filtroCampo}
            onChange={(evento) => setFiltroCampo(evento.target.value)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="tutti">Tutti i campi (Casa/Trasferta/N/A)</option>
            <option value="N/A">N/A</option>
            <option value="Casa">Casa</option>
            <option value="Trasferta">Trasferta</option>
          </select>

          {haFiltriAttivi && (
            <button
              type="button"
              onClick={() => {
                setFiltroNumero('');
                setFiltroMese('');
                setFiltroSettimana('');
                setFiltroDataGiorno('');
                setFiltroGiorno('tutti');
                setFiltroEvento('tutti');
                setFiltroAvversario('tutti');
                setFiltroPalestra('tutte');
                setFiltroSquadra('tutte');
                setFiltroCampo('tutti');
                setMostraSoloConflitti(false);
              }}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Azzera filtri
            </button>
          )}
        </section>

        <section className="overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-300 bg-slate-200/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
            <span>
              Foglio 1 · Partite ({partiteFiltrate.length} righe
              {mostraPartiteDisputate ? ' · intero calendario' : ' · solo a venire'})
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-300 text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-semibold text-slate-700">
                  <th className="w-16 border border-slate-300 bg-slate-200/70 px-1.5 py-1 text-center">
                    Var
                  </th>
                  <th className="border border-slate-300 px-2 py-1 text-center">N°</th>
                  <th className="border border-slate-300 px-2 py-1">Evento</th>
                  <th className="border border-slate-300 px-2 py-1 text-center">Data</th>
                  <th className="border border-slate-300 px-2 py-1">Giorno</th>
                  <th className="border border-slate-300 px-2 py-1 text-center">Ora</th>
                  <th className="border border-slate-300 px-2 py-1">Squadra</th>
                  <th className="border border-slate-300 px-2 py-1">Avversario</th>
                  <th className="border border-slate-300 px-2 py-1 text-center">
                    Campo
                  </th>
                  <th className="border border-slate-300 px-2 py-1">Palestra</th>
                  <th className="sticky right-0 z-10 border border-slate-300 bg-slate-100 px-2 py-1 text-center">
                    Azioni
                  </th>
                </tr>
              </thead>
              <tbody>
                {caricamento ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="border border-slate-300 px-4 py-8 text-center text-slate-500"
                    >
                      Caricamento partite in corso...
                    </td>
                  </tr>
                ) : partiteFiltrate.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="border border-slate-300 px-4 py-8 text-center text-slate-500"
                    >
                      Nessuna partita trovata per i filtri selezionati.
                    </td>
                  </tr>
                ) : (
                  partiteFiltrate.map((partita, indiceRiga) => {
                    const conflittiRiga =
                      esitoControllo?.dettaglioPerPartita.get(partita.id) ?? [];
                    const haEvidenzaAudit = conflittiRiga.length > 0;
                    const sfondoRiga = partita.variazione
                      ? 'bg-rose-100'
                      : haEvidenzaAudit
                      ? 'bg-amber-100'
                      : indiceRiga % 2 === 1
                      ? 'bg-slate-50'
                      : 'bg-white';

                    return (
                      <tr
                        key={partita.id}
                        className={`align-middle ${sfondoRiga} ${
                          partita.variazione
                            ? 'hover:bg-rose-200/70'
                            : 'hover:bg-sky-50/60'
                        }`}
                      >
                        <td className="border border-slate-300 px-1.5 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => void gestisciToggleVariazione(partita)}
                            aria-pressed={partita.variazione}
                            className={`inline-flex min-w-[42px] items-center justify-center rounded border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                              partita.variazione
                                ? 'border-red-700 bg-red-600 text-white hover:bg-red-700'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {partita.variazione ? 'On' : 'Off'}
                          </button>
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 text-center font-mono font-bold text-slate-900">
                          {partita.numero || ''}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 text-slate-800">
                          {partita.evento || ''}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-900">
                          {normalizzaDataGgMmAaaa(partita.data)}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 capitalize text-slate-800">
                          {partita.giorno}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums text-slate-900">
                          {formattaOrario(partita.orario)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-semibold text-slate-900">
                          <div>{partita.squadra}</div>
                          {haEvidenzaAudit && (
                            <div className="mt-1 space-y-0.5">
                              {conflittiRiga.map((segItem, idx) => (
                                <p
                                  key={`${partita.id}-${idx}`}
                                  className="text-[11px] font-normal text-amber-950"
                                >
                                  <strong>{segItem.titolo}:</strong> {segItem.dettaglio}
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-slate-800">
                          {partita.avversario}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1.5 text-center">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${badgeCampoClasse(
                              partita.casa
                            )}`}
                          >
                            {partita.casa}
                          </span>
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                          {partita.palestra}
                        </td>
                        <td
                          className={`sticky right-0 z-10 whitespace-nowrap border border-slate-300 px-1.5 py-1 text-center ${sfondoRiga}`}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => apriPopupIndirizzoPalestra(partita)}
                              className="rounded border border-sky-400 bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                            >
                              Indirizzo
                            </button>
                            <button
                              type="button"
                              onClick={() => apriPopupStaff(partita)}
                              className="rounded border border-indigo-300 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
                            >
                              Staff
                            </button>
                            <button
                              type="button"
                              onClick={() => apriPopupNote(partita)}
                              className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-200"
                            >
                              Note
                            </button>
                            <button
                              type="button"
                              onClick={() => avviaModificaPartita(partita)}
                              className="rounded border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                            >
                              Modifica
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void gestisciEliminazionePartita(partita.id)
                              }
                              className="rounded border border-red-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                            >
                              Elimina
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </>

      {popupPalestra && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupPalestra"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3
                  id="titoloPopupPalestra"
                  className="text-base font-bold text-slate-900"
                >
                  {popupPalestra.nomePalestra}
                </h3>
                <p className="text-xs text-slate-500">Dettaglio impianto sportivo</p>
              </div>
              <button
                type="button"
                onClick={() => setPopupPalestra(null)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            {popupPalestra.dettaglio ? (
              <dl className="space-y-2 text-xs text-slate-800">
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <dt className="font-semibold text-slate-500">Indirizzo</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {popupPalestra.dettaglio.indirizzo || '—'}
                  </dd>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                    <dt className="font-semibold text-slate-500">Comune</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {popupPalestra.dettaglio.comune || '—'}
                    </dd>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                    <dt className="font-semibold text-slate-500">Provincia</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {popupPalestra.dettaglio.provincia || '—'}
                    </dd>
                  </div>
                </div>
              </dl>
            ) : (
              <p className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Nessun indirizzo associato a questa palestra nell’anagrafica.
              </p>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPopupPalestra(null)}
                className="rounded border border-slate-800 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {popupStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupStaff"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3
                  id="titoloPopupStaff"
                  className="text-base font-bold text-slate-900"
                >
                  Staff &amp; Designazioni Gara
                </h3>
                <p className="text-xs text-slate-500">{popupStaff.intestazioneGara}</p>
              </div>
              <button
                type="button"
                onClick={() => setPopupStaff(null)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">Allenatore</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.allenatore || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">Secondo Allenatore</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.secondoAllenatore || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">Dirigente</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.dirigente || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">Refertista</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.refertista || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">DAE</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.dae || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <dt className="font-semibold text-slate-500">Addetto Arbitro</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.addettoArbitro || '—'}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5 sm:col-span-2">
                <dt className="font-semibold text-slate-500">Arbitro</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {popupStaff.arbitro || '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPopupStaff(null)}
                className="rounded border border-slate-800 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {popupNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupNote"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3
                  id="titoloPopupNote"
                  className="text-base font-bold text-slate-900"
                >
                  Note Gara
                </h3>
                <p className="text-xs text-slate-500">{popupNote.intestazioneGara}</p>
              </div>
              <button
                type="button"
                onClick={() => setPopupNote(null)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            <div className="min-h-[72px] whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
              {popupNote.note || 'Nessuna nota inserita per questa gara.'}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPopupNote(null)}
                className="rounded border border-slate-800 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {bozzaValidazione && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupValidazione"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3
                  id="titoloPopupValidazione"
                  className="text-base font-bold text-slate-900"
                >
                  {idInModifica
                    ? 'Verifica Aggiornamento Partita'
                    : 'Verifica Inserimento Partita'}
                </h3>
                <p className="text-xs text-slate-500">
                  Controllo partite in data {bozzaValidazione.payload.data} (
                  {bozzaValidazione.payload.giorno || 'giorno'})
                </p>
              </div>
              <button
                type="button"
                disabled={salvataggioInCorso}
                onClick={() => setBozzaValidazione(null)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                Chiudi
              </button>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
              <div className="font-bold text-slate-900">
                {bozzaValidazione.payload.numero
                  ? `[N° ${bozzaValidazione.payload.numero}] `
                  : ''}
                {bozzaValidazione.payload.evento
                  ? `[${bozzaValidazione.payload.evento}] `
                  : ''}
                {bozzaValidazione.payload.squadra}
                {bozzaValidazione.payload.avversario
                  ? ` vs ${bozzaValidazione.payload.avversario}`
                  : ''}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                <span>
                  <strong>Data:</strong> {bozzaValidazione.payload.data}
                </span>
                <span>
                  <strong>Ora:</strong> {bozzaValidazione.payload.orario}
                </span>
                <span>
                  <strong>Campo:</strong> {bozzaValidazione.payload.casa}
                </span>
                <span>
                  <strong>Palestra:</strong> {bozzaValidazione.payload.palestra}
                </span>
              </div>
              {formattaIndirizzoPalestra(bozzaValidazione.palestraSelezionata) && (
                <div className="mt-1 text-[11px] text-slate-600">
                  <strong>Indirizzo:</strong>{' '}
                  {formattaIndirizzoPalestra(bozzaValidazione.palestraSelezionata)}
                </div>
              )}
              {(bozzaValidazione.payload.allenatore ||
                bozzaValidazione.payload.secondoAllenatore ||
                bozzaValidazione.payload.dirigente ||
                bozzaValidazione.payload.refertista ||
                bozzaValidazione.payload.dae ||
                bozzaValidazione.payload.addettoArbitro ||
                bozzaValidazione.payload.arbitro) && (
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                  {bozzaValidazione.payload.allenatore && (
                    <span>
                      <strong>Allenatore:</strong> {bozzaValidazione.payload.allenatore}
                    </span>
                  )}
                  {bozzaValidazione.payload.secondoAllenatore && (
                    <span>
                      <strong>2° Allenatore:</strong>{' '}
                      {bozzaValidazione.payload.secondoAllenatore}
                    </span>
                  )}
                  {bozzaValidazione.payload.dirigente && (
                    <span>
                      <strong>Dirigente:</strong> {bozzaValidazione.payload.dirigente}
                    </span>
                  )}
                  {bozzaValidazione.payload.refertista && (
                    <span>
                      <strong>Refertista:</strong> {bozzaValidazione.payload.refertista}
                    </span>
                  )}
                  {bozzaValidazione.payload.dae && (
                    <span>
                      <strong>DAE:</strong> {bozzaValidazione.payload.dae}
                    </span>
                  )}
                  {bozzaValidazione.payload.addettoArbitro && (
                    <span>
                      <strong>Addetto Arbitro:</strong>{' '}
                      {bozzaValidazione.payload.addettoArbitro}
                    </span>
                  )}
                  {bozzaValidazione.payload.arbitro && (
                    <span>
                      <strong>Arbitro:</strong> {bozzaValidazione.payload.arbitro}
                    </span>
                  )}
                </div>
              )}
              {bozzaValidazione.payload.note && (
                <div className="mt-1 text-[11px] text-slate-600">
                  <strong>Note:</strong> {bozzaValidazione.payload.note}
                </div>
              )}
            </div>

            {bozzaValidazione.segnalazioni.length > 0 ? (
              <div className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-bold">
                  Attenzione: rilevate {bozzaValidazione.segnalazioni.length}{' '}
                  potenziali concomitanze o sovrapposizioni:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {bozzaValidazione.segnalazioni.map((seg, idx) => (
                    <li key={idx}>
                      <strong>{seg.titolo}:</strong> {seg.dettaglio}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="mt-3 rounded border border-emerald-300 bg-emerald-50 p-2.5 text-xs font-medium text-emerald-900">
                Nessuna concomitanza o sovrapposizione rilevata per questa data,
                orario, staff o allenamento.
              </div>
            )}

            <div className="mt-4">
              <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                Altre partite in programma il {bozzaValidazione.payload.data} (
                {bozzaValidazione.partiteDelGiorno.length})
              </h4>
              {bozzaValidazione.partiteDelGiorno.length === 0 ? (
                <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  Nessun’altra partita registrata in questa data.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto rounded border border-slate-300">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-slate-100 text-[11px] font-semibold text-slate-700">
                      <tr>
                        <th className="border border-slate-300 px-2 py-1">Ora</th>
                        <th className="border border-slate-300 px-2 py-1">Squadra</th>
                        <th className="border border-slate-300 px-2 py-1">
                          Avversario
                        </th>
                        <th className="border border-slate-300 px-2 py-1">Palestra</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white">
                      {bozzaValidazione.partiteDelGiorno.map((garaGiorno) => (
                        <tr key={garaGiorno.id}>
                          <td className="whitespace-nowrap border border-slate-300 px-2 py-1 font-mono text-slate-900">
                            {formattaOrario(garaGiorno.orario)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 font-semibold text-slate-900">
                            {garaGiorno.squadra}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-slate-700">
                            {garaGiorno.avversario || '—'}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-slate-800">
                            {garaGiorno.palestra}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                disabled={salvataggioInCorso}
                onClick={() => setBozzaValidazione(null)}
                className="rounded border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={salvataggioInCorso}
                onClick={() => void confermaESalvaPartita()}
                className={`rounded border px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60 ${
                  bozzaValidazione.segnalazioni.length > 0
                    ? 'border-amber-700 bg-amber-600 hover:bg-amber-700'
                    : 'border-blue-700 bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {salvataggioInCorso
                  ? 'Salvataggio...'
                  : bozzaValidazione.segnalazioni.length > 0
                  ? 'Salva comunque'
                  : idInModifica
                  ? 'Conferma e Aggiorna'
                  : 'Conferma e Salva'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modaleAggiuntaAperta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloModaleAggiunta"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3
                  id="titoloModaleAggiunta"
                  className="text-base font-bold text-slate-900"
                >
                  {modaleAggiuntaAperta === 'squadra' && 'Squadra'}
                  {modaleAggiuntaAperta === 'evento' && 'Evento'}
                  {modaleAggiuntaAperta === 'avversario' && 'Avversario'}
                  {modaleAggiuntaAperta === 'staff' && 'Staff'}
                  {modaleAggiuntaAperta === 'palestra' && 'Palestra'}
                </h3>
                <p className="text-xs text-slate-500">
                  {modaleAggiuntaAperta === 'squadra' &&
                    'Aggiungi o modifica squadra e ruoli staff su teams'}
                  {modaleAggiuntaAperta === 'evento' &&
                    'Aggiungi o modifica evento su evento'}
                  {modaleAggiuntaAperta === 'avversario' &&
                    'Aggiungi o modifica avversario su avversari'}
                  {modaleAggiuntaAperta === 'staff' &&
                    'Aggiungi o modifica nominativo su staff'}
                  {modaleAggiuntaAperta === 'palestra' &&
                    'Aggiungi o modifica impianto su palestre'}
                </p>
              </div>
              <button
                type="button"
                onClick={chiudiModaleAggiunta}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            {erroreModaleAggiunta && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {erroreModaleAggiunta}
              </div>
            )}

            {modaleAggiuntaAperta === 'squadra' && (
              <form onSubmit={gestisciSalvaSquadraModale} className="space-y-3">
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setModalitaSquadra('nuovo');
                      setIdSquadraModifica('');
                      setNomeSquadraForm('');
                      setAllenatoreSquadraForm('');
                      setSecondoAllenatoreSquadraForm('');
                      setDirigenteSquadraForm('');
                      setRefertistaSquadraForm('');
                      setDaeSquadraForm('');
                      setAddettoArbitroSquadraForm('');
                    }}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaSquadra === 'nuovo'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aggiungi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalitaSquadra('modifica')}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaSquadra === 'modifica'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modifica esistente
                  </button>
                </div>

                {modalitaSquadra === 'modifica' && (
                  <div>
                    <label
                      htmlFor="selectSquadraModifica"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Seleziona squadra da modificare *
                    </label>
                    <select
                      id="selectSquadraModifica"
                      value={idSquadraModifica}
                      onChange={(evento) =>
                        selezionaSquadraPerModificaModale(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">Scegli squadra...</option>
                      {listaSquadre.map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {sq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="inputSquadraNomeModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Squadra *
                  </label>
                  <input
                    id="inputSquadraNomeModale"
                    type="text"
                    required
                    placeholder="es. Under 16 Femminile"
                    value={nomeSquadraForm}
                    onChange={(evento) => setNomeSquadraForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="inputSquadraAllenatoreModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Allenatore
                    </label>
                    <input
                      id="inputSquadraAllenatoreModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Nome e cognome"
                      value={allenatoreSquadraForm}
                      onChange={(evento) =>
                        setAllenatoreSquadraForm(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputSquadraSecondoAllenatoreModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Secondo allenatore
                    </label>
                    <input
                      id="inputSquadraSecondoAllenatoreModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Nome e cognome"
                      value={secondoAllenatoreSquadraForm}
                      onChange={(evento) =>
                        setSecondoAllenatoreSquadraForm(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputSquadraDirigenteModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Dirigente
                    </label>
                    <input
                      id="inputSquadraDirigenteModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Nome e cognome"
                      value={dirigenteSquadraForm}
                      onChange={(evento) =>
                        setDirigenteSquadraForm(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputSquadraRefertistaModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Refertista
                    </label>
                    <input
                      id="inputSquadraRefertistaModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Nome e cognome"
                      value={refertistaSquadraForm}
                      onChange={(evento) =>
                        setRefertistaSquadraForm(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputSquadraDaeModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      DAE
                    </label>
                    <input
                      id="inputSquadraDaeModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Addetto DAE"
                      value={daeSquadraForm}
                      onChange={(evento) => setDaeSquadraForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputSquadraAddettoArbitroModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Addetto arbitro
                    </label>
                    <input
                      id="inputSquadraAddettoArbitroModale"
                      list="elencoSuggerimentiStaff"
                      type="text"
                      placeholder="Nome e cognome"
                      value={addettoArbitroSquadraForm}
                      onChange={(evento) =>
                        setAddettoArbitroSquadraForm(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={chiudiModaleAggiunta}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioSquadraModale}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {salvataggioSquadraModale
                      ? 'Salvataggio...'
                      : modalitaSquadra === 'modifica'
                      ? 'Aggiorna'
                      : 'Salva'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'evento' && (
              <form onSubmit={gestisciSalvaEventoModale} className="space-y-3">
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setModalitaEvento('nuovo');
                      setIdEventoModifica('');
                      setValoreEventoForm('');
                    }}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaEvento === 'nuovo'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aggiungi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalitaEvento('modifica')}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaEvento === 'modifica'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modifica esistente
                  </button>
                </div>

                {modalitaEvento === 'modifica' && (
                  <div>
                    <label
                      htmlFor="selectEventoModifica"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Seleziona evento da modificare *
                    </label>
                    <select
                      id="selectEventoModifica"
                      value={idEventoModifica}
                      onChange={(evento) =>
                        selezionaEventoPerModificaModale(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">Scegli evento...</option>
                      {recordEventiDb.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.valore}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="inputEventoModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Evento *
                  </label>
                  <input
                    id="inputEventoModale"
                    type="text"
                    required
                    placeholder="es. Coppa Lombardia"
                    value={valoreEventoForm}
                    onChange={(evento) => setValoreEventoForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={chiudiModaleAggiunta}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioEventoModale}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {salvataggioEventoModale
                      ? 'Salvataggio...'
                      : modalitaEvento === 'modifica'
                      ? 'Aggiorna'
                      : 'Salva'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'avversario' && (
              <form onSubmit={gestisciSalvaAvversarioModale} className="space-y-3">
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setModalitaAvversario('nuovo');
                      setIdAvversarioModifica('');
                      setValoreAvversarioForm('');
                    }}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaAvversario === 'nuovo'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aggiungi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalitaAvversario('modifica')}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaAvversario === 'modifica'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modifica esistente
                  </button>
                </div>

                {modalitaAvversario === 'modifica' && (
                  <div>
                    <label
                      htmlFor="selectAvversarioModifica"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Seleziona avversario da modificare *
                    </label>
                    <select
                      id="selectAvversarioModifica"
                      value={idAvversarioModifica}
                      onChange={(evento) =>
                        selezionaAvversarioPerModificaModale(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">Scegli avversario...</option>
                      {recordAvversariDb.map((av) => (
                        <option key={av.id} value={av.id}>
                          {av.valore}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="inputAvversarioModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Avversario *
                  </label>
                  <input
                    id="inputAvversarioModale"
                    type="text"
                    required
                    placeholder="es. Volley Milano"
                    value={valoreAvversarioForm}
                    onChange={(evento) => setValoreAvversarioForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={chiudiModaleAggiunta}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioAvversarioModale}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {salvataggioAvversarioModale
                      ? 'Salvataggio...'
                      : modalitaAvversario === 'modifica'
                      ? 'Aggiorna'
                      : 'Salva'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'staff' && (
              <form onSubmit={gestisciSalvaStaffModale} className="space-y-3">
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setModalitaStaff('nuovo');
                      setIdStaffModifica('');
                      setValoreStaffForm('');
                    }}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaStaff === 'nuovo'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aggiungi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalitaStaff('modifica')}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaStaff === 'modifica'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modifica esistente
                  </button>
                </div>

                {modalitaStaff === 'modifica' && (
                  <div>
                    <label
                      htmlFor="selectStaffModifica"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Seleziona nominativo da modificare *
                    </label>
                    <select
                      id="selectStaffModifica"
                      value={idStaffModifica}
                      onChange={(evento) =>
                        selezionaStaffPerModificaModale(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">Scegli nominativo...</option>
                      {recordStaffDb.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.valore}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="inputStaffModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Staff *
                  </label>
                  <input
                    id="inputStaffModale"
                    type="text"
                    required
                    placeholder="Nome e cognome"
                    value={valoreStaffForm}
                    onChange={(evento) => setValoreStaffForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={chiudiModaleAggiunta}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioStaffModale}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {salvataggioStaffModale
                      ? 'Salvataggio...'
                      : modalitaStaff === 'modifica'
                      ? 'Aggiorna'
                      : 'Salva'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'palestra' && (
              <form onSubmit={gestisciSalvaPalestraModale} className="space-y-3">
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setModalitaPalestra('nuovo');
                      setIdPalestraModifica('');
                      setNomePalestraForm('');
                      setIndirizzoPalestraForm('');
                      setComunePalestraForm('');
                      setProvinciaPalestraForm('');
                    }}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaPalestra === 'nuovo'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aggiungi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalitaPalestra('modifica')}
                    className={`rounded px-3 py-1 font-semibold ${
                      modalitaPalestra === 'modifica'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modifica esistente
                  </button>
                </div>

                {modalitaPalestra === 'modifica' && (
                  <div>
                    <label
                      htmlFor="selectPalestraModifica"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Seleziona palestra da modificare *
                    </label>
                    <select
                      id="selectPalestraModifica"
                      value={idPalestraModifica}
                      onChange={(evento) =>
                        selezionaPalestraPerModificaModale(evento.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      <option value="">Scegli palestra...</option>
                      {listaPalestre.map((pal) => (
                        <option key={pal.id} value={pal.id}>
                          {pal.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="inputPalestraNomeModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Palestra *
                  </label>
                  <input
                    id="inputPalestraNomeModale"
                    type="text"
                    required
                    placeholder="es. Palazzetto dello Sport"
                    value={nomePalestraForm}
                    onChange={(evento) => setNomePalestraForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inputPalestraIndirizzoModale"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Indirizzo
                  </label>
                  <input
                    id="inputPalestraIndirizzoModale"
                    type="text"
                    placeholder="es. Via Roma 10"
                    value={indirizzoPalestraForm}
                    onChange={(evento) => setIndirizzoPalestraForm(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="inputPalestraComuneModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Comune
                    </label>
                    <input
                      id="inputPalestraComuneModale"
                      type="text"
                      placeholder="es. Bollate"
                      value={comunePalestraForm}
                      onChange={(evento) => setComunePalestraForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputPalestraProvinciaModale"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Provincia
                    </label>
                    <input
                      id="inputPalestraProvinciaModale"
                      type="text"
                      maxLength={2}
                      placeholder="MI"
                      value={provinciaPalestraForm}
                      onChange={(evento) =>
                        setProvinciaPalestraForm(evento.target.value.toUpperCase())
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 uppercase text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={chiudiModaleAggiunta}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioPalestraModale}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {salvataggioPalestraModale
                      ? 'Salvataggio...'
                      : modalitaPalestra === 'modifica'
                      ? 'Aggiorna'
                      : 'Salva'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <datalist id="elencoSuggerimentiStaff">
        {opzioniStaffRicerca.map((personaItem) => (
          <option key={personaItem.id} value={personaItem.name} />
        ))}
      </datalist>
    </>
  );
}