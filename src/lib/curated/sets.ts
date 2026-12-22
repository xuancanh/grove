import type { editions } from './editions';
import type { ebooks } from './ebooks';

interface VolumeSet {
  title: string;
  by: string;
  volumes: (keyof typeof editions | keyof typeof ebooks)[];
}

export const sets = {
  artOfComputerProgramming: {
    title: 'The Art of Computer Programming, Volumes 1–4A', by: 'Donald E. Knuth',
    volumes: ['knuth1', 'knuth2', 'knuth3', 'knuth4'],
  },
  americanDictionaryOfTheEnglishLanguage: {
    title: 'An American Dictionary of the English Language', by: 'Noah Webster',
    volumes: ['webster1', 'webster2'],
  },
  briefLives: {
    title: 'Brief Lives', by: 'John Aubrey',
    volumes: [
      'briefLives1', 'briefLives2',
    ],
  },
  danceTime: {
    title: 'A Dance to the Music of Time', by: 'Anthony Powell',
    volumes: [
      'danceToTheMusicOfTime1', 'danceToTheMusicOfTime2', 'danceToTheMusicOfTime3', 'danceToTheMusicOfTime4',
    ],
  },
  diaryOfFannyBurney: {
    title: 'The Diary of Fanny Burney', by: 'Fanny Burney',
    volumes: [
      'diaryOfFannyBurney1', 'diaryOfFannyBurney2', 'diaryOfFannyBurney3',
    ],
  },
  dictionaryOfTheEnglishLanguage: {
    title: 'A Dictionary of the English Language', by: 'Samuel Johnson',
    volumes: ['johnson1', 'johnson2'],
  },
  essayConcerningHumanUnderstanding: {
    title: 'An Essay Concerning Human Understanding', by: 'John Locke',
    volumes: [
      'essayConcerningHumanUnderstanding1', 'essayConcerningHumanUnderstanding2',
    ],
  },
  lifeOfCharlotteBronte: {
    title: 'The Life of Charlotte Brontë', by: 'Elizabeth Gaskell',
    volumes: [
      'lifeOfCharlotteBronte1', 'lifeOfCharlotteBronte2',
    ],
  },
  lifeOfSamuelJohnsonLld: {
    title: 'The Life of Samuel Johnson LLD', by: 'James Boswell',
    volumes: [
      'lifeOfSamuelJohnsonLld1', 'lifeOfSamuelJohnsonLld2', 'lifeOfSamuelJohnsonLld3', 'lifeOfSamuelJohnsonLld4',
      'lifeOfSamuelJohnsonLld5', 'lifeOfSamuelJohnsonLld6',
    ],
  },
  londonLabourAndTheLondonPoor: {
    title: 'London Labour and the London Poor', by: 'Henry Mayhew',
    volumes: [
      'londonLabourAndTheLondonPoor1', 'londonLabourAndTheLondonPoor2', 'londonLabourAndTheLondonPoor3',
      'londonLabourAndTheLondonPoor4',
    ],
  },
  paradesEnd: {
    title: 'Parade’s End', by: 'Ford Madox Ford',
    volumes: [
      'someDoNot', 'noMoreParades', 'manCouldStandUp', 'lastPost',
    ],
  },
  sherlockHolmes: {
    title: 'The Complete Sherlock Holmes', by: 'Arthur Conan Doyle',
    volumes: [
      'studyInScarlet', 'sign', 'adventuresOfSherlockHolmes', 'memoirsOfSherlockHolmes', 'hound',
      'returnOfSherlockHolmes', 'valleyOfFear', 'hisLastBow', 'casebookOfSherlockHolmes',
    ],
  },
  tourThroughTheWholeIslandOf: {
    title: 'A Tour Through the Whole Island of Great Britain', by: 'Daniel Defoe',
    volumes: ['tour1', 'tour2', 'tour3', 'tour4'],
  },
  herodotus: {
    title: 'The Histories', by: 'Herodotus',
    volumes: ['herodotus1', 'herodotus2'],
  },
  polybius: {
    title: 'The Histories of Polybius', by: 'Polybius',
    volumes: ['polybius1', 'polybius2'],
  },
  livy: {
    title: 'The History of Rome', by: 'Livy',
    volumes: ['livy1', 'livy2', 'livy3', 'livy4'],
  },
  cityOfGod: {
    title: 'The City of God', by: 'Saint Augustine',
    volumes: ['cityOfGod1', 'cityOfGod2'],
  },
  plotinusEnneads: {
    title: 'The Enneads (Complete Works)', by: 'Plotinus',
    volumes: ['plotinus1', 'plotinus2', 'plotinus3', 'plotinus4'],
  },
  schopenhauerWorld: {
    title: 'The World as Will and Idea', by: 'Arthur Schopenhauer',
    volumes: ['schopenhauerWorld1', 'schopenhauerWorld2', 'schopenhauerWorld3'],
  },
  marcoPolo: {
    title: 'The Travels of Marco Polo', by: 'Marco Polo',
    volumes: ['marcoPolo1', 'marcoPolo2'],
  },
  malay: {
    title: 'The Malay Archipelago', by: 'Alfred Russel Wallace',
    volumes: ['malay1', 'malay2'],
  },
  malory: {
    title: 'Le Morte d’Arthur', by: 'Thomas Malory',
    volumes: ['malory1', 'malory2'],
  },
} satisfies Record<string, VolumeSet>;
