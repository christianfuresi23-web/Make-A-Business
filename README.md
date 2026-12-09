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

I salvataggi restano sul tuo PC (cartella `%APPDATA%\Make A Business`).

## Comandi

| Tasto | Azione |
|---|---|
| **W A S D** | Muoversi |
| **Mouse** | Guardarsi intorno (clic sulla finestra per catturare il mouse) |
| **Shift** | Correre |
| **Spazio** | Saltare |
| **E** | Interagire (rispondere ai clienti, armadio e distributore; tieni premuto per rapinare, borseggiare, hackerare) |
| **F** | Azione secondaria (versare l'incasso in banca, comprare da un altro giocatore) |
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

## Come si gioca

- **Menu:** nuova partita, carica partita (massimo **3 salvataggi**: per crearne un quarto ne devi cancellare uno), unisciti a un amico, impostazioni (sensibilità del mouse, lingua, volume, grafica, campo visivo, inverti asse Y).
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
- **Telefono:** banca, **Edificio** (migliora il locale con anteprima, in stile tycoon), staff (cassiere, guardia giurata da $300 al giorno), recensioni, prezzi, mappa, lavoretti extra, zaino e città.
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

### Lavoretti illegali e polizia

Tutti possono fare i **lavoretti illegali** (facoltativi). I soldi rubati arrivano subito nel portafoglio, ma se qualcuno ti vede
diventi **ricercato** e una pattuglia arriva in pochi secondi: scappa e nasconditi finché non ti perdono di vista.
Se ti prendono, la polizia **sequestra i soldi rubati**, paghi una **multa** e il tuo business resta **chiuso** per qualche giorno.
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
Avviando a mano **Run workflow** viene anche pubblicato nella Release della versione scritta in `package.json`, con le note di `CHANGELOG.md`.

Server PeerJS locale (per provare il multigiocatore senza internet):

```bash
npm run peer-server
```

poi apri `http://localhost:5173/?peerhost=127.0.0.1&peerport=9000&peerpath=/mab` in due finestre.
Con `?daylen=60` la giornata dura 60 secondi invece di 7 minuti.

Tecnologie: [three.js](https://threejs.org) (grafica 3D), [PeerJS](https://peerjs.com) (multigiocatore), [Vite](https://vite.dev), [Electron](https://www.electronjs.org) + electron-builder (eseguibile Windows).
Caratteri: Lilita One e Nunito (SIL Open Font License).

## Licenza

[MIT](LICENSE)
