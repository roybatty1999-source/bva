export type TipoCampoGara = 'Casa' | 'Trasferta' | 'N/A';
export type ModalitaFiltroPeriodo = 'mese' | 'settimana' | 'giorno';
export type SezionePrincipale = 'calendario' | 'allenamenti' | 'magazzino';
export type TipoAggiuntaEntita =
  | 'squadra'
  | 'evento'
  | 'avversario'
  | 'staff'
  | 'palestra';

export type ArticoloMagazzino =
  | 'Felpe'
  | 'Borse'
  | 'Zaini'
  | 'Magliette da gara'
  | 'Magliette pregara'
  | 'Polo'
  | 'T-shirt'
  | 'Calzoncini';

export type TagliaMagazzino = 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'Unica';

export type TipoMovimentoMagazzino = 'carico' | 'assegnazione' | 'distribuzione';

export interface MovimentoMagazzino {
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

export interface DettaglioGiacenzaCella {
  totale: number;
  assegnati: number;
  disponibili: number;
}

export interface OpzioneEntita {
  id: string;
  name: string;
  allenatore?: string;
}

export interface PalestraDettaglio {
  id: string;
  name: string;
  indirizzo: string;
  comune: string;
  provincia: string;
}

export interface PartitaRecord {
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

export interface SegnalazioneGara {
  tipo:
    | 'stessaSquadraGiorno'
    | 'stessaPalestraOrario'
    | 'stessoStaffGiorno'
    | 'coincidenzaAllenamento';
  titolo: string;
  dettaglio: string;
}

export interface EsitoControlloCalendario {
  eseguitoIl: string;
  totalePartiteAnalizzate: number;
  partiteCoinvolteIds: Set<string>;
  dettaglioPerPartita: Map<string, SegnalazioneGara[]>;
}

export interface PayloadPartitaDb {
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

export interface BozzaValidazione {
  payload: PayloadPartitaDb;
  palestraSelezionata: PalestraDettaglio | null;
  partiteDelGiorno: PartitaRecord[];
  segnalazioni: SegnalazioneGara[];
}

export interface InfoPopupPalestra {
  nomePalestra: string;
  dettaglio: PalestraDettaglio | null;
}

export interface InfoPopupStaff {
  intestazioneGara: string;
  allenatore: string;
  dirigente: string;
  refertista: string;
  dae: string;
  addettoArbitro: string;
  arbitro: string;
}

export interface InfoPopupNote {
  intestazioneGara: string;
  note: string;
}

export interface AssegnazioneSpazioPalestra {
  id: string;
  palestraNome: string;
  giorno: string;
  oraInizio: string;
  oraFine: string;
  doppioCampo: boolean;
  note: string;
}

export interface SlotOrarioAssegnato {
  oraInizioSlot: string;
  oraFineSlot: string;
}

export interface AssociazioneAllenamentoTeam {
  id: string;
  assegnazioneId: string;
  validitaDa?: string;
  validitaA?: string;
  oraSlot: string;
  oraFineSlot?: string;
  teamId: string;
  teamNome: string;
  campo: 1 | 2;
  coloreTeam: string;
  noteAllenamento: string;
}

export interface ColonnaPalestraGruppo {
  chiavePalestra: string;
  palestraNome: string;
  doppioCampo: boolean;
}

export interface SottocolonnaCampo {
  chiaveColonna: string;
  chiavePalestra: string;
  palestraNome: string;
  doppioCampo: boolean;
  numeroCampo: 1 | 2;
  etichettaCampo: string;
}

export interface CampoRicercabileProps {
  idInput: string;
  etichetta: string;
  placeholder: string;
  testoRicerca: string;
  opzioni: OpzioneEntita[];
  obbligatorio?: boolean;
  onCambioTesto: (nuovoTesto: string) => void;
  onSelezionaOpzione: (opzione: OpzioneEntita) => void;
}


