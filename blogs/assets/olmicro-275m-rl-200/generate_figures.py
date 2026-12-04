"""Render the article's figures and checkpoint GIFs with light backgrounds.

Requires matplotlib, numpy and Pillow. Reads only experiment-data.json beside
this script; it does not start training or change benchmark outputs.
"""
from pathlib import Path
import json

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
from matplotlib.ticker import PercentFormatter
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
DATA = json.loads((ROOT / "experiment-data.json").read_text())
ROWS = DATA["benchmarks"]
STEPS = [r["updates"] for r in ROWS]
NAMES = ["Base", "50", "100", "150", "200"]
WHITE, INK, MUTED = "#ffffff", "#18314f", "#53677f"
BLUE, TEAL, ORANGE = "#2563c7", "#087e6d", "#b56312"
GRID, PALE_BLUE, PALE_GREEN, PALE_AMBER = "#dfe8f2", "#edf5ff", "#edf9f3", "#fff6e6"
plt.rcParams.update({"figure.facecolor": WHITE, "axes.facecolor": WHITE, "savefig.facecolor": WHITE,
                     "font.family": "DejaVu Sans", "font.size": 12, "text.color": INK,
                     "axes.labelcolor": MUTED, "axes.edgecolor": "#b4c4d6", "xtick.color": MUTED,
                     "ytick.color": MUTED, "svg.fonttype": "none", "pdf.fonttype": 42})


def export(fig, name):
    for extension in ("png", "svg"):
        fig.savefig(ROOT / f"{name}.{extension}", dpi=170, facecolor=WHITE)
    plt.close(fig)


def style(ax):
    ax.set_axisbelow(True)
    ax.grid(axis="y", color=GRID, linewidth=.8)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    ax.tick_params(length=0, pad=8)
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=100, decimals=0))
    ax.set_xticks(STEPS, NAMES)
    ax.set_xlim(-12, 214)


def greedy_figure(upto=5):
    fig = plt.figure(figsize=(13, 7.5), dpi=130)
    fig.text(.065, .925, "Olmicro 275M: greedy MATH-500 accuracy", fontsize=23, weight="bold")
    fig.text(.065, .865, "One answer per problem  |  temperature 0  |  1,024 new tokens  |  500 problems",
             fontsize=12, color=MUTED)
    ax = fig.add_axes([.09, .24, .84, .52])
    style(ax)
    x = STEPS[:upto]
    y = [r["greedy_accuracy_percent"] for r in ROWS[:upto]]
    ax.plot(x, y, color=BLUE, linewidth=2.7, marker="o", markersize=8)
    ax.fill_between(x, y, 0, color=PALE_BLUE, alpha=.85)
    for i, (step, value) in enumerate(zip(x, y, strict=True)):
        ax.annotate(f"{value:.1f}%", (step, value), xytext=(-9, 10) if i == 4 else (9, -12),
                    textcoords="offset points", ha="right" if i == 4 else "left", va="bottom" if i == 4 else "top", fontsize=13,
                    color=BLUE, weight="bold", bbox={"facecolor": WHITE, "edgecolor": "none", "pad": 1})
    ax.set_ylim(0, 10.5)
    ax.set_ylabel("Correct answers / 500 questions", labelpad=13)
    ax.set_xlabel("Applied RL optimizer updates", labelpad=14)
    fig.text(.065, .105, "Base: 6/500 (1.2%)     →     Step 200: 43/500 (8.6%)", fontsize=14, weight="bold", color=BLUE)
    fig.text(.065, .05, "Original greedy scoring grades capped answers. Lines connect measured checkpoints; no scores beyond 200 are projected.",
             fontsize=10, color=MUTED)
    return fig


def sampled_figure(upto=5):
    fig = plt.figure(figsize=(13, 10), dpi=130)
    fig.text(.065, .94, "Olmicro 275M: sampled MATH-500 evaluation", fontsize=23, weight="bold")
    fig.text(.065, .895, "Four answers per problem  |  T=1  |  top-p=0.95  |  8,192 new tokens  |  capped answers score 0",
             fontsize=11.5, color=MUTED)
    axes = [fig.add_axes([.09, .57, .84, .24]), fig.add_axes([.09, .20, .84, .24])]
    for ax in axes:
        style(ax)
    top, bottom = axes
    top.set_title("Primary metric: mean answer accuracy", loc="left", fontsize=15, weight="bold", pad=13)
    top.set_ylim(0, 8)
    top.set_ylabel("Correct / 2,000 answers", labelpad=13)
    x = STEPS[:upto]
    y = [r["sampled_accuracy_percent"] for r in ROWS[:upto]]
    top.plot(x, y, color=TEAL, linewidth=2.7, zorder=3)
    for i, row in enumerate(ROWS[:upto]):
        value = row["sampled_accuracy_percent"]
        lo, hi = row["sampled_ci95_percent"]
        top.errorbar(row["updates"], value, yerr=[[value-lo], [hi-value]], fmt="o", color=TEAL,
                     markersize=7, capsize=5, elinewidth=1.3, zorder=4)
        top.annotate(f"{value:.2f}%", (row["updates"], value),
                     xytext=(-9, 8) if i == 4 else (9, -10), textcoords="offset points",
                     va="bottom" if i == 4 else "top", ha="right" if i == 4 else "left",
                     fontsize=12, weight="bold", color=TEAL,
                     bbox={"facecolor": WHITE, "edgecolor": "none", "pad": 1})
    top.text(0, -.25, "Error bars: 95% question-bootstrap intervals; one evaluation seed (42).",
             transform=top.transAxes, fontsize=10, color=MUTED, va="top")
    bottom.set_title("Secondary metric: at least one correct answer out of four", loc="left", fontsize=15, weight="bold", pad=13)
    coverage = [r["any4_percent"] for r in ROWS[:upto]]
    bottom.plot(x, coverage, color=ORANGE, linewidth=2.7, marker="o", markersize=7)
    bottom.fill_between(x, coverage, 0, color=PALE_AMBER)
    for i, value in enumerate(coverage):
        bottom.annotate(f"{value:.1f}%", (STEPS[i], value),
                        xytext=(-9, 9) if i == 4 else (9, -10), textcoords="offset points",
                        ha="right" if i == 4 else "left", va="bottom" if i == 4 else "top",
                        fontsize=12, weight="bold", color=ORANGE,
                        bbox={"facecolor": WHITE, "edgecolor": "none", "pad": 1})
    bottom.set_ylim(0, 20)
    bottom.set_ylabel("Solved questions / 500", labelpad=13)
    bottom.set_xlabel("Applied RL optimizer updates", labelpad=14)
    fig.text(.065, .078, "Step 200: 96/2,000 correct answers (4.80%)  |  70/500 questions solved at least once (14.0%)",
             fontsize=12.5, weight="bold")
    fig.text(.065, .035, "The two panels use different denominators. Four-attempt coverage is separate from mean answer accuracy; no extrapolation past 200.",
             fontsize=10, color=MUTED)
    return fig


def diagram_canvas(title, subtitle, size=(15, 7.4)):
    fig = plt.figure(figsize=size)
    fig.text(.04, .94, title, fontsize=23, weight="bold")
    fig.text(.04, .885, subtitle, fontsize=11.5, color=MUTED)
    ax = fig.add_axes([.03, .04, .94, .79])
    ax.set(xlim=(0, 1), ylim=(0, 1))
    ax.axis("off")
    return fig, ax


def card(ax, x, y, w, h, title, body, color=PALE_BLUE, title_size=12):
    ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle="round,pad=0.008,rounding_size=0.018",
                               facecolor=color,edgecolor="#cbd8e6",linewidth=1.0))
    ax.text(x+.014,y+h-.045,title,ha="left",va="top",fontsize=title_size,weight="bold",color=INK)
    ax.text(x+.014,y+h-.12,body,ha="left",va="top",fontsize=10.5,color=MUTED,linespacing=1.55)


def arrow(ax, start, end, color="#7186a0", **kwargs):
    ax.annotate("",xy=end,xytext=start,arrowprops={"arrowstyle":"-|>","color":color,
                 "lw":1.5,"mutation_scale":12,**kwargs})


def architecture():
    fig, ax = diagram_canvas("The 275M Olmicro architecture", "A hybrid decoder: four Gated DeltaNet blocks followed by one full-attention block, repeated twice.", (15, 5.6))
    xs=[.014,.162,.350,.508,.696,.854]
    widths=[.13,.17,.14,.17,.14,.13]
    titles=["Embedding","4 × GDN","Full attention","4 × GDN","Full attention","Output head"]
    bodies=["Scaled tokens\n+ normalization","Gated recurrent\nsequence mixing","Decoder block 5\nNoPE attention","Gated recurrent\nsequence mixing","Decoder block 10\nNoPE attention","Next-token\nprobabilities"]
    for i,(x,w,title,body) in enumerate(zip(xs,widths,titles,bodies,strict=True)):
        card(ax,x,.42,w,.34,title,body,PALE_AMBER if i in (2,4) else PALE_GREEN if i in (1,3) else PALE_BLUE,11.5)
        if i<5:
            arrow(ax,(x+w+.003,.59),(xs[i+1]-.008,.59))
    ax.text(.02,.25,"10 decoder blocks in total: 8 GDN blocks + 2 full-attention blocks.",fontsize=14,weight="bold")
    ax.text(.02,.12,"GDN uses a fixed-size recurrent state; full-attention state grows with context length.\nThis sketch describes the 275M model used in the experiment.",fontsize=11,color=MUTED,linespacing=1.6)
    export(fig,"olmicro_architecture_light")


def training_cycle():
    fig, ax = diagram_canvas("GRPO: learn from answer correctness", "Each generation round uses 4 problems × 8 candidate answers = 32 answers.", (15,8))
    xs=[.025,.365,.705]
    w,h=.27,.27
    top=[("1. Choose four problems","Provide problem text and\nthe mathematics prompt.\nGold answers stay with the verifier."),
         ("2. Generate candidate answers","Sample eight answers per problem.\nTraining temperature: 1.0.\nMaximum answer length: 1,024 tokens."),
         ("3. Verify final answers","Correct boxed answer → 1.\nIncorrect or missing answer → 0.\nThe verifier uses the gold answer.")]
    for i,(title,body) in enumerate(top):
        card(ax,xs[i],.62,w,h,title,body,PALE_BLUE if i<2 else PALE_GREEN)
    bottom=[("6. Continue to the next batch","Use the current policy.\nCheckpoints at 50-update intervals.\nStop this study at 200 updates."),
            ("5. Apply an ActGRA update","Optimize the GRPO objective.\nIncrement the applied-update counter.\nRefresh the basis every eight updates."),
            ("4. Compare within each group","Standardize each group's rewards.\nMixed rewards provide a signal.\nUniform rewards give zero advantage.")]
    for i,(title,body) in enumerate(bottom):
        card(ax,xs[i],.20,w,h,title,body,PALE_GREEN if i==1 else PALE_AMBER)
    for i in (0,1):
        arrow(ax,(xs[i]+w+.01,.755),(xs[i+1]-.012,.755))
    arrow(ax,(.84,.605),(.84,.485))
    arrow(ax,(.69,.335),(.65,.335))
    arrow(ax,(.35,.335),(.31,.335))
    arrow(ax,(.16,.485),(.16,.605))
    ax.plot([.84,.84,.16,.16],[.18,.11,.11,.18],color="#9aa9ba",linewidth=1.3)
    arrow(ax,(.16,.15),(.16,.19),color="#9aa9ba")
    ax.text(.5,.055,"If all four groups are uniform, skip the weight update and continue with the next batch.",ha="center",fontsize=10.5,color=MUTED)
    export(fig,"grpo_training_cycle_light")


def optimizer():
    fig, ax = diagram_canvas("ActGRA: smaller gradient and optimizer state", "Project decoder-matrix gradients into a rank-16 activation basis, then update the original BF16 weights.", (16,8.5))
    xs=[.015,.264,.513,.762]
    top=[("Observe activations X","Capture representative layer inputs.\nBuild a randomized activation sketch.\nMinimum sketch budget: 64 tokens."),
         ("Fit an activation basis Q","QR gives the basis directions.\nRank r = 16.\nRefresh every eight applied updates."),
         ("Accumulate projected gradients","S = dYᵀ(XQᵀ)\nShape: output width × 16.\nNo full matrix-gradient buffer."),
         ("Compute an adaptive update","BF16 projected momentum.\nFP32 row-wise second moment.\nLearning rate: 1e−6.")]
    for i,(title,body) in enumerate(top):
        card(ax,xs[i],.61,.218,.29,title,body,PALE_BLUE,11)
        if i<3:
            arrow(ax,(xs[i]+.23,.755),(xs[i+1]-.012,.755))
    ax.plot([.87,.87,.17],[.59,.52,.52],color="#7186a0",linewidth=1.5)
    arrow(ax,(.17,.52),(.17,.465))
    card(ax,.025,.17,.29,.28,"Lift and apply the update","ΔW = UQ updates the original matrix.\nBasis changes allow new directions.\nEmbedding and output head stay fixed.",PALE_GREEN,12)
    card(ax,.355,.17,.29,.28,"Preserve tiny BF16 updates","Four-bit residuals carry rounding error\nacross updates. The model weights\nremain BF16.",PALE_AMBER,12)
    card(ax,.685,.17,.29,.28,"Handle small parameters directly","Norms, biases and depthwise convolutions\nuse FP32 master parameters and\nAdamW state, with zero weight decay.",PALE_GREEN,11.5)
    arrow(ax,(.33,.31),(.34,.31))
    ax.text(.025,.065,"Observed full math run: 1 × RTX 4060 (8 GB), approximately 1.01 GiB peak Torch allocated memory.",fontsize=11.5,weight="bold")
    ax.text(.025,.005,"Torch counters exclude some device/runtime overhead and other processes. Four-bit residual storage is separate from model-weight precision.",fontsize=10,color=MUTED)
    export(fig,"actgra_optimizer_light")


def gif(make_figure, name):
    frames=[]
    for upto in range(1,6):
        fig=make_figure(upto)
        fig.canvas.draw()
        frame=Image.fromarray(np.asarray(fig.canvas.buffer_rgba()).copy()).convert("RGB")
        if frame.width>1500:
            frame=frame.resize((1500,round(frame.height*1500/frame.width)),Image.Resampling.LANCZOS)
        frames.append(frame.convert("P",palette=Image.Palette.ADAPTIVE,colors=256))
        plt.close(fig)
    frames[0].save(ROOT/name,save_all=True,append_images=frames[1:],loop=0,
                   duration=[1100,1100,1100,1100,3000],disposal=2,optimize=False,
                   comment=b"Frames reveal evaluated checkpoints only. No extrapolated performance.")


architecture()
training_cycle()
optimizer()
export(greedy_figure(),"greedy_math500_light")
export(sampled_figure(),"sampled_math500_light")
gif(greedy_figure,"greedy_checkpoint_progress_light.gif")
gif(sampled_figure,"sampled_checkpoint_progress_light.gif")
print(json.dumps({"output":str(ROOT),"png":5,"svg":5,"gif":2}))
