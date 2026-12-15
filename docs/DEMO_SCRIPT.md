# Jüri Sunumu — 2-3 Dakikalık Canlı Demo Akışı

1. **Ana Menü ve Vaka Brifingi (0:00 - 0:30):**
   - Ana menüde projenin amacını ve yapay zekânın yalan/suçluluk tespiti değil dilsel-duygusal ton ipucu ürettiğini vurgulayın.
   - **Vaka Dosyasını Aç** butonuna tıklayarak *Vaka 001: Kayıp Lodos* olay özetini ve başlangıç zaman çizelgesini gösterin.

2. **Tanık Sorgulama ve Gerçek Zamanlı BERTurk Analizi (0:30 - 1:15):**
   - **Soruşturmaya Başla** ile dedektif masasına geçin.
   - **Mert Akın**’ı seçip `"Vitrine yaklaştınız mı?"` veya `"Bakım dolabıyla ilişkiniz nedir?"` sorusunu sorun.
   - Backend'deki fine-tune edilmiş `dbmdz/bert-base-turkish-cased` modelinin gerçek zamanlı 6 sınıflı olasılık dağılımını (`Korku / endişe`, `Nötr`, vb.), güven skorunu ve nötr uyarı metnini gösterin.

3. **Kanıt Panosu ve Alternatiflerin Elenmesi (1:15 - 2:00):**
   - **Kanıt Panosu** sekmesine geçin.
   - **K1 (Isı sensörü kaydı)**, **K2 (Bakım dolabı erişim kaydı)** ve **K6 (Taslak bakım notu)** kartlarını açarak panoya ekleyin ve Mert ile ilişkilendirin.
   - **K4 (Giriş tablet kaydı)** ve **K5 (Laboratuvar erişim kaydı)** kanıtlarını açarak Derya ve Ege’nin zaman çizelgesiyle doğrulandığını gösterin.

4. **Final Kararı, Puanlama ve Model Performansı (2:00 - 2:45):**
   - **Final Kararına Geç** ekranında sorumlu kişi olarak **Mert Akın**, neden olarak **soğutma fanı arızası / güvenlik dolabına taşıma** seçeneğini ve **K1, K2, K6** kanıtlarını seçerek **100/100** tam puan alın.
   - Son olarak **Model Performansını Gör** ekranından gerçek test metriklerini (Accuracy, Macro-F1, Weighted-F1, sınıf bazlı metrikler ve Confusion Matrix) sunun.
