import React, { useState } from 'react';

export interface GuidaFunzionalitaHelpProps {
  aperta: boolean;
  onChiudi: () => void;
}

const CAPITOLI = [
  { id: 'copertina', titolo: 'Intestazione' },
  { id: '1', titolo: '1. Calendario' },
  { id: '2', titolo: '2. Palestre / Allenamenti' },
  { id: '3', titolo: '3. Magazzino' },
  { id: '4', titolo: '4. Pulsanti per Servizio' },
] as const;

export default function GuidaFunzionalitaHelp({
  aperta,
  onChiudi,
}: GuidaFunzionalitaHelpProps) {
  const [capitoloAttivo, setCapitoloAttivo] = useState<string>('copertina');

  if (!aperta) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titoloGuidaHelp"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-slate-300 bg-white shadow-xl">
        {/* Intestazione superiore */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#1E3A5F]">
              GESTIONE SPORTIVA BOLLATE VOLLEY ACADEMY
            </p>
            <h2
              id="titoloGuidaHelp"
              className="text-sm font-semibold text-slate-700"
            >
              Guida Completa alle Funzionalità per l&apos;Utente
            </h2>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Chiudi
          </button>
        </div>

        {/* Barra navigazione capitoli (ogni capitolo su una propria pagina/vista) */}
        <nav
          aria-label="Capitoli della guida"
          className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5"
        >
          {CAPITOLI.map((cap) => {
            const attivo = capitoloAttivo === cap.id;
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => setCapitoloAttivo(cap.id)}
                className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  attivo
                    ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {cap.titolo}
              </button>
            );
          })}
        </nav>

        {/* Contenuto del capitolo attivo */}
        <div className="flex-1 overflow-y-auto p-5 text-xs leading-relaxed text-slate-800">
          {capitoloAttivo === 'copertina' && (
            <section className="flex min-h-[340px] flex-col justify-center rounded bg-[#1E3A5F] p-8 text-white">
              <h3 className="text-2xl font-bold tracking-tight">
                GESTIONE SPORTIVA BOLLATE VOLLEY ACADEMY
              </h3>
              <p className="mt-3 text-sm font-semibold text-slate-200">
                Guida Completa alle Funzionalità per l&apos;Utente
              </p>
              <p className="mt-5 max-w-2xl text-xs leading-relaxed text-slate-100">
                Questa guida raccoglie in modo semplice e chiaro tutto ciò che
                puoi fare con il gestionale, suddiviso nei tre servizi
                principali: Calendario, Palestre / Allenamenti e Magazzino,
                insieme all&apos;elenco completo dei pulsanti e delle loro
                funzionalità.
              </p>
              <p className="mt-6 text-xs text-slate-300">
                Servizi inclusi: Calendario · Palestre / Allenamenti ·
                Magazzino
              </p>
            </section>
          )}

          {capitoloAttivo === '1' && (
            <section className="space-y-3">
              <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                <span className="mr-1.5 text-[#0F766E]">1.</span>
                Servizio Calendario
              </h3>
              <p className="text-slate-700">
                Permette di organizzare tutte le partite della stagione,
                assegnare lo staff, individuare eventuali sovrapposizioni o
                conflitti e stampare il riepilogo settimanale.
              </p>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>
                    Inserimento, modifica ed eliminazione delle partite:
                  </strong>{' '}
                  puoi gestire numero gara, evento, squadra, avversario, data
                  (con selettore rapido a calendario e calcolo automatico del
                  giorno della settimana), orario, campo (Casa, Trasferta, N/A),
                  palestra (con visualizzazione immediata di indirizzo, comune e
                  provincia), ruoli dello staff e note.
                </li>
                <li>
                  <strong>Compilazione automatica dello staff:</strong> quando
                  scegli una squadra, vengono compilati in automatico i
                  nominativi associati ai ruoli Allenatore, 2° Allenatore,
                  Dirigente, Refertista, DAE e Addetto Arbitro, lasciandoti la
                  libertà di modificare i campi e inserire l&apos;Arbitro.
                </li>
                <li>
                  <strong>Controllo conflitti e sovrapposizioni:</strong> il
                  sistema ti avvisa in caso di criticità durante il salvataggio o
                  la verifica del calendario:
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                    <li>
                      <strong>Stessa squadra nello stesso giorno:</strong> se
                      una squadra ha più partite nella stessa data.
                    </li>
                    <li>
                      <strong>Stessa palestra nello stesso orario:</strong> se
                      due partite sono previste nello stesso impianto alla stessa
                      ora.
                    </li>
                    <li>
                      <strong>Sovrapposizioni dello staff:</strong> se una
                      stessa persona risulta impegnata nello stesso giorno e
                      nello stesso orario su due partite, sia con lo stesso ruolo
                      sia con ruoli diversi (ad esempio Dirigente in una gara e
                      Refertista in un&apos;altra contemporanea).
                    </li>
                    <li>
                      <strong>Coincidenza con gli allenamenti:</strong> se
                      l&apos;orario della gara coincide con un allenamento della
                      stessa squadra o con l&apos;occupazione della palestra.
                    </li>
                  </ul>
                </li>
                <li>
                  <strong>Stato variazione gara (Var):</strong> un interruttore
                  rapido permette di segnalare le partite in variazione e
                  metterle in evidenza.
                </li>
                <li>
                  <strong>Dettaglio rapido su ogni partita:</strong> puoi
                  consultare in un attimo indirizzo della palestra, staff
                  assegnato e note della gara.
                </li>
                <li>
                  <strong>Filtri e partite disputate:</strong> puoi filtrare le
                  gare per numero, periodo (mese, settimana da lunedì a
                  domenica, giorno), giorno della settimana, evento, avversario,
                  palestra, squadra, campo o sole partite in conflitto, oltre a
                  scegliere se mostrare o nascondere le partite già disputate.
                </li>
                <li>
                  <strong>
                    Stampa settimanale e segnalazione delle sovrapposizioni:
                  </strong>{' '}
                  quando filtri per settimana, puoi stampare il prospetto
                  settimanale con:
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                    <li>
                      <strong>Evidenziazione in rosso:</strong> il nominativo
                      dello staff in sovrapposizione nello stesso giorno e
                      orario viene evidenziato con sfondo rosso.
                    </li>
                    <li>
                      <strong>Riga finale di controllo per colonna:</strong> in
                      fondo a ciascuna colonna dello staff (da Allenatore ad
                      Arbitro) compare una riga di riepilogo in verde o rosso a
                      seconda della presenza di sovrapposizioni.
                    </li>
                    <li>
                      <strong>Pulsante Stampa:</strong> si colora di rosso solo
                      quando hai selezionato una settimana e in quella settimana
                      sono presenti sovrapposizioni dello staff.
                    </li>
                  </ul>
                </li>
                <li>
                  <strong>Gestione archivi e anagrafiche:</strong> puoi
                  aggiungere e aggiornare facilmente Squadre, Eventi, Avversari,
                  Staff e Palestre.
                </li>
              </ul>
            </section>
          )}

          {capitoloAttivo === '2' && (
            <section className="space-y-3">
              <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                <span className="mr-1.5 text-[#0F766E]">2.</span>
                Servizio Palestre / Allenamenti
              </h3>
              <p className="text-slate-700">
                Consente di pianificare l&apos;utilizzo degli impianti sportivi e
                la distribuzione delle squadre nei vari giorni, fasce orarie e
                settimane della stagione, appoggiandosi allo storico della
                programmazione, alla propagazione temporale, alle matrici
                settimanali e al tabellone annuale (settembre–giugno).
              </p>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Gestione spazi, fasce orarie e campi:</strong> puoi
                  organizzare giorni e fasce orarie su ciascuna palestra,
                  distinguendo impianti a campo unico o doppio campo (con Campo 1
                  e Campo 2 affiancati al 50% / 50% della larghezza) e
                  associando le squadre con colori univoci, orario di inizio,
                  durata (da 1h a 3h con passi da 30 minuti) e note, con
                  controllo di sforamento rispetto all&apos;orario assegnato alla
                  palestra e risoluzione guidata delle sovrapposizioni.
                </li>
                <li>
                  <strong>Validità degli spazi e delle associazioni:</strong>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                    <li>
                      <strong>Spazio palestra:</strong> la disponibilità
                      vale per tutta la stagione sportiva (settembre–giugno).
                      Ogni fascia palestra viene registrata una sola volta e
                      riutilizzata dalle matrici.
                    </li>
                    <li>
                      <strong>Associazione squadra-spazio:</strong> nel popup{' '}
                      <em>Associa team agli spazi</em> puoi limitarla alla
                      settimana scelta oppure mantenerla da quella settimana
                      fino a fine giugno. La validità settimanale è memorizzata
                      nell&apos;associazione, non creando copie dello spazio.
                    </li>
                    <li>
                      <strong>Pulizia associazioni:</strong> il pulsante{' '}
                      <em>Pulisci tutte le associazioni</em> elimina, dopo
                      conferma, tutte le associazioni dal database senza
                      cancellare gli spazi palestra o le matrici salvate.
                    </li>
                    <li>
                      <strong>Accorpa spazi identici:</strong> ricollega le
                      associazioni al record mantenuto e rimuove le righe
                      duplicate solo quando coincidono palestra, giorno,
                      orario, doppio campo e note.
                    </li>
                    <li>
                      <strong>Storico programmazione:</strong> registra ogni
                      operazione (Inserimento, Modifica, Doppio campo,
                      Eliminazione) con ambito, palestra, giorno, orario e
                      data/ora, permettendoti di consultarlo nel popup{' '}
                      <em>Palestre &amp; Spazi</em> o svuotarne la vista locale.
                    </li>
                  </ul>
                </li>
                <li>
                  <strong>Riepilogo ore annuali:</strong> il pulsante{' '}
                  <em>Ore annuali</em> mostra, per ogni palestra, le ore
                  disponibili, quelle utilizzate dagli allenamenti registrati e
                  quelle libere fino all&apos;ultima settimana terminata o fino
                  al 30 giugno, a scelta. Include le settimane festive e
                  conteggia il doppio campo una sola volta per palestra; le
                  partite casalinghe sono conteggiate, mentre le trasferte sono
                  escluse.
                </li>
                <li>
                  <strong>Matrici delle settimane (creazione, salvataggio, applicazione, svuotamento e cancellazione):</strong>{' '}
                  le matrici sono modelli settimanali riutilizzabili che
                  registrano gli allenamenti (palestra, giorno, fascia/slot,
                  campo, squadra, colore e note):
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                    <li>
                      <strong>Salvare e applicare:</strong>{' '}
                      <em>Salva sett. in matrice</em> acquisisce gli allenamenti
                      della settimana visibile in griglia nella matrice
                      selezionata (aggiornando il contatore);{' '}
                      <em>Applica matrice</em> sostituisce la programmazione
                      della sola settimana attualmente visualizzata con le voci
                      della matrice selezionata; le altre settimane restano
                      invariate e le voci applicate in precedenza a quella
                      settimana vengono sostituite. <em>Applica a tutto l&apos;anno
                      sportivo</em> sostituisce invece le associazioni visibili
                      in tutte le settimane da settembre a giugno con la matrice
                      selezionata.
                    </li>
                    <li>
                      <strong>Creazione:</strong> dal pannello{' '}
                      <em>Duplica / Matrici</em> puoi creare nuove matrici
                      personalizzate (es. per periodi di torneo o festività),
                      che diventano subito selezionabili nella barra e nel
                      tabellone stagionale.
                    </li>
                    <li>
                      <strong>Regola su Settimana standard vs matrici personalizzate:</strong>{' '}
                      la matrice <em>Settimana standard</em> è sempre presente e{' '}
                      <strong>incancellabile</strong> — può essere solo{' '}
                      <strong>svuotata</strong> tramite <em>Svuota standard</em>{' '}
                      / <em>Svuota</em>. Le matrici personalizzate invece
                      possono essere <strong>cancellate</strong>; se elimini la
                      matrice attualmente selezionata o assegnata a delle
                      settimane, il sistema torna automaticamente a{' '}
                      <em>Settimana standard</em>.
                    </li>
                  </ul>
                </li>
                <li>
                  <strong>Duplicazione tra settimane e cancellazione della settimana:</strong>{' '}
                  nel pannello <em>Duplica / Matrici</em> puoi copiare gli
                  allenamenti da una <em>Settimana origine</em> a una{' '}
                  <em>Settimana destinazione</em> (diversa dall&apos;origine),
                  spuntando <em>Svuota prima la settimana di destinazione</em> se
                  vuoi ripulire la destinazione prima di copiare; al termine la
                  vista si posiziona sulla settimana di destinazione. Con{' '}
                  <em>Cancella settimana</em>, invece, elimini gli allenamenti
                  della settimana attualmente visualizzata in griglia e gli
                  eventuali spazi espliciti creati per quella specifica
                  settimana.
                </li>
                <li>
                  <strong>Tabellone annuale / stagionale (Settembre–Giugno):</strong>{' '}
                  aprendo <em>Tabellone Set–Giu</em> compare la mappa completa
                  della stagione da settembre a giugno divisa per mesi e
                  settimane (lunedì–domenica). Ogni riquadro settimanale mostra
                  il badge della matrice attiva (rilevata automaticamente per
                  periodi come Natale o Pasqua oppure assegnata manualmente), il
                  numero di allenamenti della settimana e un menu a tendina per
                  assegnare o cambiare la matrice di quella settimana; cliccando
                  sul riquadro apri direttamente quella settimana nella griglia
                  principale. Il menu assegna solo la matrice: per applicarne
                  gli allenamenti usa <em>Applica sett.</em> sulla settimana
                  aperta oppure <em>Applica fino a fine giugno</em> per
                  distribuirli sulle settimane successive; per sostituire
                  l&apos;intera stagione usa <em>Applica a tutto l&apos;anno sportivo</em>.
                </li>
                <li>
                  <strong>Incrocio con le partite casalinghe:</strong> le gare
                  casalinghe (sempre a campo unico) vengono mostrate nella
                  griglia per il periodo selezionato in modo da evitare
                  sovrapposizioni con gli allenamenti.
                </li>
              </ul>
            </section>
          )}

          {capitoloAttivo === '3' && (
            <section className="space-y-3">
              <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                <span className="mr-1.5 text-[#0F766E]">3.</span>
                Servizio Magazzino
              </h3>
              <p className="text-slate-700">
                Permette di tenere sotto controllo l&apos;abbigliamento e il
                materiale sportivo, seguendo ogni movimento dalla ricezione alla
                consegna.
              </p>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Articoli e taglie:</strong> gestisce Felpe, Borse,
                  Zaini, Magliette da gara, Magliette pregara, Polo, T-shirt e
                  Calzoncini, con le taglie S, M, L, XL, XXL e Unica (senza
                  richiesta di taglia per Borse e Zaini).
                </li>
                <li>
                  <strong>Movimenti di magazzino:</strong> puoi registrare nuovi
                  arrivi (carichi), assegnazioni in attesa di consegna e
                  consegne effettuate (distribuzioni).
                </li>
                <li>
                  <strong>Situazione giacenze sempre aggiornata:</strong> il
                  sistema calcola in automatico il totale presente in magazzino,
                  quanto è assegnato in attesa di consegna, la disponibilità
                  ancora libera e il totale già distribuito.
                </li>
              </ul>
            </section>
          )}

          {capitoloAttivo === '4' && (
            <section className="space-y-4">
              <h3 className="border-b-2 border-[#1E3A5F] pb-1.5 text-sm font-bold text-[#1E3A5F]">
                <span className="mr-1.5 text-[#0F766E]">4.</span>
                Elenco dei Pulsanti e Loro Funzionalità per Servizio
              </h3>
              <p className="text-slate-700">
                Di seguito trovi l&apos;elenco dei principali pulsanti presenti
                nell&apos;applicazione e la relativa funzione, suddivisi in base
                ai servizi.
              </p>

              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#1E3A5F]">
                  4.1 Pulsanti Generali e di Navigazione
                </h4>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Help:</strong> apre questa guida completa con
                    l&apos;elenco delle funzionalità e dei pulsanti dei tre
                    servizi.
                  </li>
                  <li>
                    <strong>Partite Disputate:</strong> attiva o disattiva la
                    visualizzazione delle partite già disputate nel calendario.
                  </li>
                  <li>
                    <strong>Chiudi / OK:</strong> chiude la finestra modale
                    aperta (come questa guida o i popup di dettaglio).
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#1E3A5F]">
                  4.2 Pulsanti del Servizio Calendario
                </h4>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Nuova Partita / Aggiungi / Salva:</strong> inserisce
                    una nuova gara nel calendario o salva le modifiche apportate
                    a una partita esistente.
                  </li>
                  <li>
                    <strong>Modifica:</strong> apre i dati di una gara per
                    aggiornarne data, ora, campo, palestra, squadra,
                    avversario, staff o note.
                  </li>
                  <li>
                    <strong>Elimina:</strong> rimuove una partita dal
                    calendario.
                  </li>
                  <li>
                    <strong>Controllo Calendario / Verifica Conflitti:</strong>{' '}
                    esegue la verifica delle partite per individuare
                    sovrapposizioni dello staff, doppie gare della stessa
                    squadra nello stesso giorno, stessa palestra nello stesso
                    orario o coincidenze con gli allenamenti.
                  </li>
                  <li>
                    <strong>Var (On / Off):</strong> attiva o disattiva lo stato
                    di variazione della gara, evidenziando la riga per una
                    lettura immediata.
                  </li>
                  <li>
                    <strong>Indirizzo / Staff / Note:</strong> aprono il
                    riquadro rapido con indirizzo, comune e provincia della
                    palestra, elenco completo dello staff assegnato o note della
                    partita.
                  </li>
                  <li>
                    <strong>Azzera Filtri / Ripristina:</strong> riporta i
                    filtri di ricerca e periodo alla visualizzazione
                    predefinita.
                  </li>
                  <li>
                    <strong>Stampa:</strong> genera il prospetto settimanale
                    stampabile (quando il filtro è impostato sulla settimana);
                    diventa rosso solo se la settimana è definita e presenta
                    sovrapposizioni dello staff.
                  </li>
                  <li>
                    <strong>
                      Pulsanti di gestione archivi (Squadre, Eventi, Avversari,
                      Staff, Palestre):
                    </strong>{' '}
                    aprono la gestione rapida delle rispettive anagrafiche per
                    aggiungere o modificare voci.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#1E3A5F]">
                  4.3 Pulsanti del Servizio Palestre / Allenamenti
                </h4>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Palestre &amp; Spazi:</strong> apre la finestra per
                    aggiungere, modificare o eliminare spazi palestra,
                    la cui disponibilità vale per tutta la stagione
                    (settembre–giugno), gestire il doppio campo e consultare lo
                    storico di programmazione.
                  </li>
                  <li>
                    <strong>Tabellone Set–Giu:</strong> apre il tabellone
                    annuale/stagionale da settembre a giugno per controllare il
                    numero di allenamenti per settimana, assegnare o cambiare la
                    matrice di ciascuna settimana e aprire direttamente la
                    settimana scelta in griglia. L&apos;assegnazione nel
                    tabellone cambia solo la matrice indicata; per applicare gli
                    allenamenti usa i pulsanti <em>Applica sett.</em> o{' '}
                    <em>Applica fino a fine giugno</em>.
                  </li>
                  <li>
                    <strong>Selettore MATRICE:</strong> seleziona la matrice
                    attiva (mostrando il numero di allenamenti salvati), tra{' '}
                    <em>Settimana standard</em> e le matrici personalizzate.
                  </li>
                  <li>
                    <strong>Salva sett. in matrice:</strong> salva gli
                    allenamenti della settimana attualmente visibile in griglia
                    dentro la matrice selezionata.
                  </li>
                  <li>
                    <strong>Applica matrice:</strong> applica gli allenamenti
                    salvati nella matrice selezionata alla settimana attiva in
                    griglia, sostituendone la programmazione senza modificare
                    le altre settimane.
                  </li>
                  <li>
                    <strong>Applica a tutto l&apos;anno sportivo:</strong>{' '}
                    sostituisce, dopo conferma, gli allenamenti di tutte le
                    settimane da settembre a giugno con la matrice selezionata.
                  </li>
                  <li>
                    <strong>Pulisci tutte le associazioni:</strong> elimina
                    tutte le associazioni squadra-spazio dal database, lasciando
                    invariati gli spazi palestra e le matrici.
                  </li>
                  <li>
                    <strong>Svuota standard / Cancella matrice:</strong>{' '}
                    svuota la matrice <em>Settimana standard</em> (che non può
                    essere cancellata) oppure cancella definitivamente una
                    matrice personalizzata selezionata.
                  </li>
                  <li>
                    <strong>Duplica / Matrici:</strong> apre o chiude il
                    pannello per duplicare gli allenamenti tra settimane,
                    creare nuove matrici (<strong>+ Crea matrice</strong>) e
                    gestire l&apos;elenco delle matrici salvate (
                    <em>Salva</em>, <em>Applica</em>, <em>Svuota</em> /{' '}
                    <em>Cancella</em>).
                  </li>
                  <li>
                    <strong>Duplica settimana:</strong> copia gli allenamenti
                    dalla <em>Settimana origine</em> alla{' '}
                    <em>Settimana destinazione</em>, con opzione per svuotare
                    prima la destinazione.
                  </li>
                  <li>
                    <strong>Cancella settimana:</strong> elimina gli allenamenti
                    della settimana visualizzata; gli spazi palestra annuali
                    restano invariati.
                  </li>
                  <li>
                    <strong>Assegna Squadra / Modifica / Rimuovi:</strong>{' '}
                    associa o modifica un allenamento (settimana, spazio, ora
                    inizio, durata, campo, squadra, colore e note) o lo
                    rimuove, con controllo e risoluzione rapida delle
                    sovrapposizioni.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#1E3A5F]">
                  4.4 Pulsanti del Servizio Magazzino
                </h4>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Carico / Nuovo Carico:</strong> registra
                    l&apos;ingresso di nuovi articoli in magazzino per tipologia
                    e taglia (o senza taglia per borse e zaini).
                  </li>
                  <li>
                    <strong>Assegna / In Attesa:</strong> registra
                    l&apos;assegnazione di un capo o materiale in attesa di
                    consegna.
                  </li>
                  <li>
                    <strong>Distribuisci / Consegna:</strong> conferma la
                    consegna effettiva dell&apos;articolo, aggiornando il totale
                    distribuito e le giacenze.
                  </li>
                  <li>
                    <strong>Modifica / Elimina Movimento:</strong> corregge o
                    annulla una registrazione di carico, assegnazione o
                    distribuzione.
                  </li>
                </ul>
              </div>
            </section>
          )}
        </div>

        {/* Piè di pagina */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            Calendario · Palestre e Allenamenti · Magazzino
          </span>
          <button
            type="button"
            onClick={onChiudi}
            className="rounded border border-slate-800 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}