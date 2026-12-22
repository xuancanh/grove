import { australianFile, fadedPageUrl } from '../books/archives';

/** Official editions outside Grove. A storefront listing does not imply a DRM-free download. */
export interface Ebook {
  title: string;
  by: string;
  vendor: string;
  url: string;
  action: 'Buy ebook' | 'Free EPUB' | 'Free PDF' | 'Read free' | 'Read online' | 'Borrow ebook';
  format?: 'EPUB' | 'PDF' | 'EPUB & PDF';
  protection?: 'DRM-free' | 'Watermarked' | 'Adobe DRM' | 'DRM protected' | 'Publisher app only';
  preorder?: string;
}

// The store's Export option and Content protection fields were checked per edition.
const play = (id: string, title: string, by: string, protection: 'DRM-free' | 'DRM protected'): Ebook => ({
  title, by, protection, vendor: 'Google Play Books', action: 'Buy ebook',
  url: `https://play.google.com/store/books/details?id=${id}`,
});

const core = (title: string, url: string, action: 'Free EPUB' | 'Read free'): Ebook => ({
  title, by: 'CORE Econ', vendor: 'CORE Econ', url, action,
});


// Open the library record first so readers can preview the scan before downloading a large PDF.
const scan = (id: string, title: string, by: string, library: string): Ebook => ({
  title, by, vendor: library, action: 'Free PDF', url: 'https://archive.org/details/' + id,
});

export const ebooks = {
  // The Guardian’s 2026 list. Publisher and page count were checked too: the store also sells mislabelled copies.
  austerlitz: play('VdyX7pvB_x8C', 'Austerlitz', 'W. G. Sebald', 'DRM protected'),
  bloodMeridian: play('s-QzccStux4C', 'Blood Meridian', 'Cormac McCarthy', 'DRM protected'),
  bluestEye: play('12_KUGLXigMC', 'The Bluest Eye', 'Toni Morrison', 'DRM protected'),
  colorPurple: play('RpncEAAAQBAJ', 'The Color Purple', 'Alice Walker', 'DRM protected'),
  fineBalance: play('WcaFd95RABEC', 'A Fine Balance', 'Rohinton Mistry', 'DRM protected'),
  godOfSmallThings: play('nwICBETtEqYC', 'The God of Small Things', 'Arundhati Roy', 'DRM protected'),
  halfOfAYellowSun: play('-Bkrc1Fbm-EC', 'Half of a Yellow Sun', 'Chimamanda Ngozi Adichie', 'DRM protected'),
  invisibleCities: play('Pn8d9riSL6UC', 'Invisible Cities', 'Italo Calvino', 'DRM protected'),
  kindred: play('MYoDAQAAQBAJ', 'Kindred', 'Octavia E. Butler', 'DRM protected'),
  knownWorld: play('MUvmubRKCaYC', 'The Known World', 'Edward P. Jones', 'DRM protected'),
  leftHandOfDarkness: play('zhERCgAAQBAJ', 'The Left Hand of Darkness', 'Ursula K. Le Guin', 'DRM protected'),
  leopard: play('2UrXAAAAQBAJ', 'The Leopard', 'Giuseppe Tomasi di Lampedusa', 'DRM protected'),
  lifeAndFate: play('wXYOUjRmqSEC', 'Life and Fate', 'Vasily Grossman', 'DRM protected'),
  lineOfBeauty: play('cVJuuqhUcs4C', 'The Line of Beauty', 'Alan Hollinghurst', 'DRM-free'),
  myBrilliantFriend: play('mLTRDwAAQBAJ', 'My Brilliant Friend', 'Elena Ferrante', 'DRM protected'),
  nervousConditions: play('ffcdEAAAQBAJ', 'Nervous Conditions', 'Tsitsi Dangarembga', 'DRM protected'),
  neverLetMeGo: play('qLfZf7f5_pkC', 'Never Let Me Go', 'Kazuo Ishiguro', 'DRM protected'),
  pedroParamo: play('MzThEAAAQBAJ', 'Pedro Páramo', 'Juan Rulfo', 'DRM protected'),
  remainsOfTheDay: play('mVzI9sCsCRkC', 'The Remains of the Day', 'Kazuo Ishiguro', 'DRM protected'),
  ringsOfSaturn: play('kIQv6pkApKsC', 'The Rings of Saturn', 'W. G. Sebald', 'DRM protected'),
  road: play('PfmjWho_zOAC', 'The Road', 'Cormac McCarthy', 'DRM protected'),
  stranger: play('7qylv1KYf0kC', 'The Stranger', 'Albert Camus', 'DRM protected'),
  talentedMrRipley: play('krLqeKXB3MMC', 'The Talented Mr Ripley', 'Patricia Highsmith', 'DRM protected'),
  theirEyesWereWatchingGod: play('VpAl-clyEz0C', 'Their Eyes Were Watching God', 'Zora Neale Hurston', 'DRM protected'),
  vegetarian: play('qtDvCAAAQBAJ', 'The Vegetarian', 'Han Kang', 'DRM protected'),
  waves: play('nRIkNAnQRaEC', 'The Waves', 'Virginia Woolf', 'DRM protected'),
  whiteTeeth: play('zZFlmid0HOYC', 'White Teeth', 'Zadie Smith', 'DRM protected'),
  wolfHall: play('AUqkcy2G-N8C', 'Wolf Hall', 'Hilary Mantel', 'DRM protected'),
  manWithoutQualities: {
    title: 'The Man Without Qualities', by: 'Robert Musil', url: 'https://www.panmacmillan.com/authors/robert-musil/the-man-without-qualities/9781447289432',
    vendor: 'Pan Macmillan', action: 'Buy ebook', format: 'EPUB', protection: 'DRM protected',
  },
  transitOfVenus: {
    title: 'The Transit of Venus', by: 'Shirley Hazzard', url: 'https://www.booktopia.com.au/the-transit-of-venus-shirley-hazzard/ebook/9780349015415.html',
    vendor: 'Booktopia', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
  },
  microeconomics: core('The Economy 2.0: Microeconomics', 'https://d18y50suo8qxjg.cloudfront.net/the-economy/downloads/the-economy-2-0-microeconomics-epub.epub', 'Free EPUB'),
  macroeconomics: core('The Economy 2.0: Macroeconomics', 'https://d18y50suo8qxjg.cloudfront.net/the-economy/downloads/the-economy-2-0-macroeconomics-epub.epub', 'Free EPUB'),
  understandingOurEconomy: core('Understanding Our Economy', 'https://books.core-econ.org/understanding-our-economy/', 'Read free'),
  experiencingEconomics: core('Experiencing Economics', 'https://books.core-econ.org/experiencing-economics', 'Read free'),
  doingEconomics: core('Doing Economics', 'https://www.core-econ.org/project/doing-economics/', 'Free EPUB'),
  coreInsights: core('CORE Insights', 'https://www.core-econ.org/project/core-insights/', 'Read free'),
  economy: core('The Economy 1.0', 'https://www.core-econ.org/project/core-the-economy/', 'Free EPUB'),
  economySocietyPublicPolicy: core('Economy, Society, and Public Policy', 'https://www.core-econ.org/project/core-espp/', 'Free EPUB'),
  economySouthAsia: core('The Economy: A South Asian Perspective', 'https://www.core-econ.org/project/the-economy-a-south-asian-perspective/', 'Free EPUB'),
  loveAtGoonPark: play('pHh8mwqisAYC', 'Love at Goon Park', 'Deborah Blum', 'DRM protected'),
  howWeKnow: play('LURGkHCPAJEC', 'How We Know What Isn’t So', 'Thomas Gilovich', 'DRM protected'),
  delusionsOfGender: play('s2ZtdAx83yMC', 'Delusions of Gender', 'Cordelia Fine', 'DRM protected'),
  stumblingOnHappiness: play('6h8jkUBC4asC', 'Stumbling on Happiness', 'Daniel Gilbert', 'DRM protected'),
  nudge: play('2rUsEAAAQBAJ', 'Nudge', 'Richard H. Thaler and Cass R. Sunstein', 'DRM protected'),
  adventuresOfAugieMarch: play('9KRDGPfKLU4C', 'The Adventures of Augie March', 'Saul Bellow', 'DRM protected'),
  affluentSociety: {
    title: 'The Affluent Society', by: 'John Kenneth Galbraith',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
    url: 'https://www.kobo.com/br/pt/ebook/the-affluent-society-2',
  },
  againstInterpretation: play('gYDWAAAAQBAJ', 'Against Interpretation', 'Susan Sontag', 'DRM protected'),
  alexandriaQuartet: play('GPf4vQZ3ioYC', 'The Alexandria Quartet', 'Lawrence Durrell', 'DRM protected'),
  algorithmDesignManual: {
    title: 'The Algorithm Design Manual', by: 'Steven S. Skiena',
    vendor: 'Springer', action: 'Buy ebook', format: 'PDF', protection: 'Watermarked',
    url: 'https://link.springer.com/book/10.1007/978-3-030-54256-6',
  },
  alienClay: {
    title: 'Alien Clay', by: 'Adrian Tchaikovsky',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/ww/en/ebook/alien-clay',
  },
  allTheKingsMen: play('hbi9MDvakKMC', 'All the King’s Men', 'Robert Penn Warren', 'DRM protected'),
  webster1: scan('americandictiona01websrich', 'An American Dictionary of the English Language, Vol. 1', 'Noah Webster', 'University of California Libraries · 1828'),
  webster2: scan('americandictiona02websrich', 'An American Dictionary of the English Language, Vol. 2', 'Noah Webster', 'University of California Libraries · 1828'),
  amongstWomen: {
    title: 'Amongst Women', by: 'John McGahern',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
    url: 'https://www.kobo.com/ww/en/ebook/amongst-women',
  },
  angleOfRepose: {
    title: 'Angle of Repose', by: 'Wallace Stegner',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/us/book/angle-of-repose/id6670484684',
  },
  animalFarm: play('nkalO3OsoeMC', 'Animal Farm', 'George Orwell', 'DRM protected'),
  anotherCountry: play('ictWAAAAQBAJ', 'Another Country', 'James Baldwin', 'DRM protected'),
  appointmentInSamarra: play('4NGZlE9dmPQC', 'Appointment in Samarra', 'John O’Hara', 'DRM protected'),
  ariel: play('vt_hDAAAQBAJ', 'Ariel', 'Sylvia Plath', 'DRM protected'),
  artistOfTheFloatingWorld: play('jPpMqtutZdUC', 'An Artist of the Floating World', 'Kazuo Ishiguro', 'DRM protected'),
  knuth1: {
    title: 'Volume 1: Fundamental Algorithms', by: 'Donald E. Knuth',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/art-of-computer-programming-volume-1-fundamental-algorithms-9780201896831',
  },
  knuth2: {
    title: 'Volume 2: Seminumerical Algorithms', by: 'Donald E. Knuth',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/art-of-computer-programming-volume-2-seminumerical-9780201896848',
  },
  knuth3: {
    title: 'Volume 3: Sorting and Searching', by: 'Donald E. Knuth',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/art-of-computer-programming-volume-3-sorting-and-searching-9780201896855',
  },
  knuth4: {
    title: 'Volume 4A: Combinatorial Algorithms, Part 1', by: 'Donald E. Knuth',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/art-of-computer-programming-volume-4a-combinatorial-9780201038040',
  },
  atlasShrugged: play('bVyCd7da8OcC', 'Atlas Shrugged', 'Ayn Rand', 'DRM protected'),
  atSwimTwoBirds: play('dtGwDwAAQBAJ', 'At Swim-Two-Birds', 'Flann O’Brien', 'DRM protected'),
  awakenings: play('DIMpyllgatAC', 'Awakenings', 'Oliver Sacks', 'DRM protected'),
  awopbopaloobopAlopbamboom: play('GDqHDAAAQBAJ', 'Awopbopaloobop Alopbamboom', 'Nik Cohn', 'DRM protected'),
  beginningOfSpring: {
    title: 'The Beginning of Spring', by: 'Penelope Fitzgerald',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
    url: 'https://www.kobo.com/us/en/ebook/the-beginning-of-spring-2',
  },
  bellJar: play('G-f1CQAAQBAJ', 'The Bell Jar', 'Sylvia Plath', 'DRM protected'),
  beloved: play('sfmp6gjZGP8C', 'Beloved', 'Toni Morrison', 'DRM protected'),
  bendInTheRiver: play('nUu_xoWh6dIC', 'A Bend in the River', 'V. S. Naipaul', 'DRM protected'),
  bigSleep: play('J45s2d8tAggC', 'The Big Sleep', 'Raymond Chandler', 'DRM protected'),
  birthdayLetters: {
    title: 'Birthday Letters', by: 'Ted Hughes',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/gb/book/birthday-letters/id445761614',
  },
  blackBoy: play('1oTEDwAAQBAJ', 'Black Boy: A Record of Childhood and Youth', 'Richard Wright', 'DRM protected'),
  book1984: play('kotPYEqx7kMC', '1984', 'George Orwell', 'DRM protected'),
  bookOfCommonPrayer: {
    title: 'The Book of Common Prayer', by: 'Thomas Cranmer',
    vendor: 'Society of Archbishop Justus · Baskerville edition', action: 'Free PDF',
    url: 'https://justus.anglican.org/resources/bcp/1662/Baskerville.pdf',
  },
  bookOfMediterraneanFood: {
    title: 'A Book of Mediterranean Food', by: 'Elizabeth David',
    vendor: 'Penguin Books', action: 'Buy ebook',
    url: 'https://www.penguin.co.uk/books/24296/a-book-of-mediterranean-food-by-david-elizabeth/9781405917360',
  },
  braveNewWorld: play('TIJ5EAAAQBAJ', 'Brave New World', 'Aldous Huxley', 'DRM protected'),
  breathingLessons: play('fJ-RiNbg6TcC', 'Breathing Lessons', 'Anne Tyler', 'DRM protected'),
  bridesheadRevisited: play('CSE2P06rVUoC', 'Brideshead Revisited', 'Evelyn Waugh', 'DRM protected'),
  briefHistoryOfTime: play('oZhagX6UWOMC', 'A Brief History of Time', 'Stephen W. Hawking', 'DRM protected'),
  catch22: play('U9V8JYt7WwoC', 'Catch-22', 'Joseph Heller', 'DRM protected'),
  catcherInTheRye: play('FqSiDwAAQBAJ', 'The Catcher in the Rye', 'J.D. Salinger', 'DRM protected'),
  chrysalids: play('iNL0DwAAQBAJ', 'The Chrysalids', 'John Wyndham', 'DRM protected'),
  clockworkOrange: play('bgpJn-Oq22MC', 'A Clockwork Orange', 'Anthony Burgess', 'DRM protected'),
  codeComplete: {
    title: 'Code Complete: A Practical Handbook of Software Construction', by: 'Steve McConnell',
    vendor: 'Microsoft Press', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.microsoftpressstore.com/store/code-complete-9780735691254',
  },
  codeOfTheWoosters: play('W0iiq6NrXXgC', 'The Code of the Woosters', 'P. G. Wodehouse', 'DRM protected'),
  coldComfortFarm: play('9WesxDij-XcC', 'Cold Comfort Farm', 'Stella Gibbons', 'DRM protected'),
  commonSenseBookOfBabyAnd: {
    title: 'The Common Sense Book of Baby and Child Care', by: 'Dr Benjamin Spock',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
    url: 'https://www.kobo.com/us/en/ebook/dr-spock-s-baby-and-child-care-10th-edition',
  },
  confederacyOfDunces: play('Hg0jKHsj6DMC', 'A Confederacy of Dunces', 'John Kennedy Toole', 'DRM protected'),
  danceToTheMusicOfTime1: {
    title: 'A Dance to the Music of Time, Vol. 1', by: 'Anthony Powell',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/gb/book/dance-to-the-music-of-time-volume-1/id685360841',
  },
  danceToTheMusicOfTime2: {
    title: 'A Dance to the Music of Time, Vol. 2', by: 'Anthony Powell',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/gb/book/dance-to-the-music-of-time-volume-2/id685360838',
  },
  danceToTheMusicOfTime3: {
    title: 'A Dance to the Music of Time, Vol. 3', by: 'Anthony Powell',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/gb/book/dance-to-the-music-of-time-volume-3/id685361581',
  },
  danceToTheMusicOfTime4: {
    title: 'A Dance to the Music of Time, Vol. 4', by: 'Anthony Powell',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/gb/book/dance-to-the-music-of-time-volume-4/id685360840',
  },
  darknessAtNoon: play('NwuUDwAAQBAJ', 'Darkness at Noon', 'Arthur Koestler', 'DRM protected'),
  dayOfTheLocust: play('ewk-BQAAQBAJ', 'The Day of the Locust', 'Nathanael West', 'DRM protected'),
  deathOfTheHeart: play('soiVDwAAQBAJ', 'The Death of the Heart', 'Elizabeth Bowen', 'DRM protected'),
  deliverance: {
    title: 'Deliverance', by: 'James Dickey',
    vendor: 'Apple Books', action: 'Buy ebook',
    url: 'https://books.apple.com/us/book/deliverance-a-novel/id6830467798',
  },
  designPatterns: {
    title: 'Design Patterns: Elements of Reusable Object-Oriented Software', by: 'Erich Gamma, Richard Helm, Ralph Johnson and John Vlissides',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/design-patterns-elements-of-reusable-object-oriented-9780321770462',
  },
  johnson1: scan('b30451541_0001', 'A Dictionary of the English Language, Vol. 1', 'Samuel Johnson', 'Wellcome Library · 1755'),
  johnson2: scan('b30451541_0002', 'A Dictionary of the English Language, Vol. 2', 'Samuel Johnson', 'Wellcome Library · 1755'),
  disgrace: play('zVFpDQAAQBAJ', 'Disgrace', 'J. M. Coetzee', 'DRM protected'),
  dispatches: play('QcWumjEd-HIC', 'Dispatches', 'Michael Herr', 'DRM protected'),
  doubleHelix: play('CESjmRQtfrUC', 'The Double Helix', 'James D Watson', 'DRM protected'),
  dreamsFromMyFather: play('HRCHJp-V0QUC', 'Dreams from My Father', 'Barack Obama', 'DRM protected'),
  eastOfEden: play('H46-EQAAQBAJ', 'East of Eden', 'John Steinbeck', 'DRM protected'),
  elementsOfStyle: play('6UzhEAAAQBAJ', 'The Elements of Style', 'William Strunk and EB White', 'DRM protected'),
  endersGame: play('Ojqi8KbWuLwC', 'Ender’s Game', 'Orson Scott Card', 'DRM-free'),
  endOfTheAffair: play('DcVQDwAAQBAJ', 'The End of the Affair', 'Graham Greene', 'DRM protected'),
  enemiesOfPromise: {
    title: 'Enemies of Promise', by: 'Cyril Connolly',
    vendor: 'Open Library', action: 'Borrow ebook',
    url: 'https://openlibrary.org/books/OL16201324M/Enemies_of_promise',
  },
  femaleEunuch: play('dtnbrx0pOI4C', 'The Female Eunuch', 'Germaine Greer', 'DRM protected'),
  feminineMystique: play('GYV-63KHXQ4C', 'The Feminine Mystique', 'Betty Friedan', 'DRM protected'),
  finnegansWake: play('7NVxCQAAQBAJ', 'Finnegans Wake', 'James Joyce', 'DRM protected'),
  firstFolio: scan('mrvvilliamshakes00shak', 'The First Folio', 'William Shakespeare', 'Boston Public Library · 1623'),
  fromHereToEternity: play('tfSQV5frAo0C', 'From Here to Eternity', 'James Jones', 'DRM protected'),
  gaudyNight: play('pcLTJYnKDdEC', 'Gaudy Night', 'Dorothy L. Sayers', 'DRM protected'),
  gingerMan: play('Rfvp2v7-nE8C', 'The Ginger Man', 'J.P. Donleavy', 'DRM protected'),
  giovannisRoom: play('PzI0Ath8fl4C', 'Giovanni\'s Room', 'James Baldwin', 'DRM protected'),
  goBetween: play('NDzighfP5hcC', 'The Go-Between', 'L. P. Hartley', 'DRM protected'),
  godfather: play('WHalw9A5h_cC', 'The Godfather', 'Mario Puzo', 'DRM protected'),
  goldenNotebook: play('Jij-iN1V3j4C', 'The Golden Notebook', 'Doris Lessing', 'DRM protected'),
  goTellItOnTheMountain: play('8RYwAAAAQBAJ', 'Go Tell It on the Mountain', 'James Baldwin', 'DRM protected'),
  grapesOfWrath: play('ClXiwSYzjtYC', 'The Grapes of Wrath', 'John Steinbeck', 'DRM protected'),
  greatTradition: play('2QmsVRJgxwcC', 'The Great Tradition', 'F. R. Leavis', 'DRM protected'),
  griefObserved: play('YrJEJG1lMVwC', 'A Grief Observed', 'C. S. Lewis', 'DRM protected'),
  guideToTheGoodLife: play('yQ59JV_9AfIC', 'A Guide to the Good Life: The Ancient Art of Stoic Joy', 'William B Irvine', 'DRM protected'),
  hackersDelight: {
    title: 'Hacker\'s Delight', by: 'Henry S. Warren Jr.',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/hackers-delight-9780321842688',
  },
  handfulOfDust: play('-YTCZE63RcwC', 'A Handful of Dust', 'Evelyn Waugh', 'DRM protected'),
  handmaidsTale: play('ZrsVZKWJg4UC', 'The Handmaid\'s Tale', 'Margaret Atwood', 'DRM protected'),
  hauntingOfHillHouse: play('l1zUsIJCBf8C', 'The Haunting of Hill House', 'Shirley Jackson', 'DRM protected'),
  heartIsALonelyHunter: play('iARl5C-ye-AC', 'The Heart Is a Lonely Hunter', 'Carson McCullers', 'DRM protected'),
  heartOfTheMatter: play('j-BUDwAAQBAJ', 'The Heart of the Matter', 'Graham Greene', 'DRM protected'),
  heatOfTheDay: play('vIiVDwAAQBAJ', 'The Heat of the Day', 'Elizabeth Bowen', 'DRM protected'),
  hedgehogAndTheFox: play('c9QGODYINKgC', 'The Hedgehog and the Fox', 'Isaiah Berlin', 'DRM protected'),
  hendersonTheRainKing: play('aoYWE8Iz0FgC', 'Henderson the Rain King', 'Saul Bellow', 'DRM protected'),
  hiroshima: play('SIiVDwAAQBAJ', 'Hiroshima', 'John Hersey', 'DRM protected'),
  historyOfTheWorld: {
    title: 'The History of the World', by: 'Walter Raleigh',
    vendor: 'Wikimedia Commons', action: 'Free PDF',
    url: 'https://commons.wikimedia.org/wiki/File%3AThe_history_of_the_world_%28IA_historyofworld00rale%29.pdf',
  },
  houseForMrBiswas: play('Cxq_kAFZLVYC', 'A House for Mr Biswas', 'V.S. Naipaul', 'DRM protected'),
  housekeeping: play('RMQMkQTUydoC', 'Housekeeping', 'Marilynne Robinson', 'DRM protected'),
  howToCookAWolf: play('5Fq3EQAAQBAJ', 'How to Cook a Wolf', 'MFK Fisher', 'DRM protected'),
  howToWinFriendsAndInfluence: play('GZBOEAAAQBAJ', 'How to Win Friends and Influence People', 'Dale Carnegie', 'DRM protected'),
  iCaptureTheCastle: play('8KhXzo96YjkC', 'I Capture The Castle', 'Dodie Smith', 'DRM protected'),
  iClaudius: play('ZqsaAwAAQBAJ', 'I, Claudius', 'Robert Graves', 'DRM protected'),
  iKnowWhyTheCagedBird: play('VdxNlZidgikC', 'I Know Why the Caged Bird Sings', 'Maya Angelou', 'DRM protected'),
  inColdBlood: play('NGJubhmwqfoC', 'In Cold Blood', 'Truman Capote', 'DRM protected'),
  invisibleMan: play('iSrI-BQqFf0C', 'Invisible Man', 'Ralph Ellison', 'DRM protected'),
  ironweed: play('whaxDQAAQBAJ', 'Ironweed', 'William Kennedy', 'DRM protected'),
  joyInTheMorning: play('rLw-TJl8P7UC', 'Joy in the Morning', 'P. G. Wodehouse', 'DRM protected'),
  larkRiseToCandleford: play('wrfJDwAAQBAJ', 'Lark Rise to Candleford', 'Flora Thompson', 'DRM protected'),
  lastDaysOfHitler: play('wiKvCwAAQBAJ', 'The Last Days of Hitler', 'Hugh Trevor-Roper', 'DRM protected'),
  lightInAugust: play('pa2P-blMQ3kC', 'Light in August', 'William Faulkner', 'DRM protected'),
  lion: play('Vdo2eIcwdlEC', 'The Lion, the Witch and the Wardrobe', 'C.S. Lewis', 'DRM protected'),
  lolita: play('utvB0I_0SZsC', 'Lolita', 'Vladimir Nabokov', 'DRM protected'),
  lordOfTheFlies: play('CnedEQAAQBAJ', 'Lord of the Flies', 'William Golding', 'DRM protected'),
  lordOfTheRings: play('yl4dILkcqm4C', 'The Lord of the Rings', 'J.R.R. Tolkien', 'DRM protected'),
  loveInAColdClimate: play('YTm27T1ZHIkC', 'Love in a Cold Climate', 'Nancy Mitford', 'DRM protected'),
  loving: play('7CUwCwAAQBAJ', 'Loving', 'Henry Green', 'DRM protected'),
  madonnaInAFurCoat: play('WM8PDgAAQBAJ', 'Madonna in a Fur Coat', 'Sabahattin Ali', 'DRM protected'),
  magus: play('9Dz3M9BujJ0C', 'The Magus', 'John Fowles', 'DRM protected'),
  makingOfTheEnglishWorkingClass: play('wNNzCwAAQBAJ', 'The Making of the English Working Class', 'E. P. Thompson', 'DRM protected'),
  masterAndMargarita: play('WZYfDAAAQBAJ', 'The Master and Margarita', 'Mikhail Bulgakov', 'DRM protected'),
  mengzi: play('18tgDwAAQBAJ', 'Mengzi: With Selections from Traditional Commentaries', 'Mengzi', 'DRM protected'),
  midnightsChildren: play('IT6vfrb5fNcC', 'Midnight’s Children', 'Salman Rushdie', 'DRM protected'),
  money: play('Nh4CEQAAQBAJ', 'Money: A Suicide Note', 'Martin Amis', 'DRM protected'),
  moviegoer: {
    title: 'The Moviegoer', by: 'Walker Percy',
    vendor: 'OverDrive', action: 'Borrow ebook',
    url: 'https://www.overdrive.com/media/556559/the-moviegoer',
  },
  mrsPalfreyAtTheClaremont: play('_hw1AgAAQBAJ', 'Mrs Palfrey at the Claremont', 'Elizabeth Taylor', 'DRM protected'),
  murderOnTheOrientExpress: play('cdC69SemSyIC', 'Murder on the Orient Express', 'Agatha Christie', 'DRM protected'),
  murphy: play('SwXslJfQdecC', 'Murphy', 'Samuel Beckett', 'DRM protected'),
  myEarlyLife: scan('myearlyliferovin0000chur_b7k8', 'My Early Life: A Roving Commission', 'Winston Churchill', 'Internet Archive · 1930'),
  nakedAndTheDead: play('zWD1AAAAQBAJ', 'The Naked and the Dead', 'Norman Mailer', 'DRM protected'),
  nativeSon: play('tujLxcAGXMgC', 'Native Son', 'Richard Wright', 'DRM protected'),
  newStoicism: {
    title: 'A New Stoicism', by: 'Lawrence C. Becker',
    vendor: 'Princeton University Press', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Publisher app only',
    url: 'https://press.princeton.edu/books/ebook/9781400888382/a-new-stoicism-0',
  },
  nineteenNineteen: play('bRhMAgAAQBAJ', 'Nineteen Nineteen', 'John Dos Passos', 'DRM protected'),
  noLogo: play('Yq_WAUXqRAEC', 'No Logo', 'Naomi Klein', 'DRM protected'),
  north: play('P8pXAgAAQBAJ', 'North', 'Seamus Heaney', 'DRM protected'),
  notesOfANativeSon: play('wmnVhmw3zVoC', 'Notes of a Native Son', 'James Baldwin', 'DRM protected'),
  nude: play('z-22EAAAQBAJ', 'The Nude: A Study in Ideal Form', 'Kenneth Clark', 'DRM protected'),
  oneDayInTheLifeOf: play('gwnBvz8pIUMC', 'One Day in the Life of Ivan Denisovich', 'Alexander Solzhenitsyn', 'DRM protected'),
  oneFlewOverTheCuckoosNest: play('FoWo8VitsoAC', 'One Flew Over the Cuckoo\'s Nest', 'Ken Kesey', 'DRM protected'),
  oneHundredYearsOfSolitude: play('AfB8EAAAQBAJ', 'One Hundred Years of Solitude', 'Gabriel García Márquez', 'DRM-free'),
  onTheRoad: play('2i8LcBLqa9UC', 'On the Road', 'Jack Kerouac', 'DRM protected'),
  openSocietyAndItsEnemies: play('Gw9wV2Unpe8C', 'The Open Society and Its Enemies', 'Karl Popper', 'DRM protected'),
  orientalism: play('npF5BAAAQBAJ', 'Orientalism', 'Edward Said', 'DRM protected'),
  outsiders: play('ha6GIYze5lEC', 'The Outsiders', 'S. E. Hinton', 'DRM protected'),
  paleFire: play('F1UVD-6MUAMC', 'Pale Fire', 'Vladimir Nabokov', 'DRM protected'),
  partyGoing: play('pVdcDAAAQBAJ', 'Party Going', 'Henry Green', 'DRM protected'),
  perfume: play('-C9kAwAAQBAJ', 'Perfume', 'Patrick Süskind', 'DRM protected'),
  portnoysComplaint: play('wqSvEQAAQBAJ', 'Portnoy’s Complaint', 'Philip Roth', 'DRM protected'),
  postmanAlwaysRingsTwice: play('ATG99XjemiUC', 'The Postman Always Rings Twice', 'James M. Cain', 'DRM protected'),
  primeOfMissJeanBrodie: play('BFLMLH_XqngC', 'The Prime of Miss Jean Brodie', 'Muriel Spark', 'DRM protected'),
  programmingPearls: {
    title: 'Programming Pearls', by: 'Jon L. Bentley',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/programming-pearls-9780134498041',
  },
  quietAmerican: play('C8VQDwAAQBAJ', 'The Quiet American', 'Graham Greene', 'DRM protected'),
  rabbitRedux: play('ohnQr0ij3S8C', 'Rabbit Redux', 'John Updike', 'DRM protected'),
  ragtime: play('-3bLQxV_tr4C', 'Ragtime', 'E.L. Doctorow', 'DRM protected'),
  razorsEdge: play('xQ-e7N1Rm24C', 'The Razor\'s Edge', 'W. Somerset Maugham', 'DRM protected'),
  rebecca: play('WL-5kEKlBpcC', 'Rebecca', 'Daphne du Maurier', 'DRM protected'),
  refactoring: {
    title: 'Refactoring: Improving the Design of Existing Code', by: 'Martin Fowler',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB', protection: 'Watermarked',
    url: 'https://www.informit.com/store/refactoring-improving-the-design-of-existing-code-9780134757704',
  },
  rightStuff: play('OZ_jQVH3oMwC', 'The Right Stuff', 'Tom Wolfe', 'DRM protected'),
  roadToOxiana: play('xo-MDAAAQBAJ', 'The Road to Oxiana', 'Robert Byron', 'DRM protected'),
  roadToWiganPier: play('yUq9tQzi5rEC', 'The Road to Wigan Pier', 'George Orwell', 'DRM protected'),
  roomOfOnesOwn: {
    title: 'A Room of One’s Own', by: 'Virginia Woolf',
    vendor: 'Wikisource', action: 'Free PDF',
    url: 'https://en.wikisource.org/wiki/File%3AA_Room_Of_One%27s_Own.pdf',
  },
  scoop: play('h4g-jVUVc-wC', 'Scoop', 'Evelyn Waugh', 'DRM protected'),
  seaTheSea: play('-FnUiU18T4gC', 'The Sea, The Sea', 'Iris Murdoch', 'DRM protected'),
  secretHistory: play('VO2w8m-ZAeMC', 'The Secret History', 'Donna Tartt', 'DRM protected'),
  selfishGene: play('EJeHTt8hW7UC', 'The Selfish Gene', 'Richard Dawkins', 'DRM protected'),
  shelteringSky: play('FOmB0m2WkFgC', 'The Sheltering Sky', 'Paul Bowles', 'DRM protected'),
  silentSpring: play('6sRtTjwwWYEC', 'Silent Spring', 'Rachel Carson', 'DRM protected'),
  singleMan: play('8X7WAAAAQBAJ', 'A Single Man', 'Christopher Isherwood', 'DRM protected'),
  siteReliabilityEngineering: play('Us8NEgAAQBAJ', 'Site Reliability Engineering, 2nd Edition', 'Betsy Beyer, Chris Jones, Christof Leng, David Huska, Jennifer Petoff and Niall Richard Murphy', 'DRM-free'),
  sixthExtinction: play('Ra9RAQAAQBAJ', 'The Sixth Extinction', 'Elizabeth Kolbert', 'DRM protected'),
  slaughterhouseFive: play('FM4y7N1kM9AC', 'Slaughterhouse-Five', 'Kurt Vonnegut Jr.', 'DRM protected'),
  songOfSolomon: play('RxkWfF2s7EUC', 'Song of Solomon', 'Toni Morrison', 'DRM protected'),
  sophiesChoice: play('-YhTDbmcf4UC', 'Sophie’s Choice', 'William Styron', 'DRM protected'),
  sorceressComesToCall: play('VMzREAAAQBAJ', 'A Sorceress Comes to Call', 'T. Kingfisher', 'DRM-free'),
  stayingOn: play('ERHUpkwhu1sC', 'Staying On', 'Paul Scott', 'DRM protected'),
  structureOfScientificRevolutions: play('3eP5Y_OOuzwC', 'The Structure of Scientific Revolutions', 'Thomas S Kuhn', 'DRM protected'),
  studsLoniganTrilogy: play('VZtwX7UB6GsC', 'The Studs Lonigan Trilogy', 'James T. Farrell', 'DRM protected'),
  tenderIsTheNight: play('9c_z1VWvFLsC', 'Tender Is the Night', 'F. Scott Fitzgerald', 'DRM protected'),
  testamentOfYouth: play('YSI4AgAAQBAJ', 'Testament of Youth', 'Vera Brittain', 'DRM protected'),
  thingsFallApart: play('0Krsmu8TJRIC', 'Things Fall Apart', 'Chinua Achebe', 'DRM protected'),
  tobaccoRoad: play('_4aGULMBVOsC', 'Tobacco Road', 'Erskine Caldwell', 'DRM protected'),
  toKillAMockingbird: play('PGR2AwAAQBAJ', 'To Kill a Mockingbird', 'Harper Lee', 'DRM protected'),
  tour1: scan('gri_33125010870141', 'A Tour Through the Whole Island of Great Britain, Vol. 1', 'Daniel Defoe', 'Getty Research Institute · 1742'),
  tour2: scan('gri_33125010870497', 'A Tour Through the Whole Island of Great Britain, Vol. 2', 'Daniel Defoe', 'Getty Research Institute · 1742'),
  tour3: scan('gri_33125010870554', 'A Tour Through the Whole Island of Great Britain, Vol. 3', 'Daniel Defoe', 'Getty Research Institute · 1742'),
  tour4: scan('gri_33125010870612', 'A Tour Through the Whole Island of Great Britain, Vol. 4', 'Daniel Defoe', 'Getty Research Institute · 1742'),
  travelsWithCharley: play('6xVhUheFKRMC', 'Travels with Charley', 'John Steinbeck', 'DRM protected'),
  tropicOfCancer: play('D9j8Ix_wnIQC', 'Tropic of Cancer', 'Henry Miller', 'DRM protected'),
  trueHistoryOfTheKellyGang: play('XfhxWVQdh9AC', 'True History of the Kelly Gang', 'Peter Carey', 'DRM protected'),
  underTheNet: play('mkG9MVjWVjoC', 'Under the Net', 'Iris Murdoch', 'DRM protected'),
  underTheVolcano: play('wY0jbxhreGQC', 'Under the Volcano', 'Malcolm Lowry', 'DRM protected'),
  underworld: play('Ug3ArDMHLnQC', 'Underworld', 'Don DeLillo', 'DRM protected'),
  usa: play('LXPBEAAAQBAJ', 'U.S.A. (trilogy)', 'John Dos Passos', 'DRM protected'),
  usesOfLiteracy: play('P3sywFksmrcC', 'The Uses of Literacy: Aspects of Working-Class Life', 'Richard Hoggart', 'DRM protected'),
  voss: {
    title: 'Voss', by: 'Patrick White',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'Adobe DRM',
    url: 'https://www.kobo.com/ww/en/ebook/voss-1',
  },
  waitingForGodot: play('FGhVMc7gN0EC', 'Waiting for Godot', 'Samuel Beckett', 'DRM protected'),
  wapshotChronicle: play('JsjdDwAAQBAJ', 'The Wapshot Chronicle', 'John Cheever', 'DRM protected'),
  wideSargassoSea: {
    title: 'Wide Sargasso Sea', by: 'Jean Rhys',
    vendor: 'OverDrive', action: 'Borrow ebook',
    url: 'https://www.overdrive.com/media/12115750/wide-sargasso-sea',
  },
  xunzi: play('Pr7BAwAAQBAJ', 'Xunzi: The Complete Text', 'Xunzi', 'DRM protected'),
  yearOfMagicalThinking: play('jbBGhJx7IE4C', 'The Year of Magical Thinking', 'Joan Didion', 'DRM protected'),
  // Verified DRM-free & watermarked editions for non-Grove books
  allSystemsRed: {
    title: 'All Systems Red', by: 'Martha Wells',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/all-systems-red-3',
  },
  ddia: {
    title: 'Designing Data-Intensive Applications', by: 'Martin Kleppmann',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/designing-data-intensive-applications-2',
  },
  domainDrivenDesign: {
    title: 'Domain-Driven Design: Tackling Complexity in the Heart of Software', by: 'Eric Evans',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/domain-driven-design-tackling-complexity-in-the-heart-9780321125217',
  },
  goblinEmperor: {
    title: 'The Goblin Emperor', by: 'Katherine Addison',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/the-goblin-emperor-1',
  },
  howLinuxWorks: {
    title: 'How Linux Works, 3rd Edition', by: 'Brian Ward',
    vendor: 'No Starch Press', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'DRM-free',
    url: 'https://nostarch.com/howlinuxworks3',
  },
  memoryCalledEmpire: {
    title: 'A Memory Called Empire', by: 'Arkady Martine',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/a-memory-called-empire-1',
  },
  mistborn: {
    title: 'Mistborn: The Final Empire', by: 'Brandon Sanderson',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/mistborn-17',
  },
  mythicalManMonth: {
    title: 'The Mythical Man-Month: Essays on Software Engineering', by: 'Frederick P. Brooks Jr.',
    vendor: 'InformIT', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'Watermarked',
    url: 'https://www.informit.com/store/mythical-man-month-essays-on-software-engineering-anniversary-9780201835953',
  },
  oldMansWar: {
    title: 'Old Man’s War', by: 'John Scalzi',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/old-man-s-war-2',
  },
  pragmaticProgrammer: {
    title: 'The Pragmatic Programmer, 20th Anniversary Edition', by: 'David Thomas and Andrew Hunt',
    vendor: 'Pragmatic Bookshelf', action: 'Buy ebook', format: 'EPUB & PDF', protection: 'DRM-free',
    url: 'https://pragprog.com/titles/tpp20/',
  },
  threeBodyProblem: {
    title: 'The Three-Body Problem', by: 'Cixin Liu',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/the-three-body-problem-3',
  },
  wayOfKings: {
    title: 'The Way of Kings', by: 'Brandon Sanderson',
    vendor: 'Kobo', action: 'Buy ebook', format: 'EPUB', protection: 'DRM-free',
    url: 'https://www.kobo.com/us/en/ebook/the-way-of-kings-1',
  },
} satisfies Record<string, Ebook>;

// Faded Page lists these editions as free in Canada. Keep the store listing for readers elsewhere.
// Link to the record so readers see the regional rights notice and can choose EPUB or PDF.
const canadianEditions = {
  animalFarm: '201410E7',
  atSwimTwoBirds: '20200350',
  bellJar: '20160540',
  bigSleep: '20201159',
  blackBoy: '20200436',
  book1984: '20120511',
  braveNewWorld: '20160545',
  bridesheadRevisited: '20190176',
  chrysalids: '20200937',
  dayOfTheLocust: '20200149',
  eastOfEden: '20211110',
  finnegansWake: '20180126',
  gaudyNight: '20140201',
  grapesOfWrath: '20220149',
  griefObserved: '20150436',
  handfulOfDust: '20190606',
  hauntingOfHillHouse: '20180856',
  heartIsALonelyHunter: '20190862',
  lightInAugust: '20190624',
  lion: '201410B2',
  razorsEdge: '20171032',
  roadToOxiana: '20161131',
  roadToWiganPier: '20180878',
  roomOfOnesOwn: '201410N3',
  scoop: '20190340',
  silentSpring: '20151002',
  tenderIsTheNight: '20190739',
  travelsWithCharley: '20220145',
  underTheVolcano: '20170345',
} satisfies Partial<Record<keyof typeof ebooks, string>>;

export function fadedPage(ref: string): string | undefined {
  if (!ref.startsWith('ebook:')) return;
  const key = ref.slice(6);
  if (Object.hasOwn(canadianEditions, key)) {
    return fadedPageUrl(canadianEditions[key as keyof typeof canadianEditions]);
  }
}

// Only verified matches for the assigned work. Keep the full Australian archive lazy on public list pages.
const australianEditions = {
  animalFarm: '/epub-ebooks/Animal%20Farm%20-%20George%20Orwell.epub',
  book1984: '/epub-ebooks/Nineteen%20eighty-four%20-%20George%20Orwell.epub',
  dayOfTheLocust: '/ebooks06/0609041.txt',
  larkRiseToCandleford: '/ebooks09/0900911.txt',
  roadToOxiana: '/epub-ebooks/The-Road-to-Oxiana--Robert-Byron.epub',
  roadToWiganPier: '/ebooks02/0200391h.html',
  roomOfOnesOwn: '/epub-ebooks/A-Room-of-Ones-Own--Virginia-Woolf.epub',
  tenderIsTheNight: '/epub-ebooks/Tender-is-the-Night--F-Scott-Fitzgerald.epub',
} satisfies Partial<Record<keyof typeof ebooks, string>>;

export function australianEdition(ref: string) {
  if (!ref.startsWith('ebook:')) return;
  const key = ref.slice(6);
  if (Object.hasOwn(australianEditions, key)) {
    return australianFile(australianEditions[key as keyof typeof australianEditions]);
  }
}

export function ebookFor(ref: string): Ebook | undefined {
  if (!ref.startsWith('ebook:')) return;
  const key = ref.slice(6);
  return Object.hasOwn(ebooks, key) ? ebooks[key as keyof typeof ebooks] : undefined;
}

export function ebookDetails(ref: string) {
  const ebook = ebookFor(ref);
  return ebook && [ebook.vendor, ebook.format, ebook.protection, ebook.preorder].filter(Boolean).join(' · ');
}
