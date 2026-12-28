# Decisioni di Nico (tabellone del 2026-11-09)

Risposte date da Nico nel tabellone «Standout Decision Board» (26 schede). Qui sono scritte con quello che comportano.

## Aspetto
| Scheda | Risposta | Cosa faccio |
|---|---|---|
| Pausa Pomodoro | Scena all'aperto **con le funzioni della schermata calma** | Scena animata (sole, erba, tazza che fuma) + conto alla rovescia grande + un consiglio breve |
| Clessidra | Anello di default, clessidra come opzione | Interruttore nelle impostazioni del Pomodoro |
| Gioco di flashcard | Completo come il sito | Percorso a dischi, checkpoint, round boss, suoni e vibrazione; record «tratto più veloce»; impostazione del checkpoint |
| Giro della carta | «Come il sito (credo non sia 3D)» | Copiare esattamente l'animazione del sito (da controllare nel codice del sito) |
| Immagine mensile del planner | Animata come il sito | Scene da `planner_ambient.json`; ferme con «Riduci movimento» |
| Grigi piccoli | Più scuri | Nuovi `text3` nei quattro temi, con test di contrasto ≥ 4,5 |
| Testo piccolo (10–11) | Lasciare come il sito | Nessuna modifica |
| Testo molto grande | Tetto 150% solo sulle schermate dense | `maxFontSizeMultiplier` su settimana, tabelle, grafici |
| Alto contrasto | Sì, interruttore | Impostazione in Altro › Stile |

## Nome e icona
- Nome: «Standout: track and plan your life» (34 caratteri: Apple ne accetta 30 → proposto «Standout: Plan & Track Life»). Sulla schermata Home resta «Standout».
- Icona: Nico ha la sua (da mandare: PNG 1024×1024 senza trasparenza).
- Apertura: bianca in chiaro, scura in scuro. Identificativo: `app.standout.mobile` (invariato).

## Funzioni
- IA per l'abbinamento carte (F12) e libri/rapporti del diario (D8): **da costruire** (server + app, solo online, crediti).
- Dettatura e modalità vocale completa (ascolto + lettura): **con libreria di riconoscimento vocale** (serve una build speciale; etichetta privacy da aggiornare; l'audio può andare ad Apple/Google se non si usa il riconoscimento sul telefono).
- Mappa: dentro l'app su iPhone e Android (Nico crea la chiave Google Maps; passaggi da dargli).
- Scelta colonne a mano nelle importazioni: da costruire.
- «To study» e notifiche amicizia: confermato, non si portano.

## Store, legale, soldi
- iPhone prima, poi Android. iPad: sì.
- Crittografia: Nico vuole una spiegazione; l'interruttore `ITSAppUsesNonExemptEncryption` resta non impostato, Apple fa le domande all'invio.
- Etichette privacy: come proposte (email, contenuti, foto e audio; niente tracciamento).
- Scansione di sicurezza completa: sì, prima del rilascio.
- Spazio sul server: si cambierà host → la quota immagini/audio non dipende dai limiti di Altervista (valore di default in un solo posto, si cambia con l'host).

## Calendario, Planner e Progetti (28/12/2026)
- Tre sezioni nella stessa pagina, con tre parole grandi in cima; sotto, la barra di prima.
- Il calendario è solo per gli eventi (appuntamenti, compleanni, vacanze) e si apre sul mese; il planner serve a riempire la giornata.
- Quello che nasce nel planner resta nel planner. Gli eventi del calendario nel planner si vedono bianchi, con l'icona, e si possono cambiare.
- Foglio dell'evento: proposta A, con le categorie suggerite (orologio = l'ultima usata, scintilla = riconosciuta dal titolo).
- Si fa **prima nell'app**; il sito resta com'è finché tutto non è a posto.
- Giornate tipo: per ultime, con la prima proposta.
- Feste, compleanni e date nel calendario: proposta «Dates 2», ognuno con la sua forma. Le vacanze e i viaggi colorano per intero tutti i loro giorni.
- Foglio «nuovo calendario» approvato: colore, come si vedono i suoi eventi (normale, tutto il giorno, compleanno, bandierina) e disegno; si apre anche dal popup dell'evento.
- Mesi del calendario: si scorre in giù come nei progetti, con 1, 2, 4 e 12. Selezione: approvata per calendario e planner.
- Calendari: l'elenco con gli interruttori (2) con davanti la casella del giorno com'è (1). Categorie: la 2, con le ore.
- Routine: si mettono direttamente nel planner; toccandole si cambiano. Evento nuovo per tipo (compleanno, viaggio, data): sì.
- Impostazioni: la 1 («ogni cosa ha la sua figura»), con dentro anche frasi, affermazioni e avvisi.
