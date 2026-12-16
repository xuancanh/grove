import { paperById } from '../papers/catalog';
import { australianEdition, ebookFor, fadedPage } from './ebooks';
import { volumesFor } from './types';

// Exact assigned works for which the bundled catalog has a different paper, edition, or no record.
// Only keys are kept in personal lists. A saved reference can never supply its own URL.
const linked = {
  go: {
    title: 'The Go Programming Language and Environment',
    by: 'Russ Cox, Robert Griesemer, Rob Pike, Ian Lance Taylor, Ken Thompson',
    url: 'https://doi.org/10.1145/3488716',
  },
  raftExtended: {
    title: 'In Search of an Understandable Consensus Algorithm (Extended Version)',
    by: 'Diego Ongaro and John Ousterhout', url: 'https://pdos.csail.mit.edu/6.824/papers/raft-extended.pdf',
  },
  farm: {
    title: 'No Compromises: Distributed Transactions with Consistency, Availability, and Performance',
    by: 'Aleksandar Dragojević et al.', url: 'https://pdos.csail.mit.edu/6.824/papers/farm-2015.pdf',
  },
  ownership: {
    title: 'Ownership: A Distributed Futures System for Fine-Grained Tasks',
    by: 'Stephanie Wang et al.', url: 'https://pdos.csail.mit.edu/6.824/papers/ray.pdf',
  },
  sundr: {
    title: 'Secure Untrusted Data Repository (SUNDR)',
    by: 'Jinyuan Li, Maxwell Krohn, David Mazières, Dennis Shasha', url: 'https://pdos.csail.mit.edu/6.824/papers/li-sundr.pdf',
  },
  comer: {
    title: 'The Ubiquitous B-Tree', by: 'Douglas Comer', url: 'https://jameshunt.us/papers/comer79.pdf',
  },
  // Verified arXiv PDFs for foundational AI & ML papers outside the bundled systems catalog
  word2vec: {
    title: 'Efficient Estimation of Word Representations in Vector Space',
    by: 'Tomas Mikolov, Kai Chen, Greg Corrado, and Jeffrey Dean', url: 'https://arxiv.org/pdf/1301.3781.pdf',
  },
  vae: {
    title: 'Auto-Encoding Variational Bayes',
    by: 'Diederik P. Kingma and Max Welling', url: 'https://arxiv.org/pdf/1312.6114.pdf',
  },
  seq2seq: {
    title: 'Sequence to Sequence Learning with Neural Networks',
    by: 'Ilya Sutskever, Oriol Vinyals, and Quoc V. Le', url: 'https://arxiv.org/pdf/1409.3215.pdf',
  },
  bahdanauAttention: {
    title: 'Neural Machine Translation by Jointly Learning to Align and Translate',
    by: 'Dzmitry Bahdanau, Kyunghyun Cho, and Yoshua Bengio', url: 'https://arxiv.org/pdf/1409.0473.pdf',
  },
  adam: {
    title: 'Adam: A Method for Stochastic Optimization',
    by: 'Diederik P. Kingma and Jimmy Ba', url: 'https://arxiv.org/pdf/1412.6980.pdf',
  },
  batchnorm: {
    title: 'Batch Normalization: Accelerating Deep Network Training by Reducing Internal Covariate Shift',
    by: 'Sergey Ioffe and Christian Szegedy', url: 'https://arxiv.org/pdf/1502.03167.pdf',
  },
  resnet: {
    title: 'Deep Residual Learning for Image Recognition',
    by: 'Kaiming He, Xiangyu Zhang, Shaoqing Ren, and Jian Sun', url: 'https://arxiv.org/pdf/1512.03385.pdf',
  },
  mamba: {
    title: 'Mamba: Linear-Time Sequence Modeling with Selective State Spaces',
    by: 'Albert Gu and Tri Dao', url: 'https://arxiv.org/pdf/2312.00752.pdf',
  },
  bert: {
    title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
    by: 'Jacob Devlin, Ming-Wei Chang, Kenton Lee, and Kristina Toutanova', url: 'https://arxiv.org/pdf/1810.04805.pdf',
  },
  scalingLaws: {
    title: 'Scaling Laws for Neural Language Models',
    by: 'Jared Kaplan et al.', url: 'https://arxiv.org/pdf/2001.08361.pdf',
  },
  gpt3: {
    title: 'Language Models are Few-Shot Learners',
    by: 'Tom B. Brown et al.', url: 'https://arxiv.org/pdf/2005.14165.pdf',
  },
  rag: {
    title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
    by: 'Patrick Lewis et al.', url: 'https://arxiv.org/pdf/2005.11401.pdf',
  },
  lora: {
    title: 'LoRA: Low-Rank Adaptation of Large Language Models',
    by: 'Edward J. Hu et al.', url: 'https://arxiv.org/pdf/2106.09685.pdf',
  },
  cot: {
    title: 'Chain-of-Thought Prompting Elicits Reasoning in Large Language Models',
    by: 'Jason Wei et al.', url: 'https://arxiv.org/pdf/2201.11903.pdf',
  },
  instructgpt: {
    title: 'Training Language Models to Follow Instructions with Human Feedback',
    by: 'Long Ouyang et al.', url: 'https://arxiv.org/pdf/2203.02155.pdf',
  },
  chinchilla: {
    title: 'Training Compute-Optimal Large Language Models',
    by: 'Jordan Hoffmann et al.', url: 'https://arxiv.org/pdf/2203.15556.pdf',
  },
  react: {
    title: 'ReAct: Synergizing Reasoning and Acting in Language Models',
    by: 'Shunyu Yao et al.', url: 'https://arxiv.org/pdf/2210.03629.pdf',
  },
  constitutionalAi: {
    title: 'Constitutional AI: Harmlessness from AI Feedback',
    by: 'Yuntao Bai et al.', url: 'https://arxiv.org/pdf/2212.08073.pdf',
  },
  toolformer: {
    title: 'Toolformer: Language Models Can Teach Themselves to Use Tools',
    by: 'Timo Schick et al.', url: 'https://arxiv.org/pdf/2302.04761.pdf',
  },
  dpo: {
    title: 'Direct Preference Optimization: Your Language Model is Secretly a Reward Model',
    by: 'Rafael Rafailov et al.', url: 'https://arxiv.org/pdf/2305.18290.pdf',
  },
  llama2: {
    title: 'Llama 2: Open Foundation and Fine-Tuned Chat Models',
    by: 'Hugo Touvron et al.', url: 'https://arxiv.org/pdf/2307.09288.pdf',
  },
  mixtral: {
    title: 'Mixtral of Experts',
    by: 'Albert Q. Jiang et al.', url: 'https://arxiv.org/pdf/2401.04088.pdf',
  },
  deepseekR1: {
    title: 'DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning',
    by: 'DeepSeek-AI', url: 'https://arxiv.org/pdf/2501.12948.pdf',
  },
  ppo: {
    title: 'Proximal Policy Optimization Algorithms',
    by: 'John Schulman, Filip Wolski, Prafulla Dhariwal, Alec Radford, and Oleg Klimov', url: 'https://arxiv.org/pdf/1707.06347.pdf',
  },
  alphazero: {
    title: 'Mastering Chess and Shogi by Self-Play with a General Reinforcement Learning Algorithm',
    by: 'David Silver et al.', url: 'https://arxiv.org/pdf/1712.01815.pdf',
  },
  dreamer: {
    title: 'Dream to Control: Learning Behaviors by Latent Imagination',
    by: 'Danijar Hafner, Timothy Lillicrap, Jimmy Ba, and Mohammad Norouzi', url: 'https://arxiv.org/pdf/1912.01603.pdf',
  },
  ddpm: {
    title: 'Denoising Diffusion Probabilistic Models',
    by: 'Jonathan Ho, Ajay Jain, and Pieter Abbeel', url: 'https://arxiv.org/pdf/2006.11239.pdf',
  },
  vit: {
    title: 'An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale',
    by: 'Alexey Dosovitskiy et al.', url: 'https://arxiv.org/pdf/2010.11929.pdf',
  },
  clip: {
    title: 'Learning Transferable Visual Models From Natural Language Supervision',
    by: 'Alec Radford et al.', url: 'https://arxiv.org/pdf/2103.00020.pdf',
  },
  mae: {
    title: 'Masked Autoencoders Are Scalable Vision Learners',
    by: 'Kaiming He et al.', url: 'https://arxiv.org/pdf/2111.06377.pdf',
  },
  ldm: {
    title: 'High-Resolution Image Synthesis with Latent Diffusion Models',
    by: 'Robin Rombach, Andreas Blattmann, Dominik Lorenz, Patrick Esser, and Björn Ommer', url: 'https://arxiv.org/pdf/2112.10752.pdf',
  },
  dit: {
    title: 'Scalable Diffusion Models with Transformers',
    by: 'William Peebles and Saining Xie', url: 'https://arxiv.org/pdf/2212.09748.pdf',
  },
  sam: {
    title: 'Segment Anything',
    by: 'Alexander Kirillov et al.', url: 'https://arxiv.org/pdf/2304.02643.pdf',
  },
  llava: {
    title: 'Visual Instruction Tuning',
    by: 'Haotian Liu, Chunyuan Li, Qingyang Wu, and Yong Jae Lee', url: 'https://arxiv.org/pdf/2304.08485.pdf',
  },
  // Classical ML, statistical learning, RL, computer vision & 3D/science open PDFs
  svm: {
    title: 'Support-Vector Networks',
    by: 'Corinna Cortes and Vladimir Vapnik', url: 'https://www.cs.columbia.edu/~coms6998-10/papers/cortes-vapnik95.pdf',
  },
  randomForests: {
    title: 'Random Forests',
    by: 'Leo Breiman', url: 'https://www.stat.berkeley.edu/~breiman/randomforest2001.pdf',
  },
  lda: {
    title: 'Latent Dirichlet Allocation',
    by: 'David M. Blei, Andrew Y. Ng, and Michael I. Jordan', url: 'https://www.jmlr.org/papers/volume3/blei03a/blei03a.pdf',
  },
  tsne: {
    title: 'Visualizing Data using t-SNE',
    by: 'Laurens van der Maaten and Geoffrey Hinton', url: 'https://www.jmlr.org/papers/volume9/vandermaaten08a/vandermaaten08a.pdf',
  },
  xgboost: {
    title: 'XGBoost: A Scalable Tree Boosting System',
    by: 'Tianqi Chen and Carlos Guestrin', url: 'https://arxiv.org/pdf/1603.02754.pdf',
  },
  variationalInference: {
    title: 'Variational Inference: A Review for Statisticians',
    by: 'David M. Blei, Alp Kucukelbir, and Jon D. McAuliffe', url: 'https://arxiv.org/pdf/1601.00670.pdf',
  },
  largeScaleOpt: {
    title: 'Optimization Methods for Large-Scale Machine Learning',
    by: 'Léon Bottou, Frank E. Curtis, and Jorge Nocedal', url: 'https://arxiv.org/pdf/1606.04838.pdf',
  },
  umap: {
    title: 'UMAP: Uniform Manifold Approximation and Projection for Dimension Reduction',
    by: 'Leland McInnes, John Healy, and James Melville', url: 'https://arxiv.org/pdf/1802.03426.pdf',
  },
  vgg: {
    title: 'Very Deep Convolutional Networks for Large-Scale Image Recognition',
    by: 'Karen Simonyan and Andrew Zisserman', url: 'https://arxiv.org/pdf/1409.1556.pdf',
  },
  gcn: {
    title: 'Semi-Supervised Classification with Graph Convolutional Networks',
    by: 'Thomas N. Kipf and Max Welling', url: 'https://arxiv.org/pdf/1609.02907.pdf',
  },
  trpo: {
    title: 'Trust Region Policy Optimization',
    by: 'John Schulman, Sergey Levine, Philipp Moritz, Michael I. Jordan, and Pieter Abbeel', url: 'https://arxiv.org/pdf/1502.05477.pdf',
  },
  ddpg: {
    title: 'Continuous Control with Deep Reinforcement Learning',
    by: 'Timothy P. Lillicrap et al.', url: 'https://arxiv.org/pdf/1509.02971.pdf',
  },
  a3c: {
    title: 'Asynchronous Methods for Deep Reinforcement Learning',
    by: 'Volodymyr Mnih et al.', url: 'https://arxiv.org/pdf/1602.01783.pdf',
  },
  sac: {
    title: 'Soft Actor-Critic: Off-Policy Maximum Entropy Deep Reinforcement Learning with a Stochastic Actor',
    by: 'Tuomas Haarnoja, Aurick Zhou, Pieter Abbeel, and Sergey Levine', url: 'https://arxiv.org/pdf/1801.01290.pdf',
  },
  muzero: {
    title: 'Mastering Atari, Go, Chess and Shogi by Planning with a Learned Model',
    by: 'Julian Schrittwieser et al.', url: 'https://arxiv.org/pdf/1911.08265.pdf',
  },
  decisionTransformer: {
    title: 'Decision Transformer: Reinforcement Learning via Sequence Modeling',
    by: 'Lili Chen et al.', url: 'https://arxiv.org/pdf/2106.01345.pdf',
  },
  alphafold2: {
    title: 'Highly Accurate Protein Structure Prediction with AlphaFold',
    by: 'John Jumper et al.', url: 'https://www.nature.com/articles/s41586-021-03819-2.pdf',
  },
  unet: {
    title: 'U-Net: Convolutional Networks for Biomedical Image Segmentation',
    by: 'Olaf Ronneberger, Philipp Fischer, and Thomas Brox', url: 'https://arxiv.org/pdf/1505.04597.pdf',
  },
  fasterRcnn: {
    title: 'Faster R-CNN: Towards Real-Time Object Detection with Region Proposal Networks',
    by: 'Shaoqing Ren, Kaiming He, Ross Girshick, and Jian Sun', url: 'https://arxiv.org/pdf/1506.01497.pdf',
  },
  yolo: {
    title: 'You Only Look Once: Unified, Real-Time Object Detection',
    by: 'Joseph Redmon, Santosh Divvala, Ross Girshick, and Ali Farhadi', url: 'https://arxiv.org/pdf/1506.02640.pdf',
  },
  nerf: {
    title: 'NeRF: Representing Scenes as Neural Radiance Fields for View Synthesis',
    by: 'Ben Mildenhall et al.', url: 'https://arxiv.org/pdf/2003.08934.pdf',
  },
  flowMatching: {
    title: 'Flow Matching for Generative Modeling',
    by: 'Yaron Lipman, Ricky T. Q. Chen, Heli Ben-Hamu, Maximilian Nickel, and Matt Le', url: 'https://arxiv.org/pdf/2210.02747.pdf',
  },
  gaussianSplatting: {
    title: '3D Gaussian Splatting for Real-Time Radiance Field Rendering',
    by: 'Bernhard Kerbl, Georgios Kopanas, Thomas Leimkühler, and George Drettakis', url: 'https://arxiv.org/pdf/2308.04079.pdf',
  },
};

export function linkedPaper(id: keyof typeof linked) {
  const { title, by } = linked[id];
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
export function externalReading(ref: string): string | undefined {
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

export function externalAction(ref: string) {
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
export function accessFor(ref: string): Access {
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
