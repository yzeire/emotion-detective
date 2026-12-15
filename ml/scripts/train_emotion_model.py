"""
EMOTION DETECTIVE - BERTurk Duygu Sınıflandırma Modeli Eğitim ve Değerlendirme Scripti
"""

import csv
import json
import os
import random
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from torch.utils.data import DataLoader, Dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    get_linear_schedule_with_warmup,
)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
ARTIFACTS_DIR = BASE_DIR / "artifacts" / "emotion-berturk"

MODEL_NAME = os.getenv("BASE_MODEL_NAME", "dbmdz/bert-base-turkish-cased")
MODEL_VERSION = os.getenv("MODEL_VERSION", "berturk-emotion-v1.0")

LABELS = [
    "Öfke",
    "Korku / endişe",
    "Üzüntü",
    "Şaşkınlık",
    "Mutluluk",
    "Nötr",
]
LABEL2ID = {label: idx for idx, label in enumerate(LABELS)}
ID2LABEL = {idx: label for idx, label in enumerate(LABELS)}

SEED = 42
MAX_LENGTH = 96
BATCH_SIZE = 16
EPOCHS = 5
LEARNING_RATE = 3e-5
WEIGHT_DECAY = 0.01


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_csv(path: Path) -> tuple[list[str], list[int]]:
    texts: list[str] = []
    labels: list[int] = []
    with path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            texts.append(row["text"])
            labels.append(LABEL2ID[row["label"]])
    return texts, labels


class EmotionDataset(Dataset):
    def __init__(self, texts: list[str], labels: list[int], tokenizer, max_length: int):
        self.encodings = tokenizer(
            texts,
            truncation=True,
            padding=True,
            max_length=max_length,
            return_tensors="pt",
        )
        self.labels = torch.tensor(labels, dtype=torch.long)

    def __len__(self) -> int:
        return len(self.labels)

    def __getitem__(self, idx: int) -> dict[str, torch.Tensor]:
        return {
            "input_ids": self.encodings["input_ids"][idx],
            "attention_mask": self.encodings["attention_mask"][idx],
            "labels": self.labels[idx],
        }


@torch.no_grad()
def evaluate(model, dataloader, device: torch.device) -> tuple[float, float, list[int], list[int]]:
    model.eval()
    preds: list[int] = []
    trues: list[int] = []
    total_loss = 0.0

    for batch in dataloader:
        input_ids = batch["input_ids"].to(device)
        attention_mask = batch["attention_mask"].to(device)
        labels = batch["labels"].to(device)

        outputs = model(input_ids=input_ids, attention_mask=attention_mask, labels=labels)
        total_loss += outputs.loss.item()
        logits = outputs.logits
        batch_preds = torch.argmax(logits, dim=-1).cpu().tolist()
        preds.extend(batch_preds)
        trues.extend(labels.cpu().tolist())

    avg_loss = total_loss / max(len(dataloader), 1)
    macro_f1 = f1_score(trues, preds, average="macro")
    return avg_loss, macro_f1, trues, preds


def main() -> None:
    set_seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Cihaz: {device} | Temel model: {MODEL_NAME}")

    train_texts, train_labels = load_csv(DATA_DIR / "train.csv")
    val_texts, val_labels = load_csv(DATA_DIR / "val.csv")
    test_texts, test_labels = load_csv(DATA_DIR / "test.csv")

    try:
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME, local_files_only=True)
        model = AutoModelForSequenceClassification.from_pretrained(
            MODEL_NAME,
            num_labels=len(LABELS),
            id2label=ID2LABEL,
            label2id=LABEL2ID,
            local_files_only=True,
        )
    except Exception:
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        model = AutoModelForSequenceClassification.from_pretrained(
            MODEL_NAME,
            num_labels=len(LABELS),
            id2label=ID2LABEL,
            label2id=LABEL2ID,
        )

    model.to(device)

    train_dataset = EmotionDataset(train_texts, train_labels, tokenizer, MAX_LENGTH)
    val_dataset = EmotionDataset(val_texts, val_labels, tokenizer, MAX_LENGTH)
    test_dataset = EmotionDataset(test_texts, test_labels, tokenizer, MAX_LENGTH)

    train_loader = DataLoader(train_dataset, batch_size=BATCH_SIZE, shuffle=True)
    val_loader = DataLoader(val_dataset, batch_size=BATCH_SIZE, shuffle=False)
    test_loader = DataLoader(test_dataset, batch_size=BATCH_SIZE, shuffle=False)

    optimizer = torch.optim.AdamW(model.parameters(), lr=LEARNING_RATE, weight_decay=WEIGHT_DECAY)
    total_steps = len(train_loader) * EPOCHS
    scheduler = get_linear_schedule_with_warmup(
        optimizer,
        num_warmup_steps=max(1, int(total_steps * 0.1)),
        num_training_steps=total_steps,
    )

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    best_val_f1 = -1.0
    history: list[dict] = []

    for epoch in range(1, EPOCHS + 1):
        model.train()
        train_loss = 0.0
        for batch in train_loader:
            optimizer.zero_grad()
            input_ids = batch["input_ids"].to(device)
            attention_mask = batch["attention_mask"].to(device)
            labels = batch["labels"].to(device)

            outputs = model(input_ids=input_ids, attention_mask=attention_mask, labels=labels)
            loss = outputs.loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            scheduler.step()
            train_loss += loss.item()

        avg_train_loss = train_loss / max(len(train_loader), 1)
        val_loss, val_f1, val_trues, val_preds = evaluate(model, val_loader, device)
        val_acc = accuracy_score(val_trues, val_preds)

        epoch_info = {
            "epoch": epoch,
            "train_loss": round(avg_train_loss, 4),
            "val_loss": round(val_loss, 4),
            "val_accuracy": round(val_acc, 4),
            "val_macro_f1": round(val_f1, 4),
        }
        history.append(epoch_info)
        print(
            f"Epoch {epoch}/{EPOCHS} | "
            f"train_loss={avg_train_loss:.4f} | "
            f"val_loss={val_loss:.4f} | "
            f"val_acc={val_acc:.4f} | "
            f"val_macro_f1={val_f1:.4f}"
        )

        if val_f1 > best_val_f1:
            best_val_f1 = val_f1
            model.save_pretrained(ARTIFACTS_DIR)
            tokenizer.save_pretrained(ARTIFACTS_DIR)

    # En iyi modeli yükleyip yalnızca son aşamada test kümesinde değerlendir
    best_model = AutoModelForSequenceClassification.from_pretrained(ARTIFACTS_DIR).to(device)
    test_loss, test_macro_f1, test_trues, test_preds = evaluate(best_model, test_loader, device)
    test_acc = accuracy_score(test_trues, test_preds)
    test_weighted_f1 = f1_score(test_trues, test_preds, average="weighted")

    report = classification_report(
        test_trues,
        test_preds,
        target_names=LABELS,
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(test_trues, test_preds).tolist()

    per_class = {}
    for label in LABELS:
        cls_metrics = report[label]
        per_class[label] = {
            "precision": round(float(cls_metrics["precision"]), 4),
            "recall": round(float(cls_metrics["recall"]), 4),
            "f1": round(float(cls_metrics["f1-score"]), 4),
            "support": int(cls_metrics["support"]),
        }

    metrics_payload = {
        "evaluated": True,
        "model_version": MODEL_VERSION,
        "base_model": MODEL_NAME,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "source": "turkish_emotion_v1.csv (Proje ekibi tarafından etiketlenen kurgu Türkçe veri seti)",
            "license": "MIT",
            "split_method": "Stratified 70% train / 15% validation / 15% test (random_state=42)",
            "train_size": len(train_texts),
            "val_size": len(val_texts),
            "test_size": len(test_texts),
        },
        "hyperparameters": {
            "epochs": EPOCHS,
            "batch_size": BATCH_SIZE,
            "learning_rate": LEARNING_RATE,
            "max_length": MAX_LENGTH,
            "weight_decay": WEIGHT_DECAY,
            "seed": SEED,
        },
        "history": history,
        "test_metrics": {
            "test_loss": round(float(test_loss), 4),
            "accuracy": round(float(test_acc), 4),
            "macro_f1": round(float(test_macro_f1), 4),
            "weighted_f1": round(float(test_weighted_f1), 4),
            "per_class": per_class,
            "confusion_matrix": {
                "labels": LABELS,
                "matrix": cm,
            },
        },
    }

    metrics_path = ARTIFACTS_DIR / "metrics.json"
    metrics_path.write_text(json.dumps(metrics_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n--- TEST SONUÇLARI ---")
    print(f"Accuracy    : {test_acc:.4f}")
    print(f"Macro-F1    : {test_macro_f1:.4f}")
    print(f"Weighted-F1 : {test_weighted_f1:.4f}")
    print("Sınıf Bazlı Metrikler:")
    for lbl, m in per_class.items():
        print(f"  {lbl:16s} -> P={m['precision']:.4f} R={m['recall']:.4f} F1={m['f1']:.4f} (n={m['support']})")
    print(f"\nModel ve metrikler kaydedildi -> {ARTIFACTS_DIR}")


if __name__ == "__main__":
    main()
