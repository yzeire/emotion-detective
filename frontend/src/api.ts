import type {
  CaseData,
  EmotionAnalysisResult,
  EvaluateResponse,
  HealthResponse,
  ModelInfoResponse,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Sunucu hatası (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`);
  return handleJson<HealthResponse>(res);
}

export async function fetchCase(): Promise<CaseData> {
  const res = await fetch(`${API_BASE}/api/case`);
  return handleJson<CaseData>(res);
}

export async function analyzeEmotion(text: string): Promise<EmotionAnalysisResult> {
  const res = await fetch(`${API_BASE}/api/analyze-emotion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return handleJson<EmotionAnalysisResult>(res);
}

export async function fetchModelInfo(): Promise<ModelInfoResponse> {
  const res = await fetch(`${API_BASE}/api/model-info`);
  return handleJson<ModelInfoResponse>(res);
}

export async function evaluateCase(payload: {
  suspect_id: string;
  reason_id: string;
  evidence_ids: string[];
  collected_evidence_ids: string[];
  player_note: string;
}): Promise<EvaluateResponse> {
  const res = await fetch(`${API_BASE}/api/evaluate-case`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<EvaluateResponse>(res);
}
