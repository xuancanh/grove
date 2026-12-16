/** AI, machine learning, deep learning, LLM systems, retrieval, and open ML textbook reading lists. */
import { linkedPaper } from './links';
import { work, type ReadingPick, type Selection, type Work } from './types';

type PaperItem = string | [string, string] | ReadingPick;

const section = (title: string, items: PaperItem[]): ReadingPick[] =>
  items.map((item) => {
    if (typeof item === 'object' && !Array.isArray(item)) return { ...item, section: title };
    const [id, by] = Array.isArray(item) ? item : [item, undefined];
    const base = work(`paper:${id}` as Work);
    return { ...base, ...(by ? { by } : {}), section: title };
  });

export const ai: Selection[] = [
  {
    id: 'ai-ml-foundations', title: 'Foundations of AI, Statistical Learning & Deep Learning', topic: 'AI & machine learning',
    source: 'NeurIPS & ICML', series: 'Origins, learning theory & neural architectures',
    url: 'https://neurips.cc/',
    scope: 'Eighteen landmark papers tracing AI from Turing, PAC learning, and statistical modeling to AlexNet, Word2Vec, VAEs, GANs, Seq2Seq, Attention, Adam, ResNet, the Transformer, and Mamba.',
    format: 'Papers',
    picks: [
      ...section('1. Origins & Statistical Learning Theory', [
        'computing-machinery-and-intelligence-1950',
        'steps-towards-artificial-intelligence-1960',
        'a-theory-of-the-learnable-1984',
        'statistical-modeling-the-two-cultures-2001',
        'the-unreasonable-effectiveness-of-data-2009',
        'a-few-useful-things-to-know-about-machine-learni-2012',
      ]),
      ...section('2. Modern Deep Learning Foundations', [
        'imagenet-classification-with-deep-convolutional-2012',
        linkedPaper('word2vec'),
        linkedPaper('vae'),
        'generative-adversarial-nets-2014',
        linkedPaper('seq2seq'),
        linkedPaper('bahdanauAttention'),
        linkedPaper('adam'),
        linkedPaper('batchnorm'),
        'deep-learning-2015',
        linkedPaper('resnet'),
        'attention-is-all-you-need-2017',
        linkedPaper('mamba'),
      ]),
    ],
  },
  {
    id: 'llms-scaling-alignment', title: 'Large Language Models: Scaling, Alignment & Reasoning', topic: 'AI & machine learning',
    source: 'Stanford CS224N', series: 'Pretraining, scaling laws, RLHF, RAG & reasoning',
    url: 'https://web.stanford.edu/class/cs224n/',
    scope: 'Fifteen defining LLM papers covering pretraining and scaling laws (BERT, GPT-3, Chinchilla, LoRA, Llama 2, Mixtral), alignment (InstructGPT, Constitutional AI, DPO), and reasoning, RAG, and tool-using agents.',
    format: 'Papers',
    picks: [
      ...section('1. Pretraining, Scaling Laws & Open Weights', [
        linkedPaper('bert'),
        linkedPaper('scalingLaws'),
        linkedPaper('gpt3'),
        linkedPaper('lora'),
        linkedPaper('chinchilla'),
        linkedPaper('llama2'),
        linkedPaper('mixtral'),
      ]),
      ...section('2. Post-Training & Alignment', [
        linkedPaper('instructgpt'),
        linkedPaper('constitutionalAi'),
        linkedPaper('dpo'),
      ]),
      ...section('3. Reasoning, RAG & Agents', [
        linkedPaper('rag'),
        linkedPaper('cot'),
        linkedPaper('react'),
        linkedPaper('toolformer'),
        linkedPaper('deepseekR1'),
      ]),
    ],
  },
  {
    id: 'llm-training-infrastructure', title: 'Large-Scale AI Training Infrastructure & Parallelism', topic: 'AI & machine learning',
    source: 'Stanford CS336', series: 'Distributed training, accelerators & cluster resiliency',
    url: 'https://cs336.stanford.edu/',
    scope: 'Nineteen systems papers on distributed ML frameworks, TPUs, tensor/pipeline/FSDP/MoE parallelism, RDMA fabrics, checkpointing, and resilient 10,000+ GPU training clusters. All open in Grove with reading guides.',
    format: 'Papers',
    picks: [
      ...section('1. Frameworks, Accelerators & Parallelism', [
        'scaling-distributed-ml-with-the-parameter-server-2014',
        'tensorflow-2016',
        'in-datacenter-performance-analysis-of-a-tpu-2017',
        'gpipe-2019',
        'zero-2020',
        'megatron-lm-at-scale-2021',
        'pathways-2022',
        'reducing-activation-recomputation-2023',
        'pytorch-fsdp-2023',
        'megablocks-2023',
        'zero-bubble-2024',
      ]),
      ...section('2. Cluster Resiliency, Networking & Checkpointing', [
        'gemini-2023',
        'oobleck-2023',
        'megascale-2024',
        'tpuv4-resiliency-2024',
        'roce-at-meta-2024',
        'bytecheckpoint-2025',
        'deepseek-v3-insights-2025',
        'byterobust-2025',
      ]),
    ],
  },
  {
    id: 'llm-serving-inference', title: 'LLM Inference, Attention Kernels & Serving Systems', topic: 'AI & machine learning',
    source: 'MLSys', series: 'Attention kernels, KV-cache & disaggregated serving',
    url: 'https://mlsys.org/',
    scope: 'Sixteen systems papers behind fast LLM inference: FlashAttention, FlashInfer, continuous batching (Orca), PagedAttention (vLLM), prefill/decode disaggregation (DistServe, Splitwise, Mooncake), SGLang, speculative decoding, and S-LoRA. All open in Grove with reading guides.',
    format: 'Papers',
    picks: [
      ...section('1. Attention Kernels & Memory Management', [
        'flashattention-2022',
        'flashattention-3-2024',
        'flashinfer-2025',
        'orca-2022',
        'vllm-pagedattention-2023',
        'vattention-2025',
        'sarathi-serve-2024',
      ]),
      ...section('2. Disaggregated Serving, Prefix Caching & Speculation', [
        'distserve-2024',
        'splitwise-2024',
        'mooncake-2025',
        'sglang-2024',
        'cacheblend-2025',
        'specinfer-2024',
        's-lora-2024',
        'llumnix-2024',
        'serverlessllm-2024',
      ]),
    ],
  },
  {
    id: 'vector-search-retrieval', title: 'Vector Search, Embeddings & Information Retrieval', topic: 'AI & machine learning',
    source: 'ACM SIGIR', series: 'Web search, ANN graphs, quantization & neural retrieval',
    url: 'https://sigir.org/',
    scope: 'Fifteen papers tracing information retrieval from Google’s cluster architecture and Twitter Earlybird to Product Quantization, HNSW, FAISS, DiskANN, ScaNN, ColBERT, SPFresh, CAGRA, RaBitQ, and ACORN. All open in Grove with reading guides.',
    format: 'Papers',
    picks: [
      ...section('1. Web & Real-Time Search Architecture', [
        'the-anatomy-of-a-large-scale-hypertextual-web-se-1998',
        ['web-search-for-a-planet-the-google-cluster-archi-2003', 'Luiz André Barroso, Jeffrey Dean, and Urs Hölzle'],
        ['earlybird-real-time-search-at-twitter-2012', 'Michael Busch et al.'],
      ]),
      ...section('2. Vector Indexes, Quantization & Neural Retrieval', [
        ['product-quantization-for-nearest-neighbor-search-2011', 'Hervé Jégou, Matthijs Douze, and Cordelia Schmid'],
        ['efficient-and-robust-ann-search-using-hierarchic-2018', 'Yu A. Malkov and D. A. Yashunin'],
        'billion-scale-similarity-search-with-gpus-2024',
        ['diskann-fast-accurate-billion-point-nearest-neig-2019', 'Suhas Jayaram Subramanya et al.'],
        ['accelerating-large-scale-inference-with-anisotro-2020', 'Ruiqi Guo et al.'],
        ['colbert-efficient-and-effective-passage-search-v-2020', 'Omar Khattab and Matei Zaharia'],
        ['spfresh-incremental-in-place-update-for-billion-2023', 'Yuming Xu et al.'],
        ['cagra-highly-parallel-graph-construction-and-ann-2024', 'Hiroyuki Ootomo et al.'],
        ['rabitq-quantizing-high-dimensional-vectors-with-2024', 'Jianyang Gao and Cheng Long'],
        ['acorn-performant-and-predicate-agnostic-search-o-2024', 'Liana Patel et al.'],
        ['starling-an-i-o-efficient-disk-resident-graph-in-2024', 'Mengzhao Wang et al.'],
        ['pipeann-low-latency-graph-based-vector-search-vi-2025', 'Hao Guo et al.'],
      ]),
    ],
  },
  {
    id: 'rl-vision-multimodal-generative', title: 'Reinforcement Learning, Vision, Diffusion & Multimodal AI', topic: 'AI & machine learning',
    source: 'ICLR & CVPR', series: 'Deep RL, vision transformers, diffusion & multimodal models',
    url: 'https://iclr.cc/',
    scope: 'Twelve foundational papers across deep reinforcement learning (DQN, PPO, AlphaZero, Dreamer), computer vision (ViT, CLIP, MAE, SAM), and generative diffusion and multimodal models (DDPM, Latent Diffusion, DiT, LLaVA).',
    format: 'Papers',
    picks: [
      ...section('1. Deep Reinforcement Learning & Planning', [
        'playing-atari-with-deep-reinforcement-learning-2013',
        linkedPaper('ppo'),
        linkedPaper('alphazero'),
        linkedPaper('dreamer'),
      ]),
      ...section('2. Vision, Diffusion & Multimodal Models', [
        linkedPaper('ddpm'),
        linkedPaper('vit'),
        linkedPaper('clip'),
        linkedPaper('mae'),
        linkedPaper('ldm'),
        linkedPaper('dit'),
        linkedPaper('sam'),
        linkedPaper('llava'),
      ]),
    ],
  },
  {
    id: 'open-ai-ml-textbooks', title: 'Open Machine Learning, Deep Learning & NLP Textbooks', topic: 'AI & machine learning',
    source: 'Open Access', series: 'Author-published free AI & ML books',
    url: 'https://d2l.ai/',
    scope: 'Sixteen authoritative textbooks on statistical learning, deep learning, reinforcement learning, probabilistic ML, NLP, and ML systems published free by their authors. Five open directly as PDFs in Grove.',
    picks: [
      work('paper:book-d2l'),
      work('paper:book-esl'),
      work('paper:book-islp'),
      work('paper:book-bishop-prml'),
      work('paper:book-deeplearningbook'),
      work('paper:book-nndl-nielsen'),
      work('paper:book-understanding-ml'),
      work('paper:book-rl-intro'),
      work('paper:book-probml1'),
      work('paper:book-bayesian-reasoning'),
      work('paper:book-ciml'),
      work('paper:book-udl'),
      work('paper:book-little-book-dl'),
      work('paper:book-mlsysbook'),
      work('paper:book-slp3'),
      work('paper:book-fairml'),
    ],
  },
];
