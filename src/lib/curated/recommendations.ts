import { work, type Selection } from './types';

export const recommendations: Selection[] = [
  {
    id: 'core-econ', title: 'CORE Econ ebooks', topic: 'Business & economics',
    source: 'CORE Econ', series: 'English editions',
    url: 'https://www.core-econ.org/ebooks/',
    scope: 'The nine English titles on the CORE Econ bookshelf. Six have free EPUB editions. The other three can be read online.',
    picks: [
      work('microeconomics'), work('macroeconomics'), work('understandingOurEconomy'), work('experiencingEconomics'),
      work('doingEconomics'), work('coreInsights'), work('economy'), work('economySocietyPublicPolicy'), work('economySouthAsia'),
    ],
  },
  {
    id: 'five-books-behavioral-science', title: 'The Best Books on Behavioral Science', topic: 'Psychology',
    source: 'Five Books', series: 'Nicholas Epley',
    url: 'https://fivebooks.com/best-books/behavioral-science-nicholas-epley/',
    scope: 'All five of psychologist Nicholas Epley’s recommendations, in interview order.',
    picks: [work('loveAtGoonPark'), work('howWeKnow'), work('delusionsOfGender'), work('stumblingOnHappiness'), work('nudge')],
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
];
