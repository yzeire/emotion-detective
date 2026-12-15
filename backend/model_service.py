"""Eğitilmiş Türkçe Transformer duygu analiz modelini yükleme ve tahmin servisi."""

import json
import os
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
from pathlib import Path
from typing import Any

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from backend.config import settings

EMOTION_LABELS = [
    "Öfke",
    "Korku / endişe",
    "Üzüntü",
    "Şaşkınlık",
    "Mutluluk",
    "Nötr",
]

UNCERTAIN_LABEL = "Belirsiz / net bir duygu çıkarımı yapılamadı"


class EmotionModelService:
    def __init__(self, model_dir: Path | None = None) -> None:
        self.model_dir = model_dir or settings.MODEL_DIR
        self.model_version = settings.MODEL_VERSION
        self.confidence_threshold = settings.CONFIDENCE_THRESHOLD
        self.max_text_length = settings.MAX_TEXT_LENGTH

        self.model: Any = None
        self.tokenizer: Any = None
        self.model_loaded: bool = False
        self.load_error: str | None = None
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    def load(self, force: bool = False) -> None:
        """Model ağırlıklarını ve tokenizer'ı diskten yükler. Hata durumunda çökmez."""
        if self.model_loaded and self.model is not None and not force:
            return
        try:
            if not self.model_dir.exists():
                raise FileNotFoundError(
                    f"Eğitilmiş model dizini bulunamadı: {self.model_dir}"
                )
            config_path = self.model_dir / "config.json"
            if not config_path.exists():
                raise FileNotFoundError(
                    f"Model yapılandırması (config.json) bulunamadı: {config_path}"
                )

            self.tokenizer = AutoTokenizer.from_pretrained(
                str(self.model_dir), local_files_only=True
            )
            self.model = AutoModelForSequenceClassification.from_pretrained(
                str(self.model_dir), local_files_only=True
            )
            self.model.to(self.device)
            self.model.eval()
            self.model_loaded = True
            self.load_error = None
        except Exception as exc:
            self.model = None
            self.tokenizer = None
            self.model_loaded = False
            self.load_error = str(exc)

    def validate_text(self, text: str) -> str:
        if text is None or not isinstance(text, str):
            raise ValueError("Metin alanı zorunludur.")
        cleaned = " ".join(text.strip().split())
        if not cleaned:
            raise ValueError("Boş veya yalnızca boşluk içeren metin analiz edilemez.")
        if len(cleaned) > self.max_text_length:
            raise ValueError(
                f"Metin çok uzun (en fazla {self.max_text_length} karakter olabilir)."
            )
        return cleaned

    @torch.no_grad()
    def analyze(self, text: str) -> dict[str, Any]:
        cleaned = self.validate_text(text)

        if not self.model_loaded or self.model is None or self.tokenizer is None:
            raise RuntimeError(
                "Duygu analiz modeli şu anda yüklü değil. Lütfen model ağırlıklarını kontrol edin."
            )

        inputs = self.tokenizer(
            cleaned,
            truncation=True,
            max_length=96,
            return_tensors="pt",
        )
        inputs = {k: v.to(self.device) for k, v in inputs.items()}

        outputs = self.model(**inputs)
        probs = torch.softmax(outputs.logits, dim=-1).squeeze(0).cpu().tolist()

        id2label = self.model.config.id2label
        scores: dict[str, float] = {}
        for idx, prob in enumerate(probs):
            lbl = id2label.get(idx) or id2label.get(str(idx)) or EMOTION_LABELS[idx]
            scores[lbl] = round(float(prob), 4)

        # Tüm 6 sınıfın mevcut olduğundan emin ol
        for lbl in EMOTION_LABELS:
            scores.setdefault(lbl, 0.0)

        top_label = max(scores, key=lambda k: scores[k])
        confidence = round(float(scores[top_label]), 4)
        is_uncertain = confidence < self.confidence_threshold

        display_label = UNCERTAIN_LABEL if is_uncertain else top_label

        if is_uncertain:
            disclaimer = (
                "İfade için güven eşiği düşük; net bir duygu sınıfı öne çıkmadı. "
                "Bu yalnızca dilsel bir ipucudur. Zaman çizelgesi ve diğer kanıtlarla kontrol edin."
            )
        else:
            disclaimer = (
                f"Bu ifadede '{top_label}' sınıfı daha yüksek tahmin edildi; "
                "bu yalnızca dilsel bir ipucudur ve yalan veya suçluluk kanıtı değildir. "
                "Zaman çizelgesi ve diğer kanıtlarla kontrol edin."
            )

        return {
            "label": display_label,
            "raw_top_label": top_label,
            "is_uncertain": is_uncertain,
            "confidence": confidence,
            "scores": scores,
            "model_version": self.model_version,
            "disclaimer": disclaimer,
        }

    def get_model_info(self) -> dict[str, Any]:
        metrics_path = self.model_dir / "metrics.json"
        if metrics_path.exists():
            try:
                data = json.loads(metrics_path.read_text(encoding="utf-8"))
                data["model_loaded"] = self.model_loaded
                data["confidence_threshold"] = self.confidence_threshold
                data["limitations"] = [
                    "Model yalnızca yazılı Türkçe ifadenin dilsel-duygusal tonunu tahmin eder; yalan veya suçluluk tespiti yapmaz.",
                    "Eğitim veri seti proje ekibi tarafından oluşturulan 1.080 kurgu/sentetik Türkçe örnekten oluşur.",
                    "İroni, alay veya çok uzun bağlamlarda tahmin güveni düşebilir.",
                ]
                return data
            except Exception:
                pass

        return {
            "evaluated": False,
            "status_note": "henüz ölçülmedi",
            "model_loaded": self.model_loaded,
            "model_version": self.model_version,
            "base_model": "dbmdz/bert-base-turkish-cased",
            "confidence_threshold": self.confidence_threshold,
            "dataset": {
                "source": "turkish_emotion_v1.csv (Proje ekibi tarafından etiketlenen kurgu Türkçe veri seti)",
                "license": "MIT",
                "split_method": "Stratified 70% train / 15% validation / 15% test",
            },
            "test_metrics": None,
            "limitations": [
                "Model henüz eğitilmedi veya metrik dosyası bulunamadı.",
                "Duygu etiketi tek başına suçlama veya karar sebebi olamaz.",
            ],
        }
