import { paperById } from '../papers/catalog';
import { australianEdition, ebookFor, fadedPage } from './ebooks';
import { volumesFor, work } from './types';

// Papers on a list that the library has no entry for: an edition of a paper it does hold.
// Only keys are kept in personal lists. A saved reference can never supply its own URL.
const linked = {
  raftExtended: {
    title: 'In Search of an Understandable Consensus Algorithm (Extended Version)',
    by: 'Diego Ongaro and John Ousterhout', url: 'https://pdos.csail.mit.edu/6.824/papers/raft-extended.pdf',
  },
};

// Papers that were links like the one above until the library took them in. Copies of lists saved before then still
// name them by the old key.
const joined = {
  go: 'go-2022',
  farm: 'farm-2015',
  ownership: 'ownership-2021',
  sundr: 'sundr-2004',
  comer: 'the-ubiquitous-b-tree-1979',
  word2vec: 'word2vec-2013',
  vae: 'vae-2014',
  seq2seq: 'seq2seq-2014',
  bahdanauAttention: 'neural-attention-2015',
  adam: 'adam-2015',
  batchnorm: 'batch-normalisation-2015',
  resnet: 'resnet-2016',
  mamba: 'mamba-2024',
  bert: 'bert-2019',
  scalingLaws: 'scaling-laws-2020',
  gpt3: 'gpt-3-2020',
  rag: 'rag-2020',
  lora: 'lora-2022',
  cot: 'chain-of-thought-2022',
  instructgpt: 'instructgpt-2022',
  chinchilla: 'chinchilla-2022',
  react: 'react-2023',
  constitutionalAi: 'constitutional-ai-2022',
  toolformer: 'toolformer-2023',
  dpo: 'dpo-2023',
  llama2: 'llama-2-2023',
  mixtral: 'mixtral-2024',
  deepseekR1: 'deepseek-r1-2025',
  ppo: 'ppo-2017',
  alphazero: 'alphazero-2018',
  dreamer: 'dreamer-2020',
  ddpm: 'ddpm-2020',
  vit: 'vision-transformer-2021',
  clip: 'clip-2021',
  mae: 'masked-autoencoders-2022',
  ldm: 'latent-diffusion-2022',
  dit: 'diffusion-transformers-2023',
  sam: 'segment-anything-2023',
  llava: 'llava-2023',
  svm: 'support-vector-networks-1995',
  randomForests: 'random-forests-2001',
  lda: 'lda-2003',
  tsne: 't-sne-2008',
  xgboost: 'xgboost-2016',
  variationalInference: 'variational-inference-review-2017',
  largeScaleOpt: 'large-scale-optimisation-2018',
  umap: 'umap-2018',
  vgg: 'vgg-2015',
  gcn: 'gcn-2017',
  trpo: 'trpo-2015',
  ddpg: 'ddpg-2016',
  a3c: 'a3c-2016',
  sac: 'sac-2018',
  muzero: 'muzero-2020',
  decisionTransformer: 'decision-transformer-2021',
  alphafold2: 'alphafold-2-2021',
  unet: 'u-net-2015',
  fasterRcnn: 'faster-r-cnn-2015',
  yolo: 'yolo-2016',
  nerf: 'nerf-2020',
  flowMatching: 'flow-matching-2023',
  gaussianSplatting: '3d-gaussian-splatting-2023',
};

/** The reference to use for a saved item: an old link to a paper the library now holds becomes that paper. */
export function currentRef(ref: string) {
  const key = ref.startsWith('source:') ? ref.slice(7) : '';
  return Object.hasOwn(joined, key) ? `paper:${joined[key as keyof typeof joined]}` : ref;
}

export function linkedPaper(id: keyof typeof linked | keyof typeof joined) {
  if (id in joined) return work(`paper:${joined[id as keyof typeof joined]}`);
  const { title, by } = linked[id as keyof typeof linked];
  return { ref: `source:${id}`, title, by };
}

// Alternate public copies when the catalog lacks a PDF or its primary host no longer serves one.
const alternatives = new Map([
  ['goto-statement-considered-harmful-1968', 'https://www.cs.utexas.edu/~EWD/transcriptions/EWD02xx/EWD215.html'],
  ['on-the-shortest-spanning-subtree-of-a-graph-and-1956', 'https://www.ams.org/proc/1956-007-01/S0002-9939-1956-0078686-7/S0002-9939-1956-0078686-7.pdf'],
  ['the-design-of-postgres-1986', 'https://www2.eecs.berkeley.edu/Pubs/TechRpts/1986/ERL-86-85.pdf#page=7'],
  ['solution-of-a-problem-in-concurrent-program-cont-1965', 'https://web.cs.wpi.edu/~cs502/cisco11/Papers/Dijkstra_ConcurrentProgrammingControl.pdf'],
  ['a-digital-signature-based-on-a-conventional-encr-1987', 'https://people.eecs.berkeley.edu/~raluca/cs261-f15/readings/merkle.pdf'],
  ['human-computer-interaction-psychology-as-a-scien-1997', 'https://research.cs.vt.edu/ns/cs5724papers/1.motivatingreuse.hist.carroll.psyc.pdf'],
  ['recovery-oriented-computing-roc-motivation-defin-2002', 'https://digicoll.lib.berkeley.edu/record/137942/files/CSD-02-1175.pdf'],
]);

export const goodreadsUrl = (id: number) => `https://www.goodreads.com/book/show/${id}`;

/** Public lists, saved copies and Markdown exports resolve the same trusted destinations. */
export function externalReading(saved: string): string | undefined {
  const ref = currentRef(saved);
  if (ref.startsWith('ebook:')) return ebookFor(ref)?.url;
  if (ref.startsWith('source:')) {
    const id = ref.slice(7);
    return Object.hasOwn(linked, id) ? linked[id as keyof typeof linked].url : undefined;
  }
  if (!ref.startsWith('paper:')) return;
  const paper = paperById(ref.slice(6));
  if (!paper) return;
  return alternatives.get(paper.id) ?? (!paper.pdfSource ? paper.readUrl || paper.landing || paper.listLink : undefined);
}

export function externalAction(saved: string) {
  const ref = currentRef(saved);
  const url = externalReading(ref);
  if (!url) return;
  const ebook = ebookFor(ref);
  if (ebook) return ebook.preorder ? 'Preorder' : ebook.action;
  if (/\.pdf(?:$|#)/i.test(url)) return 'Free PDF';
  return ref.startsWith('paper:book-') ? 'Read online' : 'View source';
}

export const accessOptions = ['In Grove', 'Free online', 'Buy ebook', 'Borrow ebook', 'Source'] as const;
export type Access = typeof accessOptions[number];
export const openFiles = 'Open EPUB/PDF';
export type EntryFilter = Access | typeof openFiles | '';

/** Include only files the reader can import without a vendor app or DRM. Check every volume. */
export function hasOpenFile(ref: string): boolean {
  const volumes = volumesFor(ref);
  if (volumes) return volumes.every((item) => hasOpenFile(item.ref));
  const ebook = ebookFor(ref);
  if (ebook) {
    if (ebook.action === 'Free EPUB' || ebook.action === 'Free PDF' || fadedPage(ref)) return true;
    const australian = australianEdition(ref);
    if (australian?.format === 'epub' || australian?.format === 'pdf') return true;
    return !ebook.preorder && (ebook.protection === 'DRM-free' || ebook.protection === 'Watermarked');
  }
  return accessFor(ref) === 'In Grove' || externalAction(ref) === 'Free PDF';
}

export function entryFilter(filter: string): EntryFilter {
  if (filter === 'Ebook stores') return 'Buy ebook';
  return filter === 'In Grove' || filter === openFiles ? filter : '';
}

export function matchesAccess(ref: string, filter: string) {
  if (!filter) return true;
  return filter === openFiles ? hasOpenFile(ref) : filter === accessFor(ref);
}

/** A set counts as available in Grove only when every volume is available there. */
export function accessFor(saved: string): Access {
  const ref = currentRef(saved);
  const volumes = volumesFor(ref);
  if (volumes) {
    const parts = volumes.map((v) => accessFor(v.ref));
    return parts.find((access) => access !== 'In Grove') ?? 'In Grove';
  }
  const action = externalAction(ref);
  if (action === 'Preorder') return 'Buy ebook';
  if (action === 'Read online' && ref.startsWith('ebook:')) return 'Source';
  if (action === 'Buy ebook' || action === 'Borrow ebook') return action;
  if (action && action !== 'View source') return 'Free online';
  if (ref.startsWith('se:') || ref.startsWith('pg:')) return 'In Grove';
  if (ref.startsWith('paper:') && !action && paperById(ref.slice(6))?.pdfSource) return 'In Grove';
  return 'Source';
}
