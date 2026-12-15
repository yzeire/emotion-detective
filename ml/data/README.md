# Türkçe Duygu Analizi Veri Seti (`EMOTION DETECTIVE`)

## Kaynak ve Lisans
- **Kaynak:** Proje ekibi tarafından `EMOTION DETECTIVE` projesi için oluşturulan ve etiketlenen kurgu/sentetik Türkçe duygu veri seti (`turkish_emotion_v1.csv`).
- **Lisans:** MIT License (proje deposu ile aynı; kişisel veri, özel mesaj, telefon, adres veya gerçek kişilere ait hassas içerik içermez).
- **Kapsam ve Sınırlılıklar:**
  - Oyundaki 6 temel duygu sınıfını (`Öfke`, `Korku / endişe`, `Üzüntü`, `Şaşkınlık`, `Mutluluk`, `Nötr`) dengeli biçimde temsil etmek amacıyla hazırlanmıştır.
  - Her sınıfta **180 benzersiz kısa Türkçe ifade** (toplam **1.080 örnek**) bulunur.
  - İfadeler tanık sorgulamaları, sergi/iş ortamı tepkileri ve günlük konuşma dili ağırlıklı kurgu cümlelerdir; oyunun vaka JSON'undaki gerçek soru-cevap metinleri eğitim/test setine dahil edilmemiştir (veri sızıntısı önlenmiştir).
  - Kısa ve tek cümlelik/iki cümlelik metinler üzerinde optimize edilmiştir; çok uzun metinlerde veya alay/ironi içeren karmaşık ifadelerde doğruluk düşebilir.

## Sınıf Tanımları
| Sınıf | Açıklama |
| :--- | :--- |
| `Öfke` | Kızgınlık, tepki, suçlayıcı veya çatışmalı ton. |
| `Korku / endişe` | Kaygı, çekinme, tehdit algısı veya tedirginlik. |
| `Üzüntü` | Üzüntü, hayal kırıklığı veya pişmanlık. |
| `Şaşkınlık` | Beklenmedik olay karşısında şaşırma. |
| `Mutluluk` | Sevinç, memnuniyet veya olumlu heyecan. |
| `Nötr` | Belirgin bir duygu tonu taşımayan veya daha çok bilgi veren ifade. |

## Bölme Yöntemi
- `stratified` (sınıf dengeli) bölme: **%70 Eğitim (train)**, **%15 Doğrulama (validation)**, **%15 Test (test)** (`random_state=42`).
- Tekrar eden veya boş kayıtlar bölme öncesinde temizlenir.
