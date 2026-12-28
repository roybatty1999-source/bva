import React, { useEffect, useMemo, useRef, useState } from 'react';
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

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizzaUuidNullable(
  valore: string | null | undefined
): string | null {
  if (!valore) return null;
  const pulito = valore.trim();
  if (!pulito) return null;
  return UUID_REGEX.test(pulito) ? pulito : null;
}

export const GIORNI_SETTIMANA = [
  'domenica',
  'lunedi',
  'martedi',
  'mercoledi',
  'giovedi',
  'venerdi',
  'sabato',
];

export const GIORNI_ALLENAMENTO_ORDINATI = [
  'lunedi',
  'martedi',
  'mercoledi',
  'giovedi',
  'venerdi',
  'sabato',
  'domenica',
];

export const ARTICOLI_MAGAZZINO: ArticoloMagazzino[] = [
  'Felpe',
  'Borse',
  'Zaini',
  'Magliette da gara',
  'Magliette pregara',
  'Polo',
  'T-shirt',
  'Calzoncini',
];

export const TAGLIE_MAGAZZINO: TagliaMagazzino[] = [
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'Unica',
];

export function articoloSenzaTaglia(articolo: ArticoloMagazzino): boolean {
  return articolo === 'Borse' || articolo === 'Zaini';
}

export function normalizzaTagliaPerArticolo(
  articolo: ArticoloMagazzino,
  taglia: TagliaMagazzino
): TagliaMagazzino {
  if (articoloSenzaTaglia(articolo)) {
    return 'Unica';
  }
  return taglia;
}

export function formattaTagliaVisuale(
  articolo: ArticoloMagazzino,
  taglia: TagliaMagazzino
): string {
  if (articoloSenzaTaglia(articolo)) {
    return '—';
  }
  return taglia;
}

export function movimentoAssegnazioneInAttesa(mov: MovimentoMagazzino): boolean {
  return mov.tipo === 'assegnazione' && !mov.consegnato;
}

export function calcolaStatoGiacenzeMagazzino(movimenti: MovimentoMagazzino[]): {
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

export function calcolaStatoConEsclusione(
  movimenti: MovimentoMagazzino[],
  idEscluso: string | null
) {
  const elencoValutato = idEscluso
    ? movimenti.filter((m) => m.id !== idEscluso)
    : movimenti;
  return calcolaStatoGiacenzeMagazzino(elencoValutato);
}

export const PALETTE_COLORI_SQUADRE: {
  nomeColore: string;
  hex: string;
  bordo: string;
}[] = [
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

export const VOCI_AGGIUNTE: { tipo: TipoAggiuntaEntita; etichetta: string }[] = [
  { tipo: 'squadra', etichetta: 'Nuova Squadra' },
  { tipo: 'evento', etichetta: 'Nuovo Evento' },
  { tipo: 'avversario', etichetta: 'Nuovo Avversario' },
  { tipo: 'staff', etichetta: 'Nuovo Staff' },
  { tipo: 'palestra', etichetta: 'Nuova Palestra' },
];

export const CHIAVE_STORAGE_COLORI = 'bvaColoriTeamsUnici2026V2';
export const CHIAVE_STORAGE_ASSOCIAZIONI = 'bvaAssociazioniAllenamentiOre';
export const CHIAVE_STORAGE_MAGAZZINO = 'bvaMovimentiMagazzino2026V2';
export const TABELLA_MAGAZZINO_DB = 'movimentimagazzino';

export function normalizzaColorePalette(hexValore: string): string | null {
  const pulito = hexValore.trim().toLowerCase();
  const trovato = PALETTE_COLORI_SQUADRE.find(
    (c) => c.hex.toLowerCase() === pulito
  );
  return trovato ? trovato.hex : null;
}

export function costruisciMappaColoriUnivoci(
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

export function normalizzaTesto(valore: string): string {
  return valore.trim().toLowerCase();
}

export function normalizzaGiornoSettimana(valore: unknown): string {
  if (!valore) return '';
  const pulito = String(valore)
    .trim()
    .toLowerCase()
    .replaceAll('ì', 'i')
    .replaceAll('í', 'i');
  return GIORNI_ALLENAMENTO_ORDINATI.includes(pulito) ? pulito : pulito;
}

export function estraiBooleano(valore: unknown): boolean {
  if (typeof valore === 'boolean') return valore;
  if (typeof valore === 'number') return valore === 1;
  if (typeof valore === 'string') {
    const pulito = valore.trim().toLowerCase();
    return pulito === 'true' || pulito === '1' || pulito === 'si' || pulito === 'sì';
  }
  return false;
}

export function normalizzaCampoGara(valore: unknown): TipoCampoGara {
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

export function formattaMascheraData(valoreInput: string): string {
  const soloCifre = valoreInput.replace(/\D/g, '').slice(0, 8);
  if (soloCifre.length <= 2) return soloCifre;
  if (soloCifre.length <= 4) return `${soloCifre.slice(0, 2)}/${soloCifre.slice(2)}`;
  return `${soloCifre.slice(0, 2)}/${soloCifre.slice(2, 4)}/${soloCifre.slice(4)}`;
}

export function normalizzaDataGgMmAaaa(valore: unknown): string {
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

export function dataGgMmAaaaValida(dataGgMmAaaa: string): boolean {
  const match = dataGgMmAaaa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const giorno = Number(match[1]);
  const mese = Number(match[2]);
  const anno = Number(match[3]);
  if (
    mese < 1 ||
    mese > 12 ||
    giorno < 1 ||
    giorno > 31 ||
    anno < 1900 ||
    anno > 2100
  ) {
    return false;
  }
  const dataVerifica = new Date(anno, mese - 1, giorno);
  return (
    dataVerifica.getFullYear() === anno &&
    dataVerifica.getMonth() === mese - 1 &&
    dataVerifica.getDate() === giorno
  );
}

export function dataGgMmAaaaInIso(dataGgMmAaaa: string): string {
  const pulita = normalizzaDataGgMmAaaa(dataGgMmAaaa);
  const match = pulita.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function ottieniDataOggiIso(): string {
  const oggi = new Date();
  const anno = String(oggi.getFullYear());
  const mese = String(oggi.getMonth() + 1).padStart(2, '0');
  const giorno = String(oggi.getDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

export function ottieniDataOggiGgMmAaaa(): string {
  return normalizzaDataGgMmAaaa(ottieniDataOggiIso());
}

export function formattaDataLocaleIso(dataObj: Date): string {
  const anno = String(dataObj.getFullYear());
  const mese = String(dataObj.getMonth() + 1).padStart(2, '0');
  const giorno = String(dataObj.getDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

export function calcolaIntervalloSettimanaIso(valoreSettimana: string): {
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

export function calcolaGiornoSettimana(dataGgMmAaaa: string): string {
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

export function formattaMascheraOrario(valoreInput: string): string {
  const soloCifre = valoreInput.replace(/\D/g, '').slice(0, 4);
  if (soloCifre.length <= 2) return soloCifre;
  return `${soloCifre.slice(0, 2)}:${soloCifre.slice(2)}`;
}

export function formattaOrario(orarioValore: string): string {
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

export function orarioHhMmValido(orarioHhMm: string): boolean {
  const match = orarioHhMm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return false;
  const ore = Number(match[1]);
  const minuti = Number(match[2]);
  return ore >= 0 && ore <= 23 && minuti >= 0 && minuti <= 59;
}

export function orarioInMinuti(orarioHhMm: string): number {
  const formattato = formattaOrario(orarioHhMm);
  const match = formattato.match(/^(\d{2}):(\d{2})$/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutiInOrario(minutiTotali: number): string {
  const ore = Math.floor(minutiTotali / 60);
  const minuti = minutiTotali % 60;
  return `${String(ore).padStart(2, '0')}:${String(minuti).padStart(2, '0')}`;
}

export function estraiSlotOrariSpazio(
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

export function calcolaFineSlotDefault(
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

export function orarioRientraInFascia(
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

export function formattaIndirizzoPalestra(
  palestra?: PalestraDettaglio | null
): string {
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

export function badgeCampoClasse(campo: TipoCampoGara): string {
  if (campo === 'Casa') {
    return 'bg-emerald-50 text-emerald-900 border border-emerald-200';
  }
  if (campo === 'Trasferta') {
    return 'bg-sky-50 text-sky-900 border border-sky-200';
  }
  return 'bg-amber-50 text-amber-900 border border-amber-200';
}

export function estraiValoreSingoloCampo(riga: Record<string, unknown>): string {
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

export function rilevaColonnaSingola(
  righe: Record<string, unknown>[],
  preferenze: string[]
): string {
  if (righe.length === 0) return preferenze[0] ?? 'nome';
  const primaRiga = righe[0];
  const chiavi = Object.keys(primaRiga);
  return preferenze.find((c) => c in primaRiga) ?? chiavi[0] ?? 'nome';
}

export function estraiCampoTesto(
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

export function stessaSquadraConfronto(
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

export function stessaPalestraConfronto(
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

export type ChiaveColonnaStaffStampa =
  | 'allenatore'
  | 'secondoAllenatore'
  | 'dirigente'
  | 'refertista'
  | 'dae'
  | 'addettoArbitro'
  | 'arbitro';

export interface EsitoSovrapposizioneStaffStampa {
  haConflitti: boolean;
  colonneConflitto: Record<ChiaveColonnaStaffStampa, boolean>;
  /** Chiave `${partita.id}|${chiaveColonna}` per evidenziare in rosso il nome nella stampa */
  celleInConflitto: Set<string>;
  totaleSovrapposizioni: number;
}

export function estraiValoreRuoloStampa(
  partita: PartitaRecord,
  chiave: ChiaveColonnaStaffStampa
): string {
  const grezza = partita as unknown as Record<string, unknown>;
  switch (chiave) {
    case 'allenatore':
      return String(partita.allenatore ?? '').trim();
    case 'secondoAllenatore':
      return String(
        partita.secondoAllenatore || grezza.secondo_allenatore || ''
      ).trim();
    case 'dirigente':
      return String(partita.dirigente ?? '').trim();
    case 'refertista':
      return String(partita.refertista ?? '').trim();
    case 'dae':
      return String(partita.dae ?? '').trim();
    case 'addettoArbitro':
      return String(
        partita.addettoArbitro || grezza.addetto_arbitro || ''
      ).trim();
    case 'arbitro':
      return String(partita.arbitro ?? '').trim();
  }
}

export function analizzaSovrapposizioniStaffSettimana(
  righePartite: PartitaRecord[]
): EsitoSovrapposizioneStaffStampa {
  const colonneConflitto: Record<ChiaveColonnaStaffStampa, boolean> = {
    allenatore: false,
    secondoAllenatore: false,
    dirigente: false,
    refertista: false,
    dae: false,
    addettoArbitro: false,
    arbitro: false,
  };

  const chiaviStaff: ChiaveColonnaStaffStampa[] = [
    'allenatore',
    'secondoAllenatore',
    'dirigente',
    'refertista',
    'dae',
    'addettoArbitro',
    'arbitro',
  ];

  const celleInConflitto = new Set<string>();
  const coppieConflittoUniche = new Set<string>();

  for (let i = 0; i < righePartite.length; i += 1) {
    const garaA = righePartite[i];
    const dataA = normalizzaDataGgMmAaaa(garaA.data);
    const oraA = formattaOrario(garaA.orario);
    if (!dataA || !oraA) continue;

    for (let j = i + 1; j < righePartite.length; j += 1) {
      const garaB = righePartite[j];
      const dataB = normalizzaDataGgMmAaaa(garaB.data);
      const oraB = formattaOrario(garaB.orario);
      if (!dataB || !oraB) continue;

      // Stesso giorno e stesso orario (anche su ruoli/funzioni differenti)
      if (dataA !== dataB || oraA !== oraB) continue;

      chiaviStaff.forEach((colA) => {
        const personaA = estraiValoreRuoloStampa(garaA, colA);
        if (!personaA) return;
        const normA = normalizzaTesto(personaA);

        chiaviStaff.forEach((colB) => {
          const personaB = estraiValoreRuoloStampa(garaB, colB);
          if (!personaB) return;
          if (normalizzaTesto(personaB) === normA) {
            colonneConflitto[colA] = true;
            colonneConflitto[colB] = true;
            celleInConflitto.add(`${garaA.id}|${colA}`);
            celleInConflitto.add(`${garaB.id}|${colB}`);

            const idMin = garaA.id < garaB.id ? garaA.id : garaB.id;
            const idMax = garaA.id < garaB.id ? garaB.id : garaA.id;
            coppieConflittoUniche.add(`${dataA}|${oraA}|${normA}|${idMin}|${idMax}`);
          }
        });
      });
    }
  }

  const haConflitti = chiaviStaff.some((col) => colonneConflitto[col]);

  return {
    haConflitti,
    colonneConflitto,
    celleInConflitto,
    totaleSovrapposizioni: coppieConflittoUniche.size,
  };
}

export function estraiAssegnazioniStaff(gara: {
  allenatore: string;
  secondoAllenatore?: string;
  dirigente: string;
  refertista: string;
  dae: string;
  addettoArbitro: string;
  arbitro: string;
}): { ruolo: string; persona: string; chiave: string }[] {
  const ruoli: { ruolo: string; valore: string }[] = [
    { ruolo: 'Allenatore', valore: gara.allenatore },
    { ruolo: '2° Allenatore', valore: gara.secondoAllenatore ?? '' },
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

export function trovaConflittiStaffGiorno(
  staffGara: {
    allenatore: string;
    secondoAllenatore?: string;
    dirigente: string;
    refertista: string;
    dae: string;
    addettoArbitro: string;
    arbitro: string;
  },
  altrePartiteGiorno: PartitaRecord[],
  dataGiorno: string,
  orarioGara?: string
): SegnalazioneGara[] {
  const assegnazioniA = estraiAssegnazioniStaff(staffGara);
  if (assegnazioniA.length === 0) return [];

  const orarioRiferimento = orarioGara ? formattaOrario(orarioGara) : '';
  const segnalazioni: SegnalazioneGara[] = [];
  const giaSegnalate = new Set<string>();

  assegnazioniA.forEach((assegnazioneA) => {
    altrePartiteGiorno.forEach((garaB) => {
      const orarioB = formattaOrario(garaB.orario);
      if (
        orarioRiferimento &&
        orarioB &&
        orarioRiferimento !== orarioB
      ) {
        return;
      }

      const assegnazioniB = estraiAssegnazioniStaff(garaB);
      assegnazioniB.forEach((assegnazioneB) => {
        if (assegnazioneA.chiave === assegnazioneB.chiave) {
          const chiaveUnica = `${assegnazioneA.chiave}|${assegnazioneA.ruolo}|${garaB.id}|${assegnazioneB.ruolo}`;
          if (giaSegnalate.has(chiaveUnica)) return;
          giaSegnalate.add(chiaveUnica);

          const orarioTesto = orarioB ? ` alle ${orarioB}` : '';
          const palestraTesto = garaB.palestra ? ` presso ${garaB.palestra}` : '';
          const squadraTesto = garaB.squadra ? ` (${garaB.squadra})` : '';

          segnalazioni.push({
            tipo: 'stessoStaffGiorno',
            titolo: 'Sovrapposizione membro dello staff',
            dettaglio: `${assegnazioneA.persona} (${assegnazioneA.ruolo}) è impegnato anche come ${assegnazioneB.ruolo} il ${dataGiorno}${orarioTesto}${squadraTesto}${palestraTesto}.`,
          });
        }
      });
    });
  });

  return segnalazioni;
}

export function trovaConflittiConAllenamenti(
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
  const dataIsoGara = dataGgMmAaaaInIso(dataPulita);
  const dataGara = dataIsoGara
    ? new Date(`${dataIsoGara}T00:00:00.000Z`)
    : null;
  if (dataGara && Number.isNaN(dataGara.valueOf())) return [];
  if (dataGara && dataGara.toISOString().slice(0, 10) !== dataIsoGara) {
    return [];
  }
  dataGara?.setUTCDate(
    dataGara.getUTCDate() - ((dataGara.getUTCDay() + 6) % 7)
  );
  const lunediGaraIso = dataGara?.toISOString().slice(0, 10) || '';
  const giornoGara = normalizzaGiornoSettimana(
    gara.giorno || calcolaGiornoSettimana(dataPulita)
  );
  const oraPulita = formattaOrario(gara.orario);
  if (!lunediGaraIso || !giornoGara || !oraPulita) return [];

  const squadraAnagraficaMatch = squadreAnagrafica.find(
    (sq) =>
      (gara.teamId && sq.id === gara.teamId) ||
      normalizzaTesto(sq.name) === normalizzaTesto(gara.squadra)
  );

  const segnalazioni: SegnalazioneGara[] = [];
  const giaSegnalate = new Set<string>();

  associazioniTeams.forEach((assocItem) => {
    if (
      (assocItem.validitaDa && lunediGaraIso < assocItem.validitaDa) ||
      (assocItem.validitaA && lunediGaraIso > assocItem.validitaA)
    ) {
      return;
    }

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

export function analizzaConflittiElenco(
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
      garaA.data,
      orarioPulitoA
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

export function descriviGaraBreve(partita: PartitaRecord): string {
  const prefissoNumero = partita.numero ? `#${partita.numero} · ` : '';
  const dataOra = `${partita.data}${
    partita.orario ? ` ${formattaOrario(partita.orario)}` : ''
  }`;
  const avversarioParte = partita.avversario ? ` vs ${partita.avversario}` : '';
  return `${prefissoNumero}${partita.squadra}${avversarioParte} (${dataOra})`;
}

export function escapeHtmlStampa(valore: string): string {
  return valore
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function apriStampaSettimanale(
  righePartite: PartitaRecord[],
  etichettaSettimana: string,
  analisiStaffOverride?: EsitoSovrapposizioneStaffStampa
) {
  const larghezzaFinestra =
    typeof window !== 'undefined' && window.screen?.availWidth
      ? Math.max(1280, window.screen.availWidth)
      : 1600;
  const altezzaFinestra =
    typeof window !== 'undefined' && window.screen?.availHeight
      ? Math.max(800, window.screen.availHeight)
      : 950;

  const finestraStampa = window.open(
    '',
    '_blank',
    `width=${larghezzaFinestra},height=${altezzaFinestra},left=0,top=0,resizable=yes,scrollbars=yes`
  );
  if (!finestraStampa) return;

  const analisiStaff =
    analisiStaffOverride ?? analizzaSovrapposizioniStaffSettimana(righePartite);

  const colonneStaff: { chiave: ChiaveColonnaStaffStampa; etichetta: string }[] = [
    { chiave: 'allenatore', etichetta: 'Allenatore' },
    { chiave: 'secondoAllenatore', etichetta: '2° Allenatore' },
    { chiave: 'dirigente', etichetta: 'Dirigente' },
    { chiave: 'refertista', etichetta: 'Refertista' },
    { chiave: 'dae', etichetta: 'DAE' },
    { chiave: 'addettoArbitro', etichetta: 'Addetto Arbitro' },
    { chiave: 'arbitro', etichetta: 'Arbitro' },
  ];

  const colonneCompattoNoWrap = new Set([0, 2, 3, 4, 7]);

  const righeTabellaHtml = righePartite
    .map((partita) => {
      const valoriBase = [
        partita.numero || '—',
        partita.evento || '—',
        normalizzaDataGgMmAaaa(partita.data) || '—',
        partita.giorno || '—',
        formattaOrario(partita.orario) || '—',
        partita.squadra || '—',
        partita.avversario || '—',
        partita.casa || '—',
        partita.palestra || '—',
      ];

      const celleBase = valoriBase
        .map((valore, idxCol) => {
          const classeCella = colonneCompattoNoWrap.has(idxCol)
            ? ' class="nowrap"'
            : '';
          return `<td${classeCella}>${escapeHtmlStampa(valore)}</td>`;
        })
        .join('');

      const celleStaffHtml = colonneStaff
        .map((col) => {
          const valore = estraiValoreRuoloStampa(partita, col.chiave) || '—';
          const inSovrapposizione = analisiStaff.celleInConflitto.has(
            `${partita.id}|${col.chiave}`
          );
          if (inSovrapposizione) {
            return `<td class="cellaStaffConflitto">${escapeHtmlStampa(valore)}</td>`;
          }
          return `<td>${escapeHtmlStampa(valore)}</td>`;
        })
        .join('');

      return `<tr>${celleBase}${celleStaffHtml}</tr>`;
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
    ...colonneStaff.map((col) => col.etichetta),
  ];

  const celleRiepilogoPrimaStaff = `<td colspan="9" class="riepilogoLabel">Stato sovrapposizioni staff</td>`;

  const celleRiepilogoStaff = colonneStaff
    .map((col) => {
      const inConflitto = Boolean(analisiStaff.colonneConflitto[col.chiave]);
      const classeStato = inConflitto ? 'statoRosso' : 'statoVerde';
      const testoStato = inConflitto ? 'Sovrapposizione' : 'OK';
      return `<td class="${classeStato}">${testoStato}</td>`;
    })
    .join('');

  const rigaRiepilogoHtml = `<tr class="rigaRiepilogoStaff">${celleRiepilogoPrimaStaff}${celleRiepilogoStaff}</tr>`;

  const sottotitoloSettimana = etichettaSettimana
    ? `Settimana: ${escapeHtmlStampa(etichettaSettimana)}`
    : 'Vista settimanale';

  finestraStampa.document.write(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Stampa Partite Settimana</title>
  <style>
    @page { size: landscape; margin: 7mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 10px; font-size: 10px; }
    h1 { font-size: 15px; margin: 0 0 3px 0; }
    p { margin: 0 0 8px 0; color: #475569; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th, td { border: 1px solid #94a3b8; padding: 3px 4px; text-align: left; word-break: break-word; overflow-wrap: anywhere; line-height: 1.25; }
    th.nowrap, td.nowrap { white-space: nowrap; word-break: normal; overflow-wrap: normal; }
    th { background: #e2e8f0; font-weight: 700; font-size: 9.5px; }
    tr:nth-child(even) td:not(.statoVerde):not(.statoRosso):not(.riepilogoLabel):not(.cellaStaffConflitto) { background: #f8fafc; }
    .cellaStaffConflitto { background: #dc2626 !important; color: #ffffff !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .riepilogoLabel { background: #f1f5f9; font-weight: 700; text-align: right; }
    .statoVerde { background: #16a34a !important; color: #ffffff !important; font-weight: 700; text-align: center; white-space: nowrap; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .statoRosso { background: #dc2626 !important; color: #ffffff !important; font-weight: 700; text-align: center; white-space: nowrap; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .barraAzioni { margin-bottom: 8px; }
    .barraAzioni button { padding: 5px 12px; font-size: 11px; font-weight: 600; cursor: pointer; }
    @media print {
      .barraAzioni { display: none; }
      body { padding: 0; font-size: 8.5px; }
      h1 { font-size: 13px; }
      p { font-size: 9.5px; margin-bottom: 6px; }
      th { font-size: 8px; padding: 2px 3px; }
      td { padding: 2px 3px; line-height: 1.2; }
    }
  </style>
</head>
<body>
  <div class="barraAzioni">
    <button type="button" onclick="window.print()">Stampa ora</button>
  </div>
  <h1>Gestione Sportiva Bollate Volley Academy 2026/27 — Partite Settimana</h1>
  <p>${sottotitoloSettimana} · Totale gare: ${righePartite.length}${
    analisiStaff.haConflitti
      ? ` · <strong>Attenzione: ${analisiStaff.totaleSovrapposizioni} sovrapposizioni staff rilevate</strong>`
      : ' · Nessuna sovrapposizione staff rilevata'
  }</p>
  <table>
    <thead>
      <tr>${intestazioni
        .map((col, idxCol) => {
          const isStatoCol = idxCol >= intestazioni.length - colonneStaff.length;
          const isNoWrap = colonneCompattoNoWrap.has(idxCol) || isStatoCol;
          return `<th${isNoWrap ? ' class="nowrap"' : ''}>${escapeHtmlStampa(col)}</th>`;
        })
        .join('')}</tr>
    </thead>
    <tbody>
      ${
        righeTabellaHtml ||
        `<tr><td colspan="${intestazioni.length}" style="text-align:center;">Nessuna partita trovata per la settimana selezionata.</td></tr>`
      }
    </tbody>
    <tfoot>
      ${rigaRiepilogoHtml}
    </tfoot>
  </table>
</body>
</html>`);
  finestraStampa.document.close();
  finestraStampa.focus();
}

export function CampoRicercabile({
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
            <li className="px-2.5 py-1.5 text-slate-500">
              Nessun risultato trovato
            </li>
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