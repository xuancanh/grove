/**
 * References: bibliography parsing on short excerpts of real reference lists in several styles (USENIX/old ACM,
 * new ACM, IEEE, LNCS, alpha keys, author-year), citation detection and its false positives, and catalogue matching.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/assets/papers.json' with { type: 'json' };
import {
  buildCatalogIndex, extractBibliography, findCitations, linesFromTextContent, matchCatalog, parseEntry, referenceLink,
  resolveCitation, resolvedCitations, type RefLine,
} from '../src/lib/papers/references';

/** Lines of one or more pages, as the reader extracts them (one string per printed line). */
const lines = (...pages: string[]): RefLine[] => pages.flatMap((p, i) => p.trim().split('\n').map((text) => ({ page: 10 + i, text })));

// Raft (USENIX ATC 2014): numbered, surnames in capitals, a running footer on the second page.
const RAFT = lines(`
Acknowledgments
The user study would not have been possible without the support of many people.
References
[1] BOLOSKY, W. J., BRADSHAW, D., HAAGENS, R. B.,
KUSTERS, N. P., AND LI, P. Paxos replicated state
machines as the basis of a high-performance data store.
In Proc. NSDI’11, USENIX Conference on Networked
Systems Design and Implementation (2011), USENIX,
pp. 141–154.
[2] BURROWS, M. The Chubby lock service for loosely-
coupled distributed systems. In Proc. OSDI’06, Sympo-
sium on Operating Systems Design and Implementation
(2006), USENIX, pp. 335–350.
[3] CAMARGOS, L. J., SCHMIDT, R. M., AND PEDONE, F.
Multicoordinated Paxos. In Proc. PODC’07, ACM Sym-
posium on Principles of Distributed Computing (2007),
ACM, pp. 316–317.
[4] CHANDRA, T. D., GRIESEMER, R., AND REDSTONE, J.
Paxos made live: an engineering perspective. In Proc.
PODC’07, ACM Symposium on Principles of Distributed
Computing (2007), ACM, pp. 398–407.`, `
USENIX Association 2014 USENIX Annual Technical Conference 319
[5] CORBETT, J. C., DEAN, J., EPSTEIN, M., FIKES, A.,
FROST, C., FURMAN, J. J., GHEMAWAT, S., GUBAREV,
A., HEISER, C., HOCHSCHILD, P., HSIEH, W., KAN-
THAK, S., AND WOODFORD, D. Spanner: Google’s
globally-distributed database. In Proc. OSDI’12, USENIX
Conference on Operating Systems Design and Implemen-
tation (2012), USENIX, pp. 251–264.
[9] HUNT, P., KONAR, M., JUNQUEIRA, F. P., AND REED,
B. ZooKeeper: wait-free coordination for internet-scale
systems. In Proc ATC’10, USENIX Annual Technical Con-
ference (2010), USENIX, pp. 145–158.
[14] LAMPORT, L. Paxos made simple. ACM SIGACT News
32 , 4 (Dec. 2001), 18–25.
[21] LogCabin source code. http://github.com/
logcabin/logcabin .
[35] VAN RENESSE, R. Paxos made moderately complex.
Tech. rep., Cornell University, 2012.
USENIX Association 2014 USENIX Annual Technical Conference 320`);

test('bibliography: USENIX style, numbered, with a running footer and gaps in the numbering', () => {
  const bib = extractBibliography(RAFT);
  assert.ok(bib);
  assert.equal(bib.style, 'numeric');
  assert.deepEqual(bib.entries.map((e) => e.key), ['1', '2', '3', '4', '5', '9', '14', '21', '35']);
  const e = (k: string) => bib.byKey.get(k)!;
  assert.equal(e('1').title, 'Paxos replicated state machines as the basis of a high-performance data store');
  assert.equal(e('1').year, 2011);
  assert.match(e('1').venue!, /^Proc\. NSDI’11/);
  assert.equal(e('2').title, 'The Chubby lock service for loosely-coupled distributed systems');
  assert.equal(e('4').year, 2007, 'a line repeated on two pages that is not a footer is kept');
  assert.equal(e('5').title, 'Spanner: Google’s globally-distributed database');
  assert.ok(!e('5').raw.includes('USENIX Association 2014'), 'running footer dropped');
  assert.equal(e('14').title, 'Paxos made simple');
  assert.equal(e('14').year, 2001);
  assert.equal(e('21').url, 'http://github.com/logcabin/logcabin', 'an address broken across lines is joined');
  assert.equal(e('35').title, 'Paxos made moderately complex');
  assert.deepEqual(e('35').surnames, ['van renesse']);
  assert.equal(bib.max, 35);
});

test('bibliography: new ACM (year after authors), IEEE quotes, Springer LNCS and APA', () => {
  const acm = parseEntry('Woosuk Kwon, Zhuohan Li, Siyuan Zhuang, Ying Sheng, Lianmin Zheng, Cody Hao Yu, Joseph E. Gonzalez, Hao Zhang, and Ion Stoica. 2023. Efficient Memory Management for Large Language Model Serving with PagedAttention. In Proceedings of the 29th Symposium on Operating Systems Principles. 611–626. https://doi.org/10.1145/3600006.3613165');
  assert.equal(acm.title, 'Efficient Memory Management for Large Language Model Serving with PagedAttention');
  assert.equal(acm.year, 2023);
  assert.equal(acm.doi, '10.1145/3600006.3613165');
  assert.equal(acm.surnames?.[0], 'kwon');
  assert.match(acm.venue!, /^Proceedings of the 29th Symposium on Operating Systems Principles/);

  const ieee = parseEntry('J. C. Corbett, J. Dean, M. Epstein, and D. Woodford, “Spanner: Google’s globally distributed database,” in Proc. OSDI, 2012, pp. 251–264.');
  assert.equal(ieee.title, 'Spanner: Google’s globally distributed database');
  assert.equal(ieee.year, 2012);
  assert.equal(ieee.surnames?.[0], 'corbett');

  const spanner = parseEntry('Azza Abouzeid et al. “HadoopDB: an architectural hybrid of MapReduce and DBMS technologies for analytical workloads”. Proc. of VLDB. 2009, pp. 922–933.');
  assert.equal(spanner.title, 'HadoopDB: an architectural hybrid of MapReduce and DBMS technologies for analytical workloads');
  assert.equal(spanner.year, 2009);

  const lncs = parseEntry('DeCandia, G., Hastorun, D., Jampani, M., Vogels, W.: Dynamo: Amazon’s highly available key-value store. In: SOSP 2007, pp. 205–220. ACM (2007)');
  assert.equal(lncs.title, 'Dynamo: Amazon’s highly available key-value store');
  assert.equal(lncs.year, 2007);
  assert.equal(lncs.venue, 'SOSP');

  const apa = parseEntry('LeCun, Y., Bottou, L., Bengio, Y., and Haffner, P. (1998). Gradient-based learning applied to document recognition. Proceedings of the IEEE, 86 (11), 2278–2324.');
  assert.equal(apa.title, 'Gradient-based learning applied to document recognition');
  assert.equal(apa.year, 1998);
  assert.deepEqual(apa.surnames, ['lecun', 'bottou', 'bengio', 'haffner']);

  const arxiv = parseEntry('Jimmy Lei Ba, Jamie Ryan Kiros, and Geoffrey E Hinton. 2016. Layer normalization. arXiv preprint arXiv:1607.06450 (2016).');
  assert.equal(arxiv.title, 'Layer normalization');
  assert.equal(arxiv.arxiv, '1607.06450');

  // Full names with a middle initial are not read as "Surname I." (Springer without a comma).
  const naiad = parseEntry('Derek G. Murray, Frank McSherry, Rebecca Isaacs, Michael Isard, Paul Barham, and Martín Abadi. 2013. Naiad: A Timely Dataflow System. In SOSP. 439–455.');
  assert.equal(naiad.title, 'Naiad: A Timely Dataflow System');
  assert.equal(naiad.surnames?.[0], 'murray');

  const corp = parseEntry('Amazon. Amazon DynamoDB. 2012.');
  assert.equal(corp.title, 'Amazon DynamoDB');
});

test('bibliography: alpha keys', () => {
  const bib = extractBibliography(lines(`
REFERENCES
[AC89] Aragon, Cecilia and Raimund Seidel, Randomized
Search Trees, Proceedings of the 30th Ann. IEEE Symp
on Foundations of Computer Science, pp 540–545,
October 1989.
[Knu73] Knuth, D. “Sorting and Searching,” The Art of
Computer Programming, Vol. 3, Addison-Wesley
Publishing Company, 1973.
[Pug89a] Pugh, W., Concurrent Maintenance of Skip Lists, Tech
Report TR-CS-2222, Dept. of Computer Science,
University of Maryland, College Park, 1989.`));
  assert.ok(bib);
  assert.equal(bib.style, 'alpha');
  assert.deepEqual(bib.entries.map((e) => e.key), ['AC89', 'Knu73', 'Pug89a']);
  assert.equal(bib.byKey.get('Knu73')!.title, 'Sorting and Searching');
  assert.equal(bib.byKey.get('Pug89a')!.title, 'Concurrent Maintenance of Skip Lists');
  assert.equal(findCitations('as in [Pug89a] and [AC89, Knu73].', 'alpha').length, 3);
});

// Pathways (MLSys 2022): unnumbered author-year list, full names, year at the end, a page header in the middle.
const PATHWAYS = lines(`
R EFERENCES
Martín Abadi, Paul Barham, Jianmin Chen, Zhifeng Chen,
Andy Davis, Jeffrey Dean, Matthieu Devin, Sanjay
Ghemawat, and Xiaoqiang Zheng. TensorFlow: A system for large-scale ma-
chine learning. In 12th USENIX Symposium on Operating
Systems Design and Implementation (OSDI), Savannah,
GA, November 2016. USENIX Association.
Tyler Akidau, Alex Balikov, Kaya Bekiroglu, Slava
Chernyak, and Sam Whittle. Mill-
Wheel: Fault-tolerant stream processing at internet scale.
Proc. VLDB Endow., 6(11):1033–1044, August 2013.
Jeffrey Dean. Introducing Pathways: A next-generation AI
architecture. Google Blog, 2021.
Mike Lewis, Shruti Bhosale, Tim Dettmers, Naman Goyal,
and Luke Zettlemoyer. BASE layers: Simplifying training
of large, sparse models. In ICML, 2021.
Dmitry Lepikhin, HyoukJoong Lee, Yuanzhong Xu, and Zhifeng Chen. GShard: Scaling giant models with
conditional computation and automatic sharding. arXiv
preprint arXiv:2006.16668, 2020.`);

test('bibliography: unnumbered author-year list', () => {
  const bib = extractBibliography(PATHWAYS);
  assert.ok(bib);
  assert.equal(bib.style, 'author-year');
  assert.deepEqual(bib.entries.map((e) => e.key), ['Abadi2016', 'Akidau2013', 'Dean2021', 'Lewis2021', 'Lepikhin2020']);
  assert.equal(bib.byKey.get('Abadi2016')!.title, 'TensorFlow: A system for large-scale machine learning');
  assert.equal(bib.byKey.get('Akidau2013')!.title, 'Mill-Wheel: Fault-tolerant stream processing at internet scale');
  const cites = resolvedCitations('as in TensorFlow (Abadi et al., 2016; Dean, 2021) and GShard (Lepikhin et al., 2020).', bib);
  assert.deepEqual(cites.map((c) => c.entries[0].key), ['Abadi2016', 'Dean2021', 'Lepikhin2020']);
  const narrative = resolvedCitations('Lewis et al. (2021) route tokens; Akidau and Balikov [2013] did not, nor did Lewis (2019).', bib);
  assert.deepEqual(narrative.map((c) => c.entries[0].key), ['Lewis2021', 'Akidau2013']);
});

test('citations: numeric lists and ranges, one span per item', () => {
  const t = 'Paxos [13, 14] and Raft [12–15], see also [7].';
  const spans = findCitations(t, 'numeric');
  assert.deepEqual(spans.map((s) => t.slice(s.start, s.end)), ['[13', '14]', '[12–15]', '[7]']);
  assert.deepEqual(spans[2].refs.map((r) => (r.kind === 'key' ? r.key : '')), ['12', '13', '14', '15']);
  assert.deepEqual(findCitations('as shown [3, p. 7] and [4, Section 2]', 'numeric').map((s) => s.refs.length), [1, 1]);
});

test('citations: what is not a citation', () => {
  const none = (t: string, max?: number) => assert.deepEqual(findCitations(t, 'numeric', max), [], t);
  none('x = a[1] + b[2]'); // array indices
  none('values in [0, 1] and p ∈ [1, 2]'); // intervals
  none('m[i][2] = 0');
  none('the year [2019] was'); // four-digit numbers are not entry numbers here
  none('[3–1]'); // backwards range
  none('see [40]', 35); // past the end of the list
  const ay = (t: string) => findCitations(t, 'author-year');
  assert.deepEqual(ay('In 2019 the system grew (to 40 nodes) and in (2020) it shrank.'), []);
  assert.deepEqual(ay('Released in January (2018) as version 2 (2019).'), []);
  // Resolution filters what detection lets through: a name with no entry does not resolve.
  const bib = extractBibliography(PATHWAYS)!;
  assert.deepEqual(resolvedCitations('Python (2019) and Smith et al. (2016)', bib), []);
  assert.deepEqual(resolveCitation([{ kind: 'ay', names: ['abadi'], year: '2015' }], bib), [], 'the year must agree');
});

test('citations: the reference list labels itself are not citations', () => {
  const bib = extractBibliography(RAFT)!;
  assert.equal(resolvedCitations('[14] LAMPORT, L. Paxos made simple. ACM SIGACT News', bib, true).length, 0);
  assert.equal(resolvedCitations('Paxos [14] is hard to understand', bib).length, 1);
});

test('catalogue: titles, ids and years match; near misses and the paper itself do not', () => {
  const idx = buildCatalogIndex(catalog.papers as { id: string; title: string; year?: number | null; doi?: string; arxiv?: string }[]);
  const bib = extractBibliography(RAFT)!;
  const m = (k: string) => matchCatalog(bib.byKey.get(k)!, idx, { exclude: 'raft-2014' })?.id ?? null;
  assert.equal(m('2'), 'chubby-2006');
  assert.equal(m('9'), 'zookeeper-2010');
  assert.equal(m('14'), 'paxos-made-simple-2001');
  assert.equal(m('5'), 'spanner-2012');
  assert.equal(m('3'), null);
  assert.equal(m('35'), null, 'a longer title that starts like a catalogue title is not that paper');
  // Short titles need the year.
  assert.equal(matchCatalog({ title: 'Paxos made simple', year: 1990, raw: '' }, idx), null);
  // Same title, different paper years: "Deep learning" (2015) is not the 2016 book.
  assert.equal(matchCatalog({ title: 'Deep learning', year: 2015, raw: '' }, idx)?.id, 'deep-learning-2015');
  // An arXiv id matches even when the title was changed, as long as the years agree.
  const arxivPaper = (catalog.papers as { id: string; arxiv?: string; year?: number | null }[]).find((p) => p.arxiv && p.year)!;
  assert.equal(matchCatalog({ title: 'Something else entirely', arxiv: arxivPaper.arxiv, year: arxivPaper.year!, raw: '' }, idx)?.id, arxivPaper.id);
  assert.equal(matchCatalog({ title: 'Something else entirely', arxiv: arxivPaper.arxiv, year: arxivPaper.year! + 4, raw: '' }, idx), null);
  assert.equal(matchCatalog({ title: 'In search of an understandable consensus algorithm', year: 2014, raw: '' }, idx, { exclude: 'raft-2014' }), null);
});

test('links: DOI, arXiv, address, else a Scholar search', () => {
  assert.equal(referenceLink({ doi: '10.1145/1', raw: '' }).href, 'https://doi.org/10.1145/1');
  assert.equal(referenceLink({ arxiv: '2006.16668', raw: '' }).href, 'https://arxiv.org/abs/2006.16668');
  assert.equal(referenceLink({ url: 'http://github.com/logcabin/logcabin', raw: '' }).label, 'github.com');
  assert.equal(referenceLink({ title: 'Paxos made simple', raw: '' }).href, 'https://scholar.google.com/scholar?q=%22Paxos%20made%20simple%22');
});

test('lines from pdf.js text content: joins items, splits lines, keeps positions', () => {
  const items = [
    { str: '[12]', transform: [9, 0, 0, 9, 50, 700], width: 14, height: 9, hasEOL: false },
    { str: 'LAMPORT, L.', transform: [9, 0, 0, 9, 68, 700], width: 50, height: 9, hasEOL: false },
    { str: 'Paxos', transform: [9, 0, 0, 9, 120, 700], width: 24, height: 9, hasEOL: true },
    { str: 'made simple.', transform: [9, 0, 0, 9, 60, 689], width: 50, height: 9, hasEOL: true },
  ];
  const ls = linesFromTextContent(items, 3, { width: 600, height: 800 });
  assert.deepEqual(ls.map((l) => l.text), ['[12] LAMPORT, L. Paxos', 'made simple.']);
  assert.equal(ls[0].page, 3);
  assert.ok(Math.abs(ls[0].x! - 50 / 600) < 1e-9 && ls[0].y! > 0.11 && ls[0].y! < 0.13);
});
