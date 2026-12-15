"""EMOTION DETECTIVE - FastAPI Backend Uygulaması."""

import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.config import BASE_DIR, settings
from backend.model_service import EmotionModelService

model_service = EmotionModelService()


def load_case_data() -> dict[str, Any]:
    if not settings.CASE_FILE_PATH.exists():
        raise FileNotFoundError(f"Vaka dosyası bulunamadı: {settings.CASE_FILE_PATH}")
    return json.loads(settings.CASE_FILE_PATH.read_text(encoding="utf-8"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    model_service.load()
    yield


app = FastAPI(
    title="EMOTION DETECTIVE API",
    description="Türkçe Transformer tabanlı duygu analizi ve Kayıp Lodos vaka servisi",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    text: str = Field(..., description="Analiz edilecek Türkçe ifade metni")


class EvaluateCaseRequest(BaseModel):
    suspect_id: str = Field(..., min_length=1)
    reason_id: str = Field(..., min_length=1)
    evidence_ids: list[str] = Field(default_factory=list)
    collected_evidence_ids: list[str] = Field(default_factory=list)
    player_note: str = Field(default="")


@app.get("/api/health")
async def health_check() -> dict[str, Any]:
    return {
        "status": "ok" if model_service.model_loaded else "degraded",
        "model_version": model_service.model_version,
        "model_loaded": model_service.model_loaded,
        "error": model_service.load_error,
    }


@app.get("/api/case")
async def get_case() -> dict[str, Any]:
    try:
        case_data = load_case_data()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    # Gizli çözüm alanını istemciye kesinlikle gönderme
    public_case = {k: v for k, v in case_data.items() if k != "secret_solution"}
    return public_case


@app.post("/api/analyze-emotion")
async def analyze_emotion(payload: AnalyzeRequest) -> dict[str, Any]:
    try:
        model_service.validate_text(payload.text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not model_service.model_loaded:
        raise HTTPException(
            status_code=503,
            detail="Analiz şu anda kullanılamıyor: Duygu analiz modeli yüklenemedi.",
        )

    try:
        return model_service.analyze(payload.text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/api/model-info")
async def get_model_info() -> dict[str, Any]:
    return model_service.get_model_info()


@app.post("/api/evaluate-case")
async def evaluate_case(payload: EvaluateCaseRequest) -> dict[str, Any]:
    case_data = load_case_data()
    solution = case_data["secret_solution"]
    all_evidence = {ev["id"]: ev for ev in case_data["evidence"]}

    selected_evidence = list(dict.fromkeys(payload.evidence_ids))
    if len(selected_evidence) < 2:
        raise HTTPException(
            status_code=422,
            detail="Final kararında en az iki dayanak kanıt seçmelisiniz.",
        )

    invalid_ids = [eid for eid in selected_evidence if eid not in all_evidence]
    if invalid_ids:
        raise HTTPException(
            status_code=422,
            detail=f"Geçersiz kanıt kimliği: {', '.join(invalid_ids)}",
        )

    # Skorlama (toplam 100 puan):
    # - Doğru kişi/eylem: 40 puan
    # - Doğru neden: 30 puan
    # - Kanıtlarla destekleme: 20 puan
    # - Gerekçenin tutarlılığı: 10 puan
    suspect_correct = payload.suspect_id == solution["responsible_suspect_id"]
    reason_correct = payload.reason_id == solution["correct_reason_id"]

    relevant_pool = set(solution["required_evidence_ids"]) | set(
        solution.get("supporting_evidence_ids", [])
    )
    matched_relevant = [eid for eid in selected_evidence if eid in relevant_pool]
    core_required = set(solution["required_evidence_ids"])
    matched_core = [eid for eid in selected_evidence if eid in core_required]

    suspect_score = 40 if suspect_correct else 0
    reason_score = 30 if reason_correct else 0

    if len(matched_relevant) >= 2 and len(matched_core) >= 1:
        evidence_score = 20 if len(matched_core) >= 2 else 15
    elif len(matched_relevant) == 1:
        evidence_score = 10
    else:
        evidence_score = 0

    consistency_score = 0
    if suspect_correct and reason_correct and len(matched_relevant) >= 2:
        consistency_score = 10
    elif (suspect_correct or reason_correct) and len(matched_relevant) >= 1:
        consistency_score = 5

    total_score = suspect_score + reason_score + evidence_score + consistency_score

    collected_set = set(payload.collected_evidence_ids) | set(selected_evidence)
    missed_evidence = [
        {
            "id": ev["id"],
            "title": ev["title"],
            "summary": ev["summary"],
        }
        for ev in case_data["evidence"]
        if ev["id"] not in collected_set
    ]

    is_solved = suspect_correct and reason_correct and len(matched_relevant) >= 2

    return {
        "solved": is_solved,
        "total_score": total_score,
        "max_score": 100,
        "breakdown": {
            "suspect_score": suspect_score,
            "suspect_max": 40,
            "reason_score": reason_score,
            "reason_max": 30,
            "evidence_score": evidence_score,
            "evidence_max": 20,
            "consistency_score": consistency_score,
            "consistency_max": 10,
        },
        "feedback": (
            "Tebrikler Dedektif! Duygusal ipuçlarını tek başına hüküm olarak kullanmayıp "
            "zaman çizelgesi ve teknik kanıtlarla doğrulayarak Kayıp Lodos vakasını çözdünüz."
            if is_solved
            else "Kararınızda bazı eksikler veya tutarsızlıklar var. Aşağıdaki gerçek vaka çözümünü ve kaçırılan kanıtları inceleyin."
        ),
        "solution": {
            "responsible_suspect_id": solution["responsible_suspect_id"],
            "correct_reason_id": solution["correct_reason_id"],
            "required_evidence_ids": solution["required_evidence_ids"],
            "supporting_evidence_ids": solution.get("supporting_evidence_ids", []),
            "explanation": solution["explanation"],
        },
        "missed_evidence": missed_evidence,
    }


# Üretim / Docker ortamında frontend/dist varsa static olarak sun
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint bulunamadı.")
        target = FRONTEND_DIST / full_path
        if full_path and target.exists() and target.is_file():
            return FileResponse(str(target))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
