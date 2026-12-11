import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import type {
  ArticoloMagazzino,
  TagliaMagazzino,
  TipoMovimentoMagazzino,
  MovimentoMagazzino,
  OpzioneEntita,
} from '../types/gestionale';
import {
  ARTICOLI_MAGAZZINO,
  TAGLIE_MAGAZZINO,
  articoloSenzaTaglia,
  normalizzaTagliaPerArticolo,
  formattaTagliaVisuale,
  movimentoAssegnazioneInAttesa,
  calcolaStatoGiacenzeMagazzino,
  calcolaStatoConEsclusione,
  CHIAVE_STORAGE_MAGAZZINO,
  TABELLA_MAGAZZINO_DB,
  normalizzaTesto,
  formattaMascheraData,
  normalizzaDataGgMmAaaa,
  dataGgMmAaaaValida,
  dataGgMmAaaaInIso,
  ottieniDataOggiGgMmAaaa,
} from '../utils/gestionaleUtils';

export interface MagazzinoSectionProps {
  listaSquadre: OpzioneEntita[];
  triggerSyncDb: number;
  triggerPopupArticoli?: number;
  onSuccesso: (msg: string) => void;
}

interface VoceArticoloDb {
  id: string;
  vocearticolo: string;
  costosocieta: number;
  costoassociato: number;
}

interface MovimentoEsteso extends MovimentoMagazzino {
  costosocieta: number;
  costoassociato: number;
  pagato: boolean;
}

interface EconomiaArticoloRiga {
  prezzoSocieta: number;
  prezzoAtleta: number;
  qtaCaricata: number;
  qtaScaricata: number;
  valoreCaricatoSocieta: number;
  valoreScaricatoAtleta: number;
  valoreScaricatoSocieta: number;
  incassato: number;
  daIncassare: number;
  margineScaricato: number;
}

type MappaTagliaUnica = Record<string, boolean>;

const chiaveTagliaUnicaStorage = 'gestionaleArticoliTagliaUnica';

function caricaMappaTagliaUnica(): MappaTagliaUnica {
  try {
    const grezzo = window.localStorage.getItem(chiaveTagliaUnicaStorage);
    if (!grezzo) return {};
    const oggetto = JSON.parse(grezzo) as Record<string, unknown>;
    const mappaPulita: MappaTagliaUnica = {};
    Object.keys(oggetto).forEach((chiave) => {
      mappaPulita[chiave] = Boolean(oggetto[chiave]);
    });
    return mappaPulita;
  } catch {
    return {};
  }
}

function formattaEuro(valore: number): string {
  const sicuro = Number.isFinite(valore) ? valore : 0;
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(sicuro);
}

function parseImportoEuro(valore: string): number {
  const pulito = String(valore ?? '')
    .replace(',', '.')
    .replace(/[^0-9.-]/g, '')
    .trim();
  const numero = Number(pulito);
  return Number.isFinite(numero) && numero >= 0
    ? Math.round(numero * 100) / 100
    : 0;
}

export default function MagazzinoSection({
  listaSquadre,
  triggerSyncDb,
  triggerPopupArticoli = 0,
  onSuccesso,
}: MagazzinoSectionProps) {
  const [movimentiMagazzino, setMovimentiMagazzino] = useState<MovimentoEsteso[]>(
    () => {
      try {
        const salvati = window.localStorage.getItem(CHIAVE_STORAGE_MAGAZZINO);
        const rawList = salvati
          ? (JSON.parse(salvati) as Record<string, unknown>[])
          : [];
        return rawList.map((item, idx) => ({
          id: String(item.id ?? `mov-local-${idx}`),
          dataMovimento: normalizzaDataGgMmAaaa(item.dataMovimento ?? ''),
          tipo: (item.tipo ?? 'carico') as TipoMovimentoMagazzino,
          articolo: String(
            item.articolo ?? 'Magliette da gara'
          ) as ArticoloMagazzino,
          taglia: normalizzaTagliaPerArticolo(
            String(item.articolo ?? 'Magliette da gara') as ArticoloMagazzino,
            String(item.taglia ?? 'M') as TagliaMagazzino
          ),
          quantita: Number(item.quantita ?? 0),
          tesserato: item.tesserato ? String(item.tesserato) : '',
          squadra: item.squadra ? String(item.squadra) : '',
          note: item.note ? String(item.note) : '',
          consegnato: Boolean(item.consegnato),
          dataConsegna: item.dataConsegna ? String(item.dataConsegna) : undefined,
          costosocieta: parseImportoEuro(
            String(item.costosocieta ?? item.costoSocieta ?? 0)
          ),
          costoassociato: parseImportoEuro(
            String(item.costoassociato ?? item.costoAssociato ?? 0)
          ),
          pagato: Boolean(item.pagato),
        }));
      } catch {
        return [];
      }
    }
  );

  const [listinoArticoli, setListinoArticoli] = useState<VoceArticoloDb[]>(() =>
    ARTICOLI_MAGAZZINO.map((voce, idx) => ({
      id: `art-default-${idx}`,
      vocearticolo: voce,
      costosocieta: 0,
      costoassociato: 0,
    }))
  );

  const [mappaTagliaUnica, setMappaTagliaUnica] = useState<MappaTagliaUnica>(() =>
    caricaMappaTagliaUnica()
  );

  const [caricamentoMagazzinoDb, setCaricamentoMagazzinoDb] = useState<boolean>(false);
  const [idMovimentoInModifica, setIdMovimentoInModifica] = useState<string | null>(
    null
  );
  const [consegnatoInModifica, setConsegnatoInModifica] = useState<boolean>(false);
  const [dataConsegnaInModifica, setDataConsegnaInModifica] = useState<
    string | undefined
  >(undefined);

  const [dataMovimentoForm, setDataMovimentoForm] = useState<string>(() =>
    ottieniDataOggiGgMmAaaa()
  );
  const [tipoMovimentoForm, setTipoMovimentoForm] =
    useState<TipoMovimentoMagazzino>('carico');
  const [articoloForm, setArticoloForm] =
    useState<ArticoloMagazzino>('Magliette da gara');
  const [tagliaForm, setTagliaForm] = useState<TagliaMagazzino>('M');
  const [quantitaForm, setQuantitaForm] = useState<string>('1');
  const [costoSocietaForm, setCostoSocietaForm] = useState<string>('0.00');
  const [costoAssociatoForm, setCostoAssociatoForm] = useState<string>('0.00');
  const [pagatoForm, setPagatoForm] = useState<boolean>(false);
  const [tesseratoForm, setTesseratoForm] = useState<string>('');
  const [squadraMovimentoForm, setSquadraMovimentoForm] = useState<string>('');
  const [noteMovimentoForm, setNoteMovimentoForm] = useState<string>('');

  const [popupArticoliAperto, setPopupArticoliAperto] = useState<boolean>(false);
  const [idArticoloInModifica, setIdArticoloInModifica] = useState<string | null>(
    null
  );
  const [voceArticoloForm, setVoceArticoloForm] = useState<string>('');
  const [prezzoSocietaForm, setPrezzoSocietaForm] = useState<string>('0.00');
  const [prezzoAtletaForm, setPrezzoAtletaForm] = useState<string>('0.00');
  const [sceltaTagliaUnicaForm, setSceltaTagliaUnicaForm] = useState<'si' | 'no' | ''>('');
  const [salvataggioArticoloInCorso, setSalvataggioArticoloInCorso] =
    useState<boolean>(false);
  const [eliminazioneArticoloId, setEliminazioneArticoloId] = useState<string | null>(
    null
  );

  const [erroreMagazzino, setErroreMagazzino] = useState<string>('');
  const [filtroArticoloMagazzino, setFiltroArticoloMagazzino] =
    useState<string>('tutti');
  const [filtroTagliaMagazzino, setFiltroTagliaMagazzino] =
    useState<string>('tutte');
  const [filtroTipoMovimento, setFiltroTipoMovimento] = useState<string>('tutti');
  const [filtroPagamento, setFiltroPagamento] = useState<string>('tutti');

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
    try {
      window.localStorage.setItem(
        chiaveTagliaUnicaStorage,
        JSON.stringify(mappaTagliaUnica)
      );
    } catch {
      // ignora errori storage
    }
  }, [mappaTagliaUnica]);

  useEffect(() => {
    void caricaDatiMagazzinoCompleti();
  }, []);

  useEffect(() => {
    if (triggerSyncDb > 0) {
      void caricaDatiMagazzinoCompleti();
    }
  }, [triggerSyncDb]);

  useEffect(() => {
    if (triggerPopupArticoli > 0) {
      apriModaleArticoli();
    }
  }, [triggerPopupArticoli]);

  function trovaArticoloInListino(
    nomeArticolo: string,
    elenco: VoceArticoloDb[] = listinoArticoli
  ): VoceArticoloDb | undefined {
    const chiave = normalizzaTesto(nomeArticolo);
    return elenco.find((item) => normalizzaTesto(item.vocearticolo) === chiave);
  }

  function isArticoloTagliaUnica(nomeArticolo: string): boolean {
    const chiave = normalizzaTesto(nomeArticolo.trim());
    if (Object.prototype.hasOwnProperty.call(mappaTagliaUnica, chiave)) {
      return Boolean(mappaTagliaUnica[chiave]);
    }
    return articoloSenzaTaglia(nomeArticolo as ArticoloMagazzino);
  }

  function salvaPreferenzaTagliaUnica(nomeArticolo: string, isUnica: boolean) {
    const chiave = normalizzaTesto(nomeArticolo.trim());
    if (!chiave) return;
    setMappaTagliaUnica((precedente) => ({
      ...precedente,
      [chiave]: isUnica,
    }));
  }

  function rimuoviPreferenzaTagliaUnica(nomeArticolo: string) {
    const chiave = normalizzaTesto(nomeArticolo.trim());
    if (!chiave) return;
    setMappaTagliaUnica((precedente) => {
      const copia = { ...precedente };
      delete copia[chiave];
      return copia;
    });
  }

  function apriModaleArticoli(articoloDaModificare?: VoceArticoloDb) {
    setErroreMagazzino('');
    if (articoloDaModificare) {
      setIdArticoloInModifica(articoloDaModificare.id);
      setVoceArticoloForm(articoloDaModificare.vocearticolo);
      setPrezzoSocietaForm(articoloDaModificare.costosocieta.toFixed(2));
      setPrezzoAtletaForm(articoloDaModificare.costoassociato.toFixed(2));
      setSceltaTagliaUnicaForm(
        isArticoloTagliaUnica(articoloDaModificare.vocearticolo) ? 'si' : 'no'
      );
    } else {
      preparaNuovoArticoloModale();
    }
    setPopupArticoliAperto(true);
  }

  function preparaNuovoArticoloModale() {
    setIdArticoloInModifica(null);
    setVoceArticoloForm('');
    setPrezzoSocietaForm('0.00');
    setPrezzoAtletaForm('0.00');
    setSceltaTagliaUnicaForm('');
    setErroreMagazzino('');
  }

  async function caricaListinoArticoliDb(): Promise<VoceArticoloDb[]> {
    const { data, error } = await supabase
      .from('articoli')
      .select('*')
      .order('vocearticolo', { ascending: true });

    if (error) {
      return listinoArticoli;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    if (righe.length === 0) {
      setListinoArticoli([]);
      return [];
    }

    const mappati: VoceArticoloDb[] = righe
      .map((riga, idx) => ({
        id: riga.id ? String(riga.id) : `art-${idx}`,
        vocearticolo: String(
          riga.vocearticolo ?? riga.voce_articolo ?? riga.articolo ?? ''
        ).trim(),
        costosocieta: parseImportoEuro(
          String(riga.costosocieta ?? riga.costo_societa ?? 0)
        ),
        costoassociato: parseImportoEuro(
          String(riga.costoassociato ?? riga.costo_associato ?? 0)
        ),
      }))
      .filter((item) => item.vocearticolo !== '');

    setListinoArticoli(mappati);
    return mappati;
  }

  async function caricaMovimentiMagazzinoDb(
    elencoArticoliRiferimento: VoceArticoloDb[] = listinoArticoli
  ) {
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
    const mappati: MovimentoEsteso[] = righe.map((riga, idx) => {
      const articoloVal = String(
        riga.articolo ?? 'Magliette da gara'
      ) as ArticoloMagazzino;
      const tagliaVal = String(riga.taglia ?? 'M') as TagliaMagazzino;
      const tipoVal = String(riga.tipo ?? 'carico') as TipoMovimentoMagazzino;
      const dataRaw = riga.datamovimento ?? riga.dataMovimento ?? '';
      const articoloCollegato = trovaArticoloInListino(
        articoloVal,
        elencoArticoliRiferimento
      );

      const rawSocieta = riga.costosocieta ?? riga.costo_societa;
      const rawAssociato = riga.costoassociato ?? riga.costo_associato;

      return {
        id: riga.id ? String(riga.id) : `mov-${idx}`,
        dataMovimento: normalizzaDataGgMmAaaa(dataRaw),
        tipo: tipoVal,
        articolo: articoloVal,
        taglia: isArticoloTagliaUnica(articoloVal)
          ? ('Unica' as TagliaMagazzino)
          : normalizzaTagliaPerArticolo(articoloVal, tagliaVal),
        quantita: Number(riga.quantita ?? 0),
        tesserato: riga.tesserato ? String(riga.tesserato) : '',
        squadra: riga.squadra ? String(riga.squadra) : '',
        note: riga.note ? String(riga.note) : '',
        consegnato: Boolean(riga.consegnato),
        dataConsegna:
          riga.dataconsegna || riga.dataConsegna
            ? String(riga.dataconsegna ?? riga.dataConsegna)
            : undefined,
        costosocieta:
          rawSocieta !== undefined && rawSocieta !== null
            ? parseImportoEuro(String(rawSocieta))
            : articoloCollegato?.costosocieta ?? 0,
        costoassociato:
          rawAssociato !== undefined && rawAssociato !== null
            ? parseImportoEuro(String(rawAssociato))
            : articoloCollegato?.costoassociato ?? 0,
        pagato: Boolean(riga.pagato),
      };
    });

    setMovimentiMagazzino(mappati);
  }

  async function caricaDatiMagazzinoCompleti() {
    const articoliAggiornati = await caricaListinoArticoliDb();
    await caricaMovimentiMagazzinoDb(articoliAggiornati);
  }

  function sincronizzaCostiDaArticolo(nomeArticolo: string) {
    const trovato = trovaArticoloInListino(nomeArticolo);
    if (trovato) {
      setCostoSocietaForm(trovato.costosocieta.toFixed(2));
      setCostoAssociatoForm(trovato.costoassociato.toFixed(2));
    }
    if (isArticoloTagliaUnica(nomeArticolo)) {
      setTagliaForm('Unica');
    } else if (tagliaForm === 'Unica') {
      setTagliaForm('M');
    }
  }

  async function gestisciSalvaArticoloTabella(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    setErroreMagazzino('');
    onSuccesso('');

    const vocePulita = voceArticoloForm.trim();
    if (!vocePulita) {
      setErroreMagazzino('Inserisci la voce articolo.');
      return;
    }

    if (sceltaTagliaUnicaForm !== 'si' && sceltaTagliaUnicaForm !== 'no') {
      setErroreMagazzino(
        'Indica se l’articolo è a taglia unica oppure no.'
      );
      return;
    }

    const flagTagliaUnica = sceltaTagliaUnicaForm === 'si';
    const valoreSocieta = parseImportoEuro(prezzoSocietaForm);
    const valoreAtleta = parseImportoEuro(prezzoAtletaForm);

    setSalvataggioArticoloInCorso(true);

    if (idArticoloInModifica && !idArticoloInModifica.startsWith('art-default-')) {
      const { error } = await supabase
        .from('articoli')
        .update({
          vocearticolo: vocePulita,
          costosocieta: valoreSocieta,
          costoassociato: valoreAtleta,
        })
        .eq('id', idArticoloInModifica);

      setSalvataggioArticoloInCorso(false);
      if (error) {
        setErroreMagazzino(
          `Errore aggiornamento articolo in tabella articoli: ${error.message}`
        );
        return;
      }
    } else {
      const { error } = await supabase.from('articoli').upsert(
        [
          {
            vocearticolo: vocePulita,
            costosocieta: valoreSocieta,
            costoassociato: valoreAtleta,
          },
        ],
        { onConflict: 'vocearticolo' }
      );

      setSalvataggioArticoloInCorso(false);
      if (error) {
        setErroreMagazzino(
          `Errore salvataggio articolo in tabella articoli: ${error.message}`
        );
        return;
      }
    }

    salvaPreferenzaTagliaUnica(vocePulita, flagTagliaUnica);

    const aggiornati = await caricaListinoArticoliDb();
    if (normalizzaTesto(articoloForm) === normalizzaTesto(vocePulita)) {
      setCostoSocietaForm(valoreSocieta.toFixed(2));
      setCostoAssociatoForm(valoreAtleta.toFixed(2));
      setTagliaForm(flagTagliaUnica ? 'Unica' : 'M');
    }

    setListinoArticoli(aggiornati);
    onSuccesso(
      `Articolo "${vocePulita}" salvato (${
        flagTagliaUnica ? 'Taglia unica' : 'Con taglie'
      }) · Prezzo società: ${formattaEuro(valoreSocieta)} · Prezzo atleta: ${formattaEuro(
        valoreAtleta
      )}.`
    );
    preparaNuovoArticoloModale();
  }

  async function gestisciEliminaArticoloTabella(artItem: VoceArticoloDb) {
    setErroreMagazzino('');
    onSuccesso('');

    const haMovimentiCollegati = movimentiMagazzino.some(
      (mov) => normalizzaTesto(mov.articolo) === normalizzaTesto(artItem.vocearticolo)
    );

    if (haMovimentiCollegati) {
      setErroreMagazzino(
        `Impossibile eliminare "${artItem.vocearticolo}": ci sono movimenti di magazzino già registrati con questo articolo.`
      );
      return;
    }

    setEliminazioneArticoloId(artItem.id);

    if (!artItem.id.startsWith('art-default-')) {
      const { error } = await supabase
        .from('articoli')
        .delete()
        .eq('id', artItem.id);

      setEliminazioneArticoloId(null);
      if (error) {
        setErroreMagazzino(
          `Errore eliminazione articolo "${artItem.vocearticolo}": ${error.message}`
        );
        return;
      }
    } else {
      setEliminazioneArticoloId(null);
    }

    rimuoviPreferenzaTagliaUnica(artItem.vocearticolo);

    const aggiornati = await caricaListinoArticoliDb();
    if (idArticoloInModifica === artItem.id) {
      preparaNuovoArticoloModale();
    }

    setListinoArticoli(aggiornati);
    onSuccesso(`Articolo "${artItem.vocearticolo}" eliminato dalla tabella articoli.`);
  }

  const vociArticoliDisponibili = useMemo(() => {
    const insieme = new Map<string, string>();
    listinoArticoli.forEach((item) => {
      const chiave = normalizzaTesto(item.vocearticolo);
      if (chiave && !insieme.has(chiave)) {
        insieme.set(chiave, item.vocearticolo);
      }
    });
    if (insieme.size === 0) {
      ARTICOLI_MAGAZZINO.forEach((voce) => {
        insieme.set(normalizzaTesto(voce), voce);
      });
    }
    return Array.from(insieme.values());
  }, [listinoArticoli]);

  const movimentiNormalizzatiTaglia = useMemo(() => {
    return movimentiMagazzino.map((mov) => ({
      ...mov,
      taglia: isArticoloTagliaUnica(mov.articolo)
        ? ('Unica' as TagliaMagazzino)
        : normalizzaTagliaPerArticolo(mov.articolo, mov.taglia),
    }));
  }, [movimentiMagazzino, mappaTagliaUnica]);

  const statoMagazzino = useMemo(
    () => calcolaStatoGiacenzeMagazzino(movimentiNormalizzatiTaglia),
    [movimentiNormalizzatiTaglia]
  );

  const matriceGiacenze = statoMagazzino.matrice;
  const totalePezziMagazzino = statoMagazzino.totaleInMagazzino;
  const totaleAssegnatiInAttesa = statoMagazzino.totaleAssegnatiInAttesa;
  const totaleDisponibiliLiberi = statoMagazzino.totaleDisponibiliLiberi;
  const totaleDistribuiti = statoMagazzino.totaleDistribuiti;

  const mappaEconomiaArticoli = useMemo(() => {
    const mappa = new Map<string, EconomiaArticoloRiga>();

    vociArticoliDisponibili.forEach((voce) => {
      const artRef = trovaArticoloInListino(voce);
      mappa.set(normalizzaTesto(voce), {
        prezzoSocieta: artRef?.costosocieta ?? 0,
        prezzoAtleta: artRef?.costoassociato ?? 0,
        qtaCaricata: 0,
        qtaScaricata: 0,
        valoreCaricatoSocieta: 0,
        valoreScaricatoAtleta: 0,
        valoreScaricatoSocieta: 0,
        incassato: 0,
        daIncassare: 0,
        margineScaricato: 0,
      });
    });

    movimentiNormalizzatiTaglia.forEach((mov) => {
      const chiave = normalizzaTesto(mov.articolo);
      const artRef = trovaArticoloInListino(mov.articolo);
      const rigaCorrente = mappa.get(chiave) ?? {
        prezzoSocieta: artRef?.costosocieta ?? 0,
        prezzoAtleta: artRef?.costoassociato ?? 0,
        qtaCaricata: 0,
        qtaScaricata: 0,
        valoreCaricatoSocieta: 0,
        valoreScaricatoAtleta: 0,
        valoreScaricatoSocieta: 0,
        incassato: 0,
        daIncassare: 0,
        margineScaricato: 0,
      };

      const qta = Number(mov.quantita) || 0;
      const unitSoc =
        mov.costosocieta > 0 ? mov.costosocieta : rigaCorrente.prezzoSocieta;
      const unitAtl =
        mov.costoassociato > 0 ? mov.costoassociato : rigaCorrente.prezzoAtleta;

      if (mov.tipo === 'carico') {
        rigaCorrente.qtaCaricata += qta;
        rigaCorrente.valoreCaricatoSocieta += qta * unitSoc;
      }

      if (mov.tipo === 'distribuzione') {
        const importoAtl = qta * unitAtl;
        const importoSoc = qta * unitSoc;
        rigaCorrente.qtaScaricata += qta;
        rigaCorrente.valoreScaricatoAtleta += importoAtl;
        rigaCorrente.valoreScaricatoSocieta += importoSoc;

        if (mov.pagato) {
          rigaCorrente.incassato += importoAtl;
        } else {
          rigaCorrente.daIncassare += importoAtl;
        }
      }

      rigaCorrente.margineScaricato =
        rigaCorrente.valoreScaricatoAtleta - rigaCorrente.valoreScaricatoSocieta;

      mappa.set(chiave, rigaCorrente);
    });

    return mappa;
  }, [vociArticoliDisponibili, movimentiNormalizzatiTaglia, listinoArticoli]);

  const contiMagazzino = useMemo(() => {
    let valoreMerceCaricataSocieta = 0;
    let valoreMerceCaricataAssociato = 0;
    let valoreMerceScaricataSocieta = 0;
    let valoreMerceScaricataAssociato = 0;
    let totaleIncassato = 0;
    let totaleDaIncassare = 0;
    let totaleMargineScaricato = 0;

    mappaEconomiaArticoli.forEach((riga) => {
      valoreMerceCaricataSocieta += riga.valoreCaricatoSocieta;
      valoreMerceCaricataAssociato += riga.qtaCaricata * riga.prezzoAtleta;
      valoreMerceScaricataSocieta += riga.valoreScaricatoSocieta;
      valoreMerceScaricataAssociato += riga.valoreScaricatoAtleta;
      totaleIncassato += riga.incassato;
      totaleDaIncassare += riga.daIncassare;
      totaleMargineScaricato += riga.margineScaricato;
    });

    return {
      valoreMerceCaricataSocieta,
      valoreMerceCaricataAssociato,
      valoreMerceScaricataSocieta,
      valoreMerceScaricataAssociato,
      totaleIncassato,
      totaleDaIncassare,
      totaleMargineScaricato,
    };
  }, [mappaEconomiaArticoli]);

  const movimentiFiltrati = useMemo(() => {
    return movimentiNormalizzatiTaglia.filter((mov) => {
      if (
        filtroArticoloMagazzino !== 'tutti' &&
        mov.articolo !== filtroArticoloMagazzino
      ) {
        return false;
      }
      if (filtroTagliaMagazzino !== 'tutte') {
        if (isArticoloTagliaUnica(mov.articolo)) {
          return false;
        }
        const tagliaMovimento = normalizzaTagliaPerArticolo(
          mov.articolo,
          mov.taglia
        );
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
      if (filtroPagamento === 'pagato' && !mov.pagato) {
        return false;
      }
      if (filtroPagamento === 'daPagare' && mov.pagato) {
        return false;
      }
      return true;
    });
  }, [
    movimentiNormalizzatiTaglia,
    filtroArticoloMagazzino,
    filtroTagliaMagazzino,
    filtroTipoMovimento,
    filtroPagamento,
    mappaTagliaUnica,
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
    const artDefault = (vociArticoliDisponibili[0] ??
      'Magliette da gara') as ArticoloMagazzino;
    const voceRef = trovaArticoloInListino(artDefault);
    setIdMovimentoInModifica(null);
    setConsegnatoInModifica(false);
    setDataConsegnaInModifica(undefined);
    setDataMovimentoForm(ottieniDataOggiGgMmAaaa());
    setTipoMovimentoForm('carico');
    setArticoloForm(artDefault);
    setTagliaForm(isArticoloTagliaUnica(artDefault) ? 'Unica' : 'M');
    setQuantitaForm('1');
    setCostoSocietaForm((voceRef?.costosocieta ?? 0).toFixed(2));
    setCostoAssociatoForm((voceRef?.costoassociato ?? 0).toFixed(2));
    setPagatoForm(false);
    setTesseratoForm('');
    setSquadraMovimentoForm('');
    setNoteMovimentoForm('');
    setErroreMagazzino('');
  }

  function avviaModificaMovimentoMagazzino(mov: MovimentoEsteso) {
    setErroreMagazzino('');
    onSuccesso('');
    setIdMovimentoInModifica(mov.id);
    setConsegnatoInModifica(Boolean(mov.consegnato));
    setDataConsegnaInModifica(mov.dataConsegna);
    setDataMovimentoForm(normalizzaDataGgMmAaaa(mov.dataMovimento));
    setTipoMovimentoForm(mov.tipo);
    setArticoloForm(mov.articolo);
    setTagliaForm(
      isArticoloTagliaUnica(mov.articolo)
        ? 'Unica'
        : normalizzaTagliaPerArticolo(mov.articolo, mov.taglia)
    );
    setQuantitaForm(String(mov.quantita));
    setCostoSocietaForm(Number(mov.costosocieta ?? 0).toFixed(2));
    setCostoAssociatoForm(Number(mov.costoassociato ?? 0).toFixed(2));
    setPagatoForm(Boolean(mov.pagato));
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

    const costoSocietaVal = parseImportoEuro(costoSocietaForm);
    const costoAssociatoVal = parseImportoEuro(costoAssociatoForm);

    const senzaTaglia = isArticoloTagliaUnica(articoloForm);
    const tagliaEffettiva = senzaTaglia
      ? ('Unica' as TagliaMagazzino)
      : normalizzaTagliaPerArticolo(articoloForm, tagliaForm);
    const chiaveArticoloTaglia = `${articoloForm}|${tagliaEffettiva}`;
    const statoBase = calcolaStatoConEsclusione(
      movimentiNormalizzatiTaglia,
      idMovimentoInModifica
    );
    const cellaGiacenza = statoBase.matrice.get(chiaveArticoloTaglia) ?? {
      totale: 0,
      assegnati: 0,
      disponibili: 0,
    };

    const tesseratoPulito = tesseratoForm.trim();
    if (
      (tipoMovimentoForm === 'assegnazione' ||
        tipoMovimentoForm === 'distribuzione') &&
      !tesseratoPulito
    ) {
      setErroreMagazzino(
        tipoMovimentoForm === 'assegnazione'
          ? 'Indica il nominativo dell’atleta a cui assegnare il capo.'
          : 'Indica il nominativo dell’atleta a cui distribuire il capo.'
      );
      return;
    }

    const etichettaTaglia = senzaTaglia
      ? 'taglia unica'
      : `taglia ${tagliaEffettiva}`;

    if (tipoMovimentoForm === 'assegnazione') {
      if (qtaNumerica > cellaGiacenza.disponibili) {
        setErroreMagazzino(
          `Disponibilità libera insufficiente per assegnare ${articoloForm} (${etichettaTaglia}; disponibili liberi: ${cellaGiacenza.disponibili}, in attesa di consegna: ${cellaGiacenza.assegnati}).`
        );
        return;
      }
    } else if (tipoMovimentoForm === 'distribuzione') {
      const assegnazioniAperteAtleta = movimentiNormalizzatiTaglia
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
      const quotaDaDisponibiliLiberi =
        qtaNumerica - quotaCopertaDaAssegnazioneAtleta;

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
        costosocieta: costoSocietaVal,
        costoassociato: costoAssociatoVal,
        pagato: pagatoForm,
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

    const nuovoId = `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const { error: erroreInsert } = await supabase.from(TABELLA_MAGAZZINO_DB).insert([
      {
        id: nuovoId,
        datamovimento: dataPulita,
        tipo: tipoMovimentoForm,
        articolo: articoloForm,
        taglia: tagliaEffettiva,
        quantita: qtaNumerica,
        costosocieta: costoSocietaVal,
        costoassociato: costoAssociatoVal,
        pagato: pagatoForm,
        tesserato: tesseratoPulito,
        squadra: squadraMovimentoForm.trim(),
        note: noteMovimentoForm.trim(),
        consegnato: tipoMovimentoForm === 'distribuzione',
        dataconsegna: tipoMovimentoForm === 'distribuzione' ? dataPulita : null,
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
      const assegnazioniDaChiudere = movimentiNormalizzatiTaglia.filter((item) => {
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

    const etichettaArticolo = `${articoloForm} (${etichettaTaglia})`;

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

  async function gestisciTogglePagatoMovimento(mov: MovimentoEsteso) {
    setErroreMagazzino('');
    const nuovoStatoPagato = !mov.pagato;
    const { error } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .update({ pagato: nuovoStatoPagato })
      .eq('id', mov.id);

    if (error) {
      setErroreMagazzino(
        `Errore aggiornamento stato pagato su database: ${error.message}`
      );
      return;
    }

    await caricaMovimentiMagazzinoDb();
  }

  async function gestisciConsegnaAssegnazione(idAssegnazione: string) {
    setErroreMagazzino('');
    onSuccesso('');

    const assegnazioneTarget = movimentiNormalizzatiTaglia.find(
      (item) => item.id === idAssegnazione
    );
    if (!assegnazioneTarget || !movimentoAssegnazioneInAttesa(assegnazioneTarget)) {
      return;
    }

    const dataConsegnaOggi = ottieniDataOggiGgMmAaaa();
    const tagliaEffettiva = isArticoloTagliaUnica(assegnazioneTarget.articolo)
      ? ('Unica' as TagliaMagazzino)
      : normalizzaTagliaPerArticolo(
          assegnazioneTarget.articolo,
          assegnazioneTarget.taglia
        );

    const nuovoIdDistribuzione = `mov-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const { error: erroreInsertDistribuzione } = await supabase
      .from(TABELLA_MAGAZZINO_DB)
      .insert([
        {
          id: nuovoIdDistribuzione,
          datamovimento: dataConsegnaOggi,
          tipo: 'distribuzione',
          articolo: assegnazioneTarget.articolo,
          taglia: tagliaEffettiva,
          quantita: assegnazioneTarget.quantita,
          costosocieta: assegnazioneTarget.costosocieta,
          costoassociato: assegnazioneTarget.costoassociato,
          pagato: assegnazioneTarget.pagato,
          tesserato: assegnazioneTarget.tesserato,
          squadra: assegnazioneTarget.squadra,
          note: assegnazioneTarget.note
            ? `${assegnazioneTarget.note} (da assegnazione del ${assegnazioneTarget.dataMovimento})`
            : `Consegna assegnazione del ${assegnazioneTarget.dataMovimento}`,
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

    const etichettaTaglia = isArticoloTagliaUnica(assegnazioneTarget.articolo)
      ? 'taglia unica'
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

  const disabilitaTagliaForm = isArticoloTagliaUnica(articoloForm);
  const tagliaFormEffettiva = disabilitaTagliaForm
    ? ('Unica' as TagliaMagazzino)
    : normalizzaTagliaPerArticolo(articoloForm, tagliaForm);

  return (
    <div className="space-y-5">
      {/* Riepilogo KPI Giacenze */}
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

      {/* Conti di Magazzino: Caricato, Scaricato, Incassato, Da Incassare */}
      <section className="rounded border border-slate-300 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
            Conti di Magazzino &amp; Incassi (€)
          </h2>
          <button
            type="button"
            onClick={() => apriModaleArticoli()}
            className="rounded border border-emerald-700 bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            + Gestisci Articoli &amp; Prezzi (€)
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border border-emerald-200 bg-emerald-50/40 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
              Merce caricata (Prezzo società)
            </div>
            <div className="mt-1 text-xl font-extrabold text-emerald-950">
              {formattaEuro(contiMagazzino.valoreMerceCaricataSocieta)}
            </div>
            <p className="mt-1 text-[11px] text-emerald-800">
              Valore atleta:{' '}
              {formattaEuro(contiMagazzino.valoreMerceCaricataAssociato)}
            </p>
          </div>

          <div className="rounded border border-blue-200 bg-blue-50/40 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-900">
              Merce scaricata (Prezzo atleta)
            </div>
            <div className="mt-1 text-xl font-extrabold text-blue-950">
              {formattaEuro(contiMagazzino.valoreMerceScaricataAssociato)}
            </div>
            <p className="mt-1 text-[11px] text-blue-800">
              Margine scaricato:{' '}
              {formattaEuro(contiMagazzino.totaleMargineScaricato)}
            </p>
          </div>

          <div className="rounded border border-teal-300 bg-teal-50/50 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-teal-900">
              Incassato (Pagato = Sì)
            </div>
            <div className="mt-1 text-xl font-extrabold text-teal-950">
              {formattaEuro(contiMagazzino.totaleIncassato)}
            </div>
            <p className="mt-1 text-[11px] text-teal-800">
              Movimenti scaricati contrassegnati come pagati
            </p>
          </div>

          <div className="rounded border border-rose-300 bg-rose-50/50 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-rose-900">
              Da incassare (Pagato = No)
            </div>
            <div className="mt-1 text-xl font-extrabold text-rose-950">
              {formattaEuro(contiMagazzino.totaleDaIncassare)}
            </div>
            <p className="mt-1 text-[11px] text-rose-800">
              Movimenti scaricati ancora in attesa di pagamento
            </p>
          </div>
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

        {erroreMagazzino && !popupArticoliAperto && (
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
                <span aria-hidden="true">📅</span>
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
                sincronizzaCostiDaArticolo(nuovoArt);
              }}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {vociArticoliDisponibili.map((art) => (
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
              {disabilitaTagliaForm ? 'Taglia unica' : 'Taglia *'}
            </label>
            <select
              id="selectTagliaMagazzino"
              disabled={disabilitaTagliaForm}
              value={tagliaFormEffettiva}
              onChange={(evento) =>
                setTagliaForm(evento.target.value as TagliaMagazzino)
              }
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
            >
              {disabilitaTagliaForm ? (
                <option value="Unica">Taglia unica</option>
              ) : (
                TAGLIE_MAGAZZINO.filter((t) => t !== 'Unica').map((tg) => (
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

          <div className="md:col-span-2">
            <label
              htmlFor="inputCostoSocietaMovimento"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Prezzo società (€)
            </label>
            <input
              id="inputCostoSocietaMovimento"
              type="number"
              step="0.01"
              min="0"
              value={costoSocietaForm}
              onChange={(evento) => setCostoSocietaForm(evento.target.value)}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="inputCostoAssociatoMovimento"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Prezzo atleta (€)
            </label>
            <input
              id="inputCostoAssociatoMovimento"
              type="number"
              step="0.01"
              min="0"
              value={costoAssociatoForm}
              onChange={(evento) => setCostoAssociatoForm(evento.target.value)}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center md:col-span-1">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={pagatoForm}
                onChange={(evento) => setPagatoForm(evento.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Pagato</span>
            </label>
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

          <div className="md:col-span-4">
            <label
              htmlFor="inputNoteMagazzino"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Note
            </label>
            <input
              id="inputNoteMagazzino"
              type="text"
              placeholder="es. Numero maglia, acconto, kit completo..."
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

      {/* Matrice Giacenze + Controllo Economico per Articolo */}
      <section className="overflow-hidden rounded border border-slate-400 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-200/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
          <span>
            Giacenze per Articolo e Taglia · <strong>Totale</strong> in magazzino (
            <strong>Liberi</strong> / <strong>Ass.</strong>) + Controllo Economico
            (€)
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
                    className="w-24 border border-slate-700 px-2 py-2 text-center"
                  >
                    {tagliaItem}
                  </th>
                ))}
                <th className="w-28 border border-slate-700 bg-slate-900 px-2 py-2 text-center">
                  Totale Art.
                </th>
                <th className="w-28 border border-slate-700 bg-slate-900 px-2 py-2 text-right">
                  Prezzo Soc./Atl.
                </th>
                <th className="w-28 border border-slate-700 bg-emerald-950 px-2 py-2 text-right">
                  Caricato (Soc.)
                </th>
                <th className="w-28 border border-slate-700 bg-blue-950 px-2 py-2 text-right">
                  Scaricato (Atl.)
                </th>
                <th className="w-28 border border-slate-700 bg-teal-950 px-2 py-2 text-right">
                  Incassato
                </th>
                <th className="w-28 border border-slate-700 bg-rose-950 px-2 py-2 text-right">
                  Da Incassare
                </th>
                <th className="w-28 border border-slate-700 bg-slate-900 px-2 py-2 text-right">
                  Margine Scar.
                </th>
              </tr>
            </thead>
            <tbody>
              {vociArticoliDisponibili.map((articoloItem, idxArt) => {
                const artTipizzato = articoloItem as ArticoloMagazzino;
                const senzaTaglia = isArticoloTagliaUnica(articoloItem);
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

                const ecoArt = mappaEconomiaArticoli.get(
                  normalizzaTesto(articoloItem)
                ) ?? {
                  prezzoSocieta: 0,
                  prezzoAtleta: 0,
                  qtaCaricata: 0,
                  qtaScaricata: 0,
                  valoreCaricatoSocieta: 0,
                  valoreScaricatoAtleta: 0,
                  valoreScaricatoSocieta: 0,
                  incassato: 0,
                  daIncassare: 0,
                  margineScaricato: 0,
                };

                return (
                  <tr
                    key={articoloItem}
                    className={idxArt % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                  >
                    <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                      <div>{articoloItem}</div>
                      {senzaTaglia && (
                        <div className="text-[10px] font-normal text-slate-500">
                          Taglia unica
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

                      if (!senzaTaglia && tagliaItem === 'Unica') {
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
                            setArticoloForm(artTipizzato);
                            setTagliaForm(tagliaItem);
                            sincronizzaCostiDaArticolo(articoloItem);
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
                    <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-800">
                      <div>Soc: {formattaEuro(ecoArt.prezzoSocieta)}</div>
                      <div>Atl: {formattaEuro(ecoArt.prezzoAtleta)}</div>
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 bg-emerald-50/30 px-2.5 py-1.5 text-right font-mono text-[11px] font-semibold text-emerald-950">
                      <div>{formattaEuro(ecoArt.valoreCaricatoSocieta)}</div>
                      <div className="text-[10px] font-normal text-emerald-800">
                        {ecoArt.qtaCaricata} pz car.
                      </div>
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 bg-blue-50/30 px-2.5 py-1.5 text-right font-mono text-[11px] font-semibold text-blue-950">
                      <div>{formattaEuro(ecoArt.valoreScaricatoAtleta)}</div>
                      <div className="text-[10px] font-normal text-blue-800">
                        {ecoArt.qtaScaricata} pz scar.
                      </div>
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 bg-teal-50/40 px-2.5 py-1.5 text-right font-mono text-[11px] font-bold text-teal-950">
                      {formattaEuro(ecoArt.incassato)}
                    </td>
                    <td className="whitespace-nowrap border border-slate-300 bg-rose-50/40 px-2.5 py-1.5 text-right font-mono text-[11px] font-bold text-rose-950">
                      {formattaEuro(ecoArt.daIncassare)}
                    </td>
                    <td
                      className={`whitespace-nowrap border border-slate-300 px-2.5 py-1.5 text-right font-mono text-[11px] font-bold ${
                        ecoArt.margineScaricato < 0
                          ? 'text-rose-800'
                          : 'text-slate-900'
                      }`}
                    >
                      {formattaEuro(ecoArt.margineScaricato)}
                    </td>
                  </tr>
                );
              })}

              {/* Riga Totali Economici */}
              <tr className="bg-slate-200/90 font-bold text-slate-950">
                <td
                  colSpan={TAGLIE_MAGAZZINO.length + 1}
                  className="border border-slate-300 px-3 py-2 text-right text-[11px] uppercase tracking-wider"
                >
                  Totale Economico Complessivo
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-[11px]">
                  {totalePezziMagazzino} pz
                </td>
                <td className="whitespace-nowrap border border-slate-300 bg-emerald-100/70 px-2.5 py-2 text-right font-mono text-[11px] text-emerald-950">
                  {formattaEuro(contiMagazzino.valoreMerceCaricataSocieta)}
                </td>
                <td className="whitespace-nowrap border border-slate-300 bg-blue-100/70 px-2.5 py-2 text-right font-mono text-[11px] text-blue-950">
                  {formattaEuro(contiMagazzino.valoreMerceScaricataAssociato)}
                </td>
                <td className="whitespace-nowrap border border-slate-300 bg-teal-100/70 px-2.5 py-2 text-right font-mono text-[11px] text-teal-950">
                  {formattaEuro(contiMagazzino.totaleIncassato)}
                </td>
                <td className="whitespace-nowrap border border-slate-300 bg-rose-100/70 px-2.5 py-2 text-right font-mono text-[11px] text-rose-950">
                  {formattaEuro(contiMagazzino.totaleDaIncassare)}
                </td>
                <td className="whitespace-nowrap border border-slate-300 px-2.5 py-2 text-right font-mono text-[11px]">
                  {formattaEuro(contiMagazzino.totaleMargineScaricato)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Storico Movimenti */}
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
              onChange={(evento) => setFiltroArticoloMagazzino(evento.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="tutti">Tutti gli articoli</option>
              {vociArticoliDisponibili.map((art) => (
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
              {TAGLIE_MAGAZZINO.filter((t) => t !== 'Unica').map((tg) => (
                <option key={tg} value={tg}>
                  {tg}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtra movimenti per stato pagamento"
              value={filtroPagamento}
              onChange={(evento) => setFiltroPagamento(evento.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="tutti">Tutti (pagati / non pagati)</option>
              <option value="pagato">Solo pagati</option>
              <option value="daPagare">Solo da incassare</option>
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
                <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                  Soc. / Atl. (€)
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                  Pagato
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
                    colSpan={11}
                    className="border border-slate-300 px-4 py-8 text-center text-slate-500"
                  >
                    Nessun movimento registrato in magazzino. Usa il modulo qui sopra
                    per caricare, assegnare ad un atleta o distribuire.
                  </td>
                </tr>
              ) : (
                movimentiFiltrati.map((mov) => {
                  const inAttesa = movimentoAssegnazioneInAttesa(mov);
                  const inModifica = idMovimentoInModifica === mov.id;
                  const totSocietaRiga =
                    (mov.quantita || 0) * (mov.costosocieta || 0);
                  const totAssociatoRiga =
                    (mov.quantita || 0) * (mov.costoassociato || 0);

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
                        {isArticoloTagliaUnica(mov.articolo)
                          ? 'Taglia unica'
                          : formattaTagliaVisuale(mov.articolo, mov.taglia)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                        {mov.tipo === 'carico'
                          ? `+${mov.quantita}`
                          : mov.tipo === 'assegnazione'
                          ? `${mov.quantita}`
                          : `-${mov.quantita}`}
                      </td>
                      <td className="whitespace-nowrap border border-slate-300 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-800">
                        <div>Soc: {formattaEuro(totSocietaRiga)}</div>
                        <div>Atl: {formattaEuro(totAssociatoRiga)}</div>
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => void gestisciTogglePagatoMovimento(mov)}
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            mov.pagato
                              ? 'border-teal-400 bg-teal-100 text-teal-950'
                              : 'border-rose-300 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {mov.pagato ? 'Pagato' : 'Da incassare'}
                        </button>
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

      {/* Modale Tabella Articoli: Aggiungi / Modifica / Elimina + Taglia Unica */}
      {popupArticoliAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloModaleArticoli"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3
                  id="titoloModaleArticoli"
                  className="text-base font-bold text-slate-900"
                >
                  Tabella Articoli · Prezzo Società &amp; Prezzo Atleta
                </h3>
                <p className="text-xs text-slate-500">
                  Aggiungi, modifica o elimina articoli e scegli se sono a taglia
                  unica
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErroreMagazzino('');
                  setPopupArticoliAperto(false);
                }}
                className="rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Chiudi
              </button>
            </div>

            {erroreMagazzino && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
                {erroreMagazzino}
              </div>
            )}

            <form
              onSubmit={(evento) => void gestisciSalvaArticoloTabella(evento)}
              className="grid grid-cols-1 gap-3 rounded border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12 sm:items-end"
            >
              {idArticoloInModifica && (
                <div className="flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 sm:col-span-12">
                  <span>Modifica articolo selezionato</span>
                  <button
                    type="button"
                    onClick={preparaNuovoArticoloModale}
                    className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Nuovo articolo
                  </button>
                </div>
              )}

              <div className="sm:col-span-4">
                <label
                  htmlFor="inputVoceArticoloModale"
                  className="mb-1 block whitespace-nowrap text-xs font-semibold text-slate-700"
                >
                  Voce articolo *
                </label>
                <input
                  id="inputVoceArticoloModale"
                  type="text"
                  required
                  placeholder="es. Magliette da gara"
                  value={voceArticoloForm}
                  onChange={(evento) => setVoceArticoloForm(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="inputPrezzoSocietaModale"
                  className="mb-1 block whitespace-nowrap text-xs font-semibold text-slate-700"
                >
                  Prezzo società (€) *
                </label>
                <input
                  id="inputPrezzoSocietaModale"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={prezzoSocietaForm}
                  onChange={(evento) => setPrezzoSocietaForm(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="inputPrezzoAtletaModale"
                  className="mb-1 block whitespace-nowrap text-xs font-semibold text-slate-700"
                >
                  Prezzo atleta (€) *
                </label>
                <input
                  id="inputPrezzoAtletaModale"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={prezzoAtletaForm}
                  onChange={(evento) => setPrezzoAtletaForm(evento.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="selectTagliaUnicaModale"
                  className="mb-1 block whitespace-nowrap text-xs font-semibold text-slate-700"
                >
                  Taglia unica? *
                </label>
                <select
                  id="selectTagliaUnicaModale"
                  required
                  value={sceltaTagliaUnicaForm}
                  onChange={(evento) =>
                    setSceltaTagliaUnicaForm(
                      evento.target.value as 'si' | 'no' | ''
                    )
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Scegli...</option>
                  <option value="si">Sì (Taglia unica)</option>
                  <option value="no">No (Con taglie)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 sm:col-span-12">
                <button
                  type="button"
                  onClick={preparaNuovoArticoloModale}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Pulisci
                </button>
                <button
                  type="submit"
                  disabled={salvataggioArticoloInCorso}
                  className="rounded border border-blue-700 bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {salvataggioArticoloInCorso
                    ? 'Salvataggio...'
                    : idArticoloInModifica
                    ? 'Aggiorna articolo'
                    : 'Salva articolo'}
                </button>
              </div>
            </form>

            <div className="mt-4 max-h-60 overflow-y-auto rounded border border-slate-300">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-100 font-semibold text-slate-700">
                  <tr>
                    <th className="border border-slate-300 px-2.5 py-1.5">
                      Voce articolo
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                      Taglia
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                      Prezzo società
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                      Prezzo atleta
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                      Azioni
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white">
                  {listinoArticoli.map((artItem) => {
                    const tagliaUnicaAttiva = isArticoloTagliaUnica(
                      artItem.vocearticolo
                    );
                    return (
                      <tr key={artItem.id}>
                        <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                          {artItem.vocearticolo}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-center text-[11px] font-medium text-slate-700">
                          {tagliaUnicaAttiva ? 'Taglia unica' : 'Con taglie'}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono text-slate-800">
                          {formattaEuro(artItem.costosocieta)}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono text-slate-800">
                          {formattaEuro(artItem.costoassociato)}
                        </td>
                        <td className="whitespace-nowrap border border-slate-300 px-2 py-1 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => apriModaleArticoli(artItem)}
                              className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                            >
                              Modifica
                            </button>
                            <button
                              type="button"
                              disabled={eliminazioneArticoloId === artItem.id}
                              onClick={() =>
                                void gestisciEliminaArticoloTabella(artItem)
                              }
                              className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              {eliminazioneArticoloId === artItem.id
                                ? 'Elimino...'
                                : 'Elimina'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}