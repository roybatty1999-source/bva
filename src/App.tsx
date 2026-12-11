import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

type TipoCampoGara = 'Casa' | 'Trasferta' | 'N/A';
type ModalitaFiltroPeriodo = 'mese' | 'settimana' | 'giorno';
type SezionePrincipale = 'calendario' | 'allenamenti' | 'magazzino';
type TipoAggiuntaEntita =
  | 'squadra'
  | 'evento'
  | 'avversario'
  | 'staff'
  | 'palestra';

type ArticoloMagazzino =
  | 'Felpe'
  | 'Borse'
  | 'Zaini'
  | 'Magliette da gara'
  | 'Magliette pregara'
  | 'Polo'
  | 'T-shirt'
  | 'Calzoncini';

type TagliaMagazzino = 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'Unica';

type TipoMovimentoMagazzino = 'carico' | 'assegnazione' | 'distribuzione';

interface MovimentoMagazzino {
  id: string;
  dataMovimento: string;
  tipo: TipoMovimentoMagazzino;
  articolo: ArticoloMagazzino;
  taglia: TagliaMagazzino;
  quantita: number;
  tesserato: string;
  squadra: string;
  note: string;
  consegnato?: boolean;
  dataConsegna?: string;
}

interface DettaglioGiacenzaCella {
  totale: number;
  assegnati: number;
  disponibili: number;
}

interface OpzioneEntita {
  id: string;
  name: string;
  allenatore?: string;
}

interface PalestraDettaglio {
  id: string;
  name: string;
  indirizzo: string;
  comune: string;
  provincia: string;
}

interface PartitaRecord {
  id: string;
  numero: string;
  evento: string;
  teamId?: string | null;
  squadra: string;
  avversario: string;
  data: string;
  giorno: string;
  orario: string;
  casa: TipoCampoGara;
  palestraId?: string | null;
  palestra: string;
  allenatore: string;
  dirigente: string;
  refertista: string;
  dae: string;
  addettoArbitro: string;
  arbitro: string;
  note: string;
  variazione: boolean;
}

interface SegnalazioneGara {
  tipo:
    | 'stessaSquadraGiorno'
    | 'stessaPalestraOrario'
    | 'stessoStaffGiorno'
    | 'coincidenzaAllenamento';
  titolo: string;
  dettaglio: string;
}

interface EsitoControlloCalendario {
  eseguitoIl: string;
  totalePartiteAnalizzate: number;
  partiteCoinvolteIds: Set<string>;
  dettaglioPerPartita: Map<string, SegnalazioneGara[]>;
}

interface PayloadPartitaDb {
  numero: string | null;
  evento: string | null;
  teamId: string | null;
  squadra: string;
  avversario: string | null;
  data: string;
  giorno: string | null;
  orario: string;
  casa: TipoCampoGara;
  palestraId: string | null;
  palestra: string;
  allenatore: string | null;
  dirigente: string | null;
  refertista: string | null;
  dae: string | null;
  addettoArbitro: string | null;
  arbitro: string | null;
  note: string | null;
  variazione: boolean;
}

interface BozzaValidazione {
  payload: PayloadPartitaDb;
  palestraSelezionata: PalestraDettaglio | null;
  partiteDelGiorno: PartitaRecord[];
  segnalazioni: SegnalazioneGara[];
}

interface InfoPopupPalestra {
  nomePalestra: string;
  dettaglio: PalestraDettaglio | null;
}

interface InfoPopupStaff {
  intestazioneGara: string;
  allenatore: string;
  dirigente: string;
  refertista: string;
  dae: string;
  addettoArbitro: string;
  arbitro: string;
}

interface InfoPopupNote {
  intestazioneGara: string;
  note: string;
}

interface AssegnazioneSpazioPalestra {
  id: string;
  palestraNome: string;
  giorno: string;
  oraInizio: string;
  oraFine: string;
  doppioCampo: boolean;
  noteSpazio: string;
}

interface SlotOrarioAssegnato {
  oraInizioSlot: string;
  oraFineSlot: string;
}

interface AssociazioneAllenamentoTeam {
  id: string;
  assegnazioneId: string;
  oraSlot: string;
  oraFineSlot?: string;
  teamId: string;
  teamNome: string;
  campo: 1 | 2;
  coloreTeam: string;
  noteAllenamento: string;
}

interface ColonnaPalestraGruppo {
  chiavePalestra: string;
  palestraNome: string;
  doppioCampo: boolean;
}

interface SottocolonnaCampo {
  chiaveColonna: string;
  chiavePalestra: string;
  palestraNome: string;
  doppioCampo: boolean;
  numeroCampo: 1 | 2;
  etichettaCampo: string;
}

interface CampoRicercabileProps {
  idInput: string;
  etichetta: string;
  placeholder: string;
  testoRicerca: string;
  opzioni: OpzioneEntita[];
  obbligatorio?: boolean;
  onCambioTesto: (nuovoTesto: string) => void;
  onSelezionaOpzione: (opzione: OpzioneEntita) => void;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizzaUuidNullable(valore: string | null | undefined): string | null {
  if (!valore) return null;
  const pulito = valore.trim();
  if (!pulito) return null;
  return UUID_REGEX.test(pulito) ? pulito : null;
}

const GIORNI_SETTIMANA = [
  'domenica',
  'lunedi',
  'martedi',
  'mercoledi',
  'giovedi',
  'venerdi',
  'sabato',
];

const GIORNI_ALLENAMENTO_ORDINATI = [
  'lunedi',
  'martedi',
  'mercoledi',
  'giovedi',
  'venerdi',
  'sabato',
  'domenica',
];

const ARTICOLI_MAGAZZINO: ArticoloMagazzino[] = [
  'Felpe',
  'Borse',
  'Zaini',
  'Magliette da gara',
  'Magliette pregara',
  'Polo',
  'T-shirt',
  'Calzoncini',
];

const TAGLIE_MAGAZZINO: TagliaMagazzino[] = ['S', 'M', 'L', 'XL', 'XXL', 'Unica'];

function articoloSenzaTaglia(articolo: ArticoloMagazzino): boolean {
  return articolo === 'Borse' || articolo === 'Zaini';
}

function normalizzaTagliaPerArticolo(
  articolo: ArticoloMagazzino,
  taglia: TagliaMagazzino
): TagliaMagazzino {
  if (articoloSenzaTaglia(articolo)) {
    return 'Unica';
  }
  return taglia;
}

function formattaTagliaVisuale(
  articolo: ArticoloMagazzino,
  taglia: TagliaMagazzino
): string {
  if (articoloSenzaTaglia(articolo)) {
    return '—';
  }
  return taglia;
}

function movimentoAssegnazioneInAttesa(mov: MovimentoMagazzino): boolean {
  return mov.tipo === 'assegnazione' && !mov.consegnato;
}

function calcolaStatoGiacenzeMagazzino(movimenti: MovimentoMagazzino[]): {
  matrice: Map<string, DettaglioGiacenzaCella>;
  totaleInMagazzino: number;
  totaleAssegnatiInAttesa: number;
  totaleDisponibiliLiberi: number;
  totaleDistribuiti: number;
} {
  const carichiMap = new Map<string, number>();
  const distribuitiMap = new Map<string, number>();
  const assegnazioniAperteMap = new Map<string, number>();

  ARTICOLI_MAGAZZINO.forEach((art) => {
    TAGLIE_MAGAZZINO.forEach((tg) => {
      const chiave = `${art}|${tg}`;
      carichiMap.set(chiave, 0);
      distribuitiMap.set(chiave, 0);
      assegnazioniAperteMap.set(chiave, 0);
    });
  });

  let totaleDistribuiti = 0;

  movimenti.forEach((mov) => {
    const tagliaEffettiva = normalizzaTagliaPerArticolo(mov.articolo, mov.taglia);
    const chiave = `${mov.articolo}|${tagliaEffettiva}`;

    if (mov.tipo === 'carico') {
      carichiMap.set(chiave, (carichiMap.get(chiave) ?? 0) + mov.quantita);
    } else if (mov.tipo === 'distribuzione') {
      distribuitiMap.set(chiave, (distribuitiMap.get(chiave) ?? 0) + mov.quantita);
      totaleDistribuiti += mov.quantita;
    } else if (mov.tipo === 'assegnazione' && !mov.consegnato) {
      assegnazioniAperteMap.set(
        chiave,
        (assegnazioniAperteMap.get(chiave) ?? 0) + mov.quantita
      );
    }
  });

  const matrice = new Map<string, DettaglioGiacenzaCella>();
  let totaleInMagazzino = 0;
  let totaleAssegnatiInAttesa = 0;
  let totaleDisponibiliLiberi = 0;

  ARTICOLI_MAGAZZINO.forEach((art) => {
    TAGLIE_MAGAZZINO.forEach((tg) => {
      const chiave = `${art}|${tg}`;
      const carichi = carichiMap.get(chiave) ?? 0;
      const distribuiti = distribuitiMap.get(chiave) ?? 0;
      const assegnati = assegnazioniAperteMap.get(chiave) ?? 0;

      const totale = carichi - distribuiti;
      const disponibili = totale - assegnati;

      matrice.set(chiave, { totale, assegnati, disponibili });

      totaleInMagazzino += totale;
      totaleAssegnatiInAttesa += assegnati;
      totaleDisponibiliLiberi += disponibili;
    });
  });

  return {
    matrice,
    totaleInMagazzino,
    totaleAssegnatiInAttesa,
    totaleDisponibiliLiberi,
    totaleDistribuiti,
  };
}

function calcolaStatoConEsclusione(
  movimenti: MovimentoMagazzino[],
  idEscluso: string | null
) {
  const elencoValutato = idEscluso
    ? movimenti.filter((m) => m.id !== idEscluso)
    : movimenti;
  return calcolaStatoGiacenzeMagazzino(elencoValutato);
}

const PALETTE_COLORI_SQUADRE: { nomeColore: string; hex: string; bordo: string }[] = [
  { nomeColore: 'Terracotta', hex: '#f4a261', bordo: '#c2591b' },
  { nomeColore: 'Turchese', hex: '#5eead4', bordo: '#0f766e' },
  { nomeColore: 'Malva', hex: '#e879f9', bordo: '#a21caf' },
  { nomeColore: 'Oliva', hex: '#d9f99d', bordo: '#4d7c0f' },
  { nomeColore: 'Pesca', hex: '#fed7aa', bordo: '#c2410c' },
  { nomeColore: 'Indaco chiaro', hex: '#c7d2fe', bordo: '#4338ca' },
  { nomeColore: 'Acquamarina', hex: '#99f6e4', bordo: '#0d9488' },
  { nomeColore: 'Fucsia pastello', hex: '#f5d0fe', bordo: '#c026d3' },
  { nomeColore: 'Zafferano', hex: '#fef08a', bordo: '#a16207' },
  { nomeColore: 'Azzurro polvere', hex: '#bae6fd', bordo: '#0369a1' },
  { nomeColore: 'Salmone', hex: '#fecaca', bordo: '#b91c1c' },
  { nomeColore: 'Pistacchio', hex: '#bbf7d0', bordo: '#15803d' },
  { nomeColore: 'Orchidea', hex: '#e9d5ff', bordo: '#6d28d9' },
  { nomeColore: 'Sabbia', hex: '#fde68a', bordo: '#b45309' },
  { nomeColore: 'Corallo chiaro', hex: '#fca5a5', bordo: '#991b1b' },
  { nomeColore: 'Menta chiara', hex: '#6ee7b7', bordo: '#047857' },
];

const VOCI_AGGIUNTE: { tipo: TipoAggiuntaEntita; etichetta: string }[] = [
  { tipo: 'squadra', etichetta: 'Nuova Squadra' },
  { tipo: 'evento', etichetta: 'Nuovo Evento' },
  { tipo: 'avversario', etichetta: 'Nuovo Avversario' },
  { tipo: 'staff', etichetta: 'Nuovo Staff' },
  { tipo: 'palestra', etichetta: 'Nuova Palestra' },
];

const CHIAVE_STORAGE_COLORI = 'bvaColoriTeamsUnici2026V2';
const CHIAVE_STORAGE_ASSOCIAZIONI = 'bvaAssociazioniAllenamentiOre';
const CHIAVE_STORAGE_MAGAZZINO = 'bvaMovimentiMagazzino2026V2';
const TABELLA_MAGAZZINO_DB = 'movimentimagazzino';

function normalizzaColorePalette(hexValore: string): string | null {
  const pulito = hexValore.trim().toLowerCase();
  const trovato = PALETTE_COLORI_SQUADRE.find(
    (c) => c.hex.toLowerCase() === pulito
  );
  return trovato ? trovato.hex : null;
}

function costruisciMappaColoriUnivoci(
  squadre: OpzioneEntita[],
  mappaEsistente: Record<string, string>
): Record<string, string> {
  const risultato: Record<string, string> = {};
  const coloriUsati = new Set<string>();

  squadre.forEach((sq) => {
    const candidatoRaw = mappaEsistente[sq.id];
    const candidato = candidatoRaw ? normalizzaColorePalette(candidatoRaw) : null;
    if (candidato && !coloriUsati.has(candidato.toLowerCase())) {
      risultato[sq.id] = candidato;
      coloriUsati.add(candidato.toLowerCase());
    }
  });

  squadre.forEach((sq, idx) => {
    if (risultato[sq.id]) return;
    const libero = PALETTE_COLORI_SQUADRE.find(
      (c) => !coloriUsati.has(c.hex.toLowerCase())
    );
    if (libero) {
      risultato[sq.id] = libero.hex;
      coloriUsati.add(libero.hex.toLowerCase());
    } else {
      risultato[sq.id] =
        PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex;
    }
  });

  return risultato;
}

function normalizzaTesto(valore: string): string {
  return valore.trim().toLowerCase();
}

function normalizzaGiornoSettimana(valore: unknown): string {
  if (!valore) return '';
  const pulito = String(valore)
    .trim()
    .toLowerCase()
    .replaceAll('ì', 'i')
    .replaceAll('í', 'i');
  return GIORNI_ALLENAMENTO_ORDINATI.includes(pulito) ? pulito : pulito;
}

function estraiBooleano(valore: unknown): boolean {
  if (typeof valore === 'boolean') return valore;
  if (typeof valore === 'number') return valore === 1;
  if (typeof valore === 'string') {
    const pulito = valore.trim().toLowerCase();
    return pulito === 'true' || pulito === '1' || pulito === 'si' || pulito === 'sì';
  }
  return false;
}

function normalizzaCampoGara(valore: unknown): TipoCampoGara {
  if (typeof valore === 'boolean') {
    return valore ? 'Casa' : 'Trasferta';
  }
  if (typeof valore === 'string') {
    const pulito = valore.trim().toLowerCase();
    if (pulito === 'casa') return 'Casa';
    if (pulito === 'trasferta' || pulito === 'trasf.' || pulito === 'trasf') {
      return 'Trasferta';
    }
    if (pulito === 'n/a' || pulito === 'na' || pulito === '') {
      return 'N/A';
    }
  }
  return 'N/A';
}

function formattaMascheraData(valoreInput: string): string {
  const soloCifre = valoreInput.replace(/\D/g, '').slice(0, 8);
  if (soloCifre.length <= 2) return soloCifre;
  if (soloCifre.length <= 4) return `${soloCifre.slice(0, 2)}/${soloCifre.slice(2)}`;
  return `${soloCifre.slice(0, 2)}/${soloCifre.slice(2, 4)}/${soloCifre.slice(4)}`;
}

function normalizzaDataGgMmAaaa(valore: unknown): string {
  if (!valore) return '';
  const testo = String(valore).trim();
  if (testo.startsWith('0001-01-01') || testo.startsWith('01/01/0001')) {
    return '';
  }
  const matchIso = testo.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
  }
  const matchIt = testo.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (matchIt) {
    return `${matchIt[1]}/${matchIt[2]}/${matchIt[3]}`;
  }
  return testo;
}

function dataGgMmAaaaValida(dataGgMmAaaa: string): boolean {
  const match = dataGgMmAaaa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const giorno = Number(match[1]);
  const mese = Number(match[2]);
  const anno = Number(match[3]);
  if (mese < 1 || mese > 12 || giorno < 1 || giorno > 31 || anno < 1900 || anno > 2100) {
    return false;
  }
  const dataVerifica = new Date(anno, mese - 1, giorno);
  return (
    dataVerifica.getFullYear() === anno &&
    dataVerifica.getMonth() === mese - 1 &&
    dataVerifica.getDate() === giorno
  );
}

function dataGgMmAaaaInIso(dataGgMmAaaa: string): string {
  const pulita = normalizzaDataGgMmAaaa(dataGgMmAaaa);
  const match = pulita.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function ottieniDataOggiIso(): string {
  const oggi = new Date();
  const anno = String(oggi.getFullYear());
  const mese = String(oggi.getMonth() + 1).padStart(2, '0');
  const giorno = String(oggi.getDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

function ottieniDataOggiGgMmAaaa(): string {
  return normalizzaDataGgMmAaaa(ottieniDataOggiIso());
}

function formattaDataLocaleIso(dataObj: Date): string {
  const anno = String(dataObj.getFullYear());
  const mese = String(dataObj.getMonth() + 1).padStart(2, '0');
  const giorno = String(dataObj.getDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

function calcolaIntervalloSettimanaIso(valoreSettimana: string): {
  lunediIso: string;
  domenicaIso: string;
  etichetta: string;
} | null {
  const match = valoreSettimana.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;

  const anno = Number(match[1]);
  const numeroSettimana = Number(match[2]);
  if (Number.isNaN(anno) || Number.isNaN(numeroSettimana)) return null;

  const quattroGennaio = new Date(anno, 0, 4);
  const giornoQuattroGennaio = quattroGennaio.getDay() || 7;
  const lunediSettimanaUno = new Date(anno, 0, 4 - (giornoQuattroGennaio - 1));

  const lunediTarget = new Date(
    lunediSettimanaUno.getFullYear(),
    lunediSettimanaUno.getMonth(),
    lunediSettimanaUno.getDate() + (numeroSettimana - 1) * 7
  );
  const domenicaTarget = new Date(
    lunediTarget.getFullYear(),
    lunediTarget.getMonth(),
    lunediTarget.getDate() + 6
  );

  const lunediIso = formattaDataLocaleIso(lunediTarget);
  const domenicaIso = formattaDataLocaleIso(domenicaTarget);
  const etichetta = `${normalizzaDataGgMmAaaa(lunediIso)} – ${normalizzaDataGgMmAaaa(
    domenicaIso
  )}`;

  return { lunediIso, domenicaIso, etichetta };
}

function calcolaGiornoSettimana(dataGgMmAaaa: string): string {
  const pulita = normalizzaDataGgMmAaaa(dataGgMmAaaa);
  const match = pulita.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  const giorno = Number(match[1]);
  const mese = Number(match[2]);
  const anno = Number(match[3]);
  const dataLocale = new Date(anno, mese - 1, giorno);
  if (Number.isNaN(dataLocale.getTime())) return '';
  return GIORNI_SETTIMANA[dataLocale.getDay()] ?? '';
}

function formattaMascheraOrario(valoreInput: string): string {
  const soloCifre = valoreInput.replace(/\D/g, '').slice(0, 4);
  if (soloCifre.length <= 2) return soloCifre;
  return `${soloCifre.slice(0, 2)}:${soloCifre.slice(2)}`;
}

function formattaOrario(orarioValore: string): string {
  if (!orarioValore) return '';
  const pulito = orarioValore.trim();
  if (pulito === '00:00:00' || pulito === '00:00') return '';
  const match = pulito.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    const ore = match[1].padStart(2, '0');
    return `${ore}:${match[2]}`;
  }
  return pulito.slice(0, 5);
}

function orarioHhMmValido(orarioHhMm: string): boolean {
  const match = orarioHhMm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return false;
  const ore = Number(match[1]);
  const minuti = Number(match[2]);
  return ore >= 0 && ore <= 23 && minuti >= 0 && minuti <= 59;
}

function orarioInMinuti(orarioHhMm: string): number {
  const formattato = formattaOrario(orarioHhMm);
  const match = formattato.match(/^(\d{2}):(\d{2})$/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutiInOrario(minutiTotali: number): string {
  const ore = Math.floor(minutiTotali / 60);
  const minuti = minutiTotali % 60;
  return `${String(ore).padStart(2, '0')}:${String(minuti).padStart(2, '0')}`;
}

function estraiSlotOrariSpazio(
  spazio: AssegnazioneSpazioPalestra
): SlotOrarioAssegnato[] {
  const inizioMin = orarioInMinuti(spazio.oraInizio);
  const fineMin = orarioInMinuti(spazio.oraFine);
  if (inizioMin < 0 || fineMin <= inizioMin) return [];

  const slots: SlotOrarioAssegnato[] = [];
  let cursore = inizioMin;
  while (cursore < fineMin) {
    const fineBlocco = Math.min(cursore + 60, fineMin);
    slots.push({
      oraInizioSlot: minutiInOrario(cursore),
      oraFineSlot: minutiInOrario(fineBlocco),
    });
    cursore = fineBlocco;
  }
  return slots;
}

function calcolaFineSlotDefault(
  oraInizioSlot: string,
  spazio?: AssegnazioneSpazioPalestra | null
): string {
  if (spazio) {
    const slotMatch = estraiSlotOrariSpazio(spazio).find(
      (s) => s.oraInizioSlot === oraInizioSlot
    );
    if (slotMatch) return slotMatch.oraFineSlot;
  }
  const minInizio = orarioInMinuti(oraInizioSlot);
  if (minInizio < 0) return '';
  return minutiInOrario(Math.min(minInizio + 60, 24 * 60 - 1));
}

function orarioRientraInFascia(
  oraPartitaHhMm: string,
  oraInizioFascia: string,
  oraFineFascia: string
): boolean {
  const minPartita = orarioInMinuti(oraPartitaHhMm);
  const minInizio = orarioInMinuti(oraInizioFascia);
  const minFine = orarioInMinuti(oraFineFascia);
  if (minPartita < 0 || minInizio < 0 || minFine <= minInizio) return false;
  return minPartita >= minInizio && minPartita < minFine;
}

function formattaIndirizzoPalestra(palestra?: PalestraDettaglio | null): string {
  if (!palestra) return '';
  const partiLocalita: string[] = [];
  if (palestra.comune.trim() !== '') {
    partiLocalita.push(palestra.comune.trim());
  }
  if (palestra.provincia.trim() !== '') {
    partiLocalita.push(`(${palestra.provincia.trim().toUpperCase()})`);
  }
  const localita = partiLocalita.join(' ');
  const pezzi = [palestra.indirizzo.trim(), localita].filter((p) => p !== '');
  return pezzi.join(' — ');
}

function badgeCampoClasse(campo: TipoCampoGara): string {
  if (campo === 'Casa') return 'bg-emerald-50 text-emerald-900 border border-emerald-200';
  if (campo === 'Trasferta') return 'bg-sky-50 text-sky-900 border border-sky-200';
  return 'bg-amber-50 text-amber-900 border border-amber-200';
}

function estraiValoreSingoloCampo(riga: Record<string, unknown>): string {
  const candidati = [
    'nome',
    'name',
    'nominativo',
    'staff',
    'avversario',
    'evento',
    'codice',
    'id',
  ];
  for (let indice = 0; indice < candidati.length; indice += 1) {
    const chiave = candidati[indice];
    const valore = riga[chiave];
    if (typeof valore === 'string' && valore.trim() !== '') {
      return valore.trim();
    }
  }
  const valoriStringa = Object.values(riga).filter(
    (valore): valore is string => typeof valore === 'string' && valore.trim() !== ''
  );
  return valoriStringa[0]?.trim() ?? '';
}

function rilevaColonnaSingola(
  righe: Record<string, unknown>[],
  preferenze: string[]
): string {
  if (righe.length === 0) return preferenze[0] ?? 'nome';
  const primaRiga = righe[0];
  const chiavi = Object.keys(primaRiga);
  return preferenze.find((c) => c in primaRiga) ?? chiavi[0] ?? 'nome';
}

function estraiCampoTesto(
  riga: Record<string, unknown>,
  chiaviCandidate: string[]
): string {
  for (let indice = 0; indice < chiaviCandidate.length; indice += 1) {
    const chiave = chiaviCandidate[indice];
    const valore = riga[chiave];
    if (typeof valore === 'string' && valore.trim() !== '') {
      return valore.trim();
    }
  }
  return '';
}

function stessaSquadraConfronto(
  squadraA: { teamId?: string | null; squadra: string },
  squadraB: { teamId?: string | null; squadra: string }
): boolean {
  if (squadraA.teamId && squadraB.teamId && squadraA.teamId === squadraB.teamId) {
    return true;
  }
  const nomeA = normalizzaTesto(squadraA.squadra);
  const nomeB = normalizzaTesto(squadraB.squadra);
  return nomeA !== '' && nomeA === nomeB;
}

function stessaPalestraConfronto(
  palestraA: { palestraId?: string | null; palestra: string },
  palestraB: { palestraId?: string | null; palestra: string }
): boolean {
  if (
    palestraA.palestraId &&
    palestraB.palestraId &&
    palestraA.palestraId === palestraB.palestraId
  ) {
    return true;
  }
  const nomeA = normalizzaTesto(palestraA.palestra);
  const nomeB = normalizzaTesto(palestraB.palestra);
  return nomeA !== '' && nomeA === nomeB;
}

function estraiAssegnazioniStaff(gara: {
  allenatore: string;
  dirigente: string;
  refertista: string;
  dae: string;
  addettoArbitro: string;
  arbitro: string;
}): { ruolo: string; persona: string; chiave: string }[] {
  const ruoli: { ruolo: string; valore: string }[] = [
    { ruolo: 'Allenatore', valore: gara.allenatore },
    { ruolo: 'Dirigente', valore: gara.dirigente },
    { ruolo: 'Refertista', valore: gara.refertista },
    { ruolo: 'DAE', valore: gara.dae },
    { ruolo: 'Addetto Arbitro', valore: gara.addettoArbitro },
    { ruolo: 'Arbitro', valore: gara.arbitro },
  ];

  const risultato: { ruolo: string; persona: string; chiave: string }[] = [];
  ruoli.forEach((item) => {
    const personaPulita = item.valore.trim();
    if (personaPulita !== '') {
      risultato.push({
        ruolo: item.ruolo,
        persona: personaPulita,
        chiave: normalizzaTesto(personaPulita),
      });
    }
  });
  return risultato;
}

function trovaConflittiStaffGiorno(
  staffGara: {
    allenatore: string;
    dirigente: string;
    refertista: string;
    dae: string;
    addettoArbitro: string;
    arbitro: string;
  },
  altrePartiteGiorno: PartitaRecord[],
  dataGiorno: string
): SegnalazioneGara[] {
  const assegnazioniA = estraiAssegnazioniStaff(staffGara);
  if (assegnazioniA.length === 0) return [];

  const segnalazioni: SegnalazioneGara[] = [];
  const giaSegnalate = new Set<string>();

  assegnazioniA.forEach((assegnazioneA) => {
    altrePartiteGiorno.forEach((garaB) => {
      const assegnazioniB = estraiAssegnazioniStaff(garaB);
      assegnazioniB.forEach((assegnazioneB) => {
        if (assegnazioneA.chiave === assegnazioneB.chiave) {
          const chiaveUnica = `${assegnazioneA.chiave}|${assegnazioneA.ruolo}|${garaB.id}|${assegnazioneB.ruolo}`;
          if (giaSegnalate.has(chiaveUnica)) return;
          giaSegnalate.add(chiaveUnica);

          const orarioB = formattaOrario(garaB.orario);
          const orarioTesto = orarioB ? ` alle ${orarioB}` : '';
          const palestraTesto = garaB.palestra ? ` presso ${garaB.palestra}` : '';
          const squadraTesto = garaB.squadra ? ` (${garaB.squadra})` : '';

          segnalazioni.push({
            tipo: 'stessoStaffGiorno',
            titolo: 'Stesso membro dello staff nello stesso giorno',
            dettaglio: `${assegnazioneA.persona} (${assegnazioneA.ruolo}) è impegnato anche come ${assegnazioneB.ruolo} il ${dataGiorno}${orarioTesto}${squadraTesto}${palestraTesto}.`,
          });
        }
      });
    });
  });

  return segnalazioni;
}

function trovaConflittiConAllenamenti(
  gara: {
    data: string;
    giorno: string;
    orario: string;
    casa?: TipoCampoGara;
    teamId?: string | null;
    squadra: string;
    palestraId?: string | null;
    palestra: string;
  },
  assegnazioniSpazi: AssegnazioneSpazioPalestra[],
  associazioniTeams: AssociazioneAllenamentoTeam[],
  squadreAnagrafica: OpzioneEntita[]
): SegnalazioneGara[] {
  const dataPulita = normalizzaDataGgMmAaaa(gara.data);
  const giornoGara = normalizzaGiornoSettimana(
    gara.giorno || calcolaGiornoSettimana(dataPulita)
  );
  const oraPulita = formattaOrario(gara.orario);
  if (!giornoGara || !oraPulita) return [];

  const squadraAnagraficaMatch = squadreAnagrafica.find(
    (sq) =>
      (gara.teamId && sq.id === gara.teamId) ||
      normalizzaTesto(sq.name) === normalizzaTesto(gara.squadra)
  );

  const segnalazioni: SegnalazioneGara[] = [];
  const giaSegnalate = new Set<string>();

  associazioniTeams.forEach((assocItem) => {
    const spazioCorrispondente = assegnazioniSpazi.find(
      (spazio) => spazio.id === assocItem.assegnazioneId
    );
    if (!spazioCorrispondente) return;
    if (normalizzaGiornoSettimana(spazioCorrispondente.giorno) !== giornoGara) return;

    const oraInizioSlot = assocItem.oraSlot || spazioCorrispondente.oraInizio;
    const oraFineSlot =
      assocItem.oraFineSlot ||
      calcolaFineSlotDefault(oraInizioSlot, spazioCorrispondente) ||
      spazioCorrispondente.oraFine;

    if (!orarioRientraInFascia(oraPulita, oraInizioSlot, oraFineSlot)) return;

    const stessaSquadraAllenamento = stessaSquadraConfronto(
      {
        teamId: gara.teamId ?? squadraAnagraficaMatch?.id ?? null,
        squadra: gara.squadra,
      },
      {
        teamId: assocItem.teamId,
        squadra: assocItem.teamNome,
      }
    );

    const stessaPalestraGara = stessaPalestraConfronto(
      {
        palestraId: gara.palestraId ?? null,
        palestra: gara.palestra,
      },
      {
        palestraId: null,
        palestra: spazioCorrispondente.palestraNome,
      }
    );

    const campoTesto = spazioCorrispondente.doppioCampo
      ? ` · Campo ${assocItem.campo}`
      : '';

    if (stessaSquadraAllenamento) {
      const chiaveSquadra = `squadra|${assocItem.id}|${giornoGara}|${oraInizioSlot}|${oraFineSlot}`;
      if (!giaSegnalate.has(chiaveSquadra)) {
        giaSegnalate.add(chiaveSquadra);
        segnalazioni.push({
          tipo: 'coincidenzaAllenamento',
          titolo: 'Coincidenza con allenamento della squadra',
          dettaglio: `${gara.squadra} ha allenamento il ${giornoGara} dalle ${oraInizioSlot} alle ${oraFineSlot} presso ${spazioCorrispondente.palestraNome}${campoTesto} (partita alle ${oraPulita}).`,
        });
      }
    } else if (stessaPalestraGara && gara.casa !== 'Trasferta') {
      const chiavePalestra = `palestra|${assocItem.id}|${giornoGara}|${oraInizioSlot}|${oraFineSlot}|${assocItem.teamId}`;
      if (!giaSegnalate.has(chiavePalestra)) {
        giaSegnalate.add(chiavePalestra);
        segnalazioni.push({
          tipo: 'coincidenzaAllenamento',
          titolo: 'Allenamento di altra squadra nella stessa palestra',
          dettaglio: `${assocItem.teamNome} ha allenamento il ${giornoGara} dalle ${oraInizioSlot} alle ${oraFineSlot} presso ${spazioCorrispondente.palestraNome}${campoTesto} mentre è prevista la gara di ${gara.squadra} alle ${oraPulita}.`,
        });
      }
    }
  });

  return segnalazioni;
}

function analizzaConflittiElenco(
  elencoPartite: PartitaRecord[],
  assegnazioniSpazi: AssegnazioneSpazioPalestra[],
  associazioniTeams: AssociazioneAllenamentoTeam[],
  squadreAnagrafica: OpzioneEntita[]
): {
  partiteCoinvolteIds: Set<string>;
  dettaglioPerPartita: Map<string, SegnalazioneGara[]>;
} {
  const partiteCoinvolteIds = new Set<string>();
  const dettaglioPerPartita = new Map<string, SegnalazioneGara[]>();

  for (let indiceA = 0; indiceA < elencoPartite.length; indiceA += 1) {
    const garaA = elencoPartite[indiceA];
    const segnalazioniA: SegnalazioneGara[] = [];
    const orarioPulitoA = formattaOrario(garaA.orario);
    const altreGareGiorno: PartitaRecord[] = [];

    for (let indiceB = 0; indiceB < elencoPartite.length; indiceB += 1) {
      if (indiceA === indiceB) continue;
      const garaB = elencoPartite[indiceB];
      if (!garaA.data || !garaB.data || garaA.data !== garaB.data) continue;

      altreGareGiorno.push(garaB);
      const orarioPulitoB = formattaOrario(garaB.orario);

      if (stessaSquadraConfronto(garaA, garaB)) {
        segnalazioniA.push({
          tipo: 'stessaSquadraGiorno',
          titolo: 'Stessa squadra nello stesso giorno',
          dettaglio: `${garaA.squadra} ha anche una partita alle ${orarioPulitoB} presso ${garaB.palestra}.`,
        });
      }

      if (stessaPalestraConfronto(garaA, garaB) && orarioPulitoA === orarioPulitoB) {
        segnalazioniA.push({
          tipo: 'stessaPalestraOrario',
          titolo: 'Stessa palestra nello stesso orario',
          dettaglio: `${garaA.palestra} occupata alle ${orarioPulitoB} anche da ${garaB.squadra}.`,
        });
      }
    }

    const segnalazioniStaff = trovaConflittiStaffGiorno(
      garaA,
      altreGareGiorno,
      garaA.data
    );
    segnalazioniStaff.forEach((segStaff) => {
      segnalazioniA.push(segStaff);
    });

    const segnalazioniAllenamenti = trovaConflittiConAllenamenti(
      garaA,
      assegnazioniSpazi,
      associazioniTeams,
      squadreAnagrafica
    );
    segnalazioniAllenamenti.forEach((segAllenamento) => {
      segnalazioniA.push(segAllenamento);
    });

    if (segnalazioniA.length > 0) {
      partiteCoinvolteIds.add(garaA.id);
      dettaglioPerPartita.set(garaA.id, segnalazioniA);
    }
  }

  return { partiteCoinvolteIds, dettaglioPerPartita };
}

function descriviGaraBreve(partita: PartitaRecord): string {
  const prefissoNumero = partita.numero ? `#${partita.numero} · ` : '';
  const dataOra = `${partita.data}${
    partita.orario ? ` ${formattaOrario(partita.orario)}` : ''
  }`;
  const avversarioParte = partita.avversario ? ` vs ${partita.avversario}` : '';
  return `${prefissoNumero}${partita.squadra}${avversarioParte} (${dataOra})`;
}

function escapeHtmlStampa(valore: string): string {
  return valore
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function apriStampaSettimanale(
  righePartite: PartitaRecord[],
  etichettaSettimana: string
) {
  const finestraStampa = window.open('', '_blank', 'width=1280,height=800');
  if (!finestraStampa) return;

  const righeTabellaHtml = righePartite
    .map((partita) => {
      const celle = [
        partita.numero || '—',
        partita.evento || '—',
        normalizzaDataGgMmAaaa(partita.data) || '—',
        partita.giorno || '—',
        formattaOrario(partita.orario) || '—',
        partita.squadra || '—',
        partita.avversario || '—',
        partita.casa || '—',
        partita.palestra || '—',
        partita.allenatore || '—',
        partita.dirigente || '—',
        partita.refertista || '—',
        partita.dae || '—',
        partita.addettoArbitro || '—',
        partita.arbitro || '—',
      ];
      return `<tr>${celle
        .map((valore) => `<td>${escapeHtmlStampa(valore)}</td>`)
        .join('')}</tr>`;
    })
    .join('');

  const intestazioni = [
    'N°',
    'Evento',
    'Data',
    'Giorno',
    'Ora',
    'Squadra',
    'Avversario',
    'Campo',
    'Palestra',
    'Allenatore',
    'Dirigente',
    'Refertista',
    'DAE',
    'Addetto Arbitro',
    'Arbitro',
  ];

  const sottotitoloSettimana = etichettaSettimana
    ? `Settimana: ${escapeHtmlStampa(etichettaSettimana)}`
    : 'Vista settimanale';

  finestraStampa.document.write(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Stampa Partite Settimana</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 12px; font-size: 11px; }
    h1 { font-size: 16px; margin: 0 0 4px 0; }
    p { margin: 0 0 10px 0; color: #475569; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #94a3b8; padding: 5px 6px; text-align: left; white-space: nowrap; }
    th { background: #e2e8f0; font-weight: 700; font-size: 10.5px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .barraAzioni { margin-bottom: 10px; }
    .barraAzioni button { padding: 6px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
    @media print { .barraAzioni { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="barraAzioni">
    <button type="button" onclick="window.print()">Stampa ora</button>
  </div>
  <h1>Gestione Sportiva Bollate Volley Academy 2026/27 — Partite Settimana</h1>
  <p>${sottotitoloSettimana} · Totale gare: ${righePartite.length}</p>
  <table>
    <thead>
      <tr>${intestazioni.map((col) => `<th>${escapeHtmlStampa(col)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${
        righeTabellaHtml ||
        `<tr><td colspan="${intestazioni.length}" style="text-align:center;">Nessuna partita trovata per la settimana selezionata.</td></tr>`
      }
    </tbody>
  </table>
</body>
</html>`);
  finestraStampa.document.close();
  finestraStampa.focus();
}

function CampoRicercabile({
  idInput,
  etichetta,
  placeholder,
  testoRicerca,
  opzioni,
  obbligatorio = false,
  onCambioTesto,
  onSelezionaOpzione,
}: CampoRicercabileProps) {
  const [aperto, setAperto] = useState<boolean>(false);
  const contenitoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function gestisciClickEsterno(eventoMouse: MouseEvent) {
      if (
        contenitoreRef.current &&
        !contenitoreRef.current.contains(eventoMouse.target as Node)
      ) {
        setAperto(false);
      }
    }
    document.addEventListener('mousedown', gestisciClickEsterno);
    return () => {
      document.removeEventListener('mousedown', gestisciClickEsterno);
    };
  }, []);

  const opzioniFiltrate = useMemo(() => {
    const queryPulita = normalizzaTesto(testoRicerca);
    if (queryPulita === '') return opzioni;
    return opzioni.filter((opzioneItem) =>
      normalizzaTesto(opzioneItem.name).includes(queryPulita)
    );
  }, [opzioni, testoRicerca]);

  return (
    <div ref={contenitoreRef} className="relative">
      <label
        htmlFor={idInput}
        className="mb-1 block text-xs font-semibold text-slate-700"
      >
        {etichetta}
      </label>
      <div className="relative">
        <input
          id={idInput}
          type="text"
          autoComplete="off"
          required={obbligatorio}
          placeholder={placeholder}
          value={testoRicerca}
          onFocus={() => setAperto(true)}
          onChange={(evento) => {
            onCambioTesto(evento.target.value);
            setAperto(true);
          }}
          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 pr-7 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
        />
        {testoRicerca !== '' && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Svuota ${etichetta}`}
            onClick={() => {
              onCambioTesto('');
              setAperto(true);
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1 text-[11px] font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        )}
      </div>

      {aperto && (
        <ul className="absolute left-0 right-0 z-30 mt-1 max-h-52 overflow-y-auto rounded border border-slate-300 bg-white py-1 text-xs shadow-lg">
          {opzioniFiltrate.length === 0 ? (
            <li className="px-2.5 py-1.5 text-slate-500">Nessun risultato trovato</li>
          ) : (
            opzioniFiltrate.map((opzioneItem) => {
              const selezionata =
                normalizzaTesto(opzioneItem.name) === normalizzaTesto(testoRicerca);
              return (
                <li key={opzioneItem.id}>
                  <button
                    type="button"
                    onMouseDown={(evento) => {
                      evento.preventDefault();
                      onSelezionaOpzione(opzioneItem);
                      setAperto(false);
                    }}
                    className={`w-full px-2.5 py-1.5 text-left hover:bg-blue-50 ${
                      selezionata
                        ? 'bg-blue-50/80 font-semibold text-blue-900'
                        : 'text-slate-800'
                    }`}
                  >
                    <div>{opzioneItem.name}</div>
                    {opzioneItem.allenatore && (
                      <div className="text-[10px] font-normal text-slate-500">
                        Allenatore: {opzioneItem.allenatore}
                      </div>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

export default function App() {
  const [sezioneAttiva, setSezioneAttiva] = useState<SezionePrincipale>('calendario');

  const [listaEventi, setListaEventi] = useState<string[]>([]);
  const [colonnaEventoDb, setColonnaEventoDb] = useState<string>('nome');
  const [listaAvversari, setListaAvversari] = useState<string[]>([]);
  const [colonnaAvversarioDb, setColonnaAvversarioDb] = useState<string>('nome');
  const [listaStaff, setListaStaff] = useState<string[]>([]);
  const [colonnaStaffDb, setColonnaStaffDb] = useState<string>('nome');
  const [listaSquadre, setListaSquadre] = useState<OpzioneEntita[]>([]);
  const [listaPalestre, setListaPalestre] = useState<PalestraDettaglio[]>([]);
  const [partite, setPartite] = useState<PartitaRecord[]>([]);
  const [caricamento, setCaricamento] = useState<boolean>(true);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState<boolean>(false);
  const [erroreMessaggio, setErroreMessaggio] = useState<string>('');
  const [avvisoSuccesso, setAvvisoSuccesso] = useState<string>('');

  // Stato sezione Magazzino (Carico, Assegnazione in attesa di consegna, Distribuzione + Modifica + Supabase)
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

  const [assegnazioniPalestre, setAssegnazioniPalestre] = useState<
    AssegnazioneSpazioPalestra[]
  >([]);
  const [caricamentoAllenamenti, setCaricamentoAllenamenti] = useState<boolean>(false);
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

  const [mostraPartiteDisputate, setMostraPartiteDisputate] = useState<boolean>(false);
  const [menuAggiunteAperto, setMenuAggiunteAperto] = useState<boolean>(false);
  const [modaleAggiuntaAperta, setModaleAggiuntaAperta] =
    useState<TipoAggiuntaEntita | null>(null);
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
  const contenitoreMenuAggiunteRef = useRef<HTMLDivElement | null>(null);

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
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_MAGAZZINO,
        JSON.stringify(movimentiMagazzino)
      );
    } catch {
      // ignora errori storage
    }
  }, [movimentiMagazzino]);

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
    setAvvisoSuccesso('');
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
    setAvvisoSuccesso('');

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
      setAvvisoSuccesso(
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
      setAvvisoSuccesso(
        `Caricati ${qtaNumerica} pz di ${etichettaArticolo} in data ${dataPulita}.`
      );
    } else if (tipoMovimentoForm === 'assegnazione') {
      setAvvisoSuccesso(
        `Assegnati ${qtaNumerica} pz di ${etichettaArticolo} a ${tesseratoPulito} (in attesa di consegna · restano in magazzino).`
      );
    } else {
      setAvvisoSuccesso(
        `Distribuiti/consegnati ${qtaNumerica} pz di ${etichettaArticolo} a ${tesseratoPulito} in data ${dataPulita}.`
      );
    }
  }

  async function gestisciConsegnaAssegnazione(idAssegnazione: string) {
    setErroreMagazzino('');
    setAvvisoSuccesso('');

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

    setAvvisoSuccesso(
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
    setAvvisoSuccesso('Colori riassegnati in modo univoco (1 colore per squadra).');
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

  async function caricaEventi() {
    const { data, error } = await supabase.from('evento').select('*');

    if (error) {
      setErroreMessaggio(`Errore caricamento eventi: ${error.message}`);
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
      setErroreMessaggio(`Errore caricamento avversari: ${error.message}`);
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
      setErroreMessaggio(`Errore caricamento staff: ${error.message}`);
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

  async function caricaSquadre() {
    const { data, error } = await supabase
      .from('teams')
      .select('id, name, allenatore')
      .order('name', { ascending: true });

    if (error) {
      setErroreMessaggio(`Errore caricamento squadre: ${error.message}`);
      return;
    }

    const righeSquadre = (data ?? []) as Record<string, unknown>[];
    const squadreCaricate: OpzioneEntita[] = righeSquadre.map((riga, idx) => ({
      id: riga.id ? String(riga.id) : `team-${idx}`,
      name: String(riga.name ?? riga.nome ?? ''),
      allenatore: riga.allenatore ? String(riga.allenatore) : '',
    }));

    setListaSquadre(squadreCaricate);

    const univoci = costruisciMappaColoriUnivoci(squadreCaricate, coloriTeamsRaw);
    setColoriTeamsRaw(univoci);
    setAssociazioniAllenamenti((prevAssoc) =>
      prevAssoc.map((item) => ({
        ...item,
        coloreTeam: univoci[item.teamId] ?? item.coloreTeam,
      }))
    );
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

    if (error) {
      setErroreMessaggio(
        `Errore caricamento tabella Palestre_bollate: ${error.message}`
      );
      setCaricamentoAllenamenti(false);
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    const mappate: AssegnazioneSpazioPalestra[] = righe
      .map((riga, idx) => {
        const palestraNome = estraiCampoTesto(riga, [
          'palestra',
          'palestra_nome',
          'palestraNome',
          'name',
          'nome',
          'impianto',
        ]);
        const giorno = normalizzaGiornoSettimana(
          estraiCampoTesto(riga, ['giorno', 'giorno_settimana', 'giornoSettimana', 'day'])
        );
        const oraInizio = formattaOrario(
          estraiCampoTesto(riga, [
            'ora_inizio',
            'oraInizio',
            'inizio',
            'orario_inizio',
            'start_time',
          ])
        );
        const oraFine = formattaOrario(
          estraiCampoTesto(riga, [
            'ora_fine',
            'oraFine',
            'fine',
            'orario_fine',
            'end_time',
          ])
        );
        const doppioCampo = estraiBooleano(
          riga.doppio_campo ?? riga.doppioCampo ?? riga.due_campi ?? false
        );
        const noteSpazio = estraiCampoTesto(riga, [
          'note',
          'note_spazio',
          'noteSpazio',
          'spazio',
        ]);

        return {
          id: riga.id ? String(riga.id) : `spazio-${idx}`,
          palestraNome,
          giorno,
          oraInizio,
          oraFine,
          doppioCampo,
          noteSpazio,
        };
      })
      .filter((item) => item.palestraNome !== '' && item.giorno !== '');

    mappate.sort((a, b) => {
      const idxGiornoA = GIORNI_ALLENAMENTO_ORDINATI.indexOf(a.giorno);
      const idxGiornoB = GIORNI_ALLENAMENTO_ORDINATI.indexOf(b.giorno);
      if (idxGiornoA !== idxGiornoB) return idxGiornoA - idxGiornoB;
      const cmpPalestra = a.palestraNome.localeCompare(b.palestraNome, 'it');
      if (cmpPalestra !== 0) return cmpPalestra;
      return a.oraInizio.localeCompare(b.oraInizio);
    });

    setAssegnazioniPalestre(mappate);
    setCaricamentoAllenamenti(false);
  }

  async function caricaAssociazioniAllenamentiDb() {
    const { data, error } = await supabase.from('allenamenti_teams').select('*');
    if (error) {
      setErroreMessaggio(
        `Errore caricamento associazioni allenamenti: ${error.message}`
      );
      return;
    }
    const righe = (data ?? []) as Record<string, unknown>[];
    const mappate: AssociazioneAllenamentoTeam[] = righe
      .map((riga, idx) => {
        const campoVal = Number(riga.campo ?? 1) === 2 ? 2 : 1;
        const oraInizioEsatta = formattaOrario(
          estraiCampoTesto(riga, ['oraSlot', 'ora_slot', 'ora', 'orario'])
        );
        const oraFineEsatta = formattaOrario(
          estraiCampoTesto(riga, [
            'oraFineSlot',
            'ora_fine_slot',
            'oraFine',
            'ora_fine',
          ])
        );
        const rawColore = estraiCampoTesto(riga, [
          'colorePastello',
          'colore_team',
          'coloreTeam',
          'colore',
        ]);
        const coloreValido =
          normalizzaColorePalette(rawColore) ||
          PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex;

        return {
          id: riga.id ? String(riga.id) : `assoc-${idx}`,
          assegnazioneId: estraiCampoTesto(riga, [
            'assegnazioneId',
            'assegnazione_id',
          ]),
          oraSlot: oraInizioEsatta,
          oraFineSlot: oraFineEsatta || undefined,
          teamId: estraiCampoTesto(riga, ['teamId', 'team_id']),
          teamNome: estraiCampoTesto(riga, ['teamNome', 'team_nome', 'squadra', 'nome']),
          campo: campoVal,
          coloreTeam: coloreValido,
          noteAllenamento: estraiCampoTesto(riga, ['note', 'note_allenamento']),
        };
      })
      .filter((item) => item.assegnazioneId !== '' && item.teamNome !== '');

    setAssociazioniAllenamenti(mappate);
  }

  async function caricaPartite() {
    setCaricamento(true);
    setErroreMessaggio('');

    const { data, error } = await supabase.from('partite').select('*');

    if (error) {
      setErroreMessaggio(`Errore caricamento partite: ${error.message}`);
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
    void caricaSquadre();
    void caricaPalestre();
    void caricaPartite();
    void caricaAssegnazioniPalestreBollate();
    void caricaAssociazioniAllenamentiDb();
    void caricaMovimentiMagazzinoDb();
  }, []);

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
    setAvvisoSuccesso('');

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
    setAvvisoSuccesso(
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
    setAvvisoSuccesso('');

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
    setAvvisoSuccesso(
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

  function apriModaleAggiunta(tipo: TipoAggiuntaEntita) {
    setErroreModaleAggiunta('');
    setErroreMessaggio('');
    setAvvisoSuccesso('');
    setMenuAggiunteAperto(false);
    setModaleAggiuntaAperta(tipo);
  }

  function chiudiModaleAggiunta() {
    setErroreModaleAggiunta('');
    setModaleAggiuntaAperta(null);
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
        id: persona,
        name: persona,
      }));
  }, [listaStaff, listaSquadre, partite]);

  const opzioniPalestreRicerca = useMemo<OpzioneEntita[]>(() => {
    return listaPalestre.map((palestraItem) => ({
      id: palestraItem.id,
      name: palestraItem.name,
    }));
  }, [listaPalestre]);

  function applicaSquadraSelezionata(squadraItem: OpzioneEntita) {
    setTeamIdSelezionato(squadraItem.id);
    setTestoRicercaSquadra(squadraItem.name);
    if (squadraItem.allenatore && squadraItem.allenatore.trim() !== '') {
      setAllenatoreValore(squadraItem.allenatore.trim());
    }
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

  function eseguiControlloCalendario() {
    const dataOggiIso = ottieniDataOggiIso();
    const partiteDaDisputare = partite.filter((gara) => {
      const dataIsoGara = dataGgMmAaaaInIso(gara.data);
      return Boolean(dataIsoGara && dataIsoGara >= dataOggiIso);
    });

    const analisi = analizzaConflittiElenco(
      partiteDaDisputare,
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
      totalePartiteAnalizzate: partiteDaDisputare.length,
      partiteCoinvolteIds: analisi.partiteCoinvolteIds,
      dettaglioPerPartita: analisi.dettaglioPerPartita,
    });

    if (analisi.partiteCoinvolteIds.size === 0) {
      setMostraSoloConflitti(false);
    }
  }

  async function gestisciAggiuntaSquadra(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    setAvvisoSuccesso('');

    const nomePulito = nuovaSquadraNome.trim();
    const allenatorePulito = nuovaSquadraAllenatore.trim();

    if (!nomePulito) {
      setErroreModaleAggiunta('Inserisci il nome della squadra.');
      return;
    }

    const duplicato = listaSquadre.some(
      (item) => normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questa squadra è già presente nell’elenco.');
      return;
    }

    setAggiuntaSquadraInCorso(true);
    const { data, error } = await supabase
      .from('teams')
      .insert([
        {
          name: nomePulito,
          allenatore: allenatorePulito !== '' ? allenatorePulito : null,
        },
      ])
      .select('id, name, allenatore')
      .single();
    setAggiuntaSquadraInCorso(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta squadra: ${error.message}`);
      return;
    }

    setNuovaSquadraNome('');
    setNuovaSquadraAllenatore('');
    setModaleAggiuntaAperta(null);
    setAvvisoSuccesso('Squadra aggiunta correttamente.');
    await caricaSquadre();
    if (data?.id) {
      const nomeSalvato = String(data.name ?? nomePulito);
      const allenatoreSalvato = data.allenatore
        ? String(data.allenatore)
        : allenatorePulito;
      setTeamIdSelezionato(String(data.id));
      setTestoRicercaSquadra(nomeSalvato);
      if (allenatoreSalvato) {
        setAllenatoreValore(allenatoreSalvato);
      }
    }
  }

  async function gestisciAggiuntaEvento(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    setAvvisoSuccesso('');

    const valorePulito = nuovoEventoValore.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il valore dell’evento.');
      return;
    }

    const duplicato = listaEventi.some(
      (item) => normalizzaTesto(item) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo evento è già presente nell’elenco.');
      return;
    }

    setAggiuntaEventoInCorso(true);
    const { error } = await supabase
      .from('evento')
      .insert([{ [colonnaEventoDb]: valorePulito }]);
    setAggiuntaEventoInCorso(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta evento: ${error.message}`);
      return;
    }

    setNuovoEventoValore('');
    setModaleAggiuntaAperta(null);
    setAvvisoSuccesso('Evento aggiunto correttamente.');
    await caricaEventi();
    setEventoSelezionato(valorePulito);
  }

  async function gestisciAggiuntaAvversario(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    setAvvisoSuccesso('');

    const valorePulito = nuovoAvversarioValore.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il nome o codice dell’avversario.');
      return;
    }

    const duplicato = listaAvversari.some(
      (item) => normalizzaTesto(item) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo avversario è già presente nell’elenco.');
      return;
    }

    setAggiuntaAvversarioInCorso(true);
    const { error } = await supabase
      .from('avversari')
      .insert([{ [colonnaAvversarioDb]: valorePulito }]);
    setAggiuntaAvversarioInCorso(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta avversario: ${error.message}`);
      return;
    }

    setNuovoAvversarioValore('');
    setModaleAggiuntaAperta(null);
    setAvvisoSuccesso('Avversario aggiunto correttamente.');
    await caricaAvversari();
    setAvversarioSelezionato(valorePulito);
  }

  async function gestisciAggiuntaStaff(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    setAvvisoSuccesso('');

    const valorePulito = nuovoStaffValore.trim();
    if (!valorePulito) {
      setErroreModaleAggiunta('Inserisci il nominativo dello staff.');
      return;
    }

    const duplicato = listaStaff.some(
      (item) => normalizzaTesto(item) === normalizzaTesto(valorePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questo nominativo è già presente in staff.');
      return;
    }

    setAggiuntaStaffInCorso(true);
    const { error } = await supabase
      .from('staff')
      .insert([{ [colonnaStaffDb]: valorePulito }]);
    setAggiuntaStaffInCorso(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta staff: ${error.message}`);
      return;
    }

    setNuovoStaffValore('');
    setModaleAggiuntaAperta(null);
    setAvvisoSuccesso('Nominativo aggiunto alla tabella staff.');
    await caricaStaff();
  }

  async function gestisciAggiuntaPalestra(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreModaleAggiunta('');
    setAvvisoSuccesso('');

    const nomePulito = nuovaPalestraNome.trim();
    const indirizzoPulito = nuovaPalestraIndirizzo.trim();
    const comunePulito = nuovaPalestraComune.trim();
    const provinciaPulita = nuovaPalestraProvincia.trim().toUpperCase();

    if (!nomePulito) {
      setErroreModaleAggiunta('Inserisci il nome della palestra.');
      return;
    }

    const duplicato = listaPalestre.some(
      (item) => normalizzaTesto(item.name) === normalizzaTesto(nomePulito)
    );
    if (duplicato) {
      setErroreModaleAggiunta('Questa palestra è già presente nell’elenco.');
      return;
    }

    setAggiuntaPalestraInCorso(true);
    const { data, error } = await supabase
      .from('palestre')
      .insert([
        {
          name: nomePulito,
          indirizzo: indirizzoPulito !== '' ? indirizzoPulito : null,
          comune: comunePulito !== '' ? comunePulito : null,
          provincia: provinciaPulita !== '' ? provinciaPulita : null,
        },
      ])
      .select('id, name, indirizzo, comune, provincia')
      .single();
    setAggiuntaPalestraInCorso(false);

    if (error) {
      setErroreModaleAggiunta(`Errore aggiunta palestra: ${error.message}`);
      return;
    }

    setNuovaPalestraNome('');
    setNuovaPalestraIndirizzo('');
    setNuovaPalestraComune('');
    setNuovaPalestraProvincia('');
    setModaleAggiuntaAperta(null);
    setAvvisoSuccesso('Palestra aggiunta correttamente con indirizzo, comune e provincia.');
    await caricaPalestre();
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
    setDirigenteValore('');
    setRefertistaValore('');
    setDaeValore('');
    setAddettoArbitroValore('');
    setArbitroValore('');
    setNoteValore('');
    setBozzaValidazione(null);
  }

  function avviaModificaPartita(partita: PartitaRecord) {
    setSezioneAttiva('calendario');
    setErroreMessaggio('');
    setAvvisoSuccesso('');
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
    setDirigenteValore(partita.dirigente);
    setRefertistaValore(partita.refertista);
    setDaeValore(partita.dae);
    setAddettoArbitroValore(partita.addettoArbitro);
    setArbitroValore(partita.arbitro);
    setNoteValore(partita.note);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function preparaPopupValidazione(eventoForm: React.FormEvent<HTMLFormElement>) {
    eventoForm.preventDefault();
    setErroreMessaggio('');
    setAvvisoSuccesso('');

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
      setErroreMessaggio('Seleziona una squadra valida dall’elenco.');
      return;
    }

    if (!palestraScelta) {
      setErroreMessaggio('Seleziona una palestra valida dall’elenco.');
      return;
    }

    if (!dataGgMmAaaaValida(dataPulita)) {
      setErroreMessaggio('Inserisci una data valida nel formato gg/mm/aaaa.');
      return;
    }

    if (!orarioHhMmValido(orarioNuovoPulito)) {
      setErroreMessaggio('Inserisci un orario valido nel formato hh:mm.');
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
    const dirigentePulito = dirigenteValore.trim();
    const refertistaPulito = refertistaValore.trim();
    const daePulito = daeValore.trim();
    const addettoArbitroPulito = addettoArbitroValore.trim();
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
        dirigente: dirigentePulito,
        refertista: refertistaPulito,
        dae: daePulito,
        addettoArbitro: addettoArbitroPulito,
        arbitro: arbitroPulito,
      },
      partiteDelGiorno,
      dataPulita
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
        dirigente: dirigentePulito !== '' ? dirigentePulito : null,
        refertista: refertistaPulito !== '' ? refertistaPulito : null,
        dae: daePulito !== '' ? daePulito : null,
        addettoArbitro: addettoArbitroPulito !== '' ? addettoArbitroPulito : null,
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
    setErroreMessaggio('');
    setAvvisoSuccesso('');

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
        setErroreMessaggio(`Errore aggiornamento partita: ${error.message}`);
        return;
      }

      setAvvisoSuccesso('Partita aggiornata correttamente.');
      reimpostaForm();
      await caricaPartite();
      setEsitoControllo(null);
      return;
    }

    const { error } = await supabase.from('partite').insert([recordDb]);
    setSalvataggioInCorso(false);

    if (error) {
      setErroreMessaggio(`Errore salvataggio partita: ${error.message}`);
      return;
    }

    setAvvisoSuccesso('Nuova partita salvata correttamente.');
    reimpostaForm();
    await caricaPartite();
    setEsitoControllo(null);
  }

  async function gestisciEliminazionePartita(idPartita: string) {
    setErroreMessaggio('');
    setAvvisoSuccesso('');

    const { error } = await supabase.from('partite').delete().eq('id', idPartita);

    if (error) {
      setErroreMessaggio(`Errore eliminazione partita: ${error.message}`);
      return;
    }

    if (idInModifica === idPartita) {
      reimpostaForm();
    }

    setAvvisoSuccesso('Partita eliminata.');
    await caricaPartite();
    setEsitoControllo(null);
  }

  async function gestisciToggleVariazione(partita: PartitaRecord) {
    setErroreMessaggio('');
    setAvvisoSuccesso('');

    const nuovoStato = !partita.variazione;

    const { error } = await supabase
      .from('partite')
      .update({ variazione: nuovoStato })
      .eq('id', partita.id);

    if (error) {
      setErroreMessaggio(`Errore aggiornamento variazione: ${error.message}`);
      return;
    }

    setPartite((precedenti) =>
      precedenti.map((item) =>
        item.id === partita.id ? { ...item, variazione: nuovoStato } : item
      )
    );
  }
  const intervalloSettimanaCorrente = useMemo(() => {
    if (!filtroSettimana) return null;
    return calcolaIntervalloSettimanaIso(filtroSettimana);
  }, [filtroSettimana]);

  const opzioniEventiFiltro = useMemo(() => {
    const mappa = new Map<string, string>();
    listaEventi.forEach((ev) => {
      if (ev.trim() !== '') mappa.set(normalizzaTesto(ev), ev.trim());
    });
    partite.forEach((p) => {
      if (p.evento.trim() !== '') {
        const chiave = normalizzaTesto(p.evento);
        if (!mappa.has(chiave)) mappa.set(chiave, p.evento.trim());
      }
    });
    return Array.from(mappa.values()).sort((a, b) => a.localeCompare(b, 'it'));
  }, [listaEventi, partite]);

  const opzioniAvversariFiltro = useMemo(() => {
    const mappa = new Map<string, string>();
    listaAvversari.forEach((av) => {
      if (av.trim() !== '') mappa.set(normalizzaTesto(av), av.trim());
    });
    partite.forEach((p) => {
      if (p.avversario.trim() !== '') {
        const chiave = normalizzaTesto(p.avversario);
        if (!mappa.has(chiave)) mappa.set(chiave, p.avversario.trim());
      }
    });
    return Array.from(mappa.values()).sort((a, b) => a.localeCompare(b, 'it'));
  }, [listaAvversari, partite]);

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

  const righeRiepilogoAudit = useMemo(() => {
    if (!esitoControllo) return [];
    return partite.filter((gara) => esitoControllo.partiteCoinvolteIds.has(gara.id));
  }, [esitoControllo, partite]);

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

  const calendarioAttivo = sezioneAttiva === 'calendario';
  const allenamentiAttivo = sezioneAttiva === 'allenamenti';
  const magazzinoAttivo = sezioneAttiva === 'magazzino';

  const assegnazioneSelezionataObj = useMemo(
    () => assegnazioniPalestre.find((item) => item.id === assegnazioneSceltaId) ?? null,
    [assegnazioniPalestre, assegnazioneSceltaId]
  );

  const disabilitaTagliaForm = articoloSenzaTaglia(articoloForm);
  const tagliaFormEffettiva = normalizzaTagliaPerArticolo(articoloForm, tagliaForm);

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
                  {mostraPartiteDisputate ? 'Solo partite a venire' : 'Partite disputate'}
                </button>

                <button
                  type="button"
                  onClick={eseguiControlloCalendario}
                  disabled={caricamento || partite.length === 0}
                  className="rounded border border-amber-700 bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50"
                >
                  Controlla calendario
                </button>
              </>
            )}

            {allenamentiAttivo && (
              <>
                <button
                  type="button"
                  onClick={apriPopupSpaziPalestre}
                  className="rounded border border-blue-700 bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
                >
                  Palestre &amp; Spazi (Palestre_bollate)
                </button>

                <button
                  type="button"
                  onClick={() => apriPopupAssociaTeam()}
                  className="rounded border border-violet-700 bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-violet-700"
                >
                  Associa Squadra a Ora
                </button>
              </>
            )}

            {magazzinoAttivo && (
              <button
                type="button"
                onClick={() => void caricaMovimentiMagazzinoDb()}
                disabled={caricamentoMagazzinoDb}
                className="rounded border border-slate-400 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-100 disabled:opacity-50"
              >
                {caricamentoMagazzinoDb ? 'Sincronizzazione...' : 'Aggiorna da DB'}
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
                <span>Aggiunte</span>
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
                      className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950"
                    >
                      <span>{voce.etichetta}</span>
                      <span className="text-slate-400">+</span>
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

          {calendarioAttivo ? (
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
                        <strong>{esitoControllo.totalePartiteAnalizzate}</strong> partite
                        da disputare · Partite con segnalazioni:{' '}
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
                      Nessuna concomitanza di squadra, sovrapposizione di palestra,
                      doppio impegno dello staff o coincidenza con allenamenti rilevata
                      tra le partite da disputare.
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
                                {gara.data} · {formattaOrario(gara.orario)} —{' '}
                                {gara.squadra}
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
                        if (corrispondenzaEsatta?.allenatore) {
                          setAllenatoreValore(corrispondenzaEsatta.allenatore);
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
                      onSelezionaOpzione={(opzione) =>
                        setAvversarioSelezionato(opzione.name)
                      }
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
                        onChange={(evento) =>
                          gestisciCambioDataPartita(evento.target.value)
                        }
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
                      onChange={(evento) =>
                        gestisciCambioOrarioPartita(evento.target.value)
                      }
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
                            <strong>Indirizzo:</strong>{' '}
                            {palestraCorrente.indirizzo || '—'}
                          </span>
                          <span>
                            <strong>Comune:</strong> {palestraCorrente.comune || '—'}
                          </span>
                          <span>
                            <strong>Provincia:</strong>{' '}
                            {palestraCorrente.provincia || '—'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-500">
                          Digita e seleziona una palestra per visualizzare indirizzo, comune
                          e provincia.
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

                  <div className="md:col-span-2">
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

                  <div className="md:col-span-2">
                    <CampoRicercabile
                      idInput="selectAddettoArbitro"
                      etichetta="Addetto Arbitro"
                      placeholder="Cerca staff..."
                      testoRicerca={addettoArbitroValore}
                      opzioni={opzioniStaffRicerca}
                      onCambioTesto={(nuovoTesto) => setAddettoArbitroValore(nuovoTesto)}
                      onSelezionaOpzione={(opzione) =>
                        setAddettoArbitroValore(opzione.name)
                      }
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
                      const nuovaModalita = evento.target
                        .value as ModalitaFiltroPeriodo;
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
                            intervalloSettimanaCorrente?.etichetta ?? filtroSettimana
                          )
                        }
                        className="rounded border border-indigo-700 bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-indigo-700"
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
                    {mostraPartiteDisputate
                      ? ' · intero calendario'
                      : ' · solo a venire'}
                    )
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-[11px] font-semibold text-slate-700">
                        <th className="w-16 border border-slate-300 bg-slate-200/70 px-1.5 py-1 text-center">
                          Var
                        </th>
                        <th className="border border-slate-300 px-2 py-1 text-center">
                          N°
                        </th>
                        <th className="border border-slate-300 px-2 py-1">Evento</th>
                        <th className="border border-slate-300 px-2 py-1 text-center">
                          Data
                        </th>
                        <th className="border border-slate-300 px-2 py-1">Giorno</th>
                        <th className="border border-slate-300 px-2 py-1 text-center">
                          Ora
                        </th>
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
                                        <strong>{segItem.titolo}:</strong>{' '}
                                        {segItem.dettaglio}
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
          ) : allenamentiAttivo ? (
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
          ) : (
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
          )}
        </div>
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

      {/* Popup Indirizzo Palestra */}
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

      {/* Popup Staff Gara */}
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
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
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

      {/* Popup Note Gara */}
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

      {/* Popup di Validazione e Avviso Conflitti prima del Salvataggio */}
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

      {/* Modale Aggiunte (Squadra, Evento, Avversario, Staff, Palestra) */}
      {modaleAggiuntaAperta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloModaleAggiunta"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div>
                <h3
                  id="titoloModaleAggiunta"
                  className="text-base font-bold text-slate-900"
                >
                  {modaleAggiuntaAperta === 'squadra' && 'Nuova Squadra'}
                  {modaleAggiuntaAperta === 'evento' && 'Nuovo Evento'}
                  {modaleAggiuntaAperta === 'avversario' && 'Nuovo Avversario'}
                  {modaleAggiuntaAperta === 'staff' && 'Nuovo Staff'}
                  {modaleAggiuntaAperta === 'palestra' && 'Nuova Palestra'}
                </h3>
                <p className="text-xs text-slate-500">
                  {modaleAggiuntaAperta === 'squadra' &&
                    'Aggiungi una squadra alla tabella teams'}
                  {modaleAggiuntaAperta === 'evento' &&
                    'Aggiungi un evento alla tabella evento'}
                  {modaleAggiuntaAperta === 'avversario' &&
                    'Aggiungi un avversario alla tabella avversari'}
                  {modaleAggiuntaAperta === 'staff' &&
                    'Aggiungi un nominativo alla tabella staff'}
                  {modaleAggiuntaAperta === 'palestra' &&
                    'Aggiungi un impianto alla tabella palestre'}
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
              <form onSubmit={gestisciAggiuntaSquadra} className="space-y-3">
                <div>
                  <label
                    htmlFor="inputNuovaSquadra"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nome squadra *
                  </label>
                  <input
                    id="inputNuovaSquadra"
                    type="text"
                    required
                    placeholder="es. Under 16 Femminile"
                    value={nuovaSquadraNome}
                    onChange={(evento) => setNuovaSquadraNome(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inputNuovaSquadraAllenatore"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Allenatore (opzionale)
                  </label>
                  <input
                    id="inputNuovaSquadraAllenatore"
                    list="elencoSuggerimentiStaff"
                    type="text"
                    placeholder="Nome e cognome allenatore"
                    value={nuovaSquadraAllenatore}
                    onChange={(evento) =>
                      setNuovaSquadraAllenatore(evento.target.value)
                    }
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
                    disabled={aggiuntaSquadraInCorso}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {aggiuntaSquadraInCorso ? 'Salvataggio...' : 'Salva squadra'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'evento' && (
              <form onSubmit={gestisciAggiuntaEvento} className="space-y-3">
                <div>
                  <label
                    htmlFor="inputNuovoEvento"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nome evento *
                  </label>
                  <input
                    id="inputNuovoEvento"
                    type="text"
                    required
                    placeholder="es. Coppa Lombardia"
                    value={nuovoEventoValore}
                    onChange={(evento) => setNuovoEventoValore(evento.target.value)}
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
                    disabled={aggiuntaEventoInCorso}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {aggiuntaEventoInCorso ? 'Salvataggio...' : 'Salva evento'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'avversario' && (
              <form onSubmit={gestisciAggiuntaAvversario} className="space-y-3">
                <div>
                  <label
                    htmlFor="inputNuovoAvversario"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nome o codice avversario *
                  </label>
                  <input
                    id="inputNuovoAvversario"
                    type="text"
                    required
                    placeholder="es. Volley Milano"
                    value={nuovoAvversarioValore}
                    onChange={(evento) => setNuovoAvversarioValore(evento.target.value)}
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
                    disabled={aggiuntaAvversarioInCorso}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {aggiuntaAvversarioInCorso ? 'Salvataggio...' : 'Salva avversario'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'staff' && (
              <form onSubmit={gestisciAggiuntaStaff} className="space-y-3">
                <div>
                  <label
                    htmlFor="inputNuovoStaff"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nominativo staff *
                  </label>
                  <input
                    id="inputNuovoStaff"
                    type="text"
                    required
                    placeholder="Nome e cognome"
                    value={nuovoStaffValore}
                    onChange={(evento) => setNuovoStaffValore(evento.target.value)}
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
                    disabled={aggiuntaStaffInCorso}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {aggiuntaStaffInCorso ? 'Salvataggio...' : 'Salva staff'}
                  </button>
                </div>
              </form>
            )}

            {modaleAggiuntaAperta === 'palestra' && (
              <form onSubmit={gestisciAggiuntaPalestra} className="space-y-3">
                <div>
                  <label
                    htmlFor="inputNuovaPalestraNome"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nome palestra *
                  </label>
                  <input
                    id="inputNuovaPalestraNome"
                    type="text"
                    required
                    placeholder="es. Palazzetto dello Sport"
                    value={nuovaPalestraNome}
                    onChange={(evento) => setNuovaPalestraNome(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inputNuovaPalestraIndirizzo"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Indirizzo
                  </label>
                  <input
                    id="inputNuovaPalestraIndirizzo"
                    type="text"
                    placeholder="es. Via Roma 10"
                    value={nuovaPalestraIndirizzo}
                    onChange={(evento) => setNuovaPalestraIndirizzo(evento.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="inputNuovaPalestraComune"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Comune
                    </label>
                    <input
                      id="inputNuovaPalestraComune"
                      type="text"
                      placeholder="es. Bollate"
                      value={nuovaPalestraComune}
                      onChange={(evento) => setNuovaPalestraComune(evento.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inputNuovaPalestraProvincia"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Provincia
                    </label>
                    <input
                      id="inputNuovaPalestraProvincia"
                      type="text"
                      maxLength={2}
                      placeholder="MI"
                      value={nuovaPalestraProvincia}
                      onChange={(evento) =>
                        setNuovaPalestraProvincia(evento.target.value.toUpperCase())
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
                    disabled={aggiuntaPalestraInCorso}
                    className="rounded border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {aggiuntaPalestraInCorso ? 'Salvataggio...' : 'Salva palestra'}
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
    </div>
  );
}
