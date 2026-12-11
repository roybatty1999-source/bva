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

export interface MagazzinoSectionProps {
  listaSquadre: OpzioneEntita[];
  triggerSyncDb: number;
  onSuccesso: (msg: string) => void;
}

export default function MagazzinoSection({
  listaSquadre,
  triggerSyncDb,
  onSuccesso,
}: MagazzinoSectionProps) {
  const [movimentiMagazzino, setMovimentiMagazzino] = useState<MovimentoMagazzino[]>(
    () => {
      try {
        const salvati = window.localStorage.getItem(CHIAVE_STORAGE_MAGAZZINO);
        if (salvati) {
          return JSON.parse(salvati) as MovimentoMagazzino[];
        }
        const precedentiV1 = window.localStorage.getItem('bvaMovimentiMagazzino2026V1');
        return precedentiV1 ? (JSON.parse(precedentiV1) as MovimentoMagazzino[]) : [];
      } catch {
        return [];
      }
    }
  );
  const [caricamentoMagazzinoDb, setCaricamentoMagazzinoDb] = useState<boolean>(false);
  const [idMovimentoInModifica, setIdMovimentoInModifica] = useState<string | null>(null);
  const [consegnatoInModifica, setConsegnatoInModifica] = useState<boolean>(false);
  const [dataConsegnaInModifica, setDataConsegnaInModifica] = useState<string | undefined>(
    undefined
  );
  const [dataMovimentoForm, setDataMovimentoForm] = useState<string>(() =>
    ottieniDataOggiGgMmAaaa()
  );
  const [tipoMovimentoForm, setTipoMovimentoForm] =
    useState<TipoMovimentoMagazzino>('carico');
  const [articoloForm, setArticoloForm] =
    useState<ArticoloMagazzino>('Magliette da gara');
  const [tagliaForm, setTagliaForm] = useState<TagliaMagazzino>('M');
  const [quantitaForm, setQuantitaForm] = useState<string>('1');
  const [tesseratoForm, setTesseratoForm] = useState<string>('');
  const [squadraMovimentoForm, setSquadraMovimentoForm] = useState<string>('');
  const [noteMovimentoForm, setNoteMovimentoForm] = useState<string>('');
  const [erroreMagazzino, setErroreMagazzino] = useState<string>('');
  const [filtroArticoloMagazzino, setFiltroArticoloMagazzino] =
    useState<string>('tutti');
  const [filtroTagliaMagazzino, setFiltroTagliaMagazzino] = useState<string>('tutte');
  const [filtroTipoMovimento, setFiltroTipoMovimento] = useState<string>('tutti');

  const inputCalendarioMagazzinoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_MAGAZZINO,
        JSON.stringify(movimentiMagazzino)
      );
    } catch {
      // ignora errori storage
    }
  }, [movimentiMagazzino]);

  useEffect(() => {
    void caricaMovimentiMagazzinoDb();
  }, []);

  useEffect(() => {
    if (triggerSyncDb > 0) {
      void caricaMovimentiMagazzinoDb();
    }
  }, [triggerSyncDb]);
  async function caricaMovimentiMagazzinoDb() {
    setCaricamentoMagazzinoDb(true);
    setErroreMagazzino('');

    const { data, error } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .select('*')
      .order('creatoil', { ascending: false });

    setCaricamentoMagazzinoDb(false);

    if (error) {
      setErroreMagazzino(
        `Errore caricamento magazzino da database (${TABELLA_MAGAZZINO_DB}): ${error.message}`
      );
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    const mappati: MovimentoMagazzino[] = righe.map((riga, idx) => {
      const articoloVal = String(
        riga.articolo ?? 'Magliette da gara'
      ) as ArticoloMagazzino;
      const tagliaVal = String(riga.taglia ?? 'M') as TagliaMagazzino;
      const tipoVal = String(riga.tipo ?? 'carico') as TipoMovimentoMagazzino;
      const dataRaw = riga.datamovimento ?? riga.dataMovimento ?? '';

      return {
        id: riga.id ? String(riga.id) : `mov-${idx}`,
        dataMovimento: normalizzaDataGgMmAaaa(dataRaw),
        tipo: tipoVal,
        articolo: articoloVal,
        taglia: normalizzaTagliaPerArticolo(articoloVal, tagliaVal),
        quantita: Number(riga.quantita ?? 0),
        tesserato: riga.tesserato ? String(riga.tesserato) : '',
        squadra: riga.squadra ? String(riga.squadra) : '',
        note: riga.note ? String(riga.note) : '',
        consegnato: Boolean(riga.consegnato),
        dataConsegna:
          riga.dataconsegna || riga.dataConsegna
            ? String(riga.dataconsegna ?? riga.dataConsegna)
            : undefined,
      };
    });

    setMovimentiMagazzino(mappati);
  }

  const statoMagazzino = useMemo(
    () => calcolaStatoGiacenzeMagazzino(movimentiMagazzino),
    [movimentiMagazzino]
  );

  const matriceGiacenze = statoMagazzino.matrice;
  const totalePezziMagazzino = statoMagazzino.totaleInMagazzino;
  const totaleAssegnatiInAttesa = statoMagazzino.totaleAssegnatiInAttesa;
  const totaleDisponibiliLiberi = statoMagazzino.totaleDisponibiliLiberi;
  const totaleDistribuiti = statoMagazzino.totaleDistribuiti;

  const movimentiFiltrati = useMemo(() => {
    return movimentiMagazzino.filter((mov) => {
      if (filtroArticoloMagazzino !== 'tutti' && mov.articolo !== filtroArticoloMagazzino) {
        return false;
      }
      if (filtroTagliaMagazzino !== 'tutte') {
        if (articoloSenzaTaglia(mov.articolo)) {
          return false;
        }
        const tagliaMovimento = normalizzaTagliaPerArticolo(mov.articolo, mov.taglia);
        if (tagliaMovimento !== filtroTagliaMagazzino) {
          return false;
        }
      }
      if (filtroTipoMovimento !== 'tutti') {
        if (filtroTipoMovimento === 'assegnazioneAperta') {
          if (!movimentoAssegnazioneInAttesa(mov)) return false;
        } else if (mov.tipo !== filtroTipoMovimento) {
          return false;
        }
      }
      return true;
    });
  }, [
    movimentiMagazzino,
    filtroArticoloMagazzino,
    filtroTagliaMagazzino,
    filtroTipoMovimento,
  ]);

  function apriSelettoreCalendarioMagazzino() {
    const elementoInput = inputCalendarioMagazzinoRef.current;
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

  function reimpostaFormMagazzino() {
    setIdMovimentoInModifica(null);
    setConsegnatoInModifica(false);
    setDataConsegnaInModifica(undefined);
    setDataMovimentoForm(ottieniDataOggiGgMmAaaa());
    setTipoMovimentoForm('carico');
    setArticoloForm('Magliette da gara');
    setTagliaForm('M');
    setQuantitaForm('1');
    setTesseratoForm('');
    setSquadraMovimentoForm('');
    setNoteMovimentoForm('');
    setErroreMagazzino('');
  }

  function avviaModificaMovimentoMagazzino(mov: MovimentoMagazzino) {
    setErroreMagazzino('');
    onSuccesso('');
    setIdMovimentoInModifica(mov.id);
    setConsegnatoInModifica(Boolean(mov.consegnato));
    setDataConsegnaInModifica(mov.dataConsegna);
    setDataMovimentoForm(normalizzaDataGgMmAaaa(mov.dataMovimento));
    setTipoMovimentoForm(mov.tipo);
    setArticoloForm(mov.articolo);
    setTagliaForm(normalizzaTagliaPerArticolo(mov.articolo, mov.taglia));
    setQuantitaForm(String(mov.quantita));
    setTesseratoForm(mov.tesserato);
    setSquadraMovimentoForm(mov.squadra);
    setNoteMovimentoForm(mov.note);
  }

  async function gestisciRegistraMovimentoMagazzino(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreMagazzino('');
    onSuccesso('');

    const dataPulita = normalizzaDataGgMmAaaa(dataMovimentoForm);
    if (!dataGgMmAaaaValida(dataPulita)) {
      setErroreMagazzino('Inserisci una data valida nel formato gg/mm/aaaa.');
      return;
    }

    const qtaNumerica = Number(quantitaForm);
    if (!Number.isInteger(qtaNumerica) || qtaNumerica <= 0) {
      setErroreMagazzino('Inserisci una quantità intera maggiore di zero.');
      return;
    }

    const tagliaEffettiva = normalizzaTagliaPerArticolo(articoloForm, tagliaForm);
    const chiaveArticoloTaglia = `${articoloForm}|${tagliaEffettiva}`;
    const statoBase = calcolaStatoConEsclusione(
      movimentiMagazzino,
      idMovimentoInModifica
    );
    const cellaGiacenza = statoBase.matrice.get(chiaveArticoloTaglia) ?? {
      totale: 0,
      assegnati: 0,
      disponibili: 0,
    };

    const tesseratoPulito = tesseratoForm.trim();
    if (
      (tipoMovimentoForm === 'assegnazione' || tipoMovimentoForm === 'distribuzione') &&
      !tesseratoPulito
    ) {
      setErroreMagazzino(
        tipoMovimentoForm === 'assegnazione'
          ? 'Indica il nominativo dell’atleta a cui assegnare il capo.'
          : 'Indica il nominativo dell’atleta a cui distribuire il capo.'
      );
      return;
    }

    const etichettaTaglia = articoloSenzaTaglia(articoloForm)
      ? 'senza taglia'
      : `taglia ${tagliaEffettiva}`;

    if (tipoMovimentoForm === 'assegnazione') {
      if (qtaNumerica > cellaGiacenza.disponibili) {
        setErroreMagazzino(
          `Disponibilità libera insufficiente per assegnare ${articoloForm} (${etichettaTaglia}; disponibili liberi: ${cellaGiacenza.disponibili}, in attesa di consegna: ${cellaGiacenza.assegnati}).`
        );
        return;
      }
    } else if (tipoMovimentoForm === 'distribuzione') {
      const assegnazioniAperteAtleta = movimentiMagazzino
        .filter(
          (m) =>
            m.id !== idMovimentoInModifica &&
            movimentoAssegnazioneInAttesa(m) &&
            m.articolo === articoloForm &&
            normalizzaTagliaPerArticolo(m.articolo, m.taglia) === tagliaEffettiva &&
            normalizzaTesto(m.tesserato) === normalizzaTesto(tesseratoPulito)
        )
        .reduce((acc, m) => acc + m.quantita, 0);

      const quotaCopertaDaAssegnazioneAtleta = Math.min(
        qtaNumerica,
        assegnazioniAperteAtleta
      );
      const quotaDaDisponibiliLiberi = qtaNumerica - quotaCopertaDaAssegnazioneAtleta;

      if (qtaNumerica > cellaGiacenza.totale) {
        setErroreMagazzino(
          `Giacenza totale insufficiente per ${articoloForm} (${etichettaTaglia}; totale a magazzino: ${cellaGiacenza.totale}).`
        );
        return;
      }

      if (quotaDaDisponibiliLiberi > cellaGiacenza.disponibili) {
        setErroreMagazzino(
          `Disponibilità libera insufficiente per ${articoloForm} (${etichettaTaglia}; disponibili liberi: ${cellaGiacenza.disponibili}, impegnati per altri atleti: ${
            cellaGiacenza.assegnati - quotaCopertaDaAssegnazioneAtleta
          }).`
        );
        return;
      }
    }

    const statoConsegnatoFinale =
      tipoMovimentoForm === 'distribuzione'
        ? true
        : tipoMovimentoForm === 'assegnazione'
        ? idMovimentoInModifica
          ? consegnatoInModifica
          : false
        : false;

    const dataConsegnaFinale =
      tipoMovimentoForm === 'distribuzione'
        ? dataConsegnaInModifica || dataPulita
        : statoConsegnatoFinale
        ? dataConsegnaInModifica || dataPulita
        : undefined;

    if (idMovimentoInModifica) {
      const recordAggiornato = {
        datamovimento: dataPulita,
        tipo: tipoMovimentoForm,
        articolo: articoloForm,
        taglia: tagliaEffettiva,
        quantita: qtaNumerica,
        tesserato: tesseratoPulito,
        squadra: squadraMovimentoForm.trim(),
        note: noteMovimentoForm.trim(),
        consegnato: statoConsegnatoFinale,
        dataconsegna: dataConsegnaFinale ?? null,
      };

      const { error } = await supabase
        .from(TABELLA_MAGAZZINO_DB)
        .update(recordAggiornato)
        .eq('id', idMovimentoInModifica);

      if (error) {
        setErroreMagazzino(
          `Errore aggiornamento movimento su database: ${error.message}`
        );
        return;
      }

      await caricaMovimentiMagazzinoDb();
      onSuccesso(
        `Movimento aggiornato: ${qtaNumerica} pz di ${articoloForm} (${etichettaTaglia}) · ${tipoMovimentoForm}.`
      );
      reimpostaFormMagazzino();
      return;
    }

    const nuovoMovimento: MovimentoMagazzino = {
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataMovimento: dataPulita,
      tipo: tipoMovimentoForm,
      articolo: articoloForm,
      taglia: tagliaEffettiva,
      quantita: qtaNumerica,
      tesserato: tesseratoPulito,
      squadra: squadraMovimentoForm.trim(),
      note: noteMovimentoForm.trim(),
      consegnato: tipoMovimentoForm === 'distribuzione',
      dataConsegna: tipoMovimentoForm === 'distribuzione' ? dataPulita : undefined,
    };

    const { error: erroreInsert } = await supabase.from(TABELLA_MAGAZZINO_DB).insert([
      {
        id: nuovoMovimento.id,
        datamovimento: nuovoMovimento.dataMovimento,
        tipo: nuovoMovimento.tipo,
        articolo: nuovoMovimento.articolo,
        taglia: nuovoMovimento.taglia,
        quantita: nuovoMovimento.quantita,
        tesserato: nuovoMovimento.tesserato,
        squadra: nuovoMovimento.squadra,
        note: nuovoMovimento.note,
        consegnato: nuovoMovimento.consegnato,
        dataconsegna: nuovoMovimento.dataConsegna ?? null,
      },
    ]);

    if (erroreInsert) {
      setErroreMagazzino(
        `Errore salvataggio movimento su database: ${erroreInsert.message}`
      );
      return;
    }

    if (tipoMovimentoForm === 'distribuzione' && tesseratoPulito) {
      let residuoDaScalare = qtaNumerica;
      const assegnazioniDaChiudere = movimentiMagazzino.filter((item) => {
        if (residuoDaScalare <= 0) return false;
        if (
          movimentoAssegnazioneInAttesa(item) &&
          item.articolo === articoloForm &&
          normalizzaTagliaPerArticolo(item.articolo, item.taglia) === tagliaEffettiva &&
          normalizzaTesto(item.tesserato) === normalizzaTesto(tesseratoPulito) &&
          item.quantita <= residuoDaScalare
        ) {
          residuoDaScalare -= item.quantita;
          return true;
        }
        return false;
      });

      for (let i = 0; i < assegnazioniDaChiudere.length; i += 1) {
        const assItem = assegnazioniDaChiudere[i];
        await supabase
          .from(TABELLA_MAGAZZINO_DB)
          .update({ consegnato: true, dataconsegna: dataPulita })
          .eq('id', assItem.id);
      }
    }

    await caricaMovimentiMagazzinoDb();

    const etichettaArticolo = articoloSenzaTaglia(articoloForm)
      ? `${articoloForm} (senza taglia)`
      : `${articoloForm} (taglia ${tagliaEffettiva})`;

    reimpostaFormMagazzino();

    if (tipoMovimentoForm === 'carico') {
      onSuccesso(
        `Caricati ${qtaNumerica} pz di ${etichettaArticolo} in data ${dataPulita}.`
      );
    } else if (tipoMovimentoForm === 'assegnazione') {
      onSuccesso(
        `Assegnati ${qtaNumerica} pz di ${etichettaArticolo} a ${tesseratoPulito} (in attesa di consegna · restano in magazzino).`
      );
    } else {
      onSuccesso(
        `Distribuiti/consegnati ${qtaNumerica} pz di ${etichettaArticolo} a ${tesseratoPulito} in data ${dataPulita}.`
      );
    }
  }

  async function gestisciConsegnaAssegnazione(idAssegnazione: string) {
    setErroreMagazzino('');
    onSuccesso('');

    const assegnazioneTarget = movimentiMagazzino.find(
      (item) => item.id === idAssegnazione
    );
    if (!assegnazioneTarget || !movimentoAssegnazioneInAttesa(assegnazioneTarget)) {
      return;
    }

    const dataConsegnaOggi = ottieniDataOggiGgMmAaaa();
    const tagliaEffettiva = normalizzaTagliaPerArticolo(
      assegnazioneTarget.articolo,
      assegnazioneTarget.taglia
    );

    const movimentoDistribuzione: MovimentoMagazzino = {
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataMovimento: dataConsegnaOggi,
      tipo: 'distribuzione',
      articolo: assegnazioneTarget.articolo,
      taglia: tagliaEffettiva,
      quantita: assegnazioneTarget.quantita,
      tesserato: assegnazioneTarget.tesserato,
      squadra: assegnazioneTarget.squadra,
      note: assegnazioneTarget.note
        ? `${assegnazioneTarget.note} (da assegnazione del ${assegnazioneTarget.dataMovimento})`
        : `Consegna assegnazione del ${assegnazioneTarget.dataMovimento}`,
      consegnato: true,
      dataConsegna: dataConsegnaOggi,
    };

    const { error: erroreInsertDistribuzione } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .insert([
        {
          id: movimentoDistribuzione.id,
          datamovimento: movimentoDistribuzione.dataMovimento,
          tipo: movimentoDistribuzione.tipo,
          articolo: movimentoDistribuzione.articolo,
          taglia: movimentoDistribuzione.taglia,
          quantita: movimentoDistribuzione.quantita,
          tesserato: movimentoDistribuzione.tesserato,
          squadra: movimentoDistribuzione.squadra,
          note: movimentoDistribuzione.note,
          consegnato: true,
          dataconsegna: dataConsegnaOggi,
        },
      ]);

    if (erroreInsertDistribuzione) {
      setErroreMagazzino(
        `Errore registrazione consegna su database: ${erroreInsertDistribuzione.message}`
      );
      return;
    }

    const { error: erroreUpdateAssegnazione } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .update({ consegnato: true, dataconsegna: dataConsegnaOggi })
      .eq('id', idAssegnazione);

    if (erroreUpdateAssegnazione) {
      setErroreMagazzino(
        `Errore aggiornamento stato assegnazione su database: ${erroreUpdateAssegnazione.message}`
      );
      return;
    }

    await caricaMovimentiMagazzinoDb();

    const etichettaTaglia = articoloSenzaTaglia(assegnazioneTarget.articolo)
      ? 'senza taglia'
      : `taglia ${tagliaEffettiva}`;

    onSuccesso(
      `Consegnati ${assegnazioneTarget.quantita} pz di ${assegnazioneTarget.articolo} (${etichettaTaglia}) a ${assegnazioneTarget.tesserato} e scaricati dal magazzino.`
    );
  }

  async function gestisciEliminaMovimentoMagazzino(idMovimento: string) {
    setErroreMagazzino('');

    const { error } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .delete()
      .eq('id', idMovimento);

    if (error) {
      setErroreMagazzino(
        `Errore eliminazione movimento su database: ${error.message}`
      );
      return;
    }

    if (idMovimentoInModifica === idMovimento) {
      reimpostaFormMagazzino();
    }

    await caricaMovimentiMagazzinoDb();
  }

  const disabilitaTagliaForm = articoloSenzaTaglia(articoloForm);
  const tagliaFormEffettiva = normalizzaTagliaPerArticolo(articoloForm, tagliaForm);

  return (
            <div className="space-y-5">
              {/* Riepilogo KPI Magazzino: Giacenza Totale, Assegnati da consegnare, Disponibili liberi */}
              <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded border border-slate-300 bg-white p-4 shadow-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    In magazzino (totale)
                  </div>
                  <div className="mt-1 text-2xl font-bold text-slate-900">
                    {totalePezziMagazzino}{' '}
                    <span className="text-xs font-medium text-slate-500">pz</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Include capi assegnati in attesa di consegna
                  </p>
                </div>

                <div className="rounded border border-amber-300 bg-amber-50/50 p-4 shadow-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    Assegnati da consegnare
                  </div>
                  <div className="mt-1 text-2xl font-bold text-amber-900">
                    {totaleAssegnatiInAttesa}{' '}
                    <span className="text-xs font-medium text-amber-700">pz</span>
                  </div>
                  <p className="mt-1 text-[11px] text-amber-800">
                    Impegnati ad atleti, ancora in magazzino
                  </p>
                </div>

                <div className="rounded border border-emerald-300 bg-emerald-50/50 p-4 shadow-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Disponibili liberi
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-900">
                    {totaleDisponibiliLiberi}{' '}
                    <span className="text-xs font-medium text-emerald-700">pz</span>
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-800">
                    Liberi per nuove assegnazioni o uscite
                  </p>
                </div>

                <div className="rounded border border-slate-300 bg-white p-4 shadow-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Consegnati / Distribuiti
                  </div>
                  <div className="mt-1 text-2xl font-bold text-blue-700">
                    {totaleDistribuiti}{' '}
                    <span className="text-xs font-medium text-slate-500">pz</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {caricamentoMagazzinoDb
                      ? 'Sincronizzazione DB...'
                      : `DB ${TABELLA_MAGAZZINO_DB} · ${movimentiMagazzino.length} movimenti`}
                  </p>
                </div>
              </section>

              {/* Form Carico / Assegnazione / Distribuzione + Modifica */}
              <section className="rounded border border-slate-300 bg-white p-5 shadow-xs">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
                      {idMovimentoInModifica
                        ? '+ Modifica Movimento Magazzino'
                        : '+ Carico, Assegnazione o Distribuzione Materiale Sportivo'}
                    </h2>
                    {idMovimentoInModifica && (
                      <button
                        type="button"
                        onClick={reimpostaFormMagazzino}
                        className="rounded border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Annulla modifica
                      </button>
                    )}
                  </div>

                  <div className="inline-flex flex-wrap rounded border border-slate-300 bg-slate-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setTipoMovimentoForm('carico');
                        setErroreMagazzino('');
                      }}
                      className={`rounded px-3 py-1 font-semibold ${
                        tipoMovimentoForm === 'carico'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Carico
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTipoMovimentoForm('assegnazione');
                        setErroreMagazzino('');
                      }}
                      className={`rounded px-3 py-1 font-semibold ${
                        tipoMovimentoForm === 'assegnazione'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Assegnazione (in attesa)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTipoMovimentoForm('distribuzione');
                        setErroreMagazzino('');
                      }}
                      className={`rounded px-3 py-1 font-semibold ${
                        tipoMovimentoForm === 'distribuzione'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Distribuzione / Scarico
                    </button>
                  </div>
                </div>

                {erroreMagazzino && (
                  <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                    {erroreMagazzino}
                  </div>
                )}

                <form
                  onSubmit={(evento) => void gestisciRegistraMovimentoMagazzino(evento)}
                  className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
                >
                  <div className="md:col-span-2">
                    <label
                      htmlFor="inputDataMovimentoMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Data *
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="inputDataMovimentoMagazzino"
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        placeholder="gg/mm/aaaa"
                        value={dataMovimentoForm}
                        onChange={(evento) =>
                          setDataMovimentoForm(formattaMascheraData(evento.target.value))
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Apri calendario per selezionare la data del movimento"
                        onClick={apriSelettoreCalendarioMagazzino}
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
                        ref={inputCalendarioMagazzinoRef}
                        type="date"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={dataGgMmAaaaInIso(dataMovimentoForm)}
                        onChange={(evento) => {
                          if (evento.target.value) {
                            setDataMovimentoForm(
                              normalizzaDataGgMmAaaa(evento.target.value)
                            );
                          }
                        }}
                        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor="selectArticoloMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Articolo *
                    </label>
                    <select
                      id="selectArticoloMagazzino"
                      value={articoloForm}
                      onChange={(evento) => {
                        const nuovoArt = evento.target.value as ArticoloMagazzino;
                        setArticoloForm(nuovoArt);
                        if (!articoloSenzaTaglia(nuovoArt) && tagliaForm === 'Unica') {
                          setTagliaForm('M');
                        }
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {ARTICOLI_MAGAZZINO.map((art) => (
                        <option key={art} value={art}>
                          {art}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor="selectTagliaMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      {disabilitaTagliaForm ? 'Taglia (non prevista)' : 'Taglia *'}
                    </label>
                    <select
                      id="selectTagliaMagazzino"
                      disabled={disabilitaTagliaForm}
                      value={tagliaFormEffettiva}
                      onChange={(evento) =>
                        setTagliaForm(evento.target.value as TagliaMagazzino)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                    >
                      {disabilitaTagliaForm ? (
                        <option value="Unica">— Senza taglia</option>
                      ) : (
                        TAGLIE_MAGAZZINO.map((tg) => (
                          <option key={tg} value={tg}>
                            {tg}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="md:col-span-1">
                    <label
                      htmlFor="inputQuantitaMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Qtà *
                    </label>
                    <input
                      id="inputQuantitaMagazzino"
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={quantitaForm}
                      onChange={(evento) => setQuantitaForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label
                      htmlFor="inputTesseratoMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Atleta / Tesserato{' '}
                      {tipoMovimentoForm === 'carico' ? '(opzionale)' : '*'}
                    </label>
                    <input
                      id="inputTesseratoMagazzino"
                      type="text"
                      placeholder="Nome e cognome atleta..."
                      value={tesseratoForm}
                      onChange={(evento) => setTesseratoForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor="selectSquadraMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Squadra
                    </label>
                    <select
                      id="selectSquadraMagazzino"
                      value={squadraMovimentoForm}
                      onChange={(evento) => setSquadraMovimentoForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="">Nessuna / Generale</option>
                      {listaSquadre.map((sq) => (
                        <option key={sq.id} value={sq.name}>
                          {sq.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-9">
                    <label
                      htmlFor="inputNoteMagazzino"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Note
                    </label>
                    <input
                      id="inputNoteMagazzino"
                      type="text"
                      placeholder="es. Numero maglia, data prevista consegna, kit completo..."
                      value={noteMovimentoForm}
                      onChange={(evento) => setNoteMovimentoForm(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      className={`w-full rounded border px-4 py-1.5 text-xs font-semibold text-white ${
                        idMovimentoInModifica
                          ? 'border-amber-700 bg-amber-600 hover:bg-amber-700'
                          : tipoMovimentoForm === 'carico'
                          ? 'border-emerald-700 bg-emerald-600 hover:bg-emerald-700'
                          : tipoMovimentoForm === 'assegnazione'
                          ? 'border-amber-700 bg-amber-600 hover:bg-amber-700'
                          : 'border-blue-700 bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {idMovimentoInModifica
                        ? 'Aggiorna Movimento'
                        : tipoMovimentoForm === 'carico'
                        ? 'Registra Carico'
                        : tipoMovimentoForm === 'assegnazione'
                        ? 'Registra Assegnazione'
                        : 'Registra Distribuzione'}
                    </button>
                  </div>
                </form>
              </section>

              {/* Matrice Giacenze: Totale in magazzino, Disponibili liberi e Assegnati in attesa */}
              <section className="overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-200/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                  <span>
                    Giacenze per Articolo e Taglia · <strong>Totale</strong> in magazzino
                    (<strong>Liberi</strong> / <strong>Ass.</strong> in attesa di
                    consegna)
                  </span>
                  <span>Clicca una cella per preselezionare articolo e taglia</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-slate-800 text-[11px] font-bold text-white">
                        <th className="border border-slate-700 px-3 py-2">Articolo</th>
                        {TAGLIE_MAGAZZINO.map((tagliaItem) => (
                          <th
                            key={tagliaItem}
                            className="w-28 border border-slate-700 px-2 py-2 text-center"
                          >
                            {tagliaItem}
                          </th>
                        ))}
                        <th className="w-32 border border-slate-700 bg-slate-900 px-2 py-2 text-center">
                          Totale Articolo
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ARTICOLI_MAGAZZINO.map((articoloItem, idxArt) => {
                        const senzaTaglia = articoloSenzaTaglia(articoloItem);
                        let totaleArticolo = 0;
                        let assegnatiArticolo = 0;
                        let disponibiliArticolo = 0;

                        TAGLIE_MAGAZZINO.forEach((tg) => {
                          const cella = matriceGiacenze.get(`${articoloItem}|${tg}`);
                          if (cella) {
                            totaleArticolo += cella.totale;
                            assegnatiArticolo += cella.assegnati;
                            disponibiliArticolo += cella.disponibili;
                          }
                        });

                        return (
                          <tr
                            key={articoloItem}
                            className={idxArt % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                          >
                            <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                              <div>{articoloItem}</div>
                              {senzaTaglia && (
                                <div className="text-[10px] font-normal text-slate-500">
                                  Senza taglia
                                </div>
                              )}
                            </td>
                            {TAGLIE_MAGAZZINO.map((tagliaItem) => {
                              if (senzaTaglia && tagliaItem !== 'Unica') {
                                return (
                                  <td
                                    key={`${articoloItem}-${tagliaItem}`}
                                    className="border border-slate-300 bg-slate-100/80 px-2 py-2 text-center font-mono text-slate-400"
                                  >
                                    —
                                  </td>
                                );
                              }

                              const cella = matriceGiacenze.get(
                                `${articoloItem}|${tagliaItem}`
                              ) ?? {
                                totale: 0,
                                assegnati: 0,
                                disponibili: 0,
                              };

                              const classeCella =
                                cella.totale <= 0
                                  ? 'bg-red-50/70 text-red-800'
                                  : cella.disponibili <= 0
                                  ? 'bg-amber-50/80 text-amber-950'
                                  : 'bg-emerald-50/50 text-slate-900';

                              return (
                                <td
                                  key={`${articoloItem}-${tagliaItem}`}
                                  onClick={() => {
                                    setArticoloForm(articoloItem);
                                    setTagliaForm(tagliaItem);
                                    setErroreMagazzino('');
                                  }}
                                  className={`cursor-pointer border border-slate-300 px-2 py-1.5 text-center font-mono ${classeCella} hover:brightness-95`}
                                >
                                  <div className="text-xs font-bold">{cella.totale}</div>
                                  <div className="text-[10px] leading-tight text-slate-600">
                                    {cella.disponibili} lib
                                    {cella.assegnati > 0 ? ` · ${cella.assegnati} ass` : ''}
                                  </div>
                                </td>
                              );
                            })}
                            <td className="border border-slate-300 bg-slate-100 px-2 py-1.5 text-center font-mono text-slate-900">
                              <div className="text-xs font-bold">{totaleArticolo}</div>
                              <div className="text-[10px] leading-tight text-slate-600">
                                {disponibiliArticolo} lib
                                {assegnatiArticolo > 0
                                  ? ` · ${assegnatiArticolo} ass`
                                  : ''}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Storico Movimenti con Modifica, Consegna rapida ed Elimina */}
              <section className="overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-200/80 px-3 py-2 text-xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Registro Movimenti ({movimentiFiltrati.length})
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filtra movimenti per tipo"
                      value={filtroTipoMovimento}
                      onChange={(evento) => setFiltroTipoMovimento(evento.target.value)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="tutti">Tutti i movimenti</option>
                      <option value="carico">Solo carichi</option>
                      <option value="assegnazioneAperta">
                        Assegnazioni in attesa di consegna
                      </option>
                      <option value="assegnazione">Tutte le assegnazioni</option>
                      <option value="distribuzione">Solo distribuzioni / scarichi</option>
                    </select>

                    <select
                      aria-label="Filtra movimenti per articolo"
                      value={filtroArticoloMagazzino}
                      onChange={(evento) =>
                        setFiltroArticoloMagazzino(evento.target.value)
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="tutti">Tutti gli articoli</option>
                      {ARTICOLI_MAGAZZINO.map((art) => (
                        <option key={art} value={art}>
                          {art}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filtra movimenti per taglia"
                      value={filtroTagliaMagazzino}
                      onChange={(evento) => setFiltroTagliaMagazzino(evento.target.value)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="tutte">Tutte le taglie</option>
                      {TAGLIE_MAGAZZINO.map((tg) => (
                        <option key={tg} value={tg}>
                          {tg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-[11px] font-semibold text-slate-700">
                        <th className="border border-slate-300 px-2.5 py-1.5">Data</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Tipo / Stato</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Articolo</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                          Taglia
                        </th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                          Qtà
                        </th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Atleta</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Squadra</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Note</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                          Azioni
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white">
                      {movimentiFiltrati.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="border border-slate-300 px-4 py-8 text-center text-slate-500"
                          >
                            Nessun movimento registrato in magazzino. Usa il modulo qui
                            sopra per caricare, assegnare ad un atleta o distribuire.
                          </td>
                        </tr>
                      ) : (
                        movimentiFiltrati.map((mov) => {
                          const inAttesa = movimentoAssegnazioneInAttesa(mov);
                          const inModifica = idMovimentoInModifica === mov.id;
                          return (
                            <tr
                              key={mov.id}
                              className={
                                inModifica ? 'bg-amber-50/90' : 'hover:bg-slate-50'
                              }
                            >
                              <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5 font-mono text-slate-800">
                                {mov.dataMovimento}
                              </td>
                              <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5">
                                {mov.tipo === 'carico' && (
                                  <span className="inline-flex rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                    Carico
                                  </span>
                                )}
                                {mov.tipo === 'assegnazione' && inAttesa && (
                                  <span className="inline-flex rounded border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                                    Assegnato · In attesa
                                  </span>
                                )}
                                {mov.tipo === 'assegnazione' && !inAttesa && (
                                  <span className="inline-flex rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                    Assegnato · Consegnato
                                    {mov.dataConsegna ? ` (${mov.dataConsegna})` : ''}
                                  </span>
                                )}
                                {mov.tipo === 'distribuzione' && (
                                  <span className="inline-flex rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                                    Distribuzione / Scarico
                                  </span>
                                )}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                                {mov.articolo}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                                {formattaTagliaVisuale(mov.articolo, mov.taglia)}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                                {mov.tipo === 'carico'
                                  ? `+${mov.quantita}`
                                  : mov.tipo === 'assegnazione'
                                  ? `${mov.quantita}`
                                  : `-${mov.quantita}`}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                                {mov.tesserato || '—'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800">
                                {mov.squadra || '—'}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                                {mov.note || '—'}
                              </td>
                              <td className="whitespace-nowrap border border-slate-300 px-2 py-1 text-center">
                                <div className="inline-flex items-center gap-1">
                                  {inAttesa && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void gestisciConsegnaAssegnazione(mov.id)
                                      }
                                      className="rounded border border-blue-700 bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                                    >
                                      Consegna ora
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => avviaModificaMovimentoMagazzino(mov)}
                                    className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                                  >
                                    Modifica
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void gestisciEliminaMovimentoMagazzino(mov.id)
                                    }
                                    className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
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
            </div>
  );
}

