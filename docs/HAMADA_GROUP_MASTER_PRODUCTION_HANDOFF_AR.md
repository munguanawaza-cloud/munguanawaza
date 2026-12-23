# HAMADA GROUP — MASTER EXECUTION & PRODUCTION HANDOFF
تاريخ المراجعة: 23 ديسمبر 2026

## 1. الهيكل الصحيح المعتمد
1. MUNGU ANA WEZA — منصة اكتساب العملاء والموردين والإعلانات والدليل المحلي.
2. MUANS GO — خدمة السائقين والاستلام والتوصيل.
3. HABBET DALAA — منتج مستقل يحتاج مصدره البرمجي المعتمد.
4. MR HAMADA GÉNÉRAL — نشاط مستقل، ولم يتم التحقق من مستودع مصدره بعد.
5. KASA NOVA = MR HAMADA LES PLANCHES — نشاط واحد وتطبيق واحد للبيع النقدي والتقسيط؛ لا تكرار للزبائن أو المخزون أو المبيعات أو الأقساط.
MUNGU GLOBAL / NOVA OS / HAMADA OS طبقات حوكمة وتكامل وتشغيل، وليست مشاريع بديلة.

## 2. ملخص الحالة التنفيذية
| المسار | ما تم إثباته | ما لم يثبت بعد |
|---|---|---|
| MUNGU ANA WEZA | PR #6 security rules CI أخضر؛ PR #10 local-market CI أخضر | الدمج/النشر الإنتاجي، قواعد Firebase المنشورة، تهيئة Netlify preview، الصور العامة الآمنة |
| MUNGU ANA WEZA TECH | PR #1 merged؛ main CI run 51403786556 نجح | استكمال المنتج ومراقبة CI اللاحق |
| KASA NOVA / LES PLANCHES | تغييرات فعلية في PR #11/#12؛ CI سابق نجح جزئياً | Emulator 16KB على آخر SHA، جهاز حقيقي، ترقية قاعدة مشفرة، Firebase end-to-end، توقيع Release |
| MUANS GO | المستودع المطابق موجود لكنه فارغ (size 0) | لا يوجد مصدر قابل للبناء أو APK مثبت |
| HABBET DALAA | المستودع المسمى مؤرشف وحجمه 0 | لا يوجد مصدر تطبيق أو APK؛ HAMADA-OS ليس بديلاً مثبتاً |
| MR HAMADA GÉNÉRAL | لا يوجد مستودع مصدر تم التحقق من مطابقته | تحديد/استعادة المصدر وربط نطاق العمل |

## 3. MUNGU ANA WEZA
Repository: https://github.com/munguanawaza-cloud/munguanawaza
### PR #6 — Firestore / Storage security rules
https://github.com/munguanawaza-cloud/munguanawaza/pull/6
- آخر رأس معروف: 3bbdfbfcc6aec13614aaf91b47dfcd710be02872.
- CI run #70 (51398139533) نجح: dependencies، TypeScript validation، production build، واختبارات Firestore Emulator.
- get يتحقق من expiry مقابل request.time؛ list يعتمد published ويضيف العميل expiresAt cutoff لأن فحص expiry الديناميكي لا يطبق في rules list بنفس الصورة.
- مستندات الإعلانات العامة لا يجوز أن تكشف الهاتف أو العنوان أو بيانات الدفع الخاصة.
- صور Storage خاصة؛ إتاحتها العامة تحتاج endpoint موثوق يتحقق من حالة النشر.
- PR مفتوح وغير مدمج. لا يوجد دليل على نشر قواعد Firebase/Storage إلى الإنتاج؛ يلزم تأكيد project/database target ومراجعة expiry semantics.

### PR #10 — Kolwezi Local Market
https://github.com/munguanawaza-cloud/munguanawaza/pull/10
- آخر رأس معروف: 430251212957c06d83e08efe12bccc1391796b3c.
- CI run #69 (51397761065) نجح: dependencies، TypeScript، production build.
- السوق المحلي يدعم الفرنسية/الإنجليزية/العربية RTL، البحث والفلاتر والتفاصيل وعرض USD/CDF، وFirestore query للمنشورات المنشورة وغير المنتهية في Kolwezi.
- لا توجد كتابات/تسجيل بائعين/إظهار هاتف البائع/قراءة Storage خاصة في النطاق الحالي.
- PR مفتوح Draft وغير مدمج. Netlify preview يحتاج تعطيل @netlify/angular-runtime build plugin على مستوى المشروع.
- حتى نشر ومراجعة قواعد PR #6، قد يفشل السوق في القراءة بسبب قواعد main الحالية default-deny. لا يوجد نشر إنتاج مثبت.

### ما لم يكتمل تجارياً في MUNGU
- لا يوجد دليل إنتاج حي على اشتراكات التجار أو إعلانات مدفوعة أو تحصيل فعلي أو لوحة إدارة مراجعة مكتملة.
- لا يُعلن أن المنصة تحقق أرباحاً أو تستقبل مدفوعات قبل تفعيل واختبار ذلك.
- الأولوية: دليل محلي + إعلانات مدفوعة بمراجعة ونشر + اكتساب العملاء والموردين؛ ثم توسيع الخدمات. لا تعرض خدمة قادمة كأنها عاملة.

## 4. KASA NOVA / MR HAMADA LES PLANCHES
التفاصيل التقنية الكاملة ونتائج CI والاختبارات والنواقص وبوابات الإصدار:
https://github.com/munguanawaza-cloud/kasa-nova-/blob/main/docs/PRODUCTION_HANDOFF_AR.md
- PR #11 للعمليات اليومية والرواتب وPR #12 لتوافق SQLCipher/16KB مفتوحان Draft وغير مدمجين.
- تم تصحيح اسم صورة محاكي Android 15 16KB من google_apis_16k غير الصحيح إلى google_apis_ps16k الصحيح على الفرعين.
- CI الجديد بعد التصحيح: PR #11 run 51410296796 على head `21537bd2f486e0a4885ef135fd3d5de24d6d5c51` وPR #12 run 51410302702 على head `19cdde1d19c77cdd42a31563374e9b1d4f2c090b` كانا in_progress عند آخر تحقق، وكلاهما وصل إلى خطوة Unit Tests/Lint/Debug APK. حزمة المحاكي الصحيحة هي `system-images;android-35;google_apis_ps16k;x86_64`.
- Run #51406201049: مهمة Debug build/test نجحت، لكن emulator setup فشل بسبب اسم package غير موجود؛ لم يثبت تثبيت APK أو إطلاقه.
- لا توجد نسخة Release موقعة مثبتة، ولا اختبار جهاز realme 11 5G ناجح موثق.
- Firebase connection أكد المالك صحته؛ اختبارات Auth/App Check/Firestore/offline sync منفصلة ومطلوبة.

## 5. MUANS GO / HABBET DALAA / MR HAMADA GÉNÉRAL
- MUANS GO: المستودع munguanawaza-cloud/MUANS-GO فارغ. لا ننشئ بديلاً ولا نكتب تطبيقاً من الصفر بالتخمين.
- HABBET DALAA: hamadabusiness41-glitch/HABBET-DALAA-online-app مؤرشف وحجمه صفر. ملفات HAMADA-OS لا تعتبر HABBET DALAA إلا بعد إثبات تطابق package/applicationId والشاشات والوظائف.
- MR HAMADA GÉNÉRAL: لم يتم التحقق من repo مطابق. لا يتم تحويل KASA أو HAMADA-OS إليه تلقائياً.
- عند استعادة كل مصدر: تثبيت repo الأصلي وbranch وcommit SHA وتعليمات build والمتغيرات المطلوبة دون أسرار وCI وartifacts واختبارات قبول.

## 6. قواعد مالية وتشغيلية موحدة
- KASA/LES PLANCHES مشروع واحد؛ لا ازدواج للعميل أو الحساب أو الفاتورة أو حركة النقد.
- USD وCDF دفاتر منفصلة؛ لا تحويل آلي ولا جمع رصيد العملتين.
- قنوات التحصيل المستهدفة: Orange Money وM-Pesa وAirtel Money. لا تضف التحويل البنكي التقليدي إلى الواجهة دون قرار جديد.
- كل مصروف/تحصيل/سلفة/راتب يسجل مرة واحدة في دفتر النقد ومرة واحدة في دفتر الطرف، مع operation ID فريد وسجل تدقيق.
- بيانات الجرد النظرية لا تعني مخزوناً فعلياً؛ عدّ السليم والتالف وتأكيد الحالة قبل البيع أو الإعلان.

## 7. بوابات الإنتاج العامة
1. مصدر صحيح ومثبت وbranch/commit واضح.
2. فحص الأسرار والصلاحيات وعزل البيانات.
3. اختبارات وحدات وتكامل وقواعد بيانات.
4. CI أخضر على آخر commit نفسه.
5. Preview أو emulator/real-device smoke test حسب المنتج.
6. اختبار قبول من المالك على سيناريوهات حقيقية.
7. إعداد النشر والتوقيع والنسخ الاحتياطي والمراقبة والتراجع.
8. توثيق artifact وSHA-256 ووقت البناء ونتائج الاختبار.
9. موافقة صريحة قبل النشر؛ لا نشر تلقائي ولا merge لمجرد نجاح build.

## 8. سجل الإنجاز
### منجز ومثبت
- MUNGU PR #6 CI #70 ناجح، PR #10 CI #69 ناجح، وحدود كل منهما موثقة.
- MUNGU ANA WEZA TECH PR #1 merged، وmain CI run 51403786556 نجح.
- KASA: تطوير فعلي للعمليات اليومية/الرواتب والإغلاق النقدي، وترحيل SQLCipher، واختبارات سابقة ناجحة، مع ملف تسليم تقني.
### قيد التنفيذ
- KASA PR #11/#12 وتصحيح محاكي 16KB وتشغيل CI على آخر SHA.
- مراجعة قواعد MUNGU وتهيئة preview قبل الدمج والنشر.
### غير منجز/غير مثبت
- نشر MUNGU production وقواعد Firebase/Storage.
- إطلاق مدفوعات واشتراكات وإعلانات تجارية حقيقية.
- KASA release signed + device acceptance + database upgrade test + Firebase end-to-end.
- مصادر وبناء MUANS GO وHABBET DALAA وMR HAMADA GÉNÉRAL.
- التحقق من ربحية التشغيل من أرقام فعلية؛ التوقعات ليست إيراداً محققاً.

**الخلاصة:** يوجد تنفيذ برمجي وCI موثق في MUNGU وKASA، لكنه لا يساوي اكتمال الإنتاج التجاري. لا تُخفى النواقص ولا يُعلن منتج حي قبل اجتياز بواباته.