/**
 * Public-domain shelves, by topic. Three follow a published roll (Harvard, Pulitzer, Newbery); Grove chose the rest,
 * and index.ts credits them that way. Every Gutenberg number was checked against Grove's book index.
 */
import { work, type ReadingPick, type Selection, type Work } from './types';

type Entry = Work | [id: number, title: string, by: string];
const books = (...entries: Entry[]): ReadingPick[] =>
  entries.map((e) => (typeof e === 'string' ? work(e) : { ref: `pg:${e[0]}`, title: e[1], by: e[2] }));
const awarded = (...entries: [number, Entry][]) => entries.map(([year, e]) => ({ ...books(e)[0], label: String(year) }));

const gutenberg = (shelf: number) => ({ source: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/bookshelf/${shelf}` });

/** The shelves that follow a published roll. */
export const rolls = new Set(['newbery-medal-1920s', 'pulitzer-novels-1920s', 'harvard-shelf-of-fiction']);

export const shelves: Selection[] = [
  // Children & young adult
  {
    id: 'newbery-medal-1920s', title: 'The Newbery Medal: The First Eight Winners', topic: 'Children & young adult',
    source: 'American Library Association', series: 'John Newbery Medal · 1922–1929',
    url: 'https://www.ala.org/alsc/awardsgrants/bookmedia/newbery',
    scope: 'Every winner from the medal’s first year through 1929, in award order. The runners-up are not included.',
    picks: awarded(
      [1922, [46399, 'The Story of Mankind', 'Hendrik Willem van Loon']],
      [1923, [1154, 'The Voyages of Doctor Dolittle', 'Hugh Lofting']],
      [1924, [50598, 'The Dark Frigate', 'Charles Boardman Hawes']],
      [1925, [68292, 'Tales from Silver Lands', 'Charles J. Finger']],
      [1926, [65206, 'Shen of the Sea', 'Arthur Bowie Chrisman']],
      [1927, [69798, 'Smoky, the Cowhorse', 'Will James']],
      [1928, [72086, 'Gay-Neck, the Story of a Pigeon', 'Dhan Gopal Mukerji']],
      [1929, [72600, 'The Trumpeter of Krakow', 'Eric P. Kelly']],
    ),
  },
  {
    id: 'childrens-classics', title: 'Children’s Classics', topic: 'Children & young adult',
    source: 'Standard Ebooks', series: 'Children’s fiction · Public domain', url: 'https://standardebooks.org/subjects/childrens',
    scope: 'Eighteen novels written for children between 1865 and 1928, from Alice to Pooh. All open in Grove.',
    picks: books(
      'alice', 'littleWomen', [74, 'The Adventures of Tom Sawyer', 'Mark Twain'], [271, 'Black Beauty', 'Anna Sewell'],
      'heidi', [500, 'The Adventures of Pinocchio', 'Carlo Collodi'], [708, 'The Princess and the Goblin', 'George MacDonald'],
      [236, 'The Jungle Book', 'Rudyard Kipling'], 'oz', [778, 'Five Children and It', 'E. Nesbit'],
      [146, 'A Little Princess', 'Frances Hodgson Burnett'], [1874, 'The Railway Children', 'E. Nesbit'],
      [10935, 'The Wonderful Adventures of Nils', 'Selma Lagerlöf'], 'anne', 'willows', 'peterPan', 'garden',
      [67098, 'Winnie-the-Pooh', 'A. A. Milne'],
    ),
  },
  {
    id: 'folk-fairy-tales', title: 'Folk & Fairy Tales of the World', topic: 'Children & young adult', ...gutenberg(636),
    series: 'Collected tales · Public domain',
    scope: 'Thirteen collections of traditional tales from Europe, Asia and Africa, gathered or retold by folklorists. All open in Grove.',
    picks: books(
      [11339, 'Aesop’s Fables', 'Aesop'], [128, 'The Arabian Nights Entertainments', 'Andrew Lang'],
      [29021, 'The Fairy Tales of Charles Perrault', 'Charles Perrault'], 'grimmsFairyTales',
      [27200, 'Fairy Tales of Hans Christian Andersen', 'Hans Christian Andersen'],
      [8933, 'Popular Tales from the Norse', 'Peter Christen Asbjørnsen & Jørgen Moe'],
      [62509, 'Russian Folk-Tales', 'Alexander Afanasyev'], [503, 'The Blue Fairy Book', 'Andrew Lang'],
      [7439, 'English Fairy Tales', 'Joseph Jacobs'], [7885, 'Celtic Fairy Tales', 'Joseph Jacobs'],
      [7128, 'Indian Fairy Tales', 'Joseph Jacobs'], [4018, 'Japanese Fairy Tales', 'Yei Theodora Ozaki'],
      [34655, 'Folk Stories from Southern Nigeria', 'Elphinstone Dayrell'],
    ),
  },
  {
    id: 'adventure-stories', title: 'Classic Adventure Stories', topic: 'Children & young adult', ...gutenberg(644),
    series: 'Swords, islands & lost worlds',
    scope: 'Fourteen adventure novels for older children and adults, from castaways and pirates to spies and prehistoric plateaus. All open in Grove.',
    picks: books(
      [1257, 'The Three Musketeers', 'Alexandre Dumas'], [21721, 'The Coral Island', 'R. M. Ballantyne'],
      [18857, 'A Journey to the Centre of the Earth', 'Jules Verne'], [103, 'Around the World in Eighty Days', 'Jules Verne'],
      [120, 'Treasure Island', 'Robert Louis Stevenson'], [2166, 'King Solomon’s Mines', 'H. Rider Haggard'], 'kidnapped',
      [95, 'The Prisoner of Zenda', 'Anthony Hope'], 'wild', [60, 'The Scarlet Pimpernel', 'Baroness Orczy'],
      [910, 'White Fang', 'Jack London'], [139, 'The Lost World', 'Arthur Conan Doyle'],
      [1947, 'Scaramouche', 'Rafael Sabatini'], [1965, 'Captain Blood', 'Rafael Sabatini'],
    ),
  },
  // Religion & mythology
  {
    id: 'sacred-texts', title: 'Sacred Texts of the World', topic: 'Religion & mythology',
    source: 'Internet Sacred Text Archive', series: 'Scripture in English translation', url: 'https://sacred-texts.com/',
    scope: 'Nine scriptures and collections of scripture from different traditions, in public-domain English translations. All open in Grove.',
    picks: books(
      [7145, 'The Book of the Dead', 'E. A. Wallis Budge'], [3283, 'The Upanishads', 'Swami Paramananda'],
      [2388, 'The Song Celestial; or, Bhagavad-Gita', 'Edwin Arnold'], [2017, 'Dhammapada', 'F. Max Müller'],
      'analects', 'tao', 'kingJamesBible', [2800, 'The Koran', 'J. M. Rodwell'], [17, 'The Book of Mormon', 'Joseph Smith'],
    ),
  },
  {
    id: 'myths-legends', title: 'Myths, Sagas & Legends', topic: 'Religion & mythology', ...gutenberg(646),
    series: 'Epic & myth across cultures',
    scope: 'Sixteen epics, sagas and collections of myth, beginning in Babylon and ending with Frazer’s comparative study. All open in Grove.',
    picks: books(
      [11000, 'An Old Babylonian Version of the Gilgamesh Epic', 'Morris Jastrow & Albert T. Clay'],
      [348, 'Hesiod, the Homeric Hymns, and Homerica', 'Hesiod'], [830, 'The Argonautica', 'Apollonius of Rhodes'], 'ovid',
      [24869, 'The Ramayan of Valmiki', 'Ralph T. H. Griffith'], [19630, 'Maha-bharata: The Epic of Ancient India', 'Romesh Chunder Dutt'],
      [73533, 'The Poetic Edda', 'Henry Adams Bellows'], [18947, 'The Younger Edda', 'Snorri Sturluson'],
      [1152, 'The Story of the Volsungs', 'Eiríkr Magnússon & William Morris'], [1151, 'The Nibelungenlied', 'Daniel Bussier Shumway'],
      [5160, 'The Mabinogion', 'Charlotte Guest'], [14465, 'Gods and Fighting Men', 'Lady Gregory'],
      [5186, 'Kalevala', 'Elias Lönnrot'], [15250, 'Myths and Legends of China', 'E. T. C. Werner'],
      [4928, 'Bulfinch’s Mythology', 'Thomas Bulfinch'], [3623, 'The Golden Bough', 'James George Frazer'],
    ),
  },
  {
    id: 'spiritual-classics', title: 'Spiritual & Mystical Classics', topic: 'Religion & mythology', ...gutenberg(692),
    series: 'Devotion, doubt & contemplation',
    scope: 'Twelve works of Christian, Sufi and Bhakti devotion, with two studies of religious experience. All open in Grove.',
    picks: books(
      'augustineConfessions', [58977, 'The Confessions of Al Ghazzali', 'Al-Ghazali'], [61724, 'The Mesnevi', 'Jalal al-Din Rumi'],
      [52958, 'Revelations of Divine Love', 'Julian of Norwich'], [1653, 'The Imitation of Christ', 'Thomas à Kempis'],
      [6519, 'Songs of Kabir', 'Kabir'], [8120, 'The Life of St. Teresa of Jesus', 'Teresa of Ávila'], 'pilgrim',
      [5657, 'The Practice of the Presence of God', 'Brother Lawrence'], [18269, 'Pensées', 'Blaise Pascal'], 'varieties',
      [21774, 'Practical Mysticism', 'Evelyn Underhill'],
    ),
  },
  // Travel & adventure
  {
    id: 'voyages-of-exploration', title: 'Voyages of Exploration', topic: 'Travel & adventure',
    source: 'Hakluyt Society', series: 'First-hand accounts', url: 'https://www.hakluyt.com/',
    scope: 'Twelve accounts by the people who made the journey, from Cook’s Pacific to the race for the South Pole. All open in Grove.',
    picks: books(
      'cookFirstVoyage', [20337, 'A Narrative of the Mutiny on Board His Majesty’s Ship Bounty', 'William Bligh'],
      'travelsInTheInteriorDistrictsOf', 'lewisAndClark', [2055, 'Two Years Before the Mast', 'Richard Henry Dana Jr.'],
      [2440, 'The Naturalist on the River Amazons', 'Henry Walter Bates'], [5157, 'How I Found Livingstone', 'Henry M. Stanley'],
      [8082, 'Canyons of the Colorado', 'John Wesley Powell'], 'sailingAlone',
      [4229, 'The South Pole', 'Roald Amundsen'], 'shackletonSouth', [14363, 'The Worst Journey in the World', 'Apsley Cherry-Garrard'],
    ),
  },
  {
    id: 'classic-travel-writing', title: 'Classic Travel Writing', topic: 'Travel & adventure', ...gutenberg(648),
    series: 'Writers abroad · 1840s–1920s',
    scope: 'Sixteen travel books by novelists, essayists and lone travellers, in rough order of publication. All open in Grove.',
    picks: books(
      [415, 'The Bible in Spain', 'George Borrow'], [282, 'Eothen', 'Alexander William Kinglake'], [675, 'American Notes', 'Charles Dickens'],
      [34392, 'Cape Cod', 'Henry David Thoreau'], [3176, 'The Innocents Abroad', 'Mark Twain'], 'roughingIt',
      'travelsWithADonkeyInThe', [755, 'A Lady’s Life in the Rocky Mountains', 'Isabella L. Bird'],
      [2184, 'Unbeaten Tracks in Japan', 'Isabella L. Bird'], [8130, 'Glimpses of Unfamiliar Japan', 'Lafcadio Hearn'],
      [5891, 'Travels in West Africa', 'Mary H. Kingsley'], [7373, 'The Path to Rome', 'Hilaire Belloc'],
      [6354, 'Italian Hours', 'Henry James'], [7345, 'Travels in Alaska', 'John Muir'], [11104, 'In Morocco', 'Edith Wharton'],
      [37206, 'Sea and Sardinia', 'D. H. Lawrence'],
    ),
  },
  // Art & music
  {
    id: 'writings-on-art', title: 'Writings on Art', topic: 'Art & music', ...gutenberg(675), series: 'Artists & critics',
    scope: 'Twelve books on painting and beauty by artists and critics, from Leonardo’s notebooks to Kandinsky and Roger Fry. All open in Grove.',
    picks: books(
      [5000, 'The Notebooks of Leonardo da Vinci', 'Leonardo da Vinci'], 'celliniAutobiography',
      [51459, 'The Analysis of Beauty', 'William Hogarth'], [73078, 'Laocoon', 'Gotthold Ephraim Lessing'],
      [2176, 'Seven Discourses on Art', 'Joshua Reynolds'], [2398, 'The Renaissance', 'Walter Pater'],
      [3773, 'Hopes and Fears for Art', 'William Morris'], [17408, 'The Florentine Painters of the Renaissance', 'Bernard Berenson'],
      [26842, 'The Sense of Beauty', 'George Santayana'], [769, 'The Book of Tea', 'Kakuzo Okakura'],
      [5321, 'Concerning the Spiritual in Art', 'Wassily Kandinsky'], [54154, 'Vision and Design', 'Roger Fry'],
    ),
  },
  {
    id: 'design-and-architecture', title: 'Drawing, Design & Architecture', topic: 'Art & music', ...gutenberg(674),
    series: 'Practice & principles',
    scope: 'Twelve practical and critical books on building, drawing, colour, lettering and town planning. All open in Grove.',
    picks: books(
      [20239, 'The Ten Books on Architecture', 'Vitruvius'], [50572, 'Theory of Colours', 'Johann Wolfgang von Goethe'],
      [35898, 'The Seven Lamps of Architecture', 'John Ruskin'], [30325, 'The Elements of Drawing', 'John Ruskin'],
      [40367, 'The Decoration of Houses', 'Edith Wharton & Ogden Codman'], [47967, 'The Bases of Design', 'Walter Crane'],
      [25290, 'Line and Form', 'Walter Crane'], [46134, 'Garden Cities of To-Morrow', 'Ebenezer Howard'],
      [26054, 'A Color Notation', 'A. H. Munsell'], [47089, 'Writing & Illuminating, & Lettering', 'Edward Johnston'],
      [45410, 'Composition', 'Arthur Wesley Dow'], [14264, 'The Practice and Science of Drawing', 'Harold Speed'],
    ),
  },
  {
    id: 'music-and-composers', title: 'Music & Its Composers', topic: 'Art & music', ...gutenberg(677),
    series: 'Lives, letters & listening',
    scope: 'Ten books on music: composers’ letters and memoirs, early biography and criticism, and two guides to listening and scoring. All open in Grove.',
    picks: books(
      [5307, 'The Letters of Wolfgang Amadeus Mozart, Volume 1', 'Wolfgang Amadeus Mozart'],
      [13065, 'Beethoven’s Letters 1790–1826, Volume 1', 'Ludwig van Beethoven'],
      [39384, 'Letters from Italy and Switzerland', 'Felix Mendelssohn'], [28219, 'Advice to Young Musicians', 'Robert Schumann'],
      [4386, 'Life of Chopin', 'Franz Liszt'], [62668, 'The Life of Hector Berlioz', 'Hector Berlioz'],
      [17474, 'How to Listen to Music', 'Henry Edward Krehbiel'], [16467, 'Musicians of To-Day', 'Romain Rolland'],
      [33900, 'Principles of Orchestration', 'Nikolai Rimsky-Korsakov'], [31799, 'Sketch of a New Esthetic of Music', 'Ferruccio Busoni'],
    ),
  },
  // Food & health
  {
    id: 'classic-cookery', title: 'Classic Cookery Books', topic: 'Food & health', ...gutenberg(678),
    series: 'Kitchens · 1669–1907',
    scope: 'Seven historic cookery and dining books, oldest first. They are of their time: check any recipe or advice against a modern source.',
    picks: books(
      [16441, 'The Closet of Sir Kenelm Digby Knight Opened', 'Kenelm Digby'], [12815, 'American Cookery', 'Amelia Simmons'],
      [5434, 'The Physiology of Taste', 'Jean Anthelme Brillat-Savarin'], [72482, 'Modern Cookery for Private Families', 'Eliza Acton'],
      [10136, 'The Book of Household Management', 'Mrs Beeton'], [65061, 'The Boston Cooking-School Cook Book', 'Fannie Merritt Farmer'],
      [71395, 'A Guide to Modern Cookery', 'Auguste Escoffier'],
    ),
  },
  {
    id: 'history-of-medicine', title: 'Landmarks in the History of Medicine', topic: 'Food & health', ...gutenberg(681),
    series: 'From Hippocrates to public health',
    scope: 'Ten historical works, ending with Osler’s survey of the whole story. Read them as history, not as medical advice.',
    picks: books(
      [72583, 'The Genuine Works of Hippocrates, Volume 1', 'Hippocrates'], [43383, 'On the Natural Faculties', 'Galen'],
      [67065, 'On the Motion of the Heart and Blood', 'William Harvey'], [49513, 'The Complete Herbal', 'Nicholas Culpeper'],
      [376, 'A Journal of the Plague Year', 'Daniel Defoe'], [29414, 'An Inquiry into the Causes and Effects of the Variolae Vaccinae', 'Edward Jenner'],
      [2700, 'Medical Essays', 'Oliver Wendell Holmes Sr.'], [72894, 'On the Mode of Communication of Cholera', 'John Snow'],
      [12439, 'Notes on Nursing', 'Florence Nightingale'], [1566, 'The Evolution of Modern Medicine', 'William Osler'],
    ),
  },
  // Language & education
  {
    id: 'writing-and-language', title: 'Writing, Style & Language', topic: 'Language & education', ...gutenberg(687),
    series: 'Rhetoric, usage & linguistics',
    scope: 'Fourteen books on how language works and how to use it well, from Aristotle to Strunk. All open in Grove.',
    picks: books(
      [1974, 'Poetics', 'Aristotle'], [9175, 'The Art of Poetry', 'Horace'], [17957, 'On the Sublime', 'Longinus'],
      [5402, 'Dictionary of the Vulgar Tongue', 'Francis Grose'], 'thesaurus', [6480, 'On the Study of Words', 'Richard Chenevix Trench'],
      [75439, 'The King’s English', 'H. W. & F. G. Fowler'], [972, 'The Devil’s Dictionary', 'Ambrose Bierce'],
      [17470, 'On the Art of Writing', 'Arthur Quiller-Couch'], [37134, 'The Elements of Style', 'William Strunk Jr.'], 'americanLanguage',
      [12629, 'Language', 'Edward Sapir'], [18961, 'The Craft of Fiction', 'Percy Lubbock'], [53038, 'Language: Its Nature, Development and Origin', 'Otto Jespersen'],
    ),
  },
  {
    id: 'education-classics', title: 'Classics of Education', topic: 'Language & education', ...gutenberg(666),
    series: 'How people learn',
    scope: 'Twelve works that shaped ideas about teaching, childhood and universities. All open in Grove.',
    picks: books(
      [1844, 'The Scholemaster', 'Roger Ascham'], [5427, 'Emile', 'Jean-Jacques Rousseau'], 'householdEducation',
      [24526, 'The Idea of a University', 'John Henry Newman'], [16510, 'Essays on Education', 'Herbert Spencer'],
      [16287, 'Talks to Teachers on Psychology', 'William James'], [53910, 'The School and Society', 'John Dewey'],
      [29259, 'The Child and the Curriculum', 'John Dewey'], [2397, 'The Story of My Life', 'Helen Keller'],
      [37423, 'How We Think', 'John Dewey'], [39863, 'The Montessori Method', 'Maria Montessori'],
      [852, 'Democracy and Education', 'John Dewey'],
    ),
  },
  // Biography & memoir
  {
    id: 'african-american-lives', title: 'African American Lives', topic: 'Biography & memoir',
    ...gutenberg(70), series: 'Slave narratives & autobiographies',
    scope: 'Nine first-person accounts of slavery, escape and life after emancipation. All open in Grove.',
    picks: books(
      'equiano', 'douglass', [15132, 'Narrative of William W. Brown, a Fugitive Slave', 'William Wells Brown'],
      [1674, 'The Narrative of Sojourner Truth', 'Olive Gilbert & Sojourner Truth'], [45631, 'Twelve Years a Slave', 'Solomon Northup'],
      [585, 'Running a Thousand Miles for Freedom', 'William & Ellen Craft'], 'harriet',
      [24968, 'Behind the Scenes', 'Elizabeth Keckley'], [2376, 'Up from Slavery', 'Booker T. Washington'],
    ),
  },
  {
    id: 'womens-memoirs', title: 'Women’s Memoirs', topic: 'Biography & memoir', ...gutenberg(643),
    series: 'In their own words · 1682–1914',
    scope: 'Eight memoirs by women: a captive, a nurse, a deafblind student, a Dakota writer, reformers, an immigrant and a suffragette. All open in Grove.',
    picks: books(
      [851, 'Narrative of the Captivity and Restoration of Mrs. Mary Rowlandson', 'Mary Rowlandson'],
      'wonderfulAdventuresOfMrsSeacoleIn', [11982, 'Eighty Years and More', 'Elizabeth Cady Stanton'],
      [10376, 'American Indian Stories', 'Zitkala-Ša'], [2397, 'The Story of My Life', 'Helen Keller'],
      [1325, 'Twenty Years at Hull-House', 'Jane Addams'], [20885, 'The Promised Land', 'Mary Antin'],
      [34856, 'My Own Story', 'Emmeline Pankhurst'],
    ),
  },
  // Business & economics
  {
    id: 'business-and-money', title: 'Business, Money & Speculation', topic: 'Business & economics', ...gutenberg(695),
    series: 'Industry & finance · 1726–1923',
    scope: 'Eleven books on trade, banking, factories and manias, several by the people who made the money. Historical reading, not investment advice.',
    picks: books(
      [14444, 'The Complete English Tradesman', 'Daniel Defoe'], [4238, 'On the Economy of Machinery and Manufactures', 'Charles Babbage'],
      [636, 'Extraordinary Popular Delusions, Volume 1', 'Charles Mackay'], [4359, 'Lombard Street', 'Walter Bagehot'],
      [8581, 'The Art of Money Getting', 'P. T. Barnum'], 'standardOil',
      [6435, 'The Principles of Scientific Management', 'Frederick Winslow Taylor'], [57819, 'Other People’s Money', 'Louis D. Brandeis'],
      [17976, 'Autobiography of Andrew Carnegie', 'Andrew Carnegie'], [7213, 'My Life and Work', 'Henry Ford'],
      [60979, 'Reminiscences of a Stock Operator', 'Edwin Lefèvre'],
    ),
  },
  // Computers & technology
  {
    id: 'programming-languages-open-books', title: 'Programming Languages & Compilers', topic: 'Computers & technology',
    source: 'ACM SIGPLAN', series: 'Free & open books', url: 'https://www.sigplan.org/',
    scope: 'Twelve free books on how languages are designed, implemented and proved correct.',
    format: 'Books',
    picks: books(
      'paper:book-sicp', 'paper:book-htdp', 'paper:book-plai', 'paper:book-crafting-interpreters', 'paper:book-basics-compiler-design',
      'paper:book-wirth-compiler', 'paper:book-parsing-techniques', 'paper:book-static-analysis', 'paper:book-software-foundations',
      'paper:book-plfa', 'paper:book-tpil4', 'paper:book-category-theory-programmers',
    ),
  },
  {
    id: 'learn-to-program', title: 'Learn to Program', topic: 'Computers & technology',
    source: 'Free Ebook Foundation', series: 'Free & open books', url: 'https://github.com/EbookFoundation/free-programming-books',
    scope: 'Twelve free books, starting with a first course in Python and moving through JavaScript, Java, C, Go, Rust and Haskell.',
    format: 'Books',
    picks: books(
      'paper:book-think-python', 'paper:book-atbs', 'paper:book-byte-of-python', 'paper:book-eloquent-js', 'paper:book-ydkjs',
      'paper:book-javanotes', 'paper:book-beej-c', 'paper:book-modern-c', 'paper:book-go-with-tests', 'paper:book-rust-book',
      'paper:book-lyah', 'paper:book-progit',
    ),
  },
  {
    id: 'security-cryptography-open-books', title: 'Security & Cryptography', topic: 'Computers & technology',
    source: 'IACR', series: 'Free & open books', url: 'https://www.iacr.org/',
    scope: 'Eight free books, from a friendly introduction to ciphers to graduate cryptography and the engineering of secure systems.',
    format: 'Books',
    picks: books(
      'paper:book-crypto101', 'paper:book-joy-of-crypto', 'paper:book-gb-crypto', 'paper:book-hac', 'paper:book-applied-crypto-bs',
      'paper:book-security-engineering', 'paper:book-bsrs', 'paper:book-cybok',
    ),
  },
  // History
  {
    id: 'medieval-renaissance-history', title: 'Medieval & Renaissance History', topic: 'History', ...gutenberg(660),
    series: 'Chronicles & later histories',
    scope: 'Nine books: five chronicles and histories written close to events, then four modern studies of the period. All open in Grove.',
    picks: books(
      [38326, 'Ecclesiastical History of England', 'Bede'], [48870, 'Early Lives of Charlemagne', 'Einhard & the Monk of St Gall'],
      [657, 'The Anglo-Saxon Chronicle', 'James Ingram (translator)'], [6032, 'Chronicle of the Fourth Crusade and the Conquest of Constantinople', 'Geoffrey de Villehardouin'],
      [2464, 'History of Florence', 'Niccolò Machiavelli'], [2074, 'The Civilisation of the Renaissance in Italy', 'Jacob Burckhardt'],
      [4584, 'Mont-Saint-Michel and Chartres', 'Henry Adams'], [22900, 'Erasmus and the Age of Reformation', 'Johan Huizinga'],
      [79759, 'Medieval Cities', 'Henri Pirenne'],
    ),
  },
  {
    id: 'war-and-strategy', title: 'War & Strategy', topic: 'History', ...gutenberg(665), series: 'Theory & experience',
    scope: 'Eleven works on war, by theorists and by people who fought. Two, by Crane and Barbusse, are novels. All open in Grove.',
    picks: books(
      'artOfWar', 'peloponnesianWar', 'gallicWar', [1946, 'On War', 'Carl von Clausewitz'], [13549, 'The Art of War', 'Antoine-Henri Jomini'],
      'grant', [13529, 'The Influence of Sea Power upon History', 'A. T. Mahan'], [73, 'The Red Badge of Courage', 'Stephen Crane'],
      [15076, 'Some Principles of Maritime Strategy', 'Julian S. Corbett'], [4380, 'Under Fire', 'Henri Barbusse'],
      [79877, 'Seven Pillars of Wisdom', 'T. E. Lawrence'],
    ),
  },
  // Literature & fiction
  {
    id: 'pulitzer-novels-1920s', title: 'The First Ten Pulitzer Novels', topic: 'Literature & fiction',
    source: 'The Pulitzer Prizes', series: 'Pulitzer Prize for the Novel · 1918–1928', url: 'https://www.pulitzer.org/prize-winners-by-category/219',
    scope: 'Every winner from the first award in 1918 through 1928, in award order. No prize was given in 1920.',
    picks: awarded(
      [1918, [14396, 'His Family', 'Ernest Poole']], [1919, 'magnificentAmbersons'], [1921, 'innocence'],
      [1922, [980, 'Alice Adams', 'Booth Tarkington']], [1923, [2369, 'One of Ours', 'Willa Cather']],
      [1924, [59845, 'The Able McLaughlins', 'Margaret Wilson']], [1925, [61686, 'So Big', 'Edna Ferber']],
      [1926, [70875, 'Arrowsmith', 'Sinclair Lewis']], [1927, [72406, 'Early Autumn', 'Louis Bromfield']], [1928, 'bridgeOfSanLuisRey'],
    ),
  },
  {
    id: 'harvard-shelf-of-fiction', title: 'The Harvard Classics Shelf of Fiction', topic: 'Literature & fiction',
    source: 'Harvard Classics', series: 'Charles W. Eliot · 1917', url: 'https://en.wikipedia.org/wiki/Harvard_Classics#The_Harvard_Classics_Shelf_of_Fiction',
    scope: 'Twenty of the longer works from Eliot’s twenty-volume supplement, in volume order. The short stories and Wilhelm Meister are left out.',
    excerpt: '20 selected works',
    picks: books(
      'tomJones', [804, 'A Sentimental Journey', 'Laurence Sterne'], 'pride', [5355, 'Guy Mannering', 'Walter Scott'], 'vanity', 'copperfield',
      'millOnTheFloss', 'scarletLetter', 'portraitOfALady', [2610, 'Notre-Dame de Paris', 'Victor Hugo'], [1237, 'Father Goriot', 'Honoré de Balzac'],
      [12816, 'The Devil’s Pool', 'George Sand'], [2527, 'The Sorrows of Young Werther', 'Johann Wolfgang von Goethe'], 'anna', 'crime',
      [5721, 'A House of Gentlefolk', 'Ivan Turgenev'], [30723, 'Fathers and Children', 'Ivan Turgenev'], [30236, 'Pepita Ximenez', 'Juan Valera'],
      [12633, 'A Happy Boy', 'Bjørnstjerne Bjørnson'], [30530, 'Skipper Worse', 'Alexander L. Kielland'],
    ),
  },
  {
    id: 'african-american-literature', title: 'African American Literature to the Harlem Renaissance', topic: 'Literature & fiction', ...gutenberg(654),
    series: 'Fiction & poetry · 1857–1926',
    scope: 'Eleven novels, stories and poetry collections, ending with Langston Hughes’s first book. All open in Grove.',
    picks: books(
      [11214, 'The Garies and Their Friends', 'Frank J. Webb'], [584, 'Our Nig', 'Harriet E. Wilson'], [12352, 'Iola Leroy', 'Frances Ellen Watkins Harper'],
      [11666, 'The Conjure Woman', 'Charles W. Chesnutt'], [11228, 'The Marrow of Tradition', 'Charles W. Chesnutt'],
      [17854, 'The Sport of the Gods', 'Paul Laurence Dunbar'], [11012, 'The Autobiography of an Ex-Colored Man', 'James Weldon Johnson'],
      [11986, 'The Book of American Negro Poetry', 'James Weldon Johnson (editor)'], [64989, 'Harlem Shadows', 'Claude McKay'],
      [60093, 'Cane', 'Jean Toomer'], 'weary',
    ),
  },
  {
    id: 'classics-of-asia', title: 'Classics of Asian Literature', topic: 'Literature & fiction', ...gutenberg(649),
    series: 'China, Japan, India & Persia',
    scope: 'Twelve works of fiction, drama and poetry in public-domain translations or original English. All open in Grove.',
    picks: books(
      [16659, 'Shakuntala and Other Works', 'Kalidasa'], [66057, 'The Tale of Genji', 'Murasaki Shikibu'],
      [246, 'The Rubaiyat of Omar Khayyam', 'Omar Khayyam'], [74883, 'Poems from the Divan of Hafiz', 'Hafiz'],
      [42290, 'A Hundred and Seventy Chinese Poems', 'Arthur Waley (translator)'], [9603, 'Dream of the Red Chamber, Book 1', 'Cao Xueqin'],
      [37766, 'Strange Stories from the Lodge of Leisures', 'Pu Songling'], [1210, 'Kwaidan', 'Lafcadio Hearn'],
      [8868, 'Botchan', 'Natsume Soseki'], [7164, 'Gitanjali', 'Rabindranath Tagore'], [7166, 'The Home and the World', 'Rabindranath Tagore'],
      [78105, 'Tales Grotesque and Curious', 'Ryunosuke Akutagawa'],
    ),
  },
  // Mystery, thriller & horror
  {
    id: 'ghost-stories', title: 'Ghost Stories & Weird Tales', topic: 'Mystery, thriller & horror',
    ...gutenberg(42), series: 'Supernatural fiction · 1864–1928',
    scope: 'Twelve haunted novels and story collections, from Le Fanu and M. R. James to Lovecraft. All open in Grove.',
    picks: books(
      [14851, 'Uncle Silas', 'Sheridan Le Fanu'], [4366, 'Can Such Things Be?', 'Ambrose Bierce'], [389, 'The Great God Pan', 'Arthur Machen'],
      [1617, 'The Wind in the Rose-Bush', 'Mary E. Wilkins Freeman'], [8486, 'Ghost Stories of an Antiquary', 'M. R. James'],
      [11438, 'The Willows', 'Algernon Blackwood'], [49222, 'John Silence, Physician Extraordinary', 'Algernon Blackwood'],
      [10002, 'The House on the Borderland', 'William Hope Hodgson'], [4514, 'Tales of Men and Ghosts', 'Edith Wharton'],
      [14168, 'Widdershins', 'Oliver Onions'], [10150, 'Dracula’s Guest', 'Bram Stoker'], [68283, 'The Call of Cthulhu', 'H. P. Lovecraft'],
    ),
  },
  {
    id: 'spies-thieves-thrillers', title: 'Spies, Thieves & Locked Rooms', topic: 'Mystery, thriller & horror', ...gutenberg(640),
    series: 'Early thrillers · 1862–1916',
    scope: 'Eight early thrillers and puzzles, including the first gentleman thief and a founding spy novel. All open in Grove.',
    picks: books(
      [1438, 'No Name', 'Wilkie Collins'], [706, 'The Amateur Cracksman', 'E. W. Hornung'], [2360, 'The Riddle of the Sands', 'Erskine Childers'],
      'secretAgent', [1685, 'The Mystery of the Yellow Room', 'Gaston Leroux'], [1695, 'The Man Who Was Thursday', 'G. K. Chesterton'],
      [2480, 'Under Western Eyes', 'Joseph Conrad'], [558, 'The Thirty-Nine Steps', 'John Buchan'],
    ),
  },
  // Philosophy
  {
    id: 'modern-philosophy', title: 'Philosophy from Schopenhauer to Wittgenstein', topic: 'Philosophy', ...gutenberg(691),
    series: 'Nineteenth & early twentieth century',
    scope: 'Twelve works of existential, pragmatist and analytic philosophy, in rough order of writing. All open in Grove.',
    picks: books(
      [38427, 'The World as Will and Idea, Volume 1', 'Arthur Schopenhauer'], [60333, 'Selections from the Writings of Kierkegaard', 'Søren Kierkegaard'],
      'beyondGoodAndEvil', [52319, 'The Genealogy of Morals', 'Friedrich Nietzsche'], [26659, 'The Will to Believe', 'William James'],
      [53430, 'Principia Ethica', 'G. E. Moore'], [15000, 'The Life of Reason', 'George Santayana'], [5116, 'Pragmatism', 'William James'],
      [26163, 'Creative Evolution', 'Henri Bergson'], [5827, 'The Problems of Philosophy', 'Bertrand Russell'],
      [40089, 'Reconstruction in Philosophy', 'John Dewey'], [5740, 'Tractatus Logico-Philosophicus', 'Ludwig Wittgenstein'],
    ),
  },
  // Poetry & drama
  {
    id: 'modern-poetry', title: 'Modern Poetry, 1912–1923', topic: 'Poetry & drama', ...gutenberg(637),
    series: 'War poets, imagists & modernists',
    scope: 'Thirteen collections from the decade that remade English verse. All open in Grove.',
    picks: books(
      [2863, 'Satires of Circumstance', 'Thomas Hardy'], [3026, 'North of Boston', 'Robert Frost'], [15396, 'Tender Buttons', 'Gertrude Stein'],
      [1020, 'Sword Blades and Poppy Seed', 'Amy Lowell'], [50155, 'Cathay', 'Ezra Pound'], [262, 'The Collected Poems of Rupert Brooke', 'Rupert Brooke'],
      [1280, 'Spoon River Anthology', 'Edgar Lee Masters'], [109, 'Renascence, and Other Poems', 'Edna St. Vincent Millay'],
      [51997, 'Al Que Quiere!', 'William Carlos Williams'], [8930, 'Counter-Attack and Other Poems', 'Siegfried Sassoon'],
      [1034, 'Poems', 'Wilfred Owen'], [66889, 'Poems', 'Isaac Rosenberg'], [78743, 'Harmonium', 'Wallace Stevens'],
    ),
  },
  {
    id: 'greek-drama', title: 'Greek Tragedy & Comedy', topic: 'Poetry & drama', ...gutenberg(642),
    series: 'The Athenian stage',
    scope: 'Eight plays and groups of plays by Aeschylus, Sophocles, Euripides and Aristophanes. All open in Grove.',
    picks: books(
      'oresteia', 'oedipusTrilogy', 'medea', 'bacchae', [2562, 'The Clouds', 'Aristophanes'], [3013, 'The Birds', 'Aristophanes'],
      [7700, 'Lysistrata', 'Aristophanes'], [7998, 'The Frogs', 'Aristophanes'],
    ),
  },
  // Politics & society
  {
    id: 'womens-rights', title: 'Women’s Rights & Feminist Thought', topic: 'Politics & society', ...gutenberg(690),
    series: 'From Wollstonecraft to suffrage',
    scope: 'Nine arguments for women’s freedom, in education, law, work and family. All open in Grove.',
    picks: books(
      'vindication', [8642, 'Woman in the Nineteenth Century', 'Margaret Fuller'], 'subjectionOfWomen',
      [61741, 'A Voice from the South', 'Anna Julia Cooper'], [57913, 'Women and Economics', 'Charlotte Perkins Gilman'],
      [2162, 'Anarchism and Other Essays', 'Emma Goldman'], [1440, 'Woman and Labour', 'Olive Schreiner'],
      [57592, 'Love and Marriage', 'Ellen Key'], [8660, 'Woman and the New Race', 'Margaret Sanger'],
    ),
  },
  {
    id: 'utopias', title: 'Utopias & Ideal States', topic: 'Politics & society', ...gutenberg(694),
    series: 'Imagined societies',
    scope: 'Eleven imagined societies, from Plato’s republic to Gilman’s Herland, in order of writing. All open in Grove.',
    picks: books(
      'republic', [2130, 'Utopia', 'Thomas More'], [2816, 'The City of the Sun', 'Tommaso Campanella'], [2434, 'New Atlantis', 'Francis Bacon'],
      [2801, 'The Commonwealth of Oceana', 'James Harrington'], 'erewhon', [624, 'Looking Backward', 'Edward Bellamy'],
      [3261, 'News from Nowhere', 'William Morris'], [8449, 'A Traveler from Altruria', 'William Dean Howells'],
      [6424, 'A Modern Utopia', 'H. G. Wells'], 'herland',
    ),
  },
  // Psychology
  {
    id: 'mind-and-society', title: 'Psychoanalysis & the Crowd', topic: 'Psychology', ...gutenberg(688),
    series: 'Freud and his contemporaries',
    scope: 'Nine books on the unconscious, group behaviour and persuasion. Influential in their time, and much disputed since. All open in Grove.',
    picks: books(
      [11562, 'Inquiries into Human Faculty and Its Development', 'Francis Galton'], [67332, 'Psychopathology of Everyday Life', 'Sigmund Freud'],
      [41214, 'Totem and Taboo', 'Sigmund Freud'], [53453, 'Instincts of the Herd in Peace and War', 'Wilfred Trotter'],
      [38219, 'A General Introduction to Psychoanalysis', 'Sigmund Freud'], [76031, 'Beyond the Pleasure Principle', 'Sigmund Freud'],
      [35877, 'Group Psychology and the Analysis of the Ego', 'Sigmund Freud'], [6456, 'Public Opinion', 'Walter Lippmann'],
      [61364, 'Crystallizing Public Opinion', 'Edward Bernays'],
    ),
  },
  // Science & math
  {
    id: 'mathematics-classics', title: 'Mathematics: Classics & Puzzles', topic: 'Science & math', ...gutenberg(672),
    series: 'Logic, geometry & recreation',
    scope: 'Twelve books on the foundations of mathematics and the pleasure of it, from Euclid to Russell. All open in Grove.',
    picks: books(
      'euclidElements', [15114, 'An Investigation of the Laws of Thought', 'George Boole'], [23100, 'A Budget of Paradoxes, Volume 1', 'Augustus De Morgan'],
      [21016, 'Essays on the Theory of Numbers', 'Richard Dedekind'], [31246, 'A Short Account of the History of Mathematics', 'W. W. Rouse Ball'],
      [26839, 'Mathematical Recreations and Essays', 'W. W. Rouse Ball'], [28696, 'Symbolic Logic', 'Lewis Carroll'],
      [17384, 'The Foundations of Geometry', 'David Hilbert'], [41568, 'An Introduction to Mathematics', 'Alfred North Whitehead'],
      [16713, 'Amusements in Mathematics', 'Henry Ernest Dudeney'], 'calculusMadeEasy', [41654, 'Introduction to Mathematical Philosophy', 'Bertrand Russell'],
    ),
  },
  {
    id: 'physics-originals', title: 'Physics in the Physicists’ Words', topic: 'Science & math', ...gutenberg(667),
    series: 'Light, quanta, radioactivity & relativity',
    scope: 'Nine original works and lectures, from Galileo’s telescope to Eddington’s eclipse. All open in Grove.',
    picks: books(
      [46036, 'The Sidereal Messenger', 'Galileo Galilei'], [14725, 'Treatise on Light', 'Christiaan Huygens'], 'opticks',
      [60564, 'Radio-Active Substances', 'Marie Curie'], [39017, 'Eight Lectures on Theoretical Physics', 'Max Planck'], 'einsteinRelativity',
      [29782, 'Space, Time and Gravitation', 'Arthur Eddington'], [7333, 'Sidelights on Relativity', 'Albert Einstein'],
      [33663, 'The Origin and Development of the Quantum Theory', 'Max Planck'],
    ),
  },
  // Science fiction & fantasy
  {
    id: 'fantasy-before-tolkien', title: 'Fantasy Before Tolkien', topic: 'Science fiction & fantasy', ...gutenberg(638),
    series: 'Secondary worlds & strange voyages · 1887–1924',
    scope: 'Twelve novels and story collections that shaped modern fantasy before The Hobbit. All open in Grove.',
    picks: books(
      [3155, 'She', 'H. Rider Haggard'], [3055, 'The Wood Beyond the World', 'William Morris'], [1640, 'Lilith', 'George MacDonald'],
      [169, 'The Well at the World’s End', 'William Morris'], [8395, 'The Gods of Pegana', 'Lord Dunsany'], [8129, 'A Dreamer’s Tales', 'Lord Dunsany'],
      [10662, 'The Night Land', 'William Hope Hodgson'], [765, 'The Moon Pool', 'A. Merritt'], [8771, 'Jurgen', 'James Branch Cabell'],
      [1329, 'A Voyage to Arcturus', 'David Lindsay'], [67090, 'The Worm Ouroboros', 'E. R. Eddison'], [61077, 'The King of Elfland’s Daughter', 'Lord Dunsany'],
    ),
  },
];
