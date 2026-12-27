import { pickRows, type PickCard } from '../subCardChoice';

const card = (uuid: string, deck: string, front: string, back = ''): PickCard => ({
  uuid,
  deck,
  front,
  back,
});
const names = new Map([
  ['here', 'Verbs'],
  ['z', 'Zoo'],
  ['a', 'Animals'],
]);
const cards = [
  card('1', 'z', 'give away', 'regalare'),
  card('2', 'here', 'give up', 'smettere'),
  card('3', 'a', 'forgive', 'perdonare'),
  card('4', 'here', 'put off', 'rimandare'),
];
const seen = (query: string, chosen: string[] = []) =>
  pickRows(cards, names, 'here', query, new Set(chosen)).map((r) =>
    r.kind === 'deck' ? r.name : r.card.uuid,
  );

test('nothing searched: the cards of this deck, and the ones chosen elsewhere', () => {
  expect(seen('')).toEqual(['Verbs', '2', '4']);
  expect(seen('  ', ['1'])).toEqual(['Verbs', '2', '4', 'Zoo', '1']);
});

test('searching: all the decks, this one first and the others by name; every word counts, front or back', () => {
  expect(seen('GÌVE')).toEqual(['Verbs', '2', 'Animals', '3', 'Zoo', '1']);
  expect(seen('regalare give')).toEqual(['Zoo', '1']);
  expect(seen('nothing')).toEqual([]);
});
