/**
 * Testi delle novità che per ora sono solo nell'app (Calendario | Planner | Progetti): si provano qui prima di farle anche
 * sul sito. Quando arriveranno sul sito saranno in lang/*.json (nel ramo `calendar-planner-split` ci sono già) e
 * con `npm run i18n:sync` nell'app: allora questo file si toglie. Le chiavi sono già quelle definitive.
 */
export const APP_FIRST = {
  en: {
    planner: {
      sezioni: 'Sections',
      sez_calendario: 'Calendar',
      sez_planner: 'Planner',
      sez_progetti: 'Projects',
      scegli_la_vista: 'Choose the view',
      n_giorni_vista: '{n} days',
      progetti_del_giorno: 'Projects of the day',
      gia_messo: 'placed',
      resta_di: '{resta} left of {tot}',
      nessun_progetto_oggi: 'No project hours on this day',
      preferiti: 'Favourites',
      cal_nome: 'Name',
      cal_modifica: 'Edit calendar',
      cal_aspetto: 'How its events look',
      cal_come_si_vede: 'In the month',
      cal_normale: 'Normal',
      cal_giorno_intero: 'Whole day',
      cal_compleanno: 'Birthday',
      cal_bandierina: 'Flag',
      cal_icona: 'Icon',
    },
  },
  it: {
    planner: {
      sezioni: 'Sezioni',
      sez_calendario: 'Calendario',
      sez_planner: 'Planner',
      sez_progetti: 'Progetti',
      scegli_la_vista: 'Scegli la vista',
      n_giorni_vista: '{n} giorni',
      progetti_del_giorno: 'Progetti del giorno',
      gia_messo: 'già messo',
      resta_di: 'restano {resta} su {tot}',
      nessun_progetto_oggi: 'Nessun progetto con ore in questo giorno',
      preferiti: 'Preferiti',
      cal_nome: 'Nome',
      cal_modifica: 'Modifica calendario',
      cal_aspetto: 'Come si vedono i suoi eventi',
      cal_come_si_vede: 'Nel mese',
      cal_normale: 'Normale',
      cal_giorno_intero: 'Tutto il giorno',
      cal_compleanno: 'Compleanno',
      cal_bandierina: 'Bandierina',
      cal_icona: 'Icona',
    },
  },
} as const;
