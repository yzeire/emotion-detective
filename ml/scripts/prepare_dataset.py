"""
EMOTION DETECTIVE - Veri İnceleme ve Stratified Train/Val/Test Bölme Scripti
"""

import csv
import json
from collections import Counter
from pathlib import Path
from sklearn.model_selection import train_test_split

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
INPUT_CSV = DATA_DIR / "turkish_emotion_v1.csv"

EXPECTED_LABELS = [
    "Öfke",
    "Korku / endişe",
    "Üzüntü",
    "Şaşkınlık",
    "Mutluluk",
    "Nötr",
]


def main() -> None:
    if not INPUT_CSV.exists():
        raise FileNotFoundError(f"Veri dosyası bulunamadı: {INPUT_CSV}")

    records: list[dict[str, str]] = []
    seen_texts: set[str] = set()
    duplicates_removed = 0
    empty_removed = 0

    with INPUT_CSV.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            text = " ".join((row.get("text") or "").strip().split())
            label = (row.get("label") or "").strip()
            if not text or not label:
                empty_removed += 1
                continue
            if label not in EXPECTED_LABELS:
                raise ValueError(f"Beklenmeyen etiket: {label}")
            key = text.lower()
            if key in seen_texts:
                duplicates_removed += 1
                continue
            seen_texts.add(key)
            records.append({"text": text, "label": label})

    texts = [r["text"] for r in records]
    labels = [r["label"] for r in records]

    # %70 train, %30 temp -> sonra temp %50/%50 val ve test (%15 / %15)
    X_train, X_temp, y_train, y_temp = train_test_split(
        texts,
        labels,
        test_size=0.30,
        random_state=42,
        stratify=labels,
    )
    X_val, X_test, y_val, y_test = train_test_split(
        X_temp,
        y_temp,
        test_size=0.50,
        random_state=42,
        stratify=y_temp,
    )

    # Veri sızıntısı kontrolü
    assert set(X_train).isdisjoint(set(X_val)), "Train-Val veri sızıntısı!"
    assert set(X_train).isdisjoint(set(X_test)), "Train-Test veri sızıntısı!"
    assert set(X_val).isdisjoint(set(X_test)), "Val-Test veri sızıntısı!"

    splits = {
        "train": list(zip(X_train, y_train)),
        "val": list(zip(X_val, y_val)),
        "test": list(zip(X_test, y_test)),
    }

    for split_name, rows in splits.items():
        out_path = DATA_DIR / f"{split_name}.csv"
        with out_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["text", "label"])
            writer.writerows(rows)

    stats = {
        "total_samples": len(records),
        "empty_removed": empty_removed,
        "duplicates_removed": duplicates_removed,
        "num_classes": len(EXPECTED_LABELS),
        "labels": EXPECTED_LABELS,
        "overall_distribution": dict(Counter(labels)),
        "splits": {
            name: {
                "count": len(rows),
                "distribution": dict(Counter(lbl for _, lbl in rows)),
            }
            for name, rows in splits.items()
        },
        "split_ratio": "70% train / 15% val / 15% test (stratified, random_state=42)",
    }

    stats_path = DATA_DIR / "dataset_stats.json"
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print("Veri seti inceleme ve bölme tamamlandı.")


if __name__ == "__main__":
    main()
