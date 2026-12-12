# Make A Business

<img src="build/icon.png" width="96" align="right" alt="Make A Business">

**Apri un business. Paga i tuoi debiti. Sopravvivi.**

Make A Business è un gioco gestionale multigiocatore in 3D per **fino a 10 giocatori**.
Ogni mattina salite tutti sul furgone, arrivate in città e ognuno riceve un business a caso:
servite i clienti, migliorate il locale, sfidate i rivali, fate la quota del giorno… e pagate le spese,
perché chi non ce la fa fa un ultimo viaggio nel bosco con l'autista del furgone.

Il gioco è **gratuito** ed è disponibile in **italiano, inglese e spagnolo**.

## Scarica e gioca (Windows)

1. Vai nella pagina [**Releases**](../../releases/latest), oppure in **Actions → Windows .exe** e scarica lo zip dall'ultima esecuzione (sezione *Artifacts*).
2. Scarica `MakeABusiness-<versione>-portable.exe` (dallo zip, estrailo).
3. Fai doppio clic: è una versione *portable*, non serve installare niente.

> **Avviso di Windows SmartScreen:** l'eseguibile non è firmato digitalmente (un certificato costa centinaia di euro
> l'anno), quindi Windows potrebbe mostrare «Windows ha protetto il PC». Clicca **Ulteriori informazioni → Esegui comunque**.

I salvataggi restano sul tuo PC (cartella `%APPDATA%\Make A Business`). Se accedi con un account vengono salvati anche online:
vedi [Account e salvataggi online](#account-e-salvataggi-online).

### Aggiornamenti

Dalla versione 0.7.0 il gioco si aggiorna da solo: all'avvio, se su GitHub c'è una Release più nuova, compare
**«Nuova versione disponibile! Aggiorna ora!»**. Con un clic scarica il nuovo .exe nella stessa cartella, si chiude e riparte
con la versione nuova (i salvataggi restano). Serve che il repository sia pubblico e che la versione sia pubblicata come Release.

## Comandi

| Tasto | Azione |
|---|---|
| **W A S D** | Muoversi |
| **Mouse** | Guardarsi intorno (clic sulla finestra per catturare il mouse) |
| **Shift** | Correre |
| **Spazio** | Saltare (in auto: freno a mano e derapata; alla porta di una villa: scassinare la serratura) |
| **Shift** (in auto) | Nitro |
| **E** | Interagire (rispondere ai clienti, armadio, distributore, mazze, salire e scendere dall'auto; tieni premuto per rapinare, borseggiare, hackerare, riparare, afferrare un amico stordito) |
| **F** | Azione secondaria (versare l'incasso in banca, comprare da un altro giocatore; in auto: far salire e scendere i clienti del taxi, consegnare) |
| **Clic sinistro** | Colpire con la mazza (in lobby) |
| **T** | Chat |
| **1 2 3** | Scegliere la risposta da dare al cliente |
| **Tab** | Telefono |
| **M** | Mappa della città |
| **V** | Prima / terza persona |
| **Esc** | Pausa e impostazioni |
| **F11** | Schermo intero |

## Giocare con gli amici

1. Chi ospita sceglie **Nuova partita** (o **Carica partita**): nella lobby compare un **codice stanza** di 5 caratteri.
2. Gli amici scelgono **Unisciti a un amico** e inseriscono il codice.
3. Nella lobby si può aggiungere qualche **bot**. Il furgone è parcheggiato con la porta aperta: **entrateci camminando**.
   Quando ci sono tutti parte un conto alla rovescia di **5 secondi** e il furgone porta ognuno al **proprio negozio**.

La connessione è peer-to-peer (WebRTC) e usa il server pubblico gratuito di PeerJS solo per far «trovare» i giocatori.
Alcune reti molto restrittive (scuola, ufficio) possono bloccarla: in quel caso si gioca solo in locale con i bot.
Il salvataggio della partita multigiocatore resta a chi ospita.

## Account e salvataggi online

Per giocare non serve un account: senza accedere giochi come ospite, e profilo e partite restano solo su quel computer.
Con un account vengono salvati anche online e li ritrovi su un altro computer.

Nel menu clicca **Accedi**, in alto a destra, e scegli **Continua con Google** oppure **nome utente e password**
(la prima volta, scheda **Crea account**). Nell'.exe l'accesso con Google si apre nel browser: completalo lì e torna al gioco.

- **Cosa viene salvato:** il profilo (nome, aspetto, gettoni d'oro e oggetti) e i 3 salvataggi. Le impostazioni (mouse, volume, grafica…) restano di ogni computer.
- **Il primo accesso:** se l'account è nuovo, ci vengono copiati il profilo e le partite che avevi da ospite su quel computer.
  Se l'account ha già dei dati online, il gioco usa quelli; le partite da ospite restano sul computer e le ritrovi uscendo dall'account.
- **Senza internet** si continua a giocare: le modifiche restano sul computer e vengono caricate appena torna la connessione.
  Il pallino accanto al nome è verde quando è tutto online, giallo mentre carica, grigio senza connessione
  e rosso se il salvataggio online non risponde.
- **Lo stesso salvataggio su due computer:** vale la versione salvata per ultima.
- **Nome utente e password:** all'account non è collegata nessuna email, quindi una password dimenticata non si può recuperare.
- **Esci dall'account**, nella stessa schermata, per tornare ai dati da ospite di quel computer.

## Come si gioca

- **Menu:** nuova partita, carica partita (massimo **3 salvataggi**: per crearne un quarto ne devi cancellare uno), unisciti a un amico, impostazioni (sensibilità del mouse, lingua, volume, grafica, campo visivo, inverti asse Y). In alto a destra **Accedi** per l'[account](#account-e-salvataggi-online).
- **Lobby:** personalizza il personaggio all'**armadio** (vestiti e accessori) e compra oggetti utili al **distributore** con i **gettoni d'oro**, poi entra nel furgone.
- **La giornata:** si parte dal giorno 1 con **$2.500**; i soldi restano da un giorno all'altro. La giornata va dalle 08:00 alle 20:00.
- **Quota giornaliera:** ogni giorno devi guadagnare almeno la quota (vendite e lavoretti, meno quello che ti rubano dalla cassa):
  **$150** il giorno 1, poi **+$40** al giorno, fino a un massimo di **$600**. Se non la raggiungi è game over.
  Non vale nei giorni in cui la polizia ti ha chiuso l'attività.
- **Fine giornata:** alle 20:00 il furgone ti viene a prendere davanti al negozio e ti riporta in lobby, dove c'è il **resoconto**:
  il **migliore del giorno** e, dal secondo giorno, il **migliore in classifica generale**.
  Punti: 1 ogni $10, 20 per ogni stella delle recensioni, 5 per ogni gettone d'oro.
- **Clienti e recensioni:** i clienti scelgono il business in base alle recensioni. Il voto dipende da quanto sei gentile nel rispondere alle loro domande, dal prezzo, dalla qualità e dal locale. Le tue recensioni le vedi solo tu, nell'app del telefono.
- **Uomo d'affari:** ogni cliente ha una probabilità di essere un uomo d'affari, che ti regala **10 gettoni d'oro** quando compra:
  12% a 5★ · 10% a 4.9★ · 8% a 4.8★ · 5% a 4.6★ · 2% a 4.4★ · 1% a 4.0★ · 0,1% sotto.
- **Telefono:** banca, **Edificio** (migliora il locale con anteprima, in stile tycoon, anche col secondo piano), staff (cassiere, fattorino, guardia giurata da $300 al giorno), recensioni, prezzi, mappa, lavoretti extra, zaino, città, **Garage**, **Ordini** e **Immobili**.
- **Spese:** ogni 5 giorni paghi affitto, prodotti e cassiere (per esempio il centro estetico: affitto $300, prodotti $150, cassiere $500).
- **Tra giocatori:** potete comprare l'uno dall'altro (ottenendo un bonus), ma non potete lasciarvi recensioni. Se due giocatori hanno lo stesso business diventano **rivali** e si dividono i clienti.
- **Bancarotta o quota mancata:** l'autista del furgone ti porta nel bosco… Poi puoi diventare un nuovo business man o lasciare la lobby.

### I business

| Business | Particolarità |
|---|---|
| Autolavaggio | Tanti clienti, prezzi bassi |
| Telefonia | |
| Computer | |
| Hacking | Niente clienti: lavori su commissione e consegne. Guadagni molto di più, ma la polizia ti cerca: se ti arrestano il business resta chiuso 1, 3 o 5 giorni |
| Cyber security | |
| Concessionaria | Pochi clienti, prezzi alti |
| Ladro | Rapina le casse degli altri (si prende il **50%**, una rapina per business al giorno) e borseggia i passanti. Se torni alla base mentre ti inseguono sei salvo |
| Contadino | |
| Avvocato | |
| Centro estetico | |
| Palestra | |
| Call center truffa | Illegale: rischia i controlli della polizia |
| Meccanico | Ripara le auto in officina, quelle in panne in città (tieni premuto E) e vende il tagliando agli altri giocatori |
| Tassista | In ufficio si prendono le prenotazioni, al telefono arrivano le chiamate: vai a prendere il cliente col taxi e portalo a destinazione |
| Spacciatore | Guadagna 5 volte un lavoro normale vendendo ai clienti in città, ma parte ogni giorno con 2 stelle di polizia. Se lo arrestano è game over |

### Auto, consegne, filiale e secondo piano

- **Auto:** si compra dall'app **Garage** del telefono ($1.800) ed è parcheggiata accanto al negozio ogni mattina. Gli urti la rovinano: il carro attrezzi la ripara ovunque ($250), un meccanico costa meno.
- **Concessionario:** 6 auto, dall'Utilitaria ($1.800) all'Hypercar ($40.000); la vecchia vale il 50% in permuta e le modifiche passano sulla nuova.
- **Tuning:** sempre dal Garage migliori **velocità**, **accelerazione**, **freni**, **derapata** e **nitro** (5 livelli ciascuno, da $400 a $4.000). L'Hypercar con la velocità al massimo arriva a **170 km/h**; la polizia in auto va a 54 km/h (61 km/h da 3 stelle): con qualsiasi auto la puoi seminare. Le modifiche si vedono (alettone, scarichi, presa d'aria, splitter, neon) e puoi riverniciarla ($300). Col freno a mano l'auto derapa.
- **Sblocco limitatore:** all'**officina tuning** (chiave inglese sulla mappa) o da un meccanico, $20.000: +120 km/h (+150 km/h sull'Hypercar). In guida hai tachimetro e contachilometri.
- **Scarico:** marmitta sportiva ($500, motore +50% di volume) o scarico completo ($2.000, +150%, scoppiettii e fiammate al limitatore). Il suono del motore segue i giri e cambia da auto ad auto.
- **Nitro:** in auto premi **Shift** per 5 secondi di spinta; poi si ricarica in 15 secondi (meglio coi potenziamenti).
- **Scontrini:** dall'app Prezzi scegli se farli. Con lo scontrino paghi il 24% di tasse su ogni vendita; senza, niente tasse, ma a un controllo fiscale con più di 10 vendite senza scontrino nella giornata la multa è di $500.
- **Livelli e Luxury:** vendendo l'attività guadagna esperienza e sale di livello (un po' più di clienti a ogni livello). A **livello 10** puoi passare al **Luxury** (app Edificio): molti più clienti e prezzi fino a +200%.
- **Consegne a domicilio:** durante il giorno arrivano ordini (app **Ordini**). Prendili alla cassa (E) e portali all'indirizzo sulla mappa. Il **fattorino** (app Staff) fa da solo le consegne legali; i lavoretti extra li consegni tu.
- **Filiale:** dall'app **Immobili** firmi un contratto per un secondo edificio libero ($4.000). Ha la sua fila di clienti e un commesso, ma ogni 5 giorni paghi affitto e stipendio in più. Nelle app Edificio e Staff scegli «Filiale» per migliorarla (livello, migliorie, secondo piano, allarme, guardia).
- **Secondo piano:** dall'app Edificio (serve il livello 2): +1 posto in fila, più clienti, un locale più bello e +$150 di spese ogni 5 giorni. Ci sali dalla scala esterna.

### Lavoretti illegali e polizia

- I lavoretti extra pagano **+10% per ogni livello** della tua attività in quella partita.
- **Colpo grosso** (app Lavoretti, uno al giorno): da **$5.000 a $9.000** in una villa segnata sulla mappa.
  1. Davanti alla porta di casa scassini la serratura col **grimaldello**: premi **Spazio** quando passa sulla zona verde, per 4 volte.
     Al quinto errore il grimaldello si spezza, scatta l'allarme e arriva la polizia. Se un agente ti vede armeggiare con la porta, ti insegue.
  2. Dentro casa trovi il **caveau** e lo apri col **PassFinder** del telefono (gratis, circa 20 secondi; dentro nessuno ti vede)
     oppure col **supercomputer** (6 secondi).
  3. Prendi il bottino ed esci: l'allarme scatta 5 secondi dopo l'apertura del caveau (15 col supercomputer) e se resti
     in casa altri 30 secondi la polizia entra. Poi porti il bottino al compratore.

  Se ti arrestano col bottino ti chiudono **per sempre la filiale**; se hai un solo edificio, **la tua attività chiude per sempre**.
- **Dark Web** (app del telefono): **grimaldelli** ($50, ne consumi uno a tentativo, massimo 20), **supercomputer** ($10.000)
  e **disabilitatore di allarmi** ($30.000): quando scatta un allarme la polizia non arriva, anche se rubi. Funziona 3 volte
  al giorno e si accende o spegne dall'app. Supercomputer e disabilitatore restano tuoi per tutta la partita.
- La polizia ti insegue **solo se ti vede**: fuori dalla sua vista va dove ti ha visto l'ultima volta e poi ti cerca nei dintorni.

Tutti possono fare i **lavoretti illegali** (facoltativi). I soldi rubati arrivano subito nel portafoglio, ma se qualcuno ti vede
diventi **ricercato** e una pattuglia arriva in pochi secondi: scappa e nasconditi finché non ti perdono di vista.
Da **2 stelle** la polizia ti insegue anche in auto, da **3 stelle** usa il **taser** quando è vicina.
Se ti prendono, la polizia **sequestra i soldi rubati**, paghi una **multa**, finisci **in centrale** fino alla fine della pena e il tuo business resta **chiuso**.
In centrale puoi uscire dalla cella e girare liberamente, ma l'uscita resta chiusa.
Solo allora i clienti scoprono che il titolare è un criminale e arriva la recensione negativa.
Per difenderti dai ladri puoi comprare un **allarme** o assumere una **guardia giurata**.

## Per sviluppatori

Serve [Node.js](https://nodejs.org) 20 o più recente.

```bash
npm install
npm run dev        # il gioco nel browser: http://localhost:5173
npm test           # test automatici (Vitest)
npm run dist:win   # crea release/MakeABusiness-<versione>-portable.exe
```

Su GitHub l'.exe viene costruito da solo a ogni modifica (scheda **Actions → Windows .exe**, file scaricabile in *Artifacts*).
Quando su `main` arriva una versione nuova (cambia il numero in `package.json`), l'.exe viene pubblicato da solo come Release di quella versione, con le note di `CHANGELOG.md`.
Avviando a mano **Run workflow** si ripubblica la Release della versione attuale.

Server PeerJS locale (per provare il multigiocatore senza internet):

```bash
npm run peer-server
```

poi apri `http://localhost:5173/?peerhost=127.0.0.1&peerport=9000&peerpath=/mab` in due finestre.
Con `?daylen=60` la giornata dura 60 secondi invece di 7 minuti.

### Account e salvataggi online (Firebase)

Gli account usano Firebase Authentication e Cloud Firestore (basta il piano gratuito). Senza configurazione il gioco funziona
come prima: tutto resta sul computer e la schermata dell'account dice che il salvataggio online non è attivo.

1. Crea un progetto nella [console di Firebase](https://console.firebase.google.com).
2. **Authentication → Metodo di accesso:** attiva **Email/password** e **Google**. Gli account con nome utente usano un
   indirizzo finto (`nome@players.makeabusiness.invalid`) che non riceve email.
3. **Firestore Database → Crea database**, poi nella scheda **Regole** incolla il contenuto di [`firestore.rules`](firestore.rules)
   e pubblica: ogni giocatore può leggere e scrivere solo i propri dati.
4. **Impostazioni progetto → Le tue app → Web:** registra un'app web e copia `apiKey`, `authDomain`, `projectId` e `appId`
   in `.env.local` (parti da [`.env.example`](.env.example)). Questi valori finiscono dentro il gioco e non sono segreti.
5. Solo per Google nell'.exe: nella [Google Cloud console](https://console.cloud.google.com/apis/credentials) dello stesso progetto
   scegli **Crea credenziali → ID client OAuth → App desktop** e copia ID client e client secret in `VITE_GOOGLE_DESKTOP_CLIENT_ID`
   e `VITE_GOOGLE_DESKTOP_CLIENT_SECRET`. Se il client è in un altro progetto Google Cloud, aggiungi il suo ID nelle impostazioni
   del provider Google di Firebase (*Safelist client IDs from external projects*). Il client secret di un'app desktop finisce
   dentro l'.exe: Google non lo considera segreto e l'accesso è protetto con PKCE, ma tienilo comunque fuori dal repository.
6. Per l'.exe costruito su GitHub: **Settings → Secrets and variables → Actions → New repository secret**, un secret per
   ognuno dei sei valori, con gli stessi nomi. Il workflow `windows-exe.yml` li passa alla build; senza, l'.exe funziona ma senza account.
7. Riavvia `npm run dev` (Vite legge `.env.local` all'avvio) o rifai `npm run dist:win`.

Nel browser l'accesso con Google funziona su `localhost`; se pubblichi il gioco su un sito, aggiungi il suo dominio in
**Authentication → Impostazioni → Domini autorizzati**.

Per provare senza un progetto Firebase:

- `http://localhost:5173/?cloud=mock` usa un server finto dentro il browser (solo con `npm run dev`, non entra nella build).
  Aggiungi `&cloudOffline=1` per simulare la connessione assente.
- Con gli [emulatori di Firebase](https://firebase.google.com/docs/emulator-suite) (`firebase emulators:start --only auth,firestore`)
  metti in `.env.local` una chiave qualsiasi (`VITE_FIREBASE_API_KEY=demo-key`), un progetto che inizia con `demo-`
  (`VITE_FIREBASE_PROJECT_ID=demo-mab`) e togli il commento alle righe `VITE_FIREBASE_AUTH_EMULATOR` e `VITE_FIRESTORE_EMULATOR`.

Tecnologie: [three.js](https://threejs.org) (grafica 3D), [PeerJS](https://peerjs.com) (multigiocatore), [Vite](https://vite.dev), [Electron](https://www.electronjs.org) + electron-builder (eseguibile Windows), [Firebase](https://firebase.google.com) (account e salvataggi online).
Caratteri: Barlow e Barlow Condensed (SIL Open Font License).

## Licenza

[MIT](LICENSE)
