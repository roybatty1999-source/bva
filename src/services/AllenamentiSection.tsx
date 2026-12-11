import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import type {
  ModalitaFiltroPeriodo,
  OpzioneEntita,
  PalestraDettaglio,
  PartitaRecord,
  AssegnazioneSpazioPalestra,
  AssociazioneAllenamentoTeam,
  ColonnaPalestraGruppo,
  SottocolonnaCampo,
} from '../types/gestionale';
import {
  normalizzaUuidNullable,
  GIORNI_ALLENAMENTO_ORDINATI,
  PALETTE_COLORI_SQUADRE,
  CHIAVE_STORAGE_COLORI,
  CHIAVE_STORAGE_ASSOCIAZIONI,
  normalizzaColorePalette,
  costruisciMappaColoriUnivoci,
  normalizzaTesto,
  normalizzaGiornoSettimana,
  estraiBooleano,
  normalizzaDataGgMmAaaa,
  dataGgMmAaaaValida,
  dataGgMmAaaaInIso,
  ottieniDataOggiIso,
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
  estraiCampoTesto,
} from '../utils/gestionaleUtils';

export interface AllenamentiSectionProps {
  listaSquadre: OpzioneEntita[];
  listaPalestre: PalestraDettaglio[];
  assegnazioniPalestre: AssegnazioneSpazioPalestra[];
  setAssegnazioniPalestre: React.Dispatch<React.SetStateAction<AssegnazioneSpazioPalestra[]>>;
  associazioniAllenamenti: AssociazioneAllenamentoTeam[];
  setAssociazioniAllenamenti: React.Dispatch<React.SetStateAction<AssociazioneAllenamentoTeam[]>>;
  partiteCampionato?: PartitaRecord[];
  caricamentoAllenamenti: boolean;
  triggerPopupSpazi: number;
  triggerPopupAssocia: number;
  onErrore: (msg: string) => void;
  onSuccesso: (msg: string) => void;
}

type FiltroAttivitaGriglia = 'tutti' | 'allenamenti' | 'partite';

interface PartitaCasalingaNormalizzata {
  id: string;
  dataIso: string;
  giorno: string;
  oraInizio: string;
  oraFine: string;
  palestraNome: string;
  campo: 1 | 2;
  teamId: string;
  teamNome: string;
  avversaria: string;
  campionato: string;
}

interface VoceGrigliaAllenamenti {
  chiave: string;
  tipo: 'allenamento' | 'partita';
  oraInizio: string;
  oraFine: string;
  assegnazioneId?: string;
  associazioni: AssociazioneAllenamentoTeam[];
  partita?: PartitaCasalingaNormalizzata;
}

interface RigaSettimanaLunDom {
  inizioIso: string;
  fineIso: string;
  etichettaIntervallo: string;
  etichettaTitolo: string;
}

interface OffsetTrascinamento {
  x: number;
  y: number;
}

interface StatoDragPopup {
  popup: 'spazi' | 'associa';
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
}

function firmaSquadreSlot(associazioni: AssociazioneAllenamentoTeam[]): string {
  if (associazioni.length === 0) return '';
  return associazioni
    .map((a) => normalizzaTesto(a.teamId || a.teamNome))
    .filter(Boolean)
    .sort()
    .join('|');
}

function formattaDateUtcIso(dataObj: Date): string {
  const anno = dataObj.getUTCFullYear();
  const mese = String(dataObj.getUTCMonth() + 1).padStart(2, '0');
  const giorno = String(dataObj.getUTCDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

function ottieniOggiIsoSicuro(): string {
  try {
    const oggi = ottieniDataOggiIso();
    if (typeof oggi === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(oggi.slice(0, 10))) {
      return oggi.slice(0, 10);
    }
  } catch {
    // ignora errore helper esterno
  }
  return formattaDateUtcIso(new Date());
}

function spostaDataIsoGiorni(dataIso: string, deltaGiorni: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dataIso) ? dataIso : ottieniOggiIsoSicuro();
  const parti = base.split('-').map(Number);
  if (parti.length !== 3 || parti.some(Number.isNaN)) {
    return ottieniOggiIsoSicuro();
  }
  const dataObj = new Date(Date.UTC(parti[0], parti[1] - 1, parti[2] + deltaGiorni));
  return formattaDateUtcIso(dataObj);
}

function calcolaIntervalloSettimanaSicuro(dataRiferimentoIso: string): {
  inizioIso: string;
  fineIso: string;
  valida: boolean;
} {
  const haDataValida =
    typeof dataRiferimentoIso === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(dataRiferimentoIso.slice(0, 10));

  if (!haDataValida) {
    return {
      inizioIso: '',
      fineIso: '',
      valida: false,
    };
  }

  const rif = dataRiferimentoIso.slice(0, 10);

  try {
    const calcolato = calcolaIntervalloSettimanaIso(rif);
    if (
      calcolato &&
      typeof calcolato.inizioIso === 'string' &&
      calcolato.inizioIso.length >= 10 &&
      typeof calcolato.fineIso === 'string' &&
      calcolato.fineIso.length >= 10
    ) {
      return {
        inizioIso: calcolato.inizioIso.slice(0, 10),
        fineIso: calcolato.fineIso.slice(0, 10),
        valida: true,
      };
    }
  } catch {
    // fallback locale lun-dom
  }

  const parti = rif.split('-').map(Number);
  const dataObj = new Date(Date.UTC(parti[0], parti[1] - 1, parti[2]));
  const giornoSettimanaUtc = dataObj.getUTCDay();
  const offsetLunedi = giornoSettimanaUtc === 0 ? -6 : 1 - giornoSettimanaUtc;

  const lunedi = new Date(
    Date.UTC(
      dataObj.getUTCFullYear(),
      dataObj.getUTCMonth(),
      dataObj.getUTCDate() + offsetLunedi
    )
  );
  const domenica = new Date(
    Date.UTC(
      lunedi.getUTCFullYear(),
      lunedi.getUTCMonth(),
      lunedi.getUTCDate() + 6
    )
  );

  return {
    inizioIso: formattaDateUtcIso(lunedi),
    fineIso: formattaDateUtcIso(domenica),
    valida: true,
  };
}

function formattaEtichettaSettimanaCalendario(inizioIso: string): string {
  if (!inizioIso || !/^\d{4}-\d{2}-\d{2}$/.test(inizioIso.slice(0, 10))) {
    return 'Settimana --, ----';
  }
  const [anno, mese, giorno] = inizioIso.slice(0, 10).split('-');
  return `Settimana ${giorno}/${mese}, ${anno}`;
}

function formattaDataItSicura(dataIso: string): string {
  const pulita = typeof dataIso === 'string' ? dataIso.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pulita)) {
    return pulita || '—';
  }
  try {
    const res = formattaDataLocaleIso(pulita);
    if (typeof res === 'string' && res.trim() !== '') {
      return res;
    }
  } catch {
    // fallback locale
  }
  const [anno, mese, giorno] = pulita.split('-');
  return `${giorno}/${mese}/${anno}`;
}

function costruisciRigheSettimaneMese(
  annoMese: number,
  meseZeroBased: number
): RigaSettimanaLunDom[] {
  const primoGiornoMese = new Date(Date.UTC(annoMese, meseZeroBased, 1));
  const ultimoGiornoMese = new Date(Date.UTC(annoMese, meseZeroBased + 1, 0));

  const intervalloPrimo = calcolaIntervalloSettimanaSicuro(
    formattaDateUtcIso(primoGiornoMese)
  );
  const intervalloUltimo = calcolaIntervalloSettimanaSicuro(
    formattaDateUtcIso(ultimoGiornoMese)
  );

  if (!intervalloPrimo.valida || !intervalloUltimo.valida) {
    return [];
  }

  const righe: RigaSettimanaLunDom[] = [];
  let cursoreLunedi = intervalloPrimo.inizioIso;

  while (cursoreLunedi <= intervalloUltimo.inizioIso) {
    const domenicaIso = spostaDataIsoGiorni(cursoreLunedi, 6);
    const [annoL, meseL, giornoL] = cursoreLunedi.split('-');
    const [annoD, meseD, giornoD] = domenicaIso.split('-');

    righe.push({
      inizioIso: cursoreLunedi,
      fineIso: domenicaIso,
      etichettaIntervallo: `lun ${giornoL}/${meseL} – dom ${giornoD}/${meseD}`,
      etichettaTitolo: `${giornoL}/${meseL}/${annoL} – ${giornoD}/${meseD}/${annoD}`,
    });

    cursoreLunedi = spostaDataIsoGiorni(cursoreLunedi, 7);
  }

  return righe;
}

export default function AllenamentiSection({
  listaSquadre,
  listaPalestre,
  assegnazioniPalestre,
  setAssegnazioniPalestre,
  associazioniAllenamenti,
  setAssociazioniAllenamenti,
  partiteCampionato = [],
  caricamentoAllenamenti,
  triggerPopupSpazi,
  triggerPopupAssocia,
  onErrore,
  onSuccesso,
}: AllenamentiSectionProps) {
  const [coloriTeamsRaw, setColoriTeamsRaw] = useState<Record<string, string>>(() => {
    try {
      const salvati = window.localStorage.getItem(CHIAVE_STORAGE_COLORI);
      return salvati ? (JSON.parse(salvati) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const coloriTeams = useMemo(
    () => costruisciMappaColoriUnivoci(listaSquadre, coloriTeamsRaw),
    [listaSquadre, coloriTeamsRaw]
  );

  const [popupSpaziPalestreAperto, setPopupSpaziPalestreAperto] =
    useState<boolean>(false);
  const [popupAssociaTeamAperto, setPopupAssociaTeamAperto] = useState<boolean>(false);
  const [errorePopupAllenamenti, setErrorePopupAllenamenti] = useState<string>('');
  const [mostraTutteAssociazioniNelPopup, setMostraTutteAssociazioniNelPopup] =
    useState<boolean>(false);

  const [offsetPopupSpazi, setOffsetPopupSpazi] = useState<OffsetTrascinamento>({
    x: 0,
    y: 0,
  });
  const [offsetPopupAssocia, setOffsetPopupAssocia] = useState<OffsetTrascinamento>({
    x: 0,
    y: 0,
  });
  const dragPopupRef = useRef<StatoDragPopup | null>(null);

  useEffect(() => {
    function gestisciMouseMove(evento: MouseEvent) {
      const drag = dragPopupRef.current;
      if (!drag) return;
      const dx = evento.clientX - drag.startClientX;
      const dy = evento.clientY - drag.startClientY;
      const prossimo = {
        x: drag.originX + dx,
        y: drag.originY + dy,
      };
      if (drag.popup === 'spazi') {
        setOffsetPopupSpazi(prossimo);
      } else {
        setOffsetPopupAssocia(prossimo);
      }
    }

    function gestisciMouseUp() {
      if (dragPopupRef.current) {
        dragPopupRef.current = null;
        document.body.style.userSelect = '';
      }
    }

    window.addEventListener('mousemove', gestisciMouseMove);
    window.addEventListener('mouseup', gestisciMouseUp);
    return () => {
      window.removeEventListener('mousemove', gestisciMouseMove);
      window.removeEventListener('mouseup', gestisciMouseUp);
      document.body.style.userSelect = '';
    };
  }, []);

  function avviaTrascinamentoPopup(
    popup: 'spazi' | 'associa',
    evento: React.MouseEvent<HTMLDivElement>
  ) {
    if (evento.button !== 0) return;
    const target = evento.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a')) {
      return;
    }
    evento.preventDefault();
    document.body.style.userSelect = 'none';
    const corrente = popup === 'spazi' ? offsetPopupSpazi : offsetPopupAssocia;
    dragPopupRef.current = {
      popup,
      startClientX: evento.clientX,
      startClientY: evento.clientY,
      originX: corrente.x,
      originY: corrente.y,
    };
  }

  const [spazioInModificaId, setSpazioInModificaId] = useState<string | null>(null);
  const [palestraSpazioNome, setPalestraSpazioNome] = useState<string>('');
  const [giornoSpazio, setGiornoSpazio] = useState<string>('lunedi');
  const [oraInizioSpazio, setOraInizioSpazio] = useState<string>('17:00');
  const [oraFineSpazio, setOraFineSpazio] = useState<string>('19:00');
  const [doppioCampoSpazio, setDoppioCampoSpazio] = useState<boolean>(false);
  const [noteSpazio, setNoteSpazio] = useState<string>('');
  const [salvataggioSpazioInCorso, setSalvataggioSpazioInCorso] =
    useState<boolean>(false);

  const [associazioneInModificaId, setAssociazioneInModificaId] = useState<string | null>(
    null
  );
  const [assegnazioneSceltaId, setAssegnazioneSceltaId] = useState<string>('');
  const [oraAssociazione, setOraAssociazione] = useState<string>('');
  const [teamAssociazioneId, setTeamAssociazioneId] = useState<string>('');
  const [campoAssociazione, setCampoAssociazione] = useState<1 | 2>(1);
  const [coloreScelto, setColoreScelto] = useState<string>(
    PALETTE_COLORI_SQUADRE[0].hex
  );
  const [noteAssociazioneTeam, setNoteAssociazioneTeam] = useState<string>('');
  const [salvataggioAssociazioneInCorso, setSalvataggioAssociazioneInCorso] =
    useState<boolean>(false);

  const [modalitaPeriodo, setModalitaPeriodo] =
    useState<ModalitaFiltroPeriodo>('settimana');
  const [settimanaRiferimentoIso, setSettimanaRiferimentoIso] = useState<string>(() =>
    ottieniOggiIsoSicuro()
  );
  const [selettoreSettimanaAperto, setSelettoreSettimanaAperto] =
    useState<boolean>(false);

  const dataBaseMese = useMemo(() => {
    const rif = /^\d{4}-\d{2}-\d{2}$/.test(settimanaRiferimentoIso)
      ? settimanaRiferimentoIso
      : ottieniOggiIsoSicuro();
    const [annoStr, meseStr] = rif.split('-');
    return {
      anno: Number(annoStr) || 2026,
      meseZeroBased: (Number(meseStr) || 12) - 1,
    };
  }, [settimanaRiferimentoIso]);

  const [annoSfogliato, setAnnoSfogliato] = useState<number>(dataBaseMese.anno);
  const [meseSfogliato, setMeseSfogliato] = useState<number>(
    dataBaseMese.meseZeroBased
  );

  const contenitorePopoverRef = useRef<HTMLDivElement | null>(null);

  const [filtroGiornoGriglia, setFiltroGiornoGriglia] = useState<string>('tutti');
  const [filtroTeamGriglia, setFiltroTeamGriglia] = useState<string>('tutti');
  const [filtroAttivitaGriglia, setFiltroAttivitaGriglia] =
    useState<FiltroAttivitaGriglia>('tutti');

  const intervalloSettimanaSicuro = useMemo(
    () => calcolaIntervalloSettimanaSicuro(settimanaRiferimentoIso),
    [settimanaRiferimentoIso]
  );

  const etichettaSettimanaSelezionata = useMemo(
    () =>
      formattaEtichettaSettimanaCalendario(
        intervalloSettimanaSicuro.valida ? intervalloSettimanaSicuro.inizioIso : ''
      ),
    [intervalloSettimanaSicuro]
  );

  const righeSettimaneMese = useMemo(
    () => costruisciRigheSettimaneMese(annoSfogliato, meseSfogliato),
    [annoSfogliato, meseSfogliato]
  );

  const etichettaMeseSfogliato = useMemo(() => {
    const dataMese = new Date(Date.UTC(annoSfogliato, meseSfogliato, 1));
    return new Intl.DateTimeFormat('it-IT', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dataMese);
  }, [annoSfogliato, meseSfogliato]);

  useEffect(() => {
    if (!selettoreSettimanaAperto) return;
    function gestisciClickEsterno(evento: MouseEvent) {
      if (
        contenitorePopoverRef.current &&
        !contenitorePopoverRef.current.contains(evento.target as Node)
      ) {
        setSelettoreSettimanaAperto(false);
      }
    }
    document.addEventListener('mousedown', gestisciClickEsterno);
    return () => document.removeEventListener('mousedown', gestisciClickEsterno);
  }, [selettoreSettimanaAperto]);

  function apriSelettoreSettimana() {
    const rif = /^\d{4}-\d{2}-\d{2}$/.test(settimanaRiferimentoIso)
      ? settimanaRiferimentoIso
      : ottieniOggiIsoSicuro();
    const [annoStr, meseStr] = rif.split('-');
    setAnnoSfogliato(Number(annoStr) || 2026);
    setMeseSfogliato((Number(meseStr) || 12) - 1);
    setSelettoreSettimanaAperto((prev) => !prev);
  }

  function spostaMeseSfogliato(deltaMesi: number) {
    const nuovaData = new Date(Date.UTC(annoSfogliato, meseSfogliato + deltaMesi, 1));
    setAnnoSfogliato(nuovaData.getUTCFullYear());
    setMeseSfogliato(nuovaData.getUTCMonth());
  }

  function selezionaSettimanaDaRiga(lunediIso: string) {
    setSettimanaRiferimentoIso(lunediIso);
    setSelettoreSettimanaAperto(false);
  }

  useEffect(() => {
    try {
      window.localStorage.setItem(CHIAVE_STORAGE_COLORI, JSON.stringify(coloriTeams));
    } catch {
      // ignora errori storage
    }
  }, [coloriTeams]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_ASSOCIAZIONI,
        JSON.stringify(associazioniAllenamenti)
      );
    } catch {
      // ignora errori storage
    }
  }, [associazioniAllenamenti]);

  useEffect(() => {
    if (triggerPopupSpazi > 0) {
      apriPopupSpaziPalestre();
    }
  }, [triggerPopupSpazi]);

  useEffect(() => {
    if (triggerPopupAssocia > 0) {
      apriPopupAssociaTeam();
    }
  }, [triggerPopupAssocia]);

  async function caricaAssegnazioniPalestreBollate() {
    const { data, error } = await supabase.from('Palestre_bollate').select('*');
    if (error) {
      onErrore(`Errore caricamento Palestre_bollate: ${error.message}`);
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

  async function caricaAssociazioniAllenamentiDb(
    fallbackAssociazioni?: AssociazioneAllenamentoTeam[]
  ) {
    const { data, error } = await supabase.from('allenamenti_teams').select('*');
    if (error) {
      if (fallbackAssociazioni) {
        setAssociazioniAllenamenti(fallbackAssociazioni);
      }
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    if (righe.length === 0 && fallbackAssociazioni && fallbackAssociazioni.length > 0) {
      setAssociazioniAllenamenti(fallbackAssociazioni);
      return;
    }

    const mappate: AssociazioneAllenamentoTeam[] = righe
      .map((riga, idx) => {
        const campoVal: 1 | 2 = Number(riga.campo ?? 1) === 2 ? 2 : 1;
        const oraInizioEsatta = formattaOrario(
          estraiCampoTesto(riga, ['oraSlot', 'ora_slot', 'ora_inizio', 'ora', 'orario'])
        );
        const oraFineEsatta = formattaOrario(
          estraiCampoTesto(riga, ['oraFineSlot', 'ora_fine_slot', 'ora_fine', 'fine'])
        );
        const rawColore = estraiCampoTesto(riga, [
          'colorePastello',
          'colore_pastello',
          'coloreTeam',
          'colore',
          'color',
        ]);
        const coloreValido =
          normalizzaColorePalette(rawColore) ??
          PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex;

        const assegnazioneIdVal = estraiCampoTesto(riga, [
          'assegnazioneId',
          'assegnazione_id',
        ]);
        const teamIdVal = estraiCampoTesto(riga, ['teamId', 'team_id']);
        let teamNomeVal = estraiCampoTesto(riga, [
          'teamNome',
          'team_nome',
          'squadra',
          'team',
        ]);

        if (!teamNomeVal && teamIdVal) {
          const sqMatch = listaSquadre.find((s) => s.id === teamIdVal);
          if (sqMatch) teamNomeVal = sqMatch.name;
        }

        return {
          id: String(riga.id ?? `assoc-db-${idx}`),
          assegnazioneId: assegnazioneIdVal,
          oraSlot: oraInizioEsatta,
          oraFineSlot: oraFineEsatta || undefined,
          campo: campoVal,
          teamId: teamIdVal,
          teamNome: teamNomeVal,
          coloreTeam: coloreValido,
          noteAllenamento: estraiCampoTesto(riga, ['note']),
        };
      })
      .filter((item) => item.assegnazioneId !== '' && item.teamNome !== '');

    if (mappate.length === 0 && fallbackAssociazioni && fallbackAssociazioni.length > 0) {
      setAssociazioniAllenamenti(fallbackAssociazioni);
      return;
    }

    setAssociazioniAllenamenti(mappate);
  }

  function ottieniColoreTeam(
    teamId: string,
    indiceFallback = 0,
    teamNomeFallback = ''
  ): string {
    if (teamId && coloriTeams[teamId]) {
      return coloriTeams[teamId];
    }
    if (teamNomeFallback) {
      const sqMatch = listaSquadre.find(
        (sq) => normalizzaTesto(sq.name) === normalizzaTesto(teamNomeFallback)
      );
      if (sqMatch && coloriTeams[sqMatch.id]) {
        return coloriTeams[sqMatch.id];
      }
    }
    return PALETTE_COLORI_SQUADRE[indiceFallback % PALETTE_COLORI_SQUADRE.length].hex;
  }

  function applicaColoreASquadra(teamId: string, nuovoColoreHex: string) {
    setColoreScelto(nuovoColoreHex);
    if (!teamId) return;

    const aggiornati: Record<string, string> = { ...coloriTeamsRaw };
    const colorePrecedenteDellaSquadra = coloriTeams[teamId];

    const altraSquadraId = Object.keys(coloriTeams).find(
      (altroId) =>
        altroId !== teamId &&
        coloriTeams[altroId]?.toLowerCase() === nuovoColoreHex.toLowerCase()
    );

    aggiornati[teamId] = nuovoColoreHex;

    if (altraSquadraId) {
      if (
        colorePrecedenteDellaSquadra &&
        colorePrecedenteDellaSquadra.toLowerCase() !== nuovoColoreHex.toLowerCase()
      ) {
        aggiornati[altraSquadraId] = colorePrecedenteDellaSquadra;
      } else {
        const usati = new Set(
          Object.entries(aggiornati)
            .filter(([id]) => id !== altraSquadraId)
            .map(([, hex]) => hex.toLowerCase())
        );
        const libero = PALETTE_COLORI_SQUADRE.find(
          (c) => !usati.has(c.hex.toLowerCase())
        );
        if (libero) {
          aggiornati[altraSquadraId] = libero.hex;
        }
      }
    }

    const univoci = costruisciMappaColoriUnivoci(listaSquadre, aggiornati);
    setColoriTeamsRaw(univoci);

    setAssociazioniAllenamenti((prevAssoc) =>
      prevAssoc.map((item) => ({
        ...item,
        coloreTeam: univoci[item.teamId] ?? item.coloreTeam,
      }))
    );
  }

  function riassegnaTuttiColoriUnivoci() {
    const puliti = costruisciMappaColoriUnivoci(listaSquadre, {});
    setColoriTeamsRaw(puliti);
    setAssociazioniAllenamenti((prevAssoc) =>
      prevAssoc.map((item) => ({
        ...item,
        coloreTeam: puliti[item.teamId] ?? item.coloreTeam,
      }))
    );
    if (teamAssociazioneId && puliti[teamAssociazioneId]) {
      setColoreScelto(puliti[teamAssociazioneId]);
    }
    onSuccesso('Colori riassegnati in modo univoco (1 colore per squadra).');
  }

  const mappaColoreSquadreAssegnate = useMemo(() => {
    const mappa = new Map<string, OpzioneEntita[]>();
    listaSquadre.forEach((sq, idx) => {
      const colore = ottieniColoreTeam(sq.id, idx, sq.name).toLowerCase();
      const elenco = mappa.get(colore) ?? [];
      elenco.push(sq);
      mappa.set(colore, elenco);
    });
    return mappa;
  }, [listaSquadre, coloriTeams]);

  function resettaFormSpazio() {
    setSpazioInModificaId(null);
    setPalestraSpazioNome('');
    setGiornoSpazio('lunedi');
    setOraInizioSpazio('17:00');
    setOraFineSpazio('19:00');
    setDoppioCampoSpazio(false);
    setNoteSpazio('');
  }

  function iniziaModificaSpazio(spazio: AssegnazioneSpazioPalestra) {
    setErrorePopupAllenamenti('');
    setSpazioInModificaId(spazio.id);
    setPalestraSpazioNome(spazio.palestraNome);
    setGiornoSpazio(normalizzaGiornoSettimana(spazio.giorno) || 'lunedi');
    setOraInizioSpazio(spazio.oraInizio);
    setOraFineSpazio(spazio.oraFine);
    setDoppioCampoSpazio(Boolean(spazio.doppioCampo));
    setNoteSpazio(spazio.note ?? '');
  }

  function apriPopupSpaziPalestre() {
    setErrorePopupAllenamenti('');
    resettaFormSpazio();
    setPopupSpaziPalestreAperto(true);
  }

  function iniziaModificaAssociazione(assocItem: AssociazioneAllenamentoTeam) {
    setErrorePopupAllenamenti('');
    setMostraTutteAssociazioniNelPopup(false);
    setAssociazioneInModificaId(assocItem.id);
    setAssegnazioneSceltaId(assocItem.assegnazioneId);
    setOraAssociazione(assocItem.oraSlot);
    setCampoAssociazione(assocItem.campo === 2 ? 2 : 1);

    const squadraMatch =
      listaSquadre.find((s) => s.id === assocItem.teamId) ??
      listaSquadre.find(
        (s) => normalizzaTesto(s.name) === normalizzaTesto(assocItem.teamNome)
      );
    const idSquadraEffettivo = squadraMatch?.id ?? assocItem.teamId;
    setTeamAssociazioneId(idSquadraEffettivo);
    setNoteAssociazioneTeam(assocItem.noteAllenamento ?? '');

    const coloreAttuale =
      ottieniColoreTeam(idSquadraEffettivo, 0, assocItem.teamNome) ||
      assocItem.coloreTeam ||
      PALETTE_COLORI_SQUADRE[0].hex;
    setColoreScelto(coloreAttuale);
  }

  function apriPopupAssociaTeam(
    assegnazionePreselezionataId?: string,
    campoPreselezionato?: 1 | 2,
    oraPreselezionata?: string,
    assocDaModificare?: AssociazioneAllenamentoTeam
  ) {
    setErrorePopupAllenamenti('');

    if (assocDaModificare) {
      iniziaModificaAssociazione(assocDaModificare);
      setPopupAssociaTeamAperto(true);
      return;
    }

    setMostraTutteAssociazioniNelPopup(false);
    setAssociazioneInModificaId(null);
    setNoteAssociazioneTeam('');
    const primaAssegnazioneId = assegnazioniPalestre[0]?.id ?? '';
    const assegnazioneTargetId =
      assegnazionePreselezionataId || assegnazioneSceltaId || primaAssegnazioneId;
    setAssegnazioneSceltaId(assegnazioneTargetId);

    const spazioTarget = assegnazioniPalestre.find(
      (s) => s.id === assegnazioneTargetId
    );
    if (campoPreselezionato) {
      setCampoAssociazione(campoPreselezionato);
    } else if (!spazioTarget?.doppioCampo) {
      setCampoAssociazione(1);
    }

    const slotsSpazio = spazioTarget ? estraiSlotOrariSpazio(spazioTarget) : [];
    const oreDisponibili = slotsSpazio.map((s) => s.oraInizioSlot);
    if (oraPreselezionata && oreDisponibili.includes(oraPreselezionata)) {
      setOraAssociazione(oraPreselezionata);
    } else if (!oreDisponibili.includes(oraAssociazione)) {
      setOraAssociazione(oreDisponibili[0] ?? '');
    }

    const primoTeamId = teamAssociazioneId || listaSquadre[0]?.id || '';
    setTeamAssociazioneId(primoTeamId);
    if (primoTeamId) {
      setColoreScelto(ottieniColoreTeam(primoTeamId));
    }
    setPopupAssociaTeamAperto(true);
  }

  async function gestisciSalvaSpazioPalestraBollate(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErrorePopupAllenamenti('');
    onSuccesso('');

    const nomePalestraPulito = palestraSpazioNome.trim();
    const giornoPulito = normalizzaGiornoSettimana(giornoSpazio);
    const inizioPulito = formattaOrario(oraInizioSpazio);
    const finePulito = formattaOrario(oraFineSpazio);
    const notePulite = noteSpazio.trim();

    if (!nomePalestraPulito) {
      setErrorePopupAllenamenti('Seleziona o inserisci il nome della palestra.');
      return;
    }

    if (!giornoPulito) {
      setErrorePopupAllenamenti('Seleziona il giorno della settimana.');
      return;
    }

    if (!orarioHhMmValido(inizioPulito) || !orarioHhMmValido(finePulito)) {
      setErrorePopupAllenamenti('Inserisci orari validi nel formato hh:mm (es. 19:30).');
      return;
    }

    const minutiInizio = orarioInMinuti(inizioPulito);
    const minutiFine = orarioInMinuti(finePulito);

    if (minutiFine <= minutiInizio) {
      setErrorePopupAllenamenti(
        'L’ora di fine deve essere maggiore dell’ora di inizio.'
      );
      return;
    }

    setSalvataggioSpazioInCorso(true);

    if (spazioInModificaId) {
      const { error } = await supabase
        .from('Palestre_bollate')
        .update({
          palestra: nomePalestraPulito,
          giorno: giornoPulito,
          oraInizio: inizioPulito,
          oraFine: finePulito,
          doppioCampo: doppioCampoSpazio,
          note: notePulite || null,
        })
        .eq('id', spazioInModificaId);

      setSalvataggioSpazioInCorso(false);

      if (error) {
        setErrorePopupAllenamenti(
          `Errore aggiornamento in Palestre_bollate: ${error.message}`
        );
        return;
      }

      const idAggiornato = spazioInModificaId;
      resettaFormSpazio();
      onSuccesso(
        `Spazio aggiornato in ${nomePalestraPulito} (${giornoPulito} ${inizioPulito}–${finePulito}${
          doppioCampoSpazio ? ' · Doppio campo' : ''
        }).`
      );
      await caricaAssegnazioniPalestreBollate();
      setAssegnazioneSceltaId(idAggiornato);
      setOraAssociazione(inizioPulito);
      return;
    }

    const { data, error } = await supabase
      .from('Palestre_bollate')
      .insert([
        {
          palestra: nomePalestraPulito,
          giorno: giornoPulito,
          oraInizio: inizioPulito,
          oraFine: finePulito,
          doppioCampo: doppioCampoSpazio,
          note: notePulite || null,
        },
      ])
      .select()
      .single();
    setSalvataggioSpazioInCorso(false);

    if (error) {
      setErrorePopupAllenamenti(`Errore salvataggio in Palestre_bollate: ${error.message}`);
      return;
    }

    const nuovoId = data?.id ? String(data.id) : `spazio-${Date.now()}`;
    resettaFormSpazio();
    onSuccesso(
      `Spazio assegnato in ${nomePalestraPulito} (${giornoPulito} ${inizioPulito}–${finePulito}${
        doppioCampoSpazio ? ' · Doppio campo' : ''
      }).`
    );
    await caricaAssegnazioniPalestreBollate();
    setAssegnazioneSceltaId(nuovoId);
    setOraAssociazione(inizioPulito);
  }

  async function gestisciToggleDoppioCampoSpazio(spazio: AssegnazioneSpazioPalestra) {
    setErrorePopupAllenamenti('');
    const nuovoValore = !spazio.doppioCampo;
    const { error } = await supabase
      .from('Palestre_bollate')
      .update({ doppioCampo: nuovoValore })
      .eq('id', spazio.id);

    if (error) {
      setErrorePopupAllenamenti(`Errore aggiornamento doppio campo: ${error.message}`);
      return;
    }

    if (spazioInModificaId === spazio.id) {
      setDoppioCampoSpazio(nuovoValore);
    }

    await caricaAssegnazioniPalestreBollate();
  }

  async function gestisciEliminaSpazioPalestraBollate(idSpazio: string) {
    setErrorePopupAllenamenti('');
    const { error } = await supabase
      .from('Palestre_bollate')
      .delete()
      .eq('id', idSpazio);

    if (error) {
      setErrorePopupAllenamenti(`Errore rimozione spazio: ${error.message}`);
      return;
    }

    if (spazioInModificaId === idSpazio) {
      resettaFormSpazio();
    }

    setAssociazioniAllenamenti((precedenti) =>
      precedenti.filter((item) => item.assegnazioneId !== idSpazio)
    );
    await caricaAssegnazioniPalestreBollate();
  }

  const slotAssegnazioneSelezionata = useMemo(() => {
    const spazio = assegnazioniPalestre.find(
      (item) => item.id === assegnazioneSceltaId
    );
    return spazio ? estraiSlotOrariSpazio(spazio) : [];
  }, [assegnazioniPalestre, assegnazioneSceltaId]);

  async function gestisciSalvaAssociazioneTeam(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErrorePopupAllenamenti('');
    onSuccesso('');

    const assegnazioneScelta = assegnazioniPalestre.find(
      (item) => item.id === assegnazioneSceltaId
    );
    const squadraScelta = listaSquadre.find((item) => item.id === teamAssociazioneId);

    if (!assegnazioneScelta) {
      const msg = 'Seleziona una assegnazione di spazio da Palestre_bollate.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    const slotsDisponibili = estraiSlotOrariSpazio(assegnazioneScelta);
    const slotScelto =
      slotsDisponibili.find((s) => s.oraInizioSlot === oraAssociazione) ??
      slotsDisponibili[0];

    if (!slotScelto) {
      const msg = 'Nessuna fascia oraria valida disponibile per questo spazio.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    if (!squadraScelta) {
      const msg = 'Seleziona una squadra valida.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    const assegnazioneUuid = normalizzaUuidNullable(assegnazioneScelta.id);
    const teamUuid = normalizzaUuidNullable(squadraScelta.id);

    if (!assegnazioneUuid || !teamUuid) {
      const msg =
        'Impossibile salvare su allenamenti_teams: assegnazioneId o teamId non è un UUID valido.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    const campoEffettivo: 1 | 2 = assegnazioneScelta.doppioCampo ? campoAssociazione : 1;
    const coloreEffettivo = ottieniColoreTeam(squadraScelta.id);
    const oraEffettiva = slotScelto.oraInizioSlot;
    const fineOraEffettiva = slotScelto.oraFineSlot;

    setSalvataggioAssociazioneInCorso(true);

    const idCalcolato = `assoc-${assegnazioneUuid}-${oraEffettiva.replace(
      ':',
      ''
    )}-c${campoEffettivo}-${teamUuid}`;

    const elementoInModifica = associazioneInModificaId
      ? associazioniAllenamenti.find((item) => item.id === associazioneInModificaId)
      : undefined;

    const idDaSalvare =
      elementoInModifica?.id && !elementoInModifica.id.startsWith('assoc-db-')
        ? elementoInModifica.id
        : idCalcolato;

    if (elementoInModifica && elementoInModifica.id !== idDaSalvare) {
      const { error: deleteErr } = await supabase
        .from('allenamenti_teams')
        .delete()
        .eq('id', elementoInModifica.id);

      if (deleteErr) {
        setSalvataggioAssociazioneInCorso(false);
        const msg = `Errore rimozione associazione precedente: ${deleteErr.message}`;
        setErrorePopupAllenamenti(msg);
        onErrore(msg);
        return;
      }
    }

    const oraAdessoIso = new Date().toISOString();

    const payloadCamelBase = {
      id: idDaSalvare,
      assegnazioneId: assegnazioneUuid,
      teamId: teamUuid,
      teamNome: squadraScelta.name,
      colorePastello: coloreEffettivo,
      note: noteAssociazioneTeam.trim() || null,
      campo: campoEffettivo,
      oraSlot: oraEffettiva,
      oraFineSlot: fineOraEffettiva,
    };

    const payloadCamelConCreatedAt = {
      ...payloadCamelBase,
      createdAt: oraAdessoIso,
    };

    let resDb = await supabase
      .from('allenamenti_teams')
      .upsert([payloadCamelBase], { onConflict: 'id' })
      .select();

    if (resDb.error && resDb.error.message.toLowerCase().includes('createdat')) {
      resDb = await supabase
        .from('allenamenti_teams')
        .upsert([payloadCamelConCreatedAt], { onConflict: 'id' })
        .select();
    }

    setSalvataggioAssociazioneInCorso(false);

    if (resDb.error) {
      console.error('Errore salvataggio allenamenti_teams:', resDb.error);
      const msg = `Commit fallito su allenamenti_teams: ${resDb.error.message}${
        resDb.error.details ? ` (${resDb.error.details})` : ''
      }${resDb.error.hint ? ` — hint: ${resDb.error.hint}` : ''}`;
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    const rigaSalvata =
      Array.isArray(resDb.data) && resDb.data[0]
        ? (resDb.data[0] as Record<string, unknown>)
        : null;

    const nuovaAssociazione: AssociazioneAllenamentoTeam = {
      id: String(rigaSalvata?.id ?? idDaSalvare),
      assegnazioneId: assegnazioneUuid,
      oraSlot: oraEffettiva,
      oraFineSlot: fineOraEffettiva,
      teamId: teamUuid,
      teamNome: squadraScelta.name,
      campo: campoEffettivo,
      coloreTeam: coloreEffettivo,
      noteAllenamento: noteAssociazioneTeam.trim(),
    };

    const etichettaCampo = assegnazioneScelta.doppioCampo
      ? ` · Campo ${campoEffettivo}`
      : '';

    const associazioniAggiornateLocali: AssociazioneAllenamentoTeam[] = (() => {
      const senzaVecchie = associazioniAllenamenti.filter((item) => {
        if (item.id === nuovaAssociazione.id) return false;
        if (elementoInModifica && item.id === elementoInModifica.id) return false;
        return !(
          item.assegnazioneId === assegnazioneUuid &&
          item.oraSlot === oraEffettiva &&
          item.campo === campoEffettivo &&
          item.teamId === teamUuid
        );
      });

      const aggiornateConColore = senzaVecchie.map((item) => ({
        ...item,
        coloreTeam: coloriTeams[item.teamId] ?? item.coloreTeam,
      }));
      return [...aggiornateConColore, nuovaAssociazione];
    })();

    setAssociazioniAllenamenti(associazioniAggiornateLocali);
    setAssociazioneInModificaId(null);
    setNoteAssociazioneTeam('');
    onSuccesso(
      `Salvato su DB: ${squadraScelta.name} (${oraEffettiva}–${fineOraEffettiva} · ${assegnazioneScelta.palestraNome}${etichettaCampo}, ${assegnazioneScelta.giorno}).`
    );
    await caricaAssociazioniAllenamentiDb(associazioniAggiornateLocali);
  }

  async function gestisciRimuoviAssociazione(idAssociazione: string) {
    setErrorePopupAllenamenti('');
    onSuccesso('');
    const { error } = await supabase
      .from('allenamenti_teams')
      .delete()
      .eq('id', idAssociazione);

    if (error) {
      const msg = `Errore rimozione su database (allenamenti_teams): ${error.message}`;
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    if (associazioneInModificaId === idAssociazione) {
      setAssociazioneInModificaId(null);
      setNoteAssociazioneTeam('');
    }

    setAssociazioniAllenamenti((precedenti) =>
      precedenti.filter((item) => item.id !== idAssociazione)
    );
    onSuccesso('Associazione rimossa dal database.');
  }

  const associazioniFiltratePopup = useMemo(() => {
    if (mostraTutteAssociazioniNelPopup || !teamAssociazioneId) {
      return associazioniAllenamenti;
    }
    const squadraSelezionata = listaSquadre.find((s) => s.id === teamAssociazioneId);
    const nomeSquadraNorm = squadraSelezionata
      ? normalizzaTesto(squadraSelezionata.name)
      : '';

    return associazioniAllenamenti.filter((assocItem) => {
      if (assocItem.teamId && assocItem.teamId === teamAssociazioneId) {
        return true;
      }
      if (nomeSquadraNorm && normalizzaTesto(assocItem.teamNome) === nomeSquadraNorm) {
        return true;
      }
      return false;
    });
  }, [
    associazioniAllenamenti,
    mostraTutteAssociazioniNelPopup,
    teamAssociazioneId,
    listaSquadre,
  ]);

  const nomeSquadraSelezionataPopup = useMemo(() => {
    if (!teamAssociazioneId) return '';
    return listaSquadre.find((s) => s.id === teamAssociazioneId)?.name ?? '';
  }, [listaSquadre, teamAssociazioneId]);

  const gruppiPalestreGriglia = useMemo<ColonnaPalestraGruppo[]>(() => {
    const mappaPalestre = new Map<
      string,
      { palestraNome: string; doppioCampo: boolean }
    >();

    assegnazioniPalestre.forEach((spazio) => {
      const chiave = normalizzaTesto(spazio.palestraNome);
      const esistente = mappaPalestre.get(chiave);
      if (!esistente) {
        mappaPalestre.set(chiave, {
          palestraNome: spazio.palestraNome,
          doppioCampo: spazio.doppioCampo,
        });
      } else if (spazio.doppioCampo) {
        mappaPalestre.set(chiave, {
          palestraNome: esistente.palestraNome,
          doppioCampo: true,
        });
      }
    });

    return Array.from(mappaPalestre.entries())
      .map(([chiavePalestra, info]) => ({
        chiavePalestra,
        palestraNome: info.palestraNome,
        doppioCampo: info.doppioCampo,
      }))
      .sort((a, b) => a.palestraNome.localeCompare(b.palestraNome, 'it'));
  }, [assegnazioniPalestre]);

  const sottocolonneCampiGriglia = useMemo<SottocolonnaCampo[]>(() => {
    const elenco: SottocolonnaCampo[] = [];
    gruppiPalestreGriglia.forEach((gruppo) => {
      if (gruppo.doppioCampo) {
        elenco.push({
          chiaveColonna: `${gruppo.chiavePalestra}__c1`,
          chiavePalestra: gruppo.chiavePalestra,
          palestraNome: gruppo.palestraNome,
          doppioCampo: true,
          numeroCampo: 1,
          etichettaCampo: 'Campo 1',
        });
        elenco.push({
          chiaveColonna: `${gruppo.chiavePalestra}__c2`,
          chiavePalestra: gruppo.chiavePalestra,
          palestraNome: gruppo.palestraNome,
          doppioCampo: true,
          numeroCampo: 2,
          etichettaCampo: 'Campo 2',
        });
      } else {
        elenco.push({
          chiaveColonna: `${gruppo.chiavePalestra}__c1`,
          chiavePalestra: gruppo.chiavePalestra,
          palestraNome: gruppo.palestraNome,
          doppioCampo: false,
          numeroCampo: 1,
          etichettaCampo: 'Campo unico',
        });
      }
    });
    return elenco;
  }, [gruppiPalestreGriglia]);

  const righeGiorniGriglia = useMemo<string[]>(() => {
    if (filtroGiornoGriglia !== 'tutti') {
      return [filtroGiornoGriglia];
    }
    return GIORNI_ALLENAMENTO_ORDINATI;
  }, [filtroGiornoGriglia]);

  const partiteCasalingheSettimana = useMemo<PartitaCasalingaNormalizzata[]>(() => {
    const chiaviPalestreGriglia = new Set(
      gruppiPalestreGriglia.map((g) => g.chiavePalestra)
    );

    const risultati: PartitaCasalingaNormalizzata[] = [];

    (partiteCampionato ?? []).forEach((garaRaw, idx) => {
      if (!garaRaw || typeof garaRaw !== 'object') return;
      const gara = garaRaw as Record<string, unknown>;

      const statoCasa = normalizzaTesto(String(gara.casa ?? ''));
      const casaOspiteTesto = normalizzaTesto(
        estraiCampoTesto(gara, [
          'casaOspite',
          'casa_ospite',
          'luogo',
          'sede',
          'tipoGara',
        ])
      );
      const isTrasfertaFlag = estraiBooleano(
        gara.trasferta ?? gara.isTrasferta ?? gara.away ?? false
      );
      if (
        isTrasfertaFlag ||
        statoCasa === 'trasferta' ||
        casaOspiteTesto.includes('trasferta') ||
        casaOspiteTesto.includes('ospite') ||
        casaOspiteTesto.includes('away')
      ) {
        return;
      }

      let dataIso = estraiCampoTesto(gara, [
        'dataIso',
        'data_iso',
        'dataGara',
        'data_gara',
        'data',
        'date',
      ]).slice(0, 10);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
        const dataGgMm = normalizzaDataGgMmAaaa(dataIso);
        dataIso = dataGgMmAaaaValida(dataGgMm) ? dataGgMmAaaaInIso(dataGgMm) : '';
      }

      if (!dataIso) return;
      if (
        modalitaPeriodo === 'settimana' &&
        intervalloSettimanaSicuro.valida &&
        (dataIso < intervalloSettimanaSicuro.inizioIso ||
          dataIso > intervalloSettimanaSicuro.fineIso)
      ) {
        return;
      }

      const palestraNome = estraiCampoTesto(gara, [
        'palestra',
        'palestraNome',
        'palestra_nome',
        'nomePalestra',
        'impianto',
        'campoGara',
      ]);
      const chiavePalestra = normalizzaTesto(palestraNome);
      if (!chiavePalestra) {
        return;
      }

      if (chiaviPalestreGriglia.size > 0) {
        const corrispondeColonna = Array.from(chiaviPalestreGriglia).some(
          (chiaveCol) =>
            chiaveCol === chiavePalestra ||
            chiaveCol.includes(chiavePalestra) ||
            chiavePalestra.includes(chiaveCol)
        );
        if (!corrispondeColonna) {
          return;
        }
      }

      const giornoEsplicito = normalizzaGiornoSettimana(
        estraiCampoTesto(gara, [
          'giorno',
          'giornoSettimana',
          'giorno_settimana',
          'day',
        ])
      );
      const giornoCalcolato = normalizzaGiornoSettimana(
        calcolaGiornoSettimana(dataIso)
      );
      const giorno = giornoEsplicito || giornoCalcolato;
      if (!giorno) return;

      const oraInizioRaw = estraiCampoTesto(gara, [
        'ora',
        'orario',
        'oraInizio',
        'ora_inizio',
        'orarioInizio',
        'time',
      ]);
      const oraInizio = formattaOrario(oraInizioRaw);
      if (!orarioHhMmValido(oraInizio)) return;

      const minutiInizio = orarioInMinuti(oraInizio);
      const oraFine = minutiInOrario(minutiInizio + 120);

      const teamIdRaw = estraiCampoTesto(gara, [
        'teamId',
        'team_id',
        'squadraCasaId',
        'squadra_casa_id',
        'squadraId',
        'squadra_id',
      ]);
      const teamNomeRaw = estraiCampoTesto(gara, [
        'squadraCasa',
        'squadra_casa',
        'teamNome',
        'team_nome',
        'squadra',
        'team',
        'homeTeam',
      ]);

      const squadraTrovata = listaSquadre.find(
        (sq) =>
          (teamIdRaw && sq.id === teamIdRaw) ||
          (teamNomeRaw && normalizzaTesto(sq.name) === normalizzaTesto(teamNomeRaw))
      );

      const teamId = squadraTrovata?.id ?? teamIdRaw;
      const teamNome = squadraTrovata?.name ?? teamNomeRaw;

      if (filtroTeamGriglia !== 'tutti') {
        const matchFiltroId = teamId && teamId === filtroTeamGriglia;
        const squadraFiltro = listaSquadre.find((s) => s.id === filtroTeamGriglia);
        const matchFiltroNome =
          squadraFiltro &&
          teamNome &&
          normalizzaTesto(squadraFiltro.name) === normalizzaTesto(teamNome);
        if (!matchFiltroId && !matchFiltroNome) {
          return;
        }
      }

      const campoNumRaw = Number(
        gara.campoNumero ?? gara.campo_numero ?? gara.numeroCampo ?? gara.campo ?? 1
      );
      const campo: 1 | 2 = campoNumRaw === 2 ? 2 : 1;

      const avversaria = estraiCampoTesto(gara, [
        'squadraOspite',
        'squadra_ospite',
        'avversaria',
        'avversario',
        'ospite',
        'awayTeam',
      ]);

      const campionato = estraiCampoTesto(gara, [
        'campionato',
        'categoria',
        'girone',
        'competizione',
        'torneo',
      ]);

      risultati.push({
        id: String(gara.id ?? `partita-${dataIso}-${oraInizio}-${idx}`),
        dataIso,
        giorno,
        oraInizio,
        oraFine,
        palestraNome,
        campo,
        teamId,
        teamNome: teamNome || 'Partita casalinga',
        avversaria,
        campionato,
      });
    });

    return risultati.sort((a, b) => {
      if (a.dataIso !== b.dataIso) return a.dataIso.localeCompare(b.dataIso);
      return orarioInMinuti(a.oraInizio) - orarioInMinuti(b.oraInizio);
    });
  }, [
    partiteCampionato,
    gruppiPalestreGriglia,
    modalitaPeriodo,
    intervalloSettimanaSicuro,
    listaSquadre,
    filtroTeamGriglia,
  ]);

  const mappaVociGiornoColonna = useMemo(() => {
    const mappa = new Map<string, VoceGrigliaAllenamenti[]>();

    righeGiorniGriglia.forEach((giornoItem) => {
      sottocolonneCampiGriglia.forEach((col) => {
        const spaziMatch = assegnazioniPalestre.filter(
          (spazio) =>
            normalizzaGiornoSettimana(spazio.giorno) === giornoItem &&
            normalizzaTesto(spazio.palestraNome) === col.chiavePalestra &&
            (col.numeroCampo === 1 || spazio.doppioCampo)
        );

        const slotMap = new Map<
          string,
          {
            oraInizioSlot: string;
            oraFineSlot: string;
            assegnazioneId: string;
            associazioni: AssociazioneAllenamentoTeam[];
          }
        >();

        spaziMatch.forEach((spazio) => {
          estraiSlotOrariSpazio(spazio).forEach((slotOrario) => {
            const chiaveSlot = `${slotOrario.oraInizioSlot}-${slotOrario.oraFineSlot}`;
            const assocSlot = associazioniAllenamenti.filter((assoc) => {
              if (assoc.assegnazioneId !== spazio.id) return false;
              const campoAssoc = assoc.campo === 2 ? 2 : 1;
              if (campoAssoc !== col.numeroCampo) return false;
              if (assoc.oraSlot && assoc.oraSlot !== slotOrario.oraInizioSlot) {
                return false;
              }
              if (filtroTeamGriglia !== 'tutti' && assoc.teamId !== filtroTeamGriglia) {
                return false;
              }
              return true;
            });

            const esistente = slotMap.get(chiaveSlot);
            if (!esistente) {
              slotMap.set(chiaveSlot, {
                oraInizioSlot: slotOrario.oraInizioSlot,
                oraFineSlot: slotOrario.oraFineSlot,
                assegnazioneId: spazio.id,
                associazioni: assocSlot,
              });
            } else {
              const idPresenti = new Set(esistente.associazioni.map((a) => a.id));
              const unite = [...esistente.associazioni];
              assocSlot.forEach((a) => {
                if (!idPresenti.has(a.id)) {
                  unite.push(a);
                }
              });
              slotMap.set(chiaveSlot, {
                oraInizioSlot: esistente.oraInizioSlot,
                oraFineSlot: esistente.oraFineSlot,
                assegnazioneId: esistente.assegnazioneId,
                associazioni: unite,
              });
            }
          });
        });

        const slotsOrdinati = Array.from(slotMap.values()).sort(
          (a, b) => orarioInMinuti(a.oraInizioSlot) - orarioInMinuti(b.oraInizioSlot)
        );

        const accorpati: {
          oraInizioSlot: string;
          oraFineSlot: string;
          assegnazioneId: string;
          associazioni: AssociazioneAllenamentoTeam[];
        }[] = [];

        slotsOrdinati.forEach((slotCorrente) => {
          const ultimo = accorpati[accorpati.length - 1];
          const firmaCorrente = firmaSquadreSlot(slotCorrente.associazioni);
          const firmaUltimo = ultimo ? firmaSquadreSlot(ultimo.associazioni) : '';

          const puoAccorpare =
            Boolean(ultimo) &&
            firmaCorrente !== '' &&
            firmaCorrente === firmaUltimo &&
            ultimo.associazioni.length === slotCorrente.associazioni.length &&
            ultimo.oraFineSlot === slotCorrente.oraInizioSlot;

          if (puoAccorpare && ultimo) {
            ultimo.oraFineSlot = slotCorrente.oraFineSlot;

            const notePerSquadra = new Map<string, string>();
            ultimo.associazioni.forEach((assocUltimo) => {
              const chiaveSq = normalizzaTesto(
                assocUltimo.teamId || assocUltimo.teamNome
              );
              if (assocUltimo.noteAllenamento) {
                notePerSquadra.set(chiaveSq, assocUltimo.noteAllenamento);
              }
            });

            slotCorrente.associazioni.forEach((assocCorrente) => {
              const chiaveSq = normalizzaTesto(
                assocCorrente.teamId || assocCorrente.teamNome
              );
              if (assocCorrente.noteAllenamento) {
                const esistenteNota = notePerSquadra.get(chiaveSq);
                if (!esistenteNota) {
                  notePerSquadra.set(chiaveSq, assocCorrente.noteAllenamento);
                } else if (!esistenteNota.includes(assocCorrente.noteAllenamento)) {
                  notePerSquadra.set(
                    chiaveSq,
                    `${esistenteNota} · ${assocCorrente.noteAllenamento}`
                  );
                }
              }
            });

            ultimo.associazioni = ultimo.associazioni.map((assocUltimo) => {
              const chiaveSq = normalizzaTesto(
                assocUltimo.teamId || assocUltimo.teamNome
              );
              return {
                ...assocUltimo,
                oraFineSlot: slotCorrente.oraFineSlot,
                noteAllenamento:
                  notePerSquadra.get(chiaveSq) ?? assocUltimo.noteAllenamento,
              };
            });
          } else {
            accorpati.push({
              oraInizioSlot: slotCorrente.oraInizioSlot,
              oraFineSlot: slotCorrente.oraFineSlot,
              assegnazioneId: slotCorrente.assegnazioneId,
              associazioni: [...slotCorrente.associazioni],
            });
          }
        });

        const vociAllenamento: VoceGrigliaAllenamenti[] = accorpati.map((slotItem) => ({
          chiave: `all-${giornoItem}-${col.chiaveColonna}-${slotItem.oraInizioSlot}-${slotItem.oraFineSlot}`,
          tipo: 'allenamento',
          oraInizio: slotItem.oraInizioSlot,
          oraFine: slotItem.oraFineSlot,
          assegnazioneId: slotItem.assegnazioneId,
          associazioni: slotItem.associazioni,
        }));

        const vociPartita: VoceGrigliaAllenamenti[] = partiteCasalingheSettimana
          .filter((gara) => {
            if (gara.giorno !== giornoItem) return false;
            const chiaveGaraPalestra = normalizzaTesto(gara.palestraNome);
            const matchPalestra =
              chiaveGaraPalestra === col.chiavePalestra ||
              chiaveGaraPalestra.includes(col.chiavePalestra) ||
              col.chiavePalestra.includes(chiaveGaraPalestra);
            if (!matchPalestra) return false;
            return (
              gara.campo === col.numeroCampo ||
              (!col.doppioCampo && col.numeroCampo === 1)
            );
          })
          .map((gara) => ({
            chiave: `gara-${gara.id}-${col.chiaveColonna}`,
            tipo: 'partita',
            oraInizio: gara.oraInizio,
            oraFine: gara.oraFine,
            associazioni: [],
            partita: gara,
          }));

        const vociAllenamentoSenzaSovrapposizione = vociAllenamento.filter(
          (slotItem) => {
            const slotStart = orarioInMinuti(slotItem.oraInizio);
            const slotEnd = orarioInMinuti(slotItem.oraFine);
            if (Number.isNaN(slotStart) || Number.isNaN(slotEnd)) return true;

            const occupatoDaPartita = vociPartita.some((garaItem) => {
              const garaStart = orarioInMinuti(garaItem.oraInizio);
              const garaEnd = orarioInMinuti(garaItem.oraFine);
              if (Number.isNaN(garaStart) || Number.isNaN(garaEnd)) return false;

              return slotStart < garaEnd && slotEnd > garaStart;
            });

            return !occupatoDaPartita;
          }
        );

        const vociFiltratePerAttivita = [...vociAllenamentoSenzaSovrapposizione, ...vociPartita].filter(
          (voce) => {
            if (filtroAttivitaGriglia === 'partite') {
              return voce.tipo === 'partita';
            }
            if (filtroAttivitaGriglia === 'allenamenti') {
              return voce.tipo === 'allenamento';
            }
            return true;
          }
        );

        const combinate = vociFiltratePerAttivita.sort((a, b) => {
          const diffInizio =
            orarioInMinuti(a.oraInizio) - orarioInMinuti(b.oraInizio);
          if (diffInizio !== 0) return diffInizio;
          return orarioInMinuti(a.oraFine) - orarioInMinuti(b.oraFine);
        });

        mappa.set(`${giornoItem}|${col.chiaveColonna}`, combinate);
      });
    });

    return mappa;
  }, [
    righeGiorniGriglia,
    sottocolonneCampiGriglia,
    assegnazioniPalestre,
    associazioniAllenamenti,
    partiteCasalingheSettimana,
    filtroTeamGriglia,
    filtroAttivitaGriglia,
  ]);

  const allenamentiSettimanaliPerSquadra = useMemo(() => {
    const conteggio = new Map<string, number>();

    const perChiaveSessione = new Map<
      string,
      {
        giorno: string;
        palestraChiave: string;
        campo: number;
        teamChiave: string;
        minutiInizio: number;
        minutiFine: number;
      }
    >();

    associazioniAllenamenti.forEach((assoc) => {
      const spazio = assegnazioniPalestre.find((s) => s.id === assoc.assegnazioneId);
      if (!spazio) return;

      const giorno = normalizzaGiornoSettimana(spazio.giorno);
      if (!giorno) return;

      const slots = estraiSlotOrariSpazio(spazio);
      const slotMatch =
        slots.find((sl) => sl.oraInizioSlot === assoc.oraSlot) ?? slots[0];

      const oraInizio = assoc.oraSlot || slotMatch?.oraInizioSlot || spazio.oraInizio;
      const oraFine =
        assoc.oraFineSlot ||
        slotMatch?.oraFineSlot ||
        calcolaFineSlotDefault(oraInizio, spazio);

      const startMin = orarioInMinuti(oraInizio);
      const endMin = orarioInMinuti(oraFine);
      if (Number.isNaN(startMin) || Number.isNaN(endMin)) return;

      const teamChiave = normalizzaTesto(assoc.teamId || assoc.teamNome);
      if (!teamChiave) return;

      const campoNum = assoc.campo === 2 ? 2 : 1;
      const palestraChiave = normalizzaTesto(spazio.palestraNome);
      const chiaveBase = `${giorno}|${palestraChiave}|c${campoNum}|${teamChiave}|${startMin}|${endMin}`;

      perChiaveSessione.set(chiaveBase, {
        giorno,
        palestraChiave,
        campo: campoNum,
        teamChiave,
        minutiInizio: startMin,
        minutiFine: endMin,
      });
    });

    const sessioniOrdinate = Array.from(perChiaveSessione.values()).sort((a, b) => {
      if (a.giorno !== b.giorno) return a.giorno.localeCompare(b.giorno, 'it');
      if (a.palestraChiave !== b.palestraChiave) {
        return a.palestraChiave.localeCompare(b.palestraChiave, 'it');
      }
      if (a.campo !== b.campo) return a.campo - b.campo;
      if (a.teamChiave !== b.teamChiave) {
        return a.teamChiave.localeCompare(b.teamChiave, 'it');
      }
      return a.minutiInizio - b.minutiInizio;
    });

    const blocchiAccorpati: typeof sessioniOrdinate = [];
    sessioniOrdinate.forEach((curr) => {
      const prev = blocchiAccorpati[blocchiAccorpati.length - 1];
      const contiguo =
        Boolean(prev) &&
        prev.giorno === curr.giorno &&
        prev.palestraChiave === curr.palestraChiave &&
        prev.campo === curr.campo &&
        prev.teamChiave === curr.teamChiave &&
        prev.minutiFine === curr.minutiInizio;

      if (contiguo && prev) {
        prev.minutiFine = Math.max(prev.minutiFine, curr.minutiFine);
      } else {
        blocchiAccorpati.push({ ...curr });
      }
    });

    blocchiAccorpati.forEach((blocco) => {
      conteggio.set(blocco.teamChiave, (conteggio.get(blocco.teamChiave) ?? 0) + 1);
    });

    const risultato = new Map<string, number>();
    listaSquadre.forEach((sq) => {
      const tot =
        conteggio.get(normalizzaTesto(sq.id)) ??
        conteggio.get(normalizzaTesto(sq.name)) ??
        0;
      risultato.set(sq.id, tot);
    });

    return risultato;
  }, [associazioniAllenamenti, assegnazioniPalestre, listaSquadre]);

  const assegnazioneSelezionataObj = useMemo(
    () => assegnazioniPalestre.find((item) => item.id === assegnazioneSceltaId) ?? null,
    [assegnazioniPalestre, assegnazioneSceltaId]
  );

  return (
    <>
      <div className="w-full max-w-full space-y-3">
        <section className="w-full rounded border border-slate-300 bg-white p-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="min-w-0">
              <h2 className="text-xs font-bold text-slate-900 sm:text-sm">
                Griglia Allenamenti &amp; Gare Casalinghe · Colonne Palestre · Righe Giorni
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Ogni colonna è una palestra (divisa in <strong>Campo 1</strong> e{' '}
                <strong>Campo 2</strong> se ha due campi), ogni riga è un giorno e
                mostra allenamenti e partite casalinghe (durata <strong>2 ore</strong>{' '}
                dall&apos;inizio) colorati per squadra.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                FILTRA VISTA:
              </span>

              <div
                ref={contenitorePopoverRef}
                className="relative inline-flex flex-wrap items-center gap-1 rounded border border-slate-200 bg-slate-50/80 p-1"
              >
                <select
                  aria-label="Modalità periodo vista"
                  value={modalitaPeriodo}
                  onChange={(evento) => {
                    const valore = evento.target.value as ModalitaFiltroPeriodo;
                    setModalitaPeriodo(valore);
                    if (valore !== 'settimana') {
                      setSelettoreSettimanaAperto(false);
                    }
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="settimana">Per settimana (lun–dom)</option>
                  <option value="tutta_stagione">Tutta la stagione</option>
                </select>

                {modalitaPeriodo === 'settimana' && (
                  <div className="inline-flex items-center rounded border border-slate-300 bg-white">
                    <button
                      type="button"
                      onClick={() =>
                        setSettimanaRiferimentoIso((prev) =>
                          spostaDataIsoGiorni(prev, -7)
                        )
                      }
                      className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      title="Settimana precedente (lun–dom)"
                    >
                      ‹
                    </button>

                    <button
                      type="button"
                      onClick={apriSelettoreSettimana}
                      aria-expanded={selettoreSettimanaAperto}
                      aria-label="Apri selettore settimane lun–dom"
                      className="inline-flex items-center gap-1 border-x border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-blue-50/70"
                    >
                      <span>{etichettaSettimanaSelezionata}</span>
                      <span className="text-blue-600" aria-hidden="true">
                        📅
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSettimanaRiferimentoIso((prev) =>
                          spostaDataIsoGiorni(prev, 7)
                        )
                      }
                      className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      title="Settimana successiva (lun–dom)"
                    >
                      ›
                    </button>
                  </div>
                )}

                {modalitaPeriodo === 'settimana' && selettoreSettimanaAperto && (
                  <div
                    role="dialog"
                    aria-label="Seleziona settimana lun-dom"
                    className="absolute top-full right-0 z-40 mt-1.5 w-72 rounded border border-slate-300 bg-white p-2.5 shadow-xl"
                  >
                    <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <button
                        type="button"
                        onClick={() => spostaMeseSfogliato(-1)}
                        className="rounded border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        title="Mese precedente"
                      >
                        ‹
                      </button>
                      <span className="text-xs font-bold capitalize text-slate-900">
                        {etichettaMeseSfogliato}
                      </span>
                      <button
                        type="button"
                        onClick={() => spostaMeseSfogliato(1)}
                        className="rounded border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        title="Mese successivo"
                      >
                        ›
                      </button>
                    </div>

                    <div className="space-y-1">
                      {righeSettimaneMese.map((rigaSett) => {
                        const isSelezionata =
                          intervalloSettimanaSicuro.valida &&
                          intervalloSettimanaSicuro.inizioIso === rigaSett.inizioIso;

                        return (
                          <button
                            key={rigaSett.inizioIso}
                            type="button"
                            onClick={() => selezionaSettimanaDaRiga(rigaSett.inizioIso)}
                            title={rigaSett.etichettaTitolo}
                            className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition ${
                              isSelezionata
                                ? 'border-blue-600 bg-blue-600 font-bold text-white shadow-2xs'
                                : 'border-transparent bg-slate-50 font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50'
                            }`}
                          >
                            <span>{rigaSett.etichettaIntervallo}</span>
                            <span
                              className={`font-mono text-[10px] ${
                                isSelezionata ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {rigaSett.inizioIso.slice(0, 4)}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const oggiIso = ottieniOggiIsoSicuro();
                          const [annoStr, meseStr] = oggiIso.split('-');
                          setAnnoSfogliato(Number(annoStr) || 2026);
                          setMeseSfogliato((Number(meseStr) || 12) - 1);
                          selezionaSettimanaDaRiga(oggiIso);
                        }}
                        className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Settimana odierna
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelettoreSettimanaAperto(false)}
                        className="rounded px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Chiudi
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <select
                aria-label="Filtra griglia allenamenti per giorno"
                value={filtroGiornoGriglia}
                onChange={(evento) => setFiltroGiornoGriglia(evento.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="tutti">Tutti i giorni</option>
                {GIORNI_ALLENAMENTO_ORDINATI.map((giornoItem) => (
                  <option key={giornoItem} value={giornoItem}>
                    {giornoItem}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtra griglia allenamenti per squadra"
                value={filtroTeamGriglia}
                onChange={(evento) => setFiltroTeamGriglia(evento.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="tutti">Tutte le squadre</option>
                {listaSquadre.map((sq) => (
                  <option key={sq.id} value={sq.id}>
                    {sq.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtra griglia per allenamenti o partite"
                value={filtroAttivitaGriglia}
                onChange={(evento) =>
                  setFiltroAttivitaGriglia(
                    evento.target.value as FiltroAttivitaGriglia
                  )
                }
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="tutti">Allenamenti e partite</option>
                <option value="allenamenti">Solo allenamenti</option>
                <option value="partite">Solo partite</option>
              </select>

              {(filtroGiornoGriglia !== 'tutti' ||
                filtroTeamGriglia !== 'tutti' ||
                filtroAttivitaGriglia !== 'tutti' ||
                modalitaPeriodo !== 'settimana') && (
                <button
                  type="button"
                  onClick={() => {
                    setModalitaPeriodo('settimana');
                    setFiltroGiornoGriglia('tutti');
                    setFiltroTeamGriglia('tutti');
                    setFiltroAttivitaGriglia('tutti');
                  }}
                  className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Azzera
                </button>
              )}
            </div>
          </div>

          <div className="mt-2">
            {listaSquadre.length === 0 ? (
              <span className="text-[11px] text-slate-500">
                Nessuna squadra presente.
              </span>
            ) : (
              <div className="flex flex-wrap items-start gap-1.5">
                <span className="w-16 shrink-0 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  All./Sett.:
                </span>
                <div className="flex flex-wrap items-start gap-1.5">
                  {listaSquadre.map((sq, idx) => {
                    const coloreTeam = ottieniColoreTeam(sq.id, idx, sq.name);
                    const bordoTeam =
                      PALETTE_COLORI_SQUADRE.find(
                        (c) => c.hex.toLowerCase() === coloreTeam.toLowerCase()
                      )?.bordo ?? '#475569';
                    const numAllenamenti =
                      allenamentiSettimanaliPerSquadra.get(sq.id) ?? 0;

                    return (
                      <div
                        key={`col-sq-${sq.id}`}
                        className="inline-flex flex-col items-stretch gap-1"
                      >
                        <span
                          style={{
                            backgroundColor: coloreTeam,
                            borderColor: bordoTeam,
                          }}
                          className="inline-flex w-full items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold text-slate-950"
                        >
                          <span
                            style={{ backgroundColor: bordoTeam }}
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                          />
                          <span className="whitespace-nowrap">{sq.name}</span>
                        </span>

                        <span
                          style={{
                            backgroundColor: coloreTeam,
                            borderColor: bordoTeam,
                          }}
                          title={`${sq.name}: ${numAllenamenti} allenamenti settimanali`}
                          className="inline-flex w-full items-center justify-center rounded border px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                        >
                          {numAllenamenti}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="w-full overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-200/80 px-2.5 py-1 text-[10px] font-medium text-slate-700">
            <span>
              {modalitaPeriodo === 'tutta_stagione' ? (
                <>
                  Periodo: <strong>Tutta la stagione</strong>
                </>
              ) : intervalloSettimanaSicuro.valida ? (
                <>
                  Settimana{' '}
                  <strong>
                    {formattaDataItSicura(intervalloSettimanaSicuro.inizioIso)} –{' '}
                    {formattaDataItSicura(intervalloSettimanaSicuro.fineIso)}
                  </strong>
                </>
              ) : (
                <>
                  <strong>Settimana --, ----</strong>
                </>
              )}{' '}
              · {gruppiPalestreGriglia.length} palestre ·{' '}
              {partiteCasalingheSettimana.length} partite casalinghe
            </span>
            <span>
              {caricamentoAllenamenti
                ? 'Aggiornamento Palestre_bollate...'
                : `${assegnazioniPalestre.length} assegnazioni spazio · ${associazioniAllenamenti.length} associazioni ora`}
            </span>
          </div>

          <div className="max-h-[70vh] w-full overflow-y-auto overflow-x-hidden">
            {gruppiPalestreGriglia.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Nessuna palestra assegnata. Clicca su <strong>Palestre &amp; Spazi</strong>{' '}
                per aggiungere una palestra e i relativi orari.
              </div>
            ) : (
              <table className="w-full table-fixed border-collapse text-left text-[11px]">
                <thead>
                  <tr className="bg-slate-800 text-[10px] font-bold text-white">
                    <th
                      rowSpan={2}
                      className="sticky top-0 left-0 z-30 w-20 border-r-2 border-b-2 border-slate-900 bg-slate-900 px-1.5 py-1.5 text-left align-middle leading-tight text-white"
                    >
                      Giorno
                    </th>
                    {gruppiPalestreGriglia.map((gruppo) => (
                      <th
                        key={gruppo.chiavePalestra}
                        colSpan={gruppo.doppioCampo ? 2 : 1}
                        className="sticky top-0 z-20 border-b border-r-2 border-slate-600 bg-slate-800 px-1.5 py-1.5 text-center font-bold leading-tight text-white"
                      >
                        <span className="block break-words">{gruppo.palestraNome}</span>
                      </th>
                    ))}
                  </tr>

                  <tr className="bg-slate-200 text-[10px] font-semibold text-slate-800">
                    {sottocolonneCampiGriglia.map((col, idxCol) => {
                      const fineGruppo =
                        idxCol === sottocolonneCampiGriglia.length - 1 ||
                        sottocolonneCampiGriglia[idxCol + 1].chiavePalestra !==
                          col.chiavePalestra;
                      return (
                        <th
                          key={col.chiaveColonna}
                          className={`sticky top-[30px] z-20 border-b-2 border-slate-400 bg-slate-200 px-1 py-1 text-center leading-tight ${
                            fineGruppo
                              ? 'border-r-2 border-r-slate-600'
                              : 'border-r border-r-slate-300'
                          }`}
                        >
                          <span className="block break-words">{col.etichettaCampo}</span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {righeGiorniGriglia.map((giornoItem, idxGiorno) => (
                    <tr
                      key={giornoItem}
                      className={
                        idxGiorno % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'
                      }
                    >
                      <td className="sticky left-0 z-10 border-b border-r-2 border-r-slate-500 bg-slate-100 px-1.5 py-2 align-top text-[11px] font-bold capitalize leading-tight text-slate-900 break-words">
                        {giornoItem}
                      </td>

                      {sottocolonneCampiGriglia.map((col, idxCol) => {
                        const fineGruppo =
                          idxCol === sottocolonneCampiGriglia.length - 1 ||
                          sottocolonneCampiGriglia[idxCol + 1].chiavePalestra !==
                            col.chiavePalestra;

                        const vociGiorno =
                          mappaVociGiornoColonna.get(
                            `${giornoItem}|${col.chiaveColonna}`
                          ) ?? [];

                        return (
                          <td
                            key={`${giornoItem}-${col.chiaveColonna}`}
                            className={`border-b border-slate-400 p-1 align-top break-words ${
                              fineGruppo
                                ? 'border-r-2 border-r-slate-600'
                                : 'border-r border-r-slate-300'
                            }`}
                          >
                            {vociGiorno.length === 0 ? (
                              <div className="py-1.5 text-center text-[10px] text-slate-400">
                                —
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {vociGiorno.map((voce) => {
                                  const etichettaOra = `${voce.oraInizio}–${voce.oraFine}`;

                                  if (voce.tipo === 'partita' && voce.partita) {
                                    const gara = voce.partita;
                                    const idxSquadra = listaSquadre.findIndex(
                                      (s) =>
                                        (gara.teamId && s.id === gara.teamId) ||
                                        normalizzaTesto(s.name) ===
                                          normalizzaTesto(gara.teamNome)
                                    );
                                    const coloreGara = ottieniColoreTeam(
                                      gara.teamId,
                                      idxSquadra >= 0 ? idxSquadra : 0,
                                      gara.teamNome
                                    );
                                    const bordoGara =
                                      PALETTE_COLORI_SQUADRE.find(
                                        (c) =>
                                          c.hex.toLowerCase() ===
                                          coloreGara.toLowerCase()
                                      )?.bordo ?? '#334155';

                                    return (
                                      <div
                                        key={voce.chiave}
                                        style={{
                                          backgroundColor: coloreGara,
                                          borderColor: bordoGara,
                                        }}
                                        title={`Partita casalinga (${formattaDataItSicura(
                                          gara.dataIso
                                        )}) · Durata 2h`}
                                        className="rounded border-2 px-1.5 py-1 text-[10px] leading-tight text-slate-950 shadow-2xs"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] font-bold text-slate-950">
                                          <span>{etichettaOra}</span>
                                          <span className="rounded bg-slate-950 px-1 py-0.2 font-sans text-[8px] font-extrabold uppercase tracking-wide text-white">
                                            GARA
                                          </span>
                                        </div>

                                        <div className="mt-0.5 break-words font-extrabold text-slate-950">
                                          {gara.teamNome}
                                          {gara.avversaria ? ` – ${gara.avversaria}` : ''}
                                        </div>

                                        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[9px] font-medium text-slate-800">
                                          <span>{formattaDataItSicura(gara.dataIso)}</span>
                                          {gara.campionato && (
                                            <span className="break-words">
                                              {gara.campionato}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  }

                                  const primaAssoc = voce.associazioni[0];
                                  const coloreCella = primaAssoc
                                    ? ottieniColoreTeam(
                                        primaAssoc.teamId,
                                        listaSquadre.findIndex(
                                          (s) => s.id === primaAssoc.teamId
                                        ),
                                        primaAssoc.teamNome
                                      )
                                    : '#f8fafc';
                                  const bordoCella =
                                    PALETTE_COLORI_SQUADRE.find(
                                      (c) =>
                                        c.hex.toLowerCase() ===
                                        coloreCella.toLowerCase()
                                    )?.bordo ?? '#64748b';

                                  return (
                                    <div
                                      key={voce.chiave}
                                      style={{
                                        backgroundColor: coloreCella,
                                        borderColor: primaAssoc
                                          ? bordoCella
                                          : '#cbd5e1',
                                      }}
                                      onClick={() =>
                                        apriPopupAssociaTeam(
                                          voce.assegnazioneId,
                                          col.numeroCampo,
                                          voce.oraInizio,
                                          primaAssoc
                                        )
                                      }
                                      className="cursor-pointer rounded border px-1.5 py-1 text-[10px] leading-tight text-slate-950 hover:brightness-95"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] font-semibold text-slate-900">
                                        <span>{etichettaOra}</span>
                                        {voce.associazioni.length === 0 && (
                                          <span className="font-sans text-[9px] font-medium text-slate-600">
                                            + Assegna
                                          </span>
                                        )}
                                      </div>

                                      {voce.associazioni.length > 0 && (
                                        <div className="mt-0.5 space-y-0.5">
                                          {voce.associazioni.map((assocItem) => (
                                            <div
                                              key={assocItem.id}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                apriPopupAssociaTeam(
                                                  voce.assegnazioneId,
                                                  col.numeroCampo,
                                                  voce.oraInizio,
                                                  assocItem
                                                );
                                              }}
                                              className="break-words font-bold text-slate-950"
                                            >
                                              <span>{assocItem.teamNome}</span>
                                              {assocItem.noteAllenamento && (
                                                <span className="ml-1 text-[9px] font-normal text-slate-800">
                                                  ({assocItem.noteAllenamento})
                                                </span>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Popup 1: Gestione Palestre & Assegnazione Spazi */}
      {popupSpaziPalestreAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupSpaziPalestre"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            style={{
              transform: `translate3d(${offsetPopupSpazi.x}px, ${offsetPopupSpazi.y}px, 0)`,
            }}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
          >
            <div
              onMouseDown={(e) => avviaTrascinamentoPopup('spazi', e)}
              title="Trascina per spostare la finestra"
              className="mb-3 flex cursor-move items-start justify-between gap-3 border-b border-slate-200 pb-2.5"
            >
              <div>
                <h3
                  id="titoloPopupSpaziPalestre"
                  className="text-base font-bold text-slate-900"
                >
                  Palestre &amp; Assegnazione Spazi
                </h3>
                <p className="text-xs text-slate-500">
                  Inserisci o modifica palestre, giorni, orari assegnati (es. 19:00–21:00
                  oppure 19:30–20:30) e il flag per il doppio campo
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(offsetPopupSpazi.x !== 0 || offsetPopupSpazi.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => setOffsetPopupSpazi({ x: 0, y: 0 })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Centra
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    resettaFormSpazio();
                    setPopupSpaziPalestreAperto(false);
                  }}
                  className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {errorePopupAllenamenti && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {errorePopupAllenamenti}
              </div>
            )}

            <form
              onSubmit={gestisciSalvaSpazioPalestraBollate}
              className="grid grid-cols-1 gap-3 rounded border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12"
            >
              {spazioInModificaId && (
                <div className="flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 sm:col-span-12">
                  <span>Modifica spazio selezionato</span>
                  <button
                    type="button"
                    onClick={resettaFormSpazio}
                    className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Nuovo spazio
                  </button>
                </div>
              )}

              <div className="sm:col-span-5">
                <label
                  htmlFor="inputPalestraBollate"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Palestra *
                </label>
                <input
                  id="inputPalestraBollate"
                  list="elencoPalestreSuggerite"
                  type="text"
                  required
                  placeholder="es. PalaBollate"
                  value={palestraSpazioNome}
                  onChange={(evento) => setPalestraSpazioNome(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <datalist id="elencoPalestreSuggerite">
                  {listaPalestre.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="selectGiornoBollate"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Giorno *
                </label>
                <select
                  id="selectGiornoBollate"
                  value={giornoSpazio}
                  onChange={(evento) => setGiornoSpazio(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs capitalize text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {GIORNI_ALLENAMENTO_ORDINATI.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="inputOraInizioBollate"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Dalle *
                </label>
                <input
                  id="inputOraInizioBollate"
                  type="text"
                  maxLength={5}
                  required
                  placeholder="19:30"
                  value={oraInizioSpazio}
                  onChange={(evento) =>
                    setOraInizioSpazio(formattaMascheraOrario(evento.target.value))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="inputOraFineBollate"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Alle *
                </label>
                <input
                  id="inputOraFineBollate"
                  type="text"
                  maxLength={5}
                  required
                  placeholder="20:30"
                  value={oraFineSpazio}
                  onChange={(evento) =>
                    setOraFineSpazio(formattaMascheraOrario(evento.target.value))
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:col-span-12">
                <span className="text-[11px] font-medium text-slate-500">
                  Fasce rapide:
                </span>
                {[
                  { label: '18:30–19:30', inizio: '18:30', fine: '19:30' },
                  { label: '19:30–20:30', inizio: '19:30', fine: '20:30' },
                  { label: '20:30–21:30', inizio: '20:30', fine: '21:30' },
                  { label: '19:30–21:30', inizio: '19:30', fine: '21:30' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setOraInizioSpazio(preset.inizio);
                      setOraFineSpazio(preset.fine);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-blue-50 hover:text-blue-800"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center sm:col-span-12">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={doppioCampoSpazio}
                    onChange={(evento) => setDoppioCampoSpazio(evento.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Doppio campo (divide la colonna in Campo 1 e Campo 2)</span>
                </label>
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="inputNoteSpazioBollate"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Note / Settore
                </label>
                <input
                  id="inputNoteSpazioBollate"
                  type="text"
                  placeholder="es. Allenamento serale"
                  value={noteSpazio}
                  onChange={(evento) => setNoteSpazio(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex items-end gap-1.5 sm:col-span-4">
                {spazioInModificaId && (
                  <button
                    type="button"
                    onClick={resettaFormSpazio}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Annulla
                  </button>
                )}
                <button
                  type="submit"
                  disabled={salvataggioSpazioInCorso}
                  className="flex-1 rounded border border-blue-700 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {salvataggioSpazioInCorso
                    ? 'Salvataggio...'
                    : spazioInModificaId
                    ? 'Salva modifiche'
                    : 'Aggiungi spazio'}
                </button>
              </div>
            </form>

            <div className="mt-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                Assegnazioni registrate ({assegnazioniPalestre.length})
              </h4>
              <div className="max-h-60 overflow-y-auto rounded border border-slate-300">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-100 font-semibold text-slate-700">
                    <tr>
                      <th className="border border-slate-300 px-2.5 py-1.5">Palestra</th>
                      <th className="border border-slate-300 px-2.5 py-1.5">Giorno</th>
                      <th className="border border-slate-300 px-2.5 py-1.5">Orario</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                        Doppio campo
                      </th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                        Azioni
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {assegnazioniPalestre.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                        >
                          Nessuno spazio presente.
                        </td>
                      </tr>
                    ) : (
                      assegnazioniPalestre.map((spazio) => (
                        <tr
                          key={spazio.id}
                          className={
                            spazioInModificaId === spazio.id ? 'bg-amber-50/70' : ''
                          }
                        >
                          <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                            {spazio.palestraNome}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 capitalize text-slate-800">
                            {spazio.giorno}
                          </td>
                          <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900">
                            {spazio.oraInizio} – {spazio.oraFine}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                void gestisciToggleDoppioCampoSpazio(spazio)
                              }
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                spazio.doppioCampo
                                  ? 'border-indigo-400 bg-indigo-100 text-indigo-950'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {spazio.doppioCampo ? 'Sì (2 campi)' : 'No'}
                            </button>
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => iniziaModificaSpazio(spazio)}
                                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                              >
                                Modifica
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void gestisciEliminaSpazioPalestraBollate(spazio.id)
                                }
                                className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                Elimina
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup 2: Associazione Squadra alla singola fascia oraria */}
      {popupAssociaTeamAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupAssociaTeam"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            style={{
              transform: `translate3d(${offsetPopupAssocia.x}px, ${offsetPopupAssocia.y}px, 0)`,
            }}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
          >
            <div
              onMouseDown={(e) => avviaTrascinamentoPopup('associa', e)}
              title="Trascina per spostare la finestra"
              className="mb-3 flex cursor-move items-start justify-between gap-3 border-b border-slate-200 pb-2.5"
            >
              <div>
                <h3
                  id="titoloPopupAssociaTeam"
                  className="text-base font-bold text-slate-900"
                >
                  Associa Squadra alla Singola Fascia Oraria
                </h3>
                <p className="text-xs text-slate-500">
                  Inserisci o modifica assegnazione, fascia oraria (es. 19:00–20:00 o
                  19:30–20:30), eventuale campo, squadra e colore
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(offsetPopupAssocia.x !== 0 || offsetPopupAssocia.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => setOffsetPopupAssocia({ x: 0, y: 0 })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Centra
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAssociazioneInModificaId(null);
                    setPopupAssociaTeamAperto(false);
                  }}
                  className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {errorePopupAllenamenti && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {errorePopupAllenamenti}
              </div>
            )}

            <form
              onSubmit={gestisciSalvaAssociazioneTeam}
              className="space-y-3 rounded border border-slate-200 bg-slate-50 p-3.5"
            >
              {associazioneInModificaId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950">
                  <span>Modifica associazione selezionata</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void gestisciRimuoviAssociazione(associazioneInModificaId)
                      }
                      className="rounded border border-red-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      Elimina associazione
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAssociazioneInModificaId(null);
                        setNoteAssociazioneTeam('');
                      }}
                      className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                    >
                      Nuova associazione
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="selectAssegnazioneSpazio"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Assegnazione spazio *
                  </label>
                  <select
                    id="selectAssegnazioneSpazio"
                    value={assegnazioneSceltaId}
                    onChange={(evento) => {
                      const nuovoId = evento.target.value;
                      setAssegnazioneSceltaId(nuovoId);
                      const spazioTrovato = assegnazioniPalestre.find(
                        (s) => s.id === nuovoId
                      );
                      if (!spazioTrovato?.doppioCampo) {
                        setCampoAssociazione(1);
                      }
                      const slotSpazio = spazioTrovato
                        ? estraiSlotOrariSpazio(spazioTrovato)
                        : [];
                      setOraAssociazione(slotSpazio[0]?.oraInizioSlot ?? '');
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-600 focus:outline-none"
                  >
                    <option value="">Seleziona assegnazione...</option>
                    {assegnazioniPalestre.map((spazio) => (
                      <option key={spazio.id} value={spazio.id}>
                        {spazio.giorno} · {spazio.palestraNome} ({spazio.oraInizio}–
                        {spazio.oraFine}
                        {spazio.doppioCampo ? ' · 2 campi' : ''})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="selectOraFascia"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Fascia oraria *
                  </label>
                  <select
                    id="selectOraFascia"
                    value={oraAssociazione}
                    onChange={(evento) => setOraAssociazione(evento.target.value)}
                    disabled={slotAssegnazioneSelezionata.length === 0}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 disabled:bg-slate-100 focus:border-violet-600 focus:outline-none"
                  >
                    {slotAssegnazioneSelezionata.length === 0 ? (
                      <option value="">Nessuna ora</option>
                    ) : (
                      slotAssegnazioneSelezionata.map((slotItem) => (
                        <option
                          key={`${slotItem.oraInizioSlot}-${slotItem.oraFineSlot}`}
                          value={slotItem.oraInizioSlot}
                        >
                          {slotItem.oraInizioSlot} – {slotItem.oraFineSlot}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="selectCampoAssociazione"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Campo
                  </label>
                  <select
                    id="selectCampoAssociazione"
                    value={campoAssociazione}
                    disabled={!assegnazioneSelezionataObj?.doppioCampo}
                    onChange={(evento) =>
                      setCampoAssociazione(Number(evento.target.value) === 2 ? 2 : 1)
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-violet-600 focus:outline-none"
                  >
                    {assegnazioneSelezionataObj?.doppioCampo ? (
                      <>
                        <option value={1}>Campo 1</option>
                        <option value={2}>Campo 2</option>
                      </>
                    ) : (
                      <option value={1}>Campo unico</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label
                    htmlFor="selectTeamAssociazione"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Squadra *
                  </label>
                  <select
                    id="selectTeamAssociazione"
                    value={teamAssociazioneId}
                    onChange={(evento) => {
                      const nuovoTeamId = evento.target.value;
                      setTeamAssociazioneId(nuovoTeamId);
                      setMostraTutteAssociazioniNelPopup(false);
                      if (nuovoTeamId) {
                        setColoreScelto(ottieniColoreTeam(nuovoTeamId));
                      }
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-600 focus:outline-none"
                  >
                    <option value="">Seleziona squadra...</option>
                    {listaSquadre.map((sq) => (
                      <option key={sq.id} value={sq.id}>
                        {sq.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-6">
                  <label
                    htmlFor="inputNoteAssociazione"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nota allenamento (opzionale)
                  </label>
                  <input
                    id="inputNoteAssociazione"
                    type="text"
                    placeholder="es. Tecnica + atletica"
                    value={noteAssociazioneTeam}
                    onChange={(evento) => setNoteAssociazioneTeam(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Colore squadra (1 colore univoco per squadra)
                  </span>
                  <button
                    type="button"
                    onClick={riassegnaTuttiColoriUnivoci}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Riallinea tutti colori univoci
                  </button>
                </div>

                <div className="rounded border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-700">
                  <div className="mb-1.5 font-semibold text-slate-800">
                    Abbinamenti colori attuali:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PALETTE_COLORI_SQUADRE.map((coloreItem) => {
                      const squadreConColore =
                        mappaColoreSquadreAssegnate.get(
                          coloreItem.hex.toLowerCase()
                        ) ?? [];
                      const selezionato =
                        coloreScelto.toLowerCase() === coloreItem.hex.toLowerCase();
                      const etichetta =
                        squadreConColore.length > 0
                          ? squadreConColore.map((sq) => sq.name).join(', ')
                          : 'Libero';

                      return (
                        <button
                          key={coloreItem.hex}
                          type="button"
                          onClick={() =>
                            applicaColoreASquadra(teamAssociazioneId, coloreItem.hex)
                          }
                          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition ${
                            selezionato
                              ? 'border-slate-900 bg-slate-100 font-bold text-slate-950 ring-1 ring-slate-900'
                              : 'border-slate-200 bg-white font-medium text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            style={{
                              backgroundColor: coloreItem.hex,
                              borderColor: coloreItem.bordo,
                            }}
                            className="h-3 w-3 shrink-0 rounded-xs border"
                          />
                          <span>{etichetta}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  {associazioneInModificaId && (
                    <button
                      type="button"
                      onClick={() =>
                        void gestisciRimuoviAssociazione(associazioneInModificaId)
                      }
                      className="rounded border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Elimina associazione
                    </button>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  {associazioneInModificaId && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssociazioneInModificaId(null);
                        setNoteAssociazioneTeam('');
                      }}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Annulla
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAssociazioneInModificaId(null);
                      setPopupAssociaTeamAperto(false);
                    }}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Chiudi
                  </button>
                  <button
                    type="submit"
                    disabled={salvataggioAssociazioneInCorso}
                    className="rounded border border-violet-700 bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
                  >
                    {salvataggioAssociazioneInCorso
                      ? 'Salvataggio...'
                      : associazioneInModificaId
                      ? 'Salva modifiche'
                      : 'Salva associazione'}
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Associazioni attive ({associazioniFiltratePopup.length}
                  {!mostraTutteAssociazioniNelPopup && nomeSquadraSelezionataPopup
                    ? ` · ${nomeSquadraSelezionataPopup}`
                    : ` su ${associazioniAllenamenti.length}`}
                  )
                </h4>

                {teamAssociazioneId && (
                  <button
                    type="button"
                    onClick={() =>
                      setMostraTutteAssociazioniNelPopup((prev) => !prev)
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {mostraTutteAssociazioniNelPopup
                      ? `Solo ${nomeSquadraSelezionataPopup || 'squadra selezionata'}`
                      : 'Mostra tutte le squadre'}
                  </button>
                )}
              </div>

              <div className="max-h-52 overflow-y-auto rounded border border-slate-300">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-100 font-semibold text-slate-700">
                    <tr>
                      <th className="border border-slate-300 px-2.5 py-1.5">
                        Giorno / Palestra
                      </th>
                      <th className="border border-slate-300 px-2.5 py-1.5">Fascia</th>
                      <th className="border border-slate-300 px-2.5 py-1.5">Campo</th>
                      <th className="border border-slate-300 px-2.5 py-1.5">Squadra</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                        Azioni
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {associazioniFiltratePopup.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                        >
                          Nessuna squadra associata a fasce orarie.
                        </td>
                      </tr>
                    ) : (
                      associazioniFiltratePopup.map((assocItem) => {
                        const spazioCollegato = assegnazioniPalestre.find(
                          (s) => s.id === assocItem.assegnazioneId
                        );
                        const fineSlotTesto =
                          assocItem.oraFineSlot ||
                          calcolaFineSlotDefault(assocItem.oraSlot, spazioCollegato);
                        const coloreVisuale = ottieniColoreTeam(
                          assocItem.teamId,
                          0,
                          assocItem.teamNome
                        );

                        return (
                          <tr
                            key={assocItem.id}
                            className={
                              associazioneInModificaId === assocItem.id
                                ? 'bg-amber-50/70'
                                : ''
                            }
                          >
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                              <span className="capitalize">{spazioCollegato?.giorno}</span>{' '}
                              · <strong>{spazioCollegato?.palestraNome}</strong>
                            </td>
                            <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900">
                              {assocItem.oraSlot}
                              {fineSlotTesto ? `–${fineSlotTesto}` : ''}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                              {spazioCollegato?.doppioCampo
                                ? `Campo ${assocItem.campo}`
                                : 'Campo unico'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5">
                              <span
                                style={{ backgroundColor: coloreVisuale }}
                                className="inline-flex rounded border border-slate-400/50 px-2 py-0.5 text-[11px] font-bold text-slate-950"
                              >
                                {assocItem.teamNome}
                              </span>
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => iniziaModificaAssociazione(assocItem)}
                                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                                >
                                  Modifica
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void gestisciRimuoviAssociazione(assocItem.id)
                                  }
                                  className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                                >
                                  Rimuovi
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
            </div>
          </div>
        </div>
      )}
    </>
  );
}