import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


def save_model_plots(destination, metrics, curves, threshold_curve):
    for key, points in curves.items():
        labels = {"pr": ("Recall", "Precision"), "roc": ("False-positive rate", "True-positive rate"),
                  "calibration": ("Mean predicted probability", "Observed fraud proportion")}
        fig, ax = plt.subplots()
        ax.plot([p["x"] for p in points], [p["y"] for p in points], color="#007F5F")
        ax.set(xlabel=labels[key][0], ylabel=labels[key][1], title=key.upper())
        fig.savefig(destination / f"{key}.png", dpi=125, bbox_inches="tight")
        plt.close(fig)
    fig, ax = plt.subplots()
    matrix = [[metrics["tn"], metrics["fp"]], [metrics["fn"], metrics["tp"]]]
    ax.imshow(np.log1p(matrix), cmap="Greens")
    for i, row in enumerate(matrix):
        for j, value in enumerate(row):
            ax.text(j, i, str(value), ha="center", va="center",
                    color="white" if np.log1p(value) > np.log1p(np.max(matrix)) * .68 else "#0C2118")
    ax.set(xticks=[0, 1], yticks=[0, 1], xlabel="Predicted", ylabel="Actual")
    fig.savefig(destination / "confusion.png", dpi=125, bbox_inches="tight")
    plt.close(fig)
    if not threshold_curve:
        return
    fig, ax = plt.subplots()
    ax.plot([p["threshold"] for p in threshold_curve], [p["cost"] for p in threshold_curve], color="#007F5F")
    ax.set(xlabel="Threshold", ylabel="Illustrative cost", yscale="symlog")
    fig.savefig(destination / "threshold.png", dpi=125, bbox_inches="tight")
    plt.close(fig)


def comparison_artifacts(destination, models, importance, insights):
    fig, ax = plt.subplots(figsize=(9, 6))
    ranking = sorted(models, key=lambda row: row["metrics"]["average_precision"])
    ax.barh([row["id"] for row in ranking], [row["metrics"]["average_precision"] for row in ranking], color="#007F5F")
    ax.set(xlabel="Average precision · validation", xlim=(0, 1))
    fig.savefig(destination / "model_comparison.png", dpi=125, bbox_inches="tight")
    plt.close(fig)
    fig, ax = plt.subplots()
    ranked = importance[:12][::-1]
    ax.barh([row["feature"] for row in ranked], [row["importance"] for row in ranked], color="#55A630")
    ax.set(xlabel="Mean absolute SHAP value · validation sample")
    fig.savefig(destination / "feature_importance.png", dpi=125, bbox_inches="tight")
    plt.close(fig)
    fig, axs = plt.subplots(1, 2, figsize=(11, 4))
    axs[0].bar(["Legitimate", "Fraud"], [insights["rows"] - insights["fraud"], insights["fraud"]], color=["#007F5F", "#AACC00"])
    axs[0].set(yscale="log", ylabel="Raw rows (log scale)")
    amounts = insights["features"]["Amount"]
    for label in ("train", "validation"):
        counts = np.asarray(amounts[label])
        axs[1].stairs(counts / counts.sum(), amounts["edges"], label=label)
    axs[1].set(xlabel="Amount (tails clipped)", ylabel="Share of split")
    axs[1].legend()
    fig.savefig(destination / "dataset.png", dpi=125, bbox_inches="tight")
    plt.close(fig)
