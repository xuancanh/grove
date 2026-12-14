import { work, type Selection } from './types';

export const recommendations: Selection[] = [
  {
    id: 'caine-2026', title: 'The Caine Prize for African Writing', topic: 'African writing', format: 'Short stories',
    source: 'The Caine Prize', series: '2026 shortlist',
    url: 'https://www.caineprize.com/shortlist',
    scope: 'All five stories on the 2026 shortlist, in prize announcement order. Each PDF comes from the Caine Prize.',
    picks: [work('lastShop'), work('dieuMerci'), work('soLong'), work('absenceOfStains'), work('blueFighter')],
  },
  {
    id: 'core-econ', title: 'CORE Econ ebooks', topic: 'Economics',
    source: 'CORE Econ', series: 'English editions',
    url: 'https://www.core-econ.org/ebooks/',
    scope: 'The nine English titles on the CORE Econ bookshelf. Six have free EPUB editions. The other three can be read online.',
    picks: [
      work('microeconomics'), work('macroeconomics'), work('understandingOurEconomy'), work('experiencingEconomics'),
      work('doingEconomics'), work('coreInsights'), work('economy'), work('economySocietyPublicPolicy'), work('economySouthAsia'),
    ],
  },
  {
    id: 'national-book-awards-young-2025', title: 'National Book Award for Young People’s Literature', topic: 'Young readers',
    source: 'National Book Foundation', series: '2025 finalists',
    url: 'https://www.nationalbook.org/2025-national-book-awards-finalists-announced/',
    scope: 'The five finalists for the 2025 award, in the order announced by the National Book Foundation.',
    picks: [work('worldWorthSaving'), work('leavingRoom'), work('teacherOfNomadLand'), work('truthIs'), work('skin')],
  },
  {
    id: 'five-books-behavioral-science', title: 'The Best Books on Behavioral Science', topic: 'Psychology',
    source: 'Five Books', series: 'Nicholas Epley',
    url: 'https://fivebooks.com/best-books/behavioral-science-nicholas-epley/',
    scope: 'All five of psychologist Nicholas Epley’s recommendations, in interview order.',
    picks: [work('loveAtGoonPark'), work('howWeKnow'), work('delusionsOfGender'), work('stumblingOnHappiness'), work('nudge')],
  },
  {
    id: 'wellcome-2019', title: 'Wellcome Book Prize', topic: 'Health',
    source: 'Wokingham Borough Libraries', series: '2019 shortlist',
    url: 'https://wokinghamboroughlibraries.wordpress.com/2019/03/21/wellcome-book-prize-announces-2019-shortlist/',
    scope: 'The six books on health and medicine shortlisted for the 2019 prize, listed alphabetically by title.',
    picks: [work('amateur'), work('heartAHistory'), work('mindOnFire'), work('murmur'), work('yearOfRest'), work('traumaCleaner')],
  },
  {
    id: 'international-booker-2025', title: 'The International Booker Prize 2025', topic: 'World literature',
    source: 'The Booker Prizes', series: '2025 shortlist',
    url: 'https://thebookerprizes.com/the-booker-library/prize-years/international/2025',
    scope: 'All six shortlisted books, in the order shown by the prize. Each entry credits the translator of the English edition.',
    picks: [
      { ...work('onTheCalculationOfVolumeI'), label: 'Translated by Barbara J. Haveland' },
      { ...work('smallBoat'), label: 'Translated by Helen Stevenson' },
      { ...work('underTheEyeOfTheBig'), label: 'Translated by Asa Yoneda' },
      { ...work('perfection'), label: 'Translated by Sophie Hughes' },
      { ...work('heartLamp'), label: 'Translated by Deepa Bhasthi' },
      { ...work('leopardSkinHat'), label: 'Translated by Mark Hutchinson' },
    ],
  },
  {
    id: 'wainwright-2025', title: 'The Wainwright Prize for Nature Writing', topic: 'Nature',
    source: 'Wainwright Prize', series: '2025 shortlist',
    url: 'https://wainwrightprize.com/news/2025-shortlists-announced/',
    scope: 'The seven books on the Nature Writing shortlist, in the order announced by the Wainwright Prize.',
    picks: [
      work('possibilityOfTenderness'), work('intertidal'), work('raisingHare'), work('ourOakenBones'),
      work('ofThornBriar'), work('accidentalGarden'), work('ingrained'),
    ],
  },
  {
    id: 'royal-society-2025', title: 'Royal Society Trivedi Science Book Prize', topic: 'Science',
    source: 'Royal Society', series: '2025 shortlist',
    url: 'https://royalsociety.org/news/2025/08/shortlist-2025-royal-society-trivedi-science-book-prize/',
    scope: 'The Royal Society lists all six shortlisted books alphabetically by title.',
    picks: [
      work('endsOfTheEarth'), work('musicAsMedicine'), work('ourBrains'), work('forbiddenGardenOfLeningrad'),
      work('vanished'), work('yourLifeIsManufactured'),
    ],
  },
  {
    id: 'james-beard-2024', title: 'Baking and Desserts', topic: 'Food',
    source: 'James Beard Foundation', series: '2024 Book Awards · Nominees',
    url: 'https://www.jamesbeard.org/stories/announcing-the-2024-media-award-nominees',
    scope: 'The three nominees in the Baking and Desserts category of the 2024 James Beard Foundation Book Awards.',
    picks: [
      work('darkRyeAndHoneyCake'), work('mayumu'), work('moreThanCake'),
    ],
  },
  {
    id: 'penderyn-2025', title: 'Penderyn Music Book Prize', topic: 'Music',
    source: 'Penderyn Music Book Prize', series: '2025 shortlist',
    url: 'https://www.penderynprize.com/2025.html',
    scope: 'The six shortlisted titles in the sequence announced on 19 March 2025.',
    picks: [
      work('andTheRootsOfRhythmRemain'), work('streetLevelSuperstar'), work('hipHopIsHistory'),
      work('twoHeadedDoctor'), work('travelsOverFeeling'), work('book3ShadesOfBlue'),
    ],
  },
  {
    id: 'womens-prize-2025', title: 'Women’s Prize for Non-Fiction', topic: 'History & society',
    source: 'Women’s Prize', series: '2025 shortlist',
    url: 'https://womensprize.com/announcing-the-2025-womens-prize-for-non-fiction-shortlist/',
    scope: 'All six shortlisted works in the order announced by the Women’s Prize.',
    picks: [
      work('thousandThreads'), work('storyOfAHeart'), work('raisingHare'), work('agentZo'),
      work('whatTheWildSeaCanBe'), work('privateRevolutions'),
    ],
  },
  {
    id: 'hugo-2025', title: 'Hugo Awards · Best Novel', topic: 'Science fiction & fantasy',
    source: 'Hugo Awards', series: '2025 finalists',
    url: 'https://www.thehugoawards.org/hugo-history/2025-hugo-awards/',
    scope: 'The winner, The Tainted Cup, followed by the five other Best Novel finalists as listed by the Hugo Awards.',
    picks: [
      work('taintedCup'), work('sorceressComesToCall'), work('alienClay'), work('someoneYouCanBuildANest'),
      work('ministryOfTime'), work('serviceModel'),
    ],
  },
  {
    id: 'ala-graphic-2025', title: 'Best Graphic Novels for Adults', topic: 'Graphic novels',
    source: 'American Library Association', series: '2025 Top Ten',
    url: 'https://www.ala.org/gncrt/lists/bgna-2025',
    scope: 'The Graphic Novels & Comics Round Table’s complete Top Ten, in published order.',
    picks: [
      work('betweenTwoSounds'), work('confession'), work('dogsAndPunchingBags'), work('ginsengRoots'),
      work('godzillasMonsterpieceTheater'), work('helenOfWyndhorn'), work('loveLanguages'), work('moreWeight'),
      work('talkingToMyFathersGhost'), work('transHistory'),
    ],
  },
  {
    id: 'five-books-stoicism', title: 'The Best Books on Stoicism', topic: 'Philosophy',
    source: 'Five Books', series: 'Recommended by Massimo Pigliucci',
    url: 'https://fivebooks.com/best-books/massimo-pigliucci-stoicism/',
    scope: 'All five books in interview order. Grove offers free translations of the ancient texts. These differ from some of the recommended editions.',
    picks: [
      work('discourses'), work('guideToTheGoodLife'),
      { ...work('meditations'), label: 'Grove translation by George Long' },
      { ...work('moralLettersToLucilius'), label: 'Grove translation by Richard M. Gummere' }, work('newStoicism'),
    ],
  },
  {
    id: 'five-books-chinese-philosophy', title: 'The Best Chinese Philosophy Books', topic: 'Philosophy',
    source: 'Five Books', series: 'Recommended by Michael Puett',
    url: 'https://fivebooks.com/best-books/chinese-philosophy-michael-puett/',
    scope: 'All five books in interview order. The free editions of the first three texts use different translations.',
    picks: [
      { ...work('analects'), label: 'Translated by James Legge' },
      { ...work('tao'), label: 'Translated by James Legge' },
      { ...work('zhuangzi'), label: 'Translated by Herbert A. Giles' },
      work('mengzi'), work('xunzi'),
    ],
  },
  {
    id: 'ft-business-2025', title: 'The Best Business Books of 2025', topic: 'Business',
    source: 'Five Books', series: 'Financial Times · Andrew Hill',
    url: 'https://fivebooks.com/best-books/best-business-books-2025-andrew-hill/',
    scope: 'The six titles shortlisted for the FT and Schroders Business Book of the Year, in the order discussed by Andrew Hill.',
    picks: [
      work('houseOfHuawei'), work('chokepoints'), work('howProgressEnds'), work('abundance'), work('breakneck'),
      work('thinkingMachine'),
    ],
  },
];
