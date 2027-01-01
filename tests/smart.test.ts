import { describe, expect, it } from "vitest";
import { relatedHistory, sameFault } from "@/lib/faults";
import { findVin, vinBrand, vinYear } from "@/lib/vin";
import { didYouMean, freeWords, listWords, suggestBrand, suggestModel } from "@/lib/spelling";

describe("did you mean", () => {
  it.each([
    ["صوت في الفراميل", "صوت في الفرامل"], ["تغيير ردايتر", "تغيير ردياتير"], ["بطريه ضعيفه", "بطارية ضعيفه"], ["بوجهات", "بوجيهات"],
    ["تغيير دبرياچ", null], ["كمبرسور التكيف", "كمبروسر التكييف"],
  ])("%s", (typed, want) => { if (want) expect(didYouMean(typed)).toBe(want); });
  it.each(["صوت في الفرامل لما يمشي بسرعة", "تغيير زيت وفلتر", "العميل بيقول العربية بتسخن في الزحمة", "تم تغيير طقم التيل الأمامي وتنضيف الطنابير", "عطل في الكهربا والبطارية", "السيارة واقفة من امبارح ومش راضية تدور", "رجة في الدركسيون على سرعة 100", "محمد جاب القطعة معاه", "لمبة الزيت منورة", "ABS"])(
    "leaves correct text alone: %s", (t) => expect(didYouMean(t)).toBeNull());
  it("raises no false alarm on everyday workshop sentences", () => {
    const lines = `العربية بتنتش على الفاضي
فيه ريحة بنزين جوه الصالون
المكنة بتتخض وهي واقفة في الإشارة
الباب اليمين مش بيقفل كويس
غيرنا زيت الموتور والفلتر وراجعنا على المية
الزبون اشتكى إن العربية بتشد يمين
المساحات مش بتمسح حلو
خبطة في الرفرف الشمال
اتصلح وجربناه على الطريق
العربية مش بتدور الصبح غير بعد محاولات
فيه نقطة زيت تحت العربية
عايز يعمل صيانة كاملة قبل السفر
السرعات بتدخل بصعوبة
الكلتش بيزحلق في الطلوع
القفل المركزي مش شغال
الزجاج الكهربائي معلق
لمبة الموتور نورت امبارح
استهلاك البنزين زايد جدا
تنظيف بوابة الهواء والبخاخات
تغيير سير الكاتينة والطلمبة
هيجيب القطعة بكرة إن شاء الله
العميل رفض تغيير المساعدين حاليا
يرجع بعد أسبوع للمراجعة
صوت طرق في الموتور لما يسخن
تم فك وتركيب الجيربوكس
ركب حساس كرنك جديد
مراجعة الضفيرة ومفيش ماس
الكرسي الورا مقطوع والسقف نازل
الرادياتير مسدود ومحتاج تسليك
شكمان مخروم
ماكينة رفع الزجاج
تغيير فلتر الهواء وفلتر التكييف وفلتر البنزين
الفرامل بتسرسع وأنا واقف
هزة في المقود عند الفرملة
وصلة هيدروليك
تيل خلفي وتيل أمامي
طرمبة الباور بتزن
اتغير الجلد والمقصات
المارش بيلف ومش بيدور
سمعت صوت صفارة`.split("\n");
    expect(lines.flatMap((l) => didYouMean(l) ?? [])).toEqual([]);
  });
  it("learns the workshop's own names", () => {
    expect(didYouMean("محل الشنوانى", listWords(["محل الشنواني"]))).toBeNull();
    expect(didYouMean("الشنوناي", listWords(["محل الشنواني"]))).toBe("الشنواني");
    expect(didYouMean("فاميت", freeWords(["فاميت"]))).toBeNull();
  });
  it("brands and models, including English names", () => {
    expect(suggestBrand("toyota", [])).toBe("تويوتا");
    expect(suggestBrand("ميتسوبشي", [])).toBe("ميتسوبيشي");
    expect(suggestBrand("جيتور", [{ brand: "جيتور", model: "" }])).toBeNull();
    expect(suggestModel("لانسير", "ميتسوبيشي", [])).toBe("لانسر");
  });
});

describe("same fault", () => {
  it.each([["صوت في الفرامل", "الفرامل بتصفر"], ["العربية بتسخن", "حرارة الموتور عالية"], ["تيل الفرامل خلص", "ضعف في الفرملة"], ["التكييف مش ساقع", "شحن فريون"]])("%s / %s", (a, b) => expect(sameFault(a, b)).toBe(true));
  it.each([["صوت في الفرامل", "صوت في العفشة"], ["تغيير زيت", "تغيير بطارية"], ["العربية فيها مشكلة", "العربية محتاجة كشف"], ["لمبة في التابلوه", "صوت في الكاوتش"]])("not: %s / %s", (a, b) => expect(sameFault(a, b)).toBe(false));
  it("finds the earlier visit and the part fitted in it", () => {
    const visits = [{ id: 1, visitDate: "2026-12-01", mileage: 1, complaint: "صوت في الفرامل", diagnosis: null, parts: [] }, { id: 2, visitDate: "2026-11-01", mileage: 1, complaint: "تكييف", diagnosis: null, parts: [] }];
    const parts = [{ id: 7, visitId: 1, partName: "طقم تيل" }, { id: 9, visitId: 1, partName: "فلتر زيت" }, { id: 8, visitId: 2, partName: "كمبروسر" }];
    const r = relatedHistory("الفرامل رجعت تصوت", visits, parts);
    expect(r.visits.map((v) => v.id)).toEqual([1]);
    expect(r.parts.map((p) => p.id)).toEqual([7]);
    expect(relatedHistory("", visits, parts).visits).toEqual([]);
  });
});

describe("chassis number", () => {
  it("is picked out of surrounding text, with impossible letters corrected", () => {
    expect(findVin("MOTOR CO LTD\nGVWR 1750 KG\nVIN JMYSRCY2A8UOO1234\nCOLOR A31")?.vin).toBe("JMYSRCY2A8U001234");
    expect(findVin("KMHDG 41LBJU 482915")?.vin).toBe("KMHDG41LBJU482915");
    expect(findVin("XKNAFX4A68F5340176")?.vin).toBe("KNAFX4A68F5340176");
  });
  it.each(["", "GVWR 1750 KG TYPE A12 COLOR 45X", "01012345678 01112345678", "ABCDEFGHJKLMNPRST"])("is not invented from %s", (t) => expect(findVin(t)).toBeNull());
  it("gives brand and year only where the code means something", () => {
    expect(vinBrand("TMBAG7NE4G0123987")).toBe("سكودا");
    expect(vinBrand("ZZZAG7NE4G0123987")).toBeNull();
    expect(vinYear("KMHDG41LBJU482915", 2027)).toBe(2018);
    expect(vinYear("KMHDG41LB8U482915", 2027)).toBe(2008);
    expect(vinYear("JMYSRCY2A8U001234", 2027)).toBeNull();
  });
});
