# RL Fine-Tuning Olmicro 275M on an 8 GB GPU: What Changed in 200 Updates

*An experiment with verifiable math rewards, GRPO, and PocketRL · December 4, 2026*

## 1. Meet Olmicro: a small model family built for research

Olmicro is Ai2's family of open base language models in five sizes: **275M, 450M, 810M, 1.4B, and 2.7B parameters**. Its release includes model weights, training code, and intermediate checkpoints. That makes it useful for studying how model behavior changes during training, including at sizes that are practical to experiment with locally. [1](#ref-olmicro), [2](#ref-olmicro-code)

The architecture combines **Gated DeltaNet (GDN)** blocks with full-attention blocks. Four GDN blocks precede each attention block. The 275M model has ten decoder blocks: eight GDN blocks and two full-attention blocks. GDN maintains a fixed-size recurrent state, while full-attention state grows with sequence length. This hybrid design reduces the amount of growing attention state. Olmicro also uses NoPE, rather than rotary positional embeddings, and its final base checkpoints were trained with contexts up to 64k tokens. [1](#ref-olmicro)

![The Olmicro 275M architecture: embedding, four GDN blocks, attention, four more GDN blocks, attention, and an output head.](assets/olmicro-275m-rl-200/olmicro_architecture_light.png)

For this experiment, we chose **`allenai/olmicro-275m-base`**. A model this small gives us an accessible way to inspect the relationship between reward, optimization, and mathematical accuracy. It also sets a demanding target: competition mathematics remains difficult at 275M parameters.

We started from pretrained weights and added an RL post-training stage. **There was no supervised fine-tuning warm-up before RL.**

Our question was specific:

> Can answer-correctness rewards improve a 275M base model's mathematics on a local consumer GPU, within a limited training budget?

By 200 applied optimizer updates, we observed two improvements on MATH-500:

| Evaluation protocol | Base | Step 200 | Change |
| --- | ---: | ---: | ---: |
| One greedy answer per problem | 1.2% | **8.6%** | +7.4 percentage points; 7.17× |
| Mean accuracy over four sampled answers per problem | 2.05% | **4.80%** | +2.75 percentage points; 2.34× |

These are separate evaluation protocols. We describe their decoding and scoring rules below, and compare checkpoint progress within each one.

All experiment-specific numbers below come from the saved training logs and benchmark outputs accompanying this article. [10](#ref-experiment)

## 2. Why use reinforcement learning for mathematics?

A pretrained language model has learned patterns from large amounts of text. Producing plausible mathematical explanations is part of that capability, but a plausible explanation can still end in an incorrect answer.

Mathematics gives us a useful training signal: for many problems, we can check the final answer against a known answer. We can then reward a correct completion without requiring the model to imitate one particular worked solution.

That is the idea behind **reinforcement learning with verifiable rewards**, or RLVR. In this experiment, the model generated candidate solutions, a verifier checked their final answers, and the optimizer adjusted the policy using those outcomes.

This differs from supervised training on worked solutions. A supervised objective would teach the model to reproduce the tokens of a reference solution. Our RL objective used the model's own generated answers and their correctness. The worked solutions available in the dataset were excluded from model input.

The reward was deliberately simple:

$$
R(q,y)=
\begin{cases}
1 & \text{if the final boxed answer is verified as correct},\\
0 & \text{otherwise.}
\end{cases}
$$

An answer did not earn a reward just for containing `\boxed{...}`. The contents had to match the gold answer under the mathematical verifier. Incorrect answers and missing final answers received zero.

This provides a clear outcome signal, with an important limit: the verifier checks the final answer. A reward of one does not certify every sentence of the explanation or every intermediate calculation. The experiment measures improved answer correctness, rather than verified correctness of an entire proof.

## 3. The training dataset: MATH with MATH-500 held out

We used Sebastian Raschka's **MATH-minus-MATH-500** export, derived from the original MATH dataset by Hendrycks and colleagues. [8](#ref-math) It starts from 12,500 MATH problems and removes the 500 MATH-500 problems using exact problem-text matching, leaving 12,000 records. The export also contains an extracted short-answer field. [3](#ref-dataset)

The file added to the training setup was:

```text
math_full_minus_math500.json
```

Preparation followed the accompanying dataset preparation notebook [4](#ref-notebook). We retained the upstream extracted answers and applied minimal cleanup when loading the file.

### Minimal preprocessing

| Preparation step | Records |
| --- | ---: |
| Original JSON export | 12,000 |
| Remove records with empty final answers | −4 |
| Remove a repeated problem with the same answer | −1 |
| **Usable training problems** | **11,995** |

The loader validated that each problem was a nonempty string, retained usable final answers, and deduplicated problems by stripped problem text. It would reject a repeated problem with conflicting answers rather than silently choosing one.

The resulting training representation separated model input from verifier information:

| Field | Role |
| --- | --- |
| `problem` → `prompt` | The mathematics question shown to the model |
| `answer` | The gold final answer, used by the verifier |
| `solution` | Excluded from the training prompt |
| `unique_id`, `level`, `type` | Retained as metadata where available |

We did not rewrite the problems, insert worked solutions, or apply a new difficulty filter. Keeping the preparation small made it easier to trace each training example back to the source file.

An additional local check found **zero exact problem-text overlap** between the prepared training set and the 500 evaluation questions. This is an exact-text check; it does not establish the absence of every related or semantically similar problem.

### The prompt format

Each problem was presented through a short plain-text mathematics prompt:

```text
A user asks a mathematics question. The assistant solves it step by step
and writes the final answer in \boxed{}.
User: {problem}
Assistant:
```

The gold answer remained outside that prompt. The model had to produce its own completion before the verifier supplied a reward.

## 4. The training setup

The experiment used one **NVIDIA GeForce RTX 4060 with nominal 8 GB VRAM**. We trained with BF16 policy weights and saved checkpoints every 50 applied updates.

| Setting | Value used in this run |
| --- | --- |
| Starting model | `allenai/olmicro-275m-base` |
| Model revision | `04437a6ce781aa9fbd3063f74d372cf7e1999c06` |
| Post-training approach | RL directly from the base checkpoint |
| Supervised fine-tuning warm-up | None |
| Objective | GRPO with group-standardized rewards |
| Reward | Binary boxed-answer correctness |
| Problems per generation round | 4 |
| Candidate answers per problem | 8 |
| Candidate answers per round | 32 |
| Training decoding | Temperature 1.0, top-p 1.0 |
| Training answer limit | 1,024 new tokens |
| Training context limit | 4,096 tokens |
| Optimizer method | ActGRA |
| Projection rank | 16 |
| Activation-basis refresh | Every 8 applied updates |
| Minimum activation-sketch token budget | 64 |
| Learning rate | `1e-6` |
| Gradient norm limit | 1.0 |
| Policy-ratio clipping parameter | 0.2 |
| Rounding-residual storage | 4 bits per projected weight |
| Random seed | 42 |
| Checkpoint interval | 50 applied updates |

During training, a correct extracted answer could receive a reward even when its completion reached the training token limit. This was the configured training rule. The later sampled benchmark used a stricter rule: a capped answer scored zero. We preserve that distinction when reporting results.

## 5. GRPO: learning by comparing answers to the same problem

**Group Relative Policy Optimization**, or GRPO, uses a group of answers to estimate which answers performed better for a given question. The method was introduced in the DeepSeekMath work [5](#ref-grpo). The description here follows the group-normalized objective implemented in our PocketRL working tree.

For each of the four problems in a generation round, we sampled eight candidate answers and verified them. Those eight rewards formed one comparison group.

![A light-background diagram showing problem selection, eight candidate answers per problem, verification, group-relative advantages, and an ActGRA update.](assets/olmicro-275m-rl-200/grpo_training_cycle_light.png)

### From rewards to advantages

Let the eight rewards for one problem be:

$$
r_1,r_2,\ldots,r_8.
$$

We compute their mean and population standard deviation:

$$
\mu=\frac{1}{8}\sum_{i=1}^{8}r_i,
\qquad
\sigma=\sqrt{\frac{1}{8}\sum_{i=1}^{8}(r_i-\mu)^2}.
$$

The advantage assigned to candidate answer $i$ is:

$$
A_i=\frac{r_i-\mu}{\sigma+10^{-4}}.
$$

This answers a local question: **How did this answer perform relative to the other answers to the same problem?**

For example, consider one correct answer among eight candidates:

```text
Rewards: [1, 0, 0, 0, 0, 0, 0, 0]
```

The correct answer receives an advantage of roughly **+2.65**, and each incorrect answer receives roughly **−0.38**. The objective encourages the successful completion and discourages unsuccessful alternatives from that group.

The advantage is an answer-level value applied across the generated tokens of that answer. We did not train a separate value network to estimate these advantages.

### The clipped policy objective

The policy objective uses token-level probability ratios and a clipping parameter of 0.2. In the usual notation, the ratio compares the current policy's token probability with the policy probability before an update:

$$
\rho_{i,t}=\frac{\pi_\theta(y_{i,t}\mid q,y_{i,<t})}
{\pi_{\mathrm{old}}(y_{i,t}\mid q,y_{i,<t})}.
$$

The clipped surrogate uses the smaller of:

$$
\rho_{i,t}A_i
\quad\text{and}\quad
\operatorname{clip}(\rho_{i,t},0.8,1.2)A_i.
$$

The implementation takes one optimizer update from each usable fresh batch. It uses detached, recomputed training log probabilities as the old-policy anchor and applies a bounded importance correction, capped at 2, between stored generation probabilities and recomputed probabilities. With this detached anchor, the probability ratio is one in the forward calculation; the gradient still passes through the current log probabilities. The importance correction and the 0.2 policy clipping parameter are separate controls.

For this GRPO configuration, token losses are averaged within each answer and normalized across the full batch of 32 candidates. Groups with zero advantages contribute no gradient. There is no reference-model KL penalty or learned reward model in this run.

### Why some generation rounds do not update the model

With binary rewards, a group can be uniformly wrong:

```text
[0, 0, 0, 0, 0, 0, 0, 0]
```

It can also be uniformly correct:

```text
[1, 1, 1, 1, 1, 1, 1, 1]
```

Both groups have zero centered rewards, so all their advantages are zero. The group offers no relative preference between its candidates.

A round can still produce an update when at least one of its four groups contains a mixture of correct and incorrect answers. When all four groups are uniform, the trainer skips the weight update and moves to the next batch.

This distinction matters for interpreting the training counter:

| Counter through the step-200 checkpoint | Observed value |
| --- | ---: |
| Generation rounds | 500 |
| Applied optimizer updates | 200 |
| Rounds skipped for lack of a relative reward signal | 300 |
| Training candidate answers generated | 16,000 |
| Generated training tokens | 10,556,470 |

Thus, “200 steps” in this article means **200 applied optimizer updates**. The checkpoint required 500 generation rounds to obtain those updates.

The scalar GRPO loss can remain close to zero on a usable batch: positive and negative group-relative contributions can cancel in its value while their token-level gradient contributions differ. We therefore tracked whether updates were applied and evaluated saved checkpoints, rather than treating the printed loss as an accuracy measure.

The recorded checkpoints were reached at the following points:

| Applied updates | Generation rounds completed |
| ---: | ---: |
| 50 | 154 |
| 100 | 302 |
| 150 | 397 |
| 200 | 500 |

## 6. PocketRL and the optimizer that made local training practical

PocketRL [7](#ref-pocketrl-code) is a codebase for memory-efficient RL with verifiable rewards. Its paper [6](#ref-pocketrl) introduces activation-fitted gradient projection and extra low-bit storage for rounding errors. Our experiment used an Olmicro-enabled working tree with the mathematics dataset integration described above.

For this run, its practical value came from combining the objective, answer verifier, optimizer, and checkpoint handling in one training path. We could inspect the implementation, retain the exact training settings, and evaluate saved checkpoints at regular intervals.

The central optimizer method was **ActGRA**. The following details describe the implementation used here.

### Where training memory goes

Model weights are only part of a training job's memory use. Gradients, optimizer moments, higher-precision parameter copies, saved activations, and intermediate output tensors can also occupy substantial memory.

ActGRA reduces the gradient and optimizer-state footprint of the decoder's linear matrices. PocketRL also recomputes activations during backward passes and calculates answer-token log probabilities in chunks; this run used a chunk size of 32 tokens. Those choices reduce temporary memory requirements at the cost of additional computation.

The same BF16 policy weights are used for generation and updating. We did not maintain an additional reference policy for a KL loss.

### Activation-fitted gradient projection

For a linear layer with input activations $X$ and output gradient $dY$, the full weight gradient is:

$$
G=(dY)^\top X.
$$

For a weight matrix with dimensions $d_{\mathrm{out}}\times d_{\mathrm{in}}$, storing this gradient requires a buffer of that full shape.

ActGRA instead fits a small basis to the layer's observed input activations. In our run, the basis had rank 16:

$$
Q\in\mathbb{R}^{16\times d_{\mathrm{in}}}.
$$

The code builds a randomized activation sketch and uses QR factorization to obtain the basis. It refreshes the basis every eight applied updates, allowing the represented directions to change as training progresses. When the basis changes, the code also transports the projected momentum into the new basis.

During backward propagation, hooks accumulate:

$$
S=(dY)^\top(XQ^\top).
$$

This has shape $d_{\mathrm{out}}\times16$. It is the gradient projected into the basis, $GQ^\top$, and can be accumulated without creating a full matrix-gradient buffer.

![ActGRA's activation basis, projected gradients, adaptive update, BF16 weight update, rounding residual, and small-parameter path.](assets/olmicro-275m-rl-200/actgra_optimizer_light.png)

### The adaptive update is Adam-style, with a row-wise second moment

For the projected decoder matrices, this implementation keeps:

- **Projected momentum** with shape $d_{\mathrm{out}}\times16$, stored in BF16 and updated through FP32 calculations.
- **A row-wise second moment** with shape $d_{\mathrm{out}}\times1$, stored in FP32.
- **The activation basis** used to map between projected and original coordinates.

Its moment coefficients are **$\beta_1=0.9$ and $\beta_2=0.95$**, with numerical epsilon $10^{-8}$.

Writing the projected gradient as $S$, the moments follow the structure:

$$
m_t=\beta_1m_{t-1}+(1-\beta_1)S_t,
$$

$$
v_t=\beta_2v_{t-1}+(1-\beta_2)
\operatorname{mean}_{\text{rank}}(S_t^2).
$$

The code applies bias correction, divides the corrected momentum by the square root of the corrected second moment plus epsilon, and scales the projected update by the learning rate and a factor of $\sqrt{d_{\mathrm{in}}/16}$.

That produces a projected update $U$. The update is lifted back into the original weight matrix through:

$$
\Delta W=UQ.
$$

The gradient norm limit of 1.0 is applied to the combined projected matrix gradients and small-parameter gradients before the adaptive updates.

This is more specific than saying “we used ordinary Adam.” The large matrices use an activation-projected, adaptive update with a row-wise second moment. Small normalization, bias, and depthwise-convolution parameters use FP32 master parameters and AdamW state, with the same moment coefficients and zero weight decay.

### Why four-bit rounding residuals matter

BF16 storage has limited precision. At a learning rate of `1e-6`, some individual weight changes can be too small to survive a direct conversion back into BF16.

PocketRL keeps a small residual alongside each projected weight. The residual carries rounding error between updates, helping preserve the accumulated effect of small changes. This run used **four-bit residual storage**.

The model's weights remained **BF16**. The four-bit setting describes the residual, rather than a four-bit quantized model.

### What parameters were updated?

ActGRA updated the original decoder linear matrices through the projected gradient path. Small normalization, bias, and depthwise-convolution parameters followed the dense update path. The input embedding and output head stayed fixed.

The low-rank object here is the update representation. We did not add persistent LoRA adapters to the model's forward pass. As the basis is refreshed, successive updates can act in different directions in the original weight matrices.

### What we observed on the local GPU

| Logged resource measurement | Value through 200 updates |
| --- | ---: |
| GPU | One RTX 4060, nominal 8 GB VRAM |
| Peak allocated Torch memory | Approximately **1.01 GiB** |
| Peak reserved Torch memory | Approximately **1.21 GiB** |
| Sum of logged training-round durations | Approximately **10.6 hours** |

The memory figures are process-level Torch counters. They exclude some runtime overhead and other processes, and the reserved and allocated figures are overlapping measurements rather than quantities to add together. The time figure sums the logged training rounds; it is not an end-to-end measurement including setup and evaluation.

These measurements demonstrate that this particular math training configuration ran locally with substantial memory headroom. We did not measure a dense-optimizer baseline in this study. Generating and verifying thousands of candidate answers still required hours of computation.

## 7. First benchmark: one greedy answer per problem

We first evaluated the base model and checkpoints 50, 100, 150, and 200 using **greedy decoding** on all 500 MATH-500 questions. [9](#ref-math500) [9](#ref-math500)

Greedy decoding selects the highest-probability next token at each step. It gives us a direct view of the model's preferred answer, with one completion per problem.

### Greedy evaluation settings

| Setting | Value |
| --- | --- |
| Questions | All 500 MATH-500 problems |
| Answers per problem | 1 |
| Decoding | Greedy, temperature 0 |
| Maximum generated answer length | 1,024 tokens |
| Context limit | 4,096 tokens |
| Prompt and verifier | Fixed across the base model and all four checkpoints |
| Capped-answer rule | Grade the extracted answer, including capped completions |

The accuracy denominator is 500:

$$
\text{Greedy accuracy}=\frac{\text{correct answers}}{500}.
$$

### Greedy results

| Model | Correct / 500 | Accuracy | Gain over base |
| --- | ---: | ---: | ---: |
| Base | 6 | 1.2% | — |
| Step 50 | 18 | 3.6% | +2.4 points |
| Step 100 | 20 | 4.0% | +2.8 points |
| Step 150 | 21 | 4.2% | +3.0 points |
| **Step 200** | **43** | **8.6%** | **+7.4 points** |

![Separate light-background graph of greedy accuracy: 1.2%, 3.6%, 4.0%, 4.2%, and 8.6% at the base and checkpoints 50, 100, 150, and 200.](assets/olmicro-275m-rl-200/greedy_math500_light.png)

[Animated greedy checkpoint progression](assets/olmicro-275m-rl-200/greedy_checkpoint_progress_light.gif)

The step-200 checkpoint answered **37 more problems correctly** than the base model. Its greedy score was **7.17 times the base score**.

The largest observed increase between saved greedy checkpoints came from step 150 to step 200: **4.2% → 8.6%**. This was encouraging, but the curve contains five measured checkpoints. The connecting lines do not establish the scores of every intermediate update.

One step-200 answer counted as correct despite reaching the 1,024-token cap. If we apply a zero-for-capped-answers rule to the saved greedy responses, its score becomes **8.4%**, rather than 8.6%. The other four greedy scores remain unchanged.

## 8. Second benchmark: four sampled answers per problem

We then evaluated the same five model checkpoints with **stochastic sampling**. This asks a different question: how often does the model generate a correct answer when it explores alternatives, and how many problems can four attempts cover?

At temperature 1, candidate tokens are sampled from the model's probability distribution. Top-p sampling with $p=0.95$ restricts that choice to a set of tokens covering approximately 95% of the probability mass.

### Sampled evaluation settings

| Setting | Value |
| --- | --- |
| Questions | All 500 MATH-500 problems |
| Answers per problem | 4 |
| Temperature | 1.0 |
| Top-p | 0.95 |
| Maximum generated answer length | 8,192 tokens |
| Context limit | 9,216 tokens |
| Seed | 42 |
| Prompt and verifier | Fixed across the five sampled evaluations |
| Capped-answer rule | Score zero |
| Answers evaluated per model | 2,000 |

The answer limit in this evaluation was larger than the 1,024-token limit used during training. Training and evaluation budgets are separate settings.

### Metric one: mean sampled accuracy

The primary sampled score averages correctness across all four answers to every question:

$$
\text{Mean sampled accuracy}
=\frac{1}{500}\sum_{q=1}^{500}\frac{1}{4}\sum_{j=1}^{4}r_{q,j}
=\frac{\text{correct sampled answers}}{2,000}.
$$

At step 200, the model produced **96 correct answers out of 2,000**, giving **4.80%** mean sampled accuracy.

### Metric two: at least one correct answer out of four

We also counted a question as covered when any of its four sampled answers was correct:

$$
\text{Any-correct-of-four}
=\frac{1}{500}\sum_{q=1}^{500}
\mathbf{1}\!\left[\max_{j\in\{1,2,3,4\}}r_{q,j}=1\right].
$$

At step 200, **70 of the 500 questions** had at least one correct sampled answer, giving **14.0%** coverage.

The gold-answer verifier tells us whether a correct candidate exists in that set. This metric does not supply an answer-selection policy for choosing the right candidate in normal use. It also uses four attempts, so it should be read separately from one-answer accuracy.

### Sampled results

| Model | Correct answers / 2,000 | Mean sampled accuracy | Questions covered / 500 | Any correct of four |
| --- | ---: | ---: | ---: | ---: |
| Base | 41 | 2.05% | 37 | 7.4% |
| Step 50 | 43 | 2.15% | 35 | 7.0% |
| Step 100 | 56 | 2.80% | 42 | 8.4% |
| Step 150 | 91 | 4.55% | 69 | 13.8% |
| **Step 200** | **96** | **4.80%** | **70** | **14.0%** |

![Separate light-background sampled-evaluation graph. The top panel shows mean accuracy rising from 2.05% to 4.80%, with confidence intervals; the bottom shows four-attempt question coverage rising from 7.4% to 14.0%.](assets/olmicro-275m-rl-200/sampled_math500_light.png)

[Animated sampled checkpoint progression](assets/olmicro-275m-rl-200/sampled_checkpoint_progress_light.gif)

Under this fixed sampled protocol, step 200 improved mean accuracy by **2.75 percentage points**, or **2.34×**, over base. Question coverage rose from 37 to 70 problems.

By step 150, the mean sampled score had already reached **4.55%**, or approximately **2.22× the base score**. Step 200 had the highest observed mean, but the difference from step 150 was small: **five additional correct answers out of 2,000**, and one additional covered question.

### Uncertainty and the size of the gain

The four answers to one problem share its difficulty and should not be treated as four unrelated test problems. We estimated uncertainty by resampling whole questions and keeping each question's four-answer group together.

We used **10,000 question-bootstrap resamples**. The resulting 95% intervals for mean sampled accuracy were:

| Model | Mean sampled accuracy | 95% question-bootstrap interval |
| --- | ---: | ---: |
| Base | 2.05% | 1.40%–2.75% |
| Step 50 | 2.15% | 1.45%–2.95% |
| Step 100 | 2.80% | 2.00%–3.70% |
| Step 150 | 4.55% | 3.45%–5.70% |
| Step 200 | 4.80% | 3.65%–6.05% |

A paired comparison, using the same questions for both models, put the step-200 gain over base at **+2.75 percentage points**, with a 95% interval of **+1.65 to +3.90 points**. Step 150's gain over base was **+2.50 points**, with an interval of **+1.50 to +3.55 points**.

The smaller step-50 and step-100 gains had intervals that included zero. The evidence for a sampled-accuracy gain over base became clearer at the later checkpoints. These intervals describe question-level variability in this evaluation; we used one evaluation seed and did not repeat the training run across multiple seeds.

### Answer length and capped responses

| Model | Capped answers / 2,000 | Capped percentage | Mean generated tokens |
| --- | ---: | ---: | ---: |
| Base | 195 | 9.75% | 1,291 |
| Step 50 | 181 | 9.05% | 1,235 |
| Step 100 | 209 | 10.45% | 1,404 |
| Step 150 | 203 | 10.15% | 1,376 |
| Step 200 | 168 | 8.40% | 1,193 |

Step 200 combined the highest observed sampled mean with fewer capped answers and a lower mean generated length than base. Longer output was not a requirement for the improvement we measured.

We independently regraded **all 10,000 sampled responses** across the five models. Every stored score matched regrading, and the merged outputs matched the individual question files.

## 9. What greedy and sampled decoding tell us together

The two evaluations support an improvement relative to the corresponding base-model result:

| Protocol | Base | Step 200 | Relative increase |
| --- | ---: | ---: | ---: |
| Greedy, one answer, 1,024-token limit | 1.2% | 8.6% | 7.17× |
| Mean sampled accuracy, four answers, 8,192-token limit | 2.05% | 4.80% | 2.34× |
| Any correct of four sampled answers | 7.4% | 14.0% | 1.89× |

Greedy decoding follows the highest-probability continuation. Sampling explores a broader range of continuations, including lower-probability answers that can be wrong. As a result, an improvement in the model's preferred answer can be larger than the improvement in its average sampled answer.

For step 200, the sampled mean of 4.80% was below the earlier greedy score of 8.6%, while four-attempt coverage reached 14.0%. These results answer different questions. Sampling gave us additional opportunities to find a correct answer; it did not produce a higher observed per-answer score for this checkpoint.

The absolute scores also show that substantial mathematical difficulty remains at this model size. Most MATH-500 problems were still unsolved. The measured gains demonstrate an improvement from the starting model; much higher absolute accuracy would be needed for reliable mathematical assistance.

The evaluations were separate passes with different decoding and scoring settings. Their difference should therefore be read as an observed protocol comparison, rather than a controlled ablation of sampling alone.

We also examined a 1,024-token calculation from the saved sampled answers: responses that had not stopped by that point would have been capped and scored zero. For step 200, this gives **4.65%**, compared with **4.80%** under the full 8,192-token limit. The larger budget contributed three additional correct answers out of 2,000 in this pass.

For context, the Olmicro report [1](#ref-olmicro) gives a 275M result of **3.1% → 6.3% after 400 RL steps**, using its own four-sample, 32k-token evaluation. Our greedy 8.6% and sampled 4.80% come from different settings. Cross-paper comparisons require matching those settings; the controlled gains reported here are relative to our own base model within each protocol.

## 10. Why we stopped at 200 updates

We stopped this experiment at **200 applied updates because of the available compute budget**. The original training recipe targeted 400 updates, but this report covers the completed run through 200.

The recorded training rounds alone summed to about 10.6 hours on the local GPU. The experiment included 500 generation rounds and 16,000 candidate training answers. Fitting the job into memory made local experimentation possible; generating those answers still had a substantial time cost.

We had reasons to want to continue. Greedy accuracy made its largest observed jump between steps 150 and 200, and sampled accuracy rose overall from 2.05% to 4.80%. We had not established that training had converged.

The positive trajectory suggests there may be room for further improvement when more compute is available. That remains an expectation to test: the last sampled increase, from 4.55% to 4.80%, was modest, and additional training can also plateau or regress. We have no measurements beyond step 200 and do not project future scores in the graphs.

A continuation would keep the same held-out evaluation protocols and save additional checkpoints, so that any later gains could be measured against the results already recorded here.


## 11. What this experiment demonstrated

Within the first 200 applied updates, a 275M base model improved on held-out mathematics under both evaluation protocols. Greedy accuracy rose from **1.2% to 8.6%**. Mean sampled accuracy rose from **2.05% to 4.80%**, and four-attempt question coverage rose from **7.4% to 14.0%**.

The result came from a combination of verifiable final-answer rewards, group-relative learning, and memory-efficient optimization. PocketRL provided a practical way to put those pieces together on a local 8 GB GPU, while preserving checkpoints and enough evidence to examine the results.

The study ended at the compute-budget boundary of 200 updates. Its measured gains make continued training worth investigating; the next step is to measure additional checkpoints with the same care, rather than assume the curve's future shape.

## References

<ol class="references">
<li id="ref-olmicro"><strong>Samaga, Y., Malik, S., Morgan, M., et al. (2026).</strong> <a href="https://allenai.org/papers/olmicro"><cite>Olmicro: Scaling Down to Accelerate the Science of Language Models.</cite></a> Allen Institute for AI. See Section 2.1 for architecture and Section 4.1, Table 5, for the RL-Zero results and evaluation settings.</li>
<li id="ref-olmicro-code"><strong>Allen Institute for AI.</strong> <a href="https://github.com/allenai/olmicro">Olmicro: official model and training-code repository.</a></li>
<li id="ref-dataset"><strong>Raschka, S.</strong> <a href="https://github.com/rasbt/math_full_minus_math500">MATH (minus MATH-500): dataset export and construction notes.</a> Source of <code>math_full_minus_math500.json</code>.</li>
<li id="ref-notebook"><strong>Raschka, S.</strong> <a href="https://github.com/rasbt/math_full_minus_math500/blob/1636438eae81f1a7179de613f1c4aa52782b3a18/prepare-math-dataset.ipynb">MATH dataset preparation notebook.</a> Pinned revision <code>1636438eae81f1a7179de613f1c4aa52782b3a18</code>.</li>
<li id="ref-grpo"><strong>Shao, Z., Wang, P., Zhu, Q., et al. (2024).</strong> <a href="https://arxiv.org/abs/2402.03300"><cite>DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models.</cite></a> arXiv:2402.03300. Introduces GRPO; the implementation details in this article describe our local configuration.</li>
<li id="ref-pocketrl"><strong>Chung, S., &amp; Du, W. (2026).</strong> <a href="https://arxiv.org/abs/2611.37942"><cite>PocketRL: Training a 7B Language Model with Reinforcement Learning on One RTX 5090.</cite></a> arXiv:2611.37942. Source for ActGRA and low-bit rounding-error storage.</li>
<li id="ref-pocketrl-code"><strong>Dualverse AI.</strong> <a href="https://github.com/dualverse-ai/pocketrl">PocketRL: source repository.</a> This experiment used a local Olmicro-enabled working tree.</li>
<li id="ref-math"><strong>Hendrycks, D., Burns, C., Kadavath, S., et al. (2021).</strong> <a href="https://arxiv.org/abs/2103.03874"><cite>Measuring Mathematical Problem Solving With the MATH Dataset.</cite></a> arXiv:2103.03874.</li>
<li id="ref-math500"><strong>HuggingFaceH4.</strong> <a href="https://huggingface.co/datasets/HuggingFaceH4/MATH-500">MATH-500 benchmark dataset.</a> The 500-question evaluation set used here.</li>
<li id="ref-experiment"><strong>This experiment (2026).</strong> Saved-log statistics, benchmark counts, and figure inputs: <a href="assets/olmicro-275m-rl-200/benchmark-data.csv">benchmark CSV</a> and <a href="assets/olmicro-275m-rl-200/experiment-data.json">experiment data with source paths and hashes</a>. These measurements are from our run, rather than the cited papers.</li>
</ol>
