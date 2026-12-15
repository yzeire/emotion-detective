import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  FileSearch,
  FolderOpen,
  Gavel,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  analyzeEmotion,
  evaluateCase,
  fetchCase,
  fetchHealth,
  fetchModelInfo,
} from './api';
import type {
  CaseData,
  EvaluateResponse,
  HealthResponse,
  ModelInfoResponse,
  QuestionItem,
  QuestionLogEntry,
  ScreenId,
} from './types';

const STORAGE_KEY = 'emotion_detective_state_v1';

interface SavedGameState {
  screen: ScreenId;
  selectedSuspectId: string;
  interrogations: Record<string, QuestionLogEntry[]>;
  collectedEvidence: string[];
  evidenceLinks: Record<string, string[]>; // evidenceId -> suspectIds[]
  playerNote: string;
  decisionSuspect: string;
  decisionReason: string;
  decisionEvidence: string[];
  evaluationResult: EvaluateResponse | null;
}

const DEFAULT_STATE: SavedGameState = {
  screen: 'menu',
  selectedSuspectId: 'mert',
  interrogations: {},
  collectedEvidence: [],
  evidenceLinks: {},
  playerNote: '',
  decisionSuspect: '',
  decisionReason: '',
  decisionEvidence: [],
  evaluationResult: null,
};

function loadSavedState(): SavedGameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return DEFAULT_STATE;
  }
}

export default function App() {
  const [gameState, setGameState] = useState<SavedGameState>(loadSavedState);
  const [caseData, setCaseData] = useState<CaseData | null>(null);
  const [caseError, setCaseError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [modelInfo, setModelInfo] = useState<ModelInfoResponse | null>(null);
  const [analyzingKey, setAnalyzingKey] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gameState));
    } catch {
      // ignore storage quota errors
    }
  }, [gameState]);

  useEffect(() => {
    fetchCase()
      .then((data) => {
        setCaseData(data);
        setCaseError(null);
      })
      .catch((err: Error) => {
        setCaseError(err.message || 'Vaka verisi yüklenemedi.');
      });

    fetchHealth()
      .then(setHealth)
      .catch(() =>
        setHealth({
          status: 'degraded',
          model_version: 'bilinmiyor',
          model_loaded: false,
          error: 'Backend API bağlantısı kurulamadı.',
        })
      );
  }, []);

  useEffect(() => {
    if (gameState.screen === 'model-info' && !modelInfo) {
      fetchModelInfo()
        .then(setModelInfo)
        .catch(() => {
          // handled gracefully in view
        });
    }
  }, [gameState.screen, modelInfo]);

  const setScreen = (screen: ScreenId) => {
    setGameState((prev) => ({ ...prev, screen }));
  };

  const resetGame = (targetScreen: ScreenId = 'briefing') => {
    const fresh: SavedGameState = { ...DEFAULT_STATE, screen: targetScreen };
    setGameState(fresh);
    setDecisionError(null);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  };

  const suspectsInterrogatedCount = useMemo(() => {
    if (!caseData) return 0;
    return caseData.suspects.filter(
      (s) => (gameState.interrogations[s.id]?.length ?? 0) > 0
    ).length;
  }, [caseData, gameState.interrogations]);

  const hasProgress =
    Object.keys(gameState.interrogations).length > 0 ||
    gameState.collectedEvidence.length > 0 ||
    gameState.evaluationResult !== null;

  const selectedSuspect = useMemo(() => {
    if (!caseData) return null;
    return (
      caseData.suspects.find((s) => s.id === gameState.selectedSuspectId) ||
      caseData.suspects[0]
    );
  }, [caseData, gameState.selectedSuspectId]);

  const handleAskQuestion = async (suspectId: string, q: QuestionItem) => {
    const opKey = `${suspectId}:${q.id}`;
    setAnalyzingKey(opKey);

    // Önce tanığın cevabını diyalog listesine ekle (model başarısız olsa da akış sürsün)
    setGameState((prev) => {
      const existing = prev.interrogations[suspectId] || [];
      const alreadyIdx = existing.findIndex((item) => item.questionId === q.id);
      const nextEntry: QuestionLogEntry = {
        questionId: q.id,
        question: q.question,
        answer: q.answer,
      };
      const updated =
        alreadyIdx >= 0
          ? existing.map((item, idx) => (idx === alreadyIdx ? nextEntry : item))
          : [...existing, nextEntry];

      return {
        ...prev,
        interrogations: {
          ...prev.interrogations,
          [suspectId]: updated,
        },
      };
    });

    try {
      const analysis = await analyzeEmotion(q.answer);
      setGameState((prev) => {
        const list = prev.interrogations[suspectId] || [];
        return {
          ...prev,
          interrogations: {
            ...prev.interrogations,
            [suspectId]: list.map((item) =>
              item.questionId === q.id
                ? { ...item, analysis, analysisError: undefined }
                : item
            ),
          },
        };
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Analiz şu anda kullanılamıyor.';
      setGameState((prev) => {
        const list = prev.interrogations[suspectId] || [];
        return {
          ...prev,
          interrogations: {
            ...prev.interrogations,
            [suspectId]: list.map((item) =>
              item.questionId === q.id
                ? { ...item, analysisError: `Analiz şu anda kullanılamıyor (${message})` }
                : item
            ),
          },
        };
      });
    } finally {
      setAnalyzingKey(null);
    }
  };

  const toggleCollectEvidence = (evidenceId: string) => {
    setGameState((prev) => {
      const exists = prev.collectedEvidence.includes(evidenceId);
      const nextCollected = exists
        ? prev.collectedEvidence
        : [...prev.collectedEvidence, evidenceId];
      return { ...prev, collectedEvidence: nextCollected };
    });
  };

  const toggleEvidenceLink = (evidenceId: string, suspectId: string) => {
    setGameState((prev) => {
      const current = prev.evidenceLinks[evidenceId] || [];
      const exists = current.includes(suspectId);
      const updated = exists
        ? current.filter((id) => id !== suspectId)
        : [...current, suspectId];
      return {
        ...prev,
        evidenceLinks: {
          ...prev.evidenceLinks,
          [evidenceId]: updated,
        },
      };
    });
  };

  const toggleDecisionEvidence = (evidenceId: string) => {
    setGameState((prev) => {
      const exists = prev.decisionEvidence.includes(evidenceId);
      const updated = exists
        ? prev.decisionEvidence.filter((id) => id !== evidenceId)
        : [...prev.decisionEvidence, evidenceId];
      return { ...prev, decisionEvidence: updated };
    });
  };

  const handleSubmitDecision = async () => {
    setDecisionError(null);
    if (!gameState.decisionSuspect) {
      setDecisionError('Lütfen sorumlu gördüğünüz kişiyi seçin.');
      return;
    }
    if (!gameState.decisionReason) {
      setDecisionError('Lütfen olayın gerekçesini / açıklamasını seçin.');
      return;
    }
    if (gameState.decisionEvidence.length < 2) {
      setDecisionError('Kararınızı desteklemek için en az iki kanıt seçmelisiniz.');
      return;
    }

    setSubmittingDecision(true);
    try {
      const res = await evaluateCase({
        suspect_id: gameState.decisionSuspect,
        reason_id: gameState.decisionReason,
        evidence_ids: gameState.decisionEvidence,
        collected_evidence_ids: gameState.collectedEvidence,
        player_note: gameState.playerNote,
      });
      setGameState((prev) => ({
        ...prev,
        evaluationResult: res,
        screen: 'result',
      }));
    } catch (err) {
      setDecisionError(
        err instanceof Error ? err.message : 'Karar değerlendirilirken hata oluştu.'
      );
    } finally {
      setSubmittingDecision(false);
    }
  };

  const mergedTimeline = useMemo(() => {
    if (!caseData) return [];
    const base = caseData.initial_timeline.map((item) => ({
      time: item.time,
      title: item.source,
      text: item.event,
      isEvidence: false,
    }));
    const collectedEvs = caseData.evidence
      .filter((ev) => gameState.collectedEvidence.includes(ev.id))
      .map((ev) => ({
        time: ev.timestamp,
        title: `${ev.id} — ${ev.title}`,
        text: ev.summary,
        isEvidence: true,
      }));
    return [...base, ...collectedEvs].sort((a, b) => a.time.localeCompare(b.time));
  }, [caseData, gameState.collectedEvidence]);

  const showTracker =
    gameState.screen !== 'menu' &&
    gameState.screen !== 'model-info' &&
    caseData !== null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand"
            onClick={() => setScreen('menu')}
            aria-label="Ana menüye dön"
          >
            <div className="brand-badge">ED</div>
            <div>
              <div className="brand-title">EMOTION DETECTIVE</div>
              <div className="brand-sub">Kayıp Lodos • Türkçe Duygu Analizi</div>
            </div>
          </button>

          <nav className="topbar-nav" aria-label="Ana gezinme">
            <button
              type="button"
              className={`nav-pill ${gameState.screen === 'briefing' ? 'active' : ''}`}
              onClick={() => setScreen('briefing')}
            >
              <FolderOpen size={15} /> Brifing
            </button>
            <button
              type="button"
              className={`nav-pill ${gameState.screen === 'interrogation' ? 'active' : ''}`}
              onClick={() => setScreen('interrogation')}
            >
              <Users size={15} /> Sorgu ({suspectsInterrogatedCount}/3)
            </button>
            <button
              type="button"
              className={`nav-pill ${gameState.screen === 'evidence' ? 'active' : ''}`}
              onClick={() => setScreen('evidence')}
            >
              <FileSearch size={15} /> Kanıt Panosu ({gameState.collectedEvidence.length}/
              {caseData?.evidence.length ?? 6})
            </button>
            <button
              type="button"
              className={`nav-pill amber ${gameState.screen === 'decision' ? 'active' : ''}`}
              onClick={() => setScreen('decision')}
            >
              <Gavel size={15} /> Final Kararı
            </button>
            <button
              type="button"
              className={`nav-pill ${gameState.screen === 'model-info' ? 'active' : ''}`}
              onClick={() => setScreen('model-info')}
            >
              <Brain size={15} /> Model Bilgisi
            </button>
          </nav>
        </div>
      </header>

      {showTracker && caseData && (
        <div className="tracker-bar">
          <div className="tracker-inner">
            <div className="tracker-items">
              <span className="tracker-chip">
                <Users size={14} color="#2dd4bf" />
                Sorgulanan: <strong>{suspectsInterrogatedCount}/3</strong>
              </span>
              <span className="tracker-chip">
                <FileSearch size={14} color="#fbbf24" />
                Toplanan Kanıt:{' '}
                <strong>
                  {gameState.collectedEvidence.length}/{caseData.evidence.length}
                </strong>
              </span>
              <span className="tracker-chip">
                <Clock size={14} color="#94a3b8" />
                Kalan Görev:{' '}
                <strong>
                  {suspectsInterrogatedCount < 3
                    ? `${3 - suspectsInterrogatedCount} tanık daha sorgula`
                    : gameState.collectedEvidence.length < 2
                    ? 'En az 2 kanıt topla'
                    : 'Final kararına hazır'}
                </strong>
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '5px 10px', fontSize: '0.8rem' }}
              onClick={() => resetGame('briefing')}
            >
              <RotateCcw size={14} /> Oyunu Sıfırla
            </button>
          </div>
        </div>
      )}

      <main className="main-container">
        {caseError && (
          <div className="notice-box notice-danger" style={{ marginBottom: 16 }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Vaka verisi yüklenemedi:</strong> {caseError}
            </div>
          </div>
        )}

        {health && !health.model_loaded && (
          <div className="notice-box notice-amber" style={{ marginBottom: 16 }}>
            <ShieldAlert size={18} />
            <div>
              <strong>Model uyarısı:</strong> Duygu analiz modeli şu anda yüklü değil (
              {health.error || 'servis beklemede'}). Kanıt toplama ve vaka akışı yine de
              devam eder.
            </div>
          </div>
        )}

        {/* 1. ANA MENÜ */}
        {gameState.screen === 'menu' && (
          <section className="hero-grid">
            <div className="card">
              <span className="badge badge-teal">
                <Sparkles size={13} /> YARIŞMA PROJESİ • BERTURK DUYGU ANALİZİ
              </span>
              <h1 className="hero-title">EMOTION DETECTIVE</h1>
              <p className="hero-lead">
                <strong>Kayıp Lodos:</strong> Duygusal ipuçlarıyla gizem çözme oyunu.
                Üç tanığı sorgulayın, eğitilmiş Türkçe Transformer modelinin duygu
                olasılıklarını inceleyin, fiziksel ve dijital kanıtları birleştirerek
                gerçeği ortaya çıkarın.
              </p>

              <div className="hero-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    hasProgress ? setScreen('interrogation') : resetGame('briefing')
                  }
                >
                  <FolderOpen size={17} />
                  {hasProgress ? 'Soruşturmaya Devam Et' : 'Vaka Dosyasını Aç'}
                </button>
                {hasProgress && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => resetGame('briefing')}
                  >
                    <RotateCcw size={16} /> Yeni Oyun Başlat
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setScreen('model-info')}
                >
                  <Brain size={16} /> Model Hakkında Bilgi
                </button>
              </div>

              <div className="notice-box notice-amber">
                <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Önemli Kural:</strong> Yapay zekâ duygu analizi yalan veya
                  suçluluk tespiti yapmaz; yalnızca yazılı ifadenin dilsel-duygusal
                  tonuna dair olasılıksal bir ipucu sunar. Son karar kanıtlara
                  dayanmalıdır.
                </div>
              </div>
            </div>

            <div className="card">
              <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>
                <HelpCircle
                  size={18}
                  style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                />
                Nasıl Oynanır?
              </h2>
              <ol
                style={{
                  paddingLeft: 18,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <li>
                  <strong>Vaka Brifingi:</strong> Kayıp Lodos prototipi olayının
                  özetini ve başlangıç zaman çizelgesini inceleyin.
                </li>
                <li>
                  <strong>Sorgulama:</strong> Mert, Derya ve Ege’ye hazır sorular
                  yöneltin. Her yanıt gerçek zamanlı olarak eğitilmiş BERTurk
                  modeline gönderilir.
                </li>
                <li>
                  <strong>Kanıt Panosu:</strong> Sensör, erişim ve bakım kayıtlarını
                  toplayın; zaman çizelgesi üzerinde şüphelilerle ilişkilendirin.
                </li>
                <li>
                  <strong>Final Kararı:</strong> Sorumlu kişiyi, olayın gerçek
                  nedenini ve en az iki dayanak kanıtı seçerek vakayı kapatın.
                </li>
              </ol>

              <div
                className="card-elevated"
                style={{ marginTop: 16, fontSize: '0.85rem' }}
              >
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
                  Canlı Sistem Durumu
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    className={`badge ${
                      health?.model_loaded ? 'badge-success' : 'badge-amber'
                    }`}
                  >
                    {health?.model_loaded ? 'Model Hazır' : 'Model Beklemede'}
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {health?.model_version || 'berturk-emotion-v1.0'}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 2. VAKA BRİFİNGİ */}
        {gameState.screen === 'briefing' && caseData && (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span className="badge badge-amber">OLAY DOSYASI • {caseData.case_id.toUpperCase()}</span>
                <h1 style={{ margin: '8px 0 4px', fontSize: '1.7rem' }}>{caseData.title}</h1>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  Yer: {caseData.location} • Olay Saati: {caseData.incident_time}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setScreen('interrogation')}
              >
                Soruşturmaya Başla
              </button>
            </div>

            <div className="card-elevated">
              <h2 style={{ marginTop: 0, fontSize: '1.05rem', color: 'var(--teal)' }}>
                Olay Özeti
              </h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{caseData.summary}</p>
            </div>

            <div className="hero-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="card-elevated">
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Başlangıç Zaman Çizelgesi</h3>
                <div className="timeline-list">
                  {caseData.initial_timeline.map((item, idx) => (
                    <div key={idx} className="timeline-item">
                      <div style={{ fontWeight: 700, color: 'var(--teal)', fontSize: '0.88rem' }}>
                        {item.time} — {item.source}
                      </div>
                      <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                        {item.event}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-elevated">
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Araştırma Hedefleri</h3>
                <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {caseData.briefing_objectives.map((obj, idx) => (
                    <li key={idx}>{obj}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* 3. SORGU EKRANI (DEDEKTİF MASASI) */}
        {gameState.screen === 'interrogation' && caseData && selectedSuspect && (
          <section className="desk-grid">
            <aside className="suspect-list" aria-label="Şüpheliler">
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', paddingLeft: 4 }}>
                TANIKLAR VE ŞÜPHELİLER
              </div>
              {caseData.suspects.map((suspect) => {
                const askedCount = gameState.interrogations[suspect.id]?.length ?? 0;
                const isSelected = suspect.id === selectedSuspect.id;
                return (
                  <button
                    key={suspect.id}
                    type="button"
                    className={`suspect-card-btn ${isSelected ? 'selected' : ''}`}
                    onClick={() =>
                      setGameState((prev) => ({ ...prev, selectedSuspectId: suspect.id }))
                    }
                  >
                    <div className={`avatar ${suspect.accent_color}`}>
                      {suspect.avatar_initials}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700 }}>{suspect.name}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {suspect.role}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <span
                          className={`badge ${
                            askedCount > 0 ? 'badge-teal' : 'badge-muted'
                          }`}
                        >
                          {askedCount}/{suspect.questions.length} soru soruldu
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

              <div className="card-elevated" style={{ marginTop: 6 }}>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  Sonraki Adım
                </div>
                <button
                  type="button"
                  className="btn btn-amber"
                  style={{ width: '100%' }}
                  onClick={() => setScreen('evidence')}
                >
                  <FileSearch size={16} /> Kanıt Panosuna Geç
                </button>
              </div>
            </aside>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Şüpheli Profili */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 14,
                  borderBottom: '1px solid var(--border-subtle)',
                  paddingBottom: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div className={`avatar ${selectedSuspect.accent_color}`} style={{ width: 54, height: 54 }}>
                  {selectedSuspect.avatar_initials}
                </div>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <h2 style={{ margin: 0, fontSize: '1.3rem' }}>{selectedSuspect.name}</h2>
                  <div style={{ color: 'var(--teal)', fontSize: '0.9rem', fontWeight: 600 }}>
                    {selectedSuspect.role}
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                    {selectedSuspect.relations}
                  </p>
                </div>
              </div>

              {/* İlk İfade */}
              <div className="card-elevated">
                <div style={{ fontSize: '0.78rem', color: 'var(--amber)', fontWeight: 700, marginBottom: 4 }}>
                  İLK İFADE
                </div>
                <div style={{ fontSize: '0.94rem' }}>“{selectedSuspect.initial_statement}”</div>
              </div>

              {/* Soru Seçenekleri */}
              <div>
                <h3 style={{ margin: '0 0 10px', fontSize: '0.98rem' }}>
                  Soru Seçin (Cevaplar BERTurk Modeliyle Analiz Edilir)
                </h3>
                <div className="question-grid">
                  {selectedSuspect.questions.map((q) => {
                    const existing = (gameState.interrogations[selectedSuspect.id] || []).find(
                      (item) => item.questionId === q.id
                    );
                    const isBusy = analyzingKey === `${selectedSuspect.id}:${q.id}`;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        disabled={isBusy}
                        className={`question-btn ${existing ? 'asked' : ''}`}
                        onClick={() => handleAskQuestion(selectedSuspect.id, q)}
                      >
                        <span style={{ fontWeight: 600 }}>{q.question}</span>
                        <span style={{ fontSize: '0.76rem', color: 'var(--teal)' }}>
                          {isBusy
                            ? 'Model analiz ediyor...'
                            : existing
                            ? '✓ Soruldu (tekrar analiz et)'
                            : 'Sor ve analiz et →'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Diyalog ve Duygu Analiz Paneli */}
              <div className="dialogue-box">
                {(gameState.interrogations[selectedSuspect.id] || []).length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', padding: '12px 0' }}>
                    Henüz bu tanığa soru sormadınız. Yukarıdan bir soru seçerek sorgulamayı başlatın.
                  </div>
                ) : (
                  (gameState.interrogations[selectedSuspect.id] || []).map((entry) => {
                    const isBusy = analyzingKey === `${selectedSuspect.id}:${entry.questionId}`;
                    const sortedScores = entry.analysis
                      ? Object.entries(entry.analysis.scores).sort((a, b) => b[1] - a[1])
                      : [];

                    return (
                      <div
                        key={entry.questionId}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          paddingTop: 10,
                          borderTop: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="bubble-question">
                          <strong>Dedektif:</strong> {entry.question}
                        </div>
                        <div className="bubble-answer">
                          <strong>{selectedSuspect.name}:</strong> “{entry.answer}”
                        </div>

                        {isBusy && (
                          <div className="analysis-panel" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Loader2 size={16} className="spin" />
                            <span>Türkçe Transformer modeli duygu tonunu analiz ediyor...</span>
                          </div>
                        )}

                        {!isBusy && entry.analysisError && (
                          <div className="notice-box notice-danger" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                            <div>
                              <strong>Uyarı:</strong> {entry.analysisError}
                            </div>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                              onClick={() => {
                                const qObj = selectedSuspect.questions.find(
                                  (item) => item.id === entry.questionId
                                );
                                if (qObj) handleAskQuestion(selectedSuspect.id, qObj);
                              }}
                            >
                              <RefreshCw size={14} /> Tekrar Dene
                            </button>
                          </div>
                        )}

                        {!isBusy && entry.analysis && (
                          <div className="analysis-panel">
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                                marginBottom: 10,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                  Yapay Zekâ Tahmini:
                                </span>
                                <span
                                  className={`badge ${
                                    entry.analysis.is_uncertain ? 'badge-muted' : 'badge-amber'
                                  }`}
                                >
                                  {entry.analysis.label}
                                </span>
                                <span style={{ fontSize: '0.82rem', color: 'var(--teal)' }}>
                                  Güven: {(entry.analysis.confidence * 100).toFixed(1)}%
                                </span>
                              </div>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {entry.analysis.model_version}
                              </span>
                            </div>

                            {sortedScores.map(([cls, score], idx) => (
                              <div key={cls} className="score-row">
                                <span>{cls}</span>
                                <div className="score-track">
                                  <div
                                    className={`score-fill ${idx === 0 ? 'top' : ''}`}
                                    style={{ width: `${Math.round(score * 100)}%` }}
                                  />
                                </div>
                                <span style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>
                                  {(score * 100).toFixed(1)}%
                                </span>
                              </div>
                            ))}

                            <div
                              className="notice-box notice-teal"
                              style={{ marginTop: 10, padding: '8px 12px', fontSize: '0.82rem' }}
                            >
                              <Brain size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                              <span>{entry.analysis.disclaimer}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        )}

        {/* 4. KANIT PANOSU */}
        {gameState.screen === 'evidence' && caseData && (
          <section className="evidence-layout">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card">
                <h2 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>Kanıt Kataloğu</h2>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  Fiziksel ve dijital kayıtları açıp panonuza ekleyin, ardından ilgili
                  şüphelilerle ilişkilendirin.
                </p>
              </div>

              <div className="evidence-grid">
                {caseData.evidence.map((ev) => {
                  const isCollected = gameState.collectedEvidence.includes(ev.id);
                  const linkedSuspects = gameState.evidenceLinks[ev.id] || [];

                  return (
                    <div
                      key={ev.id}
                      className={`evidence-card ${isCollected ? 'collected' : ''}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                        <span className="badge badge-amber">
                          {ev.id} • {ev.category}
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--teal)' }}>
                          {ev.timestamp}
                        </span>
                      </div>

                      <h3 style={{ margin: 0, fontSize: '1.02rem' }}>{ev.title}</h3>
                      <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                        {ev.summary}
                      </p>

                      {isCollected ? (
                        <>
                          <div className="card-elevated" style={{ padding: 10, fontSize: '0.84rem' }}>
                            <div>{ev.details}</div>
                            <div style={{ marginTop: 6, color: 'var(--amber)', fontSize: '0.8rem' }}>
                              İpucu: {ev.hint}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                              Şüpheliyle İlişkilendir:
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {caseData.suspects.map((s) => {
                                const linked = linkedSuspects.includes(s.id);
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    className={`nav-pill ${linked ? 'active' : ''}`}
                                    style={{ padding: '4px 9px', fontSize: '0.78rem' }}
                                    onClick={() => toggleEvidenceLink(ev.id, s.id)}
                                  >
                                    {linked ? '✓ ' : '+ '}
                                    {s.name.split(' ')[0]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => toggleCollectEvidence(ev.id)}
                        >
                          <FileSearch size={15} /> Kanıtı İncele ve Panoya Ekle
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: '1.05rem' }}>
                  Güncel Zaman Çizelgesi
                </h3>
                <div className="timeline-list">
                  {mergedTimeline.map((item, idx) => (
                    <div
                      key={idx}
                      className={`timeline-item ${item.isEvidence ? 'evidence-node' : ''}`}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          color: item.isEvidence ? 'var(--amber)' : 'var(--teal)',
                        }}
                      >
                        {item.time} • {item.title}
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {item.text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0, fontSize: '1.05rem' }}>Dedektif Notları</h3>
                <textarea
                  className="textarea"
                  placeholder="Şüphelilerin ifadeleri ile kanıtlar arasındaki bağlantıları buraya not edebilirsiniz..."
                  value={gameState.playerNote}
                  onChange={(e) =>
                    setGameState((prev) => ({ ...prev, playerNote: e.target.value }))
                  }
                />
                <button
                  type="button"
                  className="btn btn-amber"
                  style={{ width: '100%', marginTop: 12 }}
                  onClick={() => setScreen('decision')}
                >
                  <Gavel size={16} /> Final Kararına Geç
                </button>
              </div>
            </aside>
          </section>
        )}

        {/* 5. FİNAL KARAR EKRANI */}
        {gameState.screen === 'decision' && caseData && (
          <section className="card" style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <span className="badge badge-amber">FİNAL KARARI</span>
              <h1 style={{ margin: '8px 0 4px', fontSize: '1.55rem' }}>
                Vaka Çözümünü Sunun
              </h1>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                Prototipi kimin aldığını/taşıdığını, nedenini ve kararınızı destekleyen en
                az iki kanıtı seçin.
              </p>
            </div>

            <div>
              <h2 style={{ fontSize: '1.02rem', marginBottom: 10 }}>
                1. Prototipi yerinden alan / sorumlu kişi kimdir?
              </h2>
              <div className="option-list">
                {caseData.decision_options.suspects.map((opt) => (
                  <label
                    key={opt.id}
                    className={`option-card ${
                      gameState.decisionSuspect === opt.id ? 'selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="decisionSuspect"
                      checked={gameState.decisionSuspect === opt.id}
                      onChange={() =>
                        setGameState((prev) => ({ ...prev, decisionSuspect: opt.id }))
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h2 style={{ fontSize: '1.02rem', marginBottom: 10 }}>
                2. Olayın gerçek nedeni nedir?
              </h2>
              <div className="option-list">
                {caseData.decision_options.reasons.map((opt) => (
                  <label
                    key={opt.id}
                    className={`option-card ${
                      gameState.decisionReason === opt.id ? 'selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="decisionReason"
                      checked={gameState.decisionReason === opt.id}
                      onChange={() =>
                        setGameState((prev) => ({ ...prev, decisionReason: opt.id }))
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h2 style={{ fontSize: '1.02rem', marginBottom: 10 }}>
                3. Dayanak Kanıtlar (En az 2 kanıt seçin)
              </h2>
              <div className="evidence-grid">
                {caseData.evidence.map((ev) => {
                  const checked = gameState.decisionEvidence.includes(ev.id);
                  const collected = gameState.collectedEvidence.includes(ev.id);
                  return (
                    <label
                      key={ev.id}
                      className={`option-card ${checked ? 'selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDecisionEvidence(ev.id)}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                          {ev.id} — {ev.title}{' '}
                          {!collected && (
                            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                              (Panoda açılmadı)
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          {ev.summary}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {decisionError && (
              <div className="notice-box notice-danger">
                <AlertTriangle size={18} />
                <span>{decisionError}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setScreen('evidence')}
              >
                Kanıt Panosuna Dön
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submittingDecision}
                onClick={handleSubmitDecision}
              >
                {submittingDecision ? 'Değerlendiriliyor...' : 'Kararı Onayla ve Sonucu Gör'}
              </button>
            </div>
          </section>
        )}

        {/* 6. SONUÇ EKRANI */}
        {gameState.screen === 'result' && gameState.evaluationResult && (
          <section className="card" style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span
                  className={`badge ${
                    gameState.evaluationResult.solved ? 'badge-success' : 'badge-amber'
                  }`}
                >
                  {gameState.evaluationResult.solved ? (
                    <>
                      <CheckCircle2 size={14} /> VAKA ÇÖZÜLDÜ
                    </>
                  ) : (
                    'VAKA RAPORU — EKSİK / HATALI ÇÖZÜM'
                  )}
                </span>
                <h1 style={{ margin: '8px 0 4px', fontSize: '1.7rem' }}>
                  Puanınız: {gameState.evaluationResult.total_score} /{' '}
                  {gameState.evaluationResult.max_score}
                </h1>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setScreen('model-info')}
                >
                  <Brain size={16} /> Model Performansını Gör
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => resetGame('briefing')}
                >
                  <RotateCcw size={16} /> Tekrar Oyna
                </button>
              </div>
            </div>

            <div className="notice-box notice-teal">
              <span>{gameState.evaluationResult.feedback}</span>
            </div>

            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-value">
                  {gameState.evaluationResult.breakdown.suspect_score}/
                  {gameState.evaluationResult.breakdown.suspect_max}
                </div>
                <div className="stat-label">Doğru Kişi / Eylem</div>
              </div>
              <div className="stat-box">
                <div className="stat-value">
                  {gameState.evaluationResult.breakdown.reason_score}/
                  {gameState.evaluationResult.breakdown.reason_max}
                </div>
                <div className="stat-label">Doğru Neden</div>
              </div>
              <div className="stat-box">
                <div className="stat-value">
                  {gameState.evaluationResult.breakdown.evidence_score}/
                  {gameState.evaluationResult.breakdown.evidence_max}
                </div>
                <div className="stat-label">Kanıtlarla Destekleme</div>
              </div>
              <div className="stat-box">
                <div className="stat-value">
                  {gameState.evaluationResult.breakdown.consistency_score}/
                  {gameState.evaluationResult.breakdown.consistency_max}
                </div>
                <div className="stat-label">Gerekçe Tutarlılığı</div>
              </div>
            </div>

            <div className="card-elevated">
              <h2 style={{ marginTop: 0, fontSize: '1.08rem', color: 'var(--amber)' }}>
                Vakanın Gerçek Çözümü
              </h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                {gameState.evaluationResult.solution.explanation}
              </p>
            </div>

            {gameState.evaluationResult.missed_evidence.length > 0 && (
              <div className="card-elevated">
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Kaçırılan / Toplanmayan Kanıtlar</h3>
                <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
                  {gameState.evaluationResult.missed_evidence.map((ev) => (
                    <li key={ev.id}>
                      <strong>
                        {ev.id} — {ev.title}:
                      </strong>{' '}
                      {ev.summary}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* 7. MODEL BİLGİ EKRANI */}
        {gameState.screen === 'model-info' && (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <span className="badge badge-teal">YAPAY ZEKÂ MİMARİSİ VE METRİKLER</span>
                <h1 style={{ margin: '8px 0 4px', fontSize: '1.55rem' }}>
                  Türkçe Transformer Duygu Sınıflandırma Modeli
                </h1>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setScreen('menu')}
              >
                Ana Menüye Dön
              </button>
            </div>

            {!modelInfo ? (
              <div style={{ color: 'var(--text-muted)' }}>Model bilgileri yükleniyor...</div>
            ) : (
              <>
                <div className="stat-grid">
                  <div className="stat-box">
                    <div className="stat-value" style={{ fontSize: '1.05rem' }}>
                      {modelInfo.base_model}
                    </div>
                    <div className="stat-label">Temel Mimari</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-value">
                      {modelInfo.evaluated && modelInfo.test_metrics
                        ? `${(modelInfo.test_metrics.accuracy * 100).toFixed(1)}%`
                        : 'Henüz ölçülmedi'}
                    </div>
                    <div className="stat-label">Test Accuracy</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-value">
                      {modelInfo.evaluated && modelInfo.test_metrics
                        ? `${(modelInfo.test_metrics.macro_f1 * 100).toFixed(1)}%`
                        : 'Henüz ölçülmedi'}
                    </div>
                    <div className="stat-label">Macro-F1</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-value">
                      {modelInfo.evaluated && modelInfo.test_metrics
                        ? `${(modelInfo.test_metrics.weighted_f1 * 100).toFixed(1)}%`
                        : 'Henüz ölçülmedi'}
                    </div>
                    <div className="stat-label">Weighted-F1</div>
                  </div>
                </div>

                <div className="card-elevated">
                  <h2 style={{ marginTop: 0, fontSize: '1.02rem' }}>Veri Seti ve Bölme Yöntemi</h2>
                  <p style={{ margin: '4px 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    <strong>Kaynak:</strong> {modelInfo.dataset.source}
                  </p>
                  <p style={{ margin: '4px 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    <strong>Lisans:</strong> {modelInfo.dataset.license}
                  </p>
                  <p style={{ margin: '4px 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    <strong>Bölme:</strong> {modelInfo.dataset.split_method}
                    {modelInfo.dataset.train_size
                      ? ` (Eğitim: ${modelInfo.dataset.train_size}, Doğrulama: ${modelInfo.dataset.val_size}, Test: ${modelInfo.dataset.test_size})`
                      : ''}
                  </p>
                </div>

                {modelInfo.evaluated && modelInfo.test_metrics && (
                  <>
                    <div>
                      <h2 style={{ fontSize: '1.02rem', marginBottom: 8 }}>
                        Sınıf Bazlı Test Metrikleri
                      </h2>
                      <div className="table-wrap">
                        <table className="metrics-table">
                          <thead>
                            <tr>
                              <th>Duygu Sınıfı</th>
                              <th>Precision</th>
                              <th>Recall</th>
                              <th>F1-Skoru</th>
                              <th>Örnek (Support)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(modelInfo.test_metrics.per_class).map(
                              ([label, m]) => (
                                <tr key={label}>
                                  <td>
                                    <strong>{label}</strong>
                                  </td>
                                  <td>{(m.precision * 100).toFixed(1)}%</td>
                                  <td>{(m.recall * 100).toFixed(1)}%</td>
                                  <td>{(m.f1 * 100).toFixed(1)}%</td>
                                  <td>{m.support}</td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <h2 style={{ fontSize: '1.02rem', marginBottom: 8 }}>
                        Karmaşıklık Matrisi (Confusion Matrix)
                      </h2>
                      <div className="table-wrap">
                        <table className="metrics-table">
                          <thead>
                            <tr>
                              <th>Gerçek \ Tahmin</th>
                              {modelInfo.test_metrics.confusion_matrix.labels.map((lbl) => (
                                <th key={lbl}>{lbl}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {modelInfo.test_metrics.confusion_matrix.matrix.map(
                              (row, rIdx) => (
                                <tr key={rIdx}>
                                  <td>
                                    <strong>
                                      {modelInfo.test_metrics?.confusion_matrix.labels[rIdx]}
                                    </strong>
                                  </td>
                                  {row.map((val, cIdx) => (
                                    <td
                                      key={cIdx}
                                      style={{
                                        background:
                                          rIdx === cIdx && val > 0
                                            ? 'rgba(45, 212, 191, 0.16)'
                                            : undefined,
                                        fontWeight: rIdx === cIdx ? 700 : 400,
                                      }}
                                    >
                                      {val}
                                    </td>
                                  ))}
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}

                <div className="notice-box notice-amber">
                  <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Model Sınırlılıkları:</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {modelInfo.limitations.map((lim, idx) => (
                        <li key={idx}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
