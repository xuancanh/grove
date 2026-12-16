/** Broad AI & Machine Learning collections spanning statistical ML, deep learning, RL, vision, ML systems, retrieval, and one dedicated LLM shelf. */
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
    id: 'ai-ml-foundations', title: 'Classical AI, Statistical Learning & Probabilistic ML', topic: 'AI & machine learning',
    source: 'JMLR & ICML', series: 'Foundations, ensembles, probabilistic models & optimization',
    url: 'https://www.jmlr.org/',
    scope: 'Fourteen foundational papers across AI origins, PAC learning, statistical modeling, SVMs, Random Forests, XGBoost, topic modeling (LDA), dimensionality reduction (t-SNE, UMAP), variational inference, and large-scale optimization.',
    format: 'Papers',
    picks: [
      ...section('1. Foundations of AI & Learning Theory', [
        'computing-machinery-and-intelligence-1950',
        'steps-towards-artificial-intelligence-1960',
        'a-theory-of-the-learnable-1984',
        'statistical-modeling-the-two-cultures-2001',
        'the-unreasonable-effectiveness-of-data-2009',
        'a-few-useful-things-to-know-about-machine-learni-2012',
      ]),
      ...section('2. Classical ML, Probabilistic Modeling & Optimization', [
        linkedPaper('svm'),
        linkedPaper('randomForests'),
        linkedPaper('lda'),
        linkedPaper('tsne'),
        linkedPaper('variationalInference'),
        linkedPaper('xgboost'),
        linkedPaper('largeScaleOpt'),
        linkedPaper('umap'),
      ]),
    ],
  },
  {
    id: 'deep-learning-architectures', title: 'Deep Learning: Architectures, Representation & Optimization', topic: 'AI & machine learning',
    source: 'NeurIPS', series: 'Neural building blocks from AlexNet & GANs to ResNet, GNNs & Mamba',
    url: 'https://neurips.cc/',
    scope: 'Fourteen core deep learning papers covering CNNs (AlexNet, VGG, ResNet), embeddings (Word2Vec), generative models (VAE, GANs), sequence and graph architectures (Seq2Seq, Attention, GCN, Transformer, Mamba), and optimization (Adam, BatchNorm).',
    format: 'Papers',
    picks: [
      ...section('1. Convolutional, Generative & Optimization Milestones', [
        'imagenet-classification-with-deep-convolutional-2012',
        linkedPaper('word2vec'),
        linkedPaper('vae'),
        'generative-adversarial-nets-2014',
        linkedPaper('vgg'),
        linkedPaper('adam'),
        linkedPaper('batchnorm'),
        'deep-learning-2015',
        linkedPaper('resnet'),
      ]),
      ...section('2. Sequence, Graph & Attention Architectures', [
        linkedPaper('seq2seq'),
        linkedPaper('bahdanauAttention'),
        linkedPaper('gcn'),
        'attention-is-all-you-need-2017',
        linkedPaper('mamba'),
      ]),
    ],
  },
  {
    id: 'reinforcement-learning-planning', title: 'Reinforcement Learning, Control & Game-Playing AI', topic: 'AI & machine learning',
    source: 'ICLR & DeepMind', series: 'Policy optimization, planning, world models & scientific discovery',
    url: 'https://iclr.cc/',
    scope: 'Eleven landmark papers spanning value-based and actor-critic deep RL (DQN, TRPO, DDPG, A3C, PPO, SAC), model-based planning and self-play (AlphaZero, MuZero, Dreamer), Decision Transformer, and AlphaFold 2.',
    format: 'Papers',
    picks: [
      ...section('1. Deep RL & Policy Optimization', [
        'playing-atari-with-deep-reinforcement-learning-2013',
        linkedPaper('trpo'),
        linkedPaper('ddpg'),
        linkedPaper('a3c'),
        linkedPaper('ppo'),
        linkedPaper('sac'),
      ]),
      ...section('2. Planning, World Models & AI for Science', [
        linkedPaper('alphazero'),
        linkedPaper('muzero'),
        linkedPaper('dreamer'),
        linkedPaper('decisionTransformer'),
        linkedPaper('alphafold2'),
      ]),
    ],
  },
  {
    id: 'computer-vision-generative-ai', title: 'Computer Vision, Diffusion & 3D Generative AI', topic: 'AI & machine learning',
    source: 'CVPR', series: 'Detection, segmentation, diffusion, flow matching & neural rendering',
    url: 'https://cvpr.thecvf.com/',
    scope: 'Fourteen milestone papers across object detection and segmentation (U-Net, Faster R-CNN, YOLO, SAM), vision foundation models (ViT, CLIP, MAE, LLaVA), diffusion and flow matching (DDPM, Latent Diffusion, DiT), and 3D neural rendering (NeRF, Gaussian Splatting).',
    format: 'Papers',
    picks: [
      ...section('1. Detection, Segmentation & Vision Representation', [
        linkedPaper('unet'),
        linkedPaper('fasterRcnn'),
        linkedPaper('yolo'),
        linkedPaper('vit'),
        linkedPaper('clip'),
        linkedPaper('mae'),
        linkedPaper('sam'),
      ]),
      ...section('2. Diffusion, 3D Rendering & Multimodal Models', [
        linkedPaper('nerf'),
        linkedPaper('ddpm'),
        linkedPaper('ldm'),
        linkedPaper('flowMatching'),
        linkedPaper('dit'),
        linkedPaper('gaussianSplatting'),
        linkedPaper('llava'),
      ]),
    ],
  },
  {
    id: 'large-language-models', title: 'Large Language Models: Scaling, Alignment, Reasoning & Serving', topic: 'AI & machine learning',
    source: 'Stanford CS224N', series: 'Dedicated LLM canon — pretraining, RLHF, reasoning & inference',
    url: 'https://web.stanford.edu/class/cs224n/',
    scope: 'Twenty defining LLM papers in one dedicated shelf: pretraining and scaling (BERT, GPT-3, Chinchilla, LoRA, Llama 2, Mixtral), alignment (InstructGPT, Constitutional AI, DPO), reasoning and agents (RAG, CoT, ReAct, DeepSeek-R1), and fast serving (FlashAttention, Orca, vLLM, DistServe, SGLang, Mooncake).',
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
      ...section('2. Alignment, Reasoning & Agents', [
        linkedPaper('instructgpt'),
        linkedPaper('constitutionalAi'),
        linkedPaper('dpo'),
        linkedPaper('rag'),
        linkedPaper('cot'),
        linkedPaper('react'),
        linkedPaper('deepseekR1'),
      ]),
      ...section('3. Attention Kernels & Inference Serving (In Grove)', [
        'flashattention-2022',
        'orca-2022',
        'vllm-pagedattention-2023',
        'distserve-2024',
        'sglang-2024',
        'mooncake-2025',
      ]),
    ],
  },
  {
    id: 'ml-systems-infrastructure', title: 'Machine Learning Systems & Large-Scale Infrastructure', topic: 'AI & machine learning',
    source: 'MLSys', series: 'Frameworks, compilers, accelerators, parallelism & resilient clusters',
    url: 'https://mlsys.org/',
    scope: 'Seventeen ML systems papers spanning distributed frameworks (Parameter Server, TensorFlow, Ray, Pathways, PyTorch 2), hardware accelerators (TPU), distributed parallelism (GPipe, ZeRO, Megatron-LM, FSDP, MegaBlocks, Zero Bubble), and fault-tolerant clusters. All open in Grove with reading guides.',
    format: 'Papers',
    picks: [
      ...section('1. ML Frameworks, Compilers & Accelerators', [
        'scaling-distributed-ml-with-the-parameter-server-2014',
        'tensorflow-2016',
        'in-datacenter-performance-analysis-of-a-tpu-2017',
        'ray-2018',
        'pathways-2022',
        'pytorch-2-faster-machine-learning-through-dynami-2024',
      ]),
      ...section('2. Distributed Parallelism & Training Clusters', [
        'gpipe-2019',
        'zero-2020',
        'megatron-lm-at-scale-2021',
        'pytorch-fsdp-2023',
        'megablocks-2023',
        'zero-bubble-2024',
        'gemini-2023',
        'megascale-2024',
        'tpuv4-resiliency-2024',
        'roce-at-meta-2024',
        'bytecheckpoint-2025',
      ]),
    ],
  },
  {
    id: 'vector-search-retrieval', title: 'Information Retrieval, Embeddings & Vector Search', topic: 'AI & machine learning',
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
    id: 'open-ai-ml-textbooks', title: 'Open AI & Machine Learning Textbooks', topic: 'AI & machine learning',
    source: 'Open Access', series: 'Statistical ML, Bayesian ML, RL, deep learning & NLP',
    url: 'https://d2l.ai/',
    scope: 'Sixteen authoritative textbooks on statistical learning, Bayesian methods, reinforcement learning, deep learning, NLP, fairness, and ML systems published free by their authors. Five open directly as PDFs in Grove.',
    picks: [
      work('paper:book-esl'),
      work('paper:book-islp'),
      work('paper:book-bishop-prml'),
      work('paper:book-probml1'),
      work('paper:book-bayesian-reasoning'),
      work('paper:book-understanding-ml'),
      work('paper:book-rl-intro'),
      work('paper:book-deeplearningbook'),
      work('paper:book-d2l'),
      work('paper:book-udl'),
      work('paper:book-nndl-nielsen'),
      work('paper:book-ciml'),
      work('paper:book-little-book-dl'),
      work('paper:book-slp3'),
      work('paper:book-mlsysbook'),
      work('paper:book-fairml'),
    ],
  },
];
