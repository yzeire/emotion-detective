export type ScreenId =
  | 'menu'
  | 'briefing'
  | 'interrogation'
  | 'evidence'
  | 'decision'
  | 'result'
  | 'model-info';

export interface TimelineEvent {
  time: string;
  event: string;
  source: string;
}

export interface QuestionItem {
  id: string;
  question: string;
  answer: string;
}

export interface Suspect {
  id: string;
  name: string;
  role: string;
  avatar_initials: string;
  accent_color: string;
  relations: string;
  initial_statement: string;
  questions: QuestionItem[];
}

export interface EvidenceItem {
  id: string;
  title: string;
  category: string;
  timestamp: string;
  summary: string;
  details: string;
  hint: string;
}

export interface DecisionOption {
  id: string;
  label: string;
}

export interface CaseData {
  case_id: string;
  title: string;
  subtitle: string;
  location: string;
  incident_time: string;
  summary: string;
  briefing_objectives: string[];
  initial_timeline: TimelineEvent[];
  suspects: Suspect[];
  evidence: EvidenceItem[];
  decision_options: {
    suspects: DecisionOption[];
    reasons: DecisionOption[];
  };
}

export interface EmotionAnalysisResult {
  label: string;
  raw_top_label: string;
  is_uncertain: boolean;
  confidence: number;
  scores: Record<string, number>;
  model_version: string;
  disclaimer: string;
}

export interface QuestionLogEntry {
  questionId: string;
  question: string;
  answer: string;
  analysis?: EmotionAnalysisResult;
  analysisError?: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  model_version: string;
  model_loaded: boolean;
  error?: string | null;
}

export interface ClassMetric {
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface ModelInfoResponse {
  evaluated: boolean;
  status_note?: string;
  model_loaded: boolean;
  model_version: string;
  base_model: string;
  confidence_threshold: number;
  dataset: {
    source: string;
    license: string;
    split_method: string;
    train_size?: number;
    val_size?: number;
    test_size?: number;
  };
  hyperparameters?: Record<string, number>;
  test_metrics: {
    test_loss: number;
    accuracy: number;
    macro_f1: number;
    weighted_f1: number;
    per_class: Record<string, ClassMetric>;
    confusion_matrix: {
      labels: string[];
      matrix: number[][];
    };
  } | null;
  limitations: string[];
}

export interface EvaluateResponse {
  solved: boolean;
  total_score: number;
  max_score: number;
  breakdown: {
    suspect_score: number;
    suspect_max: number;
    reason_score: number;
    reason_max: number;
    evidence_score: number;
    evidence_max: number;
    consistency_score: number;
    consistency_max: number;
  };
  feedback: string;
  solution: {
    responsible_suspect_id: string;
    correct_reason_id: string;
    required_evidence_ids: string[];
    supporting_evidence_ids: string[];
    explanation: string;
  };
  missed_evidence: Array<{
    id: string;
    title: string;
    summary: string;
  }>;
}
