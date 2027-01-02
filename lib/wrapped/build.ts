import { busiestCard, numbersCard, routeCard } from "./journey-cards";
import { countedSnacks, participants } from "./people";
import { closingCard, journalCard, openingCard, sameDayCard } from "./photo-cards";
import { ateBestCard, bottomCard, jointCard, splitCard, topCards } from "./snack-cards";
import type { WrappedCard, WrappedInput, WrappedPerson } from "./types";

export function buildWrapped(input: WrappedInput): { cards: WrappedCard[]; people: WrappedPerson[] } {
  const people = participants(input);
  const snacks = countedSnacks(input, people);
  const split = splitCard(snacks, people, input.stops);
  const cards: (WrappedCard | null)[] = [
    openingCard(input, people, split?.name ?? null),
    routeCard(input, people),
    numbersCard(input),
    journalCard(input, people),
    sameDayCard(input, people),
    jointCard(snacks, input.stops),
    ...topCards(snacks, people, input.stops),
    bottomCard(snacks, input.stops),
    split,
    ateBestCard(snacks, people, input.stops),
    busiestCard(input, people),
    closingCard(input, people),
  ];
  return { cards: cards.filter((card) => card !== null), people };
}
