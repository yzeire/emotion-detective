# EMOTION DETECTIVE — Kayıp Lodos

> **Türkçe Transformer (BERTurk) tabanlı duygu analizi ile oynanan, web tabanlı hikâye/gizem çözme oyunu.**

## 1. Proje Amacı
**EMOTION DETECTIVE**, duygu analizini sıradan bir *"metin gir - duygu etiketi al"* aracı olmaktan çıkarıp, oyuncunun karar verdiği ve sonuçlarını deneyimlediği işlevsel bir dedektif oyununa dönüştürür.

Oyuncu, üniversitenin teknoloji sergisinde kaybolan **"Lodos"** çevresel sensör prototipini araştırır. Üç tanığı sorgular, eğitilmiş Türkçe BERTurk modelinin ürettiği 6 sınıflı duygu olasılıklarını **dilsel bir ipucu** olarak inceler, fiziksel/dijital kanıtları zaman çizelgesiyle birleştirir ve son kararını verir.

> **Önemli Etik ve Ürün Sınırı:** Yapay zekâ modeli yalanı, suçluluğu veya kişinin gerçek iç dünyasını tespit etmez; yalnızca yazılı ifadenin dilsel-duygusal tonunu tahmin eder. Duygu etiketi tek başına suçlama sebebi olamaz.

---

## 2. Mimari ve Teknoloji Yığını

| Katman | Teknoloji | Görev |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite | Ana menü, vaka brifingi, dedektif masası, sorgu ekranı, kanıt panosu, karar/sonuç ve model bilgi ekranı |
| **Backend API** | Python + FastAPI | Sağlık kontrolü, vaka verisi (gizli çözüm hariç), duygu analizi servisi ve karar puanlama |
| **Derin Öğrenme** | PyTorch + Hugging Face Transformers | `dbmdz/bert-base-turkish-cased` (BERTurk) 6 sınıflı duygu sınıflandırma ince ayarı (fine-tuning) |
| **Veri ve Kayıt** | JSON + `localStorage` | Vaka içeriği `game_data/case_001.json` üzerinde; oyun ilerlemesi tarayıcıda korunur |
| **Dağıtım** | Multi-stage Docker + Docker Compose | Frontend ve Backend tek servis altında sunulur |

### Depo Yapısı
```text
emotion-detective/
├── frontend/               # React + TypeScript + Vite arayüzü
├── backend/                # FastAPI uygulaması ve model servis katmanı
├── ml/
│   ├── data/               # Veri seti README, ham ve train/val/test CSV dosyaları
│   ├── scripts/            # Veri hazırlama, eğitim ve değerlendirme scriptleri
│   └── artifacts/          # Eğitilmiş model ağırlıkları ve metrics.json
├── game_data/              # Vaka, şüpheli, soru-cevap ve kanıt JSON dosyaları
├── tests/                  # Backend, model ve oyun akışı pytest testleri
├── docs/                   # Jüri demo akışı ve proje belgeleri
├── Dockerfile              # Tek servis üretim imajı (Frontend + FastAPI)
├── docker-compose.yml
├── requirements.txt
├── .env.example
└── README.md
```

---

## 3. Veri Seti ve Etik

- **Kaynak:** Proje ekibi tarafından `EMOTION DETECTIVE` için oluşturulan ve etiketlenen kurgu/sentetik Türkçe duygu veri seti ([ml/data/turkish_emotion_v1.csv](ml/data/turkish_emotion_v1.csv)). Detaylar: [ml/data/README.md](ml/data/README.md).
- **Lisans:** MIT License. Kişisel veri, özel mesaj, telefon, adres veya gerçek kişiye ait hassas içerik içermez.
- **Sınıflar (6 Sınıf, Dengeli):** `Öfke` (180), `Korku / endişe` (180), `Üzüntü` (180), `Şaşkınlık` (180), `Mutluluk` (180), `Nötr` (180) — Toplam **1.080 benzersiz örnek**.
- **Bölme Yöntemi:** Stratified **%70 Eğitim (756)** / **%15 Doğrulama (162)** / **%15 Test (162)** (`random_state=42`). Oyundaki gerçek vaka cevapları eğitim/test kümesine dahil edilmemiştir.

---

## 4. Model Eğitimi ve Gerçek Test Metrikleri

- **Temel Mimari:** `dbmdz/bert-base-turkish-cased` (`AutoModelForSequenceClassification`, 6 sınıf)
- **Hiperparametreler:** 5 epoch, batch size 16, learning rate `3e-5`, max length 96, AdamW + linear warmup (%10)
- **Eğitim Komutu:**
  ```bash
  python ml/scripts/build_corpus.py
  python ml/scripts/prepare_dataset.py
  python ml/scripts/train_emotion_model.py
  ```

### Test Kümesi Sonuçları (`n = 162`, en iyi validation macro-F1 olan 4. epoch modeli)
- **Test Accuracy:** `0.9630` (%96.30)
- **Macro-F1:** `0.9628` (%96.28)
- **Weighted-F1:** `0.9628` (%96.28)

| Sınıf | Precision | Recall | F1-Skoru | Support |
| :--- | :---: | :---: | :---: | :---: |
| **Öfke** | 1.0000 | 0.8889 | 0.9412 | 27 |
| **Korku / endişe** | 0.9286 | 0.9630 | 0.9455 | 27 |
| **Üzüntü** | 0.9286 | 0.9630 | 0.9455 | 27 |
| **Şaşkınlık** | 0.9630 | 0.9630 | 0.9630 | 27 |
| **Mutluluk** | 0.9643 | 1.0000 | 0.9818 | 27 |
| **Nötr** | 1.0000 | 1.0000 | 1.0000 | 27 |

#### Karmaşıklık Matrisi (Confusion Matrix)
| Gerçek \ Tahmin | Öfke | Korku / endişe | Üzüntü | Şaşkınlık | Mutluluk | Nötr |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Öfke** | 24 | 1 | 1 | 1 | 0 | 0 |
| **Korku / endişe** | 0 | 26 | 1 | 0 | 0 | 0 |
| **Üzüntü** | 0 | 1 | 26 | 0 | 0 | 0 |
| **Şaşkınlık** | 0 | 0 | 0 | 26 | 1 | 0 |
| **Mutluluk** | 0 | 0 | 0 | 0 | 27 | 0 |
| **Nötr** | 0 | 0 | 0 | 0 | 0 | 27 |

---

## 5. Kurulum ve Çalıştırma

### Yerel Geliştirme Ortamı
1. Ortam değişkenlerini kopyalayın:
   ```bash
   cp .env.example .env
   ```
2. Python bağımlılıklarını kurun ve backend API'yi başlatın:
   ```bash
   pip install -r requirements.txt
   uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
   ```
3. Yeni bir terminalde frontend'i kurup başlatın:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Tarayıcıdan `http://localhost:5173` adresini açın.

### Docker ile Tek Serviste Çalıştırma (Canlıya Hazır)
```bash
docker compose up --build
```
Uygulama ve API birlikte `http://localhost:8000` üzerinden sunulur.

---

## 6. Testler
```bash
# Backend, model yükleme, hatalı girdi, gizli çözüm ve puanlama testleri
python -m pytest -v tests/test_api.py

# Frontend TypeScript tip kontrolü ve üretim derlemesi
cd frontend && npm run build
```

---

## 7. API Sözleşmesi
- `GET /api/health` — Backend ve model yükleme durumu (`status`, `model_version`, `model_loaded`).
- `GET /api/case` — Vaka özeti, şüpheliler, sorular, başlangıç zaman çizelgesi ve kanıt kataloğu (`secret_solution` gönderilmez).
- `POST /api/analyze-emotion` — `{"text": "..."}` alır; `label`, `confidence`, `scores`, `model_version`, `disclaimer` döner. Boş/aşırı uzun metni `422` ile reddeder.
- `GET /api/model-info` — Model mimarisi, veri kaynağı, test metrikleri ve sınırlılıklar.
- `POST /api/evaluate-case` — Final kararını değerlendirir ve 100 üzerinden puan + vaka çözümünü döner.

---

## 8. GitHub ve Canlı Yayın Notları
- Eğitilmiş model ağırlıkları (`ml/artifacts/emotion-berturk/model.safetensors`, ~422 MB) `.gitignore` ile büyük dosya sızıntısına karşı hariç tutulmuştur. GitHub'a yüklerken **Git LFS** kullanılması veya canlı sunucuda eğitim/model indirme adımının çalıştırılması önerilir.
- Render, Railway veya Hugging Face Spaces (Docker SDK) gibi bir servise `Dockerfile` doğrudan dağıtılabilir; en az **2 GB RAM** önerilir.
