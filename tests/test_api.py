"""EMOTION DETECTIVE - Backend API, Model ve Oyun Mantığı Testleri."""

import asyncio
import tempfile
from pathlib import Path

import pytest
from fastapi import HTTPException

from backend.main import (
    AnalyzeRequest,
    EvaluateCaseRequest,
    analyze_emotion,
    evaluate_case,
    get_case,
    get_model_info,
    health_check,
    model_service,
)
from backend.model_service import EMOTION_LABELS, EmotionModelService


@pytest.fixture(scope="module", autouse=True)
def load_model_once():
    model_service.load()


def test_health_and_model_loaded():
    data = asyncio.run(health_check())
    assert data["status"] == "ok"
    assert data["model_loaded"] is True
    assert "model_version" in data


def test_case_endpoint_hides_secret_solution():
    data = asyncio.run(get_case())
    assert "secret_solution" not in data
    assert len(data["suspects"]) == 3
    for suspect in data["suspects"]:
        assert len(suspect["questions"]) >= 4
    assert len(data["evidence"]) >= 5


def test_analyze_emotion_valid_turkish_sentence():
    data = asyncio.run(
        analyze_emotion(
            AnalyzeRequest(text="Ben sadece sigorta panosuna baktım, çok endişeliyim.")
        )
    )
    assert "label" in data
    assert "confidence" in data
    assert "scores" in data
    assert "model_version" in data
    assert "disclaimer" in data
    assert set(data["scores"].keys()) == set(EMOTION_LABELS)
    total_prob = sum(data["scores"].values())
    assert 0.98 <= total_prob <= 1.02
    assert "yalan söylüyor" not in data["disclaimer"].lower()
    assert "suçlu" not in data["label"].lower()


def test_analyze_emotion_invalid_inputs():
    for bad_text in ["", "   \n\t  ", "a" * 501]:
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(analyze_emotion(AnalyzeRequest(text=bad_text)))
        assert exc_info.value.status_code == 422


def test_missing_model_graceful_error():
    with tempfile.TemporaryDirectory() as tmpdir:
        missing_service = EmotionModelService(model_dir=Path(tmpdir) / "nonexistent")
        missing_service.load()
        assert missing_service.model_loaded is False
        assert missing_service.load_error is not None

        orig_loaded = model_service.model_loaded
        try:
            model_service.model_loaded = False
            with pytest.raises(HTTPException) as exc_info:
                asyncio.run(
                    analyze_emotion(
                        AnalyzeRequest(text="Normal bir Türkçe test cümlesi.")
                    )
                )
            assert exc_info.value.status_code == 503
            assert "kullanılamıyor" in str(exc_info.value.detail)
        finally:
            model_service.model_loaded = orig_loaded


def test_evaluate_case_scoring_logic():
    # 1) Eksik kanıt (<2) reddedilmeli
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            evaluate_case(
                EvaluateCaseRequest(
                    suspect_id="mert",
                    reason_id="safety_move",
                    evidence_ids=["K1"],
                    collected_evidence_ids=["K1"],
                )
            )
        )
    assert exc_info.value.status_code == 422

    # 2) Doğru kişi + doğru neden + en az 2 ilgili kanıt -> tam puan (100)
    win_data = asyncio.run(
        evaluate_case(
            EvaluateCaseRequest(
                suspect_id="mert",
                reason_id="safety_move",
                evidence_ids=["K1", "K2", "K6"],
                collected_evidence_ids=["K1", "K2", "K3", "K4", "K5", "K6"],
            )
        )
    )
    assert win_data["solved"] is True
    assert win_data["total_score"] == 100

    # 3) Yanlış neden (ör. hırsızlık) -> tam puan alamaz
    wrong_data = asyncio.run(
        evaluate_case(
            EvaluateCaseRequest(
                suspect_id="mert",
                reason_id="theft_profit",
                evidence_ids=["K4", "K5"],
                collected_evidence_ids=["K4", "K5"],
            )
        )
    )
    assert wrong_data["solved"] is False
    assert wrong_data["total_score"] < 100


def test_model_info_endpoint():
    data = asyncio.run(get_model_info())
    assert data["evaluated"] is True
    assert data["test_metrics"]["accuracy"] > 0.8
    assert data["test_metrics"]["macro_f1"] > 0.8
