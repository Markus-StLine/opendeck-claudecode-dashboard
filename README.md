# opendeck-claudecode-dashboard

Plugin OpenDeck / Stream Deck per controllare i limiti di Claude Code (Pro) e rispondere alle richieste di Claude dal deck. Non ufficiale.

> **English:** an unofficial OpenDeck plugin to watch Claude Code usage limits and answer its permission prompts and questions from your deck. The interface is in Italian. Hooks must be installed with `setup/install.js` (see below). Linux tested on hardware; macOS and Windows are experimental. Developed with AI assistance.\n\n![Anteprima dei tasti](docs/anteprima.png)

## Installazione

1. In OpenDeck installa il plugin dal catalogo, oppure scarica il file `.streamDeckPlugin` dalla [pagina delle release](https://github.com/Markus-StLine/opendeck-claudecode-dashboard/releases/latest) e installalo da file.
2. Installa gli hook di Claude Code (necessari per richieste, sessioni e tasto Modo), eseguendo lo script incluso nel plugin:

```bash
node ~/.config/opendeck/plugins/io.github.markus-stline.claudecode-dashboard.sdPlugin/setup/install.js
```

La cartella è quella di Linux: per macOS e Windows vedi sotto. Da un clone del repository basta `node install.js`.

3. Riavvia OpenDeck, trascina le azioni della categoria **ClaudeCode Dashboard** sui tasti e apri una nuova sessione di Claude Code.

L'installer aggiunge gli hook a `~/.claude/settings.json` (con backup, senza toccare quelli esistenti) e copia i relativi script in `~/.claude/claude-deck/`. Richiede solo Node 22+. Per rimuovere tutto, esegui lo stesso script con `--uninstall`.

Dalla 0.1 l'identificativo del plugin è cambiato: l'installer rimuove la vecchia cartella e i tasti vanno trascinati di nuovo sul profilo.

## Sistemi supportati

| Sistema | Stato |
|---|---|
| Linux | provato dal vivo (versione 0.1) |
| macOS | **sperimentale**: test automatici superati, non provato con OpenDeck e un deck reale |
| Windows | **sperimentale**: test automatici superati, non provato con OpenDeck e un deck reale |

Cartelle dei plugin usate dall'installer: `~/.config/opendeck/plugins` (Linux), `~/Library/Application Support/opendeck/plugins` (macOS), `%APPDATA%\opendeck\plugins` (Windows). Derivano dalla configurazione di OpenDeck (identificativo `opendeck`), ma le ultime due non sono provate su un sistema reale. Su macOS e Windows `node` (22+) deve essere nel PATH visto da OpenDeck. Su macOS i limiti vengono letti dalla voce `Claude Code-credentials` del Portachiavi (nome non documentato): il sistema chiede il permesso al primo accesso.

## Tasti

| Azione | Pressione breve | Pressione lunga |
|---|---|---|
| Limiti | cambia 5 ore / 7 giorni | aggiorna |
| Richiesta | pagina successiva del testo | passa alla richiesta successiva |
| Consenti | consente (o conferma la scelta multipla) | |
| Nega | nega | |
| Consenti sempre | consente e salva la regola proposta da Claude Code (spento se non ne propone) | |
| Opzione risposta | sceglie / seleziona l'opzione | |
| Sessioni | azzera "in attesa" e "finite" | |
| Modo | attiva / disattiva il manuale forzato | |
| Modello | passa al modello successivo | |

Disposizione consigliata (5×3): `Limiti 5h, Limiti 7g, Sessioni, Richiesta` / `Consenti, Nega, Sempre` / 4 tasti `Opzione risposta`. I tasti opzione si numerano da soli, da sinistra a destra e dall'alto in basso. Ogni tasto Limiti ricorda la propria finestra.

Le richieste vengono inoltrate solo se sul profilo visibile ci sono Consenti o Nega (per le domande, i tasti Opzione).

## Tasto Modo

- **MANUALE forzato** (giallo): Claude Code chiede conferma per comandi, modifiche ai file, accessi web e strumenti MCP, anche in una sessione in automatico.
- **Spento**: vale il modo scelto nell'app; il tasto mostra **DA APP** e sotto l'ultimo modo ricevuto (`ora: automatico`, `ora: manuale`…).

Per lavorare alternando i due, lascia la sessione in automatico e usa il tasto. Il deck può solo aggiungere conferme: non porta mai in automatico una sessione impostata in manuale. Lo stato vale per tutte le sessioni, resta attivo anche con OpenDeck chiuso e si memorizza in `~/.claude/claude-deck/manual`.

## Tasto Modello

Alterna `default`, `opus`, `sonnet`, `haiku`, `fable` scrivendo il campo `model` di `~/.claude/settings.json`. Vale per le **nuove sessioni da terminale**: le sessioni già aperte non cambiano e l'app desktop usa il proprio selettore. La disponibilità dei modelli dipende dal tuo piano. L'elenco si può cambiare con l'impostazione `models` del tasto.

## Limiti: da dove arrivano

L'app desktop di Claude non espone il proprio accesso, quindi serve una di queste due fonti:

1. **Login da terminale** (consigliato): esegui una volta `claude auth login`. Il plugin legge `~/.claude/.credentials.json` e interroga `api.anthropic.com/api/oauth/usage` ogni 2 minuti. Il token non viene mai modificato né rinnovato: se il tasto mostra SCADUTO, apri Claude Code da terminale. L'endpoint non è documentato e può cambiare.
2. **Statusline** (solo Claude Code da terminale): `node install.js --statusline`. I limiti si aggiornano mentre usi la CLI.

Se `claude` non è nel PATH, installa la CLI di Claude Code; quella inclusa nell'app desktop è in `~/.config/Claude/claude-code/<versione>/<hash>/claude`.

## Sicurezza

- Il plugin ascolta solo in locale (socket Unix su Linux e macOS, named pipe su Windows), senza porte di rete. Le risposte sono firmate con un segreto salvato in `~/.claude/claude-deck/token`: senza firma valida gli hook le ignorano.
- Se il plugin è spento, gli hook non fanno nulla. Dopo circa 10 minuti senza risposta la richiesta lascia il deck, senza decidere.
- Le pressioni nei primi 0,7 s di una nuova richiesta sono ignorate.
- Il bordo rosso e la scritta PERICOLOSO (basta comunque una pressione breve) si basano su un elenco di comandi noti (`rm -rf`, `sudo`, `git push --force`…): è un aiuto, non una garanzia. Leggi tutte le pagine prima di consentire.
- Per le modifiche ai file il tasto mostra il percorso, non il contenuto: controllalo a schermo.

## Limitazioni note

- Test automatico con OpenDeck e hook simulati: `node test/e2e.js`. Dal vivo (app desktop) sono confermati Consenti, Nega, Consenti sempre e la risposta a una domanda a scelta singola; la scelta multipla è ancora da provare con un deck reale.
- Secondo la documentazione, nell'app desktop deck e dialogo a schermo funzionano in parallelo (vince il primo). Per la CLI interattiva non è esplicitato.
- Se neghi una richiesta a schermo, può restare sul deck fino alla fine del turno.
- Altri hook `PermissionRequest` restano attivi in parallelo: il primo che decide vince.

## Sviluppo\n\nProgetto sviluppato con l'assistenza di un'IA (Claude Code).\n\n## Licenza

[MIT](LICENSE). Progetto non ufficiale, non affiliato ad Anthropic.
