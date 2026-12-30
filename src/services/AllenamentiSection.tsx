import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import { caricaAssociazioniAllenamentiDaDb } from './allenamentiDb';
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

type AmbitoAssociazione = 'settimanaSingola' | 'finoFineGiugno';

type PeriodoRiepilogoOre = 'settimaneTerminate' | 'fineStagione';

type DurataAllenamentoOre = 1 | 1.5 | 2 | 2.5 | 3;

type AmbitoApplicazioneSpazio =
  | 'settimanaSingola'
  | 'settimaneRestanti'
  | 'finoFineGiugno';

const MATRICE_STANDARD_NOME = 'Settimana standard' as const;

const MATRICI_PREDEFINITE_INIZIALI: string[] = [
  MATRICE_STANDARD_NOME,
  'Settimana di natale',
  'Settimana di Pasqua',
];

interface OpzioneDurataAllenamento {
  valore: DurataAllenamentoOre;
  minuti: number;
  etichetta: string;
}

const OPZIONI_DURATA_ALLENAMENTO: OpzioneDurataAllenamento[] = [
  { valore: 1, minuti: 60, etichetta: '1h' },
  { valore: 1.5, minuti: 90, etichetta: '1,5h' },
  { valore: 2, minuti: 120, etichetta: '2h' },
  { valore: 2.5, minuti: 150, etichetta: '2,5h' },
  { valore: 3, minuti: 180, etichetta: '3h' },
];

const OPZIONI_ORARI_HH_MM: string[] = (() => {
  const elenco: string[] = [];
  for (let minuti = 8 * 60; minuti <= 23 * 60 + 30; minuti += 30) {
    elenco.push(minutiInOrario(minuti));
  }
  return elenco;
})();

function isMatriceStandard(nomeMatrice: string): boolean {
  return (
    normalizzaTesto(nomeMatrice) === normalizzaTesto(MATRICE_STANDARD_NOME)
  );
}

function ottieniEtichettaMatriceBreve(nomeMatrice: string): string {
  if (isMatriceStandard(nomeMatrice)) return 'Standard';
  const norm = normalizzaTesto(nomeMatrice);
  if (norm.includes('natale')) return 'Natale';
  if (norm.includes('pasqua')) return 'Pasqua';
  const pulito = nomeMatrice.replace(/^settimana\s+(di\s+|del\s+|della\s+)?/i, '').trim();
  return pulito || nomeMatrice;
}

function costruisciOpzioniOrarioConValore(valoreCorrente: string): string[] {
  const formattato = formattaOrario(valoreCorrente);
  if (orarioHhMmValido(formattato) && !OPZIONI_ORARI_HH_MM.includes(formattato)) {
    return [...OPZIONI_ORARI_HH_MM, formattato].sort(
      (a, b) => orarioInMinuti(a) - orarioInMinuti(b)
    );
  }
  return OPZIONI_ORARI_HH_MM;
}

function estraiCognomeAllenatore(nomeAllenatore?: string | null): string {
  const pulito = (nomeAllenatore ?? '').trim();
  if (!pulito || pulito === '/') return '/';

  if (pulito.includes(',')) {
    const cognomeVirgola = pulito.split(',')[0].trim();
    return cognomeVirgola || '/';
  }

  const particelle = new Set([
    'di',
    'de',
    'del',
    'della',
    'dello',
    'dei',
    'degli',
    'delle',
    'da',
    'dal',
    'dalla',
    'la',
    'lo',
    'le',
    'van',
    'von',
    'mc',
    'mac',
  ]);

  const parti = pulito.split(/\s+/).filter(Boolean);
  if (parti.length === 1) return parti[0];

  const cognomeParti: string[] = [parti[parti.length - 1]];
  for (let i = parti.length - 2; i >= 1; i -= 1) {
    const tokenLower = parti[i].toLowerCase();
    if (particelle.has(tokenLower)) {
      cognomeParti.unshift(parti[i]);
    } else {
      break;
    }
  }

  return cognomeParti.join(' ') || '/';
}

interface AllenatoreInfo {
  chiave: string;
  etichetta: string;
  senzaAllenatore: boolean;
  squadre: OpzioneEntita[];
}

function ricavaChiaveAllenatore(
  nomeAllenatore?: string | null,
  squadraId?: string,
  squadraNome?: string
): {
  chiave: string;
  etichetta: string;
  senzaAllenatore: boolean;
} {
  const pulito = (nomeAllenatore ?? '').trim();
  if (pulito !== '' && pulito !== '/') {
    return {
      chiave: `coach:${normalizzaTesto(pulito)}`,
      etichetta: pulito,
      senzaAllenatore: false,
    };
  }
  const fallbackId = (squadraId || squadraNome || 'default').trim();
  return {
    chiave: `nocoach:${normalizzaTesto(fallbackId)}`,
    etichetta: squadraNome?.trim()
      ? `Senza allenatore (${squadraNome.trim()})`
      : 'Senza allenatore',
    senzaAllenatore: true,
  };
}

function normalizzaColoreSicuro(valore: unknown): string {
  if (typeof valore !== 'string') return '';
  const pulito = valore.trim();
  if (!pulito) return '';
  try {
    return normalizzaColorePalette(pulito) ?? '';
  } catch {
    return '';
  }
}

function costruisciMappaColoriAllenatoriUnivoci(
  elencoAllenatori: AllenatoreInfo[],
  grezzi: Record<string, unknown>
): Record<string, string> {
  const risultato: Record<string, string> = {};
  const coloriUsati = new Set<string>();
  const paletteHex = PALETTE_COLORI_SQUADRE.map((c) => c.hex);

  elencoAllenatori.forEach((coachItem) => {
    const normalizzato = normalizzaColoreSicuro(grezzi[coachItem.chiave]);
    if (normalizzato && !coloriUsati.has(normalizzato.toLowerCase())) {
      risultato[coachItem.chiave] = normalizzato;
      coloriUsati.add(normalizzato.toLowerCase());
    }
  });

  elencoAllenatori.forEach((coachItem, idx) => {
    if (risultato[coachItem.chiave]) return;
    const normalizzato = normalizzaColoreSicuro(grezzi[coachItem.chiave]);
    if (normalizzato && !coloriUsati.has(normalizzato.toLowerCase())) {
      risultato[coachItem.chiave] = normalizzato;
      coloriUsati.add(normalizzato.toLowerCase());
      return;
    }
    const libero = paletteHex.find((hex) => !coloriUsati.has(hex.toLowerCase()));
    if (libero) {
      risultato[coachItem.chiave] = libero;
      coloriUsati.add(libero.toLowerCase());
    } else {
      risultato[coachItem.chiave] = paletteHex[idx % paletteHex.length];
    }
  });

  return risultato;
}

interface MetadatiProgrammazioneSpazio {
  spazioId: string;
  settimanaInizioIso: string;
  settimanaFineIso?: string;
  ambito: AmbitoApplicazioneSpazio;
  generatoDaMatrice?: boolean;
  aggiornatoIl: string;
}

interface VoceStoricoProgrammazione {
  id: string;
  spazioId?: string;
  registratoIl: string;
  azione: 'Inserimento' | 'Modifica' | 'Eliminazione' | 'Doppio campo';
  settimanaInizioIso: string;
  settimanaFineIso?: string;
  ambito: AmbitoApplicazioneSpazio;
  palestraNome: string;
  giorno: string;
  oraInizio: string;
  oraFine: string;
  doppioCampo: boolean;
}

interface ConflittoAllenamentoSettimana {
  idsAssociazione: string[];
  teamNome: string;
  giorno: string;
  palestraNome: string;
  campoLabel: string;
  oraInizio: string;
  oraFine: string;
  settimanaLabel: string;
}

interface VoceMatriceAllenamento {
  palestraNome: string;
  giorno: string;
  oraInizio: string;
  oraFine: string;
  doppioCampo: boolean;
  noteSpazio?: string;
  oraSlot: string;
  oraFineSlot?: string;
  campo: 1 | 2;
  teamId: string;
  teamNome: string;
  coloreTeam: string;
  noteAllenamento?: string;
}

interface MatriceSettimanaleSalvata {
  nome: string;
  aggiornataIl: string;
  voci: VoceMatriceAllenamento[];
}

interface EsitoInserimentoMatrice {
  inseriti: number;
  errori: string[];
}

const CHIAVE_STORAGE_META_SPAZI = 'gestionale-meta-spazi-programmazione-v1';
const CHIAVE_STORAGE_STORICO_SPAZI = 'gestionale-storico-programmazione-v1';
const CHIAVE_STORAGE_MATRICI_SETTIMANALI = 'gestionale-matrici-settimanali-v1';
const CHIAVE_STORAGE_MAPPA_SETTIMANE_MATRICE =
  'gestionale-mappa-settimane-matrice-v1';
const CHIAVE_STORAGE_SETTIMANE_CON_MATRICE_APPLICATA =
  'gestionale-settimane-con-matrice-applicata-v2';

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
  sovrapponeAllenamento?: boolean;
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

interface MeseTabelloneStagionale {
  anno: number;
  meseZeroBased: number;
  etichettaMese: string;
  settimane: RigaSettimanaLunDom[];
}

interface OffsetTrascinamento {
  x: number;
  y: number;
}

interface StatoDragPopup {
  popup: 'spazi' | 'associa' | 'tabellone' | 'spaziLiberi';
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
}

interface IntervalloMinuti {
  inizioMin: number;
  fineMin: number;
}

interface SpazioLiberoGiorno {
  dataIso: string;
  giorno: string;
  palestraNome: string;
  campoLabel: string;
  oraInizio: string;
  oraFine: string;
  durataMinuti: number;
}

interface RiepilogoOrePalestra {
  palestraNome: string;
  minutiTotali: number;
  minutiUtilizzati: number;
  minutiLiberi: number;
}

interface FasciaOrariaRiga {
  indiceRiga: number;
  fasciaNumero: 1 | 2 | 3;
  inizioMin: number;
  fineMin: number;
  etichetta: string;
}

const FASCE_RIGHE_GRIGLIA: FasciaOrariaRiga[] = [
  { indiceRiga: 1, fasciaNumero: 1, inizioMin: 17 * 60, fineMin: 18 * 60, etichetta: '17:00–18:00' },
  { indiceRiga: 2, fasciaNumero: 1, inizioMin: 18 * 60, fineMin: 19 * 60, etichetta: '18:00–19:00' },
  { indiceRiga: 3, fasciaNumero: 2, inizioMin: 19 * 60, fineMin: 20 * 60, etichetta: '19:00–20:00' },
  { indiceRiga: 4, fasciaNumero: 2, inizioMin: 20 * 60, fineMin: 21 * 60, etichetta: '20:00–21:00' },
  { indiceRiga: 5, fasciaNumero: 3, inizioMin: 21 * 60, fineMin: 22 * 60, etichetta: '21:00–22:00' },
  { indiceRiga: 6, fasciaNumero: 3, inizioMin: 22 * 60, fineMin: 23 * 60, etichetta: '22:00–23:00' },
];

const MINUTI_INIZIO_GRIGLIA = 17 * 60;
const MINUTI_FINE_GRIGLIA = 23 * 60;

const OFFSET_GIORNO_DA_LUNEDI: Record<string, number> = {
  lunedi: 0,
  martedi: 1,
  mercoledi: 2,
  giovedi: 3,
  venerdi: 4,
  sabato: 5,
  domenica: 6,
};

const CAMPI_PALESTRA_GARA = [
  'palestra',
  'palestraNome',
  'palestra_nome',
  'nomePalestra',
  'nome_palestra',
  'palestraCasa',
  'palestra_casa',
  'impianto',
  'impiantoCasa',
  'impianto_casa',
  'campoGara',
  'campo_gara',
  'campo',
  'luogo',
  'sede',
  'struttura',
];

const CAMPI_ORA_INIZIO_GARA = [
  'ora',
  'orario',
  'oraInizio',
  'ora_inizio',
  'orarioInizio',
  'orario_inizio',
  'inizio',
  'time',
];

const CAMPI_ORA_FINE_GARA = [
  'oraFine',
  'ora_fine',
  'orarioFine',
  'orario_fine',
  'fine',
];

function normalizzaChiavePalestraConfronto(valore: string): string {
  return normalizzaTesto(valore)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function palestreCoincidono(nomeA: string, nomeB: string): boolean {
  const normA = normalizzaChiavePalestraConfronto(nomeA);
  const normB = normalizzaChiavePalestraConfronto(nomeB);
  if (!normA || !normB) return false;
  return normA === normB || normA.includes(normB) || normB.includes(normA);
}

function estraiOrarioFlessibile(rawValore: string): string {
  const pulito = (rawValore ?? '').trim();
  if (!pulito) return '';

  const matchHhMmSs = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?/.exec(pulito);
  if (matchHhMmSs) {
    const h = Number(matchHhMmSs[1]);
    const m = Number(matchHhMmSs[2]);
    if (!Number.isNaN(h) && !Number.isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const formattato = formattaOrario(pulito);
  return orarioHhMmValido(formattato) ? formattato : '';
}

function estraiDataIsoGara(gara: Record<string, unknown>): string {
  const raw = estraiCampoTesto(gara, [
    'dataIso',
    'data_iso',
    'dataGara',
    'data_gara',
    'data',
    'date',
    'giornoData',
    'giorno_data',
  ]).trim();

  if (!raw) return '';

  const isoPrefix = raw.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoPrefix)) {
    return isoPrefix;
  }

  const ggMm = normalizzaDataGgMmAaaa(raw);
  if (dataGgMmAaaaValida(ggMm)) {
    return dataGgMmAaaaInIso(ggMm);
  }

  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
  if (slashMatch) {
    const g = slashMatch[1].padStart(2, '0');
    const m = slashMatch[2].padStart(2, '0');
    const a = slashMatch[3];
    const candidato = `${g}/${m}/${a}`;
    if (dataGgMmAaaaValida(candidato)) {
      return dataGgMmAaaaInIso(candidato);
    }
  }

  return '';
}

function isGaraTrasferta(gara: Record<string, unknown>): boolean {
  const flagTrasferta = estraiBooleano(
    gara.trasferta ?? gara.isTrasferta ?? gara.is_trasferta ?? gara.away ?? false
  );
  if (flagTrasferta) return true;

  const statoCasa = normalizzaTesto(String(gara.casa ?? ''));
  if (
    statoCasa === 'trasferta' ||
    statoCasa === 'ospite' ||
    statoCasa === 'away' ||
    statoCasa === 'fuori casa'
  ) {
    return true;
  }

  if (typeof gara.casa === 'boolean') {
    return !gara.casa;
  }
  if (typeof gara.isCasa === 'boolean') {
    return !gara.isCasa;
  }
  if (typeof gara.is_casa === 'boolean') {
    return !gara.is_casa;
  }

  return false;
}

function sottraiIntervalliOccupati(
  base: IntervalloMinuti,
  occupati: IntervalloMinuti[]
): IntervalloMinuti[] {
  let liberi: IntervalloMinuti[] = [{ ...base }];

  occupati.forEach((occ) => {
    if (
      Number.isNaN(occ.inizioMin) ||
      Number.isNaN(occ.fineMin) ||
      occ.fineMin <= occ.inizioMin
    ) {
      return;
    }
    const prossimiLiberi: IntervalloMinuti[] = [];

    liberi.forEach((curr) => {
      if (occ.fineMin <= curr.inizioMin || occ.inizioMin >= curr.fineMin) {
        prossimiLiberi.push(curr);
        return;
      }
      if (occ.inizioMin > curr.inizioMin) {
        prossimiLiberi.push({
          inizioMin: curr.inizioMin,
          fineMin: Math.min(curr.fineMin, occ.inizioMin),
        });
      }
      if (occ.fineMin < curr.fineMin) {
        prossimiLiberi.push({
          inizioMin: Math.max(curr.inizioMin, occ.fineMin),
          fineMin: curr.fineMin,
        });
      }
    });

    liberi = prossimiLiberi;
  });

  return liberi.filter((item) => item.fineMin - item.inizioMin >= 30);
}

function unisciIntervalliMinuti(
  intervalli: IntervalloMinuti[]
): IntervalloMinuti[] {
  const ordinati = intervalli
    .filter(
      (item) =>
        Number.isFinite(item.inizioMin) &&
        Number.isFinite(item.fineMin) &&
        item.fineMin > item.inizioMin
    )
    .sort((a, b) => a.inizioMin - b.inizioMin);
  const uniti: IntervalloMinuti[] = [];

  ordinati.forEach((item) => {
    const ultimo = uniti[uniti.length - 1];
    if (!ultimo || item.inizioMin > ultimo.fineMin) {
      uniti.push({ ...item });
    } else {
      ultimo.fineMin = Math.max(ultimo.fineMin, item.fineMin);
    }
  });

  return uniti;
}

function intersecaIntervalliMinuti(
  intervalliBase: IntervalloMinuti[],
  intervalliConfronto: IntervalloMinuti[]
): IntervalloMinuti[] {
  const risultato: IntervalloMinuti[] = [];
  unisciIntervalliMinuti(intervalliBase).forEach((base) => {
    unisciIntervalliMinuti(intervalliConfronto).forEach((confronto) => {
      const inizioMin = Math.max(base.inizioMin, confronto.inizioMin);
      const fineMin = Math.min(base.fineMin, confronto.fineMin);
      if (fineMin > inizioMin) risultato.push({ inizioMin, fineMin });
    });
  });
  return unisciIntervalliMinuti(risultato);
}

function formattaDateUtcIso(dataObj: Date): string {
  const anno = dataObj.getUTCFullYear();
  const mese = String(dataObj.getUTCMonth() + 1).padStart(2, '0');
  const giorno = String(dataObj.getUTCDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

function elencaDateDelMeseIso(annoMeseStr: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(annoMeseStr);
  if (!match) return [];
  const anno = Number(match[1]);
  const meseZeroBased = Number(match[2]) - 1;
  if (
    Number.isNaN(anno) ||
    Number.isNaN(meseZeroBased) ||
    meseZeroBased < 0 ||
    meseZeroBased > 11
  ) {
    return [];
  }
  const ultimoGiorno = new Date(Date.UTC(anno, meseZeroBased + 1, 0)).getUTCDate();
  const dateIso: string[] = [];

  for (let g = 1; g <= ultimoGiorno; g += 1) {
    dateIso.push(formattaDateUtcIso(new Date(Date.UTC(anno, meseZeroBased, g))));
  }
  return dateIso;
}

function calcolaIntervalloRigheDaOrario(
  oraInizio: string,
  oraFine: string
): { rigaInizio: number; spanRighe: number } {
  const startRaw = orarioInMinuti(oraInizio);
  const endRaw = orarioInMinuti(oraFine);

  if (Number.isNaN(startRaw) || Number.isNaN(endRaw) || endRaw <= startRaw) {
    return { rigaInizio: 1, spanRighe: 1 };
  }

  const startClamped = Math.max(
    MINUTI_INIZIO_GRIGLIA,
    Math.min(MINUTI_FINE_GRIGLIA, startRaw)
  );
  const endClamped = Math.max(
    MINUTI_INIZIO_GRIGLIA,
    Math.min(MINUTI_FINE_GRIGLIA, endRaw)
  );

  const rigaInizio = Math.max(
    1,
    Math.min(6, Math.floor((startClamped - MINUTI_INIZIO_GRIGLIA) / 60) + 1)
  );
  const rigaFineEsclusiva = Math.max(
    rigaInizio + 1,
    Math.min(7, Math.ceil((endClamped - MINUTI_INIZIO_GRIGLIA) / 60) + 1)
  );

  return {
    rigaInizio,
    spanRighe: Math.max(1, rigaFineEsclusiva - rigaInizio),
  };
}

function durataInMinutiDaValore(durata: DurataAllenamentoOre): number {
  return Math.round(durata * 60);
}

function deduceDurataDaIntervallo(
  oraInizio: string,
  oraFine?: string,
  spazio?: AssegnazioneSpazioPalestra
): DurataAllenamentoOre {
  const startMin = orarioInMinuti(oraInizio);
  const fineEffettiva =
    oraFine && orarioHhMmValido(oraFine)
      ? oraFine
      : calcolaFineSlotDefault(oraInizio, spazio);
  const endMin = orarioInMinuti(fineEffettiva);

  if (!Number.isNaN(startMin) && !Number.isNaN(endMin) && endMin > startMin) {
    const diffOre = (endMin - startMin) / 60;
    const matchEsatto = OPZIONI_DURATA_ALLENAMENTO.find(
      (opz) => Math.abs(opz.valore - diffOre) < 0.01
    );
    if (matchEsatto) return matchEsatto.valore;

    let piuVicina = OPZIONI_DURATA_ALLENAMENTO[0];
    let distanzaMin = Math.abs(piuVicina.valore - diffOre);
    OPZIONI_DURATA_ALLENAMENTO.forEach((opz) => {
      const dist = Math.abs(opz.valore - diffOre);
      if (dist < distanzaMin) {
        distanzaMin = dist;
        piuVicina = opz;
      }
    });
    return piuVicina.valore;
  }
  return 1;
}

function firmaSquadreSlot(associazioni: AssociazioneAllenamentoTeam[]): string {
  if (associazioni.length === 0) return '';
  return associazioni
    .map((a) => normalizzaTesto(a.teamId || a.teamNome))
    .filter(Boolean)
    .sort()
    .join('|');
}

function voceCampoUnico(
  voce: VoceGrigliaAllenamenti,
  assegnazioni: AssegnazioneSpazioPalestra[]
): boolean {
  if (voce.tipo === 'partita') {
    return true;
  }
  if (!voce.assegnazioneId) {
    return false;
  }
  const spazio = assegnazioni.find((s) => s.id === voce.assegnazioneId);
  return spazio ? !spazio.doppioCampo : false;
}

function ottieniColoreVoce(
  voce: VoceGrigliaAllenamenti,
  listaSquadre: OpzioneEntita[],
  ottieniColoreTeamFn: (
    teamId: string,
    indiceFallback?: number,
    teamNomeFallback?: string
  ) => string
): { sfondo: string; bordo: string } {
  if (voce.tipo === 'partita' && voce.partita) {
    const gara = voce.partita;
    if (gara.sovrapponeAllenamento) {
      return { sfondo: '#dc2626', bordo: '#7f1d1d' };
    }
    const idxSquadra = listaSquadre.findIndex(
      (s) =>
        (gara.teamId && s.id === gara.teamId) ||
        normalizzaTesto(s.name) === normalizzaTesto(gara.teamNome)
    );
    const coloreGara = ottieniColoreTeamFn(
      gara.teamId,
      idxSquadra >= 0 ? idxSquadra : 0,
      gara.teamNome
    );
    const bordoGara =
      PALETTE_COLORI_SQUADRE.find(
        (c) => c.hex.toLowerCase() === coloreGara.toLowerCase()
      )?.bordo ?? '#334155';
    return { sfondo: coloreGara, bordo: bordoGara };
  }

  const primaAssoc = voce.associazioni[0];
  if (!primaAssoc) {
    return { sfondo: '#f1f5f9', bordo: '#cbd5e1' };
  }

  const coloreCella = ottieniColoreTeamFn(
    primaAssoc.teamId,
    listaSquadre.findIndex((s) => s.id === primaAssoc.teamId),
    primaAssoc.teamNome
  );
  const bordoCella =
    PALETTE_COLORI_SQUADRE.find(
      (c) => c.hex.toLowerCase() === coloreCella.toLowerCase()
    )?.bordo ?? '#64748b';
  return { sfondo: coloreCella, bordo: bordoCella };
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

function calcolaUltimaSettimanaGiugnoSportivo(dataRiferimentoIso: string): {
  annoFineGiugno: number;
  lunediFineGiugnoIso: string;
  domenicaFineGiugnoIso: string;
} {
  const rif = /^\d{4}-\d{2}-\d{2}$/.test(dataRiferimentoIso.slice(0, 10))
    ? dataRiferimentoIso.slice(0, 10)
    : ottieniOggiIsoSicuro();
  const parti = rif.split('-').map(Number);
  const anno = parti[0] || 2026;
  const meseZeroBased = (parti[1] || 12) - 1;

  const annoFineGiugno = meseZeroBased >= 6 ? anno + 1 : anno;
  const fineGiugnoIso = `${annoFineGiugno}-06-30`;
  const intervalloFine = calcolaIntervalloSettimanaSicuro(fineGiugnoIso);

  return {
    annoFineGiugno,
    lunediFineGiugnoIso: intervalloFine.inizioIso,
    domenicaFineGiugnoIso: intervalloFine.fineIso,
  };
}

function elencaLunediFinoFineGiugno(
  lunediPartenzaIso: string,
  lunediFineGiugnoIso: string
): string[] {
  const partenza = calcolaIntervalloSettimanaSicuro(lunediPartenzaIso).inizioIso;
  const fine = calcolaIntervalloSettimanaSicuro(lunediFineGiugnoIso).inizioIso;
  if (!partenza || !fine || partenza > fine) {
    return partenza ? [partenza] : [];
  }

  const elenco: string[] = [];
  let cursore = partenza;
  while (cursore <= fine) {
    elenco.push(cursore);
    cursore = spostaDataIsoGiorni(cursore, 7);
  }
  return elenco;
}

function formattaEtichettaSettimanaCalendario(inizioIso: string): string {
  if (!inizioIso || !/^\d{4}-\d{2}-\d{2}$/.test(inizioIso.slice(0, 10))) {
    return 'Settimana --, ----';
  }
  const [anno, mese, giorno] = inizioIso.slice(0, 10).split('-');
  return `Settimana ${giorno}/${mese}, ${anno}`;
}

function formattaIntervalloSettimanaBreve(inizioIso: string): string {
  const intervallo = calcolaIntervalloSettimanaSicuro(inizioIso);
  if (!intervallo.valida) return inizioIso || '--';
  const [, meseL, giornoL] = intervallo.inizioIso.split('-');
  const [, meseD, giornoD] = intervallo.fineIso.split('-');
  return `lun ${giornoL}/${meseL} – dom ${giornoD}/${meseD}`;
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

function dataGiornoSettimanaIso(lunediIso: string, giorno: string): string {
  const normGiorno = normalizzaGiornoSettimana(giorno) || giorno.toLowerCase();
  const offset = OFFSET_GIORNO_DA_LUNEDI[normGiorno] ?? 0;
  return spostaDataIsoGiorni(lunediIso, offset);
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

function calcolaDataPasquaGregorioIso(anno: number): string {
  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31);
  const giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return formattaDateUtcIso(new Date(Date.UTC(anno, mese - 1, giorno)));
}

function rilevaMatriceAutomaticaDaData(
  lunediIso: string,
  domenicaIso: string
): string {
  const annoRif = Number(lunediIso.slice(0, 4)) || 2026;
  const nataleIso = `${annoRif}-12-25`;
  const capodannoIso = `${annoRif + 1}-01-01`;

  if (
    (lunediIso <= nataleIso && nataleIso <= domenicaIso) ||
    (lunediIso <= capodannoIso && capodannoIso <= domenicaIso) ||
    lunediIso.slice(5, 10) === '12-22' ||
    lunediIso.slice(5, 10) === '12-29'
  ) {
    return 'Settimana di natale';
  }

  const pasquaIso = calcolaDataPasquaGregorioIso(annoRif);
  const pasquettaIso = spostaDataIsoGiorni(pasquaIso, 1);
  if (
    (lunediIso <= pasquaIso && pasquaIso <= domenicaIso) ||
    (lunediIso <= pasquettaIso && pasquettaIso <= domenicaIso)
  ) {
    return 'Settimana di Pasqua';
  }

  return MATRICE_STANDARD_NOME;
}

function costruisciTabelloneSettembreGiugno(
  annoInizioStagione: number
): MeseTabelloneStagionale[] {
  const sequenzaMesi: { anno: number; meseZeroBased: number }[] = [
    { anno: annoInizioStagione, meseZeroBased: 8 },
    { anno: annoInizioStagione, meseZeroBased: 9 },
    { anno: annoInizioStagione, meseZeroBased: 10 },
    { anno: annoInizioStagione, meseZeroBased: 11 },
    { anno: annoInizioStagione + 1, meseZeroBased: 0 },
    { anno: annoInizioStagione + 1, meseZeroBased: 1 },
    { anno: annoInizioStagione + 1, meseZeroBased: 2 },
    { anno: annoInizioStagione + 1, meseZeroBased: 3 },
    { anno: annoInizioStagione + 1, meseZeroBased: 4 },
    { anno: annoInizioStagione + 1, meseZeroBased: 5 },
  ];

  return sequenzaMesi.map((item) => {
    const etichettaMese = new Intl.DateTimeFormat('it-IT', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(item.anno, item.meseZeroBased, 1)));

    return {
      anno: item.anno,
      meseZeroBased: item.meseZeroBased,
      etichettaMese,
      settimane: costruisciRigheSettimaneMese(item.anno, item.meseZeroBased),
    };
  });
}

function normalizzaAzioneStorico(
  raw: string
): VoceStoricoProgrammazione['azione'] {
  const pulita = normalizzaTesto(raw);
  if (pulita.includes('modif')) return 'Modifica';
  if (pulita.includes('elim') || pulita.includes('rimoz')) return 'Eliminazione';
  if (pulita.includes('doppio') || pulita.includes('campo')) return 'Doppio campo';
  return 'Inserimento';
}

function normalizzaAmbitoStorico(raw: string): AmbitoApplicazioneSpazio {
  const pulita = normalizzaTesto(raw);
  if (pulita.includes('giugno') || pulita.includes('fine')) {
    return 'finoFineGiugno';
  }
  if (pulita.includes('singol') || pulita.includes('sola') || pulita.includes('solo')) {
    return 'settimanaSingola';
  }
  return 'settimaneRestanti';
}

function settimanaDaIdAssociazione(id: string): string | null {
  const match = id.match(
    /^(?:assoc-)?mat-(\d{4})(\d{2})(\d{2})-\d+-\d{4}-c[12]-[a-z0-9]{0,4}$/i
  );
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

interface AmbitoAssociazioneDaId {
  ambito: AmbitoAssociazione;
  settimanaInizioIso: string;
  settimanaFineIso: string;
}

function ambitoAssociazioneDaId(id: string): AmbitoAssociazioneDaId | null {
  const settimana = id.match(/^assoc-scope-week-(\d{4})(\d{2})(\d{2})-/i);
  if (settimana) {
    const settimanaIso = `${settimana[1]}-${settimana[2]}-${settimana[3]}`;
    return {
      ambito: 'settimanaSingola',
      settimanaInizioIso: settimanaIso,
      settimanaFineIso: settimanaIso,
    };
  }

  const intervallo = id.match(
    /^assoc-scope-range-(\d{4})(\d{2})(\d{2})-(\d{4})(\d{2})(\d{2})-/i
  );
  if (!intervallo) return null;
  return {
    ambito: 'finoFineGiugno',
    settimanaInizioIso: `${intervallo[1]}-${intervallo[2]}-${intervallo[3]}`,
    settimanaFineIso: `${intervallo[4]}-${intervallo[5]}-${intervallo[6]}`,
  };
}

function associazioniVisibiliNellaSettimana(
  associazioni: AssociazioneAllenamentoTeam[],
  lunediIso: string,
  settimaneConMatriceApplicata: Record<string, boolean>
): AssociazioneAllenamentoTeam[] {
  const matriceApplicata =
    Boolean(settimaneConMatriceApplicata[lunediIso]) ||
    associazioni.some(
      (associazione) =>
        settimanaDaIdAssociazione(associazione.id) === lunediIso ||
        (associazione.validitaDa === lunediIso &&
          associazione.validitaA === lunediIso)
    );

  return associazioni.filter((associazione) => {
    const settimanaId = settimanaDaIdAssociazione(associazione.id);
    const ambito = ambitoAssociazioneDaId(associazione.id);
    const validitaDa =
      associazione.validitaDa || settimanaId || ambito?.settimanaInizioIso;
    const validitaA =
      associazione.validitaA || settimanaId || ambito?.settimanaFineIso;
    if (validitaDa && validitaA) {
      return (
        validitaDa <= lunediIso &&
        lunediIso <= validitaA
      );
    }
    return !matriceApplicata;
  });
}

function costruisciMatriciIniziali(): Record<string, MatriceSettimanaleSalvata> {
  const base: Record<string, MatriceSettimanaleSalvata> = {};
  MATRICI_PREDEFINITE_INIZIALI.forEach((nomeM) => {
    base[nomeM] = {
      nome: nomeM,
      aggiornataIl: '',
      voci: [],
    };
  });

  try {
    const salvate = window.localStorage.getItem(CHIAVE_STORAGE_MATRICI_SETTIMANALI);
    if (!salvate) return base;
    const parsed = JSON.parse(salvate) as Record<string, MatriceSettimanaleSalvata>;
    if (!parsed || typeof parsed !== 'object') return base;

    Object.entries(parsed).forEach(([chiave, voceSalvata]) => {
      if (!voceSalvata || !Array.isArray(voceSalvata.voci)) return;
      const nomeEffettivo = isMatriceStandard(voceSalvata.nome || chiave)
        ? MATRICE_STANDARD_NOME
        : (voceSalvata.nome || chiave).trim();
      if (!nomeEffettivo) return;
      base[nomeEffettivo] = {
        nome: nomeEffettivo,
        aggiornataIl: voceSalvata.aggiornataIl || '',
        voci: voceSalvata.voci,
      };
    });
  } catch {
    // ignora errori storage
  }

  if (!base[MATRICE_STANDARD_NOME]) {
    base[MATRICE_STANDARD_NOME] = {
      nome: MATRICE_STANDARD_NOME,
      aggiornataIl: '',
      voci: [],
    };
  }

  return base;
}

function costruisciMappaSettimaneMatriceIniziale(): Record<string, string> {
  try {
    const salvata = window.localStorage.getItem(
      CHIAVE_STORAGE_MAPPA_SETTIMANE_MATRICE
    );
    if (!salvata) return {};
    const parsed = JSON.parse(salvata) as Record<string, string>;
    const risultato: Record<string, string> = {};
    Object.entries(parsed).forEach(([lunediKey, nomeMatrice]) => {
      if (typeof nomeMatrice === 'string' && nomeMatrice.trim() !== '') {
        risultato[lunediKey] = isMatriceStandard(nomeMatrice)
          ? MATRICE_STANDARD_NOME
          : nomeMatrice.trim();
      }
    });
    return risultato;
  } catch {
    return {};
  }
}

function costruisciSettimaneConMatriceApplicataIniziali(): Record<string, boolean> {
  try {
    const salvate = window.localStorage.getItem(
      CHIAVE_STORAGE_SETTIMANE_CON_MATRICE_APPLICATA
    );
    if (!salvate) return {};
    const parsed = JSON.parse(salvate) as Record<string, unknown>;
    const risultato: Record<string, boolean> = {};
    Object.entries(parsed).forEach(([lunediIso, valore]) => {
      if (valore === true) risultato[lunediIso] = true;
    });
    return risultato;
  } catch {
    return {};
  }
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
  const [coloriAllenatoriRaw, setColoriAllenatoriRaw] = useState<
    Record<string, string>
  >(() => {
    try {
      const salvati = window.localStorage.getItem(CHIAVE_STORAGE_COLORI);
      if (!salvati) return {};
      const parsed = JSON.parse(salvati) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return {};
      const puliti: Record<string, string> = {};
      Object.entries(parsed).forEach(([chiave, valore]) => {
        if (typeof valore === 'string' && valore.trim() !== '') {
          puliti[chiave] = valore.trim();
        }
      });
      return puliti;
    } catch {
      return {};
    }
  });

  const elencoAllenatori = useMemo<AllenatoreInfo[]>(() => {
    const mappa = new Map<string, AllenatoreInfo>();

    listaSquadre.forEach((sq) => {
      const infoCoach = ricavaChiaveAllenatore(sq.allenatore, sq.id, sq.name);
      const esistente = mappa.get(infoCoach.chiave);
      if (!esistente) {
        mappa.set(infoCoach.chiave, {
          chiave: infoCoach.chiave,
          etichetta: infoCoach.etichetta,
          senzaAllenatore: infoCoach.senzaAllenatore,
          squadre: [sq],
        });
      } else {
        esistente.squadre.push(sq);
      }
    });

    (partiteCampionato ?? []).forEach((gara) => {
      const allGara = (gara.allenatore ?? '').trim();
      if (!allGara || allGara === '/') return;
      const infoCoach = ricavaChiaveAllenatore(allGara, gara.teamId, gara.squadra);
      if (!mappa.has(infoCoach.chiave)) {
        mappa.set(infoCoach.chiave, {
          chiave: infoCoach.chiave,
          etichetta: infoCoach.etichetta,
          senzaAllenatore: infoCoach.senzaAllenatore,
          squadre: [],
        });
      }
    });

    return Array.from(mappa.values()).sort((a, b) => {
      if (a.senzaAllenatore !== b.senzaAllenatore) {
        return a.senzaAllenatore ? 1 : -1;
      }
      return a.etichetta.localeCompare(b.etichetta, 'it');
    });
  }, [listaSquadre, partiteCampionato]);

  const coloriAllenatori = useMemo(
    () => costruisciMappaColoriAllenatoriUnivoci(elencoAllenatori, coloriAllenatoriRaw),
    [elencoAllenatori, coloriAllenatoriRaw]
  );

  const [metaSpaziProgrammazione, setMetaSpaziProgrammazione] = useState<
    Record<string, MetadatiProgrammazioneSpazio>
  >(() => {
    try {
      const salvati = window.localStorage.getItem(CHIAVE_STORAGE_META_SPAZI);
      return salvati
        ? (JSON.parse(salvati) as Record<string, MetadatiProgrammazioneSpazio>)
        : {};
    } catch {
      return {};
    }
  });

  const [storicoProgrammazione, setStoricoProgrammazione] = useState<
    VoceStoricoProgrammazione[]
  >(() => {
    try {
      const salvati = window.localStorage.getItem(CHIAVE_STORAGE_STORICO_SPAZI);
      return salvati ? (JSON.parse(salvati) as VoceStoricoProgrammazione[]) : [];
    } catch {
      return [];
    }
  });

  const [matriciSettimanali, setMatriciSettimanali] = useState<
    Record<string, MatriceSettimanaleSalvata>
  >(() => costruisciMatriciIniziali());

  const [mappaSettimaneMatrice, setMappaSettimaneMatrice] = useState<
    Record<string, string>
  >(() => costruisciMappaSettimaneMatriceIniziale());

  const [settimaneConMatriceApplicata, setSettimaneConMatriceApplicata] =
    useState<Record<string, boolean>>(
      () => costruisciSettimaneConMatriceApplicataIniziali()
    );

  const nomiMatriciDisponibili = useMemo<string[]>(() => {
    const nomi = Object.keys(matriciSettimanali).filter((n) => n.trim() !== '');
    if (!nomi.some((n) => isMatriceStandard(n))) {
      nomi.unshift(MATRICE_STANDARD_NOME);
    }
    return nomi.sort((a, b) => {
      if (isMatriceStandard(a)) return -1;
      if (isMatriceStandard(b)) return 1;
      const idxA = MATRICI_PREDEFINITE_INIZIALI.indexOf(a);
      const idxB = MATRICI_PREDEFINITE_INIZIALI.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b, 'it');
    });
  }, [matriciSettimanali]);

  const [matriceSelezionata, setMatriceSelezionata] = useState<string>(
    MATRICE_STANDARD_NOME
  );
  const [nomeNuovaMatrice, setNomeNuovaMatrice] = useState<string>('');
  const [pannelloGestioneSettimaneAperto, setPannelloGestioneSettimaneAperto] =
    useState<boolean>(false);
  const [popupTabelloneSettimaneAperto, setPopupTabelloneSettimaneAperto] =
    useState<boolean>(false);
  const [popupSpaziLiberiAperto, setPopupSpaziLiberiAperto] =
    useState<boolean>(false);
  const [popupRiepilogoOreAperto, setPopupRiepilogoOreAperto] =
    useState<boolean>(false);
  const [periodoRiepilogoOre, setPeriodoRiepilogoOre] =
    useState<PeriodoRiepilogoOre>('settimaneTerminate');
  const [meseSpaziLiberi, setMeseSpaziLiberi] = useState<string>(() =>
    ottieniOggiIsoSicuro().slice(0, 7)
  );
  const [filtroPalestraSpaziLiberi, setFiltroPalestraSpaziLiberi] =
    useState<string>('tutte');
  const [filtroGiornoSpaziLiberi, setFiltroGiornoSpaziLiberi] =
    useState<string>('tutti');
  const [settimanaOrigineDuplicaIso, setSettimanaOrigineDuplicaIso] =
    useState<string>(() =>
      calcolaIntervalloSettimanaSicuro(ottieniOggiIsoSicuro()).inizioIso
    );
  const [settimanaDestinazioneDuplicaIso, setSettimanaDestinazioneDuplicaIso] =
    useState<string>(() =>
      spostaDataIsoGiorni(
        calcolaIntervalloSettimanaSicuro(ottieniOggiIsoSicuro()).inizioIso,
        7
      )
    );
  const [sovrascriviDestinazioneDuplica, setSovrascriviDestinazioneDuplica] =
    useState<boolean>(false);
  const [operazioneSettimanaInCorso, setOperazioneSettimanaInCorso] =
    useState<boolean>(false);

  useEffect(() => {
    if (!matriciSettimanali[matriceSelezionata]) {
      setMatriceSelezionata(MATRICE_STANDARD_NOME);
    }
  }, [matriciSettimanali, matriceSelezionata]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_STORICO_SPAZI,
        JSON.stringify(storicoProgrammazione)
      );
    } catch {
      // ignora errori storage
    }
  }, [storicoProgrammazione]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_MATRICI_SETTIMANALI,
        JSON.stringify(matriciSettimanali)
      );
    } catch {
      // ignora errori storage
    }
  }, [matriciSettimanali]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_MAPPA_SETTIMANE_MATRICE,
        JSON.stringify(mappaSettimaneMatrice)
      );
    } catch {
      // ignora errori storage
    }
  }, [mappaSettimaneMatrice]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_SETTIMANE_CON_MATRICE_APPLICATA,
        JSON.stringify(settimaneConMatriceApplicata)
      );
    } catch {
      // ignora errori storage
    }
  }, [settimaneConMatriceApplicata]);

  function gestisciCreaNuovaMatrice() {
    const pulito = nomeNuovaMatrice.trim();
    if (!pulito) {
      onErrore('Inserisci un nome per la nuova matrice.');
      return;
    }

    if (isMatriceStandard(pulito)) {
      onErrore(
        `"${MATRICE_STANDARD_NOME}" è già presente e non può essere duplicata.`
      );
      return;
    }

    const esistente = nomiMatriciDisponibili.find(
      (n) => normalizzaTesto(n) === normalizzaTesto(pulito)
    );
    if (esistente) {
      setMatriceSelezionata(esistente);
      onErrore(`Esiste già una matrice chiamata "${esistente}".`);
      return;
    }

    const oraAdesso = new Date().toISOString();
    setMatriciSettimanali((prev) => ({
      ...prev,
      [pulito]: {
        nome: pulito,
        aggiornataIl: oraAdesso,
        voci: [],
      },
    }));
    setMatriceSelezionata(pulito);
    setNomeNuovaMatrice('');
    onSuccesso(`Creata nuova matrice "${pulito}".`);
  }

  function gestisciSvuotaMatrice(nomeMatrice: string) {
    const nomeEffettivo = isMatriceStandard(nomeMatrice)
      ? MATRICE_STANDARD_NOME
      : nomeMatrice;

    const conferma = window.confirm(
      `Vuoi svuotare tutti gli allenamenti salvati nella matrice "${nomeEffettivo}"?`
    );
    if (!conferma) return;

    setMatriciSettimanali((prev) => ({
      ...prev,
      [nomeEffettivo]: {
        nome: nomeEffettivo,
        aggiornataIl: new Date().toISOString(),
        voci: [],
      },
    }));
    onSuccesso(`Matrice "${nomeEffettivo}" svuotata.`);
  }

  function gestisciCancellaMatrice(nomeMatrice: string) {
    if (isMatriceStandard(nomeMatrice)) {
      onErrore(
        `"${MATRICE_STANDARD_NOME}" non può essere cancellata: puoi solo svuotarla.`
      );
      return;
    }

    const conferma = window.confirm(
      `Vuoi cancellare definitivamente la matrice "${nomeMatrice}"?`
    );
    if (!conferma) return;

    setMatriciSettimanali((prev) => {
      const copia = { ...prev };
      delete copia[nomeMatrice];
      return copia;
    });

    setMappaSettimaneMatrice((prev) => {
      const copia: Record<string, string> = {};
      Object.entries(prev).forEach(([settKey, matVal]) => {
        if (normalizzaTesto(matVal) !== normalizzaTesto(nomeMatrice)) {
          copia[settKey] = matVal;
        }
      });
      return copia;
    });

    if (normalizzaTesto(matriceSelezionata) === normalizzaTesto(nomeMatrice)) {
      setMatriceSelezionata(MATRICE_STANDARD_NOME);
    }

    onSuccesso(`Matrice "${nomeMatrice}" cancellata.`);
  }

  async function caricaStoricoProgrammazioneDb() {
    const { data, error } = await supabase
      .from('storico_programmazione')
      .select('*')
      .order('registratoIl', { ascending: false })
      .limit(80);

    if (error) {
      return;
    }

    const righe = (data ?? []) as Record<string, unknown>[];
    if (righe.length === 0) return;

    const mappate: VoceStoricoProgrammazione[] = righe.map((riga, idx) => {
      const spazioIdVal = estraiCampoTesto(riga, [
        'spazioId',
        'spazio_id',
        'assegnazioneId',
        'assegnazione_id',
      ]);
      const settimanaVal = estraiCampoTesto(riga, [
        'settimanaInizioIso',
        'settimana_inizio_iso',
        'settimanaInizio',
        'settimana',
      ]);
      const settimanaFineVal = estraiCampoTesto(riga, [
        'settimanaFineIso',
        'settimana_fine_iso',
        'settimanaFine',
      ]);
      const ambitoVal = normalizzaAmbitoStorico(
        estraiCampoTesto(riga, ['ambito', 'modalita'])
      );
      const azioneVal = normalizzaAzioneStorico(
        estraiCampoTesto(riga, ['azione', 'evento', 'tipo'])
      );
      const registratoVal =
        estraiCampoTesto(riga, [
          'registratoIl',
          'registrato_il',
          'createdAt',
          'created_at',
        ]) || new Date().toISOString();

      const settimanaInizioEffettiva =
        calcolaIntervalloSettimanaSicuro(settimanaVal).inizioIso ||
        ottieniOggiIsoSicuro();
      const settimanaFineEffettiva =
        calcolaIntervalloSettimanaSicuro(settimanaFineVal).inizioIso ||
        (ambitoVal === 'finoFineGiugno'
          ? calcolaUltimaSettimanaGiugnoSportivo(settimanaInizioEffettiva)
              .lunediFineGiugnoIso
          : undefined);

      return {
        id: String(riga.id ?? `storico-db-${idx}`),
        spazioId: spazioIdVal || undefined,
        registratoIl: registratoVal,
        azione: azioneVal,
        settimanaInizioIso: settimanaInizioEffettiva,
        settimanaFineIso: settimanaFineEffettiva,
        ambito: ambitoVal,
        palestraNome: estraiCampoTesto(riga, [
          'palestraNome',
          'palestra_nome',
          'palestra',
        ]),
        giorno: normalizzaGiornoSettimana(
          estraiCampoTesto(riga, ['giorno', 'day'])
        ),
        oraInizio: estraiOrarioFlessibile(
          estraiCampoTesto(riga, ['oraInizio', 'ora_inizio', 'inizio'])
        ),
        oraFine: estraiOrarioFlessibile(
          estraiCampoTesto(riga, ['oraFine', 'ora_fine', 'fine'])
        ),
        doppioCampo: estraiBooleano(
          riga.doppioCampo ?? riga.doppio_campo ?? false
        ),
      };
    });

    setStoricoProgrammazione(mappate);

  }

  useEffect(() => {
    void caricaStoricoProgrammazioneDb();
  }, []);

  async function registraEventoStorico(
    azione: VoceStoricoProgrammazione['azione'],
    dati: {
      spazioId?: string;
      settimanaInizioIso: string;
      settimanaFineIso?: string;
      ambito: AmbitoApplicazioneSpazio;
      palestraNome: string;
      giorno: string;
      oraInizio: string;
      oraFine: string;
      doppioCampo: boolean;
    }
  ) {
    const intervalloSett = calcolaIntervalloSettimanaSicuro(dati.settimanaInizioIso);
    const lunediEffettivo = intervalloSett.valida
      ? intervalloSett.inizioIso
      : ottieniOggiIsoSicuro();
    const fineEffettiva =
      dati.settimanaFineIso ||
      (dati.ambito === 'finoFineGiugno'
        ? calcolaUltimaSettimanaGiugnoSportivo(lunediEffettivo).lunediFineGiugnoIso
        : undefined);
    const oraAdesso = new Date().toISOString();
    const idVoce = `storico-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const nuovaVoce: VoceStoricoProgrammazione = {
      id: idVoce,
      spazioId: dati.spazioId,
      registratoIl: oraAdesso,
      azione,
      settimanaInizioIso: lunediEffettivo,
      settimanaFineIso: fineEffettiva,
      ambito: dati.ambito,
      palestraNome: dati.palestraNome,
      giorno: dati.giorno,
      oraInizio: dati.oraInizio,
      oraFine: dati.oraFine,
      doppioCampo: dati.doppioCampo,
    };

    setStoricoProgrammazione((prev) => [nuovaVoce, ...prev].slice(0, 80));

    const { error } = await supabase.from('storico_programmazione').insert([
      {
        id: idVoce,
        spazioId: dati.spazioId || null,
        azione,
        settimanaInizioIso: lunediEffettivo,
        ambito: dati.ambito,
        palestraNome: dati.palestraNome,
        giorno: dati.giorno,
        oraInizio: dati.oraInizio,
        oraFine: dati.oraFine,
        doppioCampo: dati.doppioCampo,
        registratoIl: oraAdesso,
      },
    ]);

    if (error) {
      console.warn('Avviso salvataggio storico_programmazione su Supabase:', error.message);
    }
  }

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
  const [offsetPopupTabellone, setOffsetPopupTabellone] = useState<OffsetTrascinamento>({
    x: 0,
    y: 0,
  });
  const [offsetPopupSpaziLiberi, setOffsetPopupSpaziLiberi] =
    useState<OffsetTrascinamento>({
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
      } else if (drag.popup === 'associa') {
        setOffsetPopupAssocia(prossimo);
      } else if (drag.popup === 'spaziLiberi') {
        setOffsetPopupSpaziLiberi(prossimo);
      } else {
        setOffsetPopupTabellone(prossimo);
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
    popup: 'spazi' | 'associa' | 'tabellone' | 'spaziLiberi',
    evento: React.MouseEvent<HTMLDivElement>
  ) {
    if (evento.button !== 0) return;
    const target = evento.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a')) {
      return;
    }
    evento.preventDefault();
    document.body.style.userSelect = 'none';
    const corrente =
      popup === 'spazi'
        ? offsetPopupSpazi
        : popup === 'associa'
        ? offsetPopupAssocia
        : popup === 'spaziLiberi'
        ? offsetPopupSpaziLiberi
        : offsetPopupTabellone;
    dragPopupRef.current = {
      popup,
      startClientX: evento.clientX,
      startClientY: evento.clientY,
      originX: corrente.x,
      originY: corrente.y,
    };
  }

  const [modalitaPeriodo, setModalitaPeriodo] =
    useState<ModalitaFiltroPeriodo>('settimana');
  const [settimanaRiferimentoIso, setSettimanaRiferimentoIso] = useState<string>(() =>
    ottieniOggiIsoSicuro()
  );
  const [selettoreSettimanaAperto, setSelettoreSettimanaAperto] =
    useState<boolean>(false);

  const intervalloSettimanaSicuro = useMemo(
    () => calcolaIntervalloSettimanaSicuro(settimanaRiferimentoIso),
    [settimanaRiferimentoIso]
  );

  const lunediCorrenteGrigliaIso = useMemo(() => {
    if (intervalloSettimanaSicuro.valida) {
      return intervalloSettimanaSicuro.inizioIso;
    }
    const fallback = calcolaIntervalloSettimanaSicuro(ottieniOggiIsoSicuro());
    return fallback.inizioIso;
  }, [intervalloSettimanaSicuro]);

  const associazioniVisibiliPerSettimana = useMemo(
    () =>
      associazioniVisibiliNellaSettimana(
        associazioniAllenamenti,
        lunediCorrenteGrigliaIso,
        settimaneConMatriceApplicata
      ),
    [
      associazioniAllenamenti,
      lunediCorrenteGrigliaIso,
      settimaneConMatriceApplicata,
    ]
  );

  const infoFineGiugnoCorrente = useMemo(
    () => calcolaUltimaSettimanaGiugnoSportivo(lunediCorrenteGrigliaIso),
    [lunediCorrenteGrigliaIso]
  );

  const settimaneRestantiFinoFineGiugno = useMemo(
    () =>
      elencaLunediFinoFineGiugno(
        lunediCorrenteGrigliaIso,
        infoFineGiugnoCorrente.lunediFineGiugnoIso
      ),
    [lunediCorrenteGrigliaIso, infoFineGiugnoCorrente.lunediFineGiugnoIso]
  );

  useEffect(() => {
    setSettimanaOrigineDuplicaIso(lunediCorrenteGrigliaIso);
    setSettimanaDestinazioneDuplicaIso(spostaDataIsoGiorni(lunediCorrenteGrigliaIso, 7));
  }, [lunediCorrenteGrigliaIso]);

  const annoInizioStagioneTabellone = useMemo(() => {
    const rif = lunediCorrenteGrigliaIso || ottieniOggiIsoSicuro();
    const parti = rif.split('-').map(Number);
    const anno = parti[0] || 2026;
    const mese = parti[1] || 12;
    return mese >= 8 ? anno : anno - 1;
  }, [lunediCorrenteGrigliaIso]);

  const mesiTabelloneStagionale = useMemo(
    () => costruisciTabelloneSettembreGiugno(annoInizioStagioneTabellone),
    [annoInizioStagioneTabellone]
  );

  const ultimaDomenicaTerminataIso = spostaDataIsoGiorni(
    calcolaIntervalloSettimanaSicuro(ottieniOggiIsoSicuro()).inizioIso,
    -1
  );
  const dataFineStagioneOreIso = `${annoInizioStagioneTabellone + 1}-06-30`;
  const dataFineSettimaneTerminateIso =
    ultimaDomenicaTerminataIso > dataFineStagioneOreIso
      ? dataFineStagioneOreIso
      : ultimaDomenicaTerminataIso;
  const dataFineRiepilogoOreIso =
    periodoRiepilogoOre === 'fineStagione'
      ? dataFineStagioneOreIso
      : dataFineSettimaneTerminateIso;

  const riepilogoOrePalestre = useMemo<RiepilogoOrePalestra[]>(() => {
    const dataInizioStagione = `${annoInizioStagioneTabellone}-09-01`;
    const lunediInizio =
      calcolaIntervalloSettimanaSicuro(dataInizioStagione).inizioIso;
    const lunediFine =
      calcolaIntervalloSettimanaSicuro(dataFineRiepilogoOreIso).inizioIso;
    const settimaneStagione =
      dataFineRiepilogoOreIso < dataInizioStagione
        ? []
        : elencaLunediFinoFineGiugno(lunediInizio, lunediFine);
    const riepilogoPerPalestra = new Map<string, RiepilogoOrePalestra>();

    [...listaPalestre.map((palestra) => palestra.name), ...assegnazioniPalestre.map((spazio) => spazio.palestraNome)]
      .forEach((palestraNome) => {
        const chiave = normalizzaChiavePalestraConfronto(palestraNome);
        if (chiave && !riepilogoPerPalestra.has(chiave)) {
          riepilogoPerPalestra.set(chiave, {
            palestraNome,
            minutiTotali: 0,
            minutiUtilizzati: 0,
            minutiLiberi: 0,
          });
        }
      });

    settimaneStagione.forEach((lunediIso) => {
      const disponibilitaPerPalestraGiorno = new Map<
        string,
        { chiavePalestra: string; intervalli: IntervalloMinuti[] }
      >();
      const occupazioniPerPalestraGiorno = new Map<string, IntervalloMinuti[]>();
      const spaziAttivi = assegnazioniPalestre;
      const spaziAttiviPerId = new Map(
        spaziAttivi.map((spazio) => [spazio.id, spazio])
      );

      spaziAttivi.forEach((spazio) => {
        const giorno = normalizzaGiornoSettimana(spazio.giorno);
        const dataIso = dataGiornoSettimanaIso(lunediIso, giorno);
        const chiavePalestra = normalizzaChiavePalestraConfronto(
          spazio.palestraNome
        );
        const inizioMin = orarioInMinuti(spazio.oraInizio);
        const fineMin = orarioInMinuti(spazio.oraFine);
        if (
          !giorno ||
          dataIso < dataInizioStagione ||
          dataIso > dataFineRiepilogoOreIso ||
          !chiavePalestra ||
          Number.isNaN(inizioMin) ||
          Number.isNaN(fineMin) ||
          fineMin <= inizioMin
        ) {
          return;
        }

        const chiave = `${chiavePalestra}|${giorno}`;
        const gruppo = disponibilitaPerPalestraGiorno.get(chiave) ?? {
          chiavePalestra,
          intervalli: [],
        };
        gruppo.intervalli.push({ inizioMin, fineMin });
        disponibilitaPerPalestraGiorno.set(chiave, gruppo);
      });

      associazioniVisibiliNellaSettimana(
        associazioniAllenamenti,
        lunediIso,
        settimaneConMatriceApplicata
      ).forEach((associazione) => {
        const spazio = spaziAttiviPerId.get(associazione.assegnazioneId);
        if (!spazio) return;
        const giorno = normalizzaGiornoSettimana(spazio.giorno);
        const dataIso = dataGiornoSettimanaIso(lunediIso, giorno);
        const chiavePalestra = normalizzaChiavePalestraConfronto(
          spazio.palestraNome
        );
        const inizioMin = orarioInMinuti(associazione.oraSlot);
        const fineMin = orarioInMinuti(
          associazione.oraFineSlot ||
            calcolaFineSlotDefault(associazione.oraSlot, spazio)
        );
        if (
          !giorno ||
          dataIso < dataInizioStagione ||
          dataIso > dataFineRiepilogoOreIso ||
          !chiavePalestra ||
          Number.isNaN(inizioMin) ||
          Number.isNaN(fineMin) ||
          fineMin <= inizioMin
        ) {
          return;
        }

        const chiave = `${chiavePalestra}|${giorno}`;
        const intervalli = occupazioniPerPalestraGiorno.get(chiave) ?? [];
        intervalli.push({ inizioMin, fineMin });
        occupazioniPerPalestraGiorno.set(chiave, intervalli);
      });

      (partiteCampionato ?? []).forEach((garaRaw) => {
        if (!garaRaw || typeof garaRaw !== 'object') return;
        const gara = garaRaw as Record<string, unknown>;
        if (isGaraTrasferta(gara)) return;

        const dataGaraIso = estraiDataIsoGara(gara);
        if (
          !dataGaraIso ||
          dataGaraIso < dataInizioStagione ||
          dataGaraIso > dataFineRiepilogoOreIso ||
          calcolaIntervalloSettimanaSicuro(dataGaraIso).inizioIso !== lunediIso
        ) {
          return;
        }

        const giorno = normalizzaGiornoSettimana(
          calcolaGiornoSettimana(dataGaraIso)
        );
        const nomePalestraGara = estraiCampoTesto(gara, CAMPI_PALESTRA_GARA);
        const riepilogoPalestra = Array.from(riepilogoPerPalestra.entries()).find(
          ([, riepilogo]) =>
            palestreCoincidono(nomePalestraGara, riepilogo.palestraNome)
        );
        if (!giorno || !riepilogoPalestra) return;

        const chiave = `${riepilogoPalestra[0]}|${giorno}`;
        const disponibilita = disponibilitaPerPalestraGiorno.get(chiave);
        if (!disponibilita) return;

        const oraInizioGara = estraiOrarioFlessibile(
          estraiCampoTesto(gara, CAMPI_ORA_INIZIO_GARA)
        );
        const intervalli = occupazioniPerPalestraGiorno.get(chiave) ?? [];
        if (!oraInizioGara) {
          intervalli.push(...disponibilita.intervalli);
          occupazioniPerPalestraGiorno.set(chiave, intervalli);
          return;
        }

        const inizioMin = orarioInMinuti(oraInizioGara);
        const oraFineGara = estraiOrarioFlessibile(
          estraiCampoTesto(gara, CAMPI_ORA_FINE_GARA)
        );
        const fineMin = oraFineGara
          ? orarioInMinuti(oraFineGara)
          : inizioMin + 120;
        if (
          !Number.isNaN(inizioMin) &&
          !Number.isNaN(fineMin) &&
          fineMin > inizioMin
        ) {
          intervalli.push({ inizioMin, fineMin });
          occupazioniPerPalestraGiorno.set(chiave, intervalli);
        }
      });

      disponibilitaPerPalestraGiorno.forEach((disponibilita, chiave) => {
        const intervalliDisponibili = unisciIntervalliMinuti(
          disponibilita.intervalli
        );
        const intervalliUtilizzati = intersecaIntervalliMinuti(
          intervalliDisponibili,
          occupazioniPerPalestraGiorno.get(chiave) ?? []
        );
        const riepilogo = riepilogoPerPalestra.get(
          disponibilita.chiavePalestra
        );
        if (!riepilogo) return;

        riepilogo.minutiTotali += intervalliDisponibili.reduce(
          (totale, intervallo) =>
            totale + intervallo.fineMin - intervallo.inizioMin,
          0
        );
        riepilogo.minutiUtilizzati += intervalliUtilizzati.reduce(
          (totale, intervallo) =>
            totale + intervallo.fineMin - intervallo.inizioMin,
          0
        );
      });
    });

    return Array.from(riepilogoPerPalestra.values())
      .map((riepilogo) => ({
        ...riepilogo,
        minutiLiberi: Math.max(
          0,
          riepilogo.minutiTotali - riepilogo.minutiUtilizzati
        ),
      }))
      .filter((riepilogo) => riepilogo.minutiTotali > 0)
      .sort((a, b) => a.palestraNome.localeCompare(b.palestraNome, 'it'));
  }, [
    annoInizioStagioneTabellone,
    dataFineRiepilogoOreIso,
    listaPalestre,
    assegnazioniPalestre,
    metaSpaziProgrammazione,
    associazioniAllenamenti,
    partiteCampionato,
    settimaneConMatriceApplicata,
  ]);

  const spaziLiberiMeseSelezionato = useMemo<SpazioLiberoGiorno[]>(() => {
    const dateMese = elencaDateDelMeseIso(meseSpaziLiberi);
    if (dateMese.length === 0) return [];

    const mappaPalestre = new Map<string, string>();

    assegnazioniPalestre.forEach((sp) => {
      const chiaveP = normalizzaChiavePalestraConfronto(sp.palestraNome);
      if (chiaveP && !mappaPalestre.has(chiaveP)) {
        mappaPalestre.set(chiaveP, sp.palestraNome);
      }
    });

    listaPalestre.forEach((pal) => {
      const chiaveP = normalizzaChiavePalestraConfronto(pal.name);
      if (chiaveP && !mappaPalestre.has(chiaveP)) {
        mappaPalestre.set(chiaveP, pal.name);
      }
    });

    const elencoPalestreOrdinate = Array.from(mappaPalestre.entries())
      .map(([, palestraNome]) => ({ palestraNome }))
      .sort((a, b) => a.palestraNome.localeCompare(b.palestraNome, 'it'));

    const risultati: SpazioLiberoGiorno[] = [];

    dateMese.forEach((dataIso) => {
      const giornoSett = normalizzaGiornoSettimana(calcolaGiornoSettimana(dataIso));
      if (!giornoSett) return;

      const lunediDataIso = calcolaIntervalloSettimanaSicuro(dataIso).inizioIso;
      const associazioniSettimana = associazioniVisibiliNellaSettimana(
        associazioniAllenamenti,
        lunediDataIso,
        settimaneConMatriceApplicata
      );

      const spaziGiornoAttivi = assegnazioniPalestre.filter(
        (sp) => normalizzaGiornoSettimana(sp.giorno) === giornoSett
      );

      const gareGiorno = (partiteCampionato ?? []).filter((garaRaw) => {
        if (!garaRaw || typeof garaRaw !== 'object') return false;
        const gara = garaRaw as Record<string, unknown>;
        if (isGaraTrasferta(gara)) return false;
        return estraiDataIsoGara(gara) === dataIso;
      });

      elencoPalestreOrdinate.forEach((palItem) => {
        const spaziPalestraGiorno = spaziGiornoAttivi.filter((sp) =>
          palestreCoincidono(sp.palestraNome, palItem.palestraNome)
        );
        if (spaziPalestraGiorno.length === 0) return;

        const garePalestraGiorno = gareGiorno.filter((garaRaw) => {
          const gara = garaRaw as Record<string, unknown>;
          const nomePalGara = estraiCampoTesto(gara, CAMPI_PALESTRA_GARA);
          return palestreCoincidono(nomePalGara, palItem.palestraNome);
        });

        spaziPalestraGiorno.forEach((sp) => {
          const sMin = orarioInMinuti(sp.oraInizio);
          const eMin = orarioInMinuti(sp.oraFine);
          if (Number.isNaN(sMin) || Number.isNaN(eMin) || eMin <= sMin) return;

          const fasciaBase: IntervalloMinuti = { inizioMin: sMin, fineMin: eMin };
          const occupazioniGare: IntervalloMinuti[] = [];

          garePalestraGiorno.forEach((garaRaw) => {
            const gara = garaRaw as Record<string, unknown>;
            const oraG = estraiOrarioFlessibile(
              estraiCampoTesto(gara, CAMPI_ORA_INIZIO_GARA)
            );
            if (!oraG) {
              occupazioniGare.push({ inizioMin: sMin, fineMin: eMin });
              return;
            }

            const gStart = orarioInMinuti(oraG);
            const oraFineGaraRaw = estraiOrarioFlessibile(
              estraiCampoTesto(gara, CAMPI_ORA_FINE_GARA)
            );
            const gEnd = oraFineGaraRaw ? orarioInMinuti(oraFineGaraRaw) : gStart + 120;

            if (!Number.isNaN(gStart) && !Number.isNaN(gEnd) && gEnd > gStart) {
              occupazioniGare.push({ inizioMin: gStart, fineMin: gEnd });
            }
          });

          const campiSpazio: { num: 1 | 2; label: string }[] = sp.doppioCampo
            ? [
                { num: 1, label: 'Campo 1' },
                { num: 2, label: 'Campo 2' },
              ]
            : [{ num: 1, label: 'Campo unico' }];

          campiSpazio.forEach((campoInfo) => {
            const occupazioniCampo: IntervalloMinuti[] = [...occupazioniGare];

            associazioniSettimana.forEach((assocItem) => {
              if (assocItem.assegnazioneId !== sp.id) return;
              const cAssoc = assocItem.campo === 2 ? 2 : 1;
              if (sp.doppioCampo && cAssoc !== campoInfo.num) return;

              const aStart = orarioInMinuti(assocItem.oraSlot);
              const fineStr =
                assocItem.oraFineSlot ||
                calcolaFineSlotDefault(assocItem.oraSlot, sp);
              const aEnd = orarioInMinuti(fineStr);
              if (!Number.isNaN(aStart) && !Number.isNaN(aEnd) && aEnd > aStart) {
                occupazioniCampo.push({ inizioMin: aStart, fineMin: aEnd });
              }
            });

            const finestreLibere = sottraiIntervalliOccupati(
              fasciaBase,
              occupazioniCampo
            );
            finestreLibere.forEach((libera) => {
              risultati.push({
                dataIso,
                giorno: giornoSett,
                palestraNome: palItem.palestraNome,
                campoLabel: campoInfo.label,
                oraInizio: minutiInOrario(libera.inizioMin),
                oraFine: minutiInOrario(libera.fineMin),
                durataMinuti: libera.fineMin - libera.inizioMin,
              });
            });
          });
        });
      });
    });

    return risultati.sort((a, b) => {
      if (a.dataIso !== b.dataIso) return a.dataIso.localeCompare(b.dataIso);
      const diffInizio = orarioInMinuti(a.oraInizio) - orarioInMinuti(b.oraInizio);
      if (diffInizio !== 0) return diffInizio;
      return a.palestraNome.localeCompare(b.palestraNome, 'it');
    });
  }, [
    meseSpaziLiberi,
    assegnazioniPalestre,
    listaPalestre,
    metaSpaziProgrammazione,
    partiteCampionato,
    associazioniAllenamenti,
    settimaneConMatriceApplicata,
  ]);

  function ottieniMatriceSettimana(
    lunediIso: string,
    domenicaIso: string
  ): string {
    const esplicita = mappaSettimaneMatrice[lunediIso];
    if (esplicita && matriciSettimanali[esplicita]) {
      return esplicita;
    }
    const rilevata = rilevaMatriceAutomaticaDaData(lunediIso, domenicaIso);
    if (matriciSettimanali[rilevata]) {
      return rilevata;
    }
    return MATRICE_STANDARD_NOME;
  }

  function assegnaMatriceASettimanaTabellone(
    lunediIso: string,
    nomeMatrice: string
  ) {
    setMappaSettimaneMatrice((prev) => ({
      ...prev,
      [lunediIso]: nomeMatrice,
    }));
  }

  function assegnaMatriceFinoFineGiugnoNelTabellone(
    lunediPartenzaIso: string,
    nomeMatrice: string
  ) {
    const fineGiugnoInfo = calcolaUltimaSettimanaGiugnoSportivo(lunediPartenzaIso);
    const elencoLunedi = elencaLunediFinoFineGiugno(
      lunediPartenzaIso,
      fineGiugnoInfo.lunediFineGiugnoIso
    );
    setMappaSettimaneMatrice((prev) => {
      const aggiornata = { ...prev };
      elencoLunedi.forEach((lIso) => {
        aggiornata[lIso] = nomeMatrice;
      });
      return aggiornata;
    });
    onSuccesso(
      `Matrice "${nomeMatrice}" assegnata a ${elencoLunedi.length} settimane fino all'ultima settimana di giugno (${formattaIntervalloSettimanaBreve(
        fineGiugnoInfo.lunediFineGiugnoIso
      )}).`
    );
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

  const opzioniOraInizioSpazio = useMemo(
    () => costruisciOpzioniOrarioConValore(oraInizioSpazio),
    [oraInizioSpazio]
  );

  const opzioniOraFineSpazio = useMemo(
    () => costruisciOpzioniOrarioConValore(oraFineSpazio),
    [oraFineSpazio]
  );

  function gestisciCambioOraInizioSpazio(nuovaOraInizio: string) {
    setOraInizioSpazio(nuovaOraInizio);
    const startMin = orarioInMinuti(nuovaOraInizio);
    const endMin = orarioInMinuti(oraFineSpazio);
    if (!Number.isNaN(startMin) && (Number.isNaN(endMin) || endMin <= startMin)) {
      const fineSuggerita = minutiInOrario(startMin + 60);
      setOraFineSpazio(
        opzioniOraFineSpazio.includes(fineSuggerita)
          ? fineSuggerita
          : opzioniOraFineSpazio[opzioniOraFineSpazio.length - 1] ?? fineSuggerita
      );
    }
  }

  const [associazioneInModificaId, setAssociazioneInModificaId] = useState<string | null>(
    null
  );
  const [assegnazioneSceltaId, setAssegnazioneSceltaId] = useState<string>('');
  const [settimanaRiferimentoAssociazioneIso, setSettimanaRiferimentoAssociazioneIso] =
    useState<string>(() =>
      calcolaIntervalloSettimanaSicuro(ottieniOggiIsoSicuro()).inizioIso
    );
  const [ambitoAssociazione, setAmbitoAssociazione] =
    useState<AmbitoAssociazione>('finoFineGiugno');
  const [oraInizioAssociazione, setOraInizioAssociazione] = useState<string>('18:00');
  const [durataAssociazioneOre, setDurataAssociazioneOre] =
    useState<DurataAllenamentoOre>(1);
  const [teamAssociazioneId, setTeamAssociazioneId] = useState<string>('');
  const [campoAssociazione, setCampoAssociazione] = useState<1 | 2>(1);
  const [coloreScelto, setColoreScelto] = useState<string>(
    PALETTE_COLORI_SQUADRE[0].hex
  );
  const [noteAssociazioneTeam, setNoteAssociazioneTeam] = useState<string>('');
  const [salvataggioAssociazioneInCorso, setSalvataggioAssociazioneInCorso] =
    useState<boolean>(false);
  const [rimozioneConflittoInCorso, setRimozioneConflittoInCorso] =
    useState<boolean>(false);
  const [puliziaAssociazioniInCorso, setPuliziaAssociazioniInCorso] =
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
    setModalitaPeriodo('settimana');
    setSettimanaRiferimentoIso(lunediIso);
    setSettimanaRiferimentoAssociazioneIso(lunediIso);
    setSelettoreSettimanaAperto(false);
  }

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHIAVE_STORAGE_COLORI,
        JSON.stringify(coloriAllenatori)
      );
    } catch {
      // ignora errori storage
    }
  }, [coloriAllenatori]);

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
        const oraInizio = estraiOrarioFlessibile(
          estraiCampoTesto(riga, [
            'oraInizio',
            'ora_inizio',
            'inizio',
            'orario_inizio',
            'dalle',
          ])
        );
        const oraFine = estraiOrarioFlessibile(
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

  function risolviChiaveAllenatorePerSquadra(
    teamId: string,
    teamNomeFallback = ''
  ): string {
    const squadraMatch =
      (teamId ? listaSquadre.find((sq) => sq.id === teamId) : undefined) ??
      (teamNomeFallback
        ? listaSquadre.find(
            (sq) => normalizzaTesto(sq.name) === normalizzaTesto(teamNomeFallback)
          )
        : undefined);

    if (squadraMatch) {
      return ricavaChiaveAllenatore(
        squadraMatch.allenatore,
        squadraMatch.id,
        squadraMatch.name
      ).chiave;
    }

    return ricavaChiaveAllenatore(undefined, teamId, teamNomeFallback).chiave;
  }

  function ottieniColoreTeam(
    teamId: string,
    indiceFallback = 0,
    teamNomeFallback = ''
  ): string {
    const chiaveCoach = risolviChiaveAllenatorePerSquadra(teamId, teamNomeFallback);
    if (coloriAllenatori[chiaveCoach]) {
      return coloriAllenatori[chiaveCoach];
    }
    return PALETTE_COLORI_SQUADRE[
      Math.abs(indiceFallback) % PALETTE_COLORI_SQUADRE.length
    ].hex;
  }

  async function caricaAssociazioniAllenamentiDb(
    fallbackAssociazioni?: AssociazioneAllenamentoTeam[]
  ) {
    let righe: Record<string, unknown>[];
    try {
      righe = await caricaAssociazioniAllenamentiDaDb();
    } catch (error) {
      if (fallbackAssociazioni) {
        setAssociazioniAllenamenti(fallbackAssociazioni);
      }
      onErrore(
        error instanceof Error
          ? error.message
          : `Errore caricamento associazioni allenamenti: ${String(error)}`
      );
      return;
    }

    if (righe.length === 0 && fallbackAssociazioni && fallbackAssociazioni.length > 0) {
      setAssociazioniAllenamenti(fallbackAssociazioni);
      return;
    }

    const mappate: AssociazioneAllenamentoTeam[] = righe
      .map((riga, idx) => {
        const idVal = String(riga.id ?? `assoc-db-${idx}`);
        const settimanaId = settimanaDaIdAssociazione(idVal);
        const ambitoId = ambitoAssociazioneDaId(idVal);
        const campoVal: 1 | 2 = Number(riga.campo ?? 1) === 2 ? 2 : 1;
        const oraInizioEsatta = estraiOrarioFlessibile(
          estraiCampoTesto(riga, ['oraSlot', 'ora_slot', 'ora_inizio', 'ora', 'orario'])
        );
        const oraFineEsatta = estraiOrarioFlessibile(
          estraiCampoTesto(riga, ['oraFineSlot', 'ora_fine_slot', 'ora_fine', 'fine'])
        );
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

        const coloreEreditato = ottieniColoreTeam(teamIdVal, idx, teamNomeVal);

        return {
          id: idVal,
          assegnazioneId: assegnazioneIdVal,
          validitaDa:
            estraiCampoTesto(riga, ['validitaDa', 'validita_da']) ||
            settimanaId ||
            ambitoId?.settimanaInizioIso,
          validitaA:
            estraiCampoTesto(riga, ['validitaA', 'validita_a']) ||
            settimanaId ||
            ambitoId?.settimanaFineIso,
          oraSlot: oraInizioEsatta,
          oraFineSlot: oraFineEsatta || undefined,
          campo: campoVal,
          teamId: teamIdVal,
          teamNome: teamNomeVal,
          coloreTeam: coloreEreditato,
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

  async function verificaSchemaValiditaAssociazioni(): Promise<boolean> {
    const { error } = await supabase
      .from('allenamenti_teams')
      .select('validitaDa,validitaA')
      .limit(0);
    if (!error) return true;

    const messaggio =
      'Il database non è ancora aggiornato per la validità settimanale delle associazioni. Applica la migrazione SQL prima di modificare o applicare le assegnazioni.';
    setErrorePopupAllenamenti(messaggio);
    onErrore(`${messaggio} Dettaglio: ${error.message}`);
    return false;
  }

  function applicaColoreAdAllenatoreDiSquadra(
    teamId: string,
    nuovoColoreHex: string
  ) {
    setColoreScelto(nuovoColoreHex);
    if (!teamId) return;

    const chiaveCoachTarget = risolviChiaveAllenatorePerSquadra(teamId);
    const aggiornati: Record<string, string> = { ...coloriAllenatoriRaw };
    const colorePrecedenteCoach = coloriAllenatori[chiaveCoachTarget];

    const altroCoachChiave = Object.keys(coloriAllenatori).find(
      (altraChiave) =>
        altraChiave !== chiaveCoachTarget &&
        coloriAllenatori[altraChiave]?.toLowerCase() === nuovoColoreHex.toLowerCase()
    );

    aggiornati[chiaveCoachTarget] = nuovoColoreHex;

    if (altroCoachChiave) {
      if (
        colorePrecedenteCoach &&
        colorePrecedenteCoach.toLowerCase() !== nuovoColoreHex.toLowerCase()
      ) {
        aggiornati[altroCoachChiave] = colorePrecedenteCoach;
      } else {
        const usati = new Set(
          Object.entries(aggiornati)
            .filter(([chiave]) => chiave !== altroCoachChiave)
            .map(([, hex]) => hex.toLowerCase())
        );
        const libero = PALETTE_COLORI_SQUADRE.find(
          (c) => !usati.has(c.hex.toLowerCase())
        );
        if (libero) {
          aggiornati[altroCoachChiave] = libero.hex;
        }
      }
    }

    const univoci = costruisciMappaColoriAllenatoriUnivoci(
      elencoAllenatori,
      aggiornati
    );
    setColoriAllenatoriRaw(univoci);

    setAssociazioniAllenamenti((prevAssoc) =>
      prevAssoc.map((item) => {
        const chiaveItem = risolviChiaveAllenatorePerSquadra(
          item.teamId,
          item.teamNome
        );
        return {
          ...item,
          coloreTeam: univoci[chiaveItem] ?? item.coloreTeam,
        };
      })
    );
  }

  function riassegnaTuttiColoriUnivoci() {
    const puliti = costruisciMappaColoriAllenatoriUnivoci(elencoAllenatori, {});
    setColoriAllenatoriRaw(puliti);
    setAssociazioniAllenamenti((prevAssoc) =>
      prevAssoc.map((item) => {
        const chiaveItem = risolviChiaveAllenatorePerSquadra(
          item.teamId,
          item.teamNome
        );
        return {
          ...item,
          coloreTeam: puliti[chiaveItem] ?? item.coloreTeam,
        };
      })
    );
    if (teamAssociazioneId) {
      const chiaveCorrente = risolviChiaveAllenatorePerSquadra(teamAssociazioneId);
      if (puliti[chiaveCorrente]) {
        setColoreScelto(puliti[chiaveCorrente]);
      }
    }
    onSuccesso(
      'Colori riassegnati in modo univoco per allenatore ed ereditati dalle squadre.'
    );
  }

  const mappaColoreAllenatoriAssegnati = useMemo(() => {
    const mappa = new Map<string, AllenatoreInfo[]>();
    elencoAllenatori.forEach((coachItem, idx) => {
      const colore = (
        coloriAllenatori[coachItem.chiave] ??
        PALETTE_COLORI_SQUADRE[idx % PALETTE_COLORI_SQUADRE.length].hex
      ).toLowerCase();
      const elenco = mappa.get(colore) ?? [];
      elenco.push(coachItem);
      mappa.set(colore, elenco);
    });
    return mappa;
  }, [elencoAllenatori, coloriAllenatori]);

  const opzioniSettimaneSelezione = useMemo<RigaSettimanaLunDom[]>(() => {
    const baseLunedi = lunediCorrenteGrigliaIso || ottieniOggiIsoSicuro();
    const fineGiugnoInfo = calcolaUltimaSettimanaGiugnoSportivo(baseLunedi);
    const lunediInizio = spostaDataIsoGiorni(baseLunedi, -4 * 7);
    const lunediFine =
      fineGiugnoInfo.lunediFineGiugnoIso >= spostaDataIsoGiorni(baseLunedi, 12 * 7)
        ? fineGiugnoInfo.lunediFineGiugnoIso
        : spostaDataIsoGiorni(baseLunedi, 12 * 7);

    const elenco: RigaSettimanaLunDom[] = [];
    let cursore = lunediInizio;
    while (cursore <= lunediFine) {
      const domenicaItem = spostaDataIsoGiorni(cursore, 6);
      const [, meseL, giornoL] = cursore.split('-');
      const [, meseD, giornoD] = domenicaItem.split('-');
      const isUltimaGiugno = cursore === fineGiugnoInfo.lunediFineGiugnoIso;
      elenco.push({
        inizioIso: cursore,
        fineIso: domenicaItem,
        etichettaIntervallo: `lun ${giornoL}/${meseL} – dom ${giornoD}/${meseD}${
          isUltimaGiugno ? ' · fine giugno' : ''
        }`,
        etichettaTitolo: `${formattaDataItSicura(cursore)} – ${formattaDataItSicura(
          domenicaItem
        )}${isUltimaGiugno ? ' (ultima settimana di giugno)' : ''}`,
      });
      cursore = spostaDataIsoGiorni(cursore, 7);
    }
    return elenco;
  }, [lunediCorrenteGrigliaIso]);

  function resettaFormSpazio() {
    setSpazioInModificaId(null);
    setPalestraSpazioNome('');
    setGiornoSpazio('lunedi');
    setOraInizioSpazio('17:00');
    setOraFineSpazio('19:00');
    setDoppioCampoSpazio(false);
    setNoteSpazio('');
  }

  function spazioGeneratoDaMatrice(spazioId: string): boolean {
    const meta = metaSpaziProgrammazione[spazioId];
    return Boolean(
      meta?.ambito === 'settimanaSingola' &&
        (meta.generatoDaMatrice ||
          associazioniAllenamenti.some(
            (associazione) =>
              associazione.assegnazioneId === spazioId &&
              settimanaDaIdAssociazione(associazione.id) ===
                meta.settimanaInizioIso
          ))
    );
  }

  function iniziaModificaSpazio(spazio: AssegnazioneSpazioPalestra) {
    setErrorePopupAllenamenti('');
    setSpazioInModificaId(spazio.id);
    setPalestraSpazioNome(spazio.palestraNome);
    setGiornoSpazio(normalizzaGiornoSettimana(spazio.giorno) || 'lunedi');
    setOraInizioSpazio(estraiOrarioFlessibile(spazio.oraInizio) || '17:00');
    setOraFineSpazio(estraiOrarioFlessibile(spazio.oraFine) || '19:00');
    setDoppioCampoSpazio(Boolean(spazio.doppioCampo));
    setNoteSpazio(spazio.note ?? '');
  }

  function apriPopupSpaziPalestre() {
    setErrorePopupAllenamenti('');
    resettaFormSpazio();
    void caricaStoricoProgrammazioneDb();
    setPopupSpaziPalestreAperto(true);
  }

  function iniziaModificaAssociazione(assocItem: AssociazioneAllenamentoTeam) {
    setErrorePopupAllenamenti('');
    setMostraTutteAssociazioniNelPopup(false);
    setAssociazioneInModificaId(assocItem.id);
    setAssegnazioneSceltaId(assocItem.assegnazioneId);
    const metaSp = metaSpaziProgrammazione[assocItem.assegnazioneId];
    const ambitoId = ambitoAssociazioneDaId(assocItem.id);
    const lunediAssociazione =
      settimanaDaIdAssociazione(assocItem.id) ||
      ambitoId?.settimanaInizioIso ||
      metaSp?.settimanaInizioIso ||
      lunediCorrenteGrigliaIso;
    setSettimanaRiferimentoAssociazioneIso(
      lunediAssociazione
    );
    setAmbitoAssociazione(
      ambitoId?.ambito ||
        (metaSp?.ambito === 'settimanaSingola'
          ? 'settimanaSingola'
          : 'finoFineGiugno')
    );
    const inizioPulito = estraiOrarioFlessibile(assocItem.oraSlot) || '18:00';
    setOraInizioAssociazione(inizioPulito);
    setCampoAssociazione(assocItem.campo === 2 ? 2 : 1);

    const spazioCollegato = assegnazioniPalestre.find(
      (s) => s.id === assocItem.assegnazioneId
    );
    const associazioniSettimana = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediAssociazione,
      settimaneConMatriceApplicata
    );
    const bloccoContiguo = associazioniSettimana.filter((alt) => {
      if (alt.assegnazioneId !== assocItem.assegnazioneId) return false;
      const campoAlt = alt.campo === 2 ? 2 : 1;
      const campoCurr = assocItem.campo === 2 ? 2 : 1;
      if (campoAlt !== campoCurr) return false;
      const stessaSq =
        (assocItem.teamId && alt.teamId === assocItem.teamId) ||
        normalizzaTesto(alt.teamNome) === normalizzaTesto(assocItem.teamNome);
      return stessaSq;
    });

    let fineCalcolata =
      assocItem.oraFineSlot ||
      calcolaFineSlotDefault(inizioPulito, spazioCollegato);

    if (bloccoContiguo.length > 1) {
      const ordinati = [...bloccoContiguo].sort(
        (a, b) => orarioInMinuti(a.oraSlot) - orarioInMinuti(b.oraSlot)
      );
      const idxCurr = ordinati.findIndex((item) => item.id === assocItem.id);
      if (idxCurr >= 0) {
        let fineCatena = orarioInMinuti(
          ordinati[idxCurr].oraFineSlot ||
            calcolaFineSlotDefault(ordinati[idxCurr].oraSlot, spazioCollegato)
        );
        for (let i = idxCurr + 1; i < ordinati.length; i += 1) {
          const nextStart = orarioInMinuti(ordinati[i].oraSlot);
          const nextEnd = orarioInMinuti(
            ordinati[i].oraFineSlot ||
              calcolaFineSlotDefault(ordinati[i].oraSlot, spazioCollegato)
          );
          if (!Number.isNaN(nextStart) && nextStart === fineCatena && !Number.isNaN(nextEnd)) {
            fineCatena = nextEnd;
          } else {
            break;
          }
        }
        if (!Number.isNaN(fineCatena)) {
          fineCalcolata = minutiInOrario(fineCatena);
        }
      }
    }

    setDurataAssociazioneOre(
      deduceDurataDaIntervallo(inizioPulito, fineCalcolata, spazioCollegato)
    );

    const squadraMatch =
      listaSquadre.find((s) => s.id === assocItem.teamId) ??
      listaSquadre.find(
        (s) => normalizzaTesto(s.name) === normalizzaTesto(assocItem.teamNome)
      );
    const idSquadraEffettivo = squadraMatch?.id ?? assocItem.teamId;
    setTeamAssociazioneId(idSquadraEffettivo);
    setNoteAssociazioneTeam(assocItem.noteAllenamento ?? '');

    const coloreAttuale = ottieniColoreTeam(
      idSquadraEffettivo,
      0,
      assocItem.teamNome
    );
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
    setDurataAssociazioneOre(1);
    setAmbitoAssociazione('finoFineGiugno');
    setSettimanaRiferimentoAssociazioneIso(lunediCorrenteGrigliaIso);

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

    if (oraPreselezionata && orarioHhMmValido(estraiOrarioFlessibile(oraPreselezionata))) {
      setOraInizioAssociazione(estraiOrarioFlessibile(oraPreselezionata));
    } else if (
      spazioTarget &&
      orarioHhMmValido(estraiOrarioFlessibile(spazioTarget.oraInizio))
    ) {
      setOraInizioAssociazione(estraiOrarioFlessibile(spazioTarget.oraInizio));
    } else if (!orarioHhMmValido(estraiOrarioFlessibile(oraInizioAssociazione))) {
      setOraInizioAssociazione('18:00');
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
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) {
      setErrorePopupAllenamenti(
        'Attendi il completamento dell’operazione in corso prima di modificare gli spazi.'
      );
      return;
    }
    setErrorePopupAllenamenti('');
    onSuccesso('');

    const nomePalestraPulito = palestraSpazioNome.trim();
    const giornoPulito = normalizzaGiornoSettimana(giornoSpazio);
    const inizioPulito = estraiOrarioFlessibile(oraInizioSpazio);
    const finePulito = estraiOrarioFlessibile(oraFineSpazio);
    const notePulite = noteSpazio.trim();

    const inizioStagioneIso =
      calcolaIntervalloSettimanaSicuro(
        `${annoInizioStagioneTabellone}-09-01`
      ).inizioIso;
    const lunediApplicazione = inizioStagioneIso;
    const ambitoEffettivo: AmbitoApplicazioneSpazio = 'finoFineGiugno';
    const fineGiugnoInfo = calcolaUltimaSettimanaGiugnoSportivo(lunediApplicazione);
    const lunediFineGiugno = fineGiugnoInfo.lunediFineGiugnoIso;

    if (!nomePalestraPulito) {
      setErrorePopupAllenamenti('Seleziona o inserisci il nome della palestra.');
      return;
    }

    if (!giornoPulito) {
      setErrorePopupAllenamenti('Seleziona il giorno della settimana.');
      return;
    }

    if (!orarioHhMmValido(inizioPulito) || !orarioHhMmValido(finePulito)) {
      setErrorePopupAllenamenti('Seleziona orari validi nel formato hh:mm.');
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

    const spazioDuplicato = assegnazioniPalestre.find(
      (spazio) =>
        spazio.id !== spazioInModificaId &&
        normalizzaTesto(spazio.palestraNome) ===
          normalizzaTesto(nomePalestraPulito) &&
        normalizzaGiornoSettimana(spazio.giorno) === giornoPulito &&
        estraiOrarioFlessibile(spazio.oraInizio) === inizioPulito &&
        estraiOrarioFlessibile(spazio.oraFine) === finePulito &&
        Boolean(spazio.doppioCampo) === Boolean(doppioCampoSpazio)
    );
    if (spazioDuplicato) {
      setErrorePopupAllenamenti(
        'Esiste già uno spazio identico per palestra, giorno e orario. Seleziona o modifica quello esistente invece di crearne un duplicato.'
      );
      return;
    }

    setSalvataggioSpazioInCorso(true);

    const etichettaAmbito = `intera stagione ${annoInizioStagioneTabellone}/${String(
      annoInizioStagioneTabellone + 1
    ).slice(-2)} (settembre–giugno)`;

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
      setMetaSpaziProgrammazione((prev) => {
        if (!prev[idAggiornato]) return prev;
        const aggiornata = { ...prev };
        delete aggiornata[idAggiornato];
        return aggiornata;
      });
      await registraEventoStorico('Modifica', {
        spazioId: idAggiornato,
        settimanaInizioIso: lunediApplicazione,
        settimanaFineIso:
          ambitoEffettivo === 'finoFineGiugno'
            ? lunediFineGiugno
            : undefined,
        ambito: ambitoEffettivo,
        palestraNome: nomePalestraPulito,
        giorno: giornoPulito,
        oraInizio: inizioPulito,
        oraFine: finePulito,
        doppioCampo: doppioCampoSpazio,
      });

      resettaFormSpazio();
      onSuccesso(
        `Spazio aggiornato in ${nomePalestraPulito} (${giornoPulito} ${inizioPulito}–${finePulito}) · ${etichettaAmbito}.`
      );
      await caricaAssegnazioniPalestreBollate();
      setAssegnazioneSceltaId(idAggiornato);
      setOraInizioAssociazione(inizioPulito);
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
    await registraEventoStorico('Inserimento', {
      spazioId: nuovoId,
      settimanaInizioIso: lunediApplicazione,
      settimanaFineIso:
        ambitoEffettivo === 'finoFineGiugno'
          ? lunediFineGiugno
          : undefined,
      ambito: ambitoEffettivo,
      palestraNome: nomePalestraPulito,
      giorno: giornoPulito,
      oraInizio: inizioPulito,
      oraFine: finePulito,
      doppioCampo: doppioCampoSpazio,
    });

    resettaFormSpazio();
    onSuccesso(
      `Spazio assegnato in ${nomePalestraPulito} (${giornoPulito} ${inizioPulito}–${finePulito}) · ${etichettaAmbito}.`
    );
    await caricaAssegnazioniPalestreBollate();
    setAssegnazioneSceltaId(nuovoId);
    setOraInizioAssociazione(inizioPulito);
  }

  async function gestisciToggleDoppioCampoSpazio(spazio: AssegnazioneSpazioPalestra) {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) {
      onErrore('Attendi il completamento dell’operazione in corso.');
      return;
    }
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

    const metaSp = metaSpaziProgrammazione[spazio.id];
    await registraEventoStorico('Doppio campo', {
      spazioId: spazio.id,
      settimanaInizioIso: metaSp?.settimanaInizioIso || lunediCorrenteGrigliaIso,
      settimanaFineIso: metaSp?.settimanaFineIso,
      ambito: metaSp?.ambito || 'finoFineGiugno',
      palestraNome: spazio.palestraNome,
      giorno: spazio.giorno,
      oraInizio: spazio.oraInizio,
      oraFine: spazio.oraFine,
      doppioCampo: nuovoValore,
    });

    await caricaAssegnazioniPalestreBollate();
  }

  async function gestisciEliminaSpazioPalestraBollate(idSpazio: string) {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) {
      onErrore('Attendi il completamento dell’operazione in corso.');
      return;
    }
    setErrorePopupAllenamenti('');
    const spazioEsistente = assegnazioniPalestre.find((s) => s.id === idSpazio);
    const metaSp = metaSpaziProgrammazione[idSpazio];

    const { error } = await supabase
      .from('Palestre_bollate')
      .delete()
      .eq('id', idSpazio);

    if (error) {
      setErrorePopupAllenamenti(`Errore rimozione spazio: ${error.message}`);
      return;
    }

    if (spazioEsistente) {
      await registraEventoStorico('Eliminazione', {
        spazioId: idSpazio,
        settimanaInizioIso: metaSp?.settimanaInizioIso || lunediCorrenteGrigliaIso,
        settimanaFineIso: metaSp?.settimanaFineIso,
        ambito: metaSp?.ambito || 'finoFineGiugno',
        palestraNome: spazioEsistente.palestraNome,
        giorno: spazioEsistente.giorno,
        oraInizio: spazioEsistente.oraInizio,
        oraFine: spazioEsistente.oraFine,
        doppioCampo: spazioEsistente.doppioCampo,
      });
    }

    setMetaSpaziProgrammazione((prev) => {
      const copia = { ...prev };
      delete copia[idSpazio];
      return copia;
    });

    if (spazioInModificaId === idSpazio) {
      resettaFormSpazio();
    }

    setAssociazioniAllenamenti((precedenti) =>
      precedenti.filter((item) => item.assegnazioneId !== idSpazio)
    );
    await caricaAssegnazioniPalestreBollate();
  }

  const gruppiSpaziDuplicati = useMemo(() => {
    const gruppi = new Map<string, AssegnazioneSpazioPalestra[]>();
    assegnazioniPalestre.forEach((spazio) => {
      const chiave = JSON.stringify([
        normalizzaTesto(spazio.palestraNome),
        normalizzaGiornoSettimana(spazio.giorno),
        estraiOrarioFlessibile(spazio.oraInizio),
        estraiOrarioFlessibile(spazio.oraFine),
        Boolean(spazio.doppioCampo),
        spazio.note.trim(),
      ]);
      const gruppo = gruppi.get(chiave) ?? [];
      gruppo.push(spazio);
      gruppi.set(chiave, gruppo);
    });

    return Array.from(gruppi.values())
      .filter((gruppo) => gruppo.length > 1)
      .map((gruppo) => {
        const ordinati = [...gruppo].sort((a, b) => a.id.localeCompare(b.id));
        return {
          idCanonico: ordinati[0].id,
          idsDuplicati: ordinati.slice(1).map((spazio) => spazio.id),
        };
      });
  }, [assegnazioniPalestre]);
  const totaleSpaziDuplicati = gruppiSpaziDuplicati.reduce(
    (totale, gruppo) => totale + gruppo.idsDuplicati.length,
    0
  );

  async function gestisciConsolidaSpaziDuplicati() {
    if (
      caricamentoAllenamenti ||
      operazioneSettimanaInCorso ||
      salvataggioSpazioInCorso ||
      salvataggioAssociazioneInCorso ||
      puliziaAssociazioniInCorso
    ) {
      onErrore('Attendi il completamento delle altre operazioni prima di consolidare gli spazi.');
      return;
    }

    if (totaleSpaziDuplicati === 0) {
      onSuccesso('Non sono presenti spazi identici da consolidare.');
      return;
    }

    const conferma = window.confirm(
      `Verranno accorpate ${totaleSpaziDuplicati} righe duplicate in ${gruppiSpaziDuplicati.length} spazi. Tutte le associazioni squadra-spazio resteranno intatte e verranno ricollegate al record mantenuto. Saranno accorpate solo righe con stessi palestra, giorno, orari, doppio campo e note. Continuare?`
    );
    if (!conferma) return;

    setErrorePopupAllenamenti('');
    onSuccesso('');
    setOperazioneSettimanaInCorso(true);

    const associazioniRimappate = new Map<string, string>();
    const spaziEliminati = new Set<string>();
    const aggiornaStatoLocale = () => {
      if (associazioniRimappate.size > 0) {
        setAssociazioniAllenamenti((precedenti) =>
          precedenti.map((associazione) => {
            const idCanonico = associazioniRimappate.get(
              associazione.assegnazioneId
            );
            return idCanonico
              ? { ...associazione, assegnazioneId: idCanonico }
              : associazione;
          })
        );
      }
      if (spaziEliminati.size > 0) {
        setAssegnazioniPalestre((precedenti) =>
          precedenti.filter((spazio) => !spaziEliminati.has(spazio.id))
        );
        setMetaSpaziProgrammazione((precedenti) => {
          const aggiornati = { ...precedenti };
          spaziEliminati.forEach((id) => delete aggiornati[id]);
          return aggiornati;
        });
      }
    };

    for (const gruppo of gruppiSpaziDuplicati) {
      for (let indice = 0; indice < gruppo.idsDuplicati.length; indice += 100) {
        const idsLotto = gruppo.idsDuplicati.slice(indice, indice + 100);
        const { error: erroreAggiornamento } = await supabase
          .from('allenamenti_teams')
          .update({ assegnazioneId: gruppo.idCanonico })
          .in('assegnazioneId', idsLotto)
          .select('id');

        if (erroreAggiornamento) {
          aggiornaStatoLocale();
          setOperazioneSettimanaInCorso(false);
          onErrore(
            `Consolidamento interrotto: impossibile ricollegare le associazioni allo spazio ${gruppo.idCanonico}: ${erroreAggiornamento.message}`
          );
          return;
        }

        const { data: associazioniResidue, error: erroreVerifica } =
          await supabase
            .from('allenamenti_teams')
            .select('id')
            .in('assegnazioneId', idsLotto);
        if (erroreVerifica) {
          aggiornaStatoLocale();
          setOperazioneSettimanaInCorso(false);
          onErrore(
            `Associazioni aggiornate, ma verifica non riuscita. Le righe palestra duplicate non sono state eliminate: ${erroreVerifica.message}`
          );
          return;
        }
        if ((associazioniResidue ?? []).length > 0) {
          aggiornaStatoLocale();
          setOperazioneSettimanaInCorso(false);
          onErrore(
            `Consolidamento interrotto: alcune associazioni fanno ancora riferimento a ${idsLotto.length} spazi duplicati. Nessuno di questi record palestra è stato eliminato.`
          );
          return;
        }

        idsLotto.forEach((id) =>
          associazioniRimappate.set(id, gruppo.idCanonico)
        );
      }
    }

    const tuttiGliIdsDuplicati = gruppiSpaziDuplicati.flatMap(
      (gruppo) => gruppo.idsDuplicati
    );
    for (let indice = 0; indice < tuttiGliIdsDuplicati.length; indice += 100) {
      const idsLotto = tuttiGliIdsDuplicati.slice(indice, indice + 100);
      const { data: righeEliminate, error: erroreEliminazione } = await supabase
        .from('Palestre_bollate')
        .delete()
        .in('id', idsLotto)
        .select('id');

      (righeEliminate ?? []).forEach((riga) =>
        spaziEliminati.add(String(riga.id))
      );
      if (erroreEliminazione) {
        aggiornaStatoLocale();
        setOperazioneSettimanaInCorso(false);
        onErrore(
          `Associazioni conservate e ricollegate, ma eliminazione interrotta dopo ${spaziEliminati.size} righe: ${erroreEliminazione.message}. Puoi ripetere il consolidamento.`
        );
        return;
      }
      if ((righeEliminate ?? []).length !== idsLotto.length) {
        aggiornaStatoLocale();
        setOperazioneSettimanaInCorso(false);
        onErrore(
          `Associazioni conservate e ricollegate, ma sono state eliminate ${spaziEliminati.size} righe su ${tuttiGliIdsDuplicati.length}. Puoi ripetere il consolidamento.`
        );
        return;
      }
    }

    aggiornaStatoLocale();
    setOperazioneSettimanaInCorso(false);
    onSuccesso(
      `Consolidamento completato: ${spaziEliminati.size} righe duplicate accorpate. Le associazioni e la loro validità sono state mantenute.`
    );
  }

  const assegnazioniAttivePerPeriodo = useMemo<AssegnazioneSpazioPalestra[]>(() => {
    if (modalitaPeriodo !== 'settimana' || !lunediCorrenteGrigliaIso) {
      return assegnazioniPalestre;
    }

    const spaziConAmbito = assegnazioniPalestre;
    const associazioniSettimana = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediCorrenteGrigliaIso,
      settimaneConMatriceApplicata
    );
    const spazioIdsAssociati = new Set(
      associazioniSettimana.map((associazione) => associazione.assegnazioneId)
    );

    const perChiaveSlot = new Map<
      string,
      { spazio: AssegnazioneSpazioPalestra; priorita: number; settimanaRif: string }
    >();

    spaziConAmbito.forEach((spazio) => {
      const meta = metaSpaziProgrammazione[spazio.id];
      const chiaveSlot = `${normalizzaTesto(spazio.palestraNome)}|${normalizzaGiornoSettimana(
        spazio.giorno
      )}|${spazio.oraInizio}|${spazio.oraFine}`;

      const priorita = !meta
        ? 1
        : meta.ambito === 'settimanaSingola'
        ? 4
        : meta.ambito === 'finoFineGiugno'
        ? 3
        : 2;
      const settimanaRif = meta?.settimanaInizioIso || '0000-00-00';

      const esistente = perChiaveSlot.get(chiaveSlot);
      if (!esistente) {
        perChiaveSlot.set(chiaveSlot, { spazio, priorita, settimanaRif });
      } else if (
        priorita > esistente.priorita ||
        (priorita === esistente.priorita && settimanaRif >= esistente.settimanaRif)
      ) {
        perChiaveSlot.set(chiaveSlot, { spazio, priorita, settimanaRif });
      }
    });

    const risultato = Array.from(perChiaveSlot.values()).map(
      (item) => item.spazio
    );
    const idsRisultato = new Set(risultato.map((spazio) => spazio.id));
    spaziConAmbito.forEach((spazio) => {
      if (
        spazioIdsAssociati.has(spazio.id) &&
        !idsRisultato.has(spazio.id)
      ) {
        risultato.push(spazio);
      }
    });

    return risultato;
  }, [
    assegnazioniPalestre,
    metaSpaziProgrammazione,
    associazioniAllenamenti,
    settimaneConMatriceApplicata,
    modalitaPeriodo,
    lunediCorrenteGrigliaIso,
  ]);

  function estraiVociMatriceDaSettimana(
    lunediIso: string
  ): VoceMatriceAllenamento[] {
    const associazioniSettimana = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediIso,
      settimaneConMatriceApplicata
    );
    const spaziAttivi = assegnazioniPalestre;
    const mappaSpazi = new Map(spaziAttivi.map((sp) => [sp.id, sp]));
    const voci: VoceMatriceAllenamento[] = [];

    associazioniSettimana.forEach((assoc) => {
      const spazio = mappaSpazi.get(assoc.assegnazioneId);
      if (!spazio) return;
      voci.push({
        palestraNome: spazio.palestraNome,
        giorno: normalizzaGiornoSettimana(spazio.giorno) || spazio.giorno,
        oraInizio: spazio.oraInizio,
        oraFine: spazio.oraFine,
        doppioCampo: Boolean(spazio.doppioCampo),
        noteSpazio: spazio.note,
        oraSlot: assoc.oraSlot,
        oraFineSlot: assoc.oraFineSlot,
        campo: assoc.campo === 2 ? 2 : 1,
        teamId: assoc.teamId,
        teamNome: assoc.teamNome,
        coloreTeam: ottieniColoreTeam(assoc.teamId, 0, assoc.teamNome),
        noteAllenamento: assoc.noteAllenamento,
      });
    });

    return voci;
  }

  function salvaSettimanaCorrenteInMatrice(nomeMatrice: string) {
    const nomeEffettivo = isMatriceStandard(nomeMatrice)
      ? MATRICE_STANDARD_NOME
      : nomeMatrice;
    const vociEstratte = estraiVociMatriceDaSettimana(lunediCorrenteGrigliaIso);
    const oraAdesso = new Date().toISOString();

    setMatriciSettimanali((prev) => ({
      ...prev,
      [nomeEffettivo]: {
        nome: nomeEffettivo,
        aggiornataIl: oraAdesso,
        voci: vociEstratte,
      },
    }));

    setMappaSettimaneMatrice((prev) => ({
      ...prev,
      [lunediCorrenteGrigliaIso]: nomeEffettivo,
    }));

    onSuccesso(
      `Salvata "${nomeEffettivo}" (${vociEstratte.length} allenamenti dalla settimana ${formattaIntervalloSettimanaBreve(
        lunediCorrenteGrigliaIso
      )}).`
    );
  }

  async function svuotaSettimanaTarget(
    lunediTargetIso: string,
    associazioniGiaEliminate: ReadonlySet<string> = new Set()
  ) {
    const associazioniDaEliminare = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediTargetIso,
      settimaneConMatriceApplicata
    ).filter(
      (assoc) => !associazioniGiaEliminate.has(assoc.id)
    );

    for (const assocItem of associazioniDaEliminare) {
      const { error } = await supabase
        .from('allenamenti_teams')
        .delete()
        .eq('id', assocItem.id);
      if (error) {
        onErrore(`Errore durante la cancellazione della settimana: ${error.message}`);
        return false;
      }
    }

    const idsAssocRimosse = new Set(associazioniDaEliminare.map((a) => a.id));
    setAssociazioniAllenamenti((prev) =>
      prev.filter((item) => !idsAssocRimosse.has(item.id))
    );

    return true;
  }

  async function gestisciCancellaSettimanaCompleta() {
    const lunediTarget = lunediCorrenteGrigliaIso;
    const conferma = window.confirm(
      `Vuoi cancellare tutti gli allenamenti della settimana ${formattaIntervalloSettimanaBreve(
        lunediTarget
      )}?`
    );
    if (!conferma) return;

    setOperazioneSettimanaInCorso(true);
    const ok = await svuotaSettimanaTarget(lunediTarget);
    setOperazioneSettimanaInCorso(false);

    if (ok) {
      setSettimaneConMatriceApplicata((prev) => ({
        ...prev,
        [lunediTarget]: true,
      }));
      onSuccesso(
        `Cancellati tutti gli allenamenti della settimana ${formattaIntervalloSettimanaBreve(
          lunediTarget
        )}.`
      );
    }
  }

  async function inserisciVociInSettimanaTarget(
    lunediDestinazioneIso: string,
    vociDaInserire: VoceMatriceAllenamento[],
    sovrascriviEsistenti: boolean,
    associazioniGiaEliminate: ReadonlySet<string> = new Set(),
    spaziAnnualiCondivisi?: Map<string, AssegnazioneSpazioPalestra>
  ): Promise<EsitoInserimentoMatrice> {
    if (sovrascriviEsistenti) {
      const svuotata = await svuotaSettimanaTarget(
        lunediDestinazioneIso,
        associazioniGiaEliminate
      );
      if (!svuotata) {
        return {
          inseriti: 0,
          errori: [
            `Impossibile svuotare la settimana ${formattaIntervalloSettimanaBreve(
              lunediDestinazioneIso
            )} prima dell'applicazione.`,
          ],
        };
      }
    }

    const mappaSpaziDest =
      spaziAnnualiCondivisi ??
      new Map<string, AssegnazioneSpazioPalestra>();
    if (!spaziAnnualiCondivisi) {
      assegnazioniPalestre
        .forEach((sp) => {
          const chiave = `${normalizzaTesto(sp.palestraNome)}|${normalizzaGiornoSettimana(
            sp.giorno
          )}|${sp.oraInizio}|${sp.oraFine}|${Boolean(sp.doppioCampo)}`;
          if (!mappaSpaziDest.has(chiave)) mappaSpaziDest.set(chiave, sp);
        });
    }

    const nuoviSpaziCreati: AssegnazioneSpazioPalestra[] = [];
    const nuoveAssociazioniCreate: AssociazioneAllenamentoTeam[] = [];
    const errori: string[] = [];

    for (let i = 0; i < vociDaInserire.length; i += 1) {
      const voce = vociDaInserire[i];
      const chiaveSlot = `${normalizzaTesto(voce.palestraNome)}|${normalizzaGiornoSettimana(
        voce.giorno
      )}|${voce.oraInizio}|${voce.oraFine}|${Boolean(voce.doppioCampo)}`;

      let spazioDest = mappaSpaziDest.get(chiaveSlot);
      if (!spazioDest) {
        const nuovoSpazioId = crypto.randomUUID();
        spazioDest = {
          id: nuovoSpazioId,
          palestraNome: voce.palestraNome,
          giorno: normalizzaGiornoSettimana(voce.giorno) || voce.giorno,
          oraInizio: voce.oraInizio,
          oraFine: voce.oraFine,
          doppioCampo: Boolean(voce.doppioCampo),
          note: voce.noteSpazio || '',
        };

        const { error: errSp } = await supabase.from('Palestre_bollate').insert([
          {
            id: spazioDest.id,
            palestra: spazioDest.palestraNome,
            giorno: spazioDest.giorno,
            oraInizio: spazioDest.oraInizio,
            oraFine: spazioDest.oraFine,
            doppioCampo: spazioDest.doppioCampo,
            note: spazioDest.note || null,
          },
        ]);

        if (errSp) {
          errori.push(`Errore creazione spazio ${voce.palestraNome}: ${errSp.message}`);
          continue;
        }
        mappaSpaziDest.set(chiaveSlot, spazioDest);
        nuoviSpaziCreati.push(spazioDest);
      }

      if (!spazioDest) continue;

      const squadraMatch =
        listaSquadre.find((s) => s.id === voce.teamId) ??
        listaSquadre.find(
          (s) => normalizzaTesto(s.name) === normalizzaTesto(voce.teamNome)
        );
      const teamIdEffettivo = squadraMatch?.id ?? voce.teamId;
      const teamNomeEffettivo = squadraMatch?.name ?? voce.teamNome;
      if (!teamNomeEffettivo) continue;

      const idAssocNuovo = `assoc-mat-${lunediDestinazioneIso.replace(
        /-/g,
        ''
      )}-${i}-${voce.oraSlot.replace(':', '')}-c${voce.campo}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

      const coloreEffettivo = ottieniColoreTeam(
        teamIdEffettivo,
        i,
        teamNomeEffettivo
      );

      const { error: errAssoc } = await supabase.from('allenamenti_teams').insert([
        {
          id: idAssocNuovo,
          assegnazioneId: spazioDest.id,
          teamId: teamIdEffettivo || null,
          teamNome: teamNomeEffettivo,
          colorePastello: coloreEffettivo,
          note: voce.noteAllenamento || null,
          campo: voce.campo,
          oraSlot: voce.oraSlot,
          oraFineSlot: voce.oraFineSlot || null,
          validitaDa: lunediDestinazioneIso,
          validitaA: lunediDestinazioneIso,
        },
      ]);

      if (errAssoc) {
        const dettagliErrore = [
          errAssoc.message,
          errAssoc.details,
          errAssoc.hint,
        ]
          .filter(Boolean)
          .join(' — ');
        errori.push(
          `Errore applicazione allenamento ${teamNomeEffettivo} (voce matrice ${
            i + 1
          }, spazio ${spazioDest.palestraNome} · ${spazioDest.giorno}, ${voce.oraSlot}, campo ${
            voce.campo
          }, teamId ${teamIdEffettivo}, settimana ${lunediDestinazioneIso}): ${dettagliErrore}`
        );
        continue;
      }
      nuoveAssociazioniCreate.push({
        id: idAssocNuovo,
        assegnazioneId: spazioDest.id,
        validitaDa: lunediDestinazioneIso,
        validitaA: lunediDestinazioneIso,
        oraSlot: voce.oraSlot,
        oraFineSlot: voce.oraFineSlot,
        teamId: teamIdEffettivo,
        teamNome: teamNomeEffettivo,
        campo: voce.campo,
        coloreTeam: coloreEffettivo,
        noteAllenamento: voce.noteAllenamento || '',
      });
    }

    if (nuoviSpaziCreati.length > 0) {
      setAssegnazioniPalestre((prev) => [...prev, ...nuoviSpaziCreati]);
    }

    if (nuoveAssociazioniCreate.length > 0) {
      setAssociazioniAllenamenti((prev) => [...prev, ...nuoveAssociazioniCreate]);
    }

    return { inseriti: nuoveAssociazioniCreate.length, errori };
  }

  async function gestisciDuplicaSettimana() {
    const origineIso =
      calcolaIntervalloSettimanaSicuro(settimanaOrigineDuplicaIso).inizioIso ||
      lunediCorrenteGrigliaIso;
    const destinazioneIso =
      calcolaIntervalloSettimanaSicuro(settimanaDestinazioneDuplicaIso).inizioIso ||
      spostaDataIsoGiorni(origineIso, 7);

    if (origineIso === destinazioneIso) {
      onErrore('Scegli una settimana di destinazione diversa da quella di origine.');
      return;
    }

    const vociOrigine = estraiVociMatriceDaSettimana(origineIso);
    if (vociOrigine.length === 0) {
      onErrore(
        `Nessun allenamento trovato nella settimana di origine (${formattaIntervalloSettimanaBreve(
          origineIso
        )}).`
      );
      return;
    }

    if (!(await verificaSchemaValiditaAssociazioni())) return;

    setOperazioneSettimanaInCorso(true);
    const esito = await inserisciVociInSettimanaTarget(
      destinazioneIso,
      vociOrigine,
      sovrascriviDestinazioneDuplica
    );
    setOperazioneSettimanaInCorso(false);

    if (esito.inseriti > 0) {
      setModalitaPeriodo('settimana');
      setSettimanaRiferimentoIso(destinazioneIso);
      if (esito.errori.length > 0) {
        onErrore(
          `Duplicazione parziale: inseriti ${esito.inseriti} allenamenti. ${esito.errori[0]}`
        );
      } else {
        onSuccesso(
          `Duplicati ${esito.inseriti} allenamenti da ${formattaIntervalloSettimanaBreve(
            origineIso
          )} a ${formattaIntervalloSettimanaBreve(destinazioneIso)}.`
        );
      }
    } else if (esito.errori.length > 0) {
      onErrore(esito.errori[0]);
    } else {
      onErrore('Nessun allenamento è stato inserito nella settimana di destinazione.');
    }
  }

  async function gestisciApplicaMatriceASettimana(nomeMatrice: string) {
    const matrice = matriciSettimanali[nomeMatrice];
    if (!matrice || matrice.voci.length === 0) {
      onErrore(
        `La matrice "${nomeMatrice}" è ancora vuota: prima salvala da una settimana oppure usa "Duplica settimana".`
      );
      return;
    }

    if (!(await verificaSchemaValiditaAssociazioni())) return;

    setOperazioneSettimanaInCorso(true);
    const esito = await inserisciVociInSettimanaTarget(
      lunediCorrenteGrigliaIso,
      matrice.voci,
      true
    );
    setOperazioneSettimanaInCorso(false);

    if (esito.inseriti > 0) {
      setSettimaneConMatriceApplicata((prev) => ({
        ...prev,
        [lunediCorrenteGrigliaIso]: true,
      }));
      setMappaSettimaneMatrice((prev) => ({
        ...prev,
        [lunediCorrenteGrigliaIso]: nomeMatrice,
      }));
      if (esito.errori.length > 0) {
        onErrore(
          `Applicazione parziale di "${nomeMatrice}": inseriti ${esito.inseriti} allenamenti. ${esito.errori[0]}`
        );
      } else {
        onSuccesso(
          `Applicata "${nomeMatrice}" (${esito.inseriti} allenamenti) alla settimana ${formattaIntervalloSettimanaBreve(
            lunediCorrenteGrigliaIso
          )}.`
        );
      }
    } else if (esito.errori.length > 0) {
      onErrore(esito.errori[0]);
    } else {
      onErrore(`Nessun allenamento inserito per "${nomeMatrice}".`);
    }
  }

  async function applicaMatriceSuSettimane(
    nomeMatrice: string,
    elencoLunedi: string[],
    descrizionePeriodo: string,
    sostituisciAssociazioniVisibili: boolean
  ) {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) return;

    if (caricamentoAllenamenti) {
      onErrore('Attendi il completamento del caricamento prima di applicare la matrice.');
      return;
    }

    const matrice = matriciSettimanali[nomeMatrice];
    if (!matrice || matrice.voci.length === 0) {
      onErrore(
        `La matrice "${nomeMatrice}" è vuota: prima salvala da una settimana con allenamenti.`
      );
      return;
    }

    if (elencoLunedi.length === 0) {
      onErrore('Nessuna settimana valida trovata nel periodo selezionato.');
      return;
    }

    if (!(await verificaSchemaValiditaAssociazioni())) return;

    const dettaglioSostituzione = sostituisciAssociazioniVisibili
      ? 'Le associazioni team-spazio nel periodo verranno sostituite; gli spazi palestra annuali e le matrici salvate resteranno invariati.'
      : 'Le associazioni team-spazio delle settimane di destinazione verranno sostituite.';
    const conferma = window.confirm(
      `ATTENZIONE: "${nomeMatrice}" verrà applicata in ${elencoLunedi.length} settimane (${descrizionePeriodo}). ${dettaglioSostituzione} Continuare?`
    );
    if (!conferma) return;

    const idsAssociazioniDaSostituire = new Set<string>();
    if (sostituisciAssociazioniVisibili) {
      elencoLunedi.forEach((lunediIso) => {
        associazioniVisibiliNellaSettimana(
          associazioniAllenamenti,
          lunediIso,
          settimaneConMatriceApplicata
        ).forEach((associazione) =>
          idsAssociazioniDaSostituire.add(associazione.id)
        );
      });
    }

    setOperazioneSettimanaInCorso(true);
    const idsEliminate = new Set<string>();
    const idsDaEliminare = Array.from(idsAssociazioniDaSostituire);
    for (let indice = 0; indice < idsDaEliminare.length; indice += 100) {
      const idsLotto = idsDaEliminare.slice(indice, indice + 100);
      const { data, error } = await supabase
        .from('allenamenti_teams')
        .delete()
        .in('id', idsLotto)
        .select('id');

      if (error) {
        setAssociazioniAllenamenti((prev) =>
          prev.filter((associazione) => !idsEliminate.has(associazione.id))
        );
        setOperazioneSettimanaInCorso(false);
        onErrore(
          `Errore sostituzione allenamenti dopo ${idsEliminate.size} eliminazioni: ${error.message}`
        );
        return;
      }

      (data ?? []).forEach((riga) => idsEliminate.add(String(riga.id)));
      if ((data ?? []).length !== idsLotto.length) {
        setAssociazioniAllenamenti((prev) =>
          prev.filter((associazione) => !idsEliminate.has(associazione.id))
        );
        setOperazioneSettimanaInCorso(false);
        onErrore(
          `Sostituzione interrotta: cancellate ${idsEliminate.size} associazioni su ${idsAssociazioniDaSostituire.size}. Nessuna matrice è stata applicata.`
        );
        return;
      }
    }
    setAssociazioniAllenamenti((prev) =>
      prev.filter((associazione) => !idsEliminate.has(associazione.id))
    );

    let totaleInseriti = 0;
    const settimaneApplicate = new Set<string>();
    const erroriApplicazione: string[] = [];
    const spaziAnnualiCondivisi = new Map<
      string,
      AssegnazioneSpazioPalestra
    >();
    assegnazioniPalestre.forEach((spazio) => {
      const chiave = `${normalizzaTesto(spazio.palestraNome)}|${normalizzaGiornoSettimana(
        spazio.giorno
      )}|${spazio.oraInizio}|${spazio.oraFine}|${Boolean(spazio.doppioCampo)}`;
      if (!spaziAnnualiCondivisi.has(chiave)) {
        spaziAnnualiCondivisi.set(chiave, spazio);
      }
    });
    for (const lunediSett of elencoLunedi) {
      const esito = await inserisciVociInSettimanaTarget(
        lunediSett,
        matrice.voci,
        true,
        idsEliminate,
        spaziAnnualiCondivisi
      );
      totaleInseriti += esito.inseriti;
      if (esito.inseriti > 0) settimaneApplicate.add(lunediSett);
      if (esito.errori.length > 0) {
        erroriApplicazione.push(
          `${formattaIntervalloSettimanaBreve(lunediSett)}: ${esito.errori[0]}`
        );
      }
    }

    if (settimaneApplicate.size === 0) {
      setOperazioneSettimanaInCorso(false);
      onErrore(
        erroriApplicazione[0] ??
          'Nessun allenamento è stato inserito nelle settimane selezionate.'
      );
      return;
    }

    setMappaSettimaneMatrice((prev) => {
      const aggiornata = { ...prev };
      settimaneApplicate.forEach((lIso) => {
        aggiornata[lIso] = nomeMatrice;
      });
      return aggiornata;
    });
    setSettimaneConMatriceApplicata((prev) => {
      const aggiornate = { ...prev };
      settimaneApplicate.forEach((lIso) => {
        aggiornate[lIso] = true;
      });
      return aggiornate;
    });

    setOperazioneSettimanaInCorso(false);
    if (
      erroriApplicazione.length > 0 ||
      settimaneApplicate.size !== elencoLunedi.length
    ) {
      onErrore(
        `Applicazione parziale di "${nomeMatrice}": ${totaleInseriti} inserimenti in ${settimaneApplicate.size} settimane su ${elencoLunedi.length}. ${
          erroriApplicazione[0] ?? 'Alcune settimane non hanno ricevuto allenamenti.'
        }`
      );
    } else {
      onSuccesso(
        `Applicata "${nomeMatrice}" su ${settimaneApplicate.size} settimane (${descrizionePeriodo}, ${totaleInseriti} inserimenti totali).`
      );
    }
  }

  async function gestisciApplicaMatriceFinoFineGiugno(nomeMatrice: string) {
    const fineGiugnoInfo = calcolaUltimaSettimanaGiugnoSportivo(
      lunediCorrenteGrigliaIso
    );
    const elencoLunedi = elencaLunediFinoFineGiugno(
      lunediCorrenteGrigliaIso,
      fineGiugnoInfo.lunediFineGiugnoIso
    );

    await applicaMatriceSuSettimane(
      nomeMatrice,
      elencoLunedi,
      `dal ${formattaIntervalloSettimanaBreve(
        lunediCorrenteGrigliaIso
      )} fino a fine giugno`,
      false
    );
  }

  async function gestisciApplicaMatriceAnnoSportivo(nomeMatrice: string) {
    const lunediInizioStagione = calcolaIntervalloSettimanaSicuro(
      `${annoInizioStagioneTabellone}-09-01`
    ).inizioIso;
    const fineGiugnoInfo =
      calcolaUltimaSettimanaGiugnoSportivo(lunediInizioStagione);
    const elencoLunedi = elencaLunediFinoFineGiugno(
      lunediInizioStagione,
      fineGiugnoInfo.lunediFineGiugnoIso
    );

    await applicaMatriceSuSettimane(
      nomeMatrice,
      elencoLunedi,
      `intero anno sportivo ${annoInizioStagioneTabellone}/${String(
        annoInizioStagioneTabellone + 1
      ).slice(-2)} (settembre–giugno)`,
      true
    );
  }
  const assegnazioneSelezionataObj = useMemo(
    () => assegnazioniPalestre.find((item) => item.id === assegnazioneSceltaId) ?? null,
    [assegnazioniPalestre, assegnazioneSceltaId]
  );

  const calcoloAnteprimaAssociazione = useMemo(() => {
    const inizioPulito = estraiOrarioFlessibile(oraInizioAssociazione);
    const inizioValido = orarioHhMmValido(inizioPulito);
    const startMin = inizioValido ? orarioInMinuti(inizioPulito) : Number.NaN;
    const durataMin = durataInMinutiDaValore(durataAssociazioneOre);
    const endMin = !Number.isNaN(startMin) ? startMin + durataMin : Number.NaN;
    const oraFineCalcolata = !Number.isNaN(endMin) ? minutiInOrario(endMin) : '--:--';

    const campoEffettivo: 1 | 2 = assegnazioneSelezionataObj?.doppioCampo
      ? campoAssociazione
      : 1;

    const intervalloSettTarget = calcolaIntervalloSettimanaSicuro(
      settimanaRiferimentoAssociazioneIso || lunediCorrenteGrigliaIso
    );
    const lunediTargetIso = intervalloSettTarget.valida
      ? intervalloSettTarget.inizioIso
      : lunediCorrenteGrigliaIso;
    const associazioniVisibiliTarget = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediTargetIso,
      settimaneConMatriceApplicata
    );

    let eccedePalestra = false;
    let messaggioEccedePalestra = '';

    if (assegnazioneSelezionataObj && inizioValido && !Number.isNaN(endMin)) {
      const spazioStartMin = orarioInMinuti(assegnazioneSelezionataObj.oraInizio);
      const spazioEndMin = orarioInMinuti(assegnazioneSelezionataObj.oraFine);

      if (!Number.isNaN(spazioStartMin) && !Number.isNaN(spazioEndMin)) {
        if (startMin < spazioStartMin || endMin > spazioEndMin) {
          eccedePalestra = true;
          messaggioEccedePalestra = `L'allenamento (${inizioPulito}–${oraFineCalcolata}) eccede l'orario assegnato alla palestra ${assegnazioneSelezionataObj.palestraNome} (${assegnazioneSelezionataObj.oraInizio}–${assegnazioneSelezionataObj.oraFine}).`;
        }
      }
    }

    const conflittiSquadre: string[] = [];
    const conflittiSettimanaDettagliati: ConflittoAllenamentoSettimana[] = [];

    if (assegnazioneSelezionataObj && inizioValido && !Number.isNaN(endMin)) {
      const spaziStessoGiornoPalestra = assegnazioniPalestre.filter(
        (sp) =>
          normalizzaGiornoSettimana(sp.giorno) ===
            normalizzaGiornoSettimana(assegnazioneSelezionataObj.giorno) &&
          normalizzaTesto(sp.palestraNome) ===
            normalizzaTesto(assegnazioneSelezionataObj.palestraNome)
      );
      const idsSpaziCorrelati = new Set(spaziStessoGiornoPalestra.map((s) => s.id));
      idsSpaziCorrelati.add(assegnazioneSelezionataObj.id);

      const squadraSelezionataObj = listaSquadre.find(
        (sq) => sq.id === teamAssociazioneId
      );
      const nomeSquadraCorrenteNorm = squadraSelezionataObj
        ? normalizzaTesto(squadraSelezionataObj.name)
        : '';

      const elementoInModifica = associazioneInModificaId
        ? associazioniVisibiliTarget.find(
            (item) => item.id === associazioneInModificaId
          )
        : undefined;

      const idsModificaCorrelati = new Set<string>();
      if (elementoInModifica) {
        idsModificaCorrelati.add(elementoInModifica.id);
        associazioniVisibiliTarget.forEach((alt) => {
          if (alt.assegnazioneId !== elementoInModifica.assegnazioneId) return;
          if ((alt.campo === 2 ? 2 : 1) !== (elementoInModifica.campo === 2 ? 2 : 1)) {
            return;
          }
          const stessaSq =
            (elementoInModifica.teamId && alt.teamId === elementoInModifica.teamId) ||
            (elementoInModifica.teamNome &&
              normalizzaTesto(alt.teamNome) ===
                normalizzaTesto(elementoInModifica.teamNome));
          if (stessaSq) {
            idsModificaCorrelati.add(alt.id);
          }
        });
      }

      const righeSovrapposte: {
        assoc: AssociazioneAllenamentoTeam;
        spazioAltra: AssegnazioneSpazioPalestra;
        campoAltra: 1 | 2;
        altraDoppioCampo: boolean;
        altraStartMin: number;
        altraEndMin: number;
        altraFineStr: string;
      }[] = [];

      associazioniVisibiliTarget.forEach((altraAssoc) => {
        if (idsModificaCorrelati.has(altraAssoc.id)) return;
        if (!idsSpaziCorrelati.has(altraAssoc.assegnazioneId)) return;

        const spazioAltra = assegnazioniPalestre.find(
          (s) => s.id === altraAssoc.assegnazioneId
        );
        if (!spazioAltra) return;

        const isStessaSquadra =
          (teamAssociazioneId && altraAssoc.teamId === teamAssociazioneId) ||
          (nomeSquadraCorrenteNorm &&
            normalizzaTesto(altraAssoc.teamNome) === nomeSquadraCorrenteNorm);

        if (isStessaSquadra) return;

        const campoAltra: 1 | 2 = spazioAltra.doppioCampo
          ? altraAssoc.campo === 2
            ? 2
            : 1
          : 1;
        const altraDoppioCampo = Boolean(spazioAltra.doppioCampo);
        const correnteDoppioCampo = Boolean(assegnazioneSelezionataObj.doppioCampo);

        const stessoCampoCoinvolto =
          !altraDoppioCampo || !correnteDoppioCampo || campoAltra === campoEffettivo;

        if (!stessoCampoCoinvolto) return;

        const altraStartMin = orarioInMinuti(altraAssoc.oraSlot);
        const altraFineStr =
          altraAssoc.oraFineSlot ||
          calcolaFineSlotDefault(altraAssoc.oraSlot, spazioAltra);
        const altraEndMin = orarioInMinuti(altraFineStr);

        if (Number.isNaN(altraStartMin) || Number.isNaN(altraEndMin)) return;

        const siAccavalla = startMin < altraEndMin && endMin > altraStartMin;
        if (siAccavalla) {
          righeSovrapposte.push({
            assoc: altraAssoc,
            spazioAltra,
            campoAltra,
            altraDoppioCampo,
            altraStartMin,
            altraEndMin,
            altraFineStr,
          });

          const etichettaCampoAltra = altraDoppioCampo
            ? ` · Campo ${campoAltra}`
            : ' · Campo unico';
          const descrizione = `${altraAssoc.teamNome || 'Altra squadra'} (${
            altraAssoc.oraSlot
          }–${altraFineStr}${etichettaCampoAltra})`;
          if (!conflittiSquadre.includes(descrizione)) {
            conflittiSquadre.push(descrizione);
          }
        }
      });

      const gruppiConflitto = new Map<string, typeof righeSovrapposte>();
      righeSovrapposte.forEach((item) => {
        const chiaveGruppo = `${normalizzaTesto(
          item.assoc.teamId || item.assoc.teamNome
        )}|${item.spazioAltra.id}|${item.campoAltra}`;
        const elenco = gruppiConflitto.get(chiaveGruppo) ?? [];
        elenco.push(item);
        gruppiConflitto.set(chiaveGruppo, elenco);
      });

      gruppiConflitto.forEach((elementiGruppo) => {
        const ordinati = [...elementiGruppo].sort(
          (a, b) => a.altraStartMin - b.altraStartMin
        );
        const primo = ordinati[0];
        const ultimo = ordinati[ordinati.length - 1];
        const metaAltra = metaSpaziProgrammazione[primo.spazioAltra.id];
        const settConflitto = metaAltra?.settimanaInizioIso || lunediTargetIso;

        conflittiSettimanaDettagliati.push({
          idsAssociazione: ordinati.map((o) => o.assoc.id),
          teamNome: primo.assoc.teamNome || 'Altra squadra',
          giorno: primo.spazioAltra.giorno,
          palestraNome: primo.spazioAltra.palestraNome,
          campoLabel: primo.altraDoppioCampo
            ? `Campo ${primo.campoAltra}`
            : 'Campo unico',
          oraInizio: primo.assoc.oraSlot,
          oraFine: ultimo.altraFineStr,
          settimanaLabel: formattaIntervalloSettimanaBreve(settConflitto),
        });
      });
    }

    const messaggioAccavallamento =
      conflittiSquadre.length > 0
        ? `Nella settimana ${formattaIntervalloSettimanaBreve(
            lunediTargetIso
          )}, l'allenamento (${inizioPulito}–${oraFineCalcolata}) si sovrappone a: ${conflittiSquadre.join(
            ', '
          )}.`
        : '';

    return {
      inizioPulito,
      inizioValido,
      startMin,
      endMin,
      oraFineCalcolata,
      campoEffettivo,
      lunediTargetIso,
      eccedePalestra,
      messaggioEccedePalestra,
      haAccavallamento: conflittiSquadre.length > 0,
      messaggioAccavallamento,
      conflittiSettimanaDettagliati,
      haAvviso: eccedePalestra || conflittiSquadre.length > 0,
    };
  }, [
    oraInizioAssociazione,
    durataAssociazioneOre,
    assegnazioneSelezionataObj,
    assegnazioniPalestre,
    metaSpaziProgrammazione,
    settimanaRiferimentoAssociazioneIso,
    lunediCorrenteGrigliaIso,
    campoAssociazione,
    teamAssociazioneId,
    listaSquadre,
    associazioneInModificaId,
    associazioniAllenamenti,
    settimaneConMatriceApplicata,
  ]);

  async function eliminaAssociazioniInConflitto(idsDaEliminare: string[]): Promise<boolean> {
    const unici = Array.from(new Set(idsDaEliminare.filter(Boolean)));
    if (unici.length === 0) return true;

    for (const idItem of unici) {
      const { error } = await supabase
        .from('allenamenti_teams')
        .delete()
        .eq('id', idItem);

      if (error) {
        const msg = `Errore cancellazione allenamento in conflitto: ${error.message}`;
        setErrorePopupAllenamenti(msg);
        onErrore(msg);
        return false;
      }
    }

    setAssociazioniAllenamenti((prev) =>
      prev.filter((item) => !unici.includes(item.id))
    );
    return true;
  }

  async function gestisciPulisciAssociazioniTeam() {
    if (caricamentoAllenamenti) {
      const msg = 'Attendi il completamento del caricamento prima di pulire le associazioni.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    if (
      operazioneSettimanaInCorso ||
      salvataggioAssociazioneInCorso ||
      puliziaAssociazioniInCorso
    ) {
      return;
    }

    setErrorePopupAllenamenti('');
    onSuccesso('');
    setPuliziaAssociazioniInCorso(true);
    setOperazioneSettimanaInCorso(true);
    const { count: conteggio, error: erroreConteggio } = await supabase
      .from('allenamenti_teams')
      .select('id', { count: 'exact', head: true });

    if (erroreConteggio) {
      setPuliziaAssociazioniInCorso(false);
      setOperazioneSettimanaInCorso(false);
      onErrore(`Impossibile contare le associazioni: ${erroreConteggio.message}`);
      return;
    }

    const numeroAssociazioni = conteggio ?? 0;
    if (numeroAssociazioni === 0) {
      setAssociazioniAllenamenti([]);
      setAssociazioneInModificaId(null);
      setNoteAssociazioneTeam('');
      setAmbitoAssociazione('finoFineGiugno');
      setPuliziaAssociazioniInCorso(false);
      setOperazioneSettimanaInCorso(false);
      onSuccesso('Non ci sono associazioni squadra-spazio da cancellare.');
      return;
    }

    const conferma = window.confirm(
      `ATTENZIONE: verranno cancellate definitivamente tutte le ${numeroAssociazioni} associazioni squadra-spazio dal database. Gli spazi palestra e le matrici salvate resteranno invariati. Continuare?`
    );
    if (!conferma) {
      setPuliziaAssociazioniInCorso(false);
      setOperazioneSettimanaInCorso(false);
      return;
    }

    const { data: righeEliminate, error: erroreEliminazione } = await supabase
      .from('allenamenti_teams')
      .delete()
      .not('id', 'is', null)
      .select('id');

    if (erroreEliminazione) {
      setPuliziaAssociazioniInCorso(false);
      setOperazioneSettimanaInCorso(false);
      onErrore(
        `Errore durante la pulizia delle associazioni: ${erroreEliminazione.message}`
      );
      return;
    }

    const idsEliminate = new Set(
      (righeEliminate ?? []).map((riga) => String(riga.id))
    );
    setAssociazioniAllenamenti((prev) =>
      prev.filter((associazione) => !idsEliminate.has(associazione.id))
    );

    const { count: associazioniRimaste, error: erroreVerifica } = await supabase
      .from('allenamenti_teams')
      .select('id', { count: 'exact', head: true });

    setPuliziaAssociazioniInCorso(false);
    setOperazioneSettimanaInCorso(false);
    if (erroreVerifica) {
      onErrore(
        `Pulizia eseguita ma verifica non riuscita: ${erroreVerifica.message}`
      );
      return;
    }

    if ((associazioniRimaste ?? 0) > 0) {
      onErrore(
        `Pulizia parziale: restano ${associazioniRimaste} associazioni nel database.`
      );
      return;
    }

    setAssociazioniAllenamenti([]);
    setAssociazioneInModificaId(null);
    setNoteAssociazioneTeam('');
    setAmbitoAssociazione('finoFineGiugno');
    onSuccesso(
      `Cancellate ${numeroAssociazioni} associazioni squadra-spazio. Gli spazi palestra e le matrici sono rimasti invariati.`
    );
  }

  async function gestisciCancellaConflittiEInserisciNuovo() {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) return;

    if (calcoloAnteprimaAssociazione.conflittiSettimanaDettagliati.length === 0) {
      return;
    }

    setRimozioneConflittoInCorso(true);
    setErrorePopupAllenamenti('');

    const tuttiIdsConflitto = calcoloAnteprimaAssociazione.conflittiSettimanaDettagliati.flatMap(
      (c) => c.idsAssociazione
    );
    const rimosso = await eliminaAssociazioniInConflitto(tuttiIdsConflitto);

    if (!rimosso) {
      setRimozioneConflittoInCorso(false);
      return;
    }

    onSuccesso(
      `Allenamento in sovrapposizione rimosso (${formattaIntervalloSettimanaBreve(
        calcoloAnteprimaAssociazione.lunediTargetIso
      )}). Procedo con il salvataggio del nuovo allenamento...`
    );

    const salvato = await eseguiSalvataggioAssociazioneTeam(true);
    setRimozioneConflittoInCorso(false);
    if (salvato) {
      setErrorePopupAllenamenti('');
    }
  }

  async function eseguiSalvataggioAssociazioneTeam(
    forzaSovrapposizione = false
  ): Promise<boolean> {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) {
      const msg = 'Attendi il completamento dell’operazione in corso.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }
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
      return false;
    }

    const inizioPulito = estraiOrarioFlessibile(oraInizioAssociazione);
    if (!orarioHhMmValido(inizioPulito)) {
      const msg = "Inserisci un'ora di inizio valida nel formato hh:mm (es. 18:00).";
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    const startMin = orarioInMinuti(inizioPulito);
    const durataMin = durataInMinutiDaValore(durataAssociazioneOre);
    const endMin = startMin + durataMin;
    const fineOraEffettiva = minutiInOrario(endMin);

    if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin <= startMin) {
      const msg = 'Impossibile calcolare un intervallo orario valido per la durata scelta.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    if (calcoloAnteprimaAssociazione.eccedePalestra) {
      const msg = calcoloAnteprimaAssociazione.messaggioEccedePalestra;
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    if (
      calcoloAnteprimaAssociazione.haAccavallamento &&
      !forzaSovrapposizione
    ) {
      const msg = calcoloAnteprimaAssociazione.messaggioAccavallamento;
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    if (!squadraScelta) {
      const msg = 'Seleziona una squadra valida.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    const teamUuid = normalizzaUuidNullable(squadraScelta.id);

    if (!teamUuid) {
      const msg =
        'Impossibile salvare su allenamenti_teams: teamId non è un UUID valido.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    const settimanaTargetIso = calcoloAnteprimaAssociazione.lunediTargetIso;
    const settimanaFineAmbitoIso =
      ambitoAssociazione === 'finoFineGiugno'
        ? calcolaUltimaSettimanaGiugnoSportivo(settimanaTargetIso)
            .lunediFineGiugnoIso
        : settimanaTargetIso;

    const stessaDisponibilita = (spazio: AssegnazioneSpazioPalestra) =>
      normalizzaTesto(spazio.palestraNome) ===
        normalizzaTesto(assegnazioneScelta.palestraNome) &&
      normalizzaGiornoSettimana(spazio.giorno) ===
        normalizzaGiornoSettimana(assegnazioneScelta.giorno) &&
      estraiOrarioFlessibile(spazio.oraInizio) ===
        estraiOrarioFlessibile(assegnazioneScelta.oraInizio) &&
      estraiOrarioFlessibile(spazio.oraFine) ===
        estraiOrarioFlessibile(assegnazioneScelta.oraFine) &&
      Boolean(spazio.doppioCampo) === Boolean(assegnazioneScelta.doppioCampo);

    const spaziConDisponibilitaIdentica = assegnazioniPalestre.filter(
      stessaDisponibilita
    );
    const spazioPerAssociazione =
      spaziConDisponibilitaIdentica.find(
        (spazio) => !spazioGeneratoDaMatrice(spazio.id)
      ) ??
      spaziConDisponibilitaIdentica[0] ??
      assegnazioneScelta;

    const assegnazioneUuid = normalizzaUuidNullable(spazioPerAssociazione.id);
    if (!assegnazioneUuid) {
      setSalvataggioAssociazioneInCorso(false);
      const msg =
        'Impossibile salvare su allenamenti_teams: assegnazioneId non è un UUID valido.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    const campoEffettivo: 1 | 2 = spazioPerAssociazione.doppioCampo
      ? campoAssociazione
      : 1;
    const coloreEffettivo = ottieniColoreTeam(
      squadraScelta.id,
      0,
      squadraScelta.name
    );

    if (!(await verificaSchemaValiditaAssociazioni())) return false;

    setSalvataggioAssociazioneInCorso(true);

    const slotsSpazio = estraiSlotOrariSpazio(spazioPerAssociazione);
    const slotCoperti = slotsSpazio.filter((sl) => {
      const slStart = orarioInMinuti(sl.oraInizioSlot);
      const slEnd = orarioInMinuti(sl.oraFineSlot);
      if (Number.isNaN(slStart) || Number.isNaN(slEnd)) return false;
      return startMin < slEnd && endMin > slStart;
    });

    const elementoInModifica = associazioneInModificaId
      ? associazioniAllenamenti.find((item) => item.id === associazioneInModificaId)
      : undefined;
    const prefissoIdAmbito =
      ambitoAssociazione === 'settimanaSingola'
        ? `assoc-scope-week-${settimanaTargetIso.replace(/-/g, '')}`
        : `assoc-scope-range-${settimanaTargetIso.replace(
            /-/g,
            ''
          )}-${settimanaFineAmbitoIso.replace(/-/g, '')}`;
    const creaIdSegmento = (ora: string, indice: number) =>
      `${prefissoIdAmbito}-${indice}-${ora.replace(
        ':',
        ''
      )}-c${campoEffettivo}-${crypto.randomUUID()}`;

    const segmentiDaSalvare: {
      oraSlot: string;
      oraFineSlot: string;
      idSegmento: string;
    }[] =
      slotCoperti.length > 0
        ? slotCoperti.map((sl, indice) => {
            const slStart = Math.max(startMin, orarioInMinuti(sl.oraInizioSlot));
            const slEnd = Math.min(endMin, orarioInMinuti(sl.oraFineSlot));
            const oraInizioSeg = minutiInOrario(slStart);
            const oraFineSeg = minutiInOrario(slEnd);
            return {
              oraSlot: oraInizioSeg,
              oraFineSlot: oraFineSeg,
              idSegmento: creaIdSegmento(oraInizioSeg, indice),
            };
          })
        : [
            {
              oraSlot: inizioPulito,
              oraFineSlot: fineOraEffettiva,
              idSegmento: creaIdSegmento(inizioPulito, 0),
            },
          ];

    const idsAssociazioniVisibiliTarget = new Set(
      associazioniVisibiliNellaSettimana(
          associazioniAllenamenti,
          settimanaTargetIso,
          settimaneConMatriceApplicata
      ).map((associazione) => associazione.id)
    );

    const idsVecchiDaRimuovere = new Set<string>();
    if (elementoInModifica) {
      idsVecchiDaRimuovere.add(elementoInModifica.id);
      associazioniVisibiliNellaSettimana(
        associazioniAllenamenti,
        settimanaTargetIso,
        settimaneConMatriceApplicata
      ).forEach((alt) => {
        if (alt.assegnazioneId !== elementoInModifica.assegnazioneId) return;
        if ((alt.campo === 2 ? 2 : 1) !== (elementoInModifica.campo === 2 ? 2 : 1)) {
          return;
        }
        const stessaSq =
          (elementoInModifica.teamId && alt.teamId === elementoInModifica.teamId) ||
          (elementoInModifica.teamNome &&
            normalizzaTesto(alt.teamNome) ===
              normalizzaTesto(elementoInModifica.teamNome));
        if (stessaSq) {
          idsVecchiDaRimuovere.add(alt.id);
        }
      });
    }

    const esisteDuplicato = associazioniAllenamenti.some((associazione) => {
      const spazioAssociazione = assegnazioniPalestre.find(
        (spazio) => spazio.id === associazione.assegnazioneId
      );
      return (
        !idsVecchiDaRimuovere.has(associazione.id) &&
        idsAssociazioniVisibiliTarget.has(associazione.id) &&
        (normalizzaUuidNullable(associazione.assegnazioneId) ===
          assegnazioneUuid ||
          Boolean(spazioAssociazione && stessaDisponibilita(spazioAssociazione))) &&
        normalizzaUuidNullable(associazione.teamId) === teamUuid &&
        (associazione.campo === 2 ? 2 : 1) === campoEffettivo &&
        segmentiDaSalvare.some(
          (segmento) =>
            estraiOrarioFlessibile(associazione.oraSlot) === segmento.oraSlot
        )
      );
    });

    if (esisteDuplicato) {
      setSalvataggioAssociazioneInCorso(false);
      const msg =
        'Esiste già un allenamento per questa palestra, squadra, ora e campo. Modifica o rimuovi quello esistente invece di aggiungerne un duplicato.';
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return false;
    }

    const nuoviIdsSet = new Set(segmentiDaSalvare.map((seg) => seg.idSegmento));
    for (const vecchioId of idsVecchiDaRimuovere) {
      if (!nuoviIdsSet.has(vecchioId)) {
        const { error: deleteErr } = await supabase
          .from('allenamenti_teams')
          .delete()
          .eq('id', vecchioId);

        if (deleteErr) {
          setSalvataggioAssociazioneInCorso(false);
          const msg = `Errore rimozione associazione precedente: ${deleteErr.message}`;
          setErrorePopupAllenamenti(msg);
          onErrore(msg);
          return false;
        }
      }
    }

    const oraAdessoIso = new Date().toISOString();
    const nuoveAssociazioniCreate: AssociazioneAllenamentoTeam[] = [];

    for (const seg of segmentiDaSalvare) {
      const payloadCamelBase = {
        id: seg.idSegmento,
        assegnazioneId: assegnazioneUuid,
        validitaDa: settimanaTargetIso,
        validitaA: settimanaFineAmbitoIso,
        teamId: teamUuid,
        teamNome: squadraScelta.name,
        colorePastello: coloreEffettivo,
        note: noteAssociazioneTeam.trim() || null,
        campo: campoEffettivo,
        oraSlot: seg.oraSlot,
        oraFineSlot: seg.oraFineSlot,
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

      if (resDb.error) {
        setSalvataggioAssociazioneInCorso(false);
        console.error('Errore salvataggio allenamenti_teams:', resDb.error);
        const msg = `Commit fallito su allenamenti_teams: ${resDb.error.message}${
          resDb.error.details ? ` (${resDb.error.details})` : ''
        }${resDb.error.hint ? ` — hint: ${resDb.error.hint}` : ''}`;
        setErrorePopupAllenamenti(msg);
        onErrore(msg);
        return false;
      }

      const rigaSalvata =
        Array.isArray(resDb.data) && resDb.data[0]
          ? (resDb.data[0] as Record<string, unknown>)
          : null;

      nuoveAssociazioniCreate.push({
        id: String(rigaSalvata?.id ?? seg.idSegmento),
        assegnazioneId: assegnazioneUuid,
        validitaDa: settimanaTargetIso,
        validitaA: settimanaFineAmbitoIso,
        oraSlot: seg.oraSlot,
        oraFineSlot: seg.oraFineSlot,
        teamId: teamUuid,
        teamNome: squadraScelta.name,
        campo: campoEffettivo,
        coloreTeam: coloreEffettivo,
        noteAllenamento: noteAssociazioneTeam.trim(),
      });
    }

    setSalvataggioAssociazioneInCorso(false);

    const etichettaCampo = assegnazioneScelta.doppioCampo
      ? ` · Campo ${campoEffettivo}`
      : '';
    const etichettaDurata =
      OPZIONI_DURATA_ALLENAMENTO.find((o) => o.valore === durataAssociazioneOre)
        ?.etichetta ?? `${durataAssociazioneOre}h`;
    const etichettaAmbitoAssociazione =
      ambitoAssociazione === 'settimanaSingola'
        ? 'solo settimana selezionata'
        : 'dalla settimana selezionata fino a fine giugno';

    const associazioniAggiornateLocali: AssociazioneAllenamentoTeam[] = (() => {
      const senzaVecchie = associazioniAllenamenti.filter((item) => {
        if (idsVecchiDaRimuovere.has(item.id)) return false;
        if (nuoveAssociazioniCreate.some((n) => n.id === item.id)) return false;
        return !(
          idsAssociazioniVisibiliTarget.has(item.id) &&
          item.assegnazioneId === assegnazioneUuid &&
          item.campo === campoEffettivo &&
          item.teamId === teamUuid &&
          nuoveAssociazioniCreate.some((n) => n.oraSlot === item.oraSlot)
        );
      });

      const aggiornateConColore = senzaVecchie.map((item) => ({
        ...item,
        coloreTeam: ottieniColoreTeam(item.teamId, 0, item.teamNome),
      }));
      return [...aggiornateConColore, ...nuoveAssociazioniCreate];
    })();

    setAssociazioniAllenamenti(associazioniAggiornateLocali);
    setAssociazioneInModificaId(null);
    setNoteAssociazioneTeam('');
    onSuccesso(
      `Salvato su DB: ${squadraScelta.name} (${inizioPulito}–${fineOraEffettiva}, ${etichettaDurata} · ${assegnazioneScelta.palestraNome}${etichettaCampo}, ${assegnazioneScelta.giorno} · ${etichettaAmbitoAssociazione} · ${formattaIntervalloSettimanaBreve(
        calcoloAnteprimaAssociazione.lunediTargetIso
      )}).`
    );
    await caricaAssociazioniAllenamentiDb(associazioniAggiornateLocali);
    return true;
  }

  async function gestisciSalvaAssociazioneTeam(
    eventoForm: React.FormEvent<HTMLFormElement>
  ) {
    eventoForm.preventDefault();
    await eseguiSalvataggioAssociazioneTeam();
  }

  async function gestisciRimuoviAssociazione(idAssociazione: string) {
    if (operazioneSettimanaInCorso || puliziaAssociazioniInCorso) return;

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

  async function gestisciRimuoviAssociazioneSettimana(idAssociazione: string) {
    if (
      operazioneSettimanaInCorso ||
      puliziaAssociazioniInCorso ||
      salvataggioAssociazioneInCorso
    ) {
      return;
    }

    const associazione = associazioniAllenamenti.find(
      (item) => item.id === idAssociazione
    );
    if (!associazione) {
      onErrore('Associazione non trovata. Aggiorna la pagina e riprova.');
      return;
    }

    const settimanaTargetIso = calcolaIntervalloSettimanaSicuro(
      settimanaRiferimentoAssociazioneIso || lunediCorrenteGrigliaIso
    ).inizioIso;
    const settimanaDaId = settimanaDaIdAssociazione(associazione.id);
    const ambitoDaId = ambitoAssociazioneDaId(associazione.id);
    const validitaDa =
      associazione.validitaDa ||
      settimanaDaId ||
      ambitoDaId?.settimanaInizioIso;
    const validitaA =
      associazione.validitaA || settimanaDaId || ambitoDaId?.settimanaFineIso;

    if (!validitaDa || !validitaA) {
      onErrore(
        'Non posso rimuovere solo questa settimana: la validità dell’associazione non è disponibile. Aggiorna il database con la migrazione e ricarica i dati.'
      );
      return;
    }
    if (
      validitaDa > validitaA ||
      settimanaTargetIso < validitaDa ||
      settimanaTargetIso > validitaA
    ) {
      onErrore(
        'La settimana visualizzata non rientra nella validità di questa associazione.'
      );
      return;
    }

    if (!(await verificaSchemaValiditaAssociazioni())) return;

    const intervalliRimanenti: { da: string; a: string }[] = [];
    if (validitaDa < settimanaTargetIso) {
      intervalliRimanenti.push({
        da: validitaDa,
        a: spostaDataIsoGiorni(settimanaTargetIso, -7),
      });
    }
    if (validitaA > settimanaTargetIso) {
      intervalliRimanenti.push({
        da: spostaDataIsoGiorni(settimanaTargetIso, 7),
        a: validitaA,
      });
    }

    const nuoveAssociazioni = intervalliRimanenti.map(
      ({ da, a }, indice): AssociazioneAllenamentoTeam => {
        const id = `assoc-scope-range-${da.replace(/-/g, '')}-${a.replace(
          /-/g,
          ''
        )}-${indice}-${associazione.oraSlot.replace(':', '')}-c${
          associazione.campo
        }-${crypto.randomUUID()}`;
        return {
          ...associazione,
          id,
          validitaDa: da,
          validitaA: a,
        };
      }
    );

    const payloadNuoveAssociazioni = nuoveAssociazioni.map((item) => ({
      id: item.id,
      assegnazioneId: item.assegnazioneId,
      validitaDa: item.validitaDa,
      validitaA: item.validitaA,
      teamId: item.teamId || null,
      teamNome: item.teamNome,
      colorePastello: item.coloreTeam,
      note: item.noteAllenamento || null,
      campo: item.campo,
      oraSlot: item.oraSlot,
      oraFineSlot: item.oraFineSlot || null,
    }));

    setOperazioneSettimanaInCorso(true);
    if (payloadNuoveAssociazioni.length > 0) {
      let risultatoInserimento = await supabase
        .from('allenamenti_teams')
        .insert(payloadNuoveAssociazioni);
      if (
        risultatoInserimento.error?.message
          .toLowerCase()
          .includes('createdat')
      ) {
        risultatoInserimento = await supabase
          .from('allenamenti_teams')
          .insert(
            payloadNuoveAssociazioni.map((item) => ({
              ...item,
              createdAt: new Date().toISOString(),
            }))
          );
      }

      if (risultatoInserimento.error) {
        setOperazioneSettimanaInCorso(false);
        const msg = `Errore nel mantenere le altre settimane: ${risultatoInserimento.error.message}`;
        setErrorePopupAllenamenti(msg);
        onErrore(msg);
        return;
      }
    }

    const { data: associazioniEliminate, error: erroreEliminazione } =
      await supabase
        .from('allenamenti_teams')
        .delete()
        .eq('id', idAssociazione)
        .select('id');

    if (erroreEliminazione || !associazioniEliminate?.length) {
      let erroreRollback: string | null = null;
      if (nuoveAssociazioni.length > 0) {
        const { error } = await supabase
          .from('allenamenti_teams')
          .delete()
          .in(
            'id',
            nuoveAssociazioni.map((item) => item.id)
          );
        erroreRollback = error?.message ?? null;
      }
      if (erroreRollback) {
        setAssociazioniAllenamenti((precedenti) => [
          ...precedenti,
          ...nuoveAssociazioni,
        ]);
      }
      setOperazioneSettimanaInCorso(false);
      const msg = erroreEliminazione
        ? `Errore rimozione dell'associazione originale: ${erroreEliminazione.message}${
            erroreRollback
              ? `; inoltre non è stato possibile annullare le nuove righe: ${erroreRollback}`
              : ''
          }`
        : `Associazione originale non trovata durante la rimozione.${
            erroreRollback
              ? ` Non è stato possibile annullare le nuove righe: ${erroreRollback}`
              : ''
          }`;
      setErrorePopupAllenamenti(msg);
      onErrore(msg);
      return;
    }

    if (associazioneInModificaId === idAssociazione) {
      setAssociazioneInModificaId(null);
      setNoteAssociazioneTeam('');
    }
    setAssociazioniAllenamenti((precedenti) => [
      ...precedenti.filter((item) => item.id !== idAssociazione),
      ...nuoveAssociazioni,
    ]);
    setOperazioneSettimanaInCorso(false);
    onSuccesso(
      `Associazione rimossa dalla settimana ${formattaIntervalloSettimanaBreve(
        settimanaTargetIso
      )}.`
    );
  }

  const associazioniFiltratePopup = useMemo(() => {
    const lunediPopup = calcolaIntervalloSettimanaSicuro(
      settimanaRiferimentoAssociazioneIso || lunediCorrenteGrigliaIso
    ).inizioIso;
    const associazioniSettimana = associazioniVisibiliNellaSettimana(
      associazioniAllenamenti,
      lunediPopup,
      settimaneConMatriceApplicata
    );
    if (mostraTutteAssociazioniNelPopup || !teamAssociazioneId) {
      return associazioniSettimana;
    }
    const squadraSelezionata = listaSquadre.find((s) => s.id === teamAssociazioneId);
    const nomeSquadraNorm = squadraSelezionata
      ? normalizzaTesto(squadraSelezionata.name)
      : '';

    return associazioniSettimana.filter((assocItem) => {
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
    settimanaRiferimentoAssociazioneIso,
    lunediCorrenteGrigliaIso,
    settimaneConMatriceApplicata,
    mostraTutteAssociazioniNelPopup,
    teamAssociazioneId,
    listaSquadre,
  ]);

  const nomeSquadraSelezionataPopup = useMemo(() => {
    if (!teamAssociazioneId) return '';
    return listaSquadre.find((s) => s.id === teamAssociazioneId)?.name ?? '';
  }, [listaSquadre, teamAssociazioneId]);

  const allenatoreSquadraSelezionataPopup = useMemo(() => {
    if (!teamAssociazioneId) return null;
    const sq = listaSquadre.find((s) => s.id === teamAssociazioneId);
    if (!sq) return null;
    const info = ricavaChiaveAllenatore(sq.allenatore, sq.id, sq.name);
    return elencoAllenatori.find((c) => c.chiave === info.chiave) ?? {
      chiave: info.chiave,
      etichetta: info.etichetta,
      senzaAllenatore: info.senzaAllenatore,
      squadre: [sq],
    };
  }, [teamAssociazioneId, listaSquadre, elencoAllenatori]);

  const gruppiPalestreGriglia = useMemo<ColonnaPalestraGruppo[]>(() => {
    const mappaPalestre = new Map<
      string,
      { palestraNome: string; doppioCampo: boolean }
    >();

    assegnazioniAttivePerPeriodo.forEach((spazio) => {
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
  }, [assegnazioniAttivePerPeriodo]);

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

      if (isGaraTrasferta(gara)) {
        return;
      }

      const dataIso = estraiDataIsoGara(gara);
      if (!dataIso) return;

      if (
        modalitaPeriodo === 'settimana' &&
        intervalloSettimanaSicuro.valida &&
        (dataIso < intervalloSettimanaSicuro.inizioIso ||
          dataIso > intervalloSettimanaSicuro.fineIso)
      ) {
        return;
      }

      const palestraNome = estraiCampoTesto(gara, CAMPI_PALESTRA_GARA);
      const chiavePalestra = normalizzaTesto(palestraNome);
      if (!chiavePalestra) {
        return;
      }

      if (chiaviPalestreGriglia.size > 0) {
        const corrispondeColonna = Array.from(chiaviPalestreGriglia).some(
          (chiaveCol) => palestreCoincidono(chiaveCol, chiavePalestra)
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

      const oraInizioRaw = estraiCampoTesto(gara, CAMPI_ORA_INIZIO_GARA);
      const oraInizio = estraiOrarioFlessibile(oraInizioRaw);
      if (!orarioHhMmValido(oraInizio)) return;

      const minutiInizio = orarioInMinuti(oraInizio);
      const oraFineRaw = estraiOrarioFlessibile(
        estraiCampoTesto(gara, CAMPI_ORA_FINE_GARA)
      );
      const oraFine = orarioHhMmValido(oraFineRaw)
        ? oraFineRaw
        : minutiInOrario(minutiInizio + 120);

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

      const garaStartMin = orarioInMinuti(oraInizio);
      const garaEndMin = orarioInMinuti(oraFine);
      const garaTeamNomeNorm = normalizzaTesto(teamNome);

      const sovrapponeAllenamento =
        !Number.isNaN(garaStartMin) &&
        !Number.isNaN(garaEndMin) &&
        associazioniVisibiliNellaSettimana(
          associazioniAllenamenti,
          intervalloSettimanaSicuro.inizioIso,
          settimaneConMatriceApplicata
        ).some((assocItem) => {
          const spazioItem = assegnazioniAttivePerPeriodo.find(
            (sp) => sp.id === assocItem.assegnazioneId
          );
          if (!spazioItem) return false;
          if (normalizzaGiornoSettimana(spazioItem.giorno) !== giorno) return false;

          const stessaPalestra = palestreCoincidono(
            spazioItem.palestraNome,
            palestraNome
          );
          if (!stessaPalestra) return false;

          const stessaSquadraGara =
            (teamId && assocItem.teamId && assocItem.teamId === teamId) ||
            (garaTeamNomeNorm &&
              assocItem.teamNome &&
              normalizzaTesto(assocItem.teamNome) === garaTeamNomeNorm);

          if (stessaSquadraGara) return false;

          const allStartMin = orarioInMinuti(assocItem.oraSlot);
          const fineAllenamentoStr =
            assocItem.oraFineSlot ||
            calcolaFineSlotDefault(assocItem.oraSlot, spazioItem);
          const allEndMin = orarioInMinuti(fineAllenamentoStr);
          if (Number.isNaN(allStartMin) || Number.isNaN(allEndMin)) return false;

          return garaStartMin < allEndMin && garaEndMin > allStartMin;
        });

      risultati.push({
        id: String(gara.id ?? `partita-${dataIso}-${oraInizio}-${idx}`),
        dataIso,
        giorno,
        oraInizio,
        oraFine,
        palestraNome,
        campo: 1,
        teamId,
        teamNome: teamNome || 'Partita casalinga',
        avversaria,
        campionato,
        sovrapponeAllenamento,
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
    associazioniAllenamenti,
    settimaneConMatriceApplicata,
    assegnazioniAttivePerPeriodo,
  ]);

  const mappaVociGiornoColonna = useMemo(() => {
    const mappa = new Map<string, VoceGrigliaAllenamenti[]>();

    righeGiorniGriglia.forEach((giornoItem) => {
      const gareGiorno = partiteCasalingheSettimana.filter(
        (gara) => gara.giorno === giornoItem
      );

      sottocolonneCampiGriglia.forEach((col) => {
        const spaziMatch = assegnazioniAttivePerPeriodo.filter(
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
            const assocSlot = associazioniVisibiliPerSettimana.filter((assoc) => {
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
            ultimo.oraFineSlot === slotCorrente.oraInizioSlot &&
            ultimo.assegnazioneId === slotCorrente.assegnazioneId;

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

        const gareColonna = gareGiorno.filter((gara) =>
          palestreCoincidono(gara.palestraNome, col.palestraNome)
        );

        const vociAllenamento: VoceGrigliaAllenamenti[] = accorpati
          .filter((slotItem) => {
            if (filtroAttivitaGriglia === 'allenamenti') return true;

            const slotStart = orarioInMinuti(slotItem.oraInizioSlot);
            const slotEnd = orarioInMinuti(slotItem.oraFineSlot);
            if (Number.isNaN(slotStart) || Number.isNaN(slotEnd)) return true;

            const siSovrapponeAGara = gareColonna.some((gara) => {
              const garaStart = orarioInMinuti(gara.oraInizio);
              const garaEnd = orarioInMinuti(gara.oraFine);
              if (Number.isNaN(garaStart) || Number.isNaN(garaEnd)) return false;
              return slotStart < garaEnd && slotEnd > garaStart;
            });

            return !siSovrapponeAGara;
          })
          .map((slotItem) => ({
            chiave: `all-${giornoItem}-${col.chiaveColonna}-${slotItem.oraInizioSlot}-${slotItem.oraFineSlot}`,
            tipo: 'allenamento',
            oraInizio: slotItem.oraInizioSlot,
            oraFine: slotItem.oraFineSlot,
            assegnazioneId: slotItem.assegnazioneId,
            associazioni: slotItem.associazioni,
          }));

        const vociPartita: VoceGrigliaAllenamenti[] =
          col.numeroCampo === 1
            ? gareColonna.map((gara) => ({
                chiave: `gara-${gara.id}-${col.chiaveColonna}`,
                tipo: 'partita',
                oraInizio: gara.oraInizio,
                oraFine: gara.oraFine,
                associazioni: [],
                partita: { ...gara, campo: 1 },
              }))
            : [];

        const vociFiltratePerAttivita = [
          ...vociAllenamento,
          ...vociPartita,
        ].filter((voce) => {
          if (filtroAttivitaGriglia === 'partite') {
            return voce.tipo === 'partita';
          }
          if (filtroAttivitaGriglia === 'allenamenti') {
            return voce.tipo === 'allenamento';
          }
          return true;
        });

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
    assegnazioniAttivePerPeriodo,
    associazioniVisibiliPerSettimana,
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

    associazioniVisibiliPerSettimana.forEach((assoc) => {
      const spazio = assegnazioniAttivePerPeriodo.find(
        (s) => s.id === assoc.assegnazioneId
      );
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
  }, [
    associazioniVisibiliPerSettimana,
    assegnazioniAttivePerPeriodo,
    listaSquadre,
  ]);

  function renderCardVoceGriglia(
    voce: VoceGrigliaAllenamenti,
    numeroCampo: 1 | 2,
    prefissoKey: string
  ) {
    const etichettaOra = `${voce.oraInizio}–${voce.oraFine}`;
    const { sfondo } = ottieniColoreVoce(voce, listaSquadre, ottieniColoreTeam);

    if (voce.tipo === 'partita' && voce.partita) {
      const gara = voce.partita;
      const inSovrapposizione = Boolean(gara.sovrapponeAllenamento);

      return (
        <div
          key={`${prefissoKey}-${voce.chiave}`}
          style={{ backgroundColor: sfondo }}
          title={
            inSovrapposizione
              ? `SOVRAPPOSIZIONE con allenamento · Partita casalinga (${formattaDataItSicura(
                  gara.dataIso
                )}) · ${etichettaOra}`
              : `Partita casalinga (campo unico · ${formattaDataItSicura(
                  gara.dataIso
                )}) · ${etichettaOra}`
          }
          className={`box-border flex h-full min-h-full w-full min-w-0 flex-col justify-between px-2 py-1 text-[10px] leading-tight ${
            inSovrapposizione
              ? 'border-2 border-red-950 text-white ring-2 ring-red-500/80'
              : 'text-slate-950'
          }`}
        >
          <div
            className={`flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] font-bold ${
              inSovrapposizione ? 'text-white' : 'text-slate-950'
            }`}
          >
            <span>{etichettaOra}</span>
            <span className="inline-flex items-center gap-1">
              {inSovrapposizione && (
                <span className="animate-pulse rounded-xs bg-white px-1 py-0.5 font-sans text-[8px] font-black uppercase tracking-wide text-red-700">
                  sovrapposizione
                </span>
              )}
              <span
                className={`rounded-xs px-1 py-0.5 font-sans text-[8px] font-extrabold uppercase tracking-wide ${
                  inSovrapposizione
                    ? 'bg-red-950 text-white'
                    : 'bg-slate-950 text-white'
                }`}
              >
                GARA
              </span>
            </span>
          </div>

          <div
            className={`min-w-0 break-words font-extrabold ${
              inSovrapposizione ? 'text-white' : 'text-slate-950'
            }`}
          >
            {gara.teamNome}
            {gara.avversaria ? ` – ${gara.avversaria}` : ''}
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-1 text-[9px] font-medium ${
              inSovrapposizione ? 'text-red-100' : 'text-slate-800'
            }`}
          >
            <span>{formattaDataItSicura(gara.dataIso)}</span>
            {gara.campionato && (
              <span className="min-w-0 break-words">{gara.campionato}</span>
            )}
          </div>
        </div>
      );
    }

    const primaAssoc = voce.associazioni[0];

    return (
      <div
        key={`${prefissoKey}-${voce.chiave}`}
        style={{ backgroundColor: sfondo }}
        onClick={() =>
          apriPopupAssociaTeam(
            voce.assegnazioneId,
            numeroCampo,
            voce.oraInizio,
            primaAssoc
          )
        }
        className="box-border flex h-full min-h-full w-full min-w-0 cursor-pointer flex-col justify-center px-2 py-1 text-[10px] leading-tight text-slate-950 hover:brightness-95"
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
          <div className="mt-0.5 min-w-0 space-y-0.5">
            {voce.associazioni.map((assocItem) => (
              <div
                key={assocItem.id}
                onClick={(e) => {
                  e.stopPropagation();
                  apriPopupAssociaTeam(
                    voce.assegnazioneId,
                    numeroCampo,
                    voce.oraInizio,
                    assocItem
                  );
                }}
                className="min-w-0 break-words font-bold text-slate-950"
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
  }

  return (
    <>
      <div className="w-full max-w-full space-y-3">
        <section className="w-full rounded border border-slate-300 bg-white p-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="min-w-0">
              <h2 className="text-xs font-bold text-slate-900 sm:text-sm">
                Griglia Allenamenti &amp; Gare Casalinghe · Colonne Palestre · Righe Giorni
              </h2>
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
                        setSettimanaRiferimentoIso((prev) => {
                          const prossima = spostaDataIsoGiorni(prev, -7);
                          setSettimanaRiferimentoAssociazioneIso(prossima);
                          return prossima;
                        })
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
                        setSettimanaRiferimentoIso((prev) => {
                          const prossima = spostaDataIsoGiorni(prev, 7);
                          setSettimanaRiferimentoAssociazioneIso(prossima);
                          return prossima;
                        })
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

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPopupTabelloneSettimaneAperto(true)}
                className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                Tabellone Set–Giu
              </button>

              <button
                type="button"
                onClick={() => {
                  setMeseSpaziLiberi(
                    (lunediCorrenteGrigliaIso || ottieniOggiIsoSicuro()).slice(0, 7)
                  );
                  setFiltroPalestraSpaziLiberi('tutte');
                  setFiltroGiornoSpaziLiberi('tutti');
                  setPopupSpaziLiberiAperto(true);
                }}
                className="rounded border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100"
              >
                Spazi liberi
              </button>

              <button
                type="button"
                onClick={() => setPopupRiepilogoOreAperto(true)}
                className="rounded border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-900 hover:bg-violet-100"
              >
                Ore annuali
              </button>

              <span className="ml-1 font-bold uppercase tracking-wider text-slate-500">
                MATRICE:
              </span>
              <select
                aria-label="Matrice settimanale"
                value={matriceSelezionata}
                onChange={(e) => setMatriceSelezionata(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {nomiMatriciDisponibili.map((nomeM) => (
                  <option key={nomeM} value={nomeM}>
                    {nomeM} ({matriciSettimanali[nomeM]?.voci.length ?? 0})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={
                  operazioneSettimanaInCorso || caricamentoAllenamenti
                }
                onClick={() => salvaSettimanaCorrenteInMatrice(matriceSelezionata)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
              >
                Salva sett. in matrice
              </button>

              <button
                type="button"
                disabled={operazioneSettimanaInCorso}
                onClick={() => void gestisciApplicaMatriceASettimana(matriceSelezionata)}
                className="rounded border border-indigo-600 bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Applica sett.
              </button>

              <button
                type="button"
                disabled={operazioneSettimanaInCorso}
                onClick={() =>
                  void gestisciApplicaMatriceFinoFineGiugno(matriceSelezionata)
                }
                title={`Applica "${matriceSelezionata}" su ${settimaneRestantiFinoFineGiugno.length} settimane fino all'ultima settimana di giugno (${formattaIntervalloSettimanaBreve(
                  infoFineGiugnoCorrente.lunediFineGiugnoIso
                )})`}
                className="rounded border border-emerald-700 bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                Applica fino a fine giugno ({settimaneRestantiFinoFineGiugno.length} sett.)
              </button>

              <button
                type="button"
                disabled={
                  operazioneSettimanaInCorso || caricamentoAllenamenti
                }
                onClick={() =>
                  void gestisciApplicaMatriceAnnoSportivo(matriceSelezionata)
                }
                title="Sostituisce gli allenamenti esistenti con la matrice selezionata per tutte le settimane da settembre a giugno"
                className="rounded border border-rose-700 bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                Applica a tutto l&apos;anno sportivo
              </button>

              {isMatriceStandard(matriceSelezionata) ? (
                <button
                  type="button"
                  disabled={
                    operazioneSettimanaInCorso ||
                    (matriciSettimanali[MATRICE_STANDARD_NOME]?.voci.length ?? 0) ===
                      0
                  }
                  onClick={() => gestisciSvuotaMatrice(MATRICE_STANDARD_NOME)}
                  className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  title="La matrice standard non può essere cancellata, solo svuotata"
                >
                  Svuota standard
                </button>
              ) : (
                <button
                  type="button"
                  disabled={operazioneSettimanaInCorso}
                  onClick={() => gestisciCancellaMatrice(matriceSelezionata)}
                  className="rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                >
                  Cancella matrice
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPannelloGestioneSettimaneAperto((prev) => !prev)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
              >
                {pannelloGestioneSettimaneAperto
                  ? 'Nascondi duplica/matrici'
                  : 'Duplica / Matrici'}
              </button>

              {modalitaPeriodo === 'settimana' && (
                <button
                  type="button"
                  disabled={operazioneSettimanaInCorso}
                  onClick={() => void gestisciCancellaSettimanaCompleta()}
                  className="rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                >
                  Cancella settimana
                </button>
              )}
            </div>
          </div>

          {pannelloGestioneSettimaneAperto && (
            <div className="mt-2 grid grid-cols-1 gap-3 rounded border border-slate-200 bg-slate-50 p-3 text-[11px] md:grid-cols-12">
              <div className="space-y-2 md:col-span-6">
                <div className="font-bold text-slate-900">
                  Duplica allenamenti tra settimane o fino a fine giugno
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="selectSettimanaOrigine"
                      className="mb-0.5 block text-[10px] font-semibold text-slate-600"
                    >
                      Settimana origine
                    </label>
                    <select
                      id="selectSettimanaOrigine"
                      value={settimanaOrigineDuplicaIso}
                      onChange={(e) => setSettimanaOrigineDuplicaIso(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      {opzioniSettimaneSelezione.map((sett) => (
                        <option key={sett.inizioIso} value={sett.inizioIso}>
                          {sett.etichettaIntervallo} ({sett.inizioIso})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="selectSettimanaDestinazione"
                      className="mb-0.5 block text-[10px] font-semibold text-slate-600"
                    >
                      Settimana destinazione
                    </label>
                    <select
                      id="selectSettimanaDestinazione"
                      value={settimanaDestinazioneDuplicaIso}
                      onChange={(e) =>
                        setSettimanaDestinazioneDuplicaIso(e.target.value)
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      {opzioniSettimaneSelezione.map((sett) => (
                        <option key={sett.inizioIso} value={sett.inizioIso}>
                          {sett.etichettaIntervallo} ({sett.inizioIso})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[10px] text-emerald-950">
                  Fine anno sportivo: ultima settimana di giugno{' '}
                  <strong className="font-mono">
                    {formattaIntervalloSettimanaBreve(
                      infoFineGiugnoCorrente.lunediFineGiugnoIso
                    )}{' '}
                    ({infoFineGiugnoCorrente.annoFineGiugno})
                  </strong>{' '}
                  · <strong>{settimaneRestantiFinoFineGiugno.length}</strong> settimane
                  dalla settimana attiva.
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={sovrascriviDestinazioneDuplica}
                      onChange={(e) =>
                        setSovrascriviDestinazioneDuplica(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>Svuota prima la settimana di destinazione</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={operazioneSettimanaInCorso}
                      onClick={() => void gestisciDuplicaSettimana()}
                      className="rounded border border-blue-700 bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {operazioneSettimanaInCorso
                        ? 'Elaborazione...'
                        : 'Duplica settimana'}
                    </button>
                    <button
                      type="button"
                      disabled={operazioneSettimanaInCorso}
                      onClick={() =>
                        void gestisciApplicaMatriceFinoFineGiugno(matriceSelezionata)
                      }
                      className="rounded border border-emerald-700 bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Applica fino a fine giugno
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-2 md:col-span-6 md:border-t-0 md:border-l md:pt-0 md:pl-3">
                <div className="font-bold text-slate-900">
                  Crea e gestisci matrici settimanali
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Nome nuova matrice (es. Settimana torneo)"
                    value={nomeNuovaMatrice}
                    onChange={(e) => setNomeNuovaMatrice(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        gestisciCreaNuovaMatrice();
                      }
                    }}
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={gestisciCreaNuovaMatrice}
                    className="shrink-0 rounded border border-indigo-700 bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                  >
                    + Crea matrice
                  </button>
                </div>

                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                  {nomiMatriciDisponibili.map((nomeMatrice) => {
                    const infoM = matriciSettimanali[nomeMatrice];
                    const standard = isMatriceStandard(nomeMatrice);
                    return (
                      <div
                        key={nomeMatrice}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <span className="truncate">{nomeMatrice}</span>
                            {standard && (
                              <span className="shrink-0 rounded-xs bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-600">
                                INCANCELLABILE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {infoM?.voci.length ?? 0} allenamenti
                            {infoM?.aggiornataIl
                              ? ` · ${formattaDataItSicura(infoM.aggiornataIl)}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => salvaSettimanaCorrenteInMatrice(nomeMatrice)}
                            className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-800 hover:bg-slate-100"
                          >
                            Salva
                          </button>
                          <button
                            type="button"
                            disabled={operazioneSettimanaInCorso}
                            onClick={() =>
                              void gestisciApplicaMatriceASettimana(nomeMatrice)
                            }
                            className="rounded border border-indigo-300 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                          >
                            Sett.
                          </button>
                          <button
                            type="button"
                            disabled={operazioneSettimanaInCorso}
                            onClick={() =>
                              void gestisciApplicaMatriceFinoFineGiugno(nomeMatrice)
                            }
                            className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            Fino a giu
                          </button>
                          {standard ? (
                            <button
                              type="button"
                              disabled={(infoM?.voci.length ?? 0) === 0}
                              onClick={() => gestisciSvuotaMatrice(nomeMatrice)}
                              className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                            >
                              Svuota
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => gestisciCancellaMatrice(nomeMatrice)}
                              className="rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              Cancella
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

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
                    const coloreAllenatore = ottieniColoreTeam(sq.id, idx, sq.name);
                    const bordoAllenatore =
                      PALETTE_COLORI_SQUADRE.find(
                        (c) => c.hex.toLowerCase() === coloreAllenatore.toLowerCase()
                      )?.bordo ?? '#475569';
                    const cognomeAllenatore = estraiCognomeAllenatore(sq.allenatore);
                    const numAllenamenti =
                      allenamentiSettimanaliPerSquadra.get(sq.id) ?? 0;

                    return (
                      <div
                        key={`col-sq-${sq.id}`}
                        className="inline-flex flex-col items-stretch gap-1"
                      >
                        <span
                          style={{
                            backgroundColor: coloreAllenatore,
                            borderColor: bordoAllenatore,
                          }}
                          title={
                            sq.allenatore
                              ? `${sq.name} — Allenatore: ${sq.allenatore}`
                              : `${sq.name} — Nessun allenatore`
                          }
                          className="inline-flex w-full items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold text-slate-950"
                        >
                          <span
                            style={{ backgroundColor: bordoAllenatore }}
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                          />
                          <span className="whitespace-nowrap">{sq.name}</span>
                        </span>

                        <span
                          style={{
                            backgroundColor: coloreAllenatore,
                            borderColor: bordoAllenatore,
                          }}
                          title={
                            cognomeAllenatore === '/'
                              ? 'Allenatore non assegnato'
                              : `Allenatore: ${sq.allenatore ?? cognomeAllenatore}`
                          }
                          className="inline-flex w-full items-center justify-center rounded border px-2 py-0.5 text-[10px] font-semibold text-slate-950"
                        >
                          <span className="whitespace-nowrap">{cognomeAllenatore}</span>
                        </span>

                        <span
                          style={{
                            backgroundColor: coloreAllenatore,
                            borderColor: bordoAllenatore,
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
                  </strong>{' '}
                  · Matrice:{' '}
                  <strong>
                    {ottieniEtichettaMatriceBreve(
                      ottieniMatriceSettimana(
                        intervalloSettimanaSicuro.inizioIso,
                        intervalloSettimanaSicuro.fineIso
                      )
                    )}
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
                : `${assegnazioniAttivePerPeriodo.length} spazi attivi (${assegnazioniPalestre.length} totali) · ${associazioniAllenamenti.length} associazioni ora`}
            </span>
          </div>

          <div className="max-h-[70vh] w-full overflow-y-auto overflow-x-hidden">
            {gruppiPalestreGriglia.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Nessuna palestra assegnata per il periodo selezionato. Usa{' '}
                <strong>Palestre &amp; Spazi</strong> in alto a destra per aggiungere
                una palestra e i relativi orari.
              </div>
            ) : (
              <table className="h-full w-full table-fixed border-collapse text-left text-[11px]">
                <colgroup>
                  <col className="w-24" />
                  <col className="w-24" />
                  {sottocolonneCampiGriglia.map((col) => (
                    <col
                      key={`col-width-${col.chiaveColonna}`}
                      style={{
                        width: `calc((100% - 12rem) / ${Math.max(
                          sottocolonneCampiGriglia.length,
                          1
                        )})`,
                      }}
                    />
                  ))}
                </colgroup>

                <thead>
                  <tr className="bg-slate-800 text-[10px] font-bold text-white">
                    <th
                      rowSpan={2}
                      className="sticky top-0 left-0 z-30 w-24 border-r border-b-2 border-slate-900 bg-slate-900 px-1.5 py-1.5 text-left align-middle leading-tight text-white"
                    >
                      Giorno
                    </th>
                    <th
                      rowSpan={2}
                      className="sticky top-0 left-24 z-30 w-24 border-r-2 border-r-slate-600 border-b-2 border-slate-900 bg-slate-900 px-1.5 py-1.5 text-left align-middle leading-tight text-white"
                    >
                      Fascia / Ora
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
                          className={`sticky top-[30px] z-20 min-w-0 border-b-2 border-slate-400 bg-slate-200 px-1 py-1 text-center leading-tight ${
                            fineGruppo
                              ? 'border-r-2 border-r-slate-600'
                              : 'border-r border-r-slate-300'
                          }`}
                        >
                          <span className="block min-w-0 break-words">
                            {col.etichettaCampo}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody>
                  {righeGiorniGriglia.map((giornoItem, idxGiorno) => {
                    const celleSaltatePerRiga = FASCE_RIGHE_GRIGLIA.map(
                      () => new Set<string>()
                    );
                    const dataRigaIso =
                      modalitaPeriodo === 'settimana' && lunediCorrenteGrigliaIso
                        ? dataGiornoSettimanaIso(lunediCorrenteGrigliaIso, giornoItem)
                        : '';
                    const etichettaDataGiorno = dataRigaIso
                      ? formattaDataItSicura(dataRigaIso)
                      : 'Stagione';

                    return FASCE_RIGHE_GRIGLIA.map((fascia, idxFascia) => {
                      const isUltimaRigaGiorno =
                        idxFascia === FASCE_RIGHE_GRIGLIA.length - 1;
                      const bordoInferioreGiorno = isUltimaRigaGiorno
                        ? 'border-b-2 border-b-slate-700'
                        : 'border-b border-b-slate-300';
                      const sfondoGiorno =
                        idxGiorno % 2 === 1 ? 'bg-slate-50/70' : 'bg-white';

                      return (
                        <tr
                          key={`${giornoItem}-r${fascia.indiceRiga}`}
                          className={`h-7 ${sfondoGiorno}`}
                        >
                          {idxFascia === 0 && (
                            <td
                              rowSpan={FASCE_RIGHE_GRIGLIA.length}
                              className="sticky left-0 z-10 border-b-2 border-b-slate-700 border-r border-r-slate-300 bg-slate-100 px-1.5 py-2 align-top leading-tight text-slate-900 break-words"
                            >
                              <div className="text-[11px] font-bold capitalize text-slate-900">
                                {giornoItem}
                              </div>
                              <div className="mt-0.5 font-mono text-[9px] font-medium text-slate-600">
                                {etichettaDataGiorno}
                              </div>
                            </td>
                          )}

                          <td
                            className={`sticky left-24 z-10 border-r-2 border-r-slate-500 bg-slate-100/90 px-1.5 py-0.5 align-middle font-mono text-[9px] leading-tight text-slate-700 ${bordoInferioreGiorno}`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-slate-900">
                                R{fascia.indiceRiga}
                              </span>
                              <span className="rounded bg-slate-200/90 px-1 font-sans text-[8px] font-bold text-slate-700">
                                F{fascia.fasciaNumero}
                              </span>
                            </div>
                            <div className="text-[8px] text-slate-600">
                              {fascia.etichetta}
                            </div>
                          </td>

                          {gruppiPalestreGriglia.map((gruppo) => {
                            if (!gruppo.doppioCampo) {
                              const chiaveCol = `${gruppo.chiavePalestra}__c1`;
                              if (celleSaltatePerRiga[idxFascia].has(chiaveCol)) {
                                return null;
                              }

                              const vociColonna =
                                mappaVociGiornoColonna.get(
                                  `${giornoItem}|${chiaveCol}`
                                ) ?? [];

                              const voceIniziante = vociColonna.find((v) => {
                                const { rigaInizio } = calcolaIntervalloRigheDaOrario(
                                  v.oraInizio,
                                  v.oraFine
                                );
                                return rigaInizio === fascia.indiceRiga;
                              });

                              if (voceIniziante) {
                                const { spanRighe } = calcolaIntervalloRigheDaOrario(
                                  voceIniziante.oraInizio,
                                  voceIniziante.oraFine
                                );
                                for (let k = 1; k < spanRighe; k += 1) {
                                  if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                    celleSaltatePerRiga[idxFascia + k].add(chiaveCol);
                                  }
                                }
                                const bordoInferioreSpan =
                                  idxFascia + spanRighe >= FASCE_RIGHE_GRIGLIA.length
                                    ? 'border-b-2 border-b-slate-700'
                                    : 'border-b border-b-slate-300';
                                const { sfondo } = ottieniColoreVoce(
                                  voceIniziante,
                                  listaSquadre,
                                  ottieniColoreTeam
                                );

                                return (
                                  <td
                                    key={`${giornoItem}-${chiaveCol}-r${fascia.indiceRiga}`}
                                    rowSpan={spanRighe}
                                    style={{ backgroundColor: sfondo }}
                                    className={`box-border h-full min-w-0 border-r-2 border-r-slate-700 p-0 align-stretch break-words ${bordoInferioreSpan}`}
                                  >
                                    {renderCardVoceGriglia(
                                      voceIniziante,
                                      1,
                                      `${giornoItem}-${chiaveCol}-r${fascia.indiceRiga}`
                                    )}
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={`${giornoItem}-${chiaveCol}-r${fascia.indiceRiga}`}
                                  className={`box-border min-w-0 border-r-2 border-r-slate-700 px-1 py-0.5 text-center align-middle text-[9px] text-slate-300 ${bordoInferioreGiorno}`}
                                >
                                  —
                                </td>
                              );
                            }

                            const chiaveC1 = `${gruppo.chiavePalestra}__c1`;
                            const chiaveC2 = `${gruppo.chiavePalestra}__c2`;
                            const vociC1 =
                              mappaVociGiornoColonna.get(`${giornoItem}|${chiaveC1}`) ??
                              [];
                            const vociC2 =
                              mappaVociGiornoColonna.get(`${giornoItem}|${chiaveC2}`) ??
                              [];

                            const voceSpanIniziante = vociC1.find((v) => {
                              if (!voceCampoUnico(v, assegnazioniAttivePerPeriodo)) {
                                return false;
                              }
                              const { rigaInizio } = calcolaIntervalloRigheDaOrario(
                                v.oraInizio,
                                v.oraFine
                              );
                              return rigaInizio === fascia.indiceRiga;
                            });

                            const voceC1Iniziante = vociC1.find((v) => {
                              if (voceCampoUnico(v, assegnazioniAttivePerPeriodo)) {
                                return false;
                              }
                              const { rigaInizio } = calcolaIntervalloRigheDaOrario(
                                v.oraInizio,
                                v.oraFine
                              );
                              return rigaInizio === fascia.indiceRiga;
                            });

                            const voceC2Iniziante = vociC2.find((v) => {
                              const { rigaInizio } = calcolaIntervalloRigheDaOrario(
                                v.oraInizio,
                                v.oraFine
                              );
                              return rigaInizio === fascia.indiceRiga;
                            });

                            const spanC1 = voceC1Iniziante
                              ? calcolaIntervalloRigheDaOrario(
                                  voceC1Iniziante.oraInizio,
                                  voceC1Iniziante.oraFine
                                ).spanRighe
                              : 1;
                            const spanC2 = voceC2Iniziante
                              ? calcolaIntervalloRigheDaOrario(
                                  voceC2Iniziante.oraInizio,
                                  voceC2Iniziante.oraFine
                                ).spanRighe
                              : 1;

                            if (voceSpanIniziante) {
                              const { spanRighe } = calcolaIntervalloRigheDaOrario(
                                voceSpanIniziante.oraInizio,
                                voceSpanIniziante.oraFine
                              );
                              for (let k = 1; k < spanRighe; k += 1) {
                                if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                  celleSaltatePerRiga[idxFascia + k].add(chiaveC1);
                                  celleSaltatePerRiga[idxFascia + k].add(chiaveC2);
                                }
                              }
                              const bordoInferioreSpan =
                                idxFascia + spanRighe >= FASCE_RIGHE_GRIGLIA.length
                                  ? 'border-b-2 border-b-slate-700'
                                  : 'border-b border-b-slate-300';
                              const { sfondo } = ottieniColoreVoce(
                                voceSpanIniziante,
                                listaSquadre,
                                ottieniColoreTeam
                              );

                              return (
                                <td
                                  key={`${giornoItem}-${gruppo.chiavePalestra}-span-r${fascia.indiceRiga}`}
                                  colSpan={2}
                                  rowSpan={spanRighe}
                                  style={{ backgroundColor: sfondo }}
                                  className={`box-border h-full min-w-0 border-r-2 border-r-slate-700 p-0 align-stretch break-words ${bordoInferioreSpan}`}
                                >
                                  {renderCardVoceGriglia(
                                    voceSpanIniziante,
                                    1,
                                    `${giornoItem}-${gruppo.chiavePalestra}-span-r${fascia.indiceRiga}`
                                  )}
                                </td>
                              );
                            }

                            const saltataC1 =
                              celleSaltatePerRiga[idxFascia].has(chiaveC1);
                            const saltataC2 =
                              celleSaltatePerRiga[idxFascia].has(chiaveC2);

                            if (saltataC1 && saltataC2) {
                              return null;
                            }

                            if (saltataC1 && !saltataC2) {
                              for (let k = 1; k < spanC2; k += 1) {
                                if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                  celleSaltatePerRiga[idxFascia + k].add(chiaveC2);
                                }
                              }
                              const bordoInferioreC2 =
                                idxFascia + spanC2 >= FASCE_RIGHE_GRIGLIA.length
                                  ? 'border-b-2 border-b-slate-700'
                                  : 'border-b border-b-slate-300';
                              const sfondoC2 = voceC2Iniziante
                                ? ottieniColoreVoce(
                                    voceC2Iniziante,
                                    listaSquadre,
                                    ottieniColoreTeam
                                  ).sfondo
                                : undefined;

                              return (
                                <td
                                  key={`${giornoItem}-${chiaveC2}-r${fascia.indiceRiga}`}
                                  rowSpan={spanC2}
                                  style={
                                    sfondoC2
                                      ? { backgroundColor: sfondoC2 }
                                      : undefined
                                  }
                                  className={`box-border h-full min-w-0 border-r-2 border-r-slate-700 p-0 align-stretch break-words ${bordoInferioreC2}`}
                                >
                                  {voceC2Iniziante ? (
                                    renderCardVoceGriglia(
                                      voceC2Iniziante,
                                      2,
                                      `${giornoItem}-${chiaveC2}-r${fascia.indiceRiga}`
                                    )
                                  ) : (
                                    <div className="flex h-full items-center justify-center px-1 py-0.5 text-[9px] text-slate-300">
                                      —
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            if (!saltataC1 && saltataC2) {
                              for (let k = 1; k < spanC1; k += 1) {
                                if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                  celleSaltatePerRiga[idxFascia + k].add(chiaveC1);
                                }
                              }
                              const bordoInferioreC1 =
                                idxFascia + spanC1 >= FASCE_RIGHE_GRIGLIA.length
                                  ? 'border-b-2 border-b-slate-700'
                                  : 'border-b border-b-slate-300';
                              const sfondoC1 = voceC1Iniziante
                                ? ottieniColoreVoce(
                                    voceC1Iniziante,
                                    listaSquadre,
                                    ottieniColoreTeam
                                  ).sfondo
                                : undefined;

                              return (
                                <td
                                  key={`${giornoItem}-${chiaveC1}-r${fascia.indiceRiga}`}
                                  rowSpan={spanC1}
                                  style={
                                    sfondoC1
                                      ? { backgroundColor: sfondoC1 }
                                      : undefined
                                  }
                                  className={`box-border h-full min-w-0 border-r-2 border-r-slate-700 p-0 align-stretch break-words ${bordoInferioreC1}`}
                                >
                                  {voceC1Iniziante ? (
                                    renderCardVoceGriglia(
                                      voceC1Iniziante,
                                      1,
                                      `${giornoItem}-${chiaveC1}-r${fascia.indiceRiga}`
                                    )
                                  ) : (
                                    <div className="flex h-full items-center justify-center px-1 py-0.5 text-[9px] text-slate-300">
                                      —
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            for (let k = 1; k < spanC1; k += 1) {
                              if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                celleSaltatePerRiga[idxFascia + k].add(chiaveC1);
                              }
                            }
                            for (let k = 1; k < spanC2; k += 1) {
                              if (idxFascia + k < FASCE_RIGHE_GRIGLIA.length) {
                                celleSaltatePerRiga[idxFascia + k].add(chiaveC2);
                              }
                            }

                            const bordoInferioreC1 =
                              idxFascia + spanC1 >= FASCE_RIGHE_GRIGLIA.length
                                ? 'border-b-2 border-b-slate-700'
                                : 'border-b border-b-slate-300';
                            const bordoInferioreC2 =
                              idxFascia + spanC2 >= FASCE_RIGHE_GRIGLIA.length
                                ? 'border-b-2 border-b-slate-700'
                                : 'border-b border-b-slate-300';
                            const sfondoC1 = voceC1Iniziante
                              ? ottieniColoreVoce(
                                  voceC1Iniziante,
                                  listaSquadre,
                                  ottieniColoreTeam
                                ).sfondo
                              : undefined;
                            const sfondoC2 = voceC2Iniziante
                              ? ottieniColoreVoce(
                                  voceC2Iniziante,
                                  listaSquadre,
                                  ottieniColoreTeam
                                ).sfondo
                              : undefined;

                            return (
                              <React.Fragment
                                key={`${giornoItem}-${gruppo.chiavePalestra}-r${fascia.indiceRiga}`}
                              >
                                <td
                                  rowSpan={spanC1}
                                  style={
                                    sfondoC1
                                      ? { backgroundColor: sfondoC1 }
                                      : undefined
                                  }
                                  className={`box-border h-full min-w-0 border-r border-r-slate-400 p-0 align-stretch break-words ${bordoInferioreC1}`}
                                >
                                  {voceC1Iniziante ? (
                                    renderCardVoceGriglia(
                                      voceC1Iniziante,
                                      1,
                                      `${giornoItem}-${chiaveC1}-r${fascia.indiceRiga}`
                                    )
                                  ) : (
                                    <div className="flex h-full items-center justify-center px-1 py-0.5 text-[9px] text-slate-300">
                                      —
                                    </div>
                                  )}
                                </td>

                                <td
                                  rowSpan={spanC2}
                                  style={
                                    sfondoC2
                                      ? { backgroundColor: sfondoC2 }
                                      : undefined
                                  }
                                  className={`box-border h-full min-w-0 border-r-2 border-r-slate-700 p-0 align-stretch break-words ${bordoInferioreC2}`}
                                >
                                  {voceC2Iniziante ? (
                                    renderCardVoceGriglia(
                                      voceC2Iniziante,
                                      2,
                                      `${giornoItem}-${chiaveC2}-r${fascia.indiceRiga}`
                                    )
                                  ) : (
                                    <div className="flex h-full items-center justify-center px-1 py-0.5 text-[9px] text-slate-300">
                                      —
                                    </div>
                                  )}
                                </td>
                              </React.Fragment>
                            );
                          })}
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Popup Spazi Liberi Palestre per Mese e Giorno */}
      {popupSpaziLiberiAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupSpaziLiberi"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            style={{
              transform: `translate3d(${offsetPopupSpaziLiberi.x}px, ${offsetPopupSpaziLiberi.y}px, 0)`,
            }}
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
          >
            <div
              onMouseDown={(e) => avviaTrascinamentoPopup('spaziLiberi', e)}
              title="Trascina per spostare la finestra"
              className="mb-3 flex cursor-move flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-2.5"
            >
              <div>
                <h3
                  id="titoloPopupSpaziLiberi"
                  className="text-base font-bold text-slate-900"
                >
                  Spazi Liberi Palestre · Scelta Mese e Giorno
                </h3>
                <p className="text-xs text-slate-500">
                  Finestre orarie libere da allenamenti e partite su tutte le palestre
                  per il mese e il giorno selezionati
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="inputMeseSpaziLiberi"
                  className="text-xs font-semibold text-slate-700"
                >
                  Mese:
                </label>
                <input
                  id="inputMeseSpaziLiberi"
                  type="month"
                  value={meseSpaziLiberi}
                  onChange={(e) => {
                    if (e.target.value) setMeseSpaziLiberi(e.target.value);
                  }}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                />

                <select
                  aria-label="Filtra spazi liberi per giorno della settimana"
                  value={filtroGiornoSpaziLiberi}
                  onChange={(e) => setFiltroGiornoSpaziLiberi(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="tutti">Tutti i giorni</option>
                  {GIORNI_ALLENAMENTO_ORDINATI.map((giornoItem) => (
                    <option
                      key={giornoItem}
                      value={giornoItem}
                      className="capitalize"
                    >
                      {giornoItem}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtra spazi liberi per palestra"
                  value={filtroPalestraSpaziLiberi}
                  onChange={(e) => setFiltroPalestraSpaziLiberi(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="tutte">Tutte le palestre</option>
                  {Array.from(
                    new Set(
                      spaziLiberiMeseSelezionato.map((item) => item.palestraNome)
                    )
                  )
                    .sort((a, b) => a.localeCompare(b, 'it'))
                    .map((nomePal) => (
                      <option key={nomePal} value={nomePal}>
                        {nomePal}
                      </option>
                    ))}
                </select>

                {(offsetPopupSpaziLiberi.x !== 0 || offsetPopupSpaziLiberi.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => setOffsetPopupSpaziLiberi({ x: 0, y: 0 })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Centra
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPopupSpaziLiberiAperto(false)}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {(() => {
              const filtrati = spaziLiberiMeseSelezionato.filter((item) => {
                const matchPalestra =
                  filtroPalestraSpaziLiberi === 'tutte' ||
                  item.palestraNome === filtroPalestraSpaziLiberi;
                const matchGiorno =
                  filtroGiornoSpaziLiberi === 'tutti' ||
                  normalizzaGiornoSettimana(item.giorno) ===
                    normalizzaGiornoSettimana(filtroGiornoSpaziLiberi);
                return matchPalestra && matchGiorno;
              });

              return (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
                    <span>
                      Mese:{' '}
                      <strong className="font-mono">{meseSpaziLiberi}</strong>
                      {filtroGiornoSpaziLiberi !== 'tutti' && (
                        <>
                          {' '}
                          · Giorno:{' '}
                          <strong className="capitalize">
                            {filtroGiornoSpaziLiberi}
                          </strong>
                        </>
                      )}
                      {filtroPalestraSpaziLiberi !== 'tutte' && (
                        <>
                          {' '}
                          · Palestra:{' '}
                          <strong>{filtroPalestraSpaziLiberi}</strong>
                        </>
                      )}
                    </span>
                    <span>
                      Spazi liberi trovati: <strong>{filtrati.length}</strong>
                    </span>
                  </div>

                  {filtrati.length === 0 ? (
                    <div className="rounded border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                      Nessuno spazio libero trovato per il mese e i filtri
                      selezionati.
                    </div>
                  ) : (
                    <div className="max-h-[60vh] overflow-y-auto rounded border border-slate-300">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-slate-800 text-[11px] font-bold text-white">
                          <tr>
                            <th className="border-r border-slate-600 px-3 py-2">
                              Data
                            </th>
                            <th className="border-r border-slate-600 px-3 py-2">
                              Giorno
                            </th>
                            <th className="border-r border-slate-600 px-3 py-2">
                              Palestra
                            </th>
                            <th className="border-r border-slate-600 px-3 py-2">
                              Campo
                            </th>
                            <th className="px-3 py-2">Fascia libera</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 bg-white">
                          {filtrati.map((slotLibero, idx) => (
                            <tr
                              key={`${slotLibero.dataIso}-${slotLibero.palestraNome}-${slotLibero.campoLabel}-${slotLibero.oraInizio}-${idx}`}
                              className="hover:bg-emerald-50/60"
                            >
                              <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-900">
                                {formattaDataItSicura(slotLibero.dataIso)}
                              </td>
                              <td className="px-3 py-2 capitalize text-slate-700">
                                {slotLibero.giorno}
                              </td>
                              <td className="px-3 py-2 font-bold text-slate-900">
                                {slotLibero.palestraNome}
                              </td>
                              <td className="px-3 py-2 text-slate-700">
                                {slotLibero.campoLabel}
                              </td>
                              <td className="px-3 py-2">
                                <span className="inline-flex items-center gap-2 rounded border border-emerald-400 bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-emerald-950">
                                  <span>
                                    {slotLibero.oraInizio} – {slotLibero.oraFine}
                                  </span>
                                  <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-sans text-[10px] font-bold text-white">
                                    LIBERO (
                                    {(slotLibero.durataMinuti / 60)
                                      .toFixed(1)
                                      .replace('.0', '')}
                                    h)
                                  </span>
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {popupRiepilogoOreAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupRiepilogoOre"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3
                  id="titoloPopupRiepilogoOre"
                  className="text-base font-bold text-slate-900"
                >
                  Riepilogo ore palestre · Stagione{' '}
                  {annoInizioStagioneTabellone}/
                  {String(annoInizioStagioneTabellone + 1).slice(-2)}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Dal 1 settembre {annoInizioStagioneTabellone} al{' '}
                  {formattaDataItSicura(dataFineRiepilogoOreIso)}; settimane di
                  vacanza incluse. Il doppio campo è conteggiato una sola volta
                  per palestra.
                </p>
                <p className="text-xs text-slate-500">
                  Ore utilizzate calcolate su allenamenti e partite in casa
                  registrati; le trasferte sono escluse.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="selectPeriodoRiepilogoOre"
                  className="text-xs font-semibold text-slate-700"
                >
                  Periodo:
                </label>
                <select
                  id="selectPeriodoRiepilogoOre"
                  value={periodoRiepilogoOre}
                  onChange={(evento) =>
                    setPeriodoRiepilogoOre(
                      evento.target.value as PeriodoRiepilogoOre
                    )
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-violet-600 focus:outline-none"
                >
                  <option value="settimaneTerminate">
                    Fino all&apos;ultima settimana terminata (
                    {formattaDataItSicura(dataFineSettimaneTerminateIso)})
                  </option>
                  <option value="fineStagione">
                    Fino al 30 giugno {annoInizioStagioneTabellone + 1}
                  </option>
                </select>
                <button
                  type="button"
                  onClick={() => setPopupRiepilogoOreAperto(false)}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {caricamentoAllenamenti ? (
              <div className="rounded border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                Caricamento dei dati...
              </div>
            ) : riepilogoOrePalestre.length === 0 ? (
              <div className="rounded border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                Nessuna palestra disponibile per il riepilogo.
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-slate-300">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-800 text-[11px] font-bold text-white">
                    <tr>
                      <th className="border-r border-slate-600 px-3 py-2">
                        Palestra
                      </th>
                      <th className="border-r border-slate-600 px-3 py-2 text-right">
                        Ore totali
                      </th>
                      <th className="border-r border-slate-600 px-3 py-2 text-right">
                        Ore utilizzate
                      </th>
                      <th className="px-3 py-2 text-right">Ore libere</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {riepilogoOrePalestre.map((riepilogo) => (
                      <tr
                        key={riepilogo.palestraNome}
                        className="hover:bg-violet-50/60"
                      >
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {riepilogo.palestraNome}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-slate-700">
                          {(riepilogo.minutiTotali / 60).toLocaleString('it-IT', {
                            maximumFractionDigits: 1,
                          })}{' '}
                          h
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-slate-700">
                          {(riepilogo.minutiUtilizzati / 60).toLocaleString(
                            'it-IT',
                            { maximumFractionDigits: 1 }
                          )}{' '}
                          h
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-emerald-800">
                          {(riepilogo.minutiLiberi / 60).toLocaleString('it-IT', {
                            maximumFractionDigits: 1,
                          })}{' '}
                          h
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                    <tr>
                      <td className="px-3 py-2">Totale</td>
                      {(
                        [
                          'minutiTotali',
                          'minutiUtilizzati',
                          'minutiLiberi',
                        ] as const
                      ).map((campo) => {
                        const minuti = riepilogoOrePalestre.reduce(
                          (totale, palestra) => totale + palestra[campo],
                          0
                        );
                        return (
                          <td
                            key={campo}
                            className="whitespace-nowrap px-3 py-2 text-right font-mono"
                          >
                            {(minuti / 60).toLocaleString('it-IT', {
                              maximumFractionDigits: 1,
                            })}{' '}
                            h
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Popup Tabellone Settimane Settembre - Giugno */}
      {popupTabelloneSettimaneAperto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titoloPopupTabelloneSettimane"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            style={{
              transform: `translate3d(${offsetPopupTabellone.x}px, ${offsetPopupTabellone.y}px, 0)`,
            }}
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
          >
            <div
              onMouseDown={(e) => avviaTrascinamentoPopup('tabellone', e)}
              title="Trascina per spostare la finestra"
              className="mb-3 flex cursor-move items-start justify-between gap-3 border-b border-slate-200 pb-2.5"
            >
              <div>
                <h3
                  id="titoloPopupTabelloneSettimane"
                  className="text-base font-bold text-slate-900"
                >
                  Tabellone Settimane Stagione ({annoInizioStagioneTabellone}/
                  {String(annoInizioStagioneTabellone + 1).slice(-2)}) · Settembre –
                  Giugno
                </h3>
                <p className="text-xs text-slate-500">
                  Clicca su un riquadro settimanale per aprire quella settimana nella
                  griglia oppure applica una matrice fino all&apos;ultima settimana di
                  giugno ({formattaIntervalloSettimanaBreve(
                    infoFineGiugnoCorrente.lunediFineGiugnoIso
                  )}
                  )
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    assegnaMatriceFinoFineGiugnoNelTabellone(
                      lunediCorrenteGrigliaIso,
                      matriceSelezionata
                    )
                  }
                  className="rounded border border-emerald-600 bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                >
                  Assegna &quot;{ottieniEtichettaMatriceBreve(matriceSelezionata)}&quot;
                  fino a fine giugno
                </button>
                {(offsetPopupTabellone.x !== 0 || offsetPopupTabellone.y !== 0) && (
                  <button
                    type="button"
                    onClick={() => setOffsetPopupTabellone({ x: 0, y: 0 })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Centra
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPopupTabelloneSettimaneAperto(false)}
                  className="rounded border border-slate-300 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-800">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Standard
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-0.5 font-semibold text-rose-900">
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  Natale
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Pasqua
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-900">
                  <span className="h-2 w-2 rounded-full bg-indigo-600" />
                  Matrici personalizzate
                </span>
              </div>
              <div className="text-slate-600">
                Chiusura anno sportivo:{' '}
                <strong className="font-mono text-slate-900">
                  {formattaIntervalloSettimanaBreve(
                    infoFineGiugnoCorrente.lunediFineGiugnoIso
                  )}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {mesiTabelloneStagionale.map((meseBlocco) => (
                <div
                  key={`${meseBlocco.anno}-${meseBlocco.meseZeroBased}`}
                  className="rounded border border-slate-200 bg-slate-50/60 p-2.5"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1">
                    <h4 className="text-xs font-bold capitalize text-slate-900">
                      {meseBlocco.etichettaMese}
                    </h4>
                    <span className="text-[10px] font-medium text-slate-500">
                      {meseBlocco.settimane.length} sett.
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {meseBlocco.settimane.map((settItem) => {
                      const matriceSett = ottieniMatriceSettimana(
                        settItem.inizioIso,
                        settItem.fineIso
                      );
                      const etichettaBreve =
                        ottieniEtichettaMatriceBreve(matriceSett);
                      const numVociSettimana = estraiVociMatriceDaSettimana(
                        settItem.inizioIso
                      ).length;
                      const isAttiva =
                        modalitaPeriodo === 'settimana' &&
                        lunediCorrenteGrigliaIso === settItem.inizioIso;
                      const isUltimaGiugno =
                        settItem.inizioIso ===
                        infoFineGiugnoCorrente.lunediFineGiugnoIso;

                      const badgeStyle =
                        etichettaBreve === 'Natale'
                          ? 'border-rose-300 bg-rose-50 text-rose-900'
                          : etichettaBreve === 'Pasqua'
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : etichettaBreve === 'Standard'
                          ? 'border-slate-300 bg-white text-slate-800'
                          : 'border-indigo-300 bg-indigo-50 text-indigo-900';

                      return (
                        <div
                          key={`${meseBlocco.anno}-${meseBlocco.meseZeroBased}-${settItem.inizioIso}`}
                          className={`flex flex-col justify-between rounded border p-2 transition ${
                            isAttiva
                              ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500'
                              : isUltimaGiugno
                              ? 'border-emerald-500 bg-emerald-50/50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              selezionaSettimanaDaRiga(settItem.inizioIso);
                              setPopupTabelloneSettimaneAperto(false);
                            }}
                            title={`Apri settimana ${settItem.etichettaTitolo}`}
                            className="text-left"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[10px] font-bold text-slate-900">
                                {settItem.inizioIso.slice(8, 10)}/
                                {settItem.inizioIso.slice(5, 7)}–
                                {settItem.fineIso.slice(8, 10)}/
                                {settItem.fineIso.slice(5, 7)}
                              </span>
                              {isUltimaGiugno && (
                                <span className="rounded-xs bg-emerald-700 px-1 py-0.5 text-[8px] font-extrabold uppercase text-white">
                                  Fine Giu
                                </span>
                              )}
                            </div>

                            <div className="mt-1">
                              <span
                                className={`inline-block max-w-full truncate rounded border px-1.5 py-0.5 text-[10px] font-bold ${badgeStyle}`}
                                title={matriceSett}
                              >
                                {etichettaBreve}
                              </span>
                            </div>

                            <div className="mt-1 text-[10px] text-slate-500">
                              {numVociSettimana} allenamenti
                            </div>
                          </button>

                          <div className="mt-1.5 border-t border-slate-100 pt-1">
                            <select
                              aria-label={`Assegna matrice a settimana ${settItem.etichettaIntervallo}`}
                              value={matriceSett}
                              onChange={(e) =>
                                assegnaMatriceASettimanaTabellone(
                                  settItem.inizioIso,
                                  e.target.value
                                )
                              }
                              className="w-full rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                            >
                              {nomiMatriciDisponibili.map((nomeM) => (
                                <option key={nomeM} value={nomeM}>
                                  {nomeM}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Popup Palestre & Spazi (Palestre_bollate) */}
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
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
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
                  Palestre &amp; Spazi (Palestre_bollate)
                </h3>
                <p className="text-xs text-slate-500">
                  {spazioInModificaId
                    ? 'Modifica lo spazio palestra, valido per tutta la stagione'
                    : 'Assegna palestra, giorno, fascia oraria e doppio campo per tutta la stagione'}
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
                  className="rounded border border-slate-300 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {errorePopupAllenamenti && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorePopupAllenamenti}
              </div>
            )}

            <form
              onSubmit={(e) => void gestisciSalvaSpazioPalestraBollate(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="selectPalestraSpazio"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Palestra
                  </label>
                  <select
                    id="selectPalestraSpazio"
                    value={palestraSpazioNome}
                    onChange={(e) => setPalestraSpazioNome(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">— Seleziona palestra —</option>
                    {listaPalestre.map((pal) => (
                      <option key={pal.id} value={pal.name}>
                        {pal.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectGiornoSpazio"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Giorno
                  </label>
                  <select
                    id="selectGiornoSpazio"
                    value={giornoSpazio}
                    onChange={(e) => setGiornoSpazio(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs capitalize text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {GIORNI_ALLENAMENTO_ORDINATI.map((g) => (
                      <option key={g} value={g} className="capitalize">
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectOraInizioSpazio"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Ora inizio (hh:mm)
                  </label>
                  <select
                    id="selectOraInizioSpazio"
                    value={oraInizioSpazio}
                    onChange={(e) => gestisciCambioOraInizioSpazio(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {opzioniOraInizioSpazio.map((orarioStr) => (
                      <option key={orarioStr} value={orarioStr}>
                        {orarioStr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectOraFineSpazio"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Ora fine (hh:mm)
                  </label>
                  <select
                    id="selectOraFineSpazio"
                    value={oraFineSpazio}
                    onChange={(e) => setOraFineSpazio(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {opzioniOraFineSpazio.map((orarioStr) => (
                      <option key={orarioStr} value={orarioStr}>
                        {orarioStr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                Disponibilità valida per l&apos;intera stagione sportiva
                {` ${annoInizioStagioneTabellone}/${String(
                  annoInizioStagioneTabellone + 1
                ).slice(-2)} `}(settembre–giugno). La validità delle singole
                squadre si sceglie in <em>Associa team agli spazi</em>.
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={doppioCampoSpazio}
                    onChange={(e) => setDoppioCampoSpazio(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Doppio campo (divide la palestra in Campo 1 e Campo 2)
                  </span>
                </label>

                <input
                  type="text"
                  placeholder="Note spazio (opzionale)"
                  value={noteSpazio}
                  onChange={(e) => setNoteSpazio(e.target.value)}
                  className="min-w-52 flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />

                <div className="flex items-center gap-2">
                  {spazioInModificaId && (
                    <button
                      type="button"
                      onClick={resettaFormSpazio}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Annulla modifica
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={salvataggioSpazioInCorso}
                    className="rounded bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {salvataggioSpazioInCorso
                      ? 'Salvataggio...'
                      : spazioInModificaId
                      ? 'Aggiorna spazio'
                      : 'Assegna spazio'}
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-4 border-t border-slate-200 pt-3">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Spazi assegnati ({assegnazioniPalestre.length})
              </h4>

              {totaleSpaziDuplicati > 0 && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <span>
                    Trovate {totaleSpaziDuplicati} righe duplicate. Le note
                    diverse non vengono accorpate; nessuna associazione sarà
                    cancellata.
                  </span>
                  <button
                    type="button"
                    onClick={() => void gestisciConsolidaSpaziDuplicati()}
                    disabled={
                      caricamentoAllenamenti ||
                      operazioneSettimanaInCorso ||
                      salvataggioSpazioInCorso ||
                      salvataggioAssociazioneInCorso ||
                      puliziaAssociazioniInCorso
                    }
                    className="rounded border border-amber-400 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {operazioneSettimanaInCorso
                      ? 'Operazione in corso...'
                      : 'Accorpa spazi identici'}
                  </button>
                </div>
              )}

              {assegnazioniPalestre.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nessuno spazio ancora assegnato in Palestre_bollate.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 rounded border border-slate-200">
                  {assegnazioniPalestre.map((spazio) => {
                    return (
                      <div
                        key={spazio.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">
                            {spazio.palestraNome}
                          </span>
                          <span className="ml-2 capitalize text-slate-600">
                            {spazio.giorno}
                          </span>
                          <span className="ml-2 font-mono text-[11px] text-slate-800">
                            {spazio.oraInizio}–{spazio.oraFine}
                          </span>
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                            Intera stagione (settembre–giugno)
                          </span>
                          {spazio.doppioCampo && (
                            <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                              Doppio campo
                            </span>
                          )}
                          {spazio.note && (
                            <span className="ml-2 text-[11px] text-slate-500">
                              — {spazio.note}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => iniziaModificaSpazio(spazio)}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                          >
                            Modifica
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void gestisciToggleDoppioCampoSpazio(spazio)
                            }
                            className={`rounded border px-2 py-1 text-[11px] font-medium ${
                              spazio.doppioCampo
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {spazio.doppioCampo ? 'Campo unico' : 'Doppio campo'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              apriPopupAssociaTeam(
                                spazio.id,
                                1,
                                spazio.oraInizio
                              )
                            }
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            + Team
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void gestisciEliminaSpazioPalestraBollate(spazio.id)
                            }
                            className="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                          >
                            Rimuovi
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Storico programmazione spazi ({storicoProgrammazione.length})
                </h4>
                <button
                  type="button"
                  onClick={() => void caricaStoricoProgrammazioneDb()}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  Aggiorna storico
                </button>
              </div>

              {storicoProgrammazione.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Nessuna modifica registrata finora nello storico di programmazione.
                </p>
              ) : (
                <div className="max-h-40 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-slate-50/50">
                  {storicoProgrammazione.slice(0, 20).map((ev) => {
                    const etichettaAmb =
                      ev.ambito === 'settimanaSingola'
                        ? 'solo settimana'
                        : ev.ambito === 'finoFineGiugno'
                        ? 'fino a fine giugno'
                        : 'dalla settimana in poi';
                    return (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                            {ev.azione}
                          </span>
                          <span className="ml-2 font-semibold text-slate-900">
                            {ev.palestraNome}
                          </span>
                          <span className="ml-1.5 capitalize text-slate-600">
                            {ev.giorno} {ev.oraInizio}–{ev.oraFine}
                          </span>
                          <span className="ml-1.5 text-[10px] text-slate-500">
                            · sett.{' '}
                            {formattaIntervalloSettimanaBreve(
                              ev.settimanaInizioIso
                            )}{' '}
                            ({etichettaAmb})
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {formattaDataItSicura(ev.registratoIl)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Popup Associa Team agli Spazi */}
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
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded border border-slate-300 bg-white p-5 shadow-xl"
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
                  {associazioneInModificaId
                    ? 'Modifica Allenamento Squadra'
                    : 'Associa Team agli Spazi'}
                </h3>
                <p className="text-xs text-slate-500">
                  Scegli spazio, settimana, ora d&apos;inizio, durata, campo e
                  squadra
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
                  className="rounded border border-slate-300 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Chiudi
                </button>
              </div>
            </div>

            {errorePopupAllenamenti && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorePopupAllenamenti}
              </div>
            )}

            {calcoloAnteprimaAssociazione.haAvviso && (
              <div className="mb-3 space-y-2 rounded border border-amber-400 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                <div className="font-bold text-amber-900">
                  Attenzione: rilevata incongruenza o sovrapposizione oraria
                </div>
                {calcoloAnteprimaAssociazione.eccedePalestra && (
                  <div>{calcoloAnteprimaAssociazione.messaggioEccedePalestra}</div>
                )}
                {calcoloAnteprimaAssociazione.haAccavallamento && (
                  <div className="space-y-2">
                    <div>
                      {calcoloAnteprimaAssociazione.messaggioAccavallamento}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-white/90 px-2.5 py-1.5">
                      <span className="text-[11px] text-slate-700">
                        Puoi rimuovere l&apos;allenamento in conflitto oppure
                        mantenere entrambe le squadre forzando la
                        sovrapposizione.
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={
                            operazioneSettimanaInCorso ||
                            rimozioneConflittoInCorso ||
                            salvataggioAssociazioneInCorso ||
                            puliziaAssociazioniInCorso
                          }
                          onClick={() =>
                            void gestisciCancellaConflittiEInserisciNuovo()
                          }
                          className="rounded border border-red-700 bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {rimozioneConflittoInCorso
                            ? 'Rimozione e salvataggio...'
                            : 'Cancella conflitto e inserisci'}
                        </button>
                        <button
                          type="button"
                          disabled={
                            operazioneSettimanaInCorso ||
                            rimozioneConflittoInCorso ||
                            salvataggioAssociazioneInCorso ||
                            puliziaAssociazioniInCorso
                          }
                          onClick={() =>
                            void eseguiSalvataggioAssociazioneTeam(true)
                          }
                          className="rounded border border-amber-700 bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          {salvataggioAssociazioneInCorso
                            ? 'Salvataggio forzato...'
                            : 'Forza sovrapposizione'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => void gestisciSalvaAssociazioneTeam(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="selectSpazioAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Spazio (Palestre_bollate)
                  </label>
                  <select
                    id="selectSpazioAssociazione"
                    value={assegnazioneSceltaId}
                    onChange={(e) => {
                      const nuovoId = e.target.value;
                      setAssegnazioneSceltaId(nuovoId);
                      const spazioSel = assegnazioniPalestre.find(
                        (s) => s.id === nuovoId
                      );
                      if (spazioSel) {
                        if (!spazioSel.doppioCampo) {
                          setCampoAssociazione(1);
                        }
                        const inizioSpazio = estraiOrarioFlessibile(
                          spazioSel.oraInizio
                        );
                        if (orarioHhMmValido(inizioSpazio)) {
                          setOraInizioAssociazione(inizioSpazio);
                        }
                      }
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">— Seleziona spazio —</option>
                    {assegnazioniPalestre.map((spazio) => (
                      <option key={spazio.id} value={spazio.id}>
                        {spazio.palestraNome} · {spazio.giorno} ({spazio.oraInizio}–
                        {spazio.oraFine}){spazio.doppioCampo ? ' · Doppio campo' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectSettimanaAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Settimana
                  </label>
                  <select
                    id="selectSettimanaAssociazione"
                    value={settimanaRiferimentoAssociazioneIso}
                    onChange={(e) =>
                      setSettimanaRiferimentoAssociazioneIso(e.target.value)
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {opzioniSettimaneSelezione.map((sett) => (
                      <option key={sett.inizioIso} value={sett.inizioIso}>
                        {sett.etichettaIntervallo}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectAmbitoAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Validità
                  </label>
                  <select
                    id="selectAmbitoAssociazione"
                    value={ambitoAssociazione}
                    onChange={(evento) =>
                      setAmbitoAssociazione(
                        evento.target.value === 'settimanaSingola'
                          ? 'settimanaSingola'
                          : 'finoFineGiugno'
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="settimanaSingola">
                      Solo settimana selezionata
                    </option>
                    <option value="finoFineGiugno">
                      Dalla settimana scelta fino a fine giugno
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inputOraInizioAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Ora inizio (hh:mm)
                  </label>
                  <input
                    id="inputOraInizioAssociazione"
                    type="text"
                    inputMode="numeric"
                    placeholder="18:00"
                    value={oraInizioAssociazione}
                    onChange={(e) => setOraInizioAssociazione(e.target.value)}
                    onBlur={() => {
                      const formattata = estraiOrarioFlessibile(
                        oraInizioAssociazione
                      );
                      if (orarioHhMmValido(formattata)) {
                        setOraInizioAssociazione(formattata);
                      }
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="selectDurataAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Durata
                  </label>
                  <select
                    id="selectDurataAssociazione"
                    value={String(durataAssociazioneOre)}
                    onChange={(e) =>
                      setDurataAssociazioneOre(
                        Number(e.target.value) as DurataAllenamentoOre
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {OPZIONI_DURATA_ALLENAMENTO.map((opz) => (
                      <option key={opz.valore} value={String(opz.valore)}>
                        {opz.etichetta}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700">
                Intervallo calcolato:{' '}
                <strong className="font-mono text-slate-900">
                  {calcoloAnteprimaAssociazione.inizioPulito || '--:--'} –{' '}
                  {calcoloAnteprimaAssociazione.oraFineCalcolata}
                </strong>{' '}
                (
                <strong>
                  {OPZIONI_DURATA_ALLENAMENTO.find(
                    (o) => o.valore === durataAssociazioneOre
                  )?.etichetta ?? `${durataAssociazioneOre}h`}
                </strong>
                ) · Settimana:{' '}
                <strong className="text-slate-900">
                  {formattaIntervalloSettimanaBreve(
                    calcoloAnteprimaAssociazione.lunediTargetIso
                  )}
                </strong>
                {assegnazioneSelezionataObj && (
                  <>
                    {' '}
                    · Fascia palestra:{' '}
                    <span className="font-mono">
                      {assegnazioneSelezionataObj.oraInizio}–
                      {assegnazioneSelezionataObj.oraFine}
                    </span>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="selectTeamAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Squadra
                  </label>
                  <select
                    id="selectTeamAssociazione"
                    value={teamAssociazioneId}
                    onChange={(e) => {
                      const nuovoTeamId = e.target.value;
                      setTeamAssociazioneId(nuovoTeamId);
                      setMostraTutteAssociazioniNelPopup(false);
                      if (nuovoTeamId) {
                        setColoreScelto(ottieniColoreTeam(nuovoTeamId));
                      }
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">— Seleziona squadra —</option>
                    {listaSquadre.map((sq) => (
                      <option key={sq.id} value={sq.id}>
                        {sq.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="selectCampoAssociazione"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Campo
                  </label>
                  <select
                    id="selectCampoAssociazione"
                    value={String(campoAssociazione)}
                    onChange={(e) =>
                      setCampoAssociazione(Number(e.target.value) === 2 ? 2 : 1)
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="1">Campo 1</option>
                    {assegnazioneSelezionataObj?.doppioCampo && (
                      <option value="2">Campo 2</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Colore univoco per allenatore
                    {allenatoreSquadraSelezionataPopup && (
                      <span className="ml-1.5 font-semibold text-indigo-700">
                        ({allenatoreSquadraSelezionataPopup.etichetta}
                        {allenatoreSquadraSelezionataPopup.squadre.length > 0 &&
                          ` · ${allenatoreSquadraSelezionataPopup.squadre
                            .map((s) => s.name)
                            .join(', ')}`}
                        )
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={riassegnaTuttiColoriUnivoci}
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Riassegna tutti univoci
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {PALETTE_COLORI_SQUADRE.map((col) => {
                    const selezionato =
                      coloreScelto.toLowerCase() === col.hex.toLowerCase();
                    const coachAssegnatiColore =
                      mappaColoreAllenatoriAssegnati.get(col.hex.toLowerCase()) ??
                      [];
                    const etichettaCoach =
                      coachAssegnatiColore.length > 0
                        ? coachAssegnatiColore
                            .map((c) => c.etichetta)
                            .join(', ')
                        : 'Libero';

                    return (
                      <button
                        key={col.hex}
                        type="button"
                        onClick={() =>
                          applicaColoreAdAllenatoreDiSquadra(
                            teamAssociazioneId,
                            col.hex
                          )
                        }
                        title={`${col.nome} — Allenatore: ${etichettaCoach}`}
                        className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${
                          selezionato
                            ? 'border-slate-900 ring-2 ring-slate-900/30'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: col.hex }}
                      >
                        <span className="text-slate-900">{col.nome}</span>
                        <span className="max-w-28 truncate rounded bg-white/80 px-1 py-0.2 text-[10px] font-semibold text-slate-800">
                          {coachAssegnatiColore.length > 0
                            ? coachAssegnatiColore
                                .map((c) => c.etichetta)
                                .join(', ')
                            : 'Libero'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  placeholder="Note allenamento (opzionale)"
                  value={noteAssociazioneTeam}
                  onChange={(e) => setNoteAssociazioneTeam(e.target.value)}
                  className="min-w-52 flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />

                <div className="flex items-center gap-2">
                  {associazioneInModificaId && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssociazioneInModificaId(null);
                        setNoteAssociazioneTeam('');
                        setAmbitoAssociazione('finoFineGiugno');
                      }}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Nuovo inserimento
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={
                      salvataggioAssociazioneInCorso ||
                      operazioneSettimanaInCorso ||
                      puliziaAssociazioniInCorso
                    }
                    className="rounded bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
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

            <div className="mt-4 border-t border-slate-200 pt-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {mostraTutteAssociazioniNelPopup || !teamAssociazioneId
                    ? `Associazioni attive (${associazioniAllenamenti.length})`
                    : `Associazioni di ${
                        nomeSquadraSelezionataPopup || 'squadra selezionata'
                      } (${associazioniFiltratePopup.length} su ${
                        associazioniAllenamenti.length
                      })`}
                </h4>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      operazioneSettimanaInCorso ||
                      salvataggioAssociazioneInCorso ||
                      puliziaAssociazioniInCorso ||
                      caricamentoAllenamenti
                    }
                    onClick={() => void gestisciPulisciAssociazioniTeam()}
                    className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                  >
                    {puliziaAssociazioniInCorso
                      ? 'Pulizia in corso...'
                      : 'Pulisci tutte le associazioni'}
                  </button>
                  {teamAssociazioneId && associazioniAllenamenti.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setMostraTutteAssociazioniNelPopup((prev) => !prev)
                      }
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {mostraTutteAssociazioniNelPopup
                        ? `Filtra solo ${nomeSquadraSelezionataPopup || 'squadra'}`
                        : `Mostra tutte (${associazioniAllenamenti.length})`}
                    </button>
                  )}
                </div>
              </div>

              {associazioniFiltratePopup.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {teamAssociazioneId && !mostraTutteAssociazioniNelPopup
                    ? `Nessuna associazione registrata per ${
                        nomeSquadraSelezionataPopup || 'questa squadra'
                      }.`
                    : 'Nessuna squadra ancora associata agli spazi.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200 rounded border border-slate-200">
                  {associazioniFiltratePopup.map((assocItem) => {
                    const spazioCollegato = assegnazioniPalestre.find(
                      (s) => s.id === assocItem.assegnazioneId
                    );
                    const inModifica = assocItem.id === associazioneInModificaId;
                    const oraFineVisualizzata =
                      assocItem.oraFineSlot ||
                      calcolaFineSlotDefault(
                        assocItem.oraSlot,
                        spazioCollegato
                      );
                    return (
                      <div
                        key={assocItem.id}
                        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                          inModifica ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-block h-3.5 w-3.5 rounded border border-slate-400"
                            style={{
                              backgroundColor: ottieniColoreTeam(
                                assocItem.teamId,
                                0,
                                assocItem.teamNome
                              ),
                            }}
                          />
                          <span className="font-semibold text-slate-900">
                            {assocItem.teamNome}
                          </span>
                          <span className="font-mono text-[11px] text-slate-700">
                            {assocItem.oraSlot}–{oraFineVisualizzata}
                          </span>
                          {spazioCollegato?.doppioCampo && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              Campo {assocItem.campo}
                            </span>
                          )}
                          <span className="text-slate-600">
                            {spazioCollegato
                              ? `${spazioCollegato.palestraNome} · ${spazioCollegato.giorno}`
                              : 'Spazio rimosso'}
                          </span>
                          {assocItem.noteAllenamento && (
                            <span className="text-[11px] text-slate-500">
                              — {assocItem.noteAllenamento}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={
                              operazioneSettimanaInCorso ||
                              puliziaAssociazioniInCorso
                            }
                            onClick={() => iniziaModificaAssociazione(assocItem)}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                          >
                            Modifica
                          </button>
                          <button
                            type="button"
                            disabled={
                              operazioneSettimanaInCorso ||
                              salvataggioAssociazioneInCorso ||
                              puliziaAssociazioniInCorso
                            }
                            onClick={() =>
                              void gestisciRimuoviAssociazioneSettimana(
                                assocItem.id
                              )
                            }
                            title="Rimuovi l'associazione solo dalla settimana visualizzata"
                            className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
                          >
                            Questa settimana
                          </button>
                          <button
                            type="button"
                            disabled={
                              operazioneSettimanaInCorso ||
                              salvataggioAssociazioneInCorso ||
                              puliziaAssociazioniInCorso
                            }
                            onClick={() =>
                              void gestisciRimuoviAssociazione(assocItem.id)
                            }
                            title="Rimuovi l'associazione per tutta la sua validità"
                            className="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                          >
                            Tutta la validità
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}