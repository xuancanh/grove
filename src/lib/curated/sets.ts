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
  aliceBooks: {
    title: 'Alice’s Adventures in Wonderland / Through the Looking-Glass', by: 'Lewis Carroll',
    volumes: [
      'alice', 'throughTheLookingGlass',
    ],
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
  designAndUml: {
    title: 'Design Patterns / Applying UML and Patterns', by: 'Erich Gamma et al. and Craig Larman',
    volumes: [
      'designPatterns', 'applyingUmlAndPatterns',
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
  notesAndStories: {
    title: 'Notes from Underground, White Nights, The Dream of a Ridiculous Man, and Selections from The House of the Dead', by: 'Fyodor Dostoevsky',
    volumes: [
      'notesFromUnderground', 'whiteNights', 'dreamOfARidiculousMan', 'houseOfTheDead',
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
} satisfies Record<string, VolumeSet>;
