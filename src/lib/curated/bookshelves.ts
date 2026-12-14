import type { Selection, Topic } from './types';

function shelf(id: number, title: string, topic: Topic, url: string, books: [number, string, string][]): Selection {
  return {
    id: 'gutenberg-shelf-' + id, title, topic, source: 'Project Gutenberg', series: 'Bookshelf · Downloads', url,
    ranked: true, excerpt: 'Top ' + books.length,
    scope: `First ${books.length} editions on the Project Gutenberg bookshelf in download order, checked 15 December 2026. The live order changes.`,
    picks: books.map(([id, title, by]) => ({ ref: 'pg:' + id, title, by })),
  };
}

export const bookshelves = [
  shelf(102, 'Books in Mathematics', 'Mathematics', 'https://www.gutenberg.org/ebooks/bookshelf/102?sort_order=downloads', [
    [33283, 'Calculus Made Easy', 'Silvanus P. Thompson'],
    [5740, 'Tractatus Logico-Philosophicus (German and English)', 'Ludwig Wittgenstein'],
    [201, 'Flatland: A Romance of Many Dimensions', 'Edwin Abbott Abbott'],
    [44730, 'Memorabilia Mathematica, or, the Philomath’s Quotation-Book', 'Robert Édouard Moritz'],
    [28233, 'Philosophiae Naturalis Principia Mathematica (Latin)', 'Isaac Newton'],
    [21076, 'The First Six Books of the Elements of Euclid', 'Euclid and John Casey'],
  ]),
  shelf(11, 'Books in Art', 'Art & design', 'https://www.gutenberg.org/ebooks/bookshelf/11?sort_order=downloads', [
    [5000, 'The Notebooks of Leonardo da Vinci', 'Leonardo da Vinci'],
    [14264, 'The Practice and Science of Drawing', 'Harold Speed'],
    [22522, 'Artists\' Wives', 'Alphonse Daudet'],
    [22125, 'The Venetian Painters of the Renaissance Third Edition', 'Bernard Berenson'],
    [22564, 'Great Artists, Vol 1.: Raphael, Rubens, Murillo, and Durer', 'Jennie Ellis Keysor'],
    [19460, 'Handbuch der deutschen Kunstdenkmäler, Bd.1, Mitteldeutschland, 1914', 'Georg Dehio'],
    [53369, 'Nietzsche and Art', 'Anthony M. Ludovici'],
    [23593, 'Lectures on Architecture and Painting, Delivered at Edinburgh in November 1853', 'John Ruskin'],
    [22500, 'The Works of William Hogarth: In a Series of Engravings', 'John Trusler and William Hogarth'],
    [22288, 'Chinese Painters: A Critical Study', 'Raphaël Petrucci'],
  ]),
  shelf(75, 'Books in Travel', 'Travel', 'https://www.gutenberg.org/ebooks/bookshelf/75', [
    [944, 'The Voyage of the Beagle', 'Charles Darwin'],
    [3177, 'Roughing It', 'Mark Twain'],
    [8419, 'The Journals of Lewis and Clark, 1804-1806', 'Meriwether Lewis and William Clark'],
    [8106, 'Captain Cook’s Journal During His First Voyage Round the World', 'James Cook'],
    [36375, 'Fifty Years in the Northwest', 'William H. C. Folsom'],
    [6317, 'Sailing Alone Around the World', 'Joshua Slocum'],
    [3704, 'Journal of Researches into the Natural History and Geology of the Countries Visited During the Voyage of H.M.S. Beagle', 'Charles Darwin'],
    [6478, 'Himalayan Journals', 'Joseph Dalton Hooker'],
    [39421, 'Mount Everest, the Reconnaissance, 1921', 'Charles Howard-Bury et al.'],
    [15777, 'A Voyage Towards the South Pole and Round the World, Volume 1', 'James Cook'],
  ]),
  shelf(101, 'Books in Astronomy', 'Astronomy', 'https://www.gutenberg.org/ebooks/bookshelf/101?sort_order=downloads', [
    [26556, 'Myths and Marvels of Astronomy', 'Richard A. Proctor'],
    [25267, 'Astronomy for Amateurs', 'Camille Flammarion'],
    [27378, 'The Story of the Heavens', 'Robert S. Ball'],
    [28434, 'The Astronomy of Milton\'s \'Paradise Lost\'', 'Thomas Nathaniel Orchard'],
    [28247, 'A Popular History of Astronomy During the Nineteenth Century', 'Agnes M. Clerke'],
    [25992, 'The Martyrs of Science', 'David Brewster'],
    [24222, 'The Story of Eclipses', 'George F. Chambers'],
    [28536, 'The Astronomy of the Bible', 'E. Walter Maunder'],
    [20769, 'A Field Book of the Stars', 'William Tyler Olcott'],
    [8172, 'History of Astronomy', 'George Forbes'],
  ]),
];
