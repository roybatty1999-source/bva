import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import {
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

export interface AllenamentiSectionProps {
  listaSquadre: OpzioneEntita[];
  listaPalestre: PalestraDettaglio[];
  assegnazioniPalestre: AssegnazioneSpazioPalestra[];
  setAssegnazioniPalestre: React.Dispatch<React.SetStateAction<AssegnazioneSpazioPalestra[]>>;
  associazioniAllenamenti: AssociazioneAllenamentoTeam[];
  setAssociazioniAllenamenti: React.Dispatch<React.SetStateAction<AssociazioneAllenamentoTeam[]>>;
  caricamentoAllenamenti: boolean;
  triggerPopupSpazi: number;
  triggerPopupAssocia: number;
  onErrore: (msg: string) => void;
  onSuccesso: (msg: string) => void;
}

export default function AllenamentiSection({
  listaSquadre,
  listaPalestre,
  assegnazioniPalestre,
  setAssegnazioniPalestre,
  associazioniAllenamenti,
  setAssociazioniAllenamenti,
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
  const [associazioniAllenamenti, setAssociazioniAllenamenti] = useState<
    AssociazioneAllenamentoTeam[]
  >(() => {
    try {
      const salvate = window.localStorage.getItem(CHIAVE_STORAGE_ASSOCIAZIONI);
      return salvate ? (JSON.parse(salvate) as AssociazioneAllenamentoTeam[]) : [];
    } catch {
      return [];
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

  const [palestraSpazioNome, setPalestraSpazioNome] = useState<string>('');
  const [giornoSpazio, setGiornoSpazio] = useState<string>('lunedi');
  const [oraInizioSpazio, setOraInizioSpazio] = useState<string>('17:00');
  const [oraFineSpazio, setOraFineSpazio] = useState<string>('19:00');
  const [doppioCampoSpazio, setDoppioCampoSpazio] = useState<boolean>(false);
  const [noteSpazio, setNoteSpazio] = useState<string>('');
  const [salvataggioSpazioInCorso, setSalvataggioSpazioInCorso] =
    useState<boolean>(false);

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

  const [filtroGiornoGriglia, setFiltroGiornoGriglia] = useState<string>('tutti');
  const [filtroTeamGriglia, setFiltroTeamGriglia] = useState<string>('tutti');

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
            'ora_inizio',
            'inizio',
            'orario_inizio',
            'dalle',
          ])
        );
        const oraFine = formattaOrario(
          estraiCampoTesto(riga, ['ora_fine', 'fine', 'orario_fine', 'alle'])
        );
        const doppioCampo = estraiBooleano(
          riga.doppio_campo ?? riga.doppioCampo ?? riga.due_campi ?? false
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

  function ottieniColoreTeam(teamId: string, indiceFallback = 0): string {
    if (teamId && coloriTeams[teamId]) {
      return coloriTeams[teamId];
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
      const colore = ottieniColoreTeam(sq.id, idx).toLowerCase();
      const elenco = mappa.get(colore) ?? [];
      elenco.push(sq);
      mappa.set(colore, elenco);
    });
    return mappa;
  }, [listaSquadre, coloriTeams]);

  function apriPopupSpaziPalestre() {
    setErrorePopupAllenamenti('');
    if (!palestraSpazioNome && listaPalestre.length > 0) {
      setPalestraSpazioNome(listaPalestre[0].name);
    }
    setPopupSpaziPalestreAperto(true);
  }

  function apriPopupAssociaTeam(
    assegnazionePreselezionataId?: string,
    campoPreselezionato?: 1 | 2,
    oraPreselezionata?: string
  ) {
    setErrorePopupAllenamenti('');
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
    const { data, error } = await supabase
      .from('Palestre_bollate')
      .insert([
        {
          palestra: nomePalestraPulito,
          giorno: giornoPulito,
          ora_inizio: inizioPulito,
          ora_fine: finePulito,
          doppio_campo: doppioCampoSpazio,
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
    setDoppioCampoSpazio(false);
    setNoteSpazio('');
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
      .update({ doppio_campo: nuovoValore })
      .eq('id', spazio.id);

    if (error) {
      setErrorePopupAllenamenti(`Errore aggiornamento doppio campo: ${error.message}`);
      return;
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
      setErrorePopupAllenamenti(
        'Seleziona una assegnazione di spazio da Palestre_bollate.'
      );
      return;
    }

    const slotsDisponibili = estraiSlotOrariSpazio(assegnazioneScelta);
    const slotScelto =
      slotsDisponibili.find((s) => s.oraInizioSlot === oraAssociazione) ??
      slotsDisponibili[0];

    if (!slotScelto) {
      setErrorePopupAllenamenti('Nessuna fascia oraria valida disponibile per questo spazio.');
      return;
    }

    if (!squadraScelta) {
      setErrorePopupAllenamenti('Seleziona una squadra valida.');
      return;
    }

    const assegnazioneUuid = normalizzaUuidNullable(assegnazioneScelta.id);
    const teamUuid = normalizzaUuidNullable(squadraScelta.id);

    if (!assegnazioneUuid || !teamUuid) {
      setErrorePopupAllenamenti(
        'Impossibile salvare su database: assegnazioneId o teamId non è un UUID valido per la tabella allenamenti_teams.'
      );
      return;
    }

    const campoEffettivo: 1 | 2 = assegnazioneScelta.doppioCampo ? campoAssociazione : 1;
    const coloreEffettivo = ottieniColoreTeam(squadraScelta.id);
    const oraEffettiva = slotScelto.oraInizioSlot;
    const fineOraEffettiva = slotScelto.oraFineSlot;

    setSalvataggioAssociazioneInCorso(true);

    const idAssociazione = `assoc-${assegnazioneUuid}-${oraEffettiva.replace(
      ':',
      ''
    )}-c${campoEffettivo}-${teamUuid}`;

    const nuovaAssociazione: AssociazioneAllenamentoTeam = {
      id: idAssociazione,
      assegnazioneId: assegnazioneUuid,
      oraSlot: oraEffettiva,
      oraFineSlot: fineOraEffettiva,
      teamId: teamUuid,
      teamNome: squadraScelta.name,
      campo: campoEffettivo,
      coloreTeam: coloreEffettivo,
      noteAllenamento: noteAssociazioneTeam.trim(),
    };

    const { error } = await supabase.from('allenamenti_teams').upsert([
      {
        id: nuovaAssociazione.id,
        assegnazioneId: nuovaAssociazione.assegnazioneId,
        oraSlot: nuovaAssociazione.oraSlot,
        oraFineSlot: nuovaAssociazione.oraFineSlot ?? null,
        teamId: nuovaAssociazione.teamId,
        teamNome: nuovaAssociazione.teamNome,
        campo: nuovaAssociazione.campo,
        colorePastello: nuovaAssociazione.coloreTeam,
        note: nuovaAssociazione.noteAllenamento || null,
      },
    ]);

    setSalvataggioAssociazioneInCorso(false);

    if (error) {
      setErrorePopupAllenamenti(
        `Errore salvataggio su database (allenamenti_teams): ${error.message}`
      );
      return;
    }

    const etichettaCampo = assegnazioneScelta.doppioCampo
      ? ` · Campo ${campoEffettivo}`
      : '';

    setAssociazioniAllenamenti((precedenti) => {
      const senzaDuplicato = precedenti.filter(
        (item) =>
          !(
            item.assegnazioneId === assegnazioneUuid &&
            item.oraSlot === oraEffettiva &&
            item.campo === campoEffettivo &&
            item.teamId === teamUuid
          )
      );
      const aggiornateConColore = senzaDuplicato.map((item) => ({
        ...item,
        coloreTeam: coloriTeams[item.teamId] ?? item.coloreTeam,
      }));
      return [...aggiornateConColore, nuovaAssociazione];
    });

    setNoteAssociazioneTeam('');
    onSuccesso(
      `Squadra ${squadraScelta.name} salvata su database nella fascia ${oraEffettiva}–${fineOraEffettiva} (${assegnazioneScelta.palestraNome}${etichettaCampo}, ${assegnazioneScelta.giorno}).`
    );
    await caricaAssociazioniAllenamentiDb();
  }

  async function gestisciRimuoviAssociazione(idAssociazione: string) {
    setErrorePopupAllenamenti('');
    const { error } = await supabase
      .from('allenamenti_teams')
      .delete()
      .eq('id', idAssociazione);

    if (error) {
      setErrorePopupAllenamenti(
        `Errore rimozione su database (allenamenti_teams): ${error.message}`
      );
      return;
    }

    setAssociazioniAllenamenti((precedenti) =>
      precedenti.filter((item) => item.id !== idAssociazione)
    );
  }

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

  const mappaSlotGiornoColonna = useMemo(() => {
    const mappa = new Map<
      string,
      {
        oraInizioSlot: string;
        oraFineSlot: string;
        assegnazioneId: string;
        associazioni: AssociazioneAllenamentoTeam[];
      }[]
    >();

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

        mappa.set(`${giornoItem}|${col.chiaveColonna}`, slotsOrdinati);
      });
    });

    return mappa;
  }, [
    righeGiorniGriglia,
    sottocolonneCampiGriglia,
    assegnazioniPalestre,
    associazioniAllenamenti,
    filtroTeamGriglia,
  ]);

  const assegnazioneSelezionataObj = useMemo(
    () => assegnazioniPalestre.find((item) => item.id === assegnazioneSceltaId) ?? null,
    [assegnazioniPalestre, assegnazioneSceltaId]
  );

  return (
    <>
            <div className="space-y-4">
              <section className="rounded border border-slate-300 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Griglia Allenamenti · Colonne Palestre · Righe Giorni della
                      Settimana
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Ogni colonna è una palestra (divisa in <strong>Campo 1</strong> e{' '}
                      <strong>Campo 2</strong> se ha due campi), ogni riga è un giorno e
                      mostra le fasce orarie assegnate (intere o alla mezz&apos;ora, es.{' '}
                      <code>19:30–20:30</code>) colorate per squadra.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filtra griglia allenamenti per giorno"
                      value={filtroGiornoGriglia}
                      onChange={(evento) => setFiltroGiornoGriglia(evento.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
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
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="tutti">Tutte le squadre</option>
                      {listaSquadre.map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {sq.name}
                        </option>
                      ))}
                    </select>

                    {(filtroGiornoGriglia !== 'tutti' || filtroTeamGriglia !== 'tutti') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFiltroGiornoGriglia('tutti');
                          setFiltroTeamGriglia('tutti');
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Azzera
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Squadre:
                  </span>
                  {listaSquadre.length === 0 ? (
                    <span className="text-xs text-slate-500">
                      Nessuna squadra presente.
                    </span>
                  ) : (
                    listaSquadre.map((sq, idx) => {
                      const coloreTeam = ottieniColoreTeam(sq.id, idx);
                      const bordoTeam =
                        PALETTE_COLORI_SQUADRE.find(
                          (c) => c.hex.toLowerCase() === coloreTeam.toLowerCase()
                        )?.bordo ?? '#475569';
                      return (
                        <span
                          key={sq.id}
                          style={{
                            backgroundColor: coloreTeam,
                            borderColor: bordoTeam,
                          }}
                          className="inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-[11px] font-semibold text-slate-950"
                        >
                          <span
                            style={{ backgroundColor: bordoTeam }}
                            className="h-2 w-2 rounded-full"
                          />
                          <span>{sq.name}</span>
                        </span>
                      );
                    })
                  )}
                </div>
              </section>

              <section className="overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-200/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                  <span>
                    Foglio Allenamenti · {gruppiPalestreGriglia.length} palestre ·{' '}
                    {righeGiorniGriglia.length} giorni
                  </span>
                  <span>
                    {caricamentoAllenamenti
                      ? 'Aggiornamento Palestre_bollate...'
                      : `${assegnazioniPalestre.length} assegnazioni spazio · ${associazioniAllenamenti.length} associazioni ora`}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  {gruppiPalestreGriglia.length === 0 ? (
                    <div className="px-4 py-10 text-center text-xs text-slate-500">
                      Nessuna palestra assegnata in <strong>Palestre_bollate</strong>.
                      Clicca su <strong>Palestre &amp; Spazi (Palestre_bollate)</strong>{' '}
                      per aggiungere una palestra e i relativi orari.
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-slate-800 text-[11px] font-bold text-white">
                          <th
                            rowSpan={2}
                            className="sticky left-0 z-20 w-32 border-r-2 border-b-2 border-slate-900 bg-slate-900 px-3 py-2 text-left text-white"
                          >
                            Giorno
                          </th>
                          {gruppiPalestreGriglia.map((gruppo) => (
                            <th
                              key={gruppo.chiavePalestra}
                              colSpan={gruppo.doppioCampo ? 2 : 1}
                              className="min-w-[180px] border-b border-r-2 border-slate-600 px-3 py-2 text-center font-bold text-white"
                            >
                              {gruppo.palestraNome}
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
                                className={`border-b-2 border-slate-400 px-2 py-1 text-center ${
                                  fineGruppo
                                    ? 'border-r-2 border-r-slate-600'
                                    : 'border-r border-r-slate-300'
                                }`}
                              >
                                {col.etichettaCampo}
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
                            <td className="sticky left-0 z-10 border-b border-r-2 border-r-slate-500 bg-slate-100 px-3 py-2.5 align-top font-bold capitalize text-slate-900">
                              {giornoItem}
                            </td>

                            {sottocolonneCampiGriglia.map((col, idxCol) => {
                              const fineGruppo =
                                idxCol === sottocolonneCampiGriglia.length - 1 ||
                                sottocolonneCampiGriglia[idxCol + 1].chiavePalestra !==
                                  col.chiavePalestra;

                              const slotsGiorno =
                                mappaSlotGiornoColonna.get(
                                  `${giornoItem}|${col.chiaveColonna}`
                                ) ?? [];

                              return (
                                <td
                                  key={`${giornoItem}-${col.chiaveColonna}`}
                                  className={`border-b border-slate-400 p-1.5 align-top ${
                                    fineGruppo
                                      ? 'border-r-2 border-r-slate-600'
                                      : 'border-r border-r-slate-300'
                                  }`}
                                >
                                  {slotsGiorno.length === 0 ? (
                                    <div className="py-2 text-center text-[10px] text-slate-400">
                                      —
                                    </div>
                                  ) : (
                                    <div className="space-y-1">
                                      {slotsGiorno.map((slotItem) => {
                                        const etichettaOra = `${slotItem.oraInizioSlot}–${slotItem.oraFineSlot}`;
                                        const primaAssoc = slotItem.associazioni[0];
                                        const coloreCella = primaAssoc
                                          ? ottieniColoreTeam(
                                              primaAssoc.teamId,
                                              listaSquadre.findIndex(
                                                (s) => s.id === primaAssoc.teamId
                                              )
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
                                            key={`${giornoItem}-${col.chiaveColonna}-${slotItem.oraInizioSlot}-${slotItem.oraFineSlot}`}
                                            style={{
                                              backgroundColor: coloreCella,
                                              borderColor: primaAssoc
                                                ? bordoCella
                                                : '#cbd5e1',
                                            }}
                                            onClick={() =>
                                              apriPopupAssociaTeam(
                                                slotItem.assegnazioneId,
                                                col.numeroCampo,
                                                slotItem.oraInizioSlot
                                              )
                                            }
                                            className="cursor-pointer rounded border px-2 py-1 text-[11px] text-slate-950 hover:brightness-95"
                                          >
                                            <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-semibold text-slate-900">
                                              <span>{etichettaOra}</span>
                                              {slotItem.associazioni.length === 0 && (
                                                <span className="font-sans text-[10px] font-medium text-slate-600">
                                                  + Assegna
                                                </span>
                                              )}
                                            </div>

                                            {slotItem.associazioni.length > 0 && (
                                              <div className="mt-0.5 space-y-0.5">
                                                {slotItem.associazioni.map(
                                                  (assocItem) => (
                                                    <div
                                                      key={assocItem.id}
                                                      className="flex items-center justify-between gap-1 font-bold text-slate-950"
                                                    >
                                                      <span className="truncate">
                                                        {assocItem.teamNome}
                                                      </span>
                                                      {assocItem.noteAllenamento && (
                                                        <span className="truncate text-[10px] font-normal text-slate-800">
                                                          ({assocItem.noteAllenamento})
                                                        </span>
                                                      )}
                                                    </div>
                                                  )
                                                )}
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

      {/* Popup 1: Gestione Palestre_bollate */}
      {popupSpaziPalestreAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupSpaziPalestre"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3
                  id="titoloPopupSpaziPalestre"
                  className="text-base font-bold text-slate-900"
                >
                  Palestre &amp; Assegnazione Spazi (Palestre_bollate)
                </h3>
                <p className="text-xs text-slate-500">
                  Inserisci palestre, giorni, orari assegnati (es. 19:00–21:00 oppure
                  19:30–20:30) e il flag per il doppio campo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPopupSpaziPalestreAperto(false)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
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

              <div className="sm:col-span-9">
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

              <div className="flex items-end sm:col-span-3">
                <button
                  type="submit"
                  disabled={salvataggioSpazioInCorso}
                  className="w-full rounded border border-blue-700 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {salvataggioSpazioInCorso ? 'Salvataggio...' : 'Aggiungi spazio'}
                </button>
              </div>
            </form>

            <div className="mt-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                Assegnazioni registrate in Palestre_bollate ({assegnazioniPalestre.length})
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
                          Nessuno spazio presente in Palestre_bollate.
                        </td>
                      </tr>
                    ) : (
                      assegnazioniPalestre.map((spazio) => (
                        <tr key={spazio.id}>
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
                            <button
                              type="button"
                              onClick={() =>
                                void gestisciEliminaSpazioPalestraBollate(spazio.id)
                              }
                              className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                            >
                              Elimina
                            </button>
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
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3
                  id="titoloPopupAssociaTeam"
                  className="text-base font-bold text-slate-900"
                >
                  Associa Squadra alla Singola Fascia Oraria
                </h3>
                <p className="text-xs text-slate-500">
                  Seleziona assegnazione, fascia oraria (es. 19:00–20:00 o 19:30–20:30),
                  eventuale campo, squadra e colore
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPopupAssociaTeamAperto(false)}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="selectAssegnazioneSpazio"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Assegnazione (Palestre_bollate) *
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
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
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
                <div className="flex flex-wrap items-center gap-2">
                  {PALETTE_COLORI_SQUADRE.map((coloreItem) => {
                    const selezionato =
                      coloreScelto.toLowerCase() === coloreItem.hex.toLowerCase();
                    const squadreConColore =
                      mappaColoreSquadreAssegnate.get(
                        coloreItem.hex.toLowerCase()
                      ) ?? [];
                    const assegnataAdAltraSquadra = squadreConColore.some(
                      (sq) => sq.id !== teamAssociazioneId
                    );
                    const etichettaSquadre = squadreConColore
                      .map((sq) => sq.name)
                      .join(', ');

                    return (
                      <button
                        key={coloreItem.hex}
                        type="button"
                        title={
                          etichettaSquadre
                            ? `${coloreItem.nomeColore} · Assegnato a: ${etichettaSquadre}`
                            : `${coloreItem.nomeColore} · Libero`
                        }
                        onClick={() => applicaColoreASquadra(teamAssociazioneId, coloreItem.hex)}
                        style={{
                          backgroundColor: coloreItem.hex,
                          borderColor: selezionato ? '#0f172a' : coloreItem.bordo,
                        }}
                        className={`relative h-7 w-7 rounded border-2 transition-transform ${
                          selezionato
                            ? 'scale-110 ring-2 ring-slate-900 ring-offset-1'
                            : 'opacity-90 hover:scale-105'
                        }`}
                      >
                        {assegnataAdAltraSquadra && (
                          <span
                            aria-hidden="true"
                            className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-800 text-[9px] font-bold text-white"
                          >
                            •
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPopupAssociaTeamAperto(false)}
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
                    : 'Salva associazione'}
                </button>
              </div>
            </form>

            <div className="mt-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                Associazioni attive ({associazioniAllenamenti.length})
              </h4>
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
                    {associazioniAllenamenti.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                        >
                          Nessuna squadra associata a fasce orarie.
                        </td>
                      </tr>
                    ) : (
                      associazioniAllenamenti.map((assocItem) => {
                        const spazioCollegato = assegnazioniPalestre.find(
                          (s) => s.id === assocItem.assegnazioneId
                        );
                        const fineSlotTesto =
                          assocItem.oraFineSlot ||
                          calcolaFineSlotDefault(assocItem.oraSlot, spazioCollegato);
                        const coloreVisuale = ottieniColoreTeam(assocItem.teamId);

                        return (
                          <tr key={assocItem.id}>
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
                              <button
                                type="button"
                                onClick={() =>
                                  void gestisciRimuoviAssociazione(assocItem.id)
                                }
                                className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                Rimuovi
                              </button>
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


