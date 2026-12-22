/**
 * Shelves by topic. One follows a published roll (Harvard); Grove chose the rest, and index.ts credits them that way.
 * Most works are in the public domain. Books still in copyright link to a store edition in ebooks.ts. Every Gutenberg number was checked against Grove's book index.
 */
import { books, type Selection } from './types';


const gutenberg = (shelf: number) => ({ source: 'Project Gutenberg', url: `https://www.gutenberg.org/ebooks/bookshelf/${shelf}` });

/** Shelves that follow a published roll. */
export const rolls = new Set(['harvard-shelf-of-fiction']);

export const shelves: Selection[] = [
  // Children & young adult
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
    scope: 'Scriptures and collections of scripture from different traditions, in public-domain English translations. All open in Grove.',
    picks: books(
      [7145, 'The Book of the Dead', 'E. A. Wallis Budge'], [3283, 'The Upanishads', 'Swami Paramananda'],
      [2388, 'The Song Celestial; or, Bhagavad-Gita', 'Edwin Arnold'], [2017, 'Dhammapada', 'F. Max Müller'], 'analects', 'tao', 'kingJamesBible',
      [2800, 'The Koran', 'J. M. Rodwell'], [2526, 'The Yoga Sutras of Patanjali', 'Patanjali'],
      [14368, 'Hebraic Literature: Talmud, Midrashim and Kabbala', 'Maurice H. Harris (editor)'],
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
    scope: 'Accounts by the people who made the journey, from Marco Polo to the Kon-Tiki.',
    picks: books(
      'marcoPolo', 'cookFirstVoyage', [20337, 'A Narrative of the Mutiny on Board His Majesty’s Ship Bounty', 'William Bligh'],
      'travelsInTheInteriorDistrictsOf', [2055, 'Two Years Before the Mast', 'Richard Henry Dana Jr.'],
      [2440, 'The Naturalist on the River Amazons', 'Henry Walter Bates'], [5157, 'How I Found Livingstone', 'Henry M. Stanley'], 'sailingAlone',
      [4229, 'The South Pole', 'Roald Amundsen'], 'shackletonSouth', [14363, 'The Worst Journey in the World', 'Apsley Cherry-Garrard'], 'konTiki',
    ),
  },
  {
    id: 'classic-travel-writing', title: 'Classic Travel Writing', topic: 'Travel & adventure', ...gutenberg(648),
    series: 'Writers abroad',
    scope: 'Travel books by novelists, essayists and lone travellers, from Bashō’s Japan to Chatwin’s Patagonia.',
    picks: books(
      'basho', [415, 'The Bible in Spain', 'George Borrow'], [282, 'Eothen', 'Alexander William Kinglake'],
      [3176, 'The Innocents Abroad', 'Mark Twain'], 'travelsWithADonkeyInThe', [2184, 'Unbeaten Tracks in Japan', 'Isabella L. Bird'],
      [8130, 'Glimpses of Unfamiliar Japan', 'Lafcadio Hearn'], [5891, 'Travels in West Africa', 'Mary H. Kingsley'],
      [7373, 'The Path to Rome', 'Hilaire Belloc'], [6354, 'Italian Hours', 'Henry James'], [11104, 'In Morocco', 'Edith Wharton'],
      [37206, 'Sea and Sardinia', 'D. H. Lawrence'], 'roadToOxiana', 'timeOfGifts', 'inPatagonia',
    ),
  },
  // Art & music
  {
    id: 'writings-on-art', title: 'Writings on Art', topic: 'Art & music', ...gutenberg(675), series: 'Artists & critics',
    scope: 'Books on painting and beauty by artists and critics, from Leonardo’s notebooks to Tanizaki on shadow.',
    picks: books(
      [5000, 'The Notebooks of Leonardo da Vinci', 'Leonardo da Vinci'], 'celliniAutobiography', [51459, 'The Analysis of Beauty', 'William Hogarth'],
      [73078, 'Laocoon', 'Gotthold Ephraim Lessing'], [2176, 'Seven Discourses on Art', 'Joshua Reynolds'], [2398, 'The Renaissance', 'Walter Pater'],
      [3773, 'Hopes and Fears for Art', 'William Morris'], [17408, 'The Florentine Painters of the Renaissance', 'Bernard Berenson'],
      [26842, 'The Sense of Beauty', 'George Santayana'], [769, 'The Book of Tea', 'Kakuzo Okakura'],
      [5321, 'Concerning the Spiritual in Art', 'Wassily Kandinsky'], [54154, 'Vision and Design', 'Roger Fry'],
      [64908, 'What Is Art?', 'Leo Tolstoy'], 'praiseOfShadows', 'nude',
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
    scope: 'Composers’ letters and memoirs, early biography and criticism, guides to listening, and a history of the twentieth century’s music.',
    picks: books(
      [5307, 'The Letters of Wolfgang Amadeus Mozart, Volume 1', 'Wolfgang Amadeus Mozart'],
      [13065, 'Beethoven’s Letters 1790–1826, Volume 1', 'Ludwig van Beethoven'], [39384, 'Letters from Italy and Switzerland', 'Felix Mendelssohn'],
      [28219, 'Advice to Young Musicians', 'Robert Schumann'], [4386, 'Life of Chopin', 'Franz Liszt'],
      [62668, 'The Life of Hector Berlioz', 'Hector Berlioz'], [17474, 'How to Listen to Music', 'Henry Edward Krehbiel'],
      [16467, 'Musicians of To-Day', 'Romain Rolland'], [33900, 'Principles of Orchestration', 'Nikolai Rimsky-Korsakov'],
      [31799, 'Sketch of a New Esthetic of Music', 'Ferruccio Busoni'], 'restIsNoise',
    ),
  },
  // Food & health
  {
    id: 'classic-cookery', title: 'Cookery & Food Writing', topic: 'Food & health', ...gutenberg(678),
    series: 'Kitchens then and now',
    scope: 'Historic cookery books, then the modern ones that explain why recipes work. Check older recipes and advice against a modern source.',
    picks: books(
      [16441, 'The Closet of Sir Kenelm Digby Knight Opened', 'Kenelm Digby'], [12815, 'American Cookery', 'Amelia Simmons'],
      [5434, 'The Physiology of Taste', 'Jean Anthelme Brillat-Savarin'], [72482, 'Modern Cookery for Private Families', 'Eliza Acton'],
      [10136, 'The Book of Household Management', 'Mrs Beeton'], [65061, 'The Boston Cooking-School Cook Book', 'Fannie Merritt Farmer'],
      [71395, 'A Guide to Modern Cookery', 'Auguste Escoffier'], 'artusi', 'bookOfMediterraneanFood', 'howToCookAWolf', 'onFoodAndCooking', 'saltFat',
    ),
  },
  {
    id: 'history-of-medicine', title: 'Medicine: Landmarks & Histories', topic: 'Food & health', ...gutenberg(681),
    series: 'From Hippocrates to public health',
    scope: 'Historical works from Hippocrates to Osler, then modern books on illness, hospitals and care. Read them as history, not as medical advice.',
    picks: books(
      [72583, 'The Genuine Works of Hippocrates, Volume 1', 'Hippocrates'], [43383, 'On the Natural Faculties', 'Galen'],
      [67065, 'On the Motion of the Heart and Blood', 'William Harvey'], [49513, 'The Complete Herbal', 'Nicholas Culpeper'],
      [376, 'A Journal of the Plague Year', 'Daniel Defoe'],
      [29414, 'An Inquiry into the Causes and Effects of the Variolae Vaccinae', 'Edward Jenner'],
      [2700, 'Medical Essays', 'Oliver Wendell Holmes Sr.'], [72894, 'On the Mode of Communication of Cholera', 'John Snow'],
      [12439, 'Notes on Nursing', 'Florence Nightingale'], [1566, 'The Evolution of Modern Medicine', 'William Osler'],
      [64207, 'Of Medicine, in Eight Books', 'Aulus Cornelius Celsus'], [24886, 'An Account of the Foxglove', 'William Withering'],
      'birthOfTheClinic', 'emperorOfMaladies', 'beingMortal',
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
    scope: 'Works that shaped ideas about teaching, childhood and universities, from Ascham to Paulo Freire.',
    picks: books(
      [1844, 'The Scholemaster', 'Roger Ascham'], [5427, 'Emile', 'Jean-Jacques Rousseau'], 'householdEducation',
      [24526, 'The Idea of a University', 'John Henry Newman'], [16510, 'Essays on Education', 'Herbert Spencer'],
      [16287, 'Talks to Teachers on Psychology', 'William James'], [53910, 'The School and Society', 'John Dewey'],
      [29259, 'The Child and the Curriculum', 'John Dewey'], [2397, 'The Story of My Life', 'Helen Keller'], [37423, 'How We Think', 'John Dewey'],
      [39863, 'The Montessori Method', 'Maria Montessori'], [852, 'Democracy and Education', 'John Dewey'], 'pedagogyOfTheOppressed',
    ),
  },
  // Biography & memoir
  // Business & economics
  {
    id: 'business-and-money', title: 'Business, Money & Management', topic: 'Business & economics', ...gutenberg(695),
    series: 'Trade, finance & how firms work',
    scope: 'Books on trade, banking, manias and management, from Defoe’s tradesman to Toyota and Intel. Reading, not investment advice.',
    picks: books(
      [14444, 'The Complete English Tradesman', 'Daniel Defoe'], [4238, 'On the Economy of Machinery and Manufactures', 'Charles Babbage'],
      [636, 'Extraordinary Popular Delusions, Volume 1', 'Charles Mackay'], [4359, 'Lombard Street', 'Walter Bagehot'],
      [6435, 'The Principles of Scientific Management', 'Frederick Winslow Taylor'], [7213, 'My Life and Work', 'Henry Ford'],
      [60979, 'Reminiscences of a Stock Operator', 'Edwin Lefèvre'], 'intelligentInvestor', 'ascentOfMoney', 'highOutputManagement',
      'innovatorsDilemma', 'toyotaWay', 'goodStrategy',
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
    scope: 'Chronicles and histories written close to events, then later studies of the period. All open in Grove.',
    picks: books(
      [38326, 'Ecclesiastical History of England', 'Bede'], [48870, 'Early Lives of Charlemagne', 'Einhard & the Monk of St Gall'],
      [657, 'The Anglo-Saxon Chronicle', 'James Ingram (translator)'],
      [6032, 'Chronicle of the Fourth Crusade and the Conquest of Constantinople', 'Geoffrey de Villehardouin'],
      [2464, 'History of Florence', 'Niccolò Machiavelli'], [2074, 'The Civilisation of the Renaissance in Italy', 'Jacob Burckhardt'],
      [4584, 'Mont-Saint-Michel and Chartres', 'Henry Adams'], [22900, 'Erasmus and the Age of Reformation', 'Johan Huizinga'],
      [79759, 'Medieval Cities', 'Henri Pirenne'], 'marcoPolo', [13144, 'Medieval People', 'Eileen Power'],
    ),
  },
  {
    id: 'war-and-strategy', title: 'War & Strategy', topic: 'History', ...gutenberg(665), series: 'Theory & experience',
    scope: 'Works on war by theorists, commanders and historians, from Sun Tzu to John Keegan. One, by Barbusse, is a novel.',
    picks: books(
      'artOfWar', 'peloponnesianWar', 'gallicWar', [1946, 'On War', 'Carl von Clausewitz'], [13549, 'The Art of War', 'Antoine-Henri Jomini'],
      [13529, 'The Influence of Sea Power upon History', 'A. T. Mahan'], [15076, 'Some Principles of Maritime Strategy', 'Julian S. Corbett'],
      [4380, 'Under Fire', 'Henri Barbusse'], [79877, 'Seven Pillars of Wisdom', 'T. E. Lawrence'], 'fiveRings',
      [4061, 'The Fifteen Decisive Battles of the World', 'Edward Creasy'], 'gunsOfAugust', 'faceOfBattle',
    ),
  },
  // Literature & fiction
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
    id: 'classics-of-asia', title: 'Classics of Asian Literature', topic: 'Literature & fiction', ...gutenberg(649),
    series: 'China, Japan, India & Persia',
    scope: 'Fiction, drama and poetry from India, Persia, China and Japan. All but two open in Grove.',
    picks: books(
      [16659, 'Shakuntala and Other Works', 'Kalidasa'], [66057, 'The Tale of Genji', 'Murasaki Shikibu'],
      [246, 'The Rubaiyat of Omar Khayyam', 'Omar Khayyam'], [74883, 'Poems from the Divan of Hafiz', 'Hafiz'],
      [42290, 'A Hundred and Seventy Chinese Poems', 'Arthur Waley (translator)'], [9603, 'Dream of the Red Chamber, Book 1', 'Cao Xueqin'],
      [37766, 'Strange Stories from the Lodge of Leisures', 'Pu Songling'], [1210, 'Kwaidan', 'Lafcadio Hearn'], [8868, 'Botchan', 'Natsume Soseki'],
      [7164, 'Gitanjali', 'Rabindranath Tagore'], [7166, 'The Home and the World', 'Rabindranath Tagore'],
      [78105, 'Tales Grotesque and Curious', 'Ryunosuke Akutagawa'], 'journeyToTheWest', 'snowCountry',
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
    scope: 'Early thrillers and puzzles, with the first gentleman thieves and a founding spy novel. All open in Grove.',
    picks: books(
      [1438, 'No Name', 'Wilkie Collins'], [706, 'The Amateur Cracksman', 'E. W. Hornung'], [2360, 'The Riddle of the Sands', 'Erskine Childers'],
      'secretAgent', [1685, 'The Mystery of the Yellow Room', 'Gaston Leroux'], [1695, 'The Man Who Was Thursday', 'G. K. Chesterton'],
      [2480, 'Under Western Eyes', 'Joseph Conrad'], [558, 'The Thirty-Nine Steps', 'John Buchan'],
      [6133, 'The Extraordinary Adventures of Arsène Lupin, Gentleman-Burglar', 'Maurice Leblanc'],
      [13882, 'John Thorndyke’s Cases', 'R. Austin Freeman'],
    ),
  },
  // Philosophy
  {
    id: 'modern-philosophy', title: 'Philosophy from Hegel to Wittgenstein', topic: 'Philosophy', ...gutenberg(691),
    series: 'Nineteenth & early twentieth century',
    scope: 'German idealism, existentialism, utilitarianism, pragmatism and the start of analytic philosophy, in rough order of writing. All but two open in Grove.',
    picks: books(
      'hegelPhenomenology', [55108, 'The Logic of Hegel', 'G. W. F. Hegel'], 'schopenhauerWorld', 'kierkegaardFear',
      [60333, 'Selections from the Writings of Kierkegaard', 'Søren Kierkegaard'], [47025, 'The Essence of Christianity', 'Ludwig Feuerbach'],
      [34580, 'The Ego and His Own', 'Max Stirner'], 'liberty', 'utilitarianism', [51356, 'The Birth of Tragedy', 'Friedrich Nietzsche'],
      [52881, 'The Joyful Wisdom (The Gay Science)', 'Friedrich Nietzsche'], 'zarathustra', 'beyondGoodAndEvil',
      [52319, 'The Genealogy of Morals', 'Friedrich Nietzsche'], [52263, 'The Twilight of the Idols', 'Friedrich Nietzsche'],
      [56852, 'Time and Free Will', 'Henri Bergson'], [53430, 'Principia Ethica', 'G. E. Moore'], [15000, 'The Life of Reason', 'George Santayana'],
      'james', [26163, 'Creative Evolution', 'Henri Bergson'], [5827, 'The Problems of Philosophy', 'Bertrand Russell'],
      [14636, 'Tragic Sense of Life', 'Miguel de Unamuno'], [40089, 'Reconstruction in Philosophy', 'John Dewey'],
      [5740, 'Tractatus Logico-Philosophicus', 'Ludwig Wittgenstein'],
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
    scope: 'Plays and groups of plays by Aeschylus, Sophocles, Euripides and Aristophanes. All open in Grove.',
    picks: books(
      'oresteia', [8714, 'Four Plays of Aeschylus', 'Aeschylus'], 'oedipusTrilogy', 'medea', [8418, 'Hippolytus and The Bacchae', 'Euripides'],
      [10096, 'The Trojan Women', 'Euripides'], [14322, 'Electra', 'Euripides'], [10523, 'Alcestis', 'Euripides'],
      [5063, 'Iphigenia in Tauris', 'Euripides'], [3012, 'The Acharnians', 'Aristophanes'], [2562, 'The Clouds', 'Aristophanes'],
      [3013, 'The Birds', 'Aristophanes'], [7700, 'Lysistrata', 'Aristophanes'], [7998, 'The Frogs', 'Aristophanes'], [2571, 'Peace', 'Aristophanes'],
    ),
  },
  // Politics & society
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
    id: 'mind-and-society', title: 'Psychoanalysis & Society', topic: 'Psychology', ...gutenberg(688),
    series: 'Freud and his contemporaries',
    scope: 'The unconscious, group behaviour and persuasion, from Freud and Durkheim to Goffman. Influential in their time, and much disputed since.',
    picks: books(
      [14969, 'Three Contributions to the Theory of Sex', 'Sigmund Freud'], [41214, 'Totem and Taboo', 'Sigmund Freud'],
      [41360, 'The Elementary Forms of the Religious Life', 'Émile Durkheim'], [38219, 'A General Introduction to Psychoanalysis', 'Sigmund Freud'],
      [66041, 'The Theory of Psychoanalysis', 'Carl Gustav Jung'], [40826, 'The Group Mind', 'William McDougall'],
      [35877, 'Group Psychology and the Analysis of the Ego', 'Sigmund Freud'], [6456, 'Public Opinion', 'Walter Lippmann'],
      [75145, 'Human Nature and the Social Order', 'Charles Horton Cooley'], 'presentationOfSelf', 'obedience',
    ),
  },
  // Science & math
  {
    id: 'mathematics-classics', title: 'Mathematics: Classics & Puzzles', topic: 'Science & math', ...gutenberg(672),
    series: 'Logic, geometry & recreation',
    scope: 'The foundations of mathematics and the pleasure of it, from Euclid to Hardy and Fermat’s last theorem.',
    picks: books(
      'euclidElements', [15114, 'An Investigation of the Laws of Thought', 'George Boole'],
      [23100, 'A Budget of Paradoxes, Volume 1', 'Augustus De Morgan'], [21016, 'Essays on the Theory of Numbers', 'Richard Dedekind'],
      [31246, 'A Short Account of the History of Mathematics', 'W. W. Rouse Ball'],
      [26839, 'Mathematical Recreations and Essays', 'W. W. Rouse Ball'], [28696, 'Symbolic Logic', 'Lewis Carroll'],
      [17384, 'The Foundations of Geometry', 'David Hilbert'], [41568, 'An Introduction to Mathematics', 'Alfred North Whitehead'],
      [16713, 'Amusements in Mathematics', 'Henry Ernest Dudeney'], 'calculusMadeEasy',
      [41654, 'Introduction to Mathematical Philosophy', 'Bertrand Russell'], 'mathematiciansApology', 'fermat',
    ),
  },
  {
    id: 'physics-originals', title: 'Physics in the Physicists’ Words', topic: 'Science & math', ...gutenberg(667),
    series: 'Light, quanta, radioactivity & relativity',
    scope: 'Original works and lectures, from Galileo’s telescope to Feynman’s diagrams.',
    picks: books(
      [46036, 'The Sidereal Messenger', 'Galileo Galilei'], [14725, 'Treatise on Light', 'Christiaan Huygens'], 'opticks',
      [60564, 'Radio-Active Substances', 'Marie Curie'], [39017, 'Eight Lectures on Theoretical Physics', 'Max Planck'], 'einsteinRelativity',
      [29782, 'Space, Time and Gravitation', 'Arthur Eddington'], [7333, 'Sidelights on Relativity', 'Albert Einstein'],
      [33663, 'The Origin and Development of the Quantum Theory', 'Max Planck'], [18835, 'The Concept of Nature', 'Alfred North Whitehead'], 'qed',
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
  // Wider lists that mix free editions with books still in copyright
  {
    id: 'plato-dialogues', title: 'The Dialogues of Plato', topic: 'Philosophy',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Socrates, the Republic & after', url: 'https://plato.stanford.edu/entries/plato/',
    scope: 'Nineteen dialogues in Benjamin Jowett’s translation, from the trial of Socrates to the Laws, in one common reading order. All open in Grove.',
    picks: books(
      [1642, 'Euthyphro', 'Plato'], 'apology', 'crito', [1658, 'Phaedo', 'Plato'], [1635, 'Ion', 'Plato'], [1591, 'Protagoras', 'Plato'],
      [1643, 'Meno', 'Plato'], [1672, 'Gorgias', 'Plato'], 'symposium', 'republic', [1636, 'Phaedrus', 'Plato'], [1616, 'Cratylus', 'Plato'],
      [1687, 'Parmenides', 'Plato'], [1726, 'Theaetetus', 'Plato'], [1735, 'Sophist', 'Plato'], [1738, 'Statesman', 'Plato'],
      [1744, 'Philebus', 'Plato'], [1572, 'Timaeus', 'Plato'], [1750, 'Laws', 'Plato'],
    ),
  },
  {
    id: 'ancient-philosophy', title: 'Philosophy of Greece & Rome', topic: 'Philosophy',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Socrates to Boethius', url: 'https://plato.stanford.edu/entries/aristotle/',
    scope: 'Socratics, Aristotle, Epicureans, Stoics, Sceptics and Neoplatonists, in rough order of writing. For Plato’s other works, see The Dialogues of Plato.',
    picks: books(
      [1177, 'The Memorabilia', 'Xenophon'], 'republic', [2412, 'The Categories', 'Aristotle'], 'aristotleMetaphysics', 'nicomacheanEthics',
      'politics', [1974, 'Poetics', 'Aristotle'], 'lucretiusNature',
      [29247, 'The Academic Questions, De Finibus, and Tusculan Disputations', 'Cicero'],
      [14988, 'Tusculan Disputations, On the Nature of the Gods, and On the Commonwealth', 'Cicero'],
      [2808, 'Treatises on Friendship and Old Age', 'Cicero'], 'moralLettersToLucilius', [64576, 'Minor Dialogues and On Clemency', 'Seneca'],
      [23639, 'Plutarch’s Morals', 'Plutarch'], 'discourses', [45109, 'The Enchiridion', 'Epictetus'], 'meditations',
      [57342, 'The Lives and Opinions of Eminent Philosophers', 'Diogenes Laertius'], 'plotinusEnneads',
      [14328, 'The Consolation of Philosophy', 'Boethius'],
    ),
  },
  {
    id: 'medieval-philosophy', title: 'Medieval & Renaissance Philosophy', topic: 'Philosophy',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Christian, Islamic & Jewish thought', url: 'https://plato.stanford.edu/entries/medieval-philosophy/',
    scope: 'Augustine to Francis Bacon, by way of Baghdad, Córdoba and Florence. All open in Grove.',
    picks: books(
      'augustineConfessions', 'cityOfGod', [14328, 'The Consolation of Philosophy', 'Boethius'], [58186, 'A Compendium on the Soul', 'Avicenna'],
      [58977, 'The Confessions of Al Ghazzali', 'Al-Ghazali'], [16831, 'The Improvement of Human Reason: Hayy ibn Yaqzan', 'Ibn Tufayl'],
      [65708, 'The Philosophy and Theology of Averroes', 'Averroes'], [73584, 'The Guide for the Perplexed', 'Moses Maimonides'],
      [17611, 'Summa Theologica, Part I', 'Thomas Aquinas'], [12867, 'The Banquet', 'Dante Alighieri'], [49450, 'Petrarch’s Secret', 'Petrarch'],
      [9371, 'The Praise of Folly', 'Erasmus'], [2130, 'Utopia', 'Thomas More'], 'prince',
      [10827, 'Discourses on the First Decade of Titus Livius', 'Niccolò Machiavelli'], 'montaigneEssays',
      [19817, 'The Heroic Enthusiasts, Part 1', 'Giordano Bruno'], [5500, 'The Advancement of Learning', 'Francis Bacon'],
      [45988, 'Novum Organum', 'Francis Bacon'],
    ),
  },
  {
    id: 'early-modern-philosophy', title: 'Descartes to Kant', topic: 'Philosophy',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Rationalists, empiricists & the Enlightenment', url: 'https://plato.stanford.edu/entries/enlightenment/',
    scope: 'The arguments about knowledge, God, freedom and morals that made modern philosophy, in rough order of writing. All open in Grove.',
    picks: books(
      'descartesMethod', [70091, 'Six Metaphysical Meditations', 'René Descartes'], 'hobbes',
      [1016, 'On the Improvement of the Understanding', 'Baruch Spinoza'], 'spinozaEthics', [18269, 'Pensées', 'Blaise Pascal'],
      'essayConcerningHumanUnderstanding', [17147, 'Theodicy', 'Gottfried Wilhelm Leibniz'],
      [4723, 'A Treatise Concerning the Principles of Human Knowledge', 'George Berkeley'],
      [4724, 'Three Dialogues Between Hylas and Philonous', 'George Berkeley'], 'treatise',
      [9662, 'An Enquiry Concerning Human Understanding', 'David Hume'], [4320, 'An Enquiry Concerning the Principles of Morals', 'David Hume'],
      [67363, 'The Theory of Moral Sentiments', 'Adam Smith'], 'contract', [18569, 'Philosophical Dictionary', 'Voltaire'],
      [8909, 'The System of Nature, Volume 1', 'Baron d’Holbach'], [4583, 'Dialogues Concerning Natural Religion', 'David Hume'],
      'critiqueOfPureReason', [52821, 'Prolegomena to Any Future Metaphysics', 'Immanuel Kant'],
      [5682, 'Fundamental Principles of the Metaphysic of Morals', 'Immanuel Kant'], [5683, 'The Critique of Practical Reason', 'Immanuel Kant'],
      [48433, 'Critique of Judgement', 'Immanuel Kant'],
    ),
  },
  {
    id: 'twentieth-century-philosophy', title: 'Twentieth-Century Philosophy', topic: 'Philosophy',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Phenomenology, existentialism, language, science & justice', url: 'https://plato.stanford.edu/entries/existentialism/',
    scope: 'Landmarks from Heidegger and Wittgenstein to Rawls, Foucault and Parfit. Mostly ebooks to buy. Russell’s history is a way in.',
    picks: books(
      'historyOfWesternPhilosophy', [5740, 'Tractatus Logico-Philosophicus', 'Ludwig Wittgenstein'], 'beingAndTime', 'logicOfScientificDiscovery',
      'languageTruthAndLogic', 'mythOfSisyphus', 'beingAndNothingness', 'phenomenologyOfPerception', 'openSocietyAndItsEnemies', 'secondSex',
      'conceptOfMind', 'philosophicalInvestigations', 'humanCondition', 'truthAndMethod', 'wretchedOfTheEarth', 'structureOfScientificRevolutions',
      'sovereigntyOfGood', 'theoryOfJustice', 'disciplineAndPunish', 'afterVirtue', 'reasonsAndPersons',
    ),
  },
  {
    id: 'eastern-philosophy', title: 'Philosophy of India, China & Japan', topic: 'Philosophy',
    source: 'Internet Encyclopedia of Philosophy', series: 'Upanishads to Zen', url: 'https://iep.utm.edu/',
    scope: 'Hindu, Buddhist, Confucian, Daoist, Legalist and Zen thought. The older translations open in Grove; the modern ones are ebooks to buy.',
    picks: books(
      [3283, 'The Upanishads', 'Swami Paramananda'], [2388, 'The Song Celestial, or Bhagavad-Gita', 'Edwin Arnold'],
      [2017, 'Dhammapada', 'F. Max Müller'], [2526, 'The Yoga Sutras of Patanjali', 'Patanjali'], 'middleWay',
      [16295, 'The Vedanta-Sutras with the Commentary by Sankaracarya', 'Adi Shankara'], 'analects', 'tao', 'mengzi', 'zhuangzi', 'xunzi', 'hanFeizi',
      'fiveRings', [12096, 'Bushido, the Soul of Japan', 'Inazo Nitobe'], [769, 'The Book of Tea', 'Kakuzo Okakura'],
      [6842, 'Sadhana: The Realisation of Life', 'Rabindranath Tagore'], [71157, 'Essays in Zen Buddhism', 'D. T. Suzuki'], 'zenMind',
    ),
  },
  {
    id: 'political-thought', title: 'Political Thought', topic: 'Politics & society',
    source: 'Stanford Encyclopedia of Philosophy', series: 'Power, liberty & justice', url: 'https://plato.stanford.edu/entries/justice/',
    scope: 'Arguments about who should rule and why, from Plato and Aristotle to Fanon and James C. Scott, in rough order of writing.',
    picks: books(
      'republic', 'politics', 'prince', [10827, 'Discourses on the First Decade of Titus Livius', 'Niccolò Machiavelli'], 'hobbes', 'secondTreatise',
      'spiritOfLaws', 'contract', 'burke', 'rightsOfMan', 'vindication', [50922, 'Perpetual Peace', 'Immanuel Kant'], 'democracy1',
      'communistManifesto', 'liberty', [36568, 'God and the State', 'Mikhail Bakunin'], [4341, 'Mutual Aid', 'Peter Kropotkin'],
      'openSocietyAndItsEnemies', 'originsOfTotalitarianism', 'wretchedOfTheEarth', 'theoryOfJustice', 'orientalism', 'imaginedCommunities',
      'seeingLikeAState',
    ),
  },
  {
    id: 'modern-psychology', title: 'Modern Psychology', topic: 'Psychology',
    source: 'British Psychological Society', series: 'Mind, behaviour & the brain', url: 'https://www.bps.org.uk/',
    scope: 'Widely read books by researchers and clinicians, on judgement, persuasion, childhood, trauma and the brain. Ebooks to buy.',
    picks: books(
      'psychologyOfTheChild', 'presentationOfSelf', 'manAndHisSymbols', 'awakenings', 'obedience', 'manWhoMistook', 'influence', 'flow', 'howWeKnow',
      'loveAtGoonPark', 'stumblingOnHappiness', 'thinkingFastAndSlow', 'bodyKeepsTheScore',
    ),
  },
  {
    id: 'modern-economics', title: 'Modern Economics', topic: 'Business & economics',
    source: 'The Nobel Prize', series: 'Growth, poverty, money & inequality', url: 'https://www.nobelprize.org/prizes/economic-sciences/',
    scope: 'Economists and one anthropologist who disagree with each other, from Keynes to Piketty. Ebooks to buy.',
    picks: books(
      'generalTheory', 'roadToSerfdom', 'greatTransformation', 'affluentSociety', 'developmentAsFreedom', 'badSamaritans', 'nudge', 'ascentOfMoney',
      'poorEconomics', 'debt', 'whyNationsFail', 'capital21',
    ),
  },
  {
    id: 'world-history', title: 'World History', topic: 'History',
    source: 'Royal Historical Society', series: 'Global, regional & national histories', url: 'https://royalhistsoc.org/',
    scope: 'Large histories from several continents, starting with a short one for all ages. Ebooks to buy. Some, such as Sapiens and Guns, Germs, and Steel, are popular and also widely argued over.',
    picks: books(
      'littleHistory', 'sapiens', 'gunsGermsSteel', 'silkRoads', 'grandHistorian', 'spqr', 'openVeins', 'blackJacobins', 'leopoldsGhost',
      'orientalism', 'makingOfTheEnglishWorkingClass', 'gunsOfAugust', 'postwar', 'indiaAfterGandhi', 'wildSwans',
    ),
  },
  {
    id: 'modern-memoirs', title: 'Memoirs of the Twentieth Century', topic: 'Biography & memoir',
    source: 'Open Library', series: 'Lives in their own words', url: 'https://openlibrary.org/subjects/autobiography',
    scope: 'Lives from Vienna, Johannesburg, Amsterdam, St Petersburg, Chengdu and Swat. Ebooks to buy.',
    picks: books(
      'gandhiAutobiography', 'testamentOfYouth', 'outOfAfrica', 'worldOfYesterday', 'anneFrank', 'night', 'speakMemory', 'feynmanJoking', 'wildSwans',
      'longWalk', 'yearOfMagicalThinking', 'iAmMalala',
    ),
  },
  {
    id: 'modern-science', title: 'Modern Science Writing', topic: 'Science & math',
    source: 'Royal Society', series: 'Physics, life & the cosmos', url: 'https://royalsociety.org/',
    scope: 'Scientists and science writers explaining their subject to everyone, from Schrödinger to Mukherjee. Ebooks to buy.',
    picks: books(
      'whatIsLife', 'mathematiciansApology', 'silentSpring', 'doubleHelix', 'selfishGene', 'cosmos', 'qed', 'feynmanJoking', 'chaos',
      'briefHistoryOfTime', 'fermat', 'sevenBriefLessons', 'gene', 'sixthExtinction',
    ),
  },
  {
    id: 'russian-classics', title: 'Russian Classics', topic: 'Literature & fiction',
    source: 'Wikipedia', series: 'Pushkin to Solzhenitsyn', url: 'https://en.wikipedia.org/wiki/Russian_literature',
    scope: 'Novels, stories and one novel in verse, in rough order of writing. All but the last three open in Grove.',
    picks: books(
      'onegin', [913, 'A Hero of Our Time', 'Mikhail Lermontov'], 'deadSouls', [8597, 'A Sportsman’s Sketches, Volume 1', 'Ivan Turgenev'],
      [54700, 'Oblomov', 'Ivan Goncharov'], [30723, 'Fathers and Children', 'Ivan Turgenev'], 'notesFromUnderground', 'crime', 'warPeace', 'idiot',
      [8117, 'The Possessed', 'Fyodor Dostoevsky'], 'anna', 'karamazov', [689, 'The Kreutzer Sonata and Other Stories', 'Leo Tolstoy'],
      'chekhovStories', [1938, 'Resurrection', 'Leo Tolstoy'], [3783, 'Mother', 'Maxim Gorky'], 'masterAndMargarita', 'doctorZhivago',
      'oneDayInTheLifeOf',
    ),
  },
  {
    id: 'european-novels', title: 'The European Novel', topic: 'Literature & fiction',
    source: 'Standard Ebooks', series: 'Spain, France, Italy, Germany & the north', url: 'https://standardebooks.org/subjects/fiction',
    scope: 'Novels first written in Spanish, French, German, Italian, Norwegian, Danish, Swedish, Dutch, Czech and Portuguese, in rough order of writing. For Russia, see Russian Classics.',
    picks: books(
      'donQuixote', [468, 'Manon Lescaut', 'Abbé Prévost'], [19942, 'Candide', 'Voltaire'],
      [2527, 'The Sorrows of Young Werther', 'Johann Wolfgang von Goethe'], 'betrothed', [44747, 'The Red and the Black', 'Stendhal'],
      [2610, 'Notre-Dame de Paris', 'Victor Hugo'], [1237, 'Father Goriot', 'Honoré de Balzac'], 'madameBovary', [70128, 'Max Havelaar', 'Multatuli'],
      'lesMiserables', [8558, 'L’Assommoir', 'Émile Zola'], [55389, 'Niels Lyhne', 'Jens Peter Jacobsen'], [8387, 'Hunger', 'Knut Hamsun'],
      [56158, 'The Story of Gösta Berling', 'Selma Lagerlöf'], 'buddenbrooks', 'inSearchOfLostTime', 'magicMountain', 'trial', 'leopard', 'tinDrum',
      'unbearableLightness', 'blindness',
    ),
  },
  {
    id: 'world-fiction', title: 'Modern World Fiction', topic: 'Literature & fiction',
    source: 'The Nobel Prize', series: 'Africa, Asia, Latin America & the Middle East', url: 'https://www.nobelprize.org/prizes/literature/',
    scope: 'Twentieth and twenty-first century fiction from beyond Europe and the United States. Several of the authors are Nobel laureates. Ebooks to buy.',
    picks: books(
      'snowCountry', 'ficciones', 'pedroParamo', 'palaceWalk', 'thingsFallApart', 'oneHundredYearsOfSolitude', 'petalsOfBlood', 'hourOfTheStar',
      'midnightsChildren', 'houseOfSpirits', 'redSorghum', 'norwegianWood', 'nervousConditions', 'fineBalance', 'godOfSmallThings', 'myNameIsRed',
      'savageDetectives', 'disgrace', 'halfOfAYellowSun', 'vegetarian',
    ),
  },
  {
    id: 'modern-science-fiction', title: 'Science Fiction Landmarks', topic: 'Science fiction & fantasy',
    source: 'The Encyclopedia of Science Fiction', series: 'From Foundation to Three-Body', url: 'https://sf-encyclopedia.com/',
    scope: 'Novels that later science fiction keeps answering, from the United States, Britain, Poland, Russia and China. Ebooks to buy.',
    picks: books(
      'foundation', 'fahrenheit451', 'childhoodsEnd', 'chrysalids', 'solaris', 'duneSaga', 'androidsDream', 'leftHandOfDarkness', 'roadsidePicnic',
      'dispossessed', 'kindred', 'neuromancer', 'handmaidsTale', 'endersGame', 'threeBodyProblem',
    ),
  },
  {
    id: 'modern-fantasy', title: 'Fantasy from Tolkien On', topic: 'Science fiction & fantasy',
    source: 'World Fantasy Convention', series: 'Middle-earth, Earthsea, Discworld & beyond', url: 'https://worldfantasy.org/',
    scope: 'Novels that set the course of modern fantasy, in order of publication. Ebooks to buy.',
    picks: books(
      'hobbit', 'titusGroan', 'lion', 'lordOfTheRings', 'onceAndFutureKing', 'lastUnicorn', 'wizardOfEarthsea', 'neverendingStory', 'colourOfMagic',
      'goldenCompass', 'gameOfThrones', 'jonathanStrange', 'mistborn',
    ),
  },
  {
    id: 'modern-childrens', title: 'Modern Children’s Favourites', topic: 'Children & young adult',
    source: 'International Board on Books for Young People', series: 'Pippi, Moomins, Matilda & more', url: 'https://www.ibby.org/',
    scope: 'Books children have loved since 1937, from Sweden, Finland, Germany, Britain and the United States. Ebooks to buy.',
    picks: books(
      'hobbit', 'pippi', 'moomin', 'lion', 'charlottesWeb', 'neverendingStory', 'matilda', 'goldenCompass', 'harryPotter', 'littleHistory',
    ),
  },
];
