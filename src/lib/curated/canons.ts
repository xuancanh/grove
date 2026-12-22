/** Evergreen canons, university syllabi, and DRM-free genre shelves across standard book topics. */
import { work, type Edition, type Selection, type Work } from './types';

const list = (...keys: Work[]) => keys.map((key) => work(key));
const labelled = (entries: [Edition | Work, string][]) => entries.map(([key, label]) => ({ ...work(key), label }));

export const canons: Selection[] = [
  {
    id: 'columbia-lit-hum', title: 'Literature Humanities', topic: 'Literature & fiction',
    source: 'Columbia University', series: 'Core Curriculum · Classics selection',
    url: 'https://www.college.columbia.edu/core-curriculum/lit-hum-texts-1937-2020',
    scope: 'Fifteen works Columbia has taught in Literature Humanities since 1937, moving chronologically from Homer to Virginia Woolf. All open directly in Grove.',
    picks: list(
      'iliad', 'odyssey', 'oresteia', 'oedipusTrilogy', 'medea', 'aeneid', 'ovid',
      'augustineConfessions', 'divine', 'donQuixote', 'kingLear', 'montaigneEssays',
      'pride', 'crime', 'toTheLighthouse',
    ),
  },
  {
    id: 'classic-short-fiction', title: 'Masters of Short Fiction', topic: 'Literature & fiction',
    format: 'Short stories',
    source: 'Standard Ebooks', series: 'Short fiction · Public domain',
    url: 'https://standardebooks.org/subjects/shorts',
    scope: 'Nine celebrated short story collections and novellas in the public domain, all readable directly in Grove.',
    picks: list(
      'dubliners', 'chekhovStories', 'metamorphosis', 'whiteNights', 'yellowWallpaper',
      'giftOfTheMagi', 'adventuresOfSherlockHolmes', 'kingInYellow', 'talesFromShakespeare',
    ),
  },
  {
    id: 'early-science-fiction', title: 'Foundations of Science Fiction', topic: 'Science fiction & fantasy',
    source: 'Standard Ebooks', series: 'Science fiction · Public domain & early dystopias',
    url: 'https://standardebooks.org/subjects/science-fiction',
    scope: 'Twelve pioneering works that invented science fiction and dystopian literature, from Frankenstein (1818) to 1984 (1949). Ten open directly in Grove; two also have Canadian/Australian public-domain editions.',
    picks: list(
      'frankenstein', 'twentyThousandLeagues', 'erewhon', 'flatland', 'timeMachine',
      'islandOfDoctorMoreau', 'invisibleManWells', 'warOfTheWorlds', 'princessOfMars',
      'herland', 'braveNewWorld', 'book1984',
    ),
  },
  {
    id: 'modern-drm-free-scifi', title: 'Modern Science Fiction & Fantasy (DRM-Free)', topic: 'Science fiction & fantasy',
    source: 'Tor Books', series: 'Hugo & Nebula landmarks · DRM-free',
    url: 'https://torpublishinggroup.com/',
    scope: 'Ten acclaimed modern science fiction and fantasy novels published without DRM, so downloaded EPUBs can be imported directly into Grove.',
    picks: list(
      'endersGame', 'threeBodyProblem', 'oldMansWar', 'wayOfKings', 'mistborn',
      'goblinEmperor', 'allSystemsRed', 'memoryCalledEmpire', 'alienClay', 'sorceressComesToCall',
    ),
  },
  {
    id: 'classic-fantasy-folklore', title: 'Classic Fantasy & Fairy Tales', topic: 'Science fiction & fantasy',
    source: 'Standard Ebooks', series: 'Fantasy & folklore',
    url: 'https://standardebooks.org/subjects/fantasy',
    scope: 'Ten enduring works of fantasy, folklore, and imaginative fiction. Nine open directly in Grove, and C. S. Lewis is in ebook stores and, in Canada, on Faded Page.',
    picks: list(
      'grimmsFairyTales', 'phantastes', 'alice', 'throughTheLookingGlass', 'oz',
      'peterPan', 'willows', 'garden', 'lolly', 'lion',
    ),
  },
  {
    id: 'gothic-weird-fiction', title: 'Gothic & Weird Fiction', topic: 'Mystery, thriller & horror',
    source: 'Standard Ebooks', series: 'Horror & Gothic',
    url: 'https://standardebooks.org/subjects/horror',
    scope: 'Twelve foundational novels and collections of Gothic, supernatural, and weird fiction, from Frankenstein to The Haunting of Hill House.',
    picks: list(
      'frankenstein', 'nightmare', 'eyre', 'heights', 'carmilla', 'hyde',
      'dorian', 'kingInYellow', 'dracula', 'turnOfTheScrew', 'phantom', 'hauntingOfHillHouse',
    ),
  },
  {
    id: 'classic-detective-mystery', title: 'Classic Detective & Mystery Fiction', topic: 'Mystery, thriller & horror',
    source: 'Standard Ebooks', series: 'Mystery & detective',
    url: 'https://standardebooks.org/subjects/mystery',
    scope: 'Eleven landmarks of sensation and Golden Age detective fiction, including the complete nine-volume Sherlock Holmes set.',
    picks: list(
      'womanInWhite', 'moonstone', 'sherlockHolmes', 'fatherBrown', 'trentsLastCase',
      'steps', 'mysteriousAffairAtStyles', 'whoseBody', 'ackroyd', 'murderOnTheOrientExpress', 'gaudyNight',
    ),
  },
  {
    id: 'hardboiled-noir-espionage', title: 'Noir, Crime & Espionage Classics', topic: 'Mystery, thriller & horror',
    source: 'Library of America', series: 'Crime & espionage landmarks',
    url: 'https://www.loa.org/',
    scope: 'Seven defining works of hard-boiled crime, espionage, and literary noir, from Joseph Conrad and Dashiell Hammett to Truman Capote.',
    picks: list(
      'secretAgent', 'redHarvest', 'maltese', 'postmanAlwaysRingsTwice',
      'bigSleep', 'quietAmerican', 'inColdBlood',
    ),
  },
  {
    id: 'western-epic-poetry', title: 'Great Epic Poetry', topic: 'Poetry & drama',
    source: 'Harvard Classics', series: 'Epic & narrative verse',
    url: 'https://en.wikipedia.org/wiki/Harvard_Classics',
    scope: 'Ten monumental narrative and epic poems from antiquity through the nineteenth century. All ten open directly in Grove.',
    picks: list(
      'iliad', 'odyssey', 'aeneid', 'ovid', 'beowulf',
      'divine', 'canterbury', 'gawain', 'paradise', 'onegin',
    ),
  },
  {
    id: 'essential-poetry', title: 'Essential Poetry Collections', topic: 'Poetry & drama',
    source: 'Standard Ebooks', series: 'Poetry · Public domain',
    url: 'https://standardebooks.org/subjects/poetry',
    scope: 'Thirteen landmark poetry volumes from Shakespeare’s Sonnets to the Harlem Renaissance. All thirteen open directly in Grove.',
    picks: list(
      'sonnets', 'blake', 'lyricalBallads', 'keatsPoems', 'poePoems', 'whitman',
      'flowersOfEvil', 'dickinson', 'yeatsPoems', 'eliot', 'newHampshire', 'prophet', 'weary',
    ),
  },
  {
    id: 'classic-drama', title: 'Classic Drama & Tragedy', topic: 'Poetry & drama',
    source: 'Standard Ebooks', series: 'Drama · Public domain',
    url: 'https://standardebooks.org/subjects/drama',
    scope: 'Thirteen canonical plays from fifth-century Athens, Shakespearean England, and modern European theater. All thirteen open directly in Grove.',
    picks: list(
      'oresteia', 'oedipusTrilogy', 'medea', 'bacchae', 'hamlet', 'kingLear', 'macbeth',
      'tempest', 'tartuffe', 'dollsHouse', 'earnest', 'chekhovPlays', 'pygmalion',
    ),
  },
  {
    id: 'ancient-historians', title: 'Ancient & Classical History', topic: 'History',
    source: 'Harvard Classics', series: 'Greece & Rome',
    url: 'https://en.wikisource.org/wiki/The_Harvard_Classics',
    scope: 'Eight foundational histories of Greece and Rome, culminating in Edward Gibbon’s Decline and Fall. All eight open directly in Grove.',
    picks: list(
      'herodotus1', 'peloponnesianWar', 'anabasis', 'gallicWar',
      'plutarchLives', 'tacitusAnnals', 'twelveCaesars', 'gibbon',
    ),
  },
  {
    id: 'revolutions-modern-history', title: 'Revolutions & Modern History', topic: 'History',
    source: 'Open Syllabus', series: 'Primary historical texts',
    url: 'https://www.opensyllabus.org/',
    scope: 'Nine influential historical accounts and primary sources from the French Revolution through the twentieth century.',
    picks: list(
      'burke', 'rightsOfMan', 'democracy1', 'democracy2', 'communistManifesto',
      'reed', 'keynes', 'hiroshima', 'makingOfTheEnglishWorkingClass',
    ),
  },
  {
    id: 'classic-autobiographies', title: 'Classic Autobiographies & Memoirs', topic: 'Biography & memoir',
    source: 'Standard Ebooks', series: 'Autobiography · Public domain',
    url: 'https://standardebooks.org/subjects/autobiography',
    scope: 'Thirteen classic life stories, diaries, and memoirs from St. Augustine to Robert Graves. All thirteen open directly in Grove.',
    picks: list(
      'augustineConfessions', 'celliniAutobiography', 'diary', 'franklin', 'equiano',
      'douglass', 'wonderfulAdventuresOfMrsSeacoleIn', 'millAutobiography', 'darwinAutobiography',
      'mississippi', 'grant', 'education', 'goodbyeToAllThat',
    ),
  },
  {
    id: 'classic-biographies', title: 'Classic Biographies', topic: 'Biography & memoir',
    source: 'Standard Ebooks', series: 'Biography · Public domain',
    url: 'https://standardebooks.org/subjects/biography',
    scope: 'Seven landmark biographical works and investigative portraits, including multi-volume editions of Aubrey, Boswell, and Gaskell. All open directly in Grove.',
    picks: list(
      'plutarchLives', 'briefLives', 'lifeOfSamuelJohnsonLld', 'lifeOfCharlotteBronte',
      'harriet', 'standardOil', 'victorians',
    ),
  },
  {
    id: 'st-johns-philosophy', title: 'Great Books of Philosophy', topic: 'Philosophy',
    source: 'St. John’s College', series: 'Great Books Reading List · Philosophy',
    url: 'https://www.sjc.edu/academic-programs/undergraduate/great-books-reading-list',
    scope: 'Thirteen core philosophical works from the St. John’s College curriculum, spanning Plato and Aristotle to Nietzsche and William James. All open directly in Grove.',
    picks: list(
      'symposium', 'nicomacheanEthics', 'lucretiusNature', 'meditations', 'descartesMethod',
      'spinozaEthics', 'essayConcerningHumanUnderstanding', 'treatise', 'critiqueOfPureReason',
      'utilitarianism', 'beyondGoodAndEvil', 'zarathustra', 'james',
    ),
  },
  {
    id: 'classic-essays-criticism', title: 'Essays, Rhetoric & Social Criticism', topic: 'Politics & society',
    source: 'Standard Ebooks', series: 'Nonfiction & essays',
    url: 'https://standardebooks.org/subjects/nonfiction',
    scope: 'Eleven landmarks of the essay form and public argument, from Montaigne and Bacon to Virginia Woolf. All are free to read.',
    picks: list(
      'montaigneEssays', 'baconEssays', 'areopagitica', 'modest', 'vindication',
      'emerson', 'liberty', 'subjectionOfWomen', 'cultureAndAnarchy', 'deProfundis', 'roomOfOnesOwn',
    ),
  },
  {
    id: 'american-civic-thought', title: 'Foundations of American Civic Thought', topic: 'Politics & society',
    source: 'Columbia University', series: 'Contemporary Civilization · American texts',
    url: 'https://www.college.columbia.edu/core-curriculum/classes/contemporary-civilization',
    scope: 'Eight defining texts of American political, constitutional, and social thought, from Thomas Paine and the Federalist Papers to James Baldwin.',
    picks: list(
      'commonSense', 'federalistPapers', 'democracy1', 'douglass', 'walden',
      'domesticMannersOfTheAmericans', 'souls', 'notesOfANativeSon',
    ),
  },
  {
    id: 'political-economy-classics', title: 'Classics of Political Economy', topic: 'Business & economics',
    source: 'Online Library of Liberty', series: 'Foundational economic texts',
    url: 'https://oll.libertyfund.org/',
    scope: 'Eight foundational texts of economic and strategic thought, from Adam Smith and David Ricardo to Veblen and Keynes. All open directly in Grove.',
    picks: list(
      'wealth', 'malthusPopulation', 'ricardoPoliticalEconomy', 'bastiatLaw',
      'progressAndPoverty', 'leisureClass', 'keynes', 'artOfWar',
    ),
  },
  {
    id: 'classics-of-psychology', title: 'Classics in the History of Psychology', topic: 'Psychology',
    source: 'York University', series: 'Historical primary texts',
    url: 'https://psychclassics.yorku.ca/',
    scope: 'Eight primary texts that shaped modern psychology, from Darwin and William James to Freud, Jung, and John Dewey. All open directly in Grove.',
    picks: list(
      'expressionOfEmotions', 'principlesOfPsychology1', 'principlesOfPsychology2',
      'crowd', 'interpretationOfDreams', 'varieties', 'jungUnconscious', 'deweyHumanNature',
    ),
  },
  {
    id: 'landmarks-of-science', title: 'Landmarks of Science & Mathematics', topic: 'Science & math',
    source: 'St. John’s College', series: 'Great Books · Mathematics & natural science',
    url: 'https://www.sjc.edu/academic-programs/undergraduate/subjects/mathematics',
    scope: 'Nine classic texts of scientific discovery and mathematical thought, from Euclid and Newton to Einstein and Thomas Kuhn.',
    picks: list(
      'euclidElements', 'opticks', 'origin', 'chemicalHistoryOfACandle', 'flatland',
      'scienceAndHypothesis', 'calculusMadeEasy', 'einsteinRelativity', 'structureOfScientificRevolutions',
    ),
  },
  {
    id: 'open-math-cs', title: 'Open Mathematics for CS & Data Science', topic: 'Science & math',
    source: 'Open Textbook Library', series: 'Free university textbooks',
    url: 'https://open.umn.edu/opentextbooks/subjects/mathematics',
    scope: 'Twelve free university textbooks covering discrete math, proofs, linear algebra, probability, optimization, and information theory. Seven open directly as PDFs in Grove.',
    picks: labelled([
      ['paper:book-mcs', 'Discrete Math & Proofs'],
      ['paper:book-book-of-proof', 'Mathematical Proofs'],
      ['paper:book-discrete-levin', 'Discrete Mathematics'],
      ['paper:book-lin-alg-hefferon', 'Linear Algebra'],
      ['paper:book-ladw', 'Linear Algebra'],
      ['paper:book-grinstead-snell', 'Probability'],
      ['paper:book-openintro-stats', 'Statistics'],
      ['paper:book-boyd-cvx', 'Optimization'],
      ['paper:book-mml', 'Math for Machine Learning'],
      ['paper:book-info-theory-mackay', 'Information Theory'],
      ['paper:book-foundations-ds', 'Data Science Theory'],
      ['paper:book-casi', 'Statistical Inference'],
    ]),
  },
  {
    id: 'natural-history-exploration', title: 'Natural History & Exploration', topic: 'Science & math',
    source: 'Standard Ebooks', series: 'Nature & voyages · Public domain',
    url: 'https://standardebooks.org/subjects/travel',
    scope: 'Ten classic accounts of natural history, expeditions, and voyages of discovery. All ten open directly in Grove.',
    picks: list(
      'selborne', 'travelsInTheInteriorDistrictsOf', 'lewisAndClark', 'cookFirstVoyage',
      'beagle', 'walden', 'roughingIt', 'sailingAlone', 'muirSierra', 'shackletonSouth',
    ),
  },
];
